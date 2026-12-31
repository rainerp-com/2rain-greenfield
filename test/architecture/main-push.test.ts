import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';

// MAIN-PUSH-1: the push-to-main CI reuses an exact-SHA full run, and a push to
// main reproduces the expected-red controls its merge added or changed.
const sha = 'a'.repeat(40);
const other = 'b'.repeat(40);
type Decision = { reuse: boolean; runId?: number };
type Decide = (input: {
  sha: string;
  tier: string;
  runs: object[];
}) => Decision;
const load = async () =>
  (
    (await import(
      pathToFileURL(resolve('.github/scripts/main-push-reuse.mjs')).href
    )) as { decideReuse: Decide }
  ).decideReuse;
const good = {
  id: 7,
  event: 'workflow_dispatch',
  status: 'completed',
  conclusion: 'success',
  head_sha: sha,
  display_title: `CI full · ${sha}`,
};

test('an exact-SHA successful full dispatched run is reused', async () => {
  const decideReuse = await load();
  assert.deepEqual(decideReuse({ sha, tier: 'full', runs: [good] }), {
    reuse: true,
    runId: 7,
    url: null,
  });
});

test('every other case runs normally', async () => {
  const decideReuse = await load();
  const decide = (run: object, tier = 'full') =>
    decideReuse({ sha, tier, runs: [run] }).reuse;
  assert.equal(decide({ ...good, head_sha: other }), false, 'SHA mismatch');
  assert.equal(decide({ ...good, conclusion: 'failure' }), false);
  assert.equal(decide({ ...good, conclusion: 'cancelled' }), false);
  assert.equal(
    decide({ ...good, conclusion: null, status: 'in_progress' }),
    false,
  );
  assert.equal(decide({ ...good, display_title: `CI quick · ${sha}` }), false);
  assert.equal(decide({ ...good, display_title: `CI full · ${other}` }), false);
  assert.equal(decide({ ...good, event: 'push' }), false);
  assert.equal(decide({ ...good, event: 'pull_request' }), false);
  assert.equal(
    decide(good, 'quick'),
    false,
    'a docs-only push already runs quick',
  );
  assert.equal(decideReuse({ sha, tier: 'full', runs: [] }).reuse, false);
  assert.equal(
    decideReuse({ sha: 'abc', tier: 'full', runs: [good] }).reuse,
    false,
  );
  assert.equal(
    decideReuse({
      sha,
      tier: 'full',
      runs: [
        { ...good, conclusion: 'failure' },
        { ...good, id: 9 },
      ],
    }).runId,
    9,
    'a later green run is found past a red one',
  );
});

test('ci.yml wires the reuse through the select job and keeps scans on every push', () => {
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  assert.match(
    ci,
    /permissions:\n {6}contents: read\n {6}actions: read\n {4}outputs:/u,
  );
  assert.match(
    ci,
    /- id: reuse\n {8}if: github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'/u,
  );
  assert.match(
    ci,
    /tier: \$\{\{ steps\.reuse\.outputs\.tier \|\| steps\.proven\.outputs\.tier \|\| steps\.records_reuse\.outputs\.tier \|\| steps\.narrow_reuse\.outputs\.tier \|\| steps\.select\.outputs\.tier \}\}/u,
  );
  assert.match(ci, /node \.github\/scripts\/main-push-reuse\.mjs/u);
  // These do not depend on the tier being full. The scans also run alone, on
  // main, after a landing (CI-ONCE-2).
  for (const job of [
    'security',
    'quality',
    'unit',
    'unit-walkthroughs',
    'unit-upgrade',
    'node-suites',
    'architecture',
    'architecture-long',
  ]) {
    const block = ci.match(
      new RegExp(`\\n  ${job}:\\n[\\s\\S]*?\\n    if: ([^\\n]+)`, 'u'),
    );
    assert.equal(
      block?.[1],
      job === 'security'
        ? "needs.select.outputs.promote == 'false' || needs.select.outputs.landed == 'true'"
        : "needs.select.outputs.promote == 'false'",
      job,
    );
  }
  const selectJob = ci.slice(
    ci.indexOf('\n  select:'),
    ci.indexOf('\n  promote:'),
  );
  assert.doesNotMatch(selectJob, /: write\b/u, 'the lookup token is read-only');
});

test('a landing that ran only its scans is no red, and does not end an older one', async () => {
  const { lastMainConclusion } = (await import(
    pathToFileURL(resolve('scripts/check-merge-window.mjs')).href
  )) as {
    lastMainConclusion: (
      runs: object[],
      previous: undefined,
      jobs: (run: object) => object[],
    ) => { conclusion: string };
  };
  const run = { status: 'completed', conclusion: 'success', head_sha: sha };
  const after = (
    gate: string,
    scans: string,
    rollUp: string,
    before = 'success',
  ) => {
    const older = { ...run, head_sha: other, conclusion: before };
    const jobs = (of: object) =>
      of === older
        ? [
            {
              name: `Executed-file reachability (full ${other})`,
              conclusion: before,
            },
          ]
        : [
            { name: 'CI gate', conclusion: gate },
            {
              name: 'Dependency and secret scans (ancestry)',
              conclusion: scans,
            },
            {
              name: `Executed-file reachability (quick ${sha})`,
              conclusion: rollUp,
            },
          ];
    return lastMainConclusion([run, older], undefined, jobs).conclusion;
  };
  assert.equal(after('success', 'success', 'skipped'), 'success');
  assert.equal(after('success', 'success', 'skipped', 'failure'), 'failure');
  assert.notEqual(after('failure', 'success', 'skipped'), 'success');
  assert.notEqual(after('success', 'skipped', 'skipped'), 'success');
  assert.notEqual(after('success', 'success', 'failure'), 'success');
});

test('main-evidence.yml runs the changed controls on every push to main, read-only', () => {
  const wf = readFileSync('.github/workflows/main-evidence.yml', 'utf8');
  assert.match(wf, /^ {6}fail-fast: false\n {6}max-parallel: 4$/mu);
  assert.match(
    wf,
    /^on:\n {2}push:\n {4}branches:\n {6}- main\n\npermissions:\n {2}contents: read$/mu,
  );
  assert.doesNotMatch(wf, /:\s*write\b/u);
  assert.match(wf, /BEFORE_SHA: \$\{\{ github\.event\.before \}\}/u);
  assert.match(wf, /select \\\n\s+--base "\$base" \\\n\s+--head "\$HEAD_SHA"/u);
  assert.match(wf, /bash scripts\/check-expected-red\.sh --run "\$CONTROL"/u);
  assert.match(wf, /expected-red-on-demand\.mjs outcome/u);
  assert.match(wf, /if: needs\.select-controls\.outputs\.names_a != '\[\]'/u);
  assert.match(wf, /if: needs\.select-controls\.outputs\.names_b != '\[\]'/u);
  assert.match(wf, /if: needs\.select-controls\.outputs\.names_c != '\[\]'/u);
  assert.match(wf, /if: needs\.select-controls\.outputs\.names_d != '\[\]'/u);
  for (const [, ref] of wf.matchAll(/uses: [^@\s]+@(\S+)/gu))
    assert.match(ref ?? '', /^[0-9a-f]{40}$/u);
  for (const m of wf.matchAll(
    /uses: actions\/checkout@[^\n]+\n {8}with:\n {10}ref: (.+)\n/gu,
  ))
    assert.equal(m[1], '${{ github.sha }}');
});

test('queue reuse requires the exact successful full run and its successful reachability job', async () => {
  const decideReuse = await load();
  const job = {
    name: `Executed-file reachability (full ${sha})`,
    conclusion: 'success',
  };
  const run = { ...good, event: 'merge_group', jobs: [job] };
  const reuse = (changes: object) =>
    decideReuse({ sha, tier: 'full', runs: [{ ...run, ...changes }] }).reuse;
  assert.equal(reuse({}), true);
  assert.equal(
    reuse({ conclusion: 'failure' }),
    false,
    'failed queue run reused',
  );
  assert.equal(reuse({ head_sha: other }), false, 'other queue SHA reused');
  assert.equal(reuse({ display_title: `CI quick · ${sha}` }), false);
  assert.equal(reuse({ jobs: [] }), false);
  for (const changes of [
    { name: `Executed-file reachability (full ${other})` },
    { name: `Executed-file reachability (quick ${sha})` },
    { conclusion: 'failure' },
    { conclusion: 'skipped' },
  ])
    assert.equal(reuse({ jobs: [{ ...job, ...changes }] }), false);
});

test('reuse reads the matching queue attempt and propagates a failed jobs lookup', async () => {
  const { lookupReuse } = await import(
    pathToFileURL(resolve('.github/scripts/main-push-reuse.mjs')).href
  );
  const run = { ...good, event: 'merge_group', run_attempt: 2 };
  const runPath = `workflows/ci.yml/runs?head_sha=${sha}&status=completed&per_page=100`;
  const jobsPath = 'runs/7/attempts/2/jobs?per_page=100&page=';
  const get = (path: string) => {
    if (path === runPath) return { workflow_runs: [run] };
    if (path === jobsPath + '1')
      return { jobs: Array(100).fill({ name: 'other' }) };
    assert.equal(path, jobsPath + '2');
    return {
      jobs: [
        {
          name: `Executed-file reachability (full ${sha})`,
          conclusion: 'success',
        },
      ],
    };
  };
  assert.equal((await lookupReuse(sha, 'full', get)).reuse, true);
  await assert.rejects(
    lookupReuse(sha, 'full', (path: string) => {
      if (path === runPath) return { workflow_runs: [good, run] };
      throw new Error('jobs lookup unavailable');
    }),
    /jobs lookup unavailable/u,
  );
});

test('a download that crawls is given up and fetched again, in every workflow that downloads the code', () => {
  for (const name of ['ci', 'evidence', 'main-evidence']) {
    const text = readFileSync(`.github/workflows/${name}.yml`, 'utf8');
    const shared = /^env:\n((?: {2}.*\n)+)/mu.exec(text)?.[1] ?? '';
    assert.match(
      shared,
      /^ {2}GIT_HTTP_LOW_SPEED_LIMIT: '500000'$/mu,
      `${name}: no lowest speed`,
    );
    assert.match(
      shared,
      /^ {2}GIT_HTTP_LOW_SPEED_TIME: '60'$/mu,
      `${name}: no longest crawl`,
    );
    // CI-ONCE-4: only the last of four tries goes without it, for 140 seconds.
    const last =
      /GIT_HTTP_LOW_SPEED_LIMIT=0 GIT_HTTP_LOW_SPEED_TIME=0 \\\n +timeout 140 git fetch /gu;
    assert.equal(text.match(last)?.length ?? 0, name === 'ci' ? 1 : 0, name);
    // The first two crawl for 30 seconds at most, of a single commit only.
    const first =
      /if \[ "\$1" = one \]; then export GIT_HTTP_LOW_SPEED_TIME=30; fi\n/gu;
    assert.equal(text.match(first)?.length ?? 0, name === 'ci' ? 1 : 0, name);
    assert.equal(
      text
        .replace(last, '')
        .replace(first, '')
        .match(/GIT_HTTP_LOW_SPEED/gu)?.length,
      2,
      `${name}: a job overrides the limit`,
    );
  }
});
