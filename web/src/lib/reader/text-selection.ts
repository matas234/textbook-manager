interface Caret {
	node: Text;
	offset: number;
}

interface Run {
	node: Text;
	box: DOMRect;
}

/**
 * Makes dragging over blank space select up to the nearest line. The browser cannot
 * do that itself, because the text layer positions every piece of text separately.
 */
export function enableTextSelection(scrollingWindow: HTMLElement): () => void {
	const listeners = new AbortController();
	const { signal } = listeners;
	let isDragging = false;

	scrollingWindow.addEventListener(
		'mousedown',
		(event) => {
			// A double click selects by word, which the browser does well.
			isDragging =
				event.button === 0 && event.detail === 1 && isOnPageList(event.target);
			if (!isDragging) return;
			event.preventDefault();
			scrollingWindow.focus({ preventScroll: true });
			startSelection(scrollingWindow, event);
		},
		{ signal }
	);
	document.addEventListener(
		'mousemove',
		(event) => {
			if (event.buttons !== 1) isDragging = false;
			if (isDragging) extendSelection(scrollingWindow, event);
		},
		{ signal }
	);
	document.addEventListener('mouseup', () => (isDragging = false), { signal });
	return () => listeners.abort();
}

/** On or beside a page, but not on a link or a scrollbar. */
function isOnPageList(target: EventTarget | null): boolean {
	if (!(target instanceof Element) || !target.closest('.page-list')) return false;
	return !target.closest('.link-layer > *');
}

function startSelection(scrollingWindow: HTMLElement, event: MouseEvent): void {
	if (event.shiftKey) {
		extendSelection(scrollingWindow, event);
		return;
	}
	const caret = findNearestCaret(scrollingWindow, event.clientX, event.clientY);
	document.getSelection()?.collapse(caret?.node ?? null, caret?.offset);
}

function extendSelection(scrollingWindow: HTMLElement, event: MouseEvent): void {
	const selection = document.getSelection();
	if (!selection?.anchorNode || !scrollingWindow.contains(selection.anchorNode)) return;
	const caret = findNearestCaret(scrollingWindow, event.clientX, event.clientY);
	if (caret) selection.extend(caret.node, caret.offset);
}

function findNearestCaret(
	scrollingWindow: HTMLElement,
	x: number,
	y: number
): Caret | null {
	const layers = [...scrollingWindow.querySelectorAll('.text-layer')];
	const boxes = new Map(layers.map((layer) => [layer, layer.getBoundingClientRect()]));
	layers.sort((a, b) => distanceY(boxes.get(a)!, y) - distanceY(boxes.get(b)!, y));
	for (const layer of layers) {
		const run = findNearestRun(readRuns(layer), x, y);
		if (run) return { node: run.node, offset: findOffset(run, x) };
	}
	return null;
}

function readRuns(layer: Element): Run[] {
	return [...layer.querySelectorAll('span')].flatMap((span) => {
		const node = span.firstChild;
		return node instanceof Text ? [{ node, box: span.getBoundingClientRect() }] : [];
	});
}

function findNearestRun(runs: Run[], x: number, y: number): Run | null {
	if (runs.length === 0) return null;
	const nearest = minBy(runs, ({ box }) => distanceY(box, y));
	// Through the tallest text, so a subscript stands for its whole line.
	const tallest = minBy(findLine(runs, nearest), ({ box }) => -box.height);
	return minBy(findLine(runs, tallest), ({ box }) => distanceX(box, x));
}

function findLine(runs: Run[], member: Run): Run[] {
	return runs.filter(({ box }) => {
		const overlap =
			Math.min(box.bottom, member.box.bottom) - Math.max(box.top, member.box.top);
		return overlap >= Math.min(box.height, member.box.height) / 2;
	});
}

function minBy<Item>(items: Item[], measure: (item: Item) => number): Item {
	return items.reduce((best, item) => (measure(item) < measure(best) ? item : best));
}

function distanceX(box: DOMRect, x: number): number {
	return Math.max(box.left - x, x - box.right, 0);
}

function distanceY(box: DOMRect, y: number): number {
	return Math.max(box.top - y, y - box.bottom, 0);
}

/** Finds the gap between two letters that is nearest to `x`. */
function findOffset({ node }: Run, x: number): number {
	const range = document.createRange();
	for (let offset = 0; offset < node.length; offset++) {
		range.setStart(node, offset);
		range.setEnd(node, offset + 1);
		const { left, width } = range.getBoundingClientRect();
		if (x < left + width / 2) return offset;
	}
	return node.length;
}
