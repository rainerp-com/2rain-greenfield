"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.creditedProducerFiles = creditedProducerFiles;
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const language_conformance_ledger_js_1 = require("./language-conformance-ledger.js");
const reachability_evidence_js_1 = require("./reachability-evidence.js");
/**
 * The producer files whose executed-file evidence this run credits to the
 * language-coverage receipts.
 *
 * Evidence from another run, or written under an older definition of the
 * producer (the argv a shard list had before it changed), is stale. It fails
 * here with a message that says so and says how to regenerate it, not with a
 * bare argv comparison that reads like a code defect.
 */
function creditedProducerFiles(repositoryRoot, runId, producers) {
    const credited = new Set();
    for (const producer of producers) {
        const artifactPath = (0, node_path_1.resolve)(repositoryRoot, producer.evidencePath);
        if (!(0, node_fs_1.existsSync)(artifactPath))
            continue;
        const serialized = (0, node_fs_1.readFileSync)(artifactPath, 'utf8');
        if (serialized.trim().length === 0) {
            throw new Error(`LANGUAGE_COVERAGE_EMPTY_REACHABILITY_EVIDENCE: ${producer.id}`);
        }
        let evidence;
        try {
            evidence = (0, reachability_evidence_js_1.parseReachabilityEvidence)(serialized, producer, runId);
        }
        catch (error) {
            if (error instanceof reachability_evidence_js_1.StaleReachabilityEvidenceError) {
                throw new Error(`LANGUAGE_COVERAGE_STALE_REACHABILITY_EVIDENCE: ${producer.id} (${producer.evidencePath}) was not produced by this run under the current definition of the producer.\n` +
                    `${error.message}\n` +
                    `Rerun \`${producer.command}\`. Do not begin a new run: that makes every other producer's evidence stale. If it still mismatches, package.json and reachability-producers.ts (or, for a PostgreSQL suite, its files' // postgres-suite: tags) name different files for ${producer.id}.`, { cause: error });
            }
            throw error;
        }
        if (!evidence.suiteSucceeded) {
            throw new Error(`LANGUAGE_COVERAGE_UNSUCCESSFUL_REACHABILITY_EVIDENCE: ${producer.id}`);
        }
        if (evidence.files.length === 0) {
            throw new Error(`LANGUAGE_COVERAGE_ZERO_FILE_REACHABILITY_EVIDENCE: ${producer.id}`);
        }
        for (const file of evidence.files) {
            if (!Number.isSafeInteger(file.realResultCount) ||
                file.realResultCount <= 0) {
                throw new Error(`LANGUAGE_COVERAGE_INVALID_REAL_RESULT_COUNT: ${producer.id}:${String(file.realResultCount)}`);
            }
            const testFile = (0, reachability_evidence_js_1.normalizeEvidencePath)(repositoryRoot, file.path);
            credited.add((0, language_conformance_ledger_js_1.languageCoverageProducerFileKey)({ suiteId: producer.id, testFile }));
        }
    }
    return credited;
}
