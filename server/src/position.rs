use std::num::NonZeroU32;

use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};

use crate::library::BookId;

/// The place at the top of the reader's window.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Position {
    pub page: NonZeroU32,
    /// How far down the page, from 0 at its top to 1 at its bottom.
    pub page_fraction: f64,
}

impl Position {
    pub fn is_valid(&self) -> bool {
        (0.0..=1.0).contains(&self.page_fraction)
    }
}

#[derive(Debug, PartialEq, Eq)]
pub enum SaveOutcome {
    Saved,
    InvalidPosition,
    UnknownBook,
}

/// Replaces the book's last position, whichever device saved it.
pub fn save(
    connection: &Connection,
    book_id: &BookId,
    position: Position,
) -> anyhow::Result<SaveOutcome> {
    if !position.is_valid() {
        return Ok(SaveOutcome::InvalidPosition);
    }
    let saved_rows = connection.execute(
        "INSERT OR REPLACE INTO last_positions (content_hash, page, page_fraction)
         SELECT content_hash, ?2, ?3 FROM books WHERE content_hash = ?1",
        params![
            book_id.as_str(),
            position.page.get(),
            position.page_fraction
        ],
    )?;
    Ok(match saved_rows {
        0 => SaveOutcome::UnknownBook,
        _ => SaveOutcome::Saved,
    })
}
