import type { Highlight } from '../api';

/** Asks only when a note would be lost. */
export function confirmDeletion({ note }: Highlight): boolean {
	return note === null || confirm('Delete this highlight and its note?');
}
