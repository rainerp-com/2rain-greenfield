import type pg from 'pg';

const TABLE = 'public.booking_test_clock';
/** What bookings call now: `now` is the text of one SQL expression. */
const nowIs = (pool: pg.Pool, now: string) =>
  pool.query(
    `CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT ${now} $$`,
  );
export const onTestClock = (pool: pg.Pool) =>
  nowIs(pool, `instant FROM ${TABLE}`);

/** The test's clock is no table of a release, so it is put away while a design
 * is saved. It goes on saying the same moment: whether something is still under
 * way is asked before a design goes live. */
export async function withTestClockAway<T>(
  pool: pg.Pool,
  run: () => Promise<T>,
): Promise<T> {
  const { rows } = await pool.query<{ instant: Date }>(
    `SELECT instant FROM ${TABLE}`,
  );
  const { instant } = rows[0]!;
  await nowIs(pool, `timestamptz '${instant.toISOString()}'`);
  await pool.query(`DROP TABLE ${TABLE}`);
  try {
    return await run();
  } finally {
    await pool.query(`CREATE TABLE ${TABLE}(instant timestamptz NOT NULL)`);
    await pool.query(`INSERT INTO ${TABLE} VALUES ($1)`, [instant]);
    await onTestClock(pool);
  }
}
