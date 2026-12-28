import type { ExerciseCounts } from './api';

const BYTES_PER_MEGABYTE = 1_000_000;
/** Adding shares can end just below a whole percentage. */
const ROUNDING_TOLERANCE = 1e-6;

/** Rounds down, so only a finished book shows 100%. */
export function formatShare(share: number): string {
	return `${Math.floor(share * 100 + ROUNDING_TOLERANCE)}%`;
}

export function formatExerciseCounts(counts: ExerciseCounts): string {
	return `${counts.done} done, ${counts.skipped} skipped, of ${counts.total}`;
}

export function formatSize(bytes: number): string {
	return `${(bytes / BYTES_PER_MEGABYTE).toFixed(1)} MB`;
}
