import test from 'node:test';
import assert from 'node:assert/strict';
import { attainable } from '../reconcile.mjs';

const cups = (doses) => doses.map((dose, i) => ({ id: 'U' + (i + 1), dose }));

test('one balance can cover two mutually exclusive pours', () => {
  const r = attainable(2000, cups([150, 150]), [1850, 1850]);
  assert.deepEqual(r.matches, {
    combinations: '2',
    byBalance: [{ balance: 1850, combinations: '2' }],
    nextCheck: { id: 'U1', ifPrepared: '1', ifNotPrepared: '1' },
  });
  assert.deepEqual(r.examples, [
    { balance: 1850, prepared: ['U1'] },
    { balance: 1850, prepared: ['U2'] },
  ]);
});

test('nearest examples never become matches until the inclusive tolerance reaches 30 mL', () => {
  const evaluate = (t) =>
    attainable(2000, cups([120, 180]), [1850 - t, 1850 + t]);
  for (const t of [0, 29]) {
    const r = evaluate(t);
    assert.equal(r.gap, 30 - t);
    assert.equal(r.examples.length, 2);
    assert.deepEqual(r.matches, {
      combinations: '0',
      byBalance: [],
      nextCheck: null,
    });
  }
  const hit = evaluate(30);
  assert.equal(hit.matches.combinations, '2');
  assert.equal(hit.matches.byBalance.length, 2);
  assert.deepEqual(hit.matches.nextCheck, {
    id: 'U1',
    ifPrepared: '1',
    ifNotPrepared: '1',
  });
  assert.equal(
    attainable(2000, cups([120, 180]), [1820, 1820]).matches.nextCheck,
    null
  );
});

test('an informative question can skip an unresolved but irrelevant first cup', () => {
  const r = attainable(2000, cups([500, 150, 150]), [1850, 1850]);
  assert.equal(r.matches.nextCheck.id, 'U2');
  assert.throws(
    () =>
      attainable(
        2,
        [
          { id: 'X', dose: 1 },
          { id: 'X', dose: 1 },
        ],
        [1, 1]
      ),
    /Duplicate/
  );
});

test('64 equal cups have exact counts past the JSON safe integer limit', () => {
  const r = attainable(64, cups(Array(64).fill(1)), [32, 32]);
  assert.equal(r.matches.combinations, '1832624140942590534');
  assert.equal(r.matches.nextCheck.ifPrepared, '916312070471295267');
  assert.equal(r.examples.length, 8);
  assert.equal(new Set(r.examples.map((x) => x.prepared.join(','))).size, 8);
  assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
  const all = attainable(64, cups(Array(64).fill(1)), [0, 64]);
  assert.equal(all.matches.combinations, String(2n ** 64n));
});

test('independent enumeration checks multiplicities and the best first question on 1,200 small shifts', () => {
  let state = 740285;
  function pick(n) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return Math.floor((state * n) / 4294967296);
  }
  for (let turn = 0; turn < 1200; ++turn) {
    const doses = Array.from({ length: pick(10) }, () => 1 + pick(6));
    const rows = cups(doses);
    const base = pick(29),
      low = pick(base + 4),
      high = low + pick(9);
    const r = attainable(base, rows, [low, high]);
    const by = new Map(),
      yes = doses.map(() => 0),
      actual = new Set();
    for (let mask = 0; mask < 2 ** doses.length; ++mask) {
      const taken = rows.filter((_, i) => (mask >> i) & 1);
      const b = base - taken.reduce((v, x) => v + x.dose, 0);
      if (b < low || b > high) continue;
      by.set(b, (by.get(b) ?? 0) + 1);
      for (let i = 0; i < rows.length; ++i) if ((mask >> i) & 1) yes[i]++;
      actual.add(taken.map((x) => x.id).join(','));
    }
    const n = actual.size;
    assert.equal(r.matches.combinations, String(n));
    assert.deepEqual(
      r.matches.byBalance,
      [...by]
        .sort((a, b) => a[0] - b[0])
        .map(([balance, v]) => ({ balance, combinations: String(v) }))
    );
    if (n) {
      const sample = new Set(r.examples.map((x) => x.prepared.join(',')));
      assert.equal(sample.size, Math.min(8, n));
      for (const key of sample) assert.ok(actual.has(key));
    }
    if (n <= 1) assert.equal(r.matches.nextCheck, null);
    else {
      const sizes = yes.map((y) => Math.max(y, n - y));
      const i = sizes.indexOf(Math.min(...sizes));
      assert.deepEqual(r.matches.nextCheck, {
        id: rows[i].id,
        ifPrepared: String(yes[i]),
        ifNotPrepared: String(n - yes[i]),
      });
    }
  }
});
