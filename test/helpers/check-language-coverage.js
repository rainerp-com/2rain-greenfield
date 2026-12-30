"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const index_js_1 = require("../../packages/compiler/src/index.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const language_coverage_packages_js_1 = require("./language-coverage-packages.js");
const language_conformance_ledger_js_1 = require("./language-conformance-ledger.js");
const language_coverage_credit_js_1 = require("./language-coverage-credit.js");
const language_coverage_decisions_js_1 = require("./language-coverage-decisions.js");
const build_mode_mjs_1 = require("../../scripts/build-mode.mjs");
const reachability_producers_js_1 = require("./reachability-producers.js");
const reachability_run_mjs_1 = require("./reachability-run.mjs");
const decisionsPath = language_coverage_decisions_js_1.COVERAGE_DECISIONS_BASE_PATH;
const claimsPath = 'test/fixtures/g2/language-conformance/receipt-claims.json';
const receiptPattern = 'test-results/language-coverage/*.json';
try {
    const repositoryRoot = findRepositoryRoot(process.cwd());
    const ledger = (0, language_conformance_ledger_js_1.deriveLanguageCoverageLedger)(repositoryRoot);
    const applicationPackages = (0, language_coverage_packages_js_1.languageCoverageApplicationPackages)();
    const storageTargets = applicationPackages.map((definition) => (0, index_js_1.lowerStorageTargetV1)((0, index_js_2.normalizeApplicationPackage)(definition)));
    const observedObligationIds = (0, language_conformance_ledger_js_1.observeLanguageCoverage)(ledger, {
        applicationPackages,
        storageTargets,
    });
    // HOT-FILES-1: the reviewed base plus decisions/<packet>.json. In build mode
    // the digests are derived here from the ledger (nothing is committed); in
    // strict mode they are read from coverage-digests.json and must be current.
    const reviewed = (0, language_coverage_decisions_js_1.readReviewedCoverageDecisions)(repositoryRoot);
    let decisionsDocument;
    if ((0, build_mode_mjs_1.buildModeSwitch)('languageCoverageDigestRegeneration')) {
        const derived = (0, language_coverage_decisions_js_1.deriveCoverageDecisions)(reviewed, ledger, observedObligationIds);
        if (!derived.ok) {
            throw new Error(`LANGUAGE_COVERAGE_NEW_OBLIGATION_KIND: ${derived.reason}: ${derived.newKinds.join(', ')}`);
        }
        decisionsDocument = { ...derived.document };
    }
    else {
        const digests = (0, language_coverage_decisions_js_1.readCoverageDigests)(repositoryRoot);
        if (digests === undefined) {
            throw new Error(`LANGUAGE_COVERAGE_STALE_DECISION_DOCUMENT: strict mode needs ${language_coverage_decisions_js_1.COVERAGE_DIGESTS_PATH}`);
        }
        decisionsDocument = { ...(0, language_coverage_decisions_js_1.applyCoverageDigests)(reviewed, digests) };
    }
    if (decisionsDocument.ledgerDigest !== ledger.digest) {
        throw new Error(`LANGUAGE_COVERAGE_STALE_DECISION_DOCUMENT: ${language_coverage_decisions_js_1.COVERAGE_DIGESTS_PATH} names ${String(decisionsDocument.ledgerDigest)}, current ledger is ${ledger.digest}`);
    }
    const decisions = readArray(decisionsDocument.decisions, `${decisionsPath}#decisions`);
    const acceptedButUnhonoredEntries = readStringArray(decisionsDocument.acceptedButUnhonoredObligationIds, `${decisionsPath}#acceptedButUnhonoredObligationIds`);
    const acceptedButUnhonoredObligationIds = new Set(acceptedButUnhonoredEntries);
    if (acceptedButUnhonoredObligationIds.size !==
        acceptedButUnhonoredEntries.length) {
        throw new Error('LANGUAGE_COVERAGE_DUPLICATE_DEFECT_INVENTORY_ENTRY');
    }
    const decisionObservedObligationIds = (0, language_conformance_ledger_js_1.decodeLanguageCoverageObservationSnapshot)(ledger, decisionsDocument.observationSnapshot);
    const claims = readArray(readObject((0, node_path_1.resolve)(repositoryRoot, claimsPath)).claims, `${claimsPath}#claims`);
    const receipts = (0, node_fs_1.globSync)(receiptPattern, { cwd: repositoryRoot }).map((path) => readObject((0, node_path_1.resolve)(repositoryRoot, path)));
    const runId = (0, reachability_run_mjs_1.resolveReachabilityRunId)({ repositoryRoot });
    const result = (0, language_conformance_ledger_js_1.evaluateLanguageCoverage)({
        acceptedButUnhonoredObligationIds,
        creditedProducerFiles: (0, language_coverage_credit_js_1.creditedProducerFiles)(repositoryRoot, runId, reachability_producers_js_1.reachabilityProducers),
        decisionObservedObligationIds,
        decisions,
        ledger,
        observedObligationIds,
        receiptClaims: claims,
        receipts,
        runId,
    });
    process.stdout.write(`language coverage: PASS (${String(result.obligationCount)} obligations; ${String(result.receiptCount)} receipts; ${String(result.decisionCount)} decision-covered obligations; ${String(observedObligationIds.size)} first-party observations)\n`);
    process.stdout.write(`language coverage relation partition: ${String(result.relationObligationCount)} = ${String(result.supportedAndExercisedCount)} supported-and-exercised + ${String(result.supportedButUnexercisedCount)} supported-but-unexercised + ${String(result.acceptedButUnhonoredCount)} accepted-but-unhonored\n`);
    process.stdout.write(`language coverage meaning: ${String(result.receiptCount)}/${String(result.obligationCount)} obligations have execution/refusal receipts; green proves the derived specification choices, observed partition, and exact decision identities match their reviewed records, not that decision-covered shapes execute; changing a decision record requires a new identity\n`);
}
catch (error) {
    process.stderr.write(`language coverage: FAIL\n${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
}
function readObject(path) {
    const value = JSON.parse((0, node_fs_1.readFileSync)(path, 'utf8'));
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new Error(`LANGUAGE_COVERAGE_INVALID_JSON_OBJECT: ${path}`);
    }
    return value;
}
function readArray(value, source) {
    if (!Array.isArray(value)) {
        throw new Error(`LANGUAGE_COVERAGE_INVALID_JSON_ARRAY: ${source}`);
    }
    return value;
}
function readStringArray(value, source) {
    const entries = readArray(value, source);
    if (!entries.every((entry) => typeof entry === 'string')) {
        throw new Error(`LANGUAGE_COVERAGE_INVALID_STRING_ARRAY: ${source}`);
    }
    return entries;
}
function findRepositoryRoot(start) {
    let candidate = (0, node_path_1.resolve)(start);
    for (;;) {
        if ((0, node_fs_1.existsSync)((0, node_path_1.resolve)(candidate, '.git')))
            return candidate;
        const parent = (0, node_path_1.dirname)(candidate);
        if (parent === candidate) {
            throw new Error(`Could not locate repository root from ${start}`);
        }
        candidate = parent;
    }
}
