#!/usr/bin/env node

import childProcess from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const args = process.argv.slice(2);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const child = childProcess.spawn('node', [__dirname + '/index.js', ...args], {
  stdio: 'inherit',
});

// Without this the wrapper always exits 0, so callers cannot tell a failed
// compression apart from a successful one.
child.on('exit', (code, signal) => {
  process.exit(signal ? 1 : code ?? 1);
});

child.on('error', (err) => {
  console.error(err);
  process.exit(1);
});
