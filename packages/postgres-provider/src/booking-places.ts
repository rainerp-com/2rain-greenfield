/**
 * RENT-STOPS-1: where what is booked is now, in the company's own words: with
 * the one who has it, on its way back, or where it is kept. One read for the
 * page of a unit, its list, the list of the records that booked it, the
 * calendar and the list of what is late. Only a role that is collected before
 * its return (`records: moments`) has places, so no other company reads any.
 *
 * It names nobody. That something is on its way back, and since when, is told
 * only to who may read the bookings of the record that has it, in the company
 * of that record; anybody else reads no more than that it is out.
 */
import type { Pool, PoolClient } from 'pg';

import {
  bookingPlaceNames,
  type BookingPlaceNames,
} from '../../canonical-model/src/booking-binding-schema.js';
import { ownerBookingsQuery } from '../../runtime/src/booking-dates.js';
import { zoned } from '../../runtime/src/refusal-sentences.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { withTrustedRequestRead } from './request-context.js';

export interface PlacedRole {
  readonly slotId: string;
  readonly ownerEntity: string;
  readonly resourceEntity: string;
  readonly names: BookingPlaceNames;
}
/** The roles whose booked things have a place, by the live release. */
export const placedRoles = (
  view: Pick<RequestRuntimeView, 'projections'>,
): readonly PlacedRole[] =>
  parsePinnedOperationCatalog(view.projections.operation.payload).flatMap(
    (op) => {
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
    },
  );

interface PlaceRow {
  readonly record_id: string;
  readonly slot_id: string | null;
  readonly place: 'out' | 'onTheWay' | 'lost';
  readonly since: Date | null;
  readonly stopped: Date | null;
  /** Whose record has it; null where that type is shared. */
  readonly company: string | null;
}
/** What the database says of these records now; in the caller's transaction. */
export const readPlaces = async (
  client: PoolClient,
  entityId: string,
  ids: readonly string[],
): Promise<readonly PlaceRow[]> =>
  ids.length
    ? (
        await client.query<PlaceRow>(
          'SELECT record_id::text, slot_id, place, since, stopped, company::text FROM north_star_internal.booking_places($1,$2::uuid[])',
          [entityId, [...ids]],
        )
      ).rows
    : [];

export type PlaceWords = ReadonlyMap<string, string>;
export type BookingPlaces = (
  view: RequestRuntimeView,
  company: string,
  entityId: string,
  ids: readonly string[],
  /** Also since when, as one record's page says it. */
  full?: boolean,
) => Promise<PlaceWords | null>;

/** By record, the words; null where records of this type have no place. */
export function bookingPlacesRead(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
): BookingPlaces {
  return async (view, company, entityId, ids, full = false) => {
    const roles = placedRoles(view);
    const [booked, booking] = [
      roles.filter((role) => role.resourceEntity === entityId),
      roles.filter((role) => role.ownerEntity === entityId),
    ];
    if (!booked.length && !booking.length) return null;
    const seen = new Map<string, boolean>();
    // In the company whose record has it, not in that of the page: what is
    // booked may be shared by companies whose hires are their own.
    const maySee = async (ownerEntity: string, of: string) => {
      const key = `${of} ${ownerEntity}`;
      const known = seen.get(key);
      if (known !== undefined) return known;
      const query = ownerBookingsQuery(view, ownerEntity);
      const may =
        query !== null &&
        (await queries.previewEligibility(view as never, query, of)) ===
          'eligible';
      seen.set(key, may);
      return may;
    };
    const { rows, zone } = await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) => ({
        rows: await readPlaces(client, entityId, ids),
        zone:
          (
            await client.query<{ zone: string | null }>(
              'SELECT time_zone AS zone FROM platform.business_calendar_read($1)',
              [company],
            )
          ).rows[0]?.zone ?? null,
      }),
    );
    const words = new Map<string, string>();
    for (const row of rows) {
      const role = [...booked, ...booking].find(
        ({ slotId }) => slotId === row.slot_id,
      );
      const said = await (async () => {
        if (row.place === 'lost') return booked.length ? 'Lost' : null;
        if (!role) return null;
        if (!(await maySee(role.ownerEntity, row.company ?? company)))
          return booked.includes(role) ? role.names.out : null;
        const since = (at: Date | null) =>
          at ? ` since ${zoned(at.toISOString(), zone)}` : '';
        const stopped =
          row.place === 'out' && row.stopped && booking.includes(role)
            ? row.stopped <= new Date()
              ? `, charge stopped${since(row.stopped).replace('since', 'on')}`
              : `, charge stops on ${zoned(row.stopped.toISOString(), zone)}`
            : '';
        return `${role.names[row.place]}${full ? since(row.since) : ''}${stopped}`;
      })();
      if (said === null) continue;
      const before = words.get(row.record_id);
      if (row.place !== 'lost' || before === undefined)
        words.set(
          row.record_id,
          before === undefined || before === said ? said : `${before}; ${said}`,
        );
    }
    const [first] = booked;
    if (first)
      for (const id of ids) if (!words.has(id)) words.set(id, first.names.home);
    return words;
  };
}
