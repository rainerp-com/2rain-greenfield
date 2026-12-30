import { z } from 'zod';
import { startingValueSchemas } from './starting-value-schema.js';
export const DERIVED_ARITHMETIC = [
    'add',
    'subtract',
    'multiply',
    'divide',
];
/** The finest scale a quotient may declare. */
export const MAXIMUM_QUOTIENT_SCALE = 18;
export const QUOTIENT_ROUNDINGS = ['halfAwayFromZero'];
export const CALCULATION_ROUNDINGS = [
    'halfEven',
    'halfAwayFromZero',
    'ceiling',
    'floor',
];
/** The finest places an explicit rounding may declare. */
export const MAXIMUM_ROUND_SCALE = 18;
export const CONDITION_COMPARISONS = [
    'equal',
    'notEqual',
    'lessThan',
    'lessThanOrEqual',
    'greaterThan',
    'greaterThanOrEqual',
];
/** The most terms an `all` or `any` condition joins. */
export const MAXIMUM_CONDITION_TERMS = 8;
/**
 * UNIVERSAL-CALCULATIONS-1: the days from one date up to (not including)
 * another that fall on a weekday (Monday to Friday) or a weekend day
 * (Saturday, Sunday); a whole number, zero when `to` is not after `from`.
 */
export const DAY_COUNT_KINDS = ['weekdays', 'weekendDays'];
/**
 * FACTS-OF-DATES-1: the time from one date to another as whole months by the
 * calendar, then whole weeks of what is left, then the days left; one term
 * gives one of the three (`civil-calendar.ts`, the price block's own count).
 */
export const CALENDAR_COUNTS = ['months', 'weeks', 'days'];
export const DATE_MATHS_UNITS = ['days', 'hours', 'minutes'];
export const DURATION_ROUNDINGS = [
    'halfAwayFromZero',
    'ceiling',
    'floor',
];
/** The largest scale a duration may declare. */
export const MAXIMUM_DURATION_SCALE = 6;
export const AGGREGATE_OPERATORS = ['sum', 'count', 'min', 'max'];
/** TIME-TOTALS-1: an hours total keeps at most four decimal places. */
export const MAXIMUM_TIME_TOTAL_SCALE = 4;
/** G13: the largest whole-number shift a window bound may declare. */
export const MAXIMUM_WINDOW_SHIFT = 527_040;
/**
 * PRICE-LIST-ANY-1 (ADR-0094, amendment on gap b): the owner said, and the
 * approver read, that records saved before the rule keep what a person typed
 * on them. Only with it may such a rule begin or end over saved records.
 */
const keepsSaved = z.literal(true).optional();
export function rankedSourceSchemas(id) {
    /**
     * A source field chosen by the value a header field holds, such as the item
     * price in the order's currency. With none matching there is no value -- a
     * price in another currency is never offered in its place.
     */
    const sourceByHeader = z.strictObject({
        headerFieldId: id,
        cases: z
            .array(z.strictObject({
            value: z.string().min(1).max(64),
            sourceFieldId: id,
        }))
            .min(1)
            .max(8),
    });
    /**
     * A value read from the best of the ranked tables a header party is assigned
     * to, ahead of the declaration's own source -- a customer's price lists and
     * their quantity breaks (SALES-EXTRAS). The tables are the records of a List
     * that an assignment record ties to the header's party, matching header values
     * or fixed values, highest rank first; in each, the rows for the reference's
     * selection whose minimum is at or below the row's quantity (an empty quantity
     * is 1), the largest minimum winning and, among equal minimums, the lowest
     * value. The first table with such a row supplies the value -- or, with
     * `pick: 'table'`, that table's record id. With none, the declaration's own
     * source applies; a withheld read states no value. Optional v6 key (ADR-0047
     * §7).
     */
    const tieredSource = z.strictObject({
        tables: z.strictObject({
            queryId: id,
            assignment: z.strictObject({
                queryId: id,
                relationId: id,
                fieldId: id,
                headerFieldId: id,
            }),
            match: z
                .array(z.union([
                z.strictObject({
                    fieldId: id,
                    headerFieldId: id,
                }),
                z.strictObject({
                    fieldId: id,
                    value: z.string().min(1).max(180),
                }),
            ]))
                .max(3),
            rankFieldId: id,
            /** How a picked table is named: its exact get and the field it shows. */
            getQueryId: id.optional(),
            labelFieldId: id.optional(),
        }),
        rows: z.strictObject({
            queryId: id,
            relationId: id,
            referenceFieldId: id,
            minimumFieldId: id,
            quantityFieldId: id,
            valueFieldId: id,
        }),
        pick: z.literal('table').optional(),
    });
    return { sourceByHeader, tieredSource };
}
export function resolvedValueParts(id) {
    const { sourceByHeader, tieredSource } = rankedSourceSchemas(id);
    const [byHeader, byValue] = tieredSource.shape.tables.shape.match.element.options;
    const allowedValues = z
        .array(z.string().min(1).max(64))
        .min(1)
        .max(64)
        .optional();
    const storedMatch = z
        .array(z.union([byHeader.extend({ allowedValues }), byValue]))
        .max(3);
    const range = z.strictObject({ fromFieldId: id, toFieldId: id });
    const refusal = z.string().regex(/^[A-Z][A-Z0-9_]{1,79}$/u);
    const fields = {
        selectionPolicy: z
            .strictObject({
            headerDateFieldId: id,
            frozenDateFieldId: id,
            sourceRevisionFieldId: id.optional(),
            rowRange: range,
            assignmentRange: range,
            companyEntityId: id,
            restrictFallbackFieldId: id,
            overridePermissionId: id,
            maximumReductionPercent: z.int().min(0).max(100),
            refusals: z.strictObject({
                overlap: refusal,
                ambiguous: refusal,
                belowFloor: refusal,
                unresolved: refusal,
            }),
        })
            .optional(),
        fieldId: id,
        referenceFieldId: id,
        parentRelationId: id,
        sourceByHeader,
        basisFieldId: id,
        sourceRowFieldId: id,
        referenceValueFieldId: id,
        tableFieldId: id,
        actorFieldId: id,
        basis: z.strictObject({
            ranked: z.string().min(1),
            fallback: z.string().min(1),
            override: z.string().min(1),
        }),
    };
    const declared = z.strictObject({
        ...fields,
        schemaVersion: z.literal('v6'),
        entityId: id,
        referenceQueryId: id,
        tiers: tieredSource.omit({ pick: true }).extend({
            tables: tieredSource.shape.tables
                .omit({ getQueryId: true, labelFieldId: true })
                .extend({ match: storedMatch }),
        }),
    });
    const match = z.union([
        z.strictObject({ fieldId: id, value: z.string() }),
        z.strictObject({
            fieldId: id,
            headerFieldId: id,
            allowedValues,
            options: z
                .array(z.strictObject({ label: z.string(), optionId: id }))
                .optional(),
        }),
    ]);
    const compiled = z.strictObject({
        ...fields,
        referenceEntityId: id,
        tables: z.strictObject({
            entityId: id,
            rankFieldId: id,
            match: z.array(match),
            assignment: tieredSource.shape.tables.shape.assignment
                .omit({ queryId: true })
                .extend({ entityId: id }),
        }),
        rows: tieredSource.shape.rows
            .omit({ queryId: true })
            .extend({ entityId: id }),
    });
    return { declared, compiled };
}
export const compiledResolvedValuesSchema = z
    .array(z.union([
    resolvedValueParts(z.string().min(1)).compiled,
    // LOOKUP-KEEP-1: a value that starts from a linked record.
    startingValueSchemas(z.string().min(1)).compiled,
]))
    .min(1)
    .max(128);
// FAB-GAPS-2: a quotient (and only a quotient) declares its scale and
// rounding.
const arithmetic = (operand) => z
    .strictObject({
    kind: z.literal('arithmetic'),
    operator: z.enum(DERIVED_ARITHMETIC),
    left: operand,
    right: operand,
    scale: z.int().min(0).max(MAXIMUM_QUOTIENT_SCALE).optional(),
    rounding: z.enum(QUOTIENT_ROUNDINGS).optional(),
})
    .refine((value) => (value.operator === 'divide') ===
    (value.scale !== undefined && value.rounding !== undefined) &&
    (value.scale === undefined) === (value.rounding === undefined), 'A division declares its scale and rounding; no other operator does.');
// UNIVERSAL-CALCULATIONS-1: the shared calculation terms over `operand`.
const calculation = (operand) => {
    const condition = z.lazy(() => z.discriminatedUnion('kind', [
        z.strictObject({
            kind: z.literal('compare'),
            operator: z.enum(CONDITION_COMPARISONS),
            left: operand,
            right: operand,
        }),
        z.strictObject({
            kind: z.enum(['all', 'any']),
            terms: z.array(condition).min(2).max(MAXIMUM_CONDITION_TERMS),
        }),
    ]));
    return [
        z.strictObject({
            kind: z.enum(['least', 'greatest']),
            left: operand,
            right: operand,
        }),
        z.strictObject({
            kind: z.literal('round'),
            operand,
            scale: z.int().min(0).max(MAXIMUM_ROUND_SCALE),
            rounding: z.enum(CALCULATION_ROUNDINGS),
        }),
        z.strictObject({
            kind: z.literal('conditional'),
            when: condition,
            then: operand,
            else: operand,
        }),
    ];
};
// X12's number-only term: what a derived total reads, and (RATED-SOURCES-1)
// what a collected record's calculated price reads. One schema for both.
export function numberTermSchema(canonicalId, decimal) {
    const numberTerm = z.lazy(() => z.union([
        z.discriminatedUnion('kind', [
            z.strictObject({ kind: z.literal('field'), fieldId: canonicalId }),
            z.strictObject({ kind: z.literal('decimalLiteral'), value: decimal }),
            arithmetic(numberTerm),
        ]),
        ...calculation(numberTerm),
    ]));
    return numberTerm;
}
export function collectPriceTermSchema(canonicalId, decimal) {
    const priceTerm = z.lazy(() => z.union([
        z.discriminatedUnion('kind', [
            z.strictObject({ kind: z.literal('field'), fieldId: canonicalId }),
            z.strictObject({ kind: z.literal('decimalLiteral'), value: decimal }),
            arithmetic(priceTerm),
            z.strictObject({
                kind: z.literal('path'),
                relationIds: z.tuple([canonicalId]),
                fieldId: canonicalId,
            }),
        ]),
        ...calculation(priceTerm),
    ]));
    return priceTerm;
}
export function lineTotalsSchemas(canonicalId, label, decimal, predicate) {
    // G13: one end of a window over a child date or date-time.
    const windowBound = z.strictObject({
        fieldId: canonicalId,
        shift: z
            .strictObject({
            unit: z.enum(DATE_MATHS_UNITS),
            amount: z.int().min(-MAXIMUM_WINDOW_SHIFT).max(MAXIMUM_WINDOW_SHIFT),
        })
            .optional(),
        inclusive: z.boolean(),
    });
    const window = z
        .strictObject({
        fieldId: canonicalId,
        from: windowBound.optional(),
        to: windowBound.optional(),
    })
        .refine((value) => value.from !== undefined || value.to !== undefined);
    // X12's number-only term: a derived total reads numbers only.
    const numberTerm = numberTermSchema(canonicalId, decimal);
    // X7: a stored derived value's term also reads and moves dates.
    const term = z.lazy(() => z.union([
        ...calculation(term),
        z.strictObject({
            kind: z.literal('dayCount'),
            days: z.enum(DAY_COUNT_KINDS),
            from: term,
            to: term,
        }),
        z.strictObject({
            kind: z.literal('calendarCount'),
            count: z.enum(CALENDAR_COUNTS),
            from: term,
            to: term,
        }),
        z.discriminatedUnion('kind', [
            z.strictObject({ kind: z.literal('field'), fieldId: canonicalId }),
            z.strictObject({ kind: z.literal('decimalLiteral'), value: decimal }),
            arithmetic(term),
            z.strictObject({
                kind: z.literal('duration'),
                unit: z.enum(DATE_MATHS_UNITS),
                from: term,
                to: term,
                scale: z.int().min(0).max(MAXIMUM_DURATION_SCALE),
                rounding: z.enum(DURATION_ROUNDINGS),
            }),
            z.strictObject({
                kind: z.literal('shift'),
                unit: z.enum(DATE_MATHS_UNITS),
                from: term,
                amount: term,
            }),
            z.strictObject({
                kind: z.literal('path'),
                relationIds: z.tuple([canonicalId]),
                fieldId: canonicalId,
            }),
        ]),
    ]));
    const derivedDecimal = z.strictObject({
        schemaVersion: z.literal('v6'),
        fieldId: canonicalId,
        entityId: canonicalId,
        expression: term,
        rounding: z.enum(['halfAwayFromZero', 'halfEven']),
        keepsSaved,
        absentAs: z
            .array(z.strictObject({ fieldId: canonicalId, value: decimal }))
            .min(1)
            .max(16)
            .optional(),
        pricing: z
            .strictObject({
            noChargeFieldId: canonicalId.optional(),
            percentOffFieldId: canonicalId.optional(),
            amountOffFieldId: canonicalId.optional(),
        })
            .optional(),
    });
    const rollup = z.strictObject({
        schemaVersion: z.literal('v6'),
        fieldId: canonicalId,
        entityId: canonicalId,
        label,
        relationId: canonicalId.optional(),
        source: z
            .union([
            z.strictObject({ kind: z.literal('timeEntries') }),
            z.strictObject({ kind: z.literal('made'), entityId: canonicalId }),
            z.strictObject({
                kind: z.literal('booking'),
                slotId: canonicalId,
                count: z.enum(CALENDAR_COUNTS),
            }),
        ])
            .optional(),
        scale: z.int().min(0).max(MAXIMUM_TIME_TOTAL_SCALE).optional(),
        operator: z.enum(AGGREGATE_OPERATORS),
        aggregandFieldId: canonicalId.optional(),
        maximumLines: z.int().min(1).max(100_000),
        materialize: z.enum(['onRead', 'stored']),
        filter: predicate.optional(),
        window: window.optional(),
    });
    const derivedTotal = z.strictObject({
        schemaVersion: z.literal('v6'),
        fieldId: canonicalId,
        entityId: canonicalId,
        label,
        expression: numberTerm,
        rounding: z.literal('halfAwayFromZero'),
        precision: z.int().min(1).max(38),
        scale: z.int().min(0).max(36),
        absentAs: z
            .array(z.strictObject({ fieldId: canonicalId, value: decimal }))
            .min(1)
            .max(16)
            .optional(),
    });
    const createOnly = z.strictObject({
        schemaVersion: z.literal('v6'),
        fieldId: canonicalId,
        entityId: canonicalId,
        keepsSaved,
    });
    return {
        resolvedValues: z
            .array(z.union([
            resolvedValueParts(canonicalId).declared,
            startingValueSchemas(canonicalId).declared,
        ]))
            .min(1)
            .max(128)
            .optional(),
        derivedDecimals: z.array(derivedDecimal).min(1).max(128).optional(),
        rollups: z.array(rollup).min(1).max(64).optional(),
        derivedTotals: z.array(derivedTotal).min(1).max(64).optional(),
        createOnlyFields: z.array(createOnly).min(1).max(256).optional(),
    };
}
