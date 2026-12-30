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
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const builder_js_1 = require("../../packages/domain/src/app/builder.js");
const definition_js_1 = require("../../packages/domain/src/platform/definition.js");
const language_conformance_ledger_js_1 = require("../helpers/language-conformance-ledger.js");
const reachability_evidence_js_1 = require("../helpers/reachability-evidence.js");
const reachability_producers_js_1 = require("../helpers/reachability-producers.js");
const testFile = 'test/unit/language-conformance-ledger.test.ts';
const runId = 'language-conformance-control';
const producerCredit = (0, language_conformance_ledger_js_1.languageCoverageProducerFileKey)({
    suiteId: 'unit',
    testFile,
});
(0, node_test_1.default)('the ledger derives authored and lowered closed choices from both specifications', () => {
    const ledger = (0, language_conformance_ledger_js_1.deriveLanguageCoverageLedger)();
    strict_1.default.ok(ledger.axes.some((axis) => axis.specification === 'authoredLanguage'));
    strict_1.default.ok(ledger.axes.some((axis) => axis.specification === 'loweredStorage'));
    strict_1.default.deepEqual(axis(ledger, 'authoredLanguage', '$.relations[].required')?.values, [false, true]);
    strict_1.default.deepEqual(axis(ledger, 'loweredStorage', '$.relations[].relationColumn.origin.$presence')?.values, ['absent', 'present']);
    strict_1.default.deepEqual(axis(ledger, 'loweredStorage', '$.relations[].relationColumn.postgresqlType')?.values, ['uuid']);
    strict_1.default.deepEqual(axis(ledger, 'authoredLanguage', '$relationGraph.topology')?.values, [
        'chain',
        'directedCycle',
        'disconnectedComponents',
        'distinctEdge',
        'equalDepthDiamond',
        'fanIn',
        'fanOut',
        'noEdge',
        'parallelEdges',
        'selfEdge',
    ]);
});
(0, node_test_1.default)('missing-axis control retains finite members beside open union members', () => {
    const ledger = (0, language_conformance_ledger_js_1.deriveLanguageCoverageLedger)();
    strict_1.default.deepEqual(axis(ledger, 'authoredLanguage', '$.assertions[].expectedDiagnosticCode')
        ?.values, [null]);
    for (const path of [
        '$.entities[].columns[].fieldContract.bounds.maximumLength',
        '$.entities[].columns[].fieldContract.bounds.precision',
        '$.entities[].columns[].fieldContract.bounds.scale',
        '$.entities[].indexes[].predicate',
    ]) {
        strict_1.default.deepEqual(axis(ledger, 'loweredStorage', path)?.values, [null], path);
    }
});
(0, node_test_1.default)('derived-subject controls refuse an empty authored or lowered type surface', () => {
    for (const { authoredSource, expected, loweredSource } of [
        {
            authoredSource: 'export type VersionedAuthoredApplicationPackage = {};\n',
            expected: /LANGUAGE_COVERAGE_AUTHORED_LEDGER_SUBJECT_EMPTY/u,
            loweredSource: "export type StorageTargetPayloadV1 = { kind: 'one' };\n",
        },
        {
            authoredSource: "export type VersionedAuthoredApplicationPackage = { kind: 'one' | 'two' };\n",
            expected: /LANGUAGE_COVERAGE_LOWERED_LEDGER_SUBJECT_EMPTY/u,
            loweredSource: 'export type StorageTargetPayloadV1 = {};\n',
        },
    ]) {
        const root = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'language-ledger-subject-'));
        try {
            (0, node_fs_1.mkdirSync)((0, node_path_1.resolve)(root, 'packages/canonical-model/src'), {
                recursive: true,
            });
            (0, node_fs_1.mkdirSync)((0, node_path_1.resolve)(root, 'packages/compiler/src'), { recursive: true });
            (0, node_fs_1.writeFileSync)((0, node_path_1.resolve)(root, 'tsconfig.json'), `${JSON.stringify({
                compilerOptions: { strict: true },
                files: [
                    'packages/canonical-model/src/schemas.ts',
                    'packages/compiler/src/storage.ts',
                ],
            })}\n`);
            (0, node_fs_1.writeFileSync)((0, node_path_1.resolve)(root, 'packages/canonical-model/src/schemas.ts'), authoredSource);
            (0, node_fs_1.writeFileSync)((0, node_path_1.resolve)(root, 'packages/compiler/src/storage.ts'), loweredSource);
            strict_1.default.throws(() => (0, language_conformance_ledger_js_1.deriveLanguageCoverageLedger)(root), expected);
        }
        finally {
            (0, node_fs_1.rmSync)(root, { force: true, recursive: true });
        }
    }
});
(0, node_test_1.default)('singleton-narrowing control keeps the obligation of an axis narrowed to one unhonored value', () => {
    // The replay of what 5g3-langnarrow found. `joinEligibility` admitted two
    // values; refusing `none` left `query` — a value still accepted with zero
    // consumers — as the sole survivor. A shape's obligation must not depend on
    // how many siblings it happens to have.
    const admitsBoth = derivedLedgerFor("  joinEligibility: 'none' | 'query';\n");
    const narrowedToSingleton = derivedLedgerFor("  joinEligibility: 'query';\n");
    strict_1.default.deepEqual(axis(admitsBoth, 'authoredLanguage', '$.joinEligibility')?.values, ['none', 'query']);
    strict_1.default.deepEqual(axis(narrowedToSingleton, 'authoredLanguage', '$.joinEligibility')?.values, ['query'], 'an axis narrowed to a single value must stay represented at size 1');
    strict_1.default.ok(narrowedToSingleton.obligations.some((obligation) => obligation.id === 'authoredLanguage:$.joinEligibility="query"'), 'the surviving unhonored value must keep its obligation');
    strict_1.default.notEqual(narrowedToSingleton.digest, admitsBoth.digest, 'narrowing an axis from two values to one must move the ledger digest');
    // The same rule read off the real language rather than a synthetic one:
    // ADR-0041 narrowed relation cardinality to the single value the storage
    // lowerer implements, and that value still owes an obligation.
    const language = (0, language_conformance_ledger_js_1.deriveLanguageCoverageLedger)();
    strict_1.default.deepEqual(axis(language, 'authoredLanguage', '$.relations[].cardinality')?.values, ['manyToOne']);
});
(0, node_test_1.default)('removal control distinguishes an axis retired from the language from one narrowed to a singleton', () => {
    // The fix must not pin every axis forever. A member genuinely removed from
    // the language leaves the ledger, and the two facts must not share a digest:
    // langnarrow measured them as byte-identical.
    const narrowedToSingleton = derivedLedgerFor("  joinEligibility: 'query';\n");
    const removed = derivedLedgerFor('');
    strict_1.default.equal(axis(removed, 'authoredLanguage', '$.joinEligibility'), undefined, 'an axis removed from the language must leave the ledger');
    strict_1.default.ok(!removed.obligations.some((obligation) => obligation.axis.startsWith('$.joinEligibility')));
    strict_1.default.notEqual(removed.digest, narrowedToSingleton.digest, 'removed-from-the-language and narrowed-to-an-unhonored-singleton are different facts and must not share a digest');
    // The companion axis proves the removal was scoped: nothing else moved.
    strict_1.default.deepEqual(axis(removed, 'authoredLanguage', '$.ownership')?.values, [
        'parentScopedChild',
        'reference',
    ]);
});
(0, node_test_1.default)('ledger bytes and code-point ordering do not depend on the ambient locale', () => {
    strict_1.default.deepEqual(['ä', 'z', '😀', 'A'].sort(language_conformance_ledger_js_1.compareCodePoints), [
        'A',
        'z',
        'ä',
        '😀',
    ]);
    const helperPath = (0, node_path_1.resolve)('test/helpers/language-conformance-ledger.ts');
    const script = `const ledger = require(${JSON.stringify(helperPath)}); process.stdout.write(ledger.stableStringify(ledger.deriveLanguageCoverageLedger()));`;
    const outputs = ['C', 'sv_SE.UTF-8'].map((locale) => {
        const result = (0, node_child_process_1.spawnSync)(process.execPath, ['--import', 'tsx', '-e', script], {
            encoding: 'utf8',
            env: { ...process.env, LC_ALL: locale },
            maxBuffer: 4 * 1024 * 1024,
        });
        strict_1.default.equal(result.status, 0, result.stderr);
        return result.stdout;
    });
    strict_1.default.equal(outputs[0], outputs[1]);
});
(0, node_test_1.default)('the language gate is wired into local, matrix, and hosted acceptance paths', () => {
    const packageJson = JSON.parse((0, node_fs_1.readFileSync)('package.json', 'utf8'));
    const matrix = (0, node_fs_1.readFileSync)('scripts/run-matrix.sh', 'utf8');
    const workflow = (0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8');
    const gate = (0, node_fs_1.readFileSync)('test/helpers/check-language-coverage.ts', 'utf8');
    strict_1.default.equal(packageJson.scripts['check:language-coverage'], 'node --import tsx test/helpers/check-language-coverage.ts');
    strict_1.default.match(packageJson.scripts.test ?? '', /corepack pnpm check:language-coverage/u);
    strict_1.default.match(matrix, /corepack pnpm check:language-coverage/u);
    strict_1.default.match(workflow, /run: corepack pnpm check:language-coverage/u);
    strict_1.default.match(gate, /green proves the derived specification choices, observed partition, and exact decision identities match their reviewed records, not that decision-covered shapes execute; changing a decision record requires a new identity/u);
});
(0, node_test_1.default)('observation controls refuse absent subjects and zero observations', () => {
    const ledger = fixtureLedger();
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.decodeLanguageCoverageObservationSnapshot)(ledger, undefined), /LANGUAGE_COVERAGE_OBSERVATION_SNAPSHOT_MISSING/u);
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.decodeLanguageCoverageObservationSnapshot)(ledger, {}), /LANGUAGE_COVERAGE_OBSERVATION_SNAPSHOT_EMPTY/u);
    const snapshot = {
        bitmapEncoding: 'sorted-obligation-bitset-msb0-hex/v1',
        ledgerDigest: ledger.digest,
        obligationCount: ledger.obligations.length,
        observedBitmap: '80',
        observedCount: 1,
    };
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.decodeLanguageCoverageObservationSnapshot)(ledger, {
        ...snapshot,
        bitmapEncoding: 'sorted-obligation-bitset-lsb0-hex/v1',
    }), /LANGUAGE_COVERAGE_OBSERVATION_BITMAP_ENCODING_INVALID/u);
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.decodeLanguageCoverageObservationSnapshot)(ledger, {
        ...snapshot,
        ledgerDigest: 'stale-fixture-ledger-digest',
    }), /LANGUAGE_COVERAGE_STALE_OBSERVATION_SNAPSHOT: snapshot names stale-fixture-ledger-digest, current ledger is fixture-ledger-digest/u);
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.decodeLanguageCoverageObservationSnapshot)(ledger, {
        ...snapshot,
        obligationCount: 2,
    }), /LANGUAGE_COVERAGE_OBSERVATION_COUNT_MISMATCH: snapshot names 2, ledger has 1/u);
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.decodeLanguageCoverageObservationSnapshot)(ledger, {
        ...snapshot,
        observedBitmap: 'not-hex',
    }), /LANGUAGE_COVERAGE_OBSERVATION_BITMAP_INVALID/u);
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.decodeLanguageCoverageObservationSnapshot)(ledger, {
        ...snapshot,
        observedBitmap: '',
    }), /LANGUAGE_COVERAGE_OBSERVATION_BITMAP_LENGTH_MISMATCH/u);
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.decodeLanguageCoverageObservationSnapshot)(ledger, {
        ...snapshot,
        observedCount: 0,
    }), /LANGUAGE_COVERAGE_OBSERVATION_BITMAP_COUNT_MISMATCH: snapshot names 0, bitmap contains 1/u);
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.decodeLanguageCoverageObservationSnapshot)(ledger, {
        ...snapshot,
        observedBitmap: 'c0',
    }), /LANGUAGE_COVERAGE_OBSERVATION_BITMAP_PADDING_SET/u);
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.decodeLanguageCoverageObservationSnapshot)(ledger, {
        bitmapEncoding: 'sorted-obligation-bitset-msb0-hex/v1',
        ledgerDigest: ledger.digest,
        obligationCount: ledger.obligations.length,
        observedBitmap: '00',
        observedCount: 0,
    }), /LANGUAGE_COVERAGE_OBSERVATION_SNAPSHOT_ZERO_OBSERVATIONS/u);
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.observeLanguageCoverage)(ledger, {
        applicationPackages: [],
        storageTargets: [{}],
    }), /LANGUAGE_COVERAGE_AUTHORED_OBSERVATION_SUBJECT_EMPTY/u);
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.observeLanguageCoverage)(ledger, {
        applicationPackages: [{}],
        storageTargets: [],
    }), /LANGUAGE_COVERAGE_LOWERED_OBSERVATION_SUBJECT_EMPTY/u);
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.observeLanguageCoverage)(ledger, {
        applicationPackages: [{}],
        storageTargets: [{}],
    }), /LANGUAGE_COVERAGE_CURRENT_OBSERVATION_EMPTY/u);
});
(0, node_test_1.default)('phantom-axis control refuses a claim for an obligation absent from the derived ledger', () => {
    const ledger = fixtureLedger();
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.evaluateLanguageCoverage)({
        acceptedButUnhonoredObligationIds: new Set(),
        creditedProducerFiles: new Set([producerCredit]),
        decisionObservedObligationIds: new Set(),
        decisions: fixtureDecisions(ledger),
        ledger,
        observedObligationIds: new Set(),
        receiptClaims: [
            {
                expectedOutcome: 'executed',
                obligationId: 'authoredLanguage:$.phantomAxis="claimable"',
                receiptId: 'phantom',
            },
        ],
        receipts: [],
        runId,
    }), /LANGUAGE_COVERAGE_PHANTOM_OBLIGATION/u);
});
(0, node_test_1.default)('evidence-tamper control refuses an altered execution receipt', () => {
    const ledger = fixtureLedger();
    const obligation = ledger.obligations[0];
    const receipt = executionReceipt(obligation);
    const tampered = {
        ...receipt,
        observedFact: {
            expectedValue: false,
            kind: 'persistedEffect',
            observedValue: false,
            subject: 'fixture stored value',
        },
    };
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.evaluateLanguageCoverage)({
        acceptedButUnhonoredObligationIds: new Set(),
        creditedProducerFiles: new Set([producerCredit]),
        decisionObservedObligationIds: new Set(),
        decisions: fixtureDecisions(ledger),
        ledger,
        observedObligationIds: new Set(),
        receiptClaims: [
            {
                expectedOutcome: 'executed',
                obligationId: obligation.id,
                receiptId: receipt.receiptId,
            },
        ],
        receipts: [tampered],
        runId,
    }), /LANGUAGE_COVERAGE_RECEIPT_TAMPERED/u);
});
(0, node_test_1.default)('receipt-shape control refuses an unrecognized outcome', () => {
    const ledger = fixtureLedger();
    const obligation = ledger.obligations[0];
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.makeLanguageCoverageReceipt)({
        obligationId: obligation.id,
        observedFact: persistedFact(),
        outcome: 'unexpected-output-shape',
        producer: { suiteId: 'unit', testFile },
        receiptId: 'unknown-outcome',
        runId,
        version: language_conformance_ledger_js_1.LANGUAGE_COVERAGE_RECEIPT_VERSION,
        witnessId: 'receipt-shape-control',
    }), /LANGUAGE_COVERAGE_RECEIPT_OUTCOME_INVALID: unexpected-output-shape/u);
});
(0, node_test_1.default)('receipt evidence must be versioned, nonempty, outcome-specific, and suite-bound', () => {
    const ledger = fixtureLedger();
    const obligation = ledger.obligations[0];
    const base = {
        obligationId: obligation.id,
        outcome: 'executed',
        producer: { suiteId: 'unit', testFile },
        receiptId: 'receipt-body-control',
        runId,
        version: language_conformance_ledger_js_1.LANGUAGE_COVERAGE_RECEIPT_VERSION,
        witnessId: 'receipt-body-control',
    };
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.makeLanguageCoverageReceipt)({ ...base, observedFact: {} }), /LANGUAGE_COVERAGE_RECEIPT_OBSERVED_FACT_EMPTY: receipt-body-control/u);
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.makeLanguageCoverageReceipt)({
        ...base,
        observedFact: { declarationSeen: true },
    }), /LANGUAGE_COVERAGE_EXECUTION_FACT_INVALID: receipt-body-control/u);
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.makeLanguageCoverageReceipt)({
        ...base,
        observedFact: persistedFact(),
        version: 'northstar.language-coverage-receipt/v0',
    }), /LANGUAGE_COVERAGE_RECEIPT_VERSION_INVALID: northstar.language-coverage-receipt\/v0/u);
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.makeLanguageCoverageReceipt)({
        ...base,
        observedFact: { diagnostic: 'OTHER', kind: 'typedRefusal' },
        outcome: 'typedRefusal',
        refusalDiagnostic: 'EXPECTED',
    }), /LANGUAGE_COVERAGE_REFUSAL_FACT_MISMATCH: receipt-body-control/u);
    for (const invalidDiagnostic of ['   ', 7]) {
        strict_1.default.throws(() => (0, language_conformance_ledger_js_1.makeLanguageCoverageReceipt)({
            ...base,
            observedFact: {
                diagnostic: invalidDiagnostic,
                kind: 'typedRefusal',
            },
            outcome: 'typedRefusal',
            refusalDiagnostic: invalidDiagnostic,
        }), /LANGUAGE_COVERAGE_REFUSAL_WITHOUT_DIAGNOSTIC: receipt-body-control/u);
    }
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.makeLanguageCoverageReceipt)({
        ...base,
        observedFact: {
            accepted: true,
            honored: true,
            kind: 'unhonored',
        },
        outcome: 'unhonored',
    }), /LANGUAGE_COVERAGE_UNHONORED_FACT_INVALID: receipt-body-control/u);
    const receipt = (0, language_conformance_ledger_js_1.makeLanguageCoverageReceipt)({
        ...base,
        observedFact: persistedFact(),
    });
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.evaluateLanguageCoverage)({
        acceptedButUnhonoredObligationIds: new Set(),
        creditedProducerFiles: new Set([
            (0, language_conformance_ledger_js_1.languageCoverageProducerFileKey)({
                suiteId: 'architecture',
                testFile,
            }),
        ]),
        decisionObservedObligationIds: new Set(),
        decisions: fixtureDecisions(ledger),
        ledger,
        observedObligationIds: new Set(),
        receiptClaims: [
            {
                expectedOutcome: 'executed',
                obligationId: obligation.id,
                receiptId: receipt.receiptId,
            },
        ],
        receipts: [receipt],
        runId,
    }), new RegExp(`LANGUAGE_COVERAGE_RECEIPT_UNCREDITED_PRODUCER: unit:${escapeRegExp(testFile)}`, 'u'));
});
(0, node_test_1.default)('receipt uniqueness controls refuse duplicate claims and produced receipts', () => {
    const ledger = fixtureLedger();
    const obligation = ledger.obligations[0];
    const receipt = executionReceipt(obligation);
    const claim = {
        expectedOutcome: 'executed',
        obligationId: obligation.id,
        receiptId: receipt.receiptId,
    };
    const base = {
        acceptedButUnhonoredObligationIds: new Set(),
        creditedProducerFiles: new Set([producerCredit]),
        decisionObservedObligationIds: new Set(),
        decisions: fixtureDecisions(ledger),
        ledger,
        observedObligationIds: new Set(),
        runId,
    };
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.evaluateLanguageCoverage)({
        ...base,
        receiptClaims: [claim, { ...claim, receiptId: 'duplicate-claim' }],
        receipts: [receipt],
    }), new RegExp(`LANGUAGE_COVERAGE_DUPLICATE_RECEIPT_CLAIM: ${escapeRegExp(obligation.id)}`, 'u'));
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.evaluateLanguageCoverage)({
        ...base,
        receiptClaims: [claim],
        receipts: [receipt, receipt],
    }), /LANGUAGE_COVERAGE_DUPLICATE_RECEIPT: valid-execution-receipt/u);
});
(0, node_test_1.default)('receipt credit refuses reachability evidence from another run or suite', () => {
    const producer = (0, reachability_producers_js_1.getReachabilityProducer)('unit-1');
    const evidence = JSON.stringify({
        argv: producer.argv,
        files: [{ path: (0, node_path_1.resolve)(testFile), realResultCount: 1 }],
        runId: 'previous-run',
        runner: producer.runner,
        suiteId: producer.id,
        suiteSucceeded: true,
        version: 2,
    });
    strict_1.default.throws(() => (0, reachability_evidence_js_1.parseReachabilityEvidence)(evidence, producer, runId), new RegExp(`Stale reachability evidence for unit-1: expected run ${runId}, received previous-run`, 'u'));
    strict_1.default.throws(() => (0, reachability_evidence_js_1.parseReachabilityEvidence)(JSON.stringify({ ...JSON.parse(evidence), runId, suiteId: 'compiler' }), producer, runId), /Reachability evidence metadata mismatch for unit/u);
});
(0, node_test_1.default)('entry-skip control names an obligation with neither evidence nor a written decision', () => {
    const ledger = fixtureLedger();
    const obligation = ledger.obligations[0];
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.evaluateLanguageCoverage)({
        acceptedButUnhonoredObligationIds: new Set(),
        creditedProducerFiles: new Set([producerCredit]),
        decisionObservedObligationIds: new Set(),
        decisions: [],
        ledger,
        observedObligationIds: new Set(),
        receiptClaims: [],
        receipts: [],
        runId,
    }), new RegExp(`LANGUAGE_COVERAGE_UNCLAIMED_ENTRY: .*${escapeRegExp(obligation.id)}`, 'u'));
});
(0, node_test_1.default)('receipt-claim control refuses a claim that no current run produced', () => {
    const ledger = fixtureLedger();
    const obligation = ledger.obligations[0];
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.evaluateLanguageCoverage)({
        acceptedButUnhonoredObligationIds: new Set(),
        creditedProducerFiles: new Set([producerCredit]),
        decisionObservedObligationIds: new Set(),
        decisions: fixtureDecisions(ledger),
        ledger,
        observedObligationIds: new Set(),
        receiptClaims: [
            {
                expectedOutcome: 'executed',
                obligationId: obligation.id,
                receiptId: 'never-produced',
            },
        ],
        receipts: [],
        runId,
    }), new RegExp(`LANGUAGE_COVERAGE_UNCLAIMED_ENTRY: ${escapeRegExp(obligation.id)}`, 'u'));
});
(0, node_test_1.default)('refusal-distinguisher control cannot use a typed refusal as an execution receipt', () => {
    const ledger = fixtureLedger();
    const obligation = ledger.obligations[0];
    const refusal = (0, language_conformance_ledger_js_1.makeLanguageCoverageReceipt)({
        obligationId: obligation.id,
        observedFact: {
            diagnostic: 'SYNTHETIC_TYPED_REFUSAL',
            kind: 'typedRefusal',
        },
        outcome: 'typedRefusal',
        producer: { suiteId: 'unit', testFile },
        receiptId: 'refusal-receipt',
        refusalDiagnostic: 'SYNTHETIC_TYPED_REFUSAL',
        runId,
        version: language_conformance_ledger_js_1.LANGUAGE_COVERAGE_RECEIPT_VERSION,
        witnessId: 'refusal-distinguisher-control',
    });
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.evaluateLanguageCoverage)({
        acceptedButUnhonoredObligationIds: new Set(),
        creditedProducerFiles: new Set([producerCredit]),
        decisionObservedObligationIds: new Set(),
        decisions: fixtureDecisions(ledger),
        ledger,
        observedObligationIds: new Set(),
        receiptClaims: [
            {
                expectedOutcome: 'executed',
                obligationId: obligation.id,
                receiptId: refusal.receiptId,
            },
        ],
        receipts: [refusal],
        runId,
    }), /LANGUAGE_COVERAGE_OUTCOME_MISMATCH/u);
});
(0, node_test_1.default)('disposition controls reject honoured behavior classified as a defect and unhonored behavior classified as supported', () => {
    const ledger = fixtureLedger();
    const obligation = ledger.obligations[0];
    const executed = executionReceipt(obligation);
    const defectSet = new Set([obligation.id]);
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.evaluateLanguageCoverage)({
        acceptedButUnhonoredObligationIds: defectSet,
        creditedProducerFiles: new Set([producerCredit]),
        decisionObservedObligationIds: new Set(),
        decisions: decisionsFor(ledger, new Set(), 'classified-defect', defectSet),
        ledger,
        observedObligationIds: new Set(),
        receiptClaims: [
            {
                expectedOutcome: 'executed',
                obligationId: obligation.id,
                receiptId: executed.receiptId,
            },
        ],
        receipts: [executed],
        runId,
    }), new RegExp(`LANGUAGE_COVERAGE_DISPOSITION_MISMATCH: ${escapeRegExp(obligation.id)} is classified accepted-but-unhonored but receipt observed executed`, 'u'));
    const unhonored = (0, language_conformance_ledger_js_1.makeLanguageCoverageReceipt)({
        obligationId: obligation.id,
        observedFact: { accepted: true, honored: false, kind: 'unhonored' },
        outcome: 'unhonored',
        producer: { suiteId: 'unit', testFile },
        receiptId: 'unhonored-receipt',
        runId,
        version: language_conformance_ledger_js_1.LANGUAGE_COVERAGE_RECEIPT_VERSION,
        witnessId: 'reverse-disposition-control',
    });
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.evaluateLanguageCoverage)({
        acceptedButUnhonoredObligationIds: new Set(),
        creditedProducerFiles: new Set([producerCredit]),
        decisionObservedObligationIds: new Set(),
        decisions: fixtureDecisions(ledger),
        ledger,
        observedObligationIds: new Set(),
        receiptClaims: [
            {
                expectedOutcome: 'unhonored',
                obligationId: obligation.id,
                receiptId: unhonored.receiptId,
            },
        ],
        receipts: [unhonored],
        runId,
    }), new RegExp(`LANGUAGE_COVERAGE_DISPOSITION_MISMATCH: ${escapeRegExp(obligation.id)} is classified supported but receipt observed unhonored`, 'u'));
});
(0, node_test_1.default)('a bare defect-inventory addition cannot retain the prior decision identities', () => {
    const ledger = fixtureLedger();
    const obligation = ledger.obligations[0];
    const defectSet = new Set([obligation.id]);
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.evaluateLanguageCoverage)({
        acceptedButUnhonoredObligationIds: defectSet,
        creditedProducerFiles: new Set(),
        decisionObservedObligationIds: new Set(),
        decisions: fixtureDecisions(ledger),
        ledger,
        observedObligationIds: new Set(),
        receiptClaims: [],
        receipts: [],
        runId,
    }), /LANGUAGE_COVERAGE_STALE_DEFECT_INVENTORY_SET/u);
    strict_1.default.doesNotThrow(() => (0, language_conformance_ledger_js_1.evaluateLanguageCoverage)({
        acceptedButUnhonoredObligationIds: defectSet,
        creditedProducerFiles: new Set(),
        decisionObservedObligationIds: new Set(),
        decisions: decisionsFor(ledger, new Set(), 'new-defect-inventory-decision', defectSet),
        ledger,
        observedObligationIds: new Set(),
        receiptClaims: [],
        receipts: [],
        runId,
    }));
});
(0, node_test_1.default)('execution and typed-refusal receipts can take over a moved obligation without stretching its decision', () => {
    const ledger = fixtureLedger();
    const obligation = ledger.obligations[0];
    for (const outcome of ['executed', 'typedRefusal']) {
        const receipt = (0, language_conformance_ledger_js_1.makeLanguageCoverageReceipt)({
            obligationId: obligation.id,
            observedFact: outcome === 'executed'
                ? persistedFact()
                : {
                    diagnostic: 'SYNTHETIC_TYPED_REFUSAL',
                    kind: 'typedRefusal',
                },
            outcome,
            producer: { suiteId: 'unit', testFile },
            receiptId: `moved-obligation-${outcome}`,
            ...(outcome === 'typedRefusal'
                ? { refusalDiagnostic: 'SYNTHETIC_TYPED_REFUSAL' }
                : {}),
            runId,
            version: language_conformance_ledger_js_1.LANGUAGE_COVERAGE_RECEIPT_VERSION,
            witnessId: `moved-obligation-${outcome}-control`,
        });
        const result = (0, language_conformance_ledger_js_1.evaluateLanguageCoverage)({
            acceptedButUnhonoredObligationIds: new Set(),
            creditedProducerFiles: new Set([producerCredit]),
            decisionObservedObligationIds: new Set(),
            decisions: fixtureDecisions(ledger),
            ledger,
            observedObligationIds: new Set([obligation.id]),
            receiptClaims: [
                {
                    expectedOutcome: outcome,
                    obligationId: obligation.id,
                    receiptId: receipt.receiptId,
                },
            ],
            receipts: [receipt],
            runId,
        });
        strict_1.default.equal(result.receiptCount, 1);
        strict_1.default.equal(result.decisionCount, 0);
    }
});
(0, node_test_1.default)('first use of an unobserved first-party shape requires evidence or a new decision', () => {
    const ledger = (0, language_conformance_ledger_js_1.deriveLanguageCoverageLedger)();
    const baselinePackages = firstPartyPackages();
    const baselineObserved = (0, language_conformance_ledger_js_1.observeLanguageCoverage)(ledger, {
        applicationPackages: baselinePackages,
        storageTargets: storageTargetsFor(baselinePackages),
    });
    const publicClassification = ledger.obligations.find((obligation) => obligation.id === 'authoredLanguage:$.fields[].classification="public"');
    strict_1.default.ok(publicClassification);
    strict_1.default.equal(baselineObserved.has(publicClassification.id), false);
    const baselineDecisions = decisionsFor(ledger, baselineObserved, 'first-party-baseline');
    strict_1.default.doesNotThrow(() => (0, language_conformance_ledger_js_1.evaluateLanguageCoverage)({
        acceptedButUnhonoredObligationIds: new Set(),
        creditedProducerFiles: new Set(),
        decisionObservedObligationIds: baselineObserved,
        decisions: baselineDecisions,
        ledger,
        observedObligationIds: baselineObserved,
        receiptClaims: [],
        receipts: [],
        runId,
    }));
    const changedPackage = structuredClone(baselinePackages[0]);
    const fields = recordArray(changedPackage, 'fields');
    strict_1.default.ok(fields[0]);
    fields[0].classification = 'public';
    const changedPackages = [changedPackage, baselinePackages[1]];
    const changedObserved = (0, language_conformance_ledger_js_1.observeLanguageCoverage)(ledger, {
        applicationPackages: changedPackages,
        storageTargets: storageTargetsFor(changedPackages),
    });
    strict_1.default.equal(changedObserved.has(publicClassification.id), true);
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.evaluateLanguageCoverage)({
        acceptedButUnhonoredObligationIds: new Set(),
        creditedProducerFiles: new Set(),
        decisionObservedObligationIds: baselineObserved,
        decisions: baselineDecisions,
        ledger,
        observedObligationIds: changedObserved,
        receiptClaims: [],
        receipts: [],
        runId,
    }), new RegExp(`LANGUAGE_COVERAGE_OBSERVATION_CHANGED: ${escapeRegExp(publicClassification.id)}`, 'u'));
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.evaluateLanguageCoverage)({
        acceptedButUnhonoredObligationIds: new Set(),
        creditedProducerFiles: new Set(),
        decisionObservedObligationIds: changedObserved,
        decisions: baselineDecisions,
        ledger,
        observedObligationIds: changedObserved,
        receiptClaims: [],
        receipts: [],
        runId,
    }), /LANGUAGE_COVERAGE_STALE_DECISION_SET: first-party-baseline-/u);
    const mechanicallyRetargetedDecisions = baselineDecisions.map((decision) => ({
        ...decision,
        obligationSetDigest: (0, language_conformance_ledger_js_1.deriveDecisionSetDigest)(ledger, changedObserved, decision.category),
    }));
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.evaluateLanguageCoverage)({
        acceptedButUnhonoredObligationIds: new Set(),
        creditedProducerFiles: new Set(),
        decisionObservedObligationIds: changedObserved,
        decisions: mechanicallyRetargetedDecisions,
        ledger,
        observedObligationIds: changedObserved,
        receiptClaims: [],
        receipts: [],
        runId,
    }), /LANGUAGE_COVERAGE_STALE_DECISION_IDENTITY: first-party-baseline-/u);
    const newDecisions = decisionsFor(ledger, changedObserved, 'new-explicit-decision');
    for (const [index, decision] of newDecisions.entries()) {
        strict_1.default.notEqual(decision.decisionId, baselineDecisions[index]?.decisionId);
    }
    const newDecisionResult = (0, language_conformance_ledger_js_1.evaluateLanguageCoverage)({
        acceptedButUnhonoredObligationIds: new Set(),
        creditedProducerFiles: new Set(),
        decisionObservedObligationIds: changedObserved,
        decisions: newDecisions,
        ledger,
        observedObligationIds: changedObserved,
        receiptClaims: [],
        receipts: [],
        runId,
    });
    strict_1.default.equal(newDecisionResult.decisionCount, ledger.obligations.length);
});
(0, node_test_1.default)('product-deletion control detects removal of an observed lowered relation fact', () => {
    const ledger = (0, language_conformance_ledger_js_1.deriveLanguageCoverageLedger)();
    const packages = firstPartyPackages();
    const storageTargets = storageTargetsFor(packages);
    const baselineObserved = (0, language_conformance_ledger_js_1.observeLanguageCoverage)(ledger, {
        applicationPackages: packages,
        storageTargets,
    });
    const originPresence = ledger.obligations.find((obligation) => obligation.id ===
        'loweredStorage:$.relations[].relationColumn.origin.$presence="present"');
    strict_1.default.ok(originPresence);
    strict_1.default.equal(baselineObserved.has(originPresence.id), true);
    const implementationRemoved = structuredClone(storageTargets);
    for (const target of implementationRemoved) {
        for (const relation of recordArray(target, 'relations')) {
            const relationColumn = relation.relationColumn;
            if (typeof relationColumn === 'object' &&
                relationColumn !== null &&
                !Array.isArray(relationColumn)) {
                delete relationColumn.origin;
            }
        }
    }
    const changedObserved = (0, language_conformance_ledger_js_1.observeLanguageCoverage)(ledger, {
        applicationPackages: packages,
        storageTargets: implementationRemoved,
    });
    strict_1.default.equal(changedObserved.has(originPresence.id), false);
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.evaluateLanguageCoverage)({
        acceptedButUnhonoredObligationIds: new Set(),
        creditedProducerFiles: new Set(),
        decisionObservedObligationIds: baselineObserved,
        decisions: decisionsFor(ledger, baselineObserved, 'product-deletion-baseline'),
        ledger,
        observedObligationIds: changedObserved,
        receiptClaims: [],
        receipts: [],
        runId,
    }), new RegExp(`LANGUAGE_COVERAGE_OBSERVATION_CHANGED: ${escapeRegExp(originPresence.id)} moved from observedRelationScope to unobserved`, 'u'));
});
(0, node_test_1.default)('a written decision is tied to the exact derived ledger digest', () => {
    const ledger = fixtureLedger();
    const [decision] = fixtureDecisions(ledger);
    strict_1.default.ok(decision);
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.evaluateLanguageCoverage)({
        acceptedButUnhonoredObligationIds: new Set(),
        creditedProducerFiles: new Set(),
        decisionObservedObligationIds: new Set(),
        decisions: [{ ...decision, ledgerDigest: '0'.repeat(64) }],
        ledger,
        observedObligationIds: new Set(),
        receiptClaims: [],
        receipts: [],
        runId,
    }), /LANGUAGE_COVERAGE_STALE_DECISION/u);
});
(0, node_test_1.default)('language-growth control invalidates decisions when the derived ledger gains an obligation', () => {
    const ledger = fixtureLedger();
    const added = {
        axis: '$.relations[].cardinality',
        id: 'authoredLanguage:$.relations[].cardinality="oneToMany"',
        specification: 'authoredLanguage',
        value: 'oneToMany',
    };
    const grownLedger = {
        ...ledger,
        axes: [
            {
                axis: added.axis,
                specification: added.specification,
                values: ['manyToOne', added.value],
            },
        ],
        digest: 'grown-fixture-ledger-digest',
        obligations: [...ledger.obligations, added],
    };
    strict_1.default.throws(() => (0, language_conformance_ledger_js_1.evaluateLanguageCoverage)({
        acceptedButUnhonoredObligationIds: new Set(),
        creditedProducerFiles: new Set(),
        decisionObservedObligationIds: new Set(),
        decisions: fixtureDecisions(ledger),
        ledger: grownLedger,
        observedObligationIds: new Set(),
        receiptClaims: [],
        receipts: [],
        runId,
    }), /LANGUAGE_COVERAGE_STALE_DECISION/u);
});
function axis(ledger, specification, path) {
    return ledger.axes.find((candidate) => candidate.specification === specification && candidate.axis === path);
}
function derivedLedgerFor(authoredMember) {
    const root = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'language-ledger-narrowing-'));
    try {
        (0, node_fs_1.mkdirSync)((0, node_path_1.resolve)(root, 'packages/canonical-model/src'), {
            recursive: true,
        });
        (0, node_fs_1.mkdirSync)((0, node_path_1.resolve)(root, 'packages/compiler/src'), { recursive: true });
        (0, node_fs_1.writeFileSync)((0, node_path_1.resolve)(root, 'tsconfig.json'), `${JSON.stringify({
            compilerOptions: { strict: true },
            files: [
                'packages/canonical-model/src/schemas.ts',
                'packages/compiler/src/storage.ts',
            ],
        })}\n`);
        (0, node_fs_1.writeFileSync)((0, node_path_1.resolve)(root, 'packages/canonical-model/src/schemas.ts'), `export type VersionedAuthoredApplicationPackage = {\n  ownership: 'reference' | 'parentScopedChild';\n${authoredMember}};\n`);
        (0, node_fs_1.writeFileSync)((0, node_path_1.resolve)(root, 'packages/compiler/src/storage.ts'), "export type StorageTargetPayloadV1 = { archiveBehavior: 'restrict' | 'retainReference' };\n");
        return (0, language_conformance_ledger_js_1.deriveLanguageCoverageLedger)(root);
    }
    finally {
        (0, node_fs_1.rmSync)(root, { force: true, recursive: true });
    }
}
function fixtureLedger() {
    const obligation = {
        axis: '$.relations[].cardinality',
        id: 'authoredLanguage:$.relations[].cardinality="manyToOne"',
        specification: 'authoredLanguage',
        value: 'manyToOne',
    };
    return {
        axes: [
            {
                axis: obligation.axis,
                specification: obligation.specification,
                values: [obligation.value],
            },
        ],
        digest: 'fixture-ledger-digest',
        obligations: [obligation],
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
        version: language_conformance_ledger_js_1.LANGUAGE_COVERAGE_LEDGER_VERSION,
    };
}
function fixtureDecisions(ledger) {
    return decisionsFor(ledger, new Set(), 'fixture');
}
function decisionsFor(ledger, observed, prefix, acceptedButUnhonored = new Set()) {
    return [
        'observedRelationScope',
        'observedOutsideRelationScope',
        'unobserved',
    ].map((category) => {
        const body = {
            acceptedButUnhonoredSetDigest: (0, language_conformance_ledger_js_1.deriveObligationSetDigest)(acceptedButUnhonored),
            category,
            ledgerDigest: ledger.digest,
            obligationSetDigest: (0, language_conformance_ledger_js_1.deriveDecisionSetDigest)(ledger, observed, category),
            rationale: `The ${category} fixture partition is explicit.`,
            revisitCondition: 'A changed partition requires evidence or a new decision.',
        };
        return {
            ...body,
            decisionId: (0, language_conformance_ledger_js_1.deriveLanguageCoverageDecisionId)(`${prefix}-${category}`, body),
        };
    });
}
function firstPartyPackages() {
    return [(0, builder_js_1.composedApplicationDefinition)(), (0, definition_js_1.platformModuleDefinition)()];
}
function storageTargetsFor(packages) {
    return packages.map((definition) => (0, index_js_2.lowerStorageTargetV1)((0, index_js_1.normalizeApplicationPackage)(definition)));
}
function recordArray(value, key) {
    const candidate = value[key];
    strict_1.default.ok(Array.isArray(candidate));
    strict_1.default.ok(candidate.every((entry) => typeof entry === 'object' && entry !== null && !Array.isArray(entry)));
    return candidate;
}
function executionReceipt(obligation) {
    return (0, language_conformance_ledger_js_1.makeLanguageCoverageReceipt)({
        obligationId: obligation.id,
        observedFact: persistedFact(),
        outcome: 'executed',
        producer: { suiteId: 'unit', testFile },
        receiptId: 'valid-execution-receipt',
        runId,
        version: language_conformance_ledger_js_1.LANGUAGE_COVERAGE_RECEIPT_VERSION,
        witnessId: 'evidence-tamper-control',
    });
}
function persistedFact() {
    return {
        expectedValue: true,
        kind: 'persistedEffect',
        observedValue: true,
        subject: 'fixture stored value',
    };
}
function escapeRegExp(value) {
    return value.replaceAll(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}
