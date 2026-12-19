import { mountKnowledgeImageV5, verifyKnoloReceiptBundleV1 } from '@knolo/core';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cli, digest, json, path, rules, sandbox } from './lib.mjs';

// Verify the query AND its connection to the intended rule. A valid receipt for
// another query or another skill cannot stand in for the requested evidence.
export function inspectRule(key, image, pin, bytes, source) {
  assert.equal(digest(image), pin.sha256, 'Image digest changed');
  const { stateRoot, objects } = mountKnowledgeImageV5(image);
  assert.equal(stateRoot, pin.stateRoot, 'Root changed');
  const bundle = JSON.parse(bytes);
  const verified = verifyKnoloReceiptBundleV1(bundle, image);
  assert.ok(
    verified.ok && verified.decision === 'allow' && verified.redactedCaller
  );
  const r = bundle.receipt;
  assert.equal(r.query, rules[key], 'Wrong rule query');
  const terms = r.queryResult.plan.textQuery;
  assert.equal(terms.mode, 'all');
  assert.deepEqual(
    terms.terms,
    rules[key].split(' ').map((text) => ({ text, phrase: false }))
  );
  const hit = r.queryResult.hits[0].objectId;
  assert.equal(r.returned[0].objectId, hit);
  assert.ok(r.authorization.allowedHits.some((h) => h.objectId === hit));
  const chunk = objects.find((o) => o.id === hit && o.kind === 'chunk');
  const text = new TextDecoder().decode(chunk.bytes);
  assert.equal(text.split('\n', 1)[0], 'source: skills/' + key + '/SKILL.md');
  assert.equal(
    text.slice(text.indexOf('\n\n') + 2).trim(),
    source.trim(),
    'Rule text changed'
  );
  const citation = {
    version: 'knolo-verified-answer-v1',
    bundleSha256: 'sha256-' + digest(bytes),
    pack: { byteSha256: pin.sha256, stateRoot },
  };
  return { verified, citation, source, hit };
}

export function evidence(dir = path('receipts')) {
  const image = readFileSync(path('image', 'skills.v5'));
  const pin = json(path('image', 'pin.json'));
  return Object.fromEntries(
    Object.keys(rules).map((key) => {
      const base = join(dir, key);
      const proof = inspectRule(
        key,
        image,
        pin,
        readFileSync(base + '.json'),
        readFileSync(path('rules', key, 'SKILL.md'), 'utf8')
      );
      assert.deepEqual(proof.verified, json(base + '.verify.txt'));
      assert.deepEqual(proof.citation, json(base + '.cite.json'));
      return [key, proof];
    })
  );
}

export async function verifyCLI(dir = path('receipts')) {
  const proof = evidence(dir);
  await sandbox(({ run }) => {
    const image = path('image', 'skills.v5');
    run(cli, 'verify', image);
    for (const [key, { verified, citation }] of Object.entries(proof)) {
      const file = join(dir, key + '.json');
      for (const [verb, expected] of [
        ['verify', verified],
        ['cite', citation],
      ]) {
        const actual = JSON.parse(
          run(cli, 'receipt', verb, file, '--pack', image)
        );
        assert.deepEqual(actual, expected);
      }
      console.log('OK', key, verified.receiptId, citation.bundleSha256);
    }
  });
}
if (import.meta.main) await verifyCLI();
