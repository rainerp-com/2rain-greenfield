"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// RUN-FASTER-1: scripts/ci-times.mjs reads finished runs' evidence and job
// lists; it gives the packer real seconds and names what is near a limit.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_fs_2 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const ci_times_mjs_1 = require("../../scripts/ci-times.mjs");
const pack_postgres_shards_mjs_1 = require("../../scripts/pack-postgres-shards.mjs");
const reachability_producers_js_1 = require("../helpers/reachability-producers.js");
const RUNNER = '/home/runner/work/repo/repo/';
const f = (name) => `test/postgres/${name}.test.ts`;
const suite = (suiteId, files, extra = {}) => ({
    version: 2,
    suiteId,
    suiteSucceeded: true,
    files: Object.entries(files).map(([name, seconds]) => ({
        path: RUNNER + f(name),
        durationMs: seconds * 1000,
    })),
    ...extra,
});
const workflow = (0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8');
function sandbox(run) {
    const root = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'ci-times-'));
    try {
        run(root);
    }
    finally {
        (0, node_fs_1.rmSync)(root, { recursive: true, force: true });
    }
}
(0, node_test_1.default)('three runs give each general file its three times, longest median first', () => {
    const { files, unmeasured } = (0, ci_times_mjs_1.measuredSecondsOf)([
        [suite('postgres-1', { a: 100, b: 700 }), suite('unit-1', { named: 9 })],
        [suite('postgres-1', { a: 130, b: 500 })],
        [suite('postgres-1', { a: 110, b: 841 })],
    ], [f('a'), f('b'), f('c')]);
    strict_1.default.deepEqual(files, {
        [f('b')]: [700, 500, 841],
        [f('a')]: [100, 130, 110],
    });
    strict_1.default.deepEqual(Object.keys(files), [f('b'), f('a')]);
    strict_1.default.deepEqual(unmeasured, [f('c')], 'a file no run measured is named');
    // The packer takes exactly this: b, estimated at 450 s, becomes 700 s and
    // leaves the shard it shared.
    const packed = (0, pack_postgres_shards_mjs_1.packGeneralShards)([
        { file: f('a'), number: 1, seconds: 30 },
        { file: f('b'), number: 1, seconds: 450 },
        { file: f('c'), number: 2, seconds: 100 },
    ], { budgetSeconds: 480, singleFileShardCeilingSeconds: 1100 }, { measured: files });
    const at = Object.fromEntries(packed.members.map((m) => [m.file, m]));
    strict_1.default.equal(at[f('b')]?.seconds, 700);
    strict_1.default.notEqual(at[f('a')]?.number, at[f('b')]?.number);
});
(0, node_test_1.default)('a suite that failed or was stopped gives no time', () => {
    const stopped = suite('postgres-1', { a: 5 }, { suiteSucceeded: false });
    strict_1.default.deepEqual((0, ci_times_mjs_1.measuredSecondsOf)([[stopped]], [f('a')]), {
        files: {},
        unmeasured: [f('a')],
    });
});
(0, node_test_1.default)('one directory is one run: evidence held twice, or none, is refused', () => {
    sandbox((root) => {
        const write = (folder, name, value) => {
            (0, node_fs_1.mkdirSync)((0, node_path_1.join)(root, folder), { recursive: true });
            (0, node_fs_2.writeFileSync)((0, node_path_1.join)(root, folder, name), JSON.stringify(value));
        };
        strict_1.default.throws(() => (0, ci_times_mjs_1.readRun)((0, node_path_1.join)(root, 'absent')), /CI_TIMES_NO_EVIDENCE/u);
        strict_1.default.throws(() => (0, ci_times_mjs_1.readRun)(root), /CI_TIMES_NO_EVIDENCE/u);
        // As `gh run download` lays it out: one folder per artifact.
        write('reachability-postgres-1-x', 'postgres-1.json', suite('postgres-1', { a: 1 }));
        write('reachability-browser-x', 'browser.raw.json', { suites: [] });
        write('reachability-browser-x', 'browser.argv.json', { version: 1 });
        strict_1.default.deepEqual((0, ci_times_mjs_1.readRun)(root).map(({ suiteId }) => suiteId), ['postgres-1']);
        write('attempt-2', 'postgres-1.json', suite('postgres-1', { a: 2 }));
        strict_1.default.throws(() => (0, ci_times_mjs_1.readRun)(root), /CI_TIMES_TWO_RUNS/u);
    });
});
(0, node_test_1.default)('a runner path becomes the repository path; any other path is refused', () => {
    strict_1.default.equal((0, ci_times_mjs_1.repositoryPath)(`${RUNNER}test/unit/a.test.ts`), 'test/unit/a.test.ts');
    strict_1.default.equal((0, ci_times_mjs_1.repositoryPath)(`${RUNNER}apps/web/test/browser/a.spec.ts`), 'apps/web/test/browser/a.spec.ts');
    strict_1.default.equal((0, ci_times_mjs_1.repositoryPath)('test/unit/a.test.ts'), 'test/unit/a.test.ts');
    strict_1.default.throws(() => (0, ci_times_mjs_1.repositoryPath)('/etc/passwd'), /CI_TIMES_PATH_UNKNOWN/u);
});
(0, node_test_1.default)('every ci.yml job limit is read, matrix names and tier limits included', () => {
    const limits = (0, ci_times_mjs_1.readJobLimits)(workflow);
    const ids = [
        ...workflow
            .slice(workflow.indexOf('\njobs:\n'))
            .matchAll(/^ {2}([\w-]+):$/gmu),
    ].map(([, id]) => id);
    strict_1.default.deepEqual(limits.map(({ id }) => id), ids);
    const minutes = (id, tier = 'full') => limits.find((job) => job.id === id)?.minutes(tier);
    strict_1.default.equal(minutes('postgres'), 30);
    strict_1.default.equal(minutes('quality'), 25);
    strict_1.default.equal(minutes('quality', 'quick'), 35);
    for (const { minutes: read } of limits)
        strict_1.default.ok(read('full') > 0);
    // Every producer's job has a limit of its own to be measured against.
    for (const { ciJob } of reachability_producers_js_1.reachabilityProducers)
        strict_1.default.ok((minutes(ciJob) ?? 360) <= 35, ciJob);
});
(0, node_test_1.default)('a job over 60 % of its limit is named; one below, skipped or unknown is not', () => {
    const job = (name, minutes, extra = {}) => ({
        name,
        conclusion: 'success',
        started_at: '2026-12-24T10:00:00Z',
        completed_at: new Date(Date.UTC(2026, 11, 24, 10, minutes)).toISOString(),
        ...extra,
    });
    const near = (0, ci_times_mjs_1.jobsNearLimit)([
        job('PostgreSQL schema and isolation (shard 185)', 19),
        job('PostgreSQL schema and isolation (shard 2)', 18),
        job('Inventory browser runner', 18),
        job('Browser runner', 19, { conclusion: 'skipped' }),
        job('CodeQL', 59),
        job('Architecture and hygiene tests', 35, { conclusion: 'cancelled' }),
    ], workflow);
    strict_1.default.deepEqual(near.map(({ name }) => name), [
        'Architecture and hygiene tests',
        'Inventory browser runner',
        'PostgreSQL schema and isolation (shard 185)',
    ]);
    strict_1.default.equal((0, ci_times_mjs_1.nearLimitLine)(near[1]), 'job Inventory browser runner: 1080 s, 90 % of its 1200 s');
});
(0, node_test_1.default)('without a job list a job is named by the time of all its own suites', () => {
    const near = (0, ci_times_mjs_1.jobTestsNearLimit)([
        suite('unit-walkthroughs', {}, { suiteDurationMs: 700_000 }),
        suite('unit-compile-perf', {}, { suiteDurationMs: 230_000 }),
        suite('postgres-1', {}, { suiteDurationMs: 1_000_000 }),
        suite('postgres-2', {}, { suiteDurationMs: 1_100_000 }),
        suite('unit-1', {}, { suiteDurationMs: 800_000 }),
        suite('unit-2', {}, { suiteDurationMs: 800_000 }),
    ], reachability_producers_js_1.reachabilityProducers, workflow, 'full');
    strict_1.default.deepEqual(near.map(({ name }) => name), ['unit-walkthroughs', 'postgres-2']);
});
(0, node_test_1.default)('a test over 75 % of its own limit is named, by the number beside its title', () => {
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
    const limitOf = (title) => (0, ci_times_mjs_1.readTestLimits)(f('x'), source)
        .filter(({ matches }) => matches(title))
        .map(({ milliseconds }) => milliseconds);
    strict_1.default.deepEqual(limitOf('plain'), [300_000]);
    strict_1.default.deepEqual(limitOf('by constant'), [600_000]);
    strict_1.default.deepEqual(limitOf('a step'), [1_000]);
    strict_1.default.deepEqual(limitOf('receive stock twice'), [100_000]);
    strict_1.default.deepEqual(limitOf('no limit'), []);
    strict_1.default.deepEqual(limitOf('limit from elsewhere'), []);
    const timed = (name, seconds, timeoutMs) => ({
        name,
        durationMs: seconds * 1000,
        ...(timeoutMs === undefined ? {} : { timeoutMs }),
    });
    const { near, unlimited } = (0, ci_times_mjs_1.testsNearLimit)([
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
    ], () => source);
    strict_1.default.deepEqual(near.map(({ name }) => name), ['receive stock twice', 'clicks', 'plain']);
    strict_1.default.equal(unlimited, 2);
});
(0, node_test_1.default)('the command writes what the packer reads, and near-limit exits 1 when it names one', () => {
    sandbox((root) => {
        const run = (0, node_path_1.join)(root, 'run');
        (0, node_fs_1.mkdirSync)(run);
        const first = reachability_producers_js_1.reachabilityProducers.find(({ id }) => id === 'postgres-1');
        const file = first?.argv[0] ?? '';
        (0, node_fs_2.writeFileSync)((0, node_path_1.join)(run, 'postgres-1.json'), JSON.stringify({
            version: 2,
            suiteId: 'postgres-1',
            suiteSucceeded: true,
            files: [{ path: RUNNER + file, durationMs: 12_345 }],
        }));
        const out = (0, node_path_1.join)(root, 'seconds.json');
        const cli = (...args) => (0, node_child_process_1.execFileSync)(process.execPath, [(0, node_path_1.resolve)('scripts/ci-times.mjs'), ...args], {
            encoding: 'utf8',
        });
        strict_1.default.match(cli('seconds', run, '--out', out), /1 files from 1 run/u);
        strict_1.default.deepEqual(JSON.parse((0, node_fs_1.readFileSync)(out, 'utf8')), {
            files: { [file]: [12] },
        });
        strict_1.default.match(cli('near-limit', '--evidence', run), /0 near a limit/u);
        const jobs = (0, node_path_1.join)(root, 'jobs.json');
        (0, node_fs_2.writeFileSync)(jobs, JSON.stringify({
            jobs: [
                {
                    name: 'Browser runner',
                    conclusion: 'success',
                    started_at: '2026-12-24T10:00:00Z',
                    completed_at: '2026-12-24T10:13:00Z',
                },
            ],
        }));
        strict_1.default.equal((0, ci_times_mjs_1.main)(['near-limit', '--jobs', jobs]), 1);
        strict_1.default.throws(() => (0, ci_times_mjs_1.main)(['near-limit']), /CI_TIMES_ARGUMENT_INVALID/u);
        strict_1.default.throws(() => (0, ci_times_mjs_1.main)(['seconds', run]), /CI_TIMES_ARGUMENT_INVALID/u);
    });
});
(0, node_test_1.default)('the evidence reporter records each test and the suite with its time', () => {
    // The real reporter over a real run, in a scratch folder of the repository.
    const { suiteDurationMs, files } = JSON.parse((0, node_child_process_1.execFileSync)(process.execPath, [
        '--input-type=module',
        '-e',
        `import reporter from ${JSON.stringify((0, node_path_1.resolve)('test/helpers/node-test-evidence-reporter.mjs'))};
         const file = ${JSON.stringify((0, node_path_1.resolve)('test/unit/x.test.ts'))};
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
    ], {
        encoding: 'utf8',
        env: {
            ...process.env,
            REACHABILITY_SUITE_ID: 'unit-1',
            REACHABILITY_RUN_ID: 'fixture-run',
        },
    }));
    strict_1.default.equal(suiteDurationMs, 60);
    strict_1.default.deepEqual(files, [
        {
            path: (0, node_path_1.resolve)('test/unit/x.test.ts'),
            realResultCount: 1,
            durationMs: 50,
            tests: [{ name: 'one', durationMs: 41 }],
        },
    ]);
});
(0, node_test_1.default)('the run summary names what is near a limit as a warning, never as a failure', () => {
    const report = (0, node_fs_1.readFileSync)('.github/scripts/report-ci-timings.mjs', 'utf8');
    const added = report.slice(report.indexOf('// RUN-FASTER-1'));
    strict_1.default.match(added, /jobTestsNearLimit\(/u);
    strict_1.default.match(added, /testsNearLimit\(/u);
    strict_1.default.match(added, /::warning title=Near a time limit::/u);
    strict_1.default.doesNotMatch(added, /process\.exit|::error|throw /u);
    strict_1.default.ok(added.trimEnd().endsWith('}'), 'nothing runs outside the try');
    strict_1.default.match(added, /^\} catch \(error\) \{$/mu);
});
