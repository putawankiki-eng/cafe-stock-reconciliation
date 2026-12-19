import { readFileSync } from 'node:fs';
import { digest, path } from './lib.mjs';
import { reconcile } from './reconcile.mjs';
import { evidence } from './verify.mjs';

const proof = evidence();
const bytes = readFileSync(process.argv[2] ?? path('examples', 'night.json'));
const result = reconcile(JSON.parse(bytes));
const references = {
  outside: 'cutoff',
  retries: 'retry',
  trace: 'recipe',
  unknown: 'state',
  base: 'unit',
  variance: 'range',
  balances: 'reach',
};
const citations = Object.entries(references).map(([field, key]) => ({
  field,
  rule: key,
  receipt: proof[key].verified.receiptId,
  objectId: proof[key].hit,
  bundleSha256: proof[key].citation.bundleSha256,
}));
console.log(
  JSON.stringify(
    {
      inputSha256: digest(bytes),
      result,
      citations,
      scope:
        'Receipts verify rule retrieval. Recompute the arithmetic from the ledger. No cause is inferred.',
    },
    null,
    2
  )
);
