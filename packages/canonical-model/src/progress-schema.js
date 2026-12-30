import { z } from 'zod';
const id = z
    .string()
    .max(180)
    .regex(/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u);
// P2P-2 PROGRESS-CHAIN: a measure's cap is either a stored quantity on the
// source line or the net live quantity of other links on the SAME source line
// (`linkIds` minus `reduceLinkIds`, e.g. billable = received - returned). A
// `reduce` link's allocations count against its measure's net (a credit lowers
// billed). Both shapes are absent from every release before P2P-2, whose bytes
// and SQL path stay those of X31 (reader rung PROGRESS_CHAIN_OPERATION_READER).
const linkIds = z.array(id).min(1).max(16);
export const ProgressCap = z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('storedField'), fieldId: id }),
    z.strictObject({
        kind: z.literal('link'),
        linkIds,
        reduceLinkIds: linkIds.optional(),
    }),
]);
export const ProgressMeasure = z.strictObject({
    id,
    sourceLineType: id,
    sourceParentRelation: id,
    unitField: id,
    cap: ProgressCap,
});
export const ProgressLink = z.strictObject({
    id,
    measureId: id,
    targetHeaderType: id,
    targetLineType: id,
    lineParentRelation: id,
    sourceRelation: id,
    // Match both the selected parent and the subject on each counted line.
    referenceMatch: z
        .strictObject({
        headerRelation: id,
        sourceReference: id,
        targetReference: id,
    })
        .optional(),
    quantityField: id,
    unitField: id,
    applyTransition: id,
    undoTransition: id,
    // Absent: the line consumes its measure. `reduce`: it gives quantity back.
    kind: z.literal('reduce').optional(),
    // A classified line requires the goods/charge arm of the contract.
    lineClass: z.never().optional(),
});
export const progressDeclarations = {
    progressMeasures: z.array(ProgressMeasure).min(1).max(128).optional(),
    progressLinks: z.array(ProgressLink).min(1).max(128).optional(),
};
export const ProgressOperation = z.discriminatedUnion('action', [
    z.strictObject({
        action: z.enum(['apply', 'undo']),
        links: z
            .array(z.strictObject({ link: ProgressLink, measure: ProgressMeasure }))
            .min(1)
            .max(128),
    }),
    z.strictObject({
        action: z.literal('floor'),
        measures: z.array(ProgressMeasure).min(1).max(128),
    }),
]);
