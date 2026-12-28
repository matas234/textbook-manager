# Textbook manager: decisions and plan

A web app for reading math and CS textbooks in PDF, with highlights, notes and
progress tracking. Performance comes first, staying lightweight second.

## Setup

- One user. The Rust server runs on this PC, and the PC and phone connect over home
  Wi-Fi. Firefox is the main browser.
- Books stay in `C:\Textbooks`. The app never changes the PDFs.
- A book is recognized by its content hash, so a renamed or moved file keeps its data.
- One shared passcode, entered once per device. It travels over plain HTTP.
- SQLite database, backed up daily, last 7 copies kept. The copies are on the same disk,
  so they don't help if the disk fails.
- No scanned books, no built-in AI and no API calls.

## Version one

- Library with progress bars
- Reader: continuous scroll, outline, links, jump-back, search in the book, dark mode
- Text and area highlights in named colors
- Notes on highlights and per chapter: Markdown, LaTeX, code blocks, in a side panel
- Sections and exercises marked done or skipped
- Phone: read, mark progress, view and write notes. No creating highlights.
- `import` command that takes sections and exercises as JSON, written by a local Claude

## Progress rules

- Sections come from the PDF outline, with manual editing and import as fallbacks.
- Sections are marked by hand. A chapter mark applies to its unmarked sections.
- Sections count by page length.
- Skipped counts as complete: `[done 60%][skipped 30%] 90%`.
- Exercises have their own bar: `12 done, 3 skipped, of 45`.
- Each book has one last position shared by all devices. The latest one wins.

## Stack

- Server: Rust (MSVC toolchain), axum, tokio, tower-http, rusqlite, serde, anyhow,
  argon2, axum-extra, blake3, rust-embed, clap, tracing. Follow the
  `rust-best-practices` skill from the beautiful-rust plugin.
- Browser: Svelte 5, SvelteKit, TypeScript, markdown-it, KaTeX. SvelteKit builds static
  files that the Rust server serves, so Node only runs during development. The page
  view is plain TypeScript.
- PDF engine: PDF.js (`pdfjs-dist`), drawing in its renderer worker, with its text layer
  for selection. Draw the next pages before the reader reaches them.

## PDF engine test

Run on 2026-12-28 with `bench/`: 25 pages per book, drawn 1600 px wide. Times in ms,
Firefox 162, first run.

| Book | Engine | First page | Page median | Page p95 |
|---|---|---|---|---|
| Calculus, 52 MB | PDFium | 318 | 38 | 46 |
| | PDF.js in a worker | 433 | 40 | 58 |
| Math for ML, 18 MB | PDFium | 710 | 33 | 79 |
| | PDF.js in a worker | 2166 | 40 | 132 |
| Open Data Structures, 1.5 MB | PDFium | 110 | 31 | 38 |
| | PDF.js in a worker | 190 | 34 | 45 |

- PDFium was faster on heavy pages and on opening the ML book. We chose PDF.js because
  selection, copy, links and phone selection handles come ready-made, it downloads about
  0.5 MB plus the renderer instead of 2.1 MB, and Mozilla maintains it.
- PDF.js drawing on the main thread froze Edge for up to 139 ms, so keep the worker on.
- Scrolling 3000 px/s with two pages drawn ahead showed no blank pages. With the text
  layer on, neither Firefox nor Edge had a frame over 25 ms. Building a layer took at
  most 10 ms.
- The 52 MB book took about 7 s to open on simulated Wi-Fi with either engine. Fetching
  only the needed parts didn't help. The phone should cache opened books.
- Not measured: memory use, a real phone. The slow first page of the ML book in PDF.js
  (2.2 s) is unexplained.

## Build order

1. Server: scan the library, serve books, database, passcode
2. Library page and reader: scrolling, zoom, outline, links, last position
3. Sections and progress, `import` command
4. Text and area highlights
5. Notes
6. Exercises
7. Search in the book, dark mode, phone layout
8. Single executable, daily backup, start at login

## Known issues

- Book text looks blurry in dark mode. PDF.js draws it with ClearType, and the dark
  filter in `book-view.css` turns the colored letter edges into orange and blue halos
  and dims thin strokes. PDF.js has no option for this while drawing in its worker.
  Rejected fixes: a greyscale filter, which loses the colors of diagrams, and drawing at
  double resolution, which is slower and untested.

## Undecided

Search across books, note export, highlights in a PDF copy, highlighting on the phone,
statistics, flashcards, copying code with indentation.
