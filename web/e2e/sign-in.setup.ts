import { expect, test } from '@playwright/test';
import { PASSCODE, SESSION_FILE } from './settings.ts';

test('a new device signs in with the passcode', async ({ page }) => {
	await page.goto('/');
	await expect(page).toHaveURL('/sign-in');

	await page.getByLabel('Passcode').fill('wrong');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page.getByRole('alert')).toHaveText('Wrong passcode.');

	await page.getByLabel('Passcode').fill(PASSCODE);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible();
	await page.context().storageState({ path: SESSION_FILE });
});
