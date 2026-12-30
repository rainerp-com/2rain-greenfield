"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const older_commits_js_1 = require("./older-commits.js");
const quick_files_js_1 = require("./quick-files.js");
const quick_ci_js_1 = require("./quick-ci.js");
const reachability_evidence_js_1 = require("./reachability-evidence.js");
const reachability_producers_js_1 = require("./reachability-producers.js");
async function main() {
    const quick = process.env.CI_TIER === 'quick' ? (0, quick_ci_js_1.quickSelection)() : undefined;
    const producers = quick?.producers ?? reachability_producers_js_1.reachabilityProducers;
    // CI-ONCE-4: every file of a job that was repeated whole must have run.
    const repeated = [];
    if (quick)
        for (const { ciJob, id } of reachability_producers_js_1.reachabilityProducers)
            if ((0, quick_files_js_1.quickRepeat)().includes(ciJob))
                repeated.push(...(await (0, older_commits_js_1.suiteFiles)(id)));
    const required = quick
        ? new Set([...(0, reachability_evidence_js_1.discoverRepositoryTests)()]
            .filter(quick_files_js_1.fixedQuickFile)
            .concat(quick.files, repeated))
        : undefined;
    const result = (0, reachability_evidence_js_1.aggregateEvidence)(process.cwd(), producers, required ? { requiredFiles: required } : {});
    if (quick) {
        const skipped = reachability_producers_js_1.reachabilityProducers.filter((p) => !producers.some((active) => active.id === p.id));
        process.stdout.write(`Expected skipped producers: ${skipped.map((p) => p.id).join(', ')}\n`);
    }
    process.stdout.write(`reachability: PASS (${result.executedCount}/${result.discoveredCount} test files executed; ${producers.length} producer artifacts)\n`);
}
void main().catch((error) => {
    process.stderr.write(`reachability: FAIL\n${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
});
