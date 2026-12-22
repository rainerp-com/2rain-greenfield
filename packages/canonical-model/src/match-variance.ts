import { createHash } from 'node:crypto';

import { canonicalize } from './canonicalize.js';
import {
  ClearingReliefRefusal,
  remainingOf,
  splitBillLine,
  type ClearingEntitlement,
  type ClearingRemaining,
  type StoredSettlement,
} from './clearing-relief.js';
import { DOCUMENT_TOLERANCE_STORED_DEFAULT } from './document-tolerance.js';
import type { DocumentMatchPriceBasis } from './document-match-schema.js';

/**
 * P2P-1: the pure match engine (docs/design-notes/PROCURE-TO-PAY.md §3.2, §5,
 * and its design read's amendments 5-7). It takes a document's lines with the
 * order and delivery figures each one names, and an owner tolerance, and says
 * to the minor unit what every line was expected to cost, what it was charged,
 * the difference, and whether the document is within tolerance or held. It
 * posts nothing and reads nothing: the preview, the issue path's oracle tests
 * and the AI draft call it with what they read.
 *
 * Money is integer minor units at the currency's scale; quantities, prices and
 * percentages are exact decimal text; nothing passes through a float.
 *
 * - The charged amount of a line is the STORED line amount the document
 *   totals (`amountMinor`, the issuing role's line amount field), never a
 *   recomputed figure, so the sum of variances is the document's goods
 *   subtotal less the sum of expected amounts (I1). A stored amount that is
 *   not quantity x unit price less its percentage discount, rounded ONCE,
 *   half away from zero, to the money scale (commercial-amounts.ts
 *   `lineAmounts`) refuses `MATCH_AMOUNT_MISMATCH`: the price checks below
 *   compare unit prices, and they speak for the amount only when it is theirs.
 * - The expected amount is computed with that same single rounding.
 * - The expected unit is the delivery's frozen unit cost when the basis is
 *   `deliveryCostElseOrder` and the delivery states one, else the order line's
 *   unit price net of the order line's discount (amendment 6). A two-way class
 *   (service, freight) is always matched to the order.
 * - The variance of a line is its charged amount less its expected amount,
 *   both rounded: never the unit difference x quantity (I1: 7 x 1.115 = 7.81
 *   against 7 x 1.113 = 7.79 is 0.02, the shortcut says 0.01). The pre-tax
 *   line amount is the base; tax never enters a variance.
 * - The price percentage is |charged net unit - expected net unit| / expected
 *   net unit as an exact rational, compared with the limit, never rounded.
 * - Tolerance (amendment 5): a limit of `null` is off; `0` holds any
 *   difference; a document is held when ANY enabled limit is exceeded on ANY
 *   line, or the document total exceeds its own limit. Absolute limits apply
 *   only to documents in the tolerance's currency. With `holdFavourable`
 *   false a line charged below expectation never holds.
 * - The document limit never nets: favourable differences never offset
 *   unfavourable ones (orchestrator ruling, P2P-1 review finding 8). The
 *   limit is checked against the sum of the unfavourable line variances
 *   whatever the setting, and, with `holdFavourable` on, separately against
 *   the sum of the favourable ones.
 * - An expected unit of 0 (free goods) charged at any price always holds:
 *   there is no percentage of zero (amendment 6).
 * - A refusal is not a variance: a missing order or delivery line, a currency
 *   that differs from the order's or delivery's, a unit that differs from the
 *   order line's, a stored amount that is not the line's own arithmetic, or
 *   lines that together take more than one source line's remaining cap
 *   refuses by name and nothing is evaluated. The cap is summed per source
 *   line: every line naming one delivery line (or, with none, one order line)
 *   counts against that line's remaining quantity once.
 * - This engine does not see the delivery line's unit: that a line counts in
 *   the delivery's unit is X31's progress link check (its `unitField`), which
 *   the issue path runs before this engine; a declaration names no delivery
 *   unit here.
 */

export interface MatchTolerance {
  /** Part of the digest: a tolerance edit makes an approval stale. */
  readonly revision: number;
  /** Price percentage per line; `null` off, `'0'` any difference. */
  readonly pricePercent: string | null;
  /** Absolute variance per line in minor units; `null` off. */
  readonly lineAbsoluteMinor: bigint | null;
  /** Absolute variance of the document total in minor units; `null` off. */
  readonly documentAbsoluteMinor: bigint | null;
  /** The currency absolute limits are stated in; others skip them. */
  readonly absoluteCurrency: string | null;
  /** Hold a line or total charged BELOW expectation (Recommended on). */
  readonly holdFavourable: boolean;
}

export interface MatchLineInput {
  readonly lineId: string;
  readonly lineClass?: string | null | undefined;
  readonly quantity: string;
  readonly unit?: string | null | undefined;
  readonly unitPrice: string;
  readonly discountPercent?: string | null | undefined;
  /**
   * The stored line amount in minor units: the issuing role's line amount
   * field, exactly what the document totals.
   */
  readonly amountMinor: bigint;
  /** The order line the line names; `null` when it names none. */
  readonly order: {
    /** The order line's identity: lines naming it share its cap. */
    readonly lineId: string;
    readonly unitPrice: string;
    readonly discountPercent?: string | null | undefined;
    readonly unit?: string | null | undefined;
    readonly currency: string;
  } | null;
  /** The delivery line it consumes; `null` when it names none. */
  readonly delivery: {
    /** The delivery line's identity: lines naming it share its cap. */
    readonly lineId: string;
    readonly unitCost?: string | null | undefined;
    readonly currency: string;
  } | null;
  /**
   * What the source line's chained cap still admits (the delivery line's
   * when the line consumes one, else the order line's), before this
   * document; absent: not checked here. Every line naming one source line
   * states the same figure; their quantities are summed against it.
   */
  readonly remainingQuantity?: string | null | undefined;
}

export interface MatchInput {
  readonly matchId: string;
  readonly version: number;
  readonly currency: string;
  /** Minor-unit digits of the currency (0-6). */
  readonly moneyScale: number;
  readonly priceBasis: DocumentMatchPriceBasis;
  /** The declaration has a delivery source: goods lines must name one. */
  readonly deliveryDeclared: boolean;
  readonly twoWayClasses: readonly string[];
  readonly tolerance: MatchTolerance;
  readonly lines: readonly MatchLineInput[];
}

export type MatchRefusalCode =
  | 'MATCH_SOURCE_REQUIRED'
  | 'MATCH_CURRENCY_MISMATCH'
  | 'MATCH_UNIT_MISMATCH'
  | 'MATCH_QUANTITY_OVER_CAP'
  | 'MATCH_AMOUNT_MISMATCH'
  | 'MATCH_INPUT_INVALID';

export type MatchHoldReason =
  'pricePercent' | 'lineAbsolute' | 'documentAbsolute' | 'expectedZero';

export interface MatchLineResult {
  readonly lineId: string;
  readonly quantity: string;
  readonly unitPrice: string;
  readonly discountPercent: string;
  readonly expectedUnit: string;
  readonly expectedDiscountPercent: string;
  readonly expectedFrom: 'delivery' | 'order';
  /** Present only when the expected amount comes from posted clearing. */
  readonly clearingMovementId?: string;
  readonly chargedMinor: bigint;
  readonly expectedMinor: bigint;
  readonly varianceMinor: bigint;
  readonly held: readonly MatchHoldReason[];
}

export type MatchResult =
  | {
      readonly ok: true;
      readonly lines: readonly MatchLineResult[];
      readonly chargedTotalMinor: bigint;
      readonly expectedTotalMinor: bigint;
      readonly totalVarianceMinor: bigint;
      readonly documentHeld: readonly MatchHoldReason[];
      readonly outcome: 'within' | 'held';
      readonly varianceDigest: string;
    }
  | {
      readonly ok: false;
      readonly code: MatchRefusalCode;
      readonly lineId: string | null;
      readonly message: string;
    };

interface Exact {
  readonly coefficient: bigint;
  readonly scale: number;
}

const DECIMAL = /^(\d{1,24})(?:\.(\d{1,18}))?$/u;
const pow10 = (exponent: number) => 10n ** BigInt(exponent);

/** A non-negative exact decimal, or `null`. No sign, no exponent, no float. */
function exact(text: unknown): Exact | null {
  if (typeof text !== 'string') return null;
  const match = DECIMAL.exec(text);
  if (!match) return null;
  const [, whole = '', fraction = ''] = match;
  return { coefficient: BigInt(`${whole}${fraction}`), scale: fraction.length };
}

/** A percentage 0-100, absent meaning 0. */
function percent(text: string | null | undefined): Exact | null {
  if (text === null || text === undefined) return { coefficient: 0n, scale: 0 };
  const value = exact(text);
  return value && value.coefficient <= 100n * pow10(value.scale) ? value : null;
}

/** Canonical spelling of an exact decimal: no trailing zeros. */
function spell(value: Exact): string {
  const digits = String(value.coefficient).padStart(value.scale + 1, '0');
  if (value.scale === 0) return digits;
  const fraction = digits.slice(-value.scale).replace(/0+$/u, '');
  return digits.slice(0, -value.scale) + (fraction ? `.${fraction}` : '');
}

/**
 * The net unit as a rational: unit x (100 - discount) / 100, numerator over
 * denominator, both non-negative.
 */
function netUnit(unit: Exact, discount: Exact): { n: bigint; d: bigint } {
  const hundred = 100n * pow10(discount.scale);
  return {
    n: unit.coefficient * (hundred - discount.coefficient),
    d: pow10(unit.scale) * hundred,
  };
}

/** n / d rounded half away from zero (n, d > 0 or n = 0). */
function roundRatio(n: bigint, d: bigint): bigint {
  const quotient = n / d;
  return (n % d) * 2n >= d ? quotient + 1n : quotient;
}

/**
 * quantity x unit x (100 - discount) / 100 in minor units at `scale`, rounded
 * once, half away from zero.
 */
function lineMinor(
  quantity: Exact,
  unit: Exact,
  discount: Exact,
  scale: number,
): bigint {
  const net = netUnit(unit, discount);
  return roundRatio(
    quantity.coefficient * net.n * pow10(scale),
    pow10(quantity.scale) * net.d,
  );
}

const zero: Exact = { coefficient: 0n, scale: 0 };

/** a - b's sign for two exact decimals. */
function compare(a: Exact, b: Exact): number {
  const scale = Math.max(a.scale, b.scale);
  const x = a.coefficient * pow10(scale - a.scale);
  const y = b.coefficient * pow10(scale - b.scale);
  return x < y ? -1 : x > y ? 1 : 0;
}

function add(a: Exact, b: Exact): Exact {
  const scale = Math.max(a.scale, b.scale);
  return {
    coefficient:
      a.coefficient * pow10(scale - a.scale) +
      b.coefficient * pow10(scale - b.scale),
    scale,
  };
}

const refuse = (
  code: MatchRefusalCode,
  lineId: string | null,
  message: string,
): MatchResult => ({ ok: false, code, lineId, message });

const abs = (value: bigint) => (value < 0n ? -value : value);

export function matchVariance(input: MatchInput): MatchResult {
  return evaluateMatch(input);
}

/**
 * Posted facts for one delivery line, supplied by the reader within a
 * single company. No client-provided "expected amount" enters a match.
 * The reader owns scope, posted/unretired status and the movement join.
 */
export interface MatchClearingSource {
  readonly deliveryLineId: string;
  readonly orderLineId: string;
  readonly movementId: string;
  readonly currency: string;
  readonly unit: string;
  readonly entitlement: ClearingEntitlement;
  readonly settlements: readonly StoredSettlement[];
}

interface OpenMovement {
  readonly source: MatchClearingSource;
  remaining: ClearingRemaining;
}

/**
 * BILL-CLAIM D9, design read 15. Match against posted clearing in ascending
 * line ID order. Percentage tests still compare declared unit prices, but
 * absolute limits, totals and the digest see the actual share of the open
 * amount. A mixed document can include order-only charges.
 */
export function matchClearingVariance(
  input: MatchInput,
  sources: readonly MatchClearingSource[],
): MatchResult {
  if (!input.deliveryDeclared)
    return refuse(
      'MATCH_SOURCE_REQUIRED',
      null,
      'Clearing requires a delivery rule.',
    );
  const byDelivery = new Map<string, OpenMovement>();
  const movements = new Set<string>();
  for (const source of sources) {
    if (
      !source.movementId ||
      !source.deliveryLineId ||
      !source.orderLineId ||
      movements.has(source.movementId) ||
      byDelivery.has(source.deliveryLineId)
    )
      return refuse(
        'MATCH_INPUT_INVALID',
        null,
        'Each delivery line and its posted movement must be identified once.',
      );
    movements.add(source.movementId);
    try {
      byDelivery.set(source.deliveryLineId, {
        source,
        remaining: remainingOf(source.entitlement, source.settlements),
      });
    } catch (error) {
      if (!(error instanceof ClearingReliefRefusal)) throw error;
      return refuse(
        'MATCH_INPUT_INVALID',
        null,
        'The delivery has inconsistent clearing balances.',
      );
    }
  }
  return evaluateMatch(input, byDelivery);
}

function isUneditedTolerance(t: MatchTolerance): boolean {
  const defaults = DOCUMENT_TOLERANCE_STORED_DEFAULT;
  return (
    t.revision === 0 &&
    t.pricePercent === defaults.pricePercent &&
    t.lineAbsoluteMinor === defaults.lineAbsoluteMinor &&
    t.documentAbsoluteMinor === defaults.documentAbsoluteMinor &&
    t.absoluteCurrency === defaults.absoluteCurrency &&
    t.holdFavourable === defaults.holdFavourable
  );
}

function byLineId(a: { lineId: string }, b: { lineId: string }): number {
  return a.lineId < b.lineId ? -1 : a.lineId > b.lineId ? 1 : 0;
}

function evaluateMatch(
  input: MatchInput,
  clearing?: ReadonlyMap<string, OpenMovement>,
): MatchResult {
  const tolerance = input.tolerance;
  if (
    !Number.isInteger(input.moneyScale) ||
    input.moneyScale < 0 ||
    input.moneyScale > 6 ||
    input.lines.length === 0 ||
    new Set(input.lines.map((l) => l.lineId)).size !== input.lines.length
  )
    return refuse(
      'MATCH_INPUT_INVALID',
      null,
      'A matched document has at least one line, each named once, in a currency of at most six minor digits.',
    );
  if (
    !Number.isSafeInteger(input.version) ||
    input.version < 1 ||
    (!(clearing && isUneditedTolerance(tolerance)) &&
      (!Number.isSafeInteger(tolerance.revision) || tolerance.revision < 1))
  )
    return refuse(
      'MATCH_INPUT_INVALID',
      null,
      "A match rule's version and its tolerance's revision are whole numbers from 1.",
    );
  const pricePercent =
    tolerance.pricePercent === null ? null : exact(tolerance.pricePercent);
  if (
    (tolerance.pricePercent !== null && pricePercent === null) ||
    (tolerance.lineAbsoluteMinor !== null &&
      tolerance.lineAbsoluteMinor < 0n) ||
    (tolerance.documentAbsoluteMinor !== null &&
      tolerance.documentAbsoluteMinor < 0n)
  )
    return refuse(
      'MATCH_INPUT_INVALID',
      null,
      'A tolerance limit is off (null) or a non-negative amount.',
    );
  const absolutes = tolerance.absoluteCurrency === input.currency;
  const twoWay = new Set(input.twoWayClasses);
  const lines: MatchLineResult[] = [];
  /** Per source line: the remaining it states and what lines take of it. */
  const caps = new Map<
    string,
    { readonly remaining: Exact | null; taken: Exact }
  >();
  const ordered = clearing ? [...input.lines].sort(byLineId) : input.lines;
  for (const line of ordered) {
    const quantity = exact(line.quantity);
    const unitPrice = exact(line.unitPrice);
    const discount = percent(line.discountPercent);
    if (!quantity || !unitPrice || !discount)
      return refuse(
        'MATCH_INPUT_INVALID',
        line.lineId,
        'A matched line has a non-negative quantity and unit price and a discount of 0-100%.',
      );
    if (!line.order)
      return refuse(
        'MATCH_SOURCE_REQUIRED',
        line.lineId,
        'Choose the order line this line charges for.',
      );
    const orderOnly =
      line.lineClass !== null &&
      line.lineClass !== undefined &&
      twoWay.has(line.lineClass);
    if (input.deliveryDeclared && !orderOnly && !line.delivery)
      return refuse(
        'MATCH_SOURCE_REQUIRED',
        line.lineId,
        'Choose the delivery line this line charges for.',
      );
    const delivery = orderOnly ? null : line.delivery;
    if (
      line.order.currency !== input.currency ||
      (delivery !== null && delivery.currency !== input.currency)
    )
      return refuse(
        'MATCH_CURRENCY_MISMATCH',
        line.lineId,
        `This document is in ${input.currency}; the order and delivery it matches must be too.`,
      );
    if ((line.unit ?? null) !== (line.order.unit ?? null))
      return refuse(
        'MATCH_UNIT_MISMATCH',
        line.lineId,
        'This line counts in a different unit from its order line.',
      );
    const remaining =
      line.remainingQuantity === undefined || line.remainingQuantity === null
        ? null
        : exact(line.remainingQuantity);
    if (
      remaining === null &&
      line.remainingQuantity !== undefined &&
      line.remainingQuantity !== null
    )
      return refuse(
        'MATCH_INPUT_INVALID',
        line.lineId,
        'What a line may still take is a non-negative quantity.',
      );
    const source =
      delivery === null
        ? `order\u0000${line.order.lineId}`
        : `delivery\u0000${delivery.lineId}`;
    const cap = caps.get(source) ?? { remaining, taken: zero };
    if (
      (cap.remaining === null) !== (remaining === null) ||
      (cap.remaining !== null &&
        remaining !== null &&
        compare(cap.remaining, remaining) !== 0)
    )
      return refuse(
        'MATCH_INPUT_INVALID',
        line.lineId,
        'Lines naming one source line state the same remaining quantity.',
      );
    cap.taken = add(cap.taken, quantity);
    caps.set(source, cap);
    if (remaining !== null && compare(cap.taken, remaining) > 0)
      return refuse(
        'MATCH_QUANTITY_OVER_CAP',
        line.lineId,
        `The lines naming this ${delivery === null ? 'order' : 'delivery'} line take ${spell(cap.taken)} together; only ${spell(remaining)} are left to charge.`,
      );
    const cost =
      input.priceBasis === 'deliveryCostElseOrder' &&
      delivery !== null &&
      delivery.unitCost !== null &&
      delivery.unitCost !== undefined
        ? exact(delivery.unitCost)
        : undefined;
    const expectedUnit =
      cost === undefined ? exact(line.order.unitPrice) : cost;
    const expectedDiscount =
      cost === undefined
        ? percent(line.order.discountPercent)
        : { coefficient: 0n, scale: 0 };
    if (!expectedUnit || !expectedDiscount)
      return refuse(
        'MATCH_INPUT_INVALID',
        line.lineId,
        'An order price or delivery cost is a non-negative amount with a discount of 0-100%.',
      );
    if (typeof line.amountMinor !== 'bigint')
      return refuse(
        'MATCH_INPUT_INVALID',
        line.lineId,
        'A matched line states its stored line amount in minor units.',
      );
    const chargedMinor = line.amountMinor;
    const ownMinor = lineMinor(quantity, unitPrice, discount, input.moneyScale);
    if (chargedMinor !== ownMinor)
      return refuse(
        'MATCH_AMOUNT_MISMATCH',
        line.lineId,
        `This line's amount is ${String(chargedMinor)} minor units, but its quantity, unit price and discount make ${String(ownMinor)}.`,
      );
    let expectedMinor: bigint;
    let clearingMovementId: string | undefined;
    if (clearing && orderOnly && line.delivery)
      return refuse(
        'MATCH_INPUT_INVALID',
        line.lineId,
        'An order-only charge cannot also clear a delivery.',
      );
    if (clearing && delivery) {
      const open = clearing.get(delivery.lineId);
      if (!open || open.source.orderLineId !== line.order.lineId)
        return refuse(
          'MATCH_SOURCE_REQUIRED',
          line.lineId,
          'Choose a posted delivery for this order line.',
        );
      if (open.source.currency !== input.currency)
        return refuse(
          'MATCH_CURRENCY_MISMATCH',
          line.lineId,
          'The posted amount is in another currency.',
        );
      if (!open.source.unit || open.source.unit !== line.unit)
        return refuse(
          'MATCH_UNIT_MISMATCH',
          line.lineId,
          'Use the posted delivery unit.',
        );
      if (quantity.coefficient === 0n)
        return refuse(
          'MATCH_INPUT_INVALID',
          line.lineId,
          'A clearing quantity must be positive.',
        );
      const available = exact(open.remaining.quantity);
      if (!available)
        return refuse(
          'MATCH_INPUT_INVALID',
          line.lineId,
          'The open quantity exceeds the supported precision.',
        );
      if (compare(quantity, available) > 0)
        return refuse(
          'MATCH_QUANTITY_OVER_CAP',
          line.lineId,
          'This line exceeds the open delivery quantity.',
        );
      const split = splitBillLine(open.remaining, {
        quantity: spell(quantity),
        baseMinor: chargedMinor,
        nonRecoverableTaxMinor: 0n,
      });
      open.remaining = split.after;
      expectedMinor = split.clearingMinor;
      clearingMovementId = open.source.movementId;
    } else {
      expectedMinor = lineMinor(
        quantity,
        expectedUnit,
        expectedDiscount,
        input.moneyScale,
      );
    }
    const varianceMinor = chargedMinor - expectedMinor;
    const charged = netUnit(unitPrice, discount);
    const expected = netUnit(expectedUnit, expectedDiscount);
    // charged - expected, over charged.d x expected.d (both positive).
    const difference = charged.n * expected.d - expected.n * charged.d;
    const favourable = difference < 0n;
    const counts = !favourable || tolerance.holdFavourable;
    const held: MatchHoldReason[] = [];
    if (expected.n === 0n) {
      if (charged.n !== 0n || varianceMinor !== 0n) held.push('expectedZero');
    } else if (
      counts &&
      pricePercent !== null &&
      // |diff| / (cd x ed) / (en / ed) x 100 > p / 10^ps
      abs(difference) * 100n * pow10(pricePercent.scale) >
        pricePercent.coefficient * expected.n * charged.d
    )
      held.push('pricePercent');
    if (
      absolutes &&
      tolerance.lineAbsoluteMinor !== null &&
      (varianceMinor > 0n || tolerance.holdFavourable) &&
      abs(varianceMinor) > tolerance.lineAbsoluteMinor
    )
      held.push('lineAbsolute');
    lines.push({
      lineId: line.lineId,
      quantity: spell(quantity),
      unitPrice: spell(unitPrice),
      discountPercent: spell(discount),
      expectedUnit: spell(expectedUnit),
      expectedDiscountPercent: spell(expectedDiscount),
      expectedFrom: cost === undefined ? 'order' : 'delivery',
      ...(clearingMovementId === undefined ? {} : { clearingMovementId }),
      chargedMinor,
      expectedMinor,
      varianceMinor,
      held,
    });
  }
  if (!clearing) lines.sort(byLineId);
  let chargedTotalMinor = 0n;
  let expectedTotalMinor = 0n;
  for (const line of lines) {
    chargedTotalMinor += line.chargedMinor;
    expectedTotalMinor += line.expectedMinor;
  }
  const totalVarianceMinor = chargedTotalMinor - expectedTotalMinor;
  // Never netted: the unfavourable sum always, the favourable sum when held.
  let unfavourableMinor = 0n;
  let favourableMinor = 0n;
  for (const line of lines)
    if (line.varianceMinor > 0n) unfavourableMinor += line.varianceMinor;
    else favourableMinor -= line.varianceMinor;
  const documentLimit = absolutes ? tolerance.documentAbsoluteMinor : null;
  const documentHeld: MatchHoldReason[] =
    documentLimit !== null &&
    (unfavourableMinor > documentLimit ||
      (tolerance.holdFavourable && favourableMinor > documentLimit))
      ? ['documentAbsolute']
      : [];
  const outcome =
    documentHeld.length > 0 || lines.some((line) => line.held.length > 0)
      ? 'held'
      : 'within';
  const digest = matchVarianceDigest(input, lines, totalVarianceMinor);
  return {
    ok: true,
    lines,
    chargedTotalMinor,
    expectedTotalMinor,
    totalVarianceMinor,
    documentHeld,
    outcome,
    varianceDigest: clearing ? clearingDigest(digest, ordered, lines) : digest,
  };
}

// Keep the original digest recipe byte-identical on ordinary documents.
// A different order, delivery or movement invalidates a clearing decision
// even when quantities and prices happen to agree.
function clearingDigest(
  base: string,
  ordered: readonly MatchLineInput[],
  results: readonly MatchLineResult[],
): string {
  return createHash('sha256')
    .update(
      canonicalize({
        digestVersion: 'documentMatchClearing/v1',
        base,
        sources: ordered.map((line, i) => [
          line.lineId,
          line.order!.lineId,
          line.delivery?.lineId ?? null,
          results[i]!.clearingMovementId ?? null,
          String(results[i]!.expectedMinor),
        ]),
      }),
    )
    .digest('hex');
}

/**
 * sha256 of the canonical JSON of what an approval approves: the rule and its
 * version, the currency, the tolerance revision, the total variance, and per
 * line (by line ID) its quantity, charged and expected unit and discount and
 * its variance. Any edit to the document, a source price or the tolerance
 * moves it, so an approval of the old digest is stale.
 */
function matchVarianceDigest(
  input: MatchInput,
  lines: readonly MatchLineResult[],
  totalVarianceMinor: bigint,
): string {
  return createHash('sha256')
    .update(
      canonicalize({
        digestVersion: 'documentMatch/v1',
        matchId: input.matchId,
        version: input.version,
        currency: input.currency,
        toleranceRevision: input.tolerance.revision,
        totalVarianceMinor: String(totalVarianceMinor),
        lines: lines.map((line) => [
          line.lineId,
          line.quantity,
          line.unitPrice,
          line.discountPercent,
          line.expectedUnit,
          line.expectedDiscountPercent,
          String(line.varianceMinor),
        ]),
      }),
    )
    .digest('hex');
}

/**
 * The most a line may take: ordered + the owner's allowance - what a person
 * closed short. The allowance is ordered x percent / 100 rounded DOWN to the
 * quantity's declared scale (never more than the owner allowed), and it is
 * computed on the ORDERED quantity before any closure (Ordered 100, closed
 * 10, 5%: 95, not (100 - 10) x 1.05 = 94.5). The result is exact text at
 * `scale`, or `null` when an input is not a non-negative exact decimal at or
 * finer than `scale`, or the closure exceeds ordered + allowance.
 */
export function receiptCap(
  ordered: string,
  allowancePercent: string | null,
  closed: string | null,
  scale: number,
): string | null {
  if (!Number.isInteger(scale) || scale < 0 || scale > 18) return null;
  const quantity = exact(ordered);
  const pct =
    allowancePercent === null
      ? { coefficient: 0n, scale: 0 }
      : exact(allowancePercent);
  const shut = closed === null ? { coefficient: 0n, scale: 0 } : exact(closed);
  if (
    !quantity ||
    !pct ||
    !shut ||
    quantity.scale > scale ||
    shut.scale > scale
  )
    return null;
  const at = (value: Exact) => value.coefficient * pow10(scale - value.scale);
  // ordered x pct / 100 at `scale`, floored: q.c x p.c / (10^q.s x 10^p.s x 100) x 10^scale
  const allowance =
    (quantity.coefficient * pct.coefficient * pow10(scale)) /
    (pow10(quantity.scale) * pow10(pct.scale) * 100n);
  const cap = at(quantity) + allowance - at(shut);
  if (cap < 0n) return null;
  const digits = String(cap).padStart(scale + 1, '0');
  return scale === 0
    ? digits
    : `${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
}
