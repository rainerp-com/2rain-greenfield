"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const reachability_producers_js_1 = require("./reachability-producers.js");
const reachability_run_mjs_1 = require("./reachability-run.mjs");
const suiteId = process.argv[2];
if (!suiteId)
    throw new Error('Usage: prepare-reachability-evidence.ts <suite-id>');
const producer = (0, reachability_producers_js_1.getReachabilityProducer)(suiteId);
const repositoryRoot = findRepositoryRoot(process.cwd());
(0, reachability_run_mjs_1.ensureReachabilityRun)({ repositoryRoot });
for (const path of [
    producer.evidencePath,
    producer.rawEvidencePath,
    producer.invocationEvidencePath,
]) {
    if (!path)
        continue;
    const absolute = (0, node_path_1.resolve)(repositoryRoot, path);
    (0, node_fs_1.mkdirSync)((0, node_path_1.dirname)(absolute), { recursive: true });
    (0, node_fs_1.rmSync)(absolute, { force: true });
}
function findRepositoryRoot(start) {
    let candidate = (0, node_path_1.resolve)(start);
    for (;;) {
        if ((0, node_fs_1.existsSync)((0, node_path_1.resolve)(candidate, '.git')))
            return candidate;
        const parent = (0, node_path_1.dirname)(candidate);
        if (parent === candidate) {
            throw new Error(`Could not locate repository root from ${start}`);
        }
        candidate = parent;
    }
}
