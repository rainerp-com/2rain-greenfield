"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_gateway_api_adapters_js_1 = require("../../packages/runtime/src/semantic-gateway-api-adapters.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/observability/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const tenantId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const environmentId = 'a1000000-0000-4000-8000-000000000001';
const principalId = 'aa000000-0000-4000-8000-000000000001';
const pointerId = 'a2000000-0000-4000-8000-000000000001';
const releaseId = 'a3000000-0000-4000-8000-000000000001';
const releaseContentHash = 'a'.repeat(64);
const queryId = 'northstar.bootstrap:query.missing';
const operationId = 'northstar.bootstrap:operation.missing';
const authenticationInput = Object.freeze({
    headers: Object.freeze({ authorization: 'Bearer semantic-gateway-fixture' }),
});
(0, node_test_1.default)('APPROVAL-PO: Task permission previews remain advisory and preserve required confirmation', async () => {
    const scopedEntity = 'aa000000-0000-4000-8000-000000000099';
    for (const outcome of ['ALLOW', 'DENY', 'MALFORMED']) {
        const fixture = createFixture({
            operationPayload: capabilityOperationCatalogWith(operationId, 'northstar.test:capability.approval', queryId),
            policyOutcome: outcome,
        });
        const view = await fixture.requestEntry.run(authenticationInput, (value) => Promise.resolve(value));
        const gateway = new semantic_operation_gateway_js_1.SemanticOperationGateway(fixture.policy, undefined, fixture.operationMediation);
        strict_1.default.equal(await gateway.previewEligibility(view, [operationId], scopedEntity), 'ineligible');
        strict_1.default.equal(await gateway.previewTaskEligibility(view, [], scopedEntity), 'ineligible');
        strict_1.default.equal(await gateway.previewTaskEligibility(view, ['northstar.test:operation.absent'], scopedEntity), 'ineligible');
        if (outcome === 'MALFORMED') {
            await strict_1.default.rejects(gateway.previewTaskEligibility(view, [operationId], scopedEntity), request_runtime_view_js_1.RequestRuntimeViewIntegrityError);
        }
        else {
            strict_1.default.equal(await gateway.previewTaskEligibility(view, [operationId], scopedEntity), outcome === 'ALLOW' ? 'eligible' : 'ineligible');
        }
        if (outcome === 'ALLOW') {
            strict_1.default.deepEqual(fixture.policy.authorizationCalls.map((call) => call.permissionId), [
                'northstar.runtime:permission.semantic-operation-boundary',
                'northstar.bootstrap:permission.post',
            ]);
            strict_1.default.deepEqual(fixture.policy.authorizationCalls.at(-1).decisionInput, {
                input: { legalEntityId: scopedEntity },
                kind: 'semanticOperationEligibilityPolicyInput',
                operationId,
                requestId: view.requestId,
                schemaVersion: 'northstar.semantic-operation-policy-input/v1',
            });
            await strict_1.default.rejects(gateway.invoke(view, {
                confirmationGrant: null,
                idempotencyKey: 'aa000000-0000-4000-8000-000000000098',
                input: { expectedRevision: 1, recordId: scopedEntity },
                operationId,
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            }, fixture.operationMediation.issueInvocation(view, 'UI')), semantic_operation_gateway_js_1.SemanticOperationConfirmationRequiredError);
        }
    }
    const payload = capabilityOperationCatalogWith(operationId, 'northstar.test:capability.approval', queryId);
    payload.operations[0].lifecycle = 'retired';
    const retired = createFixture({
        operationPayload: payload,
    });
    const view = await retired.requestEntry.run(authenticationInput, (value) => Promise.resolve(value));
    strict_1.default.equal(await new semantic_operation_gateway_js_1.SemanticOperationGateway(retired.policy).previewTaskEligibility(view, [operationId], null), 'ineligible');
});
(0, node_test_1.default)('policy narrowing may reference only a parameter and type declared by the selected query', async () => {
    const declaredParameterId = 'northstar.bootstrap:parameter.item_list_policy_scope';
    const fixture = createFixture({
        queryPayload: queryCatalogWithParameter(answeringQueryId, declaredParameterId),
    });
    const view = await fixture.requestEntry.run(authenticationInput, (value) => Promise.resolve(value));
    let executed = false;
    const gateway = new semantic_query_gateway_js_1.SemanticQueryGateway(fixture.policy, {
        execute: (request) => {
            executed = true;
            return Promise.resolve(recordEnvelope(request.definition.queryId));
        },
    }, undefined, {
        narrow: () => Promise.resolve(parameterizedPolicyNarrowing('northstar.bootstrap:parameter.caller_invented_scope')),
    });
    const request = Object.freeze({
        ...ladderRequest(answeringQueryId),
        arguments: Object.freeze({ [declaredParameterId]: 'allowed-scope' }),
    });
    await strict_1.default.rejects(gateway.invoke(view, request), (error) => error instanceof semantic_query_gateway_js_1.MalformedQueryPolicyNarrowingError &&
        /undeclared parameter or changes its declared type/u.test(error.message));
    strict_1.default.equal(executed, false);
});
const identity = Object.freeze({
    environmentId,
    principalId,
    tenantId,
});
const queryRequest = Object.freeze({
    arguments: Object.freeze({ includeArchived: false, limit: 5 }),
    queryId,
    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
});
const operationRequest = Object.freeze({
    confirmationGrant: null,
    idempotencyKey: 'ab000000-0000-4000-8000-000000000001',
    input: Object.freeze({ note: 'fixture input' }),
    operationId,
    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
});
(0, node_test_1.default)('query API uses one issued pinned view, consults current policy, and returns exact typed absence', async () => {
    const fixture = createFixture();
    await strict_1.default.rejects(fixture.queryApi.handle(authenticationInput, queryRequest), (error) => {
        strict_1.default.ok(error instanceof semantic_query_gateway_js_1.NoSuchRegisteredQueryError);
        strict_1.default.equal(error.code, 'NO_SUCH_REGISTERED_QUERY');
        strict_1.default.equal(error.queryId, queryId);
        strict_1.default.equal(error.pinnedReleaseId, releaseId);
        strict_1.default.equal(error.pinnedReleaseContentHash, releaseContentHash);
        assertNoUnpinnedEvidence(error);
        return true;
    });
    strict_1.default.equal(fixture.loader.contexts.length, 1);
    strict_1.default.equal(fixture.policy.authorizationCalls.length, 1);
    const issuedContext = fixture.loader.contexts[0];
    strict_1.default.deepEqual(fixture.policy.authorizationCalls[0], {
        decisionInput: {
            arguments: { includeArchived: false, limit: 5 },
            kind: 'semanticQueryPolicyInput',
            queryId,
            requestId: issuedContext.requestId,
            schemaVersion: 'northstar.semantic-query-policy-input/v1',
        },
        entryPolicyVersion: 'fixture-policy/entry-1',
        environmentId,
        permissionId: 'northstar.runtime:permission.semantic-query-boundary',
        pinnedReleaseContentHash: releaseContentHash,
        pinnedReleaseId: releaseId,
        pointerFence: 7,
        pointerId,
        principalId,
        tenantId,
    });
    strict_1.default.equal(Object.isFrozen(fixture.policy.authorizationCalls[0]), true);
    strict_1.default.equal(Object.isFrozen(fixture.policy.authorizationCalls[0].decisionInput), true);
    strict_1.default.equal(Object.isFrozen(fixture.policy.authorizationCalls[0].decisionInput.arguments), true);
});
(0, node_test_1.default)('operation API uses one issued pinned view, consults current policy, and returns exact typed absence', async () => {
    const fixture = createFixture();
    await strict_1.default.rejects(fixture.operationApi.handle(authenticationInput, operationRequest), (error) => {
        strict_1.default.ok(error instanceof semantic_operation_gateway_js_1.NoSuchRegisteredOperationError);
        strict_1.default.equal(error.code, 'NO_SUCH_REGISTERED_OPERATION');
        strict_1.default.equal(error.operationId, operationId);
        strict_1.default.equal(error.pinnedReleaseId, releaseId);
        strict_1.default.equal(error.pinnedReleaseContentHash, releaseContentHash);
        assertNoUnpinnedEvidence(error);
        return true;
    });
    strict_1.default.equal(fixture.loader.contexts.length, 1);
    strict_1.default.equal(fixture.policy.authorizationCalls.length, 1);
    const issuedContext = fixture.loader.contexts[0];
    strict_1.default.deepEqual(fixture.policy.authorizationCalls[0], {
        decisionInput: {
            input: { note: 'fixture input' },
            kind: 'semanticOperationPolicyInput',
            operationId,
            requestId: issuedContext.requestId,
            schemaVersion: 'northstar.semantic-operation-policy-input/v1',
        },
        entryPolicyVersion: 'fixture-policy/entry-1',
        environmentId,
        permissionId: 'northstar.runtime:permission.semantic-operation-boundary',
        pinnedReleaseContentHash: releaseContentHash,
        pinnedReleaseId: releaseId,
        pointerFence: 7,
        pointerId,
        principalId,
        tenantId,
    });
    strict_1.default.equal(Object.isFrozen(fixture.policy.authorizationCalls[0]), true);
    strict_1.default.equal(Object.isFrozen(fixture.policy.authorizationCalls[0].decisionInput), true);
    strict_1.default.equal(Object.isFrozen(fixture.policy.authorizationCalls[0].decisionInput.input), true);
});
(0, node_test_1.default)('O1 capability operations require confirmation and dispatch by one exact ID', async (t) => {
    const capabilityId = 'northstar.inventory:capability.posting';
    const commandOperationId = 'northstar.bootstrap:operation.inventory_transaction_post';
    const getQueryId = 'northstar.bootstrap:query.inventory_transaction_get';
    const fixture = createFixture({
        operationPayload: capabilityOperationCatalogWith(commandOperationId, capabilityId, getQueryId),
        queryPayload: getQueryCatalogWith(getQueryId),
    });
    const view = await fixture.requestEntry.run(authenticationInput, (value) => Promise.resolve(value));
    const input = Object.freeze({
        expectedRevision: 1,
        recordId: 'ab000000-0000-4000-8000-000000000002',
    });
    const request = {
        confirmationGrant: null,
        idempotencyKey: 'ab000000-0000-4000-8000-000000000003',
        input,
        operationId: commandOperationId,
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    };
    let executions = 0;
    let preparations = 0;
    const gateway = new semantic_operation_gateway_js_1.SemanticOperationGateway(fixture.policy, undefined, fixture.operationMediation, undefined, [
        {
            capabilityId,
            prepareAuthorization(execution) {
                preparations += 1;
                return Promise.resolve({
                    decisionInput: execution.input,
                    legalEntityReadScopeIds: [],
                    readBackArguments: execution.input,
                });
            },
            async execute(execution) {
                executions += 1;
                strict_1.default.equal(execution.definition.effect.capability.targetId, capabilityId);
                return {
                    kind: 'semanticOperationResult',
                    operationId: commandOperationId,
                    outcome: 'succeeded',
                    readBack: null,
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_RESULT_VERSION,
                    trust: null,
                    unsupportedReason: null,
                };
            },
        },
    ]);
    await strict_1.default.rejects(gateway.invoke(view, request, fixture.operationMediation.issueInvocation(view, 'UI')), (error) => {
        strict_1.default.ok(error instanceof semantic_operation_gateway_js_1.SemanticOperationConfirmationRequiredError);
        strict_1.default.equal(error.code, 'SEMANTIC_OPERATION_CONFIRMATION_REQUIRED');
        return true;
    });
    strict_1.default.equal(executions, 0);
    const confirmed = {
        ...request,
        confirmationGrant: fixture.operationMediation.issueConfirmationGrant(view, commandOperationId, input),
    };
    await strict_1.default.rejects(gateway.invoke(view, confirmed, fixture.operationMediation.issueInvocation(view, 'IMPORT')), { code: 'import.targetUnavailable' });
    strict_1.default.equal(preparations, 0, 'an independent executor prepared an import child');
    strict_1.default.equal(executions, 0);
    const result = await gateway.invoke(view, confirmed, fixture.operationMediation.issueInvocation(view, 'UI'));
    strict_1.default.equal(result.outcome, 'succeeded');
    strict_1.default.equal(executions, 1);
    const absent = new semantic_operation_gateway_js_1.SemanticOperationGateway(fixture.policy, undefined, fixture.operationMediation);
    await strict_1.default.rejects(absent.invoke(view, confirmed, fixture.operationMediation.issueInvocation(view, 'UI')), (error) => {
        strict_1.default.ok(error instanceof semantic_operation_gateway_js_1.NoSuchRegisteredCapabilityError);
        strict_1.default.equal(error.code, 'NO_SUCH_REGISTERED_CAPABILITY');
        strict_1.default.equal(error.capabilityId, capabilityId);
        return true;
    });
    let wrongExecutions = 0;
    const wrongRegistration = new semantic_operation_gateway_js_1.SemanticOperationGateway(fixture.policy, undefined, fixture.operationMediation, undefined, [
        {
            capabilityId: 'northstar.inventory:capability.not_posting',
            prepareAuthorization() {
                return Promise.reject(new Error('wrong executor reached'));
            },
            execute() {
                wrongExecutions += 1;
                return Promise.reject(new Error('wrong executor reached'));
            },
        },
    ]);
    await strict_1.default.rejects(wrongRegistration.invoke(view, confirmed, fixture.operationMediation.issueInvocation(view, 'UI')), semantic_operation_gateway_js_1.NoSuchRegisteredCapabilityError);
    strict_1.default.equal(wrongExecutions, 0);
    const authorize = fixture.policy.authorize.bind(fixture.policy);
    t.mock.method(fixture.policy, 'authorize', async (request) => {
        const decision = await authorize(request);
        return request.permissionId === 'northstar.bootstrap:permission.read'
            ? { ...decision, decision: 'DENY' }
            : decision;
    });
    await strict_1.default.rejects(gateway.invoke(view, confirmed, fixture.operationMediation.issueInvocation(view, 'UI')), semantic_operation_gateway_js_1.SemanticOperationPolicyDeniedError);
    strict_1.default.equal(executions, 1);
});
(0, node_test_1.default)('O1 admission does not make an entity-less O0 record effect valid', async () => {
    const malformed = structuredClone(operationCatalogWith(operationId));
    delete malformed.operations[0].effect.entity;
    const fixture = createFixture({
        operationPayload: malformed,
        queryPayload: queryCatalogWith(queryId),
    });
    const view = await fixture.requestEntry.run(authenticationInput, (value) => Promise.resolve(value));
    await strict_1.default.rejects(new semantic_operation_gateway_js_1.SemanticOperationGateway(fixture.policy, undefined, fixture.operationMediation).invoke(view, operationRequest, fixture.operationMediation.issueInvocation(view, 'API')), (error) => {
        strict_1.default.ok(error instanceof semantic_operation_gateway_js_1.MalformedPinnedOperationCatalogError);
        strict_1.default.equal(error.code, 'MALFORMED_PINNED_OPERATION_CATALOG');
        return true;
    });
});
(0, node_test_1.default)('closed API envelopes reject catalog and physical bypass fields while ambient data is inert', async () => {
    const queryFixture = createFixture();
    await strict_1.default.rejects(queryFixture.queryApi.handle(authenticationInput, {
        ...queryRequest,
        catalog: emptyQueryCatalog(),
    }), semantic_query_gateway_js_1.MalformedSemanticQueryRequestError);
    strict_1.default.equal(queryFixture.policy.authorizationCalls.length, 0);
    const operationFixture = createFixture();
    await strict_1.default.rejects(operationFixture.operationApi.handle(authenticationInput, {
        ...operationRequest,
        physicalHandler: 'plain-accidental-bypass',
    }), semantic_operation_gateway_js_1.MalformedSemanticOperationRequestError);
    strict_1.default.equal(operationFixture.policy.authorizationCalls.length, 0);
    const ambientKey = '__northstarG1P6QueryCatalog';
    Reflect.set(globalThis, ambientKey, {
        queries: [{ queryId }],
    });
    try {
        const ambientFixture = createFixture();
        await strict_1.default.rejects(ambientFixture.queryApi.handle(authenticationInput, queryRequest), semantic_query_gateway_js_1.NoSuchRegisteredQueryError);
        strict_1.default.equal(ambientFixture.policy.authorizationCalls.length, 1);
    }
    finally {
        Reflect.deleteProperty(globalThis, ambientKey);
    }
});
(0, node_test_1.default)('a separately issued synthetic catalog cannot replace the view being handled', async () => {
    const emptyFixture = createFixture();
    const emptyView = await emptyFixture.requestEntry.run(authenticationInput, (view) => view);
    const syntheticFixture = createFixture({
        operationPayload: operationCatalogWith(operationId),
        queryPayload: queryCatalogWith(queryId),
        releaseId: 'b3000000-0000-4000-8000-000000000001',
    });
    const syntheticView = await syntheticFixture.requestEntry.run(authenticationInput, (view) => view);
    strict_1.default.notEqual(syntheticView.release.releaseId, emptyView.release.releaseId);
    strict_1.default.notDeepEqual(syntheticView.projections.query.payload, emptyView.projections.query.payload);
    strict_1.default.notDeepEqual(syntheticView.projections.operation.payload, emptyView.projections.operation.payload);
    const queryGateway = new semantic_query_gateway_js_1.SemanticQueryGateway(emptyFixture.policy);
    await strict_1.default.rejects(queryGateway.invoke(emptyView, queryRequest), (error) => {
        strict_1.default.ok(error instanceof semantic_query_gateway_js_1.NoSuchRegisteredQueryError);
        strict_1.default.equal(error.pinnedReleaseId, releaseId);
        return true;
    });
    const operationGateway = new semantic_operation_gateway_js_1.SemanticOperationGateway(emptyFixture.policy, undefined, emptyFixture.operationMediation);
    await strict_1.default.rejects(operationGateway.invoke(emptyView, operationRequest, emptyFixture.operationMediation.issueInvocation(emptyView, 'API')), (error) => {
        strict_1.default.ok(error instanceof semantic_operation_gateway_js_1.NoSuchRegisteredOperationError);
        strict_1.default.equal(error.pinnedReleaseId, releaseId);
        return true;
    });
    strict_1.default.equal(emptyFixture.policy.authorizationCalls.length, 2);
    strict_1.default.equal(syntheticFixture.policy.authorizationCalls.length, 0);
});
(0, node_test_1.default)('current policy denial and malformed decisions fail closed for both gateways', async (t) => {
    await t.test('query DENY', async () => {
        const fixture = createFixture({ policyOutcome: 'DENY' });
        await strict_1.default.rejects(fixture.queryApi.handle(authenticationInput, queryRequest), (error) => {
            strict_1.default.ok(error instanceof semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
            strict_1.default.equal(error.code, 'SEMANTIC_QUERY_POLICY_DENIED');
            strict_1.default.equal(error.queryId, queryId);
            return true;
        });
        strict_1.default.equal(fixture.policy.authorizationCalls.length, 1);
    });
    await t.test('operation DENY', async () => {
        const fixture = createFixture({ policyOutcome: 'DENY' });
        await strict_1.default.rejects(fixture.operationApi.handle(authenticationInput, operationRequest), (error) => {
            strict_1.default.ok(error instanceof semantic_operation_gateway_js_1.SemanticOperationPolicyDeniedError);
            strict_1.default.equal(error.code, 'SEMANTIC_OPERATION_POLICY_DENIED');
            strict_1.default.equal(error.operationId, operationId);
            return true;
        });
        strict_1.default.equal(fixture.policy.authorizationCalls.length, 1);
    });
    await t.test('query malformed decision', async () => {
        const fixture = createFixture({ policyOutcome: 'MALFORMED' });
        await strict_1.default.rejects(fixture.queryApi.handle(authenticationInput, queryRequest), request_runtime_view_js_1.RequestRuntimeViewIntegrityError);
        strict_1.default.equal(fixture.policy.authorizationCalls.length, 1);
    });
    await t.test('operation malformed decision', async () => {
        const fixture = createFixture({ policyOutcome: 'MALFORMED' });
        await strict_1.default.rejects(fixture.operationApi.handle(authenticationInput, operationRequest), request_runtime_view_js_1.RequestRuntimeViewIntegrityError);
        strict_1.default.equal(fixture.policy.authorizationCalls.length, 1);
    });
});
(0, node_test_1.default)('wrong catalog kind, schema, and shape fail closed after a live policy call', async (t) => {
    const malformedQueryPayloads = [
        {
            ...emptyQueryCatalog(),
            kind: 'notAQueryCatalogPayload',
        },
        {
            ...emptyQueryCatalog(),
            schemaVersion: 'northstar.query-catalog-payload/unsupported',
        },
        {
            kind: 'queryCatalogPayload',
            queries: {},
            schemaVersion: 'northstar.query-catalog-payload/v0-provisional',
        },
    ];
    for (const [index, payload] of malformedQueryPayloads.entries()) {
        await t.test(`query malformed catalog ${index + 1}`, async () => {
            const fixture = createFixture({ queryPayload: payload });
            await strict_1.default.rejects(fixture.queryApi.handle(authenticationInput, queryRequest), semantic_query_gateway_js_1.MalformedPinnedQueryCatalogError);
            strict_1.default.equal(fixture.policy.authorizationCalls.length, 1);
        });
    }
    const malformedOperationPayloads = [
        {
            ...emptyOperationCatalog(),
            kind: 'notAnOperationCatalogPayload',
        },
        {
            ...emptyOperationCatalog(),
            schemaVersion: 'northstar.operation-catalog-payload/unsupported',
        },
        {
            kind: 'operationCatalogPayload',
            operations: {},
            schemaVersion: 'northstar.operation-catalog-payload/v0-provisional',
        },
    ];
    for (const [index, payload] of malformedOperationPayloads.entries()) {
        await t.test(`operation malformed catalog ${index + 1}`, async () => {
            const fixture = createFixture({ operationPayload: payload });
            await strict_1.default.rejects(fixture.operationApi.handle(authenticationInput, operationRequest), semantic_operation_gateway_js_1.MalformedPinnedOperationCatalogError);
            strict_1.default.equal(fixture.policy.authorizationCalls.length, 1);
        });
    }
});
/**
 * A canonical reference is more than a `targetId`. Three arms of the catalog
 * parser each grew their own shallow copy, and all of them admitted a reference
 * declaring the WRONG CONSTRUCT, or a version the language never had, or a
 * version admitted but disagreeing with its own effect. Nothing downstream
 * noticed, because the interpreter resolves from `targetId` and never consults
 * the other two fields.
 *
 * **Every one of the four reference positions is forged here**, not one. A
 * control installed at a single call site cannot distinguish "all arms route
 * through the shared parser" from "the arm I happened to pick does" — restoring
 * a shallow check in either of the other two would leave it green.
 *
 * **And each specimen carries exactly one defect.** Its unrelated properties are
 * valid for its own enclosing effect, including the version on the wrong-kind
 * case. A specimen wrong in two ways cannot attribute the refusal to either, and
 * no amount of reading the failure text recovers that.
 */
const forgedReferencePositions = [
    {
        arm: 'record effect entity',
        expectedKind: 'entityReference',
        install: (catalog, reference) => {
            catalog.operations[0].effect.entity = reference;
        },
        payload: () => structuredClone(operationCatalogWith(operationId)),
        read: (catalog) => catalog.operations[0].effect.entity,
        request: () => operationRequest,
        version: 'v0-experimental',
    },
    {
        arm: 'capability effect capability',
        expectedKind: 'capabilityReference',
        install: (catalog, reference) => {
            catalog.operations[0].effect.capability = reference;
        },
        payload: () => structuredClone(capabilityOperationCatalogWith(operationId, 'northstar.inventory:capability.posting', queryId)),
        read: (catalog) => catalog.operations[0].effect.capability,
        request: () => operationRequest,
        version: 'v4',
    },
    {
        arm: 'transition effect entity',
        expectedKind: 'entityReference',
        install: (catalog, reference) => {
            catalog.operations[0].effect.entity = reference;
        },
        payload: () => structuredClone(transitionOperationCatalogWith(operationId)),
        read: (catalog) => catalog.operations[0].effect.entity,
        request: () => operationRequest,
        version: 'v5',
    },
    {
        arm: 'transition effect transition',
        expectedKind: 'transitionReference',
        install: (catalog, reference) => {
            catalog.operations[0].effect.transition = reference;
        },
        payload: () => structuredClone(transitionOperationCatalogWith(operationId)),
        read: (catalog) => catalog.operations[0].effect.transition,
        request: () => operationRequest,
        version: 'v5',
    },
];
/**
 * Version MEMBERSHIP, isolated — and deliberately NOT a per-position table.
 *
 * The obvious specimen, a reference at an invented version, is refused by the
 * equality check too: an invented version cannot equal a real effect's. So
 * isolating membership means moving the EFFECT's version and its references
 * together, and that mutation is the same catalog whichever reference you name.
 * A four-row table over it would have been four labels over three specimens,
 * with both transition rows building an identical payload — a control that
 * cannot tell one transition call site from the other.
 *
 * **Per-call-site routing is proven by `kind` and equality**, which install at
 * four genuinely distinct positions and so already establish that all four
 * sites reach the shared parser. This check does not need its own table once
 * that is established, and one honest mutation is worth more than a column
 * whose fourth entry is a duplicate.
 */
(0, node_test_1.default)('an effect at a version the language never had is refused', async () => {
    const catalog = structuredClone(transitionOperationCatalogWith(operationId));
    const effect = catalog.operations[0].effect;
    effect.schemaVersion = 'invented-version';
    for (const key of ['entity', 'transition']) {
        effect[key].schemaVersion = 'invented-version';
    }
    const fixture = createFixture({
        operationPayload: catalog,
    });
    await strict_1.default.rejects(fixture.operationApi.handle(authenticationInput, operationRequest), semantic_operation_gateway_js_1.MalformedPinnedOperationCatalogError);
    strict_1.default.equal(fixture.policy.authorizationCalls.length, 1);
});
/**
 * The admission twin for the forgery table below, and the reason it exists is
 * the table's own history: a control whose specimen is refused for an unrelated
 * reason proves nothing, and reading the failure text cannot recover the
 * attribution. If an UNFORGED catalog at some position is already rejected as
 * malformed, then all three forgeries at that position are decoration.
 */
(0, node_test_1.default)('every forgery position starts from a catalog the parser admits', async (t) => {
    for (const position of forgedReferencePositions) {
        await t.test(position.arm, async () => {
            const fixture = createFixture({
                operationPayload: position.payload(),
            });
            const failure = await fixture.operationApi
                .handle(authenticationInput, position.request())
                .then(() => null, (error) => error);
            strict_1.default.equal(failure instanceof semantic_operation_gateway_js_1.MalformedPinnedOperationCatalogError, false, `unforged catalog for ${position.arm} must parse: ${String(failure)}`);
        });
    }
});
(0, node_test_1.default)('a forged canonical reference never reaches the executor, at every position', async (t) => {
    for (const position of forgedReferencePositions) {
        // Each specimen is the position's OWN valid reference with exactly one
        // property replaced. Hardcoding an address instead changed two things at
        // once for the capability and transition positions, and since everything
        // downstream resolves from `targetId`, a red could then be sustained by the
        // wrong address after the nominated check was deleted. The admission twin
        // cannot catch that -- it inspects the payload before the forgery is
        // installed, so it never sees the substituted address.
        const valid = position.read(position.payload());
        for (const [label, forged] of [
            // Only `kind` differs. Its version is this effect's own and its target is
            // this position's own.
            [
                'kind names a different construct',
                { ...valid, kind: 'queryReference' },
            ],
            // Only the version differs, and by never having existed.
            [
                'version was never in the language',
                { ...valid, schemaVersion: 'invented-version' },
            ],
            // Only the version differs, and by disagreeing with its effect while
            // being a real language version -- the case membership alone misses.
            [
                'version is admitted but disagrees with its effect',
                {
                    ...valid,
                    schemaVersion: position.version === 'v0-experimental' ? 'v4' : 'v0-experimental',
                },
            ],
        ]) {
            await t.test(`${position.arm}: ${label}`, async () => {
                const catalog = position.payload();
                position.install(catalog, forged);
                const fixture = createFixture({
                    operationPayload: catalog,
                });
                await strict_1.default.rejects(fixture.operationApi.handle(authenticationInput, position.request()), semantic_operation_gateway_js_1.MalformedPinnedOperationCatalogError);
                // The executor is never constructed for a malformed catalog, so a
                // refusal later than this would surface as an execution.
                strict_1.default.equal(fixture.policy.authorizationCalls.length, 1);
            });
        }
    }
});
(0, node_test_1.default)('unissued views fail before catalog access at each direct gateway boundary', async () => {
    let queryCatalogAccesses = 0;
    const forgedQueryView = Object.create(null);
    Object.defineProperty(forgedQueryView, 'projections', {
        get: () => {
            queryCatalogAccesses += 1;
            return Object.create(null);
        },
    });
    const queryGateway = new semantic_query_gateway_js_1.SemanticQueryGateway(new RecordingPolicyGateway('ALLOW'));
    await strict_1.default.rejects(Reflect.apply(queryGateway.invoke, queryGateway, [
        forgedQueryView,
        queryRequest,
    ]), TypeError);
    strict_1.default.equal(queryCatalogAccesses, 0);
    let operationCatalogAccesses = 0;
    const forgedOperationView = Object.create(null);
    Object.defineProperty(forgedOperationView, 'projections', {
        get: () => {
            operationCatalogAccesses += 1;
            return Object.create(null);
        },
    });
    const operationGateway = new semantic_operation_gateway_js_1.SemanticOperationGateway(new RecordingPolicyGateway('ALLOW'));
    await strict_1.default.rejects(Reflect.apply(operationGateway.invoke, operationGateway, [
        forgedOperationView,
        operationRequest,
        { channel: 'API' },
    ]), TypeError);
    strict_1.default.equal(operationCatalogAccesses, 0);
});
(0, node_test_1.default)('owned gateway sources expose one authority each, closed request keys, and no prohibited capability seam', () => {
    const querySource = (0, node_fs_1.readFileSync)('packages/runtime/src/semantic-query-gateway.ts', 'utf8');
    const operationSource = (0, node_fs_1.readFileSync)('packages/runtime/src/semantic-operation-gateway.ts', 'utf8');
    const adapterSource = (0, node_fs_1.readFileSync)('packages/runtime/src/semantic-gateway-api-adapters.ts', 'utf8');
    const ownedSources = [querySource, operationSource, adapterSource].join('\n');
    strict_1.default.equal([...ownedSources.matchAll(/class SemanticQueryGateway\b/g)].length, 1);
    strict_1.default.equal([...ownedSources.matchAll(/class SemanticOperationGateway\b/g)].length, 1);
    strict_1.default.deepEqual(publicReadonlyKeys(querySource, 'SemanticQueryRequestEnvelope'), ['arguments', 'queryId', 'schemaVersion']);
    strict_1.default.deepEqual(publicReadonlyKeys(operationSource, 'SemanticOperationRequestEnvelope'), [
        'confirmationGrant',
        'idempotencyKey',
        'input',
        'operationId',
        'schemaVersion',
    ]);
    strict_1.default.equal(semantic_query_gateway_js_1.SemanticQueryGateway.length, 1);
    strict_1.default.equal(semantic_operation_gateway_js_1.SemanticOperationGateway.length, 1);
    strict_1.default.equal(semantic_gateway_api_adapters_js_1.AuthenticatedSemanticQueryApiAdapter.length, 2);
    strict_1.default.equal(semantic_gateway_api_adapters_js_1.AuthenticatedSemanticOperationApiAdapter.length, 3);
    strict_1.default.doesNotMatch(ownedSources, /\b(?:db|database|sql|table|storage|source|filesystem|shell|http|compiler|handler|route|transaction|patch|purge|activation|dispatcher|dispatch)\b/i);
    strict_1.default.doesNotMatch(ownedSources, /\b(?:globalThis|AsyncLocalStorage|defaultTenant|defaultRelease|process)\b/);
    strict_1.default.deepEqual([...ownedSources.matchAll(/\berp_[a-z0-9_]+\b/g)], []);
});
/**
 * ADR-0032 §2 admits a loading treatment only where a *measured* operation
 * exceeds the Doherty threshold, and `ux-strategy-proposal.md` §18 risk 4 says
 * the ladder is meaningless unless something measures. These gates read the
 * recorded counter rather than the observer they injected, because the ingress
 * swallows observer faults by design: silence there is indistinguishable from
 * an observer that never ran.
 */
(0, node_test_1.default)('every read-ingress call is graded into one band, answered and refused alike', async () => {
    const fixture = createFixture({
        queryPayload: queryCatalogWith(answeringQueryId),
    });
    const view = await fixture.requestEntry.run(authenticationInput, (value) => Promise.resolve(value));
    const metrics = new index_js_2.ObservabilityMetrics();
    const observations = [];
    // A controlled clock, per AGENTS.md §6: paired start/end reads, never a sleep.
    const clock = scriptedClock([0, 45, 100, 1_400, 2_000, 2_500, 3_000, 3_010]);
    const gateway = new semantic_query_gateway_js_1.SemanticQueryGateway(fixture.policy, stubQueryExecutor(), undefined, undefined, {
        monotonicMilliseconds: clock.read,
        observe: (observation) => {
            observations.push(observation);
            metrics.recordRegisteredQueryLatency(observation.outcome, observation.durationMilliseconds);
        },
    });
    const answered = await gateway.invoke(view, ladderRequest(answeringQueryId));
    strict_1.default.equal(answered.outcome, 'exact');
    await gateway.invoke(view, ladderRequest(answeringQueryId));
    await strict_1.default.rejects(gateway.invoke(view, ladderRequest('northstar.bootstrap:query.absent')), semantic_query_gateway_js_1.NoSuchRegisteredQueryError);
    await strict_1.default.rejects(gateway.invoke(view, { queryId: answeringQueryId }), semantic_query_gateway_js_1.MalformedSemanticQueryRequestError);
    strict_1.default.equal(clock.remaining(), 0, 'the ingress read the clock exactly twice per call');
    strict_1.default.deepEqual(observations.map((observation) => [
        observation.outcome,
        observation.queryId,
    ]), [
        ['answered', answeringQueryId],
        ['answered', answeringQueryId],
        ['refused', 'northstar.bootstrap:query.absent'],
        // The envelope was refused before it named a query, so nothing is named.
        ['refused', null],
    ]);
    const snapshot = metrics.snapshot();
    strict_1.default.deepEqual(snapshot.queryLatency, [
        ['answered|under_100ms', 1],
        ['answered|1s_3s', 1],
        ['refused|under_100ms', 1],
        ['refused|400ms_1s', 1],
    ]);
    strict_1.default.deepEqual(snapshot.queryLatencyRejections, []);
    strict_1.default.equal(snapshot.queryLatency.reduce((total, [, count]) => total + count, 0), 4, 'the graded total equals the invocation count: no ingress path escapes measurement');
});
(0, node_test_1.default)('ladder evidence does not grow with the query catalog', async () => {
    const fixture = createFixture();
    const view = await fixture.requestEntry.run(authenticationInput, (value) => Promise.resolve(value));
    const metrics = new index_js_2.ObservabilityMetrics();
    let reads = 0;
    const gateway = new semantic_query_gateway_js_1.SemanticQueryGateway(fixture.policy, stubQueryExecutor(), undefined, undefined, {
        monotonicMilliseconds: () => (reads++ % 2 === 0 ? 0 : 250),
        observe: (observation) => {
            metrics.recordRegisteredQueryLatency(observation.outcome, observation.durationMilliseconds);
        },
    });
    for (let ordinal = 0; ordinal < 200; ordinal += 1) {
        await strict_1.default.rejects(gateway.invoke(view, ladderRequest(`northstar.bootstrap:query.absent_${String(ordinal)}`)), semantic_query_gateway_js_1.NoSuchRegisteredQueryError);
    }
    const rendered = metrics.renderPrometheus();
    const series = rendered
        .split('\n')
        .filter((line) => line.startsWith('north_star_registered_query_latency_band_total{'));
    strict_1.default.deepEqual(series, [
        'north_star_registered_query_latency_band_total{band="100ms_400ms",outcome="refused"} 200',
    ]);
    strict_1.default.equal(rendered.includes('northstar.bootstrap:query.'), false, 'no query id reaches the exported evidence, so cardinality cannot follow the catalog');
});
(0, node_test_1.default)('a backward or unusable clock reaches the evidence as a named rejection, and the read still answers', async () => {
    const fixture = createFixture({
        queryPayload: queryCatalogWith(answeringQueryId),
    });
    const view = await fixture.requestEntry.run(authenticationInput, (value) => Promise.resolve(value));
    const metrics = new index_js_2.ObservabilityMetrics();
    // 500 -> 480 is the ~2s WSL2 wall-clock step AGENTS.md §6 records, in
    // miniature. A clamp would file it as an instantaneous response.
    const backward = scriptedClock([500, 480]);
    const backwardGateway = new semantic_query_gateway_js_1.SemanticQueryGateway(fixture.policy, stubQueryExecutor(), undefined, undefined, {
        monotonicMilliseconds: backward.read,
        observe: (observation) => {
            metrics.recordRegisteredQueryLatency(observation.outcome, observation.durationMilliseconds);
        },
    });
    const steppedBack = await backwardGateway.invoke(view, ladderRequest(answeringQueryId));
    strict_1.default.equal(steppedBack.outcome, 'exact', 'a bad clock never fails the read');
    const brokenGateway = new semantic_query_gateway_js_1.SemanticQueryGateway(fixture.policy, stubQueryExecutor(), undefined, undefined, {
        monotonicMilliseconds: () => {
            throw new Error('monotonic source unavailable');
        },
        observe: (observation) => {
            metrics.recordRegisteredQueryLatency(observation.outcome, observation.durationMilliseconds);
        },
    });
    const unclocked = await brokenGateway.invoke(view, ladderRequest(answeringQueryId));
    strict_1.default.equal(unclocked.outcome, 'exact');
    const snapshot = metrics.snapshot();
    strict_1.default.deepEqual(snapshot.queryLatency, [], 'neither unusable sample was graded as a band');
    strict_1.default.deepEqual(snapshot.queryLatencyRejections, [
        ['negative', 1],
        ['not_finite', 1],
    ]);
});
(0, node_test_1.default)('a throwing observer degrades the evidence and never the read', async () => {
    const fixture = createFixture({
        queryPayload: queryCatalogWith(answeringQueryId),
    });
    const view = await fixture.requestEntry.run(authenticationInput, (value) => Promise.resolve(value));
    let observations = 0;
    const gateway = new semantic_query_gateway_js_1.SemanticQueryGateway(fixture.policy, stubQueryExecutor(), undefined, undefined, {
        monotonicMilliseconds: scriptedClock([0, 10, 20, 30]).read,
        observe: () => {
            observations += 1;
            throw new Error('metrics sink unavailable');
        },
    });
    const answered = await gateway.invoke(view, ladderRequest(answeringQueryId));
    strict_1.default.equal(answered.outcome, 'exact');
    await strict_1.default.rejects(gateway.invoke(view, ladderRequest('northstar.bootstrap:query.absent')), semantic_query_gateway_js_1.NoSuchRegisteredQueryError);
    strict_1.default.equal(observations, 2, 'both paths still attempted an observation');
});
/**
 * Round 1 recorded `answered` before the public method checked the envelope
 * shape, so a call that threw `MalformedPinnedQueryCatalogError` was graded as
 * a successful answer — the outcome axis meant "the ingress returned to the
 * public method", not "the caller was answered". Both directions, because the
 * record path was the only one round 1 exercised at all.
 */
(0, node_test_1.default)('an executor answering with the wrong envelope kind is graded refused, both directions', async () => {
    const recordFixture = createFixture({
        queryPayload: queryCatalogWith(answeringQueryId),
    });
    const recordView = await recordFixture.requestEntry.run(authenticationInput, (value) => Promise.resolve(value));
    const recordMetrics = new index_js_2.ObservabilityMetrics();
    const recordGateway = new semantic_query_gateway_js_1.SemanticQueryGateway(recordFixture.policy, 
    // Lies about its envelope kind, which the executor contract cannot express.
    {
        execute: () => Promise.resolve(aggregateEnvelope(answeringQueryId)),
    }, undefined, undefined, ladderInstrumentation(recordMetrics, scriptedClock([0, 250]).read));
    await strict_1.default.rejects(recordGateway.invoke(recordView, ladderRequest(answeringQueryId)), (error) => {
        strict_1.default.ok(error instanceof semantic_query_gateway_js_1.MalformedPinnedQueryCatalogError);
        strict_1.default.equal(error.code, 'MALFORMED_PINNED_QUERY_CATALOG');
        // The message, not just the type: a malformed catalog raises the same
        // error class, so type alone would let a broken fixture pass this.
        strict_1.default.equal(error.message, 'record query returned an aggregate result');
        return true;
    });
    strict_1.default.deepEqual(recordMetrics.snapshot().queryLatency, [['refused|100ms_400ms', 1]], 'a record query handed an aggregate envelope is refused, not answered');
    const aggregateFixture = createFixture({
        queryPayload: aggregateQueryCatalogWith(aggregateQueryId),
    });
    const aggregateView = await aggregateFixture.requestEntry.run(authenticationInput, (value) => Promise.resolve(value));
    const aggregateMetrics = new index_js_2.ObservabilityMetrics();
    const aggregateGateway = new semantic_query_gateway_js_1.SemanticQueryGateway(aggregateFixture.policy, {
        execute: () => Promise.reject(new Error('record path must not be used')),
        executeAggregate: () => Promise.resolve(recordEnvelope(aggregateQueryId)),
    }, undefined, undefined, ladderInstrumentation(aggregateMetrics, scriptedClock([0, 1_500]).read));
    await strict_1.default.rejects(aggregateGateway.invokeAggregate(aggregateView, ladderRequest(aggregateQueryId)), (error) => {
        strict_1.default.ok(error instanceof semantic_query_gateway_js_1.MalformedPinnedQueryCatalogError);
        strict_1.default.equal(error.message, 'aggregate query returned a record result');
        return true;
    });
    strict_1.default.deepEqual(aggregateMetrics.snapshot().queryLatency, [['refused|1s_3s', 1]], 'an aggregate query handed a record envelope is refused, not answered');
});
/**
 * Round 1 had no `invokeAggregate` witness at all — every fixture call and the
 * composed-path control used `invoke`. This is the answered half of that hole;
 * the refused half is above. Neither runs against a real database (see the
 * unproven list in runtime-slos.md).
 */
(0, node_test_1.default)('an aggregate invocation is graded on the same ladder as a record read', async () => {
    const fixture = createFixture({
        queryPayload: aggregateQueryCatalogWith(aggregateQueryId),
    });
    const view = await fixture.requestEntry.run(authenticationInput, (value) => Promise.resolve(value));
    const metrics = new index_js_2.ObservabilityMetrics();
    const clock = scriptedClock([0, 42]);
    const gateway = new semantic_query_gateway_js_1.SemanticQueryGateway(fixture.policy, {
        execute: () => Promise.reject(new Error('record path must not be used')),
        executeAggregate: (request) => Promise.resolve(aggregateEnvelope(request.definition.queryId)),
    }, undefined, undefined, ladderInstrumentation(metrics, clock.read));
    const result = await gateway.invokeAggregate(view, ladderRequest(aggregateQueryId));
    strict_1.default.equal(result.kind, 'semanticAggregateResult');
    strict_1.default.equal(clock.remaining(), 0);
    strict_1.default.deepEqual(metrics.snapshot().queryLatency, [
        ['answered|under_100ms', 1],
    ]);
});
/**
 * Fix 2, half one: the object the composition actually installs, driven across
 * ADR-0032's 400 ms boundary. It proves the composed wiring carries a duration
 * into a band rather than merely producing some band — round 1's composed
 * control could not tell those apart. It says nothing about whether the real
 * clock moves; that is the liveness gate in the observability suite.
 */
(0, node_test_1.default)('the composed instrumentation carries a duration across a real ladder boundary', async () => {
    const fixture = createFixture({
        queryPayload: queryCatalogWith(answeringQueryId),
    });
    const view = await fixture.requestEntry.run(authenticationInput, (value) => Promise.resolve(value));
    const metrics = new index_js_2.ObservabilityMetrics();
    // 399.5 ms then 400.5 ms: one step either side of Doherty, so a wiring that
    // dropped the duration would put both in the same band.
    const clock = scriptedClock([0, 399.5, 1_000, 1_400.5]);
    const gateway = new semantic_query_gateway_js_1.SemanticQueryGateway(fixture.policy, stubQueryExecutor(), undefined, undefined, (0, composed_application_runtime_js_1.composedRegisteredQueryLatencyInstrumentation)(metrics, clock.read));
    await gateway.invoke(view, ladderRequest(answeringQueryId));
    await gateway.invoke(view, ladderRequest(answeringQueryId));
    strict_1.default.equal(clock.remaining(), 0);
    strict_1.default.deepEqual(metrics.snapshot().queryLatency, [
        ['answered|100ms_400ms', 1],
        ['answered|400ms_1s', 1],
    ], 'the composed observer grades each call by its own measured duration');
});
/**
 * The production default branch, which every other control bypasses. Liveness
 * calls the exported source directly; both boundary controls pass a clock. So
 * `clock ?? monotonicMilliseconds` resolving to a dead fallback survives all of
 * them, and extracting the factory is what introduced that branch.
 *
 * **No band assertion could ever catch it**: a 0 ms sample and a 99 ms sample
 * are both `under_100ms`, and the composed PostgreSQL control asks only for
 * valid bands and no rejections, which twenty zero-duration readings satisfy
 * exactly. This observes the duration instead.
 *
 * It injects no clock, deliberately — that is the branch under test — so every
 * assertion here is threshold-free: strict positivity, an empty rejection set,
 * and one answered sample in whichever band the real clock produced. The
 * interval is burned rather than slept through.
 */
(0, node_test_1.default)('the composed factory default times a call from the live monotonic source', async () => {
    const fixture = createFixture({
        queryPayload: queryCatalogWith(answeringQueryId),
    });
    const view = await fixture.requestEntry.run(authenticationInput, (value) => Promise.resolve(value));
    const metrics = new index_js_2.ObservabilityMetrics();
    // No clock argument: this is exactly what the composition constructs.
    const instrumentation = (0, composed_application_runtime_js_1.composedRegisteredQueryLatencyInstrumentation)(metrics);
    const observations = [];
    const gateway = new semantic_query_gateway_js_1.SemanticQueryGateway(fixture.policy, busyQueryExecutor(), undefined, undefined, Object.freeze({
        // The factory's own resolved clock, unwrapped. Only `observe` is wrapped,
        // and only so the duration that clock produced can be read back.
        monotonicMilliseconds: instrumentation.monotonicMilliseconds,
        observe: (observation) => {
            observations.push(observation);
            instrumentation.observe(observation);
        },
    }));
    await gateway.invoke(view, ladderRequest(answeringQueryId));
    strict_1.default.equal(observations.length, 1);
    const observed = observations[0];
    strict_1.default.ok(observed.durationMilliseconds > 0, `the composed default clock produced ${String(observed.durationMilliseconds)} ms across a busy interval`);
    const snapshot = metrics.snapshot();
    strict_1.default.deepEqual(snapshot.queryLatencyRejections, [], 'a live default source yields a usable sample, not a refused one');
    // One answered sample, in whichever band the real clock produced. Naming the
    // band would assert a bound this test has no business asserting: ADR-0032 §1
    // makes 100-400 ms the *target* for a registered query, so a correct 120 ms
    // observation is inside the ratified budget, and a scheduler or GC pause on a
    // loaded host would red a correct invocation. Band boundaries are proved by
    // the controlled-clock tests above, where they are deterministic.
    strict_1.default.equal(snapshot.queryLatency.length, 1);
    strict_1.default.equal(snapshot.queryLatency[0][1], 1);
    strict_1.default.match(snapshot.queryLatency[0][0], /^answered\|/u);
});
const answeringQueryId = 'northstar.bootstrap:query.item_list';
const aggregateQueryId = 'northstar.bootstrap:query.item_amount_sum';
const aggregateNodeVersion = 'v4';
const aggregateMeasureFieldType = Object.freeze({
    kind: 'exactDecimalFieldType',
    precision: 38,
    representation: 'canonicalString',
    scale: 2,
    schemaVersion: aggregateNodeVersion,
});
function ladderInstrumentation(metrics, clock) {
    return {
        monotonicMilliseconds: clock,
        observe: (observation) => {
            metrics.recordRegisteredQueryLatency(observation.outcome, observation.durationMilliseconds);
        },
    };
}
function recordEnvelope(targetQueryId) {
    return Object.freeze({
        kind: 'semanticQueryResult',
        outcome: 'exact',
        queryId: targetQueryId,
        records: Object.freeze([]),
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_RESULT_VERSION,
        unsupportedReason: null,
    });
}
function aggregateEnvelope(targetQueryId) {
    return Object.freeze({
        kind: 'semanticAggregateResult',
        outcome: 'exact',
        queryId: targetQueryId,
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_AGGREGATE_RESULT_VERSION,
        value: Object.freeze({
            kind: 'exactDecimalResult',
            precision: 38,
            scale: 2,
            selectionId: 'northstar.bootstrap:selection.item_amount_sum',
            value: '0',
        }),
    });
}
function aggregateQueryCatalogWith(registeredQueryId) {
    const filter = {
        kind: 'booleanPredicate',
        schemaVersion: aggregateNodeVersion,
        value: true,
    };
    return {
        kind: 'queryCatalogPayload',
        queries: [
            {
                aggregate: {
                    fieldId: 'northstar.bootstrap:field.item_amount',
                    measureFieldType: aggregateMeasureFieldType,
                    operator: 'sum',
                    resultType: {
                        kind: 'exactDecimalAggregateResultType',
                        precision: 38,
                        scale: 2,
                        schemaVersion: aggregateNodeVersion,
                    },
                    selectionId: 'northstar.bootstrap:selection.item_amount_sum',
                },
                aggregatePlan: {
                    costClass: 'tenantBoundedScan',
                    kind: 'queryAggregateLoweringPlan',
                    loweringRowId: 'northstar.query-aggregate-lowering/required-sum-v1',
                    providerProbeId: 'Q1-P3b/required-sum-tenant-bounded-scan',
                    schemaVersion: index_js_1.QUERY_AGGREGATE_LOWERING_PLAN_VERSION,
                    sourceFieldType: aggregateMeasureFieldType,
                },
                filter,
                filterPlan: {
                    costClass: 'tenantBoundedScan',
                    kind: 'predicateLoweringPlan',
                    positionProfileVersion: index_js_1.PREDICATE_POSITION_PROFILE_VERSION,
                    predicateDigest: (0, index_js_1.canonicalizeAndHash)(filter).contentHash,
                    // A lowering node carries no schemaVersion; the plan above does.
                    root: { kind: 'booleanPredicate', value: true },
                    schemaVersion: index_js_1.PARAMETERIZED_PREDICATE_LOWERING_PLAN_VERSION,
                },
                lifecycle: 'active',
                maximumResultCount: 1,
                parameters: [],
                permissionId: 'northstar.bootstrap:permission.read',
                queryId: registeredQueryId,
                queryType: 'aggregate',
                resultContract: {
                    kind: 'semanticAggregateResult',
                    outcome: 'exact',
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_AGGREGATE_RESULT_VERSION,
                },
                sourceEntityId: 'northstar.bootstrap:entity.item',
                tier: 'q1',
            },
        ],
        schemaVersion: 'northstar.query-catalog-payload/v0-provisional',
    };
}
function ladderRequest(targetQueryId) {
    return Object.freeze({
        arguments: Object.freeze({}),
        queryId: targetQueryId,
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
    });
}
/**
 * Burns a bounded interval so a duration measured across it is unambiguous.
 * Busy, never asleep: AGENTS.md §6 forbids sleep-and-measure, and nothing here
 * asserts a bound on how long the interval took.
 */
function busyQueryExecutor() {
    return {
        execute(request) {
            const deadline = process.hrtime.bigint() + 1000000n;
            let spins = 0;
            while (process.hrtime.bigint() < deadline) {
                spins += 1;
            }
            strict_1.default.ok(spins >= 0);
            return Promise.resolve(recordEnvelope(request.definition.queryId));
        },
    };
}
function stubQueryExecutor() {
    return {
        execute(request) {
            return Promise.resolve(Object.freeze({
                kind: 'semanticQueryResult',
                outcome: 'exact',
                queryId: request.definition.queryId,
                records: Object.freeze([]),
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_RESULT_VERSION,
                unsupportedReason: null,
            }));
        },
    };
}
/**
 * The injected controlled clock. `remaining()` is what proves the ingress read
 * it exactly twice per call, so an extra or missing read cannot pass unnoticed.
 */
function scriptedClock(readings) {
    const pending = [...readings];
    return {
        read: () => {
            const next = pending.shift();
            strict_1.default.notEqual(next, undefined, 'the scripted clock was over-read');
            return next;
        },
        remaining: () => pending.length,
    };
}
class FixtureDefinitionLoader {
    options;
    contexts = [];
    constructor(options) {
        this.options = options;
    }
    async load(context) {
        this.contexts.push(context);
        return loadedDefinition(context, this.options);
    }
}
class RecordingPolicyGateway {
    outcome;
    authorizationCalls = [];
    versionCalls = [];
    constructor(outcome) {
        this.outcome = outcome;
    }
    async readCurrentVersion(subject) {
        this.versionCalls.push(subject);
        return Object.freeze({ policyVersion: 'fixture-policy/entry-1' });
    }
    async authorize(request) {
        this.authorizationCalls.push(request);
        if (this.outcome === 'MALFORMED') {
            return JSON.parse('{"decision":"ALLOW","decisionVersion":"unsupported","policyVersion":"fixture-policy/decision-1"}');
        }
        return Object.freeze({
            decision: this.outcome,
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: 'fixture-policy/decision-1',
        });
    }
}
function createFixture(options = {}) {
    const loader = new FixtureDefinitionLoader(options);
    const policy = new RecordingPolicyGateway(options.policyOutcome ?? 'ALLOW');
    const authenticatedEntry = new request_context_js_1.AuthenticatedRequestEntryAdapter(async (request) => request.headers?.authorization ===
        authenticationInput.headers.authorization
        ? identity
        : null);
    const requestEntry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(authenticatedEntry, loader, policy);
    const operationMediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
    return {
        loader,
        operationApi: new semantic_gateway_api_adapters_js_1.AuthenticatedSemanticOperationApiAdapter(requestEntry, new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, undefined, operationMediation), operationMediation),
        operationMediation,
        policy,
        queryApi: new semantic_gateway_api_adapters_js_1.AuthenticatedSemanticQueryApiAdapter(requestEntry, new semantic_query_gateway_js_1.SemanticQueryGateway(policy)),
        requestEntry,
    };
}
function loadedDefinition(context, options) {
    return {
        environmentId: context.environmentId,
        pointer: { fence: 7, pointerId },
        projections: {
            agent: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.agent, 'northstar.agent-discovery-payload/v0-provisional', {
                kind: 'agentDiscoveryPayload',
                operations: [],
                queries: [],
                schemaVersion: 'northstar.agent-discovery-payload/v0-provisional',
                surfaces: [],
                toolIds: [
                    'erp_discover',
                    'erp_query',
                    'erp_plan',
                    'erp_execute',
                    'erp_verify',
                ],
            }),
            catalog: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.catalog, 'northstar.semantic-model-payload/v0-provisional', {
                constructs: [],
                kind: 'semanticModelPayload',
                schemaVersion: 'northstar.semantic-model-payload/v0-provisional',
            }),
            operation: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.operation, 'northstar.operation-catalog-payload/v0-provisional', options.operationPayload ?? emptyOperationCatalog()),
            query: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.query, 'northstar.query-catalog-payload/v0-provisional', options.queryPayload ?? emptyQueryCatalog()),
            surface: projection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.surface, 'northstar.surface-manifest-payload/v0-provisional', {
                kind: 'surfaceManifestPayload',
                schemaVersion: 'northstar.surface-manifest-payload/v0-provisional',
                surfaces: [],
            }),
        },
        release: {
            contentHash: releaseContentHash,
            releaseId: options.releaseId ?? releaseId,
        },
        tenantId: context.tenantId,
    };
}
function projection(familyId, payloadSchemaVersion, payload) {
    return {
        artifactRoot: 'b'.repeat(64),
        familyId,
        instanceId: `northstar.bootstrap:projection.${familyId.split('.').at(-1)}`,
        payload,
        payloadSchemaVersion,
        semanticDigest: 'c'.repeat(64),
    };
}
function emptyQueryCatalog() {
    return {
        kind: 'queryCatalogPayload',
        queries: [],
        schemaVersion: 'northstar.query-catalog-payload/v0-provisional',
    };
}
function emptyOperationCatalog() {
    return {
        kind: 'operationCatalogPayload',
        operations: [],
        schemaVersion: 'northstar.operation-catalog-payload/v0-provisional',
    };
}
function queryCatalogWith(registeredQueryId) {
    return {
        kind: 'queryCatalogPayload',
        queries: [
            {
                filter: {
                    kind: 'booleanPredicate',
                    schemaVersion: 'v0-experimental',
                    value: true,
                },
                lifecycle: 'active',
                maximumResultCount: 10,
                permissionId: 'northstar.bootstrap:permission.read',
                queryId: registeredQueryId,
                queryType: 'list',
                selections: [
                    {
                        fieldId: 'northstar.bootstrap:field.id',
                        orderKey: 0,
                        selectionId: 'northstar.bootstrap:selection.id',
                    },
                ],
                sourceEntityId: 'northstar.bootstrap:entity.item',
                tier: 'q0',
            },
        ],
        schemaVersion: 'northstar.query-catalog-payload/v0-provisional',
    };
}
function queryCatalogWithParameter(registeredQueryId, parameterId) {
    const catalog = queryCatalogWith(registeredQueryId);
    catalog.queries[0].parameters = [
        {
            orderKey: 10,
            parameterId,
            parameterType: {
                kind: 'textFieldType',
                maximumLength: 40,
                schemaVersion: 'v5',
            },
        },
    ];
    return catalog;
}
function parameterizedPolicyNarrowing(parameterId) {
    const filter = {
        field: {
            kind: 'fieldReference',
            schemaVersion: 'v5',
            targetId: 'northstar.bootstrap:field.id',
        },
        kind: 'fieldComparisonPredicate',
        operator: 'equals',
        schemaVersion: 'v5',
        value: {
            kind: 'queryParameterReference',
            parameterId,
            schemaVersion: 'v5',
        },
    };
    return {
        filter,
        filterPlan: {
            costClass: 'tenantBoundedScan',
            kind: 'predicateLoweringPlan',
            positionProfileVersion: index_js_1.PREDICATE_POSITION_PROFILE_VERSION,
            predicateDigest: (0, index_js_1.canonicalizeAndHash)(filter).contentHash,
            root: {
                comparisonMode: 'binary',
                costClass: 'tenantBoundedScan',
                fieldId: 'northstar.bootstrap:field.id',
                kind: 'fieldComparisonPredicate',
                loweringRowId: 'northstar.predicate-lowering/parameterized-comparison-v1',
                operator: 'equals',
                sourceFieldType: {
                    kind: 'textFieldType',
                    maximumLength: 40,
                    schemaVersion: 'v5',
                },
                value: filter.value,
            },
            schemaVersion: index_js_1.PARAMETERIZED_PREDICATE_LOWERING_PLAN_VERSION,
        },
    };
}
/**
 * ADR-0052 s4 says relations are create-only, and the PROVIDER enforces it by
 * hardcoding `relations: {}` on every non-create branch. Until this invariant
 * existed the catalog parser did not, so a fully shaped contract declaring a
 * REQUIRED relation on an update effect was admitted -- and the provider then
 * validated its hardcoded empty relations against that declaration, leaving no
 * representable input that could satisfy an update. ADR-0041's forbidden
 * accepted-and-ignored state, reachable by a ONE-PROPERTY mutation.
 *
 * Each case below varies exactly one property from an admitted baseline, and
 * the baseline itself is asserted admitted, so a parser that refused
 * everything could not pass this test.
 */
(0, node_test_1.default)('relation declarations are admitted only on create effects', async () => {
    const relation = Object.freeze({
        archiveBehavior: 'restrict',
        relationId: 'northstar.bootstrap:relation.item_owner',
        required: true,
    });
    const build = (mutate) => {
        const catalog = structuredClone(operationCatalogWith(operationId));
        const operation = catalog.operations[0];
        // Baseline: a create effect whose contract legitimately carries a relation.
        operation.effect = {
            entity: {
                kind: 'entityReference',
                schemaVersion: 'v5',
                targetId: 'northstar.bootstrap:entity.item',
            },
            kind: 'createRecordEffect',
            schemaVersion: 'v5',
        };
        operation.inputContract = {
            closedArgumentKeys: ['recordId', 'relations', 'values'],
            fields: [],
            relationInputs: [structuredClone(relation)],
            schemaVersion: 'northstar.module-input-contract/v1',
            writableFieldIds: [],
        };
        mutate(operation);
        return catalog;
    };
    const readCatalog = async (payload) => {
        const fixture = createFixture({
            operationPayload: payload,
            queryPayload: queryCatalogWith(queryId),
        });
        const view = await fixture.requestEntry.run(authenticationInput, (value) => Promise.resolve(value));
        return new semantic_operation_gateway_js_1.SemanticOperationGateway(fixture.policy, undefined, fixture.operationMediation).invoke(view, operationRequest, fixture.operationMediation.issueInvocation(view, 'API'));
    };
    // ADMISSION TWIN. Without this, every assertion below is satisfied by a
    // parser that refuses all catalogs.
    await strict_1.default.doesNotReject(async () => {
        try {
            await readCatalog(build(() => undefined));
        }
        catch (error) {
            strict_1.default.ok(!(error instanceof semantic_operation_gateway_js_1.MalformedPinnedOperationCatalogError), `the create baseline must be ADMITTED, got: ${String(error)}`);
        }
    }, 'a relation on a create effect is legitimate and must be admitted');
    const refusals = [
        [
            'a REQUIRED relation on an update effect makes every update unsatisfiable',
            (operation) => {
                operation.effect = {
                    entity: {
                        kind: 'entityReference',
                        schemaVersion: 'v5',
                        targetId: 'northstar.bootstrap:entity.item',
                    },
                    kind: 'updateRecordEffect',
                    schemaVersion: 'v5',
                };
                operation.inputContract.closedArgumentKeys = ['expectedRevision', 'patch', 'recordId'];
            },
        ],
        [
            'an OPTIONAL relation on an update effect is accepted then ignored',
            (operation) => {
                operation.effect = {
                    entity: {
                        kind: 'entityReference',
                        schemaVersion: 'v5',
                        targetId: 'northstar.bootstrap:entity.item',
                    },
                    kind: 'updateRecordEffect',
                    schemaVersion: 'v5',
                };
                const contract = operation.inputContract;
                contract.closedArgumentKeys = ['expectedRevision', 'patch', 'recordId'];
                contract.relationInputs = [{ ...relation, required: false }];
            },
        ],
        [
            'a create contract declaring relations without the relations key',
            (operation) => {
                operation.inputContract.closedArgumentKeys = ['recordId', 'values'];
            },
        ],
    ];
    for (const [reason, mutate] of refusals) {
        await strict_1.default.rejects(readCatalog(build(mutate)), (error) => {
            strict_1.default.ok(error instanceof semantic_operation_gateway_js_1.MalformedPinnedOperationCatalogError, `${reason}: expected refusal, got ${String(error)}`);
            return true;
        }, reason);
    }
});
/**
 * Proves the shared parser is LOAD-BEARING inside this gateway, not merely
 * called by it. The prior attempt's shared call was deletion-dead: every
 * condition it checked was independently checked around it, so removing it
 * removed no gateway check and the "one authority" claim was decorative.
 *
 * Verified by construction: deleting `parsePinnedRelationInputs(value, invalid)`
 * from `assertOperationInputContract` reds this test and nothing else. A test
 * that calls the parser directly cannot establish that, which is why this one
 * goes through `SemanticOperationGateway.invoke`.
 */
(0, node_test_1.default)('a forged relation input is refused by the gateway, not just by the parser', async () => {
    const forge = (relationInputs, schemaVersion = 'northstar.module-input-contract/v1') => {
        const catalog = structuredClone(operationCatalogWith(operationId));
        const operation = catalog.operations[0];
        operation.effect = {
            entity: {
                kind: 'entityReference',
                schemaVersion: 'v5',
                targetId: 'northstar.bootstrap:entity.item',
            },
            kind: 'createRecordEffect',
            schemaVersion: 'v5',
        };
        operation.inputContract = {
            closedArgumentKeys: ['recordId', 'relations', 'values'],
            fields: [],
            relationInputs,
            schemaVersion,
            writableFieldIds: [],
        };
        return catalog;
    };
    const invoke = async (payload) => {
        const fixture = createFixture({
            operationPayload: payload,
            queryPayload: queryCatalogWith(queryId),
        });
        const view = await fixture.requestEntry.run(authenticationInput, (value) => Promise.resolve(value));
        return new semantic_operation_gateway_js_1.SemanticOperationGateway(fixture.policy, undefined, fixture.operationMediation).invoke(view, operationRequest, fixture.operationMediation.issueInvocation(view, 'API'));
    };
    const wellFormed = {
        archiveBehavior: 'restrict',
        relationId: 'northstar.bootstrap:relation.item_owner',
        required: true,
    };
    // ADMISSION TWIN: the same catalog with a well-formed relation must NOT be
    // refused as malformed, or every case below passes vacuously.
    try {
        await invoke(forge([wellFormed]));
    }
    catch (error) {
        strict_1.default.ok(!(error instanceof semantic_operation_gateway_js_1.MalformedPinnedOperationCatalogError), `a well-formed relation must be admitted, got: ${String(error)}`);
    }
    const forgeries = [
        [
            'archiveBehavior removed',
            forge([
                {
                    relationId: wellFormed.relationId,
                    required: true,
                },
            ]),
        ],
        [
            'an invented archiveBehavior',
            forge([{ ...wellFormed, archiveBehavior: 'cascade' }]),
        ],
        ['an unknown relation-entry key', forge([{ ...wellFormed, extra: 1 }])],
        [
            'a noncanonical relationId',
            forge([{ ...wellFormed, relationId: 'not a canonical id' }]),
        ],
        [
            'a v1 contract carrying a v3-only targetEntityId',
            forge([
                { ...wellFormed, targetEntityId: 'northstar.bootstrap:entity.party' },
            ]),
        ],
        [
            'a v3 contract missing targetEntityId',
            forge([wellFormed], 'northstar.module-input-contract/v3'),
        ],
    ];
    for (const [reason, payload] of forgeries) {
        await strict_1.default.rejects(invoke(payload), (error) => {
            strict_1.default.ok(error instanceof semantic_operation_gateway_js_1.MalformedPinnedOperationCatalogError, `${reason}: expected the GATEWAY to refuse, got ${String(error)}`);
            return true;
        }, reason);
    }
});
/**
 * The parser-divergence guard. Every case is a SINGLE-property mutation that a
 * subset parser would admit while this gateway refused it -- the exact split
 * that shipped once, where the browser accepted five forgeries the gateway
 * rejected. These run against the one shared function both consumers call.
 */
(0, node_test_1.default)('the shared relation parser refuses every single-property forgery', () => {
    const fail = (message) => new Error(message);
    const parse = (contract) => (0, semantic_operation_gateway_js_1.parsePinnedOperationInputContract)(contract, 'createRecordEffect', fail);
    const base = {
        closedArgumentKeys: ['recordId', 'relations', 'values'],
        relationInputs: [
            {
                archiveBehavior: 'restrict',
                relationId: 'northstar.bootstrap:relation.item_owner',
                required: true,
            },
        ],
        schemaVersion: 'northstar.module-input-contract/v1',
    };
    // Admission twin.
    strict_1.default.deepEqual(parse(base), [
        {
            archiveBehavior: 'restrict',
            relationId: 'northstar.bootstrap:relation.item_owner',
            required: true,
            targetEntityId: null,
        },
    ]);
    // Admission twin for the uniqueness rule: two DISTINCT identities are legal,
    // so the refusals below cannot be satisfied by a parser that rejects any
    // second entry.
    strict_1.default.equal(parse({
        ...base,
        relationInputs: [
            base.relationInputs[0],
            {
                ...base.relationInputs[0],
                relationId: 'northstar.bootstrap:relation.item_site',
            },
        ],
    }).length, 2, 'two distinct relation identities must be admitted');
    const forgeries = [
        [
            'archiveBehavior removed',
            {
                ...base,
                relationInputs: [
                    { relationId: base.relationInputs[0].relationId, required: true },
                ],
            },
        ],
        [
            'an unknown relation-entry key',
            { ...base, relationInputs: [{ ...base.relationInputs[0], extra: 1 }] },
        ],
        [
            'an invented archiveBehavior',
            {
                ...base,
                relationInputs: [
                    { ...base.relationInputs[0], archiveBehavior: 'cascade' },
                ],
            },
        ],
        [
            'a noncanonical relationId',
            {
                ...base,
                relationInputs: [
                    { ...base.relationInputs[0], relationId: 'not a canonical id' },
                ],
            },
        ],
        [
            'a v1 contract carrying a v3-only targetEntityId',
            {
                ...base,
                relationInputs: [
                    {
                        ...base.relationInputs[0],
                        targetEntityId: 'northstar.bootstrap:entity.party',
                    },
                ],
            },
        ],
        [
            'a v3 contract missing targetEntityId',
            { ...base, schemaVersion: 'northstar.module-input-contract/v3' },
        ],
        [
            'a v3 contract with a blank targetEntityId',
            {
                ...base,
                relationInputs: [{ ...base.relationInputs[0], targetEntityId: '' }],
                schemaVersion: 'northstar.module-input-contract/v3',
            },
        ],
        [
            'an exact duplicate relation identity',
            {
                ...base,
                relationInputs: [base.relationInputs[0], { ...base.relationInputs[0] }],
            },
        ],
        [
            'duplicate identities disagreeing on required',
            {
                ...base,
                relationInputs: [
                    base.relationInputs[0],
                    { ...base.relationInputs[0], required: false },
                ],
            },
        ],
        [
            'duplicate identities disagreeing on targetEntityId',
            {
                ...base,
                relationInputs: [
                    {
                        ...base.relationInputs[0],
                        targetEntityId: 'northstar.bootstrap:entity.party',
                    },
                    {
                        ...base.relationInputs[0],
                        targetEntityId: 'northstar.bootstrap:entity.item',
                    },
                ],
                schemaVersion: 'northstar.module-input-contract/v3',
            },
        ],
        [
            'a v3 contract minted with no relation to carry a target',
            {
                ...base,
                relationInputs: [],
                schemaVersion: 'northstar.module-input-contract/v3',
            },
        ],
    ];
    for (const [reason, contract] of forgeries) {
        strict_1.default.throws(() => parse(contract), /./, `${reason} must be refused`);
    }
});
function operationCatalogWith(registeredOperationId) {
    return {
        kind: 'operationCatalogPayload',
        operations: [
            {
                confirmation: 'none',
                effect: {
                    entity: {
                        kind: 'entityReference',
                        schemaVersion: 'v0-experimental',
                        targetId: 'northstar.bootstrap:entity.item',
                    },
                    kind: 'createRecordEffect',
                    schemaVersion: 'v0-experimental',
                },
                lifecycle: 'active',
                operationId: registeredOperationId,
                permissionId: 'northstar.bootstrap:permission.create',
                precondition: {
                    kind: 'booleanPredicate',
                    schemaVersion: 'v0-experimental',
                    value: true,
                },
                readBackQueryId: queryId,
                tier: 'o0',
            },
        ],
        schemaVersion: 'northstar.operation-catalog-payload/v0-provisional',
    };
}
/**
 * A transition effect at the shape the compiler emits: both references present,
 * the flattened ids alongside them, and every node at the effect's own version.
 * The forgery table above spoils exactly one field of it at a time.
 */
function transitionOperationCatalogWith(registeredOperationId) {
    return {
        kind: 'operationCatalogPayload',
        operations: [
            {
                confirmation: 'none',
                effect: {
                    entity: {
                        kind: 'entityReference',
                        schemaVersion: 'v5',
                        targetId: 'northstar.bootstrap:entity.item',
                    },
                    fromStateId: 'northstar.bootstrap:state.item_draft',
                    kind: 'transitionStateEffect',
                    schemaVersion: 'v5',
                    stateFieldId: 'northstar.bootstrap:derived_state_field.machine.item',
                    toStateId: 'northstar.bootstrap:state.item_released',
                    transition: {
                        kind: 'transitionReference',
                        schemaVersion: 'v5',
                        targetId: 'northstar.bootstrap:transition.item_release',
                    },
                },
                inputContract: {
                    closedArgumentKeys: ['expectedRevision', 'recordId'],
                    fields: [],
                    relationInputs: [],
                    schemaVersion: 'northstar.module-input-contract/v1',
                    writableFieldIds: [],
                },
                lifecycle: 'active',
                operationId: registeredOperationId,
                permissionId: 'northstar.bootstrap:permission.create',
                precondition: {
                    kind: 'booleanPredicate',
                    schemaVersion: 'v5',
                    value: true,
                },
                readBackQueryId: queryId,
                tier: 'o0',
            },
        ],
        schemaVersion: 'northstar.operation-catalog-payload/v0-provisional',
    };
}
function capabilityOperationCatalogWith(registeredOperationId, capabilityId, readBackQueryId) {
    return {
        kind: 'operationCatalogPayload',
        operations: [
            {
                confirmation: 'humanRequired',
                effect: {
                    capability: {
                        kind: 'capabilityReference',
                        schemaVersion: 'v4',
                        targetId: capabilityId,
                    },
                    kind: 'registeredCapabilityEffect',
                    schemaVersion: 'v4',
                },
                inputContract: {
                    closedArgumentKeys: ['expectedRevision', 'recordId'],
                    fields: [],
                    relationInputs: [],
                    schemaVersion: 'northstar.module-input-contract/v1',
                    writableFieldIds: [],
                },
                lifecycle: 'active',
                operationId: registeredOperationId,
                permissionId: 'northstar.bootstrap:permission.post',
                precondition: {
                    kind: 'booleanPredicate',
                    schemaVersion: 'v4',
                    value: true,
                },
                readBackQueryId,
                tier: 'o1',
            },
        ],
        schemaVersion: 'northstar.operation-catalog-payload/v0-provisional',
    };
}
function getQueryCatalogWith(registeredQueryId) {
    return {
        kind: 'queryCatalogPayload',
        queries: [
            {
                filter: {
                    kind: 'booleanPredicate',
                    schemaVersion: 'v4',
                    value: true,
                },
                lifecycle: 'active',
                maximumResultCount: 1,
                permissionId: 'northstar.bootstrap:permission.read',
                queryId: registeredQueryId,
                queryType: 'get',
                selections: [
                    {
                        fieldId: 'northstar.bootstrap:field.id',
                        orderKey: 0,
                        selectionId: 'northstar.bootstrap:selection.id',
                    },
                ],
                sourceEntityId: 'northstar.bootstrap:entity.inventory_transaction',
                tier: 'q0',
            },
        ],
        schemaVersion: 'northstar.query-catalog-payload/v0-provisional',
    };
}
function assertNoUnpinnedEvidence(error) {
    for (const forbidden of [
        'environmentId',
        'permissionId',
        'pointerFence',
        'pointerId',
        'principalId',
        'tenantId',
    ]) {
        strict_1.default.equal(forbidden in error, false);
    }
}
function publicReadonlyKeys(source, interfaceName) {
    const body = new RegExp(`export interface ${interfaceName} \\{([\\s\\S]*?)\\n\\}`).exec(source)?.[1];
    strict_1.default.ok(body, `${interfaceName} must remain a public interface`);
    return [...body.matchAll(/readonly ([A-Za-z][A-Za-z0-9]*):/g)]
        .map((match) => match[1])
        .sort();
}
