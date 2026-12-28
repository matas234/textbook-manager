import { writeFileSync } from 'node:fs';
import { test as base, type Page } from '@playwright/test';
import { LIBRARY_FOLDER } from './settings.ts';
import { buildTestPdf } from './test-pdf.ts';

/** Gives each test a book of its own, because last positions are shared. */
export const test = base.extend<{ bookTitle: string }>({
	// eslint-disable-next-line no-empty-pattern -- Playwright requires the braces
	bookTitle: async ({}, use, testInfo) => {
		const title = `Book ${testInfo.testId.slice(-12)}`;
		writeFileSync(`${LIBRARY_FOLDER}/${title}.pdf`, buildTestPdf(title));
		await use(title);
	}
});

export async function openBook(page: Page, title: string): Promise<void> {
	await page.goto('/');
	await page.getByRole('link', { name: title }).click();
}

export async function findBookId(page: Page, title: string): Promise<string> {
	const response = await page.request.get('/api/books');
	const books = (await response.json()) as { id: string; title: string }[];
	return books.find((book) => book.title === title)!.id;
}
