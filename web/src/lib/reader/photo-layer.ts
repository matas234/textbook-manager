import type { PDFPageProxy } from 'pdfjs-dist';

/** Corners of an image as fractions of the page. */
interface ImageArea {
	topLeft: DOMPoint;
	topRight: DOMPoint;
	bottomRight: DOMPoint;
	bottomLeft: DOMPoint;
}

const COORDINATES_PER_IMAGE = 6;
const SAMPLE_SIZE = 32;
const PAPER_BRIGHTNESS = 230;
/** Images with more white than this are diagrams or formulas, not photos. */
const MAX_PAPER_SHARE = 0.4;

/**
 * Copies the photos of a drawn page. Dark mode shows the copy over the recoloured
 * page, so photos keep their colors. Null when the page has no photos.
 */
export function createPhotoLayer(
	page: PDFPageProxy,
	drawing: HTMLCanvasElement
): HTMLCanvasElement | null {
	const photos = readImageAreas(page).filter((area) => isPhoto(drawing, area));
	if (photos.length === 0) return null;
	const layer = document.createElement('canvas');
	layer.className = 'photos';
	layer.width = drawing.width;
	layer.height = drawing.height;
	const context = layer.getContext('2d')!;
	for (const { topLeft, topRight, bottomRight, bottomLeft } of photos) {
		for (const corner of [topLeft, topRight, bottomRight, bottomLeft]) {
			context.lineTo(corner.x * layer.width, corner.y * layer.height);
		}
		context.closePath();
	}
	context.clip();
	context.drawImage(drawing, 0, 0);
	return layer;
}

function readImageAreas(page: PDFPageProxy): ImageArea[] {
	const coordinates = [...((page.imageCoordinates as Iterable<number> | null) ?? [])];
	const areas: ImageArea[] = [];
	for (let start = 0; start < coordinates.length; start += COORDINATES_PER_IMAGE) {
		const [x1, y1, x2, y2, x3, y3] = coordinates.slice(start);
		areas.push({
			topLeft: new DOMPoint(x1, y1),
			bottomLeft: new DOMPoint(x2, y2),
			topRight: new DOMPoint(x3, y3),
			bottomRight: new DOMPoint(x2 + x3 - x1, y2 + y3 - y1)
		});
	}
	return areas;
}

function isPhoto(drawing: HTMLCanvasElement, area: ImageArea): boolean {
	const corners = Object.values(area) as DOMPoint[];
	const left = Math.min(...corners.map(({ x }) => x)) * drawing.width;
	const right = Math.max(...corners.map(({ x }) => x)) * drawing.width;
	const top = Math.min(...corners.map(({ y }) => y)) * drawing.height;
	const bottom = Math.max(...corners.map(({ y }) => y)) * drawing.height;
	if (right - left < 1 || bottom - top < 1) return false;

	const sample = new OffscreenCanvas(SAMPLE_SIZE, SAMPLE_SIZE);
	const context = sample.getContext('2d', { willReadFrequently: true })!;
	const size = [right - left, bottom - top] as const;
	context.drawImage(drawing, left, top, ...size, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
	const { data } = context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
	return measurePaperShare(data) <= MAX_PAPER_SHARE;
}

function measurePaperShare(pixels: Uint8ClampedArray): number {
	let paperPixels = 0;
	for (let start = 0; start < pixels.length; start += 4) {
		const darkest = Math.min(pixels[start], pixels[start + 1], pixels[start + 2]);
		if (darkest >= PAPER_BRIGHTNESS) paperPixels++;
	}
	return paperPixels / (pixels.length / 4);
}
