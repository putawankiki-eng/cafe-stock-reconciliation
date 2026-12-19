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

import { checkReport, report } from '../demo.mjs';

test('replay checks arithmetic even when all rule receipts are still valid', () => {
  const bytes = readFileSync(path('examples', 'night.json'));
  const clean = report(bytes);
  assert.equal(checkReport(bytes, clean), true);
  for (const edit of [
    (x) => (x.result.gap = 0),
    (x) => (x.result.matches.combinations = '1'),
    (x) => (x.result.matches.nextCheck = { id: 'U1' }),
    (x) => (x.scope = 'All cups confirmed'),
    (x) => (x.extra = 'Injected field'),
  ]) {
    const changed = structuredClone(clean);
    edit(changed);
    assert.throws(() => checkReport(bytes, changed), /recomputation/);
  }
  assert.throws(
    () => checkReport(Buffer.concat([bytes, Buffer.from(' ')]), clean),
    /input bytes/
  );
  const other = structuredClone(clean);
  other.citations.reverse();
  assert.throws(() => checkReport(bytes, other), /Citation/);
});

test('report check command accepts the reference pair', () => {
  const args = [
    path('demo.mjs'),
    '--check',
    path('examples', 'night.json'),
    path('examples', 'expected.json'),
  ];
  assert.match(
    execFileSync(process.execPath, args, { encoding: 'utf8' }),
    /seven citations match/
  );
});
