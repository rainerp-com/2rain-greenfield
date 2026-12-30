import { bookingPlaceNames, } from '../../canonical-model/src/booking-binding-schema.js';
import { ownerBookingsQuery } from '../../runtime/src/booking-dates.js';
import { zoned } from '../../runtime/src/refusal-sentences.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { withTrustedRequestRead } from './request-context.js';
/** The roles whose booked things have a place, by the live release. */
export const placedRoles = (view) => parsePinnedOperationCatalog(view.projections.operation.payload).flatMap((op) => {
    const booking = 'booking' in op ? op.booking : undefined;
    return op.lifecycle === 'active' &&
        booking?.bindingVersion === 'booking.fulfilment/v1' &&
        booking.records === 'moments' &&
        booking.operation === 'pause'
        ? [
            {
                slotId: booking.slotId,
                ownerEntity: booking.ownerEntity,
                resourceEntity: booking.resourceEntity,
                names: bookingPlaceNames(booking),
            },
        ]
        : [];
});
/** What the database says of these records now; in the caller's transaction. */
export const readPlaces = async (client, entityId, ids) => ids.length
    ? (await client.query('SELECT record_id::text, slot_id, place, since, stopped, company::text FROM north_star_internal.booking_places($1,$2::uuid[])', [entityId, [...ids]])).rows
    : [];
/** By record, the words; null where records of this type have no place. */
export function bookingPlacesRead(pool, queries) {
    return async (view, company, entityId, ids, full = false) => {
        const roles = placedRoles(view);
        const [booked, booking] = [
            roles.filter((role) => role.resourceEntity === entityId),
            roles.filter((role) => role.ownerEntity === entityId),
        ];
        if (!booked.length && !booking.length)
            return null;
        const seen = new Map();
        // In the company whose record has it, not in that of the page: what is
        // booked may be shared by companies whose hires are their own.
        const maySee = async (ownerEntity, of) => {
            const key = `${of} ${ownerEntity}`;
            const known = seen.get(key);
            if (known !== undefined)
                return known;
            const query = ownerBookingsQuery(view, ownerEntity);
            const may = query !== null &&
                (await queries.previewEligibility(view, query, of)) ===
                    'eligible';
            seen.set(key, may);
            return may;
        };
        const { rows, zone } = await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => ({
            rows: await readPlaces(client, entityId, ids),
            zone: (await client.query('SELECT time_zone AS zone FROM platform.business_calendar_read($1)', [company])).rows[0]?.zone ?? null,
        }));
        const words = new Map();
        for (const row of rows) {
            const role = [...booked, ...booking].find(({ slotId }) => slotId === row.slot_id);
            const said = await (async () => {
                if (row.place === 'lost')
                    return booked.length ? 'Lost' : null;
                if (!role)
                    return null;
                if (!(await maySee(role.ownerEntity, row.company ?? company)))
                    return booked.includes(role) ? role.names.out : null;
                const since = (at) => at ? ` since ${zoned(at.toISOString(), zone)}` : '';
                const stopped = row.place === 'out' && row.stopped && booking.includes(role)
                    ? row.stopped <= new Date()
                        ? `, charge stopped${since(row.stopped).replace('since', 'on')}`
                        : `, charge stops on ${zoned(row.stopped.toISOString(), zone)}`
                    : '';
                return `${role.names[row.place]}${full ? since(row.since) : ''}${stopped}`;
            })();
            if (said === null)
                continue;
            const before = words.get(row.record_id);
            if (row.place !== 'lost' || before === undefined)
                words.set(row.record_id, before === undefined || before === said ? said : `${before}; ${said}`);
        }
        const [first] = booked;
        if (first)
            for (const id of ids)
                if (!words.has(id))
                    words.set(id, first.names.home);
        return words;
    };
}
