"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.assertUnfilteredPlaywrightRun = assertUnfilteredPlaywrightRun;
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const reachability_producers_js_1 = require("./reachability-producers.js");
const reachability_run_mjs_1 = require("./reachability-run.mjs");
class PlaywrightUnfilteredReporter {
    producerId;
    violation;
    constructor(options = {}) {
        this.producerId = options.producer;
    }
    onBegin(config) {
        try {
            const producer = (0, reachability_producers_js_1.getPlaywrightReachabilityProducer)(this.producerId);
            const argv = process.argv.slice(2);
            assertUnfilteredPlaywrightRun(producer, argv, config);
            writeObservedInvocation(producer, argv);
        }
        catch (error) {
            this.violation = error instanceof Error ? error.message : String(error);
            process.stderr.write(`${this.violation}\n`);
        }
    }
    async onEnd() {
        return this.violation ? { status: 'failed' } : undefined;
    }
    printsToStdio() {
        return false;
    }
}
exports.default = PlaywrightUnfilteredReporter;
function assertUnfilteredPlaywrightRun(producer, arguments_, config) {
    if (arguments_.length !== producer.argv.length ||
        arguments_.some((argument, index) => argument !== producer.argv[index])) {
        throw new Error(`Filtered or unrecognized Playwright arguments: ${arguments_.join(' ')}`);
    }
    if (!isDefaultGrep(config.grep) ||
        config.grepInvert !== null ||
        config.shard) {
        throw new Error('Filtered Playwright configuration is not evidence-producing');
    }
    for (const project of config.projects) {
        if (!isDefaultGrep(project.grep) || project.grepInvert !== null) {
            throw new Error(`Filtered Playwright project is not evidence-producing: ${project.name}`);
        }
    }
}
function writeObservedInvocation(producer, argv) {
    const repositoryRoot = (0, node_path_1.resolve)('.');
    const path = (0, node_path_1.resolve)(repositoryRoot, producer.invocationEvidencePath);
    const runId = (0, reachability_run_mjs_1.resolveReachabilityRunId)({ repositoryRoot });
    (0, node_fs_1.mkdirSync)((0, node_path_1.dirname)(path), { recursive: true });
    (0, node_fs_1.writeFileSync)(path, `${JSON.stringify({ version: 1, runId, argv }, null, 2)}\n`);
}
function isDefaultGrep(value) {
    return (!Array.isArray(value) &&
        value instanceof RegExp &&
        value.source === '.*' &&
        value.flags === '');
}
