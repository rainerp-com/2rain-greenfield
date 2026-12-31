import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';
import test, { type TestContext } from 'node:test';

import { quickSelection } from '../helpers/quick-ci.js';
import { reachabilityProducers } from '../helpers/reachability-producers.js';

// CI-SMALL-CHANGES-1: after a full run, a cure in tests only repeats what it
// can change and what was not green, not everything. Each case uses a scratch
// git repository and recorded GitHub answers; nothing touches the network.

type Git = (...args: string[]) => string;
type Decision = {
  narrow: boolean;
  reason?: string;
  files?: string[];
  repeat?: string[];
  seconds?: number;
  notGreen?: string[];
  since?: string;
  runId?: number;
};
type Get = (path: string) => Promise<unknown>;
const load = async <T>(name: string) =>
  (await import(pathToFileURL(resolve(`.github/scripts/${name}`)).href)) as T;
const narrow = () =>
  load<{
    decideNarrow: (input: object) => Promise<Decision>;
    narrowOutputs: (decision: object) => string;
    patiently: (get: Get, wait?: () => Promise<void>) => Get;
    BROWSER_JOBS: Map<string, string[]>;
  }>('pr-narrow-reuse.mjs');

const full =
  "if: needs.select.outputs.promote == 'false' && needs.select.outputs.tier == 'full'";
const whole = (id: string) =>
  `if: needs.select.outputs.promote == 'false' && (needs.select.outputs.tier == 'full' || contains(fromJSON(needs.select.outputs.repeat), '${id}'))`;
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
        if: \${{ !cancelled() && steps.ready.outcome == 'success' && matrix.shard == 1 }}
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
const shard = (n: number) => `PostgreSQL schema and isolation (shard ${n})`;
const pg = (name: string) => `test/postgres/${name}.test.ts`;
const PR = 7;

function world(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'ci-small-changes-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const raw: Git = (...args) =>
    execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
  const write = (path: string, body: string) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), body);
  };
  const commit = (files: Record<string, string | null>) => {
    raw('checkout', '-q', 'packet/LANE');
    for (const [path, body] of Object.entries(files))
      if (body === null) raw('rm', '-q', path);
      else write(path, body);
    raw('add', '-A');
    raw('commit', '-q', '--allow-empty', '-m', 'step');
    return raw('rev-parse', 'HEAD');
  };
  const merge = (base: string, head: string) => {
    raw('checkout', '-q', '--detach', base);
    raw('merge', '-q', '--no-ff', '--no-edit', head);
    return raw('rev-parse', 'HEAD');
  };
  raw('init', '-qb', 'main');
  raw('config', 'user.name', 'Fixture');
  raw('config', 'user.email', 'fixture@example.invalid');
  raw('commit', '-q', '--allow-empty', '-m', 'root');
  raw('checkout', '-q', '-b', 'packet/LANE');
  const tagged = (n: number, seconds: number, body = '') =>
    `// postgres-suite: postgres-${n} (estimate ${seconds} s)\n${body}`;
  let base = commit({
    '.github/workflows/ci.yml': WORKFLOW,
    'package.json': JSON.stringify({
      scripts: Object.fromEntries(
        ['install', 'odd'].map((id) => [
          `test:postgres:${id}`,
          `bash scripts/run-suite.sh postgres-${id} -- node --import tsx test/helpers/run-postgres-suite.ts postgres-${id}`,
        ]),
      ),
    }),
    'test/helpers/deep.ts': 'export const deep = 1;\n',
    [pg('install')]:
      "// postgres-suite: postgres-install\nimport '../helpers/deep.js';\n",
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
  const runs: Record<string, object[]> = {};
  const queue: object[] = [];
  const commits: Record<string, object> = {};
  const jobs: Record<number, object[]> = {};
  // A full run of `head`: every job green, but for the ones named otherwise.
  const ran = (
    head: string,
    conclusions: Record<string, string | null> = {},
    changes: object = {},
    rollUp = 'success',
  ) => {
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
    jobs[id]!.push({
      name: `Executed-file reachability (full ${sha})`,
      conclusion: rollUp,
    });
    return id;
  };
  // GitHub also knows a merge that no run of `ran` made.
  const tell = (sha: string) => {
    commits[sha] = {
      sha,
      tree: { sha: raw('rev-parse', `${sha}^{tree}`) },
      parents: raw('rev-list', '--parents', '-n', '1', sha)
        .split(' ')
        .slice(1)
        .map((parent) => ({ sha: parent })),
    };
  };
  const get: Get = (path) => {
    const listing = (all: object[]) =>
      Promise.resolve({ total_count: all.length, workflow_runs: all });
    let match = /head_sha=([0-9a-f]{40})&event=workflow_dispatch/u.exec(path);
    if (match) return listing(runs[match[1]!] ?? []);
    if (path.includes('event=merge_group')) return listing(queue);
    match = /^actions\/runs\/(\d+)$/u.exec(path);
    if (match)
      return Promise.resolve(
        Object.values(runs)
          .flat()
          .find((run) => (run as { id: number }).id === Number(match![1])),
      );
    match = /^git\/commits\/([0-9a-f]{40})$/u.exec(path);
    if (match && commits[match[1]!]) return Promise.resolve(commits[match[1]!]);
    match = /^actions\/runs\/(\d+)\/attempts\/1\/jobs\?/u.exec(path);
    const found = match && jobs[Number(match[1])];
    if (found)
      return Promise.resolve({ total_count: found.length, jobs: found });
    return Promise.reject(new Error(`HTTP 404 ${path}`));
  };
  const decide = async (
    head: string,
    {
      onto = base,
      plan = { tier: 'full', promote: 'true' },
      env = {},
      clock = {},
    } = {},
  ) => {
    const { decideNarrow } = await narrow();
    const { runGit } = await load<{ runGit: (cwd: string) => Git }>(
      'pr-records-reuse.mjs',
    );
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
    setBase: (sha: string) => {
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

test('a cure in a test repeats that test and the whole red shard, not all of full', async (t) => {
  const w = world(t);
  const run = w.ran(w.previous, { [shard(2)]: 'failure' });
  const head = w.commit({
    [pg('second')]: w.tagged(2, 100, '// cured\n'),
    'docs/execution/packets/LANE.md': 'the cure\n',
    'test/evidence/LANE.expected-red.json': '{}\n',
  });
  const decision = await w.decide(head);
  assert.equal(decision.narrow, true, decision.reason);
  assert.deepEqual(decision.files, [pg('second-too'), pg('second')]);
  assert.deepEqual(decision.notGreen, [shard(2)]);
  assert.equal(decision.runId, run);
  assert.equal(decision.since, w.previous);
  const { narrowOutputs } = await narrow();
  assert.equal(
    narrowOutputs(decision),
    `tier=quick\nfiles=${JSON.stringify(decision.files)}\nbrowser=false\npromote=false\nrepeat=[]\nreused_run=${run}\n`,
  );
  assert.match(
    narrowOutputs({ files: ['apps/web/test/browser/a.spec.ts'], runId: 1 }),
    /^browser=true$/mu,
  );
});

test('a changed test runs again though its shard was green, and an empty commit repeats only what was not green', async (t) => {
  const w = world(t);
  w.ran(w.previous, { [shard(2)]: 'cancelled' });
  const empty = w.commit({});
  assert.deepEqual((await w.decide(empty)).files, [
    pg('second-too'),
    pg('second'),
  ]);
  const head = w.commit({ [pg('third')]: w.tagged(3, 100, '// edited\n') });
  assert.deepEqual((await w.decide(head)).files, [
    pg('second-too'),
    pg('second'),
    pg('third'),
  ]);
});

test('anything but tests, helpers, controls and records runs full', async (t) => {
  for (const files of [
    { 'src/a.ts': 'export const a = 3;\n' },
    { '.github/workflows/ci.yml': `${WORKFLOW}# edited\n` },
    { 'package.json': '{}\n' },
    { 'db/migrations/1.sql': 'select 1;\n' },
    { 'test/fixtures/x.json': '{}\n' },
    { 'test/helpers/new.ts': 'export {};\n' },
    { 'test/compiler/performance-budget.test.ts': '\n' },
    { [pg('second')]: null },
  ] as Record<string, string | null>[]) {
    const w = world(t);
    w.ran(w.previous, { [shard(2)]: 'failure' });
    const cure = w.commit(files);
    // Also when a harmless commit follows it.
    for (const head of [cure, w.commit({ [pg('third')]: w.tagged(3, 9) })]) {
      const decision = await w.decide(head);
      assert.equal(decision.narrow, false, Object.keys(files)[0]);
    }
  }
});

test('a run replaced before its first job says nothing, one stopped later does', async (t) => {
  const w = world(t);
  const run = w.ran(w.previous, { [shard(2)]: 'failure' });
  const empty = w.ran(w.previous, {}, { conclusion: 'cancelled' });
  w.jobs[empty] = [];
  const head = w.commit({ [pg('second')]: w.tagged(2, 100, '// cured\n') });
  const decision = await w.decide(head);
  assert.equal(decision.narrow, true, decision.reason);
  assert.equal(decision.runId, run);
  assert.deepEqual(decision.notGreen, [shard(2)]);
  w.jobs[empty] = [{ name: 'Browser', conclusion: 'cancelled' }];
  assert.equal((await w.decide(head)).narrow, false);
});

test('a small push waits for a full run that is well under way, and only for that', async (t) => {
  const started = Date.parse('2026-12-28T10:00:00Z');
  const asked = async (minutes: number, ends: string | null) => {
    const w = world(t);
    const id = w.ran(
      w.previous,
      { [shard(2)]: 'failure' },
      { status: 'in_progress', created_at: new Date(started).toISOString() },
    );
    let time = started + minutes * 60_000;
    let waits = 0;
    const decision = await w.decide(
      w.commit({ [pg('second')]: w.tagged(2, 100, '// cured\n') }),
      {
        clock: {
          now: () => time,
          say: () => {},
          wait: () => {
            time += 60_000;
            if (++waits === 3 && ends)
              Object.assign(w.runs[w.previous]![0]!, {
                status: 'completed',
                conclusion: ends,
              });
            return Promise.resolve();
          },
        },
      },
    );
    return { decision, waits, id };
  };
  const { decision, waits, id } = await asked(40, 'failure');
  assert.equal(waits, 3);
  assert.equal(decision.narrow, true, decision.reason);
  assert.equal(decision.runId, id);
  assert.deepEqual(decision.notGreen, [shard(2)]);
  assert.equal((await asked(10, 'failure')).waits, 0, 'a young run');
  assert.equal((await asked(95, 'failure')).waits, 0, 'a run that hangs');
  const hangs = await asked(80, null);
  assert.ok(hangs.waits > 0 && hangs.waits < 15, String(hangs.waits));
});

test('a red or unfinished job that is not a plain shard runs full', async (t) => {
  for (const [name, conclusion] of [
    ['Browser', 'failure'],
    ['Browser', null],
    ['Compiler, integration, agent and selected tests', 'failure'],
    // Shard 1 also checks the schema: running its files is not the same.
    [shard(1), 'failure'],
  ] as const) {
    const w = world(t);
    w.ran(w.previous, { [name]: conclusion });
    const decision = await w.decide(
      w.commit({ [pg('third')]: w.tagged(3, 9) }),
    );
    assert.equal(decision.narrow, false, name);
    assert.match(decision.reason!, /cannot be repeated alone/u);
  }
});

test('a red Customize browser job is repeated by itself', async (t) => {
  const { BROWSER_JOBS } = await narrow();
  const w = world(t);
  w.ran(w.previous, { 'Customization browser runner': 'failure' });
  const decision = await w.decide(w.commit({}));
  assert.equal(decision.narrow, true, decision.reason);
  assert.deepEqual(decision.files, []);
  assert.deepEqual(decision.repeat, ['browser-customization']);
  // It has a machine of its own, so a long shard beside it still fits.
  const both = world(t);
  both.ran(both.previous, {
    'Customization browser runner': 'failure',
    [shard(4)]: 'failure',
  });
  const beside = await both.decide(both.commit({}));
  assert.deepEqual(beside.files, [pg('long')]);
  assert.deepEqual(beside.repeat, ['browser-customization']);
  // A changed journey takes 13 minutes or more: its job runs it, not the other.
  const edited = world(t);
  edited.ran(edited.previous);
  const spec = BROWSER_JOBS.get('Customization browser runner')![0]!;
  const changed = await edited.decide(edited.commit({ [spec]: '\n' }));
  assert.deepEqual(changed.files, []);
  assert.deepEqual(changed.repeat, ['browser-customization']);
  // The list is what each job really runs, no file more or less.
  const read = (path: string) => readFileSync(resolve(path), 'utf8');
  const workflow = read('.github/workflows/ci.yml');
  const scripts = (
    JSON.parse(read('package.json')) as { scripts: Record<string, string> }
  ).scripts;
  const selectors = read('apps/web/playwright.shared.ts');
  const specs = execFileSync('git', ['ls-files', 'apps/web/test/browser'], {
    encoding: 'utf8',
  }).split('\n');
  for (const [name, files] of BROWSER_JOBS) {
    const job = workflow.slice(workflow.indexOf(`    name: ${name}\n`));
    const script = /run: corepack pnpm (test:browser:[\w-]+)/u.exec(job)![1]!;
    const config = /--config (\S+)$/u.exec(scripts[script]!)![1]!;
    const own = /testMatch: (\w+),/u.exec(read(config))![1]!;
    assert.doesNotMatch(read(config), /testIgnore/u);
    const pattern = new RegExp(`export const ${own} =\\s+/(.+)/u;`, 'u').exec(
      selectors,
    )![1]!;
    assert.deepEqual(
      specs.filter((path) => new RegExp(pattern, 'u').test(path)).sort(),
      [...files].sort(),
      name,
    );
  }
});

const INSTALL = 'Suite install';
const cureOfInstall = {
  [pg('install')]:
    "// postgres-suite: postgres-install\nimport '../helpers/deep.js';\n// cured\n",
};

test('a red suite job is repeated by itself, alone or beside a red shard', async (t) => {
  const w = world(t);
  w.ran(w.previous, { [INSTALL]: 'failure' });
  const cure = w.commit(cureOfInstall);
  const alone = await w.decide(cure);
  assert.equal(alone.narrow, true, alone.reason);
  // The job runs all files of the suite, so none is run a second time.
  assert.deepEqual(alone.repeat, ['postgres-install']);
  assert.deepEqual(alone.files, []);
  assert.equal(alone.seconds, 0);
  const { narrowOutputs } = await narrow();
  assert.match(
    narrowOutputs(alone),
    /^promote=false\nrepeat=\["postgres-install"\]\nreused_run=\d+$/mu,
  );
  // The longest shard and a whole suite together: the suite is not counted.
  w.ran(w.previous, { [INSTALL]: 'failure', [shard(4)]: 'failure' });
  const both = await w.decide(cure);
  assert.equal(both.narrow, true, both.reason);
  assert.deepEqual(both.repeat, ['postgres-install']);
  assert.deepEqual(both.files, [pg('long')]);
  assert.equal(both.seconds, 1450);
});

test('a red suite job beside a change of the product runs full', async (t) => {
  const w = world(t);
  w.ran(w.previous, { [INSTALL]: 'failure' });
  const head = w.commit({
    ...cureOfInstall,
    'src/a.ts': 'export const a = 3;\n',
  });
  assert.equal((await w.decide(head)).narrow, false);
});

test('a file of a suite whose time nobody stated runs with its whole suite', async (t) => {
  const w = world(t);
  w.ran(w.previous);
  const helper = w.commit({
    'test/helpers/deep.ts': 'export const deep = 2;\n',
  });
  for (const head of [helper, w.commit(cureOfInstall)]) {
    const decision = await w.decide(head);
    assert.equal(decision.narrow, true, decision.reason);
    assert.deepEqual(decision.repeat, ['postgres-install']);
    assert.deepEqual(decision.files, []);
  }
});

test('a suite job with a step of its own is not repeated alone, and the step is named', async (t) => {
  const w = world(t);
  w.ran(w.previous, { 'Suite odd': 'failure' });
  const { narrow: small, reason } = await w.decide(w.commit({}));
  assert.equal(small, false);
  assert.match(
    reason!,
    /"Suite odd" was not green and cannot be repeated alone: its step "Compare the books"/u,
  );
  const first = world(t);
  first.ran(first.previous, { [shard(1)]: 'failure' });
  assert.match(
    (await first.decide(first.commit({}))).reason!,
    /its step "Check schema drift"/u,
  );
});

test('in the real workflow shard 1 has steps of its own, and a condition on the shard nobody can read runs everything', async () => {
  // FULL-RUN-TELLS-ALL-1: other words of the same condition hid shard 1 here.
  const { shardsWithOwnSteps } = await load<{
    shardsWithOwnSteps: (workflow: string) => Map<string, string>;
  }>('pr-narrow-reuse.mjs');
  assert.deepEqual(
    [...shardsWithOwnSteps(readFileSync('.github/workflows/ci.yml', 'utf8'))],
    [['1', 'Check schema drift']],
  );
  for (const other of [
    'matrix.shard < 3',
    "matrix.shard == 1 || github.ref == 'x'",
    'contains(fromJSON(x), matrix.shard)',
  ])
    assert.throws(
      () =>
        shardsWithOwnSteps(
          WORKFLOW.replace('if: matrix.shard == 2', `if: ${other}`),
        ),
      /unreadable condition of "Build"/u,
      other,
    );
});

test('a suite job that was stopped is repeated, and a second attempt is full', async (t) => {
  const w = world(t);
  w.ran(w.previous, { [INSTALL]: 'cancelled' }, { conclusion: 'cancelled' });
  const head = w.commit({});
  const decision = await w.decide(head);
  assert.equal(decision.narrow, true, decision.reason);
  assert.deepEqual(decision.notGreen, [INSTALL]);
  assert.deepEqual(decision.repeat, ['postgres-install']);
  w.ran(w.previous, {}, { run_attempt: 2 });
  assert.match((await w.decide(head)).reason!, /was run again/u);
});

test('a job that ran nothing, at the download or because it was skipped, is repeated by itself', async (t) => {
  const odd = 'Suite odd';
  const steps = (download: string, tests: string) => [
    { name: 'Set up job', conclusion: 'success' },
    { name: 'Download the commit under test', conclusion: download },
    { name: 'Run odd tests', conclusion: tests },
    { name: 'Complete job', conclusion: 'success' },
  ];
  const decided = async (given: object[] | undefined, name = odd) => {
    const w = world(t);
    const id = w.ran(w.previous, { [name]: 'failure' });
    const job = w.jobs[id]!.find(
      (one) => (one as { name: string }).name === name,
    );
    Object.assign(job!, { steps: given });
    return w.decide(w.commit({}));
  };
  const lost = await decided(steps('failure', 'skipped'));
  assert.equal(lost.narrow, true, lost.reason);
  assert.deepEqual(lost.repeat, ['postgres-odd']);
  assert.equal((await decided(steps('success', 'failure'))).narrow, false);
  assert.equal((await decided(steps('success', 'skipped'))).narrow, false);
  assert.equal((await decided(steps('failure', 'failure'))).narrow, false);
  assert.equal((await decided(undefined)).narrow, false, 'no steps shown');
  const suites = 'Compiler, integration, agent and selected tests';
  assert.deepEqual(
    (await decided(steps('failure', 'skipped'), suites)).repeat,
    ['node-suites'],
  );
  // One download that failed does not hide a run in which the tests were red.
  const twice = world(t);
  const id = twice.ran(twice.previous, { [odd]: 'failure' });
  const job = twice.jobs[id]!.find(
    (one) => (one as { name: string }).name === odd,
  )!;
  Object.assign(job, { steps: steps('failure', 'skipped') });
  twice.ran(twice.previous, { [odd]: 'failure' });
  assert.equal((await twice.decide(twice.commit({}))).narrow, false);
});

test('language coverage skipped by a red unit test runs again with the suites it reads', async (t) => {
  const coverage = 'Language coverage obligations';
  const w = world(t);
  w.ran(w.previous, { [coverage]: 'skipped', [shard(2)]: 'failure' });
  const decision = await w.decide(w.commit({}));
  assert.equal(decision.narrow, true, decision.reason);
  assert.deepEqual(decision.repeat, ['language-coverage', 'node-suites']);
  assert.equal(decision.seconds, 700);
  const red = world(t);
  red.ran(red.previous, { [coverage]: 'failure' });
  assert.match(
    (await red.decide(red.commit({}))).reason!,
    /its step "Check language coverage obligations"/u,
  );
});

test("ci.yml's own jobs: which are repeated whole, by which suite, on both tiers", async () => {
  const { readCiJobs, repeatsWhole, onlySuite } = await load<{
    readCiJobs: (text: string) => { id: string; condition: string }[];
    repeatsWhole: (job: object) => boolean;
    onlySuite: (job: object) => { script?: string; ownStep?: string };
  }>('ci-job-names.mjs');
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  const repeated = readCiJobs(ci).filter(repeatsWhole);
  // Every named suite of the producers stands here, by the script of its job.
  for (const { id, ciJob, runner } of reachabilityProducers) {
    if (!/^(?:postgres-[a-z]|browser|performance)/u.test(id)) continue;
    const job = repeated.find((one) => one.id === ciJob);
    assert.ok(job, `${id}: its job is not repeated whole`);
    assert.match(onlySuite(job).script ?? '', /^test:/u, `${id} ${runner}`);
  }
  assert.deepEqual(
    repeated
      .filter((job) => onlySuite(job).ownStep)
      .map((job) => [job.id, onlySuite(job).ownStep]),
    [
      ['language-coverage', 'Download unit executed-file evidence'],
      ['observability', 'Capture observability evidence'],
    ],
  );
  // A condition that names another job is unknown, so everything runs full.
  const { fullRunJobs } = await load<{
    fullRunJobs: (text: string, sha: string) => Map<string, string>;
  }>('ci-job-names.mjs');
  assert.throws(
    () =>
      fullRunJobs(
        WORKFLOW.replace("repeat), 'postgres-odd'", "repeat), 'postgres-od'"),
        'a'.repeat(40),
      ),
    /unknown job condition/u,
  );
  assert.match(
    ci,
    /^ {6}repeat: \$\{\{ steps\.narrow_reuse\.outputs\.repeat \|\| '\[\]' \}\}$/mu,
  );
  assert.match(
    ci.slice(ci.indexOf('\n  reachability:')),
    /^ {6}CI_REPEAT: \$\{\{ needs\.select\.outputs\.repeat \}\}$/mu,
  );
  for (const script of ['integration', 'agent', 'contracts'])
    assert.match(
      ci,
      new RegExp(
        `if: \\$\\{\\{ !cancelled\\(\\) && steps\\.ready\\.outcome == 'success' && \\(needs\\.select\\.outputs\\.tier == 'full' \\|\\| contains\\(fromJSON\\(needs\\.select\\.outputs\\.repeat\\), 'node-suites'\\)[^\\n]*\\) \\}\\}\\n {8}run: corepack pnpm test:${script}\\n`,
        'u',
      ),
    );
});

test('the roll-up asks for each repeated job and its evidence', () => {
  const quick = new Set([
    ...['quality', 'unit', 'unit-walkthroughs', 'unit-upgrade'],
    ...['node-suites', 'architecture', 'architecture-long', 'security'],
  ]);
  const accepted = (repeat: string, changes: Record<string, object> = {}) => {
    const jobs: Record<string, object> = {
      ...Object.fromEntries(
        [
          ...reachabilityProducers.map(({ ciJob }) => ciJob),
          ...['language-coverage', 'quality', 'security', 'promote'],
        ].map((id) => [
          id,
          { result: quick.has(id) ? 'success' : 'skipped', outputs: {} },
        ]),
      ),
      select: {
        result: 'success',
        outputs: { tier: 'quick', promote: 'false', repeat },
      },
      ...changes,
    };
    return (
      spawnSync(
        process.execPath,
        ['--import', 'tsx', '.github/scripts/check-ci-results.mjs'],
        { env: { ...process.env, CI_JOB_RESULTS: JSON.stringify(jobs) } },
      ).status === 0
    );
  };
  const id = 'postgres-composed-relation-install';
  const done = (result: string, replay = 'success') => ({
    [id]: { result, outputs: { replay } },
  });
  assert.equal(accepted('[]'), true);
  assert.equal(accepted(`["${id}"]`, done('success')), true);
  assert.equal(accepted(`["${id}"]`), false, 'skipped');
  assert.equal(accepted(`["${id}"]`, done('failure')), false);
  assert.equal(accepted(`["${id}"]`, done('success', 'skipped')), false);
  assert.equal(accepted('["no-such-job"]'), false);
  const before = [process.env.CI_FILES, process.env.CI_REPEAT];
  try {
    process.env.CI_FILES = '[]';
    const ids = (repeat: string) => {
      process.env.CI_REPEAT = repeat;
      return quickSelection().producers.map((producer) => producer.id);
    };
    assert.ok(!ids('[]').includes(id));
    assert.ok(ids(`["${id}"]`).includes(id));
    const suites = ids('["node-suites","language-coverage"]');
    for (const one of ['compiler', 'integration', 'agent', 'contracts'])
      assert.equal(suites.filter((other) => other === one).length, 1, one);
  } finally {
    for (const [at, name] of ['CI_FILES', 'CI_REPEAT'].entries())
      if (before[at] === undefined) delete process.env[name];
      else process.env[name] = before[at];
  }
});

test('the step that runs the selected tests and the roll-up choose the same files', () => {
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  const step = ci
    .split(/\n(?= {6}- )/u)
    .find((text) => text.includes('run-quick-node.mjs'))!;
  const rollUp = ci
    .slice(ci.indexOf('\n  reachability:\n'))
    .split('steps:')[0]!;
  const agent = reachabilityProducers
    .find(({ id }) => id === 'agent')!
    .argv.find((path) => path.endsWith('.test.ts'))!;
  const database = 'test/postgres/address-connector.test.ts';
  const outputs: Record<string, string> = {
    files: JSON.stringify([agent, database]),
  };
  const names = ['CI_FILES', 'CI_REPEAT'];
  const before = names.map((name) => process.env[name]);
  // Each chooses with what its own part of ci.yml hands it, nothing more.
  const chosen = (text: string) => {
    for (const name of names) {
      const output = new RegExp(
        `^ +${name}: \\$\\{\\{ needs\\.select\\.outputs\\.(\\w+) \\}\\}$`,
        'mu',
      ).exec(text)?.[1];
      if (output) process.env[name] = outputs[output];
      else delete process.env[name];
    }
    return quickSelection().nodeFiles;
  };
  try {
    for (const [repeat, expected] of [
      ['["language-coverage","node-suites"]', [database]],
      ['[]', [agent, database]],
    ] as const) {
      outputs.repeat = repeat;
      assert.deepEqual(chosen(step), expected, 'the step');
      assert.deepEqual(chosen(rollUp), expected, 'the roll-up');
    }
  } finally {
    for (const [at, name] of names.entries())
      if (before[at] === undefined) delete process.env[name];
      else process.env[name] = before[at];
  }
});

test('a push can be asked beforehand: full, small, draft; nothing stays behind', async (t) => {
  const w = world(t);
  const dir = w.raw('rev-parse', '--show-toplevel');
  // The scripts of the merge under test answer, so the world needs them.
  const scripts = execFileSync('git', ['ls-files', '.github/scripts/*.mjs'], {
    encoding: 'utf8',
  })
    .trim()
    .split('\n');
  const { ask } = await load<{ ask: (how: object) => Promise<string> }>(
    'pr-ask.mjs',
  );
  w.raw('remote', 'add', 'origin', 'https://github.com/owner/repo.git');
  w.raw('checkout', '-q', 'packet/LANE');
  w.raw('reset', '-q', '--hard', w.base);
  const base = w.commit({
    ...Object.fromEntries(
      scripts.map((path) => [path, readFileSync(path, 'utf8')]),
    ),
    'AGENTS.md': readFileSync('AGENTS.md', 'utf8'),
  });
  w.setBase(base);
  const previous = w.commit({
    'src/a.ts': 'export const a = 2;\n',
    'docs/execution/packets/LANE.md': 'Status: BUILT\n',
  });
  let draft = false;
  let repo = 'owner/repo';
  const asked = async (head: string) => {
    w.raw('checkout', '-q', '--detach', head);
    const answer = await ask({
      number: PR,
      cwd: dir,
      fetchBase: () => {},
      get: (path: string) => {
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
    assert.equal(w.raw('worktree', 'list').split('\n').length, 1);
    assert.equal(w.raw('rev-parse', 'HEAD'), head);
    return answer;
  };
  assert.match(await asked(previous), /^FULL: [^]*no full run/u);
  w.ran(previous, { [INSTALL]: 'failure' });
  const cure = w.commit(cureOfInstall);
  assert.match(await asked(cure), /^SMALL: [^]*- job postgres-install$/u);
  draft = true;
  assert.match(await asked(cure), /^QUICK: [^]*gate stays red/u);
  repo = 'somebody/repo';
  assert.match(await asked(cure), /from a fork: this cannot tell/u);
});

test('--ask moves no branch, and stopped halfway it leaves no worktree', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'ci-ask-stop-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const place = (name: string) => {
    mkdirSync(join(root, name), { recursive: true });
    return join(root, name);
  };
  const [server, clone, bin, temporary] = [
    place('owner/repo'),
    place('clone'),
    place('bin'),
    place('tmp'),
  ];
  const git = (cwd: string, ...args: string[]) =>
    execFileSync(
      'git',
      [
        ...['-c', 'user.name=test', '-c', 'user.email=test@example.invalid'],
        ...['-c', 'commit.gpgsign=false', ...args],
      ],
      { cwd, encoding: 'utf8', stdio: 'pipe' },
    ).trim();
  git(server, 'init', '-qb', 'main');
  for (const path of execFileSync(
    'git',
    ['ls-files', '.github/scripts/*.mjs', '.github/workflows/ci.yml'],
    { encoding: 'utf8' },
  )
    .trim()
    .split('\n')
    .concat('AGENTS.md', 'package.json')) {
    mkdirSync(dirname(join(server, path)), { recursive: true });
    writeFileSync(join(server, path), readFileSync(path));
  }
  git(server, 'add', '.');
  git(server, 'commit', '-qm', 'one');
  git(root, 'clone', '-q', `file://${server}`, clone);
  const known = git(clone, 'rev-parse', 'origin/main');
  mkdirSync(join(clone, 'packages'));
  writeFileSync(join(clone, 'packages/a.ts'), 'export {};\n');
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
  writeFileSync(
    join(bin, 'gh'),
    `#!/bin/sh
case "$2" in
  */pulls/${PR}) echo '${JSON.stringify(pull)}';;
  */git/ref/heads/main) echo '{"object":{"sha":"${main}"}}';;
  *) echo x > ${root}/waiting; exec sleep 60;;
esac
`,
  );
  chmodSync(join(bin, 'gh'), 0o755);
  for (const [signal, code] of [
    ['SIGINT', 130],
    ['SIGTERM', 143],
  ] as const) {
    rmSync(join(root, 'waiting'), { force: true });
    // Its own group, so that the signal reaches `gh` too, as Ctrl-C does.
    const child = spawn(
      process.execPath,
      [resolve('.github/scripts/pr-narrow-reuse.mjs'), '--ask', String(PR)],
      {
        cwd: clone,
        detached: true,
        env: {
          ...process.env,
          TMPDIR: temporary,
          PATH: `${bin}:${process.env.PATH ?? ''}`,
        },
      },
    );
    let said = '';
    for (const stream of [child.stdout, child.stderr])
      stream.on('data', (text: Buffer) => (said += text.toString()));
    const ended = new Promise((done) => child.on('close', done));
    for (let i = 0; i < 600 && !existsSync(join(root, 'waiting')); i++) {
      if (child.exitCode !== null) break;
      await pause(50);
    }
    assert.ok(existsSync(join(root, 'waiting')), said);
    assert.equal(git(clone, 'worktree', 'list').split('\n').length, 2);
    process.kill(-child.pid!, signal);
    assert.equal(await ended, code, said);
    assert.equal(said, '', 'a stopped question is no answer');
    assert.equal(git(clone, 'worktree', 'list').split('\n').length, 1);
    assert.deepEqual(readdirSync(temporary), []);
    assert.equal(git(clone, 'rev-parse', 'origin/main'), known);
    assert.equal(git(clone, 'for-each-ref'), refs);
  }
});

test('a red queue run of an older head is history once a full run began after it', async (t) => {
  const w = world(t);
  const sha = w.merge(w.base, w.commit({ 'src/b.ts': 'export {};\n' }));
  const at = (created_at: string) => {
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
  assert.equal(later.narrow, true, later.reason);
  const earlier = await at('2026-12-28T09:00:00Z');
  assert.equal(earlier.narrow, false);
  assert.match(earlier.reason!, /did not succeed on another head or main/u);
  // One without a date is not forgotten for the dated one after it.
  w.queue.unshift({ ...w.queue[0], id: 89, updated_at: null });
  assert.equal((await at('2026-12-28T12:00:00Z')).narrow, false);
});

test('the nearest answer for a job counts, and a red one of the same commit is not outvoted', async (t) => {
  const w = world(t);
  w.ran(w.previous, { [shard(2)]: 'failure', [shard(3)]: 'cancelled' });
  const cured = w.commit({ [pg('second')]: w.tagged(2, 100, '// cured\n') });
  // The second run was stopped early: shard 3 never finished in either.
  w.ran(cured, { [shard(3)]: 'cancelled', Browser: 'cancelled' });
  const head = w.commit({ 'docs/execution/packets/LANE.md': 'x\n' });
  const decision = await w.decide(head);
  assert.equal(decision.narrow, true, decision.reason);
  assert.deepEqual(decision.notGreen, [shard(3)]);
  // Changed since the oldest run that gave an answer (Browser): it runs again.
  assert.deepEqual(decision.files, [pg('second'), pg('third')]);
  w.ran(cured, { [shard(2)]: 'failure' });
  assert.deepEqual((await w.decide(head)).notGreen, [shard(2), shard(3)]);
});

test('a full run of the head itself counts: red is not forgotten, green is not repeated', async (t) => {
  const w = world(t);
  w.ran(w.previous);
  const head = w.commit({ [pg('third')]: w.tagged(3, 9) });
  w.ran(head);
  const green = await w.decide(head);
  assert.equal(green.narrow, true, green.reason);
  assert.deepEqual(green.files, []);
  w.ran(head, { [shard(2)]: 'failure' });
  assert.deepEqual((await w.decide(head)).notGreen, [shard(2)]);
  w.ran(head, { Browser: 'failure' });
  assert.match((await w.decide(head)).reason!, /"Browser" was not green/u);
});

test('a stopped job is not outvoted by a green one, and one at its time limit is red', async (t) => {
  const w = world(t);
  w.ran(w.previous);
  w.ran(w.previous, { [shard(3)]: 'cancelled' }, { conclusion: 'cancelled' });
  const cure = w.commit({ 'docs/execution/packets/LANE.md': 'x\n' });
  assert.deepEqual((await w.decide(cure)).notGreen, [shard(3)]);
  // An older green answer does not cover a job that ran out of time later.
  w.ran(cure, { [shard(2)]: 'cancelled' }, { conclusion: 'failure' });
  const head = w.commit({ 'docs/execution/packets/LANE.md': 'y\n' });
  assert.deepEqual((await w.decide(head)).notGreen, [shard(2)]);
});

test('a full roll-up that is red alone runs full, beside another red it does not', async (t) => {
  for (const [others, rollUp, expected] of [
    [{}, 'failure', false],
    [{}, 'skipped', false],
    [{ [shard(2)]: 'failure' }, 'failure', true],
  ] as const) {
    const w = world(t);
    w.ran(w.previous, others, { conclusion: 'failure' }, rollUp);
    const decision = await w.decide(
      w.commit({ 'docs/execution/packets/LANE.md': 'x\n' }),
    );
    assert.equal(decision.narrow, expected, decision.reason);
  }
});

test('a helper repeats the tests that reach it, and a wide or scripted one runs full', async (t) => {
  const w = world(t);
  w.ran(w.previous);
  const near = w.commit({ 'test/helpers/near.ts': 'export const near = 2;\n' });
  assert.deepEqual((await w.decide(near)).files, [pg('third')]);
  const wide = w.commit({ 'test/helpers/reach-tool.ts': 'export {};\n' });
  const decision = await w.decide(wide);
  assert.equal(decision.narrow, false);
  assert.match(decision.reason!, /also named in scripts\/tool\.sh/u);
});

test('more than 25 minutes of files runs full', async (t) => {
  const w = world(t);
  w.ran(w.previous, { [shard(4)]: 'failure' });
  assert.equal((await w.decide(w.commit({}))).narrow, true);
  const decision = await w.decide(
    w.commit({ [pg('third')]: w.tagged(3, 100, '// edited\n') }),
  );
  assert.match(decision.reason!, /more than 1500 s/u);
});

test('a moved base, a repeated run, an unfinished queue entry or no earlier run is full', async (t) => {
  const w = world(t);
  const head = w.commit({ [pg('third')]: w.tagged(3, 9) });
  assert.match((await w.decide(head)).reason!, /no full run/u);
  w.ran(w.previous);
  assert.equal((await w.decide(head)).narrow, true);
  w.raw('checkout', '-q', 'main');
  w.raw('commit', '-q', '--allow-empty', '-m', 'main moved');
  const moved = w.raw('rev-parse', 'HEAD');
  assert.match((await w.decide(head, { onto: moved })).reason!, /no full run/u);
  w.queue.push({
    id: 9,
    head_branch: `gh-readonly-queue/main/pr-${PR}-${w.base}`,
    status: 'in_progress',
    conclusion: null,
  });
  assert.match((await w.decide(head)).reason!, /queue run 9/u);
  w.queue.length = 0;
  w.ran(w.previous, {}, { run_attempt: 2 });
  assert.match((await w.decide(head)).reason!, /was run again/u);
});

test('a red queue run counts as a full run of the head it merged', async (t) => {
  const w = world(t);
  const queued = (head: string, conclusions: Record<string, string>) => {
    // The queue tests its own commit, with the same files and parents.
    const id = w.ran(head, conclusions, {
      event: 'merge_group',
      status: 'completed',
      conclusion: 'failure',
      head_branch: `gh-readonly-queue/main/pr-${PR}-${w.base}`,
    });
    const run = w.runs[head]!.pop() as Record<string, unknown>;
    run.head_sha = String(run.display_title).slice(-40);
    w.queue.push(run);
    return id;
  };
  w.ran(w.previous);
  queued(w.previous, { [shard(2)]: 'failure' });
  const cured = w.commit({ [pg('second')]: w.tagged(2, 100, '// cured\n') });
  const decision = await w.decide(cured);
  assert.equal(decision.narrow, true, decision.reason);
  assert.deepEqual(decision.notGreen, [shard(2)]);
  assert.deepEqual(decision.files, [pg('second-too'), pg('second')]);
  // A red that no shard says, or a queue run of another history, is full.
  queued(w.previous, { Browser: 'failure' });
  assert.match(
    (await w.decide(cured)).reason!,
    /"Browser" was not green/u,
    'a red outside the shards was forgotten',
  );
  w.queue.splice(1);
  Object.assign(w.queue[0]!, { run_attempt: 2, conclusion: 'success' });
  assert.match(
    (await w.decide(cured)).reason!,
    /was run again/u,
    'a second attempt hid a red of the queue',
  );
  w.queue.length = 0;
  const elsewhere = w.commit({ 'src/a.ts': 'export const a = 3;\n' });
  queued(elsewhere, {});
  assert.match((await w.decide(cured)).reason!, /another head/u);
});

test('a change of documents repeats no database test, only who reads decisions', async (t) => {
  const w = world(t);
  w.ran(w.previous);
  const words = await w.decide(
    w.commit({ 'docs/runbooks/a.md': 'x\n', 'AGENTS.md': 'x\n' }),
  );
  assert.equal(words.narrow, true, words.reason);
  assert.deepEqual(words.files, []);
  const decision = await w.decide(w.commit({ 'docs/decisions/A.md': 'x\n' }));
  assert.deepEqual(decision.files, [
    'test/integration/trust-substrate.test.ts',
  ]);
  const data = await w.decide(w.commit({ 'docs/data.json': '{}\n' }));
  assert.equal(data.narrow, false);
});

test('the queue, main and a plan that is no promoted full run never narrow', async (t) => {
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
    assert.equal((await w.decide(head, options)).narrow, false);
});

test('a server error is asked again twice, any other error is not', async () => {
  const { patiently } = await narrow();
  const asked = async (messages: string[]) => {
    let count = 0;
    const get = patiently(
      () => {
        const message = messages[count++];
        return message
          ? Promise.reject(new Error(message))
          : Promise.resolve('answer');
      },
      () => Promise.resolve(),
    );
    const result = await get('x').catch((error: Error) => error.message);
    return [result, count];
  };
  assert.deepEqual(await asked(['HTTP 502', 'HTTP 503']), ['answer', 3]);
  assert.deepEqual(await asked(['HTTP 502', 'HTTP 502', 'HTTP 502']), [
    'HTTP 502',
    3,
  ]);
  assert.deepEqual(await asked(['HTTP 404']), ['HTTP 404', 1]);
});

test('a draft gets the quick jobs, ready for review gets full, and the queue always full', async () => {
  const { withPromotion } = await load<{
    withPromotion: (plan: object, how: object) => Record<string, unknown>;
  }>('ci-selection.mjs');
  const plan = { tier: 'full', reason: 'db/x.sql' };
  const how = { forced: false, mainPush: false, draft: false };
  assert.deepEqual(withPromotion(plan, how), {
    ...plan,
    promote: true,
    withheld: false,
  });
  const draft = withPromotion(plan, { ...how, draft: true });
  assert.deepEqual(
    [draft.tier, draft.promote, draft.withheld],
    ['quick', false, true],
  );
  // The gate of such a draft is red, so its commit cannot be queued on it.
  const { passesGate } = await load<{
    passesGate: (event: string, ref: string, jobs: object) => boolean;
  }>('ci-gate.mjs');
  const gate = (withheld: string) =>
    passesGate('pull_request', 'refs/pull/7/merge', {
      select: {
        result: 'success',
        outputs: { tier: 'quick', promote: 'false', withheld },
      },
      promote: { result: 'skipped' },
      reachability: { result: 'success' },
    });
  assert.deepEqual([gate('true'), gate('false')], [false, true]);
  for (const other of [{ forced: true }, { mainPush: true }])
    assert.deepEqual(withPromotion(plan, { ...how, draft: true, ...other }), {
      ...plan,
      promote: false,
      withheld: false,
    });
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  assert.match(
    ci,
    /^ {2}pull_request:\n(?: {4}#.*\n)* {4}types: \[opened, synchronize, reopened, ready_for_review\]$/mu,
  );
});

test('ci.yml asks only for a pull request, after the records rule, and gives the files time', () => {
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  assert.match(
    ci,
    /- id: narrow_reuse\n {8}if: github\.event_name == 'pull_request' && steps\.records_reuse\.outputs\.reused_run == ''\n/u,
  );
  for (const name of ['tier', 'promote', 'files', 'browser', 'reused_run'])
    assert.match(
      ci,
      new RegExp(
        `^ {6}${name}: .*steps\\.records_reuse\\.outputs\\.${name} \\|\\| steps\\.narrow_reuse\\.outputs\\.${name}\\b`,
        'mu',
      ),
      name,
    );
  assert.match(
    ci,
    /^ {6}withheld: \$\{\{ steps\.select\.outputs\.withheld \}\}$/mu,
  );
  const suites = ci.slice(ci.indexOf('\n  node-suites:'));
  assert.match(
    suites.slice(0, suites.indexOf('    steps:')),
    /timeout-minutes: \$\{\{ needs\.select\.outputs\.tier == 'quick' && 60 \|\| 25 \}\}/u,
  );
});
