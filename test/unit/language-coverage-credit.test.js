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
const language_coverage_credit_js_1 = require("../helpers/language-coverage-credit.js");
const language_conformance_ledger_js_1 = require("../helpers/language-conformance-ledger.js");
/**
 * CI-7 item 5. `check:language-coverage` credits the files each producer
 * executed. Evidence left by another run, or written before a producer's file
 * list changed, used to surface as `Observed argv mismatch ...`, which reads
 * like a code defect. It now fails by name, names the producer and its
 * evidence file, and says how to regenerate it.
 *
 * WHAT THIS CANNOT PROVE. That the CLI wrapper prints this message and exits 1
 * (its catch block is unchanged); the staleness classification is what is
 * pinned here.
 */
const runId = 'run-current';
const currentArgv = ['test/unit/a.test.ts', 'test/unit/b.test.ts'];
function withRepository(evidence, check) {
    const root = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'language-coverage-credit-'));
    try {
        (0, node_fs_1.mkdirSync)((0, node_path_1.join)(root, 'test/unit'), { recursive: true });
        (0, node_fs_1.mkdirSync)((0, node_path_1.join)(root, 'test-results/reachability'), { recursive: true });
        for (const name of ['a', 'b'])
            (0, node_fs_1.writeFileSync)((0, node_path_1.join)(root, `test/unit/${name}.test.ts`), '');
        if (evidence)
            (0, node_fs_1.writeFileSync)((0, node_path_1.join)(root, 'test-results/reachability/fake.json'), JSON.stringify(evidence));
        check(root);
    }
    finally {
        (0, node_fs_1.rmSync)(root, { force: true, recursive: true });
    }
}
const producer = {
    id: 'fake',
    runner: 'node:test',
    command: 'corepack pnpm test:fake',
    argv: currentArgv,
    ciJob: 'quality',
    ciInvocation: 'corepack pnpm test:fake',
    evidencePath: 'test-results/reachability/fake.json',
    implementation: {
        kind: 'script',
        manifestPath: 'package.json',
        script: 'test:fake',
    },
};
function evidenceFor(root, overrides = {}) {
    return {
        version: 2,
        suiteId: 'fake',
        runId,
        argv: currentArgv,
        runner: 'node:test',
        suiteSucceeded: true,
        files: currentArgv.map((path) => ({
            path: (0, node_path_1.join)(root, path),
            realResultCount: 1,
        })),
        ...overrides,
    };
}
(0, node_test_1.default)('current evidence from this run credits every executed file', () => {
    withRepository(undefined, (repositoryRoot) => {
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(repositoryRoot, 'test-results/reachability/fake.json'), JSON.stringify(evidenceFor(repositoryRoot)));
        const credited = (0, language_coverage_credit_js_1.creditedProducerFiles)(repositoryRoot, runId, [producer]);
        strict_1.default.deepEqual([...credited].sort(), currentArgv
            .map((testFile) => (0, language_conformance_ledger_js_1.languageCoverageProducerFileKey)({ suiteId: 'fake', testFile }))
            .sort());
    });
});
(0, node_test_1.default)('a producer with no evidence file credits nothing and is not an error', () => {
    withRepository(undefined, (repositoryRoot) => {
        strict_1.default.equal((0, language_coverage_credit_js_1.creditedProducerFiles)(repositoryRoot, runId, [producer]).size, 0);
    });
});
(0, node_test_1.default)('evidence written under an older file list is stale, named, and says how to regenerate it', () => {
    withRepository(undefined, (repositoryRoot) => {
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(repositoryRoot, 'test-results/reachability/fake.json'), JSON.stringify(evidenceFor(repositoryRoot, { argv: ['test/unit/a.test.ts'] })));
        strict_1.default.throws(() => (0, language_coverage_credit_js_1.creditedProducerFiles)(repositoryRoot, runId, [producer]), (error) => {
            strict_1.default.match(error.message, /^LANGUAGE_COVERAGE_STALE_REACHABILITY_EVIDENCE: fake \(test-results\/reachability\/fake\.json\)/u);
            strict_1.default.match(error.message, /Do not begin a new run/u);
            strict_1.default.match(error.message, /name different files for fake/u);
            strict_1.default.match(error.message, /corepack pnpm test:fake/u);
            // The underlying comparison stays visible for the owner.
            strict_1.default.match(error.message, /Observed argv mismatch for fake/u);
            return true;
        });
    });
});
(0, node_test_1.default)('evidence from another run is stale in the same words', () => {
    withRepository(undefined, (repositoryRoot) => {
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(repositoryRoot, 'test-results/reachability/fake.json'), JSON.stringify(evidenceFor(repositoryRoot, { runId: 'run-earlier' })));
        strict_1.default.throws(() => (0, language_coverage_credit_js_1.creditedProducerFiles)(repositoryRoot, runId, [producer]), /^Error: LANGUAGE_COVERAGE_STALE_REACHABILITY_EVIDENCE: fake .*\nStale reachability evidence for fake: expected run run-current, received run-earlier/u);
    });
});
(0, node_test_1.default)('evidence that is not stale keeps its own refusals', () => {
    withRepository(undefined, (repositoryRoot) => {
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(repositoryRoot, 'test-results/reachability/fake.json'), JSON.stringify(evidenceFor(repositoryRoot, { suiteSucceeded: false })));
        strict_1.default.throws(() => (0, language_coverage_credit_js_1.creditedProducerFiles)(repositoryRoot, runId, [producer]), /^Error: LANGUAGE_COVERAGE_UNSUCCESSFUL_REACHABILITY_EVIDENCE: fake$/u);
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(repositoryRoot, 'test-results/reachability/fake.json'), '{ not json');
        strict_1.default.throws(() => (0, language_coverage_credit_js_1.creditedProducerFiles)(repositoryRoot, runId, [producer]), /Invalid reachability evidence JSON for fake/u);
    });
});
