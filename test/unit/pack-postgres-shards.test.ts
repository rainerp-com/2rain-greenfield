// CI-SPEED-2: scripts/pack-postgres-shards.mjs assigns the general PostgreSQL
// shards from the file tags, deterministically, under the unchanged limits;
// and its tag parser refuses exactly what the producers' strict parser does.
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';

import {
  main,
  measuredSeconds,
  packGeneralShards,
  parseArguments,
  RUNS_TO_LOWER,
  STEP_SECONDS,
  tagChanges,
} from '../../scripts/pack-postgres-shards.mjs';
import {
  BUILD_GENERAL_FILES,
  checkMatrixSize,
  ciShardJobs,
  MATRIX_LIMIT,
  parseShardTag,
  type ShardTagMember,
} from '../../scripts/postgres-shards.mjs';
import { regenCiMatrix } from '../../scripts/regen-shared.mjs';
import { parsePostgresSuiteTag } from '../helpers/postgres-suites.js';

const LIMITS = { budgetSeconds: 480, singleFileShardCeilingSeconds: 1100 };
const f = (name: string) => `test/postgres/${name}.test.ts`;
const m = (name: string, number: number, seconds: number): ShardTagMember => ({
  file: f(name),
  number,
  seconds,
});
const layout = (members: readonly ShardTagMember[]) =>
  Object.fromEntries(members.map(({ file, number }) => [file, number]));

test('a valid layout is kept exactly, and packing is idempotent', () => {
  const members = [
    m('a', 1, 200),
    m('b', 1, 200),
    m('c', 2, 900),
    m('d', 3, 470),
  ];
  const once = packGeneralShards(members, LIMITS);
  assert.deepEqual(tagChanges(members, once.members), []);
  assert.equal(once.shardCount, 3);
  const twice = packGeneralShards(once.members, LIMITS);
  assert.deepEqual(twice.members, once.members);
});

test('gaps close and the shards keep their order', () => {
  const members = [m('a', 2, 100), m('b', 9, 100), m('c', 5, 100)];
  assert.deepEqual(layout(packGeneralShards(members, LIMITS).members), {
    [f('a')]: 1,
    [f('c')]: 2,
    [f('b')]: 3,
  });
});

test('a shard over the budget loses its fewest files, placed first fit', () => {
  // Shard 2 holds 300 + 150 + 100 = 550 s: the 100 s file is the shortest
  // whose leaving makes it fit; shard 1 (32 s of steps + 300) has room for it.
  const members = [
    m('one', 1, 300),
    m('big', 2, 300),
    m('mid', 2, 150),
    m('small', 2, 100),
    m('full', 3, 470),
  ];
  const packed = packGeneralShards(members, LIMITS);
  assert.deepEqual(
    tagChanges(members, packed.members).map(({ file }) => file),
    [f('small')],
  );
  assert.equal(layout(packed.members)[f('small')], 1);
  // Nowhere with room: a new shard at the end.
  const tight = packGeneralShards(
    [m('one', 1, 440), m('x', 2, 300), m('y', 2, 300)],
    LIMITS,
  );
  assert.deepEqual(layout(tight.members), {
    [f('one')]: 1,
    [f('x')]: 2,
    [f('y')]: 3,
  });
});

test('the steps a shard job runs count against its limit', () => {
  // 450 s fits the budget alone, but not beside shard 1's schema and locale steps.
  const members = [m('a', 1, 225), m('b', 1, 225), m('c', 2, 100)];
  const packed = packGeneralShards(members, LIMITS);
  assert.equal(225 + 225 + STEP_SECONDS.schemaAndLocale > 480, true);
  assert.equal(tagChanges(members, packed.members).length, 1);
  // The build file never moves; the shard that holds it pays the build.
  const build = BUILD_GENERAL_FILES[0]!;
  const withBuild: ShardTagMember[] = [
    m('z', 1, 10),
    { file: build, number: 2, seconds: 300 },
    m('other', 2, 170),
  ];
  const after = layout(packGeneralShards(withBuild, LIMITS).members);
  assert.equal(after[build], 2);
  assert.equal(after[f('other')], 1);
});

test('a single file over the ceiling is refused, never placed', () => {
  assert.throws(
    () => packGeneralShards([m('huge', 1, 1101)], LIMITS),
    /POSTGRES_SHARD_FILE_TOO_LONG/u,
  );
  assert.throws(
    () => packGeneralShards([m('huge', 1, 1090)], LIMITS),
    /POSTGRES_SHARD_FILE_TOO_LONG/u,
    'with shard 1 steps it passes the ceiling',
  );
});

test('measured seconds replace estimates; an unknown file is refused', () => {
  const members = [m('a', 1, 100), m('b', 1, 100)];
  const packed = packGeneralShards(members, LIMITS, {
    measured: { [f('a')]: 412.6 },
  });
  assert.deepEqual(
    packed.members.map(({ seconds }) => seconds),
    [413, 100],
  );
  assert.notEqual(
    layout(packed.members)[f('a')],
    layout(packed.members)[f('b')],
  );
  assert.throws(
    () => packGeneralShards(members, LIMITS, { measured: { [f('gone')]: 5 } }),
    /POSTGRES_SHARD_MEASURED_UNKNOWN/u,
  );
});

test('--repack is first-fit decreasing and deterministic', () => {
  const members = [
    m('a', 7, 400),
    m('b', 3, 300),
    m('c', 1, 170),
    m('d', 2, 70),
    m('e', 9, 60),
  ];
  const packed = packGeneralShards(members, LIMITS, { repack: true });
  assert.deepEqual(layout(packed.members), {
    [f('a')]: 1,
    [f('b')]: 2,
    [f('c')]: 2,
    [f('d')]: 3,
    [f('e')]: 3, // 400 + 32 + 60 passes 480 on shard 1
  });
  const shuffled = [...members].reverse();
  assert.deepEqual(
    packGeneralShards(shuffled, LIMITS, { repack: true }).members,
    packed.members,
  );
});

test('the shard parser refuses what the strict producer parser refuses (review L5)', () => {
  const lines = [
    '// postgres-suite: postgres-5 (estimate 60 s)\n',
    '// postgres-suite: postgres-5 (estimate 60 s)  \n',
    '// postgres-suite: postgres-5\n',
    '// postgres-suite: postgres-007 (estimate 60 s)\n',
    '// postgres-suite: postgres-5 (estimate 60 s)\r\n',
    '// postgres-suite: postgres-5 (estimate 60s)\n',
    '//postgres-suite: postgres-5 (estimate 60 s)\n',
    'import x;\n// postgres-suite: postgres-5 (estimate 60 s)\n',
    '// postgres-suite: postgres-5 (estimate 60 s)\n// postgres-suite: postgres-6 (estimate 60 s)\n',
    '// postgres-suite: postgres-composed\n',
    '// postgres-suite: postgres-composed (estimate 60 s)\n',
    'import x;\n',
  ];
  for (const file of [f('odd'), 'test/performance/odd.test.ts'])
    for (const source of lines) {
      const outcome = (run: () => unknown) => {
        try {
          return { value: run() };
        } catch {
          return { refused: true };
        }
      };
      const strict = outcome(() =>
        parsePostgresSuiteTag(file, source, file.startsWith('test/postgres/')),
      );
      const shard = outcome(() => parseShardTag(file, source));
      const label = `${file} ${JSON.stringify(source)}`;
      if ('refused' in strict) {
        assert.ok(
          'refused' in shard,
          `strict refuses, shard parser accepts: ${label}`,
        );
        continue;
      }
      if ('refused' in shard) {
        // Stricter only on a general id with a leading zero, which no producer runs.
        assert.match(source, /postgres-0\d/u, label);
        continue;
      }
      const member = strict.value as
        { suite: string; seconds?: number } | undefined;
      const general = member && /^postgres-(\d+)$/u.exec(member.suite);
      assert.deepEqual(
        shard.value,
        general
          ? { number: Number(general[1]), seconds: member.seconds }
          : null,
        label,
      );
    }
});

test('the tree is packed: --check moves no file', () => {
  assert.equal(main(['--check']), 0);
});

test('every PostgreSQL file that needs the production build is listed', () => {
  // ci.yml builds only on the shard holding a BUILD_GENERAL_FILES file.
  const uses = (file: string) =>
    readFileSync(file, 'utf8').includes("'dist/apps/");
  const using = globSync('test/{postgres,performance}/**/*.test.ts')
    .map((file) => file.split('\\').join('/'))
    .filter(uses)
    .sort();
  assert.deepEqual(using, [...BUILD_GENERAL_FILES].sort());
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  assert.match(
    ci,
    /Build the compiled application for the PostgreSQL production smoke test\n {8}if: matrix\.shard == \d+\n/u,
  );
});

test('regen-shared writes the build step condition from the tags (review L3)', () => {
  const step = (condition: string) =>
    `jobs:\n  postgres:\n    strategy:\n      matrix:\n        shard:\n          [\n            1,\n          ]\n    steps:\n      - name: Build the compiled application for the PostgreSQL production smoke test\n        if: ${condition}\n        run: corepack pnpm build\n`;
  const build = BUILD_GENERAL_FILES[0]!;
  const shards = [
    { number: 1, seconds: 10, files: [f('a')] },
    { number: 2, seconds: 20, files: [build] },
  ];
  const written = regenCiMatrix('.', step('matrix.shard == 3'), shards);
  assert.match(written, /if: matrix\.shard == 2\n/u);
  assert.throws(
    () => regenCiMatrix('.', step('matrix.shard == 3'), [shards[0]!]),
    /needs the build/u,
  );
});

test('BATCH-258: no matrix is longer than GitHub runs, and two jobs hold every shard once', () => {
  const shards = Array.from({ length: 265 }, (_, k) => ({
    number: k + 1,
    seconds: (k * 37) % 400,
    files: [k === 9 ? BUILD_GENERAL_FILES[0]! : f(`s${String(k)}`)],
  }));
  const job = (id: string) =>
    `  ${id}:\n    strategy:\n      matrix:\n        shard:\n          [\n            1,\n          ]\n    steps:\n      - run: ${id === 'postgres' ? 'one' : 'old'}\n`;
  const lists = (text: string) =>
    [...text.matchAll(/shard:\n {10}\[\n((?: {12}\d+,\n)+)/gu)].map(
      ([, block]) => [...block!.matchAll(/\d+/gu)].map(Number),
    );
  // One job would hold more than GitHub runs: refused, nothing is written.
  assert.throws(
    () => regenCiMatrix('.', `jobs:\n${job('postgres')}`, shards),
    /would hold 265 shards, above 250: GitHub runs none/u,
  );
  const written = regenCiMatrix(
    '.',
    `jobs:\n${job('postgres')}\n  # Between.\n${job('postgres-b')}`,
    shards,
  );
  const [a, b, c, d] = lists(written);
  assert.deepEqual(
    [...a!, ...b!, ...c!, ...d!].sort((x, y) => x - y),
    shards.map(({ number }) => number),
    'a shard stands in no job, or in two of them',
  );
  assert.deepEqual(
    [a!.length, b!.length, c!.length, d!.length],
    [67, 66, 66, 66],
  );
  const seconds = (n: number) => shards[n - 1]!.seconds;
  for (const list of [a!, b!, c!, d!])
    assert.deepEqual(
      list.map(seconds),
      list.map(seconds).sort((x, y) => y - x),
      'a job does not start with its longest shard',
    );
  // The others are the first one with other shards; two were not there.
  assert.equal(written.match(/- run: one/gu)?.length, 4);
  assert.match(written, /\n {2}postgres-c:\n/u);
  assert.match(written, /\n {2}postgres-d:\n/u);
  assert.match(written, /\n {2}# Between\.\n {2}postgres-b:\n/u);
  assert.equal(regenCiMatrix('.', written, shards), written);
  assert.equal(MATRIX_LIMIT < 256, true);
  assert.throws(() => checkMatrixSize('postgres', Array(251).fill(1)));
  assert.deepEqual(
    ciShardJobs(shards).map((one) => one.job),
    ['postgres', 'postgres-b', 'postgres-c', 'postgres-d'],
  );
  // BATCH-272: a job that is there takes its part, and all hold every shard once.
  const all = regenCiMatrix(
    '.',
    `jobs:\n${job('postgres')}\n${job('postgres-b')}\n${job('postgres-c')}`,
    shards,
  );
  assert.deepEqual(
    lists(all).map((list) => list.length),
    [67, 66, 66, 66],
  );
  assert.deepEqual(
    lists(all)
      .flat()
      .sort((x, y) => x - y),
    shards.map(({ number }) => number),
    'a shard stands in no job, or in two of them',
  );
  assert.equal(all.match(/- run: one/gu)?.length, 4);
});

test('a file that needs the build skips only when CI is unset (review L2)', () => {
  // A skip on the build's presence alone would pass silently on a CI shard
  // whose build step stopped running (or never ran).
  for (const file of BUILD_GENERAL_FILES) {
    const source = readFileSync(file, 'utf8');
    for (const skip of source.matchAll(
      /skip:[^,]*?existsSync\('dist\/apps\/[^)]*\)/gsu,
    ))
      assert.match(
        skip[0],
        /process\.env\.CI === undefined &&/u,
        `${file}: a dist/ skip not limited to runs outside CI`,
      );
    assert.match(
      source,
      /skip:\s*process\.env\.CI === undefined &&\s*!existsSync\('dist\/apps\//u,
      `${file}: the production smoke skips only when CI is unset`,
    );
  }
});

test('the packer refuses unknown or incomplete arguments (review L5)', () => {
  assert.deepEqual(parseArguments(['--check', '--seconds', 't.json']), {
    check: true,
    repack: false,
    secondsPath: 't.json',
  });
  for (const argv of [
    ['--chekc'],
    ['--seconds'],
    ['--seconds', '--check'],
    ['--check', '--check'],
    ['extra'],
  ])
    assert.throws(
      () => parseArguments(argv),
      /POSTGRES_SHARD_ARGUMENT_INVALID/u,
      argv.join(' '),
    );
  assert.throws(() => main(['--chekc']), /POSTGRES_SHARD_ARGUMENT_INVALID/u);
});

test('one measured run never lowers an estimate; the median of three may (review L5)', () => {
  assert.equal(RUNS_TO_LOWER, 3);
  assert.equal(measuredSeconds(120, 200), 200, 'one run below the tag');
  assert.equal(measuredSeconds(260.4, 200), 260, 'one run above the tag');
  assert.equal(measuredSeconds([100, 120], 200), 200, 'two runs below');
  assert.equal(measuredSeconds([130, 90, 400], 200), 130, 'median of three');
  assert.equal(
    measuredSeconds([90, 100, 110, 400], 200),
    105,
    'median of four',
  );
  const lowered = packGeneralShards([m('a', 1, 300)], LIMITS, {
    measured: { [f('a')]: 120 },
  });
  assert.equal(lowered.members[0]!.seconds, 300);
  assert.throws(
    () =>
      packGeneralShards([m('a', 1, 300)], LIMITS, {
        measured: { [f('a')]: [] },
      }),
    /POSTGRES_SHARD_MEASURED_INVALID/u,
  );
});
