// @frostoven/libsquoosh ships Emscripten glue that loads its .wasm files with
// `fetch(<absolute filesystem path>)`. Browsers tolerate that; Node does not -
// `fetch` requires a real URL, so on Node 18+ the codecs fail with
// ERR_INVALID_URL and no image is ever produced.
//
// Teaching the global `fetch` to serve local paths fixes every codec at once,
// without patching anything inside node_modules.
//
// Importing this on the main thread is not enough on its own: libsquoosh decodes
// in worker threads, and each worker starts with a fresh global scope. Workers
// inherit `--import` flags from `execArgv`, but Node snapshots that list at
// process startup - mutating `process.execArgv` at runtime does not reach them.
// The flag therefore has to be on the real command line, which is what
// ensureWorkersInheritShim() arranges.

import { spawnSync } from 'child_process';
import { isMainThread } from 'worker_threads';

const FLAG = '__squooshFetchFileShim';
const SELF = import.meta.url;

function installFetchShim() {
  if (globalThis[FLAG]) return;
  globalThis[FLAG] = true;

  const originalFetch = globalThis.fetch;

  const toFileUrl = (input) => {
    if (input instanceof URL) {
      return input.protocol === 'file:' ? input : null;
    }
    if (typeof input !== 'string') return null;
    if (input.startsWith('file://')) return new URL(input);
    // Absolute POSIX path, or a Windows drive path such as C:\foo.
    if (input.startsWith('/') || /^[A-Za-z]:[\\/]/.test(input)) {
      return new URL('file://' + input.replace(/\\/g, '/'));
    }
    return null;
  };

  globalThis.fetch = async function fetch(input, init) {
    const fileUrl = toFileUrl(input);
    if (!fileUrl) return originalFetch(input, init);

    const { readFile } = await import('fs/promises');
    const body = await readFile(fileUrl);
    // instantiateStreaming() rejects anything that is not application/wasm, so
    // set it explicitly instead of relying on the ArrayBuffer fallback path.
    const headers = fileUrl.pathname.endsWith('.wasm')
      ? { 'content-type': 'application/wasm' }
      : undefined;

    return new Response(body, { status: 200, headers });
  };
}

function alreadyPreloaded() {
  return process.execArgv.some(
    (arg, i) =>
      arg === `--import=${SELF}` ||
      (arg === '--import' && process.execArgv[i + 1] === SELF),
  );
}

/**
 * Re-runs the current entrypoint with `--import <this file>` so that the worker
 * threads libsquoosh spawns start with the shim already installed. Exits the
 * current process with the child's status; returns normally when no re-exec is
 * needed, so callers can simply call it and carry on.
 */
export function ensureWorkersInheritShim() {
  if (!isMainThread || alreadyPreloaded()) return;

  // `--import` landed in Node 20.6. On older runtimes we keep the main-thread
  // shim and let the single-threaded codecs work.
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 20 || (major === 20 && minor < 6)) return;

  const entry = process.argv[1];
  if (!entry) return;

  const child = spawnSync(
    process.execPath,
    ['--import', SELF, entry, ...process.argv.slice(2)],
    { stdio: 'inherit' },
  );

  process.exit(child.status ?? 1);
}

installFetchShim();
