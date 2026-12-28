import * as pdfjs from "pdfjs-dist";
import { type OpenBook, PAGE_WIDTH_PX } from "./engine.ts";

type Drawing = "worker" | "main";
type Download = "whole-book" | "on-demand";

export function loadBook(
  url: string,
  drawing: Drawing,
  download: Download,
): Promise<pdfjs.PDFDocumentProxy> {
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/build/pdf.worker.min.mjs";
  if (drawing === "worker") {
    pdfjs.GlobalWorkerOptions.rendererSrc = "/pdfjs/build/pdf.renderer.min.mjs";
  }
  return pdfjs.getDocument({
    url,
    cMapUrl: "/pdfjs/cmaps/",
    standardFontDataUrl: "/pdfjs/standard_fonts/",
    wasmUrl: "/pdfjs/wasm/",
    iccUrl: "/pdfjs/iccs/",
    disableWorkerRendering: drawing === "main",
    disableAutoFetch: download === "on-demand",
    disableStream: download === "on-demand",
  }).promise;
}

export async function openWithPdfjs(
  url: string,
  drawing: Drawing,
  download: Download,
): Promise<OpenBook> {
  const book = await loadBook(url, drawing, download);
  return {
    pageCount: book.numPages,
    async renderPage(pageIndex, canvas) {
      const page = await book.getPage(pageIndex + 1);
      const scale = PAGE_WIDTH_PX / page.getViewport({ scale: 1 }).width;
      const viewport = page.getViewport({ scale });
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const task = page.render({ canvas, viewport });
      await task.promise;
      if (task.isWorkerRendering !== (drawing === "worker")) {
        throw new Error(`expected ${drawing} drawing, but PDF.js did the opposite`);
      }
    },
    async readText(pageIndex) {
      const page = await book.getPage(pageIndex + 1);
      const { items } = await page.getTextContent();
      return items.reduce((n, item) => n + ("str" in item ? item.str.length : 0), 0);
    },
  };
}
