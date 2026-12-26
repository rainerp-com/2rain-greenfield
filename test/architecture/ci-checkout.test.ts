// CI-CHECKOUT-1: a CI job downloads the one commit it tests, and the older
// commits its own tests name; only a job that reads the history takes it whole.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { requireCommit } from '../helpers/archived-commit.js';
import {
  fetchCommits,
  olderCommits,
  PAUSES,
  reachedFiles,
  suiteFiles,
} from '../helpers/older-commits.js';
import { reachabilityProducers } from '../helpers/reachability-producers.js';

const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
const jobs = new Map(
  workflow
    .slice(workflow.indexOf('\njobs:\n'))
    .split(/\n(?= {2}[a-z0-9-]+:\n)/u)
    .slice(1)
    .map((text) => [/^ {2}([a-z0-9-]+):/u.exec(text)![1]!, text]),
);
const COMMIT = '${{ inputs.merge_sha || github.sha }}';
const QUEUE_COMMIT = `\${{ (github.event_name == 'merge_group' || startsWith(github.ref, 'refs/heads/gh-readonly-queue/')) && github.sha || inputs.merge_sha || github.sha }}`;
const again = /^ {2}CHECKOUT_AGAIN: \|\n((?: {4}.*\n)+)/mu
  .exec(workflow)![1]!
  .replaceAll(/^ {4}/gmu, '');

test('every checkout takes the tested commit, by the same pinned action, and is tried again', () => {
  assert.match(
    workflow,
    /^ {2}CI_COMMIT: \$\{\{ inputs\.merge_sha \|\| github\.sha \}\}$/mu,
  );
  const whole: string[] = [];
  for (const [id, text] of jobs) {
    const steps = text.split(/\n(?= {6}- )/u);
    const at = steps.findIndex((step) => step.includes('actions/checkout@'));
    if (at < 0) continue;
    assert.equal(text.split('actions/checkout@').length, 2, id);
    const step = steps[at]!;
    assert.match(
      step,
      /^ {8}uses: actions\/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4$/mu,
      id,
    );
    assert.match(
      step,
      /id: checkout\n {8}continue-on-error: true\n {8}uses:/u,
      id,
    );
    const ref = /^ {10}ref: (.+)$/mu.exec(step)?.[1];
    const own = id === 'select' ? QUEUE_COMMIT : id === 'ci-gate' && ref;
    if (id === 'ci-gate') assert.equal(ref, '${{ github.sha }}');
    assert.equal(ref, own || COMMIT, `${id} checks out another commit`);
    const depth = /^ {10}fetch-depth: (\d+)$/mu.exec(step)?.[1] ?? '1';
    if (depth === '0') whole.push(id);
    else assert.equal(depth, '1', id);
    // Without the second step a failed download would be passed over.
    assert.equal(
      steps[at + 1]!.trimEnd(),
      [
        '      - name: Check out again after a failed download',
        "        if: steps.checkout.outcome == 'failure'",
        ...(own ? ['        env:', `          CI_COMMIT: ${ref}`] : []),
        `        run: bash -c "$CHECKOUT_AGAIN" checkout-again ${depth === '0' ? 'whole' : 'one'}`,
      ].join('\n'),
      id,
    );
  }
  // Each reads the history itself: the merge base, main, every past commit.
  assert.deepEqual(whole, ['select', 'quality', 'architecture', 'security']);
});

test('a job whose tests name an older commit fetches it before they run', async () => {
  let reading = 0;
  const named = new Map<string, string[]>();
  for (const { id, ciJob } of reachabilityProducers) {
    const job = [...jobs]
      .filter(([name]) => name === ciJob || name.startsWith(`${ciJob}-`))
      .map(([, text]) => text);
    if (jobs.get(ciJob)?.includes('fetch-depth: 0')) continue;
    const commits = olderCommits(await suiteFiles(id));
    if (commits.size === 0) continue;
    reading += 1;
    const wanted = new RegExp(
      `run: node --import tsx test/helpers/older-commits\\.ts (?:.* )?${id.replace(/^(unit|postgres)-\d+$/u, (_, kind: string) => (kind === 'unit' ? 'unit-\\$\\{\\{ matrix\\.part \\}\\}' : 'postgres-\\$\\{\\{ matrix\\.shard \\}\\}'))}(?: .*)?\\n`,
      'u',
    );
    const text = job.find((entry) => wanted.test(entry));
    assert.ok(
      text,
      `${id} reads ${[...commits.keys()].join(', ')}: give its job ${ciJob} the step "Fetch the older commits these tests read"`,
    );
    assert.ok(
      text.search(wanted) < text.search(/run: corepack pnpm test:/u),
      `${id} runs before its older commits are there`,
    );
    for (const [commit, files] of commits) named.set(commit, files);
  }
  for (const [commit, files] of named)
    assert.equal(
      spawnSync('git', ['merge-base', '--is-ancestor', commit, 'HEAD']).status,
      0,
      `${files.join(', ')} names ${commit}, which is no commit of this branch's history; build an invented one with '0'.repeat(40)`,
    );
  assert.ok(reading > 100, 'the walk no longer finds the older commits');
  assert.match(jobs.get('node-suites')!, /older-commits\.ts .*\bquick\n/u);
});

test('a test that reads an older commit asks for it first', () => {
  const readers = reachedFiles(
    reachabilityProducers
      .filter(({ runner, id }) => runner !== 'playwright' && id !== 'contracts')
      .filter(({ id }) => id !== 'architecture')
      .flatMap(({ argv }) => argv),
  ).filter(
    (file) =>
      file.startsWith('test/') &&
      /'git',\s*\[\s*'(?:show|archive|worktree)'/u.test(
        readFileSync(file, 'utf8'),
      ),
  );
  assert.deepEqual(readers, [
    'test/helpers/application-before-stock-count-workflow.ts',
    'test/helpers/archived-runtime-process.ts',
    'test/helpers/reports-preceding-release.ts',
    'test/postgres/dispatch-window.test.ts',
    'test/postgres/hosted-card-collection.test.ts',
    'test/postgres/request-runtime-view.test.ts',
  ]);
  for (const file of readers) {
    const source = readFileSync(file, 'utf8');
    const reads = source.match(/'git',\s*\[\s*'(?:show|archive)'/gu)!.length;
    const asks = source.match(/ requireCommit\(/gu)?.length ?? 0;
    assert.ok(asks >= reads, `${file}: call requireCommit before each read`);
  }
});

/** A server repository of four commits and a one-commit checkout of the last. */
function world() {
  const root = mkdtempSync(join(tmpdir(), 'ci-checkout-'));
  const server = join(root, 'server');
  const clone = join(root, 'clone');
  const git = (cwd: string, ...args: string[]) =>
    execFileSync(
      'git',
      [
        ...['-c', 'user.name=test', '-c', 'user.email=test@example.invalid'],
        ...['-c', 'commit.gpgsign=false', ...args],
      ],
      { cwd, encoding: 'utf8', stdio: 'pipe' },
    ).trim();
  mkdirSync(server);
  git(server, 'init', '-q', '-b', 'main');
  // GitHub gives a commit by its name; a plain repository must be told to.
  git(server, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
  const commits = ['one', 'two', 'three', 'four'].map((text) => {
    writeFileSync(join(server, 'file.txt'), text);
    git(server, 'add', '.');
    git(server, 'commit', '-qm', text);
    return git(server, 'rev-parse', 'HEAD');
  });
  mkdirSync(clone);
  git(clone, 'init', '-q');
  git(clone, 'remote', 'add', 'origin', `file://${server}`);
  return { root, server, clone, git, commits };
}

test('exactly the named commits arrive, and the checkout stays clean', async () => {
  const { root, clone, git, commits } = world();
  try {
    git(clone, 'fetch', '-q', '--depth=1', 'origin', commits[3]!);
    git(clone, 'checkout', '-q', '--detach', commits[3]!);
    assert.throws(
      () => requireCommit(commits[1]!, clone),
      (error: Error) =>
        error.message.startsWith(`This test reads commit ${commits[1]!}, `) &&
        error.message.includes('older-commits.ts') &&
        error.message.includes(`git fetch --depth=1 origin ${commits[1]!}`) &&
        !error.message.includes('\n'),
    );
    await fetchCommits([commits[1]!, commits[3]!], { cwd: clone });
    requireCommit(commits[1]!, clone);
    assert.equal(git(clone, 'show', `${commits[1]!}:file.txt`), 'two');
    git(clone, 'archive', '--format=tar', '-o', '../old.tar', commits[1]!);
    assert.throws(() => requireCommit(commits[0]!, clone));
    assert.throws(() => requireCommit(commits[2]!, clone));
    assert.equal(git(clone, 'rev-parse', 'HEAD'), commits[3]);
    const status = ['status', '--porcelain', '--untracked-files=all'];
    assert.equal(git(clone, ...status), '');
    writeFileSync(join(clone, 'left-behind.txt'), 'x');
    assert.equal(git(clone, ...status), '?? left-behind.txt');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('older commits are tried four times with growing pauses, each one said', async () => {
  const { root, server, clone, git, commits } = world();
  try {
    git(clone, 'remote', 'set-url', 'origin', `file://${root}/nowhere`);
    const waits: number[] = [];
    const said: string[] = [];
    const wait = (seconds: number) => Promise.resolve(waits.push(seconds));
    const say = (line: string) => void said.push(line);
    await assert.rejects(
      fetchCommits([commits[0]!], { cwd: clone, wait, say }),
      /could not be fetched in 4 tries/u,
    );
    assert.deepEqual(waits, [...PAUSES]);
    assert.ok(waits.every((seconds, at) => seconds > (waits[at - 1] ?? 0)));
    assert.ok(waits.reduce((sum, seconds) => sum + seconds, 0) <= 120);
    assert.match(said.join('\n'), /try 2 of 4 starts in 10 seconds/u);
    // The second try finds the server again.
    await fetchCommits([commits[0]!], {
      cwd: clone,
      say,
      wait: () =>
        Promise.resolve(
          git(clone, 'remote', 'set-url', 'origin', `file://${server}`),
        ),
    });
    requireCommit(commits[0]!, clone);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a checkout that failed three times is tried twice more, or stops the job', () => {
  for (const [history, failures, status] of [
    ['one', 0, 0],
    ['one', 1, 0],
    ['whole', 1, 0],
    ['one', 2, 1],
  ] as const) {
    const { root, server, clone, git, commits } = world();
    try {
      const bin = join(root, 'bin');
      const real = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
      mkdirSync(bin);
      writeFileSync(
        join(bin, 'sleep'),
        `#!/bin/sh\necho "$1" >> ${root}/waits\n`,
      );
      writeFileSync(
        join(bin, 'git'),
        `#!/bin/sh\nif [ "$1" = fetch ]; then echo x >> ${root}/tries; [ "$(wc -l < ${root}/tries)" -gt ${String(failures)} ] || exit 128; fi\nexec ${real} "$@"\n`,
      );
      for (const name of ['sleep', 'git']) chmodSync(join(bin, name), 0o755);
      // As a push does: the branch has moved on past the commit under test.
      const tested = commits[2]!;
      const run = spawnSync('bash', ['-c', again, 'checkout-again', history], {
        cwd: clone,
        encoding: 'utf8',
        env: {
          ...process.env,
          CI_COMMIT: tested,
          GITHUB_SERVER_URL: 'https://example.invalid',
          GITHUB_REPOSITORY: 'none/none',
          PATH: `${bin}:${process.env.PATH ?? ''}`,
        },
      });
      assert.equal(run.status, status, run.stderr);
      assert.match(run.stdout, /try 4 of 5 starts in 30 seconds/u);
      assert.equal(
        readFileSync(join(root, 'waits'), 'utf8'),
        failures === 0 ? '30\n' : '30\n45\n',
      );
      if (status !== 0) {
        assert.match(run.stdout, /::error::The download of .* failed five/u);
        continue;
      }
      assert.equal(git(clone, 'rev-parse', 'HEAD'), tested);
      assert.equal(git(clone, 'status', '--porcelain'), '');
      assert.equal(
        git(clone, 'rev-list', '--count', 'HEAD'),
        history === 'one' ? '1' : '3',
      );
      if (history === 'whole')
        assert.equal(
          git(clone, 'rev-parse', 'origin/main'),
          git(server, 'rev-parse', 'main'),
        );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
});
