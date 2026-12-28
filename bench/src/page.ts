import type { EngineName, OpenBook, PageTimings } from "./engine.ts";
import { openWithPdfium } from "./pdfium-engine.ts";
import { openWithPdfjs } from "./pdfjs-engine.ts";
import { timeScroll } from "./scroll.ts";

const SAMPLED_PAGES = 25;
const FREEZE_THRESHOLD_MS = 50;

function openBook(engine: EngineName, url: string): Promise<OpenBook> {
  switch (engine) {
    case "pdfium":
      return openWithPdfium(url);
    case "pdfjs-worker":
      return openWithPdfjs(url, "worker", "whole-book");
    case "pdfjs-on-demand":
      return openWithPdfjs(url, "worker", "on-demand");
    case "pdfjs-main":
      return openWithPdfjs(url, "main", "whole-book");
  }
}

function watchForFreezes(): () => { longest: number; total: number } {
  let previous = performance.now();
  let longest = 0;
  let total = 0;
  const timer = setInterval(() => {
    const now = performance.now();
    const gap = now - previous;
    longest = Math.max(longest, gap);
    total += Math.max(0, gap - FREEZE_THRESHOLD_MS);
    previous = now;
  }, 4);
  return () => {
    clearInterval(timer);
    return { longest, total };
  };
}

// Reading a pixel back makes the browser finish any drawing it has put off.
function finishDrawing(canvas: HTMLCanvasElement): void {
  const probe = new OffscreenCanvas(1, 1).getContext("2d", {
    willReadFrequently: true,
  })!;
  probe.drawImage(canvas, 0, 0, 1, 1);
  probe.getImageData(0, 0, 1, 1);
}

async function drawAndShow(book: OpenBook, pageIndex: number): Promise<void> {
  const canvas = document.createElement("canvas");
  canvas.style.width = "800px";
  await book.renderPage(pageIndex, canvas);
  finishDrawing(canvas);
  document.body.replaceChildren(canvas);
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

async function timeEach(
  pages: number[],
  work: (pageIndex: number) => Promise<void>,
): Promise<number[]> {
  const durations: number[] = [];
  for (const pageIndex of pages) {
    const start = performance.now();
    await work(pageIndex);
    durations.push(performance.now() - start);
  }
  return durations;
}

let book: OpenBook;

async function openFirstPage(engine: EngineName, url: string): Promise<number> {
  const start = performance.now();
  book = await openBook(engine, url);
  await drawAndShow(book, 0);
  return performance.now() - start;
}

async function timePages(): Promise<PageTimings> {
  const step = book.pageCount / (SAMPLED_PAGES + 1);
  const pages = Array.from({ length: SAMPLED_PAGES }, (_, i) =>
    Math.floor((i + 1) * step),
  );
  const stopWatching = watchForFreezes();
  const renderMs = await timeEach(pages, (page) => drawAndShow(book, page));
  const freezes = stopWatching();

  let textLength = 0;
  const textMs = await timeEach(pages, async (page) => {
    textLength += await book.readText(page);
  });
  return {
    renderMs,
    textMs,
    textLength,
    longestFreezeMs: freezes.longest,
    totalFreezeMs: freezes.total,
  };
}

Object.assign(window, { openFirstPage, timePages, timeScroll });
