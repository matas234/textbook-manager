import { writeFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { LIBRARY_FOLDER } from './settings.ts';
import { openBook, test } from './test.ts';

function currentPage(page: Page) {
	return page.getByRole('spinbutton', { name: 'Page' });
}

function pages(page: Page) {
	return page.getByRole('region', { name: 'Pages' });
}

test('scrolling draws pages and keeps far ones empty', async ({ page, bookTitle }) => {
	await openBook(page, bookTitle);
	await expect(page.getByText(`Page 1 of ${bookTitle}`)).toBeVisible();
	await expect(page.locator('[data-page="12"] canvas:not(.photos)')).toHaveCount(0);

	await pages(page).evaluate((element) => element.scrollTo(0, element.scrollHeight));
	await expect(page.getByText(`Page 12 of ${bookTitle}`)).toBeVisible();
	await expect(page.locator('[data-page="12"] canvas:not(.photos)')).toBeVisible();
	await expect(currentPage(page)).toHaveValue('12');
	await expect(page.locator('[data-page="1"] canvas:not(.photos)')).toHaveCount(0);
});

test('drawn pages show the text', async ({ page, bookTitle }) => {
	await openBook(page, bookTitle);
	const canvas = page.locator('[data-page="1"] canvas:not(.photos)');
	await expect(canvas).toBeVisible();
	const darkPixels = await canvas.evaluate((element: HTMLCanvasElement) => {
		const copy = new OffscreenCanvas(element.width, element.height);
		const context = copy.getContext('2d')!;
		context.drawImage(element, 0, 0);
		const { data } = context.getImageData(0, 0, element.width, element.height);
		return data.filter((value, index) => index % 4 === 0 && value < 100).length;
	});
	expect(darkPixels).toBeGreaterThan(100);
});

test('reopening a book returns to the last position', async ({ page, bookTitle }) => {
	await openBook(page, bookTitle);
	await currentPage(page).fill('7');
	await currentPage(page).press('Enter');
	await expect(page.getByText(`Page 7 of ${bookTitle}`)).toBeVisible();
	await pages(page).evaluate((element) => element.scrollBy(0, 200));
	const scrollTop = await pages(page).evaluate((element) => element.scrollTop);

	await page.getByRole('link', { name: 'Library' }).click();
	await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible();
	await page.reload();
	await expect(page.getByRole('link', { name: bookTitle })).toContainText('page 7');

	await page.getByRole('link', { name: bookTitle }).click();
	await expect(currentPage(page)).toHaveValue('7');
	const restored = await pages(page).evaluate((element) => element.scrollTop);
	expect(Math.abs(restored - scrollTop)).toBeLessThanOrEqual(2);
});

test('position is saved while reading', async ({ page, bookTitle }) => {
	await openBook(page, bookTitle);
	await expect(page.getByText(`Page 1 of ${bookTitle}`)).toBeVisible();
	const saved = page.waitForResponse(
		(response) =>
			response.url().endsWith('/position') &&
			response.request().postData()?.includes('"page":4') === true
	);
	await page.locator('[data-page="4"]').evaluate((element) => element.scrollIntoView());
	expect((await saved).status()).toBe(204);
});

test('links jump and Back returns', async ({ page, bookTitle }) => {
	await openBook(page, bookTitle);
	const back = page.getByRole('button', { name: 'Back' });
	await expect(back).toBeHidden();

	await page.getByRole('button', { name: 'Go to the linked place' }).click();
	await expect(currentPage(page)).toHaveValue('5');
	const page5 = page.locator('[data-page="5"]');
	const hiddenPart = await page5.evaluate((element) => {
		const box = element.getBoundingClientRect();
		const top = element.closest('[role="region"]')!.getBoundingClientRect().top;
		return (top - box.top) / box.height;
	});
	expect(hiddenPart).toBeCloseTo(0.42, 2);

	await back.click();
	await expect(currentPage(page)).toHaveValue('1');
	await expect(back).toBeHidden();
	await expect(page.locator('a[href="https://example.com/"]')).toHaveAttribute(
		'target',
		'_blank'
	);
});

test('outline opens nested sections', async ({ page, bookTitle, isMobile }) => {
	await openBook(page, bookTitle);
	await expect(page.getByText(`Page 1 of ${bookTitle}`)).toBeVisible();
	await page.getByRole('button', { name: 'Outline' }).click();
	const outline = page.getByRole('navigation', { name: 'Outline' });
	await outline.getByRole('button', { name: 'End' }).click();
	await expect(currentPage(page)).toHaveValue('10');
	await expect(outline).toBeVisible({ visible: !isMobile });

	if (isMobile) await page.getByRole('button', { name: 'Outline' }).click();
	await outline.locator('summary').click({ position: { x: 4, y: 15 } });
	await outline.getByRole('button', { name: 'Details' }).click();
	await expect(currentPage(page)).toHaveValue('3');
});

test('zoom keeps the place', async ({ page, bookTitle, isMobile }) => {
	test.skip(isMobile, 'phones zoom by pinching');
	await openBook(page, bookTitle);
	await currentPage(page).fill('6');
	await currentPage(page).press('Enter');
	const page6 = page.locator('[data-page="6"]');
	const automaticWidth = (await page6.boundingBox())!.width;

	await page.getByRole('button', { name: 'Zoom in' }).click();
	const zoomedWidth = (await page6.boundingBox())!.width;
	expect(zoomedWidth / automaticWidth).toBeCloseTo(1.2, 1);
	await expect(currentPage(page)).toHaveValue('6');
	await expect(page.getByText(`Page 6 of ${bookTitle}`)).toBeVisible();

	await page.getByTitle('Reset zoom').click();
	expect((await page6.boundingBox())!.width).toBeCloseTo(automaticWidth, 0);
});

test('page fits the window', async ({ page, bookTitle }) => {
	await openBook(page, bookTitle);
	await expect(page.getByText(`Page 1 of ${bookTitle}`)).toBeVisible();
	const overflow = await pages(page).evaluate(
		(element) => element.scrollWidth - element.clientWidth
	);
	expect(overflow).toBe(0);
});

test('broken and missing books show an error', async ({ page }, testInfo) => {
	const title = `Broken ${testInfo.testId}`;
	writeFileSync(`${LIBRARY_FOLDER}/${title}.pdf`, `not a pdf ${title}`);
	await openBook(page, title);
	await expect(page.getByRole('alert')).toHaveText('This book could not be opened.');

	await page.goto('/books/missing');
	await expect(page.getByRole('heading')).toHaveText(
		'This book is not in the library.'
	);
});

test('dragging over blank space selects whole lines', async ({
	page,
	bookTitle,
	isMobile
}) => {
	test.skip(isMobile, 'selects with the mouse');
	await openBook(page, bookTitle);
	const boxOf = async (text: string) =>
		(await page.getByText(text).first().boundingBox())!;
	const firstLine = await boxOf(`Page 1 of ${bookTitle}`);
	const shortLine = await boxOf('Short line');
	const lastLine = await boxOf('The last line is longer');
	const middleOf = (box: { y: number; height: number }) => box.y + box.height / 2;
	const selectedText = () =>
		page.evaluate(() => document.getSelection()!.toString().replace(/\s+/g, ' '));

	const leftMargin = firstLine.x - 60;
	const farRight = lastLine.x + lastLine.width + 200;
	await page.mouse.move(leftMargin, middleOf(firstLine));
	await page.mouse.down();
	await page.mouse.move(farRight, middleOf(firstLine), { steps: 5 });
	expect(await selectedText()).toBe(`Page 1 of ${bookTitle}`);
	await page.mouse.move(farRight, middleOf(shortLine), { steps: 5 });
	expect(await selectedText()).toBe(`Page 1 of ${bookTitle} Short line`);
	await page.mouse.move(farRight, lastLine.y + lastLine.height + 40, { steps: 5 });
	const wholePage = `Page 1 of ${bookTitle} Short line The last line is longer`;
	expect(await selectedText()).toBe(wholePage);
	await page.mouse.up();
	await page.mouse.move(leftMargin, middleOf(firstLine));
	expect(await selectedText()).toBe(wholePage);

	await page.mouse.move(shortLine.x + 1, middleOf(shortLine));
	await page.mouse.down();
	await page.mouse.move(farRight, middleOf(shortLine), { steps: 5 });
	expect(await selectedText()).toBe('Short line');
	await page.mouse.up();

	await page.mouse.click(farRight, middleOf(shortLine));
	expect(await selectedText()).toBe('');
	await page.mouse.dblclick(shortLine.x + 10, middleOf(shortLine));
	expect((await selectedText()).trim()).toBe('Short');
});

test('jumping never shows a blank page', async ({ page, bookTitle, isMobile }) => {
	test.skip(isMobile, 'the outline covers the book');
	await openBook(page, bookTitle);
	await page.getByRole('button', { name: 'Outline' }).click();
	const blankFrames = page.evaluate(async () => {
		const scroller = document.querySelector('[role="region"]')!;
		const window = scroller.getBoundingClientRect();
		let blank = 0;
		for (let frame = 0; frame < 120; frame++) {
			await new Promise(requestAnimationFrame);
			for (const element of scroller.querySelectorAll('.page')) {
				const box = element.getBoundingClientRect();
				const isVisible = box.bottom > window.top && box.top < window.bottom;
				if (isVisible && !element.querySelector('canvas')) blank++;
			}
		}
		return blank;
	});
	await page.getByRole('button', { name: 'End' }).click();
	expect(await blankFrames).toBe(0);
	await expect(currentPage(page)).toHaveValue('10');
});

test('dark mode recolors the page but not pictures', async ({ page, bookTitle }) => {
	await page.emulateMedia({ colorScheme: 'light' });
	await openBook(page, bookTitle);
	const book = page.locator('[data-page="1"]');
	await expect(book.getByText('Short line')).toBeVisible();
	/** Reads the color shown at a place given in PDF points from the top left. */
	const colorAt = async (x: number, y: number) => {
		const screenshot = await book.screenshot();
		return page.evaluate(
			async ({ image, x, y }) => {
				const bitmap = await createImageBitmap(await (await fetch(image)).blob());
				const context = new OffscreenCanvas(1, 1).getContext('2d')!;
				const scale = bitmap.width / 500;
				context.drawImage(bitmap, -Math.round(x * scale), -Math.round(y * scale));
				return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
			},
			{ image: `data:image/png;base64,${screenshot.toString('base64')}`, x, y }
		);
	};
	const [paper, picture] = [
		[400, 300],
		[420, 100]
	] as const;
	expect(await colorAt(...paper)).toEqual([255, 255, 255]);
	expect(await colorAt(...picture)).toEqual([255, 0, 0]);

	await page.getByRole('button', { name: 'Dark mode' }).click();
	expect(Math.max(...(await colorAt(...paper)))).toBeLessThan(40);
	const [red, green, blue] = await colorAt(...picture);
	expect(red).toBeGreaterThan(200);
	expect(Math.max(green, blue)).toBeLessThan(20);

	await page.reload();
	await expect(book.getByText('Short line')).toBeVisible();
	expect(Math.max(...(await colorAt(...paper)))).toBeLessThan(40);
});
