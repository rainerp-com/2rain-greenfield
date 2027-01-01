/**
 * SAY-BOOK: who makes and presses the made-up bookings of `config-booking.ts`,
 * at the gateway; each time is one of the business calendar.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { WayStep } from '../../packages/canonical-model/src/config-walk.js';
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
/** How many minutes it is until then, in the zone of the business. */
export const hoursUntil = (days: number, at = '10:30') =>
  Math.round((Date.parse(`${hour(days, at)}:00-06:00`) - Date.now()) / 60_000);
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
          Object.entries({
            ...(type.endsWith('_lines') ? {} : { name: `A ${type}` }),
            ...values,
          }).map(([key, one]) => [field(`${type}_${key}`), one]),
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
          ORDER BY (f.state IN ('hold','confirmed','inUse')) DESC,
              (SELECT max(h.recorded_at) FROM platform.booking_history h WHERE h.booking_id = f.booking_id AND h.revision = 1) DESC LIMIT 1`,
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
  /** What the button of an act on a booking gives by itself. */
  const pin = async (
    owner: string,
    type: string,
    role: string,
  ): Promise<Values> => {
    const { bookingId, bookingRevision } = await booked(owner, type, role);
    return { bookingId, bookingRevision };
  };
  /** What the button of an entry gives: the last one that stands, by its kind
   * and by what it was about. */
  const entry = async (
    owner: string,
    type: string,
    role: string,
    kind: 'use' | 'pause' = 'use',
  ): Promise<Values> => {
    const { bookingId, bookingRevision } = await booked(owner, type, role);
    const { rows } = await at.pool.query<{ e: string; r: number }>(
      `SELECT * FROM (SELECT DISTINCT ON (evidence_id) evidence_id::text AS e, revision AS r, voided, effective_start AS at
           FROM platform.booking_use_revisions WHERE booking_id = $1 AND evidence_kind = $2
          ORDER BY evidence_id, revision DESC) x WHERE NOT voided ORDER BY at DESC LIMIT 1`,
      [bookingId, kind],
    );
    assert.ok(rows[0], `no ${kind} is recorded`);
    return {
      ...{ bookingId, bookingRevision },
      ...{ evidenceId: rows[0].e, evidenceRevision: rows[0].r },
    };
  };
  return {
    ...{ make, press, booked, pin, entry },
    async edit(type: string, recordId: string, values: Values) {
      const said = await driver.invoke(
        driver.owner(),
        operation(`${type}_update`),
        {
          ...{ recordId, expectedRevision: await revision(type, recordId) },
          patch: Object.fromEntries(
            Object.entries(values).map(([key, one]) => [
              field(`${type}_${key}`),
              one,
            ]),
          ),
        },
        false,
      );
      assert.equal(said, 'succeeded', type);
    },
    stage: (type: string, recordId: string) =>
      driver.stage(entity(type), recordId),
    /** Where the booking stands that an act is about, by the name that the
     * statement gives it. */
    async bookingStage(type: string, does: string, owner: string) {
      const role = does.split('_')[0]!;
      const { state } = await booked(owner, type, role);
      return `${slotOf(type, role)} ${STANDS[state]!}`;
    },
    /** The booking engine reads a clock that is so many minutes on. */
    later: (minutes: number) =>
      at.pool.query(
        `CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz
           LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp
           AS $$ SELECT clock_timestamp() + interval '${String(minutes)} minutes' $$`,
      ),
    /** Presses a way of the check: a thing is made where one is booked. */
    async walk(
      way: readonly WayStep[],
      thing: () => Promise<string>,
    ): Promise<string | null> {
      const records = new Map<string, string>();
      for (const { act, record, entityId } of way) {
        const type = entityId.split('custom_')[1]!;
        if (act.makes) {
          records.set(record, await make(type));
          continue;
        }
        const id = records.get(record)!;
        const [, role, does] =
          /^([a-z]+)_(\w+)$/u.exec(act.actId.split(`custom_${type}_`)[1]!) ??
          [];
        const pinned = () => pin(id, type, role!);
        const why = { reason: 'So it was' };
        const given: Readonly<Record<string, () => Promise<Values>>> = {
          hold: async () => ({
            ...{ resourceId: await thing(), quantity: '1' },
            interval: fromNow(),
          }),
          change_interval: async () => ({
            ...(await pinned()),
            interval: fromNow(4),
          }),
          exchange: async () => ({
            ...{ ...(await pinned()), ...why },
            replacementResourceId: await thing(),
          }),
          down: async () => ({
            ...{ ...(await pinned()), ...why },
            pauseReason: 'serviceInterrupted',
          }),
          charge_stop: async () => ({
            ...{ ...(await pinned()), ...why },
            pauseReason: 'operatorRequested',
          }),
          collected: async () => ({
            ...{ ...(await pinned()), pauseReason: 'collected' },
          }),
          down_undo: async () => ({
            ...{ ...(await entry(id, type, role!, 'pause')), ...why },
            void: true,
          }),
          correct_moment: async () => ({
            ...{ ...(await entry(id, type, role!, 'pause')), ...why },
            void: true,
          }),
          correct: async () => ({
            ...{ ...(await entry(id, type, role!)), ...why },
            takeBack: true,
          }),
        };
        const said =
          does === undefined
            ? await driver.invoke(
                driver.owner(),
                act.actId,
                {
                  ...{
                    recordId: id,
                    expectedRevision: await revision(type, id),
                  },
                  patch: { [field(`${type}_name`)]: 'Another name' },
                },
                false,
              )
            : await press(
                type,
                `${role!}_${does}`,
                id,
                await (given[does] ?? pinned)(),
              );
        if (said !== 'succeeded') return `“${act.label}”: ${said}`;
      }
      return null;
    },
    /** Nobody ever said where the business is (0479: its own calendar is read). */
    noZone: () =>
      booksOf(at).trusted(
        ['SET LOCAL session_replication_role = replica', []],
        ['DELETE FROM platform.business_calendar_versions', []],
      ),
    /** The business keeps the clock of this place from now on. */
    zone: (name: string) =>
      booksOf(at).trusted(
        ['SET LOCAL session_replication_role = replica', []],
        [
          'UPDATE platform.business_calendar_versions SET time_zone = $1',
          [name],
        ],
      ),
  };
}
