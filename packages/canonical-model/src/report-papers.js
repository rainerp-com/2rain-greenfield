/**
 * REPORT-OPENS-1: what a report knows of papers (invoices, bills, credits,
 * payments), read only from what the design itself declares:
 *
 * - which state of a paper is "void" (`openItems[].states.void`);
 * - which record types the billing of a paper type writes it from: a price
 *   rule, a bill button or Collect. The rows themselves are those of
 *   `platform.open_item_supplied_lines`; nothing is stored for a report.
 */
import { z } from 'zod';
/** A lower runtime would count void papers, or not know where a paper comes
 * from. */
export const REPORT_PAPERS_SURFACE_READER = 261;
const RAISED = ':raised_from.';
/** The first step of a path from a paper, or its line, to its source. */
export const raisedFromId = (entityId) => entityId.replace(':entity.', RAISED);
export const isRaisedFrom = (via) => via !== undefined && via.includes(RAISED);
export const raisedFromEntity = (id) => id.replace(RAISED, ':entity.');
/** The group of a paper written from several records of the type. No stored
 * text holds this control character. */
export const SEVERAL_KEY = '\u0001several';
const rows = (def, name) => {
    const found = def[name];
    return Array.isArray(found) ? found : [];
};
const live = (row) => row.lifecycle !== 'retired';
const ref = (value) => value?.targetId;
/** The state in which a paper of this type is void, or undefined. */
export function voidPapersOf(def, entityId) {
    const item = rows(def, 'openItems').find((one) => live(one) && (ref(one.entity) ?? one.entityId) === entityId);
    const states = item?.states;
    const machine = rows(def, 'stateMachines').find((one) => one.machineId === states?.machineId);
    if (!states?.void || !machine)
        return undefined;
    const [space, local] = String(machine.machineId).split(':');
    return {
        fieldId: machine.stateField?.fieldId ??
            `${String(space)}:derived_state_field.${String(local)}`,
        stateId: states.void,
    };
}
/** The record types whose billing writes papers of this type, sorted. For the
 * lines of a paper pass the paper's type: the sources are the same. */
export function raisedFromTypes(def, paperEntityId) {
    const types = new Set();
    const target = (relationId, end) => ref(rows(def, 'relations').find((r) => r.relationId === relationId)?.[end]);
    const add = (entityId) => {
        if (entityId)
            types.add(entityId);
    };
    for (const plan of rows(def, 'billingPlans')) {
        const bindings = plan.bindings;
        if (bindings?.drafts?.documentEntityId !== paperEntityId)
            continue;
        add(ref(rows(def, 'queries').find((q) => q.queryId === bindings.evidenceQueryId)
            ?.sourceEntity));
        add(target(bindings.drafts.within?.relationId, 'targetEntity'));
    }
    for (const button of rows(def, 'documentGenerations')) {
        if (!live(button))
            continue;
        const to = button.target;
        const source = button.sourceEntityId;
        if (to.kind === 'bill' && to.documentEntityId === paperEntityId) {
            add(source);
            add(target(to.lines?.relationId, 'sourceEntity'));
        }
        else if (to.kind === 'collect' && source === paperEntityId)
            for (const one of to.sources ?? [])
                add(one.entityId);
    }
    types.delete(paperEntityId);
    return [...types].sort();
}
/** What a record of this type books, one entry for each of its slots. */
export function bookedByType(def, ownerEntityId) {
    const queryId = `${ownerEntityId.replace(':entity.', ':query.')}_bookings`;
    const permissionId = ref(rows(def, 'queries').find((q) => live(q) && q.queryId === queryId)
        ?.permission);
    if (!permissionId)
        return [];
    const slots = new Map();
    for (const operation of rows(def, 'operations')) {
        const booking = operation.booking;
        // A thing of its own; a pool or a kind says only how many.
        if (live(operation) &&
            booking?.operation === 'hold' &&
            booking.kind === 'unit' &&
            booking.ownerEntity === ownerEntityId &&
            booking.slotId &&
            booking.resourceEntity)
            slots.set(booking.slotId, {
                slotId: booking.slotId,
                entityId: booking.resourceEntity,
                permissionId,
            });
    }
    return [...slots.values()].sort((a, b) => (a.slotId < b.slotId ? -1 : 1));
}
/** Whether a stored body uses either of the two, for the reader floor. */
export const readsPapers = (surfaces) => surfaces.some((surface) => {
    const s = surface;
    return [s?.report?.body, s?.measure?.body].some((body) => body !== undefined &&
        (body.voidPapers !== undefined ||
            (Array.isArray(body.links) &&
                body.links.some((link) => link.raised === true))));
});
const figureKey = z.union([
    z.string().max(600),
    z.null(),
    z.strictObject({ restricted: z.literal(true) }),
]);
/** One figure of a report, as an address names it: its currency, the groups
 * it stands under and its column. */
export const ReportFigureSchema = z.strictObject({
    partition: z.discriminatedUnion('kind', [
        z.strictObject({
            kind: z.literal('currency'),
            code: z.string().regex(/^[A-Z]{3}$/u),
        }),
        z.strictObject({ kind: z.literal('noCurrency') }),
        z.strictObject({ kind: z.literal('unitless') }),
    ]),
    keys: z.array(figureKey).max(4),
    column: figureKey.optional(),
});
