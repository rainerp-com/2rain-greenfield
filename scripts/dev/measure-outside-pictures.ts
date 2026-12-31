/**
 * OUTSIDE-1, the pictures: how long the staff worker's looks for small copies
 * take at a size no test has: 100,000 machines, 50,000 of them shown with a
 * picture, three doors of three companies in two tenants. Not in the suite.
 *   PATH=/tmp/fakebin:$PATH node --import tsx scripts/dev/measure-outside-pictures.ts [records]
 */
import { randomUUID } from 'node:crypto';

import type pg from 'pg';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  PICTURES,
  picturesWorld,
} from '../../test/helpers/outside-pictures-world.js';
import {
  columnOf,
  MACHINE,
  makeRecordTables,
  NAME,
  SITE,
  storedType,
} from '../../test/helpers/outside-visitor-world.js';
import { withEphemeralPostgres } from '../../test/helpers/postgres.js';
import { entity } from '../../test/helpers/role-reads-fixture.js';

/** How a small copy begins; the rest is filled up to a size. */
const COPY = "'\\xffd8ffe000104a46494600010100000100010000ffdb0084'::bytea";

/** Three companies with 60, 20 and 20 of each hundred records; every second
 * record is shown and has a picture and its copy. The first 500 copies are as
 * large as those of photos, the others are only their beginning. */
export async function seed(
  pool: pg.Pool,
  connection: pg.PoolConfig,
  records = 100_000,
) {
  const client = await pool.connect();
  try {
    const all = await loadMigrations('db/migrations');
    const at = all.findIndex(({ name }) =>
      name.endsWith('_outside_visitor.sql'),
    );
    await runMigrations(client, all.slice(0, at));
    await makeRecordTables(client);
    await runMigrations(client, all);
  } finally {
    client.release();
  }
  const one = await picturesWorld(pool, connection);
  const two = await picturesWorld(pool, connection);
  const doors: string[] = [];
  for (const [w, company, who, share] of [
    [one, one.west, one.ana, 0.6],
    [one, one.east, one.ben, 0.2],
    [two, two.west, two.ana, 0.2],
  ] as const) {
    doors.push(await w.open(who, company));
    const run = randomUUID().slice(0, 8);
    const at = [w.scope.tenantId, w.scope.environmentId, company];
    const many = Math.round(records * share);
    await pool.query(
      `INSERT INTO north_star_module."${storedType(MACHINE).physicalTableName}"
         (tenant_id, environment_id, legal_entity_id, record_id, "${columnOf(MACHINE, NAME)}", "${columnOf(MACHINE, SITE)}")
       SELECT $1, $2, $3, md5($4::text || n)::uuid, 'Machine ' || n, n % 2 = 0 FROM generate_series(1, $5::integer) n`,
      [...at, run, many],
    );
    await pool.query(
      `INSERT INTO platform.document_blobs (tenant_id, environment_id, owner_scope, digest, content_type, bytes)
       SELECT $1, $2, $3, encode(sha256(convert_to($4::text || n, 'UTF8')), 'hex'), 'image/jpeg', convert_to($4::text || n, 'UTF8')
         FROM generate_series(2, $5::integer, 2) n`,
      [...at, run, many],
    );
    await pool.query(
      `INSERT INTO platform.document_versions (tenant_id, environment_id, link_id, version_id, upload_id, owner_scope, digest, entity_id,
         record_id, record_revision, field_id, category_id, retention_class, file_name, actor_id, release_id, scan_policy_version)
       SELECT $1, $2, gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), $3, encode(sha256(convert_to($4::text || n, 'UTF8')), 'hex'), $6,
         md5($4::text || n)::uuid, 1, $7, $8, 'northstar.documents:retention.manual', 'made.jpg', $9, p.release_id, 'fixture/v1'
         FROM generate_series(2, $5::integer, 2) n, platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id) = ($1, $2)`,
      [
        ...at,
        run,
        many,
        entity(MACHINE),
        PICTURES.machine.fieldId,
        PICTURES.machine.categoryId,
        who.principalId,
      ],
    );
    await pool.query(
      `INSERT INTO platform.outside_pictures (tenant_id, environment_id, company_id, record_id, field_id, original, copy)
       SELECT v.tenant_id, v.environment_id, $3::uuid, v.record_id, v.field_id, v.digest, ${COPY}
           || CASE WHEN row_number() OVER (ORDER BY v.record_id) <= 500
             THEN (SELECT string_agg(sha256(int4send(k) || convert_to(v.digest, 'UTF8')), ''::bytea) FROM generate_series(1, 3200) k) ELSE '' END
         FROM platform.document_versions v WHERE (v.tenant_id, v.environment_id, v.owner_scope) = ($1, $2, ($3::uuid)::text)`,
      at,
    );
  }
  // And 20,000 doors that were closed.
  const guard = 'TRIGGER outside_door_only_ends';
  await pool.query(`ALTER TABLE platform.outside_doors DISABLE ${guard}`);
  await pool.query(
    `INSERT INTO platform.outside_doors SELECT (jsonb_populate_record(NULL::platform.outside_doors, to_jsonb(d)
         || jsonb_build_object('door_id', gen_random_uuid(), 'state', 'ended', 'stopped_at', now(), 'stop_reason', 'right'))).*
       FROM (SELECT * FROM platform.outside_doors LIMIT 1) d, generate_series(1, 20000)`,
  );
  await pool.query(`ALTER TABLE platform.outside_doors ENABLE ${guard}`);
  await pool.query('VACUUM ANALYZE');
  return { one, two, doors };
}

const spread = (all: number[]) => {
  const sorted = [...all].sort((a, b) => a - b);
  const at = (part: number) =>
    sorted[Math.floor((sorted.length - 1) * part)]!.toFixed(0);
  return `${String(sorted.length)} times, half under ${at(0.5)} ms, longest ${at(1)} ms`;
};

/** The numbers, as the worker's own login asks. */
export async function measure(
  pool: pg.Pool,
  worker: pg.Pool,
  say: (line: string) => void,
) {
  const timed = async <T extends pg.QueryResultRow>(
    text: string,
    values: unknown[],
  ) => {
    const from = performance.now();
    const { rows } = await worker.query<T>(text, values);
    return { rows, took: performance.now() - from };
  };
  type Place = Record<
    'door' | 'next_door' | 'on_after' | 'on_field' | 'record',
    string | null
  >;
  /** Turns of all doors until each has been through all of its fields. */
  const dueRound = async (doors: number) => {
    const times: number[] = [];
    let handed = 0;
    let turn: string | null = null;
    const places = new Map<string | null, Place>();
    const ended = new Set<string | null>();
    while (ended.size < doors) {
      const stood = places.get(turn);
      const { rows, took } = await timed<Place>(
        'SELECT door, on_field, on_after, next_door, record FROM platform.outside_picture_due($1,$2,$3)',
        [turn, stood?.on_field ?? null, stood?.on_after ?? null],
      );
      const [one] = rows as [Place];
      times.push(took);
      if (one.record) handed += rows.length;
      places.set(one.door, one);
      if (one.on_field === null) ended.add(one.door);
      turn = one.next_door;
    }
    return { times, handed };
  };
  const goneRound = async () => {
    const times: number[] = [];
    let gone = 0;
    const companies = new Set<string>();
    let at: (string | null)[] = [null, null, null, null];
    for (;;) {
      const { rows, took } = await timed<{
        tenant: string;
        environment: string;
        company: string;
        on_after: string;
        gone: number;
      }>('SELECT * FROM platform.outside_picture_gone($1,$2,$3,$4)', at);
      const [one] = rows;
      if (!one) break;
      // Round again: this company was left behind before.
      if (one.company !== at[2] && companies.has(one.company)) break;
      if (one.company === at[2] && one.on_after === at[3]) break;
      companies.add(one.company);
      times.push(took);
      gone += one.gone;
      at = [one.tenant, one.environment, one.company, one.on_after];
    }
    return { times, gone };
  };

  const idle = await dueRound(3);
  say(`looks for missing pictures, none missing: ${spread(idle.times)}`);
  const kept = await goneRound();
  say(`looks through the copies, none to go: ${spread(kept.times)}`);

  // A tenth of the copies is missing.
  await pool.query(
    "DELETE FROM platform.outside_pictures WHERE left(record_id::text, 1) = '7' OR left(record_id::text, 2) = '01'",
  );
  const missing = await dueRound(3);
  say(
    `looks while copies are missing: ${spread(missing.times)}, ${String(missing.handed)} pictures handed over`,
  );
  const { rows: due } = await pool.query<Record<string, string>>(
    `SELECT d.door_id AS door, v.record_id AS record, v.field_id AS field, v.digest AS original FROM platform.document_versions v
       JOIN platform.outside_doors d ON (d.tenant_id, d.company_id::text, d.state) = (v.tenant_id, v.owner_scope, 'live')
      WHERE left(v.record_id::text, 1) = '7' LIMIT 200`,
  );
  const keeps: number[] = [];
  for (const one of due)
    keeps.push(
      (
        await timed(
          `SELECT platform.outside_picture_keep($1,$2,$3,$4,${COPY},NULL)`,
          [one.door, one.record, one.field, one.original],
        )
      ).took,
    );
  say(`one keep: ${spread(keeps)}`);

  // A change of the design alters the table while looks follow without a rest.
  const table = `north_star_module."${storedType(MACHINE).physicalTableName}"`;
  let altering = true;
  const waits: number[] = [];
  const looking = (async () => {
    while (altering) {
      await goneRound();
      await dueRound(3);
    }
  })();
  for (let n = 0; n < 20; n += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    const from = performance.now();
    await pool.query(
      `BEGIN; SET LOCAL lock_timeout = '5s'; ALTER TABLE ${table} ADD COLUMN made_later text; ALTER TABLE ${table} DROP COLUMN made_later; COMMIT`,
    );
    waits.push(performance.now() - from);
  }
  altering = false;
  await looking;
  say(`an ALTER TABLE while looks run without a rest: ${spread(waits)}`);

  await pool.query(
    "UPDATE platform.outside_doors SET state='ended', stopped_at=now(), stop_reason='owner', stopped_by=holder_principal_id WHERE state='live'",
  );
  const all = await goneRound();
  say(
    `looks that take away all copies: ${spread(all.times)}, ${String(all.gone)} copies`,
  );
}

if (process.argv[1]?.endsWith('measure-outside-pictures.ts'))
  void withEphemeralPostgres(
    'measure-pictures',
    async ({ pool, connection }) => {
      const records = Number(process.argv[2] ?? 100_000);
      const { one, two } = await seed(pool, connection, records);
      console.log(`${String(records)} records, half of them shown`);
      await measure(pool, one.cleaner, (line) => console.log(line));
      await one.end();
      await two.end();
    },
    { dataSizeMegabytes: 2_048 },
  );
