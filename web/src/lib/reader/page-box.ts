import type { Highlight, PageBox } from '../api';

/** A box in the coordinates of the browser window, such as a `DOMRect`. */
export interface WindowBox {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

/** In text heights. Wider gaps are between columns or table cells. */
const MAX_GAP_IN_LINE = 1.5;

/** Leaves out the part of the box that is outside the page. */
export function toPageBox(box: WindowBox, page: number, pageBox: WindowBox): PageBox {
	const width = pageBox.right - pageBox.left;
	const height = pageBox.bottom - pageBox.top;
	const left = clampShare((box.left - pageBox.left) / width);
	const top = clampShare((box.top - pageBox.top) / height);
	return {
		page,
		left,
		top,
		width: clampShare((box.right - pageBox.left) / width) - left,
		height: clampShare((box.bottom - pageBox.top) / height) - top
	};
}

function clampShare(share: number): number {
	return Math.min(Math.max(share, 0), 1);
}

/** Joins the pieces of each line. `pieces` are in reading order. */
export function joinLines(pieces: WindowBox[]): WindowBox[] {
	const lines: WindowBox[] = [];
	for (const piece of pieces) {
		const line = lines.at(-1);
		if (line && isSameLine(line, piece)) {
			lines[lines.length - 1] = {
				left: Math.min(line.left, piece.left),
				top: Math.min(line.top, piece.top),
				right: Math.max(line.right, piece.right),
				bottom: Math.max(line.bottom, piece.bottom)
			};
		} else {
			lines.push(piece);
		}
	}
	return lines;
}

function isSameLine(line: WindowBox, piece: WindowBox): boolean {
	const lineHeight = line.bottom - line.top;
	const smallerHeight = Math.min(lineHeight, piece.bottom - piece.top);
	const overlap = Math.min(line.bottom, piece.bottom) - Math.max(line.top, piece.top);
	const gap = Math.max(piece.left - line.right, line.left - piece.right);
	return overlap >= smallerHeight / 2 && gap <= lineHeight * MAX_GAP_IN_LINE;
}

export function boxesOf({ shape }: Highlight): PageBox[] {
	return shape.kind === 'text' ? shape.boxes : [shape.box];
}

/** The smallest one, so text can be picked inside an area. */
export function findHighlightAt(
	highlights: Highlight[],
	page: number,
	x: number,
	y: number
): Highlight | null {
	const hits = highlights.flatMap((highlight) =>
		boxesOf(highlight)
			.filter((box) => box.page === page && contains(box, x, y))
			.map((box) => ({ highlight, size: box.width * box.height }))
	);
	const [smallest] = hits.sort((a, b) => a.size - b.size);
	return smallest?.highlight ?? null;
}

function contains(
	{ left, top, width, height }: PageBox,
	x: number,
	y: number
): boolean {
	return x >= left && x <= left + width && y >= top && y <= top + height;
}

export function placeOnPage(element: HTMLElement, box: PageBox): void {
	element.style.left = `${box.left * 100}%`;
	element.style.top = `${box.top * 100}%`;
	element.style.width = `${box.width * 100}%`;
	element.style.height = `${box.height * 100}%`;
}
