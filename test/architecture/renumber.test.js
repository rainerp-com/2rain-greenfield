"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// BUILD-MODE-2: the merge-time renumber scripts, on fixture git trees.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const renumber_migrations_mjs_1 = require("../../scripts/renumber-migrations.mjs");
const renumber_rungs_mjs_1 = require("../../scripts/renumber-rungs.mjs");
const ON = JSON.stringify({
    enabled: true,
    switches: { mergeTimeRenumbering: true },
    version: 1,
});
const MIGRATIONS = (0, node_path_1.resolve)('scripts/renumber-migrations.mjs');
const RUNGS = (0, node_path_1.resolve)('scripts/renumber-rungs.mjs');
function tree(t, files) {
    const root = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'renumber-'));
    t.after(() => (0, node_fs_1.rmSync)(root, { force: true, recursive: true }));
    const run = (...args) => {
        const result = (0, node_child_process_1.spawnSync)('git', ['-C', root, ...args], {
            encoding: 'utf8',
        });
        strict_1.default.equal(result.status, 0, result.stderr);
        return result.stdout.trim();
    };
    const write = (entries) => {
        for (const [path, body] of Object.entries(entries)) {
            const full = (0, node_path_1.join)(root, path);
            if (body === null)
                (0, node_fs_1.rmSync)(full, { force: true });
            else {
                (0, node_fs_1.mkdirSync)((0, node_path_1.dirname)(full), { recursive: true });
                (0, node_fs_1.writeFileSync)(full, body);
            }
        }
    };
    run('init', '-q', '-b', 'main');
    run('config', 'user.email', 'fixture@example.invalid');
    run('config', 'user.name', 'fixture');
    write({ 'build-mode.json': ON, ...files });
    run('add', '.');
    run('commit', '-qm', 'base');
    const commit = (message) => {
        run('add', '-A');
        run('commit', '-qm', message);
        return run('rev-parse', 'HEAD');
    };
    const read = (path) => (0, node_fs_1.readFileSync)((0, node_path_1.join)(root, path), 'utf8');
    const cli = (script, ...args) => (0, node_child_process_1.spawnSync)(process.execPath, [script, '--base', 'main', ...args], {
        cwd: root,
        encoding: 'utf8',
        env: { ...process.env, NORTH_STAR_BUILD_MODE: '' },
    });
    return { cli, commit, read, root, run, write };
}
const sql = (body) => `CREATE TABLE ${body} (id int);\n`;
/** main gained 0003_main_side while the packet carried 0003_packet + 0004_packet_two. */
function migrationCollision(t) {
    const fixture = tree(t, {
        'db/migrations/0001_a.sql': sql('a'),
        'db/migrations/0002_b.sql': sql('b'),
    });
    fixture.run('checkout', '-qb', 'packet');
    fixture.write({
        'db/migrations/0003_packet.sql': sql('p'),
        'db/migrations/0004_packet_two.sql': sql('q'),
        'test/evidence/P.expected-red.json': JSON.stringify({
            entries: [{ file: 'db/migrations/0003_packet.sql' }],
        }),
        'test/architecture/census.test.ts': "const census = { 'db/migrations/0003_packet.sql': 1, 'db/migrations/0004_packet_two.sql': 2 };\n// see migration 0003 for the trigger\n// hash 3f0003ab is not a migration\n",
    });
    fixture.commit('packet');
    fixture.run('checkout', '-q', 'main');
    fixture.write({
        'db/migrations/0003_main_side.sql': sql('m'),
        'docs/ledger.md': 'landed 0003_main_side\n',
    });
    fixture.commit('main moved');
    fixture.run('checkout', '-q', 'packet');
    fixture.run('merge', '-q', '--no-edit', 'main');
    return fixture;
}
(0, node_test_1.default)('BUILD-MODE-2 migrations: a collision is renamed after main and every exact reference follows', (t) => {
    const fixture = migrationCollision(t);
    const check = fixture.cli(MIGRATIONS, '--check');
    strict_1.default.equal(check.status, 1, check.stderr);
    strict_1.default.match(check.stdout, /owed: db\/migrations\/0003_packet\.sql -> 0004_packet\.sql/u);
    strict_1.default.equal(fixture.run('status', '--porcelain'), '', '--check wrote');
    const result = fixture.cli(MIGRATIONS);
    strict_1.default.equal(result.status, 0, result.stderr);
    strict_1.default.deepEqual((0, node_fs_1.readdirSync)((0, node_path_1.join)(fixture.root, 'db/migrations')).sort(), [
        '0001_a.sql',
        '0002_b.sql',
        '0003_main_side.sql',
        '0004_packet.sql',
        '0005_packet_two.sql',
    ]);
    strict_1.default.match(fixture.read('test/evidence/P.expected-red.json'), /db\/migrations\/0004_packet\.sql/u);
    const census = fixture.read('test/architecture/census.test.ts');
    strict_1.default.match(census, /'db\/migrations\/0004_packet\.sql': 1/u);
    strict_1.default.match(census, /'db\/migrations\/0005_packet_two\.sql': 2/u);
    // Main's own names are never touched.
    strict_1.default.equal(fixture.read('docs/ledger.md'), 'landed 0003_main_side\n');
    // A bare number is listed, not rewritten; a hex digest is not a number.
    strict_1.default.match(census, /see migration 0003 for/u);
    strict_1.default.match(result.stdout, /check by hand: test\/architecture\/census\.test\.ts:2/u);
    strict_1.default.doesNotMatch(result.stdout, /census\.test\.ts:3/u);
    strict_1.default.match(result.stdout, /regenerate db\/schema\.snapshot\.json/u);
    // Idempotent.
    const again = fixture.cli(MIGRATIONS, '--check');
    strict_1.default.equal(again.status, 0, again.stderr);
    strict_1.default.match(again.stdout, /already follow main; nothing to rename/u);
});
(0, node_test_1.default)('BUILD-MODE-2 migrations: refuses to rename, edit or drop a migration that reached main', (t) => {
    const fixture = migrationCollision(t);
    for (const [entries, reason] of [
        [
            { 'db/migrations/0002_b.sql': sql('edited') },
            /differs from main: .*append-only/u,
        ],
        [
            {
                'db/migrations/0002_b.sql': null,
                'db/migrations/0002_renamed.sql': sql('b'),
            },
            /0002_b\.sql is on main but not in this tree/u,
        ],
        [
            { 'db/migrations/0006_main_side.sql': sql('dup') },
            /reuses the description/u,
        ],
    ]) {
        fixture.run('reset', '-q', '--hard');
        fixture.run('clean', '-qfd');
        fixture.write(entries);
        const before = fixture.run('status', '--porcelain');
        const result = fixture.cli(MIGRATIONS);
        strict_1.default.equal(result.status, 3, `a change to a migration on main was not refused (${String(reason)}): ${result.stdout}`);
        strict_1.default.match(result.stderr, reason);
        strict_1.default.equal(fixture.run('status', '--porcelain'), before, 'a refusal wrote');
    }
    // A packet that has not merged main yet is told to merge first.
    fixture.run('reset', '-q', '--hard', 'HEAD^1');
    strict_1.default.throws(() => (0, renumber_migrations_mjs_1.planMigrationRenumber)({ base: 'main', root: fixture.root }), /0003_main_side\.sql is on main but not in this tree: merge main first/u);
});
const rungFile = (body) => `${body}\n`;
const runtime = (surface) => `export const T = {\n  [REQUEST_RUNTIME_PROJECTION_FAMILIES.surface]: {\n    capabilityId: 'x',\n    // ${String(surface)} reads the last thing.\n    maximumSupportedVersion: ${String(surface)},\n  },\n};\n`;
/** main claimed surface 61 and operation 12 while the packet claimed the same. */
function rungCollision(t, packetRaisesRuntime = true) {
    const fixture = tree(t, {
        [`${renumber_rungs_mjs_1.RUNG_DIRECTORY}/billing.ts`]: rungFile('export const BILLING_READER = 30;\nexport const OLD_OPERATION_READER = 11;\nexport const BOOKING_FULFILMENT_READER = 6;\nexport const SOME_QUERY_READER = 7;'),
        [`${renumber_rungs_mjs_1.RUNG_DIRECTORY}/surface.ts`]: rungFile('export const BOARD_READER = 60;'),
        [renumber_rungs_mjs_1.RUNTIME_FILE]: runtime(60),
    });
    fixture.run('checkout', '-qb', 'packet');
    fixture.write({
        [`${renumber_rungs_mjs_1.RUNG_DIRECTORY}/packet.ts`]: rungFile('/** Rung 61 reads the packet feature. */\nexport const PACKET_FEATURE_READER = 61;\nexport const PACKET_ALIAS_READER = 61;\nexport const PACKET_OPERATION_READER = 12;\nexport const PACKET_MODEL_READER = 2;\nexport const PACKET_REUSE_READER = BOARD_READER;'),
        ...(packetRaisesRuntime ? { [renumber_rungs_mjs_1.RUNTIME_FILE]: runtime(61) } : {}),
        'test/evidence/PACKET.expected-red.json': JSON.stringify({
            entries: [
                {
                    file: `${renumber_rungs_mjs_1.RUNG_DIRECTORY}/packet.ts`,
                    original: 'export const PACKET_FEATURE_READER = 61;',
                },
            ],
        }),
    });
    fixture.commit('packet');
    fixture.run('checkout', '-q', 'main');
    fixture.write({
        [`${renumber_rungs_mjs_1.RUNG_DIRECTORY}/main.ts`]: rungFile('export const MAIN_FEATURE_READER = 61;\nexport const MAIN_OPERATION_READER = 12;\nexport const MAIN_MODEL_READER = 2;'),
        [renumber_rungs_mjs_1.RUNTIME_FILE]: runtime(61),
    });
    fixture.commit('main moved');
    fixture.run('checkout', '-q', 'packet');
    fixture.run('merge', '-q', '--no-edit', 'main');
    return fixture;
}
(0, node_test_1.default)('BUILD-MODE-2 rungs: a collision moves after main, per family, sharing kept, the runtime maximum follows', (t) => {
    const fixture = rungCollision(t);
    const check = fixture.cli(RUNGS, '--check');
    strict_1.default.equal(check.status, 1, check.stderr);
    strict_1.default.equal(fixture.run('status', '--porcelain'), '', '--check wrote');
    const result = fixture.cli(RUNGS);
    strict_1.default.equal(result.status, 0, result.stderr);
    const packet = fixture.read(`${renumber_rungs_mjs_1.RUNG_DIRECTORY}/packet.ts`);
    strict_1.default.match(packet, /PACKET_FEATURE_READER = 62;/u);
    strict_1.default.match(packet, /PACKET_ALIAS_READER = 62;/u);
    strict_1.default.match(packet, /PACKET_OPERATION_READER = 13;/u);
    strict_1.default.match(packet, /PACKET_MODEL_READER = 3;/u);
    strict_1.default.match(packet, /PACKET_REUSE_READER = BOARD_READER;/u);
    strict_1.default.match(fixture.read(`${renumber_rungs_mjs_1.RUNG_DIRECTORY}/main.ts`), /MAIN_FEATURE_READER = 61;/u);
    strict_1.default.match(fixture.read('test/evidence/PACKET.expected-red.json'), /PACKET_FEATURE_READER = 62;/u);
    strict_1.default.match(fixture.read(renumber_rungs_mjs_1.RUNTIME_FILE), /maximumSupportedVersion: 62,/u);
    strict_1.default.match(result.stdout, /check by hand: .*packet\.ts:1 may name an old rung/u);
    strict_1.default.match(result.stdout, /runtime's operation maximum/u);
    const again = fixture.cli(RUNGS, '--check');
    strict_1.default.equal(again.status, 0, again.stderr);
});
(0, node_test_1.default)('BUILD-MODE-2 rungs: the runtime maximum never rises for a rung the packet did not claim to read', (t) => {
    const fixture = rungCollision(t, false);
    const result = fixture.cli(RUNGS);
    strict_1.default.equal(result.status, 0, result.stderr);
    strict_1.default.match(fixture.read(`${renumber_rungs_mjs_1.RUNG_DIRECTORY}/packet.ts`), /PACKET_FEATURE_READER = 62;/u);
    strict_1.default.match(fixture.read(renumber_rungs_mjs_1.RUNTIME_FILE), /maximumSupportedVersion: 61,/u, 'the runtime surface maximum rose for a rung the packet did not claim to read');
    strict_1.default.match(result.stdout, /check by hand: the runtime's surface maximum is 61/u);
});
(0, node_test_1.default)('BUILD-MODE-2 rungs: a packet can qualify an inherited surface rung before merging main', (t) => {
    const billing = `${renumber_rungs_mjs_1.RUNG_DIRECTORY}/billing.ts`;
    const main = `${renumber_rungs_mjs_1.RUNG_DIRECTORY}/main.ts`;
    const packet = `${renumber_rungs_mjs_1.RUNG_DIRECTORY}/packet.ts`;
    const qualified = rungFile('export const BILLING_SURFACE_READER = 30;\nexport const BILLING_READER = BILLING_SURFACE_READER;');
    const fixture = tree(t, {
        [billing]: rungFile('export const BILLING_READER = 30;'),
        [renumber_rungs_mjs_1.RUNTIME_FILE]: '// The runtime takes its maxima from the rung registry.\n',
    });
    fixture.run('checkout', '-qb', 'packet');
    fixture.write({
        [billing]: qualified,
        [packet]: rungFile('export const PACKET_SURFACE_READER = 31;'),
    });
    const packetHead = fixture.commit('qualify billing and add a packet rung');
    fixture.run('checkout', '-q', 'main');
    const mainRung = rungFile('export const MAIN_SURFACE_READER = 31;');
    fixture.write({ [main]: mainRung });
    const mainHead = fixture.commit('main advances');
    fixture.run('checkout', '-q', 'packet');
    fixture.run('merge', '-q', '--no-commit', '--no-ff', mainHead);
    strict_1.default.equal(fixture.run('rev-parse', 'MERGE_HEAD'), mainHead);
    const result = fixture.cli(RUNGS, '--branch', packetHead);
    strict_1.default.equal(result.status, 0, result.stderr);
    strict_1.default.equal(fixture.read(billing), qualified);
    strict_1.default.equal(fixture.read(main), mainRung);
    strict_1.default.equal(fixture.read(packet), rungFile('export const PACKET_SURFACE_READER = 32;'));
    const again = fixture.cli(RUNGS, '--branch', packetHead, '--check');
    strict_1.default.equal(again.status, 0, again.stderr);
});
(0, node_test_1.default)('BUILD-MODE-2 rungs: refuses a renumbered base rung, a removed one and a name without its family', (t) => {
    const fixture = rungCollision(t);
    for (const [entries, reason] of [
        [
            {
                [`${renumber_rungs_mjs_1.RUNG_DIRECTORY}/surface.ts`]: rungFile('export const BOARD_READER = 59;'),
            },
            /BOARD_READER is 60 on main and 59 here/u,
        ],
        [
            { [`${renumber_rungs_mjs_1.RUNG_DIRECTORY}/surface.ts`]: rungFile('// gone') },
            /BOARD_READER .* is on main but not in this tree/u,
        ],
        [
            {
                [`${renumber_rungs_mjs_1.RUNG_DIRECTORY}/surface.ts`]: rungFile('export const BOARD_SURFACE_READER = 60;\n/*\nexport const BOARD_READER = BOARD_SURFACE_READER;\n*/'),
            },
            /BOARD_READER .* is on main but not in this tree/u,
        ],
        [
            {
                [`${renumber_rungs_mjs_1.RUNG_DIRECTORY}/surface.ts`]: rungFile('export const BOARD_SURFACE_READER = 59;\nexport const BOARD_READER = BOARD_SURFACE_READER;'),
            },
            /BOARD_READER is 60 on main and 59 here/u,
        ],
        [
            {
                [`${renumber_rungs_mjs_1.RUNG_DIRECTORY}/odd.ts`]: rungFile('export const ODD_FULFILMENT_READER = 12;'),
            },
            /ODD_FULFILMENT_READER = 12 does not name its family/u,
        ],
        [
            {
                [`${renumber_rungs_mjs_1.RUNG_DIRECTORY}/twice.ts`]: rungFile('export const BOARD_READER = 60;'),
            },
            /BOARD_READER is declared twice/u,
        ],
    ]) {
        fixture.run('reset', '-q', '--hard');
        fixture.run('clean', '-qfd');
        fixture.write(entries);
        const before = fixture.run('status', '--porcelain');
        const result = fixture.cli(RUNGS);
        strict_1.default.equal(result.status, 3, `a change to a rung on main was not refused (${String(reason)}): ${result.stdout}`);
        strict_1.default.match(result.stderr, reason);
        strict_1.default.equal(fixture.run('status', '--porcelain'), before, 'a refusal wrote');
    }
});
(0, node_test_1.default)('BUILD-MODE-2 rungs: D1 refuses a rung declaration the scan cannot parse, naming file:line', (t) => {
    for (const form of [
        'export const X_SURFACE_READER = 61; // assigned later',
        'export const X_SURFACE_READER = 61 as const;',
        'export const X_SURFACE_READER: number = 61;',
        'export const X_SURFACE_READER =\n  61;',
        'export const X_SURFACE_READER = 60 + 1;',
    ]) {
        const fixture = rungCollision(t);
        fixture.write({ [`${renumber_rungs_mjs_1.RUNG_DIRECTORY}/odd.ts`]: rungFile(`\n${form}`) });
        const before = fixture.run('status', '--porcelain');
        const result = fixture.cli(RUNGS);
        strict_1.default.equal(result.status, 3, `${form}: ${result.stdout}`);
        strict_1.default.match(result.stderr, /odd\.ts:2 declares a rung the scan cannot parse/u);
        strict_1.default.equal(fixture.run('status', '--porcelain'), before);
    }
});
(0, node_test_1.default)('BUILD-MODE-2 rungs: residual D1 refuses an integer literal inside a reader/floor structure, and allows named references', (t) => {
    for (const form of [
        'export const X_SURFACE_READER = Object.freeze({\n  feature: 61,\n});',
        'export const X_SURFACE_READER = { feature: 61 } as const;',
        'export const X_SURFACE_READER = [61][0];',
    ]) {
        const fixture = rungCollision(t);
        fixture.write({ [`${renumber_rungs_mjs_1.RUNG_DIRECTORY}/odd.ts`]: rungFile(`\n${form}`) });
        const before = fixture.run('status', '--porcelain');
        const result = fixture.cli(RUNGS);
        strict_1.default.equal(result.status, 3, `${form}: ${result.stdout}`);
        strict_1.default.match(result.stderr, /odd\.ts:\d+ puts an integer literal inside/u);
        strict_1.default.equal(fixture.run('status', '--porcelain'), before);
    }
    const table = rungCollision(t);
    table.write({
        [`${renumber_rungs_mjs_1.RUNG_DIRECTORY}/table.ts`]: rungFile('export const T_TRIGGER_READER = Object.freeze({\n  a: BOARD_READER,\n  // rung 61 note\n  b2: PACKET_FEATURE_READER,\n} satisfies Record<string, number>);'),
    });
    strict_1.default.equal(table.cli(RUNGS).status, 0);
    const added = rungCollision(t);
    added.write({
        [`${renumber_rungs_mjs_1.RUNG_DIRECTORY}/table.ts`]: rungFile('export const T_TRIGGER_READER = Object.freeze({\n  a: BOARD_READER,\n  recordArchived: 61,\n});'),
    });
    const result = added.cli(RUNGS);
    strict_1.default.equal(result.status, 3);
    strict_1.default.match(result.stderr, /table\.ts:3 puts an integer literal/u);
});
(0, node_test_1.default)('BUILD-MODE-2 rungs: a tip refusal fires before any file is rewritten', (t) => {
    const fixture = rungCollision(t);
    fixture.run('reset', '-q', '--hard', 'HEAD^1');
    fixture.run('cherry-pick', 'main');
    const before = fixture.run('status', '--porcelain');
    const result = fixture.cli(RUNGS);
    strict_1.default.equal(result.status, 3, result.stdout);
    strict_1.default.match(result.stderr, /cannot find the merge of main/u);
    strict_1.default.equal(fixture.run('status', '--porcelain'), before);
    strict_1.default.equal(before, '');
});
(0, node_test_1.default)('BUILD-MODE-2 rungs: D2 refuses to raise the maximum over a main rung above its literal', (t) => {
    const fixture = tree(t, {
        [`${renumber_rungs_mjs_1.RUNG_DIRECTORY}/surface.ts`]: rungFile('export const BOARD_READER = 60;\nexport const STAGED_SURFACE_READER = 61;'),
        [renumber_rungs_mjs_1.RUNTIME_FILE]: runtime(60),
    });
    fixture.run('checkout', '-qb', 'packet');
    fixture.write({
        [`${renumber_rungs_mjs_1.RUNG_DIRECTORY}/mine.ts`]: rungFile('export const MINE_SURFACE_READER = 61;'),
        [renumber_rungs_mjs_1.RUNTIME_FILE]: runtime(61),
    });
    fixture.commit('packet');
    fixture.run('checkout', '-q', 'main');
    fixture.write({ 'docs/x.md': 'x\n' });
    fixture.commit('main moved');
    fixture.run('checkout', '-q', 'packet');
    fixture.run('merge', '-q', '--no-edit', 'main');
    const result = fixture.cli(RUNGS);
    strict_1.default.equal(result.status, 3, result.stdout);
    strict_1.default.match(result.stderr, /STAGED_SURFACE_READER = 61 .* above the runtime's surface maximum 60/u);
    strict_1.default.match(fixture.read(renumber_rungs_mjs_1.RUNTIME_FILE), /maximumSupportedVersion: 61,/u);
    strict_1.default.match(result.stderr, /or renumber this packet by hand/u);
});
(0, node_test_1.default)('BUILD-MODE-2 rungs: D3 a commit after the merge does not make the merged literal the packet claim', (t) => {
    const fixture = rungCollision(t, false);
    // Unclaimed packet; main raised the literal to 61. A fixup commit lands after the merge.
    fixture.write({ 'docs/fixup.md': 'fixup\n' });
    fixture.commit('fixup after the merge');
    const result = fixture.cli(RUNGS);
    strict_1.default.equal(result.status, 0, result.stderr);
    strict_1.default.match(fixture.read(renumber_rungs_mjs_1.RUNTIME_FILE), /maximumSupportedVersion: 61,/u);
    strict_1.default.doesNotMatch(result.stdout, /the packet tip read/u);
    strict_1.default.match(result.stdout, /check by hand: the runtime's surface maximum is 61/u);
});
(0, node_test_1.default)('BUILD-MODE-2 rungs: D3 refuses when the merge of base cannot be found', (t) => {
    const fixture = rungCollision(t);
    fixture.run('reset', '-q', '--hard', 'HEAD^1');
    fixture.run('checkout', '-q', '--', '.');
    // Rebase-like: replay main's commit under the packet as a plain commit.
    fixture.run('cherry-pick', 'main');
    const result = fixture.cli(RUNGS);
    strict_1.default.equal(result.status, 3, result.stdout);
    strict_1.default.match(result.stderr, /cannot find the merge of main/u);
    const named = fixture.cli(RUNGS, '--branch', 'packet');
    strict_1.default.equal(named.status, 0, named.stderr);
});
(0, node_test_1.default)('BUILD-MODE-2 strict mode: both scripts refuse before reading or writing, exactly as before', (t) => {
    const fixture = migrationCollision(t);
    const strictTrees = [
        ['env', { NORTH_STAR_BUILD_MODE: 'off' }],
        ['file', {}],
    ];
    for (const [how, env] of strictTrees) {
        if (how === 'file') {
            fixture.write({
                'build-mode.json': JSON.stringify({
                    enabled: true,
                    switches: { mergeTimeRenumbering: false },
                    version: 1,
                }),
            });
        }
        const before = fixture.run('status', '--porcelain');
        for (const script of [MIGRATIONS, RUNGS]) {
            const result = (0, node_child_process_1.spawnSync)(process.execPath, [script, '--base', 'main'], {
                cwd: fixture.root,
                encoding: 'utf8',
                env: { ...process.env, NORTH_STAR_BUILD_MODE: '', ...env },
            });
            strict_1.default.equal(result.status, 2, `strict mode (${how}) did not refuse: ${result.stdout}`);
            strict_1.default.match(result.stderr, /strict mode .*renumber by hand\. Nothing was read or written\./u);
        }
        strict_1.default.equal(fixture.run('status', '--porcelain'), before, `${how}: strict wrote`);
    }
    // A tree without build-mode.json is strict too.
    fixture.write({ 'build-mode.json': null });
    const missing = (0, node_child_process_1.spawnSync)(process.execPath, [MIGRATIONS, '--base', 'main'], {
        cwd: fixture.root,
        encoding: 'utf8',
        env: { ...process.env, NORTH_STAR_BUILD_MODE: '' },
    });
    strict_1.default.equal(missing.status, 2);
    strict_1.default.ok((0, node_fs_1.existsSync)((0, node_path_1.join)(fixture.root, 'db/migrations/0003_packet.sql')));
});
(0, node_test_1.default)('BUILD-MODE-2 rungs: every rung on this tree has a family, and the ladder needs no move', () => {
    const plan = (0, renumber_rungs_mjs_1.planRungRenumber)({ base: 'HEAD', root: (0, node_path_1.resolve)('.') });
    strict_1.default.deepEqual(plan.moves, []);
    for (const [name, { value }] of plan.ladder.rungs) {
        const family = (0, renumber_rungs_mjs_1.familyOf)(name, value, plan.ladder);
        strict_1.default.ok(['agent', 'model', 'operation', 'query', 'surface'].includes(family), name);
    }
    strict_1.default.deepEqual(Object.keys(renumber_rungs_mjs_1.FAMILY_EXCEPTIONS), [
        'BOOKING_FULFILMENT_READER',
        'OPEN_ITEM_POSTING_READER',
    ]);
    // HOT-FILES-1: the runtime maximum is the registry's, not a literal.
    strict_1.default.equal(plan.ladder.literal, undefined);
    strict_1.default.match((0, node_fs_1.readFileSync)('packages/runtime/src/request-runtime-view.ts', 'utf8'), /maximumSupportedVersion: SURFACE_READER_MAXIMUM,/u);
});
