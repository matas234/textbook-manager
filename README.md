# Textbook manager

A web app for reading math and CS textbooks in PDF. It runs on your Windows PC, and you
can read on any device on your home Wi-Fi.

![A book open in the reader, with progress on the left and notes on the right](docs/screenshot.png)

## Features

- Highlight text or areas of a page in five colors
- Write notes on highlights and chapters in Markdown, with LaTeX and code blocks
- Mark sections and exercises as done or skipped, and see your progress in the library
- Search in the book, follow its links and jump back
- Switch to dark mode, which keeps the colors of pictures
- Continue on your phone from the page where you stopped

The app never changes your PDFs. It stores your data in an SQLite database on your PC
and backs it up daily.

## Get started

You need Windows, [Rust](https://rustup.rs) and [Node.js](https://nodejs.org) 24. Put
your PDFs in `C:\Textbooks`, then run:

```sh
npm --prefix web ci
npm --prefix web run build
cargo run --release -- set-passcode
cargo run --release -- serve
```

Open http://localhost:3000 and sign in with the passcode. On your phone, replace
`localhost` with the IP address of your PC. The connection is plain HTTP, so use it only
on a network you trust.

If a PDF has no outline, or you want to track its exercises,
[import them from a JSON file](docs/import.md). [CLAUDE.md](CLAUDE.md) explains how to
start the server at login, run the tests and restore a backup.

## Built with

Rust, axum and SQLite on the server. Svelte 5, TypeScript and PDF.js in the browser.

The screenshot shows [Open Data Structures](https://opendatastructures.org) by Pat Morin,
licensed under [CC BY 2.5 CA](https://creativecommons.org/licenses/by/2.5/ca/).
