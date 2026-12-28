import type { PageBox, Shape } from '../api';
import { joinLines, placeOnPage, toPageBox, type WindowBox } from './page-box';

/** A place on a page, in fractions of its width and height. */
export interface PagePoint {
	page: number;
	x: number;
	y: number;
}

export interface HighlightInputEvents {
	/** Null for a click beside the pages. */
	clicked: (point: PagePoint | null) => void;
	selected: (shape: Shape) => void;
}

interface AreaDrag {
	pageElement: HTMLElement;
	startX: number;
	startY: number;
	outline: HTMLElement;
}

interface SelectedPiece {
	text: string;
	box: WindowBox;
}

/** In pixels. Anything smaller is a click. */
const MIN_AREA_SIZE = 5;

/** Turns clicks, selected text and dragged areas into places on pages. */
export class HighlightInput {
	readonly #window: HTMLElement;
	readonly #events: HighlightInputEvents;
	readonly #listeners = new AbortController();
	#isSelectingArea = false;
	#areaDrag: AreaDrag | null = null;
	#isSelectingText = false;
	/** The browser sends a click after the drag, which must not close the popup. */
	#justDraggedArea = false;

	constructor(scrollingWindow: HTMLElement, events: HighlightInputEvents) {
		this.#window = scrollingWindow;
		this.#events = events;
		const { signal } = this.#listeners;
		// Capturing, so dragging an area does not select text or follow links.
		const capturing = { signal, capture: true };
		scrollingWindow.addEventListener('pointerdown', this.#pointerDown, capturing);
		scrollingWindow.addEventListener('mousedown', this.#blockInAreaMode, capturing);
		scrollingWindow.addEventListener('click', this.#click, capturing);
		document.addEventListener('pointermove', this.#pointerMove, { signal });
		document.addEventListener('pointerup', this.#pointerUp, { signal });
	}

	destroy(): void {
		this.#listeners.abort();
		this.clearArea();
	}

	set isSelectingArea(isSelectingArea: boolean) {
		this.#isSelectingArea = isSelectingArea;
		this.#window.classList.toggle('selecting-area', isSelectingArea);
	}

	/** Removes the outline of the area that was dragged last. */
	clearArea(): void {
		this.#areaDrag?.outline.remove();
		this.#areaDrag = null;
	}

	readonly #blockInAreaMode = (event: Event): void => {
		if (!this.#isSelectingArea) return;
		event.preventDefault();
		event.stopImmediatePropagation();
	};

	readonly #pointerDown = (event: PointerEvent): void => {
		this.#justDraggedArea = false;
		// Highlights are not created on phones.
		if (event.pointerType !== 'mouse' || event.button !== 0) return;
		if (this.#isSelectingArea) this.#startArea(event);
		else this.#isSelectingText = true;
	};

	#startArea(event: PointerEvent): void {
		const pageElement = findPageElement(event.target);
		if (!pageElement) return;
		this.clearArea();
		const outline = document.createElement('div');
		outline.className = 'area-outline';
		pageElement.append(outline);
		const { clientX: startX, clientY: startY } = event;
		this.#areaDrag = { pageElement, startX, startY, outline };
	}

	readonly #pointerMove = (event: PointerEvent): void => {
		if (!this.#areaDrag || !this.#isSelectingArea) return;
		const { pageElement, outline } = this.#areaDrag;
		placeOnPage(outline, toBoxOnPage(readDragBox(this.#areaDrag, event), pageElement));
	};

	readonly #pointerUp = (event: PointerEvent): void => {
		if (this.#isSelectingText) this.#finishText();
		else if (this.#areaDrag && this.#isSelectingArea) {
			this.#finishArea(this.#areaDrag, event);
		}
	};

	#finishText(): void {
		this.#isSelectingText = false;
		const shape = readSelectedText(this.#window);
		if (shape) this.#events.selected(shape);
	}

	#finishArea(drag: AreaDrag, event: PointerEvent): void {
		this.#justDraggedArea = true;
		const dragBox = readDragBox(drag, event);
		const box = toBoxOnPage(dragBox, drag.pageElement);
		const isTooSmall =
			dragBox.right - dragBox.left < MIN_AREA_SIZE ||
			dragBox.bottom - dragBox.top < MIN_AREA_SIZE;
		if (isTooSmall || box.width === 0 || box.height === 0) this.clearArea();
		else this.#events.selected({ kind: 'area', box });
	}

	readonly #click = (event: MouseEvent): void => {
		if (this.#isSelectingArea || this.#justDraggedArea) {
			event.preventDefault();
			event.stopImmediatePropagation();
			return;
		}
		if (document.getSelection()?.isCollapsed === false) return;
		if (event.target instanceof Element && event.target.closest('.link-layer > *')) {
			return;
		}
		this.#events.clicked(readPagePoint(event));
	};
}

function findPageElement(target: EventTarget | null): HTMLElement | null {
	return target instanceof Element ? target.closest<HTMLElement>('.page') : null;
}

function readDragBox({ startX, startY }: AreaDrag, event: PointerEvent): WindowBox {
	return {
		left: Math.min(startX, event.clientX),
		top: Math.min(startY, event.clientY),
		right: Math.max(startX, event.clientX),
		bottom: Math.max(startY, event.clientY)
	};
}

function toBoxOnPage(box: WindowBox, pageElement: HTMLElement) {
	const page = Number(pageElement.dataset.page);
	return toPageBox(box, page, pageElement.getBoundingClientRect());
}

function readPagePoint(event: MouseEvent): PagePoint | null {
	const pageElement = findPageElement(event.target);
	if (!pageElement) return null;
	const { left, top, width, height } = pageElement.getBoundingClientRect();
	return {
		page: Number(pageElement.dataset.page),
		x: (event.clientX - left) / width,
		y: (event.clientY - top) / height
	};
}

/** Not from `Selection.toString`, which Firefox leaves empty after using an input. */
function readSelectedText(scrollingWindow: HTMLElement): Shape | null {
	const selection = document.getSelection();
	if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
	const range = selection.getRangeAt(0);
	const boxes: PageBox[] = [];
	let text = '';
	for (const layer of scrollingWindow.querySelectorAll('.text-layer')) {
		if (!range.intersectsNode(layer)) continue;
		const pieces = readSelectedPieces(layer, range);
		text += pieces.map((piece) => piece.text).join('');
		const pageElement = findPageElement(layer)!;
		const lines = joinLines(pieces.map((piece) => piece.box));
		boxes.push(...lines.map((line) => toBoxOnPage(line, pageElement)));
	}
	const visibleBoxes = boxes.filter(({ width, height }) => width > 0 && height > 0);
	text = text.replace(/\s+/g, ' ').trim();
	if (text === '' || visibleBoxes.length === 0) return null;
	return { kind: 'text', text, boxes: visibleBoxes };
}

function readSelectedPieces(layer: Element, selected: Range): SelectedPiece[] {
	const pieces: SelectedPiece[] = [];
	const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
	while (walker.nextNode()) {
		const node = walker.currentNode as Text;
		if (!selected.intersectsNode(node)) continue;
		const range = document.createRange();
		const isFirst = node === selected.startContainer;
		const isLast = node === selected.endContainer;
		range.setStart(node, isFirst ? selected.startOffset : 0);
		range.setEnd(node, isLast ? selected.endOffset : node.length);
		if (range.collapsed) continue;
		const { left, right } = range.getBoundingClientRect();
		// A range is as tall as its font, which differs from the printed line.
		const { top, bottom } = node.parentElement!.getBoundingClientRect();
		const text = range.toString() + readLineEnd(node);
		pieces.push({ text, box: { left, top, right, bottom } });
	}
	return pieces;
}

/** A word split by a hyphen goes on without a space. */
function readLineEnd(node: Text): string {
	const isLineEnd = node.parentElement!.nextElementSibling?.tagName === 'BR';
	return isLineEnd && !node.data.endsWith('-') ? ' ' : '';
}
