/** WORDS-PLAIN: a business in which nobody set a time zone, for as long as `run`
 * takes. Its calendar is never deleted, so the one reader of it answers nothing. */
import type { Pool } from 'pg';

export async function withoutCalendar<T>(
  /** As the owner of the database. */
  pool: Pick<Pool, 'query'>,
  run: () => Promise<T>,
): Promise<T> {
  const { rows } = await pool.query<{ said: string }>(
    `SELECT pg_get_functiondef('north_star_internal.business_calendar_at(uuid,uuid,uuid,timestamptz)'::regprocedure) AS said`,
  );
  const { said } = rows[0]!;
  const gone = said.replace('LIMIT 1', 'LIMIT 0');
  if (gone === said) throw new Error('the reader of the calendar changed');
  await pool.query(gone);
  try {
    return await run();
  } finally {
    await pool.query(said);
  }
}
