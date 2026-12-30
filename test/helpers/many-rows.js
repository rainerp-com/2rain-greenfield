"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.tableOf = tableOf;
exports.manyRows = manyRows;
/** The table a record stands in, and its row. */
async function tableOf(pool, recordId) {
    const { rows: tables } = await pool.query(`SELECT DISTINCT table_name AS name FROM information_schema.columns
      WHERE table_schema = 'north_star_module' AND column_name = 'record_id'`);
    for (const { name } of tables) {
        const { rows } = await pool.query(`SELECT * FROM north_star_module."${name}" WHERE record_id = $1`, [recordId]);
        if (!rows[0])
            continue;
        const { rows: columns } = await pool.query(`SELECT column_name AS name FROM information_schema.columns
        WHERE table_schema = 'north_star_module' AND table_name = $1
          AND is_generated = 'NEVER' ORDER BY ordinal_position`, [name]);
        return { name, columns: columns.map((c) => c.name), row: rows[0] };
    }
    throw new Error(`no table holds ${recordId}`);
}
/** `count` more rows like it; `set` gives a column's SQL, `n` counts from 1. */
async function manyRows(pool, { name, columns, row }, count, set = {}) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query("SET LOCAL session_replication_role = 'replica'");
        await client.query(`INSERT INTO north_star_module."${name}" (${columns.map((c) => `"${c}"`).join(', ')})
       SELECT ${columns
            .map((c) => set[c] ?? (c === 'record_id' ? 'gen_random_uuid()' : `one."${c}"`))
            .join(', ')}
         FROM north_star_module."${name}" one, generate_series(1, $1::int) n
        WHERE one.record_id = $2`, [count, row.record_id]);
        await client.query('COMMIT');
        await client.query(`ANALYZE north_star_module."${name}"`);
    }
    catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
    }
    finally {
        client.release();
    }
}
