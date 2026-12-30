import { UnitExchangesAnswer } from '../../../packages/canonical-model/src/booking-binding-schema.js';
import { BOOKING_AVAILABILITY_BINDING } from '../../../packages/canonical-model/src/index.js';
import { zoned } from '../../../packages/runtime/src/refusal-sentences.js';
import { parsePinnedOperationCatalog } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import { registeredSemanticQueryFromPinnedView, SEMANTIC_QUERY_REQUEST_VERSION, } from '../../../packages/runtime/src/semantic-query-gateway.js';
import { recordTitle, slotBinding } from './booking-task.js';
const rows = (payload, key) => {
    const value = payload?.[key];
    return Array.isArray(value) ? value : [];
};
/** A record's name and page, under the reader's own get. */
async function named(view, record, scope, invoke, isText) {
    const unseen = { title: null, href: null };
    const get = registeredSemanticQueryFromPinnedView(view, `${record.entityId.replace(':entity.', ':query.')}_get`);
    if (!record.recordId || !get)
        return unseen;
    const title = await recordTitle(view, get, record.recordId, scope, invoke, isText).catch(() => null);
    if (!title)
        return unseen;
    const page = rows(view.projections.surface.payload, 'surfaces').find((s) => s.surfaceRole === 'record' &&
        s.surfaceId ===
            `${record.entityId.replace(':entity.', ':surface.')}_detail`);
    if (!page)
        return { title, href: null };
    const query = new URLSearchParams({
        surface: String(page.surfaceId),
        record: record.recordId,
    });
    if (get.legalEntityScope && scope)
        query.set(get.legalEntityScope.operand.parameterId, scope);
    return { title, href: `/?${query.toString()}` };
}
const during = (use, zone) => use.until
    ? `from ${zoned(use.from, zone)} to ${zoned(use.until, zone)}`
    : `since ${zoned(use.from, zone)}`;
/** For the record that booked: every unit of an exchanged booking, in order. */
export async function ownerExchangeNotes(view, exchanged, zone, scope, invoke, isText) {
    const notes = [];
    for (const booking of exchanged) {
        const binding = slotBinding(view, booking.slotId);
        if (!binding)
            continue;
        const uses = [];
        for (const use of booking.uses)
            uses.push({
                ...(await named(view, { entityId: binding.resourceEntity, recordId: use.resourceId }, scope, invoke, isText)),
                when: during(use, zone),
            });
        notes.push({
            lead: `${binding.roleLabel} was exchanged:`,
            uses,
            ...(booking.uses.some((u) => !u.until) && {
                after: 'Open the one that came back to set what it needs, such as a check or a repair.',
            }),
        });
    }
    return notes;
}
/**
 * LOST-UNIT-1B: for the record that booked, a booking that ended because the
 * booked one is lost; and one still to come whose booked one is lost: it keeps
 * its hours and its stage, and a person gives it another one.
 */
export async function ownerLossNotes(view, { slots, lapsed, lost, zone, }, scope, invoke, isText) {
    const ended = (lost ?? []).map((loss) => ({
        ...loss,
        lead: (role) => `${role} is lost:`,
        when: `was out ${during({ from: loss.since, until: loss.until }, zone)}, when it was lost`,
        after: 'The booking ended there. If money is held for this record, it stays held until somebody releases it. Was it reported by mistake? Take the report back here: moving the lost one by hand puts nothing back in stock.',
    }));
    const waiting = [...slots.values(), ...(lapsed?.slots.values() ?? [])]
        .filter(({ unitLost }) => unitLost)
        .map((booking) => ({
        ...booking,
        lead: (role) => `Needs another ${role}:`,
        when: `is lost, and is booked here ${during({ from: booking.agreed.start, until: booking.agreed.end }, zone)}`,
        after: 'The booking keeps its hours. Cancel it and book another one, before it is to go out.',
    }));
    const notes = [];
    for (const { slotId, resourceId, lead, when, after } of [
        ...ended,
        ...waiting,
    ]) {
        const binding = slotBinding(view, slotId);
        if (!binding)
            continue;
        const of = { entityId: binding.resourceEntity, recordId: resourceId };
        notes.push({
            lead: lead(binding.roleLabel),
            uses: [{ ...(await named(view, of, scope, invoke, isText)), when }],
            after,
        });
    }
    return notes;
}
/** For a unit: the exchanged bookings it was out on. Null when its type cannot
 * be exchanged, or the reader may not read when it is booked. */
export async function unitExchangeNote(view, entityId, recordId, scope, invoke, isText, now, 
/** Asked before the read, so a reader without it leaves no denial behind. */
mayRead) {
    const exchanges = parsePinnedOperationCatalog(view.projections.operation.payload).some((op) => {
        const b = op.booking;
        return b?.operation === 'swap' && b.resourceEntity === entityId;
    });
    if (!exchanges)
        return null;
    const raw = rows(view.projections.query.payload, 'queries').find((q) => q.lifecycle === 'active' &&
        q.sourceEntityId === entityId &&
        q.readModel?.binding ===
            BOOKING_AVAILABILITY_BINDING);
    const query = raw
        ? registeredSemanticQueryFromPinnedView(view, String(raw.queryId))
        : undefined;
    if (!query || !('readModel' in query) || !query.readModel)
        return null;
    if (!(await mayRead(query.queryId)))
        return null;
    const { legalEntityScope } = query;
    const result = await invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
            recordId,
            ...(legalEntityScope && {
                [legalEntityScope.operand.parameterId]: legalEntityScope.cardinality === 'exactlyOne' ? scope : [scope],
            }),
            // The answer about exchanges does not depend on these hours.
            availability: {
                from: new Date(now).toISOString(),
                until: new Date(now + 3_600_000).toISOString(),
            },
        },
    });
    const answer = UnitExchangesAnswer.parse(result.records[0]?.values[query.readModel.resultFields.availability]);
    if (!answer.exchanged?.length)
        return null;
    const uses = [];
    for (const use of answer.exchanged)
        uses.push({
            ...(await named(view, use, scope, invoke, isText)),
            when: during(use, answer.zone ?? null),
        });
    return { lead: 'Out on bookings that were exchanged:', uses };
}
