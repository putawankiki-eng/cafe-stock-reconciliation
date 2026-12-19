import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { json, path } from '../lib.mjs';

test('the sample report matches the verified CLI output', () => {
  const output = execFileSync(process.execPath, [path('demo.mjs')], {
    encoding: 'utf8',
  });
  assert.deepEqual(JSON.parse(output), json(path('examples', 'expected.json')));
});

test('every readme link to a local proof or source resolves', () => {
  const readme = readFileSync(path('README.md'), 'utf8');
  for (const [, file] of readme.matchAll(/\]\((?!https?:)([^)]+)\)/gu)) {
    assert.ok(readFileSync(path(file)).length > 0);
  }
  for (const value of Object.values(json(path('image', 'pin.json'))))
    assert.ok(readme.includes(value));
});
