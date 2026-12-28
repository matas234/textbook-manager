use rusqlite::Connection;

/// Creates a session and returns its token. The database keeps only the token's hash.
pub fn create(connection: &Connection) -> anyhow::Result<String> {
    let mut secret = [0; blake3::OUT_LEN];
    getrandom::fill(&mut secret)?;
    let token = blake3::Hash::from_bytes(secret).to_hex().to_string();
    connection.execute("INSERT INTO sessions VALUES (?1)", [hash_token(&token)])?;
    Ok(token)
}

pub fn exists(connection: &Connection, token: &str) -> anyhow::Result<bool> {
    let query = "SELECT EXISTS (SELECT 1 FROM sessions WHERE token_hash = ?1)";
    Ok(connection.query_row(query, [hash_token(token)], |row| row.get(0))?)
}

fn hash_token(token: &str) -> String {
    blake3::hash(token.as_bytes()).to_hex().to_string()
}
