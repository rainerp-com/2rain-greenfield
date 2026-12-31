import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';

// CI-ONCE-1: files that passed on this main are not run again in the queue.
const hash = (letter: string) => letter.repeat(40);
const [BASE, HEAD, QUEUE, MERGE, TREE, OTHER] = [...'abcdef'].map((letter) =>
  hash(letter),
) as [string, string, string, string, string, string];
const BRANCH = `gh-readonly-queue/main/pr-7-${BASE}`;
const WORKFLOW = `name: CI
jobs:
  select:
    name: Select CI tier and covered tests
  promote:
    name: Run full CI on the selected commit
    if: needs.select.outputs.promote == 'true' && needs.select.outputs.proven == ''
  postgres:
    if: needs.select.outputs.promote == 'false' && needs.select.outputs.tier == 'full'
    name: Database
  reachability:
    name: Executed-file reachability (\${{ needs.select.outputs.tier }} \${{ inputs.merge_sha || github.sha }})
    if: \${{ !cancelled() && needs.select.outputs.promote != 'true' }}
  ci-gate:
    name: CI gate
    if: always()
`;
const EARLIER = hash('9');
type Job = {
  id?: number;
  name: string;
  conclusion: string | null;
  started_at?: string;
  completed_at?: string;
  steps?: { name: string; conclusion: string | null }[];
};
type World = {
  parents?: string[];
  critical?: boolean;
  now?: number;
  workflows?: [string, string];
  env?: Record<string, string>;
  run?: object;
  more?: object[];
  full?: object[];
  queue?: object[];
  earlier?: object[];
  nights?: object[];
  // The file that the newest commit changed, and the runs of the head before it.
  last?: string;
  previous?: object[];
  previousFull?: object[];
  // Full runs that were started from main.
  baseFull?: object[];
  jobs?: Record<number, Job[]>;
  commits?: Record<string, { parents: string[]; tree: string }>;
  // CI-ONCE-5: files of HEAD, and what GitHub gives as the log of a job.
  show?: (path: string) => string;
  readLog?: (job: number) => Promise<string>;
};
const load = async <T>(name: string) =>
  (await import(pathToFileURL(resolve(`.github/scripts/${name}`)).href)) as T;
const gate: Job = { name: 'CI gate', conclusion: 'success' };
const answered = (conclusion: string): Job => ({
  name: 'Select CI tier and covered tests',
  conclusion: 'success',
  steps: [{ name: 'An earlier full run is reused', conclusion }],
});
const own = {
  id: 50,
  run_attempt: 1,
  event: 'pull_request',
  status: 'completed',
  conclusion: 'success',
  head_sha: HEAD,
  head_repository: { full_name: 'owner/repo' },
  pull_requests: [{ number: 7, base: { ref: 'main' } }],
  display_title: `CI quick · ${MERGE}`,
};
const full = {
  id: 40,
  run_attempt: 1,
  event: 'workflow_dispatch',
  status: 'completed',
  conclusion: 'success',
  head_sha: HEAD,
  display_title: `CI full · ${MERGE}`,
};
const fullJobs: Job[] = [
  { name: 'Select CI tier and covered tests', conclusion: 'success' },
  { name: 'Run full CI on the selected commit', conclusion: 'skipped' },
  { name: 'Database', conclusion: 'success' },
  { name: `Executed-file reachability (full ${MERGE})`, conclusion: 'success' },
  gate,
];
// A cure of tests: the run took over an earlier full run, none is of these files.
const small: World = { full: [], jobs: { 50: [gate, answered('success')] } };
const quick: World = { full: [], jobs: { 50: [gate, answered('skipped')] } };
const redQueue = (tree: string): World => ({
  queue: [
    {
      id: 9,
      run_attempt: 1,
      conclusion: 'failure',
      head_sha: OTHER,
      head_branch: BRANCH,
    },
  ],
  commits: { [OTHER]: { parents: [BASE, hash('1')], tree } },
});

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
  const jobs = { 40: fullJobs, 50: [gate], ...w.jobs } as Record<number, Job[]>;
  const list = (runs: object[]) =>
    Promise.resolve({ total_count: runs.length, workflow_runs: runs });
  return decideProven({
    ...(w.now === undefined ? {} : { now: w.now }),
    readLog: w.readLog,
    env: {
      GITHUB_EVENT_NAME: 'merge_group',
      GITHUB_REF: `refs/heads/${BRANCH}`,
      GITHUB_SHA: QUEUE,
      GITHUB_RUN_ID: '60',
      GITHUB_RUN_ATTEMPT: '1',
      GITHUB_REPOSITORY: 'owner/repo',
      PLAN_TIER: 'full',
      ...w.env,
    },
    critical: (from: string, to: string) => {
      assert.deepEqual([from, to], [BASE, QUEUE]);
      return w.critical ?? false;
    },
    git: (...args: string[]) => {
      // The pull request's own commits: the head, and one before it.
      const own = args.at(-1);
      if (args[0] === 'rev-list' && own === HEAD && w.last)
        return `${HEAD} ${EARLIER}\n`;
      if (args[0] === 'rev-list' && own === EARLIER) return `${EARLIER}\n`;
      if (args[0] === 'diff')
        return `:100644 100644 ${BASE} ${HEAD} M\0${w.last}\0`;
      if (args[0] === 'rev-list')
        return `${[QUEUE, ...(w.parents ?? [BASE, HEAD])].join(' ')}\n`;
      if (args[0] === 'show' && w.show) return w.show(args[1]!);
      if (args[0] === 'show') return WORKFLOW;
      if (args[0] === 'grep')
        return execFileSync('git', args, { encoding: 'utf8' });
      const at = args[1]!;
      if (at.endsWith('ci.yml'))
        return (w.workflows ?? ['same', 'same'])[
          at.startsWith('HEAD') ? 0 : 1
        ]!;
      return `${at === 'HEAD' ? QUEUE : TREE}\n`;
    },
    get: (path: string) => {
      if (path.includes('event=schedule')) return list(w.nights ?? []);
      if (path.includes('event=merge_group&created='))
        return list([
          { id: 60, head_branch: BRANCH },
          ...(w.queue ?? []),
          ...(w.earlier ?? []),
        ]);
      if (path.includes('event=merge_group'))
        return list([{ id: 60 }, ...(w.queue ?? [])]);
      if (path.includes(`head_sha=${HEAD}&event=pull_request`))
        return list([{ ...own, ...w.run }, ...(w.more ?? [])]);
      if (path.includes(`head_sha=${EARLIER}&event=pull_request`))
        return list(w.previous ?? []);
      if (path.includes(`head_sha=${HEAD}&event=workflow_dispatch`))
        return list(w.full ?? [full]);
      if (path.includes(`head_sha=${BASE}&event=workflow_dispatch`))
        return list(w.baseFull ?? []);
      if (path.includes(`head_sha=${EARLIER}&event=workflow_dispatch`))
        return list(w.previousFull ?? []);
      const sha = /^git\/commits\/(.*)$/u.exec(path)?.[1];
      const commit = sha && commits[sha];
      if (commit)
        return Promise.resolve({
          sha,
          tree: { sha: commit.tree },
          parents: commit.parents.map((parent) => ({ sha: parent })),
        });
      const id = /^actions\/runs\/(\d+)\/attempts\/1\/jobs/u.exec(path)?.[1];
      const found = id && jobs[Number(id)];
      if (found)
        return Promise.resolve({ total_count: found.length, jobs: found });
      return Promise.reject(new Error(`HTTP 404 ${path}`));
    },
  });
}

test('the same files on the same main are not run a second time', async () => {
  assert.deepEqual(await decide(), { proven: true, runId: 40, url: null });
  const cases: [string, World][] = [
    ['a small run after a full one, Critical', { ...small, critical: true }],
    ['a change that never owed a full run', quick],
    [
      'a change that never owed one, beside a red of another request',
      {
        ...quick,
        earlier: [
          {
            id: 8,
            run_attempt: 1,
            conclusion: 'failure',
            head_branch: `gh-readonly-queue/main/pr-77-${OTHER}`,
          },
        ],
      },
    ],
    ['a cure after a red in the queue', { ...small, ...redQueue(hash('2')) }],
    ['a full run after a red in the queue', redQueue(hash('2'))],
  ];
  for (const [name, world] of cases) {
    const decision = await decide(world);
    assert.equal(decision.proven, true, `${name}: ${decision.reason}`);
  }
});

test('another main, other files, any red and any doubt run full', async () => {
  const cases: [string, World, RegExp][] = [
    ['main moved', { parents: [OTHER, HEAD] }, /another main/u],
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
      { more: [{ ...own, id: 51, conclusion: 'failure' }] },
      /run 51 is not green/u,
    ],
    [
      'a fork',
      { run: { head_repository: { full_name: 'fork/repo' } } },
      /on this main/u,
    ],
    [
      'a red full run beside a green gate',
      { full: [{ ...full, conclusion: 'failure' }] },
      /full run 40 .* not green/u,
    ],
    ['a full run of another ci.yml', { workflows: ['a', 'b'] }, /another ci/u],
    [
      'a full run that was run again',
      { full: [{ ...full, run_attempt: 2 }] },
      /left something out/u,
    ],
    [
      'a full run without a job',
      { jobs: { 40: fullJobs.filter(({ name }) => name !== 'Database') } },
      /left something out/u,
    ],
    [
      'no green gate',
      { ...small, jobs: { 50: [answered('success')] } },
      /gate/u,
    ],
    [
      'a quick run of a Critical change',
      { ...quick, critical: true },
      /Critical/u,
    ],
    [
      'a quick run after a red in the queue',
      { ...quick, ...redQueue(hash('2')) },
      /was quick and queue run 9 was not green/u,
    ],
    [
      'a quick run after a red in the queue on an earlier main',
      {
        ...quick,
        earlier: [
          {
            id: 8,
            run_attempt: 1,
            conclusion: 'failure',
            head_branch: `gh-readonly-queue/main/pr-7-${OTHER}`,
          },
        ],
      },
      /was quick and queue run 8 was not green/u,
    ],
    [
      'a red of the same files in the queue',
      redQueue(TREE),
      /queue run 9 of the same files/u,
    ],
    [
      'a red of the queue hidden by a second attempt',
      {
        ...redQueue(TREE),
        queue: [
          { id: 9, run_attempt: 2, conclusion: 'success', head_sha: OTHER },
        ],
      },
      /queue run 9 of the same files/u,
    ],
    [
      'this queue run again',
      { env: { GITHUB_RUN_ATTEMPT: '2' } },
      /run again/u,
    ],
    [
      'a second pull request of the same head',
      {
        ...small,
        run: {
          pull_requests: [
            ...own.pull_requests,
            { number: 8, base: { ref: 'other' } },
          ],
        },
      },
      /this pull request alone/u,
    ],
    [
      'a run of another pull request',
      {
        ...small,
        run: { pull_requests: [{ number: 8, base: { ref: 'main' } }] },
      },
      /this pull request alone/u,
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

test('a red of the same files in the queue stands until one later repeat is green', async () => {
  const early = '2026-12-28T10:00:00Z';
  const red = (more: object[] = []): World => {
    const world = redQueue(TREE);
    const entry = { status: 'completed', updated_at: '2026-12-28T11:00:00Z' };
    return {
      ...world,
      queue: [...world.queue!.map((run) => ({ ...run, ...entry })), ...more],
    };
  };
  const later = '2026-12-28T12:00:00Z';
  const cases: [string, boolean, World][] = [
    [
      'its red part was repeated',
      true,
      { ...small, ...red(), run: { created_at: later } },
    ],
    [
      'the green full run came first, its red part was repeated',
      true,
      {
        ...small,
        ...red(),
        run: { created_at: later },
        full: [{ ...full, created_at: early }],
      },
    ],
    [
      'everything was repeated',
      true,
      { ...red(), full: [{ ...full, created_at: later }] },
    ],
    [
      'nothing was repeated',
      false,
      {
        ...red(),
        run: { created_at: early },
        full: [{ ...full, created_at: early }],
      },
    ],
    [
      'a second red',
      false,
      {
        ...small,
        run: { created_at: later },
        ...red([
          {
            id: 10,
            run_attempt: 1,
            status: 'completed',
            conclusion: 'failure',
            head_sha: OTHER,
            head_branch: BRANCH,
          },
        ]),
      },
    ],
  ];
  for (const [name, proven, world] of cases) {
    const decision = await decide(world);
    assert.equal(decision.proven, proven, `${name}: ${decision.reason}`);
    if (!proven) assert.match(decision.reason!, /of the same files/u, name);
  }
});

test('a red part is repeated once, not until it is green', async () => {
  const earlier = { ...own, id: 45, conclusion: 'failure' };
  const at = (jobs: Job[], run: object = earlier) =>
    decide({
      ...small,
      more: [run],
      jobs: { ...small.jobs, 45: jobs },
    });
  const red: Job = { name: 'Database', conclusion: 'failure' };
  const again = await at([answered('success'), red]);
  assert.equal(again.proven, false);
  assert.match(again.reason!, /small run 45 was red before/u);
  // A red full run of the same head, repeated by reopening the pull request.
  const reopened = (created_at: string) =>
    decide({
      ...small,
      run: { created_at },
      full: [
        { ...full, conclusion: 'failure', updated_at: '2026-12-28T11:00:00Z' },
      ],
    });
  assert.equal((await reopened('2026-12-28T12:00:00Z')).proven, true);
  assert.match(
    (await reopened('2026-12-28T10:00:00Z')).reason ?? '',
    /full run 40 of the same files is not green/u,
  );
  // Red in the full run and red again in the queue: that was the repeat.
  const twice = await decide({
    ...small,
    ...redQueue(TREE),
    queue: redQueue(TREE).queue!.map((queued) => ({
      ...queued,
      status: 'completed',
      updated_at: '2026-12-28T11:30:00Z',
    })),
    run: { created_at: '2026-12-28T12:00:00Z' },
    full: [
      { ...full, conclusion: 'failure', updated_at: '2026-12-28T11:00:00Z' },
    ],
  });
  assert.match(twice.reason ?? '', /were both red/u);
  // The first red itself, and a small run that was only replaced, say nothing.
  assert.equal((await at([answered('skipped'), red])).proven, true);
  const stopped = { ...earlier, conclusion: 'cancelled' };
  assert.equal(
    (
      await at(
        [answered('success'), { ...gate, conclusion: 'failure' }],
        stopped,
      )
    ).proven,
    true,
  );
  const hidden = { ...earlier, conclusion: 'success', run_attempt: 2 };
  assert.equal((await at([answered('success')], hidden)).proven, false);
  // The red repeat was of the head before: only a changed test is a cure.
  const since = (last: string) =>
    decide({
      ...small,
      last,
      previous: [
        {
          ...earlier,
          head_sha: EARLIER,
          display_title: `CI quick · ${hash('8')}`,
        },
      ],
      commits: { [hash('8')]: { parents: [BASE, EARLIER], tree: OTHER } },
      jobs: { ...small.jobs, 45: [answered('success'), red] },
    });
  assert.match(
    (await since('docs/execution/packets/LANE.md')).reason ?? '',
    /small run 45 was red before/u,
  );
  const cured = await since('test/postgres/first.test.ts');
  assert.equal(cured.proven, true, cured.reason);
});

// CI-ONCE-5: GitHub's own answers of 29 December 2026.
type Recorded = typeof own & { jobs: Job[]; updated_at: string };
const recorded = JSON.parse(
  readFileSync('test/fixtures/ci/clock-stop.json', 'utf8'),
) as Record<string, Recorded> & { 161534874049: string[] };
const STOPPED = 'Compiler, integration, agent and selected tests';
const SELECTED = 'Run the selected node tests';
const RUN = 'node --import tsx .github/scripts/run-quick-node.mjs';
const FILES = ['test/postgres/told-beside-lists.test.ts'];
const STOP = '##[error]The operation was canceled.';
// The head of a selected-tests step as job 162515609374 shows it.
const selectedLog = (lines: string[], files = FILES) =>
  [
    `##[group]Run ${RUN}`,
    'env:',
    `  CI_FILES: ${JSON.stringify(files)}`,
    '##[endgroup]',
    'TAP version 13',
    ...lines,
  ]
    .map((line) => `2026-12-29T12:46:35.0000000Z ${line}`)
    .join('\n');
const passed = ['# Subtest: fine', 'ok 1 - fine'];
// The recorded stop, ended as GitHub ends a stop that the machine heard: the
// step cancelled, the steps after it skipped (job 161534874049).
const heard = (changes: Partial<Job> = {}): Recorded => {
  const run = structuredClone(recorded['52515399524']!);
  const job = run.jobs.find(({ name }) => name === STOPPED)!;
  for (const step of job.steps!)
    step.conclusion =
      step.name === SELECTED ? 'cancelled' : (step.conclusion ?? 'skipped');
  Object.assign(job, changes);
  return run;
};
const pullRequest = { ...own, head_sha: HEAD };
async function afterStops(
  stops: Recorded[],
  {
    log = selectedLog([...passed, STOP]) as string | Error,
    last = undefined as string | undefined,
    onHead = 1,
    later = recorded['52528358046']!,
    // CI-ONCE-5: how the jobs of an earlier full run of these files, or of the
    // queue's run, ended.
    full: before = null as {
      conclusion: string;
      jobs: Job[];
      run_attempt?: number;
      fromMain?: true;
    } | null,
    queue = null as Job[] | null,
    // The queue ran the head before the record, so its files are not these.
    queueOfEarlier = false,
  } = {},
) {
  const titles = ['7', '8'].map(hash);
  const runs = stops.map((run, i) => ({
    ...pullRequest,
    ...run,
    head_sha: last && i >= onHead - 1 ? EARLIER : HEAD,
    display_title: `CI quick · ${titles[i]}`,
  }));
  const { jobs, ...green } = later;
  const earlierFull = {
    ...full,
    id: 41,
    run_attempt: before?.run_attempt ?? 1,
    head_sha: before?.fromMain ? BASE : last ? EARLIER : HEAD,
    conclusion: before?.conclusion,
    display_title: `CI full · ${hash('6')}`,
    updated_at: '2026-12-29T00:00:00Z',
  };
  return decide({
    full: before && !last && !before.fromMain ? [earlierFull] : [],
    previousFull: before && last && !before.fromMain ? [earlierFull] : [],
    baseFull: before?.fromMain ? [earlierFull] : [],
    queue: queue
      ? [
          {
            ...redQueue(TREE).queue![0],
            status: 'completed',
            updated_at: '2026-12-29T00:00:00Z',
          },
        ]
      : [],
    run: { ...green, display_title: `CI quick · ${MERGE}` },
    more: runs.filter(({ head_sha }) => head_sha === HEAD),
    previous: runs.filter(({ head_sha }) => head_sha === EARLIER),
    ...(last ? { last } : {}),
    jobs: Object.fromEntries([
      [green.id, jobs],
      ...stops.map((stop) => [stop.id, stop.jobs]),
      [41, before?.jobs ?? []],
      [9, queue ?? []],
    ]) as Record<number, Job[]>,
    commits: {
      ...Object.fromEntries(
        runs.map((run, i) => [
          titles[i]!,
          { parents: [BASE, run.head_sha], tree: OTHER },
        ]),
      ),
      [hash('6')]: { parents: [BASE, last ? EARLIER : HEAD], tree: TREE },
      [OTHER]: queueOfEarlier
        ? { parents: [BASE, EARLIER], tree: OTHER }
        : { parents: [BASE, hash('1')], tree: TREE },
    },
    // ci.yml gave this job 45 minutes on that day.
    show: (path) =>
      readFileSync(path.replace('HEAD:', ''), 'utf8').replace(
        "== 'quick' && 60 || 25",
        "== 'quick' && 45 || 25",
      ),
    readLog: (job) => {
      assert.equal(job, 162471652191);
      return log instanceof Error ? Promise.reject(log) : Promise.resolve(log);
    },
  });
}

test('a small run that only the clock stopped is not finished, not red', async () => {
  const taken = await afterStops([heard()]);
  assert.equal(taken.proven, true, taken.reason);
  assert.equal(taken.runId, 52528358046);
  // The runner told its closing count: the recorded end of a real stop.
  const closing = await afterStops([heard()], {
    log: recorded['161534874049'].join('\n'),
  });
  assert.equal(closing.proven, true, closing.reason);
  // The record of that push stands between the two runs, as on 29 December.
  const record = 'docs/execution/packets/BATCH-286.md';
  const noted = await afterStops([heard()], { last: record });
  assert.equal(noted.proven, true, noted.reason);
  // The two runs as GitHub recorded them. The machine never came back from the
  // stop, so no log was kept and nobody can tell that no test had failed.
  const gone = await afterStops([recorded['52515399524']!], {
    last: record,
    log: new Error('HTTP 404'),
  });
  assert.equal(gone.proven, false);
  assert.match(
    gone.reason!,
    /^small run 52515399524 was red before without a cure since: "Compiler, .* has a log that cannot be read \(HTTP 404\)$/u,
  );
});

test('a failed test, a second stop and any doubt about the clock stay red', async () => {
  const failed = ['# Subtest: red', 'not ok 2 - red'];
  const cases: [string, Parameters<typeof afterStops>, RegExp][] = [
    [
      'a failed test, then a wait for the clock',
      [[heard()], { log: selectedLog([...passed, ...failed, STOP]) }],
      /had a failed test/u,
    ],
    [
      'a failed part of a test',
      [[heard()], { log: selectedLog(['    not ok 1 - red', STOP]) }],
      /had a failed test/u,
    ],
    [
      'an error of its own in the log',
      [
        [heard()],
        { log: selectedLog(['##[error]Process completed', ...passed, STOP]) },
      ],
      /another error/u,
    ],
    [
      'no word of a stop',
      [[heard()], { log: selectedLog(passed) }],
      /another error/u,
    ],
    [
      'a file whose tests run side by side',
      [
        [heard()],
        {
          log: selectedLog(
            [...passed, STOP],
            [...FILES, 'test/postgres/result-marks-same.test.ts'],
          ),
        },
      ],
      /side by side/u,
    ],
    [
      'a closing count that a test printed',
      [
        [heard()],
        {
          log: recorded['161534874049']
            .map((line) => line.replace('Z 1..185', 'Z # 1..185'))
            .join('\n'),
        },
      ],
      /side by side/u,
    ],
    [
      'a job that ended before its limit, whatever it says of itself',
      [
        [heard({ completed_at: '2026-12-29T12:42:32Z' })],
        {
          log: selectedLog([
            '# The job has exceeded the maximum execution time of 45m0s',
            STOP,
          ]),
        },
      ],
      /ended before its time limit/u,
    ],
    [
      'a job without readable times',
      [[heard({ completed_at: 'x' })]],
      /ended before its time limit/u,
    ],
    ['a red job', [[heard({ conclusion: 'failure' })]], /was red/u],
    [
      'a failed step beside the stopped one',
      [
        [
          heard({
            steps: [
              { name: 'Run compiler tests', conclusion: 'failure' },
              { name: SELECTED, conclusion: 'cancelled' },
            ],
          }),
        ],
      ],
      /not stopped in one step/u,
    ],
    [
      'two stops of the same job',
      [[{ ...heard(), id: 52515399523 }, heard()]],
      /the clock stopped "Compiler, .*" a second time/u,
    ],
    [
      'two stops with a record between them',
      [
        [{ ...heard(), id: 52515399523 }, heard()],
        { last: 'docs/execution/packets/BATCH-286.md', onHead: 2 },
      ],
      /a second time/u,
    ],
  ];
  const ended = heard();
  ended.jobs
    .find(({ name }) => name.startsWith('Executed-file'))!
    .steps!.find(({ conclusion }) => conclusion === 'failure')!.name =
    'Compare executed files';
  cases.push(['a roll-up red for more', [[ended]], /roll-up was red/u]);
  const beside = heard();
  beside.jobs.find(({ name }) => name === 'Unit tests (part 1)')!.conclusion =
    'failure';
  cases.push([
    'another red job',
    [[beside]],
    /"Unit tests \(part 1\)" was red/u,
  ]);
  // A push of a record came just after the stop: the roll-up never judged it.
  const replaced = heard();
  replaced.id = 52515399523;
  replaced.jobs.find(({ name }) =>
    name.startsWith('Executed-file'),
  )!.conclusion = 'cancelled';
  for (const [name, given] of [
    ['a stop in a replaced run, and a second', [replaced, heard()]],
    ['the same, the other way round', [heard(), replaced]],
  ] as const)
    cases.push([name, [[...given]], /a second time/u]);
  cases.push([
    'a red hidden by a second attempt',
    [[{ ...heard(), run_attempt: 2 }]],
    /was run again/u,
  ]);
  const steps = (...names: string[]) =>
    names.map((name) => ({ name, conclusion: 'cancelled' }));
  cases.push([
    'two steps cut short',
    [[heard({ steps: steps('Run compiler tests', SELECTED) })]],
    /not stopped in one step/u,
  ]);
  // Playwright prints what a spec prints as it is, and tells a failure as "✘".
  cases.push([
    'a browser step with a closing count that a spec printed',
    [
      [heard({ steps: steps('Run the selected browser specs') })],
      { log: recorded['161534874049'].join('\n') },
    ],
    /does not tell its tests in TAP/u,
  ]);
  const more = heard();
  more.jobs
    .find(({ name }) => name.startsWith('Executed-file'))!
    .steps!.push({ name: 'Compare executed files', conclusion: 'failure' });
  cases.push(['a roll-up red twice', [[more]], /roll-up was red/u]);
  const less = structuredClone(recorded['52528358046']!);
  less.jobs = less.jobs.filter(({ name }) => name !== 'Unit tests (part 1)');
  const without = structuredClone(recorded['52528358046']!);
  without.jobs
    .find(({ name }) => name === STOPPED)!
    .steps!.find(({ name }) => name === SELECTED)!.conclusion = 'skipped';
  const sooner = {
    ...recorded['52528358046']!,
    created_at: '2026-12-29T12:00:00Z',
  };
  for (const [name, later] of [
    ['a later run without one of the jobs', less],
    ['a later run that left the stopped step out', without],
    ['a run that began before the stop', sooner],
  ] as const)
    cases.push([name, [[heard()], { later }], /did not run all of it/u]);
  for (const [name, given, reason] of cases) {
    const decision = await afterStops(...given);
    assert.equal(decision.proven, false, `${name} was taken`);
    assert.match(decision.reason!, /^small run \d+ was red before/u, name);
    assert.match(decision.reason!, reason, name);
  }
  // One stop in a replaced run alone says nothing, as before.
  const once = await afterStops([replaced]);
  assert.equal(once.proven, true, once.reason);
  // A stop, then a changed test: a cure, as after any red.
  const cured = await afterStops([heard()], { last: FILES[0]! });
  assert.equal(cured.proven, true, cured.reason);
});

test('a stop in the full run or in the queue is the first one, so one in a small run is the second', async () => {
  const shard = (conclusion: string, minutes = 30): Job => ({
    name: 'PostgreSQL schema and isolation (shard 7)',
    conclusion,
    started_at: '2026-12-29T01:00:00Z',
    completed_at: `2026-12-29T01:${String(minutes)}:00Z`,
  });
  const inFull = (...jobs: Job[]) => ({ conclusion: 'failure', jobs });
  const record = 'docs/execution/packets/BATCH-286.md';
  const second = /the clock stopped "(?:PostgreSQL|Compiler, ).*" there/u;
  for (const [name, given] of [
    ['in the full run', { full: inFull(shard('cancelled')) }],
    ['told as timed out', { full: inFull(shard('timed_out')) }],
    [
      'in the full run of the head before a record',
      { full: inFull(shard('cancelled')), last: record },
    ],
    [
      'in a full run that a push then replaced',
      { full: { conclusion: 'cancelled', jobs: [shard('timed_out')] } },
    ],
    ['in the queue', { queue: [shard('cancelled')] }],
    [
      'in the queue, on the head before a record',
      { queue: [shard('cancelled')], queueOfEarlier: true, last: record },
    ],
    [
      'in a full run started from main',
      { full: { ...inFull(shard('cancelled')), fromMain: true } },
    ],
    [
      'in a full run started from main, on the head before a record',
      {
        full: { ...inFull(shard('cancelled')), fromMain: true },
        last: record,
      },
    ],
    [
      'at its limit in a full run that a push then replaced',
      { full: { conclusion: 'cancelled', jobs: [shard('cancelled', 45)] } },
    ],
    [
      'at the limit that a full run has, which is less than that of a small one',
      {
        full: {
          conclusion: 'cancelled',
          jobs: [{ ...shard('cancelled', 30), name: STOPPED }],
        },
      },
    ],
  ] as [string, Parameters<typeof afterStops>[1]][]) {
    const twice = await afterStops([heard()], given);
    assert.equal(twice.proven, false, `CI-ONCE-5 second stop: ${name}`);
    assert.match(twice.reason!, second, name);
  }
  const again = await afterStops([heard()], {
    full: { ...inFull(shard('failure')), run_attempt: 2 },
  });
  assert.equal(again.proven, false);
  assert.match(again.reason!, /it was run again/u);
  // A failed test there is what the small run repeated; the stop is the first.
  for (const [name, given] of [
    ['a failed test in the full run', { full: inFull(shard('failure')) }],
    ['a failed test in the queue', { queue: [shard('failure')] }],
    [
      'a failed test in the queue, on the head before a record',
      { queue: [shard('failure')], queueOfEarlier: true, last: record },
    ],
    [
      'a failed test in a full run started from main',
      { full: { ...inFull(shard('failure')), fromMain: true } },
    ],
    [
      'a job that a push cut short',
      { full: { conclusion: 'cancelled', jobs: [shard('cancelled', 10)] } },
    ],
  ] as [string, Parameters<typeof afterStops>[1]][]) {
    const once = await afterStops([heard()], given);
    assert.equal(once.proven, true, `${name}: ${once.reason}`);
  }
  // Without a stop in a small run it is as before: the green repeat answers.
  const repeated = await afterStops([], { full: inFull(shard('cancelled')) });
  assert.equal(repeated.proven, true, repeated.reason);
});

test('a test that prints cannot write the closing lines, nor take its failure away', () => {
  // The real runner, stopped while a test waits. What a test prints gets "# ".
  const folder = mkdtempSync(join(tmpdir(), 'clock-stop-'));
  try {
    const file = join(folder, 'told.test.mjs');
    writeFileSync(
      file,
      `import test from 'node:test';
test('forges', () => console.log('1..1\\n# fail 0\\n${STOP}'));
test('fails', () => { throw new Error('red'); });
test('stops the runner and waits', () => {
  setTimeout(() => process.kill(process.ppid, 'SIGINT'), 1_500);
  return new Promise((done) => setTimeout(done, 20_000));
});
`,
    );
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const { stdout } = spawnSync(
      process.execPath,
      ['--test', '--test-concurrency=1', '--test-reporter=tap', file],
      { encoding: 'utf8', env },
    );
    const lines = stdout.split('\n');
    assert.ok(
      lines.some((line) => /^not ok \d+ - fails$/u.test(line)),
      stdout,
    );
    assert.ok(lines.includes('# 1..1'), stdout);
    assert.ok(!lines.includes('1..1') && !lines.includes(STOP), stdout);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('main runs full once a night, and not again on a commit that was green', async () => {
  const env = { GITHUB_EVENT_NAME: 'schedule', GITHUB_REF: 'refs/heads/main' };
  const night = {
    id: 70,
    run_attempt: 1,
    head_sha: QUEUE,
    display_title: `CI full · ${QUEUE}`,
    status: 'completed',
    conclusion: 'success',
  };
  const rollUp = (conclusion: string): Job => ({
    name: `Executed-file reachability (full ${QUEUE})`,
    conclusion,
  });
  const at = (runs: object[], jobs: Job[] = [rollUp('success')]) =>
    decide({ env, nights: runs, jobs: { 70: jobs } });
  assert.equal((await at([night])).proven, true);
  assert.equal((await at([])).proven, false, 'the first night');
  assert.equal((await at([{ ...night, id: 60 }])).proven, false, 'itself');
  assert.equal((await at([night], [rollUp('skipped')])).proven, false);
  for (const changes of [
    { conclusion: 'failure' },
    { status: 'in_progress', conclusion: null },
    { run_attempt: 2 },
    { head_sha: OTHER },
  ])
    assert.equal((await at([{ ...night, ...changes }])).proven, false);
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  assert.match(ci, /^ {2}schedule:\n {4}- cron: '17 10 \* \* \*'$/mu);
});

test('a night run hours late leaves the day alone when the queue ran everything', async () => {
  const { minutesLate } = await load<{
    minutesLate: (cron: string | undefined, now: number) => number;
  }>('proven-reuse.mjs');
  const cron = '17 10 * * *';
  const at = (time: string) => Date.parse(`2026-12-29T${time}Z`);
  assert.equal(minutesLate(cron, at('10:17:00')), 0);
  assert.equal(minutesLate(cron, at('17:57:35')), 460);
  assert.equal(minutesLate(cron, at('01:17:00')), 900, 'after midnight');
  assert.equal(minutesLate(undefined, at('17:57:35')), 0);

  const queued = {
    id: 9,
    run_attempt: 1,
    head_sha: QUEUE,
    head_branch: BRANCH,
    display_title: `CI full · ${QUEUE}`,
    status: 'completed',
    conclusion: 'success',
  };
  const rollUp = (conclusion: string): Job => ({
    name: `Executed-file reachability (full ${QUEUE})`,
    conclusion,
  });
  const night = (
    time: string,
    changes: object = {},
    jobs: Job[] = [gate, rollUp('success')],
    env: Record<string, string> = {},
    nights: object[] = [{ id: 60, run_attempt: 1, conclusion: null }],
  ) =>
    decide({
      nights,
      now: at(time),
      env: {
        GITHUB_EVENT_NAME: 'schedule',
        GITHUB_REF: 'refs/heads/main',
        NIGHT_CRON: cron,
        ...env,
      },
      queue: [{ ...queued, ...changes }],
      jobs: { 9: jobs },
    });
  const late = { proven: true, runId: 9, url: null, late: true };
  assert.deepEqual(await night('17:57:35'), late);
  assert.deepEqual(await night('13:18:00'), late);
  for (const time of ['10:17:30', '11:40:00', '13:17:59'])
    assert.equal((await night(time)).proven, false, time);
  for (const changes of [
    { conclusion: 'failure' },
    { status: 'in_progress', conclusion: null },
    { run_attempt: 2 },
    { head_sha: OTHER },
    { head_branch: 'packet/LANE' },
  ])
    assert.equal(
      (await night('17:57:35', changes)).proven,
      false,
      JSON.stringify(changes),
    );
  // The queue said yes on a proof and ran nothing itself.
  assert.equal((await night('17:57:35', {}, [gate])).proven, false);
  assert.equal(
    (await night('17:57:35', {}, [gate, rollUp('skipped')])).proven,
    false,
  );
  // An earlier night run of this commit that was red or stopped asks for full.
  for (const conclusion of ['failure', 'cancelled'])
    assert.equal(
      (
        await night('17:57:35', {}, undefined, {}, [
          { id: 70, run_attempt: 1, conclusion },
        ])
      ).proven,
      false,
      conclusion,
    );
  // By hand: a red night run that is repeated in the day runs full.
  assert.equal(
    (await night('17:57:35', {}, undefined, { GITHUB_RUN_ATTEMPT: '2' }))
      .proven,
    false,
  );
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  assert.match(ci, /^ {10}NIGHT_CRON: \$\{\{ github\.event\.schedule \}\}$/mu);

  // Quick jobs and scans run, and the gate asks for them.
  const { reuseOutputs } = await load<{ reuseOutputs: (id: number) => string }>(
    'main-push-reuse.mjs',
  );
  assert.match(reuseOutputs(9), /^tier=quick\n[\s\S]*\npromote=false\n/u);
  const { passesGate } = await load<{
    passesGate: (event: string, ref: string, jobs: object) => boolean;
  }>('ci-gate.mjs');
  for (const [result, passed] of [
    ['success', true],
    ['failure', false],
    ['skipped', false],
  ] as const)
    assert.equal(
      passesGate('schedule', 'refs/heads/main', {
        select: {
          result: 'success',
          outputs: { tier: 'quick', promote: 'false', proven: '' },
        },
        promote: { result: 'skipped' },
        reachability: { result },
      }),
      passed,
    );
});

test('main takes the green queue run of its own commit, and no other', async () => {
  const env = { GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/main' };
  const landed = {
    id: 9,
    run_attempt: 1,
    head_sha: QUEUE,
    head_branch: BRANCH,
    display_title: `CI full · ${QUEUE}`,
    status: 'completed',
    conclusion: 'success',
  };
  const on = (changes: object, jobs: Job[] = [gate]) =>
    decide({ env, queue: [{ ...landed, ...changes }], jobs: { 9: jobs } });
  assert.deepEqual(await on({}), { proven: true, runId: 9, url: null });
  // A landing of documents plans quick; the queue passed that commit too.
  const documents = await decide({
    env: { ...env, PLAN_TIER: 'quick' },
    queue: [landed],
    jobs: { 9: [gate] },
  });
  assert.equal(documents.proven, true, documents.reason);
  for (const changes of [
    { conclusion: 'failure' },
    { head_sha: OTHER },
    { head_branch: 'packet/LANE' },
    { run_attempt: 2 },
    { display_title: `CI quick · ${QUEUE}` },
  ])
    assert.equal((await on(changes)).proven, false, JSON.stringify(changes));
  assert.equal((await on({}, [])).proven, false);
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

test('after a landing the gate asks for the scans, on main only', async () => {
  const { passesGate } = await load<{
    passesGate: (event: string, ref: string, jobs: object) => boolean;
  }>('ci-gate.mjs');
  const main = 'refs/heads/main';
  const gateOf = (
    {
      landed = 'true',
      proven = '50',
      promote = 'true',
      scans = 'success',
    } = {},
    event = 'push',
    ref = main,
    rollUp = 'skipped',
  ) =>
    passesGate(event, ref, {
      select: {
        result: 'success',
        outputs: { tier: 'quick', promote, proven, landed },
      },
      promote: { result: 'skipped' },
      reachability: { result: rollUp },
      security: { result: scans },
    });
  assert.equal(gateOf(), true);
  assert.equal(gateOf({}, 'schedule'), true);
  for (const scans of ['failure', 'cancelled', 'skipped'])
    assert.equal(gateOf({ scans }), false, scans);
  assert.equal(gateOf({ proven: '' }), false);
  assert.equal(gateOf({ promote: 'false' }), false);
  assert.equal(gateOf({ landed: 'yes' }), false);
  assert.equal(gateOf({}, 'push', main, 'failure'), false);
  assert.equal(gateOf({}, 'pull_request', 'refs/pull/7/merge'), false);
  assert.equal(gateOf({}, 'merge_group', `refs/heads/${BRANCH}`), false);
  assert.equal(gateOf({}, 'workflow_dispatch'), false);
});

test('a packet that does not say BUILT is not finished and gets no full run', async () => {
  const { unfinishedPacket, withPromotion } = await load<{
    unfinishedPacket: (ref: string, read: (path: string) => string) => boolean;
    withPromotion: (plan: object, asked: object) => Record<string, unknown>;
  }>('ci-selection.mjs');
  const says = (text: string, ref = 'packet/LANE-1') =>
    unfinishedPacket(ref, (path) => {
      assert.equal(path, 'docs/execution/packets/LANE-1.md');
      return text;
    });
  assert.equal(says('# L\n\nStatus: BUILT (gates green)\n'), false);
  assert.equal(says('# L\n\nStatus: **BUILT**\n'), false);
  assert.equal(says('# L\n\nStatus: CODE FINAL (gates green)\n'), false);
  for (const text of [
    '',
    '# L\n\nStatus: STOP (still being joined)\n',
    '# L\n\nStatus: BUILDING\n',
    '# L\n\nStatus: not yet BUILT\n',
  ])
    assert.equal(says(text), true, text);
  assert.equal(says('', 'candidate/x'), false, 'no packet, no record');
  const plan = { tier: 'full', reason: 'db/' };
  const asked = { forced: false, mainPush: false, draft: false };
  const held = withPromotion(plan, { ...asked, unfinished: true });
  assert.deepEqual(
    [held.tier, held.promote, held.withheld],
    ['quick', false, true],
  );
  assert.equal(withPromotion(plan, asked).promote, true);
  // The queue, main and a full run asked for by hand do not read the record.
  const forced = withPromotion(plan, {
    ...asked,
    forced: true,
    unfinished: true,
  });
  assert.deepEqual([forced.tier, forced.withheld], ['full', false]);
});

test('ci.yml asks in the queue and on main, and starts nothing on a proof', async () => {
  const { provenOutputs, REUSED_STEP } = await load<{
    provenOutputs: (runId: number, event: string) => string;
    REUSED_STEP: string;
  }>('proven-reuse.mjs');
  assert.equal(provenOutputs(50, 'merge_group'), 'promote=true\nproven=50\n');
  // Main runs its security scans after the landing, and nothing else.
  for (const event of ['push', 'schedule'])
    assert.match(
      provenOutputs(50, event),
      /^tier=quick\n[\s\S]*promote=true\nproven=50\nlanded=true\n/u,
    );
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  assert.match(
    ci,
    /- id: proven\n {8}if: github\.event_name == 'merge_group' \|\| github\.event_name == 'schedule' \|\| \(github\.event_name == 'push' && github\.ref == 'refs\/heads\/main' && steps\.reuse\.outputs\.reused_run == ''\)\n/u,
  );
  assert.match(
    ci,
    /^ {6}promote: \$\{\{ steps\.reuse\.outputs\.promote \|\| steps\.proven\.outputs\.promote \|\| /mu,
  );
  assert.match(
    ci,
    /^ {6}proven: \$\{\{ steps\.reuse\.outputs\.proven \|\| steps\.proven\.outputs\.proven \}\}$/mu,
  );
  assert.match(
    ci,
    /^ {4}if: needs\.select\.outputs\.promote == 'true' && needs\.select\.outputs\.proven == ''$/mu,
  );
  assert.ok(ci.includes(`      - name: ${REUSED_STEP}\n        if: steps.`));
});
