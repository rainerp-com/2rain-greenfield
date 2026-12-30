import { createHash } from 'node:crypto';
import { canonicalize, CanonicalIdSchema } from '@north-star/canonical-model';
import { z } from 'zod';
import { recordComposition } from './apply/editor.js';
import { RECORD_ACTION_DISPLAY_LIMIT, nextOrder } from './apply/shared.js';
/**
 * HIRE-CORRECT-1: the dates of a live booking can be changed from the record
 * that carries it, longer or shorter (the booking engine's `changeInterval`,
 * which every role already has). When the owner names two dates of the record,
 * they follow the booking in the same transaction, so what is billed by those
 * dates follows too.
 *
 * Like a role's exchange it is a setting of an existing role
 * (`addBookingSlotTasks` with `dates`): a role without it keeps its bytes, and
 * `dates: null` takes the button off. It adds no operation and no right.
 */
const id = CanonicalIdSchema;
const record = z.strictObject({ start: id, end: id });
export const slotDatesChoices = z.strictObject({
    dates: z.strictObject({ taskId: id, record: record.nullable() }).nullable(),
});
export const slotDatesDraft = [
    z.strictObject({
        action: z.literal('allowDates'),
        slotId: z.string().max(200),
        /** Listed dates of the record that follow the booking; left out, none. */
        start: id.optional(),
        end: id.optional(),
    }),
    z.strictObject({
        action: z.literal('stopDates'),
        slotId: z.string().max(200),
    }),
];
const rows = (source, key) => {
    const value = source?.[key];
    return Array.isArray(value) ? value : [];
};
const active = (row) => row !== undefined && row.lifecycle !== 'retired';
const ns = (value) => value.split(':')[0];
const ref = (kind, targetId) => ({
    kind,
    targetId,
    schemaVersion: 'v6',
});
const target = (value) => String(value?.targetId ?? '');
const bookingOf = (op) => op.booking;
const labelOf = (source, entityId) => String(rows(source, 'entities').find((e) => e.entityId === entityId)?.label ??
    entityId);
export const slotDatesTaskId = (slotId) => slotId.replace(':slot.', ':action.') + '_change_dates';
export function slotDatesRevision(slotId, c) {
    return (ns(slotId) +
        ':revision.bd_' +
        createHash('sha256')
            .update(canonicalize(['booking.slotDates/v1', slotId, c]))
            .digest('hex'));
}
export const SLOT_DATES_SENTENCES = Object.freeze({
    unknown: 'Choose a listed booking role whose dates can be changed.',
    noPage: (owner) => `The ${owner} page is built in, so it gets no booking buttons.`,
    noBookings: (role) => `“${role}” has no booking buttons on its page yet. Add those first.`,
    pageFull: (owner) => `The ${owner} page has no room for another action.`,
    present: (role) => `The dates of “${role}” can already be changed.`,
    absent: (role) => `The dates of “${role}” cannot be changed today, so there is nothing to remove.`,
    dates: (owner, labels) => labels.length
        ? `Choose two different date-and-time fields of ${owner}, or neither: ${labels.join(', ')}.`
        : `${owner} has no two date-and-time fields that can follow the booking.`,
});
function rolesOf(source) {
    return rows(source, 'operations').flatMap((change) => {
        const b = bookingOf(change);
        if (!active(change) ||
            b?.bindingVersion !== 'booking.commitment/v1' ||
            b.kind !== 'unit' ||
            b.operation !== 'changeInterval')
            return [];
        const slotId = String(b.slotId);
        const owner = String(b.ownerEntity);
        const role = String(change.label ?? slotId).replace(/^Change hours for /u, '');
        const local = (owner.split(':')[1] ?? '').split('.').slice(1).join('.');
        const page = rows(source, 'surfaces').find((s) => s.surfaceId === `${ns(owner)}:surface.${local}_detail` &&
            s.surfaceRole === 'record' &&
            active(s));
        const actions = rows(page?.composition, 'actions');
        const task = actions.find((a) => a.actionId === slotDatesTaskId(slotId));
        const hold = actions.find((a) => rows(a, 'steps').some((s) => {
            const held = rows(source, 'operations').find((op) => op.operationId === target(s.operation));
            const booking = held && bookingOf(held);
            return booking?.operation === 'hold' && booking.slotId === slotId;
        }));
        const read = rows(source, 'queries').find((q) => q.queryId === target(page?.dataSource));
        const shown = new Set(rows(read, 'selections').map((s) => target(s.field)));
        const dates = rows(source, 'dateTimeFields')
            .filter((d) => d.entityId === owner && shown.has(String(d.fieldId)))
            .flatMap((d) => {
            const field = rows(source, 'fields').find((f) => f.fieldId === d.fieldId);
            return active(field)
                ? [{ id: String(d.fieldId), label: String(field.label) }]
                : [];
        });
        const taken = rows(hold, 'inputs').find((i) => i.periodFrom)
            ?.periodFrom;
        const billed = rows(source, 'billingPlans')
            .map((plan) => plan.bindings?.agreedInterval)
            .find((agreed) => agreed &&
            [agreed.startFieldId, agreed.endFieldId].every((f) => dates.some((d) => d.id === f)));
        const suggested = taken ??
            (billed && {
                start: String(billed.startFieldId),
                end: String(billed.endFieldId),
            });
        const ownerLabel = labelOf(source, owner);
        const problem = !page
            ? SLOT_DATES_SENTENCES.noPage(ownerLabel)
            : !hold
                ? SLOT_DATES_SENTENCES.noBookings(role)
                : !task && actions.length >= RECORD_ACTION_DISPLAY_LIMIT
                    ? SLOT_DATES_SENTENCES.pageFull(ownerLabel)
                    : null;
        return [
            {
                slotId,
                role,
                change,
                owner,
                page,
                task,
                dates,
                ...(suggested && { suggested }),
                problem,
            },
        ];
    });
}
const recordOf = (task) => (rows(task, 'inputs').find((i) => i.periodOf)?.periodOf
    ?.record ?? null);
/** The catalog the Customize form and the AI drafter share. */
export function slotDatesTargets(source) {
    return rolesOf(source)
        .map((r) => ({
        slotId: r.slotId,
        role: r.role,
        ownerLabel: labelOf(source, r.owner),
        resourceLabel: labelOf(source, String(bookingOf(r.change).resourceEntity)),
        dates: r.dates,
        ...(r.suggested && { suggested: r.suggested }),
        ...(r.task && { allowed: { record: recordOf(r.task) } }),
        ...(r.problem !== null && { problem: r.problem }),
    }))
        .sort((a, b) => `${a.ownerLabel} ${a.role}`.localeCompare(`${b.ownerLabel} ${b.role}`));
}
/** What the owner turns on, in full: the form and the approver read the same. */
export function slotDatesSentence(t) {
    const follows = t.follows
        ? `“${t.follows[0]}” and “${t.follows[1]}” of the ${t.ownerLabel} change with it, both or neither, so what is billed by those dates follows. In a stage in which the ${t.ownerLabel} cannot be edited only the booking changes, and the page says so before.`
        : `The ${t.ownerLabel}'s own dates do not change with it.`;
    return `A person can change the dates of the ${t.resourceLabel} booked for “${t.role}” on a ${t.ownerLabel}, longer or shorter, while it is held, confirmed or handed over; after the hand-over only the end. ${follows} Another booking of the same ${t.resourceLabel} in the way is named, and it is refused. The page shows the price for the old and for the new dates, and a person confirms. An invoice that was issued does not change. Whoever may book it may change its dates; no new right is made.`;
}
const followed = (t, chosen) => {
    const name = (f) => t.dates.find((d) => d.id === f)?.label ?? f;
    return chosen ? [name(chosen.start), name(chosen.end)] : null;
};
/** The sentence of a listed role, with these two dates or none. */
export const slotDatesWords = (t, chosen) => slotDatesSentence({ ...t, follows: followed(t, chosen) });
/** The member itself, all of it from the role's own ID and the two dates. */
export function slotDatesMember(slotId, chosen, allow = true) {
    const choices = slotDatesChoices.parse({
        dates: allow ? { taskId: slotDatesTaskId(slotId), record: chosen } : null,
    });
    return {
        kind: 'addBookingSlotTasks',
        slotId,
        revision: slotDatesRevision(slotId, choices),
        choices,
    };
}
/** The member for a listed role. Anything not listed is refused here. */
export function draftSlotDates(targets, choice) {
    const t = targets.find((x) => x.slotId === choice.slotId);
    if (!t)
        throw new Error(SLOT_DATES_SENTENCES.unknown);
    if (choice.action === 'stopDates') {
        if (!t.allowed)
            throw new Error(SLOT_DATES_SENTENCES.absent(t.role));
        return slotDatesMember(t.slotId, null, false);
    }
    if (t.allowed)
        throw new Error(SLOT_DATES_SENTENCES.present(t.role));
    if (t.problem)
        throw new Error(t.problem);
    const { start, end } = choice;
    if ((start === undefined) !== (end === undefined) ||
        (start !== undefined &&
            (start === end ||
                ![start, end].every((f) => t.dates.some((d) => d.id === f)))))
        throw new Error(SLOT_DATES_SENTENCES.dates(t.ownerLabel, t.dates.map((d) => d.label)));
    return slotDatesMember(t.slotId, start === undefined ? null : { start, end: end });
}
/** Writes or removes one role's Change dates. Returns the plain sentence of a
 * refusal, with the ID it is about. */
export function applySlotDates(authored, slotId, { dates }) {
    const refuse = (sentence, subject = slotId) => ({
        sentence,
        subject,
    });
    const role = rolesOf(authored).find((r) => r.slotId === slotId);
    if (!role)
        return refuse(SLOT_DATES_SENTENCES.unknown);
    const composition = role.page?.composition;
    if (!dates) {
        if (!role.task || !composition)
            return refuse(SLOT_DATES_SENTENCES.absent(role.role));
        composition.actions = rows(composition, 'actions').filter((a) => a !== role.task);
        return null;
    }
    if (dates.taskId !== slotDatesTaskId(slotId))
        return refuse(SLOT_DATES_SENTENCES.unknown, dates.taskId);
    if (role.task)
        return refuse(SLOT_DATES_SENTENCES.present(role.role));
    if (role.problem !== null)
        return refuse(role.problem);
    const ownerLabel = labelOf(authored, role.owner);
    if (dates.record &&
        (dates.record.start === dates.record.end ||
            ![dates.record.start, dates.record.end].every((f) => role.dates.some((d) => d.id === f))))
        return refuse(SLOT_DATES_SENTENCES.dates(ownerLabel, role.dates.map((d) => d.label)), dates.record.start);
    const actions = recordComposition(authored, role.page, role.owner)
        .actions;
    const at = (kind, rest) => slotId.replace(':slot.', `:${kind}.`) + '_' + rest;
    const booked = (field) => ({ source: 'booking', slotId, field });
    const inputId = at('input', 'change_dates_when');
    actions.push({
        actionId: dates.taskId,
        label: `Change dates of ${role.role}`,
        description: `Change from when until when the ${labelOf(authored, String(bookingOf(role.change).resourceEntity))} is booked for this ${ownerLabel}.`,
        conditions: [null, 'group'].map((compare) => ({
            value: booked('state'),
            operator: 'notEquals',
            compare,
        })),
        inputs: [
            {
                inputId,
                label: 'New dates',
                orderKey: 1,
                type: 'interval',
                required: true,
                periodOf: {
                    slotId,
                    ...(dates.record && { record: { ...dates.record } }),
                },
            },
        ],
        steps: [
            {
                stepId: at('step', 'change_dates'),
                operation: ref('operationReference', String(role.change.operationId)),
                bindings: [
                    {
                        path: ['recordId'],
                        value: { source: 'record', field: 'recordId' },
                    },
                    {
                        path: ['expectedRevision'],
                        value: { source: 'record', field: 'revision' },
                    },
                    { path: ['arguments', 'bookingId'], value: booked('bookingId') },
                    { path: ['arguments', 'bookingRevision'], value: booked('revision') },
                    {
                        path: ['arguments', 'interval'],
                        value: { source: 'input', inputId },
                    },
                ],
            },
        ],
        orderKey: nextOrder(actions),
    });
    return null;
}
