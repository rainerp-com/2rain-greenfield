"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_url_1 = require("node:url");
const promises_1 = require("node:timers/promises");
const node_test_1 = __importDefault(require("node:test"));
const quick_ci_js_1 = require("../helpers/quick-ci.js");
const reachability_producers_js_1 = require("../helpers/reachability-producers.js");
const load = async (name) => (await import((0, node_url_1.pathToFileURL)((0, node_path_1.resolve)(`.github/scripts/${name}`)).href));
const narrow = () => load('pr-narrow-reuse.mjs');
const full = "if: needs.select.outputs.promote == 'false' && needs.select.outputs.tier == 'full'";
const whole = (id) => `if: needs.select.outputs.promote == 'false' && (needs.select.outputs.tier == 'full' || contains(fromJSON(needs.select.outputs.repeat), '${id}'))`;
const WORKFLOW = `name: CI
jobs:
  select:
    name: Select CI tier and covered tests
  promote:
    name: Run full CI on the selected commit
    if: needs.select.outputs.promote == 'true'
  quality:
    name: Clean install, quality, and build
    if: needs.select.outputs.promote == 'false'
  node-suites:
    name: Compiler, integration, agent and selected tests
    if: needs.select.outputs.promote == 'false'
  postgres:
    ${full}
    name: PostgreSQL schema and isolation (shard \${{ matrix.shard }})
    strategy:
      matrix:
        shard: [1, 2, 3, 4]
    steps:
      - name: Check schema drift
        if: matrix.shard == 1
        run: corepack pnpm check:schema
      - name: Build
        if: matrix.shard == 2
        run: corepack pnpm build
  browser:
    ${full}
    name: Browser
  browser-customization:
    ${whole('browser-customization')}
    name: Customization browser runner
    steps:
      - name: Run customization browser tests
        run: corepack pnpm test:browser:customization
  postgres-install:
    ${whole('postgres-install')}
    name: Suite install
    steps:
      - name: Download the commit under test
        env:
          GH_TOKEN: x
        run: bash -c "$DOWNLOAD" download one
      - name: Install frozen dependencies
        run: bash scripts/ci-install.sh
      - name: Run install tests
        id: replay
        run: corepack pnpm test:postgres:install
      - name: Retain evidence
        uses: actions/upload-artifact@${'a'.repeat(40)} # v4
  postgres-odd:
    ${whole('postgres-odd')}
    name: Suite odd
    steps:
      - name: Run odd tests
        run: corepack pnpm test:postgres:odd
      - name: Compare the books
        run: node scripts/books.mjs
  language-coverage:
    ${whole('language-coverage')}
    name: Language coverage obligations
    steps:
      - name: Check language coverage obligations
        run: corepack pnpm check:language-coverage
  reachability:
    name: Executed-file reachability (\${{ needs.select.outputs.tier }} \${{ inputs.merge_sha || github.sha }})
    if: \${{ !cancelled() && needs.select.outputs.promote != 'true' }}
  ci-gate:
    name: CI gate
    if: always()
`;
const shard = (n) => `PostgreSQL schema and isolation (shard ${n})`;
const pg = (name) => `test/postgres/${name}.test.ts`;
const PR = 7;
function world(t) {
    const dir = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'ci-small-changes-'));
    t.after(() => (0, node_fs_1.rmSync)(dir, { recursive: true, force: true }));
    const raw = (...args) => (0, node_child_process_1.execFileSync)('git', args, { cwd: dir, encoding: 'utf8' }).trim();
    const write = (path, body) => {
        (0, node_fs_1.mkdirSync)((0, node_path_1.dirname)((0, node_path_1.join)(dir, path)), { recursive: true });
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, path), body);
    };
    const commit = (files) => {
        raw('checkout', '-q', 'packet/LANE');
        for (const [path, body] of Object.entries(files))
            if (body === null)
                raw('rm', '-q', path);
            else
                write(path, body);
        raw('add', '-A');
        raw('commit', '-q', '--allow-empty', '-m', 'step');
        return raw('rev-parse', 'HEAD');
    };
    const merge = (base, head) => {
        raw('checkout', '-q', '--detach', base);
        raw('merge', '-q', '--no-ff', '--no-edit', head);
        return raw('rev-parse', 'HEAD');
    };
    raw('init', '-qb', 'main');
    raw('config', 'user.name', 'Fixture');
    raw('config', 'user.email', 'fixture@example.invalid');
    raw('commit', '-q', '--allow-empty', '-m', 'root');
    raw('checkout', '-q', '-b', 'packet/LANE');
    const tagged = (n, seconds, body = '') => `// postgres-suite: postgres-${n} (estimate ${seconds} s)\n${body}`;
    let base = commit({
        '.github/workflows/ci.yml': WORKFLOW,
        'package.json': JSON.stringify({
            scripts: Object.fromEntries(['install', 'odd'].map((id) => [
                `test:postgres:${id}`,
                `bash scripts/run-suite.sh postgres-${id} -- node --import tsx test/helpers/run-postgres-suite.ts postgres-${id}`,
            ])),
        }),
        'test/helpers/deep.ts': 'export const deep = 1;\n',
        [pg('install')]: "// postgres-suite: postgres-install\nimport '../helpers/deep.js';\n",
        [pg('install-too')]: '// postgres-suite: postgres-install\n',
        [pg('odd')]: '// postgres-suite: postgres-odd\n',
        'src/a.ts': 'export const a = 1;\n',
        'scripts/tool.sh': 'echo reach-tool\n',
        'test/helpers/near.ts': 'export const near = 1;\n',
        'test/helpers/middle.ts': "import './near.js';\n",
        'test/helpers/reach-tool.ts': 'export const wide = 1;\n',
        [pg('first')]: tagged(1, 100),
        [pg('second')]: tagged(2, 100),
        [pg('second-too')]: tagged(2, 200),
        [pg('third')]: tagged(3, 100, "import '../helpers/middle.js';\n"),
        [pg('long')]: tagged(4, 1450),
    });
    raw('branch', '-qf', 'main', base);
    const previous = commit({ 'src/a.ts': 'export const a = 2;\n' });
    let id = 40;
    const runs = {};
    const queue = [];
    const commits = {};
    const jobs = {};
    // A full run of `head`: every job green, but for the ones named otherwise.
    const ran = (head, conclusions = {}, changes = {}, rollUp = 'success') => {
        const sha = merge(base, head);
        id++;
        runs[head] = [
            ...(runs[head] ?? []),
            {
                id,
                run_attempt: 1,
                event: 'workflow_dispatch',
                head_sha: head,
                display_title: `CI full · ${sha}`,
                ...changes,
            },
        ];
        commits[sha] = {
            sha,
            tree: { sha: raw('rev-parse', `${sha}^{tree}`) },
            parents: [{ sha: base }, { sha: head }],
        };
        const names = [
            'Clean install, quality, and build',
            'Compiler, integration, agent and selected tests',
            ...[1, 2, 3, 4].map(shard),
            'Browser',
            'Customization browser runner',
            'Suite install',
            'Suite odd',
            'Language coverage obligations',
        ];
        jobs[id] = names.map((name) => ({
            name,
            conclusion: name in conclusions ? conclusions[name] : 'success',
        }));
        jobs[id].push({
            name: `Executed-file reachability (full ${sha})`,
            conclusion: rollUp,
        });
        return id;
    };
    // GitHub also knows a merge that no run of `ran` made.
    const tell = (sha) => {
        commits[sha] = {
            sha,
            tree: { sha: raw('rev-parse', `${sha}^{tree}`) },
            parents: raw('rev-list', '--parents', '-n', '1', sha)
                .split(' ')
                .slice(1)
                .map((parent) => ({ sha: parent })),
        };
    };
    const get = (path) => {
        const listing = (all) => Promise.resolve({ total_count: all.length, workflow_runs: all });
        let match = /head_sha=([0-9a-f]{40})&event=workflow_dispatch/u.exec(path);
        if (match)
            return listing(runs[match[1]] ?? []);
        if (path.includes('event=merge_group'))
            return listing(queue);
        match = /^actions\/runs\/(\d+)$/u.exec(path);
        if (match)
            return Promise.resolve(Object.values(runs)
                .flat()
                .find((run) => run.id === Number(match[1])));
        match = /^git\/commits\/([0-9a-f]{40})$/u.exec(path);
        if (match && commits[match[1]])
            return Promise.resolve(commits[match[1]]);
        match = /^actions\/runs\/(\d+)\/attempts\/1\/jobs\?/u.exec(path);
        const found = match && jobs[Number(match[1])];
        if (found)
            return Promise.resolve({ total_count: found.length, jobs: found });
        return Promise.reject(new Error(`HTTP 404 ${path}`));
    };
    const decide = async (head, { onto = base, plan = { tier: 'full', promote: 'true' }, env = {}, clock = {}, } = {}) => {
        const { decideNarrow } = await narrow();
        const { runGit } = await load('pr-records-reuse.mjs');
        merge(onto, head);
        return decideNarrow({
            env: {
                GITHUB_EVENT_NAME: 'pull_request',
                GITHUB_REF: 'refs/pull/7/merge',
                GITHUB_REPOSITORY: 'owner/repo',
                ...env,
            },
            event: {
                pull_request: {
                    number: PR,
                    head: { sha: head, repo: { full_name: 'owner/repo' } },
                    base: { sha: onto },
                },
            },
            plan,
            git: runGit(dir),
            get,
            ...clock,
        });
    };
    return {
        get,
        setBase: (sha) => {
            base = sha;
            raw('branch', '-qf', 'main', sha);
        },
        raw,
        commit,
        merge,
        ran,
        tell,
        decide,
        queue,
        runs,
        jobs,
        base,
        previous,
        tagged,
    };
}
(0, node_test_1.default)('a cure in a test repeats that test and the whole red shard, not all of full', async (t) => {
    const w = world(t);
    const run = w.ran(w.previous, { [shard(2)]: 'failure' });
    const head = w.commit({
        [pg('second')]: w.tagged(2, 100, '// cured\n'),
        'docs/execution/packets/LANE.md': 'the cure\n',
        'test/evidence/LANE.expected-red.json': '{}\n',
    });
    const decision = await w.decide(head);
    strict_1.default.equal(decision.narrow, true, decision.reason);
    strict_1.default.deepEqual(decision.files, [pg('second-too'), pg('second')]);
    strict_1.default.deepEqual(decision.notGreen, [shard(2)]);
    strict_1.default.equal(decision.runId, run);
    strict_1.default.equal(decision.since, w.previous);
    const { narrowOutputs } = await narrow();
    strict_1.default.equal(narrowOutputs(decision), `tier=quick\nfiles=${JSON.stringify(decision.files)}\nbrowser=false\npromote=false\nrepeat=[]\nreused_run=${run}\n`);
    strict_1.default.match(narrowOutputs({ files: ['apps/web/test/browser/a.spec.ts'], runId: 1 }), /^browser=true$/mu);
});
(0, node_test_1.default)('a changed test runs again though its shard was green, and an empty commit repeats only what was not green', async (t) => {
    const w = world(t);
    w.ran(w.previous, { [shard(2)]: 'cancelled' });
    const empty = w.commit({});
    strict_1.default.deepEqual((await w.decide(empty)).files, [
        pg('second-too'),
        pg('second'),
    ]);
    const head = w.commit({ [pg('third')]: w.tagged(3, 100, '// edited\n') });
    strict_1.default.deepEqual((await w.decide(head)).files, [
        pg('second-too'),
        pg('second'),
        pg('third'),
    ]);
});
(0, node_test_1.default)('anything but tests, helpers, controls and records runs full', async (t) => {
    for (const files of [
        { 'src/a.ts': 'export const a = 3;\n' },
        { '.github/workflows/ci.yml': `${WORKFLOW}# edited\n` },
        { 'package.json': '{}\n' },
        { 'db/migrations/1.sql': 'select 1;\n' },
        { 'test/fixtures/x.json': '{}\n' },
        { 'test/helpers/new.ts': 'export {};\n' },
        { 'test/compiler/performance-budget.test.ts': '\n' },
        { [pg('second')]: null },
    ]) {
        const w = world(t);
        w.ran(w.previous, { [shard(2)]: 'failure' });
        const cure = w.commit(files);
        // Also when a harmless commit follows it.
        for (const head of [cure, w.commit({ [pg('third')]: w.tagged(3, 9) })]) {
            const decision = await w.decide(head);
            strict_1.default.equal(decision.narrow, false, Object.keys(files)[0]);
        }
    }
});
(0, node_test_1.default)('a run replaced before its first job says nothing, one stopped later does', async (t) => {
    const w = world(t);
    const run = w.ran(w.previous, { [shard(2)]: 'failure' });
    const empty = w.ran(w.previous, {}, { conclusion: 'cancelled' });
    w.jobs[empty] = [];
    const head = w.commit({ [pg('second')]: w.tagged(2, 100, '// cured\n') });
    const decision = await w.decide(head);
    strict_1.default.equal(decision.narrow, true, decision.reason);
    strict_1.default.equal(decision.runId, run);
    strict_1.default.deepEqual(decision.notGreen, [shard(2)]);
    w.jobs[empty] = [{ name: 'Browser', conclusion: 'cancelled' }];
    strict_1.default.equal((await w.decide(head)).narrow, false);
});
(0, node_test_1.default)('a small push waits for a full run that is well under way, and only for that', async (t) => {
    const started = Date.parse('2026-12-28T10:00:00Z');
    const asked = async (minutes, ends) => {
        const w = world(t);
        const id = w.ran(w.previous, { [shard(2)]: 'failure' }, { status: 'in_progress', created_at: new Date(started).toISOString() });
        let time = started + minutes * 60_000;
        let waits = 0;
        const decision = await w.decide(w.commit({ [pg('second')]: w.tagged(2, 100, '// cured\n') }), {
            clock: {
                now: () => time,
                say: () => { },
                wait: () => {
                    time += 60_000;
                    if (++waits === 3 && ends)
                        Object.assign(w.runs[w.previous][0], {
                            status: 'completed',
                            conclusion: ends,
                        });
                    return Promise.resolve();
                },
            },
        });
        return { decision, waits, id };
    };
    const { decision, waits, id } = await asked(40, 'failure');
    strict_1.default.equal(waits, 3);
    strict_1.default.equal(decision.narrow, true, decision.reason);
    strict_1.default.equal(decision.runId, id);
    strict_1.default.deepEqual(decision.notGreen, [shard(2)]);
    strict_1.default.equal((await asked(10, 'failure')).waits, 0, 'a young run');
    strict_1.default.equal((await asked(95, 'failure')).waits, 0, 'a run that hangs');
    const hangs = await asked(80, null);
    strict_1.default.ok(hangs.waits > 0 && hangs.waits < 15, String(hangs.waits));
});
(0, node_test_1.default)('a red or unfinished job that is not a plain shard runs full', async (t) => {
    for (const [name, conclusion] of [
        ['Browser', 'failure'],
        ['Browser', null],
        ['Compiler, integration, agent and selected tests', 'failure'],
        // Shard 1 also checks the schema: running its files is not the same.
        [shard(1), 'failure'],
    ]) {
        const w = world(t);
        w.ran(w.previous, { [name]: conclusion });
        const decision = await w.decide(w.commit({ [pg('third')]: w.tagged(3, 9) }));
        strict_1.default.equal(decision.narrow, false, name);
        strict_1.default.match(decision.reason, /cannot be repeated alone/u);
    }
});
(0, node_test_1.default)('a red Customize browser job is repeated by itself', async (t) => {
    const { BROWSER_JOBS } = await narrow();
    const w = world(t);
    w.ran(w.previous, { 'Customization browser runner': 'failure' });
    const decision = await w.decide(w.commit({}));
    strict_1.default.equal(decision.narrow, true, decision.reason);
    strict_1.default.deepEqual(decision.files, []);
    strict_1.default.deepEqual(decision.repeat, ['browser-customization']);
    // It has a machine of its own, so a long shard beside it still fits.
    const both = world(t);
    both.ran(both.previous, {
        'Customization browser runner': 'failure',
        [shard(4)]: 'failure',
    });
    const beside = await both.decide(both.commit({}));
    strict_1.default.deepEqual(beside.files, [pg('long')]);
    strict_1.default.deepEqual(beside.repeat, ['browser-customization']);
    // A changed journey takes 13 minutes or more: its job runs it, not the other.
    const edited = world(t);
    edited.ran(edited.previous);
    const spec = BROWSER_JOBS.get('Customization browser runner')[0];
    const changed = await edited.decide(edited.commit({ [spec]: '\n' }));
    strict_1.default.deepEqual(changed.files, []);
    strict_1.default.deepEqual(changed.repeat, ['browser-customization']);
    // The list is what each job really runs, no file more or less.
    const read = (path) => (0, node_fs_1.readFileSync)((0, node_path_1.resolve)(path), 'utf8');
    const workflow = read('.github/workflows/ci.yml');
    const scripts = JSON.parse(read('package.json')).scripts;
    const selectors = read('apps/web/playwright.shared.ts');
    const specs = (0, node_child_process_1.execFileSync)('git', ['ls-files', 'apps/web/test/browser'], {
        encoding: 'utf8',
    }).split('\n');
    for (const [name, files] of BROWSER_JOBS) {
        const job = workflow.slice(workflow.indexOf(`    name: ${name}\n`));
        const script = /run: corepack pnpm (test:browser:[\w-]+)/u.exec(job)[1];
        const config = /--config (\S+)$/u.exec(scripts[script])[1];
        const own = /testMatch: (\w+),/u.exec(read(config))[1];
        strict_1.default.doesNotMatch(read(config), /testIgnore/u);
        const pattern = new RegExp(`export const ${own} =\\s+/(.+)/u;`, 'u').exec(selectors)[1];
        strict_1.default.deepEqual(specs.filter((path) => new RegExp(pattern, 'u').test(path)).sort(), [...files].sort(), name);
    }
});
const INSTALL = 'Suite install';
const cureOfInstall = {
    [pg('install')]: "// postgres-suite: postgres-install\nimport '../helpers/deep.js';\n// cured\n",
};
(0, node_test_1.default)('a red suite job is repeated by itself, alone or beside a red shard', async (t) => {
    const w = world(t);
    w.ran(w.previous, { [INSTALL]: 'failure' });
    const cure = w.commit(cureOfInstall);
    const alone = await w.decide(cure);
    strict_1.default.equal(alone.narrow, true, alone.reason);
    // The job runs all files of the suite, so none is run a second time.
    strict_1.default.deepEqual(alone.repeat, ['postgres-install']);
    strict_1.default.deepEqual(alone.files, []);
    strict_1.default.equal(alone.seconds, 0);
    const { narrowOutputs } = await narrow();
    strict_1.default.match(narrowOutputs(alone), /^promote=false\nrepeat=\["postgres-install"\]\nreused_run=\d+$/mu);
    // The longest shard and a whole suite together: the suite is not counted.
    w.ran(w.previous, { [INSTALL]: 'failure', [shard(4)]: 'failure' });
    const both = await w.decide(cure);
    strict_1.default.equal(both.narrow, true, both.reason);
    strict_1.default.deepEqual(both.repeat, ['postgres-install']);
    strict_1.default.deepEqual(both.files, [pg('long')]);
    strict_1.default.equal(both.seconds, 1450);
});
(0, node_test_1.default)('a red suite job beside a change of the product runs full', async (t) => {
    const w = world(t);
    w.ran(w.previous, { [INSTALL]: 'failure' });
    const head = w.commit({
        ...cureOfInstall,
        'src/a.ts': 'export const a = 3;\n',
    });
    strict_1.default.equal((await w.decide(head)).narrow, false);
});
(0, node_test_1.default)('a file of a suite whose time nobody stated runs with its whole suite', async (t) => {
    const w = world(t);
    w.ran(w.previous);
    const helper = w.commit({
        'test/helpers/deep.ts': 'export const deep = 2;\n',
    });
    for (const head of [helper, w.commit(cureOfInstall)]) {
        const decision = await w.decide(head);
        strict_1.default.equal(decision.narrow, true, decision.reason);
        strict_1.default.deepEqual(decision.repeat, ['postgres-install']);
        strict_1.default.deepEqual(decision.files, []);
    }
});
(0, node_test_1.default)('a suite job with a step of its own is not repeated alone, and the step is named', async (t) => {
    const w = world(t);
    w.ran(w.previous, { 'Suite odd': 'failure' });
    const { narrow: small, reason } = await w.decide(w.commit({}));
    strict_1.default.equal(small, false);
    strict_1.default.match(reason, /"Suite odd" was not green and cannot be repeated alone: its step "Compare the books"/u);
    const first = world(t);
    first.ran(first.previous, { [shard(1)]: 'failure' });
    strict_1.default.match((await first.decide(first.commit({}))).reason, /its step "Check schema drift"/u);
});
(0, node_test_1.default)('a suite job that was stopped is repeated, and a second attempt is full', async (t) => {
    const w = world(t);
    w.ran(w.previous, { [INSTALL]: 'cancelled' }, { conclusion: 'cancelled' });
    const head = w.commit({});
    const decision = await w.decide(head);
    strict_1.default.equal(decision.narrow, true, decision.reason);
    strict_1.default.deepEqual(decision.notGreen, [INSTALL]);
    strict_1.default.deepEqual(decision.repeat, ['postgres-install']);
    w.ran(w.previous, {}, { run_attempt: 2 });
    strict_1.default.match((await w.decide(head)).reason, /was run again/u);
});
(0, node_test_1.default)('a job that ran nothing, at the download or because it was skipped, is repeated by itself', async (t) => {
    const odd = 'Suite odd';
    const steps = (download, tests) => [
        { name: 'Set up job', conclusion: 'success' },
        { name: 'Download the commit under test', conclusion: download },
        { name: 'Run odd tests', conclusion: tests },
        { name: 'Complete job', conclusion: 'success' },
    ];
    const decided = async (given, name = odd) => {
        const w = world(t);
        const id = w.ran(w.previous, { [name]: 'failure' });
        const job = w.jobs[id].find((one) => one.name === name);
        Object.assign(job, { steps: given });
        return w.decide(w.commit({}));
    };
    const lost = await decided(steps('failure', 'skipped'));
    strict_1.default.equal(lost.narrow, true, lost.reason);
    strict_1.default.deepEqual(lost.repeat, ['postgres-odd']);
    strict_1.default.equal((await decided(steps('success', 'failure'))).narrow, false);
    strict_1.default.equal((await decided(steps('success', 'skipped'))).narrow, false);
    strict_1.default.equal((await decided(steps('failure', 'failure'))).narrow, false);
    strict_1.default.equal((await decided(undefined)).narrow, false, 'no steps shown');
    const suites = 'Compiler, integration, agent and selected tests';
    strict_1.default.deepEqual((await decided(steps('failure', 'skipped'), suites)).repeat, ['node-suites']);
    // One download that failed does not hide a run in which the tests were red.
    const twice = world(t);
    const id = twice.ran(twice.previous, { [odd]: 'failure' });
    const job = twice.jobs[id].find((one) => one.name === odd);
    Object.assign(job, { steps: steps('failure', 'skipped') });
    twice.ran(twice.previous, { [odd]: 'failure' });
    strict_1.default.equal((await twice.decide(twice.commit({}))).narrow, false);
});
(0, node_test_1.default)('language coverage skipped by a red unit test runs again with the suites it reads', async (t) => {
    const coverage = 'Language coverage obligations';
    const w = world(t);
    w.ran(w.previous, { [coverage]: 'skipped', [shard(2)]: 'failure' });
    const decision = await w.decide(w.commit({}));
    strict_1.default.equal(decision.narrow, true, decision.reason);
    strict_1.default.deepEqual(decision.repeat, ['language-coverage', 'node-suites']);
    strict_1.default.equal(decision.seconds, 700);
    const red = world(t);
    red.ran(red.previous, { [coverage]: 'failure' });
    strict_1.default.match((await red.decide(red.commit({}))).reason, /its step "Check language coverage obligations"/u);
});
(0, node_test_1.default)("ci.yml's own jobs: which are repeated whole, by which suite, on both tiers", async () => {
    const { readCiJobs, repeatsWhole, onlySuite } = await load('ci-job-names.mjs');
    const ci = (0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8');
    const repeated = readCiJobs(ci).filter(repeatsWhole);
    // Every named suite of the producers stands here, by the script of its job.
    for (const { id, ciJob, runner } of reachability_producers_js_1.reachabilityProducers) {
        if (!/^(?:postgres-[a-z]|browser|performance)/u.test(id))
            continue;
        const job = repeated.find((one) => one.id === ciJob);
        strict_1.default.ok(job, `${id}: its job is not repeated whole`);
        strict_1.default.match(onlySuite(job).script ?? '', /^test:/u, `${id} ${runner}`);
    }
    strict_1.default.deepEqual(repeated
        .filter((job) => onlySuite(job).ownStep)
        .map((job) => [job.id, onlySuite(job).ownStep]), [
        ['language-coverage', 'Download unit executed-file evidence'],
        ['observability', 'Capture observability evidence'],
    ]);
    // A condition that names another job is unknown, so everything runs full.
    const { fullRunJobs } = await load('ci-job-names.mjs');
    strict_1.default.throws(() => fullRunJobs(WORKFLOW.replace("repeat), 'postgres-odd'", "repeat), 'postgres-od'"), 'a'.repeat(40)), /unknown job condition/u);
    strict_1.default.match(ci, /^ {6}repeat: \$\{\{ steps\.narrow_reuse\.outputs\.repeat \|\| '\[\]' \}\}$/mu);
    strict_1.default.match(ci.slice(ci.indexOf('\n  reachability:')), /^ {6}CI_REPEAT: \$\{\{ needs\.select\.outputs\.repeat \}\}$/mu);
    for (const script of ['integration', 'agent', 'contracts'])
        strict_1.default.match(ci, new RegExp(`if: needs\\.select\\.outputs\\.tier == 'full' \\|\\| contains\\(fromJSON\\(needs\\.select\\.outputs\\.repeat\\), 'node-suites'\\)[^\\n]*\\n {8}run: corepack pnpm test:${script}\\n`, 'u'));
});
(0, node_test_1.default)('the roll-up asks for each repeated job and its evidence', () => {
    const quick = new Set([
        ...['quality', 'unit', 'unit-walkthroughs', 'unit-upgrade'],
        ...['node-suites', 'architecture', 'architecture-long', 'security'],
    ]);
    const accepted = (repeat, changes = {}) => {
        const jobs = {
            ...Object.fromEntries([
                ...reachability_producers_js_1.reachabilityProducers.map(({ ciJob }) => ciJob),
                ...['language-coverage', 'quality', 'security', 'promote'],
            ].map((id) => [
                id,
                { result: quick.has(id) ? 'success' : 'skipped', outputs: {} },
            ])),
            select: {
                result: 'success',
                outputs: { tier: 'quick', promote: 'false', repeat },
            },
            ...changes,
        };
        return ((0, node_child_process_1.spawnSync)(process.execPath, ['--import', 'tsx', '.github/scripts/check-ci-results.mjs'], { env: { ...process.env, CI_JOB_RESULTS: JSON.stringify(jobs) } }).status === 0);
    };
    const id = 'postgres-composed-relation-install';
    const done = (result, replay = 'success') => ({
        [id]: { result, outputs: { replay } },
    });
    strict_1.default.equal(accepted('[]'), true);
    strict_1.default.equal(accepted(`["${id}"]`, done('success')), true);
    strict_1.default.equal(accepted(`["${id}"]`), false, 'skipped');
    strict_1.default.equal(accepted(`["${id}"]`, done('failure')), false);
    strict_1.default.equal(accepted(`["${id}"]`, done('success', 'skipped')), false);
    strict_1.default.equal(accepted('["no-such-job"]'), false);
    const before = [process.env.CI_FILES, process.env.CI_REPEAT];
    try {
        process.env.CI_FILES = '[]';
        const ids = (repeat) => {
            process.env.CI_REPEAT = repeat;
            return (0, quick_ci_js_1.quickSelection)().producers.map((producer) => producer.id);
        };
        strict_1.default.ok(!ids('[]').includes(id));
        strict_1.default.ok(ids(`["${id}"]`).includes(id));
        const suites = ids('["node-suites","language-coverage"]');
        for (const one of ['compiler', 'integration', 'agent', 'contracts'])
            strict_1.default.equal(suites.filter((other) => other === one).length, 1, one);
    }
    finally {
        for (const [at, name] of ['CI_FILES', 'CI_REPEAT'].entries())
            if (before[at] === undefined)
                delete process.env[name];
            else
                process.env[name] = before[at];
    }
});
(0, node_test_1.default)('the step that runs the selected tests and the roll-up choose the same files', () => {
    const ci = (0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8');
    const step = ci
        .split(/\n(?= {6}- )/u)
        .find((text) => text.includes('run-quick-node.mjs'));
    const rollUp = ci
        .slice(ci.indexOf('\n  reachability:\n'))
        .split('steps:')[0];
    const agent = reachability_producers_js_1.reachabilityProducers
        .find(({ id }) => id === 'agent')
        .argv.find((path) => path.endsWith('.test.ts'));
    const database = 'test/postgres/address-connector.test.ts';
    const outputs = {
        files: JSON.stringify([agent, database]),
    };
    const names = ['CI_FILES', 'CI_REPEAT'];
    const before = names.map((name) => process.env[name]);
    // Each chooses with what its own part of ci.yml hands it, nothing more.
    const chosen = (text) => {
        for (const name of names) {
            const output = new RegExp(`^ +${name}: \\$\\{\\{ needs\\.select\\.outputs\\.(\\w+) \\}\\}$`, 'mu').exec(text)?.[1];
            if (output)
                process.env[name] = outputs[output];
            else
                delete process.env[name];
        }
        return (0, quick_ci_js_1.quickSelection)().nodeFiles;
    };
    try {
        for (const [repeat, expected] of [
            ['["language-coverage","node-suites"]', [database]],
            ['[]', [agent, database]],
        ]) {
            outputs.repeat = repeat;
            strict_1.default.deepEqual(chosen(step), expected, 'the step');
            strict_1.default.deepEqual(chosen(rollUp), expected, 'the roll-up');
        }
    }
    finally {
        for (const [at, name] of names.entries())
            if (before[at] === undefined)
                delete process.env[name];
            else
                process.env[name] = before[at];
    }
});
(0, node_test_1.default)('a push can be asked beforehand: full, small, draft; nothing stays behind', async (t) => {
    const w = world(t);
    const dir = w.raw('rev-parse', '--show-toplevel');
    // The scripts of the merge under test answer, so the world needs them.
    const scripts = (0, node_child_process_1.execFileSync)('git', ['ls-files', '.github/scripts/*.mjs'], {
        encoding: 'utf8',
    })
        .trim()
        .split('\n');
    const { ask } = await load('pr-ask.mjs');
    w.raw('remote', 'add', 'origin', 'https://github.com/owner/repo.git');
    w.raw('checkout', '-q', 'packet/LANE');
    w.raw('reset', '-q', '--hard', w.base);
    const base = w.commit({
        ...Object.fromEntries(scripts.map((path) => [path, (0, node_fs_1.readFileSync)(path, 'utf8')])),
        'AGENTS.md': (0, node_fs_1.readFileSync)('AGENTS.md', 'utf8'),
    });
    w.setBase(base);
    const previous = w.commit({
        'src/a.ts': 'export const a = 2;\n',
        'docs/execution/packets/LANE.md': 'Status: BUILT\n',
    });
    let draft = false;
    let repo = 'owner/repo';
    const asked = async (head) => {
        w.raw('checkout', '-q', '--detach', head);
        const answer = await ask({
            number: PR,
            cwd: dir,
            fetchBase: () => { },
            get: (path) => {
                if (path === `pulls/${PR}`)
                    return Promise.resolve({
                        state: 'open',
                        draft,
                        head: { ref: 'packet/LANE', repo: { full_name: repo } },
                        base: { ref: 'main' },
                    });
                if (path === 'git/ref/heads/main')
                    return Promise.resolve({ object: { sha: base } });
                return w.get(path);
            },
        });
        strict_1.default.equal(w.raw('worktree', 'list').split('\n').length, 1);
        strict_1.default.equal(w.raw('rev-parse', 'HEAD'), head);
        return answer;
    };
    strict_1.default.match(await asked(previous), /^FULL: [^]*no full run/u);
    w.ran(previous, { [INSTALL]: 'failure' });
    const cure = w.commit(cureOfInstall);
    strict_1.default.match(await asked(cure), /^SMALL: [^]*- job postgres-install$/u);
    draft = true;
    strict_1.default.match(await asked(cure), /^QUICK: [^]*gate stays red/u);
    repo = 'somebody/repo';
    strict_1.default.match(await asked(cure), /from a fork: this cannot tell/u);
});
(0, node_test_1.default)('--ask moves no branch, and stopped halfway it leaves no worktree', async (t) => {
    const root = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'ci-ask-stop-'));
    t.after(() => (0, node_fs_1.rmSync)(root, { recursive: true, force: true }));
    const place = (name) => {
        (0, node_fs_1.mkdirSync)((0, node_path_1.join)(root, name), { recursive: true });
        return (0, node_path_1.join)(root, name);
    };
    const [server, clone, bin, temporary] = [
        place('owner/repo'),
        place('clone'),
        place('bin'),
        place('tmp'),
    ];
    const git = (cwd, ...args) => (0, node_child_process_1.execFileSync)('git', [
        ...['-c', 'user.name=test', '-c', 'user.email=test@example.invalid'],
        ...['-c', 'commit.gpgsign=false', ...args],
    ], { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
    git(server, 'init', '-qb', 'main');
    for (const path of (0, node_child_process_1.execFileSync)('git', ['ls-files', '.github/scripts/*.mjs', '.github/workflows/ci.yml'], { encoding: 'utf8' })
        .trim()
        .split('\n')
        .concat('AGENTS.md', 'package.json')) {
        (0, node_fs_1.mkdirSync)((0, node_path_1.dirname)((0, node_path_1.join)(server, path)), { recursive: true });
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(server, path), (0, node_fs_1.readFileSync)(path));
    }
    git(server, 'add', '.');
    git(server, 'commit', '-qm', 'one');
    git(root, 'clone', '-q', `file://${server}`, clone);
    const known = git(clone, 'rev-parse', 'origin/main');
    (0, node_fs_1.mkdirSync)((0, node_path_1.join)(clone, 'packages'));
    (0, node_fs_1.writeFileSync)((0, node_path_1.join)(clone, 'packages/a.ts'), 'export {};\n');
    git(clone, 'add', '.');
    git(clone, 'commit', '-qm', 'change');
    const refs = git(clone, 'for-each-ref');
    // Main moved since; `gh` knows it and then keeps the question waiting.
    git(server, 'commit', '-q', '--allow-empty', '-m', 'two');
    const main = git(server, 'rev-parse', 'HEAD');
    const pull = {
        state: 'open',
        draft: false,
        head: { ref: 'topic', repo: { full_name: 'owner/repo' } },
        base: { ref: 'main' },
    };
    (0, node_fs_1.writeFileSync)((0, node_path_1.join)(bin, 'gh'), `#!/bin/sh
case "$2" in
  */pulls/${PR}) echo '${JSON.stringify(pull)}';;
  */git/ref/heads/main) echo '{"object":{"sha":"${main}"}}';;
  *) echo x > ${root}/waiting; exec sleep 60;;
esac
`);
    (0, node_fs_1.chmodSync)((0, node_path_1.join)(bin, 'gh'), 0o755);
    for (const [signal, code] of [
        ['SIGINT', 130],
        ['SIGTERM', 143],
    ]) {
        (0, node_fs_1.rmSync)((0, node_path_1.join)(root, 'waiting'), { force: true });
        // Its own group, so that the signal reaches `gh` too, as Ctrl-C does.
        const child = (0, node_child_process_1.spawn)(process.execPath, [(0, node_path_1.resolve)('.github/scripts/pr-narrow-reuse.mjs'), '--ask', String(PR)], {
            cwd: clone,
            detached: true,
            env: {
                ...process.env,
                TMPDIR: temporary,
                PATH: `${bin}:${process.env.PATH ?? ''}`,
            },
        });
        let said = '';
        for (const stream of [child.stdout, child.stderr])
            stream.on('data', (text) => (said += text.toString()));
        const ended = new Promise((done) => child.on('close', done));
        for (let i = 0; i < 600 && !(0, node_fs_1.existsSync)((0, node_path_1.join)(root, 'waiting')); i++) {
            if (child.exitCode !== null)
                break;
            await (0, promises_1.setTimeout)(50);
        }
        strict_1.default.ok((0, node_fs_1.existsSync)((0, node_path_1.join)(root, 'waiting')), said);
        strict_1.default.equal(git(clone, 'worktree', 'list').split('\n').length, 2);
        process.kill(-child.pid, signal);
        strict_1.default.equal(await ended, code, said);
        strict_1.default.equal(said, '', 'a stopped question is no answer');
        strict_1.default.equal(git(clone, 'worktree', 'list').split('\n').length, 1);
        strict_1.default.deepEqual((0, node_fs_1.readdirSync)(temporary), []);
        strict_1.default.equal(git(clone, 'rev-parse', 'origin/main'), known);
        strict_1.default.equal(git(clone, 'for-each-ref'), refs);
    }
});
(0, node_test_1.default)('a red queue run of an older head is history once a full run began after it', async (t) => {
    const w = world(t);
    const sha = w.merge(w.base, w.commit({ 'src/b.ts': 'export {};\n' }));
    const at = (created_at) => {
        const head = w.commit({ 'src/a.ts': `// ${created_at}\n` });
        w.ran(head, { [shard(2)]: 'failure' }, { created_at });
        return w.decide(w.commit({ [pg('second')]: w.tagged(2, 100, '// c\n') }));
    };
    w.queue.push({
        id: 90,
        run_attempt: 1,
        event: 'merge_group',
        head_sha: sha,
        head_branch: `gh-readonly-queue/main/pr-7-${w.base}`,
        status: 'completed',
        conclusion: 'failure',
        updated_at: '2026-12-28T10:00:00Z',
    });
    w.tell(sha);
    const later = await at('2026-12-28T11:00:00Z');
    strict_1.default.equal(later.narrow, true, later.reason);
    const earlier = await at('2026-12-28T09:00:00Z');
    strict_1.default.equal(earlier.narrow, false);
    strict_1.default.match(earlier.reason, /did not succeed on another head or main/u);
    // One without a date is not forgotten for the dated one after it.
    w.queue.unshift({ ...w.queue[0], id: 89, updated_at: null });
    strict_1.default.equal((await at('2026-12-28T12:00:00Z')).narrow, false);
});
(0, node_test_1.default)('the nearest answer for a job counts, and a red one of the same commit is not outvoted', async (t) => {
    const w = world(t);
    w.ran(w.previous, { [shard(2)]: 'failure', [shard(3)]: 'cancelled' });
    const cured = w.commit({ [pg('second')]: w.tagged(2, 100, '// cured\n') });
    // The second run was stopped early: shard 3 never finished in either.
    w.ran(cured, { [shard(3)]: 'cancelled', Browser: 'cancelled' });
    const head = w.commit({ 'docs/execution/packets/LANE.md': 'x\n' });
    const decision = await w.decide(head);
    strict_1.default.equal(decision.narrow, true, decision.reason);
    strict_1.default.deepEqual(decision.notGreen, [shard(3)]);
    // Changed since the oldest run that gave an answer (Browser): it runs again.
    strict_1.default.deepEqual(decision.files, [pg('second'), pg('third')]);
    w.ran(cured, { [shard(2)]: 'failure' });
    strict_1.default.deepEqual((await w.decide(head)).notGreen, [shard(2), shard(3)]);
});
(0, node_test_1.default)('a full run of the head itself counts: red is not forgotten, green is not repeated', async (t) => {
    const w = world(t);
    w.ran(w.previous);
    const head = w.commit({ [pg('third')]: w.tagged(3, 9) });
    w.ran(head);
    const green = await w.decide(head);
    strict_1.default.equal(green.narrow, true, green.reason);
    strict_1.default.deepEqual(green.files, []);
    w.ran(head, { [shard(2)]: 'failure' });
    strict_1.default.deepEqual((await w.decide(head)).notGreen, [shard(2)]);
    w.ran(head, { Browser: 'failure' });
    strict_1.default.match((await w.decide(head)).reason, /"Browser" was not green/u);
});
(0, node_test_1.default)('a stopped job is not outvoted by a green one, and one at its time limit is red', async (t) => {
    const w = world(t);
    w.ran(w.previous);
    w.ran(w.previous, { [shard(3)]: 'cancelled' }, { conclusion: 'cancelled' });
    const cure = w.commit({ 'docs/execution/packets/LANE.md': 'x\n' });
    strict_1.default.deepEqual((await w.decide(cure)).notGreen, [shard(3)]);
    // An older green answer does not cover a job that ran out of time later.
    w.ran(cure, { [shard(2)]: 'cancelled' }, { conclusion: 'failure' });
    const head = w.commit({ 'docs/execution/packets/LANE.md': 'y\n' });
    strict_1.default.deepEqual((await w.decide(head)).notGreen, [shard(2)]);
});
(0, node_test_1.default)('a full roll-up that is red alone runs full, beside another red it does not', async (t) => {
    for (const [others, rollUp, expected] of [
        [{}, 'failure', false],
        [{}, 'skipped', false],
        [{ [shard(2)]: 'failure' }, 'failure', true],
    ]) {
        const w = world(t);
        w.ran(w.previous, others, { conclusion: 'failure' }, rollUp);
        const decision = await w.decide(w.commit({ 'docs/execution/packets/LANE.md': 'x\n' }));
        strict_1.default.equal(decision.narrow, expected, decision.reason);
    }
});
(0, node_test_1.default)('a helper repeats the tests that reach it, and a wide or scripted one runs full', async (t) => {
    const w = world(t);
    w.ran(w.previous);
    const near = w.commit({ 'test/helpers/near.ts': 'export const near = 2;\n' });
    strict_1.default.deepEqual((await w.decide(near)).files, [pg('third')]);
    const wide = w.commit({ 'test/helpers/reach-tool.ts': 'export {};\n' });
    const decision = await w.decide(wide);
    strict_1.default.equal(decision.narrow, false);
    strict_1.default.match(decision.reason, /also named in scripts\/tool\.sh/u);
});
(0, node_test_1.default)('more than 25 minutes of files runs full', async (t) => {
    const w = world(t);
    w.ran(w.previous, { [shard(4)]: 'failure' });
    strict_1.default.equal((await w.decide(w.commit({}))).narrow, true);
    const decision = await w.decide(w.commit({ [pg('third')]: w.tagged(3, 100, '// edited\n') }));
    strict_1.default.match(decision.reason, /more than 1500 s/u);
});
(0, node_test_1.default)('a moved base, a repeated run, an unfinished queue entry or no earlier run is full', async (t) => {
    const w = world(t);
    const head = w.commit({ [pg('third')]: w.tagged(3, 9) });
    strict_1.default.match((await w.decide(head)).reason, /no full run/u);
    w.ran(w.previous);
    strict_1.default.equal((await w.decide(head)).narrow, true);
    w.raw('checkout', '-q', 'main');
    w.raw('commit', '-q', '--allow-empty', '-m', 'main moved');
    const moved = w.raw('rev-parse', 'HEAD');
    strict_1.default.match((await w.decide(head, { onto: moved })).reason, /no full run/u);
    w.queue.push({
        id: 9,
        head_branch: `gh-readonly-queue/main/pr-${PR}-${w.base}`,
        status: 'in_progress',
        conclusion: null,
    });
    strict_1.default.match((await w.decide(head)).reason, /queue run 9/u);
    w.queue.length = 0;
    w.ran(w.previous, {}, { run_attempt: 2 });
    strict_1.default.match((await w.decide(head)).reason, /was run again/u);
});
(0, node_test_1.default)('a red queue run counts as a full run of the head it merged', async (t) => {
    const w = world(t);
    const queued = (head, conclusions) => {
        // The queue tests its own commit, with the same files and parents.
        const id = w.ran(head, conclusions, {
            event: 'merge_group',
            status: 'completed',
            conclusion: 'failure',
            head_branch: `gh-readonly-queue/main/pr-${PR}-${w.base}`,
        });
        const run = w.runs[head].pop();
        run.head_sha = String(run.display_title).slice(-40);
        w.queue.push(run);
        return id;
    };
    w.ran(w.previous);
    queued(w.previous, { [shard(2)]: 'failure' });
    const cured = w.commit({ [pg('second')]: w.tagged(2, 100, '// cured\n') });
    const decision = await w.decide(cured);
    strict_1.default.equal(decision.narrow, true, decision.reason);
    strict_1.default.deepEqual(decision.notGreen, [shard(2)]);
    strict_1.default.deepEqual(decision.files, [pg('second-too'), pg('second')]);
    // A red that no shard says, or a queue run of another history, is full.
    queued(w.previous, { Browser: 'failure' });
    strict_1.default.match((await w.decide(cured)).reason, /"Browser" was not green/u, 'a red outside the shards was forgotten');
    w.queue.splice(1);
    Object.assign(w.queue[0], { run_attempt: 2, conclusion: 'success' });
    strict_1.default.match((await w.decide(cured)).reason, /was run again/u, 'a second attempt hid a red of the queue');
    w.queue.length = 0;
    const elsewhere = w.commit({ 'src/a.ts': 'export const a = 3;\n' });
    queued(elsewhere, {});
    strict_1.default.match((await w.decide(cured)).reason, /another head/u);
});
(0, node_test_1.default)('a change of documents repeats no database test, only who reads decisions', async (t) => {
    const w = world(t);
    w.ran(w.previous);
    const words = await w.decide(w.commit({ 'docs/runbooks/a.md': 'x\n', 'AGENTS.md': 'x\n' }));
    strict_1.default.equal(words.narrow, true, words.reason);
    strict_1.default.deepEqual(words.files, []);
    const decision = await w.decide(w.commit({ 'docs/decisions/A.md': 'x\n' }));
    strict_1.default.deepEqual(decision.files, [
        'test/integration/trust-substrate.test.ts',
    ]);
    const data = await w.decide(w.commit({ 'docs/data.json': '{}\n' }));
    strict_1.default.equal(data.narrow, false);
});
(0, node_test_1.default)('the queue, main and a plan that is no promoted full run never narrow', async (t) => {
    const w = world(t);
    w.ran(w.previous);
    const head = w.commit({ [pg('third')]: w.tagged(3, 9) });
    for (const options of [
        { env: { GITHUB_EVENT_NAME: 'merge_group' } },
        { env: { GITHUB_REF: 'refs/heads/gh-readonly-queue/main/pr-7' } },
        { env: { GITHUB_REF: 'refs/heads/main' } },
        { env: { GITHUB_REPOSITORY: 'other/repo' } },
        { plan: { tier: 'quick', promote: 'false' } },
    ])
        strict_1.default.equal((await w.decide(head, options)).narrow, false);
});
(0, node_test_1.default)('a server error is asked again twice, any other error is not', async () => {
    const { patiently } = await narrow();
    const asked = async (messages) => {
        let count = 0;
        const get = patiently(() => {
            const message = messages[count++];
            return message
                ? Promise.reject(new Error(message))
                : Promise.resolve('answer');
        }, () => Promise.resolve());
        const result = await get('x').catch((error) => error.message);
        return [result, count];
    };
    strict_1.default.deepEqual(await asked(['HTTP 502', 'HTTP 503']), ['answer', 3]);
    strict_1.default.deepEqual(await asked(['HTTP 502', 'HTTP 502', 'HTTP 502']), [
        'HTTP 502',
        3,
    ]);
    strict_1.default.deepEqual(await asked(['HTTP 404']), ['HTTP 404', 1]);
});
(0, node_test_1.default)('a draft gets the quick jobs, ready for review gets full, and the queue always full', async () => {
    const { withPromotion } = await load('ci-selection.mjs');
    const plan = { tier: 'full', reason: 'db/x.sql' };
    const how = { forced: false, mainPush: false, draft: false };
    strict_1.default.deepEqual(withPromotion(plan, how), {
        ...plan,
        promote: true,
        withheld: false,
    });
    const draft = withPromotion(plan, { ...how, draft: true });
    strict_1.default.deepEqual([draft.tier, draft.promote, draft.withheld], ['quick', false, true]);
    // The gate of such a draft is red, so its commit cannot be queued on it.
    const { passesGate } = await load('ci-gate.mjs');
    const gate = (withheld) => passesGate('pull_request', 'refs/pull/7/merge', {
        select: {
            result: 'success',
            outputs: { tier: 'quick', promote: 'false', withheld },
        },
        promote: { result: 'skipped' },
        reachability: { result: 'success' },
    });
    strict_1.default.deepEqual([gate('true'), gate('false')], [false, true]);
    for (const other of [{ forced: true }, { mainPush: true }])
        strict_1.default.deepEqual(withPromotion(plan, { ...how, draft: true, ...other }), {
            ...plan,
            promote: false,
            withheld: false,
        });
    const ci = (0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8');
    strict_1.default.match(ci, /^ {2}pull_request:\n(?: {4}#.*\n)* {4}types: \[opened, synchronize, reopened, ready_for_review\]$/mu);
});
(0, node_test_1.default)('ci.yml asks only for a pull request, after the records rule, and gives the files time', () => {
    const ci = (0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8');
    strict_1.default.match(ci, /- id: narrow_reuse\n {8}if: github\.event_name == 'pull_request' && steps\.records_reuse\.outputs\.reused_run == ''\n/u);
    for (const name of ['tier', 'promote', 'files', 'browser', 'reused_run'])
        strict_1.default.match(ci, new RegExp(`^ {6}${name}: .*steps\\.records_reuse\\.outputs\\.${name} \\|\\| steps\\.narrow_reuse\\.outputs\\.${name}\\b`, 'mu'), name);
    strict_1.default.match(ci, /^ {6}withheld: \$\{\{ steps\.select\.outputs\.withheld \}\}$/mu);
    const suites = ci.slice(ci.indexOf('\n  node-suites:'));
    strict_1.default.match(suites.slice(0, suites.indexOf('    steps:')), /timeout-minutes: \$\{\{ needs\.select\.outputs\.tier == 'quick' && 60 \|\| 25 \}\}/u);
});
