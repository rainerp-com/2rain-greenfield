import { z } from 'zod';
/**
 * P2P-1 declarations (see document-match.ts). One optional v6 key, a list,
 * emitted only when declared. An entry names how the lines of an issued
 * document type (an open item with lines) are matched against the lines of an
 * order and, for goods, a delivery they consume through a progress link. The
 * target's lines, line amount and currency are read from its issuing role,
 * never repeated here, so two declarations of one fact cannot disagree. The
 * caller passes that stored line amount (the field the issue path totals) to
 * the engine as `amountMinor`; the engine charges exactly it and refuses one
 * the line's own quantity, price and discount do not make.
 *
 * The words are direction-neutral (PROCURE-TO-PAY design read amendment 2):
 * an order is a purchase or a sales order, a delivery is what came in or went
 * out against it, and the target is the bill or the invoice that charges it.
 */
export const DOCUMENT_MATCH_PRICE_BASES = [
    'deliveryCostElseOrder',
    'order',
];
export function documentMatchSchemas(canonicalId) {
    const className = z
        .string()
        .min(1)
        .max(180)
        .regex(/^[A-Za-z0-9][A-Za-z0-9 ._:-]*$/u);
    const declaration = z.strictObject({
        schemaVersion: z.literal('v6'),
        matchId: canonicalId,
        version: z.number().int().min(1).max(1_000_000),
        entityId: canonicalId,
        line: z.strictObject({
            quantityFieldId: canonicalId,
            unitPriceFieldId: canonicalId,
            discountFieldId: canonicalId.optional(),
            classFieldId: canonicalId.optional(),
            unitFieldId: canonicalId.optional(),
        }),
        order: z.strictObject({
            relationId: canonicalId,
            unitPriceFieldId: canonicalId,
            discountFieldId: canonicalId.optional(),
            quantityFieldId: canonicalId,
            unitFieldId: canonicalId.optional(),
            parentRelationId: canonicalId,
            currencyFieldId: canonicalId,
        }),
        delivery: z
            .strictObject({
            progressLinkId: canonicalId,
            unitCostFieldId: canonicalId.optional(),
            currencyFieldId: canonicalId,
        })
            .optional(),
        priceBasis: z.enum(DOCUMENT_MATCH_PRICE_BASES),
        twoWayClasses: z.array(className).min(1).max(16).optional(),
        toleranceSettingId: canonicalId,
        deciderPermissionId: canonicalId,
    });
    return {
        documentMatches: z.array(declaration).min(1).max(64).optional(),
    };
}
