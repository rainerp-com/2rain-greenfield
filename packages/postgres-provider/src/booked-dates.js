const rows = (value, key) => {
    const found = value?.[key];
    return Array.isArray(found) ? found : [];
};
const declared = new WeakMap();
/** By record type, the dates its roles take their hours from. */
function bookedDates(view) {
    const surfaces = view.projections.surface.payload;
    const known = declared.get(surfaces);
    if (known)
        return known;
    const operations = new Map(rows(view.projections.operation.payload, 'operations').map((op) => [
        String(op.operationId),
        op,
    ]));
    /** The booking operation an action presses first. */
    const pressed = (action) => {
        const [step] = rows(action, 'steps');
        const op = operations.get(String(step?.operation?.targetId));
        return op?.lifecycle === 'active' ? op : undefined;
    };
    const changes = new Map(rows(surfaces, 'surfaces')
        .flatMap((surface) => rows(surface.composition, 'actions'))
        .flatMap((action) => {
        const booking = pressed(action)?.booking;
        return booking?.operation === 'changeInterval' &&
            rows(action, 'inputs').some((i) => i.periodOf?.record)
            ? [[String(booking.slotId), String(action.label)]]
            : [];
    }));
    const found = new Map();
    for (const surface of rows(surfaces, 'surfaces'))
        for (const action of rows(surface.composition, 'actions')) {
            const period = rows(action, 'inputs').find((i) => i.periodFrom)
                ?.periodFrom;
            const op = pressed(action);
            const booking = op?.booking;
            if (!period ||
                !op ||
                booking?.operation !== 'hold' ||
                typeof booking.ownerEntity !== 'string')
                continue;
            const of = found.get(booking.ownerEntity) ?? [];
            if (!of.some((one) => one.slotId === booking.slotId))
                of.push({
                    slotId: String(booking.slotId),
                    role: String(op.label ?? '').replace(/^Hold\s+/u, ''),
                    start: period.start,
                    end: period.end,
                    change: changes.get(String(booking.slotId)),
                });
            found.set(booking.ownerEntity, of);
        }
    declared.set(surfaces, found);
    return found;
}
/** Does this patch write a date that a role of the record takes its hours from? */
export const givesABookingItsHours = (view, entityId, patch) => (bookedDates(view).get(entityId) ?? []).some(({ start, end }) => Object.hasOwn(patch, start) || Object.hasOwn(patch, end));
/** The live bookings of one record: of these roles, or of all of them. */
export async function recordHours(client, entityId, recordId, slots) {
    const { rows: read } = await client.query('SELECT north_star_internal.booking_record_hours($1,$2,$3) AS hours', [entityId, recordId, slots]);
    return read[0].hours;
}
const minute = (value) => {
    const at = value && typeof value === 'object' && 'instant' in value
        ? value.instant
        : value;
    const ms = typeof at === 'string' ? Date.parse(at) : Number.NaN;
    return Number.isNaN(ms) ? null : Math.floor(ms / 60_000);
};
/** Why this change of a record's own dates is refused, or null. */
export async function bookedDateRefusal(client, view, entityId, recordId, prior, patch, labelOf) {
    const changed = (fieldId) => Object.hasOwn(patch, fieldId) &&
        minute(patch[fieldId]) !== minute(prior[fieldId]);
    const roles = (bookedDates(view).get(entityId) ?? []).filter(({ start, end }) => changed(start) || changed(end));
    if (!roles.length)
        return null;
    const booked = await recordHours(client, entityId, recordId, roles.map(({ slotId }) => slotId));
    for (const role of roles)
        for (const hours of booked.filter((b) => b.slotId === role.slotId))
            for (const side of ['start', 'end']) {
                const fieldId = role[side];
                if (!changed(fieldId) || minute(patch[fieldId]) === minute(hours[side]))
                    continue;
                const name = role.role || 'booking';
                return {
                    fieldId,
                    sentence: `“${labelOf(fieldId)}” is also the ${side} of this record's booking (${name}), so it does not change by itself. Nothing was saved. ${hours.state === 'inUse'
                        ? `${name} is handed over already, so what counts now is when it really comes back: record that with Return.${role.change && side === 'end' ? ` To agree another end, press “${role.change}”: it changes the booking and this date together.` : ''}`
                        : hours.state === 'noShow'
                            ? `That booking is over and nothing was handed over: if ${name} did go out, record that with Hand over first; if not, hold ${name} for the new hours first and then put the dates here to them.`
                            : role.change
                                ? `To book other hours, press “${role.change}”: it changes the booking and this date together.`
                                : `To book other hours, cancel the booking, change the dates here and hold ${name} again.`}`,
                };
            }
    return null;
}
