"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// MERGE-TOOLING-1: scripts/regen-shared.mjs regenerates each shared derived
// value from the tree, renumbers a branch's migrations after main, and --check
// reds when a committed value differs from what the tree generates.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const renumber_shared_mjs_1 = require("../../scripts/renumber-shared.mjs");
const postgres_shards_mjs_1 = require("../../scripts/postgres-shards.mjs");
const regen_shared_mjs_1 = require("../../scripts/regen-shared.mjs");
const SCRIPT = (0, node_path_1.resolve)('scripts/regen-shared.mjs');
const HYGIENE = `const suiteDefinitions = [
  {
    discoveryPattern: 'test/unit/**/*.test.ts',
    expectedFiles: [
      'test/unit/a.test.ts',
      'test/unit/gone.test.ts',
    ],
    script: 'test:unit',
  },
  {
    discoveryPattern: 'test/compiler/**/*.test.ts',
    excludedFiles: ['test/compiler/slow.test.ts'],
    expectedFiles: ['test/compiler/c.test.ts'],
    script: 'test:compiler',
  },
] as const;
`;
const PRODUCERS = `export const reachabilityProducers = [
  nodeProducer('unit', 'unit', 'test:unit', [
    'test/unit/b.test.ts',
    'test/unit/gone.test.ts',
    'test/unit/a.test.ts',
  ]),
  nodeProducer('compiler', 'node-suites', 'test:compiler', [
    'test/compiler/c.test.ts',
  ]),
  nodeProducer('integration', 'node-suites', 'test:integration', [
    'test/integration/**/*.test.ts',
  ]),
] as const;
`;
// CI-SPEED-1: one general PostgreSQL shard, derived from its file's tag.
const PG_SHARDS = [
    { number: 1, seconds: 60, files: ['test/postgres/p.test.ts'] },
];
const pkg = (unit, shards = PG_SHARDS) => JSON.stringify({
    name: 'fixture',
    scripts: {
        'test:unit': `bash run.sh unit -- node --test ${unit}`,
        'test:compiler': 'bash run.sh compiler -- node --test test/compiler/c.test.ts',
        'test:integration': 'node --test "test/integration/**/*.test.ts"',
        'test:postgres': (0, postgres_shards_mjs_1.postgresAggregate)(shards),
        ...Object.fromEntries(shards.map(({ number }) => [
            `test:postgres:${String(number)}`,
            (0, postgres_shards_mjs_1.shardScript)(number),
        ])),
        'test:postgres:inventory': (0, postgres_shards_mjs_1.inventoryAggregate)(shards),
    },
}, null, 2) + '\n';
const runMatrix = (numbers) => `run() {\n  corepack pnpm test:contracts &&\n${numbers.map((n) => `  corepack pnpm test:postgres:${String(n)} &&\n`).join('')}  corepack pnpm test:postgres:composed\n}\n`;
const ciWorkflow = (numbers) => `jobs:\n  postgres:\n    strategy:\n      matrix:\n        shard:\n          [\n${numbers.map((n) => `            ${String(n)},\n`).join('')}          ]\n`;
const LIVE_TARGET = `import { globSync, readdirSync, readFileSync } from 'node:fs';

export function analyse(migrations: unknown[], entries: unknown[]) {
  return { classified: migrations.length * 100 + entries.length };
}

export function repositoryClassified() {
  const migrations = readdirSync('db/migrations');
  const entries = globSync('test/evidence/*.expected-red.json').flatMap(
    (path) =>
      JSON.parse(readFileSync(path, 'utf8')).entries.filter((entry) =>
        entry.file.startsWith('db/migrations/'),
      ),
  );
  return analyse(migrations, entries).classified;
}

/** Classified migration-targeted entries on this tip. */
const CLASSIFIED = 7;
`;
const manifest = (count, tables) => `{
  "schemaVersion": "x",
  "expectedTableCount": ${String(count)},
  "tables": [${Array.from({ length: tables }, (_, index) => `{ "table": "t${String(index)}" }`).join(', ')}]
}
`;
const ON = JSON.stringify({
    enabled: true,
    switches: { mergeTimeRenumbering: true },
    version: 1,
});
function fixture(t, files) {
    const root = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'regen-shared-'));
    t.after(() => (0, node_fs_1.rmSync)(root, { force: true, recursive: true }));
    const write = (entries) => {
        for (const [path, body] of Object.entries(entries)) {
            (0, node_fs_1.mkdirSync)((0, node_path_1.dirname)((0, node_path_1.join)(root, path)), { recursive: true });
            (0, node_fs_1.writeFileSync)((0, node_path_1.join)(root, path), body);
        }
    };
    const run = (...args) => {
        const result = (0, node_child_process_1.spawnSync)('git', ['-C', root, ...args], {
            encoding: 'utf8',
        });
        strict_1.default.equal(result.status, 0, result.stderr);
        return result.stdout.trim();
    };
    write(files);
    const read = (path) => (0, node_fs_1.readFileSync)((0, node_path_1.join)(root, path), 'utf8');
    const cli = (...args) => (0, node_child_process_1.spawnSync)(process.execPath, [SCRIPT, ...args], {
        cwd: root,
        encoding: 'utf8',
        env: { ...process.env, NORTH_STAR_BUILD_MODE: '' },
    });
    return { cli, read, root, run, write };
}
/** A tree where every derived value is current. */
const CURRENT = {
    'test/architecture/repository-hygiene.test.ts': HYGIENE.replace("      'test/unit/gone.test.ts',\n", "      'test/unit/b.test.ts',\n"),
    'test/helpers/reachability-producers.ts': PRODUCERS.replace("    'test/unit/gone.test.ts',\n", ''),
    'package.json': pkg('test/unit/b.test.ts test/unit/a.test.ts'),
    'test/architecture/expected-red-live-target.test.ts': LIVE_TARGET.replace('CLASSIFIED = 7', 'CLASSIFIED = 101'),
    'test/architecture/tenant-completeness.manifest.json': manifest(2, 2),
    'test/unit/a.test.ts': '',
    'test/unit/b.test.ts': '',
    'test/compiler/c.test.ts': '',
    'test/compiler/slow.test.ts': '',
    'db/migrations/0001_a.sql': 'CREATE TABLE a (id int);\n',
    'test/evidence/X.expected-red.json': JSON.stringify({
        entries: [{ file: 'db/migrations/0001_a.sql' }, { file: 'package.json' }],
    }),
    'test/postgres/p.test.ts': '// postgres-suite: postgres-1 (estimate 60 s)\n',
    'scripts/run-matrix.sh': runMatrix([1]),
    '.github/workflows/ci.yml': ciWorkflow([1]),
};
(0, node_test_1.default)('hygiene inventory: each expectedFiles is the sorted glob, in its own array style', (t) => {
    const tree = fixture(t, { ...CURRENT, 'test/unit/new.test.ts': '' });
    strict_1.default.equal((0, regen_shared_mjs_1.regenHygiene)(tree.root, HYGIENE), HYGIENE.replace("      'test/unit/gone.test.ts',\n", "      'test/unit/b.test.ts',\n      'test/unit/new.test.ts',\n"));
});
(0, node_test_1.default)('reachability order: kept order, missing files dropped, new files appended sorted, globs untouched', (t) => {
    const tree = fixture(t, {
        ...CURRENT,
        'test/unit/z.test.ts': '',
        'test/unit/m.test.ts': '',
    });
    strict_1.default.equal((0, regen_shared_mjs_1.regenProducers)(tree.root, PRODUCERS, CURRENT['test/architecture/repository-hygiene.test.ts']), PRODUCERS.replace("    'test/unit/gone.test.ts',\n    'test/unit/a.test.ts',\n", "    'test/unit/a.test.ts',\n    'test/unit/m.test.ts',\n    'test/unit/z.test.ts',\n"));
});
(0, node_test_1.default)('package scripts: a hand-misordered test:unit list follows the producer order; the rest of the file keeps its bytes', (t) => {
    const tree = fixture(t, CURRENT);
    const misordered = pkg('test/unit/a.test.ts test/unit/b.test.ts');
    strict_1.default.equal((0, regen_shared_mjs_1.regenPackage)(tree.root, misordered), CURRENT['package.json']);
    strict_1.default.equal((0, regen_shared_mjs_1.regenPackage)(tree.root, CURRENT['package.json']), CURRENT['package.json']);
});
(0, node_test_1.default)('CLASSIFIED comes from the gate analyser over this tree', (t) => {
    const tree = fixture(t, CURRENT);
    const text = LIVE_TARGET;
    strict_1.default.match((0, regen_shared_mjs_1.regenClassified)(tree.root, text), /^const CLASSIFIED = 101;$/mu);
});
(0, node_test_1.default)('expectedTableCount is the number of classified tables', (t) => {
    const tree = fixture(t, CURRENT);
    strict_1.default.equal((0, regen_shared_mjs_1.regenTableCount)(tree.root, manifest(9, 3)), manifest(3, 3));
});
const FIVE = [
    'test/architecture/repository-hygiene.test.ts',
    'test/helpers/reachability-producers.ts',
    'package.json',
    'test/architecture/expected-red-live-target.test.ts',
    'test/architecture/tenant-completeness.manifest.json',
];
(0, node_test_1.default)('--check passes on a current tree and writes nothing', (t) => {
    const tree = fixture(t, CURRENT);
    const result = tree.cli('--check');
    strict_1.default.equal(result.status, 0, result.stderr);
    strict_1.default.deepEqual((0, regen_shared_mjs_1.regenerate)(tree.root, { check: true }), []);
});
(0, node_test_1.default)('--check on a stale tree writes none of the five files', (t) => {
    const tree = fixture(t, {
        ...CURRENT,
        'test/unit/new.test.ts': '',
        'test/architecture/tenant-completeness.manifest.json': manifest(9, 2),
        'package.json': pkg('test/unit/a.test.ts test/unit/b.test.ts'),
    });
    const before = FIVE.map((path) => tree.read(path));
    const red = tree.cli('--check');
    strict_1.default.equal(red.status, 1);
    strict_1.default.deepEqual(FIVE.map((path) => tree.read(path)), before, '--check wrote');
});
(0, node_test_1.default)('expected-red control: --check reds on a hand-misordered list, naming the file, and the regenerate fixes it', (t) => {
    const tree = fixture(t, {
        ...CURRENT,
        'package.json': pkg('test/unit/a.test.ts test/unit/b.test.ts'),
    });
    const red = tree.cli('--check');
    strict_1.default.equal(red.status, 1);
    strict_1.default.match(red.stderr, /package\.json \(package-scripts\) differs from what the tree generates/u);
    strict_1.default.equal(tree.read('package.json'), pkg('test/unit/a.test.ts test/unit/b.test.ts'), '--check wrote');
    const fix = tree.cli();
    strict_1.default.equal(fix.status, 0, fix.stderr);
    strict_1.default.equal(tree.read('package.json'), CURRENT['package.json']);
    strict_1.default.equal(tree.cli('--check').status, 0);
});
(0, node_test_1.default)('--after-merge: two new branch migrations behind a main that gained one follow main, with every reference', (t) => {
    const tree = fixture(t, { ...CURRENT, 'build-mode.json': ON });
    tree.run('init', '-q', '-b', 'main');
    tree.run('config', 'user.email', 'fixture@example.invalid');
    tree.run('config', 'user.name', 'fixture');
    tree.run('add', '.');
    tree.run('commit', '-qm', 'base');
    tree.run('checkout', '-qb', 'packet');
    tree.write({
        'db/migrations/0002_packet.sql': 'CREATE TABLE p (id int);\n',
        'db/migrations/0003_packet_two.sql': 'CREATE TABLE q (id int);\n',
        'test/evidence/P.expected-red.json': JSON.stringify({
            entries: [{ file: 'db/migrations/0003_packet_two.sql' }],
        }),
    });
    tree.run('add', '.');
    tree.run('commit', '-qm', 'packet');
    tree.run('checkout', '-q', 'main');
    tree.write({
        'db/migrations/0002_main_side.sql': 'CREATE TABLE m (id int);\n',
    });
    tree.run('add', '.');
    tree.run('commit', '-qm', 'main moved');
    tree.run('checkout', '-q', 'packet');
    tree.run('merge', '-q', '--no-edit', 'main');
    const result = tree.cli('--after-merge', 'main');
    strict_1.default.equal(result.status, 0, result.stderr);
    strict_1.default.deepEqual((0, node_fs_1.readdirSync)((0, node_path_1.join)(tree.root, 'db/migrations')).sort(), [
        '0001_a.sql',
        '0002_main_side.sql',
        '0003_packet.sql',
        '0004_packet_two.sql',
    ]);
    strict_1.default.match(tree.read('test/evidence/P.expected-red.json'), /db\/migrations\/0004_packet_two\.sql/u);
    // Three more migrations, one more classified entry: CLASSIFIED followed.
    strict_1.default.match(tree.read('test/architecture/expected-red-live-target.test.ts'), /^const CLASSIFIED = 402;$/mu);
    strict_1.default.match(result.stdout, /regenerated .*expected-red-live-target/u);
    strict_1.default.match(result.stdout, /evidence\.yml/u);
    const again = tree.cli('--check');
    strict_1.default.equal(again.status, 0, again.stderr);
});
(0, node_test_1.default)('a deleted test file and a lowered CLASSIFIED are named and refused; nothing is written; --accept-removals takes them', (t) => {
    const tree = fixture(t, {
        ...CURRENT,
        'test/architecture/expected-red-live-target.test.ts': LIVE_TARGET.replace('CLASSIFIED = 7', 'CLASSIFIED = 999'),
    });
    (0, node_fs_1.rmSync)((0, node_path_1.join)(tree.root, 'test/unit/b.test.ts'));
    const before = FIVE.map((path) => tree.read(path));
    const refused = tree.cli();
    strict_1.default.equal(refused.status, 3);
    strict_1.default.match(refused.stderr, /REFUSED/u);
    strict_1.default.match(refused.stderr, /repository-hygiene\.test\.ts test:unit expectedFiles: drops test\/unit\/b\.test\.ts/u);
    strict_1.default.match(refused.stderr, /reachability-producers\.ts unit: drops test\/unit\/b\.test\.ts/u);
    strict_1.default.match(refused.stderr, /package\.json test:unit: drops test\/unit\/b\.test\.ts/u);
    strict_1.default.match(refused.stderr, /expected-red-live-target\.test\.ts CLASSIFIED: 999 -> 101/u);
    strict_1.default.match(refused.stderr, /--accept-removals/u);
    strict_1.default.deepEqual(FIVE.map((path) => tree.read(path)), before, 'a refused regenerate wrote');
    strict_1.default.throws(() => (0, regen_shared_mjs_1.regenerate)(tree.root), regen_shared_mjs_1.RemovalRefusal);
    // --check still only reports.
    strict_1.default.equal(tree.cli('--check').status, 1);
    const accepted = tree.cli('--accept-removals');
    strict_1.default.equal(accepted.status, 0, accepted.stderr);
    strict_1.default.doesNotMatch(tree.read('package.json'), /b\.test\.ts/u);
    strict_1.default.match(tree.read('test/architecture/expected-red-live-target.test.ts'), /^const CLASSIFIED = 101;$/mu);
    strict_1.default.equal(tree.cli('--check').status, 0);
});
(0, node_test_1.default)('additions and increases stay automatic without the flag', (t) => {
    const tree = fixture(t, { ...CURRENT, 'test/unit/new.test.ts': '' });
    const result = tree.cli();
    strict_1.default.equal(result.status, 0, result.stderr);
    strict_1.default.match(tree.read('package.json'), /new\.test\.ts/u);
});
function mergedFixture(t, files) {
    const tree = fixture(t, files);
    tree.run('init', '-q', '-b', 'main');
    tree.run('config', 'user.email', 'fixture@example.invalid');
    tree.run('config', 'user.name', 'fixture');
    tree.run('add', '.');
    tree.run('commit', '-qm', 'base');
    return tree;
}
(0, node_test_1.default)('--after-merge refuses a drop before renumbering anything, and takes it with --accept-removals', (t) => {
    const tree = mergedFixture(t, { ...CURRENT, 'build-mode.json': ON });
    tree.run('checkout', '-qb', 'packet');
    tree.write({ 'db/migrations/0002_packet.sql': 'CREATE TABLE p (id int);\n' });
    (0, node_fs_1.rmSync)((0, node_path_1.join)(tree.root, 'test/unit/b.test.ts'));
    tree.run('add', '-A');
    tree.run('commit', '-qm', 'packet');
    tree.run('checkout', '-q', 'main');
    tree.write({ 'db/migrations/0002_m.sql': 'CREATE TABLE m (id int);\n' });
    tree.run('add', '.');
    tree.run('commit', '-qm', 'main moved');
    tree.run('checkout', '-q', 'packet');
    tree.run('merge', '-q', '--no-edit', 'main');
    const before = FIVE.map((path) => tree.read(path));
    const refused = tree.cli('--after-merge', 'main');
    strict_1.default.equal(refused.status, 3);
    strict_1.default.match(refused.stderr, /drops test\/unit\/b\.test\.ts/u);
    strict_1.default.ok((0, node_fs_1.existsSync)((0, node_path_1.join)(tree.root, 'db/migrations/0002_packet.sql')), 'renumbered');
    strict_1.default.deepEqual(FIVE.map((path) => tree.read(path)), before);
    const accepted = tree.cli('--after-merge', 'main', '--accept-removals');
    strict_1.default.equal(accepted.status, 0, accepted.stderr);
    strict_1.default.ok((0, node_fs_1.existsSync)((0, node_path_1.join)(tree.root, 'db/migrations/0003_packet.sql')));
});
(0, node_test_1.default)('--after-merge in strict mode exits 3 and renames and regenerates nothing', (t) => {
    const tree = mergedFixture(t, {
        ...CURRENT,
        'build-mode.json': ON.replace('"mergeTimeRenumbering":true', '"mergeTimeRenumbering":false'),
        'test/unit/new.test.ts': '',
    });
    tree.run('checkout', '-qb', 'packet');
    tree.write({ 'db/migrations/0002_packet.sql': 'CREATE TABLE p (id int);\n' });
    tree.run('add', '.');
    tree.run('commit', '-qm', 'packet');
    tree.run('checkout', '-q', 'main');
    tree.write({ 'db/migrations/0002_m.sql': 'CREATE TABLE m (id int);\n' });
    tree.run('add', '.');
    tree.run('commit', '-qm', 'main moved');
    tree.run('checkout', '-q', 'packet');
    tree.run('merge', '-q', '--no-edit', 'main');
    const before = FIVE.map((path) => tree.read(path));
    const files = (0, node_fs_1.readdirSync)((0, node_path_1.join)(tree.root, 'db/migrations')).sort();
    const result = tree.cli('--after-merge', 'main');
    strict_1.default.equal(result.status, 3);
    strict_1.default.match(result.stderr, /strict mode/u);
    strict_1.default.deepEqual((0, node_fs_1.readdirSync)((0, node_path_1.join)(tree.root, 'db/migrations')).sort(), files);
    strict_1.default.deepEqual(FIVE.map((path) => tree.read(path)), before);
});
(0, node_test_1.default)('--check combined with --after-merge is refused and writes nothing', (t) => {
    const tree = fixture(t, { ...CURRENT, 'build-mode.json': ON });
    const before = FIVE.map((path) => tree.read(path));
    const result = tree.cli('--check', '--after-merge', 'main');
    strict_1.default.equal(result.status, 3);
    strict_1.default.match(result.stderr, /do not combine/u);
    strict_1.default.deepEqual(FIVE.map((path) => tree.read(path)), before);
});
(0, node_test_1.default)('--after-merge with the merge still in progress (MERGE_HEAD) renumbers through the entry point', (t) => {
    const tree = mergedFixture(t, { ...CURRENT, 'build-mode.json': ON });
    tree.run('checkout', '-qb', 'packet');
    tree.write({ 'db/migrations/0002_packet.sql': 'CREATE TABLE p (id int);\n' });
    tree.run('add', '.');
    tree.run('commit', '-qm', 'packet');
    tree.run('checkout', '-q', 'main');
    tree.write({ 'db/migrations/0002_m.sql': 'CREATE TABLE m (id int);\n' });
    tree.run('add', '.');
    tree.run('commit', '-qm', 'main moved');
    tree.run('checkout', '-q', 'packet');
    tree.run('merge', '-q', '--no-commit', '--no-ff', 'main');
    strict_1.default.ok((0, node_fs_1.existsSync)((0, node_path_1.join)(tree.root, '.git/MERGE_HEAD')));
    const result = tree.cli('--after-merge', 'main');
    strict_1.default.equal(result.status, 0, result.stderr);
    strict_1.default.deepEqual((0, node_fs_1.readdirSync)((0, node_path_1.join)(tree.root, 'db/migrations')).sort(), [
        '0001_a.sql',
        '0002_m.sql',
        '0003_packet.sql',
    ]);
});
(0, node_test_1.default)('regenPackage throws when a script lists test files in more than one run', (t) => {
    const tree = fixture(t, CURRENT);
    const split = JSON.stringify({
        scripts: {
            'test:unit': 'node --test test/unit/a.test.ts --flag test/unit/b.test.ts',
        },
    });
    strict_1.default.throws(() => (0, regen_shared_mjs_1.regenPackage)(tree.root, split), /test:unit: test files are not one contiguous run/u);
});
(0, node_test_1.default)('rewriteExact: a control on a rewritten non-migration file follows, or is named to check by hand', (t) => {
    const tree = fixture(t, {
        ...CURRENT,
        'src/target.ts': 'import x from "0002_stem";\nconst a = 1;\n',
        'test/evidence/C.expected-red.json': JSON.stringify({
            entries: [
                {
                    name: 'follows',
                    file: 'src/target.ts',
                    original: 'from "0002_stem"',
                    replacement: 'from "0002_x"',
                },
                {
                    name: 'stale',
                    file: 'src/target.ts',
                    original: 'const a = 2;',
                    replacement: 'const a = 3;',
                },
            ],
        }),
    });
    const notes = [];
    const written = (0, renumber_shared_mjs_1.rewriteExact)(tree.root, ['src/target.ts', 'test/evidence/C.expected-red.json'], new Map([['0002_stem', '0003_stem']]), { before: '(?<![0-9A-Za-z_])', after: '(?![0-9a-z_])' }, [], notes);
    strict_1.default.deepEqual(written.sort(), [
        'src/target.ts',
        'test/evidence/C.expected-red.json',
    ]);
    strict_1.default.match(tree.read('test/evidence/C.expected-red.json'), /from \\"0003_stem\\"/u);
    strict_1.default.equal(notes.length, 1);
    strict_1.default.match(notes[0] ?? '', /check by hand: .*control stale/u);
});
(0, node_test_1.default)('the committed tree is what regen-shared generates', () => {
    const stale = (0, regen_shared_mjs_1.regenerate)(process.cwd(), { check: true });
    strict_1.default.deepEqual(stale.map(({ name, path }) => `${path} (${name})`), [], 'shared derived values are stale: run node scripts/regen-shared.mjs');
});
(0, node_test_1.default)('CI-SPEED-1: a new shard is its tag line alone; regen writes its script, both aggregates, the matrix runner and the CI matrix (longest first)', (t) => {
    const tree = fixture(t, {
        ...CURRENT,
        'test/postgres/q.test.ts': '// postgres-suite: postgres-2 (estimate 300 s)\n',
    });
    const check = tree.cli('--check');
    strict_1.default.equal(check.status, 1, 'a new tag left every derived value current');
    strict_1.default.equal(tree.cli().status, 0);
    const shards = [
        ...PG_SHARDS,
        { number: 2, seconds: 300, files: ['test/postgres/q.test.ts'] },
    ];
    strict_1.default.equal(tree.read('package.json'), pkg('test/unit/b.test.ts test/unit/a.test.ts', shards));
    strict_1.default.equal(tree.read('scripts/run-matrix.sh'), runMatrix([1, 2]));
    strict_1.default.equal(tree.read('.github/workflows/ci.yml'), ciWorkflow([2, 1]));
    strict_1.default.equal(tree.cli('--check').status, 0);
});
(0, node_test_1.default)('CI-SPEED-1: removing the last file of a shard drops its script and matrix entry only with --accept-removals', (t) => {
    const tree = fixture(t, {
        ...CURRENT,
        'test/postgres/p.test.ts': '// postgres-suite: postgres-3 (estimate 60 s)\n',
    });
    const refused = tree.cli();
    strict_1.default.notEqual(refused.status, 0);
    strict_1.default.match(refused.stderr + refused.stdout, /drops test:postgres:1/u);
    strict_1.default.equal(tree.read('scripts/run-matrix.sh'), runMatrix([1]));
    strict_1.default.equal(tree.cli('--accept-removals').status, 0);
    strict_1.default.equal(tree.read('.github/workflows/ci.yml'), ciWorkflow([3]));
    strict_1.default.equal(tree.read('scripts/run-matrix.sh'), runMatrix([3]));
});
