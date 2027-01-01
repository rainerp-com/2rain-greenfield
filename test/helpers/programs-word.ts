/**
 * PROGRAMS-SIGNED-1: the word `programs` of `code_open`, on in one test database.
 * This is all that the migration which opens companies' programs would do there;
 * no login of the application can (`staff-workflow-decision`). No test may write
 * a second way.
 */
import assert from 'node:assert/strict';
import type { Pool, PoolClient } from 'pg';

const SHUT = `WHEN 'programs' THEN NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot')`;
const OPEN = `WHEN 'programs' THEN true`;

async function swap(db: Pool | PoolClient, was: string, becomes: string) {
  const { rows } = await db.query<{ said: string }>(
    `SELECT pg_get_functiondef('north_star_internal.code_open(text)'::regprocedure) AS said`,
  );
  const { said } = rows[0]!;
  if (said.includes(becomes)) return;
  assert.equal(said.split(was).length, 2, 'the word is written another way');
  await db.query(said.replace(was, () => becomes));
}
export const openPrograms = (db: Pool | PoolClient) => swap(db, SHUT, OPEN);
export const closePrograms = (db: Pool | PoolClient) => swap(db, OPEN, SHUT);

/** `work` in this very store as the real sign-in has it, claimed for staff; then
 * it is the demo's again. */
export async function inSignedStore(db: Pool, work: () => Promise<void>) {
  const claimed = (mode: string) =>
    db.query(`DO $$ BEGIN SET LOCAL session_replication_role='replica';
      DELETE FROM north_star_internal.staff_store_mode;
      INSERT INTO north_star_internal.staff_store_mode(mode) VALUES ('${mode}'); END $$`);
  await claimed('pilot');
  try {
    await work();
  } finally {
    await closePrograms(db);
    await claimed('demo');
  }
}
