import { defineConfig, devices } from '@playwright/test';
import { SERVER_PORT, SESSION_FILE } from './e2e/settings.ts';

const APP_URL = `http://127.0.0.1:${SERVER_PORT}`;

export default defineConfig({
	testDir: 'e2e',
	fullyParallel: true,
	use: { baseURL: APP_URL, actionTimeout: 5000 },
	projects: [
		{
			name: 'sign in',
			testMatch: 'sign-in.setup.ts',
			use: devices['Desktop Firefox']
		},
		{
			name: 'computer',
			testMatch: '*.e2e.ts',
			dependencies: ['sign in'],
			use: { ...devices['Desktop Firefox'], storageState: SESSION_FILE }
		},
		{
			name: 'phone',
			testMatch: '*.e2e.ts',
			dependencies: ['sign in'],
			use: { ...devices['Pixel 7'], storageState: SESSION_FILE }
		}
	],
	webServer: {
		command: 'npm run build && node e2e/start-server.ts',
		url: APP_URL,
		timeout: 180_000
	}
});
