// postgres-suite: postgres-inventory
/**
 * CI-SPEED-5: nothing leaks between two calls that start on copies of one
 * prepared cluster (test/helpers/prepared-cluster.ts). One call writes
 * everywhere a test can write; the other, before it, after it, beside it and
 * in a process of its own, sees none of it. Every look is proved first on the
 * writer's own call, which must see every trace. A copy that differs from
 * what was prepared is refused.
 */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { promisify } from 'node:util';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import {
  LINEAGE_INSTALL_VOLUME,
  type EphemeralPostgres,
} from '../helpers/postgres.js';
import {
  PREPARED_CLUSTERS_DIR,
  preparedClusterKey,
  withPreparedCluster,
} from '../helpers/prepared-cluster.js';
import {
  contentsOf,
  leaveTraces,
  listening,
  TRACE_SETTINGS,
  TRACES,
  tracesSeen,
  type Contents,
} from '../helpers/prepared-cluster-traces.js';
import {
  migrationsDigest,
  plainJsonDigest,
} from '../helpers/prepared-template.js';

const directory = mkdtempSync(join(tmpdir(), 'prepared-cluster-leaks-'));
const previous = process.env[PREPARED_CLUSTERS_DIR];
const OPTIONS = { ...LINEAGE_INSTALL_VOLUME, settings: TRACE_SETTINGS };
let key!: string;
let baseline!: Contents;

/** A call that must start on a copy: an install here is a failure. */
const onCopy = <T>(run: (database: EphemeralPostgres) => Promise<T>) =>
  withPreparedCluster(
    'leaks',
    {
      key,
      install: () => Promise.reject(new Error('the backup was not used')),
    },
    (database, prepared) => {
      assert.equal(prepared, true);
      return run(database);
    },
    OPTIONS,
  );

/** The writer: leaves every trace and sees every one of them itself. */
async function writeEverywhere(database: EphemeralPostgres) {
  const ear = await listening(database);
  const traces = await leaveTraces(database);
  assert.deepEqual(
    await tracesSeen(database, baseline, await ear.settled()),
    [...TRACES],
    'the look misses a trace its own call left',
  );
  return {
    traces,
    close: async () => {
      await traces.close();
      await ear.close();
    },
  };
}

/** The other call: none of the traces, by name. */
async function seesNothing(
  database: EphemeralPostgres,
  ear: Awaited<ReturnType<typeof listening>>,
  when: string,
) {
  assert.deepEqual(
    await tracesSeen(database, baseline, await ear.settled()),
    [],
    `a call ${when} the writer sees what it left`,
  );
}

before(async () => {
  process.env[PREPARED_CLUSTERS_DIR] = directory;
  const compiledApplication: unknown = readCompiledRelease(
    'apps/web/release/app.compiled',
  );
  key = preparedClusterKey({
    application: plainJsonDigest(compiledApplication)!,
    migrations: migrationsDigest(),
    recipe: 'prepared-cluster-leaks',
  });
  await withPreparedCluster(
    'leaks',
    {
      key,
      // The install `withStaffBrowser` runs, on an empty cluster.
      install: async ({ connection }) => {
        const app = await createComposedApplicationRuntime({
          authenticateRequest: async () => null,
          compiledApplication,
          databaseUrl: `postgresql://postgres@127.0.0.1:${String(connection.port)}/postgres`,
          tenantSlug: 'staff-browser',
          migrationsDirectory: 'db/migrations',
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        });
        await app.close();
      },
    },
    async (database, prepared) => {
      assert.equal(prepared, false, 'the first call did not install');
      baseline = await contentsOf(database);
    },
    OPTIONS,
  );
});
after(() => {
  if (previous === undefined) delete process.env[PREPARED_CLUSTERS_DIR];
  else process.env[PREPARED_CLUSTERS_DIR] = previous;
  rmSync(directory, { recursive: true, force: true });
});

test('a call after the writer sees nothing it left', async () => {
  await onCopy(async (database) => {
    const writer = await writeEverywhere(database);
    const schemas = new Set(
      [...writer.traces.touched].map((table) => table.split('.')[0]),
    );
    // Said, not assumed: how much of the company the writer changed.
    console.log(
      `# the writer changed ${String(writer.traces.touched.size)} tables in ${[...schemas].join(', ')}; ${String(writer.traces.skipped.length)} empty tables take no empty row`,
    );
    assert.ok(schemas.has('platform') && schemas.has('north_star_module'));
    await writer.close();
  });
  await onCopy(async (database) => {
    const ear = await listening(database);
    await seesNothing(database, ear, 'after');
    await ear.close();
  });
});

test('a call open before, beside and after the writer sees nothing it leaves', async () => {
  await onCopy(async (database) => {
    const ear = await listening(database);
    await seesNothing(database, ear, 'before');
    await onCopy(async (other) => {
      assert.notEqual(other.connection.port, database.connection.port);
      assert.notEqual(other.containerName, database.containerName);
      const writer = await writeEverywhere(other);
      // While the writer's sessions, locks and transaction are still open.
      await seesNothing(database, ear, 'beside');
      await writer.close();
    });
    await seesNothing(database, ear, 'outliving');
    await ear.close();
  });
});

test('two files of a shard, each a process of its own: the second sees nothing of the first, in its cluster or its process', async () => {
  const child = async (mode: 'write' | 'read') => {
    const { stdout } = await promisify(execFile)(
      process.execPath,
      ['--import', 'tsx', 'test/helpers/prepared-cluster-child.ts', mode, key],
      { maxBuffer: 16 * 1024 * 1024 },
    );
    return JSON.parse(stdout) as {
      prepared: boolean;
      seen: string[];
      process: string[];
      rows: [string, string][];
      sequences: string[];
    };
  };
  const everywhere = ['environment', 'module state', 'clock', 'listening port'];
  for (const order of [
    ['read', 'write', 'read'],
    ['write', 'read'],
  ] as const)
    for (const mode of order) {
      const said = await child(mode);
      assert.equal(said.prepared, true);
      assert.deepEqual(new Map(said.rows), baseline.rows);
      assert.deepEqual(said.sequences, baseline.sequences);
      assert.deepEqual(said.seen, mode === 'write' ? [...TRACES] : []);
      assert.deepEqual(said.process, mode === 'write' ? everywhere : []);
    }
});

test('two calls of one file: what the first leaves in the process is named, and the second sees none of it', async () => {
  const directoryBefore = process.cwd();
  const now = Date.now;
  let server: Server | undefined;
  try {
    await assert.rejects(
      onCopy(async () => {
        process.env.LEAK_PROBE = 'left';
        process.chdir(tmpdir());
        Date.now = () => 0;
        server = createServer();
        await new Promise<void>((done) =>
          server!.listen(0, '127.0.0.1', () => done()),
        );
      }),
      /PREPARED_WORLD_LEFT_BEHIND: environment variable LEAK_PROBE, working directory, Date\.now, a listening port/u,
    );
  } finally {
    Date.now = now;
    server?.close();
  }
  await onCopy(async () => {
    assert.equal(process.env.LEAK_PROBE, undefined);
    assert.equal(process.cwd(), directoryBefore);
  });
});

test('a copy that differs from what was prepared is refused', async () => {
  const said = join(directory, `${key}.json`);
  const archive = join(directory, `${key}.tar`);
  const original = readFileSync(said, 'utf8');
  const never = () => onCopy(() => Promise.reject(new Error('it ran')));
  const described = JSON.parse(original) as {
    sha256: string;
    fingerprint: { database: string; cluster: string[] };
  };
  const withFingerprint = (change: Partial<typeof described.fingerprint>) =>
    JSON.stringify({
      ...described,
      fingerprint: { ...described.fingerprint, ...change },
    });
  try {
    writeFileSync(said, withFingerprint({ database: '0'.repeat(64) }));
    await assert.rejects(never(), /PREPARED_CLUSTER_REFUSED: the copy's data/u);
    writeFileSync(
      said,
      withFingerprint({
        cluster: described.fingerprint.cluster.map((fact) =>
          fact.startsWith('role north_star_runtime ')
            ? fact.replace(/no password$/u, 'a password')
            : fact,
        ),
      }),
    );
    await assert.rejects(
      never(),
      /PREPARED_CLUSTER_REFUSED: the copy's cluster differs: \+ role north_star_runtime/u,
    );
  } finally {
    writeFileSync(said, original);
  }
  // Last: the backup itself, one byte.
  const bytes = readFileSync(archive);
  const at = Math.floor(bytes.length / 2);
  bytes[at] = bytes[at]! ^ 1;
  chmodSync(archive, 0o600);
  writeFileSync(archive, bytes);
  try {
    await assert.rejects(never(), /PREPARED_CLUSTER_REFUSED: the backup/u);
  } finally {
    bytes[at] = bytes[at]! ^ 1;
    writeFileSync(archive, bytes);
  }
  await onCopy(() => Promise.resolve());
});

test('without a shard directory the backups are this process’s own and go with it', async () => {
  const program = `
    const { withPreparedCluster } = require('./test/helpers/prepared-cluster.ts');
    const { readdirSync } = require('node:fs');
    const { tmpdir } = require('node:os');
    const mine = () => readdirSync(tmpdir()).filter((n) => n.startsWith('prepared-clusters-')).map((n) => tmpdir() + '/' + n);
    const old = mine();
    const use = { key: 'small', install: async ({ pool }) => { await pool.query('CREATE TABLE t AS SELECT 1 AS x'); } };
    const seen = [];
    const run = async ({ pool }, prepared) => { seen.push(prepared, (await pool.query('SELECT x FROM t')).rowCount); await pool.query('DELETE FROM t'); };
    (async () => {
      await withPreparedCluster('small', use, run);
      await withPreparedCluster('small', use, run);
      await withPreparedCluster('small', use, run);
      console.log(JSON.stringify({ seen, made: mine().filter((n) => !old.includes(n)) }));
    })().catch((error) => { console.error(error); process.exitCode = 1; });`;
  const environment = { ...process.env };
  delete environment[PREPARED_CLUSTERS_DIR];
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ['--import', 'tsx', '--eval', program],
    { env: environment },
  );
  const { seen, made } = JSON.parse(stdout) as {
    seen: unknown[];
    made: string[];
  };
  // Installed once with its row; each copy has the row the others deleted.
  assert.deepEqual(seen, [false, 1, true, 1, true, 1]);
  assert.ok(made.length >= 1);
  // Other files run beside this one on a developer's machine: only the
  // directory holding this key is this process's.
  assert.ok(!made.some((path) => existsSync(join(path, 'small.tar'))));
});
