"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const renumber_rungs_mjs_1 = require("../../scripts/renumber-rungs.mjs");
/**
 * HOT-FILES-1: invariants of the one reader-rung registry. No rung number is
 * written here, so taking a rung never edits this file: the registry must list
 * every numeric reader constant exactly once, in the family the merge-time
 * renumber (scripts/renumber-rungs.mjs) gives it, no two constants of a family
 * may share a rung, and each runtime maximum is the highest rung listed.
 */
const FAMILIES = {
    model: reader_rungs_js_1.MODEL_READER_RUNGS,
    surface: reader_rungs_js_1.SURFACE_READER_RUNGS,
    operation: reader_rungs_js_1.OPERATION_READER_RUNGS,
    query: reader_rungs_js_1.QUERY_READER_RUNGS,
    agent: reader_rungs_js_1.AGENT_READER_RUNGS,
};
const DIRECTORY = 'packages/canonical-model/src';
const DECLARATION = /^export const ([A-Z][A-Z0-9_]*_(?:READER|FLOOR)) = (\d+);$/gmu;
function declaredRungs() {
    const found = new Map();
    const walk = (directory) => {
        for (const entry of (0, node_fs_1.readdirSync)(directory, { withFileTypes: true })) {
            const path = (0, node_path_1.join)(directory, entry.name);
            if (entry.isDirectory())
                walk(path);
            else if (path.endsWith('.ts') && !path.endsWith('.test.ts')) {
                for (const match of (0, node_fs_1.readFileSync)(path, 'utf8').matchAll(DECLARATION)) {
                    strict_1.default.ok(!found.has(match[1]), `${match[1]} is declared twice`);
                    found.set(match[1], Number(match[2]));
                }
            }
        }
    };
    walk(DIRECTORY);
    return found;
}
(0, node_test_1.default)('every numeric reader constant is registered once, with its declared value', () => {
    const declared = declaredRungs();
    strict_1.default.ok(declared.size > 50);
    const registered = new Map();
    for (const [family, table] of Object.entries(FAMILIES)) {
        for (const [name, value] of Object.entries(table)) {
            strict_1.default.ok(!registered.has(name), `${name} is registered twice`);
            registered.set(name, value);
            strict_1.default.equal(declared.get(name), value, `${family} registers ${name} = ${String(value)}, but ${DIRECTORY} declares ${String(declared.get(name))}`);
        }
    }
    for (const name of declared.keys()) {
        strict_1.default.ok(registered.has(name), `${name} is a reader constant that packages/canonical-model/src/reader-rungs.ts does not list, so the runtime would not admit it`);
    }
});
(0, node_test_1.default)('the registry family of every rung is the one the merge-time renumber derives', () => {
    for (const [family, table] of Object.entries(FAMILIES)) {
        for (const [name, value] of Object.entries(table)) {
            strict_1.default.equal((0, renumber_rungs_mjs_1.familyOf)(name, value), family, name);
        }
    }
});
(0, node_test_1.default)('no two constants of a family share a rung', () => {
    for (const [family, table] of Object.entries(FAMILIES)) {
        const byValue = new Map();
        for (const [name, value] of Object.entries(table)) {
            strict_1.default.ok(!byValue.has(value), `${family} rung ${String(value)} is both ${byValue.get(value)} and ${name}`);
            byValue.set(value, name);
        }
    }
});
(0, node_test_1.default)('each runtime maximum is the highest registered rung of its family', () => {
    const highest = (table) => Math.max(...Object.values(table));
    strict_1.default.equal(reader_rungs_js_1.MODEL_READER_MAXIMUM, highest(reader_rungs_js_1.MODEL_READER_RUNGS));
    strict_1.default.equal(reader_rungs_js_1.SURFACE_READER_MAXIMUM, highest(reader_rungs_js_1.SURFACE_READER_RUNGS));
    strict_1.default.equal(reader_rungs_js_1.OPERATION_READER_MAXIMUM, highest(reader_rungs_js_1.OPERATION_READER_RUNGS));
    strict_1.default.equal(reader_rungs_js_1.QUERY_READER_MAXIMUM, highest(reader_rungs_js_1.QUERY_READER_RUNGS));
    strict_1.default.equal(reader_rungs_js_1.AGENT_READER_MAXIMUM, highest(reader_rungs_js_1.AGENT_READER_RUNGS));
    const runtime = (family) => request_runtime_view_js_1.SUPPORTED_RUNTIME_CAPABILITIES[family]?.maximumSupportedVersion;
    strict_1.default.equal(runtime(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.catalog), reader_rungs_js_1.MODEL_READER_MAXIMUM);
    strict_1.default.equal(runtime(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.surface), reader_rungs_js_1.SURFACE_READER_MAXIMUM);
    strict_1.default.equal(runtime(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.operation), reader_rungs_js_1.OPERATION_READER_MAXIMUM);
    strict_1.default.equal(runtime(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.query), reader_rungs_js_1.QUERY_READER_MAXIMUM);
    strict_1.default.equal(runtime(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.agent), reader_rungs_js_1.AGENT_READER_MAXIMUM);
});
