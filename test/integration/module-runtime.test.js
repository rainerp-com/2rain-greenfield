"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const capability_operation_executor_factory_js_1 = require("../../packages/postgres-provider/src/capability-operation-executor-factory.js");
const booking_capability_executor_js_1 = require("../../packages/postgres-provider/src/booking-capability-executor.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const definitions_js_1 = require("../fixtures/g2/module-conformance/definitions.js");
const tenantId = 'd1000000-0000-4000-8000-000000000001';
const environmentId = 'd2000000-0000-4000-8000-000000000002';
const principalId = 'd3000000-0000-4000-8000-000000000003';
const releaseId = 'd4000000-0000-4000-8000-000000000004';
const pointerId = 'd5000000-0000-4000-8000-000000000005';
(0, node_test_1.default)('compiled registration data drives both generic gateway ports from one pinned view', async () => {
    const compiled = compileFixture();
    const policy = new AllowPolicy();
    const executor = new RecordingExecutor();
    const view = await issuedView(compiled, policy);
    const queries = new semantic_query_gateway_js_1.SemanticQueryGateway(policy, executor);
    const operationMediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
    const operations = new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, executor, operationMediation);
    const query = await queries.invoke(view, {
        arguments: { recordId: 'd6000000-0000-4000-8000-000000000006' },
        queryId: `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_get`,
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
    });
    const operation = await operations.invoke(view, {
        confirmationGrant: null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        input: {
            recordId: 'd7000000-0000-4000-8000-000000000007',
            values: {
                [definitions_js_1.FIXTURE_IDS.fieldIds.parentName]: 'Definition data',
                [definitions_js_1.FIXTURE_IDS.fieldIds.parentNumber]: 'D-001',
            },
        },
        operationId: `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_create`,
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, operationMediation.issueInvocation(view, 'API'));
    strict_1.default.equal(query.outcome, 'exact');
    strict_1.default.equal(operation.outcome, 'succeeded');
    strict_1.default.equal(executor.queryCalls.length, 1);
    strict_1.default.equal(executor.operationCalls.length, 1);
    strict_1.default.equal(executor.queryCalls[0]?.definition.sourceEntityId, definitions_js_1.FIXTURE_IDS.entityIds.parent);
    strict_1.default.equal(executor.operationCalls[0]?.definition.effect.entity.targetId, definitions_js_1.FIXTURE_IDS.entityIds.parent);
    strict_1.default.equal(executor.operationCalls[0]?.readBackDefinition.queryId, `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_get`);
    strict_1.default.equal(executor.queryCalls[0]?.context.tenantId, tenantId);
    strict_1.default.equal(executor.operationCalls[0]?.context.principalId, principalId);
    strict_1.default.deepEqual(policy.calls.map((call) => call.permissionId), [
        'northstar.runtime:permission.semantic-query-boundary',
        `${definitions_js_1.FIXTURE_IDS.namespace}:permission.master_read`,
        'northstar.runtime:permission.semantic-operation-boundary',
        `${definitions_js_1.FIXTURE_IDS.namespace}:permission.master_create`,
    ]);
});
(0, node_test_1.default)('gateway admits parseable operation predicates without deciding their truth', async () => {
    const compiled = compileFixture();
    const schemaVersion = compiled.bundle.releaseManifest.languageVersion;
    const policy = new AllowPolicy();
    const executor = new RecordingExecutor();
    const view = await issuedView(compiled, policy, (projections) => ({
        ...projections,
        operation: mutateCatalog(projections.operation, 'operations', (entry) => ({
            ...entry,
            precondition: {
                kind: 'booleanPredicate',
                schemaVersion,
                value: false,
            },
        })),
        query: mutateCatalog(projections.query, 'queries', (entry) => ({
            ...entry,
            filter: {
                kind: 'booleanPredicate',
                schemaVersion,
                value: false,
            },
        })),
    }));
    const query = await new semantic_query_gateway_js_1.SemanticQueryGateway(policy, executor).invoke(view, {
        arguments: { recordId: 'd6000000-0000-4000-8000-000000000006' },
        queryId: `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_get`,
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
    });
    const operationMediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
    const operation = await new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, executor, operationMediation).invoke(view, {
        confirmationGrant: null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        input: {
            recordId: 'd7000000-0000-4000-8000-000000000007',
            values: {},
        },
        operationId: `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_create`,
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, operationMediation.issueInvocation(view, 'API'));
    strict_1.default.deepEqual({ outcome: query.outcome, reason: query.unsupportedReason }, { outcome: 'unsupported', reason: 'query-filter-unsupported' });
    strict_1.default.deepEqual({ outcome: operation.outcome, reason: operation.unsupportedReason }, {
        outcome: 'unsupported',
        reason: 'operation-read-back-unsupported',
    });
    strict_1.default.equal(executor.queryCalls.length, 0);
    strict_1.default.equal(executor.operationCalls.length, 0);
});
(0, node_test_1.default)('strict predicate receipts route every gateway site and preserve exact outcomes', async (t) => {
    const compiled = compileFixture();
    const schemaVersion = compiled.bundle.releaseManifest.languageVersion;
    const rejectedPredicates = [
        {
            label: 'unknown schemaVersion',
            value: {
                kind: 'booleanPredicate',
                schemaVersion: 'unknown',
                value: true,
            },
        },
        {
            label: 'unknown property',
            value: {
                kind: 'booleanPredicate',
                schemaVersion,
                unexpectedAuthority: 'x',
                value: true,
            },
        },
    ];
    for (const rejected of rejectedPredicates) {
        await t.test(`${rejected.label}: query filter`, async () => {
            const policy = new AllowPolicy();
            const executor = new RecordingExecutor();
            const kernel = new RecordingPredicateKernel(true);
            const view = await issuedView(compiled, policy, (projections) => ({
                ...projections,
                query: mutateCatalog(projections.query, 'queries', (entry) => ({
                    ...entry,
                    filter: rejected.value,
                })),
            }));
            const result = await new semantic_query_gateway_js_1.SemanticQueryGateway(policy, executor, kernel.observe).invoke(view, {
                arguments: { recordId: 'd6000000-0000-4000-8000-000000000006' },
                queryId: `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_get`,
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            });
            strict_1.default.equal(result.outcome, 'unsupported');
            strict_1.default.equal(result.unsupportedReason, 'query-filter-unsupported');
            strict_1.default.equal(executor.queryCalls.length, 0);
            strict_1.default.equal(kernel.receipts.length, 1);
            strict_1.default.equal(kernel.receipts[0]?.outcome, 'rejected');
        });
        await t.test(`${rejected.label}: operation precondition`, async () => {
            const policy = new AllowPolicy();
            const executor = new RecordingExecutor();
            const kernel = new RecordingPredicateKernel(true);
            const mediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
            const view = await issuedView(compiled, policy, (projections) => ({
                ...projections,
                operation: mutateCatalog(projections.operation, 'operations', (entry) => ({ ...entry, precondition: rejected.value })),
            }));
            const result = await new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, executor, mediation, kernel.observe).invoke(view, createRequest(), mediation.issueInvocation(view, 'API'));
            strict_1.default.equal(result.outcome, 'unsupported');
            strict_1.default.equal(result.unsupportedReason, 'operation-precondition-unsupported');
            strict_1.default.deepEqual(executor.persistedNonAcceptedRows, [
                {
                    failureCode: 'SEMANTIC_OPERATION_PRECONDITION_UNSUPPORTED',
                    operationId: `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_create`,
                    outcome: 'FAILED',
                },
            ]);
            strict_1.default.equal(executor.operationCalls.length, 0);
            strict_1.default.equal(kernel.receipts.length, 1);
            strict_1.default.equal(kernel.receipts[0]?.outcome, 'rejected');
        });
        await t.test(`${rejected.label}: operation read-back`, async () => {
            const policy = new AllowPolicy();
            const executor = new RecordingExecutor();
            const kernel = new RecordingPredicateKernel(true);
            const mediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
            const view = await issuedView(compiled, policy, (projections) => ({
                ...projections,
                query: mutateCatalog(projections.query, 'queries', (entry) => ({
                    ...entry,
                    filter: rejected.value,
                })),
            }));
            const result = await new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, executor, mediation, kernel.observe).invoke(view, createRequest(), mediation.issueInvocation(view, 'API'));
            strict_1.default.equal(result.outcome, 'unsupported');
            strict_1.default.equal(result.unsupportedReason, 'operation-read-back-unsupported');
            strict_1.default.deepEqual(executor.persistedNonAcceptedRows, [
                {
                    failureCode: 'SEMANTIC_OPERATION_READ_BACK_UNSUPPORTED',
                    operationId: `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_create`,
                    outcome: 'FAILED',
                },
            ]);
            strict_1.default.equal(executor.operationCalls.length, 0);
            strict_1.default.deepEqual(kernel.receipts.map((receipt) => receipt.outcome), ['admitted', 'rejected']);
        });
    }
});
(0, node_test_1.default)('predicate receipt observation cannot alter accepted query or operation execution', async () => {
    const compiled = compileFixture();
    const policy = new AllowPolicy();
    const executor = new RecordingExecutor();
    const kernel = new RecordingPredicateKernel(true);
    const view = await issuedView(compiled, policy);
    const query = await new semantic_query_gateway_js_1.SemanticQueryGateway(policy, executor, kernel.observe).invoke(view, {
        arguments: { recordId: 'd6000000-0000-4000-8000-000000000006' },
        queryId: `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_get`,
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
    });
    const mediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
    const operation = await new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, executor, mediation, kernel.observe).invoke(view, createRequest(), mediation.issueInvocation(view, 'API'));
    strict_1.default.equal(query.outcome, 'exact');
    strict_1.default.equal(operation.outcome, 'succeeded');
    strict_1.default.equal(executor.queryCalls.length, 1);
    strict_1.default.equal(executor.operationCalls.length, 1);
    strict_1.default.deepEqual(kernel.receipts.map((receipt) => receipt.outcome), ['accepted', 'admitted', 'accepted']);
});
(0, node_test_1.default)('empty catalogs execute zero predicate-kernel inputs explicitly', async () => {
    const fixturePolicy = new AllowPolicy();
    const kernel = new RecordingPredicateKernel();
    const compiled = compileFixture();
    const view = await issuedView(compiled, fixturePolicy, (projections) => ({
        ...projections,
        operation: {
            ...projections.operation,
            payload: {
                kind: 'operationCatalogPayload',
                operations: [],
                schemaVersion: 'northstar.operation-catalog-payload/v0-provisional',
            },
        },
        query: {
            ...projections.query,
            payload: {
                kind: 'queryCatalogPayload',
                queries: [],
                schemaVersion: 'northstar.query-catalog-payload/v0-provisional',
            },
        },
    }));
    await strict_1.default.rejects(new semantic_query_gateway_js_1.SemanticQueryGateway(fixturePolicy, new RecordingExecutor(), kernel.observe).invoke(view, {
        arguments: {},
        queryId: `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_get`,
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
    }), /is not registered/);
    strict_1.default.equal(kernel.receipts.length, 0, 'zero catalog subjects must be reported as zero kernel inputs');
});
(0, node_test_1.default)('a capability requesting single-use approval receives fresh signed grants for identical terms', async () => {
    const id = definitions_js_1.FIXTURE_IDS.namespace + ':capability.scheduled_time';
    const operationId = definitions_js_1.FIXTURE_IDS.namespace + ':operation.master_archive';
    const view = await issuedView(compileFixture(), new AllowPolicy(), (projections) => ({
        ...projections,
        operation: mutateCatalog(projections.operation, 'operations', (entry) => entry.operationId !== operationId
            ? entry
            : {
                ...entry,
                tier: 'o1',
                effect: {
                    kind: 'registeredCapabilityEffect',
                    schemaVersion: 'v1',
                    capability: {
                        kind: 'capabilityReference',
                        schemaVersion: 'v1',
                        targetId: id,
                    },
                },
            }),
    }));
    const mediation = (0, capability_operation_executor_factory_js_1.capabilityMediationAuthority)([
        { ...booking_capability_executor_js_1.BOOKING_CAPABILITY_EXECUTOR_FACTORY, capabilityId: id },
    ]);
    const input = { recordId: (0, node_crypto_1.randomUUID)(), expectedRevision: 1 };
    const first = mediation.issueConfirmationGrant(view, operationId, input);
    const second = mediation.issueConfirmationGrant(view, operationId, input);
    strict_1.default.notEqual(first, second);
});
(0, node_test_1.default)('human-required operations refuse every channel without a matching server grant and stale grants fail', async () => {
    const compiled = compileFixture();
    const policy = new AllowPolicy();
    const executor = new RecordingExecutor();
    const view = await issuedView(compiled, policy);
    const mediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
    const gateway = new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, executor, mediation);
    const operationId = `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_archive`;
    const input = Object.freeze({
        expectedRevision: 1,
        recordId: 'd7000000-0000-4000-8000-000000000007',
    });
    const channels = [
        'AGENT',
        'API',
        'IMPORT',
        'SYSTEM',
        'UI',
        'WORKFLOW',
    ];
    for (const channel of channels) {
        await strict_1.default.rejects(gateway.invoke(view, {
            confirmationGrant: null,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            input,
            operationId,
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        }, mediation.issueInvocation(view, channel)), semantic_operation_gateway_js_1.SemanticOperationConfirmationRequiredError);
    }
    strict_1.default.deepEqual(executor.nonAcceptedCalls.map((call) => [
        call.channel,
        call.outcome,
        call.failureCode,
    ]), channels.map((channel) => [
        channel,
        'FAILED',
        'SEMANTIC_OPERATION_CONFIRMATION_REQUIRED',
    ]));
    strict_1.default.equal(executor.operationCalls.length, 0);
    const grant = mediation.issueConfirmationGrant(view, operationId, input);
    strict_1.default.equal(mediation.issueConfirmationGrant(view, operationId, input), grant, 'rendering the same ordinary command preserves its confirmation grant');
    await strict_1.default.rejects(gateway.invoke(view, {
        confirmationGrant: grant,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        input: { ...input, expectedRevision: 2 },
        operationId,
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, mediation.issueInvocation(view, 'API')), semantic_operation_gateway_js_1.SemanticOperationConfirmationStaleError);
    strict_1.default.equal(executor.nonAcceptedCalls.length, channels.length + 1);
    const reactivated = await issuedView(compiled, policy, undefined, 3);
    await strict_1.default.rejects(gateway.invoke(reactivated, {
        confirmationGrant: grant,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        input,
        operationId,
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, mediation.issueInvocation(reactivated, 'UI')), semantic_operation_gateway_js_1.SemanticOperationConfirmationStaleError, 'reactivation of the same release requires fresh approval');
    const [grantPayload, grantSignature] = grant.split('.');
    strict_1.default.ok(grantPayload && grantSignature);
    const forgedGrant = `${grantPayload}.${grantSignature.startsWith('a') ? 'b' : 'a'}${grantSignature.slice(1)}`;
    await strict_1.default.rejects(gateway.invoke(view, {
        confirmationGrant: forgedGrant,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        input,
        operationId,
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, mediation.issueInvocation(view, 'API')), semantic_operation_gateway_js_1.SemanticOperationConfirmationGrantError);
    strict_1.default.equal(executor.nonAcceptedCalls.length, channels.length + 3);
    const accepted = await gateway.invoke(view, {
        confirmationGrant: grant,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        input,
        operationId,
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, mediation.issueInvocation(view, 'UI'));
    strict_1.default.equal(accepted.outcome, 'succeeded');
    strict_1.default.equal(executor.operationCalls.length, 1);
});
(0, node_test_1.default)('gateway records exactly one trusted denied or failed terminal outcome', async () => {
    const compiled = compileFixture();
    const deniedPolicy = new DenyPolicy();
    const deniedExecutor = new RecordingExecutor();
    const deniedView = await issuedView(compiled, deniedPolicy);
    const deniedMediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
    const deniedGateway = new semantic_operation_gateway_js_1.SemanticOperationGateway(deniedPolicy, deniedExecutor, deniedMediation);
    await strict_1.default.rejects(deniedGateway.invoke(deniedView, createRequest(), deniedMediation.issueInvocation(deniedView, 'UI')), /current policy denied operation/);
    strict_1.default.deepEqual(deniedExecutor.nonAcceptedCalls.map((call) => ({
        channel: call.channel,
        failureCode: call.failureCode,
        outcome: call.outcome,
        policyDecision: call.policyDecision,
    })), [
        {
            channel: 'UI',
            failureCode: 'SEMANTIC_OPERATION_POLICY_DENIED',
            outcome: 'DENIED',
            policyDecision: 'DENY',
        },
    ]);
    const allowedPolicy = new AllowPolicy();
    const failure = Object.assign(new Error('fixture validation detail'), {
        code: 'FIXTURE_VALIDATION_FAILED',
    });
    const failedExecutor = new RecordingExecutor(failure);
    const failedView = await issuedView(compiled, allowedPolicy);
    const failedMediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
    const failedGateway = new semantic_operation_gateway_js_1.SemanticOperationGateway(allowedPolicy, failedExecutor, failedMediation);
    await strict_1.default.rejects(failedGateway.invoke(failedView, createRequest(), failedMediation.issueInvocation(failedView, 'API')), (error) => error instanceof Error &&
        'code' in error &&
        error.code === 'FIXTURE_VALIDATION_FAILED');
    strict_1.default.deepEqual(failedExecutor.nonAcceptedCalls.map((call) => ({
        channel: call.channel,
        failureCode: call.failureCode,
        outcome: call.outcome,
    })), [
        {
            channel: 'API',
            failureCode: 'FIXTURE_VALIDATION_FAILED',
            outcome: 'FAILED',
        },
    ]);
    const malformedExecutor = new RecordingExecutor();
    const malformedMediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
    const malformedGateway = new semantic_operation_gateway_js_1.SemanticOperationGateway(allowedPolicy, malformedExecutor, malformedMediation);
    await strict_1.default.rejects(malformedGateway.invoke(failedView, { ...createRequest(), idempotencyKey: '' }, malformedMediation.issueInvocation(failedView, 'API')), semantic_operation_gateway_js_1.MalformedSemanticOperationRequestError);
    strict_1.default.deepEqual(malformedExecutor.nonAcceptedCalls.map((call) => ({
        channel: call.channel,
        failureCode: call.failureCode,
        operationId: call.operationId,
        outcome: call.outcome,
    })), [
        {
            channel: 'API',
            failureCode: 'MALFORMED_SEMANTIC_OPERATION_REQUEST',
            operationId: `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_create`,
            outcome: 'FAILED',
        },
    ]);
    await strict_1.default.rejects(malformedGateway.invoke(failedView, {
        ...createRequest(),
        operationId: `${definitions_js_1.FIXTURE_IDS.namespace}:operation.${'a'.repeat(181)}`,
    }, malformedMediation.issueInvocation(failedView, 'API')), semantic_operation_gateway_js_1.MalformedSemanticOperationRequestError);
    strict_1.default.deepEqual(malformedExecutor.nonAcceptedCalls.at(-1) && {
        failureCode: malformedExecutor.nonAcceptedCalls.at(-1).failureCode,
        operationId: malformedExecutor.nonAcceptedCalls.at(-1).operationId,
        outcome: malformedExecutor.nonAcceptedCalls.at(-1).outcome,
    }, {
        failureCode: 'MALFORMED_SEMANTIC_OPERATION_REQUEST',
        operationId: 'northstar.runtime:operation.malformed_request',
        outcome: 'FAILED',
    });
    strict_1.default.equal(malformedExecutor.nonAcceptedCalls.length, 2);
});
function createRequest() {
    return {
        confirmationGrant: null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        input: {
            recordId: 'd7000000-0000-4000-8000-000000000007',
            values: {
                [definitions_js_1.FIXTURE_IDS.fieldIds.parentName]: 'Failure evidence',
                [definitions_js_1.FIXTURE_IDS.fieldIds.parentNumber]: 'D-002',
            },
        },
        operationId: `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_create`,
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    };
}
class RecordingExecutor {
    operationFailure;
    nonAcceptedCalls = [];
    operationCalls = [];
    persistedNonAcceptedRows = [];
    queryCalls = [];
    constructor(operationFailure = null) {
        this.operationFailure = operationFailure;
    }
    async recordNonAccepted(request) {
        this.nonAcceptedCalls.push(request);
        this.persistedNonAcceptedRows.push({
            failureCode: request.failureCode,
            operationId: request.operationId,
            outcome: request.outcome,
        });
    }
    async execute(request) {
        if ('arguments' in request) {
            this.queryCalls.push(request);
            return {
                kind: 'semanticQueryResult',
                outcome: 'exact',
                queryId: request.definition.queryId,
                records: [],
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_RESULT_VERSION,
                unsupportedReason: null,
            };
        }
        if (this.operationFailure)
            throw this.operationFailure;
        this.operationCalls.push(request);
        return {
            kind: 'semanticOperationResult',
            operationId: request.definition.operationId,
            outcome: 'succeeded',
            readBack: null,
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_RESULT_VERSION,
            trust: {
                changeDocumentId: 'd8000000-0000-4000-8000-000000000008',
                domainEventId: 'd9000000-0000-4000-8000-000000000009',
                invocationId: 'da000000-0000-4000-8000-00000000000a',
                outboxId: 'db000000-0000-4000-8000-00000000000b',
            },
            unsupportedReason: null,
        };
    }
}
class RecordingPredicateKernel {
    throwAfterRecording;
    receipts = [];
    constructor(throwAfterRecording = false) {
        this.throwAfterRecording = throwAfterRecording;
    }
    observe = (receipt) => {
        this.receipts.push(receipt);
        if (this.throwAfterRecording) {
            throw new Error('predicate receipt observer failed');
        }
    };
}
class AllowPolicy {
    calls = [];
    async authorize(request) {
        this.calls.push(request);
        return {
            decision: 'ALLOW',
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: 'module-runtime-integration-policy/v1',
        };
    }
    async readCurrentVersion(_subject) {
        void _subject;
        return { policyVersion: 'module-runtime-integration-policy/v1' };
    }
}
class DenyPolicy {
    async authorize(_request) {
        void _request;
        return {
            decision: 'DENY',
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: 'module-runtime-deny-policy/v1',
        };
    }
    async readCurrentVersion(_subject) {
        void _subject;
        return { policyVersion: 'module-runtime-deny-policy/v1' };
    }
}
async function issuedView(compiled, policy, transform = (value) => value, fence = 1) {
    const identity = {
        environmentId,
        principalId,
        tenantId,
    };
    const loader = {
        async load() {
            return {
                environmentId,
                pointer: { fence, pointerId },
                projections: transform(runtimeProjections(compiled)),
                release: { contentHash: compiled.releaseRoot, releaseId },
                tenantId,
            };
        },
    };
    const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => identity), loader, policy);
    return entry.run({}, (view) => view);
}
function runtimeProjections(compiled) {
    return {
        agent: projection(compiled, request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.agent),
        catalog: projection(compiled, request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.catalog),
        operation: projection(compiled, request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.operation),
        query: projection(compiled, request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.query),
        surface: projection(compiled, request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.surface),
    };
}
function projection(compiled, familyId) {
    const reference = compiled.bundle.releaseManifest.projections.find((candidate) => candidate.familyId === familyId);
    strict_1.default.ok(reference);
    const manifest = artifact(compiled, reference.artifactRoot);
    const manifestValue = decode(manifest);
    strict_1.default.ok(Array.isArray(manifestValue.chunks));
    const descriptor = manifestValue.chunks[0];
    strict_1.default.ok(isRecord(descriptor));
    strict_1.default.ok(typeof descriptor.contentHash === 'string');
    return {
        artifactRoot: reference.artifactRoot,
        familyId,
        instanceId: reference.instanceId,
        payload: decode(artifact(compiled, descriptor.contentHash)),
        payloadSchemaVersion: reference.payloadSchemaVersion,
        semanticDigest: reference.semanticDigest,
    };
}
function mutateCatalog(source, collection, transform) {
    strict_1.default.ok(isRecord(source.payload));
    const entries = source.payload[collection];
    strict_1.default.ok(Array.isArray(entries));
    return {
        ...source,
        payload: {
            ...source.payload,
            [collection]: entries.map((entry) => {
                strict_1.default.ok(isRecord(entry));
                return transform(entry);
            }),
        },
    };
}
function artifact(compiled, contentHash) {
    const value = compiled.bundle.artifacts.find((candidate) => candidate.contentHash === contentHash);
    strict_1.default.ok(value);
    return value;
}
function decode(artifactValue) {
    const value = JSON.parse(new TextDecoder().decode(artifactValue.canonicalBytes));
    strict_1.default.ok(isRecord(value));
    return value;
}
function compileFixture() {
    const normalized = (0, index_js_1.normalizeApplicationPackage)((0, definitions_js_1.ordinaryModuleV1)());
    const result = (0, index_js_2.compileApplication)({
        dependencies: [],
        expectedActiveRelease: null,
        kind: 'compilerInput',
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes: new TextEncoder().encode((0, index_js_1.canonicalize)(normalized)),
        // Version-from-artifact: compile the fixture at the version it declares.
        profile: {
            ...index_js_2.MODULE_COMPILER_PROFILE,
            languageVersion: normalized.languageVersion,
            normalizationProfileVersion: normalized.normalizationProfileVersion,
        },
    });
    strict_1.default.equal(result.status, 'compiled');
    return result;
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
