import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('.', import.meta.url));
export const path = (...parts) => join(root, ...parts);
export const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
export const save = (file, obj) =>
  writeFileSync(file, JSON.stringify(obj, null, 2) + '\n');
export const digest = (data) => createHash('sha256').update(data).digest('hex');
export const bin = (pkg, name) =>
  path('node_modules', '@knolo', pkg, 'bin', name + '.mjs');
export const cli = bin('cli', 'knolo');
export const box = bin('box', 'knolo-box');
export const server = bin('mcp', 'knolo-mcp');
export const rules = {
  cutoff: 'shift cutoff',
  retry: 'duplicate retry',
  recipe: 'recipe revision',
  state: 'preparation status',
  unit: 'unit conversion',
  range: 'variance interval',
  reach: 'attainable counts',
};

export async function sandbox(task) {
  const home = mkdtempSync(join(tmpdir(), 'cafe-knolo-'));
  const env = { ...process.env, HOME: home, USERPROFILE: home, NO_COLOR: '1' };
  const run = (...args) =>
    execFileSync(process.execPath, args, {
      cwd: home,
      env,
      encoding: 'utf8',
      timeout: 30000,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  try {
    return await task({ home, env, run });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}
