/**
 * SMART-LIST-1: the ONE language of conditions. Which rows a list holds, which
 * lines a report sums, when a button or a part of a record is there, which rows
 * can be ticked, which rows of a file are taken: each of them asks a condition.
 *
 * It is the validation language (`formula-validation.ts`), widened. That one
 * was chosen because it already has what a condition needs and the others lack:
 * all, any and not; the three-valued answer for a value that is not there;
 * amounts that carry their currency; a field of a linked record; one evaluator;
 * and the assistant already writes it. Two operands are new:
 *
 * - `today`: the first day of the company's day, week or month, moved by whole
 *   days, weeks or months. "More than 30 days ago" is a date before today less
 *   30 days; "this month" is from the month's first day to before the next one's.
 * - `engine`: a value an engine declares in `engine-sources.ts`: a figure of the
 *   record, or a column of the source the rows come from.
 *
 * Whoever asks a condition says what it can be asked of (`ConditionValue`), and
 * answers it here (`conditionTruth`) or in its own statement
 * (`packages/postgres-provider/src/condition-sql.ts`). Both give one answer.
 *
 * Meaning, the same everywhere: a comparison with a value that is not there, or
 * with an amount in another currency, is neither true nor false, and what is not
 * true is not kept. Only "is filled in" is asked of a missing value. A moment
 * beside a day stands for the day it falls on in the record's own company, and a
 * week begins on Monday.
 */
import { z } from 'zod';
import { inspectValidation, VALIDATION_NODE_VERSION, } from './formula-validation.js';
import { validationLeaves, } from './formula-validation-schema.js';
/** How deep it nests, and how many terms stand beside each other. */
export const CONDITION_DEPTH = 3;
export const CONDITION_TERMS = 8;
/** Ten years: beyond it a number of days is a typing mistake. */
export const MAXIMUM_DAYS_MOVED = 3_660;
export function conditionSchema(scalars) {
    const schemaVersion = z.literal(VALIDATION_NODE_VERSION);
    const { required, comparison } = validationLeaves(scalars, [
        z.strictObject({
            kind: z.literal('today'),
            schemaVersion,
            of: z.enum(['day', 'week', 'month']),
            add: z.int().min(-MAXIMUM_DAYS_MOVED).max(MAXIMUM_DAYS_MOVED),
        }),
        z.strictObject({
            kind: z.literal('engine'),
            schemaVersion,
            valueId: scalars.canonicalId,
        }),
    ]);
    const at = (depth) => {
        if (depth === CONDITION_DEPTH)
            return z.discriminatedUnion('kind', [required, comparison]);
        const child = at(depth + 1);
        const terms = z.array(child).min(1).max(CONDITION_TERMS);
        return z.discriminatedUnion('kind', [
            required,
            comparison,
            z.strictObject({ kind: z.literal('not'), schemaVersion, term: child }),
            z.strictObject({ kind: z.literal('all'), schemaVersion, terms }),
            z.strictObject({ kind: z.literal('any'), schemaVersion, terms }),
        ]);
    };
    return at(1);
}
/** One spelling of what an operand reads: how a value is looked up. */
export function operandKey(operand) {
    switch (operand.kind) {
        case 'field':
            return operand.select === 'value'
                ? operand.fieldId
                : `${operand.fieldId} ${operand.select}`;
        case 'path':
            return [...operand.relationIds, operand.fieldId].join(' ');
        case 'link':
            return operand.relationId;
        case 'engine':
            return operand.valueId;
        default:
            return '';
    }
}
/** Every operand of a condition that reads the row, in order. */
export function conditionReads(condition) {
    const operands = (one) => {
        switch (one.kind) {
            case 'required':
                return [one.operand];
            case 'comparison':
                return [one.left, one.right];
            case 'not':
                return operands(one.term);
            default:
                return one.terms.flatMap(operands);
        }
    };
    return operands(condition).filter((one) => one.kind !== 'literal' && one.kind !== 'today');
}
const some = (condition, test) => {
    switch (condition.kind) {
        case 'required':
            return test(condition.operand);
        case 'comparison':
            return test(condition.left) || test(condition.right);
        case 'not':
            return some(condition.term, test);
        default:
            return condition.terms.some((term) => some(term, test));
    }
};
/** Whether it needs to know which day it is for the company. */
export const asksToday = (condition) => some(condition, ({ kind }) => kind === 'today');
export const boundConditionSchema = (scalars) => z.strictObject({
    where: conditionSchema(scalars),
    currencies: z
        .array(z.strictObject({
        of: z.string().min(1).max(600),
        by: scalars.canonicalId,
    }))
        .min(1)
        .max(24)
        .optional(),
    links: z
        .array(z.strictObject({
        relationId: scalars.canonicalId,
        queryId: scalars.canonicalId,
    }))
        .min(1)
        .max(8)
        .optional(),
});
/** The condition with what it rests on; the same for the same condition. */
export function bindCondition(where, values) {
    const known = new Map(values.map((one) => [operandKey(one.operand), one]));
    const currencies = new Map();
    const links = new Map();
    for (const operand of conditionReads(where)) {
        const key = operandKey(operand);
        const value = known.get(key);
        if (value?.currency?.kind === 'stored')
            currencies.set(key, value.currency.by);
        if (operand.kind === 'path' && value?.readBy)
            links.set(operand.relationIds[0], value.readBy);
    }
    const sorted = (map) => [...map].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return {
        where,
        ...(currencies.size && {
            currencies: sorted(currencies).map(([of, by]) => ({ of, by })),
        }),
        ...(links.size && {
            links: sorted(links).map(([relationId, queryId]) => ({
                relationId,
                queryId,
            })),
        }),
    };
}
/** The canonical shapes, kept local as in `engine-sources.ts`. */
const REQUEST = {
    canonicalId: z
        .string()
        .max(240)
        .regex(/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u),
    currencyCode: z.string().regex(/^[A-Z]{3}$/u),
    date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/u)
        .refine((day) => {
        const at = new Date(`${day}T00:00:00Z`);
        return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(day);
    }),
    decimal: z
        .string()
        .max(40)
        .regex(/^(?:0|-?(?:[1-9]\d*(?:\.\d*[1-9])?|0\.\d*[1-9]))$/u),
    integer: z
        .string()
        .max(40)
        .regex(/^(?:0|-?[1-9]\d*)$/u),
};
/** The same shapes, for a design kept apart from `schemas.ts`. */
export const PLAIN_CONDITION_SCALARS = REQUEST;
/** A condition where no canonical schema is at hand: in a request, or in a
 * member that the canonical schemas themselves are made of. */
export const PlainBoundConditionSchema = boundConditionSchema(REQUEST);
/** The condition a request carries, or null when it is no such thing. */
export function parseBoundCondition(value) {
    const parsed = PlainBoundConditionSchema.safeParse(value);
    return parsed.success ? parsed.data : null;
}
const DAY = 86_400_000;
const numberOf = (day) => Date.parse(`${day}T00:00:00Z`) / DAY;
const dayOf = (n) => new Date(n * DAY).toISOString().slice(0, 10);
/** The day an operand names when it is `today` for the company. */
export function dayMeant({ of, add }, today) {
    if (of === 'month') {
        const [year, month] = today.split('-').map(Number);
        return new Date(Date.UTC(year, month - 1 + add, 1))
            .toISOString()
            .slice(0, 10);
    }
    const day = numberOf(today);
    // 1 January 1970 was a Thursday.
    const monday = day - ((((day + 3) % 7) + 7) % 7);
    return of === 'week' ? dayOf(monday + 7 * add) : dayOf(day + add);
}
/**
 * The answer for one row that is at hand (a row of a file, a record on its
 * page). `read` gives a value by its operand: a moment beside a day as that day.
 */
export function conditionTruth(condition, read, today) {
    const value = (operand) => {
        const scalar = operand.kind === 'today'
            ? today === null
                ? null
                : { kind: 'date', value: dayMeant(operand, today) }
            : read(operand);
        return scalar === null
            ? { status: 'absent' }
            : { status: 'present', scalar };
    };
    const walk = (one) => {
        if (one.kind === 'not') {
            const inner = walk(one.term);
            if (inner === 'unknown')
                return inner;
            return inner === 'true' ? 'false' : 'true';
        }
        if (one.kind === 'all' || one.kind === 'any') {
            const found = one.terms.map(walk);
            const decisive = one.kind === 'all' ? 'false' : 'true';
            if (found.includes(decisive))
                return decisive;
            if (found.includes('unknown'))
                return 'unknown';
            return one.kind === 'all' ? 'true' : 'false';
        }
        // One leaf at a time: two amounts in two currencies are not compared, and
        // that says nothing of the other terms.
        const answer = inspectValidation(one, value);
        return answer.status === 'evaluated' ? answer.value : 'unknown';
    };
    return walk(condition);
}
const numeric = (kind) => kind === 'number' || kind === 'money';
const dated = (kind) => kind === 'day' || kind === 'moment';
const listed = (names, joint) => names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} ${joint} ${names.at(-1)}`;
/**
 * Why a condition cannot be asked here, in the owner's words; null when it can.
 * Customize, the canonical check and every other asker use this one.
 */
export function conditionProblem(condition, values, at) {
    const known = new Map(values.map((one) => [operandKey(one.operand), one]));
    const missing = `${at.rowLabel} has nothing by that name to go by.`;
    const comparison = ({ left, right, operator, }) => {
        if (left.kind === 'literal' || left.kind === 'today')
            return 'Name first what is compared, then what it is compared with.';
        const value = known.get(operandKey(left));
        if (!value)
            return missing;
        const { label, kind, currency, options } = value;
        const same = operator === 'equal' || operator === 'notEqual';
        if (kind === 'link')
            return `Of ${label} it can only be asked whether it is filled in.`;
        if (right.kind === 'today') {
            if (!dated(kind))
                return `${label} is not a date. Do not compare it with a day.`;
            return at.ofCompany
                ? null
                : `${at.rowLabel} belongs to every company, and each has its own day. Compare ${label} with a fixed day.`;
        }
        if (right.kind !== 'literal') {
            const other = known.get(operandKey(right));
            if (!other)
                return missing;
            const alike = kind === other.kind &&
                (kind !== 'money' ||
                    JSON.stringify(currency) === JSON.stringify(other.currency));
            return alike && (same || dated(kind) || numeric(kind))
                ? null
                : `${label} and ${other.label} cannot be compared with each other.`;
        }
        const { scalar } = right;
        if (dated(kind))
            return scalar.kind === 'date'
                ? null
                : `${label} is a date. Compare it with a day.`;
        if (numeric(kind)) {
            if (scalar.kind !== 'decimal')
                return `${label} is a number. Compare it with a number.`;
            if (kind === 'number')
                return scalar.currency === null
                    ? null
                    : `${label} is not an amount, so it has no currency.`;
            if (scalar.currency === null)
                return `Say in which currency ${label} is compared.`;
            const codes = currency?.kind === 'fixed' ? [currency.code] : (currency?.codes ?? []);
            return codes.length === 0 || codes.includes(scalar.currency)
                ? null
                : `${label} is not kept in ${scalar.currency}. Choose ${listed(codes, 'or')}.`;
        }
        if (!same)
            return `${label} has no order. Ask whether it is one or another.`;
        if (kind === 'yesNo')
            return scalar.kind === 'boolean' ? null : `${label} is yes or no.`;
        if (scalar.kind !== 'text')
            return `${label} is not a number or a date.`;
        return kind !== 'choice' ||
            options?.some(({ optionId }) => optionId === scalar.value)
            ? null
            : `${label} has no such choice. Choose one of: ${listed((options ?? []).map((one) => one.label), 'or')}.`;
    };
    const walk = (one) => {
        switch (one.kind) {
            case 'required':
                return one.operand.kind !== 'literal' &&
                    one.operand.kind !== 'today' &&
                    known.has(operandKey(one.operand))
                    ? null
                    : missing;
            case 'comparison':
                return comparison(one);
            case 'not':
                return walk(one.term);
            default: {
                const said = one.terms.map((term) => JSON.stringify(term));
                return new Set(said).size === said.length
                    ? one.terms.reduce((found, term) => found ?? walk(term), null)
                    : 'The same condition stands there twice. Give each once.';
            }
        }
    };
    return walk(condition);
}
const units = (n, unit) => `${String(n)} ${unit}${n === 1 ? '' : 's'}`;
/** A day of `today`, as a person says it. */
function dayWords({ of, add }) {
    if (of === 'day')
        return add === 0
            ? 'today'
            : add < 0
                ? `${units(-add, 'day')} ago`
                : `${units(add, 'day')} from today`;
    const which = add === 0
        ? `this ${of}`
        : add === 1
            ? `next ${of}`
            : add === -1
                ? `last ${of}`
                : add < 0
                    ? `the ${of} ${units(-add, of)} ago`
                    : `the ${of} ${units(add, of)} from now`;
    return `the first day of ${which}`;
}
const DATED = {
    equal: 'is',
    notEqual: 'is not',
    lessThan: 'is before',
    lessThanOrEqual: 'is on or before',
    greaterThan: 'is after',
    greaterThanOrEqual: 'is on or after',
};
const COUNTED = {
    equal: 'is',
    notEqual: 'is not',
    lessThan: 'is less than',
    lessThanOrEqual: 'is at most',
    greaterThan: 'is more than',
    greaterThanOrEqual: 'is at least',
};
/**
 * A condition in words without a full stop: "Due is before today and Left is
 * more than CAD 0". One text for the form, the list and whoever approves.
 */
export function conditionWords(condition, values) {
    const known = new Map(values.map((one) => [operandKey(one.operand), one]));
    const label = (operand) => known.get(operandKey(operand))?.label ?? 'a value';
    const said = (operand, beside) => {
        if (operand.kind === 'today')
            return dayWords(operand);
        if (operand.kind !== 'literal')
            return label(operand);
        const { scalar } = operand;
        if (scalar.kind === 'boolean')
            return scalar.value ? 'yes' : 'no';
        if (scalar.kind === 'decimal' && scalar.currency !== null)
            return `${scalar.currency} ${scalar.value}`;
        return ((beside &&
            known
                .get(operandKey(beside))
                ?.options?.find(({ optionId }) => optionId === scalar.value)
                ?.label) ??
            scalar.value);
    };
    const comparison = (one) => {
        const { left, right, operator } = one;
        const kind = known.get(operandKey(left))?.kind;
        // "More than 30 days ago", not "before 30 days ago".
        if (right.kind === 'today' && right.of === 'day' && right.add !== 0) {
            if (operator === 'lessThan' && right.add < 0)
                return `${label(left)} is more than ${units(-right.add, 'day')} ago`;
            if (operator === 'greaterThan' && right.add > 0)
                return `${label(left)} is more than ${units(right.add, 'day')} from today`;
        }
        return `${label(left)} ${(kind && dated(kind) ? DATED : COUNTED)[operator]} ${said(right, left)}`;
    };
    /** "is this week", "is today or within the last 30 days", "is from 1 to 5". */
    const between = (terms) => {
        const [low, high] = terms;
        if (terms.length !== 2 ||
            low?.kind !== 'comparison' ||
            high?.kind !== 'comparison' ||
            low.operator !== 'greaterThanOrEqual' ||
            operandKey(low.left) !== operandKey(high.left))
            return null;
        const [from, to] = [low.right, high.right];
        if (from.kind === 'today' && to.kind === 'today') {
            if (high.operator === 'lessThan' &&
                from.of === to.of &&
                from.of !== 'day' &&
                from.add === 0 &&
                to.add === 1)
                return `${label(low.left)} is this ${from.of}`;
            if (high.operator === 'lessThanOrEqual' &&
                from.of === 'day' &&
                to.of === 'day') {
                if (to.add === 0 && from.add < 0)
                    return `${label(low.left)} is today or within the last ${units(-from.add, 'day')}`;
                if (from.add === 0 && to.add > 0)
                    return `${label(low.left)} is today or within the next ${units(to.add, 'day')}`;
            }
        }
        return high.operator === 'lessThanOrEqual'
            ? `${label(low.left)} is from ${said(from, low.left)} to ${said(to, low.left)}`
            : null;
    };
    /** "Stage is Open, Waiting or Done". */
    const oneOf = (terms) => {
        const first = terms[0];
        const same = first?.kind === 'comparison' &&
            terms.every((term) => term.kind === 'comparison' &&
                term.operator === 'equal' &&
                term.right.kind === 'literal' &&
                operandKey(term.left) === operandKey(first.left));
        return same
            ? `${label(first.left)} is ${listed(terms.map((term) => term.kind === 'comparison' ? said(term.right, term.left) : ''), 'or')}`
            : null;
    };
    const walk = (one, inside) => {
        switch (one.kind) {
            case 'required':
                return `${label(one.operand)} is filled in`;
            case 'comparison':
                return comparison(one);
            case 'not':
                return one.term.kind === 'required'
                    ? `${label(one.term.operand)} is empty`
                    : `it is not so that ${walk(one.term, true)}`;
            default: {
                const short = one.kind === 'all' ? between(one.terms) : oneOf(one.terms);
                if (short !== null)
                    return short;
                const text = one.terms
                    .map((term) => walk(term, one.terms.length > 1))
                    .join(one.kind === 'all' ? ' and ' : ' or ');
                return inside && one.terms.length > 1 ? `(${text})` : text;
            }
        }
    };
    return walk(condition, false);
}
