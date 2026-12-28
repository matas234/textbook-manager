use std::{
    fs,
    path::Path,
    sync::{Arc, Mutex},
};

use anyhow::{Context, ensure};
use rusqlite::{Connection, TransactionBehavior};
use tokio::task;

/// Entry N upgrades the schema from version N. Append only, never edit an entry.
const MIGRATIONS: &[&str] = &[
    "
    CREATE TABLE books (
        content_hash TEXT PRIMARY KEY
    ) STRICT;
    CREATE TABLE book_files (
        relative_path TEXT PRIMARY KEY,
        content_hash TEXT NOT NULL REFERENCES books (content_hash),
        size INTEGER NOT NULL,
        modified_ms INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX book_files_by_content_hash ON book_files (content_hash);
    CREATE TABLE passcode (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        hash TEXT NOT NULL
    ) STRICT;
    CREATE TABLE sessions (
        token_hash TEXT PRIMARY KEY
    ) STRICT;
",
    "
    CREATE TABLE last_positions (
        content_hash TEXT PRIMARY KEY REFERENCES books (content_hash),
        page INTEGER NOT NULL,
        page_fraction REAL NOT NULL
    ) STRICT;
",
    "
    CREATE TABLE outlines (
        content_hash TEXT PRIMARY KEY REFERENCES books (content_hash),
        page_count INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE sections (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        content_hash TEXT NOT NULL REFERENCES outlines (content_hash),
        place INTEGER NOT NULL,
        title TEXT NOT NULL,
        depth INTEGER NOT NULL,
        page INTEGER NOT NULL,
        page_fraction REAL NOT NULL,
        mark TEXT CHECK (mark IN ('done', 'skipped')),
        note TEXT
    ) STRICT;
    CREATE INDEX sections_by_place ON sections (content_hash, place);
    CREATE TABLE highlights (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        content_hash TEXT NOT NULL REFERENCES books (content_hash),
        color TEXT NOT NULL,
        shape TEXT NOT NULL,
        note TEXT
    ) STRICT;
    CREATE INDEX highlights_by_content_hash ON highlights (content_hash);
",
    "
    CREATE TABLE exercises (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        section_id INTEGER NOT NULL REFERENCES sections (id) ON DELETE CASCADE,
        place INTEGER NOT NULL,
        title TEXT NOT NULL,
        page INTEGER NOT NULL,
        page_fraction REAL NOT NULL,
        mark TEXT CHECK (mark IN ('done', 'skipped'))
    ) STRICT;
    CREATE INDEX exercises_by_place ON exercises (section_id, place);
",
];

#[derive(Clone)]
pub struct Database {
    connection: Arc<Mutex<Connection>>,
}

impl Database {
    pub fn open(path: &Path) -> anyhow::Result<Self> {
        if let Some(folder) = path.parent() {
            fs::create_dir_all(folder)?;
        }
        Ok(Self::new(prepare(Connection::open(path)?)?))
    }

    #[cfg(test)]
    pub fn open_in_memory() -> anyhow::Result<Self> {
        Ok(Self::new(connect_in_memory()?))
    }

    fn new(connection: Connection) -> Self {
        Self {
            connection: Arc::new(Mutex::new(connection)),
        }
    }

    /// Runs blocking database work away from the async threads.
    pub async fn run<T, Work>(&self, work: Work) -> anyhow::Result<T>
    where
        T: Send + 'static,
        Work: FnOnce(&mut Connection) -> anyhow::Result<T> + Send + 'static,
    {
        let connection = Arc::clone(&self.connection);
        task::spawn_blocking(move || {
            work(&mut connection.lock().expect("database lock poisoned"))
        })
        .await
        .context("database work panicked")?
    }
}

fn prepare(mut connection: Connection) -> anyhow::Result<Connection> {
    connection.pragma_update(None, "journal_mode", "WAL")?;
    connection.pragma_update(None, "foreign_keys", true)?;
    // Without this, SQLite fails instead of waiting when another program writes.
    connection.set_transaction_behavior(TransactionBehavior::Immediate);
    migrate(&mut connection)?;
    Ok(connection)
}

/// For tests that need no async code.
#[cfg(test)]
pub fn connect_in_memory() -> anyhow::Result<Connection> {
    prepare(Connection::open_in_memory()?)
}

fn migrate(connection: &mut Connection) -> anyhow::Result<()> {
    let transaction = connection.transaction()?;
    let version: u32 =
        transaction.pragma_query_value(None, "user_version", |row| row.get(0))?;
    let latest_version = u32::try_from(MIGRATIONS.len())?;
    ensure!(
        version <= latest_version,
        "database version {version} is newer than this server"
    );
    for migration in MIGRATIONS.iter().skip(usize::try_from(version)?) {
        transaction.execute_batch(migration)?;
    }
    transaction.pragma_update(None, "user_version", latest_version)?;
    transaction.commit()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::{thread, time::Duration};

    use super::*;

    #[tokio::test]
    async fn reopening_keeps_the_data() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("new folder/textbooks.db");
        let database = Database::open(&path).unwrap();
        database
            .run(|connection| {
                connection.execute("INSERT INTO books VALUES ('abc')", [])?;
                Ok(())
            })
            .await
            .unwrap();
        drop(database);

        let hash: String = Database::open(&path)
            .unwrap()
            .run(|connection| {
                Ok(connection.query_row(
                    "SELECT content_hash FROM books",
                    [],
                    |row| row.get(0),
                )?)
            })
            .await
            .unwrap();
        assert_eq!(hash, "abc");
    }

    #[test]
    fn opening_waits_for_another_program_to_finish_writing() -> anyhow::Result<()> {
        let folder = tempfile::tempdir()?;
        let path = folder.path().join("textbooks.db");
        let mut writer = prepare(Connection::open(&path)?)?;
        let transaction = writer.transaction()?;
        transaction.execute("INSERT INTO books VALUES ('abc')", [])?;
        let opening = thread::spawn(move || Database::open(&path).map(drop));
        thread::sleep(Duration::from_millis(300));
        transaction.commit()?;
        opening.join().unwrap()
    }
}
