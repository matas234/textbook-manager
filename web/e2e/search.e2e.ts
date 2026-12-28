import { expect, type Page } from '@playwright/test';
import { openBook, test } from './test.ts';

function searchPanel(page: Page) {
	return page.getByRole('search', { name: 'Search' });
}

function currentPage(page: Page) {
	return page.getByRole('spinbutton', { name: 'Page' });
}

/** The marked text on drawn pages, read from the browser's highlight list. */
function markedTexts(page: Page, name: 'search-match' | 'selected-match') {
	return page.evaluate(
		(name) =>
			[...CSS.highlights.get(name)!].map((range) => (range as Range).toString()),
		name
	);
}

test('search finds text on pages that are not drawn', async ({ page, bookTitle }) => {
	await openBook(page, bookTitle);
	await page.getByRole('button', { name: 'Search' }).click();
	const panel = searchPanel(page);
	const input = panel.getByRole('searchbox');
	await expect(input).toBeFocused();
	await input.fill('PAGE 11 of');
	await expect(panel.getByRole('status')).toHaveText('1 match');
	await expect(panel.locator('mark')).toHaveText('Page 11 of');

	await panel.getByRole('button', { name: 'Page 11' }).click();
	await expect(currentPage(page)).toHaveValue('11');
	await expect.poll(() => markedTexts(page, 'selected-match')).toEqual(['Page 11 of']);
	await page.getByRole('button', { name: 'Back' }).click();
	await expect(currentPage(page)).toHaveValue('1');
});

test('search finds text across lines and marks each match', async ({
	page,
	bookTitle
}) => {
	await openBook(page, bookTitle);
	await page.getByRole('button', { name: 'Search' }).click();
	const panel = searchPanel(page);
	await panel.getByRole('searchbox').fill('line the last');
	await expect(panel.getByRole('status')).toHaveText('12 matches');
	await expect.poll(() => markedTexts(page, 'search-match')).not.toHaveLength(0);

	await panel.getByRole('searchbox').fill('nowhere');
	await expect(panel.getByRole('status')).toHaveText('0 matches');
	await expect.poll(() => markedTexts(page, 'search-match')).toEqual([]);
});

test('Ctrl+F opens the search and closing it removes the marks', async ({
	page,
	bookTitle
}) => {
	await openBook(page, bookTitle);
	await expect(page.getByText(`Page 1 of ${bookTitle}`)).toBeVisible();
	await page.keyboard.press('Control+f');
	const panel = searchPanel(page);
	const input = panel.getByRole('searchbox');
	await input.fill('short line');
	await expect(panel.getByRole('status')).toHaveText('12 matches');
	await expect.poll(() => markedTexts(page, 'search-match')).toContain('Short line');

	await input.blur();
	await page.keyboard.press('Control+f');
	await expect(input).toBeFocused();

	await page.getByRole('button', { name: 'Search' }).click();
	await expect(panel).toBeHidden();
	expect(await markedTexts(page, 'search-match')).toEqual([]);
});
