import {
	TextLayer,
	type PageViewport,
	type PDFDocumentProxy,
	type PDFPageProxy
} from 'pdfjs-dist';
import type { Color, PageBox } from '../api';
import { readLinkTarget, type PdfLink, type PlaceInBook } from './link-target';
import { markMatches, type DrawnText, type SearchMarks } from './match-marks';
import { placeOnPage } from './page-box';
import type { PageSize } from './pdf';
import { createPhotoLayer } from './photo-layer';
import { listTextItems, toPieces } from './text-items';

/** Safari on phones refuses to draw on bigger canvases. */
const MAX_CANVAS_PIXELS = 16_777_216;

export type FollowLink = (place: PlaceInBook) => void;

/** The part of a highlight that is on one page. */
export interface HighlightBox {
	kind: 'text' | 'area';
	color: Color;
	box: PageBox;
}

interface LinkAnnotation extends PdfLink {
	subtype: string;
	rect: number[];
}

type Drawing =
	| { kind: 'none' }
	| {
			kind: 'started';
			scale: number;
			aborter: AbortController;
			finished: Promise<void>;
	  };

/** One page: an empty box of the right size until it is drawn. */
export class PageView {
	readonly element = document.createElement('div');
	readonly #canvasBox = document.createElement('div');
	readonly #highlightLayer = document.createElement('div');
	readonly #pdf: PDFDocumentProxy;
	readonly #pageNumber: number;
	readonly #followLink: FollowLink;
	#drawing: Drawing = { kind: 'none' };
	#page: PDFPageProxy | null = null;
	/** Null until the text layer is on the page. */
	#text: DrawnText | null = null;
	#searchMarks: SearchMarks | null = null;
	#removeMatchMarks: () => void = () => {};

	constructor(
		pdf: PDFDocumentProxy,
		pageNumber: number,
		size: PageSize,
		followLink: FollowLink
	) {
		this.#pdf = pdf;
		this.#pageNumber = pageNumber;
		this.#followLink = followLink;
		this.element.className = 'page';
		this.#highlightLayer.className = 'highlight-layer';
		this.element.dataset.page = String(pageNumber);
		this.element.style.setProperty('--page-width', `${size.width}px`);
		this.element.style.setProperty('--page-height', `${size.height}px`);
	}

	showHighlights(highlights: HighlightBox[]): void {
		const elements = highlights.map(({ kind, color, box }) => {
			const element = document.createElement('div');
			element.className = `highlight ${kind}`;
			element.style.setProperty('--color', `var(--highlight-${color})`);
			placeOnPage(element, box);
			return element;
		});
		this.#highlightLayer.replaceChildren(...elements);
	}

	showMatches(marks: SearchMarks): void {
		this.#searchMarks = marks;
		this.#markMatches();
	}

	#markMatches(): void {
		this.#removeMatchMarks();
		this.#removeMatchMarks = () => {};
		if (!this.#text || !this.#searchMarks) return;
		const { foldedQuery, selected } = this.#searchMarks;
		if (foldedQuery === '') return;
		const isSelectedHere = selected?.page === this.#pageNumber;
		const selectedIndex = isSelectedHere ? selected.indexOnPage : null;
		this.#removeMatchMarks = markMatches(this.#text, foldedQuery, selectedIndex);
	}

	/** Resolves once the drawing is on the page or was given up. */
	draw(scale: number): Promise<void> {
		if (this.#drawing.kind === 'started') {
			if (this.#drawing.scale === scale) return this.#drawing.finished;
			this.#drawing.aborter.abort();
		}
		const aborter = new AbortController();
		const finished = this.#drawPage(scale, aborter.signal).catch((error: unknown) => {
			if (aborter.signal.aborted) return;
			console.error(`Drawing page ${this.#pageNumber} failed`, error);
		});
		this.#drawing = { kind: 'started', scale, aborter, finished };
		return finished;
	}

	clear(): void {
		if (this.#drawing.kind === 'none') return;
		this.#drawing.aborter.abort();
		this.#drawing = { kind: 'none' };
		this.element.replaceChildren();
		this.#text = null;
		this.#markMatches();
		this.#page?.cleanup();
	}

	async #drawPage(scale: number, signal: AbortSignal): Promise<void> {
		const page = await this.#pdf.getPage(this.#pageNumber);
		this.#page = page;
		signal.throwIfAborted();
		const canvas = await drawCanvas(page, scale, signal);
		signal.throwIfAborted();
		// The old drawing stays, stretched, until the new one is ready.
		const photos = createPhotoLayer(page, canvas);
		this.#canvasBox.replaceChildren(...(photos ? [canvas, photos] : [canvas]));
		if (this.element.contains(this.#canvasBox)) return;
		this.element.replaceChildren(this.#canvasBox, this.#highlightLayer);
		this.#addLayers(page, signal).catch((error: unknown) => {
			if (signal.aborted) return;
			console.error(`Adding text to page ${this.#pageNumber} failed`, error);
		});
	}

	async #addLayers(page: PDFPageProxy, signal: AbortSignal): Promise<void> {
		const viewport = page.getViewport({ scale: 1 });
		const [{ textLayer, text }, linkLayer] = await Promise.all([
			createTextLayer(page, viewport),
			createLinkLayer(page, viewport, this.#followLink)
		]);
		signal.throwIfAborted();
		this.element.append(textLayer, linkLayer);
		this.#text = text;
		this.#markMatches();
	}
}

async function drawCanvas(
	page: PDFPageProxy,
	scale: number,
	signal: AbortSignal
): Promise<HTMLCanvasElement> {
	const viewport = page.getViewport({ scale: limitScale(page, scale) });
	const canvas = document.createElement('canvas');
	canvas.width = Math.floor(viewport.width);
	canvas.height = Math.floor(viewport.height);
	const task = page.render({ canvas, viewport, recordImages: true });
	signal.addEventListener('abort', () => task.cancel(), { once: true });
	await task.promise;
	return canvas;
}

function limitScale(page: PDFPageProxy, scale: number): number {
	const { width, height } = page.getViewport({ scale: 1 });
	const largestScale = Math.sqrt(MAX_CANVAS_PIXELS / (width * height));
	return Math.min(scale * devicePixelRatio, largestScale);
}

async function createTextLayer(
	page: PDFPageProxy,
	viewport: PageViewport
): Promise<{ textLayer: HTMLElement; text: DrawnText }> {
	const container = document.createElement('div');
	container.className = 'text-layer';
	const textContentSource = await page.getTextContent();
	const layer = new TextLayer({ textContentSource, container, viewport });
	await layer.render();
	const pieces = toPieces(listTextItems(textContentSource));
	return { textLayer: container, text: { pieces, elements: layer.textDivs } };
}

async function createLinkLayer(
	page: PDFPageProxy,
	viewport: PageViewport,
	followLink: FollowLink
): Promise<HTMLElement> {
	const annotations = (await page.getAnnotations()) as LinkAnnotation[];
	const layer = document.createElement('div');
	layer.className = 'link-layer';
	for (const annotation of annotations) {
		const link = createLink(annotation, followLink);
		if (!link) continue;
		placeLink(link, annotation.rect, viewport);
		layer.append(link);
	}
	return layer;
}

function createLink(
	annotation: LinkAnnotation,
	followLink: FollowLink
): HTMLElement | null {
	if (annotation.subtype !== 'Link') return null;
	const target = readLinkTarget(annotation);
	switch (target?.kind) {
		case 'website':
			return createWebsiteLink(target.url);
		case 'destination':
			return createPlaceLink(() => followLink(target));
		default:
			return null;
	}
}

function createWebsiteLink(url: string): HTMLElement {
	const link = document.createElement('a');
	link.href = url;
	link.target = '_blank';
	link.rel = 'noopener noreferrer';
	link.title = url;
	link.setAttribute('aria-label', url);
	return link;
}

function createPlaceLink(follow: () => void): HTMLElement {
	const link = document.createElement('button');
	link.type = 'button';
	link.setAttribute('aria-label', 'Go to the linked place');
	link.addEventListener('click', follow);
	return link;
}

function placeLink(link: HTMLElement, rect: number[], viewport: PageViewport): void {
	const [x1, y1] = viewport.convertToViewportPoint(rect[0], rect[1]) as number[];
	const [x2, y2] = viewport.convertToViewportPoint(rect[2], rect[3]) as number[];
	link.style.left = `${(Math.min(x1, x2) / viewport.width) * 100}%`;
	link.style.top = `${(Math.min(y1, y2) / viewport.height) * 100}%`;
	link.style.width = `${(Math.abs(x2 - x1) / viewport.width) * 100}%`;
	link.style.height = `${(Math.abs(y2 - y1) / viewport.height) * 100}%`;
}
