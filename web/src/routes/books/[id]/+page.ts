import { error } from '@sveltejs/kit';
import { loadBooks, loadHighlights, loadSections } from '#lib/api.ts';
import type { PageLoad } from './$types';

export const load: PageLoad = async ({ fetch, params }) => {
	const [books, sectionList, highlights] = await Promise.all([
		loadBooks(fetch),
		loadSections(fetch, params.id),
		loadHighlights(fetch, params.id)
	]);
	const book = books.find(({ id }) => id === params.id);
	if (!book) error(404, 'This book is not in the library.');
	return { book, sectionList, highlights };
};
