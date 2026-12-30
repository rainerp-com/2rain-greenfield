"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const preflight_mjs_1 = require("../../scripts/preflight.mjs");
const build_mode_mjs_1 = require("../../scripts/build-mode.mjs");
const language_coverage_decisions_js_1 = require("../helpers/language-coverage-decisions.js");
const plan = (files, all = files) => (0, preflight_mjs_1.steps)({ base: 'x', files, all });
const changed = (...names) => names;
(0, node_test_1.default)('a migration without its schema snapshot is named, with the regeneration command', () => {
    const problem = (0, preflight_mjs_1.migrationSnapshotProblem)(changed('db/migrations/0042_x.sql', 'package.json'));
    strict_1.default.match(problem ?? '', /db\/migrations\/0042_x\.sql changed but db\/schema\.snapshot\.json did not/u);
    strict_1.default.match(problem ?? '', /regenerate-schema-snapshot/u);
    // Red that dies alone: carrying the snapshot clears it; no migration needs none.
    strict_1.default.equal((0, preflight_mjs_1.migrationSnapshotProblem)(changed('db/migrations/0042_x.sql', 'db/schema.snapshot.json')), undefined);
    strict_1.default.equal((0, preflight_mjs_1.migrationSnapshotProblem)(changed('package.json')), undefined);
});
(0, node_test_1.default)('a release or migration change without the replay snapshot warns with the regeneration command', () => {
    const snapshot = 'test/postgres/fresh-tenant-full-replay-schema.snapshot.json';
    strict_1.default.match((0, preflight_mjs_1.replaySnapshotWarning)(changed('apps/web/release/app.compiled/index.json')) ?? '', /generate-fresh-tenant-full-replay-schema/u);
    strict_1.default.equal((0, preflight_mjs_1.replaySnapshotWarning)(changed('apps/web/release/app.compiled/index.json', snapshot)), undefined);
    strict_1.default.equal((0, preflight_mjs_1.replaySnapshotWarning)(changed('README.md')), undefined);
});
(0, node_test_1.default)('failing test names are read from TAP output', () => {
    strict_1.default.deepEqual((0, preflight_mjs_1.failedTestNames)('ok 1 - fine\nnot ok 2 - the shard lists differ\n  ---\n    not ok 3 - nested\n'), ['the shard lists differ', 'nested']);
});
(0, node_test_1.default)('preflight checks gateway, tenant inventory and shell inputs only when they change', () => {
    const gateway = 'test/integration/semantic-gateways.test.ts';
    const tables = 'test/architecture/tenant-completeness.test.ts';
    const command = (...paths) => plan(paths).find((item) => item.id === 'changed-contracts')?.command;
    strict_1.default.equal(command('docs/notes.md'), undefined);
    for (const file of [
        'packages/runtime/src/semantic-operation-gateway.ts',
        'packages/runtime/src/semantic-query-gateway.ts',
        'packages/runtime/src/semantic-gateway-api-adapters.ts',
        gateway,
    ]) {
        strict_1.default.deepEqual(command(file)?.slice(-1), [gateway], file);
        strict_1.default.ok(!command(file)?.includes(tables));
    }
    for (const file of [
        'db/schema.snapshot.json',
        'db/migrations/1234_new.sql',
        'packages/dev-tooling/src/tenant-completeness.ts',
        'test/architecture/tenant-completeness.manifest.json',
        tables,
    ]) {
        strict_1.default.deepEqual(command(file)?.slice(-1), [tables], file);
        strict_1.default.ok(!command(file)?.includes(gateway));
    }
    const tour = 'test/unit/learn-tour.test.ts';
    for (const file of [
        'apps/web/src/surface-runtime.ts',
        'apps/web/src/component-registry.ts',
        tour,
    ]) {
        strict_1.default.deepEqual(command(file)?.slice(-1), [tour], file);
    }
    strict_1.default.deepEqual(command(gateway, tables, tour)?.slice(-3), [
        gateway,
        tables,
        tour,
    ]);
    const both = command(gateway, tables);
    strict_1.default.deepEqual(both?.slice(-2), [gateway, tables]);
    strict_1.default.ok(both?.includes('--test-skip-pattern=^ADR-0011 enumeration discovers unclassified tables'));
});
(0, node_test_1.default)('preflight runs every check the lanes keep failing on, each with a remedy', () => {
    const list = plan(['a.ts'], ['a.ts']);
    strict_1.default.deepEqual(list.map((step) => step.id), [
        'base',
        'format',
        'lint',
        'typecheck',
        'declarations',
        'language-coverage',
        'schema-snapshot',
        'file-sizes',
        'records',
        'app-release',
        'release-lineage',
        'expected-red',
        'general-block',
        'hygiene',
        'reachability',
        'lock-observability',
        'surface',
        'ci-evidence',
    ]);
    for (const step of list) {
        strict_1.default.ok(step.remedy.length > 20, `${step.id} says what to do`);
        strict_1.default.ok(step.command !== undefined || step.check !== undefined, `${step.id} runs something`);
    }
    const commands = new Map(list.map((step) => [step.id, (step.command ?? []).join(' ')]));
    strict_1.default.match(commands.get('records') ?? '', /scripts\/check-records\.sh$/u);
    strict_1.default.match(commands.get('app-release') ?? '', /check:app-release$/u);
    strict_1.default.match(commands.get('release-lineage') ?? '', /check:release-lineage$/u);
    strict_1.default.match(commands.get('expected-red') ?? '', /scripts\/check-expected-red\.sh$/u);
    strict_1.default.match(commands.get('hygiene') ?? '', /repository-hygiene\.test\.ts/u);
    strict_1.default.match(commands.get('reachability') ?? '', /test-reachability\.test\.ts/u);
    strict_1.default.match(commands.get('surface') ?? '', /surface-grammar-conformance\.test\.ts/u);
    strict_1.default.match(commands.get('surface') ?? '', /surface-runtime-seam\.test\.ts/u);
    strict_1.default.match(commands.get('language-coverage') ?? '', /preflight-language-coverage\.ts/u);
    // Each family runs the exact thing CI runs, so each is pinned by what it runs.
    const commandOf = (id) => commands.get(id) ?? '';
    strict_1.default.match(commandOf('format'), /prettier --check a\.ts$/u);
    strict_1.default.match(commandOf('typecheck'), /pnpm typecheck$/u);
    const declarations = list.find((step) => step.id === 'declarations');
    strict_1.default.notEqual(declarations?.skip, true, 'preflight skipped declaration emission');
    strict_1.default.deepEqual(declarations?.command, [
        'corepack',
        'pnpm',
        'exec',
        'tsc',
        '--project',
        'tsconfig.build.json',
        '--emitDeclarationOnly',
        '--outDir',
        'test-results/preflight-declarations',
    ], 'preflight must emit public declarations with the build configuration');
    strict_1.default.match(commandOf('lock-observability'), /test-lock-observability\.test\.ts/u);
    strict_1.default.match(commandOf('surface'), /surface-data-binding\.test\.ts/u);
    for (const pin of ['evidence-on-demand', 'ci-tiers', 'preflight']) {
        strict_1.default.match(commandOf('ci-evidence'), new RegExp(`${pin}\\.test\\.ts`, 'u'));
    }
    // The hygiene step skips only the one lock case, never a whole file.
    strict_1.default.match(commandOf('hygiene'), /--test-skip-pattern=matrix lock and legacy-process waits/u);
});
(0, node_test_1.default)('a changed file list that holds nothing formattable skips format and lint', () => {
    const list = plan([], []);
    strict_1.default.equal(list.find((step) => step.id === 'format')?.skip, true);
    strict_1.default.equal(list.find((step) => step.id === 'lint')?.skip, true);
    const some = plan(['a.ts', 'b.json'], []);
    strict_1.default.equal(some.find((step) => step.id === 'format')?.skip, false);
    strict_1.default.match((some.find((step) => step.id === 'lint')?.command ?? []).join(' '), /eslint a\.ts$/u);
});
(0, node_test_1.default)('the preflight command is a package script and the packet record makes it mandatory', () => {
    const manifest = JSON.parse((0, node_fs_1.readFileSync)('package.json', 'utf8'));
    strict_1.default.equal(manifest.scripts.preflight, 'node scripts/preflight.mjs');
    strict_1.default.match((0, node_fs_1.readFileSync)('docs/execution/packets/CI-8.md', 'utf8'), /`pnpm preflight` is mandatory before any full-run dispatch/u);
});
(0, node_test_1.default)('a stale language-coverage digest, decision or observation snapshot is named, each alone', () => {
    // HOT-FILES-1: the reviewed base and the packet files carry no digest; in
    // build mode preflight derives the digests and writes nothing, and in strict
    // mode coverage-digests.json must be current, each stale part named alone.
    const dir = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'ci-8-coverage-'));
    const basePath = (0, node_path_1.join)(dir, 'base.json');
    const digestsPath = (0, node_path_1.join)(dir, 'digests.json');
    const packets = (0, node_path_1.join)(dir, 'decisions');
    (0, node_fs_1.cpSync)(language_coverage_decisions_js_1.COVERAGE_DECISIONS_PACKET_DIRECTORY, packets, { recursive: true });
    const run = (buildMode, extra = {}) => {
        const env = {
            ...process.env,
            PREFLIGHT_DECISIONS_PATH: basePath,
            PREFLIGHT_DECISIONS_DIRECTORY: packets,
            PREFLIGHT_DIGESTS_PATH: digestsPath,
            ...extra,
        };
        // BUILD-MODE-1: the strict behaviour is what most of this test pins.
        if (buildMode === 'off')
            env.NORTH_STAR_BUILD_MODE = 'off';
        else
            delete env.NORTH_STAR_BUILD_MODE;
        return (0, node_child_process_1.spawnSync)(process.execPath, ['--import', 'tsx', 'test/helpers/preflight-language-coverage.ts'], { encoding: 'utf8', env });
    };
    try {
        const reviewedDecisions = (0, language_coverage_decisions_js_1.readReviewedCoverageDecisions)(process.cwd());
        (0, node_fs_1.writeFileSync)(basePath, JSON.stringify(reviewedDecisions));
        const missing = run('off');
        strict_1.default.equal(missing.status, 1);
        strict_1.default.match(missing.stderr, /strict mode needs .*digests\.json/u);
        const written = run('off', { PREFLIGHT_WRITE_DIGESTS: '1' });
        strict_1.default.equal(written.status, 0, written.stderr);
        const original = JSON.parse((0, node_fs_1.readFileSync)(digestsPath, 'utf8'));
        strict_1.default.equal(Object.keys(original.decisions).length, 3);
        const strict = (edit) => {
            const digests = structuredClone(original);
            edit(digests);
            (0, node_fs_1.writeFileSync)(digestsPath, JSON.stringify(digests));
            return run('off');
        };
        if ((0, build_mode_mjs_1.buildModeSwitch)('languageCoverageDigestRegeneration')) {
            // Build mode: a stale or absent digests file does not matter and is
            // never written; an obligation kind outside every reviewed list fails.
            strict((value) => {
                value.ledgerDigest = 'sha256:stale';
            });
            const derived = run('on');
            strict_1.default.equal(derived.status, 0, derived.stderr);
            strict_1.default.match(derived.stdout, /\(build mode\): digests derived/u);
            strict_1.default.match((0, node_fs_1.readFileSync)(digestsPath, 'utf8'), /sha256:stale/u);
            const [removed, ...obligationKinds] = reviewedDecisions.obligationKinds;
            strict_1.default.ok(removed);
            const reducedBasePath = (0, node_path_1.join)(dir, 'base-missing-kind.json');
            (0, node_fs_1.writeFileSync)(reducedBasePath, JSON.stringify({ ...reviewedDecisions, obligationKinds }));
            const newKind = run('on', {
                PREFLIGHT_DECISIONS_PATH: reducedBasePath,
            });
            strict_1.default.equal(newKind.status, 1);
            strict_1.default.match(newKind.stderr, /LANGUAGE_COVERAGE_PREFLIGHT_NEW_OBLIGATION_KIND/u);
            strict_1.default.deepEqual(newKind.stderr.split('\n').filter((line) => line.startsWith('  - ')), [`  - ${removed}`]);
            // The packet's own file reviews the kind: green again, base untouched.
            const packetPath = (0, node_path_1.join)(packets, 'SOME-PACKET.json');
            (0, node_fs_1.writeFileSync)(packetPath, JSON.stringify({ packet: 'SOME-PACKET', obligationKinds: [removed] }));
            const reviewed = run('on', {
                PREFLIGHT_DECISIONS_PATH: reducedBasePath,
            });
            strict_1.default.equal(reviewed.status, 0, reviewed.stderr);
            (0, node_fs_1.rmSync)(packetPath);
        }
        const clean = strict(() => undefined);
        strict_1.default.equal(clean.status, 0, clean.stderr);
        const document = strict((value) => {
            value.ledgerDigest = 'sha256:stale';
        });
        strict_1.default.equal(document.status, 1);
        strict_1.default.match(document.stderr, /LANGUAGE_COVERAGE_PREFLIGHT_STALE/u);
        strict_1.default.match(document.stderr, /ledgerDigest is sha256:stale/u);
        strict_1.default.doesNotMatch(document.stderr, /decision\(s\) name an older/u);
        strict_1.default.doesNotMatch(document.stderr, /observationSnapshot differs/u);
        const decision = strict((value) => {
            const first = Object.values(value.decisions)[0];
            if (first === undefined)
                throw new Error('no decisions');
            first.ledgerDigest = 'sha256:stale';
        });
        strict_1.default.equal(decision.status, 1);
        strict_1.default.match(decision.stderr, /decision\(s\) name an older ledger digest/u);
        strict_1.default.doesNotMatch(decision.stderr, /ledgerDigest is /u);
        const snapshot = strict((value) => {
            value.observationSnapshot = { stale: true };
        });
        strict_1.default.equal(snapshot.status, 1);
        strict_1.default.match(snapshot.stderr, /observationSnapshot differs/u);
        strict_1.default.doesNotMatch(snapshot.stderr, /ledgerDigest is /u);
        // A rationale sentence added by a packet changes the decision record, so
        // a strict tree whose digests predate it is refused until regenerated.
        strict(() => undefined);
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(packets, 'LATER.json'), JSON.stringify({
            packet: 'LATER',
            rationale: { unobserved: 'A later packet reviewed this.' },
        }));
        const moved = run('off');
        strict_1.default.equal(moved.status, 1);
        strict_1.default.match(moved.stderr, /decision\(s\) name an older ledger digest or decision record/u);
    }
    finally {
        (0, node_fs_1.rmSync)(dir, { recursive: true, force: true });
    }
});
(0, node_test_1.default)('the schema-snapshot step fails on a migration alone and only warns on a release alone', () => {
    const run = (all) => {
        const step = (0, preflight_mjs_1.steps)({ base: 'x', files: [], all }).find((candidate) => candidate.id === 'schema-snapshot');
        return step.check();
    };
    const migration = run(['db/migrations/0042_x.sql']);
    strict_1.default.equal(migration.ok, false);
    strict_1.default.match(migration.output, /db\/schema\.snapshot\.json did not/u);
    const release = run(['apps/web/release/app.compiled/index.json']);
    strict_1.default.equal(release.ok, true);
    strict_1.default.match(release.output, /^WARNING: /u);
    strict_1.default.deepEqual(run(['README.md']), { ok: true, output: '' });
});
(0, node_test_1.default)('a base that cannot be found is a failed step with a remedy, not a silent skip', () => {
    const list = (0, preflight_mjs_1.steps)({
        base: 'main',
        files: [],
        all: [],
        error: 'neither origin/main nor main exists in this repository',
    });
    const base = list.find((step) => step.id === 'base');
    strict_1.default.ok(base);
    const result = base.check();
    strict_1.default.equal(result.ok, false);
    strict_1.default.match(result.output, /neither origin\/main nor main/u);
    strict_1.default.match(base.remedy, /git fetch origin main/u);
    // With a base the same step passes.
    const found = (0, preflight_mjs_1.steps)({ base: 'abc', files: [], all: [] });
    strict_1.default.equal(found.find((step) => step.id === 'base')?.check().ok, true);
});
(0, node_test_1.default)('changedFiles reports a missing base', async () => {
    const dir = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'ci-8-nobase-'));
    const previous = process.cwd();
    try {
        (0, node_child_process_1.spawnSync)('git', ['init', '-q', '-b', 'topic'], { cwd: dir });
        process.chdir(dir);
        const { changedFiles } = await import('../../scripts/preflight.mjs');
        const result = changedFiles();
        strict_1.default.deepEqual(result.files, []);
        strict_1.default.match(result.error ?? '', /neither origin\/main nor main/u);
    }
    finally {
        process.chdir(previous);
        (0, node_fs_1.rmSync)(dir, { recursive: true, force: true });
    }
});
