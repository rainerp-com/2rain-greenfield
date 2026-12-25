/**
 * CI-SPEED-5: the proof that nothing leaks between two calls that start on
 * copies of one prepared cluster. `leaveTraces` writes everywhere a test can
 * write; `tracesSeen` looks for each of those traces by name. The writer's own
 * call must see every one of them (the look works), another call must see none.
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';

import { clusterFacts } from './prepared-cluster.js';
import type { EphemeralPostgres } from './postgres.js';

/** Both calls run with these, so a leaked trace could show in either. */
export const TRACE_SETTINGS = [
  // Off by default: without it PREPARE TRANSACTION is refused.
  'max_prepared_transactions=4',
  // A tablespace inside the data directory, on every machine.
  'allow_in_place_tablespaces=on',
] as const;

const ROLE = 'leak_probe_role';
const KNOWN = 'north_star_runtime';
const LOCK = 815_004_711;
const CHANNEL = 'leak_probe';
const FILE = 'leak_probe.txt';
const OWN_SCHEMA = 'leak_probe_schema';
const SYSTEM =
  "('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg\\_%'";

/** Every kind of trace, in the order they are left. */
export const TRACES = [
  'rows',
  'sequences',
  'schema objects',
  'role',
  'role membership',
  'password',
  'role setting',
  'table grant',
  'database grant',
  'database setting',
  'server setting',
  'another database',
  'tablespace',
  'replication slot',
  'large object',
  'server file',
  'temporary table',
  'prepared transaction',
  'advisory lock',
  'session',
  'notification',
] as const;
export type Trace = (typeof TRACES)[number];

function single(database: EphemeralPostgres): pg.Client {
  const client = new pg.Client({
    ...database.connection,
    application_name: 'leak_probe',
  });
  // A failing test stops its container under an open session: the test's own
  // error is the one to report.
  client.on('error', () => undefined);
  return client;
}

async function rowsOf(pool: pg.Pool): Promise<Map<string, string>> {
  const { rows } = await pool.query<{ t: string }>(`
    SELECT format('%I.%I', n.nspname, c.relname) AS t
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE c.relkind = 'r' AND n.nspname NOT IN ${SYSTEM} ORDER BY 1`);
  const found = new Map<string, string>();
  for (const { t } of rows) {
    const read = await pool.query<{ d: string }>(
      `SELECT count(*) || ' ' || coalesce(md5(string_agg(md5(x::text), '' ORDER BY md5(x::text))), '') AS d FROM ${t} x`,
    );
    found.set(t, read.rows[0]!.d);
  }
  return found;
}

const sequencesOf = async (pool: pg.Pool) =>
  (
    await pool.query<{ s: string }>(
      `SELECT format('%I.%I', schemaname, sequencename) || ' ' || coalesce(last_value::text, 'unused') AS s
         FROM pg_sequences ORDER BY 1`,
    )
  ).rows.map(({ s }) => s);

/** What a call holds before any test wrote: compared with, never guessed. */
export async function contentsOf(database: EphemeralPostgres) {
  return {
    rows: await rowsOf(database.pool),
    sequences: await sequencesOf(database.pool),
  };
}
export type Contents = Awaited<ReturnType<typeof contentsOf>>;

/** Listens as a test would; `heard` is what reached it. */
export async function listening(database: EphemeralPostgres) {
  const client = single(database);
  await client.connect();
  const heard: string[] = [];
  client.on('notification', (message) => heard.push(message.payload ?? ''));
  await client.query(`LISTEN ${CHANNEL}`);
  return {
    heard,
    /** Everything sent before this answer has arrived. */
    async settled() {
      await client.query('SELECT 1');
      return heard.length;
    },
    close: () => client.end(),
  };
}

/** Writes everywhere; the returned sessions stay open until `close`. */
export async function leaveTraces(database: EphemeralPostgres) {
  const { pool } = database;
  const holder = single(database);
  await holder.connect();
  const touched = new Set<string>();
  const skipped: string[] = [];

  // One change in every table that takes one, with the triggers that would
  // refuse it switched off: a row deleted, or a row added to an empty table.
  await holder.query("SET session_replication_role = 'replica'");
  const tables = await holder.query<{ s: string; t: string }>(`
    SELECT n.nspname AS s, format('%I.%I', n.nspname, c.relname) AS t
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE c.relkind = 'r' AND n.nspname NOT IN ${SYSTEM} ORDER BY 1, 2`);
  for (const { t } of tables.rows) {
    const removed = await holder.query(
      `DELETE FROM ${t} WHERE ctid = (SELECT ctid FROM ${t} LIMIT 1)`,
    );
    if (removed.rowCount) touched.add(t);
    else
      await holder.query(`INSERT INTO ${t} DEFAULT VALUES`).then(
        () => touched.add(t),
        () => skipped.push(t),
      );
  }
  // A schema whose tables are all empty and refuse an empty row still gets
  // rows, in a table of its own.
  const schemas = await holder.query<{ s: string }>(
    `SELECT quote_ident(nspname) AS s FROM pg_namespace n WHERE n.nspname NOT IN ${SYSTEM}`,
  );
  for (const { s } of schemas.rows)
    await holder.query(
      `CREATE TABLE ${s}.leak_probe_table AS SELECT 'left' AS trace`,
    );
  await holder.query('RESET session_replication_role');

  const sequences = await holder.query<{ s: string }>(
    `SELECT format('%I.%I', schemaname, sequencename) AS s FROM pg_sequences`,
  );
  for (const { s } of sequences.rows)
    await holder.query('SELECT setval($1::regclass, 700001, true)', [s]);

  for (const statement of [
    `CREATE SCHEMA ${OWN_SCHEMA}`,
    `CREATE FUNCTION ${OWN_SCHEMA}.f() RETURNS int LANGUAGE sql AS 'SELECT 1'`,
    `CREATE ROLE ${ROLE} LOGIN PASSWORD 'first'`,
    `GRANT ${KNOWN} TO ${ROLE}`,
    `ALTER ROLE ${KNOWN} PASSWORD 'changed'`,
    `ALTER ROLE ${KNOWN} SET statement_timeout = '4711ms'`,
    `GRANT SELECT ON ALL TABLES IN SCHEMA platform TO ${ROLE}`,
    `GRANT CREATE ON DATABASE postgres TO ${ROLE}`,
    `ALTER DATABASE postgres SET north_star.leak_probe = 'left'`,
    `ALTER SYSTEM SET log_min_duration_statement = '4711ms'`,
    'SELECT pg_reload_conf()',
    'CREATE DATABASE leak_probe_database',
    `CREATE TABLESPACE leak_probe_space LOCATION ''`,
    `SELECT pg_create_physical_replication_slot('leak_probe_slot')`,
    `SELECT lo_from_bytea(4711, 'left')`,
    `DO $$ BEGIN EXECUTE format('COPY (SELECT 1) TO %L', current_setting('data_directory') || '/${FILE}'); END $$`,
    'CREATE TEMPORARY TABLE leak_probe_temporary AS SELECT 1 AS x',
    `SELECT pg_advisory_lock(${String(LOCK)})`,
  ])
    await holder.query(statement).catch((error: unknown) => {
      throw new Error(`the writer could not run: ${statement}`, {
        cause: error,
      });
    });

  const second = single(database);
  await second.connect();
  await second.query('BEGIN');
  await second.query(`CREATE TABLE public.leak_probe_prepared (x int)`);
  await second.query(`PREPARE TRANSACTION 'leak_probe_transaction'`);
  await second.end();
  await pool.query(`SELECT pg_notify('${CHANNEL}', $1)`, [randomUUID()]);

  return { touched, skipped, close: () => holder.end() };
}

/** The traces this call can see, by name; [] when it sees none. */
export async function tracesSeen(
  database: EphemeralPostgres,
  before: Contents,
  heard: number,
): Promise<Trace[]> {
  const { pool } = database;
  const facts = await clusterFacts(pool);
  const fact = (pattern: RegExp) => facts.some((line) => pattern.test(line));
  const yes = async (sql: string) =>
    (await pool.query<{ yes: boolean }>(`SELECT (${sql}) AS yes`)).rows[0]!.yes;
  const now = await contentsOf(database);
  const checks: Record<Trace, boolean> = {
    rows:
      now.rows.size !== before.rows.size ||
      [...now.rows].some(([table, rows]) => before.rows.get(table) !== rows),
    sequences: now.sequences.join() !== before.sequences.join(),
    'schema objects': await yes(
      `to_regnamespace('${OWN_SCHEMA}') IS NOT NULL OR EXISTS (SELECT FROM pg_class WHERE relname = 'leak_probe_table')`,
    ),
    role: fact(new RegExp(`^role ${ROLE} `, 'u')),
    'role membership': fact(new RegExp(`^member ${KNOWN} <- ${ROLE} `, 'u')),
    // The role has no password in the prepared cluster.
    password: await yes(
      `SELECT rolpassword IS NOT NULL FROM pg_authid WHERE rolname = '${KNOWN}'`,
    ),
    'role setting': fact(/statement_timeout=4711ms/u),
    'table grant': await yes(
      `EXISTS (SELECT FROM pg_class c, aclexplode(c.relacl) a JOIN pg_roles r ON r.oid = a.grantee WHERE r.rolname = '${ROLE}')`,
    ),
    'database grant': fact(new RegExp(`^database postgres .*${ROLE}=C`, 'u')),
    'database setting': fact(/north_star\.leak_probe=left/u),
    'server setting':
      fact(/^server setting log_min_duration_statement=4711/u) ||
      (await yes(`current_setting('log_min_duration_statement') <> '-1'`)),
    'another database': fact(/^database leak_probe_database /u),
    tablespace: fact(/^tablespace leak_probe_space /u),
    'replication slot': fact(/^replication slot leak_probe_slot$/u),
    'large object': fact(/^large object 4711 /u),
    'server file': await yes(
      `(pg_stat_file('${FILE}', true)).size IS NOT NULL`,
    ),
    'temporary table': await yes(
      `EXISTS (SELECT FROM pg_class WHERE relname = 'leak_probe_temporary')`,
    ),
    'prepared transaction': fact(/^prepared transaction leak_probe_/u),
    'advisory lock': await yes(
      `EXISTS (SELECT FROM pg_locks WHERE locktype = 'advisory' AND objid = ${String(LOCK)})`,
    ),
    session: await yes(
      `EXISTS (SELECT FROM pg_stat_activity WHERE application_name = 'leak_probe' AND query NOT LIKE 'LISTEN%' AND query <> 'SELECT 1')`,
    ),
    notification: heard > 0,
  };
  return TRACES.filter((trace) => checks[trace]);
}
