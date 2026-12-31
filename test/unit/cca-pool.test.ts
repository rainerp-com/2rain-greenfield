import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CCA_CATALOG_VERSION,
  CCA_CLASS_ROWS,
  CCA_CLASS_ROWS_OF,
  CCA_LONGEST_TAX_YEAR_DAYS,
  CCA_REFUSED_CLASSES,
  CCA_SHORT_YEAR_DENOMINATOR_DAYS,
  type CcaClassRow,
} from '../../packages/domain/src/bookkeeping/cca-catalog.js';
import {
  ccaPoolSchedule as scheduleBy,
  ccaPoolYear as yearBy,
  CcaRefusal,
  type CcaPoolYearInput,
} from '../../packages/domain/src/bookkeeping/cca.js';
// The independent oracle: billing's rational, written separately from cca.ts.
import {
  Fraction,
  decimal,
} from '../../packages/domain/src/billing/fraction.js';

/** The table in use, named here once: the function itself never picks one. */
const ccaPoolYear = (
  input: CcaPoolYearInput,
  rows: readonly CcaClassRow[] = CCA_CLASS_ROWS,
) => yearBy(input, rows);
const ccaPoolSchedule = (
  years: Parameters<typeof scheduleBy>[0],
  opening = 0n,
) => scheduleBy(years, CCA_CLASS_ROWS, opening);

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

/** The refusal code, or "computed" when the year computes. */
const outcome = (run: () => unknown) => {
  try {
    run();
    return 'computed';
  } catch (error) {
    return error instanceof CcaRefusal ? error.code : String(error);
  }
};
const year2027: CcaPoolYearInput = {
  classId: '8',
  currency: 'CAD',
  ...calendarYear(2027),
  openingUccMinor: 1_000_000n,
  additions: [{ costMinor: 500_000n, availableForUseDay: '2027-03-01' }],
  disposals: [
    { proceedsMinor: 100_000n, capitalCostMinor: 200_000n, day: '2027-06-01' },
  ],
  propertyRemainsAtYearEnd: true,
};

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
  // 2020: the accelerated group's factor is 1.5, the ineligible group's 0.5, so
  // gross additions (10,800.00) and highest-factor-first (10,200.00) each give
  // their own figure, distinct from the correct 11,400.00.
  const year = ccaPoolYear({
    classId: '10',
    currency: 'CAD',
    ...calendarYear(2020),
    openingUccMinor: 2_000_000n,
    additions: [
      { costMinor: 1_000_000n, availableForUseDay: '2020-02-01' },
      {
        costMinor: 1_000_000n,
        availableForUseDay: '2020-03-01',
        acceleratedIneligible: true,
      },
    ],
    disposals: [
      {
        proceedsMinor: 400_000n,
        capitalCostMinor: 400_000n,
        day: '2020-04-01',
      },
    ],
    propertyRemainsAtYearEnd: true,
  });
  // 20,000 + 20,000 − 4,000 = 36,000. Proceeds reduce the 0.5 group to 6,000
  // (−3,000); the 1.5 group keeps 10,000 (+5,000); base 38,000 × 30% = 11,400.
  assert.deepEqual(
    { adjustment: year.firstYearAdjustment, maximum: year.maximumMinor },
    { adjustment: '200000', maximum: 1_140_000n },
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
  // Even a caller's rows that model the class as an ordinary pool cannot make it
  // compute: the refusal comes before any row lookup.
  const poolRowsForRefused: CcaClassRow[] = CCA_REFUSED_CLASSES.map(
    (entry) => ({ ...CCA_CLASS_ROWS[0]!, classId: entry.classId }),
  );
  const rowsWithRefused = [...CCA_CLASS_ROWS, ...poolRowsForRefused];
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
      ccaPoolYear({ ...base, classId: entry.classId }, rowsWithRefused);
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

test('CCA-1 catalog version 1 is pinned row by row: class, rate, factor boundaries and factors, as the record lists them for the accountant', () => {
  const general = [
    [null, '2018-11-21', '0.5', '0.5'],
    ['2018-11-21', '2024-01-01', '1.5', '0.5'],
    ['2024-01-01', '2028-01-01', '1', '0.5'],
    ['2028-01-01', null, '0.5', '0.5'],
  ];
  const rates: [string, string][] = [
    ['1', '0.04'],
    ['3', '0.05'],
    ['6', '0.10'],
    ['8', '0.20'],
    ['10', '0.30'],
    ['16', '0.40'],
    ['17', '0.08'],
    ['38', '0.30'],
    ['43', '0.30'],
    ['44', '0.25'],
    ['46', '0.30'],
    ['50', '0.55'],
  ];
  assert.equal(CCA_CATALOG_VERSION, 1);
  assert.deepEqual(
    CCA_CLASS_ROWS.map((row) => ({
      classId: row.classId,
      rate: row.rate,
      method: row.method,
      prorateShortYear: row.prorateShortYear,
      effective: [row.effectiveFrom, row.effectiveTo],
      factors: row.firstYearFactors.map((f) => [
        f.from,
        f.to,
        f.factor,
        f.ineligibleFactor,
      ]),
      catalogVersion: row.catalogVersion,
    })),
    rates.map(([classId, rate]) => ({
      classId,
      rate,
      method: 'decliningBalancePool',
      prorateShortYear: true,
      effective: [null, null],
      factors: general,
      catalogVersion: 1,
    })),
  );
  assert.deepEqual(
    CCA_REFUSED_CLASSES.map((entry) => [entry.classId, entry.catalogVersion]),
    [
      '10.1',
      '54',
      '13',
      '14',
      '14.1',
      '12',
      '29',
      '53',
      '43.1',
      '43.2',
      '55',
    ].map((id) => [id, 1]),
  );
  assert.deepEqual(
    [CCA_SHORT_YEAR_DENOMINATOR_DAYS, CCA_LONGEST_TAX_YEAR_DAYS],
    [365, 371],
  );
});

test('CCA-1 refusal cca.currencyNotCad: a non-CAD year is refused', () => {
  assert.equal(
    outcome(() => ccaPoolYear({ ...year2027, currency: 'USD' })),
    'cca.currencyNotCad',
  );
});

test('CCA-1 refusal cca.classUnknownForDate: an unknown class, or a class with two rows for the year, is refused', () => {
  assert.equal(
    outcome(() => ccaPoolYear({ ...year2027, classId: '99' })),
    'cca.classUnknownForDate',
  );
  const doubled = [...CCA_CLASS_ROWS, CCA_CLASS_ROWS[3]!];
  assert.equal(CCA_CLASS_ROWS[3]!.classId, '8');
  assert.equal(
    outcome(() => ccaPoolYear(year2027, doubled)),
    'cca.classUnknownForDate',
  );
});

test('CCA-1 refusal cca.factorUnknownForDate: an addition day no first-year factor covers is refused', () => {
  const gap: CcaClassRow = {
    ...CCA_CLASS_ROWS[3]!,
    firstYearFactors: CCA_CLASS_ROWS[3]!.firstYearFactors.filter(
      (factor) => factor.from !== '2024-01-01',
    ),
  };
  assert.equal(
    outcome(() => ccaPoolYear(year2027, [gap])),
    'cca.factorUnknownForDate',
  );
});

test('CCA-1 refusal cca.taxYearInvalid: a year under 1 day or over 371 days, or a malformed year day, is refused; 371 days computes', () => {
  const span = (taxYearStart: string, taxYearEnd: string) =>
    outcome(() =>
      ccaPoolYear({
        ...year2027,
        taxYearStart,
        taxYearEnd,
        additions: [],
        disposals: [],
      }),
    );
  assert.deepEqual(
    {
      zero: span('2027-01-01', '2027-01-01'),
      negative: span('2027-01-02', '2027-01-01'),
      oneDay: span('2027-01-01', '2027-01-02'),
      days371: span('2027-01-01', '2028-01-07'),
      days372: span('2027-01-01', '2028-01-08'),
      malformedStart: span('2027-13-01', '2028-01-01'),
      malformedEnd: span('2027-01-01', '2028-02-30'),
    },
    {
      zero: 'cca.taxYearInvalid',
      negative: 'cca.taxYearInvalid',
      oneDay: 'computed',
      days371: 'computed',
      days372: 'cca.taxYearInvalid',
      malformedStart: 'cca.taxYearInvalid',
      malformedEnd: 'cca.taxYearInvalid',
    },
  );
});

test('CCA-1 refusal cca.dayInvalid: a malformed addition or disposal day is refused under its own name', () => {
  assert.deepEqual(
    {
      addition: outcome(() =>
        ccaPoolYear({
          ...year2027,
          additions: [{ costMinor: 1n, availableForUseDay: '2027-02-30' }],
        }),
      ),
      disposal: outcome(() =>
        ccaPoolYear({
          ...year2027,
          disposals: [
            { proceedsMinor: 1n, capitalCostMinor: 1n, day: '2027-02-30' },
          ],
        }),
      ),
    },
    { addition: 'cca.dayInvalid', disposal: 'cca.dayInvalid' },
  );
});

test('CCA-1 refusal cca.dayOutsideTaxYear: an addition or disposal before the start or on the end day is refused', () => {
  const addition = (availableForUseDay: string) =>
    outcome(() =>
      ccaPoolYear({
        ...year2027,
        additions: [{ costMinor: 1n, availableForUseDay }],
      }),
    );
  const disposal = (day: string) =>
    outcome(() =>
      ccaPoolYear({
        ...year2027,
        disposals: [{ proceedsMinor: 1n, capitalCostMinor: 1n, day }],
      }),
    );
  assert.deepEqual(
    {
      additionBefore: addition('2026-12-31'),
      additionFirstDay: addition('2027-01-01'),
      additionLastDay: addition('2027-12-31'),
      additionEnd: addition('2028-01-01'),
      disposalBefore: disposal('2026-12-31'),
      disposalLastDay: disposal('2027-12-31'),
      disposalEnd: disposal('2028-01-01'),
    },
    {
      additionBefore: 'cca.dayOutsideTaxYear',
      additionFirstDay: 'computed',
      additionLastDay: 'computed',
      additionEnd: 'cca.dayOutsideTaxYear',
      disposalBefore: 'cca.dayOutsideTaxYear',
      disposalLastDay: 'computed',
      disposalEnd: 'cca.dayOutsideTaxYear',
    },
  );
});

test('CCA-1 refusal cca.amountInvalid: a negative opening UCC, addition, proceeds, capital cost or claim is refused, never folded into the pool', () => {
  assert.deepEqual(
    {
      opening: outcome(() =>
        ccaPoolYear({ ...year2027, openingUccMinor: -1n }),
      ),
      addition: outcome(() =>
        ccaPoolYear({
          ...year2027,
          additions: [
            { costMinor: -500_000n, availableForUseDay: '2027-03-01' },
          ],
        }),
      ),
      proceeds: outcome(() =>
        ccaPoolYear({
          ...year2027,
          disposals: [
            { proceedsMinor: -1n, capitalCostMinor: 1n, day: '2027-06-01' },
          ],
        }),
      ),
      capitalCost: outcome(() =>
        ccaPoolYear({
          ...year2027,
          disposals: [
            { proceedsMinor: 1n, capitalCostMinor: -1n, day: '2027-06-01' },
          ],
        }),
      ),
      claim: outcome(() => ccaPoolYear({ ...year2027, claimMinor: -1n })),
    },
    {
      opening: 'cca.amountInvalid',
      addition: 'cca.amountInvalid',
      proceeds: 'cca.amountInvalid',
      capitalCost: 'cca.amountInvalid',
      claim: 'cca.amountInvalid',
    },
  );
});

test('CCA-1 refusal cca.claimNotAllowed: a claim above 0 in a recapture year is refused; a claim of 0 is kept', () => {
  const recaptureYear: CcaPoolYearInput = {
    ...year2027,
    additions: [],
    disposals: [
      {
        proceedsMinor: 1_500_000n,
        capitalCostMinor: 2_000_000n,
        day: '2027-06-01',
      },
    ],
  };
  const absent = ccaPoolYear(recaptureYear);
  assert.deepEqual(pick(absent), {
    maximum: 0n,
    claim: 0n,
    recapture: 500_000n,
    terminalLoss: 0n,
    closing: 0n,
  });
  assert.equal(
    outcome(() => ccaPoolYear({ ...recaptureYear, claimMinor: 1n })),
    'cca.claimNotAllowed',
  );
  const zero = ccaPoolYear({ ...recaptureYear, claimMinor: 0n });
  assert.deepEqual(
    [zero.claimSource, zero.claimMinor, zero.recaptureMinor],
    ['person', 0n, 500_000n],
  );
});

test('CCA-1 refusal: a schedule refuses non-consecutive years and a change of class', () => {
  const year = (y: number, classId = '8') => ({
    classId,
    currency: 'CAD',
    ...calendarYear(y),
    additions: [],
    disposals: [],
    propertyRemainsAtYearEnd: true,
  });
  assert.deepEqual(
    {
      gap: outcome(() => ccaPoolSchedule([year(2017), year(2019)], 100n)),
      classChange: outcome(() =>
        ccaPoolSchedule([year(2017), year(2018, '10')], 100n),
      ),
      consecutive: outcome(() =>
        ccaPoolSchedule([year(2017), year(2018)], 100n),
      ),
    },
    {
      gap: 'cca.taxYearInvalid',
      classChange: 'cca.taxYearInvalid',
      consecutive: 'computed',
    },
  );
});

test('CCA-1: the maximum never exceeds the undepreciated amount, whatever the row (rate 1 under a 1.5 factor)', () => {
  const fullRate: CcaClassRow = {
    ...CCA_CLASS_ROWS[0]!,
    classId: 'full-rate-test',
    rate: '1',
  };
  const year = ccaPoolYear(
    {
      classId: 'full-rate-test',
      currency: 'CAD',
      ...calendarYear(2020),
      openingUccMinor: 0n,
      additions: [{ costMinor: 1_000_000n, availableForUseDay: '2020-05-01' }],
      disposals: [],
      propertyRemainsAtYearEnd: true,
    },
    [fullRate],
  );
  // base 15,000.00 × 100% = 15,000.00, capped at the 10,000.00 left.
  assert.deepEqual(
    { maximum: year.maximumMinor, closing: year.closingUccMinor },
    { maximum: 1_000_000n, closing: 0n },
  );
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

const bought = (
  acquiredDay: string | undefined,
  availableForUseDay: string,
): CcaPoolYearInput => ({
  classId: '8',
  currency: 'CAD',
  ...calendarYear(Number(availableForUseDay.slice(0, 4))),
  openingUccMinor: 0n,
  additions: [
    {
      costMinor: 20_000n,
      availableForUseDay,
      ...(acquiredDay !== undefined && { acquiredDay }),
    },
  ],
  disposals: [],
  propertyRemainsAtYearEnd: true,
});

test('TAX-BOXES-1 class 8, 200.00 acquired in 2025, gives 60.00 in the first year by the proposed row, and 40.00 where it was worked out by version 1', () => {
  const year = bought('2025-05-01', '2025-05-01');
  const proposed = ccaPoolYear(year, CCA_CLASS_ROWS_OF[2]);
  assert.equal(proposed.maximumMinor, 6_000n);
  assert.equal(proposed.catalogVersion, 2);
  // By the version in use nothing changes, day or no day.
  for (const one of [year, bought(undefined, '2025-05-01')]) {
    const kept = ccaPoolYear(one);
    assert.equal(kept.maximumMinor, 4_000n);
    assert.equal(kept.catalogVersion, 1);
  }
});

test('TAX-BOXES-1 the proposal goes by both days: acquired before 2025 reads as version 1, a missing day is asked for', () => {
  const by = (acquired: string, used: string) =>
    ccaPoolYear(bought(acquired, used), CCA_CLASS_ROWS_OF[2]).maximumMinor;
  assert.deepEqual(
    [
      by('2017-05-01', '2017-05-01'),
      by('2020-05-01', '2020-05-01'),
      by('2024-12-31', '2025-02-01'),
      by('2024-12-31', '2028-02-01'),
      by('2025-01-01', '2029-12-31'),
      by('2025-01-01', '2030-01-01'),
      by('2029-01-01', '2033-12-31'),
      by('2033-01-01', '2034-01-01'),
    ],
    [2_000n, 6_000n, 4_000n, 2_000n, 6_000n, 4_000n, 4_000n, 2_000n],
  );
  assert.equal(
    outcome(() =>
      ccaPoolYear(bought(undefined, '2025-05-01'), CCA_CLASS_ROWS_OF[2]),
    ),
    'cca.acquiredDayMissing',
  );
  assert.equal(
    outcome(() =>
      ccaPoolYear(bought('2025-02-30', '2025-05-01'), CCA_CLASS_ROWS_OF[2]),
    ),
    'cca.dayInvalid',
  );
  for (const row of CCA_CLASS_ROWS_OF[2])
    assert.equal(row.confirmation, 'accountantToConfirm');
});

test('TAX-BOXES-1 the proposal has one row for every pair of days, before and after each border', () => {
  const borders = CCA_CLASS_ROWS_OF[2].flatMap((row) =>
    row.firstYearFactors.flatMap((one) => [
      one.from,
      one.to,
      one.acquiredFrom,
      one.acquiredTo,
    ]),
  );
  const days = [...new Set(borders)].flatMap((day) => {
    if (!day) return [];
    const at = Date.parse(day);
    return [at - 86_400_000, at]
      .map((ms) => new Date(ms).toISOString().slice(0, 10))
      .filter((one) => one >= '2016-01-01' && one <= '2040-01-01');
  });
  const missed: string[] = [];
  for (const { classId } of CCA_CLASS_ROWS_OF[2])
    for (const acquired of days)
      for (const used of days) {
        if (used < acquired) continue;
        const input = { ...bought(acquired, used), classId };
        const under = (version: 1 | 2) =>
          outcome(() => yearBy(input, CCA_CLASS_ROWS_OF[version]));
        // Version 1 may refuse a day itself; the proposal refuses no other.
        if (under(1) === 'computed' && under(2) !== 'computed')
          missed.push(`${classId} ${acquired} ${used} ${under(2)}`);
      }
  assert.deepEqual(missed, []);
  assert.ok(days.length > 10);
});
