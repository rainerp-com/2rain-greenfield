"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const reachability_producers_js_1 = require("../helpers/reachability-producers.js");
(0, node_test_1.default)('CI captures focused observability evidence from its own checkout', () => {
    const workflow = (0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8');
    const job = workflow.match(/^ {2}observability:\n([\s\S]*?)(?=^ {2}[\w-]+:)/mu)?.[1];
    strict_1.default.ok(job);
    strict_1.default.match(job, /^ {4}needs: select$/mu);
    strict_1.default.doesNotMatch(job, /uses: actions\/download-artifact/u);
    strict_1.default.ok(job.includes('OBSERVABILITY_EVIDENCE_DIR'));
    strict_1.default.ok(job.includes('node --import tsx test/helpers/run-observability-producer.ts'));
    strict_1.default.deepEqual(reachability_producers_js_1.observabilityTestFiles, [
        'test/unit/observability.test.ts',
        'test/integration/observability-ci-contract.test.ts',
        'test/postgres/observability-health.test.ts',
    ]);
    strict_1.default.ok(job.includes('test-results/observability/tests.tap'));
    strict_1.default.ok(job.includes('name: observability-evidence-${{ github.sha }}'));
    strict_1.default.ok(job.includes('if: always()'));
});
