"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_child_process_1 = require("node:child_process");
const reachability_producers_js_1 = require("./reachability-producers.js");
const reachability_run_mjs_1 = require("./reachability-run.mjs");
const producer = (0, reachability_producers_js_1.getReachabilityProducer)('observability');
(0, reachability_run_mjs_1.ensureReachabilityRun)({ repositoryRoot: (0, node_path_1.resolve)('.') });
const evidencePath = (0, node_path_1.resolve)(producer.evidencePath);
(0, node_fs_1.mkdirSync)((0, node_path_1.dirname)(evidencePath), { recursive: true });
(0, node_fs_1.rmSync)(evidencePath, { force: true });
const result = (0, node_child_process_1.spawnSync)(process.execPath, [
    '--import',
    'tsx',
    '--test',
    '--test-reporter=./test/helpers/node-test-evidence-reporter.mjs',
    `--test-reporter-destination=${producer.evidencePath}`,
    '--test-reporter=tap',
    '--test-reporter-destination=stdout',
    ...reachability_producers_js_1.observabilityTestFiles,
], {
    env: {
        ...process.env,
        REACHABILITY_SUITE_ID: producer.id,
    },
    stdio: 'inherit',
});
if (result.error)
    throw result.error;
process.exitCode = result.status ?? 1;
