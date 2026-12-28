import { expect, type Page } from '@playwright/test';
import { openBook, test } from './test.ts';

function popup(page: Page) {
	return page.getByRole('toolbar', { name: 'Highlight' });
}

function notes(page: Page) {
	return page.getByRole('complementary', { name: 'Notes' });
}

function highlights(page: Page) {
	return page.locator('[data-page="1"] .highlight');
}

async function selectShortLine(page: Page): Promise<void> {
	const line = (await page
		.locator('[data-page="1"]')
		.getByText('Short line')
		.boundingBox())!;
	const middle = line.y + line.height / 2;
	await page.mouse.move(line.x + 1, middle);
	await page.mouse.down();
	await page.mouse.move(line.x + line.width + 100, middle, { steps: 5 });
	await page.mouse.up();
}

/** Phones cannot create highlights, so this asks the server directly. */
async function createHighlight(page: Page, title: string): Promise<void> {
	const response = await page.request.get('/api/books');
	const books = (await response.json()) as { id: string; title: string }[];
	const { id } = books.find((book) => book.title === title)!;
	const box = { page: 1, left: 0.2, top: 0.5, width: 0.4, height: 0.2 };
	const created = await page.request.post(`/api/books/${id}/highlights`, {
		data: { color: 'pink', shape: { kind: 'area', box } }
	});
	expect(created.status()).toBe(201);
}

test('marked sections count by page length', async ({ page, bookTitle }) => {
	await openBook(page, bookTitle);
	await page.getByRole('button', { name: 'Outline' }).click();
	const outline = page.getByRole('navigation', { name: 'Outline' });
	const markOf = (title: string, mark: string) =>
		outline
			.locator('.row', { hasText: title })
			.getByRole('button', { name: mark, exact: true });

	await expect(outline.getByText('0%')).toBeVisible();
	await markOf('End', 'Done').click();
	await expect(outline.getByText('25%')).toBeVisible();
	await markOf('Start', 'Skipped').click();
	await expect(outline.getByText('100%')).toBeVisible();
	await expect(outline.getByRole('img')).toHaveAccessibleName('25% done, 75% skipped');
	await markOf('End', 'Done').click();
	await expect(outline.getByText('75%')).toBeVisible();

	await page.goto('/');
	const book = page.getByRole('link', { name: bookTitle });
	await expect(book).toContainText('75%');
});

test('sections can be edited by hand', async ({ page, bookTitle }) => {
	await openBook(page, bookTitle);
	await page.getByRole('button', { name: 'Outline' }).click();
	const outline = page.getByRole('navigation', { name: 'Outline' });
	await outline.getByRole('button', { name: 'Edit' }).click();
	await outline.getByRole('button', { name: 'Add below' }).last().click();
	await outline.getByLabel('Title').last().fill('Appendix');
	await outline.getByLabel('Start page').last().fill('12');
	await outline.getByRole('button', { name: 'Delete' }).first().click();
	await outline.getByRole('button', { name: 'Save' }).click();

	await outline.getByRole('button', { name: 'Appendix' }).click();
	await expect(page.getByRole('spinbutton', { name: 'Page' })).toHaveValue('12');
	await page.reload();
	await page.getByRole('button', { name: 'Outline' }).click();
	await expect(outline.locator('.title')).toHaveText(['Details', 'End', 'Appendix']);
});

test('selected text can be highlighted, recolored and deleted', async ({
	page,
	bookTitle,
	isMobile
}) => {
	test.skip(isMobile, 'highlights are created with the mouse');
	await openBook(page, bookTitle);
	const pageInput = page.getByRole('spinbutton', { name: 'Page' });
	await pageInput.fill('1');
	await pageInput.press('Enter');
	await selectShortLine(page);
	await popup(page).getByRole('button', { name: 'green' }).click();
	await expect(popup(page)).toBeHidden();
	await expect(highlights(page)).toHaveCount(1);

	await page.reload();
	const line = page.locator('[data-page="1"]').getByText('Short line');
	const lineBox = (await line.boundingBox())!;
	const highlightBox = (await highlights(page).boundingBox())!;
	expect(Math.abs(highlightBox.x - lineBox.x)).toBeLessThan(2);
	expect(Math.abs(highlightBox.width - lineBox.width)).toBeLessThan(2);
	expect(Math.abs(highlightBox.y - lineBox.y)).toBeLessThan(2);

	await line.click();
	const green = popup(page).getByRole('button', { name: 'green' });
	await expect(green).toHaveAttribute('aria-pressed', 'true');
	await popup(page).getByRole('button', { name: 'blue' }).click();
	await expect(highlights(page)).toHaveAttribute('style', /--highlight-blue/);

	await page.getByRole('button', { name: 'Notes' }).click();
	await expect(notes(page).getByRole('button', { name: 'Short line' })).toBeVisible();
	await line.click();
	await popup(page).getByRole('button', { name: 'Delete' }).click();
	await expect(highlights(page)).toHaveCount(0);
	await expect(notes(page)).toContainText('No notes or highlights yet.');
});

test('a dragged area becomes a highlight', async ({ page, bookTitle, isMobile }) => {
	test.skip(isMobile, 'highlights are created with the mouse');
	await openBook(page, bookTitle);
	await expect(page.getByText(`Page 1 of ${bookTitle}`)).toBeVisible();
	const pageBox = (await page.locator('[data-page="1"]').boundingBox())!;
	const dragArea = async () => {
		await page.getByRole('button', { name: 'Area' }).click();
		await page.mouse.move(pageBox.x + 50, pageBox.y + 60);
		await page.mouse.down();
		await page.mouse.move(pageBox.x + 250, pageBox.y + 160, { steps: 5 });
		await page.mouse.up();
	};

	await dragArea();
	await expect(popup(page)).toBeVisible();
	await page.mouse.click(pageBox.x + 300, pageBox.y + 300);
	await expect(popup(page)).toBeHidden();
	await expect(page.locator('.area-outline')).toHaveCount(0);

	await dragArea();
	await popup(page).getByRole('button', { name: 'orange' }).click();
	const box = (await highlights(page).boundingBox())!;
	expect(Math.abs(box.x - pageBox.x - 50)).toBeLessThan(2);
	expect(Math.abs(box.y - pageBox.y - 60)).toBeLessThan(2);
	expect(Math.abs(box.width - 200)).toBeLessThan(2);
	expect(Math.abs(box.height - 100)).toBeLessThan(2);
	expect(await page.evaluate(() => document.getSelection()!.toString())).toBe('');
});

test('notes show formulas and survive a reload', async ({ page, bookTitle }) => {
	await createHighlight(page, bookTitle);
	await openBook(page, bookTitle);
	await expect(page.getByText(`Page 1 of ${bookTitle}`)).toBeVisible();
	await expect(highlights(page)).toHaveCount(1);
	await highlights(page).scrollIntoViewIfNeeded();
	const area = (await highlights(page).boundingBox())!;
	const [x, y] = [area.x + area.width / 2, area.y + area.height / 2];
	await page.touchscreen.tap(x, y).catch(() => page.mouse.click(x, y));
	await popup(page).getByRole('button', { name: 'Note' }).click();
	const editor = notes(page).getByRole('textbox', { name: 'Note' });
	await editor.fill('Because $x^2$ is **even**');
	await notes(page).getByRole('button', { name: 'Close editor' }).click();
	await expect(editor).toBeHidden();
	await expect(notes(page).locator('.katex')).toHaveCount(1);

	await notes(page).getByRole('button', { name: 'Start' }).click();
	await editor.fill('A chapter note');
	const saved = page.waitForResponse((response) => response.url().endsWith('/note'));
	await saved;

	await page.reload();
	await page.getByRole('button', { name: 'Notes' }).click();
	await expect(notes(page).locator('.katex')).toHaveCount(1);
	await expect(notes(page).locator('strong')).toHaveText('even');
	await expect(notes(page)).toContainText('A chapter note');
});

test('text in a note is kept when saving fails', async ({ page, bookTitle }) => {
	await openBook(page, bookTitle);
	await page.getByRole('button', { name: 'Notes' }).click();
	await notes(page).getByRole('button', { name: 'Start' }).click();
	const editor = notes(page).getByRole('textbox', { name: 'Note' });
	await page.route('**/note', (route) => route.abort());
	await editor.fill('Do not lose me');
	await notes(page).getByRole('button', { name: 'Close editor' }).click();
	await expect(page.getByRole('alert')).toContainText('Not saved.');
	await expect(editor).toHaveValue('Do not lose me');

	await page.unroute('**/note');
	await notes(page).getByRole('button', { name: 'Close editor' }).click();
	await expect(editor).toBeHidden();
	await expect(page.getByRole('alert')).toBeHidden();
	await expect(notes(page)).toContainText('Do not lose me');
});

test('the toolbar fits a narrow phone and has no area button', async ({
	page,
	bookTitle,
	isMobile
}) => {
	test.skip(!isMobile, 'only for phones');
	await openBook(page, bookTitle);
	await expect(page.getByRole('button', { name: 'Notes' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Area' })).toBeHidden();
	await page.setViewportSize({ width: 360, height: 740 });
	await page.getByRole('spinbutton', { name: 'Page' }).fill('5');
	await page.getByRole('spinbutton', { name: 'Page' }).press('Enter');
	await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - innerWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
});
