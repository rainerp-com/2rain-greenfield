import { spawnSync } from 'node:child_process';
import { existsSync, globSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

import { quickFiles } from './quick-files.js';
import { getReachabilityProducer } from './reachability-producers.js';

/**
 * CI-CHECKOUT-1: a job checks out one commit, then fetches exactly the older
 * commits its own tests name. Nobody keeps that list: it is every quoted
 * 40-character commit in the files the job's suites reach by import.
 *
 *     node --import tsx test/helpers/older-commits.ts postgres-14
 *     CI_FILES='["test/unit/a.test.ts"]' node ... older-commits.ts quick
 */
const IMPORT =
  /(?:from|import)\s*\(?\s*['"]([^'"]+)['"]|require\s*\(\s*['"]([^'"]+)['"]/gu;
// A test may also run a repository file by its path (a server, a fixture).
const RUN_BY_PATH =
  /['"`](?:\.\/)?((?:apps|test)\/(?:[\w.-]+\/)*(?:fixtures|helpers)\/[\w./-]+\.ts)['"`]/gu;
const COMMIT = /['"`]([0-9a-f]{40})(?=['"`:])/gu;

const isFile = (path: string) => existsSync(path) && statSync(path).isFile();

function imported(from: string, specifier: string): string | undefined {
  const base = resolve(dirname(from), specifier);
  return [
    base.replace(/\.js$/u, '.ts'),
    base.replace(/\.mjs$/u, '.mts'),
    base,
    `${base}.ts`,
  ].find(isFile);
}

interface Read {
  /** The files this one imports or runs, as full paths. */
  readonly reaches: readonly string[];
  readonly commits: readonly string[];
}
const reads = new Map<string, Read>();

function read(file: string, root: string): Read {
  const known = reads.get(file);
  if (known) return known;
  const source = /\.[cm]?[jt]s$/u.test(file) ? readFileSync(file, 'utf8') : '';
  const reaches = [...source.matchAll(IMPORT)].flatMap((match) => {
    const specifier = match[1] ?? match[2] ?? '';
    return (specifier.startsWith('.') && imported(file, specifier)) || [];
  });
  for (const match of source.matchAll(RUN_BY_PATH))
    reaches.push(resolve(root, match[1]!));
  const commits = new Set([...source.matchAll(COMMIT)].map((m) => m[1]!));
  const found = { reaches: reaches.filter(isFile), commits: [...commits] };
  reads.set(file, found);
  return found;
}

/** Every repository file the given ones reach, themselves included. */
export function reachedFiles(files: readonly string[], root = '.'): string[] {
  const seen = new Set<string>();
  const queue = files.map((file) => resolve(root, file)).filter(isFile);
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    queue.push(...read(file, root).reaches);
  }
  return [...seen].map((file) => relative(resolve(root), file)).sort();
}

/** The older commits those files name, each with the files that name it. */
export function olderCommits(
  files: readonly string[],
  root = '.',
): Map<string, string[]> {
  const commits = new Map<string, string[]>();
  for (const file of reachedFiles(files, root))
    for (const commit of read(resolve(root, file), root).commits)
      commits.set(commit, [...(commits.get(commit) ?? []), file]);
  return commits;
}

interface BrowserProject {
  readonly testMatch?: unknown;
  readonly testIgnore?: unknown;
}

/** The test files suite `id` runs, as its producer (or `quick`) states them. */
export async function suiteFiles(id: string): Promise<string[]> {
  // As quick-ci.ts: the architecture job runs its own, with the whole history.
  if (id === 'quick')
    return process.env.CI_FILES
      ? quickFiles().files.filter((f) => !f.startsWith('test/architecture/'))
      : [];
  const producer = getReachabilityProducer(id);
  if (producer.runner !== 'playwright') {
    const base = id === 'contracts' ? 'apps/web' : '.';
    return producer.argv.flatMap((pattern) =>
      globSync(pattern, { cwd: base }).map((file) => join(base, file)),
    );
  }
  const config = producer.argv[producer.argv.indexOf('--config') + 1]!;
  const loaded = (await import(pathToFileURL(resolve(config)).href)) as {
    default: { projects?: BrowserProject[] } & BrowserProject;
  };
  // Playwright's own rule: a project's word stands before the config's.
  const { projects = [{}], ...shared } = loaded.default;
  const picks = (rule: unknown, file: string, otherwise: boolean) => {
    if (rule === undefined) return otherwise;
    return [rule].flat().some((one) => {
      if (one instanceof RegExp) return one.test(resolve(file));
      throw new Error(`${config}: a spec rule is not a regular expression`);
    });
  };
  return globSync('apps/web/test/browser/**/*.spec.ts').filter((file) =>
    projects.some(
      (project) =>
        picks(project.testMatch ?? shared.testMatch, file, true) &&
        !picks(project.testIgnore ?? shared.testIgnore, file, false),
    ),
  );
}

export const PAUSES = [10, 30, 60] as const;

/** Fetches what is missing: four tries, the pause between them growing. */
export async function fetchCommits(
  commits: readonly string[],
  {
    cwd = process.cwd(),
    wait = (seconds: number): Promise<unknown> => pause(seconds * 1000),
    say = (line: string): void => console.log(line),
  } = {},
): Promise<void> {
  const git = (...args: string[]) =>
    spawnSync('git', args, { cwd, encoding: 'utf8' });
  const missing = commits.filter(
    (commit) => git('cat-file', '-e', `${commit}^{commit}`).status !== 0,
  );
  if (missing.length === 0) return;
  for (let tried = 0; ; tried += 1) {
    const run = git('fetch', '--no-tags', '--depth=1', 'origin', ...missing);
    if (run.status === 0) return;
    say(run.stderr.trim());
    const seconds = PAUSES[tried];
    if (seconds === undefined)
      throw new Error(
        `The older commits ${missing.join(', ')} could not be fetched in ${String(tried + 1)} tries.`,
      );
    say(
      `The download of older commits failed; try ${String(tried + 2)} of ${String(PAUSES.length + 1)} starts in ${String(seconds)} seconds.`,
    );
    await wait(seconds);
  }
}

async function main(ids: readonly string[]): Promise<void> {
  const files = (await Promise.all(ids.map((id) => suiteFiles(id)))).flat();
  const commits = olderCommits(files);
  for (const [commit, namedBy] of commits)
    console.log(`${commit} named by ${namedBy.join(', ')}`);
  console.log(
    `${String(commits.size)} older commit(s) for ${String(files.length)} test file(s).`,
  );
  await fetchCommits([...commits.keys()]);
}

if (/\/older-commits\.ts$/u.test(process.argv[1] ?? ''))
  void main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
