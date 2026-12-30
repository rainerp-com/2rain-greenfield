import { z } from 'zod';
// The custody binding's wire schema lives apart from custody.ts so schemas.ts
// can import it without a cycle through the predicate kernel.
const id = z
    .string()
    .max(180)
    .regex(/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u);
const operand = z.strictObject({ relationId: id, queryId: id });
export const CustodyBinding = z.strictObject({
    bindingVersion: z.literal('custody/v1'),
    action: z.enum(['issue', 'return', 'forfeit']),
    direction: z.enum(['out', 'in']),
    // The operation targets one record or one line. Its parent, if any,
    // supplies the document identity and is checked under its own get grant.
    recordQueryId: id,
    parent: operand.optional(),
    eligibleState: z.strictObject({ fieldId: id, value: id }),
    holder: operand,
    obligor: operand,
    kind: operand,
    lot: operand.optional(),
    quantityFieldId: id,
    effectiveFieldId: id,
    reasonFieldId: id.optional(),
    countUnitFieldId: id,
    position: z.strictObject({
        entityId: id,
        queryId: id,
        listQueryId: id,
        holderRelationId: id,
        kindRelationId: id,
        directionFieldId: id,
    }),
    event: z.strictObject({
        entityId: id,
        positionRelationId: id,
        deltaFieldId: id,
        actionFieldId: id,
        dateFieldId: id,
        actorFieldId: id,
        sourceFieldId: id,
        lineFieldId: id,
        lotFieldId: id,
    }),
    aggregateFieldId: id,
    parentLock: z.literal('forNoKeyUpdate'),
    maximumLines: z.int().min(2).max(100000),
});
export function custodyUnavailable() {
    throw Object.assign(new Error('custody.unavailable'), {
        code: 'SEMANTIC_OPERATION_INPUT_INVALID',
    });
}
export const CustodyInput = z.strictObject({
    recordId: z.uuid(),
    expectedRevision: z.int().positive(),
    arguments: z.strictObject({
        companyId: z.uuid(),
        parentRevision: z.int().positive().optional(),
        kindRevision: z.int().positive(),
    }),
});
