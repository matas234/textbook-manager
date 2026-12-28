import type { PageSize } from './pdf';

export type Zoom = { kind: 'automatic' } | { kind: 'fixed'; scale: number };
export type ZoomStep = 'in' | 'out';

/** Pixels per PDF point at 100%: 96 pixels and 72 points in an inch. */
const FULL_SIZE_SCALE = 96 / 72;
const STEP_FACTOR = 1.2;
const MIN_SCALE = FULL_SIZE_SCALE / 4;
const MAX_SCALE = FULL_SIZE_SCALE * 5;
/** Wider lines get hard to read on a big screen. */
const MAX_AUTOMATIC_WIDTH = 900;

/** Pixels per PDF point. Automatic zoom fits a typical page into the window. */
export function chooseScale(
	zoom: Zoom,
	pageSizes: PageSize[],
	windowWidth: number
): number {
	if (zoom.kind === 'fixed') return zoom.scale;
	return Math.min(windowWidth, MAX_AUTOMATIC_WIDTH) / medianWidth(pageSizes);
}

function medianWidth(pageSizes: PageSize[]): number {
	const widths = pageSizes.map((size) => size.width).sort((a, b) => a - b);
	return widths[Math.floor(widths.length / 2)];
}

export function stepScale(scale: number, step: ZoomStep): number {
	const stepped = step === 'in' ? scale * STEP_FACTOR : scale / STEP_FACTOR;
	return Math.min(Math.max(stepped, MIN_SCALE), MAX_SCALE);
}

export function toPercent(scale: number): number {
	return Math.round((scale / FULL_SIZE_SCALE) * 100);
}
