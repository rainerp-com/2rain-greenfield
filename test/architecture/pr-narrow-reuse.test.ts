import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import test, { type TestContext } from 'node:test';

// CI-SMALL-CHANGES-1: after a full run, a cure in tests only repeats what it
// can change and what was not green, not everything. Each case uses a scratch
// git repository and recorded GitHub answers; nothing touches the network.

type Git = (...args: string[]) => string;
type Decision = {
  narrow: boolean;
  reason?: string;
  files?: string[];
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
    ${full}
    name: Customization browser runner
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
  const base = commit({
    '.github/workflows/ci.yml': WORKFLOW,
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
    `tier=quick\nfiles=${JSON.stringify(decision.files)}\nbrowser=false\npromote=false\nreused_run=${run}\n`,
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
    ['Browser', 'skipped'],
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

test('a red Customize browser job is repeated by its own files', async (t) => {
  const { BROWSER_JOBS } = await narrow();
  const w = world(t);
  w.ran(w.previous, { 'Customization browser runner': 'failure' });
  const decision = await w.decide(w.commit({}));
  assert.equal(decision.narrow, true, decision.reason);
  assert.deepEqual(
    decision.files,
    BROWSER_JOBS.get('Customization browser runner'),
  );
  // With a shard of 1,450 seconds beside it, it is too long.
  const both = world(t);
  both.ran(both.previous, {
    'Customization browser runner': 'failure',
    [shard(4)]: 'failure',
  });
  assert.match((await both.decide(both.commit({}))).reason!, /more than/u);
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
    /timeout-minutes: \$\{\{ needs\.select\.outputs\.tier == 'quick' && 45 \|\| 25 \}\}/u,
  );
});
