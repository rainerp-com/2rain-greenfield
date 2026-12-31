/**
 * SAY-BOOK: who makes and presses the made-up bookings of `config-booking.ts`,
 * at the gateway; each time is one of the business calendar.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { entity, field, operation, relation } from './config-made-up.js';
import { booksOf } from './config-papers-world.js';
import { slotOf } from './config-booking.js';
import type { ConfigDriver, ConfigWorld, Run } from './config-world.js';

export type Values = Record<string, ImmutableJsonValue>;
const DAY = 86_400_000;
/** The hour of a day that is so many days away. */
export const hour = (days: number, at = '10:00') =>
  `${new Date(Date.now() + days * DAY).toISOString().slice(0, 10)}T${at}`;
export const hours = (
  days: number,
  from = '10:00',
  to = '12:00',
  until = days,
) => ({
  ...{ kind: 'time', start: hour(days, from), end: hour(until, to) },
});
/** From this very moment, as the engine reads its own clock. */
export const fromNow = (until = 2) => ({ kind: 'now', end: hour(until) });

export interface Booked {
  readonly bookingId: string;
  readonly bookingRevision: number;
  readonly state: string;
}
/** The states of the engine, as the statement calls them. */
const STANDS: Readonly<Record<string, string>> = {
  ...{ hold: 'held', confirmed: 'confirmed', inUse: 'out' },
  ...{ returned: 'back', cancelled: 'off' },
};
export function watchesOf(at: ConfigWorld, driver: ConfigDriver) {
  const make = async (
    type: string,
    values: Values = {},
    links: Readonly<Record<string, string>> = {},
    who: Run = driver.owner(),
  ): Promise<string> => {
    const recordId = randomUUID();
    const said = await driver.invoke(
      who,
      operation(`${type}_create`),
      {
        ...{ recordId, legalEntityId: COMPANY },
        values: Object.fromEntries(
          Object.entries({ name: `A ${type}`, ...values }).map(([key, one]) => [
            field(`${type}_${key}`),
            one,
          ]),
        ),
        relations: Object.fromEntries(
          Object.entries(links).map(([key, to]) => [
            relation(`${type}_${key}`),
            to,
          ]),
        ),
      },
      false,
    );
    assert.equal(said, 'succeeded', type);
    return recordId;
  };
  const revision = async (type: string, recordId: string) =>
    (await at.world.read(`custom_${type}`, recordId)).revision;
  /** The last booking of a record in a role. */
  const booked = async (
    owner: string,
    type: string,
    role: string,
  ): Promise<Booked> => {
    const { rows } = await at.pool.query<Booked>(
      `SELECT f.booking_id::text AS "bookingId", f.revision AS "bookingRevision", f.state
           FROM platform.booking_commitments f JOIN platform.booking_owner_cursors o USING (owner_key)
          WHERE o.record_id = $1 AND f.slot_id = $2
          ORDER BY (f.state IN ('hold','confirmed','inUse')) DESC, f.revision DESC LIMIT 1`,
      [owner, slotOf(type, role)],
    );
    assert.ok(rows[0], 'nothing is booked');
    return rows[0];
  };
  /** Presses one operation on a record, as it stands now. */
  const press = async (
    type: string,
    does: string,
    recordId: string,
    given?: Values,
    who: Run = driver.owner(),
  ): Promise<string> =>
    driver.invoke(
      who,
      operation(`${type}_${does}`),
      {
        ...{ recordId, expectedRevision: await revision(type, recordId) },
        ...(given ? { arguments: given } : {}),
      },
      false,
    );
  return {
    ...{ make, press, booked },
    stage: (type: string, recordId: string) =>
      driver.stage(entity(type), recordId),
    /** Where the booking stands that an act is about, by the name that the
     * statement gives it. */
    async bookingStage(type: string, does: string, owner: string) {
      const role = does.split('_')[0]!;
      const { state } = await booked(owner, type, role);
      return `${slotOf(type, role)} ${STANDS[state]!}`;
    },
    /** Nobody ever said where the business is. */
    noZone: () =>
      booksOf(at).trusted(
        ['SET LOCAL session_replication_role = replica', []],
        ['DELETE FROM platform.inventory_tenant_calendars', []],
      ),
    /** The business keeps the clock of this place from now on. */
    zone: (name: string) =>
      booksOf(at).trusted(
        ['SET LOCAL session_replication_role = replica', []],
        [
          'UPDATE platform.inventory_tenant_calendars SET time_zone = $1',
          [name],
        ],
      ),
  };
}
