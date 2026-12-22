import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
  type Stats,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';

/**
 * The compiled first-party lineage on disk (RELEASE-SIZE-1): a directory with
 * one immutable file per recorded release, named by the SHA-256 of its bytes,
 * and an `index.json` that lists them in lineage order. A single file holding
 * the whole lineage reached GitHub's 100 MiB refusal.
 *
 * `readCompiledRelease` is the only reader and returns exactly the envelope the
 * single file parsed to, key order included. It refuses a directory that is not
 * exactly its index: a missing, altered, unlisted or repeated file. It proves
 * the files agree with each other and nothing more; every release check
 * (`parseCompiledApplication`, `check:app-release`, activation) runs on the
 * returned envelope as before.
 */
export const COMPILED_RELEASE_INDEX_FILE = 'index.json' as const;
export const COMPILED_RELEASE_INDEX_VERSION =
  'northstar.web:compiled-application-release-index/v1' as const;
const ENVELOPE_V1 = 'northstar.web:compiled-application-release/v1' as const;
const ENVELOPE_V2 = 'northstar.web:compiled-application-release/v2' as const;

/** A refusal whose text names only paths and digests, so it is safe to print. */
export class CompiledReleaseRefusal extends Error {
  override readonly name = 'CompiledReleaseRefusal';
}

export interface PartReference {
  readonly releaseRoot: string;
  readonly sha256: string;
}

export interface ReleaseIndex {
  readonly applications: readonly PartReference[];
  readonly bootstrap: PartReference;
  readonly envelopeVersion: typeof ENVELOPE_V1 | typeof ENVELOPE_V2;
}

/**
 * The compiled application envelope recorded in `directory`. `any`, as
 * `JSON.parse` returns it: callers narrow or parse it exactly as they did.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function readCompiledRelease(directory: string): any {
  const index = readReleaseIndex(directory);
  const references = [index.bootstrap, ...index.applications];
  const listed = new Set(references.map(partFile));
  const present = new Set(readdirSync(directory));
  const missing = [...listed].filter((file) => !present.has(file));
  if (missing.length > 0) {
    refuse(
      directory,
      `part ${missing.join(', ')} is missing; restore it from git`,
    );
  }
  const unlisted = [...present].filter(
    (file) => file !== COMPILED_RELEASE_INDEX_FILE && !listed.has(file),
  );
  if (unlisted.length > 0) {
    refuse(
      directory,
      `the index does not list ${unlisted.join(', ')}; in a merge take main's side (${takeMainsSide(directory)}) and run build:app-release, which removes your branch's leftover; otherwise delete it`,
    );
  }
  const bootstrap = readPart(directory, index.bootstrap);
  const applications = index.applications.map((reference) =>
    readPart(directory, reference),
  );
  // Key order is the single file's: the release script compares the stringified
  // envelope with the one it recompiles.
  return index.envelopeVersion === ENVELOPE_V1
    ? {
        application: applications[0],
        bootstrap,
        schemaVersion: index.envelopeVersion,
      }
    : { applications, bootstrap, schemaVersion: index.envelopeVersion };
}

/**
 * Removes the release files the index does not list and returns their names.
 * Only the build calls it, before it reads: a merge that takes one side's index
 * leaves the other side's file behind, and so does a build that was stopped.
 * Nothing is removed unless the index is valid, every release it lists is
 * intact, the leftovers are all files named as release files are, and main
 * (asked through `recordedOnMain`) records none of them: a leftover of main's
 * means the merge took the wrong side, and removing it would drop its release.
 */
export function removeUnlistedReleaseFiles(
  directory: string,
  recordedOnMain: (
    directory: string,
    files: readonly string[],
  ) => readonly string[],
): readonly string[] {
  const index = readReleaseIndex(directory);
  const listed = new Set(
    [index.bootstrap, ...index.applications].map((reference) => {
      if (!existsSync(join(directory, partFile(reference)))) {
        refuse(
          directory,
          `part ${partFile(reference)} is missing; restore it from git`,
        );
      }
      readPart(directory, reference);
      return partFile(reference);
    }),
  );
  refuseForeignFiles(directory);
  const unlisted = readdirSync(directory).filter(
    (file) => file !== COMPILED_RELEASE_INDEX_FILE && !listed.has(file),
  );
  const mains = recordedOnMain(directory, unlisted);
  if (mains.length > 0) {
    refuse(
      directory,
      `origin/main records ${mains.join(', ')} and the index does not list it, so the merge took the wrong side; take main's side (${takeMainsSide(directory)}) and run build:app-release. Only if this branch deliberately re-baselined (ADR-0066): run build:app-release -- --pre-tenant-rebaseline again and put "Re-baseline: <reason>" in that commit's message`,
    );
  }
  for (const file of unlisted) rmSync(join(directory, file));
  return unlisted;
}

/**
 * Where an environment variable says the release is. The old single file's
 * path is refused by name: the variable now names the directory.
 */
export function compiledReleaseDirectoryFrom(
  variable: 'NORTH_STAR_APP_COMPILED_PATH' | 'STAFF_COMPILED_APPLICATION_FILE',
): string | undefined {
  const value = process.env[variable];
  if (value === undefined) return undefined;
  const found = statIfReadable(value);
  if (found?.isDirectory()) return value;
  // A database URL or a connection string pasted here by mistake is not shown.
  if (!/^[\p{L}\p{N}_.\-+,~/ ]+$/u.test(value)) {
    throw new CompiledReleaseRefusal(
      `${variable} does not name a directory, and its value is not a plain path, so it is not shown. Set it to the release directory, for example apps/web/release/app.compiled`,
    );
  }
  if (found?.isFile() || value.endsWith('.json')) {
    throw new CompiledReleaseRefusal(
      `${variable} is ${value}, the old single release file. Set it to the release directory instead: ${join(dirname(value), basename(value) === 'index.json' ? '' : 'app.compiled')}`,
    );
  }
  return value;
}

/**
 * Records `envelope` in `directory`. A release already recorded keeps its file
 * untouched; files of releases the envelope no longer holds (a truncation or a
 * re-baseline) are removed, so what is left is exactly the index.
 */
export function writeCompiledRelease(
  directory: string,
  envelope: unknown,
): void {
  const { applications, bootstrap, envelopeVersion } = envelopeParts(envelope);
  mkdirSync(directory, { recursive: true });
  // Refuse before anything is written or removed: a conflicted index, or a file
  // that is not a release file, is a person's to resolve.
  if (existsSync(join(directory, COMPILED_RELEASE_INDEX_FILE))) {
    readReleaseIndex(directory);
  }
  refuseForeignFiles(directory);
  const record = (release: unknown): PartReference => {
    const text = `${JSON.stringify(release, null, 2)}\n`;
    const reference = { releaseRoot: rootOf(release), sha256: sha256(text) };
    const path = join(directory, partFile(reference));
    if (!existsSync(path)) writeFileSync(path, text);
    return reference;
  };
  const index = {
    schemaVersion: COMPILED_RELEASE_INDEX_VERSION,
    envelopeVersion,
    bootstrap: record(bootstrap),
    applications: applications.map(record),
  };
  writeFileSync(
    join(directory, COMPILED_RELEASE_INDEX_FILE),
    `${JSON.stringify(index, null, 2)}\n`,
  );
  const keep = new Set([
    COMPILED_RELEASE_INDEX_FILE,
    ...[index.bootstrap, ...index.applications].map(partFile),
  ]);
  for (const file of readdirSync(directory)) {
    if (!keep.has(file)) rmSync(join(directory, file));
  }
  // What was written must load: an existing part that was altered on disk is
  // refused here rather than by the next reader.
  readCompiledRelease(directory);
}

/** Undefined instead of an error: the error's text would show the value. */
function statIfReadable(path: string): Stats | undefined {
  try {
    return statSync(path, { throwIfNoEntry: false });
  } catch {
    return undefined;
  }
}

function readPart(directory: string, reference: PartReference): unknown {
  const bytes = readFileSync(join(directory, partFile(reference)));
  if (sha256(bytes) !== reference.sha256) {
    refuse(
      directory,
      `part ${partFile(reference)} was altered; restore it from git`,
    );
  }
  const release = JSON.parse(bytes.toString('utf8')) as unknown;
  if (rootOf(release) !== reference.releaseRoot) {
    refuse(
      directory,
      `part ${partFile(reference)} is not release ${reference.releaseRoot}`,
    );
  }
  return release;
}

/** The index of `directory`: the versioned shape, each part listed once. */
export function readReleaseIndex(directory: string): ReleaseIndex {
  let text: string;
  try {
    text = readFileSync(join(directory, COMPILED_RELEASE_INDEX_FILE), 'utf8');
  } catch {
    return refuse(
      directory,
      'it is not a directory holding a readable index.json',
    );
  }
  return parseReleaseIndex(directory, text);
}

/** As `readReleaseIndex`, for an index read from elsewhere, such as a commit. */
export function parseReleaseIndex(
  directory: string,
  text: string,
): ReleaseIndex {
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch {
    return refuse(
      directory,
      `index.json is not valid JSON; in a merge take main's side (${takeMainsSide(directory)}) and run build:app-release, otherwise restore it from git`,
    );
  }
  if (
    !isRecord(value) ||
    Object.keys(value).sort().join(',') !==
      'applications,bootstrap,envelopeVersion,schemaVersion' ||
    value.schemaVersion !== COMPILED_RELEASE_INDEX_VERSION ||
    (value.envelopeVersion !== ENVELOPE_V1 &&
      value.envelopeVersion !== ENVELOPE_V2) ||
    !isPartReference(value.bootstrap) ||
    !Array.isArray(value.applications) ||
    value.applications.length === 0 ||
    (value.envelopeVersion === ENVELOPE_V1 &&
      value.applications.length !== 1) ||
    !value.applications.every(isPartReference)
  ) {
    return refuse(
      directory,
      'the index is not the versioned shape; restore it from git',
    );
  }
  const references = [value.bootstrap, ...value.applications];
  if (new Set(references.map(partFile)).size !== references.length) {
    return refuse(directory, 'the index lists a part twice');
  }
  return {
    applications: value.applications,
    bootstrap: value.bootstrap,
    envelopeVersion: value.envelopeVersion,
  };
}

function envelopeParts(envelope: unknown): {
  readonly applications: readonly unknown[];
  readonly bootstrap: unknown;
  readonly envelopeVersion: typeof ENVELOPE_V1 | typeof ENVELOPE_V2;
} {
  if (isRecord(envelope)) {
    const keys = Object.keys(envelope).sort().join(',');
    const { application, applications, bootstrap, schemaVersion } = envelope;
    if (
      schemaVersion === ENVELOPE_V1 &&
      keys === 'application,bootstrap,schemaVersion'
    ) {
      return {
        applications: [application],
        bootstrap,
        envelopeVersion: schemaVersion,
      };
    }
    if (
      schemaVersion === ENVELOPE_V2 &&
      keys === 'applications,bootstrap,schemaVersion' &&
      Array.isArray(applications) &&
      applications.length > 0
    ) {
      return { applications, bootstrap, envelopeVersion: schemaVersion };
    }
  }
  throw new TypeError('compiled application release envelope is invalid');
}

function rootOf(release: unknown): string {
  if (!isRecord(release) || typeof release.releaseRoot !== 'string') {
    throw new TypeError('compiled release has no release root');
  }
  return release.releaseRoot;
}

function partFile(reference: PartReference): string {
  return `${reference.sha256}.json`;
}

function sha256(bytes: string | Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Main's, never "one side": the other side drops a release main recorded. */
function takeMainsSide(directory: string): string {
  return `git checkout origin/main -- ${directory}`;
}

function refuse(directory: string, problem: string): never {
  throw new CompiledReleaseRefusal(
    `compiled application release at ${directory} is refused: ${problem}`,
  );
}

/** Anything that is neither the index nor a file named as a release file is. */
function refuseForeignFiles(directory: string): void {
  const foreign = readdirSync(directory, { withFileTypes: true })
    .filter(
      (entry) =>
        !entry.isFile() ||
        (entry.name !== COMPILED_RELEASE_INDEX_FILE &&
          !/^[0-9a-f]{64}\.json$/u.test(entry.name)),
    )
    .map((entry) => entry.name);
  if (foreign.length > 0) {
    refuse(directory, `${foreign.join(', ')} is not a release file; delete it`);
  }
}

function isPartReference(value: unknown): value is PartReference {
  return (
    isRecord(value) &&
    Object.keys(value).sort().join(',') === 'releaseRoot,sha256' &&
    typeof value.releaseRoot === 'string' &&
    typeof value.sha256 === 'string' &&
    /^[0-9a-f]{64}$/u.test(value.sha256)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
