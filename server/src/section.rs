use std::{
    collections::{HashMap, HashSet},
    num::NonZeroU32,
};

use rusqlite::{
    Connection, Row, ToSql, params,
    types::{Assign, FromSql, FromSqlError, FromSqlResult, ValueRef},
};
use serde::{Deserialize, Serialize};

use crate::{
    library::BookId,
    note,
    position::Position,
    progress::{self, Progress, SectionStart},
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct SectionId(i64);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mark {
    Done,
    Skipped,
}

impl ToSql for Mark {
    fn to_sql(&self, target: Assign<'_>) -> rusqlite::Result<()> {
        match self {
            Self::Done => "done",
            Self::Skipped => "skipped",
        }
        .to_sql(target)
    }
}

impl FromSql for Mark {
    fn column_result(value: ValueRef<'_>) -> FromSqlResult<Self> {
        match value.as_str()? {
            "done" => Ok(Self::Done),
            "skipped" => Ok(Self::Skipped),
            _ => Err(FromSqlError::InvalidType),
        }
    }
}

/// An entry of a book's outline: a chapter, or a part of the entry above it.
#[derive(Debug, PartialEq, Serialize)]
pub struct Section {
    pub id: SectionId,
    pub title: String,
    /// 0 for a chapter, 1 for its sections, and so on.
    pub depth: u32,
    #[serde(flatten)]
    pub start: Position,
    pub mark: Option<Mark>,
    pub note: Option<String>,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct SectionList {
    /// In reading order.
    pub sections: Vec<Section>,
    pub progress: Option<Progress>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SectionDraft {
    /// None for a new section.
    pub id: Option<SectionId>,
    pub title: String,
    pub depth: u32,
    #[serde(flatten)]
    pub start: Position,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Outline {
    pub page_count: NonZeroU32,
    pub sections: Vec<SectionDraft>,
}

impl Outline {
    fn is_valid(&self) -> bool {
        let mut deepest_allowed = 0;
        self.sections.iter().all(|section| {
            let fits = section.depth <= deepest_allowed;
            deepest_allowed = section.depth.saturating_add(1);
            fits && !section.title.trim().is_empty()
                && section.start.is_valid()
                && section.start.page <= self.page_count
        })
    }
}

#[derive(Debug, PartialEq, Eq)]
pub enum SaveOutlineOutcome {
    Saved,
    InvalidOutline,
    UnknownBook,
    /// The outline has a section that was deleted in the meantime.
    UnknownSection,
    WouldDeleteNotes {
        section_titles: Vec<String>,
    },
}

#[derive(Debug, PartialEq, Eq)]
pub enum UpdateOutcome {
    Updated,
    UnknownSection,
}

pub fn list(connection: &Connection, book_id: &BookId) -> anyhow::Result<SectionList> {
    let sections = connection
        .prepare(
            "SELECT id, title, depth, page, page_fraction, mark, note
             FROM sections WHERE content_hash = ?1 ORDER BY place",
        )?
        .query_map([book_id.as_str()], read_section)?
        .collect::<Result<_, _>>()?;
    let progress = progress_by_book(connection)?.remove(book_id);
    Ok(SectionList { sections, progress })
}

fn read_section(row: &Row) -> rusqlite::Result<Section> {
    Ok(Section {
        id: SectionId(row.get("id")?),
        title: row.get("title")?,
        depth: row.get("depth")?,
        start: Position {
            page: row.get("page")?,
            page_fraction: row.get("page_fraction")?,
        },
        mark: row.get("mark")?,
        note: row.get("note")?,
    })
}

/// Leaves out books without sections.
pub fn progress_by_book(
    connection: &Connection,
) -> anyhow::Result<HashMap<BookId, Progress>> {
    let rows: Vec<(BookId, u32, SectionStart)> = connection
        .prepare(
            "SELECT content_hash, page_count, depth, page - 1 + page_fraction, mark
             FROM sections JOIN outlines USING (content_hash)
             ORDER BY content_hash, place",
        )?
        .query_map([], |row| {
            let start = SectionStart {
                depth: row.get(2)?,
                offset: row.get(3)?,
                mark: row.get(4)?,
            };
            Ok((row.get(0)?, row.get(1)?, start))
        })?
        .collect::<Result<_, _>>()?;
    let progress_by_book = rows
        .chunk_by(|(book_id, ..), (next_book_id, ..)| book_id == next_book_id)
        .filter_map(|book_rows| {
            let (book_id, page_count, _) = book_rows.first()?;
            let starts: Vec<_> = book_rows.iter().map(|(.., start)| *start).collect();
            Some((book_id.clone(), progress::measure(&starts, *page_count)?))
        })
        .collect();
    Ok(progress_by_book)
}

/// Saves the outline a device read from the PDF, unless the book already has one.
pub fn save_first_outline(
    connection: &mut Connection,
    book_id: &BookId,
    outline: &Outline,
) -> anyhow::Result<SaveOutlineOutcome> {
    let has_sections: bool = connection.query_row(
        "SELECT EXISTS (SELECT 1 FROM sections WHERE content_hash = ?1)",
        [book_id.as_str()],
        |row| row.get(0),
    )?;
    if has_sections {
        return Ok(SaveOutlineOutcome::Saved);
    }
    replace_outline(connection, book_id, outline)
}

/// Sections with an id keep their mark and note. Those left out are deleted.
pub fn replace_outline(
    connection: &mut Connection,
    book_id: &BookId,
    outline: &Outline,
) -> anyhow::Result<SaveOutlineOutcome> {
    if !outline.is_valid() {
        return Ok(SaveOutlineOutcome::InvalidOutline);
    }
    let transaction = connection.transaction()?;
    if !save_page_count(&transaction, book_id, outline.page_count)? {
        return Ok(SaveOutlineOutcome::UnknownBook);
    }
    let left_out = find_left_out_sections(&transaction, book_id, outline)?;
    let section_titles = titles_with_notes(&left_out);
    if !section_titles.is_empty() {
        return Ok(SaveOutlineOutcome::WouldDeleteNotes { section_titles });
    }
    for section in left_out {
        transaction.execute("DELETE FROM sections WHERE id = ?1", [section.id.0])?;
    }
    for (place, draft) in (0_u32..).zip(&outline.sections) {
        if !save_section(&transaction, book_id, place, draft)? {
            return Ok(SaveOutlineOutcome::UnknownSection);
        }
    }
    transaction.commit()?;
    Ok(SaveOutlineOutcome::Saved)
}

/// Returns false for an unknown book.
fn save_page_count(
    connection: &Connection,
    book_id: &BookId,
    page_count: NonZeroU32,
) -> rusqlite::Result<bool> {
    let saved_rows = connection.execute(
        "INSERT INTO outlines (content_hash, page_count)
         SELECT content_hash, ?2 FROM books WHERE content_hash = ?1
         ON CONFLICT DO UPDATE SET page_count = excluded.page_count",
        params![book_id.as_str(), page_count.get()],
    )?;
    Ok(saved_rows > 0)
}

fn find_left_out_sections(
    connection: &Connection,
    book_id: &BookId,
    outline: &Outline,
) -> anyhow::Result<Vec<Section>> {
    let kept: HashSet<SectionId> = outline
        .sections
        .iter()
        .filter_map(|section| section.id)
        .collect();
    let mut sections = list(connection, book_id)?.sections;
    sections.retain(|section| !kept.contains(&section.id));
    Ok(sections)
}

fn titles_with_notes(sections: &[Section]) -> Vec<String> {
    sections
        .iter()
        .filter(|section| section.note.is_some())
        .map(|section| section.title.clone())
        .collect()
}

/// Returns false when the draft has the id of a section that is gone.
fn save_section(
    connection: &Connection,
    book_id: &BookId,
    place: u32,
    draft: &SectionDraft,
) -> rusqlite::Result<bool> {
    let saved_rows = match draft.id {
        Some(id) => connection.execute(
            "UPDATE sections
             SET place = ?3, title = ?4, depth = ?5, page = ?6, page_fraction = ?7
             WHERE id = ?1 AND content_hash = ?2",
            params![
                id.0,
                book_id.as_str(),
                place,
                draft.title.trim(),
                draft.depth,
                draft.start.page.get(),
                draft.start.page_fraction,
            ],
        )?,
        None => connection.execute(
            "INSERT INTO sections
                (content_hash, place, title, depth, page, page_fraction)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                book_id.as_str(),
                place,
                draft.title.trim(),
                draft.depth,
                draft.start.page.get(),
                draft.start.page_fraction,
            ],
        )?,
    };
    Ok(saved_rows > 0)
}

pub fn set_mark(
    connection: &Connection,
    book_id: &BookId,
    section_id: SectionId,
    mark: Option<Mark>,
) -> anyhow::Result<UpdateOutcome> {
    let updated_rows = connection.execute(
        "UPDATE sections SET mark = ?3 WHERE id = ?1 AND content_hash = ?2",
        params![section_id.0, book_id.as_str(), mark],
    )?;
    Ok(update_outcome(updated_rows))
}

pub fn set_note(
    connection: &Connection,
    book_id: &BookId,
    section_id: SectionId,
    note: String,
) -> anyhow::Result<UpdateOutcome> {
    let updated_rows = connection.execute(
        "UPDATE sections SET note = ?3 WHERE id = ?1 AND content_hash = ?2",
        params![section_id.0, book_id.as_str(), note::none_if_blank(note)],
    )?;
    Ok(update_outcome(updated_rows))
}

fn update_outcome(updated_rows: usize) -> UpdateOutcome {
    match updated_rows {
        0 => UpdateOutcome::UnknownSection,
        _ => UpdateOutcome::Updated,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database;

    fn draft(title: &str, depth: u32, page: u32) -> SectionDraft {
        SectionDraft {
            id: None,
            title: title.to_owned(),
            depth,
            start: Position {
                page: NonZeroU32::new(page).unwrap(),
                page_fraction: 0.0,
            },
        }
    }

    fn outline(sections: Vec<SectionDraft>) -> Outline {
        Outline {
            page_count: NonZeroU32::new(10).unwrap(),
            sections,
        }
    }

    fn keep(section: &Section, title: &str) -> SectionDraft {
        SectionDraft {
            id: Some(section.id),
            title: title.to_owned(),
            depth: section.depth,
            start: section.start,
        }
    }

    /// A book with the chapters One, on page 1, and Two, on page 6.
    fn book_with_two_chapters() -> anyhow::Result<(Connection, BookId, Vec<Section>)> {
        let mut connection = database::connect_in_memory()?;
        let book_id = BookId::from_hash("abc");
        connection.execute("INSERT INTO books VALUES ('abc')", [])?;
        let chapters = outline(vec![draft("One", 0, 1), draft("Two", 0, 6)]);
        let outcome = save_first_outline(&mut connection, &book_id, &chapters)?;
        assert_eq!(outcome, SaveOutlineOutcome::Saved);
        let sections = list(&connection, &book_id)?.sections;
        Ok((connection, book_id, sections))
    }

    fn titles(sections: &[Section]) -> Vec<&str> {
        sections
            .iter()
            .map(|section| section.title.as_str())
            .collect()
    }

    #[test]
    fn first_outline_does_not_replace_a_saved_one() -> anyhow::Result<()> {
        let (connection, book_id, _) = &mut book_with_two_chapters()?;
        let other = outline(vec![draft("Other", 0, 1)]);
        save_first_outline(connection, book_id, &other)?;
        assert_eq!(titles(&list(connection, book_id)?.sections), ["One", "Two"]);
        Ok(())
    }

    #[test]
    fn edited_sections_keep_marks_and_notes() -> anyhow::Result<()> {
        let (connection, book_id, sections) = &mut book_with_two_chapters()?;
        set_mark(connection, book_id, sections[1].id, Some(Mark::Done))?;
        set_note(connection, book_id, sections[1].id, "Hard".to_owned())?;
        let edited = outline(vec![draft("New", 0, 1), keep(&sections[1], "Renamed")]);
        replace_outline(connection, book_id, &edited)?;

        let list = list(connection, book_id)?;
        assert_eq!(titles(&list.sections), ["New", "Renamed"]);
        assert_eq!(list.sections[1].mark, Some(Mark::Done));
        assert_eq!(list.sections[1].note.as_deref(), Some("Hard"));
        let half_done = Progress {
            done: 0.5,
            skipped: 0.0,
        };
        assert_eq!(list.progress, Some(half_done));
        Ok(())
    }

    #[test]
    fn section_with_a_note_is_not_deleted() -> anyhow::Result<()> {
        let (connection, book_id, sections) = &mut book_with_two_chapters()?;
        set_note(connection, book_id, sections[0].id, "Keep me".to_owned())?;
        let without_first = outline(vec![keep(&sections[1], "Two")]);
        let outcome = replace_outline(connection, book_id, &without_first)?;
        let expected = SaveOutlineOutcome::WouldDeleteNotes {
            section_titles: vec!["One".to_owned()],
        };
        assert_eq!(outcome, expected);
        assert_eq!(titles(&list(connection, book_id)?.sections), ["One", "Two"]);

        set_note(connection, book_id, sections[0].id, " \n".to_owned())?;
        let outcome = replace_outline(connection, book_id, &without_first)?;
        assert_eq!(outcome, SaveOutlineOutcome::Saved);
        assert_eq!(titles(&list(connection, book_id)?.sections), ["Two"]);
        Ok(())
    }

    #[test]
    fn impossible_outlines_are_rejected() -> anyhow::Result<()> {
        let (connection, book_id, _) = &mut book_with_two_chapters()?;
        for sections in [
            vec![draft("Starts too deep", 1, 1)],
            vec![draft("One", 0, 1), draft("Skips a level", 2, 1)],
            vec![draft("After the end", 0, 11)],
            vec![draft("  ", 0, 1)],
        ] {
            let outcome =
                replace_outline(connection, book_id, &outline(sections.clone()))?;
            assert_eq!(outcome, SaveOutlineOutcome::InvalidOutline, "{sections:?}");
        }
        Ok(())
    }

    #[test]
    fn unknown_books_and_sections_are_reported() -> anyhow::Result<()> {
        let (connection, book_id, sections) = &mut book_with_two_chapters()?;
        let other_book = BookId::from_hash("other");
        assert_eq!(
            replace_outline(connection, &other_book, &outline(vec![]))?,
            SaveOutlineOutcome::UnknownBook
        );
        assert_eq!(
            set_mark(connection, &other_book, sections[0].id, None)?,
            UpdateOutcome::UnknownSection
        );
        replace_outline(connection, book_id, &outline(vec![]))?;
        let stale = outline(vec![keep(&sections[0], "One")]);
        assert_eq!(
            replace_outline(connection, book_id, &stale)?,
            SaveOutlineOutcome::UnknownSection
        );
        Ok(())
    }
}
