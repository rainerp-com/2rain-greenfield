// postgres-suite: postgres-102 (estimate 150 s)
// DEV-SPEED-1: a restored installed-database snapshot is the captured database:
// the same schema, roles, memberships and every row; reopening the runtime on
// it installs nothing and returns the captured identity.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
  type EphemeralPostgres,
} from '../helpers/postgres.js';
import {
  installedSnapshot,
  snapshotKey,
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
  return { schema, globals, rows };
}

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

test('a restored installed database equals the captured install and reopens without installing', async () => {
  const previous = process.env.NORTH_STAR_DB_SNAPSHOT_DIR;
  const dir = await mkdtemp(join(tmpdir(), 'snapshot-proof-'));
  process.env.NORTH_STAR_DB_SNAPSHOT_DIR = dir;
  try {
    const compiled: unknown = JSON.parse(
      await readFile('apps/web/release/app.compiled.json', 'utf8'),
    );
    const inputs = { proof: 'postgres-snapshot', compiled };
    const captured = await withEphemeralPostgres(
      'snapshot-capture',
      async (database) => {
        const snapshot = await installedSnapshot(database, 'proof', inputs);
        assert.equal(
          snapshot.restored,
          false,
          'an empty cache restores nothing',
        );
        const app = await open(database, compiled);
        const identity = app.identity;
        await app.close();
        await snapshot.capture();
        return { identity, print: await fingerprint(database) };
      },
      LINEAGE_INSTALL_VOLUME,
    );
    assert.ok(
      Object.keys(captured.print.rows).length > 100,
      'the install wrote its platform and module tables',
    );
    await withEphemeralPostgres(
      'snapshot-restore',
      async (database) => {
        const snapshot = await installedSnapshot(database, 'proof', inputs);
        assert.equal(snapshot.restored, true);
        const restored = await fingerprint(database);
        assert.equal(restored.globals, captured.print.globals);
        assertSameSchema(restored.schema, captured.print.schema);
        assert.deepEqual(restored.rows, captured.print.rows);
        const app = await open(database, compiled);
        assert.deepEqual(app.identity, captured.identity);
        await app.close();
        const reopened = await fingerprint(database);
        assertSameSchema(reopened.schema, captured.print.schema);
        assert.deepEqual(
          Object.keys(reopened.rows).filter(
            (table) =>
              reopened.rows[table]!.split(':')[0] !==
              captured.print.rows[table]!.split(':')[0],
          ),
          [],
          'reopening the restored install added or removed no row',
        );
      },
      LINEAGE_INSTALL_VOLUME,
    );
  } finally {
    if (previous === undefined) delete process.env.NORTH_STAR_DB_SNAPSHOT_DIR;
    else process.env.NORTH_STAR_DB_SNAPSHOT_DIR = previous;
    await rm(dir, { recursive: true, force: true });
  }
});
