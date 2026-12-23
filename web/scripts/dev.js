import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';
/** @type {import('node:child_process').SpawnOptions} */
const opts = { stdio: 'inherit', shell: isWin };

const backend = spawn(npmCmd, ['--prefix', 'backend', 'run', 'dev'], opts);
const frontend = spawn(npmCmd, ['--prefix', 'frontend', 'run', 'dev'], opts);

function shutdown() {
	backend.kill();
	frontend.kill();
	process.exit();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
