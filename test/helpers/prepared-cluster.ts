/**
 * CI-SPEED-5: a prepared cluster for the tests that open a whole company.
 *
 * Measured (docs/execution/packets/CI-SPEED-5.md): opening the composed
 * runtime on an empty database installs the release and takes one to three
 * minutes; opening it again on a database that holds the release takes a
 * second. So the first call for a key installs as always and leaves a base
 * backup of its whole cluster; a later call for the same key starts its OWN
 * container on a copy of that backup.
 *
 * The copy is of the cluster, not of one database (`CREATE DATABASE ...
 * TEMPLATE`), so nothing wider than a database is shared: roles, passwords,
 * role and server settings, tablespaces, prepared transactions, sessions and
 * locks belong to the call's own container, exactly as before.
 *
 * Where the backups live: PREPARED_CLUSTERS_DIR, a directory the shard's
 * runner makes and removes (files of one shard then share a key's backup), or
 * else a directory of this process, removed when it exits. Nothing outlives
 * the job and nothing is kept across commits.
 *
 * What binds a copy to what it claims to be:
 *  - the key: the application's bytes, every migration's bytes, the
 *    PostgreSQL image and the caller's own recipe (which install, which seed);
 *  - the backup's SHA-256, checked before every start;
 *  - the fingerprint of the running copy (every database row and the schema
 *    catalog, `databaseFingerprint`; everything wider, `clusterFingerprint`),
 *    compared with the one taken when the backup was made.
 * A difference is refused (PREPARED_CLUSTER_REFUSED), never repaired.
 */
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  chmodSync,
  createReadStream,
  existsSync,
  mkdtempSync,
  openSync,
  closeSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

import type pg from 'pg';

import {
  postgresTestImage,
  withEphemeralPostgres,
  type EphemeralPostgres,
  type EphemeralPostgresOptions,
} from './postgres.js';
import { databaseFingerprint } from './prepared-template.js';

export const PREPARED_CLUSTERS_DIR = 'PREPARED_CLUSTERS_DIR';

/** The key: which bytes were installed, on what, and by which recipe. */
export function preparedClusterKey(input: {
  readonly application: string;
  readonly migrations: string;
  readonly recipe: string;
}): string {
  return createHash('sha256')
    .update(
      [
        'prepared-cluster/1',
        postgresTestImage,
        input.application,
        input.migrations,
        input.recipe,
      ].join('\0'),
    )
    .digest('hex');
}

/**
 * Everything of a cluster `databaseFingerprint` cannot see, one line per fact:
 * what is wider than the connected database, and the few kinds of object
 * inside it that no schema holds.
 */
export async function clusterFacts(pool: pg.Pool): Promise<string[]> {
  const { rows } = await pool.query<{ fact: string }>(`
    SELECT 'role ' || rolname || ' ' || concat_ws(',', rolsuper, rolinherit,
           rolcreaterole, rolcreatedb, rolcanlogin, rolreplication, rolbypassrls,
           rolconnlimit, coalesce(rolvaliduntil::text, 'no end'),
           coalesce(md5(rolpassword), 'no password')) AS fact
      FROM pg_authid
    UNION ALL
    SELECT 'member ' || pg_get_userbyid(roleid) || ' <- ' || pg_get_userbyid(member)
           || ' by ' || pg_get_userbyid(grantor) || ' ' || admin_option || ' '
           || inherit_option || ' ' || set_option
      FROM pg_auth_members
    UNION ALL
    SELECT 'setting of ' || coalesce(d.datname, 'every database') || ' for '
           || coalesce(pg_get_userbyid(nullif(s.setrole, 0)), 'every role') || ' '
           || array_to_string(s.setconfig, ',')
      FROM pg_db_role_setting s LEFT JOIN pg_database d ON d.oid = s.setdatabase
    UNION ALL
    SELECT 'server setting ' || name || '=' || coalesce(setting, '')
      FROM pg_file_settings
    UNION ALL
    SELECT 'parameter grant ' || parname || ' ' || coalesce(paracl::text, '')
      FROM pg_parameter_acl
    UNION ALL
    SELECT 'database ' || datname || ' ' || pg_get_userbyid(datdba) || ' '
           || datallowconn || ' ' || datistemplate || ' ' || datconnlimit || ' '
           || coalesce(datacl::text, '')
      FROM pg_database
    UNION ALL
    SELECT 'tablespace ' || spcname || ' ' || coalesce(spcacl::text, '')
           || ' ' || coalesce(spcoptions::text, '')
      FROM pg_tablespace
    UNION ALL
    SELECT 'shared comment ' || classoid::regclass || ' ' || objoid || ' ' || description
      FROM pg_shdescription
    UNION ALL
    SELECT 'shared label ' || provider || ' ' || label FROM pg_shseclabel
    UNION ALL
    SELECT 'prepared transaction ' || gid FROM pg_prepared_xacts
    UNION ALL
    SELECT 'replication slot ' || slot_name FROM pg_replication_slots
    UNION ALL
    SELECT 'replication origin ' || roname FROM pg_replication_origin
    UNION ALL
    SELECT 'subscription ' || subname FROM pg_subscription
    UNION ALL
    SELECT 'publication ' || pubname FROM pg_publication
    UNION ALL
    SELECT 'large object ' || m.oid || ' ' || coalesce(m.lomacl::text, '') || ' '
           || md5(lo_get(m.oid))
      FROM pg_largeobject_metadata m
    UNION ALL
    SELECT 'extension ' || extname || ' ' || extversion FROM pg_extension
    UNION ALL
    SELECT 'default grants of ' || pg_get_userbyid(defaclrole) || ' in '
           || defaclnamespace || ' ' || defaclobjtype::text || ' ' || defaclacl::text
      FROM pg_default_acl
    ORDER BY 1`);
  return rows.map(({ fact }) => fact);
}

export interface PreparedFingerprint {
  readonly database: string;
  readonly cluster: readonly string[];
}

export async function preparedFingerprint(
  pool: pg.Pool,
): Promise<PreparedFingerprint> {
  // One after the other: a callback's pool may hold a single connection.
  const database = await databaseFingerprint(pool);
  return { database, cluster: await clusterFacts(pool) };
}

interface PreparedCluster {
  readonly archive: string;
  readonly sha256: string;
  readonly fingerprint: PreparedFingerprint;
}

function refuse(why: string): never {
  throw new Error(`PREPARED_CLUSTER_REFUSED: ${why}`);
}

let ownDirectory: string | undefined;

/** The shard's directory, or this process's own, removed when it exits. */
function clustersDirectory(): string {
  const shared = process.env[PREPARED_CLUSTERS_DIR];
  if (shared) return shared;
  if (ownDirectory === undefined) {
    const made = mkdtempSync(join(tmpdir(), 'prepared-clusters-'));
    process.once('exit', () => rmSync(made, { recursive: true, force: true }));
    ownDirectory = made;
  }
  return ownDirectory;
}

async function sha256Of(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path))
    hash.update(chunk as Buffer);
  return hash.digest('hex');
}

function readPrepared(key: string): PreparedCluster | undefined {
  const base = join(clustersDirectory(), key);
  if (!existsSync(`${base}.json`)) return undefined;
  return {
    ...(JSON.parse(readFileSync(`${base}.json`, 'utf8')) as Omit<
      PreparedCluster,
      'archive'
    >),
    archive: `${base}.tar`,
  };
}

/** A base backup of the whole running cluster, written once and read-only. */
async function prepareFrom(
  key: string,
  { containerName, pool }: EphemeralPostgres,
): Promise<void> {
  await waitForDepartures(pool);
  const fingerprint = await preparedFingerprint(pool);
  const base = join(clustersDirectory(), key);
  const partial = `${base}.${randomUUID()}.partial`;
  const file = openSync(partial, 'wx', 0o600);
  try {
    await new Promise<void>((resolve, reject) => {
      const backup = spawn(
        'docker',
        [
          'exec',
          containerName,
          'pg_basebackup',
          '--username=postgres',
          '--pgdata=-',
          '--format=tar',
          '--wal-method=fetch',
          '--checkpoint=fast',
          '--no-manifest',
          '--no-sync',
        ],
        { stdio: ['ignore', file, 'pipe'] },
      );
      let said = '';
      backup.stderr?.on('data', (chunk) => (said += String(chunk)));
      backup.once('error', reject);
      backup.once('close', (code) =>
        code === 0
          ? resolve()
          : reject(new Error(`pg_basebackup exited ${String(code)}: ${said}`)),
      );
    });
    // Read by the container, never written again.
    chmodSync(partial, 0o444);
    renameSync(partial, `${base}.tar`);
  } catch (error) {
    rmSync(partial, { force: true });
    throw error;
  } finally {
    closeSync(file);
  }
  // The description last: a backup without one is not used.
  writeFileSync(
    `${partial}.json`,
    JSON.stringify({ sha256: await sha256Of(`${base}.tar`), fingerprint }),
  );
  renameSync(`${partial}.json`, `${base}.json`);
}

/** The installing runtime is closed; a session still open is refused. */
async function waitForDepartures(pool: pg.Pool): Promise<void> {
  for (const until = performance.now() + 2_000; ;) {
    const { rows } = await pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE backend_type = 'client backend' AND pid <> pg_backend_pid()
          AND application_name <> 'pg_basebackup'`,
    );
    const live = rows[0]!.n;
    if (live === 0) return;
    if (performance.now() > until)
      refuse(`${String(live)} session(s) still open after the install closed`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

function differences(before: readonly string[], now: readonly string[]) {
  return [
    ...now.filter((fact) => !before.includes(fact)).map((fact) => `+ ${fact}`),
    ...before.filter((fact) => !now.includes(fact)).map((fact) => `- ${fact}`),
  ];
}

export interface PreparedClusterUse {
  readonly key: string;
  /**
   * The real install on an empty cluster. It returns with every connection it
   * opened closed; the caller's `run` opens the runtime again.
   */
  readonly install: (database: EphemeralPostgres) => Promise<void>;
}

/**
 * As `withEphemeralPostgres`, but `run` starts on an installed cluster of its
 * own: `prepared` is false for the call that installed it (and left the
 * backup), true for a call that started on a verified copy.
 */
export async function withPreparedCluster<T>(
  label: string,
  { key, install }: PreparedClusterUse,
  run: (database: EphemeralPostgres, prepared: boolean) => Promise<T>,
  options: EphemeralPostgresOptions = {},
): Promise<T> {
  const found = readPrepared(key);
  return keepingProcess(async () => {
    if (!found)
      return withEphemeralPostgres(
        label,
        async (database) => {
          await install(database);
          await prepareFrom(key, database);
          return run(database, false);
        },
        options,
      );
    const bytes = await sha256Of(found.archive);
    if (bytes !== found.sha256)
      refuse(
        `the backup ${key.slice(0, 12)} is not the one that was made (${found.sha256.slice(0, 12)}, now ${bytes.slice(0, 12)})`,
      );
    return withEphemeralPostgres(
      label,
      async (database) => {
        const now = await preparedFingerprint(database.pool);
        const wider = differences(found.fingerprint.cluster, now.cluster);
        if (wider.length)
          refuse(`the copy's cluster differs: ${wider.join('; ')}`);
        if (now.database !== found.fingerprint.database)
          refuse(
            `the copy's database differs from the one that was prepared (${found.fingerprint.database.slice(0, 12)}, now ${now.database.slice(0, 12)})`,
          );
        return run(database, true);
      },
      { ...options, preparedArchive: found.archive },
    );
  });
}

const CLOCKS = [
  ['Date', () => globalThis.Date],
  ['Date.now', () => globalThis.Date.now],
  ['performance.now', () => globalThis.performance.now],
  ['process.hrtime', () => process.hrtime],
  ['setTimeout', () => globalThis.setTimeout],
  ['setInterval', () => globalThis.setInterval],
  ['setImmediate', () => globalThis.setImmediate],
  ['queueMicrotask', () => globalThis.queueMicrotask],
  ['fetch', () => globalThis.fetch],
] as const;

const listeners = () =>
  process.getActiveResourcesInfo().filter((kind) => kind === 'TCPServerWrap')
    .length;

/**
 * The one thing two calls of one test file share, before and after this
 * helper: their Node process. A call that leaves the environment, the working
 * directory, a clock or a listening port changed is refused by name
 * (PREPARED_WORLD_LEFT_BEHIND) once its own work passed; the environment and
 * the directory are put back either way. Module state cannot be listed from
 * outside: files run in processes of their own, and calls of one file share
 * it exactly as they did.
 */
async function keepingProcess<T>(work: () => Promise<T>): Promise<T> {
  const environment = { ...process.env };
  const directory = process.cwd();
  const clocks = CLOCKS.map(([, read]) => read() as unknown);
  const open = listeners();
  const left: string[] = [];
  const settle = () => {
    for (const name of new Set([
      ...Object.keys(environment),
      ...Object.keys(process.env),
    ])) {
      if (process.env[name] === environment[name]) continue;
      left.push(`environment variable ${name}`);
      if (environment[name] === undefined) delete process.env[name];
      else process.env[name] = environment[name];
    }
    if (process.cwd() !== directory) {
      left.push('working directory');
      process.chdir(directory);
    }
    for (const [index, [name, read]] of CLOCKS.entries())
      if (read() !== clocks[index]) left.push(name);
    if (listeners() > open) left.push('a listening port');
  };
  let value: T;
  try {
    value = await work();
  } catch (error) {
    settle();
    throw error;
  }
  settle();
  if (left.length)
    throw new Error(`PREPARED_WORLD_LEFT_BEHIND: ${left.join(', ')}`);
  return value;
}
