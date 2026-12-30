import { z } from 'zod';
import { kindShortSaysAnything, } from '../../canonical-model/src/kind-short-words.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { zoned } from '../../runtime/src/refusal-sentences.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { withTrustedRequestRead } from './request-context.js';
const Short = z.strictObject({
    short: z.array(z.strictObject({
        kindEntity: z.string(),
        kindId: z.uuid(),
        ownerEntity: z.string(),
        ownerId: z.uuid(),
        slotId: z.string(),
        bookingId: z.uuid(),
        start: z.string(),
        end: z.string(),
        asked: z.int().positive(),
        missing: z.int().positive(),
    })),
    hidden: z.int().nonnegative(),
    unsure: z.int().nonnegative(),
    closed: z.int().nonnegative(),
    more: z.boolean(),
    loose: z.array(z.strictObject({ entityId: z.string(), count: z.int().positive() })),
});
/** The picks of the release: which types ask by kind, and for which kinds. */
const picks = (view) => parsePinnedOperationCatalog(view.projections.operation.payload).flatMap((op) => op.lifecycle === 'active' &&
    'booking' in op &&
    op.booking?.operation === 'chooseUnit'
    ? [op.booking]
    : []);
export function kindShortRead(pool, queries) {
    return async (view, company, 
    /** One record's page; without a record, the list of its type. */
    of) => {
        const all = picks(view);
        const asKind = all.some((b) => b.resourceEntity === of.entityId);
        const asOwner = of.recordId !== undefined &&
            all.some((b) => b.ownerEntity === of.entityId);
        if (!asKind && !asOwner)
            return null;
        const { answer, zone } = await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => {
            const { rows } = await client.query(`SELECT platform.booking_kind_short($1,$2,$3,$4,$5) AS answer,
                  (SELECT time_zone FROM platform.business_calendar_read($3)) AS zone`, [
                view.release.releaseId,
                view.pointer.fence,
                company,
                asOwner ? of.recordId : null,
                asKind ? (of.recordId ?? null) : null,
            ]);
            return {
                answer: Short.nullable().parse(rows[0].answer),
                zone: rows[0].zone,
            };
        });
        if (!answer)
            return null;
        const names = new Map();
        const idsOf = new Map();
        for (const one of answer.short)
            for (const [entityId, recordId] of [
                [one.ownerEntity, one.ownerId],
                [one.kindEntity, one.kindId],
            ])
                idsOf.set(entityId, (idsOf.get(entityId) ?? new Set()).add(recordId));
        for (const [entityId, ids] of idsOf)
            for (const [recordId, name] of await readRecordLabels(queries, view, entityId, [...ids], company))
                names.set(recordId, name);
        const told = answer.short.filter((one) => (names.get(one.ownerId) ?? UNOPENABLE_RECORD) !== UNOPENABLE_RECORD);
        const panel = {
            lines: told.map((one) => ({
                by: {
                    entityId: one.ownerEntity,
                    recordId: one.ownerId,
                    name: names.get(one.ownerId),
                },
                kind: names.get(one.kindId) ?? 'this kind',
                from: zoned(one.start, zone),
                until: zoned(one.end, zone),
                asked: one.asked,
                missing: one.missing,
            })),
            hidden: answer.hidden +
                answer.short
                    .filter((one) => !told.includes(one))
                    .reduce((sum, one) => sum + one.missing, 0),
            unsure: answer.unsure,
            closed: answer.closed,
            more: answer.more,
            loose: answer.loose,
        };
        return kindShortSaysAnything(panel) ? panel : null;
    };
}
