import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { LIBRARY_FOLDER, PASSCODE, SERVER_PORT, TEST_FOLDER } from './settings.ts';

const cargoRun = ['run', '--quiet', '--', '--database', `${TEST_FOLDER}/test.db`];
const serve = ['serve', '--library', LIBRARY_FOLDER, '--port', String(SERVER_PORT)];

rmSync(TEST_FOLDER, { recursive: true, force: true });
mkdirSync(LIBRARY_FOLDER, { recursive: true });
execFileSync('cargo', [...cargoRun, 'set-passcode'], { input: `${PASSCODE}\n` });
spawn('cargo', [...cargoRun, ...serve], { stdio: 'inherit' });
