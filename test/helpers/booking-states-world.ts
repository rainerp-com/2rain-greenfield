import assert from 'node:assert/strict';
import type pg from 'pg';

import { NS } from '../agent/agent-world.js';
import type { World } from './booking-slot-ui-world.js';
import { MOVE } from './booking-states-fixture.js';

/** BOOKING-SLOT-UI-3's PostgreSQL files: the Visit's moves, its state, its
 * live bookings and a module row read by an administrator. */
const STATE_FIELD = `${NS}:derived_state_field.machine.custom_visit`;
export const move = async (
  w: World,
  recordId: string,
  verb: 'accept' | 'sign' | 'reopen',
) =>
  w.invoke(MOVE(verb), {
    recordId,
    expectedRevision: (await w.read('custom_visit', recordId)).revision,
  });
export const stateOf = async (w: World, recordId: string) =>
  (await w.read('custom_visit', recordId)).values[STATE_FIELD];
export const liveCount = (admin: pg.Pool, recordId: string) =>
  admin
    .query<{ n: number }>(
      `SELECT count(*)::int AS n FROM platform.booking_commitments c
         JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        WHERE o.record_id=$1 AND c.state IN ('hold','confirmed','inUse')`,
      [recordId],
    )
    .then((r) => r.rows[0]!.n);

/** A module row by its record ID: its table, the column holding `value`, and the row. */
export async function rowOf(admin: pg.Pool, recordId: string, value?: string) {
  for (const { t } of (
    await admin.query<{ t: string }>(
      `SELECT table_name AS t FROM information_schema.columns
        WHERE table_schema='north_star_module' AND column_name='record_id'`,
    )
  ).rows) {
    const row = (
      await admin.query<{ r: Record<string, unknown> }>(
        `SELECT to_jsonb(x) AS r FROM north_star_module."${t}" x WHERE record_id=$1`,
        [recordId],
      )
    ).rows[0]?.r;
    const column =
      row && value !== undefined
        ? Object.keys(row).find((k) => row[k] === value)
        : '';
    if (row && column !== undefined) return { table: t, column, row };
  }
  assert.fail(`no module row ${recordId} holding ${value}`);
}
