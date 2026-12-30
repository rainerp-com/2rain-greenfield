"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
/**
 * The untrusted-definition release gate has one door. Only the isolated
 * worker declares the sandbox attestation the compiler admits tenant-authored
 * input under; the compiler names it to check it. Any other production file
 * that spells the attestation would be a second, unbounded way in.
 */
(0, node_test_1.default)('only the isolated worker declares the untrusted-definition sandbox attestation', () => {
    const root = (0, node_path_1.resolve)('.');
    const declaring = productionFiles(root)
        .filter((file) => (0, node_fs_1.readFileSync)(file, 'utf8').includes("'processIsolatedCompile'"))
        .map((file) => (0, node_path_1.relative)(root, file))
        .sort();
    strict_1.default.deepEqual(declaring, [
        'packages/compiler/src/compiler.ts',
        'packages/compiler/src/protocol.ts',
        'packages/customization/src/sandbox-worker.ts',
    ]);
});
function productionFiles(root) {
    const files = [];
    for (const top of ['apps', 'packages']) {
        walk((0, node_path_1.join)(root, top), files);
    }
    return files;
}
function walk(directory, files) {
    for (const entry of (0, node_fs_1.readdirSync)(directory)) {
        if (entry === 'node_modules' || entry === 'dist')
            continue;
        const path = (0, node_path_1.join)(directory, entry);
        if ((0, node_fs_1.statSync)(path).isDirectory())
            walk(path, files);
        else if (path.endsWith('.ts'))
            files.push(path);
    }
}
