import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import test from 'node:test';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { quickSelection } from '../helpers/quick-ci.js';

// The selector and merge gate also run on a clean checkout before pnpm install.
function probe(module: string, expression: string, cwd = process.cwd()) {
  return JSON.parse(
    execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import * as m from '${pathToFileURL(resolve(module)).href}'; console.log(JSON.stringify(${expression}))`,
      ],
      { encoding: 'utf8', cwd },
    ),
  ) as unknown;
}
const selector = '.github/scripts/ci-selection.mjs';
const windowGate = 'scripts/check-merge-window.mjs';

test('no job of a workflow is written down twice: GitHub then refuses the whole file and runs nothing', () => {
  for (const file of readdirSync('.github/workflows')) {
    const jobs = readFileSync(join('.github/workflows', file), 'utf8')
      .split(/^jobs:$/mu)[1]!
      .match(/^ {2}[\w-]+:$/gmu)!;
    assert.deepEqual(
      jobs.filter((job, at) => jobs.indexOf(job) !== at),
      [],
      file,
    );
  }
});

// FULL-RUN-TELLS-ALL-1: a job that stops at its first red suite hides the next
// one until the next full run, 40 minutes later.
test('each suite of a job runs whatever the one before it said, and a red one keeps the job red', async () => {
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  type Step = { name: string; run?: string; condition?: string };
  const { readCiJobs, readSteps } = (await import(
    pathToFileURL(resolve('.github/scripts/ci-job-names.mjs')).href
  )) as {
    readCiJobs: (text: string) => { id: string; body: string }[];
    readSteps: (job: object) => Step[];
  };
  const SUITE =
    /^corepack pnpm (?:test:|check:|lint$|format$|exec bash scripts\/run-suite\.sh )|^node scripts\/|run-quick-node\.mjs$/u;
  // After the first suite every step needs the words, but for these: after a red
  // suite there is no whole evidence to keep or to sum up, and what lies about is
  // no finding.
  const AFTER = /^(?:Retain |Summarize |Check repository cleanliness after )/u;
  const WORDS =
    /^\$\{\{ !cancelled\(\) && steps\.(\w+)\.outcome == 'success'(?: && (?!.*(?:success|failure|always)\(\))(?!.*\bsteps\.).+)? \}\}$/u;
  const suites = (text: string) =>
    readCiJobs(text).flatMap((job) => {
      const steps = readSteps(job);
      const first = steps.findIndex(({ run }) => SUITE.test(run ?? ''));
      return first < 0 ? [] : [{ job, steps, first }];
    });
  const hidden = (text: string) =>
    suites(text).flatMap(({ job, steps, first }) =>
      steps
        .slice(first + 1)
        .filter(({ name, condition }) => {
          if (AFTER.test(name)) return false;
          const waitsFor = WORDS.exec(condition ?? '')?.[1];
          const at = job.body.split(/\n {6}- /u);
          const other = at.find((one) =>
            one.includes(`\n        id: ${waitsFor}\n`),
          );
          // What it waits for makes ready, and is no suite itself.
          return (
            !waitsFor ||
            !other ||
            SUITE.test(/^ {8}run: (.+)$/mu.exec(other)?.[1] ?? '')
          );
        })
        .map(({ name }) => `${job.id}: ${name}`),
    );
  assert.deepEqual(
    hidden(ci),
    [],
    'FULL-RUN-TELLS-ALL-1 a red suite before it would hide this one: give it the condition of its neighbours',
  );
  // The jobs it is about are seen at all, and one without the words is found.
  for (const id of ['node-suites', 'unit-walkthroughs', 'postgres', 'quality'])
    assert.ok(
      suites(ci).some(({ job }) => job.id === id),
      id,
    );
  const agent = /( {6}- name: Run agent tests\n {8}if: ).+\n/u;
  for (const words of [
    "needs.select.outputs.tier == 'full'",
    "${{ !cancelled() && steps.ready.outcome == 'success' && success() }}",
    "${{ !cancelled() && steps.ready.outcome == 'success' && steps.one.outcome == 'success' }}",
    "${{ !cancelled() && steps.nowhere.outcome == 'success' }}",
    'always()',
  ])
    assert.deepEqual(
      hidden(ci.replace(agent, (_, at: string) => `${at}${words}\n`)),
      ['node-suites: Run agent tests'],
      words,
    );
  assert.deepEqual(
    hidden(
      ci.replace(
        '      - name: Run agent tests\n',
        '      - name: Another one\n        run: |\n          corepack pnpm test:other\n      - name: Run agent tests\n',
      ),
    ),
    ['node-suites: Another one'],
  );
  // What each condition names stands before it in the same job.
  for (const job of ci.split(/^ {2}(?=[\w-]+:$)/mu).slice(1))
    for (const { 1: id, index } of job.matchAll(
      /steps\.(\w+)\.outcome == 'success'/gu,
    )) {
      const at = job.indexOf(`        id: ${id}\n`);
      assert.ok(at >= 0 && at < index, `${job.split('\n')[0]} ${id}`);
    }
  // A step that may fail without a word would make a red suite green.
  assert.doesNotMatch(ci, /continue-on-error/u);
});

test('unknown and shared files force full, including a rename or deletion', () => {
  for (const path of [
    'unowned/file.ts',
    '.github/workflows/ci.yml',
    'db/migrations/control.sql',
    'pnpm-lock.yaml',
    'apps/web/package.json',
    'packages/compiler/src/x.ts',
    'packages/canonical-model/src/x.ts',
    'packages/runtime/src/document-gateway.ts',
    'test/helpers/file.test.ts',
    'test/postgres/fixtures/example.test.ts',
    'scripts/run-suite.sh',
    'test/compiler/performance-budget.test.ts',
  ]) {
    assert.deepEqual(
      probe(
        selector,
        `m.selectPaths([{status:'M',path:${JSON.stringify(path)}}])`,
      ),
      { tier: 'full', reason: path },
    );
  }
  assert.deepEqual(
    probe(
      selector,
      "m.selectPaths([{status:'D',path:'docs/old.md'},{status:'A',path:'docs/new.md'}])",
    ),
    { tier: 'full', reason: 'docs/old.md' },
  );
});
test('quick contains changed tests and the direct coverage for mapped source', () => {
  const paths = [
    'docs/example.md',
    'packages/domain/src/billing/terms.ts',
    'test/postgres/new.test.ts',
    'apps/web/test/browser/sales.spec.ts',
  ];
  assert.deepEqual(
    probe(
      selector,
      `m.selectPaths(${JSON.stringify(paths)}.map(path => ({path,status:'A'})))`,
    ),
    {
      tier: 'quick',
      files: [
        'apps/web/test/browser/sales.spec.ts',
        'test/integration/billing-quote.test.ts',
        'test/postgres/billing-terms-compiler.test.ts',
        'test/postgres/billing-terms-cycle-journeys.test.ts',
        'test/postgres/billing-terms-quote-gateways.test.ts',
        'test/postgres/new.test.ts',
      ],
    },
  );
  for (const path of probe(
    selector,
    '[...m.sourceCoverage].flatMap(([src, tests]) => [src, ...tests])',
  ) as string[])
    assert.ok(existsSync(path), path);
});
test('a decision record edit selects the test that reads decision records', () => {
  assert.deepEqual(
    probe(
      selector,
      "m.selectPaths([{status:'M',path:'docs/decisions/ADR-0010-lifecycle-audit-correction-and-recovery.md'},{status:'M',path:'docs/execution/ledger.md'}])",
    ),
    { tier: 'quick', files: ['test/integration/trust-substrate.test.ts'] },
  );
  for (const [prefix, tests] of probe(selector, 'm.documentReaders') as [
    string,
    string[],
  ][]) {
    assert.ok(existsSync(prefix), prefix);
    for (const path of tests) {
      assert.ok(existsSync(path), path);
      // The mapping must name a reader of the prefix it covers.
      assert.ok(readFileSync(path, 'utf8').includes(prefix), path);
    }
  }
});
test('merge window requires a successful full reachability job on the candidate in the run attempt', () => {
  const run = {
    event: 'workflow_dispatch',
    status: 'completed',
    head_sha: 'candidate',
    conclusion: 'success',
  };
  for (const [name, conclusion, accepted] of [
    ['Executed-file reachability (full candidate)', 'success', true],
    ['Executed-file reachability (quick candidate)', 'success', false],
    ['Executed-file reachability (full previous)', 'success', false],
    ['Executed-file reachability (full candidate)', 'skipped', false],
  ]) {
    const jobs = [{ name, conclusion }];
    assert.equal(
      probe(
        windowGate,
        `m.exactFull(${JSON.stringify(run)},'candidate',${JSON.stringify(jobs)})`,
      ),
      accepted,
    );
  }
});
test('pending main pushes and retries keep the merge window conservative', () => {
  for (const attempt of [1, 2])
    assert.equal(
      probe(
        windowGate,
        `m.lastMainConclusion([{status:'queued',run_attempt:${attempt}},{status:'completed',conclusion:'${attempt === 1 ? 'failure' : 'success'}'}],()=>({conclusion:'failure'}),()=>[]).conclusion ?? 'pending'`,
      ),
      attempt === 1 ? 'pending' : 'failure',
    );
});

test('a quick green on a newer record cannot hide a red full on its merge', () => {
  for (const [tier, result, older, expected] of [
    ['quick', 'success', 'failure', 'failure'],
    ['quick', 'success', 'in_progress', 'in_progress'],
    ['quick', 'success', 'success', 'success'],
    ['quick', 'cancelled', 'success', 'cancelled'],
    ['quick', 'failure', 'success', 'failure'],
    ['full', 'success', 'failure', 'success'],
  ]) {
    const runs = [
      { head_sha: 'record', status: 'completed', conclusion: result, tier },
      {
        head_sha: 'merge',
        status: older === 'in_progress' ? older : 'completed',
        conclusion: older === 'in_progress' ? null : older,
        tier: 'full',
      },
    ];
    assert.equal(
      probe(
        windowGate,
        `(() => {
        const latest = m.lastMainConclusion(${JSON.stringify(runs)}, undefined, run => [{
          name: 'Executed-file reachability (' + run.tier + ' ' + run.head_sha + ')',
          conclusion: run.conclusion
        }]);
        return latest.conclusion ?? latest.status;
      })()`,
      ),
      expected,
      'main health must follow the latest full and every newer failure',
    );
  }
});

test('the merge gate follows the accepted Critical definition and detects changes to embedded SQL on either side', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ci-3-critical-'));
  const run = (...args: string[]) => execFileSync('git', args, { cwd: dir });
  try {
    run('init', '--quiet');
    run('config', 'user.name', 'Fixture');
    run('config', 'user.email', 'fixture@example.invalid');
    writeFileSync(join(dir, 'AGENTS.md'), readFileSync('AGENTS.md'));
    mkdirSync(join(dir, 'db/migrations'), { recursive: true });
    writeFileSync(join(dir, 'db/migrations', 'existing.sql'), 'SELECT 1;');
    writeFileSync(
      join(dir, 'read.ts'),
      'const permission = "GRANT SELECT ON x TO reader";',
    );
    run('add', 'AGENTS.md', 'db/migrations/existing.sql', 'read.ts');
    run('commit', '-qm', 'base');
    const base = run('rev-parse', 'HEAD').toString().trim();
    for (const [path, content, critical] of [
      ['normal.ts', 'export const n = 1;', false],
      ['db/migrations/existing.sql', 'SELECT 2;', true],
      ['read.ts', 'const permission = "";', true],
    ] as const) {
      writeFileSync(join(dir, path), content);
      run('add', path);
      run('commit', '-qm', path);
      assert.equal(
        probe(selector, "m.criticalDiff('HEAD^', 'HEAD')", dir),
        critical,
      );
    }
    // The packet cannot edit its own touched path out of the accepted set.
    writeFileSync(join(dir, 'AGENTS.md'), 'no paths');
    run('add', 'AGENTS.md');
    run('commit', '-qm', 'change doctrine');
    assert.equal(
      probe(selector, `m.criticalDiff('${base}','HEAD')`, dir),
      true,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('check-records rejects a new packet missing the tier attached to its CI run', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ci-3-record-'));
  const record = join(dir, 'docs/execution/packets/new.md');
  const script = resolve('scripts/check-record-ci-tier.mjs');
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.invalid',
        'commit',
        '--allow-empty',
        '-qm',
        'baseline',
      ],
      { cwd: dir },
    );
    mkdirSync(join(dir, 'docs/execution/packets'), { recursive: true });
    const url = 'https://github.com/AnserBeg/2rain-greenfield/actions/runs/123';
    for (const tier of ['full', 'quick']) {
      writeFileSync(record, `CI tier: ${tier} ${url}\n`);
      execFileSync(process.execPath, [script], { cwd: dir });
    }
    writeFileSync(record, `CI passed at ${url}\n`);
    assert.throws(
      () =>
        execFileSync(process.execPath, [script], { cwd: dir, stdio: 'pipe' }),
      /expected one "CI tier/u,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('BUILD-MODE-1: build mode reports a missing CI tier line without failing; off, it fails again', () => {
  const dir = mkdtempSync(join(tmpdir(), 'build-mode-record-'));
  const script = resolve('scripts/check-record-ci-tier.mjs');
  const run = (env: Record<string, string | undefined> = {}) =>
    spawnSync(process.execPath, [script], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, NORTH_STAR_BUILD_MODE: undefined, ...env },
    });
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.invalid',
        'commit',
        '--allow-empty',
        '-qm',
        'baseline',
      ],
      { cwd: dir },
    );
    mkdirSync(join(dir, 'docs/execution/packets'), { recursive: true });
    writeFileSync(
      join(dir, 'docs/execution/packets/new.md'),
      'CI passed somewhere\n',
    );
    const config = (enabled: boolean, recordChecksReportOnly: boolean) =>
      writeFileSync(
        join(dir, 'build-mode.json'),
        JSON.stringify({
          enabled,
          switches: { recordChecksReportOnly },
          version: 1,
        }),
      );
    config(true, true);
    const reported = run();
    assert.equal(reported.status, 0, reported.stderr);
    assert.match(
      reported.stderr,
      /WARNING \(build mode, not failing\): .*expected one "CI tier/u,
    );
    for (const strict of [
      () => run({ NORTH_STAR_BUILD_MODE: 'off' }),
      () => (config(false, true), run()),
      () => (config(true, false), run()),
      () => (rmSync(join(dir, 'build-mode.json')), run()),
    ]) {
      const refused = strict();
      assert.equal(refused.status, 1);
      assert.match(refused.stderr, /expected one "CI tier/u);
      assert.doesNotMatch(refused.stderr, /WARNING/u);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a CI tier run URL names the current repository or a former address and no other (REPO-MOVE)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repo-move-'));
  const record = join(dir, 'docs/execution/packets/new.md');
  const script = resolve('scripts/check-record-ci-tier.mjs');
  const run = () =>
    spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
  const url = (owner: string, suffix = '', name = '2rain-greenfield') =>
    `https://github.com/${owner}/${name}/actions/runs/123${suffix}`;
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.invalid',
        'commit',
        '--allow-empty',
        '-qm',
        'baseline',
      ],
      { cwd: dir },
    );
    mkdirSync(join(dir, 'docs/execution/packets'), { recursive: true });
    for (const accepted of [
      url('arpabove', '', 'arp'),
      url('arpabove', '/attempts/2', 'arp'),
      url('rainerp-com'),
      url('rainerp-com', '/attempts/2'),
      url('AnserBeg'),
    ]) {
      writeFileSync(record, `CI tier: full ${accepted}\n`);
      assert.equal(run().status, 0, accepted);
    }
    for (const refused of [
      url('someone-else'),
      url('rainerp-comx'),
      url('arpabove'),
      url('arpabove', '', 'arpx'),
      url('rainerp-com', '', 'arp'),
      url('someone-else', '', 'arp'),
      url('rainerp'),
    ]) {
      writeFileSync(record, `CI tier: full ${refused}\n`);
      const result = run();
      assert.equal(result.status, 1, refused);
      assert.match(
        result.stderr,
        /https:\/\/github\.com\/rainerp-com\/2rain-greenfield\/actions\/runs\/<id>/u,
      );
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a pending CI tier marker is accepted on a packet branch only (CI-8)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ci-8-pending-'));
  const record = join(dir, 'docs/execution/packets/new.md');
  const script = resolve('scripts/check-record-ci-tier.mjs');
  const run = (branch: string) => {
    const environment = { ...process.env };
    delete environment.GITHUB_HEAD_REF;
    environment.GITHUB_REF_NAME = branch;
    return spawnSync(process.execPath, [script], {
      cwd: dir,
      encoding: 'utf8',
      env: environment,
    });
  };
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.invalid',
        'commit',
        '--allow-empty',
        '-qm',
        'baseline',
      ],
      { cwd: dir },
    );
    mkdirSync(join(dir, 'docs/execution/packets'), { recursive: true });
    writeFileSync(record, 'CI tier: pending full\n');
    assert.equal(run('packet/CI-8').status, 0);
    // The train still needs the real URL.
    for (const branch of ['main', 'candidate/WORKFLOW-2', 'packets/x']) {
      const refused = run(branch);
      assert.equal(refused.status, 1, branch);
      assert.match(
        refused.stderr,
        /"CI tier: pending" is allowed only on a packet\/\* branch/u,
      );
    }
    // CI-SMALL-CHANGES-1: the pull request is the proof, from the first commit
    // to the queue and main. The train has none.
    writeFileSync(record, 'CI tier: pull request\n');
    for (const branch of [
      'packet/CI-8',
      'gh-readonly-queue/main/pr-42-a',
      'main',
    ])
      assert.equal(run(branch).status, 0, branch);
    const train = run('candidate/WORKFLOW-2');
    assert.equal(train.status, 1);
    assert.match(train.stderr, /does not cover the train/u);
    // One that main already holds landed through its pull request.
    const git = (...args: string[]) =>
      execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
    git('add', '-A');
    git(
      '-c',
      'user.name=F',
      '-c',
      'user.email=f@example.invalid',
      'commit',
      '-qm',
      'landed',
    );
    git('update-ref', 'refs/remotes/origin/main', 'HEAD');
    assert.equal(run('candidate/WORKFLOW-2').status, 0);
    git('update-ref', '-d', 'refs/remotes/origin/main');
    git('reset', '-q', '--soft', 'HEAD^');
    git('reset', '-q');
    writeFileSync(record, 'CI tier: pull request\nCI tier: pending full\n');
    assert.equal(run('gh-readonly-queue/main/pr-42-a').status, 1);
    writeFileSync(record, 'CI tier: pull request 42\n');
    assert.equal(run('packet/CI-8').status, 1);
    // A pending marker plus a URL line is two declarations.
    writeFileSync(
      record,
      'CI tier: pending full\nCI tier: full https://github.com/AnserBeg/2rain-greenfield/actions/runs/1\n',
    );
    assert.equal(run('packet/CI-8').status, 1);
    // Anything but the exact marker is no declaration.
    writeFileSync(record, 'CI tier: pending soon\n');
    assert.equal(run('packet/CI-8').status, 1);

    writeFileSync(
      join(dir, 'build-mode.json'),
      JSON.stringify({
        version: 1,
        enabled: true,
        switches: { recordChecksReportOnly: true },
      }),
    );
    const queue = 'gh-readonly-queue/main/pr-42-a';
    const urlLine =
      'CI tier: full https://github.com/arpabove/arp/actions/runs/1\n';
    writeFileSync(record, urlLine);
    assert.equal(run(queue).status, 0);
    for (const suffix of ['', urlLine]) {
      writeFileSync(record, `CI tier: pending full\n${suffix}`);
      const refused = run(queue);
      assert.equal(refused.status, 1, refused.stderr);
      assert.match(refused.stderr, /"CI tier: pending" is forbidden/u);
      assert.doesNotMatch(refused.stderr, /WARNING/u);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the token command requires exact full evidence for executable work and docs on red main', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ci-3-window-'));
  const repo = join(dir, 'repo');
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
  try {
    mkdirSync(repo);
    git('init', '--quiet', '-b', 'main');
    git('config', 'user.name', 'Fixture');
    git('config', 'user.email', 'fixture@example.invalid');
    writeFileSync(join(repo, 'AGENTS.md'), readFileSync('AGENTS.md'));
    const policy = 'scripts/non-executable-pathspec.json';
    mkdirSync(join(repo, 'scripts'));
    writeFileSync(join(repo, policy), readFileSync(policy));
    git('add', 'AGENTS.md', policy);
    git('commit', '-qm', 'main');
    const docsBase = git('rev-parse', 'HEAD');
    for (const path of [
      'AGENTS.md',
      'CLAUDE.md',
      'learnings.md',
      'README.md',
      '.agents/skills/test/SKILL.md',
      'docs/execution/packets/fixture.md',
    ]) {
      mkdirSync(join(repo, path, '..'), { recursive: true });
      writeFileSync(
        join(repo, path),
        path === 'AGENTS.md'
          ? `${readFileSync('AGENTS.md', 'utf8')}\n`
          : 'documentation',
      );
    }
    git(
      'add',
      'AGENTS.md',
      'CLAUDE.md',
      'learnings.md',
      'README.md',
      '.agents',
      'docs',
    );
    git('commit', '-qm', 'documentation changes');
    assert.equal(
      probe(windowGate, `m.docsOnly('${docsBase}', 'HEAD')`, repo),
      true,
    );
    git('init', '--quiet', '--bare', join(dir, 'origin.git'));
    git('remote', 'add', 'origin', join(dir, 'origin.git'));
    git('push', '--quiet', 'origin', 'main');
    const docsHead = git('rev-parse', 'HEAD');
    git('switch', '-qc', 'packet/fixture');
    mkdirSync(join(repo, 'db/migrations'), { recursive: true });
    writeFileSync(join(repo, 'db/migrations/change.sql'), 'SELECT 1;');
    git('add', 'db/migrations/change.sql');
    git('commit', '-qm', 'packet');
    git('switch', '-q', 'main');
    git('merge', '--quiet', '--no-ff', 'packet/fixture', '-m', 'candidate');
    const candidate = git('rev-parse', 'HEAD');
    assert.equal(
      probe(windowGate, `m.docsOnly('${docsBase}', 'HEAD')`, repo),
      false,
    );
    // A docs-only merge isolates main health from the executable-range check.
    git('switch', '-q', '--detach', docsHead);
    writeFileSync(join(repo, 'README.md'), 'record update');
    git('add', 'README.md');
    git('commit', '-qm', 'packet record');
    const recordTip = git('rev-parse', 'HEAD');
    git('switch', '-q', '--detach', docsHead);
    git('merge', '--quiet', '--no-ff', recordTip, '-m', 'docs');
    const docs = git('rev-parse', 'HEAD');
    git('switch', '-q', '--detach', docsHead);
    git('switch', '-qc', 'packet/ordinary');
    writeFileSync(join(repo, 'ordinary.ts'), 'export const ordinary = 1;\n');
    git('add', 'ordinary.ts');
    git('commit', '-qm', 'ordinary packet');
    git('switch', '-q', '--detach', docsHead);
    git('merge', '--quiet', '--no-ff', 'packet/ordinary', '-m', 'ordinary');
    const ordinary = git('rev-parse', 'HEAD');
    assert.equal(
      probe(selector, `m.criticalDiff('${docsHead}', '${ordinary}')`, repo),
      false,
    );
    writeFileSync(join(dir, 'token'), '');
    writeFileSync(
      join(dir, 'gh'),
      `#!/bin/sh
case "$2" in
  *branch=main*) printf '{"workflow_runs":[{"id":8,"run_attempt":1,"head_sha":"base","status":"completed","conclusion":"%s","html_url":"main-fixture"}]}' "$MAIN_RESULT" ;;
  *head_sha="$FULL_FOR&"*) printf '{"workflow_runs":[{"id":7,"run_attempt":1,"event":"workflow_dispatch","head_sha":"%s","status":"completed","conclusion":"success","html_url":"full-fixture"}]}' "$FULL_FOR" ;;
  *head_sha=*) echo '{"workflow_runs":[]}' ;;
  */runs/8/attempts/1/jobs*) echo '{"jobs":[{"name":"Executed-file reachability (full base)","conclusion":"success"}]}' ;;
  */runs/7/attempts/1/jobs*) printf '{"jobs":[{"name":"Executed-file reachability (full %s)","conclusion":"success"}]}' "$FULL_FOR" ;;
  *) exit 2 ;;
esac
`,
      { mode: 0o755 },
    );
    for (const [main, sha, full, status, reason] of [
      // Red or cancelled main demands the exact full green instead of refusing outright.
      ['failure', docs, 'none', 1, /Missing green full CI.*\(main CI failure/u],
      [
        'cancelled',
        docs,
        'none',
        1,
        /Missing green full CI.*\(main CI cancelled/u,
      ],
      [
        'failure',
        docs,
        docs,
        0,
        /Full CI: full-fixture[\s\S]*Merge window open/u,
      ],
      ['failure', docs, candidate, 1, /Missing green full CI/u],
      ['success', docs, 'none', 0, /Merge window open/u],
      ['success', ordinary, 'none', 1, /Missing green full CI/u],
      // Critical needs the exact full whatever main says.
      [
        'success',
        candidate,
        'none',
        1,
        /Missing green full CI on exact integration commit/u,
      ],
      ['success', candidate, candidate, 0, /Merge window open/u],
    ] as const) {
      const check = spawnSync(
        process.execPath,
        [resolve(windowGate), 'fixture', sha],
        {
          cwd: repo,
          encoding: 'utf8',
          env: {
            ...process.env,
            MAIN_RESULT: main,
            FULL_FOR: full,
            MERGE_WINDOW_FILE: join(dir, 'token'),
            PATH: `${dir}:${process.env.PATH}`,
          },
        },
      );
      assert.equal(check.status, status, `${main} ${full}: ${check.stderr}`);
      assert.match(status ? check.stderr : check.stdout, reason);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a newly selected unit or compiler file outside the fixed argv is scheduled by name', () => {
  const paths = [
    'test/compiler/new.test.ts',
    'test/unit/new.test.ts',
    'test/architecture/new.test.ts',
    'test/unit/request-work-meter.test.ts',
    'test/unit/fab-project-discovery.test.ts',
    'test/unit/rental-customize-discovery.test.ts',
  ];
  const old = process.env.CI_FILES;
  try {
    process.env.CI_FILES = JSON.stringify(paths);
    assert.deepEqual(quickSelection().nodeFiles, paths.slice(0, 2));
  } finally {
    if (old === undefined) delete process.env.CI_FILES;
    else process.env.CI_FILES = old;
  }
});

test('the promotion waits through an initial 404 and forwards the exact child conclusion', () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  const shell = workflow.match(
    /- name: Follow the dispatched run\n[\s\S]*? {8}run: \|\n((?: {10}[^\n]*\n)+)/u,
  )?.[1];
  assert.ok(shell);
  const dir = mkdtempSync(join(tmpdir(), 'ci-3-promotion-'));
  const calls = join(dir, 'calls');
  try {
    writeFileSync(
      join(dir, 'gh'),
      `#!/bin/sh
[ "$1" = api ] && [ "$2" = repos/fixture/repo/actions/runs/42 ] || exit 2
echo read >> "$CALLS"
[ "$(wc -l < "$CALLS")" -gt 1 ] && [ "$CHILD" != invisible ] || exit 1
printf 'completed\\t%s\\n' "$CHILD"
`,
      { mode: 0o755 },
    );
    writeFileSync(join(dir, 'sleep'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    for (const [conclusion, exit, count] of [
      ['success', 0, 2],
      ['failure', 1, 2],
      ['invisible', 1, 12],
    ] as const) {
      writeFileSync(calls, '');
      const status: number | null = spawnSync(
        'bash',
        ['-e', '-o', 'pipefail', '-c', shell],
        {
          env: {
            ...process.env,
            PATH: `${dir}:${process.env.PATH}`,
            CALLS: calls,
            GH_REPO: 'fixture/repo',
            RUN_ID: '42',
            CHILD: conclusion,
          },
          timeout: 5000,
        },
      ).status;
      assert.equal(status, exit);
      assert.equal(
        readFileSync(calls, 'utf8').trim().split('\n').length,
        count,
      );
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a replaced quick run stops the young full run it started, and nothing else', async () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  const promote = workflow.match(/^ {2}promote:\n((?: {4}[^\n]*\n)+)/mu)?.[1];
  assert.ok(promote);
  // No right beyond the one it has: it cannot read the branch.
  assert.match(promote, /^ {4}permissions:\n {6}actions: write\n {4}steps:$/mu);
  const step = promote.split('- name: Give back the machines')[1];
  assert.ok(step);
  assert.match(
    step,
    /^ {8}if: cancelled\(\) && github\.event_name == 'pull_request' && steps\.dispatch\.outputs\.run_id != ''$/mu,
  );
  const shell = step.split(/^ {8}run: \|\n/mu)[1];
  assert.ok(shell);
  const { WAIT_FROM_MINUTES } = (await import(
    pathToFileURL(resolve('.github/scripts/pr-narrow-reuse.mjs')).href
  )) as { WAIT_FROM_MINUTES: number };
  assert.ok(shell.includes(`>= ${WAIT_FROM_MINUTES} * 60`));

  const [mine, newer] = ['a'.repeat(40), 'b'.repeat(40)];
  const run = (
    run_number: number,
    head_sha: string,
    from = 'fixture/repo',
  ) => ({
    run_number,
    head_sha,
    head_repository: { full_name: from },
  });
  const dir = mkdtempSync(join(tmpdir(), 'ci-gate-1-'));
  try {
    // Answers through the step's own --jq text, as gh does.
    writeFileSync(
      join(dir, 'gh'),
      `#!/bin/bash
echo "$*" | tr '\\n' ' ' >> "$DIR/calls"; echo >> "$DIR/calls"
case "$*" in
  *'/workflows/ci.yml/runs '*)
    [[ "$*" == *'event=pull_request'*'branch=packet/X'* ]] || exit 2
    jq -r "\${@: -1}" "$DIR/runs" ;;
  'api repos/fixture/repo/actions/runs/42 '*) jq -r "\${@: -1}" "$DIR/run" ;;
  'api -X POST repos/fixture/repo/actions/runs/42/cancel') ;;
  *) exit 2 ;;
esac
`,
      { mode: 0o755 },
    );
    writeFileSync(join(dir, 'sleep'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    const stops = (runs: object[], minutes: number) => {
      writeFileSync(join(dir, 'calls'), '');
      writeFileSync(join(dir, 'runs'), JSON.stringify({ workflow_runs: runs }));
      const created = new Date(Date.now() - minutes * 60_000)
        .toISOString()
        .replace(/\.\d+Z$/u, 'Z');
      writeFileSync(join(dir, 'run'), JSON.stringify({ created_at: created }));
      const result = spawnSync('bash', ['-e', '-o', 'pipefail', '-c', shell], {
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: `${dir}:${process.env.PATH}`,
          DIR: dir,
          GH_REPO: 'fixture/repo',
          GITHUB_RUN_NUMBER: '10',
          RUN_ID: '42',
          HEAD_REF: 'packet/X',
          HEAD_SHA: mine,
        },
        timeout: 5000,
      });
      assert.equal(result.status, 0, result.stderr);
      const posted = readFileSync(join(dir, 'calls'), 'utf8').includes('POST');
      if (posted) assert.ok(result.stdout.includes(`at ${newer} now`));
      return posted;
    };
    assert.equal(stops([run(11, newer), run(10, mine)], 7), true);
    assert.equal(stops([run(10, mine), run(11, newer)], 29), true);
    assert.equal(stops([run(11, newer), run(10, mine)], 31), false, 'older');
    assert.equal(stops([run(10, mine), run(9, newer)], 7), false, 'by hand');
    assert.equal(stops([run(11, mine), run(10, mine)], 7), false, 'same head');
    assert.equal(stops([], 7), false, 'an empty answer');
    assert.equal(
      stops([run(11, newer, 'fork/repo'), run(10, mine)], 7),
      false,
      'a branch of the same name in a fork',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a stopped run leaves a red gate, never a skipped one', async () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  const gate = workflow.slice(workflow.indexOf('\n  ci-gate:\n'));
  // GitHub counts a skipped required check as passed.
  assert.deepEqual(gate.match(/^ {4}if: .*$/gmu), ['    if: always()']);
  assert.doesNotMatch(gate, /continue-on-error|^ {6,8}(?:- )?if:/mu);
  const { passesGate } = (await import(
    pathToFileURL(resolve('.github/scripts/ci-gate.mjs')).href
  )) as {
    passesGate: (event: string, ref: string, jobs: object) => boolean;
  };
  for (const [promotion, rollUp] of [
    ['cancelled', 'skipped'],
    ['cancelled', 'cancelled'],
    ['skipped', 'cancelled'],
    ['skipped', 'skipped'],
  ])
    for (const promote of ['true', 'false'])
      assert.equal(
        passesGate('pull_request', 'refs/pull/7/merge', {
          select: { result: 'success', outputs: { tier: 'full', promote } },
          promote: { result: promotion },
          reachability: { result: rollUp },
        }),
        false,
      );
});

test('main pushes run in parallel per commit while packet refs cancel superseded runs', () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  const block = workflow.match(/^concurrency:\n((?: {2}[^\n]*\n)+)/mu)?.[1];
  assert.ok(block);
  const keys = Object.fromEntries(
    [...block.matchAll(/^ {2}([\w-]+): (.*)$/gmu)].map((m) => [m[1], m[2]]),
  );
  // Nothing may hold a main run behind another one.
  assert.deepEqual(Object.keys(keys).sort(), ['cancel-in-progress', 'group']);
  // Evaluate the GitHub expressions; absent inputs compare like ''.
  const evaluate = (
    text: string,
    ref: string,
    sha: string,
    inputs = {},
    event = 'push',
  ) =>
    String(text).replace(/\$\{\{(.*?)\}\}/gu, (_, expression: string) =>
      String(
        new Function(
          'github',
          'inputs',
          'format',
          'startsWith',
          `return (${expression
            .replaceAll(/(?<![=!])==(?!=)/gu, '===')
            .replaceAll('!=', '!==')
            .replaceAll('!===', '!==')});`,
        )(
          { workflow: 'CI', ref, sha, event_name: event },
          { tier: '', merge_sha: '', pr_number: '', ...inputs },
          (pattern: string, ...args: string[]) =>
            pattern.replace(
              /\{(\d)\}/gu,
              (_m, i: string) => args[Number(i)] ?? '',
            ),
          (value: string, prefix: string) => value.startsWith(prefix),
        ),
      ),
    );
  const policy = (ref: string, sha: string, inputs = {}) => ({
    group: evaluate(keys.group, ref, sha, inputs),
    cancel: evaluate(keys['cancel-in-progress'], ref, sha, inputs),
  });
  const main = 'refs/heads/main';
  const pr = 'refs/pull/7/merge';
  assert.deepEqual(policy(main, 'a'), {
    group: 'ci-CI-refs/heads/main-sha-a',
    cancel: 'false',
  });
  assert.notEqual(policy(main, 'a').group, policy(main, 'b').group);
  assert.equal(policy(pr, 'a').group, policy(pr, 'b').group);
  assert.equal(policy(pr, 'a').cancel, 'true');
  const packet = 'refs/heads/packet/X';
  assert.equal(
    policy(packet, 'a', { tier: 'full' }).group,
    policy(packet, 'b', { tier: 'full' }).group,
  );
  assert.notEqual(
    policy(packet, 'a', { tier: 'full' }).group,
    policy(packet, 'a', { tier: 'quick' }).group,
  );
  const queue = 'refs/heads/gh-readonly-queue/main/pr-42-a';
  assert.equal(evaluate(keys.group, queue, 'a', {}, 'merge_group'), queue);
  assert.equal(
    evaluate(keys['cancel-in-progress'], queue, 'a', {}, 'merge_group'),
    'true',
  );
  const title = workflow.match(/^run-name: (.+)$/mu)?.[1];
  assert.ok(title);
  assert.equal(
    evaluate(title, queue, 'a', { tier: 'quick' }, 'workflow_dispatch'),
    'CI full · a',
  );
  assert.equal(evaluate(title, pr, 'a', {}, 'merge_group'), 'CI full · a');
  // A promotion dispatched on main still cancels its own superseded promotion.
  const promoted = { merge_sha: 'm', pr_number: '7', tier: 'full' };
  assert.deepEqual(policy(main, 'a', promoted), {
    group: 'ci-CI-pr-7-auto',
    cancel: 'true',
  });
  assert.equal(policy(main, 'b', promoted).group, 'ci-CI-pr-7-auto');
});

test('the required CI gate always reports the conclusions of its four dependencies', () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  assert.match(
    workflow,
    /^ {2}merge_group:\n {4}types: \[checks_requested\]$/mu,
  );
  assert.match(
    workflow,
    /BASE_SHA: \$\{\{ github\.event\.merge_group\.base_sha \|\| github\.event\.pull_request\.base\.sha \}\}/u,
  );
  const gate = workflow.match(/^ {2}ci-gate:\n((?: {4}[^\n]*\n)+)/mu)?.[1];
  assert.ok(gate);
  assert.match(gate, /^ {4}name: CI gate$/mu);
  assert.match(
    gate,
    /^ {4}needs: \[select, promote, reachability, security\]$/mu,
  );
  assert.match(gate, /^ {4}if: always\(\)$/mu, 'CI gate must use always()');
  assert.match(gate, /CI_JOB_RESULTS: \$\{\{ toJSON\(needs\) \}\}/u);
  assert.match(gate, /^ {8}run: node \.github\/scripts\/ci-gate\.mjs$/mu);
});
