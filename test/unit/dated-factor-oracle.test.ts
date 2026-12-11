import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  canonicalFactor,
  civilDay,
  type FactorQuery,
  type FactorRow,
  lookupFactor,
  readValetObservations,
} from '../helpers/dated-factor-oracle.js';

// FX-RATES: the oracle the PostgreSQL lookup is compared to. The fixture is in
// the shape of a Bank of Canada Valet response; it is never fetched.

const fixture = JSON.parse(
  readFileSync('test/fixtures/bank-of-canada/valet-fx-2026-01.json', 'utf8'),
) as unknown;
const observations = readValetObservations(fixture);
const rows: FactorRow[] = observations.map((o, i) => ({
  id: `boc-${i}`,
  company: null,
  kind: 'currency',
  from: o.from,
  to: o.to,
  date: o.date,
  factor: o.factor,
  source: 'bankOfCanada',
  revision: 1,
}));
const usd = (day: string, company: string | null = 'A'): FactorQuery => ({
  company,
  kind: 'currency',
  from: 'USD',
  to: 'CAD',
  day,
  source: 'bankOfCanada',
});

test('the Valet fixture reads exactly, business days only', () => {
  assert.equal(observations.length, 22);
  assert.deepEqual(
    observations.slice(0, 2).map((o) => [o.seriesId, o.date, o.factor]),
    [
      ['FXUSDCAD', '2026-01-02', '1.374100000000'],
      ['FXEURCAD', '2026-01-02', '1.506800000000'],
    ],
  );
  assert.ok(!observations.some((o) => o.date === '2026-01-03'));
  assert.throws(
    () =>
      readValetObservations({ seriesDetail: { USDCAD: {} }, observations: [] }),
    /unknown Valet series/u,
  );
});

test('factors are exact: no rounding, no float, no zero', () => {
  assert.equal(canonicalFactor('1.3741'), '1.374100000000');
  assert.equal(canonicalFactor('0.000000000001'), '0.000000000001');
  for (const bad of ['1.3741000000001', '0', '0.0', '-1.2', '1e3', ' 1.2', ''])
    assert.throws(() => canonicalFactor(bad), RangeError, bad);
});

test('a weekend or holiday reads the last business day, within the age limit', () => {
  const saturday = lookupFactor(rows, usd('2026-01-03'));
  assert.ok('row' in saturday);
  assert.equal(saturday.row.date, '2026-01-02');
  assert.equal(saturday.row.factor, '1.374100000000');
  const lastFresh = lookupFactor(rows, usd('2026-01-21'));
  assert.ok('row' in lastFresh);
  assert.equal(lastFresh.row.date, '2026-01-16');
});

test('a stale or missing rate is refused, never 1', () => {
  assert.deepEqual(lookupFactor(rows, usd('2026-01-22')), {
    refusal: 'ledger.rateStale',
  });
  assert.deepEqual(lookupFactor(rows, usd('2026-01-01')), {
    refusal: 'ledger.rateMissing',
  });
  assert.deepEqual(
    lookupFactor(rows, { ...usd('2026-01-05'), from: 'CAD', to: 'USD' }),
    { refusal: 'ledger.rateMissing' },
  );
  assert.deepEqual(lookupFactor(rows, { ...usd('2026-01-05'), to: 'USD' }), {
    refusal: 'ledger.rateInvalid',
  });
  assert.deepEqual(
    lookupFactor(rows, { ...usd('2026-01-05'), source: 'manual' }),
    { refusal: 'ledger.rateMissing' },
  );
});

test('the latest revision answers; a company row precedes the shared row on its date', () => {
  const corrected: FactorRow[] = [
    ...rows,
    { ...rows[2]!, id: 'fix', revision: 2, factor: '1.375000000000' },
    {
      ...rows[2]!,
      id: 'own',
      company: 'A',
      factor: '1.400000000000',
    },
  ];
  const forB = lookupFactor(corrected, usd('2026-01-05', 'B'));
  assert.ok('row' in forB);
  assert.equal(forB.row.id, 'fix');
  const forA = lookupFactor(corrected, usd('2026-01-05', 'A'));
  assert.ok('row' in forA);
  assert.equal(forA.row.id, 'own');
  assert.equal(civilDay('2026-01-05') - civilDay('2026-01-02'), 3);
});
