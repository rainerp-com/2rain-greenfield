import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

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

interface PartReference {
  readonly releaseRoot: string;
  readonly sha256: string;
}

interface ReleaseIndex {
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
  const index = readIndex(directory);
  const references = [index.bootstrap, ...index.applications];
  const listed = new Set(references.map(partFile));
  const present = new Set(readdirSync(directory));
  const missing = [...listed].filter((file) => !present.has(file));
  if (missing.length > 0) {
    refuse(directory, `part ${missing.join(', ')} is missing`);
  }
  const unlisted = [...present].filter(
    (file) => file !== COMPILED_RELEASE_INDEX_FILE && !listed.has(file),
  );
  if (unlisted.length > 0) {
    refuse(directory, `the index does not list ${unlisted.join(', ')}`);
  }
  if (listed.size !== references.length) {
    refuse(directory, 'the index lists a part twice');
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
    if (!keep.has(file) && /^[0-9a-f]{64}\.json$/u.test(file)) {
      rmSync(join(directory, file));
    }
  }
  // What was written must load: an existing part that was altered on disk, or a
  // foreign file, is refused here rather than by the next reader.
  readCompiledRelease(directory);
}

function readPart(directory: string, reference: PartReference): unknown {
  const bytes = readFileSync(join(directory, partFile(reference)));
  if (sha256(bytes) !== reference.sha256) {
    refuse(directory, `part ${partFile(reference)} was altered`);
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

function readIndex(directory: string): ReleaseIndex {
  const path = join(directory, COMPILED_RELEASE_INDEX_FILE);
  const value = JSON.parse(readFileSync(path, 'utf8')) as unknown;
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
    return refuse(directory, 'the index is not the versioned shape');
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

function refuse(directory: string, problem: string): never {
  throw new Error(
    `compiled application release at ${directory} is refused: ${problem}; restore the directory from git, or rebuild it with build:app-release`,
  );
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
