"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const reachability_producers_js_1 = require("./reachability-producers.js");
const reachability_run_mjs_1 = require("./reachability-run.mjs");
// The suite id run-suite.sh prepared this run's evidence under; each
// Playwright producer normalizes only its own raw report and invocation.
const suiteId = process.argv[2];
if (!suiteId) {
    throw new Error('Usage: normalize-playwright-evidence.ts <suite-id>');
}
const producer = (0, reachability_producers_js_1.getPlaywrightReachabilityProducer)(suiteId);
const repositoryRoot = (0, node_path_1.resolve)('.');
const currentRunId = (0, reachability_run_mjs_1.resolveReachabilityRunId)({ repositoryRoot });
const invocation = parseObservedInvocation((0, node_fs_1.readFileSync)((0, node_path_1.resolve)(producer.invocationEvidencePath), 'utf8'));
if (invocation.runId !== currentRunId) {
    throw new Error(`Stale Playwright invocation evidence: expected run ${currentRunId}, received ${invocation.runId}`);
}
const rawReport = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)(producer.rawEvidencePath), 'utf8'));
const counts = new Map();
const durations = new Map();
// RUN-FASTER-1: each test's time and its own limit, for scripts/ci-times.mjs.
const tests = new Map();
for (const suite of rawReport.suites)
    collectSuiteResults(suite, rawReport, counts);
const evidence = {
    version: 2,
    suiteId: producer.id,
    runId: currentRunId,
    argv: invocation.argv,
    runner: producer.runner,
    suiteSucceeded: rawReport.errors.length === 0 && rawReport.stats.unexpected === 0,
    suiteDurationMs: rawReport.stats.duration,
    files: [...counts]
        .map(([path, realResultCount]) => ({
        path,
        realResultCount,
        durationMs: durations.get(path) ?? 0,
        tests: tests.get(path) ?? [],
    }))
        .sort((left, right) => left.path.localeCompare(right.path)),
};
function parseObservedInvocation(serialized) {
    const value = JSON.parse(serialized);
    if (typeof value !== 'object' ||
        value === null ||
        !('version' in value) ||
        value.version !== 1 ||
        !('runId' in value) ||
        typeof value.runId !== 'string' ||
        !('argv' in value) ||
        !Array.isArray(value.argv) ||
        value.argv.some((argument) => typeof argument !== 'string')) {
        throw new Error('Invalid observed Playwright invocation evidence');
    }
    return { runId: value.runId, argv: value.argv };
}
(0, node_fs_1.mkdirSync)((0, node_path_1.dirname)((0, node_path_1.resolve)(producer.evidencePath)), { recursive: true });
(0, node_fs_1.writeFileSync)((0, node_path_1.resolve)(producer.evidencePath), `${JSON.stringify(evidence, null, 2)}\n`);
function collectSuiteResults(suite, report, counts) {
    for (const spec of suite.specs) {
        let realResultCount = 0;
        let durationMs = 0;
        const timed = [];
        for (const test of spec.tests) {
            if (test.status === 'skipped' || test.expectedStatus === 'skipped')
                continue;
            for (const result of test.results) {
                if (!result.status || result.status === 'skipped')
                    continue;
                realResultCount += 1;
                durationMs += result.duration;
                timed.push({
                    name: spec.title,
                    durationMs: result.duration,
                    timeoutMs: test.timeout,
                });
            }
        }
        if (realResultCount > 0) {
            const path = (0, node_path_1.resolve)(report.config.rootDir, spec.file);
            durations.set(path, (durations.get(path) ?? 0) + durationMs);
            tests.set(path, [...(tests.get(path) ?? []), ...timed]);
            counts.set(path, (counts.get(path) ?? 0) + realResultCount);
        }
    }
    for (const child of suite.suites ?? [])
        collectSuiteResults(child, report, counts);
}
