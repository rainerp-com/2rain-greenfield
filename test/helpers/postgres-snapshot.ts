import { createHash } from 'node:crypto';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import {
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
 * install path is still executed on every run. `NORTH_STAR_DB_SNAPSHOTS=off`
 * disables it; test/postgres/postgres-snapshot.test.ts proves a restored
 * database equals the captured one (schema, roles, memberships, every row).
 */
export const SNAPSHOT_FORMAT = 'north-star-db-snapshot/v1';

const execFileAsync = promisify(execFile);

/** Product inputs: anything that can change what an install writes. */
// The fixtures' own install options live in test/helpers, so any helper edit
// is a miss: conservative, never stale.
const INPUT_ROOTS = [
  'db/migrations/',
  'packages/',
  'apps/api/src/',
  'apps/web/release/',
  'apps/web/scripts/',
  'test/helpers/',
  'pnpm-lock.yaml',
];
const INPUT_FILE = /\.(?:[cm]?[jt]s|sql|json|ya?ml)$/u;

let inputDigest: string | undefined;
function productInputDigest(): string {
  if (inputDigest) return inputDigest;
  const listed = execFileSyncLines('git', [
    'ls-files',
    '-z',
    '--cached',
    '--others',
    '--exclude-standard',
    '--',
    ...INPUT_ROOTS,
  ]);
  const hash = createHash('sha256');
  for (const file of listed.sort()) {
    if (!INPUT_FILE.test(file) || !existsSync(file)) continue;
    hash.update(file).update('\0').update(readFileSync(file)).update('\0');
  }
  inputDigest = hash.digest('hex');
  return inputDigest;
}

// Synchronous and memoized: the key is computed once per process.
function execFileSyncLines(command: string, args: readonly string[]): string[] {
  return execFileSync(command, args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
    .split('\0')
    .filter(Boolean);
}

export function snapshotsEnabled(): boolean {
  return process.env.NORTH_STAR_DB_SNAPSHOTS !== 'off';
}

export function snapshotDirectory(): string {
  return (
    process.env.NORTH_STAR_DB_SNAPSHOT_DIR ??
    join(tmpdir(), 'north-star-db-snapshots')
  );
}

/** The key for one install: product inputs plus what the caller passes. */
export function snapshotKey(label: string, callerInputs: unknown): string {
  return createHash('sha256')
    .update(SNAPSHOT_FORMAT)
    .update('\0')
    .update(postgresTestImage)
    .update('\0')
    .update(label)
    .update('\0')
    .update(productInputDigest())
    .update('\0')
    .update(JSON.stringify(callerInputs))
    .digest('hex');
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
  if (!snapshotsEnabled())
    return { key: '', restored: false, capture: async () => undefined };
  const key = snapshotKey(label, callerInputs);
  const dir = join(snapshotDirectory(), key);
  const container = database.containerName;
  if (existsSync(join(dir, 'complete'))) {
    const globals = await readFile(join(dir, 'globals.sql'));
    const data = await readFile(join(dir, 'database.dump'));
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
    return { key, restored: true, capture: async () => undefined };
  }
  return {
    key,
    restored: false,
    capture: async () => {
      // Database-level settings live outside pg_dump's plain output; an install
      // that sets one is not snapshotted rather than restored without it.
      const settings = await database.pool.query(
        `SELECT 1 FROM pg_catalog.pg_db_role_setting s
           JOIN pg_catalog.pg_database d ON d.oid = s.setdatabase
          WHERE d.datname = current_database()`,
      );
      if (settings.rowCount) return;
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
      await mkdir(staging, { recursive: true });
      try {
        await writeFile(join(staging, 'globals.sql'), globals);
        await writeFile(join(staging, 'database.dump'), data);
        await writeFile(
          join(staging, 'complete'),
          `${SNAPSHOT_FORMAT}\n${label}\n`,
        );
        await mkdir(snapshotDirectory(), { recursive: true });
        // Atomic publish: a concurrent capture of the same key loses the rename
        // and discards its identical copy.
        await rename(staging, dir).catch(() => undefined);
      } finally {
        await rm(staging, { recursive: true, force: true });
      }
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
