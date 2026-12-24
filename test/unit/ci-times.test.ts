// RUN-FASTER-1: scripts/ci-times.mjs reads finished runs' evidence and job
// lists; it gives the packer real seconds and names what is near a limit.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

import {
  jobsNearLimit,
  jobTestsNearLimit,
  main,
  measuredSecondsOf,
  nearLimitLine,
  readJobLimits,
  readRun,
  readTestLimits,
  repositoryPath,
  testsNearLimit,
  type EvidenceTimes,
} from '../../scripts/ci-times.mjs';
import { packGeneralShards } from '../../scripts/pack-postgres-shards.mjs';
import { reachabilityProducers } from '../helpers/reachability-producers.js';

const RUNNER = '/home/runner/work/repo/repo/';
const f = (name: string) => `test/postgres/${name}.test.ts`;
const suite = (
  suiteId: string,
  files: Record<string, number>,
  extra: Partial<EvidenceTimes> = {},
): EvidenceTimes => ({
  version: 2,
  suiteId,
  suiteSucceeded: true,
  files: Object.entries(files).map(([name, seconds]) => ({
    path: RUNNER + f(name),
    durationMs: seconds * 1000,
  })),
  ...extra,
});
const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');

function sandbox(run: (root: string) => void) {
  const root = mkdtempSync(join(tmpdir(), 'ci-times-'));
  try {
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('three runs give each general file its three times, longest median first', () => {
  const { files, unmeasured } = measuredSecondsOf(
    [
      [suite('postgres-1', { a: 100, b: 700 }), suite('unit-1', { named: 9 })],
      [suite('postgres-1', { a: 130, b: 500 })],
      [suite('postgres-1', { a: 110, b: 841 })],
    ],
    [f('a'), f('b'), f('c')],
  );
  assert.deepEqual(files, {
    [f('b')]: [700, 500, 841],
    [f('a')]: [100, 130, 110],
  });
  assert.deepEqual(Object.keys(files), [f('b'), f('a')]);
  assert.deepEqual(unmeasured, [f('c')], 'a file no run measured is named');
  // The packer takes exactly this: b, estimated at 450 s, becomes 700 s and
  // leaves the shard it shared.
  const packed = packGeneralShards(
    [
      { file: f('a'), number: 1, seconds: 30 },
      { file: f('b'), number: 1, seconds: 450 },
      { file: f('c'), number: 2, seconds: 100 },
    ],
    { budgetSeconds: 480, singleFileShardCeilingSeconds: 1100 },
    { measured: files },
  );
  const at = Object.fromEntries(packed.members.map((m) => [m.file, m]));
  assert.equal(at[f('b')]?.seconds, 700);
  assert.notEqual(at[f('a')]?.number, at[f('b')]?.number);
});

test('a suite that failed or was stopped gives no time', () => {
  const stopped = suite('postgres-1', { a: 5 }, { suiteSucceeded: false });
  assert.deepEqual(measuredSecondsOf([[stopped]], [f('a')]), {
    files: {},
    unmeasured: [f('a')],
  });
});

test('one directory is one run: evidence held twice, or none, is refused', () => {
  sandbox((root) => {
    const write = (folder: string, name: string, value: unknown) => {
      mkdirSync(join(root, folder), { recursive: true });
      writeFileSync(join(root, folder, name), JSON.stringify(value));
    };
    assert.throws(() => readRun(join(root, 'absent')), /CI_TIMES_NO_EVIDENCE/u);
    assert.throws(() => readRun(root), /CI_TIMES_NO_EVIDENCE/u);
    // As `gh run download` lays it out: one folder per artifact.
    write(
      'reachability-postgres-1-x',
      'postgres-1.json',
      suite('postgres-1', { a: 1 }),
    );
    write('reachability-browser-x', 'browser.raw.json', { suites: [] });
    write('reachability-browser-x', 'browser.argv.json', { version: 1 });
    assert.deepEqual(
      readRun(root).map(({ suiteId }) => suiteId),
      ['postgres-1'],
    );
    write('attempt-2', 'postgres-1.json', suite('postgres-1', { a: 2 }));
    assert.throws(() => readRun(root), /CI_TIMES_TWO_RUNS/u);
  });
});

test('a runner path becomes the repository path; any other path is refused', () => {
  assert.equal(
    repositoryPath(`${RUNNER}test/unit/a.test.ts`),
    'test/unit/a.test.ts',
  );
  assert.equal(
    repositoryPath(`${RUNNER}apps/web/test/browser/a.spec.ts`),
    'apps/web/test/browser/a.spec.ts',
  );
  assert.equal(repositoryPath('test/unit/a.test.ts'), 'test/unit/a.test.ts');
  assert.throws(() => repositoryPath('/etc/passwd'), /CI_TIMES_PATH_UNKNOWN/u);
});

test('every ci.yml job limit is read, matrix names and tier limits included', () => {
  const limits = readJobLimits(workflow);
  const ids = [
    ...workflow
      .slice(workflow.indexOf('\njobs:\n'))
      .matchAll(/^ {2}([\w-]+):$/gmu),
  ].map(([, id]) => id);
  assert.deepEqual(
    limits.map(({ id }) => id),
    ids,
  );
  const minutes = (id: string, tier = 'full') =>
    limits.find((job) => job.id === id)?.minutes(tier);
  assert.equal(minutes('postgres'), 30);
  assert.equal(minutes('quality'), 25);
  assert.equal(minutes('quality', 'quick'), 35);
  for (const { minutes: read } of limits) assert.ok(read('full') > 0);
  // Every producer's job has a limit of its own to be measured against.
  for (const { ciJob } of reachabilityProducers)
    assert.ok((minutes(ciJob) ?? 360) <= 35, ciJob);
});

test('a job over 60 % of its limit is named; one below, skipped or unknown is not', () => {
  const job = (name: string, minutes: number, extra = {}) => ({
    name,
    conclusion: 'success',
    started_at: '2026-12-24T10:00:00Z',
    completed_at: new Date(Date.UTC(2026, 11, 24, 10, minutes)).toISOString(),
    ...extra,
  });
  const near = jobsNearLimit(
    [
      job('PostgreSQL schema and isolation (shard 185)', 19),
      job('PostgreSQL schema and isolation (shard 2)', 18),
      job('Inventory browser runner', 18),
      job('Browser runner', 19, { conclusion: 'skipped' }),
      job('CodeQL', 59),
      job('Architecture and hygiene tests', 35, { conclusion: 'cancelled' }),
    ],
    workflow,
  );
  assert.deepEqual(
    near.map(({ name }) => name),
    [
      'Architecture and hygiene tests',
      'Inventory browser runner',
      'PostgreSQL schema and isolation (shard 185)',
    ],
  );
  assert.equal(
    nearLimitLine(near[1]!),
    'job Inventory browser runner: 1080 s, 90 % of its 1200 s',
  );
});

test('without a job list a job is named by the time of all its own suites', () => {
  const near = jobTestsNearLimit(
    [
      suite('unit-walkthroughs', {}, { suiteDurationMs: 700_000 }),
      suite('unit-compile-perf', {}, { suiteDurationMs: 230_000 }),
      suite('postgres-1', {}, { suiteDurationMs: 1_000_000 }),
      suite('postgres-2', {}, { suiteDurationMs: 1_100_000 }),
      suite('unit-1', {}, { suiteDurationMs: 800_000 }),
      suite('unit-2', {}, { suiteDurationMs: 800_000 }),
    ],
    reachabilityProducers,
    workflow,
    'full',
  );
  assert.deepEqual(
    near.map(({ name }) => name),
    ['unit-walkthroughs', 'postgres-2'],
  );
});

test('a test over 75 % of its own limit is named, by the number beside its title', () => {
  const source = [
    "import test from 'node:test';",
    'const LONG = 10 * 60_000;',
    "test('plain', { timeout: 300_000 }, async () => {});",
    "test('by constant', { timeout: LONG }, async (t) => {",
    "  await t.test('a step', { timeout: 1_000 }, () => {});",
    '});',
    'for (const kind of kinds)',
    '  test(`receive ${kind} twice`, { timeout: 100_000 }, () => {});',
    "test('no limit', () => {});",
    "test('limit from elsewhere', { timeout: limitOf('x') }, () => {});",
  ].join('\n');
  const limitOf = (title: string) =>
    readTestLimits(f('x'), source)
      .filter(({ matches }) => matches(title))
      .map(({ milliseconds }) => milliseconds);
  assert.deepEqual(limitOf('plain'), [300_000]);
  assert.deepEqual(limitOf('by constant'), [600_000]);
  assert.deepEqual(limitOf('a step'), [1_000]);
  assert.deepEqual(limitOf('receive stock twice'), [100_000]);
  assert.deepEqual(limitOf('no limit'), []);
  assert.deepEqual(limitOf('limit from elsewhere'), []);

  const timed = (name: string, seconds: number, timeoutMs?: number) => ({
    name,
    durationMs: seconds * 1000,
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  });
  const { near, unlimited } = testsNearLimit(
    [
      {
        suiteId: 'postgres-1',
        files: [
          {
            path: RUNNER + f('x'),
            tests: [
              timed('plain', 226),
              timed('by constant', 450),
              timed('receive stock twice', 99),
              timed('no limit', 9_999),
              timed('limit from elsewhere', 9_999),
            ],
          },
        ],
      },
      {
        suiteId: 'browser',
        files: [
          {
            path: `${RUNNER}apps/web/test/browser/a.spec.ts`,
            tests: [timed('clicks', 16, 20_000), timed('quick', 15, 20_000)],
          },
        ],
      },
    ],
    () => source,
  );
  assert.deepEqual(
    near.map(({ name }) => name),
    ['receive stock twice', 'clicks', 'plain'],
  );
  assert.equal(unlimited, 2);
});

test('the command writes what the packer reads, and near-limit exits 1 when it names one', () => {
  sandbox((root) => {
    const run = join(root, 'run');
    mkdirSync(run);
    const first = reachabilityProducers.find(({ id }) => id === 'postgres-1');
    const file = first?.argv[0] ?? '';
    writeFileSync(
      join(run, 'postgres-1.json'),
      JSON.stringify({
        version: 2,
        suiteId: 'postgres-1',
        suiteSucceeded: true,
        files: [{ path: RUNNER + file, durationMs: 12_345 }],
      }),
    );
    const out = join(root, 'seconds.json');
    const cli = (...args: string[]) =>
      execFileSync(
        process.execPath,
        [resolve('scripts/ci-times.mjs'), ...args],
        {
          encoding: 'utf8',
        },
      );
    assert.match(cli('seconds', run, '--out', out), /1 files from 1 run/u);
    assert.deepEqual(JSON.parse(readFileSync(out, 'utf8')), {
      files: { [file]: [12] },
    });
    assert.match(cli('near-limit', '--evidence', run), /0 near a limit/u);
    const jobs = join(root, 'jobs.json');
    writeFileSync(
      jobs,
      JSON.stringify({
        jobs: [
          {
            name: 'Browser runner',
            conclusion: 'success',
            started_at: '2026-12-24T10:00:00Z',
            completed_at: '2026-12-24T10:13:00Z',
          },
        ],
      }),
    );
    assert.equal(main(['near-limit', '--jobs', jobs]), 1);
    assert.throws(() => main(['near-limit']), /CI_TIMES_ARGUMENT_INVALID/u);
    assert.throws(() => main(['seconds', run]), /CI_TIMES_ARGUMENT_INVALID/u);
  });
});

test('the evidence reporter records each test and the suite with its time', () => {
  // The real reporter over a real run, in a scratch folder of the repository.
  const { suiteDurationMs, files } = JSON.parse(
    execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import reporter from ${JSON.stringify(resolve('test/helpers/node-test-evidence-reporter.mjs'))};
         const file = ${JSON.stringify(resolve('test/unit/x.test.ts'))};
         process.execArgv.splice(0, process.execArgv.length,
           '--import', 'tsx', '--test',
           '--test-reporter=./test/helpers/node-test-evidence-reporter.mjs',
           '--test-reporter-destination=test-results/reachability/unit-1.json',
           '--test-reporter=tap', '--test-reporter-destination=stdout');
         async function* events() {
           yield { type: 'test:pass', data: { name: 'one', file, nesting: 0, details: { type: 'test', duration_ms: 41 } } };
           yield { type: 'test:summary', data: { file, success: true, duration_ms: 50, counts: { tests: 1, passed: 1 } } };
           yield { type: 'test:summary', data: { success: true, duration_ms: 60, counts: { tests: 1, passed: 1 } } };
         }
         for await (const text of reporter(events())) process.stdout.write(text);`,
      ],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          REACHABILITY_SUITE_ID: 'unit-1',
          REACHABILITY_RUN_ID: 'fixture-run',
        },
      },
    ),
  ) as EvidenceTimes;
  assert.equal(suiteDurationMs, 60);
  assert.deepEqual(files, [
    {
      path: resolve('test/unit/x.test.ts'),
      realResultCount: 1,
      durationMs: 50,
      tests: [{ name: 'one', durationMs: 41 }],
    },
  ]);
});

test('the run summary names what is near a limit as a warning, never as a failure', () => {
  const report = readFileSync('.github/scripts/report-ci-timings.mjs', 'utf8');
  const added = report.slice(report.indexOf('// RUN-FASTER-1'));
  assert.match(added, /jobTestsNearLimit\(/u);
  assert.match(added, /testsNearLimit\(/u);
  assert.match(added, /::warning title=Near a time limit::/u);
  assert.doesNotMatch(added, /process\.exit|::error|throw /u);
  assert.ok(added.trimEnd().endsWith('}'), 'nothing runs outside the try');
  assert.match(added, /^\} catch \(error\) \{$/mu);
});
