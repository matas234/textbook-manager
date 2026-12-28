use std::{
    env, ffi::OsStr, fs::File, io, os::windows::process::CommandExt, path::Path,
    process,
};

use anyhow::Context;
use clap::ValueEnum;
use winreg::{RegKey, enums::HKEY_CURRENT_USER};

/// `CREATE_NO_WINDOW` in the Windows API.
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const LOGIN_ENTRIES_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const LOGIN_ENTRY_NAME: &str = "Textbook manager";

#[derive(Clone, Copy, ValueEnum)]
pub enum LoginStart {
    On,
    Off,
}

/// Starts this program again without a window, writing its output to the log file.
pub fn start<Argument: AsRef<OsStr>>(
    arguments: &[Argument],
    log_path: &Path,
) -> anyhow::Result<()> {
    let log = File::options()
        .create(true)
        .append(true)
        .open(log_path)
        .with_context(|| format!("opening {}", log_path.display()))?;
    process::Command::new(env::current_exe()?)
        .args(arguments)
        .env("NO_COLOR", "1")
        .stdin(process::Stdio::null())
        .stdout(log.try_clone()?)
        .stderr(log)
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .context("starting the server")?;
    Ok(())
}

/// Adds or removes the login entry that runs this program with `subcommand`.
pub fn set_login_start(
    login_start: LoginStart,
    subcommand: &str,
) -> anyhow::Result<()> {
    let (entries, _) =
        RegKey::predef(HKEY_CURRENT_USER).create_subkey(LOGIN_ENTRIES_KEY)?;
    match login_start {
        LoginStart::On => {
            let program = env::current_exe()?;
            let command = format!("\"{}\" {subcommand}", program.display());
            entries.set_value(LOGIN_ENTRY_NAME, &command)?;
        }
        LoginStart::Off => match entries.delete_value(LOGIN_ENTRY_NAME) {
            Err(error) if error.kind() != io::ErrorKind::NotFound => {
                return Err(error.into());
            }
            _ => {}
        },
    }
    Ok(())
}
