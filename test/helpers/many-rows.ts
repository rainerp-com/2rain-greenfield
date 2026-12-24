import type pg from 'pg';

/**
 * A record made in the ordinary way, many times over: a big table for a test,
 * without a big test. Written past the runtime by the database's owner, so its
 * triggers and links are off for the copy.
 */
export interface RowTable {
  readonly name: string;
  /** Columns a person or the server fills, not the computed ones. */
  readonly columns: readonly string[];
  readonly row: Readonly<Record<string, unknown>>;
}

/** The table a record stands in, and its row. */
export async function tableOf(
  pool: pg.Pool,
  recordId: string,
): Promise<RowTable> {
  const { rows: tables } = await pool.query<{ name: string }>(
    `SELECT DISTINCT table_name AS name FROM information_schema.columns
      WHERE table_schema = 'north_star_module' AND column_name = 'record_id'`,
  );
  for (const { name } of tables) {
    const { rows } = await pool.query<Record<string, unknown>>(
      `SELECT * FROM north_star_module."${name}" WHERE record_id = $1`,
      [recordId],
    );
    if (!rows[0]) continue;
    const { rows: columns } = await pool.query<{ name: string }>(
      `SELECT column_name AS name FROM information_schema.columns
        WHERE table_schema = 'north_star_module' AND table_name = $1
          AND is_generated = 'NEVER' ORDER BY ordinal_position`,
      [name],
    );
    return { name, columns: columns.map((c) => c.name), row: rows[0] };
  }
  throw new Error(`no table holds ${recordId}`);
}

/** `count` more rows like it; `set` gives a column's SQL, `n` counts from 1. */
export async function manyRows(
  pool: pg.Pool,
  { name, columns, row }: RowTable,
  count: number,
  set: Readonly<Record<string, string>> = {},
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL session_replication_role = 'replica'");
    await client.query(
      `INSERT INTO north_star_module."${name}" (${columns.map((c) => `"${c}"`).join(', ')})
       SELECT ${columns
         .map(
           (c) =>
             set[c] ?? (c === 'record_id' ? 'gen_random_uuid()' : `one."${c}"`),
         )
         .join(', ')}
         FROM north_star_module."${name}" one, generate_series(1, $1::int) n
        WHERE one.record_id = $2`,
      [count, row.record_id],
    );
    await client.query('COMMIT');
    await client.query(`ANALYZE north_star_module."${name}"`);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
