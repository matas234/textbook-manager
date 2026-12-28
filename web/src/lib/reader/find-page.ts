/** Finds the last page starting at or above `y`. `getTop` takes an index. */
export function findPageAt(
	y: number,
	pageCount: number,
	getTop: (index: number) => number
): number {
	let first = 0;
	let last = pageCount - 1;
	while (first < last) {
		const middle = Math.ceil((first + last) / 2);
		if (getTop(middle) <= y) first = middle;
		else last = middle - 1;
	}
	return first;
}
