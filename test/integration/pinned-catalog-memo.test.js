"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const catalog_parse_count_js_1 = require("../../packages/runtime/src/catalog-parse-count.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const pinnedOperationCatalogParseCount = () => (0, catalog_parse_count_js_1.catalogParseCount)().operationCatalog;
function frozen(value) {
    if (value && typeof value === 'object') {
        for (const entry of Object.values(value))
            frozen(entry);
        Object.freeze(value);
    }
    return value;
}
const catalog = () => ({
    kind: 'operationCatalogPayload',
    operations: [],
    schemaVersion: semantic_operation_gateway_js_1.OPERATION_CATALOG_PAYLOAD_VERSION,
});
(0, node_test_1.default)('LOOP-1 memo: a frozen pinned catalog is parsed once per content, a refused one every time, an unfrozen one every time', () => {
    // A content no other test in this process parses, so the count is ours.
    const payload = frozen({ ...catalog(), operations: [] });
    const first = pinnedOperationCatalogParseCount();
    const parsed = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(payload);
    strict_1.default.equal(pinnedOperationCatalogParseCount(), first + 1);
    strict_1.default.equal((0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(payload), parsed);
    // A request view's fresh clone of the same release: same content, no parse.
    strict_1.default.equal((0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(frozen(catalog())), parsed);
    strict_1.default.equal(pinnedOperationCatalogParseCount(), first + 1);
    // Refused content is never published: it refuses, and parses, every time.
    const refused = frozen({ ...catalog(), extra: true });
    strict_1.default.throws(() => (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(refused));
    strict_1.default.throws(() => (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(refused));
    strict_1.default.equal(pinnedOperationCatalogParseCount(), first + 3);
    // A payload that is not frozen can still change, so it is never reused.
    const open = catalog();
    (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(open);
    (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(open);
    strict_1.default.equal(pinnedOperationCatalogParseCount(), first + 5);
});
