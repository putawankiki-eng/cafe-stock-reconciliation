import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { digest, json, path } from './lib.mjs';
import { reconcile } from './reconcile.mjs';
import { evidence } from './verify.mjs';

const references = {
  outside: 'cutoff',
  retries: 'retry',
  trace: 'recipe',
  unknown: 'state',
  base: 'unit',
  variance: 'range',
  balances: 'reach',
};

export function report(bytes) {
  const proof = evidence();
  const result = reconcile(JSON.parse(bytes));
  const citations = Object.entries(references).map(([field, key]) => ({
    field,
    rule: key,
    receipt: proof[key].verified.receiptId,
    objectId: proof[key].hit,
    bundleSha256: proof[key].citation.bundleSha256,
  }));
  return {
    inputSha256: digest(bytes),
    result,
    citations,
    scope:
      'Receipts verify rule retrieval. Recompute the arithmetic from the ledger. No cause is inferred.',
  };
}

// Never print private ledger data on a mismatch.
export function checkReport(bytes, candidate) {
  const expected = report(bytes);
  if (candidate?.inputSha256 !== expected.inputSha256)
    throw new Error('Different input bytes');
  if (!isDeepStrictEqual(candidate?.citations, expected.citations))
    throw new Error('Citation mismatch');
  if (!isDeepStrictEqual(candidate, expected))
    throw new Error('Report differs from recomputation');
  return true;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args[0] === '--check') {
    if (args.length !== 3)
      throw new Error('Usage: node demo.mjs --check ledger.json report.json');
    checkReport(readFileSync(args[1]), json(args[2]));
    console.log(
      'OK: input bytes, recomputed result, scope and all seven citations match.'
    );
  } else {
    if (args.length > 1) throw new Error('Usage: node demo.mjs [ledger.json]');
    console.log(
      JSON.stringify(
        report(readFileSync(args[0] ?? path('examples', 'night.json'))),
        null,
        2
      )
    );
  }
}
