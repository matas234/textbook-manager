export type EngineName = "pdfium" | "pdfjs-worker" | "pdfjs-on-demand" | "pdfjs-main";

export interface OpenBook {
  pageCount: number;
  renderPage(pageIndex: number, canvas: HTMLCanvasElement): Promise<void>;
  readText(pageIndex: number): Promise<number>;
}

export interface PageTimings {
  renderMs: number[];
  textMs: number[];
  textLength: number;
  longestFreezeMs: number;
  totalFreezeMs: number;
}

export const PAGE_WIDTH_PX = 1600;
