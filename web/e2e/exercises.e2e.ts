import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { expect } from '@playwright/test';
import { DATABASE_FILE, LIBRARY_FOLDER, TEST_FOLDER } from './settings.ts';
import { openBook, test } from './test.ts';

function importExercises(title: string): void {
	const exercises = [
		{ title: '1.1', page: 4 },
		{ title: '1.2', page: 6, pageFraction: 0.5 },
		{ title: '1.3', page: 6, pageFraction: 0.7 }
	];
	const sections = [{ title: 'One', page: 1, exercises }];
	const file = `${TEST_FOLDER}/${title}.json`;
	writeFileSync(file, JSON.stringify({ pageCount: 12, sections }));
	const pdf = `${LIBRARY_FOLDER}/${title}.pdf`;
	const command = ['run', '--quiet', '--', '--database', DATABASE_FILE];
	execFileSync('cargo', [...command, 'import', pdf, file]);
}

test('imported exercises have marks and a bar of their own', async ({
	page,
	bookTitle,
	isMobile
}) => {
	importExercises(bookTitle);
	await openBook(page, bookTitle);
	const openOutline = page.getByRole('button', { name: 'Outline' });
	await openOutline.click();
	const outline = page.getByRole('navigation', { name: 'Outline' });
	const showExercises = outline.locator('summary', { hasText: 'Exercises' });
	const markOf = (title: string, mark: string) =>
		outline
			.locator('.row', { hasText: title })
			.getByRole('button', { name: mark, exact: true });
	await showExercises.click();

	await markOf('1.1', 'Done').click();
	await markOf('1.2', 'Skipped').click();
	await expect(outline).toContainText('1 done, 1 skipped, of 3');
	await expect(showExercises).toContainText('2 of 3');
	await expect(outline.getByText('0%')).toBeVisible();

	await outline.getByRole('button', { name: '1.2' }).click();
	const currentPage = page.getByRole('spinbutton', { name: 'Page' });
	await expect(currentPage).toHaveValue('6');
	if (isMobile) await openOutline.click();
	else await expect(outline).toBeVisible();

	await page.goto('/');
	const book = page.getByRole('link', { name: bookTitle });
	await expect(book).toContainText('1 done, 1 skipped, of 3');
});
