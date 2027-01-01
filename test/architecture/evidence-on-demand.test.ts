import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';

/**
 * `.github/workflows/evidence.yml` runs two heavy local steps on GitHub's
 * runners when a pull request carries a label: the expected-red controls
 * (`run-controls`) and the fresh-tenant full-replay schema snapshot
 * (`regen-snapshot`). The workflow is pinned here the way
 * repository-hygiene pins ci.yml, and its selection and outcome script runs
 * against a scratch repository.
 *
 * WHAT THIS CANNOT PROVE. That GitHub honours the gates, or that a control job
 * reproduces a red: that is observed only on a real run, which the packet
 * record cites by URL.
 */
const workflowPath = '.github/workflows/evidence.yml';
const script = resolve('scripts/expected-red-on-demand.mjs');

/** Lines that use a dispatch input: `inputs.x` or the bracket form `inputs['x']`. */
function inputUseLines(workflow: string): string[] {
  return workflow
    .split('\n')
    .filter((line) => /\binputs\s*(?:\.|\[)/u.test(line));
}

test('the input pin sees the bracket form and a run line', () => {
  const clean = '          ref: ${{ inputs.ref }}\n';
  assert.equal(inputUseLines(clean).length, 1);
  assert.equal(
    inputUseLines(`${clean}        run: echo "\${{ inputs['controls'] }}"\n`)
      .length,
    2,
  );
  assert.equal(
    inputUseLines(`${clean}        run: echo "\${{ inputs [ 'controls' ] }}"\n`)
      .length,
    2,
  );
});

test('the evidence workflow is label-gated, read-only and pinned', () => {
  const workflow = readFileSync(workflowPath, 'utf8');

  assert.match(
    workflow,
    /^on:\n {2}pull_request:\n {4}types: \[labeled, synchronize, opened, reopened\]\n {2}workflow_dispatch:\n {4}inputs:\n {6}ref:\n(?: {8}.+\n)+? {6}controls:\n(?: {8}.+\n)+(?: {6}files:\n(?: {8}.+\n)+)?(?: {6}day:\n(?: {8}.+\n)+)?(?: {6}program:\n(?: {8}.+\n)+)? {6}mode:\n(?: {8}.+\n)+\n/mu,
    'a labelled pull request or a dispatch with a ref, a controls filter and a mode',
  );
  assert.match(
    workflow,
    /^ {6}ref:\n(?: {8}.+\n)*? {8}required: true\n/mu,
    'a dispatch must name the ref it tests',
  );
  assert.doesNotMatch(
    workflow,
    /^ {2}(?:push|pull_request_target|schedule|workflow_run):/mu,
    'only a labelled pull request or a dispatch may start it',
  );
  // A dispatch is its own group, so lanes never cancel one another's runs.
  assert.match(
    workflow,
    /^ {2}group: evidence-\$\{\{ github\.event_name == 'workflow_dispatch' && format\('dispatch-\{0\}', github\.run_id\) \|\| /mu,
  );
  assert.match(workflow, /^permissions:\n {2}contents: read$/mu);
  assert.equal(
    workflow.match(/^\s*permissions:/gmu)?.length,
    1,
    'no job may widen the token',
  );
  assert.doesNotMatch(workflow, /:\s*write\b/u);

  const uses = [
    ...workflow.matchAll(/^\s*(?:-\s+)?uses:\s*([^@\s]+)@(\S+)/gmu),
  ];
  assert.ok(uses.length > 0, 'the workflow declares no action');
  for (const [, action, ref] of uses) {
    assert.match(
      ref ?? '',
      /^[0-9a-f]{40}$/u,
      `${action} must use a commit SHA`,
    );
  }
  // The pull request's head (never the merge commit GitHub synthesizes) or the
  // dispatch's ref, resolved once to a SHA: the evidence names a SHA its author
  // can cite, and every control job checks out that same SHA.
  const checkouts = [
    ...workflow.matchAll(
      /uses: actions\/checkout@[0-9a-f]{40} # v4\n {8}with:\n {10}ref: (.+)\n/gu,
    ),
  ].map((match) => match[1]);
  const requested =
    "${{ github.event_name == 'workflow_dispatch' && github.sha || github.event.pull_request.head.sha }}";
  const dispatched = '${{ github.sha }}';
  assert.deepEqual(checkouts, [
    requested,
    requested,
    requested,
    requested,
    requested,
    requested,
    '${{ github.event.pull_request.head.sha }}',
    dispatched,
    dispatched,
    dispatched,
    dispatched,
    dispatched,
    dispatched,
  ]);
  assert.equal(
    checkouts.length,
    workflow.match(/uses: actions\/checkout@/gu)?.length,
  );

  assert.deepEqual(jobNames(workflow), [
    'select-controls',
    'control',
    'control-b',
    'control-c',
    'control-d',
    'controls-complete',
    'regen-snapshot',
    'snapshot-dispatch',
    'select-files',
    'program',
    'files',
    'select-join',
    'join',
  ]);
  // Beside named files the program is built and its types are checked.
  const program = workflowJob(workflow, 'program');
  for (const part of [
    '    needs: select-files\n    if: inputs.program\n',
    '        run: corepack pnpm build\n',
    '        if: success() || failure()\n',
    '        run: corepack pnpm typecheck\n',
  ])
    assert.ok(program.includes(part), part);
  const select = workflowJob(workflow, 'select-controls');
  const control = workflowJob(workflow, 'control');
  const snapshot = workflowJob(workflow, 'regen-snapshot');
  const snapshotDispatch = workflowJob(workflow, 'snapshot-dispatch');

  assert.ok(
    select.includes(
      labelGate('run-controls').replace(
        '    if: >-\n',
        "    if: >-\n      (github.event_name == 'workflow_dispatch' && inputs.mode == 'controls') ||\n",
      ),
    ),
  );
  assert.ok(select.includes('head_sha: ${{ steps.resolve.outputs.head_sha }}'));
  assert.ok(select.includes('run: echo "head_sha=$(git rev-parse HEAD)"'));
  // The dispatch's controls input reaches the script through env only.
  assert.ok(
    select.includes(
      `PR_BODY: "\${{ github.event_name == 'workflow_dispatch' && (inputs.controls != '' && format('controls: {0}', inputs.controls) || '') || github.event.pull_request.body }}"`,
    ),
  );
  assert.ok(
    select.includes(
      "BASE_SHA: ${{ github.event.pull_request.base.sha || 'origin/main' }}",
    ),
  );
  // Inputs can select a mode or reach fixed code through an environment
  // variable. A requested ref is only an assertion about the event commit.
  assert.deepEqual(
    inputUseLines(workflow).map((line) => line.trim().split(':')[0]),
    [
      "(github.event_name == 'workflow_dispatch' && inputs.mode == 'controls') ||",
      'REQUESTED_REF',
      'PR_BODY',
      'if',
      'REQUESTED_REF',
      'if',
      'REQUESTED_REF',
      'FILES',
      'DAY',
      'if',
      'DAY',
      'if',
      'REQUESTED_REF',
    ],
  );
  // Artifacts and citations name the commit read back from Git.
  assert.ok(select.includes('HEAD_SHA: ${{ steps.resolve.outputs.head_sha }}'));
  assert.ok(
    control.includes('HEAD_SHA: ${{ needs.select-controls.outputs.head_sha }}'),
  );
  assert.deepEqual(
    workflow
      .split('\n')
      .filter((line) => line.includes('github.sha'))
      .map((line) => line.trim()),
    checkouts
      .filter((ref) => ref?.includes('github.sha'))
      .map((ref) => 'ref: ' + ref),
  );
  assert.match(
    select,
    /ref: \$\{\{ github\.event_name == 'workflow_dispatch' && github\.sha \|\| github\.event\.pull_request\.head\.sha \}\}\n {10}fetch-depth: 0\n/u,
    'the merge base needs the whole history',
  );

  assert.ok(
    select.includes('node scripts/expected-red-on-demand.mjs select \\'),
  );

  // CI-8: tests read git history, and a control that reads it from a one-commit
  // checkout fails as "the mutated run executed no test". Every control checks
  // out the whole history, whatever its name.
  assert.match(
    control,
    /uses: actions\/checkout@[0-9a-f]{40} # v4\n {8}with:\n {10}ref: \$\{\{ github\.event_name == 'workflow_dispatch' && github\.sha \|\| github\.event\.pull_request\.head\.sha \}\}\n {10}fetch-depth: 0\n/u,
    'the control checkout must use fetch-depth: 0 for every control',
  );
  assert.doesNotMatch(control, /fetch-depth: \$\{\{/u);

  assert.match(control, /^ {4}needs: select-controls$/mu);
  assert.match(
    control,
    /^ {4}if: needs\.select-controls\.outputs\.names_a != '\[\]'$/mu,
  );
  assert.match(control, /^ {4}timeout-minutes: 45$/mu);
  assert.match(control, /^ {6}fail-fast: false$/mu);
  assert.match(control, /^ {6}max-parallel: 4$/mu);
  assert.match(
    control,
    /^ {8}control: \$\{\{ fromJSON\(needs\.select-controls\.outputs\.names_a\) \}\}$/mu,
  );
  assert.ok(control.includes('bash scripts/ci-install.sh'));
  assert.ok(
    control.includes('bash scripts/check-expected-red.sh --run "$CONTROL"'),
  );
  assert.ok(
    control.includes('node scripts/expected-red-on-demand.mjs outcome \\'),
  );
  assert.match(control, /^ {8}if: success\(\) \|\| failure\(\)$/mu);

  assert.ok(snapshot.includes(labelGate('regen-snapshot')));
  assert.match(snapshot, /^ {4}timeout-minutes: 30$/mu);
  assert.ok(
    snapshot.includes(
      'run: node --import tsx test/helpers/generate-fresh-tenant-full-replay-schema.ts',
    ),
  );
  assert.ok(
    snapshot.includes(
      'name: full-replay-schema-snapshot-${{ github.event.pull_request.head.sha }}',
    ),
  );
  assert.ok(
    snapshot.includes(
      'path: test/postgres/fresh-tenant-full-replay-schema.snapshot.json',
    ),
  );

  // CI-9: a dispatch in snapshots mode regenerates both snapshots for the ref,
  // reports each against the committed file, uploads them and never writes.
  assert.match(
    snapshotDispatch,
    /^ {4}if: github\.event_name == 'workflow_dispatch' && inputs\.mode == 'snapshots'$/mu,
    'the snapshot job runs only for a dispatch in snapshots mode',
  );
  assert.match(snapshotDispatch, /^ {4}timeout-minutes: 30$/mu);
  assert.match(
    snapshotDispatch,
    /ref: \$\{\{ github\.sha \}\}\n {10}fetch-depth: 0\n/u,
  );
  assert.ok(
    snapshotDispatch.includes(
      'run: node --import tsx test/helpers/regenerate-schema-snapshot.ts',
    ),
    'the schema snapshot is regenerated with its documented command',
  );
  assert.ok(
    snapshotDispatch.includes(
      'run: node --import tsx test/helpers/generate-fresh-tenant-full-replay-schema.ts',
    ),
    'the replay snapshot is regenerated with its documented command',
  );
  assert.ok(
    snapshotDispatch.includes(
      'name: schema-snapshots-${{ steps.resolve.outputs.head_sha }}',
    ),
  );
  assert.ok(
    snapshotDispatch.includes(
      '            db/schema.snapshot.json\n            test/postgres/fresh-tenant-full-replay-schema.snapshot.json\n',
    ),
    'both regenerated files are uploaded',
  );
  assert.ok(snapshotDispatch.includes('IDENTICAL to the file committed at'));
  assert.ok(snapshotDispatch.includes('DIFFERS from the file committed at'));
  assert.doesNotMatch(
    snapshotDispatch,
    /\bgit\s+(?:push|commit|add|tag|config)\b|\bgh\s+(?:pr|api|release)\b/u,
    'the snapshot job must never push, commit or publish',
  );
});

test('mode=join runs the fixed suites in parallel on one resolved commit', () => {
  const workflow = readFileSync(workflowPath, 'utf8');
  const select = workflowJob(workflow, 'select-join');
  const suites = workflowJob(workflow, 'join');
  assert.ok(
    workflow.includes(
      'options: [controls, snapshots, files, join]\n        default: controls',
    ),
  );
  assert.ok(
    select.includes(
      "    if: github.event_name == 'workflow_dispatch' && inputs.mode == 'join'\n",
    ),
  );
  assert.ok(select.includes('head_sha: ${{ steps.resolve.outputs.head_sha }}'));
  assert.ok(
    select.includes(
      'run: echo "head_sha=$(git rev-parse HEAD)" >> "$GITHUB_OUTPUT"',
    ),
  );
  assert.ok(suites.includes('    needs: select-join\n'));
  assert.doesNotMatch(suites, /^ {4}if:/mu);
  assert.ok(
    suites.includes('ref: ${{ github.sha }}\n          fetch-depth: 0'),
  );
  for (const job of [select, suites])
    assert.ok(job.includes('persist-credentials: false'));
  assert.deepEqual(inputUseLines(suites), []);

  const fixed = [
    ...Array.from({ length: 11 }, (_, i) => `test:unit:core:${String(i + 1)}`),
    'test:unit:compile-perf',
    'test:unit:upgrade',
    'test:unit:walkthroughs',
    'test:architecture',
    'test:architecture:long',
    'test:compiler',
    'test:integration',
    'test:agent',
    'test:contracts',
    'preflight',
  ];
  const scripts = (
    JSON.parse(readFileSync('package.json', 'utf8')) as {
      scripts: Record<string, string>;
    }
  ).scripts;
  for (const name of fixed) assert.ok(Object.hasOwn(scripts, name), name);
  assert.deepEqual(
    suites
      .slice(suites.indexOf('    strategy:'), suites.indexOf('    steps:'))
      .trimEnd()
      .split('\n'),
    [
      '    strategy:',
      '      fail-fast: false',
      '      matrix:',
      '        suite:',
      ...fixed.map((name) => `          - ${name}`),
    ],
    'only the fixed suite names can reach pnpm',
  );
  for (const required of [
    'node-version-file: .node-version',
    'run: corepack enable',
    'run: bash scripts/ci-install.sh',
    "if: ${{ !startsWith(matrix.suite, 'test:architecture') && matrix.suite != 'preflight' }}\n        run: corepack pnpm build",
    "if: matrix.suite != 'preflight'\n        run: node --import tsx test/helpers/begin-reachability-run.ts",
    "if: matrix.suite == 'test:integration'",
    'sudo apparmor_parser -r /etc/apparmor.d/erp-code-room',
    'sudo apt-get install -y --no-install-recommends tesseract-ocr=',
    'SUITE: ${{ matrix.suite }}\n        run: corepack pnpm "$SUITE"',
    "if: matrix.suite == 'preflight'",
    "PREFLIGHT_CONCURRENCY: '1'",
    'run: corepack pnpm preflight',
    'git diff --exit-code',
    'test -z "$(git status --porcelain --untracked-files=all)"',
  ])
    assert.ok(suites.includes(required), required);
});

test('a dispatch refuses a different commit before checkout in every mode', () => {
  const workflow = readFileSync(workflowPath, 'utf8');
  for (const name of [
    'select-controls',
    'select-files',
    'snapshot-dispatch',
    'select-join',
  ]) {
    const job = workflowJob(workflow, name);
    const checkout = job.indexOf('uses: actions/checkout@');
    const verify = job.indexOf('- name: Verify the selected commit');
    assert.ok(verify >= 0 && verify < checkout, name);
    const step = job.slice(verify, checkout);
    assert.ok(step.includes('REQUESTED_REF: ${{ inputs.ref }}'));
    if (name === 'select-controls')
      assert.ok(step.includes("if: github.event_name == 'workflow_dispatch'"));
    else assert.doesNotMatch(step, /^ +if:/mu);
    const script = /^ {8}run: \|\n((?: {10}.*\n?|\n)+)/mu.exec(step)?.[1];
    assert.ok(script, name);
    const sha = 'a'.repeat(40);
    const status = (request: string, ref = 'heads/packet/Approved') =>
      spawnSync('bash', ['-c', script], {
        encoding: 'utf8',
        env: {
          GITHUB_SHA: sha,
          GITHUB_REF: 'refs/' + ref,
          GITHUB_REF_NAME: ref.slice(ref.indexOf('/') + 1),
          REQUESTED_REF: request,
        },
      }).status;
    for (const request of [
      sha,
      'refs/heads/packet/Approved',
      'packet/Approved',
    ])
      assert.equal(status(request), 0, name);
    assert.equal(status('v1', 'tags/v1'), 0, name);
    for (const request of [
      'main',
      sha.slice(0, 8),
      'packet/approved',
      'packet/*',
      'refs/tags/packet/Approved',
      '',
      'a\nb',
      'b'.repeat(40),
    ])
      assert.equal(status(request), 1, name + ' accepted a different ref');
    assert.equal(status('b'.repeat(40), 'heads/' + 'b'.repeat(40)), 1, name);
  }
});

test('mode=files takes 20 named files, and refuses a 21st, an unknown or an escaping path', () => {
  const step = workflowJob(readFileSync(workflowPath, 'utf8'), 'select-files');
  const block = /^ {8}run: \|\n((?: {10}.*\n?|\n)+)/mu.exec(
    step.slice(step.indexOf('- name: Refuse unrecognized')),
  )?.[1];
  assert.ok(block, 'the validation step has no run block');
  const sandbox = createSandbox();
  try {
    const names = Array.from(
      { length: 21 },
      (_, index) => `test/postgres/f${String(index + 1)}.test.ts`,
    );
    const head = sandbox.commit(
      'head',
      Object.fromEntries(names.map((name) => [name, 'export {};\n'])),
    );
    const validate = (files: readonly string[], day = '') => {
      const output = join(sandbox.root, 'github-output');
      rmSync(output, { force: true });
      const result = spawnSync('bash', ['-c', block], {
        cwd: sandbox.root,
        encoding: 'utf8',
        env: {
          ...process.env,
          FILES: files.join(' '),
          DAY: day,
          GITHUB_OUTPUT: output,
        },
      });
      return { ...result, output };
    };
    const accepted = validate(names.slice(0, 20));
    assert.equal(accepted.status, 0, accepted.stdout + accepted.stderr);
    assert.equal(
      readFileSync(accepted.output, 'utf8'),
      `head_sha=${head}\nfiles=${JSON.stringify(names.slice(0, 20))}\n`,
    );
    for (const [files, refusal] of [
      [names, /at most 20 files; got 21/u],
      [[], /needs space-separated test paths/u],
      [['test/../secret.ts'], /Refused/u],
      [['test/postgres/absent.test.ts'], /no such file/u],
      [['scripts/x.ts'], /Refused/u],
    ] as const) {
      const refused = validate(files);
      assert.equal(refused.status, 1, files.join(' '));
      assert.match(refused.stdout, refusal);
    }
    // NEW-YEAR-1: the day of the runner's clock is one moment and nothing else.
    assert.equal(validate(names.slice(0, 1), '2027-01-02T12:00Z').status, 0);
    for (const day of ['tomorrow', '2027-01-02', '2027-01-02T12:00Z; id']) {
      const refused = validate(names.slice(0, 1), day);
      assert.equal(refused.status, 1, day);
      assert.match(refused.stdout, /Refused the day/u);
    }
  } finally {
    sandbox.remove();
  }
});

test('controls are the entries the head adds or changes since the merge base', () => {
  const sandbox = createSandbox();
  try {
    const entry = (name: string, replacement = 'b') => ({
      name,
      original: 'a',
      replacement,
    });
    const fork = sandbox.commit('fork point', {
      'test/evidence/alpha.expected-red.json': manifest([
        entry('kept'),
        entry('edited'),
        entry('removed'),
        entry('rekeyed'),
      ]),
      'test/evidence/beta.expected-red.json': manifest([entry('moved')]),
    });

    // The base moves on after the fork. Diffing the head against the base TIP
    // would read `kept` as changed by this pull request; it is not.
    sandbox.git('checkout', '-q', '-b', 'base-branch');
    const base = sandbox.commit('base moves on', {
      'test/evidence/alpha.expected-red.json': manifest([
        entry('kept', 'z'),
        entry('edited'),
        entry('removed'),
        entry('rekeyed'),
      ]),
      'test/evidence/beta.expected-red.json': manifest([
        entry('moved'),
        entry('base-only'),
      ]),
    });

    sandbox.git('checkout', '-q', '-b', 'head-branch', fork);
    const head = sandbox.commit('head', {
      'test/evidence/alpha.expected-red.json': manifest([
        entry('kept'),
        entry('edited', 'c'),
        { replacement: 'b', original: 'a', name: 'rekeyed' },
        entry('added'),
      ]),
      'test/evidence/beta.expected-red.json': null,
      'test/evidence/gamma.expected-red.json': manifest([entry('moved')]),
      // Neither is a manifest the runner discovers.
      'test/evidence/nested/deep.expected-red.json': manifest([
        entry('nested'),
      ]),
      'test/evidence/notes.json': manifest([entry('not-a-manifest')]),
    });

    const output = join(sandbox.root, 'github-output');
    const summary = join(sandbox.root, 'step-summary');
    const result = runScript(
      [
        'select',
        '--base',
        base,
        '--head',
        head,
        '--output',
        output,
        '--summary',
        summary,
      ],
      { cwd: sandbox.root },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      source: 'diff',
      head,
      mergeBase: fork,
      names: ['edited', 'added'],
      added: ['added'],
      changed: ['edited'],
      count: 2,
    });
    assert.equal(
      readFileSync(output, 'utf8'),
      'names=["edited","added"]\nnames_a=["edited"]\nnames_b=["added"]\nnames_c=[]\nnames_d=[]\ncount=2\n',
    );
    const written = readFileSync(summary, 'utf8');
    assert.ok(written.includes('- `edited` (changed)'), written);
    assert.ok(written.includes('- `added` (added)'), written);

    // Nothing added or changed selects nothing, says so, and warns on GitHub.
    const empty = join(sandbox.root, 'empty-output');
    const none = runScript(
      ['select', '--base', head, '--head', head, '--output', empty],
      { cwd: sandbox.root, githubActions: true },
    );
    assert.equal(none.status, 0, none.stderr);
    assert.equal(
      readFileSync(empty, 'utf8'),
      'names=[]\nnames_a=[]\nnames_b=[]\nnames_c=[]\nnames_d=[]\ncount=0\n',
    );
    assert.match(
      none.stdout,
      /^::warning title=expected-red selection::run-controls selected no control/mu,
    );
  } finally {
    sandbox.remove();
  }
});

test('the select summary and the empty-selection notice name a dispatch as well as the body', () => {
  const source = readFileSync(script, 'utf8');
  for (const sentence of [
    "Named by the \\`controls:\\` line of the pull request body (or the dispatch's controls input), at",
    'or dispatch again with `-f controls="<name> <name>"`',
    "in the pull request body or the dispatch\\'s controls input.",
    'the controls text (pull request body or dispatch input) has',
  ]) {
    assert.ok(source.includes(sentence), sentence);
  }
  // The summary a dispatch sees, run for real on a scratch repository.
  const sandbox = createSandbox();
  try {
    const head = sandbox.commit('head', {
      'test/evidence/alpha.expected-red.json': manifest([
        { name: 'kept', original: 'a', replacement: 'b' },
      ]),
    });
    const summary = join(sandbox.root, 'dispatch-summary');
    const named = runScript(['select', '--head', head, '--summary', summary], {
      body: 'controls: kept',
      cwd: sandbox.root,
    });
    assert.equal(named.status, 0, named.stderr);
    assert.match(
      readFileSync(summary, 'utf8'),
      /Named by the `controls:` line of the pull request body \(or the dispatch's controls input\)/u,
    );
  } finally {
    sandbox.remove();
  }
});

test('a controls: line in the body runs exactly the entries it names', () => {
  const sandbox = createSandbox();
  try {
    const head = sandbox.commit('head', {
      'test/evidence/alpha.expected-red.json': manifest([
        { name: 'kept', original: 'a', replacement: 'b' },
        { name: 'other', original: 'a', replacement: 'b' },
      ]),
    });
    const select = (body: string) =>
      runScript(['select', '--head', head], { body, cwd: sandbox.root });

    // A body edited in GitHub's web editor arrives with CRLF line endings.
    const named = select(
      'Why this pull request exists.\r\ncontrols: `other`, kept other\r\nMore prose.\r\n',
    );
    assert.equal(named.status, 0, named.stderr);
    assert.deepEqual(JSON.parse(named.stdout), {
      source: 'override',
      head,
      mergeBase: null,
      names: ['other', 'kept'],
      added: [],
      changed: [],
      count: 2,
    });

    for (const [body, refusal] of [
      [
        'controls: kept missing',
        /names missing, which no test\/evidence manifest declares/u,
      ],
      ['controls: kept\ncontrols: other', /has 2 "controls:" lines/u],
      ['controls:   ', /names no control/u],
      ['controls: Kept!', /holds "Kept!", which is not an entry name/u],
    ] as const) {
      const refused = select(body);
      assert.equal(refused.status, 2, body);
      assert.match(refused.stderr, refusal);
      assert.equal(refused.stdout, '', 'a refused selection selects nothing');
    }
    // Prose that merely mentions controls is not an override.
    const prose = runScript(['select', '--base', head, '--head', head], {
      body: 'Controls: three new reds.\nThe controls: are listed below.',
      cwd: sandbox.root,
    });
    assert.equal(prose.status, 0, prose.stderr);
    assert.equal(JSON.parse(prose.stdout).source, 'diff');
  } finally {
    sandbox.remove();
  }
});

test('a control counts only when the log shows its red and its restored green', () => {
  const sandbox = createSandbox();
  try {
    const logPath = join(sandbox.root, 'control.log');
    const summary = join(sandbox.root, 'step-summary');
    const outcome = (status: string, log: string | undefined) => {
      if (log === undefined) rmSync(logPath, { force: true });
      else writeFileSync(logPath, log);
      return runScript(
        [
          'outcome',
          '--name',
          'edited',
          '--status',
          status,
          '--log',
          logPath,
          '--sha',
          '0123456789abcdef0123456789abcdef01234567',
          '--summary',
          summary,
        ],
        { githubActions: true },
      );
    };
    const reproduced = [
      'EXPECTED_RED_RESTORED edited 3 passing',
      'MUTATION_RED edited 1 killed',
      'expected-red: OK (1 expected red(s) reproduced and restored)',
      '',
    ].join('\n');

    const passed = outcome('0', reproduced);
    assert.equal(passed.status, 0, passed.stderr);
    const line =
      '`edited` at 0123456789ab: killed with the declared reason (1 declared kill(s) failed as declared) and restored green (3 passing).';
    assert.equal(
      passed.stdout,
      `${line}\n::notice title=expected-red edited::${line}\n`,
    );
    assert.equal(readFileSync(summary, 'utf8'), `${line}\n`);

    // CODE-SCAN-CLEAN-1: markers are read line by line as text, so a log
    // written with CRLF line ends counts the same.
    const crlf = outcome('0', reproduced.replaceAll('\n', '\r\n'));
    assert.equal(crlf.status, 0, crlf.stderr);
    assert.equal(
      crlf.stdout,
      `${line}\n::notice title=expected-red edited::${line}\n`,
    );

    const refusals = [
      // An exit code is not evidence.
      [
        '0',
        reproduced.replace('MUTATION_RED edited', 'MUTATION_RED other'),
        /exited 0 without printing/u,
      ],
      [
        '0',
        reproduced.replace(/^EXPECTED_RED_RESTORED.*\n/mu, ''),
        /exited 0 without printing/u,
      ],
      [
        '0',
        reproduced.replace(/^expected-red: OK.*\n/mu, ''),
        /exited 0 without printing/u,
      ],
      ['0', '', /exited 0 without printing/u],
      // A marker must be the whole line, with a count of digits only.
      [
        '0',
        reproduced.replace('edited 1 killed', 'edited 1x killed'),
        /exited 0 without printing/u,
      ],
      [
        '0',
        reproduced.replace('MUTATION_RED edited', 'not MUTATION_RED edited'),
        /exited 0 without printing/u,
      ],
      [
        '0',
        reproduced.replace('edited 3 passing', 'edited  passing'),
        /exited 0 without printing/u,
      ],
      // A red the runner refused is reported as its first line.
      [
        '1',
        'expected-red: FAIL\n\n  edited: SURVIVOR — the mutation stayed green\n',
        /FAILED \(exit 1\) — edited: SURVIVOR — the mutation stayed green$/mu,
      ],
      [
        '1',
        'expected-red: FAIL\n\n  EXPECTED_RED_VICTIM_ABSENT\n    at test/evidence/alpha.expected-red.json#edited\n    original is not present\n',
        /— EXPECTED_RED_VICTIM_ABSENT at test\/evidence\/alpha\.expected-red\.json#edited original is not present$/mu,
      ],
      [
        '2',
        'expected-red: unknown entr(ies): edited\n',
        /FAILED \(exit 2\) — expected-red: unknown entr\(ies\): edited$/mu,
      ],
      // The control step timed out, so it left no status and maybe no log.
      [
        'none',
        undefined,
        /FAILED \(exit none\) — the control step did not finish/u,
      ],
    ] as const;
    for (const [status, log, refusal] of refusals) {
      const failed = outcome(status, log);
      assert.equal(failed.status, 1, `${status}: ${String(log)}`);
      assert.match(failed.stdout, refusal);
      assert.match(failed.stdout, /^::error title=expected-red edited::/mu);
    }

    // An annotation cannot be cut short by the text it carries.
    const escaped = outcome(
      '1',
      'expected-red: FAIL\n\n  edited: 100% wrong\n',
    );
    assert.match(
      escaped.stdout,
      /^::error title=expected-red edited::.*100%25 wrong$/mu,
    );
  } finally {
    sandbox.remove();
  }
});

test('both workflows run the controls in four equal matrices and count them', () => {
  for (const path of [workflowPath, '.github/workflows/main-evidence.yml']) {
    const workflow = readFileSync(path, 'utf8');
    const body = (id: string) => {
      const job = workflowJob(workflow, id);
      return job.slice(job.indexOf('\n')).split('\n\n')[0]?.trimEnd();
    };
    for (const part of ['b', 'c', 'd'])
      assert.equal(
        body(`control-${part}`)?.replace(
          `    # An older commit's own script names two parts only: the others are then empty.\n    if: needs.select-controls.outputs.names_${part} != '[]' && needs.select-controls.outputs.names_${part} != ''\n`,
          `    if: needs.select-controls.outputs.names_${part} != '[]'\n`,
        ),
        body('control')?.replaceAll('names_a', `names_${part}`),
        `${path}: the matrices run different steps`,
      );
    for (const [id, part] of [
      ['control', 'a'],
      ['control-b', 'b'],
      ['control-c', 'c'],
      ['control-d', 'd'],
    ] as const) {
      const job = workflowJob(workflow, id);
      assert.match(job, /^ {6}fail-fast: false\n {6}max-parallel: 4$/mu);
      assert.match(job, /^ {4}timeout-minutes: 45$/mu);
      assert.match(
        job,
        /^ {4}outputs:\n {6}total: \$\{\{ strategy\.job-total \}\}$/mu,
      );
      assert.ok(
        job.includes(
          `        control: \${{ fromJSON(needs.select-controls.outputs.names_${part}) }}\n`,
        ),
      );
      assert.ok(
        job.includes(
          `    if: needs.select-controls.outputs.names_${part} != '[]'${part < 'c' ? '' : ` && needs.select-controls.outputs.names_${part} != ''`}\n`,
        ),
      );
    }
    const complete = workflowJob(workflow, 'controls-complete');
    assert.match(
      complete,
      /^ {4}needs: \[select-controls, control, control-b, control-c, control-d\]$/mu,
    );
    // It runs after a red matrix too: a count that is short is said then.
    assert.match(
      complete,
      /^ {4}if: \$\{\{ !cancelled\(\) && needs\.select-controls\.result == 'success' && needs\.select-controls\.outputs\.count != '0' \}\}$/mu,
    );
    for (const line of [
      'NAMES: ${{ needs.select-controls.outputs.names }}',
      'NAMES_A: ${{ needs.select-controls.outputs.names_a }}',
      'NAMES_B: ${{ needs.select-controls.outputs.names_b }}',
      'NAMES_C: ${{ needs.select-controls.outputs.names_c }}',
      'NAMES_D: ${{ needs.select-controls.outputs.names_d }}',
      'RESULT_A: ${{ needs.control.result }}',
      'RESULT_B: ${{ needs.control-b.result }}',
      'RESULT_C: ${{ needs.control-c.result }}',
      'RESULT_D: ${{ needs.control-d.result }}',
      'TOTAL_A: ${{ needs.control.outputs.total }}',
      'TOTAL_B: ${{ needs.control-b.outputs.total }}',
      'TOTAL_C: ${{ needs.control-c.outputs.total }}',
      'TOTAL_D: ${{ needs.control-d.outputs.total }}',
      'run: node scripts/expected-red-on-demand.mjs tally --summary "$GITHUB_STEP_SUMMARY"',
    ])
      assert.ok(complete.includes(line), `${path}: ${line}`);
    const select = workflowJob(workflow, 'select-controls');
    for (const name of [
      'names',
      'names_a',
      'names_b',
      'names_c',
      'names_d',
      'count',
    ])
      assert.ok(
        select.includes(
          `      ${name}: \${{ steps.select.outputs.${name} }}\n`,
        ),
      );
  }
});

test('up to 1,024 controls are dealt to four matrices of at most 256, each once; 1,025 are refused', () => {
  const sandbox = createSandbox();
  try {
    const names = Array.from(
      { length: 1025 },
      (_, index) => `control-${String(index + 1)}`,
    );
    const head = sandbox.commit('head', {
      'test/evidence/alpha.expected-red.json': manifest(
        names.map((name) => ({ name, original: 'a', replacement: 'b' })),
      ),
    });
    const select = (count: number) => {
      const output = join(sandbox.root, `github-output-${String(count)}`);
      const result = runScript(['select', '--head', head, '--output', output], {
        body: `controls: ${names.slice(0, count).join(' ')}`,
        cwd: sandbox.root,
      });
      if (result.status !== 0) return { ...result, lists: undefined };
      const lines = Object.fromEntries(
        readFileSync(output, 'utf8')
          .trimEnd()
          .split('\n')
          .map((line) => line.split('=') as [string, string]),
      );
      return {
        ...result,
        lists: ['names', 'names_a', 'names_b', 'names_c', 'names_d'].map(
          (key) => JSON.parse(lines[key] ?? '') as string[],
        ),
      };
    };
    for (const count of [1, 2, 5, 512, 645, 1024]) {
      const { lists, stderr } = select(count);
      assert.ok(lists, stderr);
      const [all = [], ...parts] = lists;
      assert.equal(all.length, count);
      assert.equal(parts.length, 4);
      assert.ok(
        parts.every((part) => part.length <= 256),
        String(count),
      );
      assert.deepEqual(parts.flat().sort(), [...all].sort());
    }
    const refused = select(1025);
    assert.equal(refused.status, 2);
    assert.match(
      refused.stderr,
      /1025 controls selected; GitHub runs at most 256/u,
    );
  } finally {
    sandbox.remove();
  }
});

test('the tally is green only when the controls run are the ones selected', () => {
  const green = {
    NAMES: '["x","y","z"]',
    NAMES_A: '["x","z"]',
    NAMES_B: '["y"]',
    RESULT_A: 'success',
    RESULT_B: 'success',
    TOTAL_A: '2',
    TOTAL_B: '1',
    // Fewer names than matrices: GitHub skips the empty ones.
    NAMES_C: '[]',
    NAMES_D: '[]',
    RESULT_C: 'skipped',
    RESULT_D: 'skipped',
    TOTAL_C: '',
    TOTAL_D: '',
  };
  const tally = (change: Partial<typeof green>) =>
    spawnSync(process.execPath, [script, 'tally'], {
      encoding: 'utf8',
      env: { ...process.env, GITHUB_ACTIONS: '', ...green, ...change },
    });
  const passed = tally({});
  assert.equal(passed.status, 0, passed.stderr);
  assert.equal(
    passed.stdout,
    'All 3 selected controls ran and succeeded (2 + 1 + 0 + 0).\n',
  );
  // One control leaves the second matrix empty: GitHub skips it.
  const one = {
    NAMES: '["x"]',
    NAMES_A: '["x"]',
    NAMES_B: '[]',
    TOTAL_A: '1',
    TOTAL_B: '',
    RESULT_B: 'skipped',
  };
  assert.equal(tally(one).status, 0);
  for (const [why, change, said] of [
    [
      'a job is missing',
      { TOTAL_A: '1' },
      /2 ran of 3 selected; matrix A ran 1/u,
    ],
    ['no job was made', { TOTAL_B: '' }, /matrix B ran 0 job/u],
    ['a control was red', { RESULT_A: 'failure' }, /matrix A was failure/u],
    [
      'a control was stopped',
      { RESULT_B: 'cancelled' },
      /matrix B was cancelled/u,
    ],
    [
      'a matrix was left out',
      { RESULT_B: 'skipped', TOTAL_B: '' },
      /matrix B was skipped/u,
    ],
    [
      'a name is in no matrix',
      { NAMES_B: '[]', TOTAL_B: '', RESULT_B: 'skipped' },
      /hold 2 names/u,
    ],
    [
      'a name runs twice',
      { NAMES_B: '["x"]' },
      /not each of the 3 selected once/u,
    ],
  ] as const) {
    const refused = tally(change);
    assert.equal(refused.status, 1, why);
    assert.match(refused.stdout, said, why);
  }
  assert.equal(tally({ NAMES_A: '' }).status, 2, 'a missing list is refused');
});

function labelGate(label: string): string {
  return [
    '    if: >-',
    `      (github.event.action == 'labeled' && github.event.label.name == '${label}') ||`,
    `      (github.event.action != 'labeled' && contains(github.event.pull_request.labels.*.name, '${label}'))`,
  ].join('\n');
}

function jobNames(workflow: string): string[] {
  const lines = workflow.split('\n');
  const start = lines.indexOf('jobs:');
  assert.notEqual(start, -1, `${workflowPath} declares no jobs`);
  return lines
    .slice(start + 1)
    .map((line) => /^ {2}([a-z][\w-]*):$/u.exec(line)?.[1])
    .filter((name) => name !== undefined);
}

function workflowJob(workflow: string, job: string): string {
  const lines = workflow.split('\n');
  const start = lines.indexOf(`  ${job}:`);
  assert.notEqual(start, -1, `${workflowPath} has no ${job} job`);
  const end = lines.findIndex(
    (line, index) => index > start && /^ {0,2}\S/u.test(line),
  );
  return lines.slice(start, end === -1 ? undefined : end).join('\n');
}

function manifest(entries: readonly object[]): string {
  return `${JSON.stringify({ version: 1, packet: 'fixture', entries }, undefined, 2)}\n`;
}

interface Sandbox {
  readonly root: string;
  git(...argv: string[]): string;
  /** Writes (or, for null, deletes) the files, commits, and returns the SHA. */
  commit(
    message: string,
    files: Readonly<Record<string, string | null>>,
  ): string;
  remove(): void;
}

function createSandbox(): Sandbox {
  const root = mkdtempSync(join(tmpdir(), 'north-star-evidence-on-demand-'));
  const git = (...argv: string[]) =>
    execFileSync(
      'git',
      [
        '-C',
        root,
        '-c',
        'user.email=lane@example.invalid',
        '-c',
        'user.name=lane',
        '-c',
        'commit.gpgsign=false',
        ...argv,
      ],
      { encoding: 'utf8', stdio: 'pipe' },
    );
  git('init', '-q', '-b', 'main');
  return {
    root,
    git,
    commit(message, files) {
      for (const [path, content] of Object.entries(files)) {
        const absolute = join(root, path);
        if (content === null) {
          git('rm', '-q', '--', path);
          continue;
        }
        mkdirSync(dirname(absolute), { recursive: true });
        writeFileSync(absolute, content);
        git('add', '--', path);
      }
      git('commit', '-q', '--allow-empty', '-m', message);
      return git('rev-parse', 'HEAD').trim();
    },
    remove() {
      rmSync(root, { force: true, recursive: true });
    },
  };
}

function runScript(
  argv: readonly string[],
  options: { body?: string; cwd?: string; githubActions?: boolean } = {},
): { status: number | null; stderr: string; stdout: string } {
  // CI itself runs with GITHUB_ACTIONS set; the script must see only what
  // each case sets.
  const environment = { ...process.env };
  delete environment.PR_BODY;
  delete environment.GITHUB_ACTIONS;
  if (options.body !== undefined) environment.PR_BODY = options.body;
  if (options.githubActions === true) environment.GITHUB_ACTIONS = 'true';
  const result = spawnSync(process.execPath, [script, ...argv], {
    cwd: options.cwd ?? process.cwd(),
    encoding: 'utf8',
    env: environment,
  });
  return {
    status: result.status,
    stderr: result.stderr,
    stdout: result.stdout,
  };
}
