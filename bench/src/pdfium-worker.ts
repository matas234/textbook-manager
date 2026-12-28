import { init, type WrappedPdfiumModule } from "@embedpdf/pdfium";
import { PAGE_WIDTH_PX } from "./engine.ts";
import type { PdfiumReply, PdfiumRequest } from "./pdfium-messages.ts";

const BGRA_FORMAT = 4;
const DRAW_ANNOTATIONS = 0x01;
const REVERSE_BYTE_ORDER = 0x10;
const WHITE = 0xffffffff;

// The package leaves its Emscripten memory view out of its types.
type Engine = WrappedPdfiumModule & { pdfium: { HEAPU8: Uint8Array<ArrayBuffer> } };

let engine: Engine;
let book: number;

async function openBook(url: string): Promise<number> {
  const [wasmBinary, bytes] = await Promise.all([
    fetch("/pdfium/pdfium.wasm").then((response) => response.arrayBuffer()),
    fetch(url).then((response) => response.arrayBuffer()),
  ]);
  engine = (await init({ wasmBinary })) as Engine;
  engine.PDFiumExt_Init();
  const pointer = engine.pdfium.wasmExports.malloc(bytes.byteLength);
  engine.pdfium.HEAPU8.set(new Uint8Array(bytes), pointer);
  book = engine.FPDF_LoadMemDocument(pointer, bytes.byteLength, "");
  if (book === 0) throw new Error(`PDFium could not open ${url}`);
  return engine.FPDF_GetPageCount(book);
}

async function renderPage(pageIndex: number): Promise<ImageBitmap> {
  const page = engine.FPDF_LoadPage(book, pageIndex);
  const width = PAGE_WIDTH_PX;
  const height = Math.round(
    (width * engine.FPDF_GetPageHeightF(page)) / engine.FPDF_GetPageWidthF(page),
  );
  const stride = width * 4;
  const pixels = engine.pdfium.wasmExports.malloc(stride * height);
  const bitmap = engine.FPDFBitmap_CreateEx(width, height, BGRA_FORMAT, pixels, stride);
  engine.FPDFBitmap_FillRect(bitmap, 0, 0, width, height, WHITE);
  const flags = DRAW_ANNOTATIONS | REVERSE_BYTE_ORDER;
  engine.FPDF_RenderPageBitmap(bitmap, page, 0, 0, width, height, 0, flags);
  const copy = new Uint8ClampedArray(
    engine.pdfium.HEAPU8.slice(pixels, pixels + stride * height).buffer,
  );
  engine.FPDFBitmap_Destroy(bitmap);
  engine.pdfium.wasmExports.free(pixels);
  engine.FPDF_ClosePage(page);
  return createImageBitmap(new ImageData(copy, width, height));
}

function readText(pageIndex: number): number {
  const page = engine.FPDF_LoadPage(book, pageIndex);
  const text = engine.FPDFText_LoadPage(page);
  const box = engine.pdfium.wasmExports.malloc(32);
  const length = engine.FPDFText_CountChars(text);
  for (let index = 0; index < length; index++) {
    engine.FPDFText_GetUnicode(text, index);
    engine.FPDFText_GetCharBox(text, index, box, box + 8, box + 16, box + 24);
  }
  engine.pdfium.wasmExports.free(box);
  engine.FPDFText_ClosePage(text);
  engine.FPDF_ClosePage(page);
  return length;
}

async function answer(request: PdfiumRequest): Promise<PdfiumReply> {
  const { id } = request;
  switch (request.type) {
    case "open":
      return { type: "opened", id, pageCount: await openBook(request.url) };
    case "render":
      return { type: "rendered", id, bitmap: await renderPage(request.pageIndex) };
    case "text":
      return { type: "text", id, length: readText(request.pageIndex) };
  }
}

self.onmessage = async (event: MessageEvent<PdfiumRequest>) => {
  try {
    const reply = await answer(event.data);
    self.postMessage(reply, {
      transfer: reply.type === "rendered" ? [reply.bitmap] : [],
    });
  } catch (error) {
    const failure: PdfiumReply = {
      type: "failed",
      id: event.data.id,
      message: String(error),
    };
    self.postMessage(failure);
  }
};
