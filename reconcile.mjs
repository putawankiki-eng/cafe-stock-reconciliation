import { isDeepStrictEqual } from 'node:util';

function check(ok, reason) {
  if (!ok) throw new Error(reason);
}
function integer(n, min = 0) {
  check(
    Number.isSafeInteger(n) && n >= min,
    'Expected a safe integer >= ' + min
  );
  return n;
}
function sum(a, b) {
  return integer(a + b, Number.MIN_SAFE_INTEGER);
}
function label(value) {
  check(
    typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value),
    'Invalid ID'
  );
  return value;
}
function exact(row, keys) {
  check(
    row && typeof row === 'object' && !Array.isArray(row),
    'Expected an object'
  );
  const extras = Object.keys(row).filter((k) => !keys.includes(k));
  check(!extras.length, 'Unexpected field ' + extras.join(', '));
}

export function instant(text) {
  check(
    typeof text === 'string' &&
      /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))$/.test(
        text
      ) &&
      !text.endsWith('-00:00'),
    'Require seconds and a known UTC offset'
  );
  const date = new Date(text.slice(0, 19) + 'Z');
  check(
    Number.isFinite(+date) &&
      date.toISOString().slice(0, 19) === text.slice(0, 19),
    'Invalid date'
  );
  return Date.parse(text);
}

function normalize(row, unit) {
  const allowed = ['id', 'at', 'kind'];
  const value = { id: label(row.id), at: instant(row.at), kind: row.kind };
  if (row.kind === 'cup') {
    exact(row, [...allowed, 'product', 'made', 'refunded']);
    check(
      ['yes', 'no', 'unknown'].includes(row.made),
      'Missing preparation status'
    );
    check(
      row.refunded === undefined || typeof row.refunded === 'boolean',
      'Invalid refund'
    );
    return {
      ...value,
      product: label(row.product),
      made: row.made,
      refunded: row.refunded ?? false,
    };
  }
  check(unit === row.unit, 'Unit mismatch for ' + row.id);
  if (row.kind === 'delivery') {
    exact(row, [...allowed, 'packs', 'size', 'unit']);
    return {
      ...value,
      packs: integer(row.packs, 1),
      size: integer(row.size, 1),
    };
  }
  check(['in', 'out', 'spill'].includes(row.kind), 'Unknown movement');
  exact(row, [...allowed, 'amount', 'unit']);
  return { ...value, amount: integer(row.amount, 1) };
}

// For one particular cup of dose d, the count at balance b equals the
// count without that cup at b plus the count without it at b+d.
// Work from high balances down. Truncating negative closes is harmless:
// all the terms we read have an equal or larger balance.
function splitCounts(dose, states, balances, low, high) {
  const without = new Map();
  let prepared = 0n;
  for (let j = balances.length - 1; j >= 0; --j) {
    const b = balances[j];
    const yes = without.get(b + dose) ?? 0n;
    without.set(b, states.get(b).ways - yes);
    if (low <= b && b <= high) prepared += yes;
  }
  return prepared;
}

// Choose one record that minimizes the larger remaining set. This is a
// one-step decision, with no assumption about how likely a pour was.
function nextRecord(unknown, states, balances, low, high, total) {
  if (total < 2n) return null;
  let best = total;
  let next = null;
  const seen = new Set();
  for (const { id, dose } of unknown) {
    if (seen.has(dose)) continue;
    seen.add(dose);
    const yes = splitCounts(dose, states, balances, low, high);
    const no = total - yes;
    const worst = yes > no ? yes : no;
    if (worst < best) {
      next = { id, ifPrepared: String(yes), ifNotPrepared: String(no) };
      best = worst;
      if (best * 2n <= total + 1n) break;
    }
  }
  return next;
}

const sampleLimit = 8;

// Each row is an individually identified cup. Count histories exactly,
// while retaining only bounded illustrative masks per balance.
export function attainable(base, unknown, count) {
  integer(base);
  const [low, high] = count;
  check(integer(low) <= integer(high), 'Invalid count interval');
  check(unknown.length <= 64, 'Too many unresolved cups for exact review');
  check(
    new Set(unknown.map((x) => x.id)).size === unknown.length,
    'Duplicate unresolved cup ID'
  );
  const states = new Map([[base, { ways: 1n, masks: [0n] }]]);
  for (const [index, { dose }] of unknown.entries()) {
    integer(dose, 1);
    const bit = 1n << BigInt(index);
    // Never mutate a snapshot value. A dose may be used at most once.
    for (const [before, prev] of [...states]) {
      const after = before - dose;
      if (after < 0) continue;
      const hold = states.get(after);
      const masks = hold ? hold.masks.slice() : [];
      for (const m of prev.masks) {
        if (masks.length === sampleLimit) break;
        masks.push(m | bit);
      }
      states.set(after, { ways: (hold?.ways ?? 0n) + prev.ways, masks });
      check(states.size <= 32768, 'Exact review exceeds the balance limit');
    }
  }
  const balances = [...states.keys()].sort((a, b) => a - b);
  const distance = (n) => Math.max(low - n, n - high, 0);
  const gap = Math.min(...balances.map(distance));
  const nearest = balances.filter((n) => distance(n) === gap);
  const expected = [balances[0], base];
  const variance = [low - base, high - expected[0]];
  const status =
    variance[1] < 0
      ? 'short'
      : variance[0] > 0
        ? 'over'
        : gap > 0
          ? 'between'
          : unknown.length
            ? 'possible'
            : low === high
              ? 'balanced'
              : 'overlap';
  const examples = [];
  // Show one witness per nearest balance before repeating a balance.
  for (let i = 0; i < sampleLimit; ++i) {
    const previousLength = examples.length;
    for (const balance of nearest) {
      const mask = states.get(balance).masks[i];
      if (mask === undefined) continue;
      const prepared = unknown
        .filter((_, j) => mask & (1n << BigInt(j)))
        .map((x) => x.id);
      examples.push({ balance, prepared });
      if (examples.length === sampleLimit) break;
    }
    if (examples.length === sampleLimit || previousLength === examples.length)
      break;
  }
  const byBalance =
    gap > 0
      ? []
      : nearest.map((balance) => ({
          balance,
          combinations: String(states.get(balance).ways),
        }));
  const total = byBalance.reduce((s, x) => s + BigInt(x.combinations), 0n);
  const matches = {
    combinations: String(total),
    byBalance,
    nextCheck: nextRecord(unknown, states, balances, low, high, total),
  };
  return { status, expected, variance, balances, gap, examples, matches };
}

export function reconcile(book) {
  exact(book, [
    'sku',
    'unit',
    'opening',
    'count',
    'start',
    'end',
    'recipes',
    'events',
  ]);
  const { sku, unit, opening, count, recipes, events } = book;
  label(sku);
  check(unit === 'g' || unit === 'mL', 'Unsupported unit');
  check(
    Array.isArray(count) && count.length === 2,
    'Expected two count bounds'
  );
  check(
    Array.isArray(events) && Array.isArray(recipes),
    'Expected event and recipe arrays'
  );
  const start = instant(book.start),
    end = instant(book.end);
  check(start < end, 'Invalid shift window');
  const byProduct = new Map();
  for (const row of recipes) {
    exact(row, ['product', 'from', 'dose']);
    const key = label(row.product);
    const versions = byProduct.get(key) ?? [];
    const from = instant(row.from);
    check(!versions.some((v) => v.from === from), 'Duplicate recipe revision');
    versions.push({ from, dose: integer(row.dose, 1) });
    byProduct.set(key, versions);
  }
  for (const versions of byProduct.values())
    versions.sort((a, b) => b.from - a.from);
  const unique = new Map(),
    retries = [];
  for (const event of events) {
    const row = normalize(event, unit);
    if (unique.has(row.id)) {
      check(
        isDeepStrictEqual(row, unique.get(row.id)),
        'Conflicting event ' + row.id
      );
      retries.push(row.id);
    } else unique.set(row.id, row);
  }
  const unknown = [],
    trace = [],
    outside = [];
  let base = integer(opening);
  const sorted = [...unique.values()].sort(
    (a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
  for (const row of sorted) {
    const { at, id, kind } = row;
    if (at < start || at >= end) {
      outside.push(id);
      continue;
    }
    const detail = { id, kind, at: new Date(at).toISOString() };
    let delta = 0;
    if (kind === 'cup') {
      detail.made = row.made;
      detail.refunded = row.refunded;
      if (row.made !== 'no') {
        const version = byProduct.get(row.product)?.find((v) => v.from <= at);
        check(version, 'Missing recipe for ' + id);
        detail.revision = new Date(version.from).toISOString();
        detail.dose = version.dose;
        if (row.made === 'unknown') unknown.push({ id, dose: version.dose });
        else delta = -version.dose;
      }
    } else if (kind === 'delivery') delta = integer(row.packs * row.size);
    else delta = kind === 'in' ? row.amount : -row.amount;
    base = sum(base, delta);
    trace.push({ ...detail, delta });
  }
  check(base >= 0, 'Known movements imply a negative close. Review inputs.');
  return {
    sku,
    unit,
    opening,
    count,
    base,
    unknown,
    retries: retries.sort(),
    outside,
    trace,
    ...attainable(base, unknown, count),
  };
}
