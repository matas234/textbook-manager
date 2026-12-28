use anyhow::ensure;
use argon2::{
    Argon2,
    password_hash::{self, PasswordHasher, PasswordVerifier, phc::PasswordHash},
};
use rusqlite::Connection;

const MIN_LENGTH: usize = 6;

#[derive(Debug, PartialEq, Eq)]
pub enum PasscodeCheck {
    Correct,
    Wrong,
}

pub fn is_set(connection: &Connection) -> anyhow::Result<bool> {
    let query = "SELECT EXISTS (SELECT 1 FROM passcode)";
    Ok(connection.query_row(query, [], |row| row.get(0))?)
}

/// Replaces the passcode and signs out every device.
pub fn set(connection: &mut Connection, passcode: &str) -> anyhow::Result<()> {
    ensure!(
        passcode.chars().count() >= MIN_LENGTH,
        "the passcode needs at least {MIN_LENGTH} characters"
    );
    let hash = Argon2::default()
        .hash_password(passcode.as_bytes())?
        .to_string();
    let transaction = connection.transaction()?;
    transaction.execute("INSERT OR REPLACE INTO passcode VALUES (1, ?1)", [hash])?;
    transaction.execute("DELETE FROM sessions", [])?;
    transaction.commit()?;
    Ok(())
}

pub fn check(connection: &Connection, passcode: &str) -> anyhow::Result<PasscodeCheck> {
    let hash: String =
        connection.query_row("SELECT hash FROM passcode", [], |row| row.get(0))?;
    let hash = PasswordHash::new(&hash)?;
    match Argon2::default().verify_password(passcode.as_bytes(), &hash) {
        Ok(()) => Ok(PasscodeCheck::Correct),
        Err(password_hash::Error::PasswordInvalid) => Ok(PasscodeCheck::Wrong),
        Err(error) => Err(error.into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{database::Database, session};

    #[tokio::test]
    async fn accepts_only_the_current_passcode() {
        let database = Database::open_in_memory().unwrap();
        database
            .run(|connection| {
                assert!(!is_set(connection)?);
                set(connection, "first one")?;
                set(connection, "second one")?;
                assert!(is_set(connection)?);
                assert_eq!(check(connection, "first one")?, PasscodeCheck::Wrong);
                assert_eq!(check(connection, "second one")?, PasscodeCheck::Correct);
                Ok(())
            })
            .await
            .unwrap();
    }

    #[tokio::test]
    async fn rejects_a_short_passcode() {
        let database = Database::open_in_memory().unwrap();
        let result = database.run(|connection| set(connection, "12345")).await;
        assert!(result.is_err());
    }

    #[tokio::test]
    async fn new_passcode_signs_out_every_device() {
        let database = Database::open_in_memory().unwrap();
        database
            .run(|connection| {
                let token = session::create(connection)?;
                assert!(session::exists(connection, &token)?);
                set(connection, "new passcode")?;
                assert!(!session::exists(connection, &token)?);
                Ok(())
            })
            .await
            .unwrap();
    }
}
