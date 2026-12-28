import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';

// CI-ONCE-1: files that passed on this main are not run again in the queue.
const hash = (letter: string) => letter.repeat(40);
const [BASE, HEAD, QUEUE, MERGE, TREE, OTHER] = [...'abcdef'].map((letter) =>
  hash(letter),
) as [string, string, string, string, string, string];
const BRANCH = `gh-readonly-queue/main/pr-7-${BASE}`;
type Job = { name: string; conclusion: string | null; steps?: object[] };
type World = {
  parents?: string[];
  critical?: boolean;
  env?: Record<string, string>;
  run?: object;
  more?: object[];
  queue?: object[];
  jobs?: Job[];
  commits?: Record<string, { parents: string[]; tree: string }>;
};
const load = async <T>(name: string) =>
  (await import(pathToFileURL(resolve(`.github/scripts/${name}`)).href)) as T;
const gate: Job = { name: 'CI gate', conclusion: 'success' };
const promoted: Job = {
  name: 'Run full CI on the selected commit',
  conclusion: 'success',
};
const answered = (conclusion: string): Job => ({
  name: 'Select CI tier and covered tests',
  conclusion: 'success',
  steps: [{ name: 'An earlier full run is reused', conclusion }],
});
const green = {
  id: 50,
  run_attempt: 1,
  event: 'pull_request',
  status: 'completed',
  conclusion: 'success',
  head_sha: HEAD,
  head_repository: { full_name: 'owner/repo' },
  display_title: `CI quick · ${MERGE}`,
};

async function decide(w: World = {}) {
  const { decideProven } = await load<{
    decideProven: (
      input: object,
    ) => Promise<{ proven: boolean; reason?: string; runId?: number }>;
  }>('proven-reuse.mjs');
  const commits: World['commits'] = {
    [MERGE]: { parents: [BASE, HEAD], tree: TREE },
    ...w.commits,
  };
  const list = (runs: object[]) => ({
    total_count: runs.length,
    workflow_runs: runs,
  });
  return decideProven({
    env: {
      GITHUB_EVENT_NAME: 'merge_group',
      GITHUB_REF: `refs/heads/${BRANCH}`,
      GITHUB_SHA: QUEUE,
      GITHUB_RUN_ID: '60',
      GITHUB_REPOSITORY: 'owner/repo',
      PLAN_TIER: 'full',
      ...w.env,
    },
    critical: (from: string, to: string) => {
      assert.deepEqual([from, to], [BASE, QUEUE]);
      return w.critical ?? false;
    },
    git: (...args: string[]) => {
      if (args[0] === 'rev-list')
        return `${[QUEUE, ...(w.parents ?? [BASE, HEAD])].join(' ')}\n`;
      return `${args[1] === 'HEAD' ? QUEUE : TREE}\n`;
    },
    get: (path: string) => {
      if (path.includes('event=merge_group'))
        return Promise.resolve(list([{ id: 60 }, ...(w.queue ?? [])]));
      if (path.includes(`head_sha=${HEAD}&event=pull_request`))
        return Promise.resolve(
          list([{ ...green, ...w.run }, ...(w.more ?? [])]),
        );
      const sha = /^git\/commits\/(.*)$/u.exec(path)?.[1];
      const commit = sha && commits[sha];
      if (commit)
        return Promise.resolve({
          sha,
          tree: { sha: commit.tree },
          parents: commit.parents.map((parent) => ({ sha: parent })),
        });
      if (/^actions\/runs\/\d+\/attempts\/1\/jobs/u.test(path))
        return Promise.resolve({ jobs: w.jobs ?? [gate, promoted] });
      return Promise.reject(new Error(`HTTP 404 ${path}`));
    },
  });
}

test('the same files on the same main are not run a second time', async () => {
  assert.deepEqual(await decide(), { proven: true, runId: 50, url: null });
  // A cure of tests only answered for its full run, also on a Critical change.
  const small = await decide({
    critical: true,
    jobs: [gate, answered('success')],
  });
  assert.equal(small.proven, true, small.reason);
  // The queue's red of the head before the cure is no red of these files.
  const cured = await decide({
    queue: [{ id: 9, conclusion: 'failure', head_sha: OTHER }],
    commits: { [OTHER]: { parents: [BASE, hash('1')], tree: hash('2') } },
  });
  assert.equal(cured.proven, true, cured.reason);
});

test('another main, other files, any red and any doubt run full', async () => {
  const cases: [string, World, RegExp][] = [
    ['main moved', { parents: [OTHER, HEAD] }, /on this main/u],
    ['two requests at once', { parents: [BASE] }, /one pull request/u],
    [
      'other files',
      { commits: { [MERGE]: { parents: [BASE, HEAD], tree: OTHER } } },
      /other files/u,
    ],
    ['a red run', { run: { conclusion: 'failure' } }, /not green/u],
    [
      'a run that goes on',
      { run: { status: 'in_progress', conclusion: null } },
      /not green/u,
    ],
    [
      'a newer red run',
      { more: [{ ...green, id: 51, conclusion: 'failure' }] },
      /run 51 is not green/u,
    ],
    [
      'a fork',
      { run: { head_repository: { full_name: 'fork/repo' } } },
      /on this main/u,
    ],
    ['no green gate', { jobs: [promoted] }, /no green gate/u],
    [
      'a quick run of a Critical change',
      { critical: true, jobs: [gate, answered('skipped')] },
      /Critical/u,
    ],
    [
      'a red of the same files in the queue',
      {
        queue: [{ id: 9, conclusion: 'failure', head_sha: OTHER }],
        commits: { [OTHER]: { parents: [BASE, HEAD], tree: TREE } },
      },
      /queue run 9/u,
    ],
    [
      'an unreadable commit',
      { run: { display_title: `CI full · ${OTHER}` } },
      /lookup failed/u,
    ],
    [
      'a pull request',
      { env: { GITHUB_EVENT_NAME: 'pull_request' } },
      /neither/u,
    ],
    [
      'a dispatch on a queue ref',
      { env: { GITHUB_EVENT_NAME: 'workflow_dispatch' } },
      /neither/u,
    ],
    ['another commit', { env: { GITHUB_SHA: OTHER } }, /checkout/u],
  ];
  for (const [name, world, reason] of cases) {
    const decision = await decide(world);
    assert.equal(decision.proven, false, `${name} was not run`);
    assert.match(decision.reason!, reason, name);
  }
});

test('the gate takes the proof only from the queue, with everything else left out', async () => {
  const { passesGate } = await load<{
    passesGate: (event: string, ref: string, jobs: object) => boolean;
  }>('ci-gate.mjs');
  const gateOf = (
    {
      proven = '50',
      promote = 'true',
      promotion = 'skipped',
      rollUp = 'skipped',
    } = {},
    event = 'merge_group',
    ref = `refs/heads/${BRANCH}`,
  ) =>
    passesGate(event, ref, {
      select: { result: 'success', outputs: { tier: 'full', promote, proven } },
      promote: { result: promotion },
      reachability: { result: rollUp },
    });
  assert.equal(gateOf(), true);
  assert.equal(gateOf({ proven: '' }), false, 'the queue passed without a run');
  assert.equal(gateOf({ proven: 'x' }), false);
  assert.equal(gateOf({ promote: 'false' }), false);
  assert.equal(gateOf({ promotion: 'cancelled' }), false);
  assert.equal(gateOf({ rollUp: 'failure' }), false);
  assert.equal(gateOf({}, 'pull_request', 'refs/pull/7/merge'), false);
  assert.equal(gateOf({}, 'workflow_dispatch'), false);
});

test('ci.yml asks in the queue and on main, and starts nothing on a proof', async () => {
  const { provenOutputs, REUSED_STEP } = await load<{
    provenOutputs: (runId: number, event: string) => string;
    REUSED_STEP: string;
  }>('proven-reuse.mjs');
  assert.equal(provenOutputs(50, 'merge_group'), 'promote=true\nproven=50\n');
  // Main still runs its quick jobs after the landing.
  assert.match(
    provenOutputs(50, 'push'),
    /^tier=quick\n[\s\S]*promote=false\n/u,
  );
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  assert.match(
    ci,
    /- id: proven\n {8}if: github\.event_name == 'merge_group' \|\| \(github\.event_name == 'push' && github\.ref == 'refs\/heads\/main' && steps\.reuse\.outputs\.reused_run == ''\)\n/u,
  );
  assert.match(
    ci,
    /^ {6}promote: \$\{\{ steps\.proven\.outputs\.promote \|\| /mu,
  );
  assert.match(
    ci,
    /^ {6}proven: \$\{\{ steps\.proven\.outputs\.proven \}\}$/mu,
  );
  assert.match(
    ci,
    /^ {4}if: needs\.select\.outputs\.promote == 'true' && needs\.select\.outputs\.proven == ''$/mu,
  );
  assert.ok(ci.includes(`      - name: ${REUSED_STEP}\n        if: steps.`));
});
