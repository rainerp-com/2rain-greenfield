/**
 * OUTSIDE-1, E: how long one night takes with 100,000 records that a signed rule
 * lists, each with a line and a history, and a bill issued for every tenth. Not in the suite.
 *   PATH=/tmp/fakebin:$PATH node --import tsx scripts/dev/measure-erasing-night.ts [records]
 */
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  daysFrom,
  entity,
  erasingWorld,
  JOB,
  makeErasingTables,
  TASK,
  WHAT,
} from '../../test/helpers/erasing-world.js';
import { relation } from '../../test/helpers/role-reads-fixture.js';
import { withEphemeralPostgres } from '../../test/helpers/postgres.js';

const many = Number(process.argv[2] ?? 100_000);
void withEphemeralPostgres(
  'measure-erasing',
  async ({ pool, connection }) => {
    const client = await pool.connect();
    try {
      await runMigrations(client, await loadMigrations('db/migrations'));
      await makeErasingTables(client);
    } finally {
      client.release();
    }
    const w = await erasingWorld(pool, connection);
    await w.word(true);
    await w.settings('of-the-measurement');
    await w.goLive();
    const first = await w.doneJob(daysFrom(new Date(), -100));
    const { rows } = await pool.query<{ name: string; columns: string }>(
      `SELECT c.relname AS name, string_agg(quote_ident(a.attname), ',') AS columns FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
        WHERE c.oid = (SELECT x.tableoid FROM north_star_module.${await tableOf()} x WHERE x.record_id = $1) AND a.attnum > 0 AND NOT a.attisdropped AND a.attname <> 'record_id' GROUP BY 1`,
      [first],
    );
    async function tableOf() {
      const found = await pool.query<{ name: string }>(
        `SELECT stored #>> ARRAY[$1, 'table'] AS name FROM platform.erasing_notes LIMIT 1`,
        [entity(JOB)],
      );
      return `"${found.rows[0]!.name}"`;
    }
    const { name, columns } = rows[0]!;
    // One bill and one line as the test makes them, to copy.
    const billed = await w.doneJob(daysFrom(new Date(), -100));
    await w.engineRow('open_item_issued_numbers', {
      legal_entity_id: w.west,
      record_id: billed,
      number: 'M0',
    });
    const task = await w.make(TASK, { [WHAT]: 'Paint' }, new Date(), {
      parent: first,
    });
    const others = async (table: string, not: readonly string[]) =>
      (
        await pool.query<{ columns: string }>(
          `SELECT string_agg(quote_ident(attname), ',') AS columns FROM pg_attribute WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped
              AND attgenerated = '' AND attidentity = '' AND attname <> ALL ($2)`,
          [table, not],
        )
      ).rows[0]!.columns;
    const bills = {
      table: 'open_item_issued_numbers',
      columns: await others('platform.open_item_issued_numbers', [
        'record_id',
        'number',
        'value',
      ]),
    };
    const { rows: lines } = await pool.query<{ table: string; parent: string }>(
      `SELECT stored #>> ARRAY[$1, 'table'] AS table, stored #>> ARRAY[$1, 'links', $2] AS parent FROM platform.erasing_notes LIMIT 1`,
      [entity(TASK), relation(`${TASK}_parent`)],
    );
    const line = {
      ...lines[0]!,
      columns: await others(`north_star_module."${lines[0]!.table}"`, [
        'record_id',
        lines[0]!.parent,
      ]),
    };
    const { rows: named } = await pool.query<{ columns: string }>(
      `SELECT string_agg(quote_ident(attname), ',') AS columns FROM pg_attribute WHERE attrelid = 'platform.trust_business_change_documents'::regclass
          AND attnum > 0 AND NOT attisdropped AND attgenerated = '' AND attidentity = '' AND attname NOT IN
            ('record_id','change_document_id','invocation_id','request_id','domain_event_id','outbox_id','revision')`,
    );
    const copy = await pool.connect();
    try {
      await copy.query('BEGIN');
      await copy.query('SET LOCAL session_replication_role = replica');
      await copy.query(
        `CREATE TEMP TABLE made ON COMMIT DROP AS SELECT gen_random_uuid() AS id FROM generate_series(2, ${String(many)})`,
      );
      await copy.query(
        `INSERT INTO north_star_module."${name}" (record_id, ${columns}) SELECT m.id, ${columns} FROM north_star_module."${name}" x, made m WHERE x.record_id = $1`,
        [first],
      );
      await copy.query(
        `INSERT INTO platform.trust_business_change_documents (record_id, change_document_id, invocation_id, request_id, domain_event_id, outbox_id, revision, ${named[0]!.columns})
          SELECT m.id, gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), x.revision, ${named[0]!.columns}
            FROM platform.trust_business_change_documents x, made m WHERE x.record_id = $1`,
        [first],
      );
      await copy.query(
        `INSERT INTO platform.${bills.table} (${bills.columns}, record_id, number, value) SELECT ${bills.columns}, m.id, 'M' || row_number() OVER (), 1 + row_number() OVER ()
           FROM platform.${bills.table} x, made m WHERE x.record_id = $1 AND get_byte(uuid_send(m.id), 0) < 26`,
        [billed],
      );
      await copy.query(
        `INSERT INTO north_star_module."${line.table}" (record_id, "${line.parent}", ${line.columns}) SELECT gen_random_uuid(), m.id, ${line.columns}
           FROM north_star_module."${line.table}" x, made m WHERE x.record_id = $1`,
        [task],
      );
      await copy.query('COMMIT');
    } finally {
      copy.release();
    }
    await pool.query('ANALYZE');
    const timed = async <T>(what: string, does: () => Promise<T>) => {
      const from = performance.now();
      const answer = await does();
      console.log(
        `${what}: ${((performance.now() - from) / 1000).toFixed(1)} s`,
      );
      return answer;
    };
    await timed('the preview', () => w.preview());
    await timed('written down and signed by two', () => w.holds());
    const at = new Date(Date.now() + 1000);
    console.log(
      await timed('the first night, that lists them', () => w.night(at)),
    );
    await pool.query('ANALYZE');
    for (const n of [1, 2])
      console.log(
        await timed(`night ${String(n + 1)}`, () => w.night(daysFrom(at, n))),
      );
    const { rows: listed } = await pool.query(
      'SELECT count(*)::integer AS records, count(rests)::integer AS resting, min(nights) AS nights FROM platform.erasing_list',
    );
    console.log(listed[0]);
    await w.end();
  },
  { dataSizeMegabytes: 2048 },
);
