// Starts the session server and the Vite dev server together (no extra packages needed).
import { spawn } from 'node:child_process';

const children = [
  spawn(process.execPath, ['node_modules/vite-node/vite-node.mjs', '--watch', 'server/index.ts'], { stdio: 'inherit' }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host'], { stdio: 'inherit' }),
];

const stop = () => children.forEach((child) => child.kill());
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
children.forEach((child) => child.on('exit', stop));
