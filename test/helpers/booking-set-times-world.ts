/** ROUTES-3B on PostgreSQL: the made-up trips of place-plan-world, which book
 * two things and one who goes along as one set. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { resolveTypedEntry } from '../../packages/canonical-model/src/date-time-field.js';
import { local, MADE_UP } from './place-plan-fixture.js';
import {
  bookedSet,
  changeTimes,
  DRELL,
  followLink,
  link,
  NORP,
  QUAX,
  SET,
} from './place-plan-bookings.js';
import { COMPANY, placeRelease, placeWorld } from './place-plan-world.js';
import type { Person } from './time-clock-world.js';

export const TRIP = `custom_${local(MADE_UP.trip)}`;
const opOf = (id: string) => id.split(':operation.')[1]!;
export const ACTS = Object.fromEntries(
  Object.entries(SET.operationIds).map(([verb, id]) => [verb, opOf(id!)]),
) as Record<'hold' | 'confirm' | 'cancel' | 'changeInterval', string>;
const memberVerb = {
  hold: 'hold',
  confirm: 'confirm',
  cancel: 'cancel',
  changeInterval: 'change_interval',
} as const;
type Verb = keyof typeof memberVerb;
export const memberOp = (slotId: string, verb: Verb) =>
  `${slotId.replace(':slot.', ':operation.')}_${memberVerb[verb]}`;
/** From and until, on one day. */
export type Hours = readonly [string, string];
export interface Booked {
  readonly bookingId: string;
  readonly revision: number;
  readonly slotId: string;
  readonly state: string;
  readonly unit: string;
  readonly hours: string;
  readonly groupId: string;
}

export const setMembers: readonly unknown[] = [
  ...bookedSet,
  changeTimes(true),
  followLink(QUAX, link('Quax')),
  followLink(DRELL, link('Drell'), true),
];
export async function setTimesWorld(name: string, ...more: unknown[]) {
  const w = await placeWorld(name, placeRelease(...setMembers, ...more));
  const { rows: zones } = await w.admin.query<{ zone: string }>(
    'SELECT time_zone AS zone FROM platform.business_calendar_versions LIMIT 1',
  );
  const { zone } = zones[0]!;
  const calendar = async () =>
    (
      await w.admin.query<{ id: string; version: number }>(
        'SELECT calendar_id AS id, version FROM north_star_internal.business_calendar_at($1,$2,$3,clock_timestamp())',
        [w.tenant, w.environment, COMPANY],
      )
    ).rows[0]!;
  const day = await w.day(5);
  const interval = ([from, until]: Hours) => {
    const at = (clock: string) => {
      const found = resolveTypedEntry(`${day}T${clock}`, zone);
      assert.equal(found.status, 'resolved');
      return (found as { instant: string }).instant;
    };
    return {
      interval: {
        kind: 'time',
        start: `${day}T${from}`,
        end: `${day}T${until}`,
      },
      reviewed: { start: at(from), end: at(until) },
    };
  };
  /** What is booked by a trip now, in the order of its roles. */
  const booked = async (trip: string): Promise<Booked[]> =>
    (
      await w.admin.query<Booked>(
        `SELECT c.booking_id AS "bookingId", c.revision, c.slot_id AS "slotId", c.state, d.record_id AS unit,
                c.group_id AS "groupId",
                to_char(lower(c.agreed_interval) AT TIME ZONE $2, 'HH24:MI') || '-' || to_char(upper(c.agreed_interval) AT TIME ZONE $2, 'HH24:MI') AS hours
           FROM platform.booking_commitments c
           JOIN platform.booking_owner_cursors o USING (owner_key)
           JOIN platform.booking_resources d ON d.resource_key = c.resource_key
          WHERE o.record_id = $1 ORDER BY c.slot_id, c.booking_id`,
        [trip, zone],
      )
    ).rows;
  const live = async (trip: string) =>
    (await booked(trip)).filter(({ state }) =>
      ['hold', 'confirmed'].includes(state),
    );
  const revision = async (trip: string) =>
    (await w.get(w.ana, TRIP, trip))!.revision;
  const hold = async (
    trip: string,
    all: Readonly<Record<string, readonly [string, Hours]>>,
    who: Person = w.ana,
  ) => {
    const expected = await revision(trip);
    return w.invokeAs(who, ACTS.hold, {
      recordId: trip,
      expectedRevision: expected,
      arguments: {
        companyId: COMPANY,
        calendar: await calendar(),
        members: Object.entries(all).map(([slotId, [unit, hours]]) => ({
          operationId: memberOp(slotId, 'hold'),
          recordId: trip,
          expectedOwnerRevision: expected,
          resourceId: unit,
          quantity: '1',
          ...interval(hours),
        })),
      },
    });
  };
  /** Confirm, cancel, or new times for each role. */
  const change = async (
    trip: string,
    verb: Exclude<Verb, 'hold'>,
    {
      times = {},
      who = w.ana,
      key = randomUUID(),
      more = {},
      members,
    }: {
      readonly times?: Readonly<Record<string, Hours>>;
      readonly who?: Person;
      readonly key?: string;
      readonly more?: Readonly<Record<string, unknown>>;
      /** As read before, else as they stand. */
      readonly members?: readonly Booked[];
    } = {},
  ) => {
    const expected = await revision(trip);
    const all = members ?? (await live(trip));
    return w.invokeAs(
      who,
      ACTS[verb],
      {
        recordId: trip,
        expectedRevision: expected,
        arguments: {
          companyId: COMPANY,
          groupId: all[0]!.groupId,
          ...more,
          members: all.map((one) => ({
            operationId: memberOp(one.slotId, verb),
            recordId: trip,
            expectedOwnerRevision: expected,
            bookingId: one.bookingId,
            bookingRevision: one.revision,
            ...(verb === 'changeInterval' &&
              interval(times[one.slotId] ?? times.all!)),
          })),
        },
      },
      key,
    );
  };
  /** Another record behind a link, as an import or an older page writes it. */
  const linkTo = async (trip: string, like: string, now: string) => {
    const { name, id, row } = await w.stored(trip);
    const [column] = Object.entries(row).find(([, value]) => value === like)!;
    await w.admin.query(
      `UPDATE north_star_module."${name}" SET "${column}" = $2 WHERE "${id}" = $1`,
      [trip, now],
    );
  };
  const quax = (label: string) =>
    w.make(`${MADE_UP.trip} things`, { name: label, carries: '10' });
  const norp = (label: string) => w.make('Norps', { name: label });
  const flim = (label: string, links: Record<string, string>) =>
    w.make(MADE_UP.trip, { name: label }, links);
  /** What a refusal is told by. */
  const refused = async (work: Promise<unknown>) => {
    try {
      await work;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
    return 'succeeded';
  };
  return {
    ...w,
    zone,
    dayOf: day,
    booked,
    live,
    hold,
    change,
    linkTo,
    quax,
    norp,
    flim,
    refused,
    revision,
  };
}
export type SetTimesWorld = Awaited<ReturnType<typeof setTimesWorld>>;
export { DRELL, NORP, QUAX, SET };
