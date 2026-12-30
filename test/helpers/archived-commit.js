"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.requireCommit = requireCommit;
const node_child_process_1 = require("node:child_process");
/**
 * CI-CHECKOUT-1: a CI job checks out one commit. A test that reads an older one
 * asks here first, so a job without it says what to do, not a git error.
 */
function requireCommit(revision, cwd = process.cwd()) {
    const found = (0, node_child_process_1.spawnSync)('git', ['cat-file', '-e', `${revision}^{commit}`], {
        cwd,
    });
    if (found.status !== 0)
        throw new Error(`This test reads commit ${revision}, which this checkout does not hold: write the full commit as one quoted 40-character text in a file the test imports, so that CI fetches it (test/helpers/older-commits.ts), or here run "git fetch --depth=1 origin ${revision}".`);
}
