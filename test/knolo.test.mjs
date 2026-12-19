import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from '../build.mjs';
import { capture } from '../capture.mjs';
import { json, path, rules, sandbox } from '../lib.mjs';
import { evidence, inspectRule, verifyCLI } from '../verify.mjs';

const bytes = readFileSync(path('image', 'skills.v5'));
const pin = json(path('image', 'pin.json'));
const bundle = readFileSync(path('receipts', 'reach.json'));
const source = readFileSync(path('rules', 'reach', 'SKILL.md'), 'utf8');

test('all seven shipped queries bind the right chunks, sources and citations', () => {
  assert.equal(Object.keys(evidence()).length, 7);
});
test('refuse altered image or wrong state root', () => {
  const changed = Buffer.from(bytes);
  changed[changed.length - 1] ^= 1;
  assert.throws(
    () => inspectRule('reach', changed, pin, bundle, source),
    /digest/
  );
  assert.throws(
    () =>
      inspectRule(
        'reach',
        bytes,
        { ...pin, stateRoot: 'different' },
        bundle,
        source
      ),
    /Root/
  );
});
test('refuse a valid receipt for a different rule and a changed source', () => {
  assert.throws(
    () => inspectRule('unit', bytes, pin, bundle, source),
    /Wrong rule/
  );
  assert.throws(
    () => inspectRule('reach', bytes, pin, bundle, source + 'x'),
    /Rule text/
  );
});
test('refuse an altered query result', () => {
  const bad = JSON.parse(bundle);
  bad.receipt.queryResult.hits.reverse();
  assert.throws(() =>
    inspectRule('reach', bytes, pin, JSON.stringify(bad), source)
  );
});
test('CLI replay of the shipped receipts', async () => {
  await verifyCLI();
});
test(
  'fresh isolated build, MCP search and export of each rule, then replay',
  { timeout: 120000 },
  async () => {
    await sandbox(async ({ home }) => {
      const dir = join(home, 'image'),
        out = join(home, 'receipts');
      await build(dir);
      assert.deepEqual(json(join(dir, 'pin.json')), pin);
      assert.deepEqual(readFileSync(join(dir, 'skills.v5')), bytes);
      await capture(dir, out);
      const regenerated = evidence(out);
      const shipped = evidence();
      for (const id of Object.keys(rules))
        assert.equal(regenerated[id].hit, shipped[id].hit);
    });
  }
);
