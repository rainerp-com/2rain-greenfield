"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const catalog_parse_count_js_1 = require("../../packages/runtime/src/catalog-parse-count.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
// SPEED-1 slice 4: a release's query catalog is parsed once across requests,
// found by its exact content; a refused catalog is never published.
const tenantId = 'c1000000-0000-4000-8000-000000000001';
const environmentId = 'c2000000-0000-4000-8000-000000000002';
const principalId = 'c3000000-0000-4000-8000-000000000003';
const queryParses = () => (0, catalog_parse_count_js_1.catalogParseCount)().queryCatalog;
(0, node_test_1.default)('SPEED-1 query catalog memo: one parse per catalog content across request views; a refused catalog refuses every time', async () => {
    // Content no other test in this process parses: a unique schema-valid id.
    const catalog = (extra = {}) => ({
        kind: 'queryCatalogPayload',
        queries: [],
        schemaVersion: 'northstar.query-catalog-payload/v0-provisional',
        ...extra,
    });
    const first = queryParses();
    const one = await view(catalog());
    strict_1.default.equal((0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(one, 'x:query.a'), undefined);
    strict_1.default.equal(queryParses(), first + 1);
    // Another request's view of the same release: no parse.
    const two = await view(catalog());
    (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(two, 'x:query.a');
    (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(two, 'x:query.b');
    strict_1.default.equal(queryParses(), first + 1);
    // A refused catalog is never published: it refuses on every request.
    const refusedOne = await view(catalog({ queries: [{ queryId: 1 }] }));
    const refusedTwo = await view(catalog({ queries: [{ queryId: 1 }] }));
    strict_1.default.throws(() => (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(refusedOne, 'x:query.a'));
    strict_1.default.throws(() => (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(refusedTwo, 'x:query.a'));
    strict_1.default.equal(queryParses(), first + 3);
});
async function view(queryPayload) {
    const identity = Object.freeze({ environmentId, principalId, tenantId });
    const empty = Object.freeze([]);
    const projection = (familyId, payloadSchemaVersion, payload) => ({
        artifactRoot: 'c'.repeat(64),
        familyId,
        instanceId: `northstar.test:projection.${familyId.split('.').at(-1)}`,
        payload,
        payloadSchemaVersion,
        semanticDigest: 'd'.repeat(64),
    });
    const family = request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES;
    const definition = {
        environmentId,
        pointer: { fence: 1, pointerId: 'c7000000-0000-4000-8000-000000000007' },
        projections: {
            agent: projection(family.agent, 'northstar.agent-discovery-payload/v0-provisional', {
                kind: 'agentDiscoveryPayload',
                operations: empty,
                queries: empty,
                schemaVersion: 'northstar.agent-discovery-payload/v0-provisional',
                surfaces: empty,
                toolIds: empty,
            }),
            catalog: projection(family.catalog, 'northstar.semantic-model-payload/v0-provisional', {
                constructs: empty,
                kind: 'semanticModelPayload',
                schemaVersion: 'northstar.semantic-model-payload/v0-provisional',
            }),
            operation: projection(family.operation, 'northstar.operation-catalog-payload/v0-provisional', {
                kind: 'operationCatalogPayload',
                operations: empty,
                schemaVersion: 'northstar.operation-catalog-payload/v0-provisional',
            }),
            query: projection(family.query, 'northstar.query-catalog-payload/v0-provisional', queryPayload),
            surface: projection(family.surface, 'northstar.surface-manifest-payload/v0-provisional', {
                kind: 'surfaceManifestPayload',
                schemaVersion: 'northstar.surface-manifest-payload/v0-provisional',
                surfaces: empty,
            }),
        },
        release: {
            contentHash: 'b'.repeat(64),
            releaseId: 'c8000000-0000-4000-8000-000000000008',
        },
        tenantId,
    };
    const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => identity), { load: async () => definition }, {
        authorize: async () => ({
            decision: 'DENY',
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: 'v',
        }),
        readCurrentVersion: async () => ({ policyVersion: 'v' }),
    });
    let issued;
    await entry.run({}, (value) => {
        issued = value;
    });
    return issued;
}
