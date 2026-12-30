import { boundFollowersOf } from '../../canonical-model/src/record-follower.js';
const BOOKING_USAGE_BINDING = 'northstar.booking:protocol.owner_usage_v1';
/** HIRE-CORRECT-1: the two dates of the record that follow the booking of a
 * role, as the live release says on its Change dates; null when none do. */
export function ownerDatesOf(view, slotId) {
    const { surfaces } = view.projections.surface.payload;
    return ((surfaces ?? [])
        .flatMap((surface) => surface.composition?.actions ?? [])
        .flatMap((action) => action.inputs ?? [])
        .find((input) => input.periodOf?.slotId === slotId)?.periodOf?.record ??
        null);
}
/**
 * HIRE-CORRECT-1: the other roles of a record that are booked by one of these
 * dates of it: their Hold takes its hours from it, or their own Change dates
 * writes it. Moving the dates for one booking would leave theirs behind.
 */
export function rolesByDates(view, slotId, fieldIds) {
    const { operations } = view.projections.operation.payload;
    const slotOf = new Map((operations ?? []).flatMap((op) => op.booking?.slotId ? [[op.operationId, op.booking.slotId]] : []));
    const { surfaces } = view.projections.surface.payload;
    return new Set((surfaces ?? [])
        .flatMap((surface) => surface.composition?.actions ?? [])
        .flatMap((action) => {
        const slot = slotOf.get(action.steps?.[0]?.operation.targetId ?? '');
        return slot &&
            slot !== slotId &&
            (action.inputs ?? []).some((input) => [input.periodFrom, input.periodOf?.record].some((pair) => pair &&
                fieldIds.some((f) => f === pair.start || f === pair.end)))
            ? [slot]
            : [];
    }));
}
/** The owner's one bookings read (§3.2.1); the compiler requires exactly one. */
export function ownerBookingsQuery(view, ownerEntity) {
    const payload = view.projections.query.payload;
    const queries = Array.isArray(payload.queries)
        ? payload.queries
        : [];
    const ids = queries
        .filter((q) => q.lifecycle === 'active' &&
        q.sourceEntityId === ownerEntity &&
        q.queryType === 'get' &&
        q.readModel?.binding ===
            BOOKING_USAGE_BINDING)
        .map((q) => String(q.queryId));
    return ids.length === 1 ? ids[0] : null;
}
/** RECORD-FOLLOWS-2: the type whose record a Change dates writes with its
 * booking, by its own Edit; undefined for every other operation. */
export const datedOwner = (view, definition) => {
    const { booking } = definition;
    // GOING-OUT-1: a hand-over after the booked end changes them as well.
    return (booking?.operation === 'changeInterval' ||
        (booking?.operation === 'start' && booking.lateEnd)) &&
        booking.slotId &&
        ownerDatesOf(view, booking.slotId)
        ? booking.ownerEntity
        : undefined;
};
/** RENT-STOPS-1: the type of the record whose stop, or what stands of it, a
 * press on its booking may change, where a record that follows it is needed on
 * that day; undefined for every other operation. `posts`: whether the press
 * moves stock with it, so that nothing else is done in its commit. */
export function followedStop(view, definition, posts) {
    const { booking } = definition;
    return booking?.ownerEntity !== undefined &&
        (booking.stock !== undefined) === posts &&
        ['start', 'return', 'pause', 'resume', 'correctActuals'].includes(booking.operation ?? '') &&
        boundFollowersOf(view.projections.surface.payload).some(({ date }) => date?.stopOf !== undefined && date.stopOf === booking.slotId)
        ? booking.ownerEntity
        : undefined;
}
/** HIRE-CORRECT-1: what that update is asked: these values on this record. */
export const ownerDatesInput = (values, recordId, expectedRevision) => ({ recordId, expectedRevision, patch: { ...values } });
