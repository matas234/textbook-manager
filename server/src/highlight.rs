use std::num::NonZeroU32;

use rusqlite::{
    Connection, Row, ToSql, params,
    types::{Assign, FromSql, FromSqlError, FromSqlResult, Type, ValueRef},
};
use serde::{Deserialize, Serialize};

use crate::{library::BookId, note};

/// Browsers add up fractions, which can end a little past the page.
const ROUNDING_TOLERANCE: f64 = 1e-6;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct HighlightId(i64);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Color {
    Yellow,
    Green,
    Blue,
    Pink,
    Orange,
}

impl ToSql for Color {
    fn to_sql(&self, target: Assign<'_>) -> rusqlite::Result<()> {
        match self {
            Self::Yellow => "yellow",
            Self::Green => "green",
            Self::Blue => "blue",
            Self::Pink => "pink",
            Self::Orange => "orange",
        }
        .to_sql(target)
    }
}

impl FromSql for Color {
    fn column_result(value: ValueRef<'_>) -> FromSqlResult<Self> {
        match value.as_str()? {
            "yellow" => Ok(Self::Yellow),
            "green" => Ok(Self::Green),
            "blue" => Ok(Self::Blue),
            "pink" => Ok(Self::Pink),
            "orange" => Ok(Self::Orange),
            _ => Err(FromSqlError::InvalidType),
        }
    }
}

/// A box on a page, in fractions of the page's width and height.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct PageBox {
    pub page: NonZeroU32,
    pub left: f64,
    pub top: f64,
    pub width: f64,
    pub height: f64,
}

impl PageBox {
    fn is_valid(&self) -> bool {
        let fits = |start: f64, length: f64| {
            start >= 0.0 && length > 0.0 && start + length <= 1.0 + ROUNDING_TOLERANCE
        };
        fits(self.left, self.width) && fits(self.top, self.height)
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Shape {
    /// One box per line of text.
    Text { text: String, boxes: Vec<PageBox> },
    Area {
        #[serde(rename = "box")]
        area: PageBox,
    },
}

impl Shape {
    fn is_valid(&self) -> bool {
        match self {
            Self::Text { text, boxes } => {
                !text.trim().is_empty()
                    && !boxes.is_empty()
                    && boxes.iter().all(PageBox::is_valid)
            }
            Self::Area { area } => area.is_valid(),
        }
    }
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Highlight {
    pub id: HighlightId,
    pub color: Color,
    pub shape: Shape,
    pub note: Option<String>,
}

#[derive(Debug, PartialEq)]
pub enum CreateOutcome {
    Created(Highlight),
    InvalidShape,
    UnknownBook,
}

#[derive(Debug, PartialEq, Eq)]
pub enum ChangeOutcome {
    Changed,
    UnknownHighlight,
}

pub fn list(
    connection: &Connection,
    book_id: &BookId,
) -> anyhow::Result<Vec<Highlight>> {
    let highlights = connection
        .prepare(
            "SELECT id, color, shape, note
             FROM highlights WHERE content_hash = ?1 ORDER BY id",
        )?
        .query_map([book_id.as_str()], read_highlight)?
        .collect::<Result<_, _>>()?;
    Ok(highlights)
}

fn read_highlight(row: &Row) -> rusqlite::Result<Highlight> {
    let shape: String = row.get(2)?;
    let shape = serde_json::from_str(&shape).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(2, Type::Text, Box::new(error))
    })?;
    Ok(Highlight {
        id: HighlightId(row.get(0)?),
        color: row.get(1)?,
        shape,
        note: row.get(3)?,
    })
}

pub fn create(
    connection: &Connection,
    book_id: &BookId,
    color: Color,
    shape: Shape,
) -> anyhow::Result<CreateOutcome> {
    if !shape.is_valid() {
        return Ok(CreateOutcome::InvalidShape);
    }
    let saved_rows = connection.execute(
        "INSERT INTO highlights (content_hash, color, shape)
         SELECT content_hash, ?2, ?3 FROM books WHERE content_hash = ?1",
        params![book_id.as_str(), color, serde_json::to_string(&shape)?],
    )?;
    if saved_rows == 0 {
        return Ok(CreateOutcome::UnknownBook);
    }
    Ok(CreateOutcome::Created(Highlight {
        id: HighlightId(connection.last_insert_rowid()),
        color,
        shape,
        note: None,
    }))
}

pub fn set_color(
    connection: &Connection,
    id: HighlightId,
    color: Color,
) -> anyhow::Result<ChangeOutcome> {
    let changed_rows = connection.execute(
        "UPDATE highlights SET color = ?2 WHERE id = ?1",
        params![id.0, color],
    )?;
    Ok(change_outcome(changed_rows))
}

pub fn set_note(
    connection: &Connection,
    id: HighlightId,
    note: String,
) -> anyhow::Result<ChangeOutcome> {
    let changed_rows = connection.execute(
        "UPDATE highlights SET note = ?2 WHERE id = ?1",
        params![id.0, note::none_if_blank(note)],
    )?;
    Ok(change_outcome(changed_rows))
}

pub fn delete(
    connection: &Connection,
    id: HighlightId,
) -> anyhow::Result<ChangeOutcome> {
    let changed_rows =
        connection.execute("DELETE FROM highlights WHERE id = ?1", [id.0])?;
    Ok(change_outcome(changed_rows))
}

fn change_outcome(changed_rows: usize) -> ChangeOutcome {
    match changed_rows {
        0 => ChangeOutcome::UnknownHighlight,
        _ => ChangeOutcome::Changed,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database;

    fn page_box(left: f64, width: f64) -> PageBox {
        PageBox {
            page: NonZeroU32::MIN,
            left,
            top: 0.1,
            width,
            height: 0.05,
        }
    }

    fn library_with_a_book() -> anyhow::Result<(Connection, BookId)> {
        let connection = database::connect_in_memory()?;
        connection.execute("INSERT INTO books VALUES ('abc')", [])?;
        Ok((connection, BookId::from_hash("abc")))
    }

    #[test]
    fn highlight_can_be_recolored_annotated_and_deleted() -> anyhow::Result<()> {
        let (connection, book_id) = &library_with_a_book()?;
        let shape = Shape::Text {
            text: "a theorem".to_owned(),
            boxes: vec![page_box(0.1, 0.5), page_box(0.1, 0.2)],
        };
        let outcome = create(connection, book_id, Color::Yellow, shape.clone())?;
        let CreateOutcome::Created(created) = outcome else {
            panic!("not created: {outcome:?}");
        };
        assert_eq!(list(connection, book_id)?, [created]);

        let id = list(connection, book_id)?[0].id;
        set_color(connection, id, Color::Blue)?;
        set_note(connection, id, "why?".to_owned())?;
        let changed = Highlight {
            id,
            color: Color::Blue,
            shape,
            note: Some("why?".to_owned()),
        };
        assert_eq!(list(connection, book_id)?, [changed]);

        assert_eq!(delete(connection, id)?, ChangeOutcome::Changed);
        assert_eq!(list(connection, book_id)?, []);
        assert_eq!(delete(connection, id)?, ChangeOutcome::UnknownHighlight);
        Ok(())
    }

    #[test]
    fn impossible_shapes_are_rejected() -> anyhow::Result<()> {
        let (connection, book_id) = &library_with_a_book()?;
        for shape in [
            Shape::Area {
                area: page_box(0.8, 0.3),
            },
            Shape::Area {
                area: page_box(0.8, 0.0),
            },
            Shape::Text {
                text: "no boxes".to_owned(),
                boxes: vec![],
            },
            Shape::Text {
                text: " ".to_owned(),
                boxes: vec![page_box(0.1, 0.5)],
            },
        ] {
            let outcome = create(connection, book_id, Color::Pink, shape)?;
            assert_eq!(outcome, CreateOutcome::InvalidShape);
        }
        Ok(())
    }
}
