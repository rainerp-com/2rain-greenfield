"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const build_mode_js_1 = require("../../packages/dev-tooling/src/build-mode.js");
const build_mode_mjs_1 = require("../../scripts/build-mode.mjs");
const language_conformance_ledger_js_1 = require("../helpers/language-conformance-ledger.js");
const language_coverage_regenerate_js_1 = require("../helpers/language-coverage-regenerate.js");
const migration_list_js_1 = require("../helpers/migration-list.js");
const language_coverage_decisions_js_1 = require("../helpers/language-coverage-decisions.js");
const record_claim_fidelity_js_1 = require("./record-claim-fidelity.js");
function withTree(files, run) {
    const root = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'build-mode-'));
    try {
        for (const [path, body] of Object.entries(files)) {
            (0, node_fs_1.writeFileSync)((0, node_path_1.join)(root, path), body);
        }
        return run(root);
    }
    finally {
        (0, node_fs_1.rmSync)(root, { recursive: true, force: true });
    }
}
const config = (enabled, switches) => JSON.stringify({ enabled, switches, version: 1 });
(0, node_test_1.default)('BUILD-MODE-1: the env can only force strict', () => {
    strict_1.default.deepEqual([...build_mode_js_1.BUILD_MODE_SWITCHES], [...build_mode_mjs_1.BUILD_MODE_SWITCHES]);
    const off = { NORTH_STAR_BUILD_MODE: 'off' };
    for (const name of build_mode_mjs_1.BUILD_MODE_SWITCHES) {
        strict_1.default.equal((0, build_mode_mjs_1.buildModeSwitch)(name, { env: off }), false, name);
        strict_1.default.equal((0, build_mode_js_1.buildModeSwitch)(name, { env: off }), false, name);
    }
});
(0, node_test_1.default)('BUILD-MODE-1: both readers agree; a missing file, enabled=false or a false switch is strict', () => {
    const cases = [
        [{}, false],
        [{ 'build-mode.json': config(true, { trainCapLifted: true }) }, true],
        [{ 'build-mode.json': config(false, { trainCapLifted: true }) }, false],
        [{ 'build-mode.json': config(true, { trainCapLifted: false }) }, false],
        [{ 'build-mode.json': config(true, {}) }, false],
    ];
    for (const [files, expected] of cases) {
        withTree(files, (root) => {
            for (const name of build_mode_mjs_1.BUILD_MODE_SWITCHES) {
                const want = expected && name === 'trainCapLifted';
                strict_1.default.equal((0, build_mode_mjs_1.buildModeSwitch)(name, { env: {}, root }), want);
                strict_1.default.equal((0, build_mode_js_1.buildModeSwitch)(name, { env: {}, root }), want);
            }
        });
    }
    for (const body of [
        '{"enabled":true,"switches":{"trainCapLiftd":true},"version":1}',
        '{"enabled":"yes","switches":{},"version":1}',
        '{"enabled":true,"switches":{},"version":2}',
    ]) {
        withTree({ 'build-mode.json': body }, (root) => {
            strict_1.default.throws(() => (0, build_mode_mjs_1.buildModeSwitch)('trainCapLifted', { env: {}, root }));
            strict_1.default.throws(() => (0, build_mode_js_1.buildModeSwitch)('trainCapLifted', { env: {}, root }));
        });
    }
    strict_1.default.throws(() => (0, build_mode_mjs_1.buildModeSwitch)('everything', { env: {} }));
});
(0, node_test_1.default)('BUILD-MODE-1 migrationListByGlob: build mode derives the list from disk; strict returns the pin', () => {
    const onDisk = (0, node_fs_1.readdirSync)((0, node_path_1.resolve)('db/migrations'))
        .filter((name) => name.endsWith('.sql'))
        .sort();
    strict_1.default.deepEqual((0, migration_list_js_1.expectedMigrationNames)({ buildMode: true }), onDisk);
    const pinned = (0, migration_list_js_1.pinnedMigrationNames)();
    strict_1.default.deepEqual((0, migration_list_js_1.expectedMigrationNames)({ buildMode: false }), pinned);
    withTree({}, (directory) => {
        const write = (...names) => {
            for (const name of (0, node_fs_1.readdirSync)(directory))
                (0, node_fs_1.rmSync)((0, node_path_1.join)(directory, name));
            for (const name of names)
                (0, node_fs_1.writeFileSync)((0, node_path_1.join)(directory, name), '');
        };
        const pin = ['0001_a.sql', '0002_b.sql'];
        // A new migration needs no edit in build mode...
        write('0001_a.sql', '0002_b.sql', '0003_c.sql');
        strict_1.default.deepEqual((0, migration_list_js_1.expectedMigrationNames)({ buildMode: true, directory, pinned: pin }), ['0001_a.sql', '0002_b.sql', '0003_c.sql']);
        // ...and still forces the pin edit in strict mode (the old behaviour).
        strict_1.default.notDeepEqual((0, migration_list_js_1.expectedMigrationNames)({ buildMode: false, directory, pinned: pin }), (0, node_fs_1.readdirSync)(directory).sort());
        // Append-only and contiguous hold in build mode.
        write('0001_a.sql', '0002_renamed.sql', '0003_c.sql');
        strict_1.default.throws(() => (0, migration_list_js_1.expectedMigrationNames)({ buildMode: true, directory, pinned: pin }), /append-only: pinned 0002_b\.sql is now 0002_renamed\.sql/u);
        write('0001_a.sql', '0003_c.sql');
        strict_1.default.throws(() => (0, migration_list_js_1.expectedMigrationNames)({ buildMode: true, directory, pinned: [] }), /must be contiguous/u);
        write('0001_a.sql', '0002_b.sql', '0002_x.sql');
        strict_1.default.throws(() => (0, migration_list_js_1.expectedMigrationNames)({ buildMode: true, directory, pinned: pin }), /must be contiguous/u);
        write('0001_a.sql');
        strict_1.default.throws(() => (0, migration_list_js_1.expectedMigrationNames)({ buildMode: true, directory, pinned: pin }), /append-only: pinned 0002_b\.sql is missing/u);
    });
});
(0, node_test_1.default)('BUILD-MODE-1 recordChecksReportOnly: findings exit 0 in build mode and 1 strict', () => {
    const finding = { findings: [{}] };
    strict_1.default.equal((0, record_claim_fidelity_js_1.recordClaimExitCode)(finding, true), 0);
    strict_1.default.equal((0, record_claim_fidelity_js_1.recordClaimExitCode)(finding, false), 1);
    strict_1.default.equal((0, record_claim_fidelity_js_1.recordClaimExitCode)({ findings: [] }, false), 0);
});
// A synthetic ledger the real evaluator accepts with decisions alone.
function ledger(digest, axes) {
    const full = axes.map(({ axis, values }) => ({
        axis,
        specification: 'authoredLanguage',
        values,
    }));
    return {
        axes: full,
        digest,
        obligations: full
            .flatMap((axis) => axis.values.map((value) => ({
            axis: axis.axis,
            id: `authoredLanguage:${axis.axis}=${JSON.stringify(value)}`,
            specification: 'authoredLanguage',
            value,
        })))
            .sort((left, right) => (left.id < right.id ? -1 : 1)),
        roots: {
            authoredLanguage: {
                exportName: 'VersionedAuthoredApplicationPackage',
                sourcePath: 'packages/canonical-model/src/schemas.ts',
            },
            loweredStorage: {
                exportName: 'StorageTargetPayloadV1',
                sourcePath: 'packages/compiler/src/storage.ts',
            },
        },
        version: 'northstar.language-coverage-ledger/v1',
    };
}
function evaluate(document, current, observed) {
    return (0, language_conformance_ledger_js_1.evaluateLanguageCoverage)({
        acceptedButUnhonoredObligationIds: new Set(),
        creditedProducerFiles: new Set(),
        decisionObservedObligationIds: observed,
        decisions: document.decisions,
        ledger: current,
        observedObligationIds: observed,
        receiptClaims: [],
        receipts: [],
        runId: 'fixture',
    });
}
(0, node_test_1.default)('BUILD-MODE-1 languageCoverageDigestRegeneration: a new value is regenerated, a new kind is refused', () => {
    const before = ledger('digest-1', [
        { axis: '$.relations[].kind', values: ['a', 'b'] },
        { axis: '$.fields[].type', values: ['text'] },
    ]);
    const placeholder = (name, category) => ({
        acceptedButUnhonoredSetDigest: 'x',
        category,
        decisionId: `${name}@x`,
        ledgerDigest: 'x',
        obligationSetDigest: 'x',
        rationale: `reviewed rationale for ${name}`,
        revisitCondition: `revisit ${name}`,
    });
    const seed = {
        acceptedButUnhonoredObligationIds: [],
        decisions: [
            placeholder('relations', 'observedRelationScope'),
            placeholder('outside', 'observedOutsideRelationScope'),
            placeholder('unobserved', 'unobserved'),
        ],
        ledgerDigest: 'x',
        obligationKinds: [
            'authoredLanguage:$.fields[].type',
            'authoredLanguage:$.relations[].kind',
        ],
        observationSnapshot: {},
        version: 'northstar.language-coverage-decisions/v1',
    };
    const observedBefore = new Set([
        'authoredLanguage:$.relations[].kind="a"',
        'authoredLanguage:$.fields[].type="text"',
    ]);
    const first = (0, language_coverage_regenerate_js_1.regenerateCoverageDecisions)(seed, before, observedBefore);
    strict_1.default.ok(first.ok);
    evaluate(first.document, before, observedBefore);
    // A new VALUE on an existing axis, newly observed: the old document is stale
    // to the real evaluator, the regenerated one passes, rationale untouched.
    const after = ledger('digest-2', [
        { axis: '$.relations[].kind', values: ['a', 'b', 'c'] },
        { axis: '$.fields[].type', values: ['text'] },
    ]);
    const observedAfter = new Set([
        ...observedBefore,
        'authoredLanguage:$.relations[].kind="c"',
    ]);
    strict_1.default.throws(() => evaluate(first.document, after, observedAfter), /LANGUAGE_COVERAGE_STALE_DECISION/u);
    const second = (0, language_coverage_regenerate_js_1.regenerateCoverageDecisions)(first.document, after, observedAfter);
    strict_1.default.ok(second.ok);
    strict_1.default.equal(second.changed, true);
    evaluate(second.document, after, observedAfter);
    for (const [index, decision] of second.document.decisions.entries()) {
        const original = first.document.decisions[index];
        strict_1.default.equal(decision.rationale, original.rationale);
        strict_1.default.equal(decision.revisitCondition, original.revisitCondition);
        strict_1.default.equal(decision.category, original.category);
        const name = decision.decisionId.slice(0, decision.decisionId.lastIndexOf('@'));
        strict_1.default.equal(name, original.decisionId.split('@')[0]);
        const { decisionId, ...body } = decision;
        strict_1.default.equal(decisionId, (0, language_conformance_ledger_js_1.deriveLanguageCoverageDecisionId)(name, body));
    }
    // Already current: nothing to rewrite.
    const third = (0, language_coverage_regenerate_js_1.regenerateCoverageDecisions)(second.document, after, observedAfter);
    strict_1.default.ok(third.ok);
    strict_1.default.equal(third.changed, false);
    // A NEW KIND (axis) is refused, naming it.
    const newKind = ledger('digest-3', [
        { axis: '$.relations[].kind', values: ['a', 'b', 'c'] },
        { axis: '$.fields[].type', values: ['text'] },
        { axis: '$.fields[].unit', values: ['kg'] },
    ]);
    const refused = (0, language_coverage_regenerate_js_1.regenerateCoverageDecisions)(second.document, newKind, observedAfter);
    strict_1.default.equal(refused.ok, false);
    strict_1.default.deepEqual(!refused.ok && refused.newKinds, [
        'authoredLanguage:$.fields[].unit',
    ]);
    // A document with no reviewed kinds list cannot be regenerated at all.
    const { obligationKinds: _dropped, ...unlisted } = second.document;
    void _dropped;
    strict_1.default.equal((0, language_coverage_regenerate_js_1.regenerateCoverageDecisions)(unlisted, after, observedAfter).ok, false);
});
(0, node_test_1.default)('HOT-FILES-1: packet coverage files compose onto the reviewed base without editing it', () => {
    const current = ledger('digest-1', [
        { axis: '$.relations[].kind', values: ['a', 'b'] },
        { axis: '$.fields[].type', values: ['text'] },
        { axis: '$.fields[].unit', values: ['kg'] },
    ]);
    const base = {
        acceptedButUnhonoredObligationIds: [],
        decisions: [
            {
                category: 'observedRelationScope',
                decisionName: 'relations',
                rationale: 'Base relations.',
                revisitCondition: 'revisit relations',
            },
            {
                category: 'observedOutsideRelationScope',
                decisionName: 'outside',
                rationale: 'Base outside.',
                revisitCondition: 'revisit outside',
            },
            {
                category: 'unobserved',
                decisionName: 'unobserved',
                rationale: 'Base unobserved.',
                revisitCondition: 'revisit unobserved',
            },
        ],
        obligationKinds: [
            'authoredLanguage:$.fields[].type',
            'authoredLanguage:$.relations[].kind',
        ],
        version: 'northstar.language-coverage-decisions/v1',
    };
    const observed = new Set(['authoredLanguage:$.relations[].kind="a"']);
    // The new kind is refused until a reviewed list names it.
    strict_1.default.equal((0, language_coverage_decisions_js_1.deriveCoverageDecisions)(base, current, observed).ok, false);
    // Two packets, each its own file: both reviewed the same kind, each adds a
    // sentence. Order is the file-name order; the base text is kept verbatim.
    const composed = (0, language_coverage_decisions_js_1.composeCoverageDecisions)(base, [
        {
            packet: 'A-PACKET',
            obligationKinds: ['authoredLanguage:$.fields[].unit'],
            rationale: { unobserved: 'A adds the unit axis.' },
        },
        {
            packet: 'B-PACKET',
            obligationKinds: ['authoredLanguage:$.fields[].unit'],
            rationale: {
                unobserved: 'B also reviewed it.',
                observedRelationScope: 'B on relations.',
            },
        },
    ]);
    strict_1.default.deepEqual(composed.decisions.map(({ rationale }) => rationale), [
        'Base relations. B on relations.',
        'Base outside.',
        'Base unobserved. A adds the unit axis. B also reviewed it.',
    ]);
    strict_1.default.deepEqual(composed.obligationKinds, [
        'authoredLanguage:$.fields[].type',
        'authoredLanguage:$.fields[].unit',
        'authoredLanguage:$.relations[].kind',
    ]);
    const derived = (0, language_coverage_decisions_js_1.deriveCoverageDecisions)(composed, current, observed);
    strict_1.default.ok(derived.ok);
    // The generated part round-trips: strict mode reads exactly what build
    // mode derives, so a committed digests file is the same evaluator document.
    strict_1.default.deepEqual((0, language_coverage_decisions_js_1.applyCoverageDigests)(composed, (0, language_coverage_decisions_js_1.extractCoverageDigests)(derived.document)), derived.document);
    // The derived document is what the real evaluator accepts; a sentence
    // added later moves the decision identity, which the evaluator refuses
    // against the old digests.
    evaluate(derived.document, current, observed);
    const later = (0, language_coverage_decisions_js_1.composeCoverageDecisions)(composed, [
        { packet: 'C', rationale: { unobserved: 'C later.' } },
    ]);
    strict_1.default.throws(() => evaluate((0, language_coverage_decisions_js_1.applyCoverageDigests)(later, (0, language_coverage_decisions_js_1.extractCoverageDigests)(derived.document)), current, observed), /LANGUAGE_COVERAGE_STALE_DECISION_IDENTITY/u);
});
(0, node_test_1.default)('HOT-FILES-1: a malformed packet file or a base carrying a digest is refused by name', () => {
    const dir = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'hot-files-coverage-'));
    try {
        const packets = (0, node_path_1.join)(dir, 'decisions');
        (0, node_fs_1.mkdirSync)(packets);
        const basePath = (0, node_path_1.join)(dir, 'base.json');
        const base = {
            acceptedButUnhonoredObligationIds: [],
            decisions: [
                'observedRelationScope',
                'observedOutsideRelationScope',
                'unobserved',
            ].map((category) => ({
                category,
                decisionName: category,
                rationale: 'r',
                revisitCondition: 'c',
            })),
            obligationKinds: [],
            version: 'northstar.language-coverage-decisions/v1',
        };
        const read = () => (0, language_coverage_decisions_js_1.readReviewedCoverageDecisions)(dir, {
            base: 'base.json',
            digests: 'digests.json',
            packets: 'decisions',
        });
        (0, node_fs_1.writeFileSync)(basePath, JSON.stringify(base));
        strict_1.default.equal(read().decisions.length, 3);
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(packets, 'X.json'), JSON.stringify({ packet: 'Y' }));
        strict_1.default.throws(read, /LANGUAGE_COVERAGE_PACKET_DECISION_INVALID: decisions\/X\.json/u);
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(packets, 'X.json'), JSON.stringify({ packet: 'X', rationale: { nonsense: 'x' } }));
        strict_1.default.throws(read, /rationale\.nonsense/u);
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(packets, 'X.json'), JSON.stringify({ packet: 'X', ledgerDigest: 'x' }));
        strict_1.default.throws(read, /unknown ledgerDigest/u);
        (0, node_fs_1.rmSync)((0, node_path_1.join)(packets, 'X.json'));
        (0, node_fs_1.writeFileSync)(basePath, JSON.stringify({ ...base, ledgerDigest: 'x' }));
        strict_1.default.throws(read, /LANGUAGE_COVERAGE_BASE_CARRIES_DIGEST/u);
    }
    finally {
        (0, node_fs_1.rmSync)(dir, { recursive: true, force: true });
    }
});
