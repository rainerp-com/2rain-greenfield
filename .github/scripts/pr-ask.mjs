import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import process from 'node:process';
import console from 'node:console';

// CI-ONCE-4: what would a push of the local HEAD to this pull request run?
//
//   node .github/scripts/pr-narrow-reuse.mjs --ask <pr>
//
// It merges HEAD with main in a scratch worktree and asks the very scripts that
// the select job of that merge would run, in their order. Nothing is pushed and
// no run is started. GitHub is asked through `gh`, which keeps its own token.

const ghGet = (repository) => async (path) => {
  try {
    return JSON.parse(
      execFileSync('gh', ['api', `repos/${repository}/${path}`], {
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'pipe'],
      }),
    );
  } catch (error) {
    const status = /HTTP (\d{3})/u.exec(String(error.stderr))?.[1];
    throw new Error(status ? `HTTP ${status}` : 'gh did not answer');
  }
};

const repositoryOf = (url) =>
  /[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/u.exec(url.trim())?.[1];

export async function ask({ number, cwd = process.cwd(), get, fetchBase }) {
  const run = (command, args, options = {}) =>
    execFileSync(command, args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      ...options,
    }).trim();
  const git = (...args) => run('git', args);
  const repository = repositoryOf(git('remote', 'get-url', 'origin'));
  const ghRead = get ?? ghGet(repository);
  const pr = await ghRead(`pulls/${number}`);
  if (pr.state !== 'open') return `Pull request ${number} is not open.`;
  const base = (await ghRead(`git/ref/heads/${pr.base.ref}`)).object.sha;
  if (fetchBase) fetchBase(base);
  else git('fetch', '-q', '--no-tags', 'origin', pr.base.ref);
  const head = git('rev-parse', 'HEAD');
  const notes = [];
  if (git('status', '--porcelain'))
    notes.push('Changes that are not committed are left out.');
  let tree;
  try {
    tree = git('merge-tree', '--write-tree', base, head);
  } catch {
    return `HEAD ${head} does not merge with ${pr.base.ref}: GitHub starts no run.`;
  }
  const merge = git(
    ...['-c', 'user.name=ask', '-c', 'user.email=ask@example.invalid'],
    ...['commit-tree', tree, '-p', base, '-p', head, '-m', 'ask'],
  );
  const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'ci-ask-')));
  const files = join(scratch, 'tree');
  try {
    git('worktree', 'add', '-q', '--detach', files, merge);
    const event = {
      pull_request: {
        number: Number(number),
        draft: pr.draft,
        head: { sha: head, ref: pr.head.ref, repo: pr.head.repo },
        base: { sha: base, ref: pr.base.ref },
      },
    };
    const env = {
      GITHUB_EVENT_NAME: 'pull_request',
      GITHUB_EVENT_PATH: join(scratch, 'event.json'),
      GITHUB_REF: `refs/pull/${number}/merge`,
      GITHUB_REF_NAME: `${number}/merge`,
      GITHUB_REPOSITORY: repository,
      GITHUB_SHA: merge,
      GITHUB_OUTPUT: join(scratch, 'output'),
      GITHUB_STEP_SUMMARY: join(scratch, 'summary'),
    };
    writeFileSync(env.GITHUB_EVENT_PATH, JSON.stringify(event));
    const script = (name) => join(files, '.github/scripts', name);
    run(process.execPath, [script('ci-selection.mjs')], {
      cwd: files,
      env: { PATH: process.env.PATH, HOME: process.env.HOME, ...env },
    });
    const plan = Object.fromEntries(
      readFileSync(env.GITHUB_OUTPUT, 'utf8')
        .trim()
        .split('\n')
        .map((line) => {
          const at = line.indexOf('=');
          return [line.slice(0, at), line.slice(at + 1)];
        }),
    );
    const { reason } = JSON.parse(
      /\{.*\}/u.exec(readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8'))[0],
    );
    const load = (name) => import(pathToFileURL(script(name)).href);
    const { decide, runGit } = await load('pr-records-reuse.mjs');
    const { decideNarrow, patiently } = await load('pr-narrow-reuse.mjs');
    const answer = (...lines) => [...lines, ...notes].join('\n');
    if (plan.withheld === 'true')
      return answer(
        `QUICK: a push of ${head} runs the quick jobs only and the gate stays red.`,
        `Why: ${reason}.`,
      );
    if (plan.promote !== 'true')
      return answer(
        `QUICK: a push of ${head} runs the quick jobs and ${JSON.parse(plan.files).length} test files.`,
        ...JSON.parse(plan.files).map((path) => `- ${path}`),
      );
    const asked = {
      env,
      event,
      plan,
      git: runGit(files),
      get: patiently(ghRead),
    };
    const records = await decide(asked);
    if (records.reuse)
      return answer(
        `QUICK: a push of ${head} runs the quick jobs only.`,
        `Why: only packet records changed since the green full run ${records.runId}.`,
      );
    let waits = null;
    const narrow = await decideNarrow({
      ...asked,
      say: (line) => (waits = line),
      wait: () => {
        throw new Error('asked only');
      },
    });
    if (waits)
      return answer(
        `WAITS: a push of ${head} is ${waits}, and then repeats only what was not green in it, or runs full.`,
        'Why: only tests, helpers, controls, records and documents changed since. Ask again when that run is done.',
      );
    if (!narrow.narrow)
      return answer(
        `FULL: a push of ${head} runs everything (${reason}).`,
        `Why not less: ${narrow.reason}.`,
      );
    return answer(
      `SMALL: a push of ${head} runs the quick jobs, ${narrow.files.length} test files (about ${narrow.seconds} s) and ${narrow.repeat.length} jobs whole.`,
      `Why: only tests, helpers, controls, records and documents changed since full run ${narrow.runId}.`,
      `Not green there: ${narrow.notGreen.join(', ') || 'nothing'}.`,
      ...narrow.repeat.map((id) => `- job ${id}`),
      ...narrow.files.map((path) => `- ${path}`),
    );
  } finally {
    try {
      git('worktree', 'remove', '--force', files);
    } catch {
      git('worktree', 'prune');
    }
    rmSync(scratch, { recursive: true, force: true });
  }
}

export async function askMain(number) {
  if (!/^[1-9]\d*$/u.test(number ?? '')) {
    console.error('usage: pr-narrow-reuse.mjs --ask <pull request number>');
    process.exitCode = 2;
    return;
  }
  console.log(await ask({ number }));
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  await askMain(process.argv[2]);
