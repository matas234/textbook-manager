# Textbook manager

Rust server in `server/`. Svelte 5, SvelteKit and TypeScript app in `web/`. Read
`docs/plan.md` before adding a feature: it lists what is decided and what is not.

## Run the server
Set the passcode once, then start it on port 3000:

```sh
cargo run -- set-passcode
cargo run --release -- serve
```

`cargo run -- import <pdf> <json>` replaces the sections and exercises of a book. The file
format is in `docs/import.md`.

For trying things out, pass `--database` and `--library` with temporary paths.

## Run the app
With the server running, start the app in `web/` and open the address it prints. It
passes `/api` on to port 3000, or to `SERVER_ORIGIN` if that is set:

```sh
npm run dev
```

`npm test` also runs the Playwright tests in `web/e2e`. They build the app and start
their own server on port 3100 with a temporary library and generated PDFs.

## Install
Release builds contain the app from `web/build`, so build that first. Debug builds read
it from disk. In PowerShell:

```powershell
npm --prefix web run build
cargo build --release
$program = "$env:LOCALAPPDATA\textbook-manager\textbook-server.exe"
Copy-Item target\release\textbook-server.exe $program
& $program start-at-login on
& $program start-in-background
```

Before copying a new version, stop the old one with `Stop-Process -Name textbook-server`.
`start-at-login off` removes the login entry.

The server writes `server.log` and the daily `backups/` beside the database, in
`%LOCALAPPDATA%\textbook-manager`. To restore a backup, stop the server, delete
`textbooks.db-wal` and `textbooks.db-shm`, and copy the backup over `textbooks.db`.

## Checks
After changing the server, fix everything these report:

```sh
cargo fmt
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
```

After changing the app, run `svelte-autofixer` on each edited Svelte file until it
reports no issues. Then, in `web/`:

```sh
npm run format
npm run check
npm run lint
npm test
```

A Stop hook blocks finishing while Clippy, `check` or `lint` fails.

## Rust
- Add dependencies with `cargo add`, never by writing a version from memory. Check that
  an unfamiliar crate exists and is maintained first.
- `rusqlite` and file reads block. In async code, run them with `spawn_blocking`.
- Fix a lint instead of silencing it. If it is wrong, use `#[expect]` with a reason.
- When an internal API does not fit, change it instead of working around it.
- Tests use expected values written by hand, not computed the way the code does.
- Never write to `C:\Textbooks`. Tests use temporary folders.

## Svelte
- Look up unfamiliar Svelte or SvelteKit APIs with the Svelte MCP `get-documentation`
  tool instead of relying on memory.
- Use runes only. No Svelte 4 syntax: no `export let`, `$:`, `on:click` or `<slot>`.
- Compute values with `$derived`. Use `$effect` only as a last resort, and never to
  update state.
- Assume props change: derive values from them with `$derived`.
- Key every `{#each}` with a unique id, never the index.
- Share state with `createContext` or classes with `$state` fields, not stores.
