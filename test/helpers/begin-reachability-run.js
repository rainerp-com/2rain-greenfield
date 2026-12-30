"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const reachability_run_mjs_1 = require("./reachability-run.mjs");
const repositoryRoot = (0, node_path_1.resolve)('.');
(0, node_fs_1.rmSync)((0, node_path_1.resolve)(repositoryRoot, 'test-results/language-coverage'), {
    force: true,
    recursive: true,
});
const runId = (0, reachability_run_mjs_1.beginReachabilityRun)({ repositoryRoot });
process.stdout.write(`reachability run: ${runId}\n`);
