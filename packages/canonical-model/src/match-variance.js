import { createHash } from 'node:crypto';
import { canonicalize } from './canonicalize.js';
import { ClearingReliefRefusal, remainingOf, splitBillLine, } from './clearing-relief.js';
import { DOCUMENT_TOLERANCE_STORED_DEFAULT } from './document-tolerance.js';
const DECIMAL = /^(\d{1,24})(?:\.(\d{1,18}))?$/u;
const pow10 = (exponent) => 10n ** BigInt(exponent);
/** A non-negative exact decimal, or `null`. No sign, no exponent, no float. */
function exact(text) {
    if (typeof text !== 'string')
        return null;
    const match = DECIMAL.exec(text);
    if (!match)
        return null;
    const [, whole = '', fraction = ''] = match;
    return { coefficient: BigInt(`${whole}${fraction}`), scale: fraction.length };
}
/** A percentage 0-100, absent meaning 0. */
function percent(text) {
    if (text === null || text === undefined)
        return { coefficient: 0n, scale: 0 };
    const value = exact(text);
    return value && value.coefficient <= 100n * pow10(value.scale) ? value : null;
}
/** Canonical spelling of an exact decimal: no trailing zeros. */
function spell(value) {
    const digits = String(value.coefficient).padStart(value.scale + 1, '0');
    if (value.scale === 0)
        return digits;
    const fraction = digits.slice(-value.scale).replace(/0+$/u, '');
    return digits.slice(0, -value.scale) + (fraction ? `.${fraction}` : '');
}
/**
 * The net unit as a rational: unit x (100 - discount) / 100, numerator over
 * denominator, both non-negative.
 */
function netUnit(unit, discount) {
    const hundred = 100n * pow10(discount.scale);
    return {
        n: unit.coefficient * (hundred - discount.coefficient),
        d: pow10(unit.scale) * hundred,
    };
}
/** n / d rounded half away from zero (n, d > 0 or n = 0). */
function roundRatio(n, d) {
    const quotient = n / d;
    return (n % d) * 2n >= d ? quotient + 1n : quotient;
}
/**
 * quantity x unit x (100 - discount) / 100 in minor units at `scale`, rounded
 * once, half away from zero.
 */
function lineMinor(quantity, unit, discount, scale) {
    const net = netUnit(unit, discount);
    return roundRatio(quantity.coefficient * net.n * pow10(scale), pow10(quantity.scale) * net.d);
}
const zero = { coefficient: 0n, scale: 0 };
/** a - b's sign for two exact decimals. */
function compare(a, b) {
    const scale = Math.max(a.scale, b.scale);
    const x = a.coefficient * pow10(scale - a.scale);
    const y = b.coefficient * pow10(scale - b.scale);
    return x < y ? -1 : x > y ? 1 : 0;
}
function add(a, b) {
    const scale = Math.max(a.scale, b.scale);
    return {
        coefficient: a.coefficient * pow10(scale - a.scale) +
            b.coefficient * pow10(scale - b.scale),
        scale,
    };
}
const refuse = (code, lineId, message) => ({ ok: false, code, lineId, message });
const abs = (value) => (value < 0n ? -value : value);
export function matchVariance(input) {
    return evaluateMatch(input);
}
/**
 * BILL-CLAIM D9, design read 15. Match against posted clearing in ascending
 * line ID order. Percentage tests still compare declared unit prices, but
 * absolute limits, totals and the digest see the actual share of the open
 * amount. A mixed document can include order-only charges.
 */
export function matchClearingVariance(input, sources) {
    if (!input.deliveryDeclared)
        return refuse('MATCH_SOURCE_REQUIRED', null, 'Clearing requires a delivery rule.');
    const byDelivery = new Map();
    const movements = new Set();
    for (const source of sources) {
        if (!source.movementId ||
            !source.deliveryLineId ||
            !source.orderLineId ||
            movements.has(source.movementId) ||
            byDelivery.has(source.deliveryLineId))
            return refuse('MATCH_INPUT_INVALID', null, 'Each delivery line and its posted movement must be identified once.');
        movements.add(source.movementId);
        try {
            byDelivery.set(source.deliveryLineId, {
                source,
                remaining: remainingOf(source.entitlement, source.settlements),
            });
        }
        catch (error) {
            if (!(error instanceof ClearingReliefRefusal))
                throw error;
            return refuse('MATCH_INPUT_INVALID', null, 'The delivery has inconsistent clearing balances.');
        }
    }
    return evaluateMatch(input, byDelivery);
}
function isUneditedTolerance(t) {
    const defaults = DOCUMENT_TOLERANCE_STORED_DEFAULT;
    return (t.revision === 0 &&
        t.pricePercent === defaults.pricePercent &&
        t.lineAbsoluteMinor === defaults.lineAbsoluteMinor &&
        t.documentAbsoluteMinor === defaults.documentAbsoluteMinor &&
        t.absoluteCurrency === defaults.absoluteCurrency &&
        t.holdFavourable === defaults.holdFavourable);
}
function byLineId(a, b) {
    return a.lineId < b.lineId ? -1 : a.lineId > b.lineId ? 1 : 0;
}
function evaluateMatch(input, clearing) {
    const tolerance = input.tolerance;
    if (!Number.isInteger(input.moneyScale) ||
        input.moneyScale < 0 ||
        input.moneyScale > 6 ||
        input.lines.length === 0 ||
        new Set(input.lines.map((l) => l.lineId)).size !== input.lines.length)
        return refuse('MATCH_INPUT_INVALID', null, 'A matched document has at least one line, each named once, in a currency of at most six minor digits.');
    if (!Number.isSafeInteger(input.version) ||
        input.version < 1 ||
        (!(clearing && isUneditedTolerance(tolerance)) &&
            (!Number.isSafeInteger(tolerance.revision) || tolerance.revision < 1)))
        return refuse('MATCH_INPUT_INVALID', null, "A match rule's version and its tolerance's revision are whole numbers from 1.");
    const pricePercent = tolerance.pricePercent === null ? null : exact(tolerance.pricePercent);
    if ((tolerance.pricePercent !== null && pricePercent === null) ||
        (tolerance.lineAbsoluteMinor !== null &&
            tolerance.lineAbsoluteMinor < 0n) ||
        (tolerance.documentAbsoluteMinor !== null &&
            tolerance.documentAbsoluteMinor < 0n))
        return refuse('MATCH_INPUT_INVALID', null, 'A tolerance limit is off (null) or a non-negative amount.');
    const absolutes = tolerance.absoluteCurrency === input.currency;
    const twoWay = new Set(input.twoWayClasses);
    const lines = [];
    /** Per source line: the remaining it states and what lines take of it. */
    const caps = new Map();
    const ordered = clearing ? [...input.lines].sort(byLineId) : input.lines;
    for (const line of ordered) {
        const quantity = exact(line.quantity);
        const unitPrice = exact(line.unitPrice);
        const discount = percent(line.discountPercent);
        if (!quantity || !unitPrice || !discount)
            return refuse('MATCH_INPUT_INVALID', line.lineId, 'A matched line has a non-negative quantity and unit price and a discount of 0-100%.');
        if (!line.order)
            return refuse('MATCH_SOURCE_REQUIRED', line.lineId, 'Choose the order line this line charges for.');
        const orderOnly = line.lineClass !== null &&
            line.lineClass !== undefined &&
            twoWay.has(line.lineClass);
        if (input.deliveryDeclared && !orderOnly && !line.delivery)
            return refuse('MATCH_SOURCE_REQUIRED', line.lineId, 'Choose the delivery line this line charges for.');
        const delivery = orderOnly ? null : line.delivery;
        if (line.order.currency !== input.currency ||
            (delivery !== null && delivery.currency !== input.currency))
            return refuse('MATCH_CURRENCY_MISMATCH', line.lineId, `This document is in ${input.currency}; the order and delivery it matches must be too.`);
        if ((line.unit ?? null) !== (line.order.unit ?? null))
            return refuse('MATCH_UNIT_MISMATCH', line.lineId, 'This line counts in a different unit from its order line.');
        const remaining = line.remainingQuantity === undefined || line.remainingQuantity === null
            ? null
            : exact(line.remainingQuantity);
        if (remaining === null &&
            line.remainingQuantity !== undefined &&
            line.remainingQuantity !== null)
            return refuse('MATCH_INPUT_INVALID', line.lineId, 'What a line may still take is a non-negative quantity.');
        const source = delivery === null
            ? `order\u0000${line.order.lineId}`
            : `delivery\u0000${delivery.lineId}`;
        const cap = caps.get(source) ?? { remaining, taken: zero };
        if ((cap.remaining === null) !== (remaining === null) ||
            (cap.remaining !== null &&
                remaining !== null &&
                compare(cap.remaining, remaining) !== 0))
            return refuse('MATCH_INPUT_INVALID', line.lineId, 'Lines naming one source line state the same remaining quantity.');
        cap.taken = add(cap.taken, quantity);
        caps.set(source, cap);
        if (remaining !== null && compare(cap.taken, remaining) > 0)
            return refuse('MATCH_QUANTITY_OVER_CAP', line.lineId, `The lines naming this ${delivery === null ? 'order' : 'delivery'} line take ${spell(cap.taken)} together; only ${spell(remaining)} are left to charge.`);
        const cost = input.priceBasis === 'deliveryCostElseOrder' &&
            delivery !== null &&
            delivery.unitCost !== null &&
            delivery.unitCost !== undefined
            ? exact(delivery.unitCost)
            : undefined;
        const expectedUnit = cost === undefined ? exact(line.order.unitPrice) : cost;
        const expectedDiscount = cost === undefined
            ? percent(line.order.discountPercent)
            : { coefficient: 0n, scale: 0 };
        if (!expectedUnit || !expectedDiscount)
            return refuse('MATCH_INPUT_INVALID', line.lineId, 'An order price or delivery cost is a non-negative amount with a discount of 0-100%.');
        if (typeof line.amountMinor !== 'bigint')
            return refuse('MATCH_INPUT_INVALID', line.lineId, 'A matched line states its stored line amount in minor units.');
        const chargedMinor = line.amountMinor;
        const ownMinor = lineMinor(quantity, unitPrice, discount, input.moneyScale);
        if (chargedMinor !== ownMinor)
            return refuse('MATCH_AMOUNT_MISMATCH', line.lineId, `This line's amount is ${String(chargedMinor)} minor units, but its quantity, unit price and discount make ${String(ownMinor)}.`);
        let expectedMinor;
        let clearingMovementId;
        if (clearing && orderOnly && line.delivery)
            return refuse('MATCH_INPUT_INVALID', line.lineId, 'An order-only charge cannot also clear a delivery.');
        if (clearing && delivery) {
            const open = clearing.get(delivery.lineId);
            if (!open || open.source.orderLineId !== line.order.lineId)
                return refuse('MATCH_SOURCE_REQUIRED', line.lineId, 'Choose a posted delivery for this order line.');
            if (open.source.currency !== input.currency)
                return refuse('MATCH_CURRENCY_MISMATCH', line.lineId, 'The posted amount is in another currency.');
            if (!open.source.unit || open.source.unit !== line.unit)
                return refuse('MATCH_UNIT_MISMATCH', line.lineId, 'Use the posted delivery unit.');
            if (quantity.coefficient === 0n)
                return refuse('MATCH_INPUT_INVALID', line.lineId, 'A clearing quantity must be positive.');
            const available = exact(open.remaining.quantity);
            if (!available)
                return refuse('MATCH_INPUT_INVALID', line.lineId, 'The open quantity exceeds the supported precision.');
            if (compare(quantity, available) > 0)
                return refuse('MATCH_QUANTITY_OVER_CAP', line.lineId, 'This line exceeds the open delivery quantity.');
            const split = splitBillLine(open.remaining, {
                quantity: spell(quantity),
                baseMinor: chargedMinor,
                nonRecoverableTaxMinor: 0n,
            });
            open.remaining = split.after;
            expectedMinor = split.clearingMinor;
            clearingMovementId = open.source.movementId;
        }
        else {
            expectedMinor = lineMinor(quantity, expectedUnit, expectedDiscount, input.moneyScale);
        }
        const varianceMinor = chargedMinor - expectedMinor;
        const charged = netUnit(unitPrice, discount);
        const expected = netUnit(expectedUnit, expectedDiscount);
        // charged - expected, over charged.d x expected.d (both positive).
        const difference = charged.n * expected.d - expected.n * charged.d;
        const favourable = difference < 0n;
        const counts = !favourable || tolerance.holdFavourable;
        const held = [];
        if (expected.n === 0n) {
            if (charged.n !== 0n || varianceMinor !== 0n)
                held.push('expectedZero');
        }
        else if (counts &&
            pricePercent !== null &&
            // |diff| / (cd x ed) / (en / ed) x 100 > p / 10^ps
            abs(difference) * 100n * pow10(pricePercent.scale) >
                pricePercent.coefficient * expected.n * charged.d)
            held.push('pricePercent');
        if (absolutes &&
            tolerance.lineAbsoluteMinor !== null &&
            (varianceMinor > 0n || tolerance.holdFavourable) &&
            abs(varianceMinor) > tolerance.lineAbsoluteMinor)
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
    if (!clearing)
        lines.sort(byLineId);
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
        if (line.varianceMinor > 0n)
            unfavourableMinor += line.varianceMinor;
        else
            favourableMinor -= line.varianceMinor;
    const documentLimit = absolutes ? tolerance.documentAbsoluteMinor : null;
    const documentHeld = documentLimit !== null &&
        (unfavourableMinor > documentLimit ||
            (tolerance.holdFavourable && favourableMinor > documentLimit))
        ? ['documentAbsolute']
        : [];
    const outcome = documentHeld.length > 0 || lines.some((line) => line.held.length > 0)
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
function clearingDigest(base, ordered, results) {
    return createHash('sha256')
        .update(canonicalize({
        digestVersion: 'documentMatchClearing/v1',
        base,
        sources: ordered.map((line, i) => [
            line.lineId,
            line.order.lineId,
            line.delivery?.lineId ?? null,
            results[i].clearingMovementId ?? null,
            String(results[i].expectedMinor),
        ]),
    }))
        .digest('hex');
}
/**
 * sha256 of the canonical JSON of what an approval approves: the rule and its
 * version, the currency, the tolerance revision, the total variance, and per
 * line (by line ID) its quantity, charged and expected unit and discount and
 * its variance. Any edit to the document, a source price or the tolerance
 * moves it, so an approval of the old digest is stale.
 */
function matchVarianceDigest(input, lines, totalVarianceMinor) {
    return createHash('sha256')
        .update(canonicalize({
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
    }))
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
export function receiptCap(ordered, allowancePercent, closed, scale) {
    if (!Number.isInteger(scale) || scale < 0 || scale > 18)
        return null;
    const quantity = exact(ordered);
    const pct = allowancePercent === null
        ? { coefficient: 0n, scale: 0 }
        : exact(allowancePercent);
    const shut = closed === null ? { coefficient: 0n, scale: 0 } : exact(closed);
    if (!quantity ||
        !pct ||
        !shut ||
        quantity.scale > scale ||
        shut.scale > scale)
        return null;
    const at = (value) => value.coefficient * pow10(scale - value.scale);
    // ordered x pct / 100 at `scale`, floored: q.c x p.c / (10^q.s x 10^p.s x 100) x 10^scale
    const allowance = (quantity.coefficient * pct.coefficient * pow10(scale)) /
        (pow10(quantity.scale) * pow10(pct.scale) * 100n);
    const cap = at(quantity) + allowance - at(shut);
    if (cap < 0n)
        return null;
    const digits = String(cap).padStart(scale + 1, '0');
    return scale === 0
        ? digits
        : `${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
}
