"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// CI-SPEED-2: scripts/pack-postgres-shards.mjs assigns the general PostgreSQL
// shards from the file tags, deterministically, under the unchanged limits;
// and its tag parser refuses exactly what the producers' strict parser does.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const pack_postgres_shards_mjs_1 = require("../../scripts/pack-postgres-shards.mjs");
const postgres_shards_mjs_1 = require("../../scripts/postgres-shards.mjs");
const regen_shared_mjs_1 = require("../../scripts/regen-shared.mjs");
const postgres_suites_js_1 = require("../helpers/postgres-suites.js");
const LIMITS = { budgetSeconds: 480, singleFileShardCeilingSeconds: 1100 };
const f = (name) => `test/postgres/${name}.test.ts`;
const m = (name, number, seconds) => ({
    file: f(name),
    number,
    seconds,
});
const layout = (members) => Object.fromEntries(members.map(({ file, number }) => [file, number]));
(0, node_test_1.default)('a valid layout is kept exactly, and packing is idempotent', () => {
    const members = [
        m('a', 1, 200),
        m('b', 1, 200),
        m('c', 2, 900),
        m('d', 3, 470),
    ];
    const once = (0, pack_postgres_shards_mjs_1.packGeneralShards)(members, LIMITS);
    strict_1.default.deepEqual((0, pack_postgres_shards_mjs_1.tagChanges)(members, once.members), []);
    strict_1.default.equal(once.shardCount, 3);
    const twice = (0, pack_postgres_shards_mjs_1.packGeneralShards)(once.members, LIMITS);
    strict_1.default.deepEqual(twice.members, once.members);
});
(0, node_test_1.default)('gaps close and the shards keep their order', () => {
    const members = [m('a', 2, 100), m('b', 9, 100), m('c', 5, 100)];
    strict_1.default.deepEqual(layout((0, pack_postgres_shards_mjs_1.packGeneralShards)(members, LIMITS).members), {
        [f('a')]: 1,
        [f('c')]: 2,
        [f('b')]: 3,
    });
});
(0, node_test_1.default)('a shard over the budget loses its fewest files, placed first fit', () => {
    // Shard 2 holds 300 + 150 + 100 = 550 s: the 100 s file is the shortest
    // whose leaving makes it fit; shard 1 (32 s of steps + 300) has room for it.
    const members = [
        m('one', 1, 300),
        m('big', 2, 300),
        m('mid', 2, 150),
        m('small', 2, 100),
        m('full', 3, 470),
    ];
    const packed = (0, pack_postgres_shards_mjs_1.packGeneralShards)(members, LIMITS);
    strict_1.default.deepEqual((0, pack_postgres_shards_mjs_1.tagChanges)(members, packed.members).map(({ file }) => file), [f('small')]);
    strict_1.default.equal(layout(packed.members)[f('small')], 1);
    // Nowhere with room: a new shard at the end.
    const tight = (0, pack_postgres_shards_mjs_1.packGeneralShards)([m('one', 1, 440), m('x', 2, 300), m('y', 2, 300)], LIMITS);
    strict_1.default.deepEqual(layout(tight.members), {
        [f('one')]: 1,
        [f('x')]: 2,
        [f('y')]: 3,
    });
});
(0, node_test_1.default)('the steps a shard job runs count against its limit', () => {
    // 450 s fits the budget alone, but not beside shard 1's schema and locale steps.
    const members = [m('a', 1, 225), m('b', 1, 225), m('c', 2, 100)];
    const packed = (0, pack_postgres_shards_mjs_1.packGeneralShards)(members, LIMITS);
    strict_1.default.equal(225 + 225 + pack_postgres_shards_mjs_1.STEP_SECONDS.schemaAndLocale > 480, true);
    strict_1.default.equal((0, pack_postgres_shards_mjs_1.tagChanges)(members, packed.members).length, 1);
    // The build file never moves; the shard that holds it pays the build.
    const build = postgres_shards_mjs_1.BUILD_GENERAL_FILES[0];
    const withBuild = [
        m('z', 1, 10),
        { file: build, number: 2, seconds: 300 },
        m('other', 2, 170),
    ];
    const after = layout((0, pack_postgres_shards_mjs_1.packGeneralShards)(withBuild, LIMITS).members);
    strict_1.default.equal(after[build], 2);
    strict_1.default.equal(after[f('other')], 1);
});
(0, node_test_1.default)('a single file over the ceiling is refused, never placed', () => {
    strict_1.default.throws(() => (0, pack_postgres_shards_mjs_1.packGeneralShards)([m('huge', 1, 1101)], LIMITS), /POSTGRES_SHARD_FILE_TOO_LONG/u);
    strict_1.default.throws(() => (0, pack_postgres_shards_mjs_1.packGeneralShards)([m('huge', 1, 1090)], LIMITS), /POSTGRES_SHARD_FILE_TOO_LONG/u, 'with shard 1 steps it passes the ceiling');
});
(0, node_test_1.default)('measured seconds replace estimates; an unknown file is refused', () => {
    const members = [m('a', 1, 100), m('b', 1, 100)];
    const packed = (0, pack_postgres_shards_mjs_1.packGeneralShards)(members, LIMITS, {
        measured: { [f('a')]: 412.6 },
    });
    strict_1.default.deepEqual(packed.members.map(({ seconds }) => seconds), [413, 100]);
    strict_1.default.notEqual(layout(packed.members)[f('a')], layout(packed.members)[f('b')]);
    strict_1.default.throws(() => (0, pack_postgres_shards_mjs_1.packGeneralShards)(members, LIMITS, { measured: { [f('gone')]: 5 } }), /POSTGRES_SHARD_MEASURED_UNKNOWN/u);
});
(0, node_test_1.default)('--repack is first-fit decreasing and deterministic', () => {
    const members = [
        m('a', 7, 400),
        m('b', 3, 300),
        m('c', 1, 170),
        m('d', 2, 70),
        m('e', 9, 60),
    ];
    const packed = (0, pack_postgres_shards_mjs_1.packGeneralShards)(members, LIMITS, { repack: true });
    strict_1.default.deepEqual(layout(packed.members), {
        [f('a')]: 1,
        [f('b')]: 2,
        [f('c')]: 2,
        [f('d')]: 3,
        [f('e')]: 3, // 400 + 32 + 60 passes 480 on shard 1
    });
    const shuffled = [...members].reverse();
    strict_1.default.deepEqual((0, pack_postgres_shards_mjs_1.packGeneralShards)(shuffled, LIMITS, { repack: true }).members, packed.members);
});
(0, node_test_1.default)('the shard parser refuses what the strict producer parser refuses (review L5)', () => {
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
            const outcome = (run) => {
                try {
                    return { value: run() };
                }
                catch {
                    return { refused: true };
                }
            };
            const strict = outcome(() => (0, postgres_suites_js_1.parsePostgresSuiteTag)(file, source, file.startsWith('test/postgres/')));
            const shard = outcome(() => (0, postgres_shards_mjs_1.parseShardTag)(file, source));
            const label = `${file} ${JSON.stringify(source)}`;
            if ('refused' in strict) {
                strict_1.default.ok('refused' in shard, `strict refuses, shard parser accepts: ${label}`);
                continue;
            }
            if ('refused' in shard) {
                // Stricter only on a general id with a leading zero, which no producer runs.
                strict_1.default.match(source, /postgres-0\d/u, label);
                continue;
            }
            const member = strict.value;
            const general = member && /^postgres-(\d+)$/u.exec(member.suite);
            strict_1.default.deepEqual(shard.value, general
                ? { number: Number(general[1]), seconds: member.seconds }
                : null, label);
        }
});
(0, node_test_1.default)('the tree is packed: --check moves no file', () => {
    strict_1.default.equal((0, pack_postgres_shards_mjs_1.main)(['--check']), 0);
});
(0, node_test_1.default)('every PostgreSQL file that needs the production build is listed', () => {
    // ci.yml builds only on the shard holding a BUILD_GENERAL_FILES file.
    const uses = (file) => (0, node_fs_1.readFileSync)(file, 'utf8').includes("'dist/apps/");
    const using = (0, node_fs_1.globSync)('test/{postgres,performance}/**/*.test.ts')
        .map((file) => file.split('\\').join('/'))
        .filter(uses)
        .sort();
    strict_1.default.deepEqual(using, [...postgres_shards_mjs_1.BUILD_GENERAL_FILES].sort());
    const ci = (0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8');
    strict_1.default.match(ci, /Build the compiled application for the PostgreSQL production smoke test\n {8}if: matrix\.shard == \d+\n/u);
});
(0, node_test_1.default)('regen-shared writes the build step condition from the tags (review L3)', () => {
    const step = (condition) => `jobs:\n  postgres:\n    strategy:\n      matrix:\n        shard:\n          [\n            1,\n          ]\n    steps:\n      - name: Build the compiled application for the PostgreSQL production smoke test\n        if: ${condition}\n        run: corepack pnpm build\n`;
    const build = postgres_shards_mjs_1.BUILD_GENERAL_FILES[0];
    const shards = [
        { number: 1, seconds: 10, files: [f('a')] },
        { number: 2, seconds: 20, files: [build] },
    ];
    const written = (0, regen_shared_mjs_1.regenCiMatrix)('.', step('matrix.shard == 3'), shards);
    strict_1.default.match(written, /if: matrix\.shard == 2\n/u);
    strict_1.default.throws(() => (0, regen_shared_mjs_1.regenCiMatrix)('.', step('matrix.shard == 3'), [shards[0]]), /needs the build/u);
});
(0, node_test_1.default)('BATCH-258: no matrix is longer than GitHub runs, and two jobs hold every shard once', () => {
    const shards = Array.from({ length: 265 }, (_, k) => ({
        number: k + 1,
        seconds: (k * 37) % 400,
        files: [k === 9 ? postgres_shards_mjs_1.BUILD_GENERAL_FILES[0] : f(`s${String(k)}`)],
    }));
    const job = (id) => `  ${id}:\n    strategy:\n      matrix:\n        shard:\n          [\n            1,\n          ]\n    steps:\n      - run: ${id === 'postgres' ? 'one' : 'old'}\n`;
    const lists = (text) => [...text.matchAll(/shard:\n {10}\[\n((?: {12}\d+,\n)+)/gu)].map(([, block]) => [...block.matchAll(/\d+/gu)].map(Number));
    // One job would hold more than GitHub runs: refused, nothing is written.
    strict_1.default.throws(() => (0, regen_shared_mjs_1.regenCiMatrix)('.', `jobs:\n${job('postgres')}`, shards), /would hold 265 shards, above 250: GitHub runs none/u);
    const written = (0, regen_shared_mjs_1.regenCiMatrix)('.', `jobs:\n${job('postgres')}\n  # Between.\n${job('postgres-b')}`, shards);
    const [a, b, c, d] = lists(written);
    strict_1.default.deepEqual([...a, ...b, ...c, ...d].sort((x, y) => x - y), shards.map(({ number }) => number), 'a shard stands in no job, or in two of them');
    strict_1.default.deepEqual([a.length, b.length, c.length, d.length], [67, 66, 66, 66]);
    const seconds = (n) => shards[n - 1].seconds;
    for (const list of [a, b, c, d])
        strict_1.default.deepEqual(list.map(seconds), list.map(seconds).sort((x, y) => y - x), 'a job does not start with its longest shard');
    // The others are the first one with other shards; two were not there.
    strict_1.default.equal(written.match(/- run: one/gu)?.length, 4);
    strict_1.default.match(written, /\n {2}postgres-c:\n/u);
    strict_1.default.match(written, /\n {2}postgres-d:\n/u);
    strict_1.default.match(written, /\n {2}# Between\.\n {2}postgres-b:\n/u);
    strict_1.default.equal((0, regen_shared_mjs_1.regenCiMatrix)('.', written, shards), written);
    strict_1.default.equal(postgres_shards_mjs_1.MATRIX_LIMIT < 256, true);
    strict_1.default.throws(() => (0, postgres_shards_mjs_1.checkMatrixSize)('postgres', Array(251).fill(1)));
    strict_1.default.deepEqual((0, postgres_shards_mjs_1.ciShardJobs)(shards).map((one) => one.job), ['postgres', 'postgres-b', 'postgres-c', 'postgres-d']);
    // BATCH-272: a job that is there takes its part, and all hold every shard once.
    const all = (0, regen_shared_mjs_1.regenCiMatrix)('.', `jobs:\n${job('postgres')}\n${job('postgres-b')}\n${job('postgres-c')}`, shards);
    strict_1.default.deepEqual(lists(all).map((list) => list.length), [67, 66, 66, 66]);
    strict_1.default.deepEqual(lists(all)
        .flat()
        .sort((x, y) => x - y), shards.map(({ number }) => number), 'a shard stands in no job, or in two of them');
    strict_1.default.equal(all.match(/- run: one/gu)?.length, 4);
});
(0, node_test_1.default)('a file that needs the build skips only when CI is unset (review L2)', () => {
    // A skip on the build's presence alone would pass silently on a CI shard
    // whose build step stopped running (or never ran).
    for (const file of postgres_shards_mjs_1.BUILD_GENERAL_FILES) {
        const source = (0, node_fs_1.readFileSync)(file, 'utf8');
        for (const skip of source.matchAll(/skip:[^,]*?existsSync\('dist\/apps\/[^)]*\)/gsu))
            strict_1.default.match(skip[0], /process\.env\.CI === undefined &&/u, `${file}: a dist/ skip not limited to runs outside CI`);
        strict_1.default.match(source, /skip:\s*process\.env\.CI === undefined &&\s*!existsSync\('dist\/apps\//u, `${file}: the production smoke skips only when CI is unset`);
    }
});
(0, node_test_1.default)('the packer refuses unknown or incomplete arguments (review L5)', () => {
    strict_1.default.deepEqual((0, pack_postgres_shards_mjs_1.parseArguments)(['--check', '--seconds', 't.json']), {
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
        strict_1.default.throws(() => (0, pack_postgres_shards_mjs_1.parseArguments)(argv), /POSTGRES_SHARD_ARGUMENT_INVALID/u, argv.join(' '));
    strict_1.default.throws(() => (0, pack_postgres_shards_mjs_1.main)(['--chekc']), /POSTGRES_SHARD_ARGUMENT_INVALID/u);
});
(0, node_test_1.default)('one measured run never lowers an estimate; the median of three may (review L5)', () => {
    strict_1.default.equal(pack_postgres_shards_mjs_1.RUNS_TO_LOWER, 3);
    strict_1.default.equal((0, pack_postgres_shards_mjs_1.measuredSeconds)(120, 200), 200, 'one run below the tag');
    strict_1.default.equal((0, pack_postgres_shards_mjs_1.measuredSeconds)(260.4, 200), 260, 'one run above the tag');
    strict_1.default.equal((0, pack_postgres_shards_mjs_1.measuredSeconds)([100, 120], 200), 200, 'two runs below');
    strict_1.default.equal((0, pack_postgres_shards_mjs_1.measuredSeconds)([130, 90, 400], 200), 130, 'median of three');
    strict_1.default.equal((0, pack_postgres_shards_mjs_1.measuredSeconds)([90, 100, 110, 400], 200), 105, 'median of four');
    const lowered = (0, pack_postgres_shards_mjs_1.packGeneralShards)([m('a', 1, 300)], LIMITS, {
        measured: { [f('a')]: 120 },
    });
    strict_1.default.equal(lowered.members[0].seconds, 300);
    strict_1.default.throws(() => (0, pack_postgres_shards_mjs_1.packGeneralShards)([m('a', 1, 300)], LIMITS, {
        measured: { [f('a')]: [] },
    }), /POSTGRES_SHARD_MEASURED_INVALID/u);
});
