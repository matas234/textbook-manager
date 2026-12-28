import { defineConfig, devices } from '@playwright/test';
import { SERVER_PORT, SESSION_FILE } from './e2e/settings.ts';

const APP_URL = 'http://127.0.0.1:4173';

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
	webServer: [
		{
			command: 'node e2e/start-server.ts',
			// Answers 401, which counts as ready.
			url: `http://127.0.0.1:${SERVER_PORT}/api/books`,
			timeout: 180_000
		},
		{
			command:
				'npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
			url: APP_URL,
			env: { SERVER_ORIGIN: `http://127.0.0.1:${SERVER_PORT}` }
		}
	]
});
