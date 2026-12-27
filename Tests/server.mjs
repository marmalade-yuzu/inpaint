// Never read the user's task library or send desktop notifications in tests.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start as serve } from '../server.mjs';

export function start(backend, config, ...providers) {
  const jobsDir = mkdtempSync(join(tmpdir(), 'inpaint-test-'));
  process.once('exit', () => rmSync(jobsDir, { recursive: true, force: true, maxRetries: 3 }));
  return serve(backend, { jobsDir, notify() {}, ...config }, ...providers);
}
