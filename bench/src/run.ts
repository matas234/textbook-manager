import { build } from "esbuild";
import { readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { type Browser, launch, type Page } from "puppeteer-core";
import type { EngineName, PageTimings } from "./engine.ts";
import type { ScrollTimings, TextLayerMode } from "./scroll.ts";
import { type BenchServer, startServer } from "./server.ts";

const BROWSERS = {
  firefox: "C:/Program Files/Mozilla Firefox/firefox.exe",
  edge: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
};
const ENGINES: EngineName[] = [
  "pdfium",
  "pdfjs-worker",
  "pdfjs-on-demand",
  "pdfjs-main",
];
const TEXT_LAYER_MODES: TextLayerMode[] = ["without-text", "with-text"];
const LATE_FRAME_MS = 25;
const ROOT = join(import.meta.dirname, "..");
const DIST = join(ROOT, "dist");

type BrowserName = keyof typeof BROWSERS;
type Row = Record<string, string | number>;

interface BenchResult {
  engine: EngineName;
  firstPageMs: number;
  firstPageBytes: number;
  pages: PageTimings;
}

async function bundlePages(): Promise<void> {
  await build({
    entryPoints: {
      page: join(ROOT, "src/page.ts"),
      "pdfium-worker": join(ROOT, "src/pdfium-worker.ts"),
    },
    outdir: DIST,
    bundle: true,
    minify: true,
    format: "esm",
    conditions: ["browser"],
  });
  const html = `<!doctype html>
    <link rel="stylesheet" href="/pdfjs/web/pdf_viewer.css">
    <script type="module" src="/page.js"></script>`;
  await writeFile(join(DIST, "index.html"), html);
}

function percentile(values: number[], fraction: number): number {
  const sorted = values.toSorted((a, b) => a - b);
  return Math.round(sorted[Math.floor((sorted.length - 1) * fraction)]);
}

function summarize(book: string, result: BenchResult): Row {
  const { pages } = result;
  return {
    book,
    engine: result.engine,
    "first page ms": Math.round(result.firstPageMs),
    "first page MB": Math.round(result.firstPageBytes / 1e5) / 10,
    "page median": percentile(pages.renderMs, 0.5),
    "page p95": percentile(pages.renderMs, 0.95),
    "page max": percentile(pages.renderMs, 1),
    "longest freeze": Math.round(pages.longestFreezeMs),
    "total freeze": Math.round(pages.totalFreezeMs),
    "text median": percentile(pages.textMs, 0.5),
    "text chars": pages.textLength,
  };
}

async function openBenchPage(browser: Browser, server: BenchServer): Promise<Page> {
  const page = await browser.newPage();
  await page.goto(`${server.origin}/index.html`);
  await page.waitForFunction("window.timePages !== undefined");
  return page;
}

async function runScroll(
  browser: Browser,
  server: BenchServer,
  mode: TextLayerMode,
  book: string,
): Promise<Row> {
  const page = await openBenchPage(browser, server);
  const bookUrl = `/books/${encodeURIComponent(book)}`;
  const call = `timeScroll(${JSON.stringify(bookUrl)}, ${JSON.stringify(mode)})`;
  const result = (await page.evaluate(call)) as ScrollTimings;
  await page.close();
  return {
    book,
    mode,
    pages: result.pagesPassed,
    frames: result.frameMs.length,
    "frame median": percentile(result.frameMs, 0.5),
    "late frames": result.frameMs.filter((ms) => ms > LATE_FRAME_MS).length,
    "worst frame": percentile(result.frameMs, 1),
    "blank frames": result.blankFrames,
    "most spans": result.mostSpansOnPage,
    "layer median": result.layerMs.length ? percentile(result.layerMs, 0.5) : "-",
    "layer max": result.layerMs.length ? percentile(result.layerMs, 1) : "-",
  };
}

async function runEngine(
  browser: Browser,
  server: BenchServer,
  engine: EngineName,
  book: string,
): Promise<BenchResult> {
  const page = await openBenchPage(browser, server);
  const bookUrl = `/books/${encodeURIComponent(book)}`;
  const open = `openFirstPage(${JSON.stringify(engine)}, ${JSON.stringify(bookUrl)})`;
  server.takePdfBytesSent();
  const firstPageMs = (await page.evaluate(open)) as number;
  const firstPageBytes = server.takePdfBytesSent();
  const pages = (await page.evaluate("timePages()")) as PageTimings;
  await page.close();
  return { engine, firstPageMs, firstPageBytes, pages };
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      books: { type: "string", default: "C:/Textbooks" },
      browser: { type: "string", default: "firefox" },
      engines: { type: "string", default: ENGINES.join(",") },
      mbps: { type: "string", default: "Infinity" },
      test: { type: "string", default: "pages" },
      reverse: { type: "boolean", default: false },
    },
  });
  if (!(values.browser in BROWSERS)) throw new Error("--browser firefox or edge");
  const wanted = values.engines.split(",");
  const engines = ENGINES.filter((engine) => wanted.includes(engine));
  if (engines.length === 0) throw new Error(`--engines ${ENGINES.join(",")}`);
  const browserName = values.browser as BrowserName;
  const books = (await readdir(values.books)).filter((name) => name.endsWith(".pdf"));
  if (books.length === 0) throw new Error(`no PDFs in ${values.books}`);

  await bundlePages();
  const folders = {
    "/books/": values.books,
    "/pdfjs/": join(ROOT, "node_modules/pdfjs-dist"),
    "/pdfium/": join(ROOT, "node_modules/@embedpdf/pdfium/dist"),
    "/": DIST,
  };
  const server = await startServer(folders, Number(values.mbps));
  const browser = await launch({
    browser: browserName === "firefox" ? "firefox" : "chrome",
    executablePath: BROWSERS[browserName],
    headless: true,
  });
  try {
    console.log(await browser.version());
    const rows: Row[] = [];
    for (const book of books) {
      if (values.test === "scroll") {
        for (const mode of TEXT_LAYER_MODES) {
          rows.push(await runScroll(browser, server, mode, book));
        }
        continue;
      }
      for (const engine of values.reverse ? engines.toReversed() : engines) {
        rows.push(summarize(book, await runEngine(browser, server, engine, book)));
      }
    }
    console.table(rows);
  } finally {
    await browser.close();
    server.close();
  }
}

await main();
