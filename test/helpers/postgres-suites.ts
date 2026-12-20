import { existsSync, globSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';

/**
 * HOT-FILES-1: PostgreSQL suite membership has ONE source -- a tag line in the
 * test file itself:
 *
 *     // postgres-suite: postgres-5 (estimate 145 s)
 *
 * The suite id is a reachability producer id (a general shard `postgres-<n>`
 * or a named suite such as `postgres-commercial`). The estimate is the CI-9
 * per-file seconds the shard budget sums; a general shard's files must carry
 * one. package.json runs a suite through `test/helpers/run-postgres-suite.ts
 * <id>`, reachability-producers.ts takes each producer's argv from here, and the
 * hygiene and reachability tests check the tree against it, so adding or moving
 * a PostgreSQL test file edits that file only and no shared list.
 *
 * Every `test/postgres/**\/*.test.ts` file must carry exactly one tag; a file
 * elsewhere (the page budget) may carry one to join a PostgreSQL suite.
 */
export const POSTGRES_SUITE_TAG_PATTERN =
  /^\/\/ postgres-suite: ([a-z0-9-]+)(?: \(estimate (\d+) s\))?[ \t]*$/gmu;
const ANY_TAG_PATTERN = /^\s*\/\/\s*postgres-suite\b.*$/gmu;

export const POSTGRES_TEST_PATTERN = 'test/postgres/**/*.test.ts';
const TAGGABLE_PATTERNS = [
  POSTGRES_TEST_PATTERN,
  'test/performance/**/*.test.ts',
];

export interface PostgresSuiteMember {
  readonly file: string;
  readonly suite: string;
  readonly seconds?: number;
}

/** Pure: the one tag a file's source declares, or a refusal naming the file. */
export function parsePostgresSuiteTag(
  file: string,
  source: string,
  required: boolean,
): PostgresSuiteMember | undefined {
  const loose = [...source.matchAll(ANY_TAG_PATTERN)];
  const strict = [...source.matchAll(POSTGRES_SUITE_TAG_PATTERN)];
  if (loose.length !== strict.length) {
    throw new Error(
      `POSTGRES_SUITE_TAG_MALFORMED: ${file} has a postgres-suite line that is not exactly "// postgres-suite: <producer-id> (estimate <seconds> s)"`,
    );
  }
  if (strict.length > 1) {
    throw new Error(
      `POSTGRES_SUITE_TAG_DUPLICATE: ${file} names ${String(strict.length)} suites; a file runs in exactly one`,
    );
  }
  const match = strict[0];
  if (match !== undefined && match.index !== 0) {
    throw new Error(
      `POSTGRES_SUITE_TAG_NOT_FIRST: ${file} has its postgres-suite tag below line 1; it must be the file's first line`,
    );
  }
  if (match === undefined) {
    if (!required) return undefined;
    throw new Error(
      `POSTGRES_SUITE_TAG_MISSING: ${file} runs in no PostgreSQL suite; add "// postgres-suite: postgres-<n> (estimate <seconds> s)" as its first line (pick a shard with room: pnpm preflight names any shard over budget)`,
    );
  }
  const suite = match[1]!;
  const seconds = match[2] === undefined ? undefined : Number(match[2]);
  if (/^postgres-\d+$/u.test(suite) && seconds === undefined) {
    throw new Error(
      `POSTGRES_SUITE_TAG_NO_ESTIMATE: ${file} joins general shard ${suite} without "(estimate <seconds> s)"; the shard budget sums it`,
    );
  }
  return seconds === undefined ? { file, suite } : { file, suite, seconds };
}

// The repository root, found from the working directory (a Playwright config
// imports the producers from apps/web).
function findRoot(start: string): string {
  let current = resolve(start);
  for (;;) {
    if (existsSync(resolve(current, 'pnpm-workspace.yaml'))) return current;
    const parent = dirname(current);
    if (parent === current) throw new Error('repository root not found');
    current = parent;
  }
}

/** Every tagged file, sorted by path, test/postgres before any other directory. */
export function readPostgresSuiteMembers(
  root: string = findRoot(process.cwd()),
): PostgresSuiteMember[] {
  const files = new Set<string>();
  for (const pattern of TAGGABLE_PATTERNS) {
    for (const path of globSync(pattern, { cwd: root })) {
      files.add(relative(root, resolve(root, path)).split('\\').join('/'));
    }
  }
  const members: PostgresSuiteMember[] = [];
  for (const file of files) {
    const member = parsePostgresSuiteTag(
      file,
      readFileSync(resolve(root, file), 'utf8'),
      file.startsWith('test/postgres/'),
    );
    if (member !== undefined) members.push(member);
  }
  return members.sort(comparePostgresSuiteFiles);
}

export function comparePostgresSuiteFiles(
  left: { readonly file: string },
  right: { readonly file: string },
): number {
  const leftOutside = !left.file.startsWith('test/postgres/');
  const rightOutside = !right.file.startsWith('test/postgres/');
  if (leftOutside !== rightOutside) return leftOutside ? 1 : -1;
  return left.file < right.file ? -1 : left.file > right.file ? 1 : 0;
}

let cached: PostgresSuiteMember[] | undefined;

/** The files suite `id` runs, in run order. Empty for an id nothing names. */
export function postgresSuiteFiles(id: string): string[] {
  cached ??= readPostgresSuiteMembers();
  return cached.filter(({ suite }) => suite === id).map(({ file }) => file);
}

/**
 * CI-SPEED-1: every general shard number some tag names, ascending. The
 * producers, package scripts, run-matrix.sh and the ci.yml matrix all follow
 * this set (scripts/postgres-shards.mjs, regenerated by regen-shared).
 */
export function postgresGeneralShardNumbers(): number[] {
  cached ??= readPostgresSuiteMembers();
  return [
    ...new Set(
      cached.flatMap(({ suite }) => {
        const match = /^postgres-(\d+)$/u.exec(suite);
        return match ? [Number(match[1])] : [];
      }),
    ),
  ].sort((a, b) => a - b);
}

/** The CI-9 estimate map the shard budget reads, from the same tags. */
export function postgresSuiteEstimates(
  members: readonly PostgresSuiteMember[] = (cached ??=
    readPostgresSuiteMembers()),
): Record<string, number> {
  return Object.fromEntries(
    members.flatMap(({ file, seconds }) =>
      seconds === undefined ? [] : [[file, seconds] as const],
    ),
  );
}
