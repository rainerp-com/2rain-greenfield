import { z } from 'zod';
import { recordConditionSchema, } from './record-condition.js';
import { collectPriceTermSchema, } from './line-totals-schema.js';
import { billRulesSchema } from './bill-rules.js';
/** RATED-SOURCES-1: most lookups one calculated price reads. */
export const COLLECT_LOOKUP_CAP = 4;
/** The canonical signed decimal (schemas.ts; repeated: that module imports this one). */
const decimal = z
    .string()
    .regex(/^(?:0|-?(?:[1-9]\d*(?:\.\d*[1-9])?|0\.\d*[1-9]))$/);
/** Whether a button gives back money for time: billed ahead and not used, or
 * clocked and corrected since. Both draft one credit note per invoice. */
export const givesTimeBack = (target) => target.kind === 'unusedTime' || target.kind === 'correctedTime';
export function documentGenerationSchemas(canonicalId) {
    const map = z
        .array(z.strictObject({ from: canonicalId, to: canonicalId }))
        .max(24);
    const words = z
        .strictObject({
        toFieldId: canonicalId,
        ownFieldId: canonicalId.optional(),
        link: z
            .strictObject({
            relationId: canonicalId,
            nameFieldId: canonicalId,
            codeFieldId: canonicalId.optional(),
        })
            .optional(),
    })
        .optional();
    const billRole = z
        .union([
        z.strictObject({ roleId: canonicalId }),
        z.strictObject({
            fieldId: canonicalId,
            map: z
                .array(z.strictObject({
                optionId: canonicalId,
                roleId: canonicalId,
            }))
                .min(1)
                .max(12),
        }),
    ])
        .optional();
    const billTaxCode = z
        .union([
        z.strictObject({ code: z.string().min(1).max(64) }),
        z.strictObject({ fieldId: canonicalId }),
        // SALES-TAX-T4A: the tax rules answer for this kind of line.
        z.strictObject({ kind: z.string().min(1).max(120) }),
    ])
        .optional();
    const declaration = z.strictObject({
        schemaVersion: z.literal('v6'),
        operationId: canonicalId,
        label: z.string().min(1).max(60),
        sourceEntityId: canonicalId,
        gateStateIds: z.array(canonicalId).min(1).max(12).optional(),
        gateWhen: recordConditionSchema(canonicalId).optional(),
        readyStateIds: z.array(canonicalId).min(1).max(12).optional(),
        rules: billRulesSchema(canonicalId).optional(),
        target: z.discriminatedUnion('kind', [
            z.strictObject({
                kind: z.literal('create'),
                entityId: canonicalId,
                backLinkRelationId: canonicalId.optional(),
                stampFieldIds: z.array(canonicalId).min(1).max(4).optional(),
                header: map,
                lines: z
                    .strictObject({
                    fromRelationId: canonicalId,
                    toRelationId: canonicalId,
                    backLinkRelationId: canonicalId.optional(),
                    map: map.min(1),
                    shortfall: z
                        .strictObject({
                        neededFieldId: canonicalId,
                        haveFieldId: canonicalId,
                        toFieldId: canonicalId,
                    })
                        .optional(),
                    unit: z
                        .strictObject({
                        fromFieldId: canonicalId,
                        itemFieldId: canonicalId,
                        baseUnitFieldId: canonicalId,
                    })
                        .optional(),
                })
                    .optional(),
                ownLine: z
                    .strictObject({
                    toRelationId: canonicalId,
                    map: map.min(1),
                    unit: z
                        .strictObject({
                        toFieldId: canonicalId,
                        itemRelationId: canonicalId,
                        baseUnitFieldId: canonicalId,
                    })
                        .optional(),
                })
                    .optional(),
                perLine: z.strictObject({ relationId: canonicalId }).optional(),
                perLinked: z
                    .strictObject({
                    relationId: canonicalId,
                    stateIds: z.array(canonicalId).min(1).max(12),
                })
                    .optional(),
                repeat: z.enum(['once', 'eachPress']),
                mark: z
                    .strictObject({ fieldId: canonicalId, optionId: canonicalId })
                    .optional(),
            }),
            z.strictObject({
                kind: z.literal('bill'),
                documentEntityId: canonicalId,
                counterpartyRelationId: canonicalId,
                currency: z.union([
                    z.strictObject({ fieldId: canonicalId }),
                    z.strictObject({ code: z.string().regex(/^[A-Z]{3}$/u) }),
                ]),
                lines: z.discriminatedUnion('kind', [
                    z.strictObject({
                        kind: z.literal('relation'),
                        relationId: canonicalId,
                        amountFieldId: canonicalId,
                        role: billRole,
                        taxCode: billTaxCode,
                        copy: map.min(1).optional(),
                        words,
                        share: z
                            .strictObject({
                            depositFieldId: canonicalId.optional(),
                            describeFieldId: canonicalId,
                        })
                            .optional(),
                        lock: z.enum(['notOnInvoice', 'notIssued']).optional(),
                    }),
                    z.strictObject({
                        kind: z.literal('taken'),
                        takeOperationId: canonicalId,
                        relationId: canonicalId,
                        priceFieldId: canonicalId,
                        totalFieldId: canonicalId.optional(),
                        describeFieldId: canonicalId.optional(),
                        role: billRole,
                        taxCode: billTaxCode,
                        copy: map.min(1).optional(),
                    }),
                    z.strictObject({
                        kind: z.literal('time'),
                        rate: z.discriminatedUnion('kind', [
                            z.strictObject({
                                kind: z.literal('field'),
                                fieldId: canonicalId,
                            }),
                            z.strictObject({
                                kind: z.literal('linked'),
                                relationId: canonicalId,
                                fieldId: canonicalId,
                            }),
                            z.strictObject({
                                kind: z.literal('lookup'),
                                tableEntityId: canonicalId,
                                valueFieldId: canonicalId,
                                personRelationId: canonicalId.optional(),
                                match: z
                                    .array(z.strictObject({
                                    tableKey: canonicalId,
                                    recordKey: canonicalId,
                                }))
                                    .min(1)
                                    .max(4)
                                    .optional(),
                            }),
                        ]),
                        rounding: z.enum(['exact', 'quarterHourUp']),
                        detail: z.enum(['entry', 'person', 'total']),
                        approvedStateIds: z.array(canonicalId).min(1).max(12).optional(),
                        describeFieldId: canonicalId,
                        role: z.strictObject({ roleId: canonicalId }).optional(),
                        taxCode: z
                            .union([
                            z.strictObject({ code: z.string().min(1).max(64) }),
                            z.strictObject({ fieldId: canonicalId }),
                        ])
                            .optional(),
                    }),
                ]),
                earned: z.discriminatedUnion('kind', [
                    z.strictObject({ kind: z.literal('field'), fieldId: canonicalId }),
                    z.strictObject({ kind: z.literal('pressDay') }),
                    z.strictObject({ kind: z.literal('taken') }),
                    z.strictObject({ kind: z.literal('worked') }),
                ]),
                fenceFieldIds: z.array(canonicalId).min(1).max(4).optional(),
                holdStateIds: z.array(canonicalId).min(1).max(12).optional(),
                // Written by the compiler; an authored one is refused (`billProblem`).
                draftNameFieldId: canonicalId.optional(),
            }),
            z.strictObject({
                kind: z.literal('credit'),
                documentEntityId: canonicalId,
                takeOperationId: canonicalId,
                quantityFieldId: canonicalId,
                describeFieldId: canonicalId.optional(),
            }),
            z.strictObject({
                kind: z.enum(['unusedTime', 'correctedTime']),
                documentEntityId: canonicalId,
                describeFieldId: canonicalId.optional(),
            }),
            z.strictObject({
                kind: z.literal('takeBack'),
                pressOperationId: canonicalId,
                backOperationId: canonicalId.optional(),
                // Written by the compiler; an authored one is refused.
                made: z
                    .array(z.strictObject({
                    entityId: canonicalId,
                    callOffOperationIds: z.array(canonicalId).min(1).max(48),
                }))
                    .min(1)
                    .max(24)
                    .optional(),
            }),
            z.strictObject({
                kind: z.literal('moveLines'),
                linesRelationId: canonicalId,
                along: z
                    .array(z.strictObject({
                    relationId: canonicalId,
                    byRelationId: canonicalId,
                }))
                    .min(1)
                    .max(8)
                    .optional(),
                sameIds: z.array(canonicalId).min(1).max(12).optional(),
                copyIds: z.array(canonicalId).min(1).max(24).optional(),
                // Written by the compiler; an authored one is refused.
                agreeIds: z.array(canonicalId).max(48).optional(),
            }),
            z.strictObject({
                kind: z.literal('collect'),
                periodFromFieldId: canonicalId,
                periodToFieldId: canonicalId,
                sources: z
                    .array(z.strictObject({
                    entityId: canonicalId,
                    counterpartyRelationId: canonicalId,
                    currency: z.union([
                        z.strictObject({ fieldId: canonicalId }),
                        z.strictObject({ code: z.string().regex(/^[A-Z]{3}$/u) }),
                    ]),
                    billableStateIds: z.array(canonicalId).min(1).max(12),
                    earnedFieldId: canonicalId,
                    quantity: z.discriminatedUnion('kind', [
                        z.strictObject({
                            kind: z.literal('field'),
                            fieldId: canonicalId,
                        }),
                        z.strictObject({
                            kind: z.literal('duration'),
                            startFieldId: canonicalId,
                            endFieldId: canonicalId,
                        }),
                    ]),
                    price: z.discriminatedUnion('kind', [
                        z.strictObject({
                            kind: z.literal('field'),
                            fieldId: canonicalId,
                        }),
                        z.strictObject({
                            kind: z.literal('linked'),
                            relationId: canonicalId,
                            fieldId: canonicalId,
                        }),
                        // RATED-SOURCES-1: a calculation over the record's numbers
                        // and the values of owner-table lookups.
                        z.strictObject({
                            kind: z.literal('calculated'),
                            expression: collectPriceTermSchema(canonicalId, decimal),
                            lookups: z
                                .array(z.strictObject({
                                tableEntityId: canonicalId,
                                valueFieldId: canonicalId,
                                band: z
                                    .strictObject({
                                    fromFieldId: canonicalId,
                                    measureFieldId: canonicalId.optional(),
                                })
                                    .optional(),
                                match: z
                                    .array(z.strictObject({
                                    tableKey: canonicalId,
                                    recordKey: canonicalId,
                                }))
                                    .min(1)
                                    .max(4)
                                    .optional(),
                            }))
                                .min(1)
                                .max(COLLECT_LOOKUP_CAP)
                                .optional(),
                        }),
                    ]),
                    role: z.strictObject({ roleId: canonicalId }).optional(),
                    taxCode: z
                        .union([
                        z.strictObject({ code: z.string().min(1).max(64) }),
                        z.strictObject({ fieldId: canonicalId }),
                    ])
                        .optional(),
                    copy: map.min(1).optional(),
                    words,
                }))
                    .min(1)
                    .max(8),
            }),
        ]),
    });
    return {
        documentGenerations: z.array(declaration).min(1).max(64).optional(),
    };
}
