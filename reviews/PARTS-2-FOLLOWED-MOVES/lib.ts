/** What the tests of this read share. Invented names and figures. */
import pg from 'pg';

import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';

const plan = async (pool: pg.Pool) =>
  (
    await pool.query<{ plan: StorageTargetPayloadV1 }>(
      'SELECT platform.document_storage(tenant_id,environment_id) AS plan FROM platform.active_release_pointers LIMIT 1',
    )
  ).rows[0]!.plan;
async function names(pool: pg.Pool) {
  const movement = (await plan(pool)).entities.find((e) => e.factStorage)!;
  const column = (name: string) =>
    movement.columns.find((x) =>
      x.canonicalFieldId?.endsWith(`:field.inventory_movement_${name}`),
    )!.physicalName;
  return {
    table: `north_star_module."${movement.physicalTableName}"`,
    company: movement.legalEntity!.column,
    item: column('item_id'),
    place: column('location_id'),
    source: column('source_id'),
    quantity: column('quantity_delta'),
    recorded: column('recorded_at'),
    effective: column('effective_at'),
    number: column('tracking_number'),
  };
}
/** What lies there is written over, as RESTATE-1 will, in ONE company. */
export async function restate(
  pool: pg.Pool,
  company: string,
  item: string,
  place: string,
  from: string | null,
  to: string | null,
  quantity: string,
) {
  const c = await names(pool);
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query("SET LOCAL session_replication_role='replica'");
    const { rows } = await db.query<{ n: string[] }>(
      "SELECT array_agg(attname::text) AS n FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''",
      [c.table],
    );
    for (const [number, sign] of [
      [from, '-'],
      [to, ''],
    ] as const) {
      const done = await db.query(
        `INSERT INTO ${c.table}(${rows[0]!.n.map((x) => `"${x}"`).join(',')}) SELECT ${rows[0]!.n
          .map((x) =>
            x === 'record_id'
              ? 'gen_random_uuid()'
              : x === c.number
                ? '$3::text'
                : x === c.source
                  ? 'gen_random_uuid()::text'
                  : x === c.quantity
                    ? '$4::numeric'
                    : x === c.recorded || x === c.effective
                      ? "date_trunc('milliseconds',clock_timestamp())"
                      : `m."${x}"`,
          )
          .join(',')} FROM ${c.table} m
         WHERE m."${c.item}"::text=$1 AND m."${c.place}"::text=$2 AND m."${c.company}"=$5 LIMIT 1`,
        [item, place, number, sign + quantity, company],
      );
      if (done.rowCount !== 1) throw new Error('nothing of it moved there');
    }
    await db.query('COMMIT');
  } finally {
    await db.query('ROLLBACK').catch(() => undefined);
    db.release();
  }
}
/** Pieces of an item in a company, by number. */
export async function under(pool: pg.Pool, company: string, item: string) {
  const c = await names(pool);
  const { rows } = await pool.query<{ n: string; q: number }>(
    `SELECT coalesce("${c.number}",'-') AS n,sum("${c.quantity}")::float8 AS q FROM ${c.table}
      WHERE "${c.company}"=$1 AND "${c.item}"::text=$2 GROUP BY 1 HAVING sum("${c.quantity}")<>0 ORDER BY 1`,
    [company, item],
  );
  return Object.fromEntries(rows.map(({ n, q }) => [n, q]));
}
/** Movements recorded after the newest row of the item that do not fit it:
 * with one of these nobody can move the item there any more. */
export async function misfits(pool: pg.Pool, company: string, item: string) {
  const c = await names(pool);
  const { rows } = await pool.query(
    `SELECT m."${c.number}" AS number,m."${c.recorded}" AS at FROM ${c.table} m JOIN LATERAL (SELECT r.state,r.changed_at FROM platform.part_rows r
        WHERE r.company_id=$1 AND r.thing_id=$2::uuid AND r.question='stock.followed' ORDER BY r.change_no DESC LIMIT 1) n ON true
      WHERE m."${c.company}"=$1 AND m."${c.item}"::text=$2::text AND m."${c.recorded}">n.changed_at AND (n.state='begun')<>(m."${c.number}" IS NOT NULL)`,
    [company, item],
  );
  return rows;
}
/** 'done', or every word of why not. */
export const said = async (run: Promise<unknown>): Promise<string> => {
  try {
    const done = (await run) as
      { kind?: string; sentence?: string } | undefined;
    return done?.kind === 'refused' ? `refused: ${done.sentence!}` : 'done';
  } catch (error) {
    const parts: string[] = [];
    for (
      let one = error as { code?: string; message?: string; cause?: unknown };
      one;
      one = one.cause as typeof one
    )
      parts.push(`${one.code ?? ''} ${one.message ?? String(one)}`);
    return parts.join(' | ');
  }
};
export const note = (what: string, value: unknown) =>
  console.log(`NOTE ${what}: ${JSON.stringify(value)}`);
/** The smallest cure of one function, tried here alone: CURE=1. */
export async function cured(pool: pg.Pool, name: string) {
  if (!process.env.CURE) return;
  const swaps: Record<string, readonly [string, string]> = {
    // The number of a unit says where it is only while its company follows the item.
    booking_kind_unstocked: [
      'AND %9$s) AS numbered',
      `AND %9$s) AND NOT EXISTS (SELECT FROM north_star_internal.item_followed(a.c,ARRAY[a.i::uuid],''infinity'') f WHERE f.answer=''none'') AS numbered`,
    ],
    stock_units_gone: [
      `AND k.number<>'''' AND NOT`,
      `AND k.number<>'''' AND NOT EXISTS (SELECT FROM north_star_internal.item_followed(u.legal_entity_id,ARRAY[u.%2$I::uuid],''infinity'') f WHERE f.answer=''none'') AND NOT`,
    ],
    own_equipment_plan: [
      `'number',was.own_number,`,
      `'number',CASE WHEN EXISTS (SELECT FROM north_star_internal.item_followed(c,ARRAY[goes_as],'infinity') f
        WHERE isfinite(f.since) AND f.since>=was.effective_at) THEN CASE WHEN u.followed THEN nullif(btrim(u.own),'') END ELSE was.own_number END,`,
    ],
  };
  const { rows } = await pool.query<{ d: string }>(
    "SELECT pg_get_functiondef(p.oid) AS d FROM pg_proc p WHERE p.proname=$1 AND p.pronamespace='north_star_internal'::regnamespace",
    [name],
  );
  const [was, becomes] = swaps[name]!;
  if (rows.length !== 1 || rows[0]!.d.split(was).length !== 2)
    throw new Error(`the text of ${name} is another`);
  await pool.query(rows[0]!.d.replace(was, () => becomes));
}
