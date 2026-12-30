"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/domain/src/location/index.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const resolve_by_name_js_1 = require("../../packages/runtime/src/resolve-by-name.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const compiler_js_1 = require("../fixtures/g2/location/compiler.js");
const tenantA = 'a1000000-0000-4000-8000-000000000001';
const environmentA = 'a2000000-0000-4000-8000-000000000002';
const principalA = 'a3000000-0000-4000-8000-000000000003';
const tenantB = 'b1000000-0000-4000-8000-000000000001';
const environmentB = 'b2000000-0000-4000-8000-000000000002';
const principalB = 'b3000000-0000-4000-8000-000000000003';
const warehouseType = `${index_js_2.LOCATION_IDS.namespace}:option.warehouse`;
(0, node_test_1.default)('Location serves one tenant-scoped location DTO to query, agent, surface, and operation read-back', async () => {
    const compiled = (0, compiler_js_1.compileLocationFixture)().compiled;
    const policy = allowPolicy();
    const executor = new LocationMemoryExecutor();
    const queryGateway = new semantic_query_gateway_js_1.SemanticQueryGateway(policy, executor);
    const operationMediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
    const operationGateway = new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, executor, operationMediation);
    const entry = runtimeEntry(compiled, policy);
    const viewA = await issuedView(entry, 'a');
    const viewB = await issuedView(entry, 'b');
    const before = await queryGateway.invoke(viewA, {
        arguments: { limit: 100 },
        queryId: `${index_js_2.LOCATION_IDS.namespace}:query.location_list`,
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
    });
    strict_1.default.deepEqual(before.records, [], 'negative control requires empty pre-state');
    const created = await operationGateway.invoke(viewA, {
        confirmationGrant: null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        input: {
            recordId: 'a4000000-0000-4000-8000-000000000004',
            values: locationValues('LOC-100', 'North Warehouse', warehouseType),
        },
        operationId: `${index_js_2.LOCATION_IDS.namespace}:operation.location_create`,
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, operationMediation.issueInvocation(viewA, 'API'));
    strict_1.default.equal(created.outcome, 'succeeded');
    strict_1.default.ok(created.readBack);
    const queryRead = await queryGateway.invoke(viewA, {
        arguments: { recordId: created.readBack.recordId },
        queryId: `${index_js_2.LOCATION_IDS.namespace}:query.location_get`,
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
    });
    strict_1.default.deepEqual(queryRead.records, [created.readBack]);
    const agentQueryId = viewA.projections.agent.payload.queries.find((query) => query.queryId === `${index_js_2.LOCATION_IDS.namespace}:query.location_get`)?.queryId;
    strict_1.default.ok(agentQueryId);
    const agentRead = await queryGateway.invoke(viewA, {
        arguments: { recordId: created.readBack.recordId },
        queryId: agentQueryId,
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
    });
    strict_1.default.deepEqual(agentRead.records, [created.readBack]);
    const surface = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(viewA, `http://location.test/?surface=${encodeURIComponent(`${index_js_2.LOCATION_IDS.namespace}:surface.location_detail`)}&record=${created.readBack.recordId}`, { operationGateway, operationMediation, queryGateway });
    strict_1.default.equal(surface.statusCode, 200);
    strict_1.default.match(surface.html, /North Warehouse/);
    strict_1.default.match(surface.html, /LOC-100/);
    // The type reads as its label, never its option id (LOOK-1 round 2).
    strict_1.default.match(surface.html, /<dd>Warehouse<\/dd>/);
    strict_1.default.doesNotMatch(surface.html, /northstar\.location:option\.warehouse/);
    strict_1.default.doesNotMatch(surface.html, /north_star_module|storageClass|physical/i);
    const tenantBRead = await queryGateway.invoke(viewB, {
        arguments: { recordId: created.readBack.recordId },
        queryId: `${index_js_2.LOCATION_IDS.namespace}:query.location_get`,
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
    });
    strict_1.default.equal(tenantBRead.outcome, 'not-found');
    strict_1.default.deepEqual(tenantBRead.records, []);
});
(0, node_test_1.default)('Location resolver preserves identifier authority and advisory ambiguity', async () => {
    const compiled = (0, compiler_js_1.compileLocationFixture)().compiled;
    const policy = allowPolicy();
    const executor = new LocationMemoryExecutor();
    const gateway = new semantic_query_gateway_js_1.SemanticQueryGateway(policy, executor);
    const viewA = await issuedView(runtimeEntry(compiled, policy), 'a');
    const viewB = await issuedView(runtimeEntry(compiled, policy), 'b');
    executor.seed(tenantA, (0, node_crypto_1.randomUUID)(), 'LOC-101', 'North Warehouse');
    executor.seed(tenantA, (0, node_crypto_1.randomUUID)(), 'LOC-102', 'North Warehouse');
    executor.seed(tenantA, (0, node_crypto_1.randomUUID)(), 'LOC-103', 'South Store');
    executor.seed(tenantA, (0, node_crypto_1.randomUUID)(), 'LOC-104', 'LOC-103');
    executor.seed(tenantB, (0, node_crypto_1.randomUUID)(), 'LOC-HIDDEN', 'Hidden location');
    strict_1.default.equal((await resolveLocation(gateway, viewA, 'LOC-101')).outcome, 'exact');
    strict_1.default.equal((await resolveLocation(gateway, viewA, 'North Warehouse')).outcome, 'ambiguous');
    strict_1.default.equal((await resolveLocation(gateway, viewA, 'South Store')).outcome, 'ambiguous');
    strict_1.default.equal((await resolveLocation(gateway, viewA, 'Noth Warehous')).outcome, 'ambiguous');
    strict_1.default.equal((await resolveLocation(gateway, viewA, 'LOC-103')).outcome, 'ambiguous');
    strict_1.default.equal((await resolveLocation(gateway, viewA, 'Missing')).outcome, 'not-found');
    strict_1.default.equal((await resolveLocation(gateway, viewA, 'LOC-HIDDEN')).outcome, 'not-found');
    strict_1.default.equal((await resolveLocation(gateway, viewB, 'LOC-HIDDEN')).outcome, 'exact');
});
function resolveLocation(gateway, view, text) {
    return (0, resolve_by_name_js_1.resolveByName)(gateway, view, {
        exactIdentifierFieldIds: [index_js_2.LOCATION_IDS.fieldIds.code],
        listQueryId: `${index_js_2.LOCATION_IDS.namespace}:query.location_list`,
        nameFieldIds: [index_js_2.LOCATION_IDS.fieldIds.name],
        resolveQueryId: `${index_js_2.LOCATION_IDS.namespace}:query.location_resolve`,
    }, text);
}
class LocationMemoryExecutor {
    records = new Map();
    async recordNonAccepted(_request) {
        void _request;
    }
    seed(tenantId, recordId, code, name) {
        this.tenantRecords(tenantId).set(recordId, dto(recordId, locationValues(code, name, warehouseType)));
    }
    async execute(request) {
        if ('arguments' in request)
            return this.query(request);
        const input = asRecord(request.input);
        const recordId = String(input.recordId);
        const record = dto(recordId, asRecord(input.values));
        this.tenantRecords(request.context.tenantId).set(recordId, record);
        return {
            kind: 'semanticOperationResult',
            operationId: request.definition.operationId,
            outcome: 'succeeded',
            readBack: record,
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_RESULT_VERSION,
            trust: {
                changeDocumentId: (0, node_crypto_1.randomUUID)(),
                domainEventId: (0, node_crypto_1.randomUUID)(),
                invocationId: (0, node_crypto_1.randomUUID)(),
                outboxId: (0, node_crypto_1.randomUUID)(),
            },
            unsupportedReason: null,
        };
    }
    query(request) {
        const args = asRecord(request.arguments);
        const visible = [...this.tenantRecords(request.context.tenantId).values()];
        let records;
        let outcome;
        switch (request.definition.queryType) {
            case 'get':
                records = visible.filter((record) => record.recordId === args.recordId);
                break;
            case 'resolve': {
                const folded = (0, index_js_1.unicodeCaseFold)(String(args.text ?? ''));
                const matches = (authority) => visible.filter((record) => (request.definition.resolveMatchKeys ?? [])
                    .filter((key) => key.authority === authority)
                    .some((key) => (0, index_js_1.unicodeCaseFold)(String(record.values[key.fieldId] ?? '')) ===
                    folded));
                const identifiers = matches('identifier');
                const advisory = matches('advisory');
                records = [
                    ...new Map([...identifiers, ...advisory].map((record) => [
                        record.recordId,
                        record,
                    ])).values(),
                ];
                outcome =
                    records.length === 0
                        ? 'not-found'
                        : identifiers.length === 1 && advisory.length === 0
                            ? 'exact'
                            : 'ambiguous';
                break;
            }
            case 'list':
            case 'search':
                records = visible;
                break;
        }
        return {
            kind: 'semanticQueryResult',
            outcome: outcome ??
                (request.definition.queryType === 'list' ||
                    request.definition.queryType === 'search'
                    ? 'exact'
                    : records.length === 0
                        ? 'not-found'
                        : records.length === 1
                            ? 'exact'
                            : 'ambiguous'),
            queryId: request.definition.queryId,
            records,
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_RESULT_VERSION,
            unsupportedReason: null,
        };
    }
    tenantRecords(tenantId) {
        let records = this.records.get(tenantId);
        if (!records) {
            records = new Map();
            this.records.set(tenantId, records);
        }
        return records;
    }
}
function runtimeEntry(compiled, policy) {
    const identities = {
        a: {
            environmentId: environmentA,
            principalId: principalA,
            tenantId: tenantA,
        },
        b: {
            environmentId: environmentB,
            principalId: principalB,
            tenantId: tenantB,
        },
    };
    return new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async (request) => {
        const token = request.headers?.authorization;
        return typeof token === 'string' ? (identities[token] ?? null) : null;
    }), {
        async load(context) {
            return {
                environmentId: context.environmentId,
                pointer: { fence: 1, pointerId: (0, node_crypto_1.randomUUID)() },
                projections: (0, compiler_js_1.locationRuntimeProjections)(compiled),
                release: {
                    contentHash: compiled.releaseRoot,
                    releaseId: (0, node_crypto_1.randomUUID)(),
                },
                tenantId: context.tenantId,
            };
        },
    }, policy);
}
async function issuedView(entry, token) {
    return entry.run({ headers: { authorization: token } }, (view) => view);
}
function allowPolicy() {
    return {
        async authorize() {
            return {
                decision: 'ALLOW',
                decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
                policyVersion: 'location-policy/v1',
            };
        },
        async readCurrentVersion() {
            return { policyVersion: 'location-policy/v1' };
        },
    };
}
function locationValues(code, name, locationType) {
    return {
        [index_js_2.LOCATION_IDS.fieldIds.locationType]: locationType,
        [index_js_2.LOCATION_IDS.fieldIds.name]: name,
        [index_js_2.LOCATION_IDS.fieldIds.code]: code,
    };
}
function dto(recordId, values) {
    return {
        archived: false,
        entityId: index_js_2.LOCATION_IDS.entityIds.location,
        recordId,
        revision: 1,
        values: Object.fromEntries(Object.entries(values).map(([key, value]) => [key, String(value)])),
    };
}
function asRecord(value) {
    strict_1.default.equal(typeof value, 'object');
    strict_1.default.ok(value !== null && !Array.isArray(value));
    return value;
}
