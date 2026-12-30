import { BOOKING_USAGE_BINDING } from '../../canonical-model/src/booking.js';
import { TIME_ENTRIES_READ_BINDING } from '../../canonical-model/src/time-clock.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { zoned } from '../../runtime/src/refusal-sentences.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { bookingPlacesRead, placedRoles } from './booking-places.js';
import { anythingHeld } from './record-finish.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import { withTrustedRequestRead } from './request-context.js';
import { hasNow } from './who-has.js';
const rows = (value) => Array.isArray(value) ? value : [];
/** The read that shows a record's bookings or clocked time, if it has one. */
function blockRead(view, one) {
    const binding = one.source === 'booking'
        ? BOOKING_USAGE_BINDING
        : one.source === 'clock'
            ? TIME_ENTRIES_READ_BINDING
            : null;
    const { queries } = view.projections.query.payload;
    const found = rows(queries).find((query) => query.lifecycle === 'active' &&
        query.sourceEntityId === one.holder.entityId &&
        query.readModel?.binding === binding);
    return binding && found ? String(found.queryId) : null;
}
export function whoHasRead(pool, queries) {
    const places = bookingPlacesRead(pool, queries);
    return async (view, company, record) => {
        if (!anythingHeld(parsePinnedOperationCatalog(view.projections.operation.payload)))
            return null;
        // RENT-STOPS-1: only what is booked in a role that is collected has one.
        const place = placedRoles(view).some(({ resourceEntity }) => resourceEntity === record.entityId)
            ? (await places(view, company, record.entityId, [record.recordId], true))?.get(record.recordId)
            : undefined;
        const now = await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), (client) => hasNow(client, view.release.releaseId, record));
        const line = async (one, other) => {
            const list = blockRead(view, one);
            const allowed = one.source !== 'booking' && one.source !== 'clock'
                ? true
                : list !== null &&
                    (await queries.previewEligibility(view, list, company)) ===
                        'eligible';
            const name = allowed
                ? (await readRecordLabels(queries, view, other.entityId, [other.recordId], company)).get(other.recordId)
                : UNOPENABLE_RECORD;
            const shown = name !== UNOPENABLE_RECORD;
            return {
                other: shown ? { ...other, name } : null,
                clock: one.source === 'clock',
                forgotten: shown && one.forgotten,
                since: shown && now.zone ? zoned(one.since, now.zone) : null,
                until: shown && now.zone && one.until ? zoned(one.until, now.zone) : null,
                ...(one.line !== undefined && one.holder.recordId !== record.recordId
                    ? { line: one.line }
                    : {}),
            };
        };
        /** One line for each other record: a booking and a step may say the same of
         * one. A clock is another thing: a person booked here is also at work. */
        const lines = async (all, side) => {
            const seen = new Map();
            for (const one of all) {
                if (one.part && side === 'held')
                    continue;
                const key = `${one[side].recordId} ${String(one.source === 'clock')}`;
                const known = seen.get(key);
                // The booking knows what was agreed; it speaks for both.
                if (!known || (one.source === 'booking' && known.source !== 'booking'))
                    seen.set(key, one);
            }
            return Promise.all([...seen.values()].map((one) => line(one, one[side])));
        };
        const [who, has] = await Promise.all([
            lines(now.who, 'holder'),
            lines(now.has, 'held'),
        ]);
        return who.length || has.length || place
            ? {
                who,
                has,
                waiting: who.length ? now.waiting : 0,
                ...(place ? { place } : {}),
            }
            : null;
    };
}
