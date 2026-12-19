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

// A transition reads only the preceding layer. A cup can never be reused.
// A single predecessor chain per distinct balance gives one possible explanation.
export function attainable(base, unknown, count) {
  integer(base);
  const [low, high] = count;
  check(integer(low) <= integer(high), 'Invalid count interval');
  check(unknown.length <= 64, 'Too many unresolved cups for exact review');
  const states = new Map([[base, null]]);
  for (const { id, dose } of unknown) {
    integer(dose, 1);
    for (const [before, prev] of [...states]) {
      const after = before - dose;
      if (after < 0 || states.has(after)) continue;
      states.set(after, { id, prev });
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
  const examples = nearest.slice(0, 2).map((balance) => {
    const prepared = [];
    for (let link = states.get(balance); link; link = link.prev)
      prepared.push(link.id);
    return { balance, prepared: prepared.reverse() };
  });
  return { status, expected, variance, balances, gap, examples };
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
