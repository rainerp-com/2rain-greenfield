"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PUBLISH-SPEED-1 (review L4): the three catalog memos answer by object
 * identity and store only a frozen input. Two frozen catalogs with different
 * content give two different answers; the same frozen catalog gives the same
 * object; an unfrozen input is recomputed every time, so mutating it in place
 * changes the next answer (it was never stored).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const design_in_use_js_1 = require("../helpers/design-in-use.js");
const line_stock_guard_js_1 = require("../../packages/postgres-provider/src/line-stock-guard.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
function deepFreeze(value) {
    if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
        for (const child of Object.values(value))
            deepFreeze(child);
        Object.freeze(value);
    }
    return value;
}
/** The composed application's operation catalog payload, as a release pins it. */
function composedOperationCatalog() {
    const compiled = (0, index_js_2.compileApplication)({
        dependencies: [],
        expectedActiveRelease: null,
        kind: 'compilerInput',
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes: new TextEncoder().encode((0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)((0, design_in_use_js_1.composedApplicationDefinition)()))),
        profile: { ...index_js_2.MODULE_COMPILER_PROFILE },
    });
    strict_1.default.equal(compiled.status, 'compiled');
    if (compiled.status !== 'compiled')
        throw new Error('not compiled');
    const reference = compiled.bundle.releaseManifest.projections.find((candidate) => candidate.familyId === index_js_2.PROJECTION_FAMILY_IDS.operationCatalog);
    const bytes = (hash) => new TextDecoder().decode(compiled.bundle.artifacts.find((a) => a.contentHash === hash)
        .canonicalBytes);
    const manifest = JSON.parse(bytes(reference.artifactRoot));
    strict_1.default.equal(manifest.chunks.length, 1);
    return JSON.parse(bytes(manifest.chunks[0].contentHash));
}
(0, node_test_1.default)('PUBLISH-SPEED-1 memos: two frozen catalogs give two answers, the same frozen catalog the same object, and an unfrozen one is never stored', () => {
    const source = composedOperationCatalog();
    // datedBindings and parentGuardsFromCatalog: keyed on the parsed catalog.
    const full = deepFreeze(structuredClone(source));
    const fewer = deepFreeze({
        ...structuredClone(source),
        operations: [],
    });
    const dated = (0, module_runtime_interpreter_js_1.datedBindings)(full);
    strict_1.default.ok(dated.length > 0, 'the composed catalog has a dated binding');
    strict_1.default.equal((0, module_runtime_interpreter_js_1.datedBindings)(full), dated, 'same frozen catalog, same object');
    strict_1.default.notEqual((0, module_runtime_interpreter_js_1.datedBindings)(fewer), dated);
    strict_1.default.deepEqual((0, module_runtime_interpreter_js_1.datedBindings)(fewer), []);
    const unfrozenPayload = structuredClone(source);
    const first = (0, module_runtime_interpreter_js_1.datedBindings)(unfrozenPayload);
    strict_1.default.deepEqual(first, dated);
    unfrozenPayload.operations = [];
    strict_1.default.deepEqual((0, module_runtime_interpreter_js_1.datedBindings)(unfrozenPayload), [], 'an unfrozen catalog mutated in place is read again');
    const operations = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(full);
    strict_1.default.ok(Object.isFrozen(operations));
    const guards = (0, semantic_operation_gateway_js_1.parentGuardsFromCatalog)(operations);
    strict_1.default.ok(guards.length > 0, 'the composed catalog has a parent guard');
    strict_1.default.equal((0, semantic_operation_gateway_js_1.parentGuardsFromCatalog)(operations), guards);
    const none = (0, semantic_operation_gateway_js_1.parentGuardsFromCatalog)(Object.freeze([]));
    strict_1.default.notEqual(none, guards);
    strict_1.default.deepEqual(none, []);
    const unfrozen = [...operations];
    strict_1.default.deepEqual((0, semantic_operation_gateway_js_1.parentGuardsFromCatalog)(unfrozen), guards);
    strict_1.default.notEqual((0, semantic_operation_gateway_js_1.parentGuardsFromCatalog)(unfrozen), guards);
    unfrozen.length = 0;
    strict_1.default.deepEqual((0, semantic_operation_gateway_js_1.parentGuardsFromCatalog)(unfrozen), [], 'an unfrozen operation list mutated in place is read again');
    // frozenLineStockBindings: keyed on the request view's payload object.
    const applied = (0, line_stock_fixture_js_1.applyChain)([
        (0, line_stock_fixture_js_1.hostChange)(),
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }),
    ]);
    strict_1.default.equal(applied.status, 'applied');
    const withStock = deepFreeze({
        operations: structuredClone(applied.authored.operations),
    });
    const withoutStock = deepFreeze({ operations: [] });
    const stock = (0, line_stock_guard_js_1.frozenLineStockBindings)(withStock);
    strict_1.default.equal(stock.length, 1, 'the repair order lines take stock');
    strict_1.default.equal((0, line_stock_guard_js_1.frozenLineStockBindings)(withStock), stock);
    strict_1.default.deepEqual((0, line_stock_guard_js_1.frozenLineStockBindings)(withoutStock), []);
    const loose = { operations: structuredClone(applied.authored.operations) };
    strict_1.default.equal((0, line_stock_guard_js_1.frozenLineStockBindings)(loose).length, 1);
    loose.operations = [];
    strict_1.default.deepEqual((0, line_stock_guard_js_1.frozenLineStockBindings)(loose), [], 'an unfrozen payload mutated in place is read again: an empty answer is never a stale one');
});
