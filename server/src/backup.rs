use std::{
    fs::{self, OpenOptions},
    io,
    path::{Path, PathBuf},
    time::Duration,
};

use anyhow::Context;
use rusqlite::Connection;
use tokio::time;

use crate::database::Database;

const COPIES_KEPT: usize = 7;
/// Checking hourly catches up soon after the PC was off or asleep.
const CHECK_INTERVAL: Duration = Duration::from_hours(1);
const FILE_PREFIX: &str = "textbooks-";
const FILE_SUFFIX: &str = ".db";

#[derive(Debug, PartialEq, Eq)]
enum BackupOutcome {
    Created,
    AlreadyDone,
}

/// Backs the database up once per day, for as long as the server runs.
pub async fn run_daily(database: Database, folder: PathBuf) {
    let mut checks = time::interval(CHECK_INTERVAL);
    loop {
        checks.tick().await;
        let folder = folder.clone();
        let result = database
            .run(move |connection| back_up_today(connection, &folder))
            .await;
        match result {
            Ok(BackupOutcome::Created) => tracing::info!("backed up the database"),
            Ok(BackupOutcome::AlreadyDone) => {}
            Err(error) => tracing::error!("backup failed: {error:#}"),
        }
    }
}

fn back_up_today(
    connection: &Connection,
    folder: &Path,
) -> anyhow::Result<BackupOutcome> {
    let today: String =
        connection
            .query_row("SELECT date('now', 'localtime')", [], |row| row.get(0))?;
    back_up(connection, folder, &today)
}

fn back_up(
    connection: &Connection,
    folder: &Path,
    date: &str,
) -> anyhow::Result<BackupOutcome> {
    let backup = folder.join(format!("{FILE_PREFIX}{date}{FILE_SUFFIX}"));
    if backup.try_exists()? {
        return Ok(BackupOutcome::AlreadyDone);
    }
    fs::create_dir_all(folder)?;
    write_copy(connection, &backup)
        .with_context(|| format!("writing {}", backup.display()))?;
    delete_old_copies(folder).context("deleting old backups")?;
    Ok(BackupOutcome::Created)
}

/// Renames the copy once it is complete, so a crash never leaves half a backup.
fn write_copy(connection: &Connection, backup: &Path) -> anyhow::Result<()> {
    let unfinished = backup.with_extension("unfinished");
    delete_if_present(&unfinished)?;
    let unfinished_name = unfinished
        .to_str()
        .context("the backup path is not valid Unicode")?;
    connection.execute("VACUUM INTO ?1", [unfinished_name])?;
    OpenOptions::new()
        .write(true)
        .open(&unfinished)?
        .sync_all()?;
    fs::rename(&unfinished, backup)?;
    Ok(())
}

fn delete_if_present(path: &Path) -> io::Result<()> {
    match fs::remove_file(path) {
        Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error),
        _ => Ok(()),
    }
}

fn delete_old_copies(folder: &Path) -> io::Result<()> {
    let mut backups = Vec::new();
    for entry in fs::read_dir(folder)? {
        let path = entry?.path();
        if is_backup(&path) {
            backups.push(path);
        }
    }
    // The names end in ISO dates, so sorting them puts the oldest first.
    backups.sort();
    let surplus = backups.len().saturating_sub(COPIES_KEPT);
    for backup in backups.iter().take(surplus) {
        fs::remove_file(backup)?;
    }
    Ok(())
}

fn is_backup(path: &Path) -> bool {
    path.file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| {
            name.starts_with(FILE_PREFIX) && name.ends_with(FILE_SUFFIX)
        })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database;

    fn file_names(folder: &Path) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(folder)
            .unwrap()
            .map(|entry| entry.unwrap().file_name().into_string().unwrap())
            .collect();
        names.sort();
        names
    }

    #[test]
    fn backup_contains_the_data() {
        let folder = tempfile::tempdir().unwrap();
        let connection = database::connect_in_memory().unwrap();
        connection
            .execute("INSERT INTO books VALUES ('abc')", [])
            .unwrap();
        back_up(&connection, folder.path(), "2026-12-28").unwrap();

        let copy = Connection::open(folder.path().join("textbooks-2026-12-28.db"));
        let hash: String = copy
            .unwrap()
            .query_row("SELECT content_hash FROM books", [], |row| row.get(0))
            .unwrap();
        assert_eq!(hash, "abc");
    }

    #[test]
    fn second_backup_of_a_day_is_skipped() {
        let folder = tempfile::tempdir().unwrap();
        let connection = database::connect_in_memory().unwrap();
        let first = back_up(&connection, folder.path(), "2026-12-28").unwrap();
        let second = back_up(&connection, folder.path(), "2026-12-28").unwrap();
        assert_eq!(first, BackupOutcome::Created);
        assert_eq!(second, BackupOutcome::AlreadyDone);
    }

    #[test]
    fn only_the_last_seven_copies_and_other_files_stay() {
        let folder = tempfile::tempdir().unwrap();
        fs::write(folder.path().join("my notes.db"), "").unwrap();
        let connection = database::connect_in_memory().unwrap();
        for date in [
            "2026-12-25",
            "2026-12-26",
            "2026-12-27",
            "2026-12-28",
            "2026-12-29",
            "2026-12-30",
            "2026-12-31",
            "2027-01-01",
            "2027-01-02",
        ] {
            back_up(&connection, folder.path(), date).unwrap();
        }
        assert_eq!(
            file_names(folder.path()),
            [
                "my notes.db",
                "textbooks-2026-12-27.db",
                "textbooks-2026-12-28.db",
                "textbooks-2026-12-29.db",
                "textbooks-2026-12-30.db",
                "textbooks-2026-12-31.db",
                "textbooks-2027-01-01.db",
                "textbooks-2027-01-02.db",
            ]
        );
    }

    #[test]
    fn leftover_of_a_crashed_backup_is_replaced() {
        let folder = tempfile::tempdir().unwrap();
        let leftover = folder.path().join("textbooks-2026-12-28.unfinished");
        fs::write(leftover, "half a database").unwrap();
        let connection = database::connect_in_memory().unwrap();
        back_up(&connection, folder.path(), "2026-12-28").unwrap();
        assert_eq!(file_names(folder.path()), ["textbooks-2026-12-28.db"]);
    }
}
