import { BUSINESS_DATE_FIELD_ID, } from '../../canonical-model/src/formula-validation-bindings.js';
import { adjacentCalendarDates, } from '../../canonical-model/src/formula-validation.js';
const MAXIMUM_SYNTHESIZED_ROWS = 512;
/** SMALL-GAPS-271: the rows tried when the first ones prove nothing. */
export const MAXIMUM_WIDER_ROWS = 4096;
const DATE_TIME_WITNESS = '2026-01-01T12:34';
function collectBounds(predicate, businessDate, bounds) {
    switch (predicate.kind) {
        case 'not':
            collectBounds(predicate.term, businessDate, bounds);
            return;
        case 'all':
        case 'any':
            for (const term of predicate.terms)
                collectBounds(term, businessDate, bounds);
            return;
        case 'comparison': {
            const { left, right } = predicate;
            if (left.kind !== 'field')
                return;
            // X7: two fields compared with each other. A date-time compared with
            // another gets witnesses a day apart on both sides (the marker's
            // value is unused; a non-date-time field ignores it).
            if (right.kind === 'field' && right.fieldId !== BUSINESS_DATE_FIELD_ID) {
                for (const fieldId of [left.fieldId, right.fieldId]) {
                    const fieldBounds = bounds.get(fieldId) ?? [];
                    fieldBounds.push({
                        select: 'value',
                        value: { kind: 'dateTime', value: DATE_TIME_WITNESS },
                    });
                    bounds.set(fieldId, fieldBounds);
                }
                return;
            }
            const value = right.kind === 'literal'
                ? right.scalar
                : right.kind === 'field' && right.fieldId === BUSINESS_DATE_FIELD_ID
                    ? { kind: 'date', value: businessDate }
                    : null;
            if (!value)
                return;
            const fieldBounds = bounds.get(left.fieldId) ?? [];
            fieldBounds.push({ select: left.select, value });
            bounds.set(left.fieldId, fieldBounds);
            return;
        }
        case 'required':
            return;
    }
}
function coefficientAtScale(value, scale) {
    const negative = value.startsWith('-');
    const [whole = '0', fraction = ''] = (negative ? value.slice(1) : value).split('.');
    const digits = whole + fraction.slice(0, scale).padEnd(scale, '0');
    return (negative ? -1n : 1n) * BigInt(digits);
}
function coefficientText(value, scale) {
    const negative = value < 0n;
    const digits = String(negative ? -value : value).padStart(scale + 1, '0');
    if (scale === 0)
        return (negative ? '-' : '') + digits;
    const fraction = digits.slice(-scale).replace(/0+$/u, '');
    return ((negative ? '-' : '') +
        digits.slice(0, -scale) +
        (fraction ? '.' + fraction : ''));
}
const NO_ALLOWED_TEXTS = new Map();
function syntheticScalars(field, type, bounds, businessDate, allowedTexts = NO_ALLOWED_TEXTS) {
    switch (type.kind) {
        case 'address':
            return [{ kind: 'text', value: '1 Main Street' }];
        case 'dateTime':
            // Written as typed entry by the verifier (ADR-0087). X7: compared with
            // another date-time, it takes a day either side as well. Two zones
            // differ by under a day, so civil order is instant order whichever
            // zone each field resolves in.
            return bounds.some(({ value }) => value.kind === 'dateTime')
                ? ['2026-01-01T12:34', '2025-12-31T12:34', '2026-01-02T12:34'].map((value) => ({ kind: 'dateTime', value }))
                : [{ kind: 'text', value: DATE_TIME_WITNESS }];
        case 'boolean':
            return [true, false].map((value) => ({ kind: 'boolean', value }));
        case 'date': {
            const dates = [businessDate];
            for (const { value } of bounds)
                if (value.kind === 'date')
                    dates.push(value.value);
            return [...new Set(dates.flatMap(adjacentCalendarDates))].map((value) => ({
                kind: 'date',
                value,
            }));
        }
        case 'integer': {
            const centers = [65531n, -65531n, 0n, 1n];
            for (const { value } of bounds) {
                if (value.kind === 'integer' && value.value.length <= 40)
                    centers.push(BigInt(value.value));
            }
            const minimum = -(1n << 63n);
            const maximum = (1n << 63n) - 1n;
            return [
                ...new Set(centers.flatMap((value) => [value, value - 1n, value + 1n])),
            ]
                .filter((value) => value >= minimum && value <= maximum)
                .map((value) => ({ kind: 'integer', value: String(value) }));
        }
        case 'decimal': {
            const centers = [0n, 10n ** BigInt(type.scale)];
            for (const { value } of bounds) {
                if (value.kind === 'decimal')
                    centers.push(coefficientAtScale(value.value, type.scale));
            }
            const maximum = 10n ** BigInt(type.precision) - 1n;
            return [
                ...new Set(centers.flatMap((value) => [value + 1n, value - 1n, value])),
            ]
                .filter((value) => value >= -maximum && value <= maximum)
                .map((value) => ({
                ...type,
                value: coefficientText(value, type.scale),
            }));
        }
        case 'text': {
            // FACTS-OF-DATES-1: a choice takes its options, a linked record's stage
            // the one it is made in.
            if (field.fieldType.kind === 'enumFieldType')
                return (allowedTexts.get(field.fieldId) ?? []).map((value) => ({
                    kind: 'text',
                    value,
                }));
            if (field.fieldType.kind !== 'textFieldType')
                return [];
            // A field with declared allowed values is only ever written with one
            // of them, so its witnesses are drawn from that list alone.
            const allowed = allowedTexts.get(field.fieldId);
            if (allowed)
                return allowed.map((value) => ({ kind: 'text', value }));
            const limit = field.fieldType.maximumLength;
            const candidates = ['◇', 'A', '', 'B'];
            for (const { select, value } of bounds) {
                if (value.kind === 'text' && select === 'value')
                    candidates.push(value.value);
                if (value.kind === 'integer' && select === 'textLength') {
                    const length = Number(value.value);
                    if (!Number.isSafeInteger(length))
                        continue;
                    for (const size of [length, length - 1, length + 1]) {
                        if (size >= 0 && size <= limit)
                            candidates.push('A'.repeat(size));
                    }
                }
            }
            return [...new Set(candidates)]
                .filter((value) => value.length <= limit)
                .map((value) => ({ kind: 'text', value }));
        }
    }
}
/** Every field the rules read, with the values they compare it with. */
function watchedBounds(bindings, businessDate) {
    const bounds = new Map();
    const watchedFields = new Map();
    for (const binding of bindings) {
        collectBounds(binding.rule.predicate, businessDate, bounds);
        for (const [id, type] of Object.entries(binding.watchedFields))
            watchedFields.set(id, type);
    }
    return { bounds, watchedFields };
}
/** Enumerate typed fixture values near the admitted literal and contextual bounds. */
export function synthesizeLiteralRows(bindings, fields, businessDate, allowedTexts = NO_ALLOWED_TEXTS) {
    const { watchedFields, bounds } = watchedBounds(bindings, businessDate);
    return synthesizeRows(watchedFields, fields, bounds, businessDate, allowedTexts);
}
/**
 * SMALL-GAPS-271: the first rows multiply every value of every field and stop
 * at a limit, so with many fields the first ones never change: "at least one
 * of these" over four texts never finds the record that has none of them.
 * These rows are used only when the first prove nothing, so a design that
 * compiled before keeps its examples and its bytes. They start from records
 * whose fields all hold their last value (empty, where a field may be), their
 * first, their second, and so on, and change one field, then two.
 */
export function synthesizeWiderRows(bindings, fields, businessDate, allowedTexts = NO_ALLOWED_TEXTS, maximum = MAXIMUM_WIDER_ROWS) {
    const { watchedFields, bounds } = watchedBounds(bindings, businessDate);
    // A write never stores a blank text: an empty field is `null`.
    const options = optionsOf(watchedFields, fields, bounds, businessDate, allowedTexts)?.map(({ fieldId, values }) => ({
        fieldId,
        values: values.filter((v) => v?.kind !== 'text' || v.value !== ''),
    }));
    if (!options?.length || options.some(({ values }) => !values.length))
        return [];
    const deepest = Math.max(...options.map(({ values }) => values.length));
    const bases = [-1, ...Array.from({ length: deepest }, (_, at) => at)].map((at) => Object.fromEntries(options.map(({ fieldId, values }) => [
        fieldId,
        values.at(Math.min(at, values.length - 1)),
    ])));
    const rows = [...bases];
    const changes = options.flatMap(({ fieldId, values }) => values.map((value) => ({ fieldId, value })));
    for (const base of bases)
        for (const { fieldId, value } of changes)
            rows.push({ ...base, [fieldId]: value });
    for (const base of bases)
        for (const [at, first] of changes.entries())
            for (const second of changes.slice(at + 1)) {
                if (first.fieldId === second.fieldId)
                    continue;
                if (rows.length >= maximum)
                    return rows;
                rows.push({
                    ...base,
                    [first.fieldId]: first.value,
                    [second.fieldId]: second.value,
                });
            }
    return rows;
}
export function synthesizeRelatedRows(bindings, fields, businessDate, allowedTexts = NO_ALLOWED_TEXTS) {
    const related = new Map();
    for (const { paths } of bindings) {
        for (const path of paths ?? []) {
            const watched = related.get(path.relationId) ?? new Map();
            watched.set(path.fieldId, path.fieldType);
            related.set(path.relationId, watched);
        }
    }
    // FACTS-OF-DATES-1: a link asked for itself is tried empty and filled in.
    const links = new Set(bindings.flatMap(({ linkRelationIds }) => linkRelationIds ?? []));
    if (!related.size && !links.size)
        return [];
    let rows = [{}];
    for (const relationId of [...new Set([...related.keys(), ...links])].sort()) {
        const read = related.get(relationId);
        const filled = read
            ? synthesizeRows(read, fields, new Map(), businessDate, allowedTexts)
            : [{}];
        const candidates = links.has(relationId) ? [null, ...filled] : filled;
        const expanded = [];
        for (const row of rows) {
            for (const values of candidates) {
                expanded.push({ ...row, [relationId]: values });
                if (expanded.length === MAXIMUM_SYNTHESIZED_ROWS)
                    break;
            }
            if (expanded.length === MAXIMUM_SYNTHESIZED_ROWS)
                break;
        }
        rows = expanded;
    }
    return rows;
}
/** The values to try for each field, `null` last where it may be empty. */
function optionsOf(watchedFields, fields, bounds, businessDate, allowedTexts) {
    const fieldById = new Map(fields.map((field) => [field.fieldId, field]));
    const options = [];
    for (const fieldId of [...watchedFields.keys()].sort()) {
        const field = fieldById.get(fieldId);
        const type = watchedFields.get(fieldId);
        if (!field || !type)
            return null;
        const scalars = syntheticScalars(field, type, bounds.get(fieldId) ?? [], businessDate, allowedTexts);
        options.push({
            fieldId,
            values: field.presence === 'optional' ? [...scalars, null] : scalars,
        });
    }
    return options;
}
function synthesizeRows(watchedFields, fields, bounds, businessDate, allowedTexts) {
    const options = optionsOf(watchedFields, fields, bounds, businessDate, allowedTexts);
    if (!options)
        return [];
    let rows = [{}];
    for (const { fieldId, values } of options) {
        const expanded = [];
        for (const row of rows) {
            for (const value of values) {
                expanded.push({ ...row, [fieldId]: value });
                if (expanded.length === MAXIMUM_SYNTHESIZED_ROWS)
                    break;
            }
            if (expanded.length === MAXIMUM_SYNTHESIZED_ROWS)
                break;
        }
        rows = expanded;
    }
    return rows;
}
