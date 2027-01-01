/**
 * SAY-BOOK: who clocks on the made-up records of `config-booking.ts`: people
 * whose sign-in is tied to a worker, and the clock and calendar they go by.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { watchesOf, type Values } from './config-booking-world.js';
import { entity, id, operation } from './config-made-up.js';
import { booksOf } from './config-papers-world.js';
import type { ConfigDriver, ConfigWorld, Run } from './config-world.js';

export type { Values };
export function clockedOf(at: ConfigWorld, driver: ConfigDriver) {
  const { make, edit } = watchesOf(at, driver);
  const books = booksOf(at);
  const common = async (type: string, values: Values, links: Values = {}) => {
    const recordId = randomUUID();
    const known = (key: string, kind: string) => id(`${kind}.${type}_${key}`);
    const said = await driver.invoke(
      driver.owner(),
      id(`operation.${type}_create`),
      {
        recordId,
        values: Object.fromEntries(
          Object.entries(values).map(([key, one]) => [
            known(key, 'field'),
            one,
          ]),
        ),
        relations: Object.fromEntries(
          Object.entries(links).map(([key, one]) => [
            known(key, 'relation'),
            one,
          ]),
        ),
      },
      false,
    );
    assert.equal(said, 'succeeded', type);
    return recordId;
  };
  return {
    ...{ make },
    edit: (type: string, recordId: string) =>
      edit(type, recordId, { name: 'Another name' }),
    /** A clock takes no revision of its record: it changes nothing there. */
    press: async (
      type: string,
      does: string,
      recordId: string,
      given?: Values,
      who: Run = driver.owner(),
    ) =>
      driver.invoke(
        who,
        operation(`${type}_${does}`),
        {
          recordId,
          ...(does.startsWith('action_')
            ? {
                expectedRevision: (
                  await at.world.read(`custom_${type}`, recordId)
                ).revision,
              }
            : {}),
          ...(given ? { arguments: given } : {}),
        },
        false,
      ),
    /** Archived, as it stands now. */
    async putAway(type: string, recordId: string) {
      const { revision } = await at.world.read(`custom_${type}`, recordId);
      return driver.invoke(
        driver.owner(),
        operation(`${type}_archive`),
        { recordId, expectedRevision: revision },
        false,
      );
    },
    async move(type: string, does: string, recordId: string) {
      const { revision } = await at.world.read(`custom_${type}`, recordId);
      const said = await driver.invoke(
        driver.owner(),
        operation(`${type}_action_${does}`),
        { recordId, expectedRevision: revision },
        false,
      );
      assert.equal(said, 'succeeded', does);
    },
    stageOf: async (type: string, recordId: string) =>
      (await driver.stage(entity(type), recordId))!,
    /** The owner is a worker from now on, and was one all year. */
    async link(): Promise<string> {
      const party = await common('party', { number: 'W-1', name: 'Ada' });
      await common(
        'party_role',
        { kind: id('option.worker'), status: id('option.active') },
        { party },
      );
      const owner = await driver.owner()((view) =>
        Promise.resolve(view.principalId as string),
      );
      await books.trusted(
        ['SET LOCAL session_replication_role = replica', []],
        [
          `INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by,linked_at)
           VALUES (:scope,$1,$2,$3,$1,'2026-01-01T00:00:00Z')`,
          [owner, id('entity.party'), party],
        ],
      );
      return party;
    },
    /** The clock that runs on this record, as its button names it. */
    async mine(recordId: string): Promise<Values> {
      const { rows } = await at.pool.query<{ entryId: string; r: number }>(
        `SELECT entry_id::text AS "entryId", revision AS r FROM platform.time_entry_heads
          WHERE record_id = $1 AND state = 'open'`,
        [recordId],
      );
      assert.ok(rows[0], 'no clock runs');
      return { entryId: rows[0].entryId, entryRevision: rows[0].r };
    },
    /** The clock of the engine stands at this moment. */
    now: (moment: string) =>
      at.pool.query(
        `CREATE OR REPLACE FUNCTION north_star_internal.time_now() RETURNS timestamptz
           LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp
           AS $$ SELECT '${moment}'::timestamptz $$`,
      ),
    noCalendar: () => books.noCalendar(),
    /** The company keeps the clock of this place from now on. */
    zone: (name: string) =>
      books.trusted(
        ['SET LOCAL session_replication_role = replica', []],
        [
          'UPDATE platform.business_calendar_versions SET time_zone = $1',
          [name],
        ],
      ),
    async closeBooks(day: string) {
      await books.start('2026-01-01');
      await books.close(day);
    },
  };
}
