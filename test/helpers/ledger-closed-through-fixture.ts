import pg from 'pg';

/**
 * An owner fixture that sets a company's books closed-through date with no
 * Close behind it. Since CLOSE-1 the column itself refuses any move that is not
 * the second half of a boundary event of the same transaction
 * (`ledger_companies_closed_through_audited`), and fixtures that reset the date
 * to NULL cannot be expressed as an event at all. The statement therefore runs
 * with `session_replication_role = replica`, which skips ordinary triggers and
 * which only a superuser may set: no runtime role can take this path.
 */
export async function setClosedThroughAsOwner(
  db: pg.Pool | pg.PoolClient,
  sql: string,
  params: readonly unknown[],
): Promise<void> {
  const client = db instanceof pg.Pool ? await db.connect() : db;
  try {
    await client.query('SET session_replication_role = replica');
    try {
      await client.query(sql, [...params]);
    } finally {
      await client.query('RESET session_replication_role');
    }
  } finally {
    if (db instanceof pg.Pool) (client as pg.PoolClient).release();
  }
}
