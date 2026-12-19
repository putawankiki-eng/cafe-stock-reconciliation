import test from 'node:test';
import assert from 'node:assert/strict';
import { json, path } from '../lib.mjs';
import { attainable, instant, reconcile } from '../reconcile.mjs';

const fresh = () => json(path('examples', 'night.json'));
const row = (book, id) => book.events.find((e) => e.id === id);

test('a plausible interval hides a physically impossible count', () => {
  const actual = reconcile(fresh());
  assert.equal(actual.base, 2000);
  assert.deepEqual(actual.variance, [-150, 150]);
  assert.deepEqual(actual.balances, [1700, 1820, 1880, 2000]);
  assert.equal(actual.status, 'between');
  assert.equal(actual.gap, 30);
  assert.deepEqual(actual.examples, [
    { balance: 1820, prepared: ['U2'] },
    { balance: 1880, prepared: ['U1'] },
  ]);
});
test('a refund consumes stock, a cancelled cup does not', () => {
  const result = reconcile(fresh());
  assert.equal(result.trace.find((t) => t.id === 'S1').delta, -120);
  assert.equal(result.trace.find((t) => t.id === 'C1').delta, 0);
});
test('the revision boundary is inclusive and offsets normalize', () => {
  const book = fresh();
  book.recipes.reverse();
  assert.deepEqual(reconcile(book).unknown, [
    { id: 'U1', dose: 120 },
    { id: 'U2', dose: 180 },
  ]);
  assert.equal(
    instant('2026-04-14T17:00:00Z'),
    instant('2026-04-15T00:00:00+07:00')
  );
});
test('stable event IDs suppress a retry but not a second physical movement', () => {
  const book = fresh();
  const result = reconcile(book);
  assert.deepEqual(result.retries, ['DEL']);
  assert.deepEqual(result.outside, ['NEXT']);
  assert.equal(result.trace.find((t) => t.id === 'DEL').delta, 1000);
  book.events[1].id = 'DEL2';
  assert.equal(reconcile(book).base, 3000);
});
test('row order cannot select a different witness or recipe', () => {
  const book = fresh();
  const expected = reconcile(book);
  book.events.reverse();
  book.recipes.reverse();
  assert.deepEqual(reconcile(book), expected);
});
test('an inclusive count tolerance may admit two whole-cup explanations', () => {
  const book = fresh();
  book.count = [1820, 1880];
  const result = reconcile(book);
  assert.equal(result.status, 'possible');
  assert.equal(result.examples.length, 2);
  assert.equal(result.gap, 0);
  assert.equal(row(book, 'U1').made, 'unknown');
});
test('resolve both cups, recount and balance', () => {
  const book = fresh();
  row(book, 'U1').made = 'no';
  row(book, 'U2').made = 'yes';
  book.count = [1820, 1820];
  assert.equal(reconcile(book).status, 'balanced');
  book.count = [1810, 1830];
  assert.equal(reconcile(book).status, 'overlap');
});
test('shortfall, excess, and nonnegative balances', () => {
  const unknown = [
    { id: 'A', dose: 120 },
    { id: 'B', dose: 200 },
  ];
  assert.equal(attainable(150, unknown, [0, 10]).status, 'short');
  assert.equal(attainable(150, unknown, [160, 170]).status, 'over');
  assert.deepEqual(attainable(150, unknown, [0, 10]).balances, [30, 150]);
});
test('a grams ledger with a transfer in and no sales', () => {
  const book = fresh();
  Object.assign(book, {
    sku: 'TEA',
    unit: 'g',
    opening: 50,
    count: [250, 250],
    recipes: [],
    events: [{ id: 'A', at: book.start, kind: 'in', unit: 'g', amount: 200 }],
  });
  assert.equal(reconcile(book).status, 'balanced');
});
for (const [title, edit, error] of [
  [
    'retry after cutoff conflicts',
    (b) => {
      b.events[1].at = b.end;
    },
    /Conflicting event/,
  ],
  [
    'same quantity, different packs',
    (b) => {
      b.events[1].size = 500;
      b.events[1].packs = 2;
    },
    /Conflicting/,
  ],
  [
    'mixed units',
    (b) => {
      row(b, 'W1').unit = 'g';
    },
    /Unit mismatch/,
  ],
  [
    'ambiguous preparation',
    (b) => {
      delete row(b, 'S1').made;
    },
    /preparation/,
  ],
  [
    'multi-cup row',
    (b) => {
      row(b, 'U1').qty = 2;
    },
    /Unexpected field/,
  ],
  [
    'future recipe only',
    (b) => {
      b.recipes.shift();
    },
    /Missing recipe/,
  ],
  [
    'revision collision',
    (b) => {
      b.recipes[1].from = b.recipes[0].from;
    },
    /Duplicate recipe/,
  ],
  [
    'bad date',
    (b) => {
      b.start = '2026-02-30T20:00:00Z';
    },
    /Invalid date/,
  ],
  [
    'missing offset',
    (b) => {
      b.start = '2026-04-14T20:00:00';
    },
    /offset/,
  ],
  [
    'unknown offset',
    (b) => {
      b.start = '2026-04-14T20:00:00-00:00';
    },
    /offset/,
  ],
  [
    'empty shift',
    (b) => {
      b.start = b.end;
    },
    /window/,
  ],
  [
    'count bounds reversed',
    (b) => {
      b.count = [51, 50];
    },
    /count interval/,
  ],
  [
    'fractional dose',
    (b) => {
      b.recipes[0].dose = 0.5;
    },
    /integer/,
  ],
  [
    'unsafe addition',
    (b) => {
      b.opening = Number.MAX_SAFE_INTEGER;
    },
    /integer/,
  ],
  [
    'negative closing due to known usage',
    (b) => {
      row(b, 'W1').amount = 3000;
    },
    /negative close/,
  ],
]) {
  test('reject ' + title, () => {
    const book = fresh();
    edit(book);
    assert.throws(() => reconcile(book), error);
  });
}
test('exact analysis has explicit limits', () => {
  assert.throws(
    () => attainable(1, Array(65).fill({ dose: 1 }), [1, 1]),
    /Too many/
  );
  const rows = Array.from({ length: 16 }, (_, i) => ({
    id: String(i),
    dose: 2 ** i,
  }));
  assert.throws(() => attainable(65535, rows, [1, 1]), /balance limit/);
});
test('independent enumeration checks all subsets for 500 deterministic ledgers', () => {
  let state = 4207;
  function pick(max) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((max * state) / 4294967296);
  }
  for (let n = 0; n < 500; n++) {
    const base = pick(1000),
      low = pick(1000),
      high = low + pick(40);
    const amounts = Array.from({ length: pick(10) }, () => 1 + pick(200));
    const rows = amounts.map((dose, id) => ({ id, dose }));
    const possible = new Set();
    for (let mask = 0; mask < 2 ** amounts.length; mask++) {
      const closing = amounts.reduce(
        (value, dose, i) => (mask & (1 << i) ? value - dose : value),
        base
      );
      if (closing >= 0) possible.add(closing);
    }
    const r = attainable(base, rows, [low, high]);
    assert.deepEqual(
      r.balances,
      [...possible].sort((a, b) => a - b)
    );
    const nearest = Math.min(
      ...[...possible].map((b) => (b < low ? low - b : b > high ? b - high : 0))
    );
    assert.equal(r.gap, nearest);
    for (const ex of r.examples) {
      assert.equal(new Set(ex.prepared).size, ex.prepared.length);
      assert.equal(
        base - ex.prepared.reduce((s, id) => s + amounts[id], 0),
        ex.balance
      );
    }
  }
});
