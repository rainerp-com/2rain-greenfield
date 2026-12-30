"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.StaleReachabilityEvidenceError = void 0;
exports.discoverRepositoryTests = discoverRepositoryTests;
exports.findUnreachableTests = findUnreachableTests;
exports.aggregateEvidence = aggregateEvidence;
exports.normalizeEvidencePath = normalizeEvidencePath;
exports.parseReachabilityEvidence = parseReachabilityEvidence;
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const reachability_producers_js_1 = require("./reachability-producers.js");
const reachability_run_mjs_1 = require("./reachability-run.mjs");
const repositoryGlobExcludes = [
    '.git/**',
    'dist/**',
    '**/dist/**',
    'node_modules/**',
    '**/node_modules/**',
];
function discoverRepositoryTests(repositoryRoot = process.cwd()) {
    return new Set([
        ...(0, node_fs_1.globSync)('**/*.test.ts', {
            cwd: repositoryRoot,
            exclude: repositoryGlobExcludes,
        }),
        ...(0, node_fs_1.globSync)('**/*.spec.ts', {
            cwd: repositoryRoot,
            exclude: repositoryGlobExcludes,
        }),
    ]
        .map(normalizeSeparators)
        .sort());
}
function findUnreachableTests(discoveredTests, executedTests) {
    return [...discoveredTests].filter((path) => !executedTests.has(path)).sort();
}
function aggregateEvidence(repositoryRoot = process.cwd(), producers = reachability_producers_js_1.reachabilityProducers, options = {}) {
    const discovered = discoverRepositoryTests(repositoryRoot);
    if (discovered.size === 0) {
        throw new Error('Repository test discovery returned zero files');
    }
    const currentRunId = (0, reachability_run_mjs_1.resolveReachabilityRunId)(options.environment === undefined
        ? { repositoryRoot }
        : { repositoryRoot, environment: options.environment });
    const executed = new Set();
    for (const producer of producers) {
        const artifactPath = (0, node_path_1.resolve)(repositoryRoot, producer.evidencePath);
        if (!(0, node_fs_1.existsSync)(artifactPath)) {
            throw new Error(`Missing reachability evidence for ${producer.id}: ${producer.evidencePath}`);
        }
        const serialized = (0, node_fs_1.readFileSync)(artifactPath, 'utf8');
        if (serialized.trim().length === 0) {
            throw new Error(`Empty reachability evidence for ${producer.id}: ${producer.evidencePath}`);
        }
        const evidence = parseReachabilityEvidence(serialized, producer, currentRunId);
        if (!evidence.suiteSucceeded) {
            throw new Error(`Evidence producer did not succeed: ${producer.id}`);
        }
        if (evidence.files.length === 0) {
            throw new Error(`Evidence producer executed zero test files: ${producer.id}`);
        }
        const artifactPaths = new Set();
        for (const file of evidence.files) {
            if (!Number.isSafeInteger(file.realResultCount) ||
                file.realResultCount <= 0) {
                throw new Error(`Invalid real-result count from ${producer.id}: ${String(file.realResultCount)}`);
            }
            const repositoryPath = normalizeEvidencePath(repositoryRoot, file.path);
            if (artifactPaths.has(repositoryPath)) {
                throw new Error(`Duplicate executed-file evidence from ${producer.id}: ${repositoryPath}`);
            }
            artifactPaths.add(repositoryPath);
            if (!discovered.has(repositoryPath)) {
                throw new Error(`Executed file is outside repository test discovery: ${repositoryPath}`);
            }
            executed.add(repositoryPath);
        }
    }
    const unreachable = findUnreachableTests(options.requiredFiles ?? discovered, executed);
    if (unreachable.length > 0) {
        throw new Error(`Unreachable test files: ${unreachable.join(', ')}`);
    }
    return {
        discoveredCount: (options.requiredFiles ?? discovered).size,
        executedCount: executed.size,
    };
}
function normalizeEvidencePath(repositoryRoot, emittedPath) {
    if (!(0, node_path_1.isAbsolute)(emittedPath)) {
        throw new Error(`Unnormalizable executed-file path: ${emittedPath}`);
    }
    if (!(0, node_fs_1.existsSync)(emittedPath) || !(0, node_fs_1.statSync)(emittedPath).isFile()) {
        throw new Error(`Unnormalizable executed-file path: ${emittedPath}`);
    }
    const root = (0, node_fs_1.realpathSync)(repositoryRoot);
    const absolute = (0, node_fs_1.realpathSync)(emittedPath);
    const repositoryPath = (0, node_path_1.relative)(root, absolute);
    if (repositoryPath === '' ||
        repositoryPath === '..' ||
        repositoryPath.startsWith(`..${node_path_1.sep}`) ||
        (0, node_path_1.isAbsolute)(repositoryPath)) {
        throw new Error(`Unnormalizable executed-file path: ${emittedPath}`);
    }
    return normalizeSeparators(repositoryPath);
}
/**
 * Evidence that is well formed but does not belong to the current run or to
 * the producer as it is defined now: a leftover file from an earlier run, or
 * one written before a shard list changed. Callers that need to tell the owner
 * to regenerate it catch this class; the message is unchanged.
 */
class StaleReachabilityEvidenceError extends Error {
    producerId;
    kind;
    constructor(message, producerId, kind) {
        super(message);
        this.producerId = producerId;
        this.kind = kind;
        this.name = 'StaleReachabilityEvidenceError';
    }
}
exports.StaleReachabilityEvidenceError = StaleReachabilityEvidenceError;
function parseReachabilityEvidence(serialized, producer, currentRunId) {
    let value;
    try {
        value = JSON.parse(serialized);
    }
    catch {
        throw new Error(`Invalid reachability evidence JSON for ${producer.id}: ${producer.evidencePath}`);
    }
    if (!isRecord(value)) {
        throw new Error(`Invalid reachability evidence object for ${producer.id}`);
    }
    if (value.version !== 2 || value.suiteId !== producer.id) {
        throw new Error(`Reachability evidence metadata mismatch for ${producer.id}`);
    }
    if (typeof value.runId !== 'string') {
        throw new Error(`Missing reachability run token from ${producer.id}`);
    }
    if (value.runId !== currentRunId) {
        throw new StaleReachabilityEvidenceError(`Stale reachability evidence for ${producer.id}: expected run ${currentRunId}, received ${value.runId}`, producer.id, 'run');
    }
    if (!Array.isArray(value.argv) ||
        value.argv.some((argument) => typeof argument !== 'string')) {
        throw new Error(`Invalid observed argv from ${producer.id}`);
    }
    if (!sameArguments(value.argv, producer.argv)) {
        throw new StaleReachabilityEvidenceError(`Observed argv mismatch for ${producer.id}: expected ${JSON.stringify(producer.argv)}, received ${JSON.stringify(value.argv)}`, producer.id, 'argv');
    }
    if (value.runner !== producer.runner ||
        typeof value.suiteSucceeded !== 'boolean' ||
        !Array.isArray(value.files)) {
        throw new Error(`Reachability evidence metadata mismatch for ${producer.id}`);
    }
    const files = value.files.map((file) => {
        if (!isRecord(file) ||
            typeof file.path !== 'string' ||
            typeof file.realResultCount !== 'number') {
            throw new Error(`Invalid executed-file entry from ${producer.id}`);
        }
        return { path: file.path, realResultCount: file.realResultCount };
    });
    return {
        version: 2,
        suiteId: producer.id,
        runId: currentRunId,
        argv: value.argv,
        runner: producer.runner,
        suiteSucceeded: value.suiteSucceeded,
        files,
    };
}
function sameArguments(observed, declared) {
    return (observed.length === declared.length &&
        observed.every((argument, index) => argument === declared[index]));
}
function normalizeSeparators(path) {
    return path.split(node_path_1.sep).join('/');
}
function isRecord(value) {
    return typeof value === 'object' && value !== null;
}
