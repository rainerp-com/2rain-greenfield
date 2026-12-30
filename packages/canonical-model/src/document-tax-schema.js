import { z } from 'zod';
/**
 * The fields that say why a person chose another code than the rule's. Nothing
 * but a person's own typing ever writes one: no default, fill, copy, step or
 * import, or a bill would keep a reason that nobody gave. (A starting value is
 * an amount, never a text.)
 */
export function taxReasonFieldIds(revision) {
    const taxes = revision?.documentTaxes;
    return new Set((taxes ?? []).flatMap(({ rules }) => rules ? [rules.lineReasonFieldId] : []));
}
/** The highest limit a company can write down (0317 compares whole cents). */
export const PRINTED_TAX_LIMIT_MAXIMUM = 9999;
export function documentTaxSchemas(canonicalId) {
    const declaration = z.strictObject({
        schemaVersion: z.literal('v6'),
        entityId: canonicalId,
        lineTaxCodeFieldId: canonicalId.optional(),
        lineExemptionReasonFieldId: canonicalId.optional(),
        lineExemptComponentsFieldId: canonicalId.optional(),
        taxPointFieldId: canonicalId.optional(),
        taxTotalFieldId: canonicalId,
        rules: z
            .strictObject({
            lineKindFieldId: canonicalId,
            lineReasonFieldId: canonicalId,
            placeFieldId: canonicalId,
            sources: z
                .array(z.strictObject({ entityId: canonicalId, fieldId: canonicalId }))
                .min(1)
                .max(16)
                .optional(),
        })
            .optional(),
        printedTaxFieldId: canonicalId.optional(),
        printedTaxLimitMinor: z
            .int()
            .min(0)
            .max(PRINTED_TAX_LIMIT_MAXIMUM)
            .optional(),
    });
    return {
        documentTaxes: z.array(declaration).min(1).max(64).optional(),
    };
}
/** The one place that says where a design keeps how a line is taxed: the field
 * of the line, and what a bill puts there. */
export const taxFieldOf = (tax) => tax?.lineTaxCodeFieldId;
export const taxedBy = (line) => line?.taxCode;
