"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.quickSelection = quickSelection;
const reachability_producers_js_1 = require("./reachability-producers.js");
const quick_files_js_1 = require("./quick-files.js");
function quickSelection() {
    const { files, browserFiles } = (0, quick_files_js_1.quickFiles)();
    // CI-SPEED-4: every unit part (the `unit` matrix) runs on the quick tier.
    const producers = [
        ...reachability_producers_js_1.reachabilityProducers
            .filter(({ ciJob }) => ciJob === 'unit')
            .map(({ id }) => id),
        'unit-walkthroughs',
        'unit-upgrade',
        'unit-compile-perf',
        'compiler',
        'architecture',
        'architecture-long',
    ].map(reachability_producers_js_1.getReachabilityProducer);
    // CI-ONCE-4: the full-only jobs that this quick run repeats whole.
    const repeated = (0, quick_files_js_1.quickRepeat)();
    producers.push(...reachability_producers_js_1.reachabilityProducers.filter(({ ciJob, id }) => repeated.includes(ciJob) && id !== 'compiler'));
    // Architecture discovers new tests by glob. Unit and compiler have
    // reviewed explicit argv, so a new file also needs the selected-file runner.
    const covered = new Set(producers.flatMap((producer) => producer.argv));
    const nodeFiles = files.filter((file) => file.endsWith('.test.ts') &&
        file !== quick_files_js_1.contractFile &&
        !file.startsWith('test/architecture/') &&
        !covered.has(file));
    if (files.includes(quick_files_js_1.contractFile) && !repeated.includes('node-suites'))
        producers.push((0, reachability_producers_js_1.getReachabilityProducer)('contracts'));
    if (nodeFiles.length)
        producers.push({
            runner: 'node:test',
            ciJob: 'node-suites',
            ciInvocation: 'node --import tsx .github/scripts/run-quick-node.mjs',
            command: 'node --import tsx .github/scripts/run-quick-node.mjs',
            implementation: {
                kind: 'helper',
                sourcePath: '.github/scripts/run-quick-node.mjs',
            },
            id: 'quick-node',
            argv: nodeFiles,
            evidencePath: 'test-results/reachability/quick-node.json',
        });
    if (browserFiles.length)
        producers.push((0, reachability_producers_js_1.getReachabilityProducer)('quick-browser'));
    return { files, nodeFiles, browserFiles, producers };
}
