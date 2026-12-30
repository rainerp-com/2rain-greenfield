import { CALCULATION_ROUNDINGS, CALENDAR_COUNTS, CONDITION_COMPARISONS, DAY_COUNT_KINDS, MAXIMUM_CONDITION_TERMS, MAXIMUM_ROUND_SCALE, } from './line-totals-schema.js';
export const CALCULATION_OPERATION_READER = 134;
/** FACTS-OF-DATES-1: months, weeks and days (`calendarCount`), or a date read
 * from the header or a linked record. A lower runtime cannot parse the first
 * and refuses the second. Provisional: renumbered at merge. */
export const CALENDAR_COUNT_OPERATION_READER = 263;
const CALCULATION_KINDS = new Set([
    'least',
    'greatest',
    'round',
    'conditional',
    'dayCount',
]);
const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const exactly = (value, keys) => Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key));
/**
 * The operand terms (and conditions) one pinned term holds, by key, for the
 * shape-only scanners (header reads, division, calculation rungs). A
 * condition's `terms` array is flattened.
 */
const SUBTERM_KEYS = [
    'left',
    'right',
    'from',
    'to',
    'amount',
    'operand',
    'when',
    'then',
    'else',
    'terms',
];
export function pinnedSubterms(term) {
    return SUBTERM_KEYS.flatMap((key) => {
        const value = term[key];
        return Array.isArray(value) ? value : [value];
    });
}
/** The term (or a term it holds) is a calculation term. */
export function termCalculates(term, depth = 0) {
    if (depth > 24)
        return false;
    if (Array.isArray(term))
        return term.some((entry) => termCalculates(entry, depth + 1));
    if (!isRecord(term))
        return false;
    if (typeof term.kind === 'string' && CALCULATION_KINDS.has(term.kind))
        return true;
    return Object.values(term).some((entry) => termCalculates(entry, depth + 1));
}
/** The package declares a derived value or derived total that calculates. */
export function declaresCalculation(revision) {
    if (!isRecord(revision))
        return false;
    return ['derivedDecimals', 'derivedTotals'].some((key) => Array.isArray(revision[key]) &&
        revision[key].some((declaration) => isRecord(declaration) && termCalculates(declaration.expression)));
}
/** FACTS-OF-DATES-1: the package counts months, weeks or days, or a stored
 * value reads a date through a link. */
export function declaresCalendarCount(revision) {
    if (!isRecord(revision) || !Array.isArray(revision.derivedDecimals))
        return false;
    const dates = new Set();
    for (const field of Array.isArray(revision.fields)
        ? revision.fields
        : [])
        if (isRecord(field) &&
            isRecord(field.fieldType) &&
            field.fieldType.kind === 'dateFieldType')
            dates.add(field.fieldId);
    for (const field of Array.isArray(revision.dateTimeFields)
        ? revision.dateTimeFields
        : [])
        if (isRecord(field))
            dates.add(field.fieldId);
    const counts = (term, depth = 0) => isRecord(term) &&
        depth <= 24 &&
        (term.kind === 'calendarCount' ||
            (term.kind === 'path' && dates.has(term.fieldId)) ||
            pinnedSubterms(term).some((sub) => counts(sub, depth + 1)));
    return revision.derivedDecimals.some((declaration) => isRecord(declaration) && counts(declaration.expression));
}
function parseCondition(value, depth, parse, maximumDepth) {
    if (!isRecord(value) || depth > maximumDepth)
        return null;
    if (value.kind === 'compare') {
        if (!exactly(value, ['kind', 'operator', 'left', 'right']) ||
            !CONDITION_COMPARISONS.includes(value.operator))
            return null;
        const left = parse(value.left, depth + 1);
        const right = parse(value.right, depth + 1);
        return left && right
            ? Object.freeze({
                kind: 'compare',
                operator: value.operator,
                left,
                right,
            })
            : null;
    }
    if ((value.kind !== 'all' && value.kind !== 'any') ||
        !exactly(value, ['kind', 'terms']) ||
        !Array.isArray(value.terms) ||
        value.terms.length < 2 ||
        value.terms.length > MAXIMUM_CONDITION_TERMS)
        return null;
    const terms = [];
    for (const entry of value.terms) {
        const parsed = parseCondition(entry, depth + 1, parse, maximumDepth);
        if (!parsed)
            return null;
        terms.push(parsed);
    }
    return Object.freeze({ kind: value.kind, terms: Object.freeze(terms) });
}
/**
 * The pinned shape of one calculation term, read exactly; `undefined` when
 * `value` is not a calculation term at all, `null` when it is one but
 * malformed. `parse` reads the operand terms (one level deeper).
 */
export function parseCalculationTerm(value, depth, parse, maximumDepth) {
    if (value.kind === 'least' || value.kind === 'greatest') {
        if (!exactly(value, ['kind', 'left', 'right']))
            return null;
        const left = parse(value.left, depth + 1);
        const right = parse(value.right, depth + 1);
        return left && right
            ? Object.freeze({ kind: value.kind, left, right })
            : null;
    }
    if (value.kind === 'round') {
        if (!exactly(value, ['kind', 'operand', 'scale', 'rounding']) ||
            !Number.isSafeInteger(value.scale) ||
            Number(value.scale) < 0 ||
            Number(value.scale) > MAXIMUM_ROUND_SCALE ||
            !CALCULATION_ROUNDINGS.includes(value.rounding))
            return null;
        const operand = parse(value.operand, depth + 1);
        return operand
            ? Object.freeze({
                kind: 'round',
                operand,
                scale: Number(value.scale),
                rounding: value.rounding,
            })
            : null;
    }
    if (value.kind === 'conditional') {
        if (!exactly(value, ['kind', 'when', 'then', 'else']))
            return null;
        const when = parseCondition(value.when, depth + 1, parse, maximumDepth);
        const then = parse(value.then, depth + 1);
        const otherwise = parse(value.else, depth + 1);
        return when && then && otherwise
            ? Object.freeze({ kind: 'conditional', when, then, else: otherwise })
            : null;
    }
    return undefined;
}
/** The pinned shape of a day count; `null` when malformed. */
export function parseDayCount(value, depth, parse) {
    if (!exactly(value, ['kind', 'days', 'from', 'to']) ||
        !DAY_COUNT_KINDS.includes(value.days))
        return null;
    const from = parse(value.from, depth + 1);
    const to = parse(value.to, depth + 1);
    return from && to
        ? Object.freeze({
            kind: 'dayCount',
            days: value.days,
            from,
            to,
        })
        : null;
}
/** FACTS-OF-DATES-1: the pinned shape of months, weeks or days; `null` when
 * malformed. Its two ends nest no level: they are dates, not a calculation. */
export function parseCalendarCount(value, depth, parse) {
    if (!exactly(value, ['kind', 'count', 'from', 'to']) ||
        !CALENDAR_COUNTS.includes(value.count))
        return null;
    const from = parse(value.from, depth);
    const to = parse(value.to, depth);
    return from && to
        ? Object.freeze({
            kind: 'calendarCount',
            count: value.count,
            from,
            to,
        })
        : null;
}
/** The operand terms a calculation term or a condition holds. */
export function calculationChildren(term) {
    switch (term.kind) {
        case 'least':
        case 'greatest':
            return [term.left, term.right];
        case 'round':
            return [term.operand];
        case 'dayCount':
        case 'calendarCount':
            return [term.from, term.to];
        case 'conditional':
            return [...conditionOperands(term.when), term.then, term.else];
    }
}
export function conditionOperands(condition) {
    return condition.kind === 'compare'
        ? [condition.left, condition.right]
        : condition.terms.flatMap((entry) => conditionOperands(entry));
}
const alignTo = (value, scale) => value.coefficient * 10n ** BigInt(scale - value.scale);
/**
 * `value` rounded to `scale` places by `mode`, as a coefficient AT `scale`.
 * `halfEven` rounds a tie to the even neighbour (2.345 -> 2.34, 2.355 ->
 * 2.36); `halfAwayFromZero` rounds a tie away from zero; `ceiling` and
 * `floor` round toward positive and negative infinity.
 */
export function roundExact(value, scale, mode) {
    if (value.scale <= scale)
        return alignTo(value, scale);
    const divisor = 10n ** BigInt(value.scale - scale);
    const negative = value.coefficient < 0n;
    const magnitude = negative ? -value.coefficient : value.coefficient;
    let quotient = magnitude / divisor;
    const remainder = magnitude % divisor;
    if (remainder !== 0n) {
        const twice = remainder * 2n;
        const up = mode === 'ceiling'
            ? !negative
            : mode === 'floor'
                ? negative
                : mode === 'halfAwayFromZero'
                    ? twice >= divisor
                    : twice > divisor || (twice === divisor && quotient % 2n === 1n);
        if (up)
            quotient += 1n;
    }
    return negative ? -quotient : quotient;
}
/** -1, 0 or 1 as `left` is below, equal to or above `right`. */
export function compareExact(left, right) {
    const scale = Math.max(left.scale, right.scale);
    const a = alignTo(left, scale);
    const b = alignTo(right, scale);
    return a < b ? -1 : a > b ? 1 : 0;
}
export function comparisonHolds(operator, ordering) {
    switch (operator) {
        case 'equal':
            return ordering === 0;
        case 'notEqual':
            return ordering !== 0;
        case 'lessThan':
            return ordering < 0;
        case 'lessThanOrEqual':
            return ordering <= 0;
        case 'greaterThan':
            return ordering > 0;
        case 'greaterThanOrEqual':
            return ordering >= 0;
    }
}
/**
 * Three-valued: `true`, `false`, or `null` when an operand it needs is
 * absent. `all` is false when any term is false, `any` true when any term is
 * true, otherwise absent wins over the remaining answer.
 */
export function evaluateCondition(condition, evaluate) {
    if (condition.kind === 'compare') {
        const left = evaluate(condition.left);
        const right = evaluate(condition.right);
        if (!left || !right)
            return null;
        return comparisonHolds(condition.operator, compareExact(left, right));
    }
    let unknown = false;
    for (const entry of condition.terms) {
        const result = evaluateCondition(entry, evaluate);
        if (result === null)
            unknown = true;
        else if (condition.kind === 'all' && !result)
            return false;
        else if (condition.kind === 'any' && result)
            return true;
    }
    return unknown ? null : condition.kind === 'all';
}
/**
 * The days in `[from, to)` (civil day numbers, day 0 = 1970-01-01, a
 * Thursday) that are weekdays (Monday-Friday) or weekend days. Zero when `to`
 * is not after `from`. Exact, constant time.
 */
export function countDays(from, to, days) {
    if (to <= from)
        return 0;
    const total = to - from;
    const weeks = Math.floor(total / 7);
    let weekend = weeks * 2;
    // ISO weekday of day 0 (Thursday) is 4; Saturday 6, Sunday 7.
    for (let day = from + weeks * 7; day < to; day += 1) {
        const iso = ((((day + 3) % 7) + 7) % 7) + 1;
        if (iso >= 6)
            weekend += 1;
    }
    return days === 'weekendDays' ? weekend : total - weekend;
}
// ---------------------------------------------------------------------------
// Owner-facing type rules
// ---------------------------------------------------------------------------
const sameMeasure = (left, right) => left.currency === right.currency && left.unit === right.unit;
/**
 * The type of the smaller or larger of two numbers, of a conditional's two
 * branches, or why it has none: both sides read the same currency (through
 * the same field) and the same unit.
 */
export function unifiedType(left, right, what) {
    if (!sameMeasure(left, right))
        return what === 'conditional'
            ? 'Both results of an if/else have the same currency (read through the same field) and the same unit.'
            : 'The smaller or larger of two values compares amounts of the same currency and quantities of the same unit.';
    const scale = Math.max(left.scale, right.scale);
    const whole = Math.max(left.precision - left.scale, right.precision - right.scale);
    if (whole + scale > 76 || scale > 36)
        return 'The exact intermediate result is larger than 76 digits or scale 36.';
    return {
        precision: Math.max(whole + scale, 1),
        scale,
        currency: left.currency,
        unit: left.unit,
    };
}
/** Why a comparison of these two operands has no meaning, or null. */
export function comparisonRefusal(left, right) {
    return sameMeasure(left, right)
        ? null
        : 'A condition compares amounts of the same currency and quantities of the same unit.';
}
/** The type of an explicit rounding: its operand's measure at `scale`. */
export function roundedType(operand, scale) {
    const whole = operand.precision - operand.scale + 1;
    if (whole + scale > 76)
        return 'The exact intermediate result is larger than 76 digits or scale 36.';
    return {
        precision: Math.max(whole + scale, 1),
        scale,
        currency: operand.currency,
        unit: operand.unit,
    };
}
/** A day count is a whole number of at most nine digits. */
export const DAY_COUNT_TYPE = Object.freeze({
    precision: 9,
    scale: 0,
    currency: null,
    unit: null,
});
