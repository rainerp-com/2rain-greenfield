/**
 * P2P-1: the pure match engine against a separate reference implementation
 * (rational numbers over BigInt, rounding written independently), driven by
 * the design's §5 examples and the design read's amendments 5-7, then by a
 * seeded property run of 10,000 random documents. Every red names the
 * invariant it guards.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  matchVariance,
  receiptCap,
  type MatchInput,
  type MatchLineInput,
  type MatchTolerance,
} from '../../packages/canonical-model/src/index.js';

// ------------------------------------------------------------- the oracle

interface Ratio {
  readonly n: bigint;
  readonly d: bigint;
}
const ratio = (text: string): Ratio => {
  const [whole, fraction = ''] = text.split('.');
  return { n: BigInt(whole! + fraction), d: 10n ** BigInt(fraction.length) };
};
const times = (a: Ratio, b: Ratio): Ratio => ({ n: a.n * b.n, d: a.d * b.d });
const minus = (a: Ratio, b: Ratio): Ratio => ({
  n: a.n * b.d - b.n * a.d,
  d: a.d * b.d,
});
/** floor(x + 1/2) for x >= 0: half up, which is half away from zero here. */
const roundHalfUp = (x: Ratio): bigint => (2n * x.n + x.d) / (2n * x.d);
const off = (pct: string | null | undefined): Ratio =>
  minus({ n: 1n, d: 1n }, times(ratio(pct ?? '0'), { n: 1n, d: 100n }));

function oracleLine(
  line: MatchLineInput,
  basis: MatchInput['priceBasis'],
  twoWay: readonly string[],
  scale: number,
) {
  const orderOnly = line.lineClass != null && twoWay.includes(line.lineClass);
  const cost =
    basis === 'deliveryCostElseOrder' && !orderOnly
      ? line.delivery?.unitCost
      : undefined;
  const expectedNet =
    cost != null
      ? ratio(cost)
      : times(ratio(line.order!.unitPrice), off(line.order!.discountPercent));
  const chargedNet = times(ratio(line.unitPrice), off(line.discountPercent));
  const minor = { n: 10n ** BigInt(scale), d: 1n };
  const charged = roundHalfUp(
    times(times(ratio(line.quantity), chargedNet), minor),
  );
  const expected = roundHalfUp(
    times(times(ratio(line.quantity), expectedNet), minor),
  );
  return { charged, expected, chargedNet, expectedNet };
}

// ---------------------------------------------------------------- helpers

const OFF: MatchTolerance = {
  revision: 1,
  pricePercent: null,
  lineAbsoluteMinor: null,
  documentAbsoluteMinor: null,
  absoluteCurrency: null,
  holdFavourable: true,
};
const tolerance = (over: Partial<MatchTolerance> = {}): MatchTolerance => ({
  ...OFF,
  ...over,
});
const goods = (
  lineId: string,
  quantity: string,
  unitPrice: string,
  expected: string,
  extra: Partial<MatchLineInput> = {},
): MatchLineInput => ({
  lineId,
  quantity,
  unitPrice,
  order: { unitPrice: expected, currency: 'CAD' },
  delivery: { currency: 'CAD' },
  ...extra,
});
const doc = (
  lines: readonly MatchLineInput[],
  over: Partial<MatchInput> = {},
): MatchInput => ({
  matchId: 'northstar.app:match.custom_mill_bill',
  version: 1,
  currency: 'CAD',
  moneyScale: 2,
  priceBasis: 'deliveryCostElseOrder',
  deliveryDeclared: true,
  twoWayClasses: ['freight', 'service'],
  tolerance: OFF,
  lines,
  ...over,
});
function evaluated(input: MatchInput) {
  const result = matchVariance(input);
  assert.ok(
    result.ok,
    JSON.stringify(result, (_, v) => (typeof v === 'bigint' ? String(v) : v)),
  );
  return result;
}
function refused(input: MatchInput) {
  const result = matchVariance(input);
  assert.ok(!result.ok, 'the engine evaluated a document it must refuse');
  return result;
}

// ------------------------------------------------------------- §5 examples

test('I1: a variance is charged minus expected line amounts, both rounded, never the unit difference times quantity', () => {
  const result = evaluated(doc([goods('a', '7', '1.115', '1.113')]));
  const [line] = result.lines;
  assert.equal(line!.chargedMinor, 781n);
  assert.equal(line!.expectedMinor, 779n);
  assert.equal(
    line!.varianceMinor,
    2n,
    'the variance came from the unit difference, not the rounded line amounts',
  );
  assert.equal(result.totalVarianceMinor, 2n);
});

test('I3: a 4.00% difference holds beyond 2% and passes within 5%; exactly at the limit passes', () => {
  const line = goods('a', '105', '10.40', '10.00');
  const held = evaluated(
    doc([line], { tolerance: tolerance({ pricePercent: '2' }) }),
  );
  assert.equal(held.totalVarianceMinor, 4200n);
  assert.equal(held.outcome, 'held');
  assert.deepEqual(held.lines[0]!.held, ['pricePercent']);
  assert.equal(
    evaluated(doc([line], { tolerance: tolerance({ pricePercent: '5' }) }))
      .outcome,
    'within',
  );
  assert.equal(
    evaluated(doc([line], { tolerance: tolerance({ pricePercent: '4' }) }))
      .outcome,
    'within',
    'a difference exactly at the limit held',
  );
});

test('tolerance off is not tolerance zero: null never holds, 0 holds any difference, equal prices always pass', () => {
  const differs = goods('a', '3', '10.01', '10.00');
  const same = goods('a', '3', '10.00', '10.00');
  assert.equal(evaluated(doc([differs])).outcome, 'within');
  assert.equal(
    evaluated(doc([differs], { tolerance: tolerance({ pricePercent: '0' }) }))
      .outcome,
    'held',
    'a zero price tolerance let a difference through',
  );
  assert.equal(
    evaluated(doc([same], { tolerance: tolerance({ pricePercent: '0' }) }))
      .outcome,
    'within',
    'a zero price tolerance held equal prices',
  );
  const absolute = tolerance({
    lineAbsoluteMinor: 0n,
    absoluteCurrency: 'CAD',
  });
  assert.deepEqual(
    evaluated(doc([differs], { tolerance: absolute })).lines[0]!.held,
    ['lineAbsolute'],
  );
  assert.equal(
    evaluated(doc([same], { tolerance: absolute })).outcome,
    'within',
  );
  // An absolute limit in another currency is not this document's limit.
  assert.equal(
    evaluated(
      doc([differs], { tolerance: { ...absolute, absoluteCurrency: 'USD' } }),
    ).outcome,
    'within',
  );
});

test('a tolerance holds per line: +42.00 and -42.00 on two lines hold within a 2% line limit', () => {
  const result = evaluated(
    doc(
      [goods('a', '105', '10.40', '10.00'), goods('b', '105', '9.60', '10.00')],
      { tolerance: tolerance({ pricePercent: '2' }) },
    ),
  );
  assert.equal(result.totalVarianceMinor, 0n);
  assert.equal(result.outcome, 'held', 'offsetting lines passed on the total');
  assert.deepEqual(
    result.lines.map((l) => l.held),
    [['pricePercent'], ['pricePercent']],
  );
});

test('a document total limit holds the sum of line variances', () => {
  const t = tolerance({ documentAbsoluteMinor: 500n, absoluteCurrency: 'CAD' });
  const lines = [
    goods('a', '10', '10.30', '10.00'),
    goods('b', '10', '10.30', '10.00'),
  ];
  const result = evaluated(doc(lines, { tolerance: t }));
  assert.equal(result.totalVarianceMinor, 600n);
  assert.deepEqual(result.documentHeld, ['documentAbsolute']);
  assert.equal(result.outcome, 'held');
  assert.equal(
    evaluated(doc(lines.slice(0, 1), { tolerance: t })).outcome,
    'within',
  );
});

test('a favourable variance holds by default and passes when the owner turns it off', () => {
  const cheaper = goods('a', '105', '10.00', '10.40');
  const on = tolerance({
    pricePercent: '2',
    lineAbsoluteMinor: 100n,
    documentAbsoluteMinor: 100n,
    absoluteCurrency: 'CAD',
  });
  const held = evaluated(doc([cheaper], { tolerance: on }));
  assert.equal(held.totalVarianceMinor, -4200n);
  assert.deepEqual(held.lines[0]!.held, ['pricePercent', 'lineAbsolute']);
  assert.deepEqual(held.documentHeld, ['documentAbsolute']);
  const passed = evaluated(
    doc([cheaper], { tolerance: { ...on, holdFavourable: false } }),
  );
  assert.equal(passed.outcome, 'within', 'a favourable-only variance held');
  // Turning favourable holds off never passes an unfavourable one.
  assert.equal(
    evaluated(
      doc([goods('a', '105', '10.80', '10.40')], {
        tolerance: { ...on, holdFavourable: false },
      }),
    ).outcome,
    'held',
  );
});

test('an expected unit of 0 holds any charge, even with every limit off; free and charged free pass', () => {
  const free = evaluated(doc([goods('a', '4', '1.00', '0')]));
  assert.deepEqual(free.lines[0]!.held, ['expectedZero']);
  assert.equal(free.outcome, 'held', 'free goods were charged without a hold');
  assert.equal(evaluated(doc([goods('a', '4', '0', '0')])).outcome, 'within');
});

test('the expected price is the order net of its discount; the charge is net of its own; tax never enters', () => {
  const result = evaluated(
    doc(
      [
        goods('a', '3', '9.00', '10.00', {
          order: { unitPrice: '10.00', discountPercent: '10', currency: 'CAD' },
        }),
      ],
      { tolerance: tolerance({ pricePercent: '0' }) },
    ),
  );
  assert.equal(
    result.lines[0]!.expectedMinor,
    2700n,
    'the order discount was ignored',
  );
  assert.equal(
    result.outcome,
    'within',
    'equal net prices held at zero tolerance',
  );
  const discounted = evaluated(
    doc([goods('a', '3', '10.00', '9.00', { discountPercent: '10' })]),
  );
  assert.equal(discounted.lines[0]!.chargedMinor, 2700n);
  assert.equal(discounted.totalVarianceMinor, 0n);
});

test('the delivery cost is expected when declared, else the order price; a two-way class always uses the order', () => {
  const costed = goods('a', '10', '10.00', '10.00', {
    delivery: { unitCost: '9.50', currency: 'CAD' },
  });
  const viaCost = evaluated(doc([costed]));
  assert.equal(viaCost.lines[0]!.expectedFrom, 'delivery');
  assert.equal(viaCost.totalVarianceMinor, 500n);
  const viaOrder = evaluated(doc([costed], { priceBasis: 'order' }));
  assert.equal(viaOrder.lines[0]!.expectedFrom, 'order');
  assert.equal(viaOrder.totalVarianceMinor, 0n);
  const freight = evaluated(
    doc([
      goods('f', '1', '120.00', '100.00', {
        lineClass: 'freight',
        delivery: null,
      }),
    ]),
  );
  assert.equal(freight.lines[0]!.expectedFrom, 'order');
  assert.equal(freight.totalVarianceMinor, 2000n);
});

test('a refusal is not a variance: a missing source, another currency or unit, or a quantity over the cap', () => {
  assert.equal(
    refused(doc([goods('a', '1', '1', '1', { order: null })])).code,
    'MATCH_SOURCE_REQUIRED',
  );
  assert.equal(
    refused(doc([goods('a', '1', '1', '1', { delivery: null })])).code,
    'MATCH_SOURCE_REQUIRED',
  );
  assert.equal(
    refused(
      doc([
        goods('a', '1', '1', '1', {
          order: { unitPrice: '1', currency: 'USD' },
        }),
      ]),
    ).code,
    'MATCH_CURRENCY_MISMATCH',
  );
  assert.equal(
    refused(
      doc([
        goods('a', '1', '1', '1', {
          delivery: { unitCost: '1', currency: 'USD' },
        }),
      ]),
    ).code,
    'MATCH_CURRENCY_MISMATCH',
    'a delivery in another currency was matched',
  );
  assert.equal(
    refused(
      doc([
        goods('a', '1', '1', '1', {
          unit: 'kg',
          order: { unitPrice: '1', unit: 'lb', currency: 'CAD' },
        }),
      ]),
    ).code,
    'MATCH_UNIT_MISMATCH',
  );
  // I4: received 100, returned 20, nothing billed: 80 remain; 100 refuses.
  const over = refused(
    doc([goods('a', '100', '10.00', '10.00', { remainingQuantity: '80' })]),
  );
  assert.equal(
    over.code,
    'MATCH_QUANTITY_OVER_CAP',
    'a line over its cap was evaluated',
  );
  const exact = evaluated(
    doc([goods('a', '80', '10.00', '10.00', { remainingQuantity: '80.000' })]),
  );
  assert.equal(exact.lines[0]!.chargedMinor, 80000n);
  for (const bad of [
    goods('a', '-1', '1', '1'),
    goods('a', '1', '1e3', '1'),
    goods('a', '1', '1', '1', { discountPercent: '100.01' }),
  ])
    assert.equal(refused(doc([bad])).code, 'MATCH_INPUT_INVALID');
  assert.equal(refused(doc([])).code, 'MATCH_INPUT_INVALID');
});

test('the digest binds what is approved: an edited price, quantity or tolerance moves it; line order does not', () => {
  const lines = [
    goods('a', '105', '10.40', '10.00'),
    goods('b', '3', '2.00', '2.00'),
  ];
  const digest = (input: MatchInput) => evaluated(input).varianceDigest;
  const base = digest(doc(lines));
  assert.match(base, /^[a-f0-9]{64}$/u);
  assert.equal(digest(doc([...lines].reverse())), base);
  assert.notEqual(
    digest(doc([goods('a', '105', '10.50', '10.00'), lines[1]!])),
    base,
    'an edited price kept the approved digest',
  );
  assert.notEqual(
    digest(doc([goods('a', '106', '10.40', '10.00'), lines[1]!])),
    base,
  );
  assert.notEqual(
    digest(doc(lines, { tolerance: tolerance({ revision: 2 }) })),
    base,
    'a tolerance edit kept the approved digest',
  );
  assert.notEqual(digest(doc(lines, { version: 2 })), base);
  assert.notEqual(
    digest(
      doc([
        goods('a', '105', '10.40', '10.00', {
          order: { unitPrice: '10.10', currency: 'CAD' },
        }),
        lines[1]!,
      ]),
    ),
    base,
    'a source price edit kept the approved digest',
  );
});

test('receiptCap: the allowance is on the ordered quantity, floored to scale, before a closure', () => {
  assert.equal(receiptCap('100', '5', null, 0), '105');
  assert.equal(
    receiptCap('100', '5', '10', 0),
    '95',
    'the allowance was taken after the closure',
  );
  assert.equal(
    receiptCap('7', '5', null, 0),
    '7',
    'the allowance was rounded up',
  );
  assert.equal(receiptCap('7', '5', null, 2), '7.35');
  assert.equal(receiptCap('7', '5', '0.5', 2), '6.85');
  assert.equal(receiptCap('100', null, null, 4), '100.0000');
  assert.equal(receiptCap('100', '0', null, 0), '100');
  assert.equal(receiptCap('10', '0', '11', 0), null);
  assert.equal(receiptCap('1.25', '5', null, 1), null);
  assert.equal(receiptCap('-1', '5', null, 0), null);
});

// ------------------------------------------------------- property (seeded)

function prng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('property: 10,000 random documents agree with the oracle line by line, and the sum identity holds exactly', () => {
  const random = prng(20261211);
  const pick = (n: number) => Math.floor(random() * n);
  const decimal = (whole: number, places: number) => {
    const w = String(pick(whole));
    if (places === 0) return w;
    const p = pick(places + 1);
    return p === 0
      ? w
      : `${w}.${Array.from({ length: p }, () => String(pick(10))).join('')}`;
  };
  for (let run = 0; run < 10_000; run += 1) {
    const scale = [0, 2, 2, 3][pick(4)]!;
    const basis = random() < 0.5 ? 'order' : 'deliveryCostElseOrder';
    const lines: MatchLineInput[] = Array.from(
      { length: 1 + pick(6) },
      (_, i) => ({
        lineId: `l${String(pick(1000))}-${String(i)}`,
        lineClass: random() < 0.2 ? 'freight' : null,
        quantity: decimal(500, 4),
        unitPrice: decimal(2000, 4),
        discountPercent: random() < 0.3 ? decimal(100, 2) : null,
        order: {
          unitPrice: decimal(2000, 4),
          discountPercent: random() < 0.3 ? decimal(100, 2) : null,
          currency: 'CAD',
        },
        delivery: {
          unitCost: random() < 0.5 ? decimal(2000, 4) : null,
          currency: 'CAD',
        },
      }),
    );
    const input = doc(lines, {
      moneyScale: scale,
      priceBasis: basis,
      tolerance: tolerance({ pricePercent: decimal(10, 2) }),
    });
    const result = evaluated(input);
    let charged = 0n;
    let expected = 0n;
    let variance = 0n;
    for (const line of lines) {
      const want = oracleLine(line, basis, input.twoWayClasses, scale);
      const got = result.lines.find((l) => l.lineId === line.lineId)!;
      assert.equal(
        got.chargedMinor,
        want.charged,
        `charged ${line.lineId} run ${String(run)}`,
      );
      assert.equal(
        got.expectedMinor,
        want.expected,
        `expected ${line.lineId} run ${String(run)}`,
      );
      assert.equal(
        got.varianceMinor,
        want.charged - want.expected,
        `variance ${line.lineId}`,
      );
      // A hold for price is exactly |charged net - expected net| > p% of expected net.
      const difference = minus(want.chargedNet, want.expectedNet);
      const limit = times(
        times(ratio(input.tolerance.pricePercent!), { n: 1n, d: 100n }),
        want.expectedNet,
      );
      const exceeds =
        want.expectedNet.n === 0n
          ? want.chargedNet.n !== 0n
          : (difference.n < 0n ? -difference.n : difference.n) * limit.d >
            limit.n * difference.d;
      assert.equal(
        got.held.length > 0,
        exceeds,
        `hold ${line.lineId} run ${String(run)}`,
      );
      charged += want.charged;
      expected += want.expected;
      variance += got.varianceMinor;
    }
    assert.equal(result.chargedTotalMinor, charged);
    assert.equal(result.expectedTotalMinor, expected);
    assert.equal(
      result.totalVarianceMinor,
      variance,
      'the document variance is not the sum of its line variances',
    );
    assert.equal(result.totalVarianceMinor, charged - expected);
  }
});
