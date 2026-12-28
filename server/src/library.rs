use std::{
    collections::HashSet,
    fs::{self, File},
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};

use anyhow::Context;
use rusqlite::{
    Connection, OptionalExtension, Row, params,
    types::{FromSql, FromSqlResult, ValueRef},
};
use serde::{Deserialize, Serialize};
use walkdir::WalkDir;

use crate::{
    exercise::{self, ExerciseCounts},
    position::Position,
    progress::Progress,
    section,
};

/// Content hash of a PDF, so a renamed or moved book keeps its id.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct BookId(String);

impl BookId {
    pub fn as_str(&self) -> &str {
        &self.0
    }

    #[cfg(test)]
    pub fn from_hash(hash: &str) -> Self {
        Self(hash.to_owned())
    }
}

impl FromSql for BookId {
    fn column_result(value: ValueRef<'_>) -> FromSqlResult<Self> {
        String::column_result(value).map(Self)
    }
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Book {
    pub id: BookId,
    pub title: String,
    pub size: i64,
    pub position: Option<Position>,
    /// None until the book has sections.
    pub progress: Option<Progress>,
    /// None without exercises.
    pub exercise_counts: Option<ExerciseCounts>,
}

/// Tells whether a file changed without reading its content.
#[derive(PartialEq, Eq)]
struct Fingerprint {
    size: i64,
    modified_ms: i64,
}

impl Fingerprint {
    fn read(path: &Path) -> anyhow::Result<Self> {
        let metadata = fs::metadata(path)?;
        let modified = metadata.modified()?.duration_since(UNIX_EPOCH)?;
        Ok(Self {
            size: metadata.len().try_into()?,
            modified_ms: modified.as_millis().try_into()?,
        })
    }
}

/// Makes the database match the PDFs in `folder`. Reads only new and changed files.
pub fn scan(connection: &mut Connection, folder: &Path) -> anyhow::Result<()> {
    let relative_paths = find_pdfs(folder)
        .with_context(|| format!("scanning library {}", folder.display()))?;
    let transaction = connection.transaction()?;
    forget_missing_files(&transaction, &relative_paths)?;
    for relative_path in &relative_paths {
        let path = folder.join(relative_path);
        match identify_if_changed(&transaction, relative_path, &path) {
            Ok(Some(file)) => save_file(&transaction, relative_path, &file)?,
            Ok(None) => {}
            Err(error) => tracing::warn!("skipped {}: {error:#}", path.display()),
        }
    }
    transaction.commit()?;
    Ok(())
}

fn find_pdfs(folder: &Path) -> anyhow::Result<HashSet<String>> {
    let mut relative_paths = HashSet::new();
    for entry in WalkDir::new(folder) {
        let entry = entry?;
        if !entry.file_type().is_file() || !is_pdf(entry.path()) {
            continue;
        }
        match entry.path().strip_prefix(folder)?.to_str() {
            Some(relative_path) => {
                relative_paths.insert(relative_path.to_owned());
            }
            None => tracing::warn!("skipped {:?}: invalid name", entry.path()),
        }
    }
    Ok(relative_paths)
}

fn is_pdf(path: &Path) -> bool {
    path.extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case("pdf"))
}

fn forget_missing_files(
    connection: &Connection,
    present: &HashSet<String>,
) -> anyhow::Result<()> {
    let known: Vec<String> = connection
        .prepare("SELECT relative_path FROM book_files")?
        .query_map([], |row| row.get(0))?
        .collect::<Result<_, _>>()?;
    for relative_path in known.iter().filter(|path| !present.contains(*path)) {
        connection.execute(
            "DELETE FROM book_files WHERE relative_path = ?1",
            [relative_path],
        )?;
    }
    Ok(())
}

struct IdentifiedFile {
    book_id: BookId,
    fingerprint: Fingerprint,
}

fn identify_if_changed(
    connection: &Connection,
    relative_path: &str,
    path: &Path,
) -> anyhow::Result<Option<IdentifiedFile>> {
    // Taken before hashing, so a write during hashing shows up in the next scan.
    let fingerprint = Fingerprint::read(path)?;
    if saved_fingerprint(connection, relative_path)?.as_ref() == Some(&fingerprint) {
        return Ok(None);
    }
    let book_id = hash_content(path)?;
    Ok(Some(IdentifiedFile {
        book_id,
        fingerprint,
    }))
}

fn saved_fingerprint(
    connection: &Connection,
    relative_path: &str,
) -> rusqlite::Result<Option<Fingerprint>> {
    connection
        .query_row(
            "SELECT size, modified_ms FROM book_files WHERE relative_path = ?1",
            [relative_path],
            |row| {
                Ok(Fingerprint {
                    size: row.get(0)?,
                    modified_ms: row.get(1)?,
                })
            },
        )
        .optional()
}

fn hash_content(path: &Path) -> anyhow::Result<BookId> {
    let mut hasher = blake3::Hasher::new();
    hasher.update_reader(File::open(path)?)?;
    Ok(BookId(hasher.finalize().to_hex().to_string()))
}

/// Adds a book to the database even when it is outside the library folder.
pub fn register_book(connection: &Connection, pdf: &Path) -> anyhow::Result<BookId> {
    let book_id = hash_content(pdf)?;
    save_book(connection, &book_id)?;
    Ok(book_id)
}

fn save_book(connection: &Connection, book_id: &BookId) -> rusqlite::Result<()> {
    connection.execute("INSERT OR IGNORE INTO books VALUES (?1)", [&book_id.0])?;
    Ok(())
}

fn save_file(
    connection: &Connection,
    relative_path: &str,
    file: &IdentifiedFile,
) -> rusqlite::Result<()> {
    let IdentifiedFile {
        book_id,
        fingerprint,
    } = file;
    save_book(connection, book_id)?;
    connection.execute(
        "INSERT OR REPLACE INTO book_files
            (relative_path, content_hash, size, modified_ms)
         VALUES (?1, ?2, ?3, ?4)",
        params![
            relative_path,
            book_id.0,
            fingerprint.size,
            fingerprint.modified_ms
        ],
    )?;
    Ok(())
}

/// Books that have a file, sorted by title. Copies of one book are listed once.
pub fn list_books(connection: &Connection) -> anyhow::Result<Vec<Book>> {
    let mut progress_by_book = section::progress_by_book(connection)?;
    let mut exercise_counts_by_book = exercise::counts_by_book(connection)?;
    let mut books: Vec<Book> = connection
        .prepare(
            "SELECT content_hash, min(relative_path), size, page, page_fraction
             FROM book_files LEFT JOIN last_positions USING (content_hash)
             GROUP BY content_hash",
        )?
        .query_map([], |row| {
            let relative_path: String = row.get(1)?;
            let id = row.get(0)?;
            Ok(Book {
                progress: progress_by_book.remove(&id),
                exercise_counts: exercise_counts_by_book.remove(&id),
                id,
                title: title_from_path(&relative_path),
                size: row.get(2)?,
                position: read_position(row)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    books.sort_by_cached_key(|book| book.title.to_lowercase());
    Ok(books)
}

fn read_position(row: &Row) -> rusqlite::Result<Option<Position>> {
    let Some(page) = row.get("page")? else {
        return Ok(None);
    };
    let page_fraction = row.get("page_fraction")?;
    Ok(Some(Position {
        page,
        page_fraction,
    }))
}

fn title_from_path(relative_path: &str) -> String {
    Path::new(relative_path)
        .file_stem()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned()
}

/// Finds a file that still has the content `book_id` stands for.
pub fn find_book_file(
    connection: &Connection,
    folder: &Path,
    book_id: &BookId,
) -> anyhow::Result<Option<PathBuf>> {
    let files: Vec<(String, Fingerprint)> = connection
        .prepare(
            "SELECT relative_path, size, modified_ms
             FROM book_files WHERE content_hash = ?1 ORDER BY relative_path",
        )?
        .query_map([&book_id.0], |row| {
            let fingerprint = Fingerprint {
                size: row.get(1)?,
                modified_ms: row.get(2)?,
            };
            Ok((row.get(0)?, fingerprint))
        })?
        .collect::<Result<_, _>>()?;
    let unchanged_file = files.into_iter().find_map(|(relative_path, saved)| {
        let path = folder.join(relative_path);
        let current = Fingerprint::read(&path).ok()?;
        (current == saved).then_some(path)
    });
    Ok(unchanged_file)
}

#[cfg(test)]
mod tests {
    use tempfile::TempDir;

    use super::*;
    use crate::database::Database;

    struct TestLibrary {
        folder: TempDir,
        database: Database,
    }

    impl TestLibrary {
        fn new() -> Self {
            Self {
                folder: tempfile::tempdir().unwrap(),
                database: Database::open_in_memory().unwrap(),
            }
        }

        fn path(&self, relative_path: &str) -> PathBuf {
            self.folder.path().join(relative_path)
        }

        fn write(&self, relative_path: &str, content: &str) {
            let path = self.path(relative_path);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, content).unwrap();
        }

        async fn scan(&self) -> Vec<Book> {
            let folder = self.folder.path().to_path_buf();
            self.database
                .run(move |connection| {
                    scan(connection, &folder)?;
                    list_books(connection)
                })
                .await
                .unwrap()
        }

        async fn find(&self, book_id: &BookId) -> Option<PathBuf> {
            let folder = self.folder.path().to_path_buf();
            let book_id = book_id.clone();
            self.database
                .run(move |connection| find_book_file(connection, &folder, &book_id))
                .await
                .unwrap()
        }
    }

    fn titles(books: &[Book]) -> Vec<&str> {
        books.iter().map(|book| book.title.as_str()).collect()
    }

    #[tokio::test]
    async fn finds_pdfs_in_subfolders_and_ignores_other_files() {
        let library = TestLibrary::new();
        library.write("math/calculus.PDF", "one");
        library.write("Algorithms.pdf", "two");
        library.write("notes.txt", "three");
        assert_eq!(titles(&library.scan().await), ["Algorithms", "calculus"]);
    }

    #[tokio::test]
    async fn id_is_the_blake3_hash_of_the_content() {
        let library = TestLibrary::new();
        library.write("empty.pdf", "");
        let expected = Book {
            id: BookId(
                "af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262"
                    .to_owned(),
            ),
            title: "empty".to_owned(),
            size: 0,
            position: None,
            progress: None,
            exercise_counts: None,
        };
        assert_eq!(library.scan().await, [expected]);
    }

    #[tokio::test]
    async fn moved_book_keeps_its_id() {
        let library = TestLibrary::new();
        library.write("old.pdf", "content");
        library.write("math/other.pdf", "other");
        let before = library.scan().await;
        fs::rename(library.path("old.pdf"), library.path("math/new.pdf")).unwrap();
        let after = library.scan().await;
        assert_eq!(titles(&after), ["new", "other"]);
        assert_eq!(after[0].id, before[0].id);
    }

    #[tokio::test]
    async fn copies_are_listed_once() {
        let library = TestLibrary::new();
        library.write("a.pdf", "same");
        library.write("b.pdf", "same");
        assert_eq!(titles(&library.scan().await), ["a"]);
    }

    #[tokio::test]
    async fn deleted_book_is_not_listed() {
        let library = TestLibrary::new();
        library.write("book.pdf", "content");
        library.scan().await;
        fs::remove_file(library.path("book.pdf")).unwrap();
        assert_eq!(library.scan().await, []);
    }

    #[tokio::test]
    async fn missing_folder_does_not_forget_the_books() {
        let library = TestLibrary::new();
        library.write("book.pdf", "content");
        library.scan().await;
        let missing_folder = library.path("missing");
        let books = library
            .database
            .run(move |connection| {
                assert!(scan(connection, &missing_folder).is_err());
                list_books(connection)
            })
            .await
            .unwrap();
        assert_eq!(titles(&books), ["book"]);
    }

    #[tokio::test]
    async fn changed_file_is_not_served_under_its_old_id() {
        let library = TestLibrary::new();
        library.write("book.pdf", "first");
        let old_id = library.scan().await.remove(0).id;
        assert_eq!(library.find(&old_id).await, Some(library.path("book.pdf")));

        library.write("book.pdf", "second edition");
        assert_eq!(library.find(&old_id).await, None);

        let new_id = library.scan().await.remove(0).id;
        assert_ne!(new_id, old_id);
        assert_eq!(library.find(&new_id).await, Some(library.path("book.pdf")));
    }
}
