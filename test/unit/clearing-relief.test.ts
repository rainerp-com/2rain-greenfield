import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ClearingReliefRefusal,
  clearingRelief,
  remainingOf,
  roundHalfUpRatio,
  splitBillLine,
  type ClearingEntitlement,
  type StoredSettlement,
} from '../../packages/canonical-model/src/clearing-relief.js';

import {
  checkReliefSequences,
  SEQUENCES,
} from '../helpers/clearing-relief-sequences.js';

const refusal = (code: string) => (error: unknown) =>
  error instanceof ClearingReliefRefusal && error.code === code;

const E = (quantity: string, amountMinor: bigint): ClearingEntitlement => ({
  quantity,
  amountMinor,
});

// ---------------------------------------------------------------------------
// Worked examples (design note §3.4)
// ---------------------------------------------------------------------------
test('example A: two partial bills clear 80.00 exactly with 6.35 variance', () => {
  const e1 = E('10', 8_000n);
  const b1 = splitBillLine(remainingOf(e1, []), {
    quantity: '6',
    baseMinor: 4_890n,
    nonRecoverableTaxMinor: 342n,
  });
  assert.equal(b1.clearingMinor, 4_800n);
  assert.equal(b1.lineCostMinor, 5_232n, 'line cost carries frozen PST');
  assert.equal(b1.varianceMinor, 432n);
  assert.equal(b1.priceVarianceMinor, 90n);
  assert.equal(b1.taxVarianceMinor, 342n);
  assert.deepEqual(b1.after, { quantity: '4', minor: 3_200n });
  const stored: StoredSettlement[] = [
    { quantity: '6', clearingMinor: b1.clearingMinor, live: true },
  ];
  const b2 = splitBillLine(remainingOf(e1, stored), {
    quantity: '4',
    baseMinor: 3_180n,
    nonRecoverableTaxMinor: 223n,
  });
  assert.equal(b2.clearingMinor, 3_200n);
  assert.equal(b2.varianceMinor, 203n);
  assert.equal(b2.priceVarianceMinor, -20n);
  assert.equal(
    b1.clearingMinor + b2.clearingMinor,
    8_000n,
    'GRNI nets to 0.00',
  );
  assert.equal(b1.varianceMinor + b2.varianceMinor, 635n);
  assert.deepEqual(b2.after, { quantity: '0', minor: 0n });
});

test('example B: 100.00 over three single-unit bills relieves 3333, 3334, 3333', () => {
  const e = E('3', 10_000n);
  const stored: StoredSettlement[] = [];
  const reliefs: bigint[] = [];
  const variances: bigint[] = [];
  for (let index = 0; index < 3; index += 1) {
    const split = splitBillLine(remainingOf(e, stored), {
      quantity: '1',
      baseMinor: 3_333n,
      nonRecoverableTaxMinor: 0n,
    });
    reliefs.push(split.clearingMinor);
    variances.push(split.varianceMinor);
    stored.push({
      quantity: '1',
      clearingMinor: split.clearingMinor,
      live: true,
    });
  }
  assert.deepEqual(reliefs, [3_333n, 3_334n, 3_333n], 'half up on 6667/2');
  assert.deepEqual(variances, [0n, -1n, 0n]);
  assert.equal(
    reliefs.reduce((a, b) => a + b, 0n),
    10_000n,
    'a fully billed receipt relieved exactly A',
  );
});

test('one bill for the whole receipt relieves exactly A, never a rounded unit cost times q', () => {
  const whole = 'whole receipt must relieve exactly A';
  assert.equal(
    clearingRelief({ quantity: '3', minor: 10_000n }, '3'),
    10_000n,
    whole,
  );
  assert.equal(
    clearingRelief({ quantity: '7', minor: 100n }, '7'),
    100n,
    whole,
  );
  assert.equal(
    clearingRelief({ quantity: '3', minor: 100n }, '2'),
    67n,
    'share 66.67 rounds to 67',
  );
});

test('example C: a lower price credits variance', () => {
  const split = splitBillLine(remainingOf(E('10', 8_000n), []), {
    quantity: '10',
    baseMinor: 7_500n,
    nonRecoverableTaxMinor: 0n,
  });
  assert.equal(split.clearingMinor, 8_000n);
  assert.equal(split.varianceMinor, -500n);
});

test('example D: a void restores exactly the stored settlement and the rebill clears to zero', () => {
  const e1 = E('10', 8_000n);
  const stored: StoredSettlement[] = [
    { quantity: '6', clearingMinor: 4_800n, live: false },
    { quantity: '4', clearingMinor: 3_200n, live: true },
  ];
  const open = remainingOf(e1, stored);
  assert.deepEqual(
    open,
    { quantity: '6', minor: 4_800n },
    'void gave back 6 and 4,800',
  );
  const b3 = splitBillLine(open, {
    quantity: '6',
    baseMinor: 4_800n,
    nonRecoverableTaxMinor: 336n,
  });
  assert.equal(b3.clearingMinor, 4_800n);
  assert.equal(b3.varianceMinor, 336n, 'rebill variance is its frozen PST');
  assert.deepEqual(b3.after, { quantity: '0', minor: 0n });
});

// ---------------------------------------------------------------------------
// I3: b = c + price variance + tax variance, exactly
// ---------------------------------------------------------------------------
test('I3: line cost equals relief plus price variance plus tax variance', () => {
  const split = splitBillLine(
    { quantity: '2.5', minor: 1_001n },
    { quantity: '1.25', baseMinor: 777n, nonRecoverableTaxMinor: 54n },
  );
  assert.equal(
    split.lineCostMinor,
    831n,
    'line cost includes non-recoverable tax',
  );
  assert.equal(
    split.clearingMinor + split.priceVarianceMinor + split.taxVarianceMinor,
    split.lineCostMinor,
  );
  assert.equal(split.varianceMinor, split.lineCostMinor - split.clearingMinor);
});

// ---------------------------------------------------------------------------
// Corrected I2 (read amendment 8)
// ---------------------------------------------------------------------------
test('corrected I2: amount exhausted before quantity leaves the rest billable at relief 0', () => {
  const e = E('10', 500n);
  const first = splitBillLine(remainingOf(e, []), {
    quantity: '9.99',
    baseMinor: 499n,
    nonRecoverableTaxMinor: 0n,
  });
  assert.equal(first.clearingMinor, 500n, '499.5 rounds half up');
  assert.deepEqual(first.after, { quantity: '0.01', minor: 0n });
  const second = splitBillLine(
    remainingOf(e, [{ quantity: '9.99', clearingMinor: 500n, live: true }]),
    { quantity: '0.01', baseMinor: 1n, nonRecoverableTaxMinor: 0n },
  );
  assert.equal(
    second.clearingMinor,
    0n,
    'relief 0; the line goes wholly to variance',
  );
  assert.equal(second.varianceMinor, 1n);
  assert.deepEqual(second.after, { quantity: '0', minor: 0n });
});

test('corrected I2: quantity exhausted with amount still open refuses by name', () => {
  assert.throws(
    () =>
      remainingOf(E('1', 5n), [
        { quantity: '1', clearingMinor: 4n, live: true },
      ]),
    refusal('billClaim.entitlementInconsistent'),
  );
  assert.throws(
    () => clearingRelief({ quantity: '0', minor: 1n }, '1'),
    refusal('billClaim.entitlementInconsistent'),
  );
});

// ---------------------------------------------------------------------------
// Refusals
// ---------------------------------------------------------------------------
test('a bill for more than is open refuses and relieves nothing', () => {
  assert.throws(
    () =>
      clearingRelief({ quantity: '4', minor: 3_200n }, '4.000000000000000001'),
    refusal('billClaim.quantityExceedsRemaining'),
  );
  assert.throws(
    () => clearingRelief({ quantity: '4', minor: 3_200n }, '5'),
    refusal('billClaim.quantityExceedsRemaining'),
  );
});

test('a fully billed line, a zero or malformed quantity and negative money refuse by name', () => {
  assert.throws(
    () => clearingRelief({ quantity: '0', minor: 0n }, '1'),
    refusal('billClaim.entitlementExhausted'),
  );
  assert.throws(
    () => clearingRelief({ quantity: '2', minor: 10n }, '0'),
    refusal('billClaim.quantityInvalid'),
  );
  for (const bad of ['-1', '1e3', '1.', '.5', '01', ' 1', '0x1', '']) {
    assert.throws(
      () => clearingRelief({ quantity: '2', minor: 10n }, bad),
      refusal('billClaim.quantityInvalid'),
      bad,
    );
  }
  assert.throws(
    () => clearingRelief({ quantity: '2', minor: 10n }, 1 as unknown as string),
    refusal('billClaim.quantityInvalid'),
  );
  assert.throws(
    () => remainingOf(E('2', -1n), []),
    refusal('billClaim.amountInvalid'),
  );
  assert.throws(
    () => remainingOf(E('2', 10 as unknown as bigint), []),
    refusal('billClaim.amountInvalid'),
  );
  assert.throws(
    () =>
      splitBillLine(
        { quantity: '2', minor: 10n },
        { quantity: '1', baseMinor: 5n, nonRecoverableTaxMinor: -1n },
      ),
    refusal('billClaim.amountInvalid'),
  );
  assert.throws(
    () =>
      remainingOf(E('2', 10n), [
        { quantity: '3', clearingMinor: 1n, live: true },
      ]),
    refusal('billClaim.entitlementInconsistent'),
  );
  // BC-0 review finding 2: the negative-money limbs of claim 4.
  assert.throws(
    () =>
      splitBillLine(
        { quantity: '2', minor: 10n },
        { quantity: '1', baseMinor: -5n, nonRecoverableTaxMinor: 0n },
      ),
    refusal('billClaim.amountInvalid'),
    'a negative line base refuses',
  );
  assert.throws(
    () => clearingRelief({ quantity: '2', minor: -1n }, '1'),
    refusal('billClaim.amountInvalid'),
    'a negative open amount refuses',
  );
});

test('stored settlements with negative, non-bigint, excess or unit-less money refuse by name', () => {
  // Review finding 2: a negative stored clearing would raise Rm above A, and
  // the next full bill would relieve more than the receipt credited.
  assert.throws(
    () =>
      remainingOf(E('10', 500n), [
        { quantity: '1', clearingMinor: -1n, live: true },
      ]),
    refusal('billClaim.amountInvalid'),
    'a negative stored clearing refuses',
  );
  assert.throws(
    () =>
      remainingOf(E('10', 500n), [
        { quantity: '1', clearingMinor: 1 as unknown as bigint, live: true },
      ]),
    refusal('billClaim.amountInvalid'),
    'a non-bigint stored clearing refuses',
  );
  // Quantity in range, money above A: refused by the settled-money bound.
  assert.throws(
    () =>
      remainingOf(E('10', 500n), [
        { quantity: '1', clearingMinor: 501n, live: true },
      ]),
    refusal('billClaim.entitlementInconsistent'),
    'live settled money above A refuses',
  );
  // Review finding 3: no units, yet 2.00 of clearing relieved.
  assert.throws(
    () =>
      remainingOf(E('10', 500n), [
        { quantity: '0', clearingMinor: 200n, live: true },
      ]),
    refusal('billClaim.entitlementInconsistent'),
    'a zero-quantity settlement carrying money refuses',
  );
  assert.throws(
    () =>
      remainingOf(E('10', 500n), [
        { quantity: '0.000', clearingMinor: 1n, live: true },
      ]),
    refusal('billClaim.entitlementInconsistent'),
    'a zero-quantity settlement at any scale refuses',
  );
  // A voided one is not read at all, and money-free zero rows stay harmless.
  assert.deepEqual(
    remainingOf(E('10', 500n), [
      { quantity: '0', clearingMinor: 200n, live: false },
      { quantity: '0', clearingMinor: 0n, live: true },
    ]),
    { quantity: '10', minor: 500n },
  );
});

test('roundHalfUpRatio rounds exact halves up and refuses a non-positive denominator', () => {
  assert.equal(roundHalfUpRatio(5n, 2n), 3n, 'exact half rounds up');
  assert.equal(roundHalfUpRatio(7n, 3n), 2n);
  assert.equal(roundHalfUpRatio(8n, 3n), 3n);
  assert.equal(roundHalfUpRatio(0n, 9n), 0n);
  assert.throws(() => roundHalfUpRatio(1n, 0n), RangeError);
});

// ---------------------------------------------------------------------------
test(`property: ${SEQUENCES} seeded sequences of partial bills and voids match the oracle to the cent`, () => {
  checkReliefSequences();
});
