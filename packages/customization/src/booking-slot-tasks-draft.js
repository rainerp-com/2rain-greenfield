import { RECORD_ACTION_DISPLAY_LIMIT } from './apply/shared.js';
import { BookingSlotTasksDraft, BookingSlotTasksPatch, bookingTaskIds, ownerBookingsIds, slotTasksRevision, } from './booking-slot.js';
const rows = (source, key) => {
    const value = source?.[key];
    return Array.isArray(value) ? value : [];
};
const active = (row) => row !== undefined && row.lifecycle !== 'retired';
const VERBS = ['hold', 'confirm', 'cancel'];
const TASK_LABEL = { hold: 'Hold', confirm: 'Confirm', cancel: 'Cancel' };
/** The role's Hold, Confirm and Cancel operations, by verb. */
function roleOperations(source) {
    const roles = new Map();
    for (const op of rows(source, 'operations')) {
        const b = op.booking;
        if (!active(op) ||
            b?.bindingVersion !== 'booking.commitment/v1' ||
            b.kind !== 'unit' ||
            !VERBS.includes(b.operation))
            continue;
        const slotId = String(b.slotId);
        const role = roles.get(slotId) ?? { owner: String(b.ownerEntity) };
        role[b.operation] ??= op;
        roles.set(slotId, role);
    }
    return roles;
}
export function bookingSlotTasksTargets(source) {
    const entities = new Map(rows(source, 'entities').map((e) => [String(e.entityId), e]));
    const targets = [];
    for (const [slotId, role] of roleOperations(source)) {
        if (!role.hold || !role.confirm || !role.cancel)
            continue;
        const owner = role.owner;
        const local = (owner.split(':')[1] ?? '').split('.').slice(1).join('.');
        const page = rows(source, 'surfaces').find((s) => s.surfaceId === `${owner.split(':')[0]}:surface.${local}_detail` &&
            s.surfaceRole === 'record' &&
            active(s));
        if (!page)
            continue;
        const actions = rows(page.composition, 'actions');
        const missing = VERBS.filter((verb) => !actions.some((a) => a.actionId ===
            String(role[verb].operationId).replace(':operation.', ':action.')));
        if (!missing.length ||
            actions.length + missing.length > RECORD_ACTION_DISPLAY_LIMIT)
            continue;
        const hold = String(role.hold.label ?? slotId);
        targets.push({
            slotId,
            ownerEntity: owner,
            ownerLabel: String(entities.get(owner)?.label ?? owner),
            roleLabel: hold.startsWith('Hold ') ? hold.slice(5) : hold,
            missing: missing.map((verb) => TASK_LABEL[verb]),
            operationIds: {
                hold: String(role.hold.operationId),
                confirm: String(role.confirm.operationId),
                cancel: String(role.cancel.operationId),
            },
        });
    }
    return targets.sort((a, b) => `${a.ownerLabel} ${a.roleLabel}`.localeCompare(`${b.ownerLabel} ${b.roleLabel}`));
}
/**
 * The `addBookingSlotTasks` member for a listed role: the Task and read IDs
 * the role's own operations name (as `draftBookingSlotTasks` records them
 * from the change chain). Anything not listed is refused here, before apply.
 */
export function draftBookingSlotTasksChoice(targets, input) {
    const { bookingSlotTasks: choice } = BookingSlotTasksDraft.parse(input);
    if (choice.action !== 'add')
        throw new Error('Choose the stock or the exchange of a role from the listed roles.');
    const target = targets.find((t) => t.slotId === choice.slotId);
    if (!target)
        throw new Error(targets.length
            ? `Choose a listed booking role whose Tasks are missing: ${targets.map((t) => `${t.roleLabel} on ${t.ownerLabel}`).join(', ')}.`
            : 'Every booking role already has its Tasks.');
    const ids = ownerBookingsIds(target.ownerEntity);
    const choices = {
        taskIds: bookingTaskIds(target.operationIds),
        bookings: { queryId: ids.queryId, permissionId: ids.permissionId },
    };
    return BookingSlotTasksPatch.parse({
        kind: 'addBookingSlotTasks',
        slotId: target.slotId,
        revision: slotTasksRevision(target.slotId, choices),
        choices,
    });
}
/** The sentence the form shows for a role. */
export function bookingSlotTasksSentence(target) {
    return `Adds ${target.missing.join(', ')} for ${target.roleLabel} to the ${target.ownerLabel} page, so a person books it from the record. Hold takes effect when pressed; a person confirms each Confirm and Cancel. The page also gets “See ${target.ownerLabel} bookings”, a read of its bookings. The Tasks are offered in every state of the ${target.ownerLabel} until a state limit is set (limitBookingStates, built in BOOKING-SLOT-UI-3).`;
}
