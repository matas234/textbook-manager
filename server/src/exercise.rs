use std::collections::{HashMap, HashSet};

use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};

use crate::{
    library::BookId,
    position::Position,
    section::{Mark, SectionId, UpdateOutcome},
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct ExerciseId(i64);

#[derive(Debug, PartialEq, Serialize)]
pub struct Exercise {
    pub id: ExerciseId,
    pub title: String,
    #[serde(flatten)]
    pub start: Position,
    pub mark: Option<Mark>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ExerciseDraft {
    pub title: String,
    pub start: Position,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct ExerciseCounts {
    pub done: u32,
    pub skipped: u32,
    pub total: u32,
}

/// The exercises of a book in reading order, by the section they belong to.
pub fn list_by_section(
    connection: &Connection,
    book_id: &BookId,
) -> anyhow::Result<HashMap<SectionId, Vec<Exercise>>> {
    let rows: Vec<(SectionId, Exercise)> = connection
        .prepare(
            "SELECT exercises.section_id, exercises.id, exercises.title,
                    exercises.page, exercises.page_fraction, exercises.mark
             FROM exercises JOIN sections ON sections.id = exercises.section_id
             WHERE sections.content_hash = ?1
             ORDER BY sections.place, exercises.place",
        )?
        .query_map([book_id.as_str()], |row| {
            let exercise = Exercise {
                id: ExerciseId(row.get(1)?),
                title: row.get(2)?,
                start: Position {
                    page: row.get(3)?,
                    page_fraction: row.get(4)?,
                },
                mark: row.get(5)?,
            };
            Ok((row.get(0)?, exercise))
        })?
        .collect::<Result<_, _>>()?;
    let mut exercises_by_section: HashMap<_, Vec<_>> = HashMap::new();
    for (section_id, exercise) in rows {
        exercises_by_section
            .entry(section_id)
            .or_default()
            .push(exercise);
    }
    Ok(exercises_by_section)
}

/// Leaves out books without exercises.
pub fn counts_by_book(
    connection: &Connection,
) -> anyhow::Result<HashMap<BookId, ExerciseCounts>> {
    let counts = connection
        .prepare(
            "SELECT sections.content_hash,
                    count(*) FILTER (WHERE exercises.mark = 'done'),
                    count(*) FILTER (WHERE exercises.mark = 'skipped'),
                    count(*)
             FROM exercises JOIN sections ON sections.id = exercises.section_id
             GROUP BY sections.content_hash",
        )?
        .query_map([], |row| {
            let counts = ExerciseCounts {
                done: row.get(1)?,
                skipped: row.get(2)?,
                total: row.get(3)?,
            };
            Ok((row.get(0)?, counts))
        })?
        .collect::<Result<_, _>>()?;
    Ok(counts)
}

/// Titles must be unique in a section, because marks are kept by title.
pub fn are_titles_unique(exercises: &[ExerciseDraft]) -> bool {
    let mut titles = HashSet::new();
    exercises
        .iter()
        .all(|exercise| titles.insert(exercise.title.trim()))
}

/// Exercises with the same title keep their mark. Those left out are deleted.
pub fn replace_in_section(
    connection: &Connection,
    section_id: SectionId,
    exercises: &[ExerciseDraft],
) -> rusqlite::Result<()> {
    let marks = marks_by_title(connection, section_id)?;
    connection.execute("DELETE FROM exercises WHERE section_id = ?1", [section_id])?;
    let mut insert = connection.prepare(
        "INSERT INTO exercises (section_id, place, title, page, page_fraction, mark)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
    )?;
    for (place, exercise) in (0_u32..).zip(exercises) {
        let title = exercise.title.trim();
        insert.execute(params![
            section_id,
            place,
            title,
            exercise.start.page.get(),
            exercise.start.page_fraction,
            marks.get(title),
        ])?;
    }
    Ok(())
}

fn marks_by_title(
    connection: &Connection,
    section_id: SectionId,
) -> rusqlite::Result<HashMap<String, Mark>> {
    connection
        .prepare(
            "SELECT title, mark FROM exercises
             WHERE section_id = ?1 AND mark IS NOT NULL",
        )?
        .query_map([section_id], |row| Ok((row.get(0)?, row.get(1)?)))?
        .collect()
}

pub fn set_mark(
    connection: &Connection,
    book_id: &BookId,
    exercise_id: ExerciseId,
    mark: Option<Mark>,
) -> anyhow::Result<UpdateOutcome> {
    let updated_rows = connection.execute(
        "UPDATE exercises SET mark = ?3
         WHERE id = ?1
         AND section_id IN (SELECT id FROM sections WHERE content_hash = ?2)",
        params![exercise_id.0, book_id.as_str(), mark],
    )?;
    Ok(match updated_rows {
        0 => UpdateOutcome::Unknown,
        _ => UpdateOutcome::Updated,
    })
}
