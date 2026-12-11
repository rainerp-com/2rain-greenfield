/**
 * BC-0 BILL-CLAIM-ENGINE: the pure arithmetic that splits one supplier bill
 * stock line against the receipt it pays for (docs/design-notes/BILL-CLAIM.md
 * §3.3, as amended by its design read: amendments 7 and 8).
 *
 * A goods receipt credited "received, not billed" (the receipt-clearing
 * account) with an entitlement of quantity Q and amount A minor units. Bills
 * settle it in parts. For one bill line of quantity q against what is still
 * open (Rq = Q - live settled quantity, Rm = A - live settled minor units):
 *
 *   relief      c = roundHalfUp(Rm x q / Rq)   exact rational, ONE rounding
 *   line cost   b = line base + frozen non-recoverable tax of that line
 *   variance    v = b - c = price variance (base - c) + tax variance (tax)
 *
 * The non-recoverable tax is kept apart from the price difference. Whether it
 * is expensed as variance or carried in receipt cost is a declared setting
 * (design read amendment 28), accountant pending; this engine rules neither.
 *
 * When q = Rq the exact share is Rm itself, so the last units take the rest
 * without a separate branch: a fully billed receipt has relieved exactly A,
 * never A +/- a cent (I1). It is the share of the REMAINING amount, never
 * q x the receipt's unit cost (control R1, example B: 3,333 + 3,334 + 3,333).
 *
 * Corrected I2 (read amendment 8): Rq = 0 implies Rm = 0, ONE direction only.
 * Rm may reach 0 while Rq > 0 (receipt 5.00 for 10 kg, a bill for 9.99 kg
 * relieves all 5.00); the next bill's relief is then 0 and its line goes
 * wholly to variance. Refusing that state would leave the last 0.01 kg
 * unbillable forever.
 *
 * A void restores the STORED settlement: remaining figures are summed from the
 * live stored settlements, never recomputed. Money is integer minor units
 * (bigint); quantities are exact decimal text; nothing passes through a float.
 * The engine posts nothing and reads nothing. P2P-3a's `expectedMinor` for an
 * enrolled company calls `clearingRelief` (design decision D9).
 */

import { exactQuotient } from './line-totals.js';

/** A refusal by name; nothing is computed past it. */
export class ClearingReliefRefusal extends Error {
  readonly code: ClearingReliefRefusalCode;
  constructor(code: ClearingReliefRefusalCode, detail: string) {
    super(`${code}: ${detail}`);
    this.name = 'ClearingReliefRefusal';
    this.code = code;
  }
}

export type ClearingReliefRefusalCode =
  | 'billClaim.quantityInvalid'
  | 'billClaim.amountInvalid'
  | 'billClaim.quantityExceedsRemaining'
  | 'billClaim.entitlementExhausted'
  | 'billClaim.entitlementInconsistent';

/** An exact non-negative decimal: value = digits / 10^scale. */
interface Decimal {
  readonly digits: bigint;
  readonly scale: number;
}

const DECIMAL = /^(0|[1-9][0-9]*)(?:\.([0-9]+))?$/;

function parseQuantity(text: string, what: string): Decimal {
  if (typeof text !== 'string' || !DECIMAL.test(text)) {
    throw new ClearingReliefRefusal(
      'billClaim.quantityInvalid',
      `${what} must be exact non-negative decimal text, got ${JSON.stringify(text)}`,
    );
  }
  const [whole, fraction = ''] = text.split('.');
  return { digits: BigInt(`${whole}${fraction}`), scale: fraction.length };
}

function aligned(a: Decimal, b: Decimal): [bigint, bigint, number] {
  const scale = Math.max(a.scale, b.scale);
  return [
    a.digits * 10n ** BigInt(scale - a.scale),
    b.digits * 10n ** BigInt(scale - b.scale),
    scale,
  ];
}

function formatDecimal(digits: bigint, scale: number): string {
  if (scale === 0) return digits.toString();
  const text = digits.toString().padStart(scale + 1, '0');
  const whole = text.slice(0, text.length - scale);
  const fraction = text.slice(text.length - scale).replace(/0+$/, '');
  return fraction === '' ? whole : `${whole}.${fraction}`;
}

function checkMinor(value: bigint, what: string): bigint {
  if (typeof value !== 'bigint' || value < 0n) {
    throw new ClearingReliefRefusal(
      'billClaim.amountInvalid',
      `${what} must be a non-negative bigint of minor units`,
    );
  }
  return value;
}

/**
 * numerator / denominator rounded half up, for numerator >= 0 and
 * denominator > 0: the one rounding of this engine. On non-negative values half
 * up equals half away from zero, so this is the base's existing BigInt divide
 * (`exactQuotient`, line-totals.ts) at scale 0, not a second copy of the rule
 * (read amendment 7: one, not three).
 */
export function roundHalfUpRatio(
  numerator: bigint,
  denominator: bigint,
): bigint {
  if (denominator <= 0n || numerator < 0n) {
    throw new RangeError(
      'roundHalfUpRatio needs numerator >= 0, denominator > 0',
    );
  }
  const quotient = exactQuotient(
    { coefficient: numerator, scale: 0 },
    { coefficient: denominator, scale: 0 },
    0,
  );
  // Unreachable: the denominator was checked positive above.
  if (quotient === null) throw new RangeError('roundHalfUpRatio: zero divisor');
  return quotient.coefficient;
}

/** A receipt line's stored entitlement on the clearing account. */
export interface ClearingEntitlement {
  /** Q: received quantity, exact decimal text. */
  readonly quantity: string;
  /** A: amount credited to clearing at receipt, minor units. */
  readonly amountMinor: bigint;
}

/** One stored settlement of the entitlement by a bill line. */
export interface StoredSettlement {
  readonly quantity: string;
  readonly clearingMinor: bigint;
  /** False once the bill is voided: its stored figures come back exactly. */
  readonly live: boolean;
}

/** What is still open on one entitlement. */
export interface ClearingRemaining {
  /** Rq, exact decimal text. */
  readonly quantity: string;
  /** Rm, minor units. */
  readonly minor: bigint;
}

/**
 * Rq and Rm from the stored entitlement and its live stored settlements.
 * Refuses a state that breaks corrected I2: 0 <= Rq <= Q, 0 <= Rm <= A, and
 * Rq = 0 implies Rm = 0; and a live settlement of zero units carrying money.
 */
export function remainingOf(
  entitlement: ClearingEntitlement,
  settlements: readonly StoredSettlement[],
): ClearingRemaining {
  let q = parseQuantity(entitlement.quantity, 'entitlement quantity');
  const amount = checkMinor(entitlement.amountMinor, 'entitlement amount');
  let settledMinor = 0n;
  for (const settlement of settlements.filter((s) => s.live)) {
    const s = parseQuantity(settlement.quantity, 'settled quantity');
    const clearing = checkMinor(settlement.clearingMinor, 'settled clearing');
    if (s.digits === 0n && clearing !== 0n) {
      throw new ClearingReliefRefusal(
        'billClaim.entitlementInconsistent',
        `a settlement of no units carries ${clearing} minor units`,
      );
    }
    const [open, taken, scale] = aligned(q, s);
    q = { digits: open - taken, scale };
    settledMinor += clearing;
  }
  const minor = amount - settledMinor;
  if (q.digits < 0n || minor < 0n) {
    throw new ClearingReliefRefusal(
      'billClaim.entitlementInconsistent',
      'live settlements exceed the entitlement',
    );
  }
  return checkRemaining({ quantity: formatDecimal(q.digits, q.scale), minor });
}

function checkRemaining(remaining: ClearingRemaining): ClearingRemaining {
  const q = parseQuantity(remaining.quantity, 'remaining quantity');
  checkMinor(remaining.minor, 'remaining amount');
  if (q.digits === 0n && remaining.minor !== 0n) {
    throw new ClearingReliefRefusal(
      'billClaim.entitlementInconsistent',
      `nothing left to bill but ${remaining.minor} minor units still open`,
    );
  }
  return remaining;
}

/**
 * c: the clearing relief for a bill line of `quantity` against what is open.
 * Refuses a quantity that is not positive, more than is open, or an exhausted
 * entitlement. Returns 0 when Rm = 0 and Rq > 0 (corrected I2).
 */
export function clearingRelief(
  remaining: ClearingRemaining,
  quantity: string,
): bigint {
  checkRemaining(remaining);
  const open = parseQuantity(remaining.quantity, 'remaining quantity');
  const billed = parseQuantity(quantity, 'billed quantity');
  const [rq, q] = aligned(open, billed);
  if (rq === 0n) {
    throw new ClearingReliefRefusal(
      'billClaim.entitlementExhausted',
      'the receipt line is fully billed',
    );
  }
  if (q <= 0n) {
    throw new ClearingReliefRefusal(
      'billClaim.quantityInvalid',
      'billed quantity must be greater than zero',
    );
  }
  if (q > rq) {
    throw new ClearingReliefRefusal(
      'billClaim.quantityExceedsRemaining',
      `billed ${quantity} but only ${remaining.quantity} is open`,
    );
  }
  // The share of the remaining amount, rounded once. Never a rounded unit
  // cost times the quantity: 100.00 over 3 units would relieve 99.99.
  return roundHalfUpRatio(remaining.minor * q, rq);
}

/** One bill stock line, in the bill's minor units. */
export interface BillStockLine {
  readonly quantity: string;
  /** The line's pre-tax base (net of discount), minor units. */
  readonly baseMinor: bigint;
  /** Its frozen non-recoverable tax (PST/RST), minor units. */
  readonly nonRecoverableTaxMinor: bigint;
}

/** The split of one bill stock line; b = c + priceVariance + taxVariance. */
export interface ClearingSplit {
  /** c: debit to the entitlement's stored clearing account. */
  readonly clearingMinor: bigint;
  /** b: the line cost the plan uses today. */
  readonly lineCostMinor: bigint;
  /** base - c; may be negative (a credit to price variance). */
  readonly priceVarianceMinor: bigint;
  /** The line's non-recoverable tax, kept apart (its treatment: amendment 28). */
  readonly taxVarianceMinor: bigint;
  /** v = b - c. */
  readonly varianceMinor: bigint;
  /** What stays open on the entitlement after this line. */
  readonly after: ClearingRemaining;
}

/** Split one bill stock line against what is open on its entitlement. */
export function splitBillLine(
  remaining: ClearingRemaining,
  line: BillStockLine,
): ClearingSplit {
  const base = checkMinor(line.baseMinor, 'line base');
  const tax = checkMinor(line.nonRecoverableTaxMinor, 'non-recoverable tax');
  const clearingMinor = clearingRelief(remaining, line.quantity);
  const lineCostMinor = base + tax;
  const priceVarianceMinor = base - clearingMinor;
  const taxVarianceMinor = tax;
  const [open, billed, scale] = aligned(
    parseQuantity(remaining.quantity, 'remaining quantity'),
    parseQuantity(line.quantity, 'billed quantity'),
  );
  return {
    clearingMinor,
    lineCostMinor,
    priceVarianceMinor,
    taxVarianceMinor,
    varianceMinor: lineCostMinor - clearingMinor,
    after: checkRemaining({
      quantity: formatDecimal(open - billed, scale),
      minor: remaining.minor - clearingMinor,
    }),
  };
}
