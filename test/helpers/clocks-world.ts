/** CLOCKS-1: a time world in Denver, whose people were linked long before. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { withRunningClocks } from '../../packages/canonical-model/src/time-totals.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, NS, type DemoActor } from '../agent/agent-world.js';
import { timeWorld, type Person, type TimeWorld } from './time-clock-world.js';
import { GET, GET_SCOPE } from './time-totals-fixture.js';

export async function clocksWorld(name: string, release: unknown) {
  const w = await timeWorld(name, release);
  await w.link(w.ana);
  await w.link(w.ben);
  const client = await w.admin.connect();
  try {
    await client.query('BEGIN');
    // A link is append-only, so the test turns its guard off once.
    await client.query("SET LOCAL session_replication_role='replica'");
    await client.query(
      "UPDATE platform.staff_record_links SET linked_at='2024-01-01T00:00:00Z' WHERE tenant_id=$1 AND unlinked_at IS NULL",
      [w.tenant],
    );
    const calendar = randomUUID();
    await client.query(
      'INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES($1,$2,$3,$4)',
      [calendar, w.tenant, w.environment, COMPANY],
    );
    await client.query(
      "INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary) VALUES($1,$2,1,'2000-01-01T00:00:00Z','America/Denver','00:00')",
      [w.tenant, calendar],
    );
    await client.query('COMMIT');
  } finally {
    client.release();
  }
  const readIn = async (
    view: RequestRuntimeView,
    local: string,
    recordId: string,
  ) => {
    const result = await w.world.runtime.queryGateway.invoke(view, {
      schemaVersion: 'northstar.semantic-query-request/v1',
      queryId: GET(local),
      arguments: { recordId, [GET_SCOPE(local)]: COMPANY },
    } as never);
    const record = result.records[0]!;
    return {
      record,
      ended: record.values as Record<string, unknown>,
      shown: withRunningClocks(record).values as Record<string, unknown>,
    };
  };
  const entryRows = async (who: Person) =>
    (
      await w.admin.query<{
        entry_id: string;
        revision: number;
        state: string;
        is_day: boolean;
        record_id: string;
        from: string;
        to: string | null;
      }>(
        `SELECT entry_id, revision, state, is_day, record_id,
                to_char(started_at AT TIME ZONE 'America/Denver','YYYY-MM-DD HH24:MI') AS from,
                to_char(ended_at AT TIME ZONE 'America/Denver','YYYY-MM-DD HH24:MI') AS to
           FROM platform.time_entry_heads
          WHERE (tenant_id,principal_id)=($1,$2) AND state<>'void' ORDER BY started_at, is_day DESC`,
        [w.tenant, who.principal],
      )
    ).rows;
  return {
    w,
    entryRows,
    /** The person's days that began on or after this day, from and to. */
    days: async (who: Person, since: string) =>
      (await entryRows(who))
        .filter((one) => one.is_day && one.from >= since)
        .map(({ from, to }) => [from, to]),
    /** Ends the person's open clock of this sort through their own clock. */
    stop: async (who: Person, day: boolean, jobToo = false) => {
      const open = (await entryRows(who)).find(
        (one) => one.state === 'open' && one.is_day === day,
      );
      assert.ok(open, 'no such clock runs');
      return w.run(who.actor, (view) =>
        w.world.runtime.timeClock.ownClockOut(view, {
          entryId: open.entry_id,
          entryRevision: open.revision,
          ...(jobToo && { jobToo }),
        }),
      );
    },
    /** A record as the pages show it, and what has ended. */
    read: (actor: DemoActor, local: string, recordId: string) =>
      w.run(actor, (view) => readIn(view, local, recordId)),
    /** The same inside a request of the caller's. */
    readIn,
    /** Names work on a record while clocking in. */
    name: (
      who: Person,
      local: string,
      on: string,
      text: string,
      key?: string,
    ) => w.invoke(who.actor, `${local}_clock_in`, { named: { on, text } }, key),
    correct: async (
      who: Person,
      local: string,
      recordId: string,
      act: 'correct' | 'add' | 'remove',
      asked: Record<string, unknown>,
    ) => {
      const done = await w.invoke(who.actor, `${local}_correct_time`, {
        recordId,
        arguments: { act, reason: 'Wrong button', ...asked },
      });
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    },
  };
}
export type ClocksWorld = Awaited<ReturnType<typeof clocksWorld>>;
/** An instant of Denver's summer (six hours behind) or winter (seven). */
export const at = (day: string, time: string, offset = '-06:00') =>
  new Date(`${day}T${time}:00${offset}`).toISOString();
export const field = (local: string, name: string) =>
  `${NS}:field.${local}_${name}`;
