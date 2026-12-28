import * as pdfjs from "pdfjs-dist";
import { loadBook } from "./pdfjs-engine.ts";

export type TextLayerMode = "with-text" | "without-text";

export interface ScrollTimings {
  frameMs: number[];
  blankFrames: number;
  pagesPassed: number;
  mostSpansOnPage: number;
  layerMs: number[];
}

const PAGE_WIDTH_CSS_PX = 800;
const PIXEL_RATIO = 2;
const PAGE_GAP_PX = 10;
const PAGES_DRAWN_AHEAD = 2;
const SCROLL_PX_PER_SECOND = 3000;
const SCROLL_SECONDS = 4;

type Slot = { element: HTMLDivElement; state: "empty" | "drawing" | "drawn" };

async function drawPage(
  book: pdfjs.PDFDocumentProxy,
  pageIndex: number,
  slot: Slot,
  mode: TextLayerMode,
  layerMs: number[],
): Promise<void> {
  slot.state = "drawing";
  const page = await book.getPage(pageIndex + 1);
  const scale = PAGE_WIDTH_CSS_PX / page.getViewport({ scale: 1 }).width;
  const canvas = document.createElement("canvas");
  const drawn = page.getViewport({ scale: scale * PIXEL_RATIO });
  canvas.width = Math.round(drawn.width);
  canvas.height = Math.round(drawn.height);
  canvas.style.width = `${PAGE_WIDTH_CSS_PX}px`;
  await page.render({ canvas, viewport: drawn }).promise;
  slot.element.replaceChildren(canvas);
  slot.state = "drawn";
  if (mode === "without-text") return;

  const container = document.createElement("div");
  container.className = "textLayer";
  container.style.setProperty("--total-scale-factor", String(scale));
  slot.element.append(container);
  const textContentSource = await page.getTextContent();
  const viewport = page.getViewport({ scale });
  const start = performance.now();
  await new pdfjs.TextLayer({ textContentSource, container, viewport }).render();
  layerMs.push(performance.now() - start);
}

function addSlots(pageCount: number, pageHeight: number): Slot[] {
  const slots = Array.from({ length: pageCount }, (): Slot => {
    const element = document.createElement("div");
    element.style.cssText = `position: relative; width: ${PAGE_WIDTH_CSS_PX}px;
      height: ${pageHeight}px; margin-bottom: ${PAGE_GAP_PX}px; overflow: hidden`;
    return { element, state: "empty" };
  });
  document.body.replaceChildren(...slots.map((slot) => slot.element));
  return slots;
}

function nextFrame(): Promise<number> {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

export async function timeScroll(
  url: string,
  mode: TextLayerMode,
): Promise<ScrollTimings> {
  const book = await loadBook(url, "worker", "whole-book");
  const firstPage = (await book.getPage(1)).getViewport({ scale: 1 });
  const pageHeight = (PAGE_WIDTH_CSS_PX * firstPage.height) / firstPage.width;
  const slots = addSlots(book.numPages, pageHeight);
  const slotHeight = pageHeight + PAGE_GAP_PX;
  const startPage = Math.floor(book.numPages / 3);
  const layerMs: number[] = [];

  const drawAround = (current: number) =>
    Promise.all(
      slots.map((slot, pageIndex) => {
        const isNear = Math.abs(pageIndex - current) <= PAGES_DRAWN_AHEAD;
        if (isNear && slot.state === "empty") {
          return drawPage(book, pageIndex, slot, mode, layerMs);
        }
        if (!isNear && slot.state === "drawn") {
          slot.element.replaceChildren();
          slot.state = "empty";
        }
      }),
    );

  scrollTo(0, startPage * slotHeight);
  await drawAround(startPage);
  layerMs.length = 0;

  const frameMs: number[] = [];
  let blankFrames = 0;
  let mostSpansOnPage = 0;
  let current = startPage;
  const start = await nextFrame();
  let previous = start;
  while (previous - start < SCROLL_SECONDS * 1000) {
    const now = await nextFrame();
    frameMs.push(now - previous);
    previous = now;
    const distance = ((now - start) / 1000) * SCROLL_PX_PER_SECOND;
    scrollTo(0, startPage * slotHeight + distance);
    current = Math.floor((scrollY + innerHeight / 2) / slotHeight);
    void drawAround(current);
    if (slots[current].state !== "drawn") blankFrames++;
    const spans = slots[current].element.querySelectorAll("span").length;
    mostSpansOnPage = Math.max(mostSpansOnPage, spans);
  }
  const pagesPassed = current - startPage;
  return { frameMs, blankFrames, pagesPassed, mostSpansOnPage, layerMs };
}
