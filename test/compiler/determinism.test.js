"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const helpers_js_1 = require("./helpers.js");
(0, node_test_1.default)('authored collection permutations converge before compilation', () => {
    const authored = (0, helpers_js_1.authoredFixture)('vertical-v2');
    const expected = (0, index_js_2.compileApplication)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(authored)));
    strict_1.default.equal(expected.status, 'compiled');
    if (expected.status !== 'compiled')
        return;
    for (let seed = 1; seed <= 12; seed += 1) {
        const candidate = structuredClone(authored);
        candidate.modules = permute(candidate.modules, seed);
        candidate.entities = permute(candidate.entities, seed);
        candidate.fields = permute(candidate.fields, seed);
        candidate.surfaces = permute(candidate.surfaces, seed);
        candidate.queries = permute(candidate.queries, seed);
        candidate.operations = permute(candidate.operations, seed);
        candidate.permissions = permute(candidate.permissions, seed);
        candidate.storageMappings = permute(candidate.storageMappings, seed);
        candidate.capabilityRequirements = permute(candidate.capabilityRequirements, seed);
        candidate.queries = candidate.queries.map((query) => ({
            ...query,
            ...(query.resolveMatchKeys === undefined
                ? {}
                : {
                    resolveMatchKeys: permute(query.resolveMatchKeys, seed + 23),
                }),
            selections: permute(query.selections, seed + 17),
        }));
        const result = (0, index_js_2.compileApplication)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(candidate)));
        strict_1.default.equal(result.status, 'compiled');
        if (result.status === 'compiled') {
            strict_1.default.equal(result.releaseRoot, expected.releaseRoot);
            strict_1.default.deepEqual(result.bundle.releaseManifestBytes, expected.bundle.releaseManifestBytes);
        }
    }
});
(0, node_test_1.default)('fresh pinned-Node processes ignore cwd, locale, timezone, and lifetime', () => {
    strict_1.default.equal(process.version, 'v22.22.2');
    const bytes = (0, helpers_js_1.fixtureBytes)('vertical-v1');
    const encoded = Buffer.from(bytes).toString('base64');
    const script = (0, node_path_1.resolve)('test/compiler/subprocess-compile.ts');
    const tsx = (0, node_path_1.resolve)('node_modules/tsx/dist/loader.mjs');
    const run = (cwd, environment) => (0, node_child_process_1.execFileSync)(process.execPath, ['--import', tsx, script, encoded], {
        cwd,
        encoding: 'utf8',
        env: { ...process.env, ...environment },
    });
    const root = (0, node_path_1.resolve)('.');
    const packageDirectory = (0, node_path_1.resolve)('packages/compiler');
    const first = run(root, { LANG: 'C', LC_ALL: 'C', TZ: 'UTC' });
    const second = run(packageDirectory, {
        LANG: 'fr_CA.UTF-8',
        LC_ALL: 'fr_CA.UTF-8',
        TZ: 'America/Edmonton',
    });
    const third = run(root, { LANG: 'tr_TR.UTF-8', TZ: 'Pacific/Auckland' });
    strict_1.default.equal(first, second);
    strict_1.default.equal(first, third);
});
(0, node_test_1.default)('compiler diagnostic prose is hand-written and outside structural order', () => {
    const source = (0, node_fs_1.readFileSync)('packages/compiler/src/compiler.ts', 'utf8');
    strict_1.default.doesNotMatch(source, /error\.(?:message|stack)|String\(error\)|zod|invalid_type|unrecognized_keys/i);
    for (const copy of Object.values(index_js_2.COMPILER_DIAGNOSTIC_COPY)) {
        strict_1.default.equal(typeof copy.rule, 'string');
        strict_1.default.equal(typeof copy.acceptedAlternative, 'string');
        strict_1.default.ok(copy.rule.length > 0);
        strict_1.default.ok(copy.acceptedAlternative.length > 0);
    }
    const failure = (0, index_js_2.compileApplication)((0, helpers_js_1.compilerInput)(new TextEncoder().encode((0, index_js_1.canonicalize)({ invalid: true }))));
    strict_1.default.equal(failure.status, 'failed');
    strict_1.default.ok(failure.diagnostics.length > 0);
    for (const diagnostic of failure.diagnostics) {
        strict_1.default.doesNotMatch(diagnostic.rule, /invalid_type|unrecognized_keys/i);
        strict_1.default.doesNotMatch(diagnostic.acceptedAlternative, /invalid_type|unrecognized_keys/i);
    }
});
function permute(values, seed) {
    const result = [...values];
    let state = seed >>> 0;
    for (let index = result.length - 1; index > 0; index -= 1) {
        state = (state * 1_664_525 + 1_013_904_223) >>> 0;
        const target = state % (index + 1);
        [result[index], result[target]] = [result[target], result[index]];
    }
    return result;
}
