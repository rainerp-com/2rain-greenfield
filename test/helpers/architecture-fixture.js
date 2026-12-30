"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createArchitectureFixture = createArchitectureFixture;
exports.removeArchitectureFixture = removeArchitectureFixture;
exports.packageManifest = packageManifest;
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
function createArchitectureFixture(files) {
    const root = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'north-star-boundaries-'));
    for (const [path, source] of Object.entries(files)) {
        const target = (0, node_path_1.join)(root, path);
        (0, node_fs_1.mkdirSync)((0, node_path_1.dirname)(target), { recursive: true });
        (0, node_fs_1.writeFileSync)(target, source);
    }
    return root;
}
function removeArchitectureFixture(root) {
    (0, node_fs_1.rmSync)(root, { recursive: true, force: true });
}
function packageManifest(name, dependencies = {}) {
    return JSON.stringify({ name, private: true, version: '0.0.0', dependencies }, null, 2);
}
