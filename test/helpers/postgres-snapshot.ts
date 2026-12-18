import { createHash } from 'node:crypto';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import {
  appendFile,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { postgresTestImage, type EphemeralPostgres } from './postgres.js';

/**
 * DEV-SPEED-1: a content-addressed snapshot of an installed test database.
 *
 * Installing the composed application into a fresh database migrates it and
 * stages, verifies and activates the base release (about 60-145 s on a
 * laptop). Every staff journey repeats exactly that install before it does
 * anything of its own. A snapshot captures the database right after the first
 * install (`pg_dumpall --globals-only` plus `pg_dump -Fc`) under a key that
 * hashes every input that can change the result: each migration, every
 * product source file, every test helper, the lockfile, the compiled
 * application, the caller's options, the PostgreSQL image and this format. A later test restores the snapshot into
 * its OWN fresh container and reopens the runtime, which finds the release
 * already installed (0.3 s instead of the install).
 *
 * Isolation is unchanged: every test still gets its own container and its own
 * cluster; the snapshot is read-only bytes copied in. A cache miss (the first
 * test in a CI job, any lane that changed an input) installs for real, so the
 * install path is still executed on every run.
 *
 * Default OFF (orchestrator ruling, DEV-SPEED-1 review): only fixtures listed
 * in SNAPSHOT_FIXTURES use it; `NORTH_STAR_DB_SNAPSHOTS=on` opts all in,
 * `=off` all out. An install that holds any transaction ID (xid/xid8 column,
 * enumerated from the catalog) is never captured or restored.
 * test/postgres/postgres-snapshot.test.ts proves a restored database equals
 * the captured one (schema, roles, memberships, sequences, every row).
 */
export const SNAPSHOT_FORMAT = 'north-star-db-snapshot/v1';

const execFileAsync = promisify(execFile);

/**
 * Product inputs: every tracked or untracked, non-ignored file except
 * documentation and test files themselves (a test file cannot change what an
 * install writes; its helpers, fixtures and evidence are hashed). Any file
 * type: nothing has to prove which extensions an install reads.
 */
export const INPUT_PATHSPEC = [
  '.',
  ':(exclude)docs/',
  ':(glob,exclude)**/*.test.ts',
  ':(glob,exclude)**/*.spec.ts',
];
const ENV_REFERENCE =
  /\bprocess\.env(?:\.([A-Za-z_][A-Za-z0-9_]*)|\[\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]\s*\])/gu;
const TEXT_INPUT = /\.(?:[cm]?[jt]sx?|json|sql|ya?ml|sh)$/u;

const inputDigests = new Map<string, string>();
/**
 * Hashes every input file and the value of every environment variable any of
 * them reads (`process.env.NAME`), found by scanning the files themselves.
 */
export function productInputDigest(root: string = process.cwd()): string {
  const known = inputDigests.get(root);
  if (known) return known;
  const listed = execFileSyncLines(
    'git',
    [
      'ls-files',
      '-z',
      '--cached',
      '--others',
      '--exclude-standard',
      '--',
      ...INPUT_PATHSPEC,
    ],
    root,
  );
  const hash = createHash('sha256');
  const variables = new Set<string>();
  for (const file of listed.sort()) {
    const path = join(root, file);
    if (!existsSync(path)) continue;
    const bytes = readFileSync(path);
    hash.update(file).update('\0').update(bytes).update('\0');
    if (TEXT_INPUT.test(file))
      for (const match of bytes.toString('utf8').matchAll(ENV_REFERENCE))
        variables.add((match[1] ?? match[2])!);
  }
  for (const name of [...variables].sort())
    hash
      .update('env\0')
      .update(name)
      .update('=')
      .update(process.env[name] ?? '\u0000unset')
      .update('\0');
  const digest = hash.digest('hex');
  inputDigests.set(root, digest);
  return digest;
}

// Synchronous and memoized: the key is computed once per process.
function execFileSyncLines(
  command: string,
  args: readonly string[],
  cwd: string,
): string[] {
  return execFileSync(command, args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
    .split('\0')
    .filter(Boolean);
}

/**
 * Fixtures whose every call site ran both ways with identical results
 * (docs/execution/packets/DEV-SPEED-1.md). Default OFF for anything else,
 * CI included; `NORTH_STAR_DB_SNAPSHOTS=on` opts every fixture in (lanes,
 * the on/off comparison), `=off` opts every fixture out.
 */
export const SNAPSHOT_FIXTURES: readonly string[] = [];

export function snapshotsEnabled(label: string): boolean {
  const mode = process.env.NORTH_STAR_DB_SNAPSHOTS;
  if (mode === 'off') return false;
  if (mode === 'on') return true;
  return SNAPSHOT_FIXTURES.includes(label);
}

export function snapshotDirectory(): string {
  // Per user and private (0700): the snapshots are whole test databases.
  return (
    process.env.NORTH_STAR_DB_SNAPSHOT_DIR ??
    join(
      tmpdir(),
      `north-star-db-snapshots-${String(process.getuid?.() ?? 'user')}`,
    )
  );
}

/**
 * The key for one install: product inputs, the UTC date (an install-time row
 * derived from "today" is never restored on another day) and what the caller
 * passes. The caller's EphemeralPostgresOptions are not part of it: the
 * restore lands in the caller's own, already configured cluster, and nothing
 * in a dump depends on them.
 */
export function snapshotKey(
  label: string,
  callerInputs: unknown,
  now: Date = new Date(),
): string {
  return createHash('sha256')
    .update(SNAPSHOT_FORMAT)
    .update('\0')
    .update(postgresTestImage)
    .update('\0')
    .update(label)
    .update('\0')
    .update(now.toISOString().slice(0, 10))
    .update('\0')
    .update(productInputDigest())
    .update('\0')
    .update(JSON.stringify(callerInputs))
    .digest('hex');
}

export interface TransactionIdColumn {
  readonly column: string;
  readonly values: number;
}

/**
 * Every column whose type carries a transaction ID (xid, xid8, or an array,
 * domain or composite type built on one), found from the catalog, with how
 * many non-null values it holds. The schema stores xid8 values as proof that
 * something happened in THIS transaction (writer_xid, consumed_xact,
 * transaction_id keys); a fresh cluster's counter restarts, so such a value
 * restored into another cluster names a transaction that has not happened
 * yet. A snapshot is refused while any such value exists.
 */
export async function transactionIdValues(
  pool: EphemeralPostgres['pool'],
): Promise<TransactionIdColumn[]> {
  const columns = await pool.query<{ relation: string; name: string }>(
    `WITH RECURSIVE carriers(oid) AS (
        SELECT t.oid FROM pg_catalog.pg_type t
         WHERE t.oid IN ('pg_catalog.xid'::regtype, 'pg_catalog.xid8'::regtype)
        UNION
        SELECT t.oid
          FROM carriers c
          JOIN pg_catalog.pg_type t
            ON t.typelem = c.oid
            OR t.typbasetype = c.oid
            OR (t.typrelid <> 0 AND EXISTS (
                  SELECT 1 FROM pg_catalog.pg_attribute p
                   WHERE p.attrelid = t.typrelid AND p.atttypid = c.oid
                     AND p.attnum > 0 AND NOT p.attisdropped))
      )
      SELECT format('%I.%I', n.nspname, r.relname) AS relation,
             quote_ident(a.attname) AS name
        FROM pg_catalog.pg_attribute a
        JOIN pg_catalog.pg_class r ON r.oid = a.attrelid
        JOIN pg_catalog.pg_namespace n ON n.oid = r.relnamespace
       WHERE r.relkind IN ('r', 'p', 'm')
         AND a.attnum > 0 AND NOT a.attisdropped
         AND a.atttypid IN (SELECT oid FROM carriers)
         AND n.nspname NOT IN ('pg_catalog', 'information_schema')
         AND n.nspname NOT LIKE 'pg_toast%'
       ORDER BY 1, 2`,
  );
  const result: TransactionIdColumn[] = [];
  for (const { relation, name } of columns.rows) {
    const count = await pool.query<{ values: string }>(
      `SELECT count(*)::text AS values FROM ONLY ${relation} WHERE ${name} IS NOT NULL`,
    );
    result.push({
      column: `${relation}.${name}`,
      values: Number(count.rows[0]!.values),
    });
  }
  return result;
}

function heldTransactionIds(columns: readonly TransactionIdColumn[]): string[] {
  return columns
    .filter((column) => column.values > 0)
    .map((column) => `${column.column} (${String(column.values)})`);
}

async function logSnapshotEvent(event: Record<string, unknown>): Promise<void> {
  const file = process.env.NORTH_STAR_DB_SNAPSHOT_LOG;
  if (file) await appendFile(file, `${JSON.stringify(event)}\n`);
}

async function readSnapshot(
  dir: string,
): Promise<{ globals: Buffer; data: Buffer } | undefined> {
  // A concurrent prune can remove a snapshot between the check and the read:
  // that is a miss, never an error.
  try {
    await stat(join(dir, 'complete'));
    return {
      globals: await readFile(join(dir, 'globals.sql')),
      data: await readFile(join(dir, 'database.dump')),
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

async function dockerOut(args: readonly string[]): Promise<Buffer> {
  const { stdout } = await execFileAsync('docker', [...args], {
    encoding: 'buffer',
    maxBuffer: 1024 * 1024 * 1024,
  });
  return stdout;
}

function dockerIn(args: readonly string[], input: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', [...args], {
      stdio: ['pipe', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0
        ? resolve()
        : reject(
            new Error(
              `docker ${args.slice(0, 3).join(' ')} exited ${String(code)}: ${stderr}`,
            ),
          ),
    );
    child.stdin.end(input);
  });
}

/** Every role except the bootstrap superuser, which a fresh container already has. */
export function globalsWithoutBootstrapRole(globals: string): string {
  return globals
    .split('\n')
    .filter((line) => !/^(?:CREATE|ALTER) ROLE postgres[ ;]/u.test(line))
    .join('\n');
}

export interface InstalledSnapshot {
  readonly key: string;
  /** False when snapshots are off for this fixture: the caller installs as before. */
  readonly enabled: boolean;
  /** True when the database now holds the captured install. */
  readonly restored: boolean;
  /** After a real install: capture it for later tests (no-op when restored or off). */
  capture(): Promise<void>;
}

/**
 * Restores the snapshot for `key` into `database` when one exists; otherwise
 * returns a handle whose capture() stores the caller's fresh install.
 */
export async function installedSnapshot(
  database: EphemeralPostgres,
  label: string,
  callerInputs: unknown,
): Promise<InstalledSnapshot> {
  if (!snapshotsEnabled(label))
    return {
      key: '',
      enabled: false,
      restored: false,
      capture: async () => undefined,
    };
  const key = snapshotKey(label, callerInputs);
  const dir = join(snapshotDirectory(), key);
  const container = database.containerName;
  const stored = await readSnapshot(dir);
  if (stored) {
    const { globals, data } = stored;
    await dockerIn(
      [
        'exec',
        '-i',
        container,
        'psql',
        '-X',
        '-q',
        '-v',
        'ON_ERROR_STOP=1',
        '-U',
        'postgres',
        '-d',
        'postgres',
      ],
      globals,
    );
    await dockerIn(
      [
        'exec',
        '-i',
        container,
        'pg_restore',
        '--exit-on-error',
        '--single-transaction',
        '-U',
        'postgres',
        '-d',
        'postgres',
      ],
      data,
    );
    // Refused at capture already; checked again on what was restored, so a
    // snapshot made by an older helper or by hand is refused loudly.
    const held = heldTransactionIds(await transactionIdValues(database.pool));
    if (held.length)
      throw new Error(
        `refusing restored snapshot ${key}: it holds transaction IDs from another cluster: ${held.join(', ')}`,
      );
    await logSnapshotEvent({ event: 'restore', label, key });
    return {
      key,
      enabled: true,
      restored: true,
      capture: async () => undefined,
    };
  }
  return {
    key,
    enabled: true,
    restored: false,
    capture: async () => {
      // Database-level settings live outside pg_dump's plain output; an install
      // that sets one is not snapshotted rather than restored without it.
      const settings = await database.pool.query(
        `SELECT 1 FROM pg_catalog.pg_db_role_setting s
           JOIN pg_catalog.pg_database d ON d.oid = s.setdatabase
          WHERE d.datname = current_database()`,
      );
      if (settings.rowCount) {
        await logSnapshotEvent({
          event: 'refuse',
          label,
          key,
          reason: 'db settings',
        });
        return;
      }
      // A stored transaction ID means "this transaction" only in the cluster
      // that wrote it; such an install is not snapshotted.
      const xids = await transactionIdValues(database.pool);
      const held = heldTransactionIds(xids);
      if (held.length) {
        await logSnapshotEvent({ event: 'refuse', label, key, held });
        return;
      }
      const globals = globalsWithoutBootstrapRole(
        (
          await dockerOut([
            'exec',
            container,
            'pg_dumpall',
            '--globals-only',
            '--no-role-passwords',
            '-U',
            'postgres',
          ])
        ).toString('utf8'),
      );
      const data = await dockerOut([
        'exec',
        container,
        'pg_dump',
        '-Fc',
        '-U',
        'postgres',
        '-d',
        'postgres',
      ]);
      const staging = `${dir}.${String(process.pid)}.${String(Date.now())}`;
      await mkdir(staging, { recursive: true, mode: 0o700 });
      try {
        await writeFile(join(staging, 'globals.sql'), globals);
        await writeFile(join(staging, 'database.dump'), data);
        await writeFile(
          join(staging, 'complete'),
          `${SNAPSHOT_FORMAT}\n${label}\n`,
        );
        await mkdir(snapshotDirectory(), { recursive: true, mode: 0o700 });
        // Atomic publish: a concurrent capture of the same key loses the rename
        // and discards its identical copy.
        await rename(staging, dir).catch(() => undefined);
      } finally {
        await rm(staging, { recursive: true, force: true });
      }
      await logSnapshotEvent({
        event: 'capture',
        label,
        key,
        transactionIdColumns: xids.length,
        transactionIdValues: 0,
      });
      await pruneSnapshots();
    },
  };
}

/** Every source edit mints a new key (~15 MB); a lane keeps the newest few. */
export const SNAPSHOTS_KEPT = 12;
async function pruneSnapshots(): Promise<void> {
  const root = snapshotDirectory();
  const entries = [];
  for (const name of await readdir(root).catch(() => [])) {
    if (!/^[0-9a-f]{64}$/u.test(name)) continue;
    const info = await stat(join(root, name)).catch(() => undefined);
    if (info?.isDirectory()) entries.push({ name, time: info.mtimeMs });
  }
  entries.sort((left, right) => right.time - left.time);
  for (const { name } of entries.slice(SNAPSHOTS_KEPT))
    await rm(join(root, name), { recursive: true, force: true });
}
