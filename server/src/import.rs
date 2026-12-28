use std::{
    collections::{HashMap, VecDeque},
    fs::File,
    io::BufReader,
    num::NonZeroU32,
    path::Path,
};

use anyhow::{Context, bail};
use rusqlite::Connection;
use serde::Deserialize;

use crate::{
    library::{self, BookId},
    position::Position,
    section::{self, Outline, SaveOutlineOutcome, SectionDraft, SectionId},
};

/// The import file, described in docs/import.md.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ImportFile {
    page_count: NonZeroU32,
    sections: Vec<ImportedSection>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ImportedSection {
    title: String,
    page: NonZeroU32,
    #[serde(default)]
    page_fraction: f64,
    #[serde(default)]
    sections: Vec<ImportedSection>,
}

pub fn read_file(path: &Path) -> anyhow::Result<ImportFile> {
    let file = File::open(path)?;
    Ok(serde_json::from_reader(BufReader::new(file))?)
}

/// Replaces the sections of the book in `pdf` and returns how many it has now.
/// Sections with the same title in the same chapter keep their mark and note.
pub fn import_sections(
    connection: &mut Connection,
    pdf: &Path,
    file: &ImportFile,
) -> anyhow::Result<usize> {
    let book_id = library::register_book(connection, pdf)
        .with_context(|| format!("reading {}", pdf.display()))?;
    let mut sections = Vec::new();
    add_drafts(&file.sections, 0, &mut sections);
    reuse_saved_ids(connection, &book_id, &mut sections)?;
    let outline = Outline {
        page_count: file.page_count,
        sections,
    };
    match section::replace_outline(connection, &book_id, &outline)? {
        SaveOutlineOutcome::Saved => Ok(outline.sections.len()),
        SaveOutlineOutcome::InvalidOutline => {
            bail!("a section has no title or a page outside the book")
        }
        SaveOutlineOutcome::WouldDeleteNotes { section_titles } => bail!(
            "these sections have notes but are not in the import file: {}",
            section_titles.join("; ")
        ),
        SaveOutlineOutcome::UnknownBook | SaveOutlineOutcome::UnknownSection => {
            bail!("the database changed during the import, try again")
        }
    }
}

fn add_drafts(
    imported: &[ImportedSection],
    depth: u32,
    drafts: &mut Vec<SectionDraft>,
) {
    for section in imported {
        drafts.push(SectionDraft {
            id: None,
            title: section.title.trim().to_owned(),
            depth,
            start: Position {
                page: section.page,
                page_fraction: section.page_fraction,
            },
        });
        add_drafts(&section.sections, depth + 1, drafts);
    }
}

fn reuse_saved_ids(
    connection: &Connection,
    book_id: &BookId,
    drafts: &mut [SectionDraft],
) -> anyhow::Result<()> {
    let saved = section::list(connection, book_id)?.sections;
    let saved_paths = title_paths(
        saved
            .iter()
            .map(|section| (section.depth, section.title.as_str())),
    );
    // A title can appear twice in a chapter, so each path has a queue of ids.
    let mut ids_by_path: HashMap<Vec<&str>, VecDeque<SectionId>> = HashMap::new();
    for (path, section) in saved_paths.into_iter().zip(&saved) {
        ids_by_path.entry(path).or_default().push_back(section.id);
    }
    let ids: Vec<Option<SectionId>> = title_paths(
        drafts
            .iter()
            .map(|draft| (draft.depth, draft.title.as_str())),
    )
    .iter()
    .map(|path| ids_by_path.get_mut(path)?.pop_front())
    .collect();
    for (draft, id) in drafts.iter_mut().zip(ids) {
        draft.id = id;
    }
    Ok(())
}

/// Gives each section the titles that lead to it, from its chapter to its own.
fn title_paths<'title>(
    sections: impl Iterator<Item = (u32, &'title str)>,
) -> Vec<Vec<&'title str>> {
    let mut path = Vec::new();
    sections
        .map(|(depth, title)| {
            path.truncate(depth.try_into().unwrap_or(usize::MAX));
            path.push(title);
            path.clone()
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use std::{fs, path::PathBuf};

    use tempfile::TempDir;

    use super::*;
    use crate::{
        database,
        section::{Mark, Section},
    };

    const TWO_CHAPTERS: &str = r#"{
        "pageCount": 10,
        "sections": [
            {
                "title": "One",
                "page": 1,
                "sections": [{ "title": "Exercises", "page": 3, "pageFraction": 0.5 }]
            },
            {
                "title": "Two",
                "page": 5,
                "sections": [{ "title": "Exercises", "page": 9 }]
            }
        ]
    }"#;

    struct TestBook {
        connection: Connection,
        pdf: PathBuf,
        _folder: TempDir,
    }

    impl TestBook {
        fn new() -> anyhow::Result<Self> {
            let folder = tempfile::tempdir()?;
            let pdf = folder.path().join("book.pdf");
            fs::write(&pdf, "content")?;
            Ok(Self {
                connection: database::connect_in_memory()?,
                pdf,
                _folder: folder,
            })
        }

        fn import(&mut self, json: &str) -> anyhow::Result<usize> {
            let file = serde_json::from_str(json)?;
            import_sections(&mut self.connection, &self.pdf, &file)
        }

        fn id(&self) -> anyhow::Result<BookId> {
            library::register_book(&self.connection, &self.pdf)
        }

        fn sections(&self) -> anyhow::Result<Vec<Section>> {
            Ok(section::list(&self.connection, &self.id()?)?.sections)
        }
    }

    #[test]
    fn imports_nested_sections() -> anyhow::Result<()> {
        let mut book = TestBook::new()?;
        assert_eq!(book.import(TWO_CHAPTERS)?, 4);
        let sections = book.sections()?;
        let titles: Vec<_> = sections.iter().map(|section| &section.title).collect();
        assert_eq!(titles, ["One", "Exercises", "Two", "Exercises"]);
        let depths: Vec<_> = sections.iter().map(|section| section.depth).collect();
        assert_eq!(depths, [0, 1, 0, 1]);
        let first_exercises = Position {
            page: NonZeroU32::new(3).unwrap(),
            page_fraction: 0.5,
        };
        assert_eq!(sections[1].start, first_exercises);
        Ok(())
    }

    #[test]
    fn second_import_keeps_marks_by_chapter_and_title() -> anyhow::Result<()> {
        let mut book = TestBook::new()?;
        book.import(TWO_CHAPTERS)?;
        let exercises_of_two = book.sections()?[3].id;
        let mark = Some(Mark::Done);
        section::set_mark(&book.connection, &book.id()?, exercises_of_two, mark)?;

        book.import(
            r#"{
                "pageCount": 10,
                "sections": [
                    { "title": "One", "page": 1 },
                    {
                        "title": "Two",
                        "page": 5,
                        "sections": [{ "title": "Exercises", "page": 8 }]
                    }
                ]
            }"#,
        )?;
        let sections = book.sections()?;
        let marks: Vec<_> = sections.iter().map(|section| section.mark).collect();
        assert_eq!(marks, [None, None, Some(Mark::Done)]);
        assert_eq!(sections[2].start.page.get(), 8);
        Ok(())
    }

    #[test]
    fn import_that_would_delete_a_note_fails() -> anyhow::Result<()> {
        let mut book = TestBook::new()?;
        book.import(TWO_CHAPTERS)?;
        let two = book.sections()?[2].id;
        section::set_note(&book.connection, &book.id()?, two, "Mine".to_owned())?;

        let only_one =
            r#"{ "pageCount": 10, "sections": [{ "title": "One", "page": 1 }] }"#;
        assert_eq!(
            book.import(only_one).unwrap_err().to_string(),
            "these sections have notes but are not in the import file: Two"
        );
        Ok(())
    }

    #[test]
    fn misspelled_fields_are_rejected() {
        let json =
            r#"{ "pageCount": 10, "sections": [{ "titel": "One", "page": 1 }] }"#;
        assert!(serde_json::from_str::<ImportFile>(json).is_err());
    }
}
