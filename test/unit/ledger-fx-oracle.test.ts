import assert from 'node:assert/strict';
import test from 'node:test';

import {
  convertEntry,
  homeAmount,
  type OracleLine,
  residueBound,
} from '../helpers/ledger-fx-oracle.js';

// FX-1: the oracle the PostgreSQL writer is compared to (GL-CLOSE-FX §5, D5).

test('the design worked case: USD 100.00 at 1.3500 is CAD 135.00', () => {
  assert.equal(homeAmount(10_000n, '1.3500', 0), 13_500n);
  assert.equal(homeAmount(10_000n, '1.400000000000', 0), 14_000n);
});

test('conversion rounds half to even, never half up', () => {
  // 1 x 1.5 = 1.5 -> 2 (even); 1 x 2.5 = 2.5 -> 2 (even); 3 x 0.5 = 1.5 -> 2.
  assert.equal(homeAmount(1n, '1.5', 0), 2n);
  assert.equal(homeAmount(1n, '2.5', 0), 2n);
  assert.equal(homeAmount(3n, '0.5', 0), 2n);
  assert.equal(homeAmount(5n, '0.5', 0), 2n); // 2.5 -> 2
  assert.equal(homeAmount(7n, '0.5', 0), 4n); // 3.5 -> 4
  assert.equal(homeAmount(1n, '1.350000000000', 0), 1n);
  assert.equal(homeAmount(2n, '1.35', 0), 3n); // 2.7
  assert.equal(homeAmount(1n, '0.499999999999', 0), 0n);
  assert.equal(homeAmount(1n, '0.500000000001', 0), 1n);
});

test('the exponent moves between currencies of different minor units', () => {
  // A 0-decimal currency into a 2-decimal home: 100 units at 0.0093 = 0.93.
  assert.equal(homeAmount(100n, '0.0093', 2), 93n);
  // A 2-decimal currency into a 0-decimal home: 12.50 at 3 = 37.5 -> 38.
  assert.equal(homeAmount(1_250n, '3', -2), 38n);
  assert.equal(homeAmount(1_150n, '3', -2), 34n); // 34.5 -> 34
});

test('the residue goes on one line on the side that balances it', () => {
  const lines: OracleLine[] = [
    { side: 'D', amount: 1n },
    { side: 'D', amount: 1n },
    { side: 'C', amount: 2n },
  ];
  const converted = convertEntry(lines, '1.35', 0);
  assert.deepEqual(converted.homes, [1n, 1n, 3n]);
  assert.equal(converted.residue, -1n);
  assert.deepEqual(converted.rounding, { side: 'D', home: 1n });
  const exact = convertEntry(
    [
      { side: 'D', amount: 10_000n },
      { side: 'C', amount: 10_000n },
    ],
    '1.35',
    0,
  );
  assert.equal(exact.rounding, null);
});

test('property: a balanced entry never leaves more than ceil(n/2) residue', () => {
  // A fixed linear-congruential sequence: reproducible, no Math.random.
  let seed = 20_261_211n;
  const next = (bound: bigint) => {
    seed =
      (seed * 6_364_136_223_846_793_005n + 1_442_695_040_888_963_407n) %
      2n ** 64n;
    return seed % bound;
  };
  const rates = ['1.3741', '1.35', '0.731234567891', '1.5', '2.5', '0.0093'];
  for (let round = 0; round < 2_000; round++) {
    const debits = Number(next(5n)) + 1;
    const credits = Number(next(5n)) + 1;
    const amounts = Array.from({ length: debits }, () => next(100_000n) + 1n);
    const total = amounts.reduce((a, b) => a + b, 0n);
    // Split the same total over the credit lines so the entry balances.
    const cuts = Array.from({ length: credits - 1 }, () => next(total));
    const marks = [
      0n,
      ...cuts.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
      total,
    ];
    const creditAmounts = marks
      .slice(1)
      .map((mark, i) => mark - marks[i]!)
      .filter((amount) => amount > 0n);
    const lines: OracleLine[] = [
      ...amounts.map((amount) => ({ side: 'D' as const, amount })),
      ...creditAmounts.map((amount) => ({ side: 'C' as const, amount })),
    ];
    const rate = rates[Number(next(BigInt(rates.length)))]!;
    const { residue, homes, rounding } = convertEntry(lines, rate, 0);
    const bound = residueBound(lines.length);
    assert.ok(
      residue <= bound && -residue <= bound,
      `residue ${residue} over ${bound} for ${lines.length} lines at ${rate}`,
    );
    const debitHome = homes
      .filter((_, i) => lines[i]!.side === 'D')
      .reduce((a, b) => a + b, 0n);
    const creditHome = homes
      .filter((_, i) => lines[i]!.side === 'C')
      .reduce((a, b) => a + b, 0n);
    const withRounding =
      rounding === null
        ? debitHome - creditHome
        : rounding.side === 'D'
          ? debitHome + rounding.home - creditHome
          : debitHome - creditHome - rounding.home;
    assert.equal(withRounding, 0n, 'the rounding line did not balance home');
  }
});
