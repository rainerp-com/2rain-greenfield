import { spawnSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  parseReleaseIndex,
  readReleaseIndex,
  type ReleaseIndex,
} from './compiled-release-files.js';

/**
 * RELEASE-SIZE-1: the recorded lineage only grows. `check:app-release` proves a
 * lineage reproduces from its own entries, so one that lost a release main had
 * already recorded passes it: a merge that took the wrong side of `index.json`
 * looks sound on its own. This check compares the tree with what the branch was
 * built on, which must be an exact prefix.
 *
 * The comparison is with the merge base, not main's tip, so a branch that is
 * merely behind passes; once main is merged in, the merge base is that main.
 */
const DIRECTORY = 'apps/web/release/app.compiled';
const INDEX = `${DIRECTORY}/index.json`;
/** Where commits before this packet hold the whole lineage. */
const SINGLE_FILE = 'apps/web/release/app.compiled.json';
/** ADR-0066: from this ruling on, the lineage may no longer be re-baselined. */
const FIRST_TENANT_RULING = 'docs/execution/rulings/first-tenant.md';

/** Release identities in order, the bootstrap first. */
interface Lineage {
  readonly names: readonly string[];
  /** The single file carries no file digests, so only roots are compared. */
  readonly byRootOnly: boolean;
}

/** Pure: why `tree` does not begin with exactly `base`, or undefined. */
export function lineagePrefixProblem(
  base: readonly string[],
  tree: readonly string[],
): string | undefined {
  const at = base.findIndex((name, index) => tree[index] !== name);
  if (at === -1) return undefined;
  const root = rootIn(base[at]!);
  const elsewhere = tree.some((name) => rootIn(name) === root);
  return `recorded release ${root} (${at === 0 ? 'the bootstrap' : `number ${String(at)}`}) is ${elsewhere ? 'moved or changed' : 'missing'}`;
}

/** Checks the working tree at `root` against origin/main and any extra base. */
export function checkReleaseLineage(
  root: string,
  extraBases: readonly string[] = [],
): { readonly notes: readonly string[]; readonly problems: readonly string[] } {
  const notes: string[] = [];
  const problems: string[] = [];
  const tree = readReleaseIndex(join(root, DIRECTORY));
  const bases = new Set<string>();
  for (const ref of ['origin/main', ...extraBases]) {
    // Every merge base: after criss-cross merges one alone is not enough.
    const found = git(root, 'merge-base', '--all', ref, 'HEAD');
    const commits = found.stdout.split('\n').filter((line) => line !== '');
    if (found.status !== 0 || commits.length === 0) {
      problems.push(
        `the commit this branch shares with ${ref} cannot be found, so the recorded releases cannot be compared with it. Run git fetch origin main (with full history, not a shallow clone) and run the check again`,
      );
    }
    for (const commit of commits) bases.add(commit);
  }
  for (const commit of bases) {
    const base = lineageAt(root, commit);
    const problem = lineagePrefixProblem(
      base.names,
      namesOf(tree, base.byRootOnly),
    );
    const against = `${String(base.names.length - 1)} release(s) recorded at ${commit.slice(0, 12)}`;
    if (problem === undefined) {
      notes.push(`keeps the ${against}, in order`);
      continue;
    }
    const rebaseline = declaredRebaseline(root, commit, base, tree);
    if (rebaseline !== undefined) {
      notes.push(`discards the ${against}: ${rebaseline}`);
      continue;
    }
    problems.push(
      `${problem}; ${against} must stay, in order. A merge took the wrong side of ${INDEX}. Run: git checkout origin/main -- ${DIRECTORY} , then build:app-release. Only a deliberate ADR-0066 re-baseline may discard recorded releases: its own commit runs build:app-release -- --pre-tenant-rebaseline, which leaves one release in ${INDEX}, and has a line "Re-baseline: <reason>" in its message`,
    );
  }
  return { notes, problems };
}

/**
 * The release files among `files` that origin/main records in `directory`. None
 * when there is no origin/main to ask: a deployed or temporary directory.
 */
export function releaseFilesOnMain(
  directory: string,
  files: readonly string[],
): readonly string[] {
  if (files.length === 0) return [];
  const ref = 'origin/main^{commit}';
  if (git(directory, 'rev-parse', '--verify', '--quiet', ref).status !== 0) {
    return [];
  }
  // `git -C` makes the paths relative to the release directory.
  const tracked = git(
    directory,
    ...['ls-tree', '--name-only', 'origin/main', '--', ...files],
  );
  if (tracked.status !== 0) {
    throw new Error(`git cannot list origin/main: ${tracked.stderr.trim()}`);
  }
  return tracked.stdout.split('\n').filter((line) => line !== '');
}

/**
 * The git-workflow skill's declaration, observed rather than trusted: a commit
 * since the base with a "Re-baseline: <reason>" line that changed the lineage
 * and left one release, which the tree still starts from. One whose release the
 * base records (a copy of a re-baseline main already has) discarded nothing of
 * the base's, so it cannot excuse what the tree lost since.
 */
function declaredRebaseline(
  root: string,
  baseCommit: string,
  base: Lineage,
  tree: ReleaseIndex,
): string | undefined {
  if (existsSync(join(root, FIRST_TENANT_RULING))) return undefined;
  const log = mustGit(
    root,
    'log',
    '--full-history',
    '--format=%H%x00%B%x00',
    `${baseCommit}..HEAD`,
    '--',
    INDEX,
    SINGLE_FILE,
  ).split('\0');
  const recorded = new Set(base.names.map(rootIn));
  for (let at = 0; at + 1 < log.length; at += 2) {
    const commit = log[at]!.trim();
    const reason = /^Re-baseline: (\S.*)$/mu.exec(log[at + 1]!)?.[1];
    if (reason === undefined) continue;
    const declared = lineageAt(root, commit);
    const release = declared.names[1];
    if (release === undefined || recorded.has(rootIn(release))) continue;
    if (
      declared.names.length === 2 &&
      lineagePrefixProblem(
        declared.names,
        namesOf(tree, declared.byRootOnly),
      ) === undefined
    ) {
      return `re-baselined by ${commit.slice(0, 12)} (${reason})`;
    }
  }
  return undefined;
}

function lineageAt(root: string, commit: string): Lineage {
  const present = mustGit(
    root,
    'ls-tree',
    '--name-only',
    commit,
    '--',
    INDEX,
    SINGLE_FILE,
  ).split('\n');
  if (present.includes(INDEX)) {
    const index = parseReleaseIndex(
      `${commit}:${DIRECTORY}`,
      mustGit(root, 'show', `${commit}:${INDEX}`),
    );
    return { byRootOnly: false, names: namesOf(index, false) };
  }
  if (present.includes(SINGLE_FILE)) {
    const envelope = JSON.parse(
      mustGit(root, 'show', `${commit}:${SINGLE_FILE}`),
    ) as {
      application?: { releaseRoot: string };
      applications?: { releaseRoot: string }[];
      bootstrap: { releaseRoot: string };
    };
    const releases = [
      envelope.bootstrap,
      ...(envelope.applications ?? [envelope.application!]),
    ];
    return {
      byRootOnly: true,
      names: releases.map((release) => release.releaseRoot),
    };
  }
  throw new Error(`${commit} records no compiled application release`);
}

/** The release root in a name, with or without its file digest. */
function rootIn(name: string): string {
  return name.split(' ')[0]!;
}

function namesOf(index: ReleaseIndex, byRootOnly: boolean): readonly string[] {
  return [index.bootstrap, ...index.applications].map((release) =>
    byRootOnly
      ? release.releaseRoot
      : `${release.releaseRoot} ${release.sha256}`,
  );
}

function git(cwd: string, ...args: string[]) {
  return spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
}

function mustGit(cwd: string, ...args: string[]): string {
  const run = git(cwd, ...args);
  if (run.status !== 0) {
    throw new Error(`git ${args[0]!} failed: ${run.stderr.trim()}`);
  }
  return run.stdout;
}

const script = fileURLToPath(import.meta.url);
// Real paths: through a symlinked checkout a plain comparison would skip the
// check and exit 0.
if (
  process.argv[1] !== undefined &&
  realpathSync(process.argv[1]) === realpathSync(script)
) {
  // CI names the commit the tree was merged onto; an event without one passes
  // an empty or all-zero value, and origin/main is compared all the same.
  const { notes, problems } = checkReleaseLineage(
    resolve(dirname(script), '../../..'),
    process.argv.slice(2).filter((base) => !/^0*$/u.test(base)),
  );
  for (const note of notes) console.log(`release lineage: ${note}`);
  for (const problem of problems) {
    console.error(`RELEASE_LINEAGE_REFUSED ${problem}`);
  }
  process.exitCode = problems.length === 0 ? 0 : 1;
}
