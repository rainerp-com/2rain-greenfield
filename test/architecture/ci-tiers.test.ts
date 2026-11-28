import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import test from 'node:test';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readdirSync,
  readFileSync,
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
        'test/postgres/billing-terms.test.ts',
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

test('a CI tier run URL names the AnserBeg or rainerp-com owner and no other (REPO-MOVE)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repo-move-'));
  const record = join(dir, 'docs/execution/packets/new.md');
  const script = resolve('scripts/check-record-ci-tier.mjs');
  const run = () =>
    spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
  const url = (owner: string, suffix = '') =>
    `https://github.com/${owner}/2rain-greenfield/actions/runs/123${suffix}`;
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
    // A pending marker plus a URL line is two declarations.
    writeFileSync(
      record,
      'CI tier: pending full\nCI tier: full https://github.com/AnserBeg/2rain-greenfield/actions/runs/1\n',
    );
    assert.equal(run('packet/CI-8').status, 1);
    // Anything but the exact marker is no declaration.
    writeFileSync(record, 'CI tier: pending soon\n');
    assert.equal(run('packet/CI-8').status, 1);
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
  const evaluate = (text: string, ref: string, sha: string, inputs = {}) =>
    String(text).replace(/\$\{\{(.*?)\}\}/gu, (_, expression: string) =>
      String(
        new Function(
          'github',
          'inputs',
          'format',
          `return (${expression
            .replaceAll(/(?<![=!])==(?!=)/gu, '===')
            .replaceAll('!=', '!==')
            .replaceAll('!===', '!==')});`,
        )(
          { workflow: 'CI', ref, sha },
          { tier: '', merge_sha: '', pr_number: '', ...inputs },
          (pattern: string, ...args: string[]) =>
            pattern.replace(
              /\{(\d)\}/gu,
              (_m, i: string) => args[Number(i)] ?? '',
            ),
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
  // A promotion dispatched on main still cancels its own superseded promotion.
  const promoted = { merge_sha: 'm', pr_number: '7', tier: 'full' };
  assert.deepEqual(policy(main, 'a', promoted), {
    group: 'ci-CI-pr-7-auto',
    cancel: 'true',
  });
  assert.equal(policy(main, 'b', promoted).group, 'ci-CI-pr-7-auto');
});

test('CI-10: only a docs-only pull request takes the docs fast path', () => {
  const plan = { tier: 'quick' };
  const docs = [
    { status: 'M', path: 'docs/greenfield-north-star-erp-platform-plan.md' },
    { status: 'A', path: 'docs/execution/packets/X-1.md' },
    { status: 'M', path: 'README.md' },
  ];
  const fast = (changes: unknown, extra = {}) =>
    probe(
      selector,
      `m.docsFastPath(${JSON.stringify({ mainPush: false, forced: false, plan, changes, ...extra })})`,
    );
  assert.equal(fast(docs), true);
  // Main pushes stay the safety net: every fixed suite runs over docs there.
  assert.equal(
    fast(docs, { mainPush: true }),
    false,
    'a main push never takes the docs fast path',
  );
  assert.equal(fast(docs, { forced: true }), false);
  assert.equal(fast(docs, { plan: { tier: 'full' } }), false);
  assert.equal(fast([]), false);
  for (const change of [
    { status: 'M', path: 'docs/operations/publish-path-breadth-envelope.json' },
    { status: 'M', path: 'test/unit/observability.test.ts' },
    { status: 'M', path: 'AGENTS.md' },
    { status: 'M', path: '.agents/skills/ux-grammar/SKILL.md' },
    { status: 'D', path: 'docs/execution/ledger.md' },
  ])
    assert.equal(fast([...docs, change]), false, change.path);
});

test('CI-10: every unit or compiler reader of a Markdown document is in documentReaders', () => {
  const readers = probe(selector, 'm.documentReaders') as [string, string[]][];
  const literal =
    /['"`]((?:docs\/(?:[\w.-]+\/)*[\w.-]+|README|learnings)\.md)['"`]/gu;
  const unlisted: string[] = [];
  for (const root of ['test/unit', 'test/compiler'])
    for (const name of readdirSync(root, { recursive: true }) as string[]) {
      const file = `${root}/${name}`;
      if (!file.endsWith('.ts')) continue;
      for (const [, document = ''] of readFileSync(file, 'utf8').matchAll(
        literal,
      ))
        if (
          !readers.some(
            ([prefix, tests]) =>
              document.startsWith(prefix) && tests.includes(file),
          )
        )
          unlisted.push(`${file} reads ${document}`);
      // A directory, a computed path or a path built with join() is a reader
      // too; only a named non-Markdown file is exempt.
      for (const [, fragment = ''] of readFileSync(file, 'utf8').matchAll(
        /['"`](docs(?:\/[^'"`\n]*)?)['"`]/gu,
      ))
        if (
          !/\.(?!md$)\w+$/u.test(fragment) &&
          !fragment.endsWith('.md') &&
          !readers.some(([, tests]) => tests.includes(file))
        )
          unlisted.push(`${file} reads ${fragment}`);
    }
  assert.deepEqual(unlisted, []);
});

test('CI-10: a docs-only quick run keeps architecture whole and runs the document readers by name', () => {
  assert.deepEqual(
    probe(
      selector,
      "m.selectPaths([{status:'M',path:'docs/greenfield-north-star-erp-platform-plan.md'}])",
    ),
    { tier: 'quick', files: ['test/unit/observability.test.ts'] },
  );
  const old = { files: process.env.CI_FILES, docs: process.env.CI_DOCS };
  try {
    process.env.CI_FILES = JSON.stringify(['test/unit/observability.test.ts']);
    process.env.CI_DOCS = 'true';
    const docsRun = quickSelection();
    assert.deepEqual(
      docsRun.producers.map((producer) => producer.id),
      ['architecture', 'quick-node'],
      'a docs-only run keeps architecture as its only fixed suite',
    );
    assert.deepEqual(docsRun.nodeFiles, ['test/unit/observability.test.ts']);
    process.env.CI_DOCS = 'false';
    assert.deepEqual(
      quickSelection().producers.map((producer) => producer.id),
      ['unit', 'compiler', 'architecture'],
    );
  } finally {
    if (old.files === undefined) delete process.env.CI_FILES;
    else process.env.CI_FILES = old.files;
    if (old.docs === undefined) delete process.env.CI_DOCS;
    else process.env.CI_DOCS = old.docs;
  }
});

test('CI-10: the docs flag skips only the steps a Markdown change cannot affect', () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  const quality = workflow.match(
    /^ {2}quality:\n([\s\S]*?)^ {2}performance:/mu,
  )?.[1];
  assert.ok(quality);
  const steps = new Map(
    [...quality.matchAll(/^ {6}- name: (.+)\n((?: {8}.*\n)*)/gmu)].map((m) => [
      m[1],
      m[2],
    ]),
  );
  const gate = "if: needs.select.outputs.docs != 'true'";
  for (const name of [
    'Lint',
    'Typecheck',
    'Build',
    'Check mutation manifests still name live production text',
    'Prove the expected-red gate can fail',
    'Run unit tests',
    'Run compiler tests',
    'Check compiled demo release freshness',
    'Check compiled application release freshness',
    'Retain compiled scaffold',
  ])
    assert.ok(steps.get(name)?.includes(gate), name);
  // What a docs change can break still runs on the fast path.
  for (const name of [
    'Check packet CI tier declarations',
    'Check formatting',
    'Run architecture and hygiene tests',
    'Run the selected node tests',
    'Check patch whitespace and repository cleanliness',
  ]) {
    assert.ok(steps.has(name), name);
    assert.doesNotMatch(
      steps.get(name) ?? '',
      /^ {8}if: .*outputs\.docs/mu,
      name,
    );
  }
  assert.deepEqual(
    [...steps]
      .filter(([, body]) => /^ {8}if: .*outputs\.docs/mu.test(body ?? ''))
      .map(([name]) => name)
      .sort(),
    [
      'Build',
      'Check compiled application release freshness',
      'Check compiled demo release freshness',
      'Check mutation manifests still name live production text',
      'Check the record layer',
      'Lint',
      'Prove the expected-red gate can fail',
      'Retain compiled scaffold',
      'Run compiler tests',
      'Run unit tests',
      'Typecheck',
    ],
    'only the listed steps carry a docs condition',
  );
  assert.match(
    steps.get('Run the selected node tests') ?? '',
    /CI_DOCS: \$\{\{ needs\.select\.outputs\.docs \}\}/u,
  );
  assert.match(
    steps.get('Check the record layer') ?? '',
    /if: needs\.select\.outputs\.docs == 'true'\n {8}run: bash scripts\/check-records\.sh/u,
  );
  const security = workflow.match(
    /^ {2}security:\n([\s\S]*?)^ {2}observability:/mu,
  )?.[1];
  assert.ok(security);
  assert.match(
    security,
    /history: \$\{\{ fromJSON\(needs\.select\.outputs\.docs == 'true' && '\["range"\]' \|\| '\["ancestry","remainder"\]'\) \}\}/u,
  );
  assert.match(
    security,
    /SECURITY_RANGE_BASE: \$\{\{ needs\.select\.outputs\.base \}\}/u,
  );
});
