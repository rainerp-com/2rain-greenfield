import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CCA_CLASS_ROWS,
  CCA_REFUSED_CLASSES,
} from '../../packages/domain/src/bookkeeping/cca-catalog.js';
import {
  ccaPoolSchedule,
  ccaPoolYear,
  CcaRefusal,
  type CcaPoolYearInput,
} from '../../packages/domain/src/bookkeeping/cca.js';
// The independent oracle: billing's rational, written separately from cca.ts.
import {
  Fraction,
  decimal,
} from '../../packages/domain/src/billing/fraction.js';

const calendarYear = (year: number) => ({
  taxYearStart: `${year}-01-01`,
  taxYearEnd: `${year + 1}-01-01`,
});
const pick = (r: ReturnType<typeof ccaPoolYear>) => ({
  maximum: r.maximumMinor,
  claim: r.claimMinor,
  recapture: r.recaptureMinor,
  terminalLoss: r.terminalLossMinor,
  closing: r.closingUccMinor,
});

const oracleD = (proceedsMinor: bigint) =>
  ccaPoolSchedule([
    {
      classId: '10',
      currency: 'CAD',
      ...calendarYear(2017),
      additions: [{ costMinor: 5_000_000n, availableForUseDay: '2017-03-01' }],
      disposals: [],
      propertyRemainsAtYearEnd: true,
    },
    {
      classId: '10',
      currency: 'CAD',
      ...calendarYear(2018),
      additions: [],
      disposals: [],
      propertyRemainsAtYearEnd: true,
    },
    {
      classId: '10',
      currency: 'CAD',
      ...calendarYear(2019),
      additions: [],
      disposals: [
        { proceedsMinor, capitalCostMinor: 5_000_000n, day: '2019-06-30' },
      ],
      propertyRemainsAtYearEnd: false,
    },
  ]);

test('CCA-1 oracle D: truck 50,000.00 in class 10 at 30% under the half-year rule gives 7,500.00, 12,750.00, then recapture 5,250.00', () => {
  const [y1, y2, y3] = oracleD(3_500_000n);
  assert.deepEqual(pick(y1!), {
    maximum: 750_000n,
    claim: 750_000n,
    recapture: 0n,
    terminalLoss: 0n,
    closing: 4_250_000n,
  });
  assert.equal(y1!.firstYearAdjustment, '-2500000');
  assert.deepEqual(pick(y2!), {
    maximum: 1_275_000n,
    claim: 1_275_000n,
    recapture: 0n,
    terminalLoss: 0n,
    closing: 2_975_000n,
  });
  assert.deepEqual(pick(y3!), {
    maximum: 0n,
    claim: 0n,
    recapture: 525_000n,
    terminalLoss: 0n,
    closing: 0n,
  });
  assert.equal(y1!.confirmation, 'accountantToConfirm');
});

test('CCA-1 oracle D variant: proceeds 60,000.00 above cost deduct only the cost; recapture 20,250.00 and 10,000.00 is a capital gain', () => {
  const y3 = oracleD(6_000_000n)[2]!;
  assert.deepEqual(
    {
      deducted: y3.deductedProceedsMinor,
      recapture: y3.recaptureMinor,
      aboveCost: y3.proceedsAboveCostMinor,
    },
    { deducted: 5_000_000n, recapture: 2_025_000n, aboveCost: 1_000_000n },
  );
});

test('CCA-1: the accelerated first-year factor reads the available-for-use day (truck in 2020: 22,500.00)', () => {
  const year = ccaPoolYear({
    classId: '10',
    currency: 'CAD',
    ...calendarYear(2020),
    openingUccMinor: 0n,
    additions: [{ costMinor: 5_000_000n, availableForUseDay: '2020-05-01' }],
    disposals: [],
    propertyRemainsAtYearEnd: true,
  });
  assert.equal(year.maximumMinor, 2_250_000n);
  const ineligible = ccaPoolYear({
    classId: '10',
    currency: 'CAD',
    ...calendarYear(2020),
    openingUccMinor: 0n,
    additions: [
      {
        costMinor: 5_000_000n,
        availableForUseDay: '2020-05-01',
        acceleratedIneligible: true,
      },
    ],
    disposals: [],
    propertyRemainsAtYearEnd: true,
  });
  assert.equal(ineligible.maximumMinor, 750_000n);
});

test('CCA-1: the first-year factor applies to net additions, and proceeds reduce the lowest factor first', () => {
  const year = ccaPoolYear({
    classId: '10',
    currency: 'CAD',
    ...calendarYear(2025),
    openingUccMinor: 2_000_000n,
    additions: [
      { costMinor: 1_000_000n, availableForUseDay: '2025-02-01' },
      {
        costMinor: 1_000_000n,
        availableForUseDay: '2025-03-01',
        acceleratedIneligible: true,
      },
    ],
    disposals: [
      {
        proceedsMinor: 400_000n,
        capitalCostMinor: 400_000n,
        day: '2025-04-01',
      },
    ],
    propertyRemainsAtYearEnd: true,
  });
  // 20,000 + 20,000 − 4,000 = 36,000; half-year group nets 6,000 → −3,000; base 33,000 × 30%.
  assert.deepEqual(
    { adjustment: year.firstYearAdjustment, maximum: year.maximumMinor },
    { adjustment: '-300000', maximum: 990_000n },
  );
});

test('CCA-1: a short tax year prorates the maximum by days over 365', () => {
  const year = ccaPoolYear({
    classId: '8',
    currency: 'CAD',
    taxYearStart: '2027-01-01',
    taxYearEnd: '2027-07-01',
    openingUccMinor: 10_000_000n,
    additions: [],
    disposals: [],
    propertyRemainsAtYearEnd: true,
  });
  // 100,000.00 × 20% × 181/365 = 9,917.808… → floor 9,917.80.
  assert.deepEqual(
    { fraction: year.shortYearFraction, maximum: year.maximumMinor },
    { fraction: '181/365', maximum: 991_780n },
  );
});

test('CCA-1: a claim is optional and never above the maximum', () => {
  const input: CcaPoolYearInput = {
    classId: '8',
    currency: 'CAD',
    ...calendarYear(2027),
    openingUccMinor: 1_000_000n,
    additions: [],
    disposals: [],
    propertyRemainsAtYearEnd: true,
  };
  const full = ccaPoolYear(input);
  assert.deepEqual(
    [full.claimSource, full.claimMinor, full.closingUccMinor],
    ['maximum', 200_000n, 800_000n],
  );
  const partial = ccaPoolYear({ ...input, claimMinor: 50_000n });
  assert.deepEqual(
    [partial.claimSource, partial.claimMinor, partial.closingUccMinor],
    ['person', 50_000n, 950_000n],
  );
  const none = ccaPoolYear({ ...input, claimMinor: 0n });
  assert.equal(none.closingUccMinor, 1_000_000n);
  assert.throws(
    () => ccaPoolYear({ ...input, claimMinor: 200_001n }),
    (error: unknown) =>
      error instanceof CcaRefusal && error.code === 'cca.claimExceedsMaximum',
    'a claim above the maximum is refused by name',
  );
});

test('CCA-1: a class with no property left and a positive balance gives a terminal loss and no claim', () => {
  const input: CcaPoolYearInput = {
    classId: '8',
    currency: 'CAD',
    ...calendarYear(2027),
    openingUccMinor: 1_000_000n,
    additions: [],
    disposals: [
      {
        proceedsMinor: 300_000n,
        capitalCostMinor: 2_000_000n,
        day: '2027-05-01',
      },
    ],
    propertyRemainsAtYearEnd: false,
  };
  assert.deepEqual(pick(ccaPoolYear(input)), {
    maximum: 0n,
    claim: 0n,
    recapture: 0n,
    terminalLoss: 700_000n,
    closing: 0n,
  });
  assert.throws(
    () => ccaPoolYear({ ...input, claimMinor: 1n }),
    (error: unknown) =>
      error instanceof CcaRefusal && error.code === 'cca.claimNotAllowed',
  );
  // Property left: no terminal loss; the pool continues.
  const continuing = ccaPoolYear({ ...input, propertyRemainsAtYearEnd: true });
  assert.deepEqual(
    [continuing.terminalLossMinor, continuing.closingUccMinor],
    [0n, 560_000n],
  );
});

test('CCA-1 amendment 20: every class with its own rules is refused by name, never computed as a pool', () => {
  const base: CcaPoolYearInput = {
    classId: '10',
    currency: 'CAD',
    ...calendarYear(2027),
    openingUccMinor: 0n,
    additions: [{ costMinor: 4_000_000n, availableForUseDay: '2027-02-01' }],
    disposals: [],
    propertyRemainsAtYearEnd: true,
  };
  const codes = CCA_REFUSED_CLASSES.map((entry) => {
    try {
      ccaPoolYear({ ...base, classId: entry.classId });
      return `${entry.classId}: computed`;
    } catch (error) {
      assert.ok(error instanceof CcaRefusal);
      assert.ok(error.message.includes(entry.rule), error.message);
      return `${entry.classId}: ${error.code}`;
    }
  });
  assert.deepEqual(
    codes,
    CCA_REFUSED_CLASSES.map(
      (entry) => `${entry.classId}: cca.classRuleNotModelled`,
    ),
  );
  for (const id of ['10.1', '54', '13', '14', '12'])
    assert.ok(
      CCA_REFUSED_CLASSES.some((entry) => entry.classId === id),
      id,
    );
  const refusedCode = (input: CcaPoolYearInput) => {
    try {
      ccaPoolYear(input);
      return 'computed';
    } catch (error) {
      return error instanceof CcaRefusal ? error.code : String(error);
    }
  };
  assert.equal(
    refusedCode({ ...base, classId: '99' }),
    'cca.classUnknownForDate',
  );
  assert.equal(refusedCode({ ...base, currency: 'USD' }), 'cca.currencyNotCad');
  assert.equal(
    refusedCode({
      ...base,
      additions: [{ costMinor: 1n, availableForUseDay: '2028-01-01' }],
    }),
    'cca.dayOutsideTaxYear',
  );
  assert.equal(
    refusedCode({ ...base, taxYearEnd: '2028-02-01' }),
    'cca.taxYearInvalid',
  );
});

test('CCA-1 catalog: every rate, factor and date range is a data row marked accountant to confirm, and the factor ranges tile', () => {
  const ids = CCA_CLASS_ROWS.map((row) => row.classId);
  assert.equal(new Set(ids).size, ids.length);
  for (const row of CCA_CLASS_ROWS) {
    assert.equal(row.confirmation, 'accountantToConfirm');
    assert.match(row.rate, /^0\.\d+$/u);
    assert.ok(!CCA_REFUSED_CLASSES.some((r) => r.classId === row.classId));
    const factors = row.firstYearFactors;
    assert.equal(factors[0]!.from, null, row.classId);
    assert.equal(factors.at(-1)!.to, null, row.classId);
    factors.forEach((factor, index) => {
      assert.equal(factor.confirmation, 'accountantToConfirm');
      if (index > 0) assert.equal(factor.from, factors[index - 1]!.to);
    });
  }
});

// ---- independent oracle over a generated grid ---------------------------------

function lcg(seed: number) {
  let state = seed >>> 0;
  return (limit: number) => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state % limit;
  };
}

/** Billing's Fraction re-derives the maximum from the definitions, separately. */
function oracleMaximum(input: CcaPoolYearInput, rate: string, days: number) {
  const factorOf = (day: string, ineligible: boolean) => {
    if (ineligible) return decimal('0.5');
    if (day < '2018-11-21') return decimal('0.5');
    if (day < '2024-01-01') return decimal('1.5');
    if (day < '2028-01-01') return decimal('1');
    return decimal('0.5');
  };
  const deducted = input.disposals.reduce(
    (sum, d) =>
      sum +
      (d.proceedsMinor < d.capitalCostMinor
        ? d.proceedsMinor
        : d.capitalCostMinor),
    0n,
  );
  const additions = input.additions.reduce((s, a) => s + a.costMinor, 0n);
  const undepreciated = input.openingUccMinor + additions - deducted;
  if (undepreciated < 0n) return { maximum: 0n, undepreciated };
  if (!input.propertyRemainsAtYearEnd && undepreciated > 0n)
    return { maximum: 0n, undepreciated };
  const tagged = input.additions
    .map((a) => ({
      f: factorOf(a.availableForUseDay, a.acceleratedIneligible ?? false),
      cost: a.costMinor,
    }))
    .sort((x, y) => x.f.compare(y.f));
  let left = deducted;
  let base = new Fraction(undepreciated);
  for (const { f, cost } of tagged) {
    const take = left < cost ? left : cost;
    left -= take;
    base = base.plus(f.minus(decimal('1')).times(new Fraction(cost - take)));
  }
  if (base.n <= 0n) return { maximum: 0n, undepreciated };
  let allowance = base.times(decimal(rate));
  if (days < 365) allowance = allowance.times(new Fraction(BigInt(days), 365n));
  return { maximum: allowance.n / allowance.d, undepreciated };
}

test('CCA-1 independent oracle: a generated grid agrees with a separate rational computation and keeps the pool identity', () => {
  const next = lcg(20_261_211);
  const classes = CCA_CLASS_ROWS;
  for (let i = 0; i < 400; i += 1) {
    const row = classes[next(classes.length)]!;
    const year = 2015 + next(16);
    const short = next(4) === 0;
    const taxYearStart = `${year}-01-01`;
    const taxYearEnd = short
      ? `${year}-${String(2 + next(10)).padStart(2, '0')}-01`
      : `${year + 1}-01-01`;
    const day = () =>
      `${year}-${String(1 + next(short ? 1 : 12)).padStart(2, '0')}-${String(1 + next(28)).padStart(2, '0')}`;
    const amount = () => BigInt(next(1_000_000_000)) + 1n;
    const input: CcaPoolYearInput = {
      classId: row.classId,
      currency: 'CAD',
      taxYearStart,
      taxYearEnd,
      openingUccMinor: next(3) === 0 ? 0n : amount(),
      additions: Array.from({ length: next(4) }, () => ({
        costMinor: amount(),
        availableForUseDay: day(),
        acceleratedIneligible: next(3) === 0,
      })),
      disposals: Array.from({ length: next(3) }, () => ({
        proceedsMinor: amount(),
        capitalCostMinor: amount(),
        day: day(),
      })),
      propertyRemainsAtYearEnd: next(5) !== 0,
    };
    const days =
      (Date.parse(taxYearEnd) - Date.parse(taxYearStart)) / 86_400_000;
    const result = ccaPoolYear(input);
    const oracle = oracleMaximum(input, row.rate, days);
    assert.equal(result.maximumMinor, oracle.maximum, `case ${i}`);
    // The pool identity, to the cent.
    assert.equal(
      result.openingUccMinor +
        result.additionsMinor -
        result.deductedProceedsMinor -
        result.claimMinor +
        result.recaptureMinor -
        result.terminalLossMinor,
      result.closingUccMinor,
      `identity, case ${i}`,
    );
    assert.ok(result.closingUccMinor >= 0n, `case ${i}`);
    assert.ok(result.claimMinor <= result.maximumMinor, `case ${i}`);
  }
});
