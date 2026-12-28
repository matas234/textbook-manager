export type PdfiumRequest =
  | { type: "open"; id: number; url: string }
  | { type: "render"; id: number; pageIndex: number }
  | { type: "text"; id: number; pageIndex: number };

export type PdfiumReply =
  | { type: "opened"; id: number; pageCount: number }
  | { type: "rendered"; id: number; bitmap: ImageBitmap }
  | { type: "text"; id: number; length: number }
  | { type: "failed"; id: number; message: string };
