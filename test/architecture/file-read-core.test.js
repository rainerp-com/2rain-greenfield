"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// FILL-FROM-FILE-2: one file-reading core. A file becomes model content in
// exactly one place, and one parser reads spreadsheets.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_fs_2 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const sources = (0, node_fs_2.globSync)('{packages,apps}/*/src/**/*.ts');
const holders = (pattern) => sources.filter((file) => pattern.test((0, node_fs_1.readFileSync)(file, 'utf8'))).sort();
(0, node_test_1.default)('only the file-read core builds document or image parts from files', () => {
    strict_1.default.deepEqual(holders(/kind: 'document',/u), [
        'packages/runtime/src/file-read.ts',
    ]);
});
// The record import's CSV reader predates the core.
const scripts = (0, node_fs_2.globSync)('{packages,apps}/*/src/**/*.{ts,mjs}');
const scriptHolders = (pattern) => scripts.filter((file) => pattern.test((0, node_fs_1.readFileSync)(file, 'utf8'))).sort();
// xlsx-writer.ts writes workbooks and reads none.
(0, node_test_1.default)('only the file-read core parses a workbook', () => {
    strict_1.default.deepEqual(scriptHolders(/sharedStrings|vbaProject|xl\/workbook/u), [
        'packages/runtime/src/file-table.mjs',
        'packages/runtime/src/xlsx-writer.ts',
    ]);
});
(0, node_test_1.default)('only the file-read core and the record import read CSV', () => {
    strict_1.default.deepEqual(scriptHolders(/function\s+read\w*Csv\w*\s*\(/u), [
        'packages/postgres-provider/src/record-import-csv.ts',
        'packages/runtime/src/file-table.mjs',
    ]);
});
// The compiled start sends only TypeScript to dist: a plain module imported by
// a relative path would be looked for beside the compiled file, where it is not.
(0, node_test_1.default)('no compiled module imports a plain .mjs by a relative path', () => {
    strict_1.default.deepEqual(holders(/^(?:import|export)\s+(?!type\b)[^;]*?from\s+'\.[^']*\.mjs'/mu), []);
});
(0, node_test_1.default)('the fill route invokes no operation: it can propose, never save', () => {
    strict_1.default.doesNotMatch((0, node_fs_1.readFileSync)('apps/web/src/form-fill.ts', 'utf8'), /\.invoke\(|issueInvocation|issueConfirmation/u);
});
