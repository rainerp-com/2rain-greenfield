"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/compiler/src/index.js");
const helpers_js_1 = require("../compiler/helpers.js");
(0, node_test_1.default)('compiler core is hermetic and contains no ambient coordinator inputs', () => {
    const root = (0, node_path_1.resolve)('.');
    const files = (0, node_fs_1.readdirSync)((0, node_path_1.resolve)(root, 'packages/compiler/src'))
        .filter((file) => file.endsWith('.ts'))
        .map((file) => `packages/compiler/src/${file}`)
        .sort();
    strict_1.default.ok(files.length >= 6);
    const violations = [];
    const bannedImports = /(?:from\s+|import\s*\()['"](?:node:)?(?:fs|path|os|http|https|net|dns|tls|dgram|child_process|worker_threads|cluster|sqlite|pg|postgres|kysely|knex|typeorm|sequelize|drizzle-orm|@prisma\/)/g;
    const bannedAmbient = [
        /\bprocess\s*\./g,
        /\bDate\.now\s*\(/g,
        /\bnew\s+Date\s*\(/g,
        /\bMath\.random\s*\(/g,
        /\bperformance\.now\s*\(/g,
        /\brandomUUID\s*\(/g,
        /\bfetch\s*\(/g,
        /\blocaleCompare\s*\(/g,
        /\bIntl\s*\./g,
    ];
    for (const file of files) {
        const source = (0, node_fs_1.readFileSync)((0, node_path_1.resolve)(root, file), 'utf8');
        if (bannedImports.test(source))
            violations.push(`${file}: banned import`);
        for (const pattern of bannedAmbient) {
            pattern.lastIndex = 0;
            if (pattern.test(source)) {
                violations.push(`${file}: ${pattern.source}`);
            }
        }
    }
    strict_1.default.deepEqual(violations, []);
});
(0, node_test_1.default)('compiler boundary and deterministic output are process-serializable data', () => {
    const normalizedDefinitionBytes = (0, helpers_js_1.fixtureBytes)('bootstrap');
    // This control is about serializability and determinism, not versions, so it
    // compiles the fixture at the version the fixture declares. Pinning the
    // default profile made it fail the moment adoption moved, for a reason that
    // has nothing to do with what it measures.
    const declared = JSON.parse(new TextDecoder().decode(normalizedDefinitionBytes));
    const input = {
        dependencies: [],
        expectedActiveRelease: null,
        kind: 'compilerInput',
        limits: { ...index_js_1.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes,
        profile: {
            ...index_js_1.DEFAULT_COMPILER_PROFILE,
            languageVersion: declared.languageVersion,
            normalizationProfileVersion: declared.normalizationProfileVersion,
        },
    };
    const clonedInput = structuredClone(input);
    const result = (0, index_js_1.compileApplication)(clonedInput);
    strict_1.default.equal(result.status, 'compiled');
    const clonedOutput = structuredClone(result);
    strict_1.default.deepEqual(clonedOutput, result);
    strict_1.default.equal(hasFunction(clonedOutput), false);
    const invalid = (0, index_js_1.compileApplication)({
        ...input,
        dependencies: [(() => undefined)],
    });
    strict_1.default.equal(invalid.status, 'failed');
    strict_1.default.equal(invalid.diagnostics[0]?.code, 'COMPILER_INPUT_NOT_SERIALIZABLE');
});
function hasFunction(value, seen = new Set()) {
    if (typeof value === 'function')
        return true;
    if (!value || typeof value !== 'object' || value instanceof Uint8Array) {
        return false;
    }
    if (seen.has(value))
        return false;
    seen.add(value);
    return Object.values(value).some((entry) => hasFunction(entry, seen));
}
