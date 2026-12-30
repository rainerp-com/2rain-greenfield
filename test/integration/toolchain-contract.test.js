"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
(0, node_test_1.default)('the scaffold declares one pinned package manager', () => {
    const packageJson = JSON.parse((0, node_fs_1.readFileSync)('package.json', 'utf8'));
    strict_1.default.equal(packageJson.packageManager, 'pnpm@11.9.0');
    strict_1.default.equal(packageJson.engines.node, '22.22.2');
});
