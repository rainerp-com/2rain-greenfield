import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';

import {
  readCompiledRelease,
  writeCompiledRelease,
} from '../../apps/web/scripts/compiled-release-files.js';
import {
  oversizedFileProblems,
  TRACKED_FILE_LIMIT_BYTES,
  trackedFileSizes,
} from '../../scripts/tracked-file-sizes.mjs';

/**
 * RELEASE-SIZE-1: the compiled lineage is one immutable file per release plus
 * an index, read through one loader that refuses a directory that is not
 * exactly its index.
 */
const RELEASE = 'apps/web/release/app.compiled';
/** The last commit that held the lineage as one file (98.4 MiB). */
const SINGLE_FILE =
  'b8c587ad38a7f4c29eb18e35db430eeaa8298780:apps/web/release/app.compiled.json';

interface Release {
  readonly releaseRoot: string;
}

const small = (count: number) => ({
  applications: Array.from({ length: count }, (_, index) => ({
    releaseRoot: String(index + 1).repeat(64),
    artifacts: [{ kind: 'contentAddressedArtifact', b: index, a: 'x' }],
  })),
  bootstrap: { releaseRoot: 'b'.repeat(64), artifacts: [] },
  schemaVersion: 'northstar.web:compiled-application-release/v2',
});

function directoryFor(t: TestContext): string {
  const parent = mkdtempSync(join(tmpdir(), 'compiled-release-'));
  t.after(() => rmSync(parent, { force: true, recursive: true }));
  return join(parent, 'app.compiled');
}

/** The file of the release whose root repeats `digit`. */
function partOf(directory: string, digit: string): string {
  const file = readdirSync(directory).find(
    (name) =>
      name !== 'index.json' &&
      readFileSync(join(directory, name), 'utf8').includes(digit.repeat(64)),
  );
  assert.ok(file);
  return file;
}

test('RELEASE-SIZE-1: the recorded files load to exactly the object the single file parsed to', (t) => {
  const single = JSON.parse(
    execFileSync('git', ['show', SINGLE_FILE], {
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
    }),
  ) as { applications: Release[]; bootstrap: Release; schemaVersion: string };
  assert.equal(single.applications.length, 15);

  // The layout loses nothing: stringified, so member order counts too.
  const directory = directoryFor(t);
  writeCompiledRelease(directory, single);
  assert.ok(
    JSON.stringify(readCompiledRelease(directory)) === JSON.stringify(single),
    'the single file survives the layout unchanged',
  );

  // The committed lineage starts with those same 15 releases. Once ADR-0066
  // re-baselines it, that history is gone by decision and only the round trip
  // above remains.
  const committed = readCompiledRelease(RELEASE) as typeof single;
  const head = single.applications.at(-1)!.releaseRoot;
  if (!committed.applications.some((entry) => entry.releaseRoot === head)) {
    t.diagnostic('the lineage was re-baselined; only the layout was checked');
    return;
  }
  assert.ok(
    JSON.stringify({
      ...committed,
      applications: committed.applications.slice(0, 15),
    }) === JSON.stringify(single),
    'the committed lineage begins with the single file’s lineage',
  );
});

test('RELEASE-SIZE-1: an altered part is refused', (t) => {
  const directory = directoryFor(t);
  writeCompiledRelease(directory, small(2));
  const part = join(directory, partOf(directory, '1'));
  writeFileSync(part, readFileSync(part, 'utf8').replace('"x"', '"y"'));
  assert.throws(
    () => void readCompiledRelease(directory),
    /part [0-9a-f]{64}\.json was altered/u,
  );
  // Recording the lineage again does not adopt the altered file either.
  assert.throws(
    () => writeCompiledRelease(directory, small(2)),
    /was altered/u,
  );
});

test('RELEASE-SIZE-1: a missing part is refused', (t) => {
  const directory = directoryFor(t);
  writeCompiledRelease(directory, small(2));
  rmSync(join(directory, partOf(directory, '1')));
  assert.throws(
    () => void readCompiledRelease(directory),
    /part [0-9a-f]{64}\.json is missing/u,
  );
});

test('RELEASE-SIZE-1: a file the index does not list is refused', (t) => {
  const directory = directoryFor(t);
  writeCompiledRelease(directory, small(2));
  writeFileSync(join(directory, `${'0'.repeat(64)}.json`), '{}\n');
  assert.throws(
    () => void readCompiledRelease(directory),
    /the index does not list 0{64}\.json/u,
  );
});

test('RELEASE-SIZE-1: an index that is not the versioned shape, repeats a part or misnames a release is refused', (t) => {
  const directory = directoryFor(t);
  writeCompiledRelease(directory, small(2));
  const path = join(directory, 'index.json');
  const index = JSON.parse(readFileSync(path, 'utf8')) as {
    applications: { releaseRoot: string; sha256: string }[];
  };
  const [first, second] = index.applications as [
    { releaseRoot: string; sha256: string },
    { releaseRoot: string; sha256: string },
  ];
  const cases: readonly [unknown, RegExp][] = [
    [{ ...index, note: 'x' }, /not the versioned shape/u],
    [{ ...index, schemaVersion: 'v0' }, /not the versioned shape/u],
    [{ ...index, applications: [] }, /not the versioned shape/u],
    [
      {
        ...index,
        applications: [{ ...first, sha256: '../app.authored' }, second],
      },
      /not the versioned shape/u,
    ],
    [
      { ...index, applications: [first, second, second] },
      /lists a part twice/u,
    ],
    [
      {
        ...index,
        applications: [{ ...first, releaseRoot: second.releaseRoot }, second],
      },
      /is not release 2{64}/u,
    ],
  ];
  for (const [value, problem] of cases) {
    writeFileSync(path, JSON.stringify(value));
    assert.throws(() => void readCompiledRelease(directory), problem);
  }
  writeFileSync(path, JSON.stringify(index));
  assert.deepEqual(readCompiledRelease(directory), small(2));
});

test('RELEASE-SIZE-1: a change adds one file and leaves the recorded ones untouched; a re-baseline removes what it drops', (t) => {
  const directory = directoryFor(t);
  writeCompiledRelease(directory, small(2));
  const before = readdirSync(directory).filter((name) => name !== 'index.json');
  const times = before.map(
    (name) => statSync(join(directory, name), { bigint: true }).mtimeNs,
  );
  writeCompiledRelease(directory, small(3));
  const after = readdirSync(directory).filter((name) => name !== 'index.json');
  assert.equal(after.length, before.length + 1);
  assert.ok(before.every((name) => after.includes(name)));
  assert.deepEqual(
    before.map(
      (name) => statSync(join(directory, name), { bigint: true }).mtimeNs,
    ),
    times,
  );

  const rebaselined = {
    application: small(1).applications[0],
    bootstrap: small(1).bootstrap,
    schemaVersion: 'northstar.web:compiled-application-release/v1',
  };
  writeCompiledRelease(directory, rebaselined);
  assert.equal(readdirSync(directory).length, 3);
  assert.equal(
    JSON.stringify(readCompiledRelease(directory)),
    JSON.stringify(rebaselined),
  );
  assert.throws(
    () =>
      writeCompiledRelease(directory, { ...small(1), schemaVersion: 'other' }),
    /envelope is invalid/u,
  );
});

test('RELEASE-SIZE-1: no file in the repository approaches the size GitHub refuses', () => {
  const files = trackedFileSizes();
  assert.ok(files.some((file) => file.path === `${RELEASE}/index.json`));
  assert.deepEqual(oversizedFileProblems(files), []);
  // The limit leaves room to react, and the old single file would have failed.
  assert.ok(TRACKED_FILE_LIMIT_BYTES * 2 < 100 * 1024 * 1024);
  assert.match(
    oversizedFileProblems([{ path: 'big.json', bytes: 103_190_387 }])[0] ?? '',
    /^big\.json is 98\.4 MiB\. Files in this repository stay under 25 MiB, because GitHub refuses/u,
  );
});
