"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const list_runtime_js_1 = require("../../apps/web/src/list-runtime.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const compiler_js_1 = require("../fixtures/g2/party/compiler.js");
const definition_js_1 = require("../fixtures/g2/party/definition.js");
const identity = {
    environmentId: 'c1000000-0000-4000-8000-000000000001',
    principalId: 'c1000000-0000-4000-8000-000000000002',
    tenantId: 'c1000000-0000-4000-8000-000000000003',
};
(0, node_test_1.default)('UI, Semantic Query, and agent consume the identical shared list result', async () => {
    const policy = new SelectivePolicy();
    const executor = new ObservedListExecutor();
    const { view } = await issuedPartyView(policy);
    const agentQueryId = view.projections.agent.payload.queries.find((query) => query.queryId === `${definition_js_1.PARTY_IDS.namespace}:query.party_role_list`)?.queryId;
    strict_1.default.ok(agentQueryId);
    const semanticQueryResult = await new semantic_query_gateway_js_1.SemanticQueryGateway(policy, executor).invoke(view, request(agentQueryId));
    const agentResult = semanticQueryResult;
    const uiView = (0, list_runtime_js_1.sharedListView)(semanticQueryResult);
    const shared = (0, index_js_1.requireSharedListResult)(semanticQueryResult);
    const surface = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((candidate) => candidate.surfaceId === `${definition_js_1.PARTY_IDS.namespace}:surface.party_role_list`);
    strict_1.default.ok(surface);
    const uiHtml = (0, component_registry_js_1.renderSurfaceDataComponent)({
        data: {
            records: semanticQueryResult.records,
            result: semanticQueryResult,
            status: 'READY',
        },
        feedback: null,
        operations: [],
        surface,
    });
    strict_1.default.strictEqual(agentResult, semanticQueryResult);
    strict_1.default.strictEqual(uiView.result, semanticQueryResult);
    strict_1.default.strictEqual(uiView.records, semanticQueryResult.records);
    strict_1.default.strictEqual(shared.records, semanticQueryResult.records);
    strict_1.default.strictEqual(uiView.listCoverage, semanticQueryResult.listCoverage);
    strict_1.default.equal(executor.executions, 1);
    strict_1.default.equal(semanticQueryResult.listCoverage?.returnedCount, 1);
    strict_1.default.match(uiHtml, /Authorized relation label/);
    strict_1.default.match(uiHtml, /data-list-coverage="1–1 of 1"/);
    strict_1.default.equal(semanticQueryResult.records[0]?.relationLabels?.[definition_js_1.PARTY_IDS.relationIds.roleParty]?.label, 'Authorized relation label');
});
(0, node_test_1.default)('relation-label search fails closed before execution when its field query is denied', async () => {
    const deniedPermission = `${definition_js_1.PARTY_IDS.namespace}:permission.party_read`;
    const policy = new SelectivePolicy(deniedPermission);
    const executor = new ObservedListExecutor();
    const { view } = await issuedPartyView(policy);
    await strict_1.default.rejects(new semantic_query_gateway_js_1.SemanticQueryGateway(policy, executor).invoke(view, request(`${definition_js_1.PARTY_IDS.namespace}:query.party_role_list`)), (error) => {
        strict_1.default.ok(error instanceof semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
        strict_1.default.equal(error.queryId, `${definition_js_1.PARTY_IDS.namespace}:query.party_list`);
        return true;
    });
    strict_1.default.equal(executor.executions, 0);
    const denial = policy.calls.find((call) => call.permissionId === deniedPermission);
    strict_1.default.ok(denial);
    strict_1.default.deepEqual(denial.decisionInput, {
        arguments: {
            fieldId: definition_js_1.PARTY_IDS.fieldIds.name,
            relationId: definition_js_1.PARTY_IDS.relationIds.roleParty,
        },
        kind: 'registeredSemanticListRelationPolicyInput',
        queryId: `${definition_js_1.PARTY_IDS.namespace}:query.party_list`,
        requestId: view.requestId,
        schemaVersion: 'northstar.semantic-query-policy-input/v1',
    });
});
(0, node_test_1.default)('relation-label target predicates pass through the kernel before execution', async () => {
    const policy = new SelectivePolicy();
    const executor = new ObservedListExecutor();
    const { view } = await issuedPartyView(policy, (projections) => withQueryFilter(projections, `${definition_js_1.PARTY_IDS.namespace}:query.party_list`, {
        kind: 'booleanPredicate',
        schemaVersion: queryFilterVersion(projections, `${definition_js_1.PARTY_IDS.namespace}:query.party_list`),
        value: false,
    }));
    const predicateOutcomes = [];
    const result = await new semantic_query_gateway_js_1.SemanticQueryGateway(policy, executor, (receipt) => predicateOutcomes.push(receipt.outcome)).invoke(view, request(`${definition_js_1.PARTY_IDS.namespace}:query.party_role_list`));
    strict_1.default.deepEqual({ outcome: result.outcome, reason: result.unsupportedReason }, { outcome: 'unsupported', reason: 'query-filter-unsupported' });
    strict_1.default.deepEqual(predicateOutcomes, ['accepted', 'rejected']);
    strict_1.default.equal(executor.executions, 0);
});
(0, node_test_1.default)('list result coverage cannot pass when the executor omits it', async () => {
    const policy = new SelectivePolicy();
    const { view } = await issuedPartyView(policy);
    const executor = {
        async execute(request) {
            return {
                kind: 'semanticQueryResult',
                outcome: 'exact',
                queryId: request.definition.queryId,
                records: [],
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_RESULT_VERSION,
                unsupportedReason: null,
            };
        },
    };
    await strict_1.default.rejects(new semantic_query_gateway_js_1.SemanticQueryGateway(policy, executor).invoke(view, request(`${definition_js_1.PARTY_IDS.namespace}:query.party_role_list`)), (error) => {
        strict_1.default.ok(error instanceof index_js_1.SharedListContractError);
        strict_1.default.equal(error.code, 'LIST_RESULT_MALFORMED');
        return true;
    });
});
const PARTY_LIST = `${definition_js_1.PARTY_IDS.namespace}:query.party_list`;
const ROLE_LIST = `${definition_js_1.PARTY_IDS.namespace}:query.party_role_list`;
/** A progress argument over the party fixture's own lists (the gateway view). */
const partyProgress = {
    done: {
        fieldId: definition_js_1.PARTY_IDS.fieldIds.name,
        queryId: PARTY_LIST,
        relationId: definition_js_1.PARTY_IDS.relationIds.roleParty,
    },
    lines: {
        fieldId: definition_js_1.PARTY_IDS.fieldIds.name,
        queryId: PARTY_LIST,
        relationId: definition_js_1.PARTY_IDS.relationIds.roleParty,
    },
    outputs: {
        done: `${definition_js_1.PARTY_IDS.namespace}:list_output.fixture_done`,
        open: `${definition_js_1.PARTY_IDS.namespace}:list_output.fixture_open`,
        ordered: `${definition_js_1.PARTY_IDS.namespace}:list_output.fixture_ordered`,
    },
};
const today = '2026-09-29T00:00:00.000Z';
const listArguments = (list) => ({
    includeArchived: false,
    list: {
        cursor: null,
        matchMode: 'substring',
        pageSize: 25,
        relationLabels: [],
        schemaVersion: 'northstar.shared-list-query/v1',
        search: '',
        sort: [],
        ...list,
    },
});
const parseInput = {
    declaredParameterIds: [],
    maximumResultCount: 100,
    queryId: ROLE_LIST,
};
const refusedWith = (code) => (error) => error instanceof index_js_1.SharedListContractError && error.code === code;
(0, node_test_1.default)('list progress and before filters are closed arguments bound into the cursor', () => {
    const before = [{ before: today, fieldId: definition_js_1.PARTY_IDS.fieldIds.roleKind }];
    const parsed = (0, index_js_1.parseSharedListArguments)(listArguments({
        progress: { ...partyProgress, openOnly: true },
        beforeFilters: before,
    }), parseInput);
    strict_1.default.ok(parsed);
    strict_1.default.deepEqual(parsed.progress, { ...partyProgress, openOnly: true });
    strict_1.default.deepEqual(parsed.beforeFilters, before);
    // Absent, the request's shape is exactly what it was before.
    const plain = (0, index_js_1.parseSharedListArguments)(listArguments({}), parseInput);
    strict_1.default.equal('progress' in plain, false);
    strict_1.default.equal('beforeFilters' in plain, false);
    for (const [name, list] of [
        ['unknown progress key', { progress: { ...partyProgress, sum: true } }],
        ['openOnly false', { progress: { ...partyProgress, openOnly: false } }],
        [
            'repeated output id',
            {
                progress: {
                    ...partyProgress,
                    outputs: {
                        ...partyProgress.outputs,
                        open: partyProgress.outputs.done,
                    },
                },
            },
        ],
        [
            'unknown source key',
            {
                progress: {
                    ...partyProgress,
                    lines: { ...partyProgress.lines, archived: true },
                },
            },
        ],
        [
            'local wall time',
            {
                beforeFilters: [
                    {
                        before: '2026-09-29T00:00:00',
                        fieldId: definition_js_1.PARTY_IDS.fieldIds.roleKind,
                    },
                ],
            },
        ],
        [
            'non-canonical instant',
            {
                beforeFilters: [
                    {
                        before: '2026-09-29T00:00:00Z',
                        fieldId: definition_js_1.PARTY_IDS.fieldIds.roleKind,
                    },
                ],
            },
        ],
        ['empty before filters', { beforeFilters: [] }],
    ])
        strict_1.default.throws(() => (0, index_js_1.parseSharedListArguments)(listArguments(list), parseInput), refusedWith('LIST_INPUT_MALFORMED'), name);
    // A window minted for today's open orders pages exactly that shape: not
    // another day's "before today", and not the set without the open filter.
    const cursor = (0, index_js_1.encodeSharedListCursor)(ROLE_LIST, parsed, 25);
    strict_1.default.equal((0, index_js_1.parseSharedListArguments)(listArguments({
        cursor,
        progress: { ...partyProgress, openOnly: true },
        beforeFilters: before,
    }), parseInput)?.pageOffset, 25);
    for (const list of [
        {
            cursor,
            progress: { ...partyProgress, openOnly: true },
            beforeFilters: [{ ...before[0], before: '2026-09-30T00:00:00.000Z' }],
        },
        { cursor, progress: partyProgress, beforeFilters: before },
        { cursor, beforeFilters: before },
    ])
        strict_1.default.throws(() => (0, index_js_1.parseSharedListArguments)(listArguments(list), parseInput), refusedWith('LIST_CURSOR_INVALID'));
    // Compared fields are selected ones; figures shadow nothing projected.
    const selected = new Set([definition_js_1.PARTY_IDS.fieldIds.roleKind]);
    strict_1.default.throws(() => (0, index_js_1.authorizeSharedListFields)((0, index_js_1.parseSharedListArguments)(listArguments({
        beforeFilters: [
            { before: today, fieldId: definition_js_1.PARTY_IDS.fieldIds.name },
        ],
    }), parseInput), { selectedFieldIds: selected }), refusedWith('LIST_FIELD_NOT_AUTHORIZED'));
    strict_1.default.throws(() => (0, index_js_1.authorizeSharedListFields)((0, index_js_1.parseSharedListArguments)(listArguments({
        progress: {
            ...partyProgress,
            outputs: {
                ...partyProgress.outputs,
                open: definition_js_1.PARTY_IDS.fieldIds.roleKind,
            },
        },
    }), parseInput), { selectedFieldIds: selected }), refusedWith('LIST_FIELD_NOT_AUTHORIZED'));
    // The executor must report both back unchanged.
    const coverage = {
        effectivePageSize: 25,
        hasMore: false,
        includeArchived: false,
        matchMode: 'substring',
        nextCursor: null,
        pageOffset: 0,
        parentScope: null,
        projectedSearchValueCount: 0,
        requestedPageSize: 25,
        returnedCount: 0,
        schemaVersion: 'northstar.shared-list-result/v1',
        search: '',
        sort: [],
        totalCount: 0,
        truncatedByMaximum: false,
    };
    (0, index_js_1.requireSharedListEcho)(parsed, {
        ...coverage,
        progress: parsed.progress,
        beforeFilters: parsed.beforeFilters,
    });
    (0, index_js_1.requireSharedListEcho)(plain, coverage);
    for (const echoed of [
        coverage,
        { ...coverage, progress: parsed.progress },
        {
            ...coverage,
            progress: partyProgress,
            beforeFilters: parsed.beforeFilters,
        },
        {
            ...coverage,
            progress: parsed.progress,
            beforeFilters: [{ ...before[0], before: '2026-09-28T00:00:00.000Z' }],
        },
    ])
        strict_1.default.throws(() => (0, index_js_1.requireSharedListEcho)(parsed, echoed), refusedWith('LIST_RESULT_MALFORMED'));
});
(0, node_test_1.default)('each list progress read passes current policy and a denial names the progress query', async () => {
    const request = (list) => ({
        arguments: listArguments(list),
        queryId: ROLE_LIST,
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
    });
    const denied = new SelectivePolicy(`${definition_js_1.PARTY_IDS.namespace}:permission.party_read`);
    const executor = new ObservedListExecutor();
    const { view } = await issuedPartyView(denied);
    await strict_1.default.rejects(new semantic_query_gateway_js_1.SemanticQueryGateway(denied, executor).invoke(view, request({ progress: partyProgress })), (error) => {
        strict_1.default.ok(error instanceof semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
        strict_1.default.equal(error.queryId, PARTY_LIST);
        return true;
    });
    strict_1.default.equal(executor.executions, 0);
    strict_1.default.deepEqual(denied.calls
        .filter((call) => call.decisionInput.kind ===
        'registeredSemanticListProgressPolicyInput')
        .map((call) => call.permissionId), [`${definition_js_1.PARTY_IDS.namespace}:permission.party_read`]);
    // Allowed, an executor that ignores the progress or the before filter
    // cannot pass its answer off as the narrowed set.
    const allowed = new SelectivePolicy();
    const { view: allowedView } = await issuedPartyView(allowed);
    for (const list of [
        { progress: partyProgress },
        {
            beforeFilters: [{ before: today, fieldId: definition_js_1.PARTY_IDS.fieldIds.roleKind }],
        },
    ])
        await strict_1.default.rejects(new semantic_query_gateway_js_1.SemanticQueryGateway(allowed, new ObservedListExecutor()).invoke(allowedView, request(list)), refusedWith('LIST_RESULT_MALFORMED'));
});
class ObservedListExecutor {
    executions = 0;
    async execute(request) {
        this.executions += 1;
        strict_1.default.ok(request.list);
        const query = request.list.query;
        const record = Object.freeze({
            archived: false,
            displayValues: Object.freeze({
                [definition_js_1.PARTY_IDS.fieldIds.roleKind]: 'Customer',
                [definition_js_1.PARTY_IDS.fieldIds.roleStatus]: 'Active',
            }),
            entityId: definition_js_1.PARTY_IDS.entityIds.role,
            recordId: 'c1000000-0000-4000-8000-000000000004',
            relationLabels: Object.freeze({
                [definition_js_1.PARTY_IDS.relationIds.roleParty]: Object.freeze({
                    label: 'Authorized relation label',
                    recordId: 'c1000000-0000-4000-8000-000000000005',
                }),
            }),
            revision: 1,
            values: Object.freeze({
                [definition_js_1.PARTY_IDS.fieldIds.roleKind]: `${definition_js_1.PARTY_IDS.namespace}:option.customer`,
                [definition_js_1.PARTY_IDS.fieldIds.roleStatus]: `${definition_js_1.PARTY_IDS.namespace}:option.active`,
            }),
        });
        return Object.freeze({
            kind: 'semanticQueryResult',
            outcome: 'exact',
            queryId: request.definition.queryId,
            records: Object.freeze([record]),
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_RESULT_VERSION,
            listCoverage: Object.freeze({
                effectivePageSize: query.effectivePageSize,
                hasMore: false,
                includeArchived: query.includeArchived,
                matchMode: query.matchMode,
                nextCursor: null,
                pageOffset: 0,
                parentScope: null,
                projectedSearchValueCount: 3,
                requestedPageSize: query.requestedPageSize,
                returnedCount: 1,
                schemaVersion: 'northstar.shared-list-result/v1',
                search: query.search,
                sort: query.sort,
                totalCount: 1,
                truncatedByMaximum: query.truncatedByMaximum,
            }),
            unsupportedReason: null,
        });
    }
}
class SelectivePolicy {
    deniedPermission;
    calls = [];
    constructor(deniedPermission = null) {
        this.deniedPermission = deniedPermission;
    }
    async authorize(request) {
        this.calls.push(request);
        return {
            decision: request.permissionId === this.deniedPermission
                ? 'DENY'
                : 'ALLOW',
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: 'g2-p5a-policy/v1',
        };
    }
    async readCurrentVersion() {
        return { policyVersion: 'g2-p5a-policy/v1' };
    }
}
async function issuedPartyView(policy, transform = (projections) => projections) {
    const compiled = (0, compiler_js_1.compilePartyFixture)().compiled;
    const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => identity), {
        async load() {
            return {
                environmentId: identity.environmentId,
                pointer: {
                    fence: 1,
                    pointerId: 'c1000000-0000-4000-8000-000000000006',
                },
                projections: transform((0, compiler_js_1.partyRuntimeProjections)(compiled)),
                release: {
                    contentHash: compiled.releaseRoot,
                    releaseId: 'c1000000-0000-4000-8000-000000000007',
                },
                tenantId: identity.tenantId,
            };
        },
    }, policy);
    return entry.run({}, (view) => ({ view }));
}
function withQueryFilter(projections, queryId, filter) {
    const payload = projections.query.payload;
    strict_1.default.ok(isRecord(payload));
    const queries = payload.queries;
    strict_1.default.ok(Array.isArray(queries));
    let matched = 0;
    const updated = queries.map((query) => {
        strict_1.default.ok(isRecord(query));
        if (query.queryId !== queryId)
            return query;
        matched += 1;
        return { ...query, filter };
    });
    strict_1.default.equal(matched, 1);
    return {
        ...projections,
        query: {
            ...projections.query,
            payload: { ...payload, queries: updated },
        },
    };
}
function queryFilterVersion(projections, queryId) {
    const payload = projections.query.payload;
    strict_1.default.ok(isRecord(payload));
    const queries = payload.queries;
    strict_1.default.ok(Array.isArray(queries));
    const query = queries.find((candidate) => isRecord(candidate) && candidate.queryId === queryId);
    strict_1.default.ok(isRecord(query));
    const filter = query.filter;
    if (filter === undefined)
        strict_1.default.fail('query filter is absent');
    strict_1.default.ok(isRecord(filter));
    const schemaVersion = filter.schemaVersion;
    if (typeof schemaVersion !== 'string') {
        strict_1.default.fail('query filter schemaVersion is absent');
    }
    return schemaVersion;
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function request(queryId) {
    return {
        arguments: {
            includeArchived: false,
            list: {
                cursor: null,
                matchMode: 'substring',
                pageSize: 25,
                relationLabels: [
                    {
                        fieldId: definition_js_1.PARTY_IDS.fieldIds.name,
                        queryId: `${definition_js_1.PARTY_IDS.namespace}:query.party_list`,
                        relationId: definition_js_1.PARTY_IDS.relationIds.roleParty,
                    },
                ],
                schemaVersion: 'northstar.shared-list-query/v1',
                search: 'authorized',
                sort: [
                    {
                        direction: 'ascending',
                        fieldId: definition_js_1.PARTY_IDS.fieldIds.roleKind,
                    },
                ],
            },
        },
        queryId,
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
    };
}
