import { z } from 'zod';
import { resolvedValueParts } from './line-totals-schema.js';
import { active, rows } from './record-fact.js';
/**
 * PRICES-HOME-1: how the catalog of an application prices a line, said once by
 * the catalog itself. An application whose own supplied document prices lines
 * needs none: that document says it (`resolvedValues`), and its bytes stay.
 * Without such a document this is what an owner's priced lines are made from
 * (`apply/priced-record.ts`). It holds only what belongs to the catalog; the
 * fields of the document are the ones of the record type that is made.
 */
export function catalogPricingSchemas(id) {
    const text = z.string().min(1).max(200);
    const { declared } = resolvedValueParts(id);
    const { tables, rows: prices } = declared.shape.tiers.shape;
    const picker = z.strictObject({
        queryId: id,
        getQueryId: id,
        labelFieldIds: z.array(id).min(1).max(3),
        detailFieldIds: z.array(id).min(1).max(3).optional(),
    });
    return {
        catalogPricing: z
            .strictObject({
            schemaVersion: z.literal('v6'),
            /** Whom a price is for: only records with such a role are offered. */
            customer: picker.extend({
                eligibility: z.strictObject({
                    queryId: id,
                    relationId: id,
                    filters: z
                        .array(z.strictObject({ fieldId: id, value: text }))
                        .min(1)
                        .max(4),
                }),
            }),
            item: picker,
            currency: z.strictObject({
                /** Each currency with the item's own price in it. */
                options: z
                    .array(z.strictObject({ value: text, label: text, sourceFieldId: id }))
                    .min(1)
                    .max(8),
                defaultValue: text,
                /** The customer's own currency. */
                sourceFieldId: id,
            }),
            tables: tables.omit({ match: true, assignment: true }).extend({
                getQueryId: id,
                labelFieldId: id,
                currencyFieldId: id,
                match: z.array(z.strictObject({ fieldId: id, value: text })).max(2),
                assignment: tables.shape.assignment.omit({ headerFieldId: true }),
            }),
            rows: prices.omit({ quantityFieldId: true }),
            selectionPolicy: declared.shape.selectionPolicy.unwrap().omit({
                headerDateFieldId: true,
                frozenDateFieldId: true,
                sourceRevisionFieldId: true,
                overridePermissionId: true,
            }),
            basis: declared.shape.basis,
        })
            .optional(),
    };
}
export const catalogPricingOf = (def) => def?.catalogPricing ?? null;
/** The first list, link, field or type it names that is not there, or null:
 * a part of a catalog finds no price. */
export function catalogPricingProblem(def) {
    const known = new Set([
        ['queries', 'queryId'],
        ['relations', 'relationId'],
        ['fields', 'fieldId'],
        ['entities', 'entityId'],
    ].flatMap(([name, key]) => rows(def, name)
        .filter(active)
        .map((row) => String(row[key]))));
    let missing = null;
    const visit = (value) => {
        if (typeof value !== 'object' || value === null)
            return;
        for (const [key, one] of Object.entries(value))
            if (typeof one !== 'string') {
                if (key.endsWith('FieldIds'))
                    for (const id of one)
                        named(id);
                else
                    visit(one);
            }
            else if (key.endsWith('Id'))
                named(one);
    };
    const named = (id) => {
        if (!known.has(id))
            missing ??= id;
    };
    visit(catalogPricingOf(def));
    return missing;
}
