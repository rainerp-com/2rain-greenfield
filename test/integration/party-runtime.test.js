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
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const resolve_by_name_js_1 = require("../../packages/runtime/src/resolve-by-name.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const definition_js_1 = require("../fixtures/g2/party/definition.js");
const compiler_js_1 = require("../fixtures/g2/party/compiler.js");
const tenantA = '71000000-0000-4000-8000-000000000001';
const environmentA = '72000000-0000-4000-8000-000000000002';
const principalA = '73000000-0000-4000-8000-000000000003';
const tenantB = '81000000-0000-4000-8000-000000000001';
const environmentB = '82000000-0000-4000-8000-000000000002';
const principalB = '83000000-0000-4000-8000-000000000003';
(0, node_test_1.default)('Party definition serves one tenant-scoped DTO to query, agent, surface and operation read-back', async () => {
    const compiled = (0, compiler_js_1.compilePartyFixture)().compiled;
    const policy = allowPolicy();
    const executor = new PartyMemoryExecutor();
    const queryGateway = new semantic_query_gateway_js_1.SemanticQueryGateway(policy, executor);
    const operationMediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
    const operationGateway = new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, executor, operationMediation);
    const entry = runtimeEntry(compiled, policy);
    const viewA = await issuedView(entry, 'a');
    const viewB = await issuedView(entry, 'b');
    const created = await operationGateway.invoke(viewA, {
        confirmationGrant: null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        input: {
            recordId: '74000000-0000-4000-8000-000000000004',
            values: partyValues('P-100', 'Northern Equipment', 'ops@example.test'),
        },
        operationId: `${definition_js_1.PARTY_IDS.namespace}:operation.party_create`,
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, operationMediation.issueInvocation(viewA, 'API'));
    strict_1.default.equal(created.outcome, 'succeeded');
    strict_1.default.ok(created.readBack);
    const queryRead = await queryGateway.invoke(viewA, {
        arguments: { recordId: created.readBack.recordId },
        queryId: `${definition_js_1.PARTY_IDS.namespace}:query.party_get`,
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
    });
    strict_1.default.deepEqual(queryRead.records[0], created.readBack);
    const agentPayload = viewA.projections.agent.payload;
    const agentQueryId = agentPayload.queries.find((entry) => entry.queryId === `${definition_js_1.PARTY_IDS.namespace}:query.party_get`)?.queryId;
    strict_1.default.ok(agentQueryId);
    const agentRead = await queryGateway.invoke(viewA, {
        arguments: { recordId: created.readBack.recordId },
        queryId: agentQueryId,
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
    });
    strict_1.default.deepEqual(agentRead.records[0], created.readBack);
    const surface = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(viewA, `http://party.test/?surface=${encodeURIComponent(`${definition_js_1.PARTY_IDS.namespace}:surface.party_detail`)}&record=${created.readBack.recordId}`, { operationGateway, operationMediation, queryGateway });
    strict_1.default.equal(surface.statusCode, 200);
    strict_1.default.match(surface.html, /Northern Equipment/);
    strict_1.default.match(surface.html, /P-100/);
    strict_1.default.match(surface.html, /ops@example\.test/);
    strict_1.default.doesNotMatch(surface.html, /north_star_module|storageClass|physical/i);
    const tenantBRead = await queryGateway.invoke(viewB, {
        arguments: { recordId: created.readBack.recordId },
        queryId: `${definition_js_1.PARTY_IDS.namespace}:query.party_get`,
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
    });
    strict_1.default.equal(tenantBRead.outcome, 'not-found');
});
(0, node_test_1.default)('compiled resolver authority serves exact/ambiguous/not-found through the gateway', async () => {
    const compiled = (0, compiler_js_1.compilePartyFixture)().compiled;
    const policy = allowPolicy();
    const executor = new PartyMemoryExecutor();
    const gateway = new semantic_query_gateway_js_1.SemanticQueryGateway(policy, executor);
    const viewA = await issuedView(runtimeEntry(compiled, policy), 'a');
    const viewB = await issuedView(runtimeEntry(compiled, policy), 'b');
    await strict_1.default.rejects((0, resolve_by_name_js_1.resolveByName)(gateway, viewA, {
        exactIdentifierFieldIds: [definition_js_1.PARTY_IDS.fieldIds.name],
        listQueryId: `${definition_js_1.PARTY_IDS.namespace}:query.party_list`,
        nameFieldIds: [definition_js_1.PARTY_IDS.fieldIds.number],
        resolveQueryId: `${definition_js_1.PARTY_IDS.namespace}:query.party_resolve`,
    }, 'P-101'), (error) => {
        strict_1.default.ok(error instanceof resolve_by_name_js_1.InvalidResolveByNameContractError);
        strict_1.default.equal(error.code, 'INVALID_RESOLVE_BY_NAME_CONTRACT');
        return true;
    });
    executor.seed(tenantA, '74100000-0000-4000-8000-000000000001', 'P-101', 'Acme Rentals');
    executor.seed(tenantA, '74100000-0000-4000-8000-000000000002', 'P-102', 'Acme Rentals');
    executor.seed(tenantA, '74100000-0000-4000-8000-000000000003', 'P-103', 'Maximum Construction');
    executor.seed(tenantA, '74100000-0000-4000-8000-000000000004', 'P-104', 'P-103');
    executor.seed(tenantB, '84100000-0000-4000-8000-000000000001', 'B-900', 'Hidden Party');
    strict_1.default.equal((await resolveParty(gateway, viewA, 'P-101')).outcome, 'exact');
    strict_1.default.equal((await resolveParty(gateway, viewA, 'Acme Rentals')).outcome, 'ambiguous');
    strict_1.default.equal((await resolveParty(gateway, viewA, 'Maximum Construction')).outcome, 'ambiguous');
    strict_1.default.equal((await resolveParty(gateway, viewA, 'Maxmium Constructon')).outcome, 'ambiguous');
    const authoritativeCollision = await gateway.invoke(viewA, {
        arguments: { text: 'P-103' },
        queryId: `${definition_js_1.PARTY_IDS.namespace}:query.party_resolve`,
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
    });
    strict_1.default.equal(authoritativeCollision.outcome, 'ambiguous');
    strict_1.default.deepEqual(await resolveParty(gateway, viewA, 'P-103'), authoritativeCollision);
    strict_1.default.equal((await resolveParty(gateway, viewA, 'Missing')).outcome, 'not-found');
    strict_1.default.equal((await resolveParty(gateway, viewA, 'B-900')).outcome, 'not-found');
    strict_1.default.equal((await resolveParty(gateway, viewB, 'B-900')).outcome, 'exact');
});
function resolveParty(gateway, view, text) {
    return (0, resolve_by_name_js_1.resolveByName)(gateway, view, {
        exactIdentifierFieldIds: [definition_js_1.PARTY_IDS.fieldIds.number],
        listQueryId: `${definition_js_1.PARTY_IDS.namespace}:query.party_list`,
        nameFieldIds: [definition_js_1.PARTY_IDS.fieldIds.name],
        resolveQueryId: `${definition_js_1.PARTY_IDS.namespace}:query.party_resolve`,
    }, text);
}
class PartyMemoryExecutor {
    records = new Map();
    async recordNonAccepted(_request) {
        void _request;
    }
    seed(tenantId, recordId, number, name) {
        this.tenantRecords(tenantId).set(recordId, dto(recordId, partyValues(number, name, '')));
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
                pointer: {
                    fence: 1,
                    pointerId: '75000000-0000-4000-8000-000000000005',
                },
                projections: (0, compiler_js_1.partyRuntimeProjections)(compiled),
                release: {
                    contentHash: compiled.releaseRoot,
                    releaseId: '76000000-0000-4000-8000-000000000006',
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
                policyVersion: 'party-policy/v1',
            };
        },
        async readCurrentVersion() {
            return { policyVersion: 'party-policy/v1' };
        },
    };
}
function partyValues(number, name, contactSummary) {
    return {
        [definition_js_1.PARTY_IDS.fieldIds.contactSummary]: contactSummary,
        [definition_js_1.PARTY_IDS.fieldIds.name]: name,
        [definition_js_1.PARTY_IDS.fieldIds.number]: number,
    };
}
function dto(recordId, values) {
    return {
        archived: false,
        entityId: definition_js_1.PARTY_IDS.entityIds.party,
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
