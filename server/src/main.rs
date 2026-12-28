mod api;
mod background;
mod backup;
mod database;
mod exercise;
mod highlight;
mod import;
mod library;
mod note;
mod passcode;
mod position;
mod progress;
mod section;
mod session;
mod web;

use std::{
    env,
    ffi::OsStr,
    io,
    net::Ipv4Addr,
    path::{Path, PathBuf},
};

use anyhow::{Context, ensure};
use clap::{Args, Parser, Subcommand};
use tokio::net::TcpListener;

use crate::{api::AppState, background::LoginStart, database::Database};

const START_IN_BACKGROUND: &str = "start-in-background";

#[derive(Parser)]
#[command(about = "Serves PDF textbooks to browsers on the home network")]
struct CommandLine {
    /// Database file [default: %LOCALAPPDATA%\textbook-manager\textbooks.db]
    #[arg(long, global = true)]
    database: Option<PathBuf>,
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Start the server
    Serve(ServeOptions),
    /// Start the server without a window, logging to server.log beside the database
    #[command(name = START_IN_BACKGROUND)]
    StartInBackground(ServeOptions),
    /// Start the server in the background at each login, with the default options
    StartAtLogin { state: LoginStart },
    /// Set the shared passcode and sign out every device
    SetPasscode,
    /// Replace the sections and exercises of a book with those in a JSON file
    Import(ImportOptions),
}

#[derive(Args)]
struct ImportOptions {
    /// The book the sections belong to
    pdf: PathBuf,
    /// The sections and exercises, in the format described in docs/import.md
    json: PathBuf,
}

#[derive(Args)]
struct ServeOptions {
    /// Folder with the PDF books, never written to
    #[arg(long, default_value = r"C:\Textbooks")]
    library: PathBuf,
    #[arg(long, default_value_t = 3000)]
    port: u16,
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt::init();
    let command_line = CommandLine::parse();
    ensure!(
        command_line.database.is_none()
            || !matches!(command_line.command, Command::StartAtLogin { .. }),
        "start-at-login always uses the default database"
    );
    let database_path = match command_line.database {
        Some(path) => path,
        None => default_database_path()?,
    };
    let database = Database::open(&database_path)
        .with_context(|| format!("opening database {}", database_path.display()))?;
    match command_line.command {
        Command::Serve(options) => serve(database, &database_path, options).await,
        Command::StartInBackground(options) => {
            start_in_background(&database, &database_path, &options).await
        }
        Command::StartAtLogin { state } => start_at_login(state),
        Command::SetPasscode => set_passcode(&database).await,
        Command::Import(options) => import_sections(&database, options).await,
    }
}

fn default_database_path() -> anyhow::Result<PathBuf> {
    let app_data = env::var_os("LOCALAPPDATA")
        .context("LOCALAPPDATA is not set, pass --database instead")?;
    Ok(Path::new(&app_data).join("textbook-manager/textbooks.db"))
}

async fn serve(
    database: Database,
    database_path: &Path,
    options: ServeOptions,
) -> anyhow::Result<()> {
    ensure_passcode_is_set(&database).await?;
    scan_library(&database, &options.library).await?;

    let listener = TcpListener::bind((Ipv4Addr::UNSPECIFIED, options.port))
        .await
        .with_context(|| format!("listening on port {}", options.port))?;
    tracing::info!("listening on http://{}", listener.local_addr()?);
    let backup_folder = database_path.with_file_name("backups");
    tokio::spawn(backup::run_daily(database.clone(), backup_folder));
    let router = api::router(AppState::new(database, options.library));
    axum::serve(listener, router).await?;
    Ok(())
}

async fn ensure_passcode_is_set(database: &Database) -> anyhow::Result<()> {
    let is_set = database
        .run(|connection| passcode::is_set(connection))
        .await?;
    ensure!(
        is_set,
        "no passcode yet, run `textbook-server set-passcode` first"
    );
    Ok(())
}

async fn start_in_background(
    database: &Database,
    database_path: &Path,
    options: &ServeOptions,
) -> anyhow::Result<()> {
    ensure_passcode_is_set(database).await?;
    let port = options.port.to_string();
    let arguments = [
        OsStr::new("--database"),
        database_path.as_os_str(),
        OsStr::new("serve"),
        OsStr::new("--library"),
        options.library.as_os_str(),
        OsStr::new("--port"),
        OsStr::new(&port),
    ];
    let log_path = database_path.with_file_name("server.log");
    background::start(&arguments, &log_path)?;
    println!("Starting on port {port}. Log: {}", log_path.display());
    Ok(())
}

fn start_at_login(state: LoginStart) -> anyhow::Result<()> {
    background::set_login_start(state, START_IN_BACKGROUND)?;
    match state {
        LoginStart::On => println!("The server will start at each login."),
        LoginStart::Off => println!("The server no longer starts at login."),
    }
    Ok(())
}

async fn scan_library(database: &Database, folder: &Path) -> anyhow::Result<()> {
    let folder = folder.to_path_buf();
    let books = database
        .run(move |connection| {
            library::scan(connection, &folder)?;
            library::list_books(connection)
        })
        .await?;
    tracing::info!("found {} books", books.len());
    Ok(())
}

async fn import_sections(
    database: &Database,
    options: ImportOptions,
) -> anyhow::Result<()> {
    let counts = database
        .run(move |connection| {
            let file = import::read_file(&options.json)
                .with_context(|| format!("reading {}", options.json.display()))?;
            import::import_sections(connection, &options.pdf, &file)
        })
        .await?;
    println!(
        "Imported {} sections and {} exercises.",
        counts.sections, counts.exercises
    );
    Ok(())
}

async fn set_passcode(database: &Database) -> anyhow::Result<()> {
    println!("New passcode:");
    let mut line = String::new();
    io::stdin()
        .read_line(&mut line)
        .context("reading the passcode")?;
    database
        .run(move |connection| passcode::set(connection, line.trim()))
        .await?;
    println!("Passcode saved. Every device has to sign in again.");
    Ok(())
}
