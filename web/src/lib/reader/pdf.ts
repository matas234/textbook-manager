import * as pdfjs from 'pdfjs-dist';
import rendererUrl from 'pdfjs-dist/build/pdf.renderer.min.mjs?url';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
pdfjs.GlobalWorkerOptions.rendererSrc = rendererUrl;

export function startOpening(url: string): pdfjs.PDFDocumentLoadingTask {
	return pdfjs.getDocument({
		url,
		cMapUrl: '/pdfjs/cmaps/',
		standardFontDataUrl: '/pdfjs/standard_fonts/',
		wasmUrl: '/pdfjs/wasm/',
		iccUrl: '/pdfjs/iccs/',
		// One whole download, so the browser can cache the book.
		disableRange: true
	});
}

export interface PageSize {
	width: number;
	height: number;
}

export function readPageSizes(pdf: pdfjs.PDFDocumentProxy): Promise<PageSize[]> {
	const pageNumbers = Array.from({ length: pdf.numPages }, (_, index) => index + 1);
	return Promise.all(
		pageNumbers.map(async (pageNumber) => {
			const page = await pdf.getPage(pageNumber);
			const { width, height } = page.getViewport({ scale: 1 });
			return { width, height };
		})
	);
}
