import type { OpenBook } from "./engine.ts";
import type { PdfiumReply, PdfiumRequest } from "./pdfium-messages.ts";

function ask<Type extends PdfiumReply["type"]>(
  worker: Worker,
  request: PdfiumRequest,
  expected: Type,
): Promise<Extract<PdfiumReply, { type: Type }>> {
  return new Promise((resolve, reject) => {
    worker.onerror = (event) => reject(new Error(event.message));
    worker.onmessage = ({ data }: MessageEvent<PdfiumReply>) => {
      if (data.type === expected) {
        resolve(data as Extract<PdfiumReply, { type: Type }>);
      } else {
        reject(new Error(data.type === "failed" ? data.message : `got ${data.type}`));
      }
    };
    worker.postMessage(request);
  });
}

export async function openWithPdfium(url: string): Promise<OpenBook> {
  const worker = new Worker("/pdfium-worker.js", { type: "module" });
  const { pageCount } = await ask(worker, { type: "open", id: 0, url }, "opened");
  return {
    pageCount,
    async renderPage(pageIndex, canvas) {
      const request: PdfiumRequest = { type: "render", id: 0, pageIndex };
      const { bitmap } = await ask(worker, request, "rendered");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext("bitmaprenderer")!.transferFromImageBitmap(bitmap);
    },
    async readText(pageIndex) {
      return (await ask(worker, { type: "text", id: 0, pageIndex }, "text")).length;
    },
  };
}
