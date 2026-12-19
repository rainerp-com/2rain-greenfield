import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test, { type TestContext } from 'node:test';

import {
  readCompiledRelease,
  removeUnlistedReleaseFiles,
  writeCompiledRelease,
} from '../../apps/web/scripts/compiled-release-files.js';
import {
  CURRENT_POLICY_BINDINGS_FILE,
  CURRENT_POLICY_BINDINGS_VERSION,
  UNBOUND_PERMISSION_ACKNOWLEDGEMENT_FILE,
  UNBOUND_PERMISSION_ACKNOWLEDGEMENT_VERSION,
} from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { parseNormalizedApplicationPackageJson } from '../../packages/canonical-model/src/index.js';
import { authoredFixture, normalizedBytes } from '../compiler/helpers.js';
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
/**
 * SHA-256 of `JSON.stringify(JSON.parse(file))` for app.compiled.json, the 98.4
 * MiB single file, measured at b8c587ad3, the last commit that held it.
 */
const SINGLE_FILE_OBJECT_SHA256 =
  '4b04e8f94f7dd72a532aaa539e076d24e2d01bcc6bb0f454c7841f1a0732cd3b';
const SINGLE_FILE_RELEASES = 15;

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

/** The file of the release whose root repeats `digit` (or is it, once). */
function partOf(directory: string, digit: string, times = 64): string {
  const file = readdirSync(directory).find(
    (name) =>
      name !== 'index.json' &&
      readFileSync(join(directory, name), 'utf8').includes(digit.repeat(times)),
  );
  assert.ok(file);
  return file;
}

test('RELEASE-SIZE-1: the recorded files load to exactly the object the single file parsed to', () => {
  const committed = readCompiledRelease(RELEASE) as {
    applications: Release[];
  };
  // Later releases are appended, so the single file's object is the committed
  // envelope cut to the releases that existed then. Stringified without sorting
  // keys: the release script compares member order too.
  assert.equal(
    createHash('sha256')
      .update(
        JSON.stringify({
          ...committed,
          applications: committed.applications.slice(0, SINGLE_FILE_RELEASES),
        }),
      )
      .digest('hex'),
    SINGLE_FILE_OBJECT_SHA256,
    'the first 15 recorded releases are no longer the ones app.compiled.json held. A change to the application only appends a release, so a recorded one was altered, dropped or reordered: restore apps/web/release/app.compiled from git. Only a deliberate ADR-0066 re-baseline discards that history; its commit removes this test and says so.',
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
  assert.equal(
    JSON.stringify(readCompiledRelease(directory)),
    JSON.stringify(small(2)),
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

test('RELEASE-SIZE-1: the build removes leftover release files only, and only beside an intact lineage', (t) => {
  const directory = directoryFor(t);
  writeCompiledRelease(directory, small(2));
  const index = join(directory, 'index.json');
  const valid = readFileSync(index, 'utf8');
  const leftover = `${'0'.repeat(64)}.json`;
  writeFileSync(join(directory, leftover), '{}\n');
  const refuses = (problem: RegExp) => {
    const before = readdirSync(directory).sort();
    for (const attempt of [
      () => void removeUnlistedReleaseFiles(directory),
      () => void readCompiledRelease(directory),
    ]) {
      assert.throws(attempt, problem);
      assert.deepEqual(readdirSync(directory).sort(), before);
    }
  };

  // A conflicted, half-written or misshapen index decides nothing.
  for (const broken of [
    `<<<<<<< HEAD\n${valid}=======\n${valid}>>>>>>> main\n`,
    valid.slice(0, valid.length / 2),
    '{}\n',
  ]) {
    writeFileSync(index, broken);
    refuses(
      /not valid JSON; in a merge, take one side|not the versioned shape/u,
    );
    assert.throws(
      () => writeCompiledRelease(directory, small(1)),
      /not valid JSON|not the versioned shape/u,
    );
    assert.ok(existsSync(join(directory, leftover)));
  }
  writeFileSync(index, valid);

  // Nor does a lineage with an altered or missing file.
  const part = join(directory, partOf(directory, '1'));
  const bytes = readFileSync(part, 'utf8');
  writeFileSync(part, bytes.replace('"x"', '"y"'));
  assert.throws(() => removeUnlistedReleaseFiles(directory), /was altered/u);
  rmSync(part);
  assert.throws(() => removeUnlistedReleaseFiles(directory), /is missing/u);
  writeFileSync(part, bytes);
  assert.ok(existsSync(join(directory, leftover)));

  // Any other file is a person's to delete, and is named.
  for (const name of [
    'notes.txt',
    `${'A'.repeat(64)}.json`,
    `${'0'.repeat(63)}.json`,
    `${'0'.repeat(64)}.json.bak`,
  ]) {
    writeFileSync(join(directory, name), '{}\n');
    assert.throws(
      () => removeUnlistedReleaseFiles(directory),
      (error: Error) =>
        error.message.includes(`${name} is not a release file; delete it`),
    );
    assert.throws(
      () => void readCompiledRelease(directory),
      (error: Error) => error.message.includes(name),
    );
    assert.throws(
      () => writeCompiledRelease(directory, small(1)),
      /is not a release file; delete it/u,
    );
    assert.ok(existsSync(join(directory, leftover)));
    rmSync(join(directory, name));
  }

  assert.deepEqual(removeUnlistedReleaseFiles(directory), [leftover]);
  assert.deepEqual(readCompiledRelease(directory), small(2));
  assert.deepEqual(removeUnlistedReleaseFiles(directory), []);
});

test('RELEASE-SIZE-1: after a merge that leaves a release file behind, --check refuses and removes nothing, and the build recovers', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'compiled-release-merge-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const release = join(root, 'apps/web/release');
  const directory = join(release, 'app.compiled');
  const authoredPath = join(release, 'app.authored.json');
  const git = (...args: string[]) =>
    spawnSync(
      'git',
      [
        '-c',
        'user.name=test',
        '-c',
        'user.email=test@example.invalid',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd: root, encoding: 'utf8' },
    );
  const mustGit = (...args: string[]) => {
    const run = git(...args);
    assert.equal(run.status, 0, `${args.join(' ')}: ${run.stderr}`);
  };
  const script = (...args: string[]) =>
    spawnSync(
      process.execPath,
      [
        '--import',
        'tsx',
        resolve('apps/web/scripts/compile-app-release.ts'),
        ...args,
      ],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          NORTH_STAR_APP_AUTHORED_PATH: authoredPath,
          NORTH_STAR_APP_COMPILED_PATH: directory,
        },
      },
    );
  const build = () => {
    const run = script();
    assert.equal(run.status, 0, run.stderr);
    return run.stdout;
  };
  const roots = () =>
    (
      readCompiledRelease(directory) as { applications: Release[] }
    ).applications.map((entry) => entry.releaseRoot);
  const files = () => readdirSync(directory).sort();
  const commit = (message: string) => {
    mustGit('add', 'apps/web/release');
    mustGit('commit', '-q', '-m', message);
  };
  /** Relabels one definition; the two branches edit lines far apart. */
  const relabel = (family: 'fields' | 'surfaces', label: string) => {
    const authored = JSON.parse(readFileSync(authoredPath, 'utf8')) as Record<
      typeof family,
      { label: string }[]
    >;
    authored[family].at(-1)!.label = label;
    writeFileSync(authoredPath, `${JSON.stringify(authored, null, 2)}\n`);
  };

  // A small application, one release recorded.
  mkdirSync(release, { recursive: true });
  const authored = authoredFixture('vertical-v1');
  writeFileSync(authoredPath, `${JSON.stringify(authored, null, 2)}\n`);
  const census = parseNormalizedApplicationPackageJson(
    normalizedBytes(authored),
  );
  const { packageId } = census.package;
  writeFileSync(
    join(release, UNBOUND_PERMISSION_ACKNOWLEDGEMENT_FILE),
    JSON.stringify({
      header: ['RELEASE-SIZE-1 merge fixture'],
      packages: {
        [packageId]: census.permissions.map((permission) => ({
          permissionId: permission.permissionId,
          resource: permission.resource.targetId,
        })),
      },
      schemaVersion: UNBOUND_PERMISSION_ACKNOWLEDGEMENT_VERSION,
    }),
  );
  writeFileSync(
    join(release, CURRENT_POLICY_BINDINGS_FILE),
    JSON.stringify({
      packages: { [packageId]: [] },
      schemaVersion: CURRENT_POLICY_BINDINGS_VERSION,
    }),
  );
  mustGit('init', '-q', '-b', 'main');
  build();
  commit('base');

  // The lane and main each add one release.
  mustGit('checkout', '-q', '-b', 'lane');
  relabel('fields', 'Renamed by the lane');
  build();
  const laneHead = roots().at(-1)!;
  commit('lane');
  mustGit('checkout', '-q', 'main');
  relabel('surfaces', 'Renamed on main');
  build();
  const mainRoots = roots();
  commit('main');
  mustGit('checkout', '-q', 'lane');
  assert.notEqual(git('merge', 'main').status, 0);
  assert.equal(
    git('diff', '--name-only', '--diff-filter=U').stdout.trim(),
    'apps/web/release/app.compiled/index.json',
  );

  // The conflicted index is refused by both modes before anything is removed.
  const merged = files();
  for (const run of [
    script('--check'),
    script(),
    script('--pre-tenant-rebaseline'),
  ]) {
    assert.notEqual(run.status, 0);
    assert.match(
      run.stderr,
      /index\.json is not valid JSON; in a merge, take one side/u,
    );
    assert.deepEqual(files(), merged);
  }

  // Preflight's remedy, with this repository's main.
  mustGit('checkout', 'main', '--', 'apps/web/release/app.compiled');
  const leftover = partOf(directory, laneHead, 1);
  const check = script('--check');
  assert.notEqual(check.status, 0);
  // Stale or not, the leftover file itself is what --check refuses.
  assert.ok(
    check.stderr.includes(`the index does not list ${leftover}`),
    `--check must refuse a leftover release file: ${check.stderr}`,
  );
  assert.deepEqual(files(), merged, '--check removed a file');

  assert.ok(build().includes(`REMOVED_UNLISTED_RELEASE_FILE ${leftover}\n`));
  assert.ok(!existsSync(join(directory, leftover)));
  assert.deepEqual(roots().slice(0, -1), mainRoots);
  assert.ok(!mainRoots.includes(roots().at(-1)!));
  assert.equal(script('--check').status, 0);
  assert.equal(build(), '');
});

test('RELEASE-SIZE-1: a leftover single-file path in the build setting is refused by name', (t) => {
  const old = `${directoryFor(t)}.json`;
  const run = spawnSync(
    process.execPath,
    ['--import', 'tsx', 'apps/web/scripts/compile-app-release.ts'],
    {
      encoding: 'utf8',
      env: { ...process.env, NORTH_STAR_APP_COMPILED_PATH: old },
    },
  );
  assert.notEqual(run.status, 0);
  assert.ok(
    run.stderr.includes(
      `NORTH_STAR_APP_COMPILED_PATH is ${old}, the old single release file. Set it to the release directory instead: ${old.slice(0, -'.json'.length)}`,
    ),
    run.stderr,
  );
  assert.ok(!existsSync(old));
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
