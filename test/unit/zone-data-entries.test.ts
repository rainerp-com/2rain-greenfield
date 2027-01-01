/**
 * TIME-ZONE-DATA-1, review R1/R2. Every process the product starts checks its
 * own Node zone data before it serves or writes anything, and one that opens
 * the product database checks the database's once at start. The entry files
 * are found from the code (package scripts, `dist/` entries named by scripts
 * and operations documents, files that install process signal handlers), so a
 * new entry without the check reds here. Each checked entry is then started
 * without ICU_TIMEZONE_FILES_DIR (the pinned Node falls back to its own 2025c
 * data) and must stop with the one plain sentence.
 */
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';

import {
  ZONE_DATA_FLOOR,
  vendoredZoneDataDirectory,
} from '../../packages/postgres-provider/src/zone-data-guard.js';
import { staleZoneDataPostgres } from '../helpers/stale-zone-data-postgres.js';
import { startStaffErpProcess } from '../helpers/staff-erp-process.js';

const run = promisify(execFile);

/** Product entries: started without the variable, each must refuse. */
const CHECKED: Readonly<
  Record<
    string,
    {
      readonly args: readonly string[];
      /** Where the database half runs, or null for no product database. */
      readonly database: readonly [file: string, call: string] | null;
      readonly env?: Readonly<Record<string, string>>;
    }
  >
> = {
  'apps/api/src/main.ts': {
    args: [],
    database: ['apps/api/src/composition-root.ts', 'assertZoneDataCurrentAt('],
  },
  'apps/api/src/measure-page.ts': {
    args: [],
    database: ['apps/api/src/composition-root.ts', 'assertZoneDataCurrentAt('],
  },
  'apps/api/src/staff-main.ts': {
    args: ['erp'],
    database: ['apps/api/src/staff-main.ts', 'await databaseSetting('],
  },
  'apps/api/src/agent-cli.ts': {
    args: ['list purchase orders'],
    database: ['apps/api/src/agent-cli.ts', 'refuseStaleZoneDataAt('],
  },
  'apps/api/scripts/customize-cli.ts': {
    args: ['status'],
    database: ['apps/api/scripts/customize-cli.ts', 'refuseStaleZoneDataAt('],
  },
  'apps/api/src/receipt-sealer.ts': {
    args: ['start'],
    database: ['apps/api/src/receipt-sealer.ts', 'refuseStaleZoneDataAt('],
  },
  'packages/postgres-provider/src/migrate.ts': {
    args: [],
    database: [
      'packages/postgres-provider/src/migrate.ts',
      'refuseStaleZoneDataAt(',
    ],
  },
  'apps/web/src/demo-server.ts': { args: [], database: null },
  'apps/web/observability/server.ts': {
    args: [],
    // A readiness host keeps reporting: every /readyz runs the database half.
    database: [
      'packages/postgres-provider/src/readiness.ts',
      'await assertZoneDataCurrent(client)',
    ],
  },
};

/** Found by the scan but not product processes; each says why. */
const EXEMPT: Readonly<Record<string, string>> = {
  'apps/api/src/site-main.ts':
    'the public site: converts no time, for its reader gives the hour of the place as it was entered, and a moment is said in UTC',
  'apps/api/src/door-main.ts':
    'the front for apps of others: converts no time; the process that answers them is a staff-main mode, which is checked',
  'apps/api/src/dev-container-cli.ts':
    'stops or resets the dev database container: converts no time, writes no product row, and is the recovery route',
  'apps/web/scripts/compile-app-release.ts':
    'build tooling: release bytes do not depend on zone data (test:compiler pins them)',
  'apps/web/scripts/compile-demo-release.ts':
    'build tooling: release bytes do not depend on zone data (test:compiler pins them)',
  'apps/web/scripts/release-lineage-base.ts':
    'repository check: compares release files, converts no time',
  'packages/dev-tooling/src/check-boundaries.ts':
    'repository check: reads imports, converts no time',
  'packages/dev-tooling/src/lower-first-party-baseline.ts':
    'repository tooling: rewrites a baseline file, converts no time',
  'packages/dev-tooling/src/new-document-names.ts':
    'repository check: counts names in changed files, converts no time',
};

/** Found by the scan, but part of a checked entry. */
const PART_OF: Readonly<Record<string, string>> = {
  'scripts/start-production.mjs':
    'loads a dist entry, whose source is checked (main.ts, measure-page.ts)',
  'apps/api/src/staff-services.ts':
    'supervisor module of staff-main.ts; its children are staff-main modes, the public site and the front for apps',
  'apps/api/src/staff-file-reader.ts':
    'the mode `files` of staff-main.ts, which checks both halves before it runs it; converts no time',
};

interface Scripts {
  readonly scripts?: Record<string, string>;
}

function packageScripts() {
  const files = execFileSync('git', ['ls-files', '*package.json'], {
    encoding: 'utf8',
  })
    .trim()
    .split('\n');
  return files.flatMap((file) =>
    Object.entries(
      (JSON.parse(readFileSync(file, 'utf8')) as Scripts).scripts ?? {},
    ).map(([name, command]) => ({ file, name, command, at: dirname(file) })),
  );
}

const NODE_TARGET =
  /\bnode (?:--[a-z-]+(?:[= ](?!\S+\.(?:ts|mjs|js)\b)\S+)? )*([\w./-]+\.(?:ts|mjs|js))\b/gu;

/** script target path -> the scripts that start it */
function discoveredEntries() {
  const found = new Map<string, string[]>();
  const add = (path: string, by: string) =>
    found.set(path, [...(found.get(path) ?? []), by]);
  for (const { file, name, command, at } of packageScripts())
    for (const match of command.matchAll(NODE_TARGET)) {
      const path = normalize(join(at, match[1]!));
      if (path.startsWith('test/') || /(?:^|\/)test\//u.test(path)) continue;
      if (
        path.startsWith('scripts/') &&
        path !== 'scripts/start-production.mjs'
      )
        continue;
      add(path, `${file}:${name}`);
    }
  // Compiled entries named by scripts, the production starter and operations.
  const named = execFileSync(
    'git',
    [
      'grep',
      '-ohE',
      'dist/(apps|packages)/[A-Za-z0-9_./-]+\\.js',
      '--',
      '*package.json',
      'scripts/start-production.mjs',
      'docs/operations',
    ],
    { encoding: 'utf8' },
  );
  for (const path of new Set(named.trim().split('\n')))
    add(path.replace(/^dist\//u, '').replace(/\.js$/u, '.ts'), 'dist entry');
  // Long-lived processes: anything that installs a process signal handler.
  const handlers = execFileSync(
    'git',
    [
      'grep',
      '-lE',
      'process\\.(once|on)\\(([\'"]SIG|signal)',
      '--',
      'apps/**/*.ts',
      'packages/**/*.ts',
      ':!**/test/**',
    ],
    { encoding: 'utf8' },
  );
  for (const path of handlers.trim().split('\n')) add(path, 'signal handler');
  return found;
}

test('every entry file the product starts is on the checked list, exempt with a reason, or part of one', () => {
  const found = discoveredEntries();
  const listed = new Set([
    ...Object.keys(CHECKED),
    ...Object.keys(EXEMPT),
    ...Object.keys(PART_OF),
  ]);
  for (const [path, by] of found)
    assert.ok(
      listed.has(path),
      `${path} (started by ${by.join(', ')}) is a new entry: call refuseStaleNodeZoneData() first, or list why it converts no time`,
    );
  for (const path of listed)
    assert.ok(found.has(path), `${path} is listed but no longer an entry`);
  for (const [path, { database }] of Object.entries(CHECKED)) {
    const source = readFileSync(path, 'utf8');
    assert.match(
      source,
      /^\s*refuseStaleNodeZoneData\(\);$/mu,
      `${path} does not check its Node zone data first`,
    );
    if (database)
      assert.ok(
        readFileSync(database[0], 'utf8').includes(database[1]),
        `${path} opens the product database without checking its zone data (${database[0]})`,
      );
  }
  assert.ok(
    readFileSync('apps/api/src/pilot-composition-root.ts', 'utf8').includes(
      'await assertZoneDataCurrentAt(options.runtimeDatabaseUrl);',
    ),
  );
});

test('every script that starts a product process points Node at the vendored zone data unless it is set', () => {
  const checked = new Set([...Object.keys(CHECKED), ...Object.keys(PART_OF)]);
  const harnesses = new Set(['package.json:agent:eval']);
  let seen = 0;
  for (const { file, name, command, at } of packageScripts()) {
    const starts = [...command.matchAll(NODE_TARGET)].some((match) =>
      checked.has(normalize(join(at, match[1]!))),
    );
    if (!starts && !harnesses.has(`${file}:${name}`)) continue;
    seen += 1;
    const directory = at === '.' ? 'zone-data/icu' : '../../zone-data/icu';
    assert.ok(
      command.startsWith(
        `ICU_TIMEZONE_FILES_DIR=\${ICU_TIMEZONE_FILES_DIR:-${directory}} `,
      ),
      `${file} script ${name} does not set ICU_TIMEZONE_FILES_DIR`,
    );
  }
  // start, dev, agent, staff, serve:shell-fixture, customize, db:migrate,
  // agent:eval and the six sealer commands.
  assert.ok(seen >= 14, `only ${String(seen)} scripts were checked`);
  assert.match(
    readFileSync('scripts/run-suite.sh', 'utf8'),
    /^export ICU_TIMEZONE_FILES_DIR="\$\{ICU_TIMEZONE_FILES_DIR:-\$REPOSITORY_ROOT\/zone-data\/icu\}"$/mu,
    'scripts/run-suite.sh does not give local suites the vendored zone data',
  );
});

function withoutVariable(extra: Readonly<Record<string, string>> = {}) {
  const env: Record<string, string | undefined> = { ...process.env };
  delete env.ICU_TIMEZONE_FILES_DIR;
  return { ...env, ...extra };
}

const builtIn = execFileSync(process.execPath, ['-p', 'process.versions.tz'], {
  encoding: 'utf8',
  env: withoutVariable(),
}).trim();

function staleNodeSentence(variable?: string) {
  return `Time-zone data is out of date: Node ${process.version} (zone data ${builtIn}) gives America/Edmonton UTC-07:00 at 2026-12-15T12:00:00.000Z where IANA 2026c and later give UTC-06:00, so times typed there would be stored an hour off. ${
    variable === undefined
      ? `ICU_TIMEZONE_FILES_DIR is not set: start through the package scripts (they set it) or set it to ${vendoredZoneDataDirectory()} (zone-data/README.md).`
      : `ICU_TIMEZONE_FILES_DIR is ${variable}: set it to ${vendoredZoneDataDirectory()} (zone-data/README.md).`
  }`;
}

async function start(
  file: string,
  args: readonly string[],
  env: Record<string, string | undefined>,
  preload: readonly string[] = [],
) {
  try {
    const { stdout, stderr } = await run(
      process.execPath,
      ['--import', 'tsx', ...preload, file, ...args],
      { env, timeout: 60_000 },
    );
    return { code: 0, stdout, stderr };
  } catch (error) {
    const failed = error as { code?: number; stdout: string; stderr: string };
    return {
      code: failed.code ?? -1,
      stdout: failed.stdout,
      stderr: failed.stderr,
    };
  }
}

// Settings that would let an entry go further if it skipped the check; none
// of them reaches a real service (port 1 refuses).
const NOWHERE = 'postgresql://nobody@127.0.0.1:1/nowhere';
const FAR_SETTINGS = {
  DATABASE_URL: NOWHERE,
  PORT: '0',
  RECEIPT_SIGNER_DATABASE_URL: NOWHERE,
  RECEIPT_SEALER_DIR: '/nonexistent-sealer-dir',
};

test('started without ICU_TIMEZONE_FILES_DIR, every product entry stops with the one plain sentence', async () => {
  assert.ok(
    builtIn < ZONE_DATA_FLOOR,
    `this test needs the pinned Node, whose own zone data (${builtIn}) is older than ${ZONE_DATA_FLOOR}`,
  );
  const results = await Promise.all(
    Object.entries(CHECKED).map(async ([file, { args }]) => ({
      file,
      ...(await start(file, args, withoutVariable(FAR_SETTINGS))),
    })),
  );
  for (const { file, code, stdout, stderr } of results) {
    assert.equal(stderr.trim(), staleNodeSentence(), `${file} said: ${stderr}`);
    assert.equal(code, 1, file);
    assert.equal(stdout, '', `${file} wrote ${stdout}`);
  }
});

test('the staff worker and a mistyped directory stop the same way; the right directory gets past the check', async () => {
  const worker = await start(
    'apps/api/src/staff-main.ts',
    ['worker'],
    withoutVariable(),
  );
  assert.equal(worker.stderr.trim(), staleNodeSentence());
  assert.equal(worker.code, 1);
  // A value already set is kept and checked, never replaced.
  const mistyped = await start(
    'apps/api/src/staff-main.ts',
    ['erp'],
    withoutVariable({ ICU_TIMEZONE_FILES_DIR: '/srv/zone-data/icu' }),
  );
  assert.equal(mistyped.stderr.trim(), staleNodeSentence('/srv/zone-data/icu'));
  assert.equal(mistyped.code, 1);
  const right = await start(
    'apps/api/src/staff-main.ts',
    ['erp'],
    withoutVariable({ ICU_TIMEZONE_FILES_DIR: vendoredZoneDataDirectory() }),
  );
  assert.equal(
    right.stderr.trim(),
    'Staff service setup refused. Check the configured realm, database role and protected files.',
  );
});

const REALM = {
  tenantId: '10000000-0000-4000-8000-000000000001',
  environmentId: '20000000-0000-4000-8000-000000000002',
  erpOrigin: 'https://erp.localhost',
  identityOrigin: 'https://id.localhost',
  rpId: 'localhost',
};

const STALE_POSTGRES_SENTENCE =
  /^Time-zone data is out of date: PostgreSQL gives America\/Edmonton UTC-07:00 at 2026-12-15T12:00:00\.000Z where IANA 2026c and later give UTC-06:00, so times typed there would be stored an hour off\. Back up the database, then run a new container from the pinned PostgreSQL image on the same data volume, which keeps the data \(16\.14 to 16\.15 is a minor update in place; zone-data\/README\.md\)\. A PostgreSQL installed on the host \(not in a container\) is fixed by updating the OS tzdata package and restarting PostgreSQL\.$/u;

test('a staff mode refuses a database on the old Edmonton rule before its first statement', async () => {
  const refused = await start(
    'apps/api/src/staff-main.ts',
    ['decisions'],
    withoutVariable({
      ICU_TIMEZONE_FILES_DIR: vendoredZoneDataDirectory(),
      STALE_ZONE_DATA_POSTGRES: '1',
      STAFF_TENANT_ID: REALM.tenantId,
      STAFF_ENVIRONMENT_ID: REALM.environmentId,
      STAFF_ERP_ORIGIN: REALM.erpOrigin,
      STAFF_IDENTITY_ORIGIN: REALM.identityOrigin,
      STAFF_RP_ID: REALM.rpId,
      STAFF_ACTIVATION_DATABASE_URL: NOWHERE,
    }),
    ['--import', './test/helpers/stale-zone-data-postgres.ts'],
  );
  assert.match(refused.stderr.trim(), STALE_POSTGRES_SENTENCE, refused.stderr);
  assert.equal(refused.code, 1);
});

test('pnpm dev prints a database refusal as the plain sentence alone, with no stack', async () => {
  // main.ts on a database URL it does not manage (no container), whose
  // database answers with the old Edmonton rule.
  const refused = await start(
    'apps/api/src/main.ts',
    [],
    withoutVariable({
      ICU_TIMEZONE_FILES_DIR: vendoredZoneDataDirectory(),
      STALE_ZONE_DATA_POSTGRES: '1',
      DATABASE_URL: NOWHERE,
      PORT: '0',
    }),
    ['--import', './test/helpers/stale-zone-data-postgres.ts'],
  );
  assert.match(refused.stderr.trim(), STALE_POSTGRES_SENTENCE, refused.stderr);
  assert.equal(refused.code, 1);
});

test('the staff ERP test process does not hide a missing variable: it stops with the sentence', async () => {
  const saved = process.env.ICU_TIMEZONE_FILES_DIR;
  delete process.env.ICU_TIMEZONE_FILES_DIR;
  try {
    await assert.rejects(
      startStaffErpProcess({
        runtimeDatabaseUrl: NOWHERE,
        realm: REALM,
        rateKey: Buffer.alloc(32, 1),
        identityCa: Buffer.from('unused'),
      }),
      (error: Error) => {
        assert.ok(error.message.includes(staleNodeSentence()), error.message);
        return true;
      },
    );
  } finally {
    if (saved !== undefined) process.env.ICU_TIMEZONE_FILES_DIR = saved;
  }
});

const STALE_DATABASE = {
  name: 'ZoneDataOutOfDate',
  message:
    /^Time-zone data is out of date: PostgreSQL gives America\/Edmonton UTC-07:00/u,
};

test('the composed application refuses a database on the old Edmonton rule before it opens', async () => {
  const restore = staleZoneDataPostgres();
  try {
    const { startComposedApplication } =
      await import('../../apps/api/src/composition-root.js');
    await assert.rejects(
      startComposedApplication({ databaseUrl: NOWHERE }),
      STALE_DATABASE,
    );
  } finally {
    restore();
  }
});

test('the staff ERP refuses a database on the old Edmonton rule before it opens', async () => {
  const restore = staleZoneDataPostgres();
  try {
    const { createPilotApplication } =
      await import('../../apps/api/src/pilot-composition-root.js');
    await assert.rejects(
      createPilotApplication({
        realm: REALM,
        runtimeDatabaseUrl: NOWHERE,
        rateKey: Buffer.alloc(32, 1),
      } as never),
      STALE_DATABASE,
    );
  } finally {
    restore();
  }
});
