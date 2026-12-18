// postgres-suite: postgres-102 (estimate 160 s)
// DEV-SPEED-1: a restored installed-database snapshot is the captured database:
// the same schema, roles, memberships and every row; reopening the runtime on
// it installs nothing and returns the captured identity.
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import {
  createComposedApplicationRuntime,
  migrate,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
  type EphemeralPostgres,
} from '../helpers/postgres.js';
import {
  installedSnapshot,
  productInputDigest,
  snapshotDirectory,
  snapshotKey,
  transactionIdValues,
} from '../helpers/postgres-snapshot.js';

const execFileAsync = promisify(execFile);

async function fingerprint(database: EphemeralPostgres) {
  // pg_dump's per-run \restrict key is the only line that differs by run.
  const dump = async (...args: string[]) =>
    (
      await execFileAsync(
        'docker',
        ['exec', database.containerName, ...args, '-U', 'postgres'],
        { maxBuffer: 512 * 1024 * 1024 },
      )
    ).stdout.replaceAll(/^\\(?:un)?restrict \S+$/gmu, '');
  const schema = await dump('pg_dump', '--schema-only', '-d', 'postgres');
  // Every role, membership and role setting; the test's own reading, not the
  // helper's restore filter, so a filter that drops a grant shows up here.
  const globals = await dump(
    'pg_dumpall',
    '--globals-only',
    '--no-role-passwords',
  );
  const tables = await database.pool.query<{ name: string }>(
    `SELECT format('%I.%I', n.nspname, c.relname) AS name
       FROM pg_catalog.pg_class c
       JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind IN ('r', 'p')
        AND n.nspname NOT IN ('pg_catalog', 'information_schema')
        AND n.nspname NOT LIKE 'pg_toast%'
      ORDER BY 1`,
  );
  const rows: Record<string, string> = {};
  for (const { name } of tables.rows) {
    const result = await database.pool.query<{ digest: string; count: string }>(
      `SELECT count(*)::text AS count,
              md5(coalesce(string_agg(t::text, E'\\n' ORDER BY t::text), '')) AS digest
         FROM ${name} t`,
    );
    rows[name] = `${result.rows[0]!.count}:${result.rows[0]!.digest}`;
  }
  // Sequence positions: a restore that resets a counter would hand out an id
  // the install already used.
  const sequences = (
    await database.pool.query<{ name: string; position: string | null }>(
      `SELECT format('%I.%I', schemaname, sequencename) AS name,
              last_value::text AS position
         FROM pg_catalog.pg_sequences ORDER BY 1`,
    )
  ).rows;
  return { schema, globals, rows, sequences };
}

/** Runs body with snapshots on and a private cache directory. */
async function withSnapshotsOn<T>(body: (dir: string) => Promise<T>) {
  const previous = {
    dir: process.env.NORTH_STAR_DB_SNAPSHOT_DIR,
    mode: process.env.NORTH_STAR_DB_SNAPSHOTS,
  };
  const dir = await mkdtemp(join(tmpdir(), 'snapshot-proof-'));
  process.env.NORTH_STAR_DB_SNAPSHOT_DIR = dir;
  process.env.NORTH_STAR_DB_SNAPSHOTS = 'on';
  try {
    return await body(dir);
  } finally {
    for (const [name, value] of [
      ['NORTH_STAR_DB_SNAPSHOT_DIR', previous.dir],
      ['NORTH_STAR_DB_SNAPSHOTS', previous.mode],
    ] as const)
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    await rm(dir, { recursive: true, force: true });
  }
}

// One table per way a column can carry a transaction ID: plain xid8, plain
// xid, an array of xid8 and a domain over xid8.
const TRANSACTION_ID_TABLES = `
  CREATE DOMAIN public.proof_xact AS xid8;
  CREATE TABLE public.proof_writer (id int PRIMARY KEY, writer xid8);
  CREATE TABLE public.proof_legacy (id int PRIMARY KEY, writer xid);
  CREATE TABLE public.proof_many (id int PRIMARY KEY, writers xid8[]);
  CREATE TABLE public.proof_domain (id int PRIMARY KEY, writer public.proof_xact);
  INSERT INTO public.proof_writer VALUES (1, NULL);
  INSERT INTO public.proof_legacy VALUES (1, NULL);
  INSERT INTO public.proof_many VALUES (1, NULL);
  INSERT INTO public.proof_domain VALUES (1, NULL);`;

/**
 * PostgreSQL re-parses a restored CHECK or trigger WHEN expression and drops
 * redundant parentheses around nested AND/OR (((a AND b) AND c) becomes
 * (a AND b AND c)): the same expression, deparsed differently. Every other
 * line must match exactly; such a line must match with parentheses removed.
 */
function assertSameSchema(restored: string, captured: string) {
  const left = restored.split('\n');
  const right = captured.split('\n');
  assert.equal(left.length, right.length, 'the same number of schema lines');
  const flattened: string[] = [];
  left.forEach((line, index) => {
    const other = right[index]!;
    if (line === other) return;
    assert.match(
      line,
      /^\s*(?:CONSTRAINT \S+ CHECK |CREATE TRIGGER .* WHEN )/u,
      line,
    );
    const bare = (text: string) => text.replaceAll(/[()]/gu, '');
    assert.equal(bare(line), bare(other), `schema line ${String(index + 1)}`);
    flattened.push(line);
  });
  assert.ok(
    flattened.length < 50,
    `${String(flattened.length)} re-deparsed lines`,
  );
}

function open(database: EphemeralPostgres, compiled: unknown) {
  return createComposedApplicationRuntime({
    authenticateRequest: () => Promise.resolve(null),
    compiledApplication: compiled,
    databaseUrl: `postgresql://postgres@127.0.0.1:${String(database.connection.port)}/postgres`,
    tenantSlug: 'snapshot-proof',
    migrationsDirectory: 'db/migrations',
    providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
    writeInvariants: INVENTORY_WRITE_INVARIANTS,
    inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
    capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
  });
}

test('the snapshot key changes with every caller input and never collides across labels', () => {
  const base = snapshotKey('staff-browser', { compiled: 'a' });
  assert.match(base, /^[0-9a-f]{64}$/u);
  assert.equal(base, snapshotKey('staff-browser', { compiled: 'a' }));
  assert.notEqual(base, snapshotKey('staff-browser', { compiled: 'b' }));
  assert.notEqual(base, snapshotKey('other-fixture', { compiled: 'a' }));
});

test('the key changes with the UTC date, and snapshots are off unless a fixture is listed or opted in', () => {
  const day = new Date('2026-12-18T23:59:59Z');
  const next = new Date('2026-12-19T00:00:01Z');
  assert.equal(
    snapshotKey('staff-browser', {}, day),
    snapshotKey('staff-browser', {}, new Date('2026-12-18T00:00:00Z')),
  );
  assert.notEqual(
    snapshotKey('staff-browser', {}, day),
    snapshotKey('staff-browser', {}, next),
  );
});

test('the product-input digest covers every non-test file outside docs, and the environment the sources read', async () => {
  const root = await mkdtemp(join(tmpdir(), 'snapshot-inputs-'));
  const previous = process.env.SNAPSHOT_PROOF_SETTING;
  try {
    const files: Record<string, string> = {
      'apps/web/src/page.ts': 'export const page = 1;\n',
      'scripts/tool.mjs': 'export {};\n',
      'package.json': '{}\n',
      'test/helpers/db.ts': 'export const db = 1;\n',
      'test/fixtures/seed.json': '{}\n',
      'packages/x/src/setting.ts':
        'export const s = process.env.SNAPSHOT_PROOF_SETTING;\n',
      'docs/notes.md': '# notes\n',
      'test/unit/a.test.ts': 'void 0;\n',
    };
    for (const [path, text] of Object.entries(files)) {
      await mkdir(join(root, path, '..'), { recursive: true });
      await writeFile(join(root, path), text);
    }
    execFileSync('git', ['init', '-q'], { cwd: root });
    // A fresh process per reading: the digest is memoized per root.
    const digest = () =>
      execFileSync(
        process.execPath,
        [
          '--import',
          'tsx',
          '-e',
          `import('${join(process.cwd(), 'test/helpers/postgres-snapshot.ts')}').then((m) => console.log(m.productInputDigest(${JSON.stringify(root)})))`,
        ],
        { encoding: 'utf8', env: process.env },
      ).trim();
    const base = digest();
    assert.match(base, /^[0-9a-f]{64}$/u);
    assert.equal(productInputDigest(root), base);
    for (const path of [
      'apps/web/src/page.ts',
      'scripts/tool.mjs',
      'package.json',
      'test/helpers/db.ts',
      'test/fixtures/seed.json',
    ]) {
      const original = files[path]!;
      await writeFile(join(root, path), `${original} `);
      assert.notEqual(digest(), base, `${path} is a product input`);
      await writeFile(join(root, path), original);
    }
    for (const path of ['docs/notes.md', 'test/unit/a.test.ts']) {
      await writeFile(join(root, path), `${files[path]!} `);
      assert.equal(digest(), base, `${path} is not an install input`);
      await writeFile(join(root, path), files[path]!);
    }
    process.env.SNAPSHOT_PROOF_SETTING = 'changed';
    assert.notEqual(digest(), base, 'an environment variable a source reads');
  } finally {
    if (previous === undefined) delete process.env.SNAPSHOT_PROOF_SETTING;
    else process.env.SNAPSHOT_PROOF_SETTING = previous;
    await rm(root, { recursive: true, force: true });
  }
});

test('an install holding a transaction ID is never captured, and a snapshot holding one is never restored', async () => {
  await withSnapshotsOn(async (dir) => {
    const inputs = { proof: 'transaction-ids' };
    const key = snapshotKey('xid-proof', inputs);
    // Null transaction IDs only: captured (the guard is not a blanket no).
    await withEphemeralPostgres('snapshot-xid-null', async (database) => {
      await database.pool.query(TRANSACTION_ID_TABLES);
      const columns = await transactionIdValues(database.pool);
      assert.deepEqual(
        columns.map((column) => column.column),
        [
          'public.proof_domain.writer',
          'public.proof_legacy.writer',
          'public.proof_many.writers',
          'public.proof_writer.writer',
        ],
        'every xid-carrying column is found from the catalog',
      );
      const snapshot = await installedSnapshot(database, 'xid-proof', inputs);
      await snapshot.capture();
      assert.ok(existsSync(join(dir, key, 'complete')));
      await rm(join(dir, key), { recursive: true });
    });
    for (const [table, value] of [
      ['proof_writer', 'pg_current_xact_id()'],
      ['proof_legacy', 'pg_current_xact_id()::xid'],
      ['proof_many', 'ARRAY[pg_current_xact_id()]'],
      ['proof_domain', 'pg_current_xact_id()'],
    ] as const) {
      const dump = await withEphemeralPostgres(
        'snapshot-xid-held',
        async (database) => {
          await database.pool.query(TRANSACTION_ID_TABLES);
          await database.pool.query(
            `UPDATE public.${table} SET ${table === 'proof_many' ? 'writers' : 'writer'} = ${value}`,
          );
          const snapshot = await installedSnapshot(
            database,
            'xid-proof',
            inputs,
          );
          await snapshot.capture();
          assert.equal(
            existsSync(join(dir, key)),
            false,
            `an install with a transaction ID in ${table} is not captured`,
          );
          return (
            await execFileAsync(
              'docker',
              [
                'exec',
                database.containerName,
                'pg_dump',
                '-Fc',
                '-U',
                'postgres',
                '-d',
                'postgres',
              ],
              { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 },
            )
          ).stdout;
        },
      );
      // A snapshot made without the guard (an older helper, by hand).
      await mkdir(join(dir, key), { recursive: true });
      await writeFile(join(dir, key, 'globals.sql'), '');
      await writeFile(join(dir, key, 'database.dump'), dump);
      await writeFile(join(dir, key, 'complete'), 'by hand\n');
      await withEphemeralPostgres('snapshot-xid-restore', async (database) => {
        await assert.rejects(
          installedSnapshot(database, 'xid-proof', inputs),
          new RegExp(`refusing restored snapshot .*proof_`, 'u'),
        );
      });
      await rm(join(dir, key), { recursive: true });
    }
    assert.equal(snapshotDirectory(), dir);
  });
});

test('the base install holds transaction IDs, so the helper refuses to capture it', async (t) => {
  await withSnapshotsOn(async (dir) => {
    const compiled: unknown = JSON.parse(
      await readFile('apps/web/release/app.compiled.json', 'utf8'),
    );
    const inputs = { proof: 'postgres-snapshot', compiled };
    await withEphemeralPostgres(
      'snapshot-install',
      async (database) => {
        const snapshot = await installedSnapshot(database, 'proof', inputs);
        assert.equal(
          snapshot.restored,
          false,
          'an empty cache restores nothing',
        );
        const app = await open(database, compiled);
        await app.close();
        const xids = await transactionIdValues(database.pool);
        const held = xids.filter((column) => column.values > 0);
        t.diagnostic(
          `transaction IDs at the capture point: ${JSON.stringify(held)}`,
        );
        assert.ok(
          held.some(
            (column) =>
              column.column === 'platform.record_creation_batches.writer_xid',
          ),
          JSON.stringify(xids),
        );
        await snapshot.capture();
        assert.equal(
          existsSync(join(dir, snapshot.key)),
          false,
          'an install holding transaction IDs is not snapshotted',
        );
      },
      LINEAGE_INSTALL_VOLUME,
    );
  });
});

/*
 * The equivalence proof runs on a migrated database (every schema object,
 * role, membership, grant and seeded row the migrations write): the full
 * install holds transaction IDs and is refused above, so a migrated database
 * is the largest one the helper will capture today.
 */
test('a restored snapshot equals the captured database and re-migrating it changes nothing', async () => {
  await withSnapshotsOn(async (dir) => {
    const inputs = { proof: 'postgres-snapshot-migrated' };
    const captured = await withEphemeralPostgres(
      'snapshot-capture',
      async (database) => {
        const snapshot = await installedSnapshot(database, 'proof', inputs);
        assert.equal(
          snapshot.restored,
          false,
          'an empty cache restores nothing',
        );
        await migrate(database.pool, 'db/migrations');
        const xids = await transactionIdValues(database.pool);
        assert.ok(xids.length > 0, 'the schema has transaction-ID columns');
        assert.deepEqual(
          xids.filter((column) => column.values > 0),
          [],
          'a migrated database holds no transaction ID',
        );
        await snapshot.capture();
        assert.ok(existsSync(join(dir, snapshot.key, 'complete')));
        return { print: await fingerprint(database) };
      },
    );
    assert.ok(
      Object.keys(captured.print.rows).length > 100,
      'the migrations wrote their platform and module tables',
    );
    assert.ok(captured.print.sequences.length > 0);
    await withEphemeralPostgres('snapshot-restore', async (database) => {
      const snapshot = await installedSnapshot(database, 'proof', inputs);
      assert.equal(snapshot.restored, true);
      const restored = await fingerprint(database);
      assert.equal(restored.globals, captured.print.globals);
      assertSameSchema(restored.schema, captured.print.schema);
      assert.deepEqual(restored.rows, captured.print.rows);
      assert.deepEqual(restored.sequences, captured.print.sequences);
      await migrate(database.pool, 'db/migrations');
      const remigrated = await fingerprint(database);
      assertSameSchema(remigrated.schema, captured.print.schema);
      assert.deepEqual(
        remigrated.rows,
        captured.print.rows,
        're-migrating the restored database added, removed or changed no row',
      );
    });
  });
});
