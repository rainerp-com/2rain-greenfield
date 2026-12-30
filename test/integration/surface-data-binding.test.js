"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const use_orders_design_js_1 = require("../helpers/use-orders-design.js");
const record_follows_js_1 = require("../../packages/runtime/src/record-follows.js");
const popup_actions_js_1 = require("../../packages/canonical-model/src/popup-actions.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const civil_date_js_1 = require("../../packages/runtime/src/civil-date.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
const presentation_revision_js_1 = require("../../packages/customization/src/presentation-revision.js");
const inventory_valuation_read_model_js_1 = require("../../packages/postgres-provider/src/inventory-valuation-read-model.js");
const document_editor_js_1 = require("../../apps/web/src/document-editor.js");
const board_js_1 = require("../../apps/web/src/board.js");
const map_view_js_1 = require("../../apps/web/src/map-view.js");
const workspace_entry_js_1 = require("../../apps/web/src/workspace-entry.js");
const field_value_format_js_1 = require("../../apps/web/src/field-value-format.js");
const plan_js_1 = require("../../packages/runtime/src/import-profile/plan.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const canonical_model_1 = require("@north-star/canonical-model");
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const inventory_posting_error_js_1 = require("../../packages/postgres-provider/src/inventory-posting-error.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const fulfillment_read_model_js_1 = require("../../packages/postgres-provider/src/fulfillment-read-model.js");
const commercial_read_model_js_1 = require("../../packages/postgres-provider/src/commercial-read-model.js");
const index_js_3 = require("../../packages/runtime/src/list-behavior/index.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const app_server_js_1 = require("../../apps/web/src/app-server.js");
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const list_declaration_js_1 = require("../../apps/web/src/list-declaration.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const definitions_js_1 = require("../fixtures/g2/module-conformance/definitions.js");
const governed_storage_target_js_1 = require("../helpers/governed-storage-target.js");
const field_kinds_js_1 = require("../fixtures/g2/module-conformance/field-kinds.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const tenantA = 'a1000000-0000-4000-8000-000000000001';
const tenantB = 'b1000000-0000-4000-8000-000000000001';
const environmentA = 'a2000000-0000-4000-8000-000000000002';
const environmentB = 'b2000000-0000-4000-8000-000000000002';
const principalA = 'a3000000-0000-4000-8000-000000000003';
const principalB = 'b3000000-0000-4000-8000-000000000003';
const releaseId = 'd4000000-0000-4000-8000-000000000004';
const pointerId = 'd5000000-0000-4000-8000-000000000005';
(0, node_test_1.default)('the compatibility list derives field prefixes from record identity', async () => {
    const definition = (0, definitions_js_1.ordinaryModuleV1)();
    const compatibilitySurfaceId = `${definitions_js_1.FIXTURE_IDS.namespace}:surface.receipts_queue_list`;
    const surfaces = definition.surfaces;
    const authoredList = surfaces.find((surface) => surface.surfaceId === `${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_list`);
    strict_1.default.ok(authoredList);
    authoredList.label = 'A/P receipts list';
    authoredList.surfaceId = compatibilitySurfaceId;
    const compiled = compileFixture(definition);
    const policy = new RecordingPolicy('ALLOW');
    const view = await issuedView(runtimeEntry(compiled, policy, {
        a: identity(tenantA, environmentA, principalA),
    }), 'a');
    const surface = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((candidate) => candidate.surfaceId === compatibilitySurfaceId);
    strict_1.default.ok(surface);
    const html = (0, component_registry_js_1.renderSurfaceDataComponent)({
        data: {
            records: [
                record('a6000000-0000-4000-8000-000000000006', 'Compatibility specimen', definitions_js_1.FIXTURE_IDS.entityIds.parent),
            ],
            status: 'READY',
        },
        feedback: null,
        operations: [],
        surface,
    });
    strict_1.default.match(html, /<h2>A\/P receipts<\/h2>/u);
    strict_1.default.match(html, /<th scope="col">Name<\/th>/u);
    strict_1.default.doesNotMatch(html, /Master name|Receipts queue name/u);
});
(0, node_test_1.default)('compiled fixture surfaces bind live Q0/O0 data through one pinned request path', async () => {
    const compiled = compileFixture();
    const policy = new RecordingPolicy('ALLOW');
    const executor = new InMemoryGenericExecutor();
    executor.seed(tenantA, 'Tenant A live');
    executor.seed(tenantB, 'Tenant B hidden');
    const gateways = semanticGateways(policy, executor);
    const server = (0, app_server_js_1.createSurfaceRuntimeServer)(runtimeEntry(compiled, policy, {
        a: identity(tenantA, environmentA, principalA),
        b: identity(tenantB, environmentB, principalB),
    }), gateways);
    const baseUrl = await listen(server);
    try {
        const list = await fetch(`${baseUrl}/?surface=${encodeURIComponent(`${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_list`)}`, { headers: { authorization: 'a' } });
        const listHtml = await list.text();
        strict_1.default.equal(list.status, 200);
        strict_1.default.match(listHtml, /Tenant A live/);
        strict_1.default.doesNotMatch(listHtml, /Tenant B hidden/);
        strict_1.default.doesNotMatch(listHtml, /north_star_module|nsm_[ctik]_|storageClass/i);
        const formSurface = `${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_form`;
        const create = await fetch(`${baseUrl}/?surface=${encodeURIComponent(formSurface)}`, {
            body: new URLSearchParams({
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                operationId: `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_create`,
                recordId: (0, node_crypto_1.randomUUID)(),
                [`value:${definitions_js_1.FIXTURE_IDS.fieldIds.parentName}`]: 'Created in browser',
            }),
            headers: {
                authorization: 'a',
                'content-type': 'application/x-www-form-urlencoded',
            },
            method: 'POST',
        });
        const createHtml = await create.text();
        strict_1.default.equal(create.status, 200);
        strict_1.default.match(createHtml, /Created in browser/);
        strict_1.default.match(createHtml, /data-operation-intent="create"/);
        strict_1.default.match(createHtml, /data-trust-linked="true"/);
        strict_1.default.equal(executor.operationCalls.length, 1);
        strict_1.default.equal(executor.operationCalls[0]?.context.tenantId, tenantA);
        strict_1.default.equal(executor.operationCalls[0]?.context.environmentId, environmentA);
        strict_1.default.equal(executor.operationCalls[0]?.context.principalId, principalA);
        strict_1.default.equal(executor.trustFacts.length, 1);
        strict_1.default.deepEqual(Object.keys(executor.trustFacts[0].links).sort(), [
            'changeDocumentId',
            'domainEventId',
            'invocationId',
            'outboxId',
        ]);
        const createdInput = asRecord(executor.operationCalls[0].input);
        const createdId = String(createdInput.recordId);
        const update = await postIntent(baseUrl, formSurface, {
            [`empty:${definitions_js_1.FIXTURE_IDS.fieldIds.parentName}`]: 'emptyText',
            expectedRevision: '1',
            operationId: `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_update`,
            recordId: createdId,
            [`value:${definitions_js_1.FIXTURE_IDS.fieldIds.parentName}`]: 'Updated in browser',
        });
        strict_1.default.match(update, /Updated in browser/);
        const recordSurface = `${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_record`;
        const archived = await postIntent(baseUrl, recordSurface, {
            expectedRevision: '2',
            operationId: `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_archive`,
            recordId: createdId,
        });
        strict_1.default.match(archived, /Archived · revision 3/);
        const restored = await postIntent(baseUrl, recordSurface, {
            expectedRevision: '3',
            operationId: `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_restore`,
            recordId: createdId,
        });
        strict_1.default.match(restored, /Active · revision 4/);
        strict_1.default.deepEqual(executor.operationCalls.map((call) => call.definition.effect.kind), [
            'createRecordEffect',
            'updateRecordEffect',
            'archiveRecordEffect',
            'restoreRecordEffect',
        ]);
        strict_1.default.equal(executor.trustFacts.length, 4);
        strict_1.default.ok(policy.calls.some((call) => call.permissionId ===
            'northstar.runtime:permission.semantic-operation-boundary'));
    }
    finally {
        await close(server);
    }
});
(0, node_test_1.default)('SPEED-1: a page finishes its reads before it renders; a policy change then is the page own, and a task step under one redirects', async () => {
    const compiled = compileFixture();
    const policy = new RecordingPolicy('ALLOW');
    const entry = runtimeEntry(compiled, policy, {
        a: identity(tenantA, environmentA, principalA),
    });
    const view = await issuedView(entry, 'a');
    const operationMediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
    const gateways = {
        operationGateway: new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, new InMemoryGenericExecutor(), operationMediation),
        operationMediation,
        queryGateway: fixedQueryGateway('exact', []),
    };
    const listUrl = `/?surface=${encodeURIComponent(`${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_list`)}`;
    const order = [];
    const page = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, listUrl, gateways, null, {
        finishReads: async () => {
            order.push('finished');
        },
    });
    order.push('rendered');
    strict_1.default.deepEqual(order, ['finished', 'rendered']);
    strict_1.default.match(page.html, /data-data-state="empty"/);
    const changed = Object.assign(new Error('the policy changed'), {
        code: 'READ_SNAPSHOT_POLICY_CHANGED',
        name: 'ReadSnapshotPolicyChangedError',
    });
    await strict_1.default.rejects((0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, listUrl, gateways, null, {
        finishReads: async () => {
            throw changed;
        },
    }), (error) => error === changed);
    // A task step under a policy change is sent again by a fresh GET, its task
    // parameters dropped; it never reports a failure of what it committed.
    const server = (0, app_server_js_1.createSurfaceRuntimeServer)(entry, gateways, null, undefined, {
        readSnapshot: async (work) => {
            await work(async () => undefined);
            throw changed;
        },
    });
    const baseUrl = await listen(server);
    const post = (taskStage) => fetch(`${baseUrl}${listUrl}&taskToken=t`, {
        body: new URLSearchParams({
            compositionAction: 'northstar.fixture:action.x',
            taskStage,
            taskToken: 't',
        }).toString(),
        headers: {
            authorization: 'a',
            'content-type': 'application/x-www-form-urlencoded',
        },
        method: 'POST',
        redirect: 'manual',
    });
    try {
        // A Review commits nothing: the page is sent again by GET.
        const review = await post('prepare');
        strict_1.default.equal(review.status, 303);
        strict_1.default.equal(review.headers.get('location'), listUrl);
        // A Confirm may have committed: only the session's own retry is offered.
        const confirm = await post('confirm');
        strict_1.default.equal(confirm.status, 409);
        const notice = await confirm.text();
        strict_1.default.match(notice, /data-task-recovery/u);
        strict_1.default.match(notice, /name="taskToken" value="t"/u);
        strict_1.default.match(notice, /name="taskStage" value="retry"/u);
    }
    finally {
        await close(server);
    }
});
(0, node_test_1.default)('frozen Q0 outcomes and gateway failures render bounded safe states', async () => {
    const compiled = compileFixture();
    const policy = new RecordingPolicy('ALLOW');
    const view = await issuedView(runtimeEntry(compiled, policy, {
        a: identity(tenantA, environmentA, principalA),
    }), 'a');
    const operationMediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
    const operationGateway = new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, new InMemoryGenericExecutor(), operationMediation);
    const recordUrl = `/?surface=${encodeURIComponent(`${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_record`)}&record=${(0, node_crypto_1.randomUUID)()}`;
    const cases = [
        ['ambiguous', 'QUERY_AMBIGUOUS'],
        ['not-found', 'QUERY_NOT_FOUND'],
        ['unsupported', 'QUERY_UNSUPPORTED'],
    ];
    for (const [outcome, diagnostic] of cases) {
        const result = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, recordUrl, {
            operationGateway,
            operationMediation,
            queryGateway: fixedQueryGateway(outcome, []),
        });
        strict_1.default.equal(result.statusCode, 200);
        strict_1.default.match(result.html, new RegExp(diagnostic));
    }
    const empty = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, `/?surface=${encodeURIComponent(`${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_list`)}`, {
        operationGateway,
        operationMediation,
        queryGateway: fixedQueryGateway('exact', []),
    });
    strict_1.default.match(empty.html, /data-data-state="empty"/);
    const denied = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, recordUrl, {
        operationGateway,
        operationMediation,
        queryGateway: new semantic_query_gateway_js_1.SemanticQueryGateway(new RecordingPolicy('DENY'), new InMemoryGenericExecutor()),
    });
    strict_1.default.match(denied.html, /QUERY_PERMISSION_DENIED/);
    const unavailable = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, recordUrl, {
        operationGateway,
        operationMediation,
        queryGateway: new semantic_query_gateway_js_1.SemanticQueryGateway(new RecordingPolicy('ALLOW'), {
            async execute() {
                throw new Error('north_star_module.private_table');
            },
        }),
    });
    strict_1.default.match(unavailable.html, /QUERY_UNAVAILABLE/);
    strict_1.default.doesNotMatch(unavailable.html, /private_table|north_star_module/);
});
(0, node_test_1.default)('compiler-valid collection queries fail closed on singular surfaces', async () => {
    const definition = (0, definitions_js_1.ordinaryModuleV1)();
    strict_1.default.ok(Array.isArray(definition.surfaces));
    const form = definition.surfaces
        .map(asRecord)
        .find((surface) => surface.surfaceId === `${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_form`);
    strict_1.default.ok(form);
    asRecord(form.dataSource).targetId =
        `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_list`;
    const compiled = compileFixture(definition);
    const policy = new RecordingPolicy('ALLOW');
    const executor = new InMemoryGenericExecutor();
    const view = await issuedView(runtimeEntry(compiled, policy, {
        a: identity(tenantA, environmentA, principalA),
    }), 'a');
    const result = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, `/?surface=${encodeURIComponent(`${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_form`)}`, semanticGateways(policy, executor));
    strict_1.default.equal(result.statusCode, 422);
    strict_1.default.match(result.html, /INVALID_SURFACE_BINDING/);
    strict_1.default.equal(executor.queryCalls.length, 0);
});
(0, node_test_1.default)('human-confirmed forms render the authoritative operation read-back without a follow-up query', async () => {
    const definition = (0, definitions_js_1.ordinaryModuleV1)();
    strict_1.default.ok(Array.isArray(definition.operations));
    for (const operation of definition.operations.map(asRecord)) {
        if (operation.operationId ===
            `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_create` ||
            operation.operationId ===
                `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_update`) {
            operation.confirmation = 'humanRequired';
        }
    }
    const compiled = compileFixture(definition);
    const policy = new RecordingPolicy('ALLOW');
    const executor = new InMemoryGenericExecutor();
    let queryCalls = 0;
    const operationMediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
    const gateways = {
        operationGateway: new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, executor, operationMediation),
        operationMediation,
        queryGateway: new semantic_query_gateway_js_1.SemanticQueryGateway(policy, {
            async execute() {
                queryCalls += 1;
                throw new Error('follow-up query must not replace operation read-back');
            },
        }),
    };
    const view = await issuedView(runtimeEntry(compiled, policy, {
        a: identity(tenantA, environmentA, principalA),
    }), 'a');
    const formUrl = `/?surface=${encodeURIComponent(`${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_form`)}`;
    const initial = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, formUrl, gateways);
    strict_1.default.doesNotMatch(initial.html, /name="confirmed"/);
    strict_1.default.match(initial.html, /name="idempotencyKey"/);
    const createSubmission = {
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        operationId: `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_create`,
        recordId: (0, node_crypto_1.randomUUID)(),
        [`value:${definitions_js_1.FIXTURE_IDS.fieldIds.parentName}`]: 'Authoritative read-back',
    };
    const preview = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, formUrl, createSubmission, gateways);
    strict_1.default.equal(preview.statusCode, 200);
    strict_1.default.match(preview.html, /data-confirmation-step="preview"/);
    strict_1.default.match(preview.html, /Confirm Create/);
    strict_1.default.equal(executor.operationCalls.length, 0);
    strict_1.default.equal(hiddenValue(preview.html, 'idempotencyKey'), createSubmission.idempotencyKey);
    const createGrant = hiddenValue(preview.html, 'confirmationGrant');
    const created = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, formUrl, {
        ...createSubmission,
        confirmationGrant: createGrant,
    }, gateways);
    strict_1.default.equal(created.statusCode, 200);
    strict_1.default.match(created.html, /Authoritative read-back/);
    strict_1.default.doesNotMatch(created.html, /name="confirmed"/);
    strict_1.default.equal(queryCalls, 0);
    strict_1.default.equal(executor.operationCalls.length, 1);
    const createInput = asRecord(executor.operationCalls[0].input);
    const updateSubmission = {
        [`empty:${definitions_js_1.FIXTURE_IDS.fieldIds.parentName}`]: 'emptyText',
        expectedRevision: '1',
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        operationId: `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_update`,
        recordId: String(createInput.recordId),
        [`value:${definitions_js_1.FIXTURE_IDS.fieldIds.parentName}`]: 'Updated read-back',
    };
    const updatePreview = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, formUrl, updateSubmission, gateways);
    const updated = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, formUrl, {
        ...updateSubmission,
        confirmationGrant: hiddenValue(updatePreview.html, 'confirmationGrant'),
    }, gateways);
    strict_1.default.equal(updated.statusCode, 200);
    strict_1.default.match(updated.html, /Updated read-back/);
    strict_1.default.equal(queryCalls, 0);
    strict_1.default.equal(executor.operationCalls.length, 2);
});
const EVERY_KIND_FORM = `${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_form`;
(0, node_test_1.default)('Board facts and Map stops render calendar dates through the shared field formatter', async () => {
    const compiled = compileFixture((0, field_kinds_js_1.everyFieldKindModule)(), index_js_2.COMPILER_SEMANTIC_PROFILE_V2_VERSION);
    const view = await issuedView(runtimeEntry(compiled, new RecordingPolicy('ALLOW'), {
        a: identity(tenantA, environmentA, principalA),
    }), 'a');
    const record = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((surface) => surface.surfaceId === `${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_record`);
    const name = definitions_js_1.FIXTURE_IDS.fieldIds.parentName;
    const date = field_kinds_js_1.EVERY_KIND_FIELD_IDS.due;
    const row = {
        recordId: (0, node_crypto_1.randomUUID)(),
        entityId: definitions_js_1.FIXTURE_IDS.entityIds.parent,
        archived: false,
        revision: 1,
        values: {
            [name]: 'Visit',
            [date]: '2026-12-15T00:00:00.000Z',
            stage: 'open',
        },
    };
    const revisionId = (0, node_crypto_1.randomUUID)();
    const gateways = {
        queryGateway: {
            previewEligibility: async () => 'eligible',
            invoke: async () => ({
                outcome: 'exact',
                records: [row],
                boardCoverage: { revisionId, scanLimitReached: false },
                mapCoverage: {
                    revisionId,
                    pageSize: 20,
                    stops: [
                        {
                            recordId: row.recordId,
                            ordinal: 1,
                            group: null,
                            point: null,
                            provenance: 'User pin',
                        },
                    ],
                },
            }),
        },
    };
    const board = await (0, board_js_1.boardSlots)({
        view,
        surface: { label: 'Work board' },
        owner: {
            dataSourceQueryId: 'list',
            list: {
                columns: [],
                views: [{ viewId: 'all', label: 'All' }],
                filters: [],
                defaultSort: [],
            },
        },
        record,
        board: {
            revisionId,
            body: {
                grouping: { state: { fieldId: 'stage' }, moves: [] },
                listQuery: { queryId: 'list' },
                title: { fieldId: name },
                facts: [{ fieldId: date }],
            },
        },
        stages: [
            { stateId: 'open', label: 'Open' },
            { stateId: 'done', label: 'Done' },
        ],
        factLabel: () => 'Due',
        binding: { query: { maximumResultCount: 50 } },
        url: new URL('http://localhost/?view=all'),
        scope: {},
        company: null,
        gateways,
    });
    strict_1.default.match(board.columns, /<dt>Due<\/dt><dd>Dec 15, 2026<\/dd>/u);
    strict_1.default.match(board.savedViews, /aria-current="page"><span>All<\/span>/u);
    strict_1.default.match(board.stageSelector, /aria-current="true"><span>Open<\/span>/u);
    const map = await (0, map_view_js_1.readMapSlots)(view, {
        label: 'Work map',
        map: {
            revisionId,
            body: {
                recordSurfaceId: record.surfaceId,
                defaultScope: { kind: 'collection' },
                label: { fieldId: date },
            },
        },
    }, [record], new URL('http://localhost/'), {}, 'company', gateways, (id) => '/?record=' + id);
    strict_1.default.match(map.stopList, />1\. Dec 15, 2026<\/a>/u);
    strict_1.default.doesNotMatch(board.columns + map.stopList, /2026-12-15T00:00:00/u);
});
async function everyKindFormHtml(compilerSemanticProfileVersion, seed) {
    const compiled = compileFixture((0, field_kinds_js_1.everyFieldKindModule)(), compilerSemanticProfileVersion);
    const policy = new RecordingPolicy('ALLOW');
    const executor = new InMemoryGenericExecutor();
    const recordId = seed?.(executor);
    const view = await issuedView(runtimeEntry(compiled, policy, {
        a: identity(tenantA, environmentA, principalA),
    }), 'a');
    const url = `/?surface=${encodeURIComponent(EVERY_KIND_FORM)}${recordId ? `&record=${encodeURIComponent(recordId)}` : ''}`;
    const rendered = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, url, semanticGateways(policy, executor));
    strict_1.default.equal(rendered.statusCode, 200);
    return rendered.html;
}
function controlFor(html, fieldId) {
    const form = html.slice(html.indexOf('<div class="form-fields">'));
    const opening = form.indexOf(`name="value:${fieldId}"`);
    strict_1.default.notEqual(opening, -1, `${fieldId} has no control in the rendered form`);
    const start = form.lastIndexOf('<label>', opening);
    const end = form.indexOf('</label>', opening);
    strict_1.default.ok(start !== -1 && end !== -1, `${fieldId} control is not in a label`);
    return form.slice(start, end);
}
/**
 * The admission the packet owes: every kind the reader recognises renders the
 * control its type calls for, on ONE form, from a real compile.
 *
 * Read per field rather than over the whole document -- `controlFor` slices the
 * one `<label>` that owns the field's name -- so a single correct control
 * elsewhere on the page cannot satisfy another field's assertion.
 */
(0, node_test_1.default)('a v2 form renders the control each canonical field kind calls for', async () => {
    const html = await everyKindFormHtml(index_js_2.COMPILER_SEMANTIC_PROFILE_V2_VERSION);
    const expected = [
        [field_kinds_js_1.EVERY_KIND_FIELD_IDS.due, /<input type="date" /],
        [field_kinds_js_1.EVERY_KIND_FIELD_IDS.count, /<input type="number" inputmode="numeric" /],
        [field_kinds_js_1.EVERY_KIND_FIELD_IDS.price, /<input type="number" inputmode="decimal" /],
        [
            definitions_js_1.FIXTURE_IDS.fieldIds.parentAmount,
            /<input type="number" inputmode="decimal" /,
        ],
        [field_kinds_js_1.EVERY_KIND_FIELD_IDS.weight, /<input type="number" inputmode="decimal" /],
        [field_kinds_js_1.EVERY_KIND_FIELD_IDS.active, /<select /],
        [definitions_js_1.FIXTURE_IDS.fieldIds.parentName, /<input type="text" /],
        [field_kinds_js_1.EVERY_KIND_FIELD_IDS.grade, /<select /],
        [field_kinds_js_1.EVERY_KIND_FIELD_IDS.region, /<input [^>]*list="/],
    ];
    for (const [fieldId, control] of expected) {
        strict_1.default.match(controlFor(html, fieldId), control, fieldId);
    }
    // The blank option is what keeps a select from posting its first option for a
    // field the record never had a value for.
    strict_1.default.match(controlFor(html, field_kinds_js_1.EVERY_KIND_FIELD_IDS.grade), /<select [^>]*><option value=""><\/option>/);
});
/**
 * The correction a review blocked this packet for. A control that cannot express
 * the field's declared domain destroys the value before `U7` can normalise it,
 * so the discriminants have to reach the renderer and the renderer has to use
 * them.
 */
(0, node_test_1.default)('a temporal control admits its declared precision and timezone semantics', async () => {
    const html = await everyKindFormHtml(index_js_2.COMPILER_SEMANTIC_PROFILE_V2_VERSION);
    // A time input defaults to a 60-second step and silently refuses 12:34:56.
    // Two fields of one kind differing ONLY in declared precision must differ here.
    strict_1.default.match(controlFor(html, definitions_js_1.FIXTURE_IDS.fieldIds.parentLocalTime), /<input type="time" step="1" /);
    strict_1.default.match(controlFor(html, field_kinds_js_1.EVERY_KIND_FIELD_IDS.preciseTime), /<input type="time" step="0\.001" /);
    // `datetime-local` is local time with no timezone information, so neither a
    // utcInstant's `Z` nor a real offset survives it. Refused BY NAME, with the
    // declared domain on the element, and the carrier left lossless.
    for (const [fieldId, semantics, precision] of [
        [definitions_js_1.FIXTURE_IDS.fieldIds.parentUtcInstant, 'utcInstant', 'millisecond'],
        [field_kinds_js_1.EVERY_KIND_FIELD_IDS.offsetMoment, 'offsetDateTime', 'second'],
    ]) {
        const control = controlFor(html, fieldId);
        strict_1.default.match(control, /<input type="text" /, fieldId);
        strict_1.default.doesNotMatch(control, /type="datetime-local"/u, fieldId);
        strict_1.default.match(control, /data-refused-control="datetime-local"/u, fieldId);
        strict_1.default.match(control, new RegExp(`data-timezone-semantics="${semantics}"`, 'u'), fieldId);
        strict_1.default.match(control, new RegExp(`data-precision="${precision}"`, 'u'), fieldId);
    }
});
/**
 * An optional boolean has THREE states and a checkbox has two. The first cut
 * rendered a checkbox beside a hidden `value="false"`, so `null`, absent and
 * `false` all rendered unchecked and all posted `"false"` -- an unrelated edit
 * on the same form rewrote a stored `null` to `false`, upstream of anywhere
 * `U7` could recover it.
 */
(0, node_test_1.default)('an optional boolean keeps its three states distinguishable', async () => {
    const seeded = async (value) => controlFor(await everyKindFormHtml(index_js_2.COMPILER_SEMANTIC_PROFILE_V2_VERSION, (executor) => executor.seedValues(tenantA, value === undefined ? {} : { [field_kinds_js_1.EVERY_KIND_FIELD_IDS.active]: value })), field_kinds_js_1.EVERY_KIND_FIELD_IDS.active);
    const absent = await seeded(undefined);
    const explicitNull = await seeded(null);
    const no = await seeded(false);
    const yes = await seeded(true);
    // No hidden sibling anywhere: nothing posts a value the record did not have.
    for (const control of [absent, explicitNull, no, yes]) {
        strict_1.default.doesNotMatch(control, /type="hidden"/u);
        strict_1.default.doesNotMatch(control, /type="checkbox"/u);
        strict_1.default.match(control, /<select [^>]*><option value=""><\/option>/u);
    }
    // Absent and null both select the blank; false and true select their own.
    strict_1.default.doesNotMatch(absent, /selected/u);
    strict_1.default.doesNotMatch(explicitNull, /selected/u);
    strict_1.default.match(no, /<option value="false" selected>No<\/option>/u);
    strict_1.default.doesNotMatch(no, /<option value="true" selected>/u);
    strict_1.default.match(yes, /<option value="true" selected>Yes<\/option>/u);
    strict_1.default.doesNotMatch(yes, /<option value="false" selected>/u);
});
/** The browser's own submission of a rendered form: every named control. */
function submissionOf(html) {
    const form = html.slice(html.indexOf('<form id="surface-record-form"'), html.indexOf('</form>', html.indexOf('<form id="surface-record-form"')));
    const posted = {};
    for (const [tag] of form.matchAll(/<(?:input|select|textarea)\b[^>]*>/gu)) {
        const name = /\bname="([^"]+)"/u.exec(tag)?.[1];
        if (!name)
            continue;
        if (tag.startsWith('<select')) {
            const rest = form.slice(form.indexOf(tag));
            const options = rest.slice(0, rest.indexOf('</select>'));
            posted[name] =
                /<option value="([^"]*)" selected>/u.exec(options)?.[1] ??
                    /<option value="([^"]*)"/u.exec(options)?.[1] ??
                    '';
        }
        else if (tag.startsWith('<textarea')) {
            posted[name] = '';
        }
        else if (/type="checkbox"/u.test(tag)) {
            if (/\bchecked\b/u.test(tag))
                posted[name] = /\bvalue="([^"]*)"/u.exec(tag)?.[1] ?? 'on';
        }
        else {
            posted[name] = /\bvalue="([^"]*)"/u.exec(tag)?.[1] ?? '';
        }
    }
    return posted;
}
/** UX-FORM-QUIET: one harness for rendering and submitting the every-kind form. */
async function everyKindForm(executor = new InMemoryGenericExecutor()) {
    const compiled = compileFixture((0, field_kinds_js_1.everyFieldKindModule)(), index_js_2.COMPILER_SEMANTIC_PROFILE_V2_VERSION);
    const policy = new RecordingPolicy('ALLOW');
    const view = await issuedView(runtimeEntry(compiled, policy, {
        a: identity(tenantA, environmentA, principalA),
    }), 'a');
    const gateways = semanticGateways(policy, executor);
    const url = (recordId) => `/?surface=${encodeURIComponent(EVERY_KIND_FORM)}${recordId ? `&record=${encodeURIComponent(recordId)}` : ''}`;
    return { executor, gateways, url, view };
}
(0, node_test_1.default)('UX-FORM-QUIET: a create form shows only its fields; blank handling, required marking and the primary action are platform behaviour', async () => {
    const html = await everyKindFormHtml(index_js_2.COMPILER_SEMANTIC_PROFILE_V2_VERSION);
    strict_1.default.doesNotMatch(html, /is blank|Leave unchanged|Clear stored value/u);
    strict_1.default.doesNotMatch(html, /<select name="empty:/u);
    strict_1.default.doesNotMatch(html, /key-fact-grid|Create a record/u);
    strict_1.default.match(html, /<h2>Details<\/h2>/u);
    // Every companion still travels -- hidden, and stating nothing.
    const companions = [...html.matchAll(/<[^>]*name="empty:[^"]+"[^>]*>/gu)];
    strict_1.default.ok(companions.length > 0);
    for (const [tag] of companions)
        strict_1.default.match(tag, /^<input type="hidden" [^>]*value="nothing"/u, tag);
    const name = controlFor(html, definitions_js_1.FIXTURE_IDS.fieldIds.parentName);
    strict_1.default.match(name, /<input type="text"[^>]* required /u);
    strict_1.default.match(name, /<span class="form-field__required" aria-hidden="true"><\/span>/u);
    strict_1.default.doesNotMatch(controlFor(html, field_kinds_js_1.EVERY_KIND_FIELD_IDS.due), /required|form-field__required/u);
});
(0, node_test_1.default)('FORMS-UX-1: a record form carries a required legend and an id per field, and shows no error until a save is refused', async () => {
    const html = await everyKindFormHtml(index_js_2.COMPILER_SEMANTIC_PROFILE_V2_VERSION);
    strict_1.default.match(html, /<p class="form-legend" data-form-required-legend>\* Required<\/p>/u);
    const ids = [
        ...html.matchAll(/<div class="form-field" id="(form-field-\d+)"(?: data-fillable="[^"]+")?>/gu),
    ].map((match) => match[1]);
    strict_1.default.ok(ids.length > 1);
    strict_1.default.equal(new Set(ids).size, ids.length);
    // No refusal: no summary, no inline error, no description on a valid field.
    strict_1.default.doesNotMatch(html, /data-form-error-summary|data-field-error/u);
});
(0, node_test_1.default)('FORMS-UX-1 round 2: a form laid out in two or more sections lists them, marks the one holding a refused field, and offers the phone a jump menu', () => {
    strict_1.default.equal((0, component_registry_js_1.renderFormSectionNavigation)([{ fieldIds: ['a'], label: 'Only' }], new Set()), '', 'one section needs no list');
    const html = (0, component_registry_js_1.renderFormSectionNavigation)([
        { fieldIds: ['a', 'b'], label: 'Basics' },
        { fieldIds: ['c'], label: 'Money & terms' },
    ], new Set(['c']));
    strict_1.default.match(html, /<nav class="form-sections" aria-label="Sections" data-form-sections>/u);
    strict_1.default.match(html, /<a href="#form-section-1">Basics<\/a>/u);
    strict_1.default.match(html, /<a href="#form-section-2" data-section-problem>Money &amp; terms<span class="sr-only"> \(has a problem\)<\/span><\/a>/u);
    strict_1.default.match(html, /<label class="form-sections__jump" hidden>Jump to section <select data-form-section-jump><option value="form-section-1">Basics<\/option><option value="form-section-2">Money &amp; terms \(has a problem\)<\/option><\/select><\/label>/u);
});
(0, node_test_1.default)('UX-FORM-QUIET: an update offers Clear only for a stored value the box cannot show, and preserves it', async () => {
    const html = await everyKindFormHtml(index_js_2.COMPILER_SEMANTIC_PROFILE_V2_VERSION, (executor) => executor.seedValues(tenantA, {
        [definitions_js_1.FIXTURE_IDS.fieldIds.parentName]: 'Stored name',
        [field_kinds_js_1.EVERY_KIND_FIELD_IDS.due]: '2026-03-04',
        [field_kinds_js_1.EVERY_KIND_FIELD_IDS.count]: 'not a number',
    }));
    const companion = (fieldId) => html.slice(html.indexOf(`name="value:${fieldId}"`), html.indexOf('<div class="form-field', html.indexOf(`name="value:${fieldId}"`)));
    // A value the box shows: emptying the box is what clears it.
    const due = companion(field_kinds_js_1.EVERY_KIND_FIELD_IDS.due);
    strict_1.default.match(due, /<input type="hidden" name="empty:[^"]+" value="clear" data-empty-intent-for=/u);
    strict_1.default.doesNotMatch(due, /<details/u);
    // An unavailable stored value: disclosed, and the default keeps it.
    const count = companion(field_kinds_js_1.EVERY_KIND_FIELD_IDS.count);
    strict_1.default.match(count, /data-unavailable-value-for=/u);
    strict_1.default.match(count, /<details class="form-empty-intent"><summary>Clear<\/summary>.*<select name="empty:[^"]+" data-empty-intent-for="[^"]+"[^>]*><option value="nothing" selected>Leave unchanged<\/option><option value="clear">Clear stored value<\/option><\/select>/u);
    // Nothing stored: only the hidden companion.
    strict_1.default.match(companion(field_kinds_js_1.EVERY_KIND_FIELD_IDS.weight), /<input type="hidden" name="empty:[^"]+" value="nothing" data-empty-intent-for=/u);
    strict_1.default.doesNotMatch(companion(field_kinds_js_1.EVERY_KIND_FIELD_IDS.weight), /<details/u);
    // Required text the box shows: emptied, it is refused by name.
    const name = companion(definitions_js_1.FIXTURE_IDS.fieldIds.parentName);
    strict_1.default.match(name, /<input type="hidden" name="empty:[^"]+" value="emptyText"/u);
    strict_1.default.doesNotMatch(name, /<select/u);
    strict_1.default.match(controlFor(html, definitions_js_1.FIXTURE_IDS.fieldIds.parentName), / required/u);
});
(0, node_test_1.default)('UX-FORM-QUIET: a required text field blank on create is refused beside the field and nothing is invoked', async () => {
    const { executor, gateways, url, view } = await everyKindForm();
    const page = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, url(), gateways);
    const submission = submissionOf(page.html);
    submission[`value:${definitions_js_1.FIXTURE_IDS.fieldIds.parentNotes}`] = 'Typed notes';
    for (const blank of ['', '   ']) {
        const refused = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, url(), {
            ...submission,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            [`value:${definitions_js_1.FIXTURE_IDS.fieldIds.parentName}`]: blank,
        }, gateways);
        strict_1.default.equal(refused.statusCode, 422, JSON.stringify(blank));
        strict_1.default.match(refused.html, /data-form-validation-refusal>Form input invalid\./u);
        const name = controlFor(refused.html, definitions_js_1.FIXTURE_IDS.fieldIds.parentName);
        strict_1.default.match(name, /aria-invalid="true"/u);
        // The field names its own inline message first, then the page banner.
        strict_1.default.match(name, /aria-describedby="form-field-\d+-error record-form-validation"/u);
        const fieldBlock = refused.html.slice(refused.html.lastIndexOf('<div class="form-field"', refused.html.indexOf(name)));
        strict_1.default.match(fieldBlock, /<p class="field-error" id="form-field-\d+-error" data-field-error><span class="sr-only">Error: <\/span>Enter a value for [^<]+\.<\/p>/u);
        // The summary links to the field and sits above the form.
        strict_1.default.match(refused.html, /<div class="error-summary" tabindex="-1"[^>]*data-form-error-summary><h2[^>]*>There is a problem<\/h2><ul><li><a href="#form-field-\d+">Enter a value for [^<]+\.<\/a><\/li><\/ul><\/div>/u);
        // The other values the user typed come back.
        strict_1.default.match(refused.html, /value="Typed notes"/u);
    }
    strict_1.default.equal(executor.operationCalls.length, 0);
});
(0, node_test_1.default)('UX-FORM-QUIET: blank optional on create stores nothing; an emptied box clears, also after a refused save', async () => {
    const { executor, gateways, url, view } = await everyKindForm();
    const page = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, url(), gateways);
    const created = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, url(), {
        ...submissionOf(page.html),
        [`value:${definitions_js_1.FIXTURE_IDS.fieldIds.parentName}`]: 'Quiet create',
    }, gateways);
    strict_1.default.equal(created.statusCode, 200, created.html.slice(0, 400));
    const createInput = asRecord(executor.operationCalls.at(-1).input);
    strict_1.default.equal(Object.hasOwn(asRecord(createInput.values), field_kinds_js_1.EVERY_KIND_FIELD_IDS.due), false);
    let recordId = executor.seedValues(tenantA, {
        [definitions_js_1.FIXTURE_IDS.fieldIds.parentName]: 'Stored name',
        [field_kinds_js_1.EVERY_KIND_FIELD_IDS.due]: '2026-03-04',
    });
    let editing = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, url(recordId), gateways);
    let base = submissionOf(editing.html);
    strict_1.default.equal(base[`empty:${field_kinds_js_1.EVERY_KIND_FIELD_IDS.due}`], 'clear');
    const update = async (extra) => {
        const result = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, url(recordId), { ...base, idempotencyKey: (0, node_crypto_1.randomUUID)(), ...extra }, gateways);
        strict_1.default.equal(result.statusCode, 200, result.html.slice(0, 400));
        return asRecord(asRecord(executor.operationCalls.at(-1).input).patch);
    };
    // Untouched, the date is sent as it is; what was never filled in is not.
    const same = await update({});
    strict_1.default.equal(same[field_kinds_js_1.EVERY_KIND_FIELD_IDS.due], '2026-03-04');
    strict_1.default.equal(Object.hasOwn(same, field_kinds_js_1.EVERY_KIND_FIELD_IDS.count), false);
    const blankDue = { [`value:${field_kinds_js_1.EVERY_KIND_FIELD_IDS.due}`]: '' };
    strict_1.default.equal((await update(blankDue))[field_kinds_js_1.EVERY_KIND_FIELD_IDS.due], null);
    // A required text that is emptied is refused beside the field, and what was
    // emptied with it is still emptied when the form is sent again.
    recordId = executor.seedValues(tenantA, {
        [definitions_js_1.FIXTURE_IDS.fieldIds.parentName]: 'Stored name',
        [field_kinds_js_1.EVERY_KIND_FIELD_IDS.due]: '2026-03-05',
    });
    editing = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, url(recordId), gateways);
    base = submissionOf(editing.html);
    const calls = executor.operationCalls.length;
    const refused = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, url(recordId), {
        ...base,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        ...blankDue,
        [`value:${definitions_js_1.FIXTURE_IDS.fieldIds.parentName}`]: '',
    }, gateways);
    strict_1.default.equal(refused.statusCode, 422);
    strict_1.default.match(refused.html, /data-field-error>.*Enter a value for /u);
    strict_1.default.equal(executor.operationCalls.length, calls);
    const again = submissionOf(refused.html);
    strict_1.default.equal(again[`value:${field_kinds_js_1.EVERY_KIND_FIELD_IDS.due}`], '');
    const cleared = await update({
        ...again,
        [`value:${definitions_js_1.FIXTURE_IDS.fieldIds.parentName}`]: 'Stored name',
    });
    strict_1.default.equal(cleared[field_kinds_js_1.EVERY_KIND_FIELD_IDS.due], null);
});
// SCREENS-JOIN-1: every way out of a refused edit leads to the edit of its
// record, whoever refused it; the form's own address names no record.
for (const [name, details, drawnAgain] of [
    ['MODULE_RECORD_KEPT', {}, true],
    ['MODULE_TRANSITION_GUARD_REFUSED', {}, true],
    [
        'MODULE_FIELD_VALUE_INVALID',
        {
            subjectId: field_kinds_js_1.EVERY_KIND_FIELD_IDS.due,
            details: { reason: 'DATE_TIME_NONEXISTENT' },
        },
        true,
    ],
    ['MODULE_POSTED_VALUE_FROZEN', {}, false],
])
    (0, node_test_1.default)(`SCREENS-JOIN-1: a refused edit is never a new record (${name})`, async () => {
        const words = 'This one stays as it is.';
        const executor = new InMemoryGenericExecutor(Object.assign(new Error(words), {
            name: 'ModuleRuntimeInterpreterError',
            code: name,
            ...details,
        }));
        const { gateways, url, view } = await everyKindForm(executor);
        const recordId = executor.seedValues(tenantA, {
            [definitions_js_1.FIXTURE_IDS.fieldIds.parentName]: 'Stored name',
        });
        const page = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, url(recordId), gateways);
        const action = /<form id="surface-record-form"[^>]* action="([^"]*)"/u
            .exec(page.html)[1]
            .replaceAll('&amp;', '&');
        strict_1.default.doesNotMatch(action, /record=/u);
        const posted = {
            ...submissionOf(page.html),
            [`value:${definitions_js_1.FIXTURE_IDS.fieldIds.parentName}`]: 'Typed name',
            rowList: 'surface=somewhere',
        };
        const refused = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, action, posted, gateways);
        strict_1.default.equal(refused.statusCode, 422);
        strict_1.default.ok(refused.html.includes(words), refused.html.slice(0, 600));
        const back = /<a class="secondary-action" href="([^"]*)">Back</u.exec(refused.html)?.[1];
        strict_1.default.equal(back === undefined, drawnAgain);
        const again = submissionOf(drawnAgain
            ? refused.html
            : (await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, back.replaceAll('&amp;', '&'), gateways)).html);
        for (const one of ['recordId', 'operationId', 'expectedRevision'])
            strict_1.default.equal(again[one], posted[one], one);
        if (drawnAgain) {
            strict_1.default.equal(again[`value:${definitions_js_1.FIXTURE_IDS.fieldIds.parentName}`], 'Typed name');
            strict_1.default.equal(again.rowList, posted.rowList);
        }
    });
(0, node_test_1.default)('SCREENS-JOIN-1: Cancel on what an edit also changes leads to the edit of its record', async () => {
    const executor = new InMemoryGenericExecutor(new record_follows_js_1.RecordFollowsReview([{ text: 'Two other records follow.' }], false));
    const { gateways, url, view } = await everyKindForm(executor);
    const recordId = executor.seedValues(tenantA, {
        [definitions_js_1.FIXTURE_IDS.fieldIds.parentName]: 'Stored name',
    });
    const page = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, url(recordId), gateways);
    const asked = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, url(), submissionOf(page.html), gateways);
    strict_1.default.match(asked.html, /Two other records follow/u);
    const cancel = /href="([^"]*)">Cancel</u.exec(asked.html)[1];
    const back = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, cancel.replaceAll('&amp;', '&'), gateways);
    strict_1.default.equal(submissionOf(back.html).recordId, recordId);
});
(0, node_test_1.default)('SCREENS-UPGRADE-1: a greyed-out field is sent as it is, and the page saves', async () => {
    const f = await orderEntryWitness(false, (source) => {
        const targets = (0, presentation_revision_js_1.presentationTargets)(source);
        const page = targets.find((one) => one.page && one.label === 'Item detail');
        const { kind, ...presentation } = (0, presentation_revision_js_1.presentationMember)(targets, {
            kind: 'addPresentationRevision',
            surface: page.surfaceId,
            rules: [
                {
                    target: 'field',
                    part: 'northstar.app:field.item_description',
                    when: {
                        schemaVersion: 'v6',
                        kind: 'required',
                        operand: {
                            schemaVersion: 'v6',
                            kind: 'field',
                            fieldId: 'northstar.app:field.item_name',
                            select: 'value',
                        },
                    },
                    effect: 'disable',
                    reason: 'Agreed with the maker',
                },
            ],
        });
        strict_1.default.equal(kind, 'addPresentationRevision');
        Object.assign(source.surfaces.find((one) => one.surfaceId === page.surfaceId), { presentation });
    });
    const id = (local) => `${f.ns}:field.item_${local}`;
    const record = f.executor.seed('item', {
        [id('name')]: 'Bracket',
        [id('sku')]: 'BRK-1',
        [id('base_unit')]: 'EA',
        [id('description')]: 'Kept in aisle 4',
    });
    const url = `/?${new URLSearchParams({ surface: `${f.ns}:surface.item_form`, record: String(record) })}`;
    const page = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, url, f.gateways);
    strict_1.default.match(page.html, /data-field-off>Greyed out: Agreed with/u);
    const posted = submissionOf(page.html);
    strict_1.default.equal(posted[`value:${id('description')}`], 'Kept in aisle 4');
    const saved = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, url, posted, f.gateways);
    strict_1.default.equal(saved.statusCode, 200, saved.html.slice(0, 400));
});
(0, node_test_1.default)('a capability command is artifact-bound, render-minted, and deliberately confirmed', async () => {
    const definition = (0, definitions_js_1.ordinaryModuleV1)();
    const capabilityId = `${definitions_js_1.FIXTURE_IDS.namespace}:capability.post`;
    const operationId = `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_post`;
    strict_1.default.ok(Array.isArray(definition.capabilityRequirements));
    definition.capabilityRequirements.push({
        capabilityId,
        capabilityVersion: 1,
        declaredEffects: ['appendFact'],
        kind: 'capabilityRequirement',
        requiredProjections: ['operation', 'surface', 'verification'],
        schemaVersion: 'v3',
        supportStatus: 'supported',
    });
    strict_1.default.ok(Array.isArray(definition.permissions));
    definition.permissions.push({
        action: 'transition',
        kind: 'permissionDefinition',
        label: 'Post master',
        lifecycle: 'active',
        permissionId: `${definitions_js_1.FIXTURE_IDS.namespace}:permission.master_post`,
        resource: {
            kind: 'entityReference',
            schemaVersion: 'v3',
            targetId: definitions_js_1.FIXTURE_IDS.entityIds.parent,
        },
        schemaVersion: 'v3',
    });
    strict_1.default.ok(Array.isArray(definition.operations));
    definition.operations.push({
        confirmation: 'humanRequired',
        effect: {
            capability: {
                kind: 'capabilityReference',
                schemaVersion: 'v3',
                targetId: capabilityId,
            },
            kind: 'registeredCapabilityEffect',
            schemaVersion: 'v3',
        },
        kind: 'operationDefinition',
        module: {
            kind: 'moduleReference',
            schemaVersion: 'v3',
            targetId: definitions_js_1.FIXTURE_IDS.moduleId,
        },
        operationId,
        permission: {
            kind: 'permissionReference',
            schemaVersion: 'v3',
            targetId: `${definitions_js_1.FIXTURE_IDS.namespace}:permission.master_post`,
        },
        precondition: {
            field: {
                kind: 'fieldReference',
                schemaVersion: 'v3',
                targetId: definitions_js_1.FIXTURE_IDS.fieldIds.parentName,
            },
            kind: 'fieldComparisonPredicate',
            operator: 'equals',
            schemaVersion: 'v3',
            value: { kind: 'textValue', schemaVersion: 'v3', value: 'Draft' },
        },
        readBack: {
            kind: 'queryReference',
            schemaVersion: 'v3',
            targetId: `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_get`,
        },
        schemaVersion: 'v3',
        tier: 'o1',
    });
    strict_1.default.ok(Array.isArray(definition.surfaces));
    const recordSurface = definition.surfaces
        .map(asRecord)
        .find((surface) => surface.surfaceId === `${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_record`);
    strict_1.default.ok(recordSurface && Array.isArray(recordSurface.slots));
    recordSurface.label = 'Master detail';
    recordSurface.slots.push({
        content: {
            kind: 'opaqueSurfaceContentReference',
            schemaVersion: 'v3',
            targetId: `${definitions_js_1.FIXTURE_IDS.namespace}:capability.standard_surface_content`,
        },
        kind: 'surfaceSlot',
        orderKey: 20,
        schemaVersion: 'v3',
        slot: 'commandBar',
        slotId: `${definitions_js_1.FIXTURE_IDS.namespace}:slot.master_record_command_bar`,
    });
    const compiled = compileFixture(definition);
    const policy = new RecordingPolicy('ALLOW');
    const executor = new InMemoryGenericExecutor();
    const recordId = executor.seed(tenantA, 'Draft');
    const gateways = semanticGateways(policy, executor);
    const entry = runtimeEntry(compiled, policy, {
        a: identity(tenantA, environmentA, principalA),
    });
    const view = await issuedView(entry, 'a');
    const recordUrl = `/?surface=${encodeURIComponent(`${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_record`)}&record=${encodeURIComponent(recordId)}`;
    const rendered = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, recordUrl, gateways);
    strict_1.default.match(rendered.html, new RegExp(`data-capability-id="${capabilityId}"`));
    // LOOP-1: the command is its button alone, no developer sentence.
    strict_1.default.doesNotMatch(rendered.html, /Draft staged\./);
    const renderedKey = hiddenValue(rendered.html, 'idempotencyKey');
    strict_1.default.match(renderedKey, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u);
    const preview = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, recordUrl, {
        expectedRevision: '1',
        idempotencyKey: renderedKey,
        operationId,
        recordId,
    }, gateways);
    strict_1.default.equal(preview.statusCode, 200);
    strict_1.default.match(preview.html, /data-confirmation-step="preview"/);
    strict_1.default.match(preview.html, /data-predicted-effects="registered-capability"/);
    // SMALL-CURES-1: the page a person says yes on carries no code.
    strict_1.default.ok(!preview.html.includes(capabilityId));
    strict_1.default.match(preview.html, /<p class="eyebrow">Master<\/p>/u);
    strict_1.default.match(preview.html, /<p>Check the details, then confirm\.<\/p>/u);
    strict_1.default.match(preview.html, /<button class="primary-action" type="submit">Confirm /u);
    const escapedUrl = recordUrl.replaceAll('&', '&amp;');
    strict_1.default.ok(preview.html.includes(`<form method="post" action="${escapedUrl}">`));
    const cancel = /<a class="secondary-action" href="([^"]+)">Cancel<\/a>/u.exec(preview.html);
    strict_1.default.equal(cancel?.[1], escapedUrl);
    strict_1.default.equal(hiddenValue(preview.html, 'idempotencyKey'), renderedKey);
    strict_1.default.equal(hiddenValue(preview.html, 'recordId'), recordId);
    strict_1.default.equal(hiddenValue(preview.html, 'operationId'), operationId);
    strict_1.default.equal(hiddenValue(preview.html, 'expectedRevision'), '1');
    strict_1.default.ok(hiddenValue(preview.html, 'confirmationGrant'));
    const server = (0, app_server_js_1.createSurfaceRuntimeServer)(entry, gateways);
    try {
        const base = await listen(server);
        const returned = await fetch(new URL(cancel[1].replaceAll('&amp;', '&'), base), {
            headers: { authorization: 'a' },
        });
        strict_1.default.equal(returned.status, 200);
        const html = await returned.text();
        strict_1.default.match(html, /data-surface-archetype="record"/u);
        strict_1.default.doesNotMatch(html, /data-confirmation-step=/u);
    }
    finally {
        server.close();
    }
    strict_1.default.equal(executor.operationCalls.length, 0);
});
const CHILD_FORM_SURFACE = `${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_role_form`;
const DIVERGENT_CHILD_FORM_SURFACE = `${definitions_js_1.FIXTURE_IDS.namespace}:surface.rfq_assignment_form`;
const CHILD_CREATE_OPERATION = `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_role_create`;
const CHILD_UPDATE_OPERATION = `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_role_update`;
const REQUIRED_RELATION_ID = `${definitions_js_1.FIXTURE_IDS.namespace}:relation.master_role_parent`;
function fixtureWithRefusingChildUpdate() {
    const definition = fixtureWithChildFormAnatomy();
    strict_1.default.ok(Array.isArray(definition.operations));
    const update = definition.operations.find((operation) => operation.operationId === CHILD_UPDATE_OPERATION);
    strict_1.default.ok(update, 'the fixture must contribute a child update operation');
    strict_1.default.equal(update.precondition, undefined, 'the refusal specimen must vary only the update precondition');
    update.precondition = {
        field: {
            kind: 'fieldReference',
            schemaVersion: 'v3',
            targetId: definitions_js_1.FIXTURE_IDS.fieldIds.childRole,
        },
        kind: 'fieldComparisonPredicate',
        operator: 'equals',
        schemaVersion: 'v3',
        value: {
            kind: 'textValue',
            schemaVersion: 'v3',
            value: definitions_js_1.FIXTURE_IDS.optionIds.buyer,
        },
    };
    return definition;
}
function fixtureWithChildFormAnatomy() {
    const definition = (0, definitions_js_1.ordinaryModuleV1)();
    strict_1.default.ok(Array.isArray(definition.surfaces));
    const form = definition.surfaces
        .map(asRecord)
        .find((surface) => surface.surfaceId === CHILD_FORM_SURFACE);
    strict_1.default.ok(form && Array.isArray(form.slots));
    strict_1.default.equal(form.slots.length, 1, 'the baseline fixture must isolate the sections-only survivor');
    const section = asRecord(form.slots[0]);
    form.slots = [
        ['breadcrumb', 10],
        ['titleStatus', 20],
        ['commandBar', 30],
        ['keyFacts', 40],
        ['sections', 50],
    ].map(([slot, orderKey]) => ({
        ...structuredClone(section),
        orderKey,
        slot,
        slotId: `${definitions_js_1.FIXTURE_IDS.namespace}:slot.master_role_form_${String(orderKey)}`,
    }));
    return definition;
}
function fixtureWithDivergentChildForm() {
    const definition = fixtureWithChildFormAnatomy();
    strict_1.default.ok(Array.isArray(definition.surfaces));
    const form = definition.surfaces
        .map(asRecord)
        .find((surface) => surface.surfaceId === CHILD_FORM_SURFACE);
    strict_1.default.ok(form);
    form.label = 'RFQ & R&D assignment form';
    form.surfaceId = DIVERGENT_CHILD_FORM_SURFACE;
    return definition;
}
(0, node_test_1.default)('a required relation renders a complete target list as a native picker', async () => {
    const compiled = compileFixture(fixtureWithDivergentChildForm());
    const policy = new RecordingPolicy('ALLOW');
    const executor = new InMemoryGenericExecutor();
    const parentRecordId = executor.seed(tenantA, 'Northwind supplier');
    const view = await issuedView(runtimeEntry(compiled, policy, {
        a: identity(tenantA, environmentA, principalA),
    }), 'a');
    const rendered = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, `/?surface=${encodeURIComponent(DIVERGENT_CHILD_FORM_SURFACE)}`, semanticGateways(policy, executor));
    strict_1.default.equal(rendered.statusCode, 200);
    strict_1.default.match(rendered.html, /<form id="surface-record-form"/u);
    strict_1.default.match(rendered.html, new RegExp(`<select name="relation:${REQUIRED_RELATION_ID}"[^>]* required>`, 'u'));
    strict_1.default.match(rendered.html, /<span>Parent<\/span><select/u);
    strict_1.default.doesNotMatch(rendered.html, /Master role parent|RFQ R&amp;D assignment parent/u);
    strict_1.default.match(rendered.html, new RegExp(`<option value="${parentRecordId}">Northwind supplier</option>`, 'u'));
    // FORMS-UX-1: a record form carries the one shared client script (its
    // Saving state, messages and unsaved-changes prompt) and nothing inline.
    strict_1.default.equal((rendered.html.match(/<script\b/giu) ?? []).length, 1);
    strict_1.default.doesNotMatch(rendered.html, /\son[a-z]+=/iu);
});
(0, node_test_1.default)('a scoped target list receives the selected entity under its own declared operand', async () => {
    const compiled = compileFixture();
    const policy = new RecordingPolicy('ALLOW');
    const executor = new InMemoryGenericExecutor();
    executor.seed(tenantA, 'Scoped supplier');
    const sourceScopeParameterId = `${definitions_js_1.FIXTURE_IDS.namespace}:parameter.master_role_get_scope`;
    const targetScopeParameterId = `${definitions_js_1.FIXTURE_IDS.namespace}:parameter.master_list_scope`;
    const legalEntityId = 'af000000-0000-4000-8000-00000000000f';
    const view = await issuedView(runtimeEntry(compiled, policy, { a: identity(tenantA, environmentA, principalA) }, (projections) => scopedRelationProjections(projections, sourceScopeParameterId, targetScopeParameterId)), 'a');
    const rendered = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, `/?surface=${encodeURIComponent(CHILD_FORM_SURFACE)}&${encodeURIComponent(sourceScopeParameterId)}=${legalEntityId}`, semanticGateways(policy, executor));
    strict_1.default.equal(rendered.statusCode, 200);
    strict_1.default.match(rendered.html, new RegExp(`relation:${REQUIRED_RELATION_ID}`));
    const targetCall = executor.queryCalls.find((call) => call.definition.queryId === `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_list`);
    strict_1.default.ok(targetCall, 'the declared target list query must execute');
    const targetArguments = asRecord(targetCall.arguments);
    strict_1.default.equal(targetArguments[targetScopeParameterId], legalEntityId);
    strict_1.default.equal(Object.hasOwn(targetArguments, sourceScopeParameterId), false, 'the target query receives its own declared key, not the source form key');
});
(0, node_test_1.default)('hasMore refuses a relation picker while truncation alone does not', async () => {
    const compiled = compileFixture(fixtureWithChildFormAnatomy());
    const policy = new RecordingPolicy('ALLOW');
    const view = await issuedView(runtimeEntry(compiled, policy, {
        a: identity(tenantA, environmentA, principalA),
    }), 'a');
    const parent = record((0, node_crypto_1.randomUUID)(), 'Bounded supplier', definitions_js_1.FIXTURE_IDS.entityIds.parent);
    const renderWithCoverage = (hasMore, truncatedByMaximum) => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, `/?surface=${encodeURIComponent(CHILD_FORM_SURFACE)}`, {
        operationGateway: new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, new InMemoryGenericExecutor()),
        operationMediation: new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority(),
        queryGateway: fixedQueryGateway('exact', [parent], (request, count) => ({
            ...listCoverage(request, count),
            hasMore,
            nextCursor: hasMore ? 'next-page-exists' : null,
            totalCount: count + (hasMore ? 1 : 0),
            truncatedByMaximum,
        })),
    });
    const complete = await renderWithCoverage(false, false);
    strict_1.default.match(complete.html, /<form id="surface-record-form"/u);
    strict_1.default.match(complete.html, /data-platform-slot="record:commandBar"/u);
    strict_1.default.match(complete.html, /<button[^>]+form="surface-record-form"[^>]*>Save<\/button>/u);
    // FORMS-UX-1: one Save, with Cancel and a status line beside it.
    strict_1.default.equal(complete.html.match(/<button[^>]*data-record-form-save/gu)?.length, 1);
    strict_1.default.match(complete.html, /<div class="command-bar" aria-label="Record commands"><button type="submit" form="surface-record-form" class="primary-action" data-record-form-save(?: data-action-id="[^"]+")?>Save<\/button>(?:<a class="secondary-action" data-form-cancel href="[^"]+">Cancel<\/a>)?<span class="command-bar__status" role="status" data-form-status><\/span><\/div>/u);
    const incomplete = await renderWithCoverage(true, false);
    strict_1.default.match(incomplete.html, /data-diagnostic-code="RELATION_ENUMERATION_UNAVAILABLE"/u);
    strict_1.default.match(incomplete.html, new RegExp(`<code data-message-subject>${REQUIRED_RELATION_ID}</code>`));
    strict_1.default.doesNotMatch(incomplete.html, /<form id="surface-record-form"/u);
    strict_1.default.doesNotMatch(incomplete.html, new RegExp(`<select name="relation:${REQUIRED_RELATION_ID}"`));
    const incompleteCommandBar = incomplete.html.match(/<div\b[^>]*data-platform-slot="record:commandBar"[^>]*>[\s\S]*?<\/div>/u);
    strict_1.default.ok(incompleteCommandBar);
    strict_1.default.match(incompleteCommandBar[0], /data-slot-state="ready"/u);
    strict_1.default.doesNotMatch(incompleteCommandBar[0], /<button\b[^>]*>\s*Save\s*<\/button>/u);
    strict_1.default.doesNotMatch(incompleteCommandBar[0], /COMPONENT_RENDER_FAILED/u);
    const clampedButComplete = await renderWithCoverage(false, true);
    strict_1.default.match(clampedButComplete.html, /<form id="surface-record-form"/u);
    strict_1.default.match(clampedButComplete.html, /<button[^>]+form="surface-record-form"[^>]*>Save<\/button>/u);
    strict_1.default.match(clampedButComplete.html, new RegExp(`relation:${REQUIRED_RELATION_ID}`));
    strict_1.default.doesNotMatch(clampedButComplete.html, /RELATION_ENUMERATION_UNAVAILABLE/u);
    const completeEmpty = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, `/?surface=${encodeURIComponent(CHILD_FORM_SURFACE)}`, {
        operationGateway: new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, new InMemoryGenericExecutor()),
        operationMediation: new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority(),
        queryGateway: fixedQueryGateway('exact', []),
    });
    strict_1.default.match(completeEmpty.html, /<form id="surface-record-form"/u);
    strict_1.default.match(completeEmpty.html, new RegExp(`<select name="relation:${REQUIRED_RELATION_ID}"[^>]* required>`));
    const emptyRelationSelect = completeEmpty.html.match(new RegExp(`<select name="relation:${REQUIRED_RELATION_ID}"[^>]*>(.*?)</select>`, 'u'));
    strict_1.default.ok(emptyRelationSelect);
    strict_1.default.doesNotMatch(emptyRelationSelect[1], new RegExp(`<option value="[^"]+">`), 'an empty but complete result renders no invented target and is not an enumeration refusal');
});
(0, node_test_1.default)('a targetless optional relation renders nothing while a required one refuses by name', async () => {
    const compiled = compileFixture();
    const policy = new RecordingPolicy('ALLOW');
    const render = async (required) => {
        const executor = new InMemoryGenericExecutor();
        const view = await issuedView(runtimeEntry(compiled, policy, { a: identity(tenantA, environmentA, principalA) }, (projections) => targetlessRelationProjections(projections, required)), 'a');
        return {
            executor,
            response: await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, `/?surface=${encodeURIComponent(CHILD_FORM_SURFACE)}`, semanticGateways(policy, executor)),
        };
    };
    const optional = await render(false);
    strict_1.default.match(optional.response.html, /<form id="surface-record-form"/u);
    strict_1.default.doesNotMatch(optional.response.html, /class="form-field relation-picker"/u);
    strict_1.default.equal(optional.executor.queryCalls.length, 0, 'a targetless optional relation must not invent a query or a None-only picker');
    const required = await render(true);
    strict_1.default.match(required.response.html, /data-diagnostic-code="RELATION_ENUMERATION_UNAVAILABLE"/u);
    strict_1.default.match(required.response.html, new RegExp(`<code data-message-subject>${REQUIRED_RELATION_ID}</code>`));
    strict_1.default.doesNotMatch(required.response.html, /<form id="surface-record-form"/u);
});
(0, node_test_1.default)('a second candidate list surface refuses instead of choosing by order', async () => {
    const compiled = compileFixture();
    const policy = new RecordingPolicy('ALLOW');
    const executor = new InMemoryGenericExecutor();
    executor.seed(tenantA, 'Ambiguous supplier');
    const view = await issuedView(runtimeEntry(compiled, policy, { a: identity(tenantA, environmentA, principalA) }, (projections) => {
        const payload = structuredClone(projections.surface.payload);
        const target = payload.surfaces.find((surface) => surface.surfaceId ===
            `${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_list`);
        strict_1.default.ok(target);
        payload.surfaces.push({
            ...structuredClone(target),
            surfaceId: `${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_list_alternate`,
        });
        return {
            ...projections,
            surface: {
                ...projections.surface,
                payload: payload,
            },
        };
    }), 'a');
    const rendered = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, `/?surface=${encodeURIComponent(CHILD_FORM_SURFACE)}`, semanticGateways(policy, executor));
    strict_1.default.match(rendered.html, /data-diagnostic-code="RELATION_ENUMERATION_UNAVAILABLE"/u);
    strict_1.default.match(rendered.html, new RegExp(`<code data-message-subject>${REQUIRED_RELATION_ID}</code>`));
    strict_1.default.equal(executor.queryCalls.length, 0, 'ambiguous list authority must refuse before either candidate is invoked');
});
(0, node_test_1.default)('relation inputs are visibly frozen on update forms', async () => {
    const compiled = compileFixture(fixtureWithDivergentChildForm());
    const policy = new RecordingPolicy('ALLOW');
    const executor = new InMemoryGenericExecutor();
    const childRecordId = executor.seed(tenantA, 'Existing role', definitions_js_1.FIXTURE_IDS.entityIds.child);
    const view = await issuedView(runtimeEntry(compiled, policy, {
        a: identity(tenantA, environmentA, principalA),
    }), 'a');
    const rendered = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, `/?surface=${encodeURIComponent(DIVERGENT_CHILD_FORM_SURFACE)}&record=${childRecordId}`, semanticGateways(policy, executor));
    strict_1.default.match(rendered.html, /data-relation-freeze/u);
    strict_1.default.match(rendered.html, /<form id="surface-record-form"/u);
    strict_1.default.match(rendered.html, /data-platform-slot="record:commandBar"/u);
    strict_1.default.match(rendered.html, /<button[^>]+form="surface-record-form"[^>]*>Save<\/button>/u);
    strict_1.default.match(rendered.html, new RegExp(`data-relation-id="${REQUIRED_RELATION_ID}"`));
    strict_1.default.match(rendered.html, /<strong>Parent<\/strong>/u);
    strict_1.default.doesNotMatch(rendered.html, /Master role parent/u);
    strict_1.default.match(rendered.html, /Locked after creation/u);
    strict_1.default.match(rendered.html, /cannot be changed later/u);
    strict_1.default.doesNotMatch(rendered.html, new RegExp(`<select name="relation:${REQUIRED_RELATION_ID}"`));
});
(0, node_test_1.default)('relation inputs stay visibly frozen when the update precondition does not hold', async () => {
    const compiled = compileFixture(fixtureWithRefusingChildUpdate());
    const policy = new RecordingPolicy('ALLOW');
    const executor = new InMemoryGenericExecutor();
    const childRecordId = executor.seedValues(tenantA, { [definitions_js_1.FIXTURE_IDS.fieldIds.childRole]: definitions_js_1.FIXTURE_IDS.optionIds.owner }, definitions_js_1.FIXTURE_IDS.entityIds.child);
    const view = await issuedView(runtimeEntry(compiled, policy, {
        a: identity(tenantA, environmentA, principalA),
    }), 'a');
    const rendered = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, `/?surface=${encodeURIComponent(CHILD_FORM_SURFACE)}&record=${childRecordId}`, semanticGateways(policy, executor));
    strict_1.default.match(rendered.html, /data-relation-freeze/u);
    strict_1.default.match(rendered.html, new RegExp(`data-relation-id="${REQUIRED_RELATION_ID}"`));
    strict_1.default.match(rendered.html, /Locked after creation/u);
    strict_1.default.match(rendered.html, /cannot be changed later/u);
    strict_1.default.doesNotMatch(rendered.html, /<form id="surface-record-form"/u);
    const refusedCommandBar = rendered.html.match(/<div\b[^>]*data-platform-slot="record:commandBar"[^>]*>[\s\S]*?<\/div>/u);
    strict_1.default.ok(refusedCommandBar);
    strict_1.default.match(refusedCommandBar[0], /data-slot-state="ready"/u);
    strict_1.default.doesNotMatch(refusedCommandBar[0], /<button\b[^>]*>\s*Save\s*<\/button>/u);
    strict_1.default.doesNotMatch(refusedCommandBar[0], /COMPONENT_RENDER_FAILED/u);
    strict_1.default.doesNotMatch(rendered.html, new RegExp(`<select name="relation:${REQUIRED_RELATION_ID}"`));
});
(0, node_test_1.default)('the browser and gateway share whole-catalog root and identity authority', async () => {
    const compiled = compileFixture();
    const policy = new RecordingPolicy('ALLOW');
    const projections = runtimeProjections(compiled);
    const validPayload = structuredClone(projections.operation.payload);
    const viewFor = (payload) => issuedView(runtimeEntry(compiled, policy, { a: identity(tenantA, environmentA, principalA) }, (current) => ({
        ...current,
        operation: { ...current.operation, payload },
    })), 'a');
    const valid = await operationCatalogConsumerDecisions(await viewFor(validPayload), policy);
    strict_1.default.deepEqual(valid, { browser: 'accepted', gateway: 'accepted' });
    const extraRoot = structuredClone(validPayload);
    extraRoot.forged = true;
    strict_1.default.deepEqual(await operationCatalogConsumerDecisions(await viewFor(extraRoot), policy), {
        browser: 'pinned operation catalog is invalid: object keys do not match the closed contract',
        gateway: 'object keys do not match the closed contract',
    }, 'both consumers must refuse the extra root key for the shared closed-root reason');
    const crossEntityCollision = structuredClone(validPayload);
    const otherEntityOperation = crossEntityCollision.operations.find((operation) => operation.operationId ===
        `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_update`);
    strict_1.default.ok(otherEntityOperation);
    // One property changes. The operation remains on the parent entity, so if
    // catalog-wide identity admission is deleted the child surface sees one
    // create and cannot fail through its per-entity create arity instead.
    otherEntityOperation.operationId = CHILD_CREATE_OPERATION;
    strict_1.default.deepEqual(await operationCatalogConsumerDecisions(await viewFor(crossEntityCollision), policy), {
        browser: 'pinned operation catalog is invalid: pinned operation catalog contains a duplicate operationId',
        gateway: 'pinned operation catalog contains a duplicate operationId',
    }, 'both consumers must refuse a collision on another entity for the shared catalog-wide reason');
});
/**
 * The write wire this whole re-charter exists to reach: `operationInput` builds
 * a `relations` key, so a create through a REQUIRED relation is satisfiable.
 * Before it, no module with a required relation could be created from any web
 * surface -- and `master_role_parent` has declared `required: true` since long
 * before this packet.
 *
 * Rendering the control is `relation-scoped-enumeration`'s, so this posts the
 * relation directly rather than reading it off a form.
 */
(0, node_test_1.default)('a create submission carries its relations into the operation input', async () => {
    const compiled = compileFixture();
    const policy = new RecordingPolicy('ALLOW');
    const executor = new InMemoryGenericExecutor();
    const parentRecordId = executor.seed(tenantA, 'Northwind');
    const view = await issuedView(runtimeEntry(compiled, policy, {
        a: identity(tenantA, environmentA, principalA),
    }), 'a');
    await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, `/?surface=${encodeURIComponent(CHILD_FORM_SURFACE)}`, {
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        operationId: CHILD_CREATE_OPERATION,
        recordId: (0, node_crypto_1.randomUUID)(),
        [`relation:${REQUIRED_RELATION_ID}`]: parentRecordId,
        [`value:${definitions_js_1.FIXTURE_IDS.fieldIds.childRole}`]: definitions_js_1.FIXTURE_IDS.optionIds.owner,
    }, semanticGateways(policy, executor));
    strict_1.default.equal(executor.operationCalls.length, 1, 'the create must execute rather than refuse');
    const input = asRecord(executor.operationCalls[0].input);
    strict_1.default.deepEqual(input.relations, { [REQUIRED_RELATION_ID]: parentRecordId }, 'the relation must arrive keyed by relation id, carrying the chosen record');
});
(0, node_test_1.default)('scoped create carries each URL operand under its declared system-input key', async () => {
    const compiled = compileFixture();
    const policy = new RecordingPolicy('ALLOW');
    const executor = new InMemoryGenericExecutor();
    const scopeParameterId = `${definitions_js_1.FIXTURE_IDS.namespace}:parameter.master_get_legal_entity_scope`;
    const view = await issuedView(runtimeEntry(compiled, policy, { a: identity(tenantA, environmentA, principalA) }, (projections) => scopedCreateProjections(projections, scopeParameterId, true)), 'a');
    const gateways = semanticGateways(policy, executor);
    const firstLegalEntityId = 'ac000000-0000-4000-8000-00000000000c';
    const secondLegalEntityId = 'ad000000-0000-4000-8000-00000000000d';
    const formSurface = `${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_form`;
    const rendered = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, `/?surface=${encodeURIComponent(formSurface)}&${encodeURIComponent(scopeParameterId)}=${firstLegalEntityId}`, gateways);
    strict_1.default.equal(rendered.statusCode, 200);
    strict_1.default.match(rendered.html, new RegExp(`form id="surface-record-form"[^>]+action="[^"]*${encodeURIComponent(scopeParameterId)}=${firstLegalEntityId}`), 'the rendered POST action must retain the selected operand across the browser handoff');
    const submit = (selection) => {
        const url = new URL('http://surface-runtime.local');
        url.searchParams.set('surface', formSurface);
        for (const legalEntityId of selection) {
            url.searchParams.append(scopeParameterId, legalEntityId);
        }
        return (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, `${url.pathname}${url.search}`, {
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            operationId: `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_create`,
            recordId: (0, node_crypto_1.randomUUID)(),
            [`value:${definitions_js_1.FIXTURE_IDS.fieldIds.parentName}`]: 'Scoped create',
        }, gateways);
    };
    for (const legalEntityId of [firstLegalEntityId, secondLegalEntityId]) {
        const response = await submit([legalEntityId]);
        strict_1.default.equal(response.statusCode, 200);
    }
    strict_1.default.deepEqual(executor.operationCalls.map((call) => asRecord(call.input).legalEntityId), [firstLegalEntityId, secondLegalEntityId], 'a second URL value must move the effective operand; one hardcoded fixture value cannot satisfy both arms');
    const operationPolicyInputs = policy.calls
        .map((call) => call.decisionInput)
        .filter((input) => isRecord(input) &&
        input.kind === 'registeredSemanticOperationPolicyInput');
    strict_1.default.deepEqual(operationPolicyInputs
        .slice(-2)
        .map((input) => asRecord(asRecord(input).input).legalEntityId), [firstLegalEntityId, secondLegalEntityId], 'the registered operation permission authorizes the exact untrusted operand');
    for (const invalidSelection of [
        [],
        [firstLegalEntityId, secondLegalEntityId],
    ]) {
        const response = await submit(invalidSelection);
        strict_1.default.equal(response.statusCode, 422);
    }
    strict_1.default.equal(executor.operationCalls.length, 2, 'omission and multiplicity refuse before execution');
    const deniedPolicy = new RecordingPolicy((request) => request.permissionId === `${definitions_js_1.FIXTURE_IDS.namespace}:permission.master_create`
        ? 'DENY'
        : 'ALLOW');
    const deniedExecutor = new InMemoryGenericExecutor();
    const deniedView = await issuedView(runtimeEntry(compiled, deniedPolicy, { a: identity(tenantA, environmentA, principalA) }, (projections) => scopedCreateProjections(projections, scopeParameterId, true)), 'a');
    const deniedUrl = `/?surface=${encodeURIComponent(formSurface)}&${encodeURIComponent(scopeParameterId)}=${firstLegalEntityId}`;
    const denied = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(deniedView, deniedUrl, {
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        operationId: `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_create`,
        recordId: (0, node_crypto_1.randomUUID)(),
        [`value:${definitions_js_1.FIXTURE_IDS.fieldIds.parentName}`]: 'Denied scoped create',
    }, semanticGateways(deniedPolicy, deniedExecutor));
    strict_1.default.equal(denied.statusCode, 403);
    strict_1.default.equal(deniedExecutor.operationCalls.length, 0);
});
(0, node_test_1.default)('an inactive legal-entity refusal keeps its provider subject at the web boundary', async () => {
    const compiled = compileFixture();
    const policy = new RecordingPolicy('ALLOW');
    const legalEntityId = 'ae000000-0000-4000-8000-00000000000e';
    const failure = new module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError('MODULE_LEGAL_ENTITY_CREATE_INACTIVE', 'legal entity is not active for new work', legalEntityId);
    const executor = new InMemoryGenericExecutor(failure);
    const scopeParameterId = `${definitions_js_1.FIXTURE_IDS.namespace}:parameter.master_get_legal_entity_scope`;
    const view = await issuedView(runtimeEntry(compiled, policy, { a: identity(tenantA, environmentA, principalA) }, (projections) => scopedCreateProjections(projections, scopeParameterId, true)), 'a');
    const response = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, `/?surface=${encodeURIComponent(`${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_form`)}&${encodeURIComponent(scopeParameterId)}=${legalEntityId}`, {
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        operationId: `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_create`,
        recordId: (0, node_crypto_1.randomUUID)(),
        [`value:${definitions_js_1.FIXTURE_IDS.fieldIds.parentName}`]: 'Inactive refusal',
    }, semanticGateways(policy, executor));
    strict_1.default.equal(response.statusCode, 422);
    strict_1.default.match(response.html, /data-diagnostic-code="OPERATION_LEGAL_ENTITY_INACTIVE"/u);
    strict_1.default.match(response.html, new RegExp(`<code data-message-subject>${legalEntityId}</code>`));
    strict_1.default.equal(executor.operationCalls.length, 0);
});
// UI-GAPS-1: a refusal the provider already words reaches the page in those
// words; anything else keeps the ordinary diagnostic and shows no message.
for (const [name, failure, shown] of [
    [
        'a Task engine sentence (Bill lines with nothing new)',
        Object.assign(new Error('Nothing new to bill on Job 7.'), {
            code: 'SEMANTIC_OPERATION_INPUT_INVALID',
        }),
        'Nothing new to bill on Job 7.',
    ],
    [
        'a stock posting refusal from the fixed sentence table',
        new inventory_posting_error_js_1.InventoryPostingError('INVENTORY_STOCK_ACCOUNTING_REFUSED', 'The record this stock was taken for is archived, you may not read it, or its type no longer records costs, so its stock cost cannot be posted.'),
        'The record this stock was taken for is archived, you may not read it, or its type no longer records costs, so its stock cost cannot be posted.',
    ],
    [
        'a stock action nobody enabled (STOCK-BOOKS-CARRY-2)',
        new inventory_posting_error_js_1.InventoryPostingError('INVENTORY_STOCK_ACTION_NOT_ENABLED', inventory_posting_error_js_1.STOCK_ACTION_NOT_ENABLED_SENTENCE),
        'Stock accounting is not switched on for this action, so nothing was moved or posted. Ask the person who sets up stock accounts to open the company page and use Set up stock accounting.',
    ],
    [
        // POSTED-FREEZE-1: the freeze of an issued value says its sentence.
        'the freeze of an issued value',
        Object.assign(new Error('“Amount” was issued and cannot change. To correct it, void it and issue it again, or issue a credit.'), {
            name: 'ModuleRuntimeInterpreterError',
            code: 'MODULE_POSTED_VALUE_FROZEN',
        }),
        '“Amount” was issued and cannot change. To correct it, void it and issue it again, or issue a credit.',
    ],
    [
        'another interpreter refusal in words',
        Object.assign(new Error('Another record already uses this.'), {
            name: 'ModuleRuntimeInterpreterError',
            code: 'MODULE_UNIQUE_VIOLATION',
        }),
        null,
    ],
    [
        'a refusal named only by a key',
        Object.assign(new Error('booking.endpointUnavailable'), {
            code: 'SEMANTIC_OPERATION_INPUT_INVALID',
        }),
        null,
    ],
    [
        'a stock refusal whose code has no sentence table',
        new inventory_posting_error_js_1.InventoryPostingError('INVENTORY_STOCK_NEGATIVE', 'Item 4f2c held 3.00 at Bin 9.'),
        null,
    ],
]) {
    (0, node_test_1.default)(`UI-GAPS-1: ${name} on the page`, async () => {
        const compiled = compileFixture();
        const policy = new RecordingPolicy('ALLOW');
        const executor = new InMemoryGenericExecutor(failure);
        const view = await issuedView(runtimeEntry(compiled, policy, {
            a: identity(tenantA, environmentA, principalA),
        }), 'a');
        const response = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, `/?surface=${encodeURIComponent(`${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_form`)}`, {
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            operationId: `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_create`,
            recordId: (0, node_crypto_1.randomUUID)(),
            [`value:${definitions_js_1.FIXTURE_IDS.fieldIds.parentName}`]: 'Refused',
        }, semanticGateways(policy, executor));
        strict_1.default.equal(response.statusCode, 422, response.html.slice(0, 800));
        if (shown) {
            strict_1.default.match(response.html, /data-plain-refusal/u);
            strict_1.default.ok(response.html.includes(`<p>${shown}</p>`), response.html);
            strict_1.default.doesNotMatch(response.html, /Save unavailable|plain language/u);
        }
        else {
            strict_1.default.doesNotMatch(response.html, /data-plain-refusal/u);
            strict_1.default.ok(!response.html.includes(failure.message), response.html);
            strict_1.default.doesNotMatch(response.html, /Bin 9|4f2c/u);
        }
    });
}
(0, node_test_1.default)('an unscoped create refuses a supplied URL operand beside its admitted twin', async () => {
    const compiled = compileFixture();
    const policy = new RecordingPolicy('ALLOW');
    const executor = new InMemoryGenericExecutor();
    const scopeParameterId = `${definitions_js_1.FIXTURE_IDS.namespace}:parameter.master_get_legal_entity_scope`;
    const view = await issuedView(runtimeEntry(compiled, policy, { a: identity(tenantA, environmentA, principalA) }, (projections) => scopedCreateProjections(projections, scopeParameterId, false)), 'a');
    const formSurface = `${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_form`;
    const submission = {
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        operationId: `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_create`,
        recordId: (0, node_crypto_1.randomUUID)(),
        [`value:${definitions_js_1.FIXTURE_IDS.fieldIds.parentName}`]: 'Unscoped create',
    };
    const gateways = semanticGateways(policy, executor);
    const refused = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, `/?surface=${encodeURIComponent(formSurface)}&${encodeURIComponent(scopeParameterId)}=ac000000-0000-4000-8000-00000000000c`, submission, gateways);
    strict_1.default.equal(refused.statusCode, 422);
    strict_1.default.equal(executor.operationCalls.length, 0);
    const admitted = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, `/?surface=${encodeURIComponent(formSurface)}`, { ...submission, idempotencyKey: (0, node_crypto_1.randomUUID)(), recordId: (0, node_crypto_1.randomUUID)() }, gateways);
    strict_1.default.equal(admitted.statusCode, 200);
    strict_1.default.equal(executor.operationCalls.length, 1);
    strict_1.default.equal(Object.hasOwn(asRecord(executor.operationCalls[0].input), 'legalEntityId'), false);
});
/**
 * An unselected relation is OMITTED, not sent as "". Posting "" would reach the
 * provider's `uuidRecord` and fail as a malformed uuid, which is a different
 * and less honest refusal than the declared MODULE_REQUIRED_RELATION_MISSING.
 */
(0, node_test_1.default)('an empty relation selection is omitted rather than sent as a blank', async () => {
    const compiled = compileFixture();
    const policy = new RecordingPolicy('ALLOW');
    const executor = new InMemoryGenericExecutor();
    const view = await issuedView(runtimeEntry(compiled, policy, {
        a: identity(tenantA, environmentA, principalA),
    }), 'a');
    await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, `/?surface=${encodeURIComponent(CHILD_FORM_SURFACE)}`, {
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        operationId: CHILD_CREATE_OPERATION,
        recordId: (0, node_crypto_1.randomUUID)(),
        [`relation:${REQUIRED_RELATION_ID}`]: '',
        [`value:${definitions_js_1.FIXTURE_IDS.fieldIds.childRole}`]: definitions_js_1.FIXTURE_IDS.optionIds.owner,
    }, semanticGateways(policy, executor));
    if (executor.operationCalls.length > 0) {
        const input = asRecord(executor.operationCalls[0].input);
        strict_1.default.deepEqual(input.relations, {}, 'a blank selection contributes no relation key at all');
    }
});
/**
 * Entity relation authority must be AGREEMENT, not cardinality. The prior
 * attempt took whichever create contract declared the most relations, so a
 * retired operation could outrank the executing one and the browser would post
 * a contract the provider does not honour.
 */
(0, node_test_1.default)('create contracts declaring different relations refuse rather than resolve by size', async () => {
    const policy = new RecordingPolicy('ALLOW');
    const compiled = compileFixture();
    const projections = runtimeProjections(compiled);
    const withSecondCreate = (mutateClone) => {
        const payload = structuredClone(projections.operation.payload);
        const original = payload.operations.find((operation) => operation.operationId === CHILD_CREATE_OPERATION);
        strict_1.default.ok(original, 'the fixture must contribute a child create operation');
        const clone = structuredClone(original);
        clone.operationId = `${CHILD_CREATE_OPERATION}_retired`;
        clone.lifecycle = 'retired';
        mutateClone(clone);
        payload.operations.push(clone);
        return payload;
    };
    const read = async (payload) => {
        const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => identity(tenantA, environmentA, principalA)), {
            async load(context) {
                return {
                    environmentId: context.environmentId,
                    pointer: { fence: 1, pointerId },
                    projections: {
                        ...projections,
                        operation: { ...projections.operation, payload },
                    },
                    release: { contentHash: compiled.releaseRoot, releaseId },
                    tenantId: context.tenantId,
                };
            },
        }, policy);
        const view = await issuedView(entry, 'a');
        const manifest = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view);
        const surface = manifest.surfaces.find((candidate) => candidate.surfaceId === CHILD_FORM_SURFACE);
        strict_1.default.ok(surface);
        return (0, surface_contract_js_1.readCompiledSurfaceDataBinding)(view, surface);
    };
    // ADMISSION TWIN: a second create declaring the SAME relations is agreement,
    // not disagreement, and must still bind.
    const agreeing = await read(withSecondCreate(() => undefined));
    strict_1.default.equal(agreeing.relationInputs.status, 'known');
    strict_1.default.deepEqual(agreeing.relationInputs.status === 'known'
        ? agreeing.relationInputs.relationInputs.map((relation) => relation.relationId)
        : [], [REQUIRED_RELATION_ID], 'identical create contracts agree and the entity keeps its relations');
    await strict_1.default.rejects(read(withSecondCreate((clone) => {
        const contract = clone.inputContract;
        // Keep the second contract independently valid. v3 with zero relations
        // is malformed before agreement is considered, which made this control
        // pass for the wrong reason and never reach the block it named.
        contract.schemaVersion = 'northstar.module-input-contract/v1';
        contract.relationInputs = [];
        contract.closedArgumentKeys = ['recordId', 'relations', 'values'];
    })), (error) => {
        strict_1.default.ok(error instanceof surface_contract_js_1.SurfaceProjectionError);
        strict_1.default.equal(error.code, 'INVALID_SURFACE_BINDING');
        strict_1.default.equal(error.message, 'surface entity has create operations declaring different relation inputs');
        return true;
    }, 'disagreeing create contracts must refuse by name, not pick the longer one');
});
/**
 * Browser/gateway contract PARITY. Raised in review: the browser called only the
 * relation-entry parser, so every effect-aware rule -- relations are
 * create-only, v3/v4 are create-only, the `relations` closed key agrees with the
 * effect -- was applied by the gateway alone. One pinned artifact then had two
 * interpretations: bindable at the surface, malformed at execution.
 *
 * Each case mutates exactly one gateway-only condition and asserts the BROWSER
 * refuses before rendering or submission.
 */
(0, node_test_1.default)('the browser refuses every contract the gateway refuses', async () => {
    const policy = new RecordingPolicy('ALLOW');
    const compiled = compileFixture();
    const projections = runtimeProjections(compiled);
    const forge = (mutate) => {
        const payload = structuredClone(projections.operation.payload);
        const operation = payload.operations.find((candidate) => candidate.operationId === CHILD_CREATE_OPERATION);
        strict_1.default.ok(operation, 'the fixture must contribute a child create operation');
        mutate(operation);
        return payload;
    };
    const read = async (payload) => {
        const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => identity(tenantA, environmentA, principalA)), {
            async load(context) {
                return {
                    environmentId: context.environmentId,
                    pointer: { fence: 1, pointerId },
                    projections: {
                        ...projections,
                        operation: { ...projections.operation, payload },
                    },
                    release: { contentHash: compiled.releaseRoot, releaseId },
                    tenantId: context.tenantId,
                };
            },
        }, policy);
        const view = await issuedView(entry, 'a');
        const manifest = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view);
        const surface = manifest.surfaces.find((candidate) => candidate.surfaceId === CHILD_FORM_SURFACE);
        strict_1.default.ok(surface);
        return (0, surface_contract_js_1.readCompiledSurfaceDataBinding)(view, surface);
    };
    // ADMISSION TWIN: the unmutated catalog must bind.
    const baseline = await read(forge(() => undefined));
    strict_1.default.equal(baseline.relationInputs.status, 'known');
    const refusals = [
        [
            'relations declared on an update effect',
            'pinned relation inputs are admitted only on create effects',
            (operation) => {
                operation.effect.kind =
                    'updateRecordEffect';
            },
        ],
        [
            'a create contract omitting the relations closed key',
            'pinned relation argument key and operation effect disagree',
            (operation) => {
                operation.inputContract.closedArgumentKeys = ['recordId', 'values'];
            },
        ],
        [
            'a duplicated relation identity',
            'pinned relation inputs repeat a relation identity',
            (operation) => {
                const contract = operation.inputContract;
                const relations = contract.relationInputs;
                contract.relationInputs = [relations[0], structuredClone(relations[0])];
            },
        ],
    ];
    for (const [reason, expectedDiagnostic, mutate] of refusals) {
        await strict_1.default.rejects(read(forge(mutate)), (error) => {
            strict_1.default.ok(error instanceof surface_contract_js_1.SurfaceProjectionError, `${reason}: the BROWSER must refuse, got ${String(error)}`);
            strict_1.default.equal(error.code, 'INVALID_SURFACE_BINDING');
            strict_1.default.match(error.message, new RegExp(expectedDiagnostic.replaceAll(/[.*+?^${}()|[\]\\]/gu, '\\$&')), `${reason}: refusal carried the wrong reason`);
            return true;
        }, reason);
    }
});
/**
 * Raised in review: an entity with NO create operation has no authority for its
 * relations, and reporting `[]` there is a positive assertion the reader cannot
 * support -- indistinguishable from an entity whose create declares none.
 */
(0, node_test_1.default)('unavailable relation authority remains named when the update precondition does not hold', async () => {
    const policy = new RecordingPolicy('ALLOW');
    const compiled = compileFixture(fixtureWithRefusingChildUpdate());
    const projections = runtimeProjections(compiled);
    const withoutCreate = structuredClone(projections.operation.payload);
    withoutCreate.operations = withoutCreate.operations.filter((operation) => operation.operationId !== CHILD_CREATE_OPERATION);
    const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => identity(tenantA, environmentA, principalA)), {
        async load(context) {
            return {
                environmentId: context.environmentId,
                pointer: { fence: 1, pointerId },
                projections: {
                    ...projections,
                    operation: {
                        ...projections.operation,
                        payload: withoutCreate,
                    },
                },
                release: { contentHash: compiled.releaseRoot, releaseId },
                tenantId: context.tenantId,
            };
        },
    }, policy);
    const view = await issuedView(entry, 'a');
    const manifest = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view);
    const surface = manifest.surfaces.find((candidate) => candidate.surfaceId === CHILD_FORM_SURFACE);
    strict_1.default.ok(surface);
    strict_1.default.equal((0, surface_contract_js_1.readCompiledSurfaceDataBinding)(view, surface).relationInputs.status, 'unavailable', 'no create operation means no authority, which is not the same as none');
    const executor = new InMemoryGenericExecutor();
    const childRecordId = executor.seed(tenantA, 'Unknown relation authority', definitions_js_1.FIXTURE_IDS.entityIds.child);
    const unavailableUpdate = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, `/?surface=${encodeURIComponent(CHILD_FORM_SURFACE)}&record=${childRecordId}`, semanticGateways(policy, executor));
    strict_1.default.match(unavailableUpdate.html, /data-diagnostic-code="QUERY_UNSUPPORTED"/u);
    strict_1.default.doesNotMatch(unavailableUpdate.html, /<form id="surface-record-form"/u, 'unavailable relation authority must refuse rather than masquerade as no relations');
    const unavailableCommandBar = unavailableUpdate.html.match(/<div\b[^>]*data-platform-slot="record:commandBar"[^>]*>[\s\S]*?<\/div>/u);
    strict_1.default.ok(unavailableCommandBar);
    strict_1.default.match(unavailableCommandBar[0], /data-slot-state="ready"/u);
    strict_1.default.doesNotMatch(unavailableCommandBar[0], /<button\b[^>]*>\s*Save\s*<\/button>/u);
    strict_1.default.doesNotMatch(unavailableCommandBar[0], /COMPONENT_RENDER_FAILED/u);
    strict_1.default.doesNotMatch(unavailableUpdate.html, new RegExp(`<select name="relation:${REQUIRED_RELATION_ID}"`));
    strict_1.default.doesNotMatch(unavailableUpdate.html, /data-relation-freeze/u);
    // ADMISSION TWIN: with the create operation present the same tree is `known`,
    // so this cannot pass against a reader that always reports unavailable.
    const withCreate = await issuedView(runtimeEntry(compiled, policy, {
        a: identity(tenantA, environmentA, principalA),
    }), 'a');
    strict_1.default.equal((0, surface_contract_js_1.readCompiledSurfaceDataBinding)(withCreate, surface).relationInputs.status, 'known');
});
/**
 * Review round 2: the browser validated only the relation slice, so it still
 * bound catalogs the gateway refuses on TOP-LEVEL contract shape. Each case
 * mutates one property the relation parser never inspects, and asserts the
 * browser refuses it -- which it can only do by running the complete pinned
 * operation authority.
 */
(0, node_test_1.default)('the browser refuses contracts malformed outside the relation slice', async () => {
    const policy = new RecordingPolicy('ALLOW');
    const compiled = compileFixture();
    const projections = runtimeProjections(compiled);
    const forge = (mutate) => {
        const payload = structuredClone(projections.operation.payload);
        const operation = payload.operations.find((candidate) => candidate.operationId === CHILD_CREATE_OPERATION);
        strict_1.default.ok(operation);
        mutate(operation);
        return payload;
    };
    const read = async (payload) => {
        const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => identity(tenantA, environmentA, principalA)), {
            async load(context) {
                return {
                    environmentId: context.environmentId,
                    pointer: { fence: 1, pointerId },
                    projections: {
                        ...projections,
                        operation: { ...projections.operation, payload },
                    },
                    release: { contentHash: compiled.releaseRoot, releaseId },
                    tenantId: context.tenantId,
                };
            },
        }, policy);
        const view = await issuedView(entry, 'a');
        const manifest = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view);
        const surface = manifest.surfaces.find((candidate) => candidate.surfaceId === CHILD_FORM_SURFACE);
        strict_1.default.ok(surface);
        return (0, surface_contract_js_1.readCompiledSurfaceDataBinding)(view, surface);
    };
    // ADMISSION TWIN.
    strict_1.default.equal((await read(forge(() => undefined))).relationInputs.status, 'known');
    const refusals = [
        [
            'fields set to null',
            'pinned operation input contract has an invalid shape',
            (operation) => {
                operation.inputContract.fields = null;
            },
        ],
        [
            'writableFieldIds omitted',
            'object keys do not match the closed contract',
            (operation) => {
                delete operation.inputContract
                    .writableFieldIds;
            },
        ],
        [
            'an unknown top-level contract key',
            'object keys do not match the closed contract',
            (operation) => {
                operation.inputContract.forged = 1;
            },
        ],
        [
            'a non-string closed argument key',
            'pinned operation input contract has an invalid shape',
            (operation) => {
                operation.inputContract.closedArgumentKeys = ['recordId', 'relations', 'values', 7];
            },
        ],
        [
            'a repeated field identity',
            'pinned field inputs repeat a field identity',
            (operation) => {
                const contract = operation.inputContract;
                const fields = contract.fields;
                contract.fields = [fields[0], structuredClone(fields[0])];
            },
        ],
    ];
    for (const [reason, expectedDiagnostic, mutate] of refusals) {
        await strict_1.default.rejects(read(forge(mutate)), (error) => {
            strict_1.default.ok(error instanceof surface_contract_js_1.SurfaceProjectionError, `${reason}: the BROWSER must refuse, got ${String(error)}`);
            strict_1.default.equal(error.code, 'INVALID_SURFACE_BINDING');
            strict_1.default.match(error.message, new RegExp(expectedDiagnostic.replaceAll(/[.*+?^${}()|[\]\\]/gu, '\\$&')), `${reason}: refusal carried the wrong reason`);
            return true;
        }, reason);
    }
    // Catalog-wide identity (including the cross-entity deletion-dead control)
    // is exercised against BOTH consumers above. Keeping the old same-entity
    // clone here would be dishonest: deleting duplicate-id admission made it
    // refuse later through create arity and left the supposed control green.
});
/**
 * Review round 2: a create carrying NO input contract is a legitimate compiled
 * state -- the projection emits one only for the current language version -- and
 * it was being read as `known: []`, i.e. "this entity positively declares no
 * relations". Three specimens, because two of them were previously conflated.
 */
(0, node_test_1.default)('a create with no contract is unavailable, not known-empty', async () => {
    const policy = new RecordingPolicy('ALLOW');
    const compiled = compileFixture();
    const projections = runtimeProjections(compiled);
    const read = async (payload) => {
        const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => identity(tenantA, environmentA, principalA)), {
            async load(context) {
                return {
                    environmentId: context.environmentId,
                    pointer: { fence: 1, pointerId },
                    projections: {
                        ...projections,
                        operation: { ...projections.operation, payload },
                    },
                    release: { contentHash: compiled.releaseRoot, releaseId },
                    tenantId: context.tenantId,
                };
            },
        }, policy);
        const view = await issuedView(entry, 'a');
        const manifest = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view);
        const surface = manifest.surfaces.find((candidate) => candidate.surfaceId === CHILD_FORM_SURFACE);
        strict_1.default.ok(surface);
        return (0, surface_contract_js_1.readCompiledSurfaceDataBinding)(view, surface).relationInputs;
    };
    const mutate = (change) => {
        const payload = structuredClone(projections.operation.payload);
        change(payload.operations);
        return payload;
    };
    // 1. create present WITH a contract -> known (admission twin).
    strict_1.default.equal((await read(mutate(() => undefined))).status, 'known');
    // 2. create present WITHOUT a contract -> unavailable. This is the state the
    //    previous fix collapsed back into known-empty.
    const contractless = await read(mutate((operations) => {
        const create = operations.find((operation) => operation.operationId === CHILD_CREATE_OPERATION);
        strict_1.default.ok(create);
        delete create.inputContract;
    }));
    strict_1.default.equal(contractless.status, 'unavailable', 'a create with no contract carries no authority');
    // 3. no create at all -> unavailable.
    const noCreate = await read(mutate((operations) => {
        const index = operations.findIndex((operation) => operation.operationId === CHILD_CREATE_OPERATION);
        operations.splice(index, 1);
    }));
    strict_1.default.equal(noCreate.status, 'unavailable');
});
class RecordingPolicy {
    decision;
    calls = [];
    constructor(decision) {
        this.decision = decision;
    }
    async authorize(request) {
        this.calls.push(request);
        return {
            decision: typeof this.decision === 'function'
                ? this.decision(request)
                : this.decision,
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: 'surface-binding-policy/v1',
        };
    }
    async readCurrentVersion(_subject) {
        void _subject;
        return { policyVersion: 'surface-binding-policy/v1' };
    }
}
async function operationCatalogConsumerDecisions(view, policy) {
    const manifest = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view);
    const surface = manifest.surfaces.find((candidate) => candidate.surfaceId === CHILD_FORM_SURFACE);
    strict_1.default.ok(surface);
    let browser = 'accepted';
    try {
        (0, surface_contract_js_1.readCompiledSurfaceDataBinding)(view, surface);
    }
    catch (error) {
        strict_1.default.ok(error instanceof surface_contract_js_1.SurfaceProjectionError);
        strict_1.default.equal(error.code, 'INVALID_SURFACE_BINDING');
        browser = error.message;
    }
    const mediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
    const gateway = new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, new InMemoryGenericExecutor(), mediation);
    let gatewayDecision = 'accepted';
    try {
        await gateway.invoke(view, {
            confirmationGrant: null,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            input: {
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: { [REQUIRED_RELATION_ID]: (0, node_crypto_1.randomUUID)() },
                values: {
                    [definitions_js_1.FIXTURE_IDS.fieldIds.childRole]: definitions_js_1.FIXTURE_IDS.optionIds.owner,
                },
            },
            operationId: CHILD_CREATE_OPERATION,
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        }, mediation.issueInvocation(view, 'UI'));
    }
    catch (error) {
        strict_1.default.ok(error instanceof Error);
        gatewayDecision = error.message;
    }
    return Object.freeze({ browser, gateway: gatewayDecision });
}
class InMemoryGenericExecutor {
    operationFailure;
    nonAcceptedCalls = [];
    operationCalls = [];
    queryCalls = [];
    trustFacts = [];
    recordsByTenant = new Map();
    constructor(operationFailure = null) {
        this.operationFailure = operationFailure;
    }
    seed(tenantId, name, entityId = definitions_js_1.FIXTURE_IDS.entityIds.parent) {
        const recordId = (0, node_crypto_1.randomUUID)();
        this.tenantRecords(tenantId).set(recordId, record(recordId, name, entityId));
        return recordId;
    }
    /**
     * Seeds a record carrying real typed values. `seed` above stores one string,
     * which is enough for a title but cannot express a JSON `true` -- and a
     * checkbox that renders `checked` only for a boolean cannot be observed
     * against a record whose boolean is the string "true".
     */
    seedValues(tenantId, values, entityId = definitions_js_1.FIXTURE_IDS.entityIds.parent) {
        const recordId = (0, node_crypto_1.randomUUID)();
        this.tenantRecords(tenantId).set(recordId, Object.freeze({
            archived: false,
            entityId,
            recordId,
            revision: 1,
            values: Object.freeze({ ...values }),
        }));
        return recordId;
    }
    async recordNonAccepted(request) {
        this.nonAcceptedCalls.push(request);
    }
    async execute(request) {
        if (!('arguments' in request) && this.operationFailure) {
            throw this.operationFailure;
        }
        return 'arguments' in request
            ? this.query(request)
            : this.operation(request);
    }
    async query(request) {
        this.queryCalls.push(request);
        const values = [...this.tenantRecords(request.context.tenantId).values()];
        const args = asRecord(request.arguments);
        const selected = request.definition.queryType === 'get'
            ? values.filter((entry) => entry.recordId === args.recordId)
            : values;
        const visible = args.includeArchived === true
            ? selected
            : selected.filter((entry) => !entry.archived);
        const records = request.list
            ? visible.map((entry) => projectedListRecord(request, entry))
            : visible;
        const result = {
            kind: 'semanticQueryResult',
            outcome: visible.length > 0 || request.definition.queryType === 'list'
                ? 'exact'
                : 'not-found',
            queryId: request.definition.queryId,
            records,
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_RESULT_VERSION,
            unsupportedReason: null,
        };
        return request.list
            ? { ...result, listCoverage: listCoverage(request, records.length) }
            : result;
    }
    async operation(request) {
        this.operationCalls.push(request);
        const input = asRecord(request.input);
        const recordId = String(input.recordId);
        const tenantRecords = this.tenantRecords(request.context.tenantId);
        const previous = tenantRecords.get(recordId);
        const values = asRecord(input.values ?? input.patch ?? {});
        const stored = operationRecord(request, previous, recordId, values);
        tenantRecords.set(recordId, stored);
        const links = {
            changeDocumentId: (0, node_crypto_1.randomUUID)(),
            domainEventId: (0, node_crypto_1.randomUUID)(),
            invocationId: (0, node_crypto_1.randomUUID)(),
            outboxId: (0, node_crypto_1.randomUUID)(),
        };
        this.trustFacts.push({ links, tenantId: request.context.tenantId });
        return {
            kind: 'semanticOperationResult',
            operationId: request.definition.operationId,
            outcome: 'succeeded',
            readBack: stored,
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_RESULT_VERSION,
            trust: links,
            unsupportedReason: null,
        };
    }
    tenantRecords(tenantId) {
        const existing = this.recordsByTenant.get(tenantId);
        if (existing)
            return existing;
        const created = new Map();
        this.recordsByTenant.set(tenantId, created);
        return created;
    }
}
function semanticGateways(policy, executor) {
    const operationMediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
    return {
        operationGateway: new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, executor, operationMediation),
        operationMediation,
        companyCivilDays: async (_view, _company, now, offsets) => (0, civil_date_js_1.utcCivilDays)(now, offsets),
        queryGateway: new semantic_query_gateway_js_1.SemanticQueryGateway(policy, executor),
    };
}
function hiddenValue(html, name) {
    const match = new RegExp(`name="${name}" value="([^"]+)"`).exec(html);
    strict_1.default.ok(match?.[1]);
    return match[1];
}
function fixedQueryGateway(outcome, records, coverage = listCoverage) {
    return new semantic_query_gateway_js_1.SemanticQueryGateway(new RecordingPolicy('ALLOW'), {
        async execute(request) {
            const projectedRecords = request.list
                ? records.map((entry) => projectedListRecord(request, entry))
                : records;
            const result = {
                kind: 'semanticQueryResult',
                outcome,
                queryId: request.definition.queryId,
                records: projectedRecords,
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_RESULT_VERSION,
                unsupportedReason: outcome === 'unsupported' ? 'fixture' : null,
            };
            return request.list
                ? {
                    ...result,
                    listCoverage: coverage(request, projectedRecords.length),
                }
                : result;
        },
    });
}
function projectedListRecord(request, record) {
    return Object.freeze({
        ...record,
        displayValues: Object.freeze(Object.fromEntries(request.definition.selections.map(({ fieldId }) => [
            fieldId,
            displayValue(record.values[fieldId]),
        ]))),
        relationLabels: Object.freeze({}),
    });
}
function displayValue(value) {
    if (value === null || value === undefined)
        return null;
    return typeof value === 'string' ? value : JSON.stringify(value);
}
function listCoverage(request, returnedCount) {
    strict_1.default.ok(request.list);
    return Object.freeze({
        effectivePageSize: request.list.query.effectivePageSize,
        hasMore: false,
        includeArchived: request.list.query.includeArchived,
        matchMode: request.list.query.matchMode,
        nextCursor: null,
        pageOffset: request.list.query.pageOffset,
        parentScope: null,
        projectedSearchValueCount: request.list.query.search.length === 0
            ? 0
            : request.definition.selections.length,
        requestedPageSize: request.list.query.requestedPageSize,
        returnedCount,
        schemaVersion: 'northstar.shared-list-result/v1',
        search: request.list.query.search,
        // Echoed as the PostgreSQL executor does (CATALOG-EXTRAS): the children
        // a search also matches through.
        ...(request.list.query.searchChildren
            ? { searchChildren: request.list.query.searchChildren }
            : {}),
        sort: request.list.query.sort,
        totalCount: request.list.query.pageOffset + returnedCount,
        truncatedByMaximum: request.list.query.truncatedByMaximum,
    });
}
function runtimeEntry(compiled, policy, identities, transform = (projections) => projections) {
    return new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async (request) => {
        const token = request.headers?.authorization;
        return typeof token === 'string' ? (identities[token] ?? null) : null;
    }), {
        async load(context) {
            return {
                environmentId: context.environmentId,
                pointer: { fence: 1, pointerId },
                projections: transform(runtimeProjections(compiled)),
                release: { contentHash: compiled.releaseRoot, releaseId },
                tenantId: context.tenantId,
            };
        },
    }, policy);
}
function scopedCreateProjections(projections, scopeParameterId, systemInput) {
    const operationPayload = structuredClone(projections.operation.payload);
    const create = operationPayload.operations.find((operation) => operation.operationId ===
        `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_create`);
    strict_1.default.ok(create);
    const contract = asRecord(create.inputContract);
    strict_1.default.ok(Array.isArray(contract.closedArgumentKeys));
    if (systemInput) {
        contract.closedArgumentKeys = [
            ...contract.closedArgumentKeys,
            'legalEntityId',
        ];
        strict_1.default.ok(contract.schemaVersion === 'northstar.module-input-contract/v1' ||
            contract.schemaVersion === 'northstar.module-input-contract/v3');
        contract.schemaVersion =
            contract.schemaVersion === 'northstar.module-input-contract/v1'
                ? 'northstar.module-input-contract/v2'
                : 'northstar.module-input-contract/v4';
        contract.systemInput = {
            argumentKey: 'legalEntityId',
            classification: 'INTERNAL',
            immutableAfterCreate: true,
            physicalColumn: 'legal_entity_id',
            required: true,
            valueKind: 'uuid',
        };
    }
    const queryPayload = structuredClone(projections.query.payload);
    const get = queryPayload.queries.find((query) => query.queryId === `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_get`);
    strict_1.default.ok(get);
    get.legalEntityScope = {
        cardinality: 'exactlyOne',
        kind: 'queryLegalEntityScope',
        operand: {
            kind: 'queryParameterReference',
            parameterId: scopeParameterId,
            schemaVersion: 'v5',
        },
        schemaVersion: 'v5',
    };
    get.parameters = [
        {
            orderKey: 10,
            parameterId: scopeParameterId,
            parameterType: {
                kind: 'legalEntityReferenceParameterType',
                schemaVersion: 'v5',
            },
        },
    ];
    return {
        ...projections,
        operation: {
            ...projections.operation,
            payload: operationPayload,
        },
        query: {
            ...projections.query,
            payload: queryPayload,
        },
    };
}
function scopedRelationProjections(projections, sourceScopeParameterId, targetScopeParameterId) {
    const operationPayload = structuredClone(projections.operation.payload);
    const create = operationPayload.operations.find((operation) => operation.operationId === CHILD_CREATE_OPERATION);
    strict_1.default.ok(create);
    const contract = asRecord(create.inputContract);
    strict_1.default.equal(contract.schemaVersion, 'northstar.module-input-contract/v3');
    strict_1.default.ok(Array.isArray(contract.closedArgumentKeys));
    contract.closedArgumentKeys = [
        ...contract.closedArgumentKeys,
        'legalEntityId',
    ];
    contract.schemaVersion = 'northstar.module-input-contract/v4';
    contract.systemInput = {
        argumentKey: 'legalEntityId',
        classification: 'INTERNAL',
        immutableAfterCreate: true,
        physicalColumn: 'legal_entity_id',
        required: true,
        valueKind: 'uuid',
    };
    const queryPayload = structuredClone(projections.query.payload);
    const scopeQuery = (queryId, parameterId) => {
        const query = queryPayload.queries.find((candidate) => candidate.queryId === queryId);
        strict_1.default.ok(query, `${queryId} must exist in the fixture`);
        query.legalEntityScope = {
            cardinality: 'exactlyOne',
            kind: 'queryLegalEntityScope',
            operand: {
                kind: 'queryParameterReference',
                parameterId,
                schemaVersion: 'v5',
            },
            schemaVersion: 'v5',
        };
        query.parameters = [
            {
                orderKey: 10,
                parameterId,
                parameterType: {
                    kind: 'legalEntityReferenceParameterType',
                    schemaVersion: 'v5',
                },
            },
        ];
    };
    scopeQuery(`${definitions_js_1.FIXTURE_IDS.namespace}:query.master_role_get`, sourceScopeParameterId);
    scopeQuery(`${definitions_js_1.FIXTURE_IDS.namespace}:query.master_list`, targetScopeParameterId);
    return {
        ...projections,
        operation: {
            ...projections.operation,
            payload: operationPayload,
        },
        query: {
            ...projections.query,
            payload: queryPayload,
        },
    };
}
function targetlessRelationProjections(projections, required) {
    const operationPayload = structuredClone(projections.operation.payload);
    const create = operationPayload.operations.find((operation) => operation.operationId === CHILD_CREATE_OPERATION);
    strict_1.default.ok(create);
    const contract = asRecord(create.inputContract);
    strict_1.default.equal(contract.schemaVersion, 'northstar.module-input-contract/v3');
    strict_1.default.ok(Array.isArray(contract.relationInputs));
    const relation = contract.relationInputs[0];
    strict_1.default.ok(isRecord(relation));
    contract.schemaVersion = 'northstar.module-input-contract/v1';
    delete relation.targetEntityId;
    relation.required = required;
    return {
        ...projections,
        operation: {
            ...projections.operation,
            payload: operationPayload,
        },
    };
}
async function issuedView(entry, token) {
    return entry.run({ headers: { authorization: token } }, (view) => view);
}
function identity(tenantId, environmentId, principalId) {
    return { environmentId, principalId, tenantId };
}
function record(recordId, name, entityId) {
    return Object.freeze({
        archived: false,
        entityId,
        recordId,
        revision: 1,
        values: Object.freeze({ [definitions_js_1.FIXTURE_IDS.fieldIds.parentName]: name }),
    });
}
function operationRecord(request, previous, recordId, values) {
    const kind = request.definition.effect.kind;
    const nextValues = kind === 'createRecordEffect'
        ? values
        : { ...(previous?.values ?? {}), ...values };
    return Object.freeze({
        archived: kind === 'archiveRecordEffect'
            ? true
            : kind === 'restoreRecordEffect'
                ? false
                : (previous?.archived ?? false),
        entityId: request.definition.effect.entity.targetId,
        recordId,
        revision: (previous?.revision ?? 0) + 1,
        values: Object.freeze(nextValues),
    });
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
    const manifestValue = decode(artifact(compiled, reference.artifactRoot));
    strict_1.default.ok(Array.isArray(manifestValue.chunks));
    const descriptor = manifestValue.chunks[0];
    strict_1.default.ok(isRecord(descriptor));
    strict_1.default.equal(typeof descriptor.contentHash, 'string');
    return {
        artifactRoot: reference.artifactRoot,
        familyId,
        instanceId: reference.instanceId,
        payload: decode(artifact(compiled, String(descriptor.contentHash))),
        payloadSchemaVersion: reference.payloadSchemaVersion,
        semanticDigest: reference.semanticDigest,
    };
}
function artifact(compiled, contentHash) {
    const value = compiled.bundle.artifacts.find((candidate) => candidate.contentHash === contentHash);
    strict_1.default.ok(value);
    return value;
}
function decode(value) {
    const decoded = JSON.parse(new TextDecoder().decode(value.canonicalBytes));
    strict_1.default.ok(isRecord(decoded));
    return decoded;
}
function compileFixture(definition = (0, definitions_js_1.ordinaryModuleV1)(), 
// Defaults to whatever the profile constant carries, so every existing caller
// keeps compiling exactly as before. Passed explicitly only by the field-kind
// tests, which need the unadopted v2 -- nothing they compile is recorded, so
// no lineage entry is minted (ADR-0047 §4a).
compilerSemanticProfileVersion = index_js_2.MODULE_COMPILER_PROFILE.compilerSemanticProfileVersion) {
    const normalized = (0, index_js_1.normalizeApplicationPackage)(definition);
    const result = (0, index_js_2.compileApplication)({
        dependencies: [],
        expectedActiveRelease: null,
        kind: 'compilerInput',
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes: new TextEncoder().encode((0, index_js_1.canonicalize)(normalized)),
        // Version-from-artifact: compile the fixture at the version it declares.
        profile: {
            ...index_js_2.MODULE_COMPILER_PROFILE,
            compilerSemanticProfileVersion,
            languageVersion: normalized.languageVersion,
            normalizationProfileVersion: normalized.normalizationProfileVersion,
        },
    });
    strict_1.default.equal(result.status, 'compiled', JSON.stringify(result.status === 'failed' ? result.diagnostics : null));
    return result;
}
async function listen(server) {
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    strict_1.default.ok(typeof address === 'object' && address !== null);
    return `http://127.0.0.1:${address.port}`;
}
async function close(server) {
    await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
    });
}
async function postIntent(baseUrl, surfaceId, submission) {
    const mediated = {
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        ...submission,
    };
    const response = await fetch(`${baseUrl}/?surface=${encodeURIComponent(surfaceId)}`, {
        body: new URLSearchParams(mediated),
        headers: {
            authorization: 'a',
            'content-type': 'application/x-www-form-urlencoded',
        },
        method: 'POST',
    });
    strict_1.default.equal(response.status, 200);
    const html = await response.text();
    if (!html.includes('data-confirmation-step="preview"'))
        return html;
    const confirmed = Object.fromEntries([
        ...html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g),
    ].map((match) => [match[1], match[2]]));
    const confirmedResponse = await fetch(`${baseUrl}/?surface=${encodeURIComponent(surfaceId)}`, {
        body: new URLSearchParams(confirmed),
        headers: {
            authorization: 'a',
            'content-type': 'application/x-www-form-urlencoded',
        },
        method: 'POST',
    });
    strict_1.default.equal(confirmedResponse.status, 200);
    return confirmedResponse.text();
}
/**
 * The refusal half of `INTENT_RENDERED_ARITY`, run as a table over all four
 * singular intents and asserted on the CODE rather than on a rendered page.
 *
 * The browser arm this supplements exercised `create` alone and observed a
 * page-level `INVALID_SURFACE_BINDING`, so three holes stayed green: a per-intent
 * exemption (`intent !== 'update' && bound > arity`), the same independently
 * for `archive` and `restore`, and a bare `throw` swapped in for
 * `invalidBinding(...)`. `INVALID_SURFACE_BINDING` is what the runtime renders
 * for any unreadable binding, so it cannot tell those apart.
 *
 * Each intent carries its admission twin, because a refusal control alone is
 * satisfiable by refusing everything (`review-tiers`, af44c6f).
 */
for (const intent of ['archive', 'create', 'restore', 'update']) {
    (0, node_test_1.default)(`a second active ${intent} operation is refused by name, and one is admitted`, async () => {
        const operationId = `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_${intent}`;
        // Admission twin first: the un-duplicated package binds, and binds exactly
        // one operation of this intent. Without it the refusal below would prove
        // nothing about the intent it names.
        const admitted = await masterRecordBinding(compileFixture());
        strict_1.default.equal(admitted.operations.filter((operation) => operation.intent === intent)
            .length, 1, `${intent} is not bound at all, so its refusal is untested`);
        const duplicated = (0, definitions_js_1.ordinaryModuleV1)();
        const operations = duplicated.operations;
        const original = operations.find((candidate) => candidate.operationId === operationId);
        strict_1.default.ok(original, `${operationId} is absent from the fixture`);
        operations.push({ ...original, operationId: `${operationId}_alternate` });
        await strict_1.default.rejects(async () => masterRecordBinding(compileFixture(duplicated)), (error) => {
            strict_1.default.ok(error instanceof surface_contract_js_1.SurfaceProjectionError, `${intent}: threw ${String(error)}, not a SurfaceProjectionError`);
            strict_1.default.equal(error.code, 'INVALID_SURFACE_BINDING');
            strict_1.default.match(error.message, new RegExp(`\\b${intent}\\b`));
            return true;
        });
    });
}
/**
 * RAIN WORKSPACE INTERACTION COMPLETION, milestone A. The composed Inventory
 * period lock declares two update operations (advance and reopen) and no form,
 * so its read-only List and Record rendered INVALID_SURFACE_BINDING. A family
 * with no form renders no update at all: the surplus is left unbound and the
 * read surfaces bind. A surplus that could still render -- archive, on the
 * Record -- is refused by name exactly as before, and the table above keeps a
 * family WITH a form refusing its surplus update.
 */
(0, node_test_1.default)('a form-less family leaves a surplus update unbound and still reads', async () => {
    const bindings = async (source, surfaceIds) => {
        const view = await issuedView(runtimeEntry(compileFixture(source), new RecordingPolicy('ALLOW'), {
            a: identity(tenantA, environmentA, principalA),
        }), 'a');
        const surfaces = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces;
        return surfaceIds.map((surfaceId) => {
            const surface = surfaces.find((candidate) => candidate.surfaceId === surfaceId);
            strict_1.default.ok(surface, surfaceId);
            return (0, surface_contract_js_1.readCompiledSurfaceDataBinding)(view, surface);
        });
    };
    // The composed period lock: two update operations, no form.
    for (const binding of await bindings((0, use_orders_design_js_1.ordersDesign)(), [
        'northstar.app:surface.inventory_period_lock_list',
        'northstar.app:surface.inventory_period_lock_detail',
    ]))
        strict_1.default.deepEqual(binding.operations.map((operation) => operation.intent), []);
    // The same surplus beside a form still refuses by name.
    const withForm = (0, use_orders_design_js_1.ordersDesign)();
    const operations = withForm.operations;
    const update = operations.find((candidate) => candidate.operationId === 'northstar.app:operation.party_update');
    strict_1.default.ok(update);
    operations.push({
        ...update,
        operationId: 'northstar.app:operation.party_update_alternate',
    });
    await strict_1.default.rejects(async () => bindings(withForm, ['northstar.app:surface.party_list']), (error) => {
        strict_1.default.ok(error instanceof surface_contract_js_1.SurfaceProjectionError);
        strict_1.default.equal(error.code, 'INVALID_SURFACE_BINDING');
        strict_1.default.match(error.message, /\bupdate\b/u);
        return true;
    });
});
/**
 * THE PACKET'S OWN PREMISE, executable for the first time on this tree.
 *
 * `PUR-1`'s shape is a document carrying a release AND a cancel. Both are
 * `transitionStateEffect`, and `operationIntent` maps both to `command` — the
 * exact collision this packet lifted. It could not be written before: `v5` cut
 * the state machine (`5g3-sm`) and this packet keyed the binding by operation
 * id, and only the merge of the two has both.
 *
 * The capability-pair arm in the browser suite exercises the same mechanism
 * through the other effect kind. This one is the real subject.
 */
(0, node_test_1.default)('two transitions on one entity bind as two commands, each addressable', async () => {
    const binding = await masterRecordBinding(compileFixture(twoTransitionPackage()));
    const commands = binding.operations.filter((operation) => operation.intent === 'command');
    strict_1.default.deepEqual(commands.map((operation) => operation.operationId), [
        `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_cancel`,
        `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_release`,
    ], 'both transitions must bind, and deterministically ordered');
    // Distinct ids are what makes them separately addressable; distinct labels
    // are what makes them separately pressable. Both are required and neither
    // implies the other.
    strict_1.default.deepEqual(commands.map((operation) => operation.label), ['Cancel', 'Release']);
    // A transition is not a capability, so the command bar's standing
    // explanation differs — the half of the merge `5g3-sm` owns.
    strict_1.default.deepEqual(commands.map((operation) => operation.capabilityId), [null, null]);
});
/**
 * THE CONFLICT RESOLUTION ITSELF, which the binding assertion above does not
 * reach — REVISE round 2.
 *
 * That test stops at the premise: transitions arrive with `capabilityId: null`.
 * The reviewer disproved it as evidence with the right instrument — revert
 * `component-registry.ts` to either parent and it stays green. Restoring the
 * `34f452e` half keeps `operationId` addressing while rendering "Draft staged"
 * for both transitions; restoring the `eb02adf` half keeps the transition
 * explanation while posting a shared `intent=command`. Neither revert is
 * noticed, so neither half was under test.
 *
 * `renderCapabilityCommand` merged both halves, so both must be observed on
 * the SAME rendered forms: the addressing (`34f452e`) and the effect-sensitive
 * explanation (`eb02adf`). Each assertion below has a presence arm and an
 * absence arm, because "the new thing is here" does not exclude "the old thing
 * is also here" — which is precisely how a half-reverted merge stays green.
 */
(0, node_test_1.default)('the merged command bar renders both halves on the same two transition forms', async () => {
    const compiled = compileFixture(twoTransitionPackage());
    const policy = new RecordingPolicy('ALLOW');
    const executor = new InMemoryGenericExecutor();
    const view = await issuedView(runtimeEntry(compiled, policy, {
        a: identity(tenantA, environmentA, principalA),
    }), 'a');
    // The record stands in its draft state: the command bar offers only the
    // moves that apply from the state a record is in (UX-COMMAND-BAR).
    const stateFieldIds = new Set();
    const visit = (node) => {
        if (Array.isArray(node))
            node.forEach(visit);
        else if (node && typeof node === 'object') {
            const value = node;
            if (value.kind === 'transitionStateEffect' &&
                typeof value.stateFieldId === 'string')
                stateFieldIds.add(value.stateFieldId);
            Object.values(value).forEach(visit);
        }
    };
    visit(view.projections);
    strict_1.default.equal(stateFieldIds.size, 1, 'one lifecycle field');
    const recordId = executor.seedValues(tenantA, {
        [definitions_js_1.FIXTURE_IDS.fieldIds.parentName]: 'Draft',
        [[...stateFieldIds][0]]: `${definitions_js_1.FIXTURE_IDS.namespace}:state.master_draft`,
    });
    const rendered = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, `/?surface=${encodeURIComponent(`${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_record`)}&record=${encodeURIComponent(recordId)}`, semanticGateways(policy, executor));
    strict_1.default.equal(rendered.statusCode, 200);
    const html = rendered.html;
    const forms = [
        ...html.matchAll(/<form class="capability-command"[\s\S]*?<\/form>/g),
    ].map((match) => match[0]);
    strict_1.default.equal(forms.length, 2, 'both transitions must render their own form');
    const namespace = definitions_js_1.FIXTURE_IDS.namespace;
    for (const action of ['cancel', 'release']) {
        const operationId = `${namespace}:operation.master_${action}`;
        const form = forms.find((candidate) => candidate.includes(operationId));
        strict_1.default.ok(form, `no form addresses ${operationId}`);
        // 34f452e's half: each form names its own operation on the wire...
        strict_1.default.match(form, new RegExp(`<input type="hidden" name="operationId" value="${operationId}">`));
        // ...and the shared intent addressing it replaced is gone. Without this
        // arm, a form carrying BOTH would pass — and both is what a partial
        // revert produces.
        strict_1.default.doesNotMatch(form, /name="intent"/);
        // eb02adf's half: a transition stages no draft, so it must not claim to;
        // LOOP-1: no command carries a developer sentence at all.
        strict_1.default.doesNotMatch(form, /This moves the record to its next state/);
        strict_1.default.doesNotMatch(form, /Draft staged/);
    }
    // Distinct labels and deterministic order, on the rendered page rather than
    // on the binding: the two controls must be separately pressable, not merely
    // separately addressable.
    const labels = forms.map((form) => /<button type="submit"[^>]*>([^<]+)<\/button>/.exec(form)?.[1]);
    strict_1.default.deepEqual(labels, ['Release', 'Cancel']);
});
/**
 * OWNER-REPAIR-1: a move that needs an approval, pressed on the record page.
 * Without one the page offers to ask; while one waits it says so; with one it
 * is the ordinary confirmation. A request or an approval of an earlier version
 * never blocks or misdescribes asking again. Asking submits exactly this move
 * of this version and invokes no operation.
 */
(0, node_test_1.default)('a move that needs an approval is asked for, waited for, and never run without it', async () => {
    const namespace = definitions_js_1.FIXTURE_IDS.namespace;
    const definition = JSON.parse(JSON.stringify(twoTransitionPackage())
        .replaceAll('"v5"', '"v6"')
        .replaceAll(/northstar\.normalization\/v\d/gu, 'northstar.normalization/v6'));
    const reference = (kind, targetId) => ({
        kind,
        schemaVersion: 'v6',
        targetId,
    });
    const [machine] = definition.stateMachines;
    const [release] = machine.transitions;
    const approve = `${namespace}:permission.master_approve_release`;
    definition.permissions.push({
        action: 'transition',
        kind: 'permissionDefinition',
        label: 'Approve release',
        permissionId: approve,
        resource: reference('entityReference', definitions_js_1.FIXTURE_IDS.entityIds.parent),
        schemaVersion: 'v6',
    });
    release.approval = {
        decider: reference('permissionReference', approve),
        kind: 'moveApproval',
        schemaVersion: 'v6',
    };
    for (const operation of definition.operations)
        if (String(operation.operationId).endsWith('master_release'))
            operation.confirmation = 'humanRequired';
    const policy = new RecordingPolicy('ALLOW');
    const view = await issuedView(runtimeEntry(compileFixture(definition), policy, {
        a: identity(tenantA, environmentA, principalA),
    }), 'a');
    const record = {
        archived: false,
        entityId: definitions_js_1.FIXTURE_IDS.entityIds.parent,
        recordId: (0, node_crypto_1.randomUUID)(),
        revision: 3,
        values: {},
    };
    let invoked = 0;
    const submitted = [];
    // Oldest first, as the engine lists them. `live` is a request for exactly
    // this version of the record, whoever made it: the engine keeps only one.
    let history = [];
    let live = false;
    const operationMediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
    const gateways = {
        queryGateway: fixedQueryGateway('exact', [record]),
        operationMediation,
        operationGateway: new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, {
            async execute() {
                invoked++;
                throw Object.assign(new Error('needs an approval'), {
                    name: 'ModuleRuntimeInterpreterError',
                    code: 'MODULE_MOVE_APPROVAL_REQUIRED',
                });
            },
            async recordNonAccepted() { },
        }, operationMediation),
        recordApprovals: {
            submit: async (...args) => {
                // STEPS-2: the words for the figures of a list; this move has none.
                const [, operationId, input, company, describe, ...more] = args;
                strict_1.default.deepEqual([typeof describe, more], ['function', []]);
                submitted.push([operationId, input, company]);
                if (live)
                    throw Object.assign(new Error('already asked'), {
                        name: 'ModuleRuntimeInterpreterError',
                        code: 'MODULE_MOVE_APPROVAL_ALREADY_REQUESTED',
                    });
                return (0, node_crypto_1.randomUUID)();
            },
            history: async () => history.map((request) => ({
                operationId: `${namespace}:operation.master_release`,
                decisionReason: null,
                ...request,
            })),
            worklist: async () => [],
            decide: async () => 'notDecidable',
        },
    };
    const url = `/?surface=${encodeURIComponent(`${namespace}:surface.master_record`)}&record=${record.recordId}`;
    const press = (more = {}) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, url, {
        operationId: `${namespace}:operation.master_release`,
        recordId: record.recordId,
        expectedRevision: '3',
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        ...more,
    }, gateways);
    const step = (html) => /data-move-approval="(\w+)"/u.exec(html)?.[1];
    const none = await press();
    strict_1.default.deepEqual([none.statusCode, step(none.html)], [200, 'ask']);
    strict_1.default.match(none.html, />Ask for approval</u);
    strict_1.default.equal(submitted.length, 0, 'pressing the move asked by itself');
    const asked = await press({ askApproval: 'yes' });
    strict_1.default.deepEqual([asked.statusCode, step(asked.html)], [200, 'asked']);
    strict_1.default.deepEqual(submitted, [
        [
            `${namespace}:operation.master_release`,
            { expectedRevision: 3, recordId: record.recordId },
            null,
        ],
    ]);
    for (const [had, shown] of [
        ['PENDING', 'waiting'],
        // A declined or used approval is no approval: ask again.
        ['DECLINED', 'ask'],
        ['CONSUMED', 'ask'],
    ]) {
        history = [{ status: had }];
        strict_1.default.equal(step((await press()).html), shown, had);
    }
    // Review N9: the person who asked reads that it was declined, and why.
    history = [{ status: 'DECLINED', decisionReason: 'Price <not> agreed' }];
    strict_1.default.match((await press()).html, /The last request was declined: Price &lt;not&gt; agreed/u);
    history = [{ status: 'APPROVED' }];
    const confirm = await press();
    strict_1.default.equal(step(confirm.html), undefined);
    strict_1.default.equal(invoked, 0, 'the move ran before it was confirmed');
    // The record changed since: the engine refuses, and the page says why.
    const stale = await press({
        confirmationGrant: hiddenValue(confirm.html, 'confirmationGrant'),
    });
    strict_1.default.deepEqual([stale.statusCode, step(stale.html), invoked], [409, 'unusable', 1]);
    strict_1.default.match(stale.html, />Ask for approval</u);
    // Review N2: a waiting request may be for an earlier version of the record,
    // so the page that says one waits also lets the person ask again.
    history = [{ status: 'PENDING' }];
    const waiting = await press();
    strict_1.default.equal(step(waiting.html), 'waiting');
    strict_1.default.match(waiting.html, />Ask again</u, 'a request for an older version blocks asking again');
    submitted.splice(0);
    strict_1.default.equal(step((await press({ askApproval: 'yes' })).html), 'asked');
    strict_1.default.equal(submitted.length, 1);
    // Review N3: an old approval nobody used never hides the newer request.
    history = [{ status: 'APPROVED' }, { status: 'PENDING' }];
    strict_1.default.equal(step((await press()).html), 'waiting', 'an old approval misdescribes the request that waits');
    // The newer approval is used, whatever was left waiting before it.
    history = [{ status: 'PENDING' }, { status: 'APPROVED' }];
    strict_1.default.equal(step((await press()).html), undefined);
    // Review N4: a colleague is shown no request of another person. Asking for
    // the version already asked for goes on to the confirmation, which the
    // engine lets through only with an approval; asking itself runs nothing.
    history = [];
    live = true;
    const before = invoked;
    const colleague = await press({ askApproval: 'yes' });
    strict_1.default.equal(colleague.statusCode, 200, 'a colleague cannot go on with an approval someone else asked for');
    strict_1.default.match(colleague.html, /data-confirmation-step="preview"/u);
    strict_1.default.doesNotMatch(colleague.html, /name="askApproval"/u);
    strict_1.default.equal(invoked, before, 'asking ran the move');
    const refused = await press({
        confirmationGrant: hiddenValue(colleague.html, 'confirmationGrant'),
    });
    strict_1.default.deepEqual([refused.statusCode, step(refused.html)], [409, 'unusable']);
    strict_1.default.match(refused.html, /may still be waiting for a decision/u);
    // A move with no approval declared is untouched.
    const cancel = await press({
        operationId: `${namespace}:operation.master_cancel`,
    });
    strict_1.default.equal(step(cancel.html), undefined);
});
/** `ordinaryModuleV1` restamped at v5, carrying a two-transition machine. */
function twoTransitionPackage() {
    const version = 'v5';
    const reference = (kind, targetId) => ({
        kind,
        schemaVersion: version,
        targetId,
    });
    // Node-version purity is uniform within a package revision, so a v5 machine
    // in a v3 package is refused: the whole package is restamped.
    const restamp = (value) => {
        if (Array.isArray(value))
            return value.map(restamp);
        if (value !== null && typeof value === 'object') {
            return Object.fromEntries(Object.entries(value).map(([key, inner]) => [
                key,
                key === 'schemaVersion' ? version : restamp(inner),
            ]));
        }
        return value;
    };
    const definition = restamp((0, definitions_js_1.ordinaryModuleV1)());
    definition.languageVersion = version;
    // The record surface needs a command bar for the two transitions to have
    // anywhere to render. `entitySurfaces` gives each surface one slot.
    const recordSurface = definition.surfaces.find((surface) => surface.surfaceId === `${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_record`);
    strict_1.default.ok(recordSurface && Array.isArray(recordSurface.slots));
    recordSurface.slots.push({
        content: {
            kind: 'opaqueSurfaceContentReference',
            schemaVersion: version,
            targetId: definitions_js_1.FIXTURE_IDS.contentCapabilityId,
        },
        kind: 'surfaceSlot',
        orderKey: 20,
        schemaVersion: version,
        slot: 'commandBar',
        slotId: `${definitions_js_1.FIXTURE_IDS.namespace}:slot.master_record_command_bar`,
    });
    const namespace = definitions_js_1.FIXTURE_IDS.namespace;
    const entityId = definitions_js_1.FIXTURE_IDS.entityIds.parent;
    const draft = `${namespace}:state.master_draft`;
    const moves = [
        {
            action: 'release',
            orderKey: 10,
            to: `${namespace}:state.master_released`,
        },
        {
            action: 'cancel',
            orderKey: 20,
            to: `${namespace}:state.master_cancelled`,
        },
    ];
    definition.stateMachines = [
        {
            entity: reference('entityReference', entityId),
            initialState: reference('stateReference', draft),
            kind: 'stateMachineDefinition',
            machineId: `${namespace}:machine.master_lifecycle`,
            schemaVersion: version,
            states: [
                {
                    kind: 'stateDefinition',
                    label: 'Draft',
                    orderKey: 10,
                    schemaVersion: version,
                    stateId: draft,
                },
                ...moves.map((move, index) => ({
                    kind: 'stateDefinition',
                    label: move.action,
                    orderKey: 20 + index * 10,
                    schemaVersion: version,
                    stateId: move.to,
                })),
            ],
            transitions: moves.map((move) => ({
                fromState: reference('stateReference', draft),
                kind: 'transitionDefinition',
                label: `${move.action} master`,
                orderKey: move.orderKey,
                // ADR-0050 §7: a transition's permission must EQUAL its operation's,
                // refused at compile time as COMPILER_TRANSITION_PERMISSION_MISMATCH.
                permission: reference('permissionReference', `${namespace}:permission.master_${move.action}`),
                schemaVersion: version,
                toState: reference('stateReference', move.to),
                transitionId: `${namespace}:transition.master_${move.action}`,
            })),
        },
    ];
    for (const move of moves) {
        definition.permissions.push({
            action: 'transition',
            kind: 'permissionDefinition',
            label: `master ${move.action}`,
            permissionId: `${namespace}:permission.master_${move.action}`,
            resource: reference('entityReference', entityId),
            schemaVersion: version,
        });
        definition.operations.push({
            confirmation: 'none',
            effect: {
                kind: 'transitionStateEffect',
                schemaVersion: version,
                transition: reference('transitionReference', `${namespace}:transition.master_${move.action}`),
            },
            kind: 'operationDefinition',
            module: reference('moduleReference', definitions_js_1.FIXTURE_IDS.moduleId),
            operationId: `${namespace}:operation.master_${move.action}`,
            permission: reference('permissionReference', `${namespace}:permission.master_${move.action}`),
            readBack: reference('queryReference', `${namespace}:query.master_get`),
            schemaVersion: version,
            tier: 'o0',
        });
    }
    return definition;
}
/** Reads the master record surface's binding out of a compiled fixture. */
async function masterRecordBinding(compiled) {
    const policy = new RecordingPolicy('ALLOW');
    const view = await issuedView(runtimeEntry(compiled, policy, {
        a: identity(tenantA, environmentA, principalA),
    }), 'a');
    const surface = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((candidate) => candidate.surfaceId === `${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_record`);
    strict_1.default.ok(surface);
    return (0, surface_contract_js_1.readCompiledSurfaceDataBinding)(view, surface);
}
/**
 * ADR-0051 §4's structural boundary, tested where it is enforced rather than
 * where it is described. The helper cannot see a submission, so the only way
 * the gateway's `operationId` can be wrong is for the resolved operation to be
 * wrong -- which is what `boundOperation` and the ratchet hold.
 */
(0, node_test_1.default)('the gateway request carries the resolved operation id and nothing from the wire', () => {
    const operation = Object.freeze({
        capabilityId: null,
        confirmation: 'none',
        inputFields: null,
        intent: 'command',
        label: 'Release',
        operationId: `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_release`,
        precondition: Object.freeze({}),
        systemInputArgumentKey: null,
    });
    const input = { expectedRevision: 1, recordId: 'r-1' };
    const request = (0, surface_runtime_js_1.semanticOperationRequestFor)(operation, input, null, 'k-1');
    strict_1.default.equal(request.operationId, operation.operationId);
    strict_1.default.deepEqual(Object.keys(request).sort(), [
        'confirmationGrant',
        'idempotencyKey',
        'input',
        'operationId',
        'schemaVersion',
    ]);
    strict_1.default.equal(Object.isFrozen(request), true);
    // The leak the argument list makes inexpressible: an `input` carrying its
    // own `operationId` cannot reach the envelope, because nothing spreads it.
    const hostile = (0, surface_runtime_js_1.semanticOperationRequestFor)(operation, { ...input, operationId: 'northstar.forged:operation.evil' }, null, 'k-2');
    strict_1.default.equal(hostile.operationId, operation.operationId);
});
function asRecord(value) {
    strict_1.default.ok(isRecord(value));
    return value;
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
// RAIN-META-SALES: an unrelated package, with every product identity renamed.
function workshopComposition(label) {
    const definition = JSON.parse(JSON.stringify((0, definitions_js_1.ordinaryModuleV1)())
        .replaceAll('northstar.modulefixture', 'workshop.jobs')
        .replaceAll('master_role', 'assignment')
        .replaceAll('master', 'job')
        .replaceAll('"v3"', '"v6"')
        .replaceAll('northstar.normalization/v3', 'northstar.normalization/v6'));
    const surfaces = definition.surfaces;
    const surface = surfaces.find((value) => value.surfaceId === 'workshop.jobs:surface.job_record');
    const ref = (kind, targetId) => ({
        kind,
        schemaVersion: 'v6',
        targetId,
    });
    surface.composition = {
        kind: 'surfaceComposition',
        schemaVersion: 'v6',
        fields: [
            {
                columnId: 'workshop.jobs:column.name',
                label,
                orderKey: 10,
                field: 'workshop.jobs:field.job_name',
            },
        ],
        children: [
            {
                datasetId: 'workshop.jobs:dataset.assignments',
                label: 'Assigned work',
                orderKey: 10,
                query: ref('queryReference', 'workshop.jobs:query.assignment_list'),
                parent: {
                    relationId: 'workshop.jobs:relation.assignment_parent',
                    ownership: 'parentScopedChild',
                    value: { source: 'record', field: 'recordId' },
                },
                columns: [
                    {
                        columnId: 'workshop.jobs:column.role',
                        label: 'Responsibility',
                        orderKey: 10,
                        field: 'workshop.jobs:field.assignment_kind',
                    },
                ],
            },
        ],
        actions: [
            {
                actionId: 'workshop.jobs:action.retire',
                label: 'Retire assignment',
                description: 'Archive this assignment.',
                orderKey: 10,
                datasetId: 'workshop.jobs:dataset.assignments',
                conditions: [],
                inputs: [],
                steps: [
                    {
                        stepId: 'workshop.jobs:step.archive',
                        operation: ref('operationReference', 'workshop.jobs:operation.assignment_archive'),
                        bindings: [
                            {
                                path: ['recordId'],
                                value: { source: 'selected', field: 'recordId' },
                            },
                            {
                                path: ['expectedRevision'],
                                value: { source: 'selected', field: 'revision' },
                            },
                        ],
                    },
                ],
            },
        ],
    };
    surface.slots.push(...['sections', 'commandBar'].map((slot, index) => ({
        kind: 'surfaceSlot',
        schemaVersion: 'v6',
        slot,
        slotId: `workshop.jobs:slot.extra_${index}`,
        orderKey: 20 + index,
        content: ref('opaqueSurfaceContentReference', 'workshop.jobs:capability.standard_surface_content'),
    })));
    surface.slots.push({
        kind: 'surfaceSlot',
        schemaVersion: 'v6',
        slot: 'childTables',
        slotId: 'workshop.jobs:slot.children',
        orderKey: 60,
        content: ref('opaqueSurfaceContentReference', 'workshop.jobs:capability.standard_surface_content'),
    });
    return definition;
}
function presentedWorkshop(label, reverse = false, dialog = false) {
    const value = workshopComposition(label);
    const surface = value.surfaces.find((surface) => surface.composition);
    const composition = surface.composition;
    composition.presentation = {
        header: { title: composition.fields[0].columnId, subtitle: [], facts: [] },
        context: { label, description: 'Select an assignment to retire it.' },
        recordActions: 'progressive',
        technicalDetails: 'progressive',
        ...(dialog
            ? { task: { mode: 'nativeDialog', fallback: 'page' } }
            : {}),
    };
    const child = composition.children[0];
    if (dialog)
        child.sort = [
            {
                fieldId: child.columns[0]
                    .field,
                direction: 'ascending',
            },
        ];
    child.presentation = {
        selection: 'explicit',
        ...(dialog ? { compact: 'scrollTable' } : {}),
        description: 'Assignments scoped to this workshop job.',
    };
    child.columns[0].presentation = { role: 'primary', priority: 0 };
    child.columns.push({
        columnId: 'workshop.jobs:column.revision',
        label: 'Version',
        field: 'revision',
        orderKey: 20,
        presentation: { role: reverse ? 'detail' : 'quantity', priority: 1 },
    });
    composition.actions[0].presentation = { placement: 'selection' };
    surface.slots.push({
        kind: 'surfaceSlot',
        schemaVersion: 'v6',
        slot: 'titleStatus',
        slotId: 'workshop.jobs:slot.header',
        orderKey: 1,
        content: {
            kind: 'opaqueSurfaceContentReference',
            schemaVersion: 'v6',
            targetId: 'workshop.jobs:capability.standard_surface_content',
        },
    });
    return value;
}
(0, node_test_1.default)('v6 composition renders two compiled presentation revisions and renamed non-Sales child actions through the same runtime', async () => {
    const first = compileFixture(workshopComposition('Work title'));
    const second = compileFixture(workshopComposition('Assignment heading'));
    strict_1.default.notEqual(first.releaseRoot, second.releaseRoot);
    const presented = compileFixture(presentedWorkshop('Assignments'));
    const varied = compileFixture(presentedWorkshop('Responsibilities', true));
    const dialog = compileFixture(presentedWorkshop('Dialog assignments', false, true));
    strict_1.default.notEqual(presented.releaseRoot, varied.releaseRoot);
    const policy = new RecordingPolicy('ALLOW');
    const root = {
        entityId: 'workshop.jobs:entity.job',
        recordId: (0, node_crypto_1.randomUUID)(),
        revision: 1,
        archived: false,
        values: { 'workshop.jobs:field.job_name': 'Warehouse audit' },
    };
    const child = {
        entityId: 'workshop.jobs:entity.assignment',
        recordId: (0, node_crypto_1.randomUUID)(),
        revision: 7,
        archived: false,
        values: { 'workshop.jobs:field.assignment_kind': 'Supervisor' },
    };
    const observed = [];
    const executor = new InMemoryGenericExecutor();
    let gateways = {
        ...semanticGateways(policy, executor),
        queryGateway: new semantic_query_gateway_js_1.SemanticQueryGateway(policy, {
            async execute(request) {
                observed.push(request);
                return {
                    kind: 'semanticQueryResult',
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_RESULT_VERSION,
                    queryId: request.definition.queryId,
                    outcome: 'exact',
                    unsupportedReason: null,
                    records: request.list ? [child] : [root],
                    ...(request.list
                        ? {
                            listCoverage: {
                                ...listCoverage(request, 1),
                                parentScope: request.list.query.parentScope,
                            },
                        }
                        : {}),
                };
            },
        }),
    };
    for (const [compiled, label] of [
        [first, 'Work title'],
        [second, 'Assignment heading'],
        [presented, 'Assignments'],
        [varied, 'Responsibilities'],
        [dialog, 'Dialog assignments'],
    ]) {
        const view = await issuedView(runtimeEntry(compiled, policy, {
            a: identity(tenantA, environmentA, principalA),
        }), 'a');
        const surface = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((value) => value.surfaceId === 'workshop.jobs:surface.job_record');
        const url = new URL('http://fixture/');
        url.searchParams.set('surface', surface.surfaceId);
        url.searchParams.set('record', root.recordId);
        url.searchParams.set('dataset', 'workshop.jobs:dataset.assignments');
        url.searchParams.set('select:workshop.jobs:dataset.assignments', child.recordId);
        const data = await (0, surface_composition_js_1.loadSurfaceComposition)(view, surface, root, url.href, null, gateways);
        strict_1.default.equal(data.children[0]?.status, 'ready');
        strict_1.default.equal(data.selected?.recordId, child.recordId);
        if (surface.composition?.presentation) {
            strict_1.default.match((0, surface_composition_js_1.renderCompositionHeader)(surface, data), /<h1>Warehouse audit<\/h1>/);
            const children = (0, surface_composition_js_1.renderCompositionChildren)(data, surface, view);
            // LINE-ROWS-1: an enum value no option declares reads "Unknown choice (...)".
            strict_1.default.match(children, /<strong>Unknown choice \(Supervisor\)<\/strong>/);
            strict_1.default.doesNotMatch(children, /Selected record actions/);
            strict_1.default.match(children, compiled === varied
                ? /Supporting details/
                : /data-cell-role="quantity"/);
            const html = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, url.href, gateways);
            strict_1.default.match(html.html, /composition-header/);
            strict_1.default.match(html.html, /composition-local-actions/);
        }
        else
            strict_1.default.match((0, surface_composition_js_1.renderCompositionFields)(surface, data), new RegExp(label));
        strict_1.default.match((0, surface_composition_js_1.renderCompositionChildren)(data), /Supervisor/);
        strict_1.default.match((0, surface_composition_js_1.renderCompositionActions)(surface, data, view), /Retire assignment/);
        strict_1.default.deepEqual(observed.at(-1)?.list?.query.parentScope, {
            relationId: 'workshop.jobs:relation.assignment_parent',
            recordId: root.recordId,
        });
        if (compiled === dialog)
            strict_1.default.deepEqual(observed.at(-1)?.list?.query.sort, [
                {
                    fieldId: 'workshop.jobs:field.assignment_kind',
                    direction: 'ascending',
                },
            ]);
    }
    // Removing the provider's exact-scope receipt must fail the child, never show a broad list.
    const view = await issuedView(runtimeEntry(first, policy, {
        a: identity(tenantA, environmentA, principalA),
    }), 'a');
    const surface = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((value) => value.surfaceId === 'workshop.jobs:surface.job_record');
    gateways = { ...gateways, queryGateway: fixedQueryGateway('exact', [child]) };
    const refused = await (0, surface_composition_js_1.loadSurfaceComposition)(view, surface, root, '/', null, gateways);
    strict_1.default.equal(refused.children[0]?.status, 'failed');
    strict_1.default.deepEqual(refused.children[0]?.rows, []);
    strict_1.default.doesNotMatch((0, surface_composition_js_1.renderCompositionActions)(surface, refused, view), /Retire assignment/);
});
(0, node_test_1.default)('Record presentation refuses unresolved headers, ambiguous hierarchy and implicit write selection', () => {
    for (const mutate of [
        (value) => {
            value.presentation.header.title =
                'workshop.jobs:column.absent';
        },
        (value) => {
            value.children[0].columns[1].presentation.role = 'primary';
        },
        (value) => {
            value.actions[0].presentation.placement = 'row';
        },
        (value) => {
            value.children[0].presentation.selection = 'none';
        },
        (value) => {
            delete value.presentation;
        },
    ]) {
        const authored = presentedWorkshop('Assignments');
        mutate(authored.surfaces.find((value) => value.composition).composition);
        strict_1.default.throws(() => (0, index_js_1.normalizeApplicationPackage)(authored));
    }
});
(0, node_test_1.default)('Task presentation requires explicit page fallback and declared child sorting', () => {
    for (const policy of [
        { mode: 'nativeDialog' },
        { mode: 'nativeDialog', fallback: 'hidden' },
        { mode: 'salesDialog', fallback: 'page' },
    ]) {
        const definition = presentedWorkshop('Assignments');
        const surface = definition.surfaces.find((surface) => surface.composition);
        surface.composition.presentation.task =
            policy;
        strict_1.default.throws(() => (0, index_js_1.normalizeApplicationPackage)(definition), canonical_model_1.CanonicalModelError);
    }
    const definition = presentedWorkshop('Assignments', false, true);
    const surface = definition.surfaces.find((surface) => surface.composition);
    surface.composition.children[0].sort = [
        {
            fieldId: 'workshop.jobs:field.unavailable',
            direction: 'ascending',
        },
    ];
    strict_1.default.throws(() => (0, index_js_1.normalizeApplicationPackage)(definition), canonical_model_1.CanonicalModelError);
});
(0, node_test_1.default)('v6 composition refuses undeclared context, operation fields and cyclic child dependencies', () => {
    const valid = workshopComposition('Work title');
    (0, index_js_1.normalizeApplicationPackage)(valid);
    for (const mutate of [
        (composition) => {
            composition.fields[0].field = 'workshop.jobs:field.missing';
        },
        (composition) => {
            composition.actions[0].conditions = [
                {
                    value: { source: 'input', inputId: composition.actions[0].actionId },
                    operator: 'equals',
                    compare: 'x',
                },
            ];
        },
        (composition) => {
            composition.children[0].parent.value = {
                source: 'selected',
                datasetId: composition.children[0].datasetId,
                field: 'recordId',
            };
        },
        (composition) => {
            composition.actions[0].steps[0].bindings[0].path = [
                'values',
                'workshop.jobs:field.job_name',
            ];
        },
    ]) {
        const candidate = structuredClone(valid);
        const surface = candidate.surfaces.find((value) => value.composition);
        mutate(surface.composition);
        strict_1.default.throws(() => (0, index_js_1.normalizeApplicationPackage)(candidate), /CANON_SCHEMA_INVALID/);
    }
});
(0, node_test_1.default)('composed tasks retain reviewed inputs and retry keys, and stop on committed withheld read-back', async () => {
    for (const outcome of ['lost', 'withheld', 'refused']) {
        const withheld = outcome === 'withheld';
        const definition = workshopComposition('Work title');
        const authoredSurface = definition.surfaces.find((surface) => surface.composition);
        const composition = authoredSurface.composition;
        const ref = (kind, targetId) => ({
            kind,
            schemaVersion: 'v6',
            targetId,
        });
        // Mutate authored data, then compile; no HTML or pinned projection is fabricated.
        authoredSurface.composition.actions =
            [
                {
                    actionId: 'workshop.jobs:action.rename',
                    label: 'Rename work',
                    description: 'Update the work title.',
                    orderKey: 10,
                    conditions: [],
                    inputs: [
                        {
                            inputId: 'workshop.jobs:input.title',
                            label: 'New title',
                            orderKey: 10,
                            type: 'text',
                            required: true,
                        },
                    ],
                    steps: [
                        {
                            stepId: 'workshop.jobs:step.rename',
                            operation: ref('operationReference', 'workshop.jobs:operation.job_update'),
                            bindings: [
                                {
                                    path: ['recordId'],
                                    value: { source: 'record', field: 'recordId' },
                                },
                                {
                                    path: ['expectedRevision'],
                                    value: { source: 'record', field: 'revision' },
                                },
                                {
                                    path: ['patch', 'workshop.jobs:field.job_name'],
                                    value: {
                                        source: 'input',
                                        inputId: 'workshop.jobs:input.title',
                                    },
                                },
                            ],
                        },
                        ...(withheld
                            ? [
                                {
                                    stepId: 'workshop.jobs:step.after',
                                    operation: ref('operationReference', 'workshop.jobs:operation.job_archive'),
                                    bindings: [
                                        {
                                            path: ['recordId'],
                                            value: {
                                                source: 'step',
                                                stepId: 'workshop.jobs:step.rename',
                                                field: 'recordId',
                                            },
                                        },
                                        {
                                            path: ['expectedRevision'],
                                            value: {
                                                source: 'step',
                                                stepId: 'workshop.jobs:step.rename',
                                                field: 'revision',
                                            },
                                        },
                                    ],
                                },
                            ]
                            : []),
                    ],
                },
            ];
        composition.children = [];
        const operation = definition.operations.find((operation) => operation.operationId === 'workshop.jobs:operation.job_update');
        operation.confirmation = 'humanRequired';
        const compiled = compileFixture(definition);
        const policy = new RecordingPolicy('ALLOW');
        const view = await issuedView(runtimeEntry(compiled, policy, {
            a: identity(tenantA, environmentA, principalA),
        }), 'a');
        const surface = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((surface) => surface.surfaceId === 'workshop.jobs:surface.job_record');
        const root = {
            entityId: 'workshop.jobs:entity.job',
            recordId: (0, node_crypto_1.randomUUID)(),
            revision: 3,
            archived: false,
            values: { 'workshop.jobs:field.job_name': 'Original' },
        };
        const calls = [];
        const mediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
        const gateways = {
            queryGateway: fixedQueryGateway('exact', [root]),
            operationMediation: mediation,
            operationGateway: new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, {
                async execute(request) {
                    calls.push(request);
                    if (outcome === 'refused')
                        throw Object.assign(new Error('Nothing new to bill on Job 7.'), {
                            code: 'SEMANTIC_OPERATION_INPUT_INVALID',
                        });
                    if (!withheld && calls.length === 1)
                        throw new Error('Simulated lost transport after acceptance');
                    return {
                        kind: 'semanticOperationResult',
                        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_RESULT_VERSION,
                        operationId: request.definition.operationId,
                        outcome: 'succeeded',
                        readBack: withheld ? null : { ...root, revision: 4 },
                        unsupportedReason: null,
                        trust: {
                            invocationId: (0, node_crypto_1.randomUUID)(),
                            changeDocumentId: (0, node_crypto_1.randomUUID)(),
                            domainEventId: (0, node_crypto_1.randomUUID)(),
                            outboxId: (0, node_crypto_1.randomUUID)(),
                        },
                    };
                },
                async recordNonAccepted() { },
            }, mediation),
        };
        const url = `/?surface=${encodeURIComponent(surface.surfaceId)}&record=${root.recordId}`;
        const submit = (body) => (0, surface_composition_js_1.submitCompositionAction)(view, surface, url, { compositionAction: 'workshop.jobs:action.rename', ...body }, gateways, (html) => ({ statusCode: 200, html }));
        const initial = await submit({});
        const taskToken = hiddenValue(initial.html, 'taskToken');
        const direct = await submit({
            taskToken,
            taskStage: 'apply',
            'workshop.jobs:input.title': 'Bypass review',
        });
        strict_1.default.match(direct.html, /COMPOSITION_TASK_UNAVAILABLE/u);
        strict_1.default.equal(calls.length, 0);
        const invalid = await submit({
            taskToken,
            taskStage: 'prepare',
            'workshop.jobs:input.title': '',
        });
        strict_1.default.match(invalid.html, /COMPOSITION_INPUT_INVALID/);
        strict_1.default.equal(calls.length, 0);
        const preview = await submit({
            taskToken,
            taskStage: 'prepare',
            'workshop.jobs:input.title': 'Reviewed title',
        });
        strict_1.default.match(preview.html, /Reviewed title/);
        strict_1.default.equal(calls.length, 0);
        await strict_1.default.rejects(() => gateways.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: 'workshop.jobs:operation.job_update',
            input: {
                recordId: root.recordId,
                expectedRevision: 3,
                patch: { 'workshop.jobs:field.job_name': 'Bypass' },
            },
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: null,
        }, mediation.issueInvocation(view, 'AGENT')));
        strict_1.default.equal(calls.length, 0, 'the actual gateway rejects missing confirmation');
        const result = await submit({
            taskToken,
            taskStage: 'confirm',
            preparedId: hiddenValue(preview.html, 'preparedId'),
        });
        strict_1.default.equal(calls.length, 1);
        if (outcome === 'refused') {
            // BILL-TAKEN-1: the engine's own words, not "Save unavailable".
            strict_1.default.match(result.html, /data-plain-refusal><p>Nothing new to bill on Job 7\.<\/p>/u);
            strict_1.default.doesNotMatch(result.html, /COMPOSITION_UNCERTAIN|value="retry"/u);
        }
        else if (withheld) {
            strict_1.default.match(result.html, /COMPOSITION_COMMITTED_WITHHELD/);
            await submit({ taskToken, taskStage: 'retry' });
            strict_1.default.equal(calls.length, 1, 'no dependent step runs after withheld read-back');
        }
        else {
            strict_1.default.match(result.html, /COMPOSITION_UNCERTAIN/);
            strict_1.default.match(result.html, /Reviewed title/);
            const done = await submit({
                taskToken,
                taskStage: 'retry',
                'workshop.jobs:input.title': 'Tampered',
            });
            strict_1.default.match(done.html, /COMPOSITION_COMPLETE/);
            strict_1.default.equal(calls.length, 2);
            strict_1.default.deepEqual(calls[1].input, calls[0].input);
            strict_1.default.equal(calls[1].idempotencyKey, calls[0].idempotencyKey);
            strict_1.default.deepEqual(calls[1].input, {
                recordId: root.recordId,
                expectedRevision: 3,
                patch: { 'workshop.jobs:field.job_name': 'Reviewed title' },
            });
        }
    }
});
(0, node_test_1.default)('cached pinned query catalogs keep whole-catalog refusal, view isolation and current policy', async () => {
    const compiled = compileFixture();
    let allowed = true;
    const policy = new RecordingPolicy(() => (allowed ? 'ALLOW' : 'DENY'));
    const identities = { a: identity(tenantA, environmentA, principalA) };
    const view = await issuedView(runtimeEntry(compiled, policy, identities), 'a');
    const queryId = `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_get`;
    strict_1.default.ok((0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, queryId));
    strict_1.default.ok((0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, queryId));
    const mutablePayload = structuredClone(view.projections.query.payload);
    const projectionOnly = {
        projections: {
            query: { ...view.projections.query, payload: mutablePayload },
        },
    };
    strict_1.default.ok((0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(projectionOnly, queryId));
    mutablePayload.queries.push(mutablePayload.queries[0]);
    strict_1.default.throws(() => (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(projectionOnly, queryId), /duplicate queryId/);
    const gateway = new semantic_query_gateway_js_1.SemanticQueryGateway(policy, new InMemoryGenericExecutor());
    const request = {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: {
            recordId: 'a6000000-0000-4000-8000-000000000006',
            includeArchived: false,
        },
    };
    await gateway.invoke(view, request);
    allowed = false;
    await strict_1.default.rejects(() => gateway.invoke(view, request), /permission|denied/i);
    const malformed = await issuedView(runtimeEntry(compiled, policy, identities, (projections) => {
        const payload = structuredClone(projections.query.payload);
        payload.queries.push(payload.queries[0]);
        return {
            ...projections,
            query: { ...projections.query, payload: payload },
        };
    }), 'a');
    // A valid first match must not bypass a duplicate later in another view's
    // catalog; failure must not publish a partially validated cache either.
    for (const id of [queryId, `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_list`])
        strict_1.default.throws(() => (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(malformed, id), /duplicate queryId/);
});
function deferredSignal() {
    let resolve;
    const promise = new Promise((done) => {
        resolve = done;
    });
    return { promise, resolve };
}
async function correctionTaskFixture(dialog = false, summary = false) {
    const definition = presentedWorkshop('Work title', false, dialog);
    const surface = definition.surfaces.find((value) => value.composition);
    const composition = surface.composition;
    const ref = (kind, targetId) => ({
        kind,
        schemaVersion: 'v6',
        targetId,
    });
    // A separate declared permission lets a label dependency fail while root and child reads remain allowed.
    const fields = definition.fields;
    const nameField = fields.find((value) => value.fieldId === 'workshop.jobs:field.job_name');
    for (const [index, suffix] of ['amount', 'notes', 'utc_instant'].entries())
        fields.push({
            ...structuredClone(nameField),
            fieldId: `workshop.jobs:field.job_${suffix}`,
            label: suffix,
            orderKey: 100 + index,
            presence: 'optional',
        });
    const queries = definition.queries;
    for (const type of ['get', 'list']) {
        const source = queries.find((value) => value.queryId === `workshop.jobs:query.job_${type}`);
        queries.push({
            ...JSON.parse(JSON.stringify(source).replaceAll(':selection.job_', ':selection.location_')),
            queryId: `workshop.jobs:query.location_${type}`,
            permission: ref('permissionReference', type === 'get'
                ? 'workshop.jobs:permission.location_label_read'
                : 'workshop.jobs:permission.location_read'),
        });
    }
    for (const suffix of ['location_read', 'location_label_read'])
        definition.permissions.push({
            kind: 'permissionDefinition',
            schemaVersion: 'v6',
            permissionId: `workshop.jobs:permission.${suffix}`,
            label: 'Read location labels',
            action: 'read',
            resource: ref('entityReference', 'workshop.jobs:entity.job'),
        });
    composition.fields.push({
        columnId: 'workshop.jobs:column.location',
        label: 'Location',
        orderKey: 20,
        field: 'recordId',
        reference: {
            query: ref('queryReference', 'workshop.jobs:query.location_get'),
            labelField: ref('fieldReference', 'workshop.jobs:field.job_name'),
        },
    });
    composition.actions = [
        {
            actionId: 'workshop.jobs:action.change',
            label: 'Change assignment',
            description: 'Review assignment inputs.',
            orderKey: 10,
            datasetId: 'workshop.jobs:dataset.assignments',
            conditions: [],
            inputs: [
                {
                    inputId: 'workshop.jobs:input.quantity',
                    label: 'Quantity',
                    orderKey: 10,
                    type: 'quantity',
                    required: true,
                },
                {
                    inputId: 'workshop.jobs:input.location',
                    label: 'Location',
                    orderKey: 20,
                    type: 'reference',
                    required: true,
                    query: ref('queryReference', 'workshop.jobs:query.location_list'),
                    labelField: ref('fieldReference', 'workshop.jobs:field.job_name'),
                },
            ],
            steps: [
                {
                    stepId: 'workshop.jobs:step.change',
                    operation: ref('operationReference', 'workshop.jobs:operation.job_update'),
                    bindings: [
                        {
                            path: ['recordId'],
                            value: { source: 'record', field: 'recordId' },
                        },
                        {
                            path: ['expectedRevision'],
                            value: { source: 'record', field: 'revision' },
                        },
                        {
                            path: ['patch', 'workshop.jobs:field.job_amount'],
                            value: {
                                source: 'input',
                                inputId: 'workshop.jobs:input.quantity',
                            },
                        },
                        {
                            path: ['patch', 'workshop.jobs:field.job_notes'],
                            value: {
                                source: 'input',
                                inputId: 'workshop.jobs:input.location',
                            },
                        },
                        {
                            path: ['patch', 'workshop.jobs:field.job_utc_instant'],
                            value: { source: 'generated', value: 'instant' },
                        },
                    ],
                },
                {
                    stepId: 'workshop.jobs:step.after',
                    operation: ref('operationReference', 'workshop.jobs:operation.job_archive'),
                    bindings: [
                        {
                            path: ['recordId'],
                            value: {
                                source: 'step',
                                stepId: 'workshop.jobs:step.change',
                                field: 'recordId',
                            },
                        },
                        {
                            path: ['expectedRevision'],
                            value: {
                                source: 'step',
                                stepId: 'workshop.jobs:step.change',
                                field: 'revision',
                            },
                        },
                    ],
                },
            ],
        },
    ];
    if (summary) {
        const child = composition.children[0];
        const source = fields.find((value) => value.fieldId === 'workshop.jobs:field.assignment_kind');
        for (const [index, suffix] of ['amount', 'unit'].entries()) {
            fields.push({
                ...structuredClone(source),
                fieldId: `workshop.jobs:field.assignment_${suffix}`,
                fieldType: {
                    kind: 'textFieldType',
                    schemaVersion: 'v6',
                    maximumLength: 240,
                },
                label: suffix,
                orderKey: 120 + index,
            });
            for (const query of queries.filter((value) => value.sourceEntity.targetId ===
                'workshop.jobs:entity.assignment'))
                query.selections.push({
                    kind: 'querySelection',
                    schemaVersion: 'v6',
                    selectionId: `workshop.jobs:selection.assignment_${suffix}_${query.queryType}`,
                    field: ref('fieldReference', `workshop.jobs:field.assignment_${suffix}`),
                    orderKey: 120 + index,
                });
            child.columns.push({
                columnId: `workshop.jobs:column.${suffix}`,
                label: suffix,
                orderKey: 120 + index,
                field: `workshop.jobs:field.assignment_${suffix}`,
                presentation: {
                    role: suffix === 'amount' ? 'quantity' : 'secondary',
                    priority: 120 + index,
                },
            });
        }
        const column = (columnId) => ({
            datasetId: child.datasetId,
            columnId: `workshop.jobs:column.${columnId}`,
        });
        composition.actions[0].presentation = {
            placement: 'selection',
            task: {
                summary: {
                    identity: column('role'),
                    quantity: {
                        value: column('amount'),
                        unit: column('unit'),
                        label: 'hours assigned',
                    },
                },
                confirmation: {
                    title: 'Assign',
                    reviewLabel: 'Review assignment',
                    confirmLabel: 'Confirm assignment',
                    quantity: {
                        source: 'input',
                        inputId: 'workshop.jobs:input.quantity',
                    },
                    unit: column('unit'),
                    context: { source: 'input', inputId: 'workshop.jobs:input.location' },
                },
            },
        };
    }
    definition.operations.find((value) => value.operationId === 'workshop.jobs:operation.job_update').confirmation = 'humanRequired';
    const compiled = compileFixture(definition);
    const denied = new Set();
    const policy = new RecordingPolicy((request) => denied.has(request.permissionId) ? 'DENY' : 'ALLOW');
    const view = await issuedView(runtimeEntry(compiled, policy, {
        a: identity(tenantA, environmentA, principalA),
    }), 'a');
    const root = {
        entityId: 'workshop.jobs:entity.job',
        recordId: (0, node_crypto_1.randomUUID)(),
        revision: 3,
        archived: false,
        values: { 'workshop.jobs:field.job_name': 'PROTECTED_ROOT_SENTINEL' },
    };
    const child = {
        entityId: 'workshop.jobs:entity.assignment',
        recordId: (0, node_crypto_1.randomUUID)(),
        revision: 7,
        archived: false,
        values: {
            'workshop.jobs:field.assignment_kind': 'PROTECTED_CHILD_SENTINEL',
            ...(summary
                ? {
                    'workshop.jobs:field.assignment_amount': '12',
                    'workshop.jobs:field.assignment_unit': 'hours',
                }
                : {}),
        },
    };
    const locations = ['A', 'B'].map((suffix) => ({
        ...root,
        recordId: (0, node_crypto_1.randomUUID)(),
        values: { 'workshop.jobs:field.job_name': `PROTECTED_LOCATION_${suffix}` },
    }));
    const calls = [];
    const effects = [];
    let beforeReferenceList;
    let execute;
    let withheld = false;
    const mediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
    const trust = {
        invocationId: (0, node_crypto_1.randomUUID)(),
        changeDocumentId: (0, node_crypto_1.randomUUID)(),
        domainEventId: (0, node_crypto_1.randomUUID)(),
        outboxId: (0, node_crypto_1.randomUUID)(),
    };
    const gateways = {
        queryGateway: new semantic_query_gateway_js_1.SemanticQueryGateway(policy, {
            async execute(request) {
                if (request.definition.queryId === 'workshop.jobs:query.location_list')
                    await beforeReferenceList?.();
                const records = request.definition.queryId.includes(':query.location_')
                    ? request.list
                        ? locations
                        : [locations[0]]
                    : request.list
                        ? [child]
                        : [root];
                return {
                    kind: 'semanticQueryResult',
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_RESULT_VERSION,
                    queryId: request.definition.queryId,
                    outcome: 'exact',
                    unsupportedReason: null,
                    records,
                    ...(request.list
                        ? {
                            listCoverage: {
                                ...listCoverage(request, records.length),
                                parentScope: request.list.query.parentScope,
                            },
                        }
                        : {}),
                };
            },
        }),
        operationMediation: mediation,
        operationGateway: new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, {
            async execute(request) {
                calls.push(request);
                if (!effects.includes(request.idempotencyKey))
                    effects.push(request.idempotencyKey);
                await execute?.(request);
                return {
                    kind: 'semanticOperationResult',
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_RESULT_VERSION,
                    operationId: request.definition.operationId,
                    outcome: 'succeeded',
                    readBack: withheld ? null : { ...root, revision: 4 },
                    unsupportedReason: null,
                    trust,
                };
            },
            async recordNonAccepted() { },
        }, mediation),
    };
    const url = `/?surface=workshop.jobs%3Asurface.job_record&record=${root.recordId}&dataset=workshop.jobs%3Adataset.assignments&select:workshop.jobs:dataset.assignments=${child.recordId}`;
    const submit = (body) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, url, { compositionAction: 'workshop.jobs:action.change', ...body }, gateways);
    const initial = await submit({});
    strict_1.default.match(initial.html, /PROTECTED_ROOT_SENTINEL/);
    strict_1.default.match(initial.html, /PROTECTED_CHILD_SENTINEL/);
    strict_1.default.match(initial.html, /PROTECTED_LOCATION_A/);
    const taskToken = hiddenValue(initial.html, 'taskToken');
    const prepare = (quantity, location) => submit({
        taskToken,
        taskStage: 'prepare',
        'workshop.jobs:input.quantity': quantity,
        'workshop.jobs:input.location': location,
    });
    const confirmation = (html) => ({
        taskToken,
        taskStage: 'confirm',
        preparedId: /name="preparedId" value="([^"]*)"/.exec(html)?.[1] ?? '',
    });
    return {
        initial,
        submit,
        prepare,
        confirmation,
        taskToken,
        denied,
        calls,
        effects,
        locations,
        renameChild(value) {
            child.values['workshop.jobs:field.assignment_kind'] = value;
        },
        trust,
        beforeReferences(value) {
            beforeReferenceList = value;
        },
        onExecute(value) {
            execute = value;
        },
        setWithheld() {
            withheld = true;
        },
    };
}
const assertTaskRedacted = (response) => {
    strict_1.default.doesNotMatch(JSON.stringify(response), /PROTECTED_(?:ROOT_SENTINEL|CHILD_SENTINEL|LOCATION_[AB])/, 'the complete response must not redisclose protected cached data');
};
(0, node_test_1.default)('explicit Task summary and frozen proposal reuse non-Sales declarations in dialog and page', async (t) => {
    for (const dialog of [true, false])
        await t.test(dialog ? 'native dialog' : 'page', async () => {
            const fixture = await correctionTaskFixture(dialog, true);
            const summary = fixture.initial.html.match(/<section class="composition-task-summary"[^>]*>[\s\S]*?<\/section>/)?.[0] ?? '';
            strict_1.default.match(summary, /PROTECTED_CHILD_SENTINEL/);
            strict_1.default.match(summary, /12 hours/);
            strict_1.default.doesNotMatch(summary, /Version/);
            strict_1.default.match(fixture.initial.html, /<summary>Supporting details<\/summary>/);
            let reads = 0;
            fixture.beforeReferences(async () => {
                if (++reads === 2) {
                    fixture.renameChild('CURRENT_ASSIGNMENT_LABEL');
                    fixture.locations[0].values['workshop.jobs:field.job_name'] = 'CURRENT_LOCATION_LABEL';
                }
            });
            const review = await fixture.prepare('8', fixture.locations[0].recordId);
            const proposed = review.html.match(/<section class="composition-task-confirmation"[^>]*>[\s\S]*?<\/section>/)?.[0] ?? '';
            strict_1.default.match(proposed, /Assign <strong>8 hours<\/strong>/);
            strict_1.default.match(proposed, /PROTECTED_CHILD_SENTINEL/);
            strict_1.default.match(proposed, /PROTECTED_LOCATION_A/);
            strict_1.default.doesNotMatch(proposed, /CURRENT_LOCATION_LABEL/);
            strict_1.default.match(review.html, />Confirm assignment<\/button>/);
            strict_1.default.equal(fixture.calls.length, 0);
            await fixture.submit({
                ...fixture.confirmation(review.html),
                'workshop.jobs:input.quantity': '99',
                'workshop.jobs:input.location': fixture.locations[1].recordId,
            });
            strict_1.default.equal(fixture.calls.length, 2);
            strict_1.default.equal(fixture.calls[0].input.patch['workshop.jobs:field.job_amount'], '8');
            await fixture.submit(fixture.confirmation(review.html));
            strict_1.default.equal(fixture.calls.length, 2);
            fixture.denied.add('workshop.jobs:permission.assignment_read');
            assertTaskRedacted(await fixture.submit(fixture.confirmation(review.html)));
        });
});
(0, node_test_1.default)('Task summaries refuse foreign selections, mismatched scope and undeclared confirmation inputs', () => {
    for (const change of [
        (task) => {
            task.summary.identity.datasetId = 'northstar.app:dataset.order_shipments';
        },
        (task) => {
            task.summary.quantity.unit.datasetId =
                'northstar.app:dataset.fulfillment_lines';
        },
        (task) => {
            task.confirmation.quantity = {
                source: 'input',
                inputId: 'northstar.app:input.location',
            };
        },
        (task) => {
            task.summary.identity.columnId = 'northstar.app:column.missing';
        },
    ]) {
        const definition = (0, use_orders_design_js_1.ordersDesign)();
        const surface = definition.surfaces.find((value) => value.composition?.actions.some((action) => action.actionId === 'northstar.app:action.ship_reserved'));
        const task = surface.composition.actions.find((action) => action.actionId === 'northstar.app:action.ship_reserved').presentation.task;
        change(task);
        strict_1.default.throws(() => compileFixture(definition), (error) => error instanceof canonical_model_1.CanonicalModelError &&
            /task/.test(JSON.stringify(error)));
    }
});
/** Bounded order-entry witnesses: real canonical contracts/gateways, synthetic storage. */
/**
 * A well-formed quantity the stub provider refuses as MODULE_FIELD_VALUE_INVALID.
 * The editor admits it -- it is a plain decimal inside the declared bounds -- so
 * it stands for a provider rule the editor cannot know, and the refusal arrives
 * after earlier save steps have committed, which is what F2/F3 exercise.
 */
const PROVIDER_REFUSED_QUANTITY = '404';
/** A line's own value that is visible before read loss and redacted after it. */
const CHILD_SENTINEL = '424242.4242';
class OrderEntryExecutor {
    rows = new Map();
    owners = new Map();
    calls = [];
    receipts = new Map();
    failingQueries = new Set();
    failAt = 0;
    failAfterCommitAt = 0;
    onControlledFailure = null;
    withheld = false;
    namespace = 'northstar.app';
    /**
     * Opt-in shared-list paging like the PostgreSQL executor: substring search
     * over the selected fields, pages of the effective size in insertion order,
     * and cursors minted for the exact query shape. Off, every list returns all
     * rows, as the existing witnesses expect.
     */
    pageLists = false;
    /** List executions per query that reached this executor, for bounded-work checks. */
    listReads = new Map();
    /**
     * Reads of a query wait while it is held, so a test can deliver answers
     * out of order. `hold` returns the release.
     */
    holds = new Map();
    hold(queryId) {
        let release;
        this.holds.set(queryId, new Promise((resolve) => {
            release = resolve;
        }));
        return () => {
            this.holds.delete(queryId);
            release();
        };
    }
    seed(entity, values, scope) {
        const recordId = (0, node_crypto_1.randomUUID)();
        this.rows.set(recordId, {
            recordId,
            entityId: `${this.namespace}:entity.${entity}`,
            // Like a newly added nullable storage column in the PostgreSQL DTO.
            values: {
                ...(entity === 'purchase_order'
                    ? {
                        [`${this.namespace}:field.purchase_order_supplier_reference`]: null,
                    }
                    : {}),
                ...values,
            },
            revision: 1,
            archived: false,
        });
        if (scope)
            this.owners.set(recordId, scope);
        return recordId;
    }
    /** A party with active roles, as the picker's declared eligibility reads them. */
    seedParty(values, roles = ['customer', 'supplier']) {
        const party = this.seed('party', values);
        for (const role of roles)
            this.seed('party_role', {
                [`${this.namespace}:field.party_role_kind`]: `${this.namespace}:option.${role}`,
                [`${this.namespace}:field.party_role_status`]: `${this.namespace}:option.active`,
                [`${this.namespace}:relation.party_role_party`]: party,
            });
        return party;
    }
    async recordNonAccepted() { }
    async execute(request) {
        if ('arguments' in request) {
            await this.holds.get(request.definition.queryId);
            if (this.failingQueries.has(request.definition.queryId))
                throw new Error('Isolated provider read failure');
            const args = asRecord(request.arguments);
            const scope = request.definition.legalEntityScope
                ? args[request.definition.legalEntityScope.operand.parameterId]
                : null;
            const parent = request.list?.query.parentScope;
            const reference = request.list?.query.referenceScope;
            const fieldFilters = request.list?.query.fieldFilters;
            const related = request.list?.relatedFilter;
            // Like the PostgreSQL executor: exact filters and the related-record
            // existence check apply before paging, and both are echoed.
            const selected = [...this.rows.values()].filter((row) => row.entityId === request.definition.sourceEntityId &&
                (!this.owners.has(row.recordId) ||
                    this.owners.get(row.recordId) === scope) &&
                (!row.archived || args.includeArchived === true) &&
                (!args.recordId || row.recordId === args.recordId) &&
                (!parent || row.values[parent.relationId] === parent.recordId) &&
                (!reference ||
                    row.values[reference.relationId] === reference.recordId) &&
                (fieldFilters ?? []).every((filter) => row.values[filter.fieldId] === filter.value) &&
                (!related ||
                    [...this.rows.values()].some((candidate) => candidate.entityId === related.relatedEntityId &&
                        !candidate.archived &&
                        candidate.values[related.relationId] === row.recordId &&
                        related.fieldFilters.every((filter) => candidate.values[filter.fieldId] === filter.value))));
            // Like the PostgreSQL statement: progress sums the row's active lines
            // and their active done rows inside the row's own company, and an open
            // or before filter narrows the set before paging. Both are echoed.
            // Whole units only in this witness.
            const progress = request.list?.progress;
            const beforeFilters = request.list?.query.beforeFilters;
            const figures = (row) => {
                if (!progress)
                    return null;
                const company = this.owners.get(row.recordId);
                const active = (candidate, entityId) => candidate.entityId === entityId &&
                    !candidate.archived &&
                    this.owners.get(candidate.recordId) === company;
                const lines = [...this.rows.values()].filter((candidate) => active(candidate, progress.linesEntityId) &&
                    candidate.values[progress.lines.relationId] === row.recordId);
                const ordered = lines.reduce((total, line) => total + Number(line.values[progress.lines.fieldId]), 0);
                const done = [...this.rows.values()]
                    .filter((candidate) => active(candidate, progress.doneEntityId) &&
                    lines.some((line) => candidate.values[progress.done.relationId] === line.recordId))
                    .reduce((total, entry) => total + Number(entry.values[progress.done.fieldId]), 0);
                const open = !progress.openIn ||
                    progress.openIn.values.includes(String(row.values[progress.openIn.fieldId]))
                    ? ordered - done
                    : 0;
                return { ordered, done, open };
            };
            // Like the PostgreSQL statement (SUPPLY-WARNINGS): a line's coverage is
            // what its covering rows' related rows hold; its uncovered quantity is
            // what it has open less that, never below zero; per item, free stock --
            // the plus sums less the minus sums over rows holding the item's id, in
            // the row's company, never below zero -- covers it, and the rest is
            // short, stated in the short states only. Covered counts each line at
            // most for what it has open. Whole units only in this witness.
            const supplied = new Map();
            const supplyOf = (row) => {
                const supply = progress?.supply;
                if (!progress || !supply)
                    return null;
                const known = supplied.get(row.recordId);
                if (known)
                    return known;
                const company = this.owners.get(row.recordId);
                const entityOf = (queryId) => progress.supplyEntityIds[queryId];
                const live = (candidate, entityId) => candidate.entityId === entityId &&
                    !candidate.archived &&
                    this.owners.get(candidate.recordId) === company;
                const all = [...this.rows.values()];
                const holding = (related, held) => all
                    .filter((candidate) => live(candidate, entityOf(related.queryId)) &&
                    candidate.values[related.relationId] === held.recordId)
                    .reduce((total, candidate) => total + Number(candidate.values[related.fieldId]), 0);
                const lines = all
                    .filter((candidate) => live(candidate, progress.linesEntityId) &&
                    candidate.values[progress.lines.relationId] === row.recordId)
                    .map((line) => {
                    const done = all
                        .filter((candidate) => live(candidate, progress.doneEntityId) &&
                        candidate.values[progress.done.relationId] === line.recordId)
                        .reduce((total, entry) => total + Number(entry.values[progress.done.fieldId]), 0);
                    const covered = all
                        .filter((candidate) => live(candidate, entityOf(supply.coverage.queryId)) &&
                        candidate.values[supply.coverage.relationId] ===
                            line.recordId)
                        .reduce((total, cover) => total + holding(supply.coverage.related, cover), 0);
                    return {
                        item: String(line.values[supply.itemFieldId] ?? ''),
                        open: Number(line.values[progress.lines.fieldId]) - done,
                        covered,
                    };
                });
                // A parent through a relation, or the record whose id the rows hold
                // in a reference field: a location belongs to no company.
                const parentHolds = (candidate, within) => {
                    const parent = this.rows.get(String(candidate.values[within.referenceFieldId ?? within.relationId ?? '']));
                    return (parent !== undefined &&
                        parent.entityId === entityOf(within.queryId) &&
                        !parent.archived &&
                        (within.referenceFieldId !== undefined ||
                            this.owners.get(parent.recordId) === company) &&
                        within.values.includes(String(parent.values[within.fieldId])));
                };
                const part = (sum, item) => all
                    .filter((candidate) => live(candidate, entityOf(sum.rows.queryId)) &&
                    candidate.values[sum.rows.matchFieldId] === item &&
                    (!sum.within || parentHolds(candidate, sum.within)))
                    .reduce((total, candidate) => {
                    const quantity = sum.rows.quantityFieldId
                        ? Number(candidate.values[sum.rows.quantityFieldId])
                        : 0;
                    const related = sum.related ? holding(sum.related, candidate) : 0;
                    return (total +
                        (sum.sum === 'rows'
                            ? quantity
                            : sum.sum === 'related'
                                ? related
                                : Math.max(quantity - related, 0)));
                }, 0);
                const uncovered = new Map();
                for (const line of lines)
                    uncovered.set(line.item, (uncovered.get(line.item) ?? 0) +
                        Math.max(line.open - line.covered, 0));
                const stated = !supply.shortIn ||
                    supply.shortIn.values.includes(String(row.values[supply.shortIn.fieldId]));
                let short = 0;
                if (stated)
                    for (const [item, left] of uncovered) {
                        if (left <= 0)
                            continue;
                        const free = supply.free.plus.reduce((total, sum) => total + part(sum, item), 0) -
                            supply.free.minus.reduce((total, sum) => total + part(sum, item), 0);
                        short += Math.max(left - Math.max(free, 0), 0);
                    }
                const answer = {
                    covered: lines.reduce((total, line) => total + Math.min(line.covered, Math.max(line.open, 0)), 0),
                    short,
                };
                supplied.set(row.recordId, answer);
                return answer;
            };
            // Like the PostgreSQL statement (REPLENISHMENT): each figure adds up
            // rows of its own query's entity that hold the listed row's id, in the
            // List's company; totals, bands and the latest parent follow, and a
            // kept band narrows the set before paging. Echoed like progress.
            const listed = request.list?.figures;
            const figured = new Map();
            const figuresOf = (row) => {
                if (!listed)
                    return null;
                const known = figured.get(row.recordId);
                if (known)
                    return known;
                const entityOf = (queryId) => listed.entityIds[queryId];
                const live = (candidate, queryId) => candidate.entityId === entityOf(queryId) &&
                    !candidate.archived &&
                    this.owners.get(candidate.recordId) === scope;
                const matching = (rows) => [...this.rows.values()].filter((candidate) => live(candidate, rows.queryId) &&
                    candidate.values[rows.matchFieldId] === row.recordId);
                // A parent through a relation, or the record whose id the rows hold
                // in a reference field: a location belongs to no company (LOCATIONS).
                const parentOf = (candidate, within) => {
                    const parent = this.rows.get(String(candidate.values[within.referenceFieldId ?? within.relationId ?? '']));
                    return parent &&
                        (within.referenceFieldId === undefined
                            ? live(parent, within.queryId)
                            : parent.entityId === entityOf(within.queryId) &&
                                !parent.archived) &&
                        within.values.includes(String(parent.values[within.fieldId]))
                        ? parent
                        : null;
                };
                const values = {};
                const labels = {};
                const numbers = new Map();
                for (const sum of listed.figures.sums) {
                    let total = 0;
                    for (const candidate of matching(sum.rows)) {
                        if (sum.within && !parentOf(candidate, sum.within))
                            continue;
                        const quantity = sum.rows.quantityFieldId
                            ? Number(candidate.values[sum.rows.quantityFieldId])
                            : 0;
                        const related = sum.related
                            ? [...this.rows.values()]
                                .filter((pointing) => live(pointing, sum.related.queryId) &&
                                pointing.values[sum.related.relationId] ===
                                    candidate.recordId)
                                .reduce((added, pointing) => added + Number(pointing.values[sum.related.fieldId]), 0)
                            : 0;
                        total +=
                            sum.sum === 'rows'
                                ? quantity
                                : sum.sum === 'related'
                                    ? related
                                    : Math.max(quantity - related, 0);
                    }
                    numbers.set(sum.figureId, total);
                }
                const operand = (value) => {
                    if ('figureId' in value)
                        return numbers.get(value.figureId) ?? null;
                    const stated = row.values[value.fieldId];
                    return stated === null || stated === undefined
                        ? null
                        : Number(stated);
                };
                // CATALOG-EXTRAS: by the row's own enumeration, a field, a figure,
                // or the List company's percentage of one; nothing stated, nothing.
                const taken = (value) => {
                    if (value === undefined)
                        return null;
                    if (!('percent' in value))
                        return operand(value);
                    const of = operand(value.percent.of);
                    const company = this.rows.get(String(scope));
                    const percent = company?.entityId === entityOf(value.percent.company.queryId)
                        ? company.values[value.percent.company.fieldId]
                        : undefined;
                    return of === null || percent === null || percent === undefined
                        ? null
                        : (of * Number(percent)) / 100;
                };
                for (const choice of listed.figures.choices ?? []) {
                    const by = String(row.values[choice.byFieldId] ?? '');
                    const hit = choice.cases.find((entry) => entry.values.includes(by));
                    numbers.set(choice.figureId, hit ? taken(hit.value) : taken(choice.otherwise));
                }
                for (const total of listed.figures.totals ?? []) {
                    const parts = [
                        ...total.plus.map((value) => operand(value)),
                        ...total.minus.map((value) => {
                            const part = operand(value);
                            return part === null ? null : -part;
                        }),
                    ];
                    // An unstated field leaves the total unstated, never 0.
                    const added = parts.some((part) => part === null)
                        ? null
                        : parts.reduce((sum, part) => sum + part, 0);
                    numbers.set(total.figureId, added !== null && total.floor === 'zero'
                        ? Math.max(added, 0)
                        : added);
                }
                for (const [figureId, number] of numbers)
                    values[figureId] = number === null ? null : String(number);
                for (const band of listed.figures.bands ?? []) {
                    const of = numbers.get(band.of) ?? null;
                    const hit = band.cases.find((entry) => {
                        if (entry.when)
                            return entry.when.values.includes(String(row.values[entry.when.fieldId]));
                        const compared = entry.below ?? entry.atMost;
                        const threshold = 'value' in compared ? Number(compared.value) : operand(compared);
                        if (of === null || threshold === null)
                            return false;
                        return entry.below ? of < threshold : of <= threshold;
                    });
                    values[band.figureId] = hit ? hit.value : band.otherwise;
                }
                for (const latest of listed.figures.latest ?? []) {
                    const parents = matching(latest.rows)
                        .map((candidate) => parentOf(candidate, latest.within))
                        .filter((parent) => parent !== null)
                        .sort((left, right) => String(right.values[latest.byFieldId] ?? '').localeCompare(String(left.values[latest.byFieldId] ?? '')) || right.recordId.localeCompare(left.recordId));
                    const value = parents[0]?.values[latest.valueFieldId];
                    const labelled = typeof value === 'string' ? this.rows.get(value) : undefined;
                    values[latest.figureId] = typeof value === 'string' ? value : null;
                    labels[latest.figureId] =
                        labelled?.entityId === entityOf(latest.label.queryId)
                            ? displayValue(labelled.values[latest.label.fieldId])
                            : null;
                }
                const answer = { values, labels };
                figured.set(row.recordId, answer);
                return answer;
            };
            const kept = request.list?.query.figures?.keep;
            const narrowed = selected.filter((row) => (!kept ||
                kept.values.includes(String(figuresOf(row)?.values[kept.figureId]))) &&
                (!progress?.openOnly || (figures(row)?.open ?? 0) > 0) &&
                (!progress?.supply?.keep ||
                    (supplyOf(row)?.[progress.supply.keep] ?? 0) > 0) &&
                (beforeFilters ?? []).every((filter) => {
                    const value = row.values[filter.fieldId];
                    return (typeof value === 'string' &&
                        Date.parse(value) < Date.parse(filter.before));
                }));
            const project = (row) => {
                const listedFigures = figuresOf(row);
                if (listedFigures) {
                    const projected = projectedListRecord(request, row);
                    return {
                        ...projected,
                        values: { ...projected.values, ...listedFigures.values },
                        displayValues: {
                            ...projected.displayValues,
                            ...listedFigures.labels,
                        },
                    };
                }
                const projected = projectedListRecord(request, row);
                const summed = figures(row);
                const supply = supplyOf(row);
                return summed && progress
                    ? {
                        ...projected,
                        values: {
                            ...projected.values,
                            [progress.outputs.ordered]: String(summed.ordered),
                            [progress.outputs.done]: String(summed.done),
                            [progress.outputs.open]: String(summed.open),
                            ...(supply && progress.supply
                                ? {
                                    [progress.supply.outputs.covered]: String(supply.covered),
                                    [progress.supply.outputs.short]: String(supply.short),
                                }
                                : {}),
                        },
                    }
                    : projected;
            };
            const echoed = {
                ...(reference ? { referenceScope: reference } : {}),
                ...(fieldFilters ? { fieldFilters } : {}),
                ...(request.list?.query.relatedFilter
                    ? { relatedFilter: request.list.query.relatedFilter }
                    : {}),
                ...(request.list?.query.progress
                    ? { progress: request.list.query.progress }
                    : {}),
                ...(request.list?.query.figures
                    ? { figures: request.list.query.figures }
                    : {}),
                ...(beforeFilters ? { beforeFilters } : {}),
                ...(request.list?.query.outputMode
                    ? { outputMode: request.list.query.outputMode }
                    : {}),
            };
            if (request.list)
                this.listReads.set(request.definition.queryId, (this.listReads.get(request.definition.queryId) ?? 0) + 1);
            if (request.list && this.pageLists) {
                const query = request.list.query;
                const term = query.search.trim().toLowerCase();
                const children = request.list.searchChildren ?? [];
                const matching = term
                    ? narrowed.filter((row) => request.definition.selections.some(({ fieldId }) => String(row.values[fieldId] ?? '')
                        .toLowerCase()
                        .includes(term)) ||
                        // CATALOG-EXTRAS: or through an active child holding it.
                        children.some((child) => [...this.rows.values()].some((candidate) => candidate.entityId === child.childEntityId &&
                            !candidate.archived &&
                            candidate.values[child.relationId] === row.recordId &&
                            String(candidate.values[child.fieldId] ?? '')
                                .toLowerCase()
                                .includes(term))))
                    : narrowed;
                const page = matching.slice(query.pageOffset, query.pageOffset + query.effectivePageSize);
                const hasMore = query.pageOffset + page.length < matching.length;
                return {
                    kind: 'semanticQueryResult',
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_RESULT_VERSION,
                    queryId: request.definition.queryId,
                    outcome: 'exact',
                    records: page.map(project),
                    unsupportedReason: null,
                    listCoverage: {
                        ...listCoverage(request, page.length),
                        hasMore,
                        nextCursor: hasMore
                            ? (0, index_js_3.encodeSharedListCursor)(request.definition.queryId, query, query.pageOffset + page.length)
                            : null,
                        parentScope: parent ?? null,
                        totalCount: matching.length,
                        ...echoed,
                    },
                };
            }
            // Like the PostgreSQL resolve: an exact case-folded match of the text
            // on the declared keys; one identifier match and no name match is
            // exact, anything else that matched is ambiguous (WAREHOUSE-MODE).
            if (request.definition.queryType === 'resolve') {
                const text = String(args.text ?? '').toLowerCase();
                const matching = (authority) => selected.filter((row) => (request.definition.resolveMatchKeys ?? []).some((key) => key.authority === authority &&
                    String(row.values[key.fieldId] ?? '').toLowerCase() === text));
                const identifiers = matching('identifier');
                const advisories = matching('advisory');
                const resolved = [...new Set([...identifiers, ...advisories])];
                return {
                    kind: 'semanticQueryResult',
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_RESULT_VERSION,
                    queryId: request.definition.queryId,
                    outcome: resolved.length === 0
                        ? 'not-found'
                        : identifiers.length === 1 && advisories.length === 0
                            ? 'exact'
                            : 'ambiguous',
                    records: resolved,
                    unsupportedReason: null,
                };
            }
            const records = request.list ? narrowed.map(project) : selected;
            return {
                kind: 'semanticQueryResult',
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_RESULT_VERSION,
                queryId: request.definition.queryId,
                // Like the PostgreSQL executor: a list without rows is an exact answer.
                outcome: records.length || request.definition.queryType === 'list'
                    ? 'exact'
                    : 'not-found',
                records,
                unsupportedReason: null,
                ...(request.list
                    ? {
                        listCoverage: {
                            ...listCoverage(request, records.length),
                            parentScope: parent ?? null,
                            ...echoed,
                        },
                    }
                    : {}),
            };
        }
        this.calls.push(request);
        if (this.failAt === this.calls.length) {
            this.onControlledFailure?.();
            throw new Error('Isolated line failure');
        }
        const cached = this.receipts.get(request.idempotencyKey);
        if (cached)
            return cached;
        const input = asRecord(request.input);
        const recordId = String(input.recordId);
        const previous = this.rows.get(recordId);
        if (previous && input.expectedRevision !== previous.revision)
            throw new module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError('MODULE_REVISION_CONFLICT', 'Isolated stale line');
        if (previous?.archived &&
            request.definition.effect.kind === 'archiveRecordEffect')
            throw new module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError('MODULE_MUTATION_CONFLICT', 'Isolated duplicate archive');
        if (Object.entries(asRecord(input.values ?? input.patch ?? {})).some(([fieldId, value]) => fieldId.endsWith('_ordered_quantity') &&
            value === PROVIDER_REFUSED_QUANTITY)) {
            this.onControlledFailure?.();
            throw new module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError('MODULE_FIELD_VALUE_INVALID', 'Isolated invalid quantity');
        }
        const local = request.definition.effect.entity.targetId.split(':entity.')[1];
        const stored = operationRecord(request, previous, recordId, {
            ...(!previous &&
                ['sales_order', 'service_request', 'purchase_order'].includes(local)
                ? {
                    [`${this.namespace}:derived_state_field.machine.${local}_lifecycle`]: `${this.namespace}:state.${local}_draft`,
                }
                : {}),
            ...asRecord(input.values ?? input.patch ?? {}),
            ...asRecord(input.relations ?? {}),
        });
        this.rows.set(recordId, stored);
        if (input.legalEntityId)
            this.owners.set(recordId, String(input.legalEntityId));
        const result = {
            kind: 'semanticOperationResult',
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_RESULT_VERSION,
            operationId: request.definition.operationId,
            outcome: 'succeeded',
            readBack: this.withheld ? null : stored,
            unsupportedReason: null,
            trust: {
                changeDocumentId: (0, node_crypto_1.randomUUID)(),
                domainEventId: (0, node_crypto_1.randomUUID)(),
                invocationId: (0, node_crypto_1.randomUUID)(),
                outboxId: (0, node_crypto_1.randomUUID)(),
            },
        };
        this.receipts.set(request.idempotencyKey, result);
        if (this.failAfterCommitAt === this.calls.length) {
            this.onControlledFailure?.();
            throw new Error('Isolated response failure after commit');
        }
        return result;
    }
}
async function orderEntryWitness(variant = false, 
/** A metadata variation applied to the authored package before it compiles. */
mutate = () => { }) {
    const source = (0, use_orders_design_js_1.ordersDesign)();
    mutate(source);
    if (variant)
        for (const surface of source.surfaces) {
            if (String(surface.surfaceId).endsWith(':surface.purchase_order_detail'))
                surface.label = 'Service procurement';
            const editor = surface.documentEditor;
            if (editor &&
                String(surface.surfaceId).includes(':surface.purchase_order_'))
                for (const field of editor.lineFields)
                    if (field.label === 'Quantity')
                        field.label = 'Requested units';
        }
    const compiled = compileFixture(source);
    const executor = new OrderEntryExecutor();
    const ns = executor.namespace;
    const scopes = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
    const allowed = new Set(scopes);
    const deniedReads = new Set();
    const ineligibleOperationOffers = new Set();
    const policy = new RecordingPolicy((request) => {
        const input = asRecord(request.decisionInput);
        return (input.kind === 'semanticOperationEligibilityPolicyInput' &&
            ineligibleOperationOffers.has(String(input.operationId))) ||
            deniedReads.has(request.permissionId) ||
            (input.kind === 'legalEntityReadScopePolicyInput' &&
                !allowed.has(String(input.legalEntityId)))
            ? 'DENY'
            : 'ALLOW';
    });
    for (const [index, scope] of scopes.entries())
        executor.rows.set(scope, {
            entityId: `${ns}:entity.legal_entity`,
            recordId: scope,
            revision: 1,
            archived: false,
            values: {
                [`${ns}:field.legal_entity_name`]: `Company ${index + 1}`,
                [`${ns}:field.legal_entity_lists_only`]: null,
                [`${ns}:field.legal_entity_status`]: `${ns}:option.legal_entity_status_active`,
            },
        });
    const party = executor.seedParty({
        [`${ns}:field.party_name`]: 'Readable customer',
    });
    const item = executor.seed('item', {
        [`${ns}:field.item_name`]: 'Readable product',
        [`${ns}:field.item_sku`]: 'SKU-WITNESS',
        [`${ns}:field.item_base_unit`]: 'EA',
    });
    const principal = (0, node_crypto_1.randomUUID)();
    const entry = runtimeEntry(compiled, policy, {
        a: identity(tenantA, environmentA, principal),
        b: identity(tenantA, environmentB, principal),
        c: identity(tenantB, environmentA, principal),
        d: identity(tenantA, environmentA, (0, node_crypto_1.randomUUID)()),
    });
    const view = await issuedView(entry, 'a');
    const surfaces = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces;
    const local = variant ? 'purchase_order' : 'sales_order';
    const form = surfaces.find((value) => value.surfaceId === `${ns}:surface.${local}_form`);
    const list = surfaces.find((value) => value.surfaceId === `${ns}:surface.${local}_list`);
    const gateways = {
        ...semanticGateways(policy, executor),
        queryGateway: new semantic_query_gateway_js_1.SemanticQueryGateway(policy, executor, undefined, undefined, undefined, undefined, {
            'northstar.sales:capability.fulfillment': async ({ result }) => result,
            // The purchase order page reads its record with its totals
            // (PURCHASING-PARITY); this witness states none of them, as the read
            // model does for a figure it cannot state.
            'northstar.sales:capability.commercial': async ({ definition, result, }) => ({
                ...result,
                records: result.records.map((record) => ({
                    ...record,
                    values: {
                        ...record.values,
                        ...Object.fromEntries(Object.values(definition.readModel.resultFields).map((fieldId) => [fieldId, null])),
                    },
                })),
            }),
            'northstar.inventory:capability.valuation': async ({ definition, result, }) => ({
                ...result,
                records: result.records.map((record) => ({
                    ...record,
                    values: {
                        ...record.values,
                        ...Object.fromEntries(Object.values(definition.readModel.resultFields).map((field) => [field, null])),
                    },
                })),
            }),
        }),
    };
    const url = new URL(`http://fixture.local/?surface=${encodeURIComponent(form.surfaceId)}&${encodeURIComponent(`${ns}:parameter.${local}_get_legal_entity_scope`)}=${scopes[0]}`);
    const open = () => (0, document_editor_js_1.documentEditor)(view, form, surfaces, url, scopes[0], gateways);
    const post = (rendered, action, values = {}) => (0, document_editor_js_1.documentEditor)(view, form, surfaces, url, scopes[0], gateways, {
        draftSession: hiddenValue(rendered.slots.keyFacts, 'draftSession'),
        draftVersion: hiddenValue(rendered.slots.keyFacts, 'draftVersion'),
        draftAction: action,
        ...values,
    });
    const values = (rendered) => {
        const result = {};
        const html = Object.values(rendered.slots).join('');
        for (const match of html.matchAll(/name="(draft:[^"]+)"/g)) {
            const field = match[1];
            const name = field.split(':field.')[1];
            result[field] = name.endsWith('_number')
                ? 'SO-WITNESS'
                : name.endsWith('_customer_party_id') ||
                    name.endsWith('_supplier_party_id')
                    ? party
                    : name.endsWith('_item_id')
                        ? item
                        : name.endsWith('_order_date')
                            ? '2026-09-15T12:00'
                            : name.endsWith('_currency')
                                ? 'CAD'
                                : name.endsWith('_ordered_quantity')
                                    ? '10'
                                    : name.endsWith('_unit_id')
                                        ? 'EA'
                                        : name.endsWith('_unit_price')
                                            ? '12.5'
                                            : '';
        }
        return result;
    };
    return {
        executor,
        ns,
        party,
        item,
        scopes,
        allowed,
        deniedReads,
        ineligibleOperationOffers,
        policy,
        entry,
        view,
        surfaces,
        form,
        list,
        gateways,
        url,
        open,
        post,
        values,
    };
}
function placementWitnessGateways(f, followUp, refusePlacement) {
    const capabilities = [];
    if (followUp.capabilityId) {
        capabilities.push({
            capabilityId: followUp.capabilityId,
            async prepareAuthorization(request) {
                return {
                    decisionInput: request.input,
                    legalEntityReadScopeIds: [f.scopes[0]],
                    readBackArguments: {
                        recordId: asRecord(request.input).recordId,
                        includeArchived: false,
                        [request.readBackDefinition.legalEntityScope.operand.parameterId]: f.scopes[0],
                    },
                };
            },
            execute: (request) => refusePlacement(request.definition.operationId, request.input),
        });
    }
    return {
        ...f.gateways,
        operationGateway: new semantic_operation_gateway_js_1.SemanticOperationGateway(f.policy, {
            execute: (request) => request.definition.operationId === followUp.operationId
                ? refusePlacement(request.definition.operationId, request.input)
                : f.executor.execute(request),
            recordNonAccepted: f.executor.recordNonAccepted.bind(f.executor),
        }, f.gateways.operationMediation, undefined, capabilities),
    };
}
for (const variant of [false, true]) {
    (0, node_test_1.default)(`INTERACT-1 saveThen verifies the exact ${variant ? 'confirmed PO' : 'SO'} draft before placement and recovers after refusal`, async () => {
        const f = await orderEntryWitness(variant);
        const local = variant ? 'purchase_order' : 'sales_order';
        const editor = (await f.open());
        strict_1.default.match(editor.slots.commandBar, /Save draft[\s\S]*Save and place/u);
        let placements = 0;
        const definition = f.form.documentEditor;
        const followUp = (0, surface_contract_js_1.readCompiledSurfaceDataBinding)(f.view, f.surfaces.find((surface) => surface.surfaceId === definition.recordSurfaceId)).operations.find((operation) => operation.operationId === definition.saveThen.operationId);
        strict_1.default.equal(followUp.capabilityId === null, variant);
        strict_1.default.equal(followUp.confirmation, variant ? 'humanRequired' : 'none');
        const gateways = placementWitnessGateways(f, followUp, async (operationId, rawInput) => {
            strict_1.default.equal(operationId, followUp.operationId);
            const input = asRecord(rawInput);
            strict_1.default.deepEqual(Object.keys(input).sort(), definition.saveThen.arguments?.length
                ? ['arguments', 'expectedRevision', 'recordId']
                : ['expectedRevision', 'recordId']);
            const saved = f.executor.rows.get(String(input.recordId));
            strict_1.default.ok(saved);
            strict_1.default.equal(saved.entityId, `${f.ns}:entity.${local}`);
            strict_1.default.equal(input.expectedRevision, saved.revision);
            strict_1.default.deepEqual(input.arguments ?? {}, Object.fromEntries((definition.saveThen.arguments ?? []).map((binding) => [
                variant ? binding.fieldId : binding.name,
                saved.values[binding.fieldId] ?? null,
            ])));
            placements++;
            strict_1.default.equal(f.executor.calls.filter((call) => call.definition.operationId.endsWith('_create')).length, 2);
            throw new Error('Controlled placement refusal');
        });
        const body = {
            draftSession: hiddenValue(editor.slots.keyFacts, 'draftSession'),
            draftVersion: hiddenValue(editor.slots.keyFacts, 'draftVersion'),
            draftAction: 'saveThen',
            ...f.values(editor),
        };
        const result = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, f.url.pathname + f.url.search, body, gateways);
        strict_1.default.equal(result.statusCode, 200);
        strict_1.default.match(result.html, /data-save-then-recovery/u);
        strict_1.default.match(result.html, /Draft saved[\s\S]*Open saved draft/u);
        const saved = [...f.executor.rows.values()].find((row) => row.entityId === `${f.ns}:entity.${local}`);
        strict_1.default.equal(saved.values[`${f.ns}:derived_state_field.machine.${local}_lifecycle`], `${f.ns}:state.${local}_draft`);
        strict_1.default.equal(placements, 1);
        const count = f.executor.calls.length;
        const replay = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, f.url.pathname + f.url.search, body, gateways);
        strict_1.default.equal(replay.statusCode, 303);
        strict_1.default.match(replay.location, new RegExp(saved.recordId, 'u'));
        strict_1.default.equal(placements, 1);
        strict_1.default.equal(f.executor.calls.length, count);
    });
}
for (const withheld of [false, true])
    (0, node_test_1.default)(`BATCH-274: what a placement leaves to do is read before the ${withheld ? 'withheld' : 'saved'} document is left`, async () => {
        const f = await orderEntryWitness(true);
        const editor = (await f.open());
        const definition = f.form.documentEditor;
        const followUp = (0, surface_contract_js_1.readCompiledSurfaceDataBinding)(f.view, f.surfaces.find((surface) => surface.surfaceId === definition.recordSurfaceId)).operations.find((operation) => operation.operationId === definition.saveThen.operationId);
        const todo = 'An Inspection is needed now, and is not made by this.';
        const gateways = placementWitnessGateways(f, followUp, async (_operationId, rawInput) => {
            const { recordId } = asRecord(rawInput);
            const stored = f.executor.rows.get(String(recordId));
            // The witness only refuses otherwise; here the press succeeds.
            return {
                outcome: 'succeeded',
                capabilityResult: { notes: [todo] },
                readBack: withheld ? null : stored,
                unsupportedReason: null,
                trust: {
                    changeDocumentId: (0, node_crypto_1.randomUUID)(),
                    domainEventId: (0, node_crypto_1.randomUUID)(),
                    invocationId: (0, node_crypto_1.randomUUID)(),
                    outboxId: (0, node_crypto_1.randomUUID)(),
                },
            };
        });
        const placed = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, f.url.pathname + f.url.search, {
            draftSession: hiddenValue(editor.slots.keyFacts, 'draftSession'),
            draftVersion: hiddenValue(editor.slots.keyFacts, 'draftVersion'),
            draftAction: 'saveThen',
            ...f.values(editor),
        }, gateways);
        strict_1.default.equal(placed.statusCode, 200);
        strict_1.default.ok(placed.html.includes(todo), placed.html.slice(-1500));
        strict_1.default.match(placed.html, withheld ? /READBACK_WITHHELD/u : /data-save-said[\s\S]*Open document/u);
    });
for (const variant of [false, true]) {
    (0, node_test_1.default)(`INTERACT-1 Save draft cancels earlier placement intent after a correctable ${variant ? 'PO' : 'SO'} partial save`, async () => {
        const f = await orderEntryWitness(variant);
        const local = variant ? 'purchase_order' : 'sales_order';
        const editor = (await f.open());
        const definition = f.form.documentEditor;
        const followUp = (0, surface_contract_js_1.readCompiledSurfaceDataBinding)(f.view, f.surfaces.find((surface) => surface.surfaceId === definition.recordSurfaceId)).operations.find((operation) => operation.operationId === definition.saveThen.operationId);
        let placements = 0;
        const gateways = placementWitnessGateways(f, followUp, async () => {
            placements++;
            throw new Error('Save draft must not attempt placement');
        });
        const post = (current, action, values) => (0, document_editor_js_1.documentEditor)(f.view, f.form, f.surfaces, f.url, f.scopes[0], gateways, {
            draftSession: hiddenValue(current.slots.keyFacts, 'draftSession'),
            draftVersion: hiddenValue(current.slots.keyFacts, 'draftVersion'),
            draftAction: action,
            ...values,
        });
        const line = /data-draft-line="([^"]+)"/u.exec(editor.slots.sections)[1];
        const invalid = f.values(editor);
        invalid[draftField(invalid, line, '_ordered_quantity')] =
            PROVIDER_REFUSED_QUANTITY;
        const failed = (await post(editor, 'saveThen', invalid));
        strict_1.default.equal(failed.statusCode, 422);
        strict_1.default.match(failed.slots.commandBar, /value="save">Save draft/u);
        strict_1.default.equal(placements, 0);
        const saved = [...f.executor.rows.values()].find((row) => row.entityId === `${f.ns}:entity.${local}`);
        strict_1.default.ok(saved, 'the header committed before the line was refused');
        const corrected = f.values(failed);
        corrected[draftField(corrected, line, '_ordered_quantity')] = '4';
        const completed = (await post(failed, 'save', corrected));
        strict_1.default.equal(completed.statusCode, 303);
        strict_1.default.equal(placements, 0);
        strict_1.default.equal(saved.values[`${f.ns}:derived_state_field.machine.${local}_lifecycle`], `${f.ns}:state.${local}_draft`);
        strict_1.default.equal(f.executor.calls.filter((call) => call.definition.operationId === `${f.ns}:operation.${local}_create`).length, 1);
        const savedLine = [...f.executor.rows.values()].find((row) => row.entityId === `${f.ns}:entity.${local}_line`);
        strict_1.default.equal(savedLine.values[`${f.ns}:field.${local}_line_ordered_quantity`], '4');
    });
}
for (const variant of [false, true]) {
    (0, node_test_1.default)(`INTERACT-1 Save and place follows current ${variant ? 'PO' : 'SO'} role offers while Save draft stays available`, async () => {
        const local = variant ? 'purchase_order' : 'sales_order';
        let operationId = '';
        const f = await orderEntryWitness(variant, (source) => {
            const form = source.surfaces.find((surface) => String(surface.surfaceId).endsWith(`:surface.${local}_form`));
            operationId = form.documentEditor.saveThen.operationId;
            Object.assign(source, {
                operationRoleNarrowings: [{ operationId, roleKey: 'INTERACT_BUYER' }],
            });
        });
        const definition = f.form.documentEditor;
        const followUp = (0, surface_contract_js_1.readCompiledSurfaceDataBinding)(f.view, f.surfaces.find((surface) => surface.surfaceId === definition.recordSurfaceId)).operations.find((operation) => operation.operationId === operationId);
        strict_1.default.equal(followUp.roleRestricted, true);
        const offered = (await f.open());
        strict_1.default.match(offered.slots.commandBar, /Save and place/u);
        strict_1.default.ok(f.policy.calls.some((call) => {
            const input = asRecord(call.decisionInput);
            return (input.kind === 'semanticOperationEligibilityPolicyInput' &&
                input.operationId === operationId);
        }));
        f.ineligibleOperationOffers.add(operationId);
        const unavailable = (await f.open());
        strict_1.default.match(unavailable.slots.commandBar, /Save draft/u);
        strict_1.default.doesNotMatch(unavailable.slots.commandBar, /Save and place/u);
        const saved = (await f.post(unavailable, 'save', f.values(unavailable)));
        strict_1.default.equal(saved.statusCode, 303);
        const record = [...f.executor.rows.values()].find((row) => row.entityId === `${f.ns}:entity.${local}`);
        strict_1.default.equal(record.values[`${f.ns}:derived_state_field.machine.${local}_lifecycle`], `${f.ns}:state.${local}_draft`);
        f.ineligibleOperationOffers.delete(operationId);
        const restored = (await f.open());
        strict_1.default.match(restored.slots.commandBar, /Save and place/u);
    });
}
async function persistedDraft(f, lineCount = 1) {
    let editor = (await f.open());
    for (let index = 1; index < lineCount; index++)
        editor = (await f.post(editor, 'add', f.values(editor)));
    const saved = (await f.post(editor, 'save', f.values(editor)));
    strict_1.default.equal(saved.statusCode, 303);
    const recordId = new URL(saved.location, 'http://fixture.local').searchParams.get('record');
    f.url.searchParams.set('record', recordId);
    return { editor: (await f.open()), recordId };
}
function draftField(values, rowId, suffix) {
    const field = Object.keys(values).find((candidate) => candidate.includes(rowId) && candidate.endsWith(suffix));
    strict_1.default.ok(field, `missing ${suffix} input for ${rowId}`);
    return field;
}
const assertDraftOutcomeRedacted = (response) => {
    strict_1.default.equal(response.statusCode, 200);
    strict_1.default.match(response.html, /DRAFT_EDITOR_PARTIAL_COMMIT_WITHHELD/);
    strict_1.default.doesNotMatch(response.html, /PROTECTED_(?:ROOT|CHILD)_SENTINEL|424242\.4242|<form\b|<button\b|data-draft-line/);
};
(0, node_test_1.default)('order entry: unrelated metadata renders the shared editor; partial save freezes exact retry and duplicate replay', async () => {
    const f = await orderEntryWitness(true);
    let form = (await f.open());
    // The product picker searches the declared list query; nothing is preloaded.
    strict_1.default.doesNotMatch(form.slots.sections, /Readable product/);
    strict_1.default.match(form.slots.sections, /Requested units/);
    const lineId = /data-draft-line="([^"]+)"/.exec(form.slots.sections)[1];
    const productField = `${f.ns}:field.purchase_order_line_item_id`;
    form = (await f.post(form, `search:${lineId}:${productField}`, {
        [`draftSearch:${lineId}:${productField}`]: 'Readable',
    }));
    strict_1.default.match(form.slots.sections, /<strong>Readable product<\/strong><small>SKU-WITNESS · EA · Price \(CAD\): — · Price \(USD\): — · Price \(EUR\): — · Available: 0<\/small>/);
    form = (await f.post(form, 'add', f.values(form)));
    const values = f.values(form);
    f.executor.failAt = 3;
    const failed = (await f.post(form, 'save', values));
    strict_1.default.equal(failed.statusCode, 422);
    strict_1.default.match(failed.slots.keyFacts, /committed/);
    strict_1.default.match(failed.slots.commandBar, /Retry save/);
    strict_1.default.equal([...f.executor.rows.values()].filter((row) => row.entityId.endsWith(':entity.purchase_order_line')).length, 1);
    const failedCall = f.executor.calls[2];
    const input = structuredClone(failedCall.input);
    f.executor.failAt = 0;
    f.url.searchParams.set('record', String(asRecord(f.executor.calls[0].input).recordId));
    const completed = await f.post(failed, 'retry', Object.fromEntries(Object.keys(values).map((key) => [key, 'forged'])));
    strict_1.default.equal(completed.statusCode, 303);
    strict_1.default.deepEqual(f.executor.calls[3].input, input);
    strict_1.default.equal(f.executor.calls[3].idempotencyKey, failedCall.idempotencyKey);
    strict_1.default.equal(f.executor.calls.filter((call) => call.definition.operationId.endsWith('.purchase_order_create')).length, 1);
    const duplicate = await f.post(failed, 'retry');
    strict_1.default.equal(duplicate.location, completed.location);
    strict_1.default.equal(f.executor.calls.length, 4);
    const lines = [...f.executor.rows.values()].filter((row) => row.entityId.endsWith(':entity.purchase_order_line'));
    strict_1.default.equal(lines.length, 2);
    strict_1.default.ok(lines.every((row) => row.values[`${f.ns}:relation.purchase_order_line_order`] ===
        f.url.searchParams.get('record') &&
        f.executor.owners.get(row.recordId) === f.scopes[0]));
});
(0, node_test_1.default)('order entry F1: a receipt-persisted header update bypasses only the fresh-edit check and retries its exact frozen request', async () => {
    const f = await orderEntryWitness();
    const { editor, recordId } = await persistedDraft(f);
    const line = [...f.executor.rows.values()].find((candidate) => candidate.entityId.endsWith(':entity.sales_order_line'));
    const changed = f.values(editor);
    changed[draftField(changed, recordId, '_notes')] = 'recovered header';
    changed[draftField(changed, line.recordId, '_ordered_quantity')] = '11';
    f.executor.failAfterCommitAt = f.executor.calls.length + 1;
    const failed = (await f.post(editor, 'save', changed));
    strict_1.default.equal(failed.statusCode, 422);
    const failedCall = f.executor.calls.at(-1);
    strict_1.default.ok(f.executor.receipts.has(failedCall.idempotencyKey));
    strict_1.default.equal(f.executor.rows.get(recordId).revision, 2);
    f.executor.failAfterCommitAt = 0;
    const retried = await f.post(failed, 'retry', Object.fromEntries(Object.keys(changed).map((key) => [key, 'forged'])));
    strict_1.default.equal(retried.statusCode, 303);
    const replay = f.executor.calls.at(-2);
    strict_1.default.equal(replay.idempotencyKey, failedCall.idempotencyKey);
    strict_1.default.deepEqual(replay.input, failedCall.input);
    strict_1.default.equal(f.executor.rows.get(recordId).revision, 2);
    strict_1.default.equal(f.executor.rows.get(line.recordId).values[`${f.ns}:field.sales_order_line_ordered_quantity`], '11');
    const denied = await orderEntryWitness();
    const deniedDraft = await persistedDraft(denied);
    const deniedValues = denied.values(deniedDraft.editor);
    deniedValues[draftField(deniedValues, deniedDraft.recordId, '_notes')] =
        'authorized once';
    denied.executor.failAfterCommitAt = denied.executor.calls.length + 1;
    const deniedFailure = (await denied.post(deniedDraft.editor, 'save', deniedValues));
    const deniedRequest = denied.executor.calls.at(-1);
    denied.deniedReads.add(deniedRequest.definition.permissionId);
    denied.executor.failAfterCommitAt = 0;
    const callCount = denied.executor.calls.length;
    const refused = await denied.post(deniedFailure, 'retry');
    strict_1.default.equal(refused.statusCode, 422);
    strict_1.default.equal(denied.executor.calls.length, callCount);
});
(0, node_test_1.default)('order entry F2: a completed archive is reconciled after correctable line input while an unexecuted removal still confirms', async () => {
    const f = await orderEntryWitness();
    let { editor } = await persistedDraft(f, 2);
    const lines = [...f.executor.rows.values()].filter((candidate) => candidate.entityId.endsWith(':entity.sales_order_line'));
    const [removed, corrected] = lines;
    const invalid = f.values(editor);
    invalid[draftField(invalid, corrected.recordId, '_ordered_quantity')] =
        PROVIDER_REFUSED_QUANTITY;
    editor = (await f.post(editor, `remove:${removed.recordId}`, invalid));
    const review = (await f.post(editor, 'save', invalid));
    strict_1.default.match(review.slots.commandBar, /Confirm removal and save/);
    const failed = (await f.post(review, 'confirm'));
    strict_1.default.equal(failed.statusCode, 422);
    strict_1.default.equal(f.executor.rows.get(removed.recordId).archived, true);
    const repaired = f.values(failed);
    repaired[draftField(repaired, corrected.recordId, '_ordered_quantity')] =
        '12';
    const completed = await f.post(failed, 'save', repaired);
    strict_1.default.equal(completed.statusCode, 303);
    strict_1.default.equal(f.executor.calls.filter((call) => call.definition.effect.kind === 'archiveRecordEffect').length, 1);
    strict_1.default.equal(f.executor.rows.get(corrected.recordId).values[`${f.ns}:field.sales_order_line_ordered_quantity`], '12');
    const pending = await orderEntryWitness();
    ({ editor } = await persistedDraft(pending, 2));
    const pendingLines = [...pending.executor.rows.values()].filter((candidate) => candidate.entityId.endsWith(':entity.sales_order_line'));
    const [invalidLine, stillRemoved] = pendingLines;
    const pendingValues = pending.values(editor);
    pendingValues[draftField(pendingValues, invalidLine.recordId, '_ordered_quantity')] = PROVIDER_REFUSED_QUANTITY;
    editor = (await pending.post(editor, `remove:${stillRemoved.recordId}`, pendingValues));
    const pendingReview = (await pending.post(editor, 'save', pendingValues));
    const pendingFailure = (await pending.post(pendingReview, 'confirm'));
    const correctedValues = pending.values(pendingFailure);
    correctedValues[draftField(correctedValues, invalidLine.recordId, '_ordered_quantity')] = '12';
    const secondReview = (await pending.post(pendingFailure, 'save', correctedValues));
    strict_1.default.match(secondReview.slots.commandBar, /Confirm removal and save/);
    strict_1.default.equal(pending.executor.calls.filter((call) => call.definition.effect.kind === 'archiveRecordEffect').length, 0);
});
(0, node_test_1.default)('order entry F3: post-execution read refusal returns a redacted partial-commit outcome without another mutation', async (t) => {
    const exercise = async (readFailure) => {
        const f = await orderEntryWitness();
        const { editor, recordId } = await persistedDraft(f);
        const line = [...f.executor.rows.values()].find((candidate) => candidate.entityId.endsWith(':entity.sales_order_line'));
        const changed = f.values(editor);
        changed[draftField(changed, recordId, '_notes')] =
            'PROTECTED_ROOT_SENTINEL';
        changed[draftField(changed, line.recordId, '_ordered_quantity')] = '13';
        f.executor.failAt = f.executor.calls.length + 2;
        f.executor.onControlledFailure = () => {
            if (readFailure === 'authorization') {
                f.deniedReads.add(`${f.ns}:permission.sales_order_read`);
                f.deniedReads.add(`${f.ns}:permission.sales_order_line_read`);
            }
            else
                f.executor.failingQueries.add(f.form.dataSourceQueryId);
        };
        const submission = {
            draftSession: hiddenValue(editor.slots.keyFacts, 'draftSession'),
            draftVersion: hiddenValue(editor.slots.keyFacts, 'draftVersion'),
            draftAction: 'save',
            ...changed,
        };
        const response = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, f.url.pathname + f.url.search, submission, f.gateways);
        assertDraftOutcomeRedacted(response);
        const calls = f.executor.calls.length;
        const repeated = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, f.url.pathname + f.url.search, submission, f.gateways);
        assertDraftOutcomeRedacted(repeated);
        strict_1.default.equal(f.executor.calls.length, calls);
    };
    await t.test('authorization withdrawn', () => exercise('authorization'));
    await t.test('provider read failure', () => exercise('provider'));
    await t.test('correctable failure clears pending but retains commitment', async () => {
        const f = await orderEntryWitness();
        let { editor } = await persistedDraft(f, 2);
        const lines = [...f.executor.rows.values()].filter((candidate) => candidate.entityId.endsWith(':entity.sales_order_line'));
        const [removed, invalidLine] = lines;
        const invalid = f.values(editor);
        invalid[draftField(invalid, invalidLine.recordId, '_ordered_quantity')] =
            PROVIDER_REFUSED_QUANTITY;
        editor = (await f.post(editor, `remove:${removed.recordId}`, invalid));
        const review = (await f.post(editor, 'save', invalid));
        f.executor.onControlledFailure = () => {
            f.deniedReads.add(`${f.ns}:permission.sales_order_read`);
            f.deniedReads.add(`${f.ns}:permission.sales_order_line_read`);
        };
        const confirmation = {
            draftSession: hiddenValue(review.slots.keyFacts, 'draftSession'),
            draftVersion: hiddenValue(review.slots.keyFacts, 'draftVersion'),
            draftAction: 'confirm',
        };
        const response = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, f.url.pathname + f.url.search, confirmation, f.gateways);
        assertDraftOutcomeRedacted(response);
        const calls = f.executor.calls.length;
        strict_1.default.equal(f.executor.rows.get(removed.recordId).archived, true);
        assertDraftOutcomeRedacted(await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, f.url.pathname + f.url.search, confirmation, f.gateways));
        strict_1.default.equal(f.executor.calls.length, calls);
    });
    const unknown = await orderEntryWitness();
    const unknownDraft = await persistedDraft(unknown);
    unknown.executor.failingQueries.add(unknown.form.dataSourceQueryId);
    const calls = unknown.executor.calls.length;
    const refused = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(unknown.view, unknown.url.pathname + unknown.url.search, {
        draftSession: hiddenValue(unknownDraft.editor.slots.keyFacts, 'draftSession'),
        draftVersion: hiddenValue(unknownDraft.editor.slots.keyFacts, 'draftVersion'),
        draftAction: 'save',
        ...unknown.values(unknownDraft.editor),
    }, unknown.gateways);
    strict_1.default.equal(refused.statusCode, 422);
    strict_1.default.equal(unknown.executor.calls.length, calls);
});
(0, node_test_1.default)('order entry F3: read loss between partial-save submissions redacts acknowledged work before retry', async (t) => {
    const partialFailure = async (pending) => {
        const f = await orderEntryWitness();
        const { editor, recordId } = await persistedDraft(f);
        const line = [...f.executor.rows.values()].find((candidate) => candidate.entityId.endsWith(':entity.sales_order_line'));
        const changed = f.values(editor);
        changed[draftField(changed, recordId, '_notes')] =
            'PROTECTED_ROOT_SENTINEL';
        changed[draftField(changed, line.recordId, '_unit_price')] = CHILD_SENTINEL;
        const quantity = draftField(changed, line.recordId, '_ordered_quantity');
        changed[quantity] =
            pending === 'cleared' ? PROVIDER_REFUSED_QUANTITY : '13';
        if (pending === 'retained')
            f.executor.failAt = f.executor.calls.length + 2;
        const first = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, f.url.pathname + f.url.search, {
            draftSession: hiddenValue(editor.slots.keyFacts, 'draftSession'),
            draftVersion: hiddenValue(editor.slots.keyFacts, 'draftVersion'),
            draftAction: 'save',
            ...changed,
        }, f.gateways);
        strict_1.default.equal(first.statusCode, 422);
        strict_1.default.match(first.html, /PROTECTED_ROOT_SENTINEL/);
        strict_1.default.match(first.html, new RegExp(CHILD_SENTINEL.replace('.', '\\.')));
        strict_1.default.match(first.html, /<form\b[^>]*data-document-editor/);
        strict_1.default.doesNotMatch(first.html, /DRAFT_EDITOR_PARTIAL_COMMIT_WITHHELD/);
        if (pending === 'cleared') {
            strict_1.default.match(first.html, /1 save operations committed/);
            strict_1.default.match(first.html, />Save draft<\/button>/);
        }
        else {
            strict_1.default.match(first.html, /data-save-progress/);
            strict_1.default.match(first.html, />Retry save<\/button>/);
        }
        const retryValues = { ...changed, [quantity]: '12' };
        return {
            f,
            retry: {
                draftSession: hiddenValue(first.html, 'draftSession'),
                draftVersion: hiddenValue(first.html, 'draftVersion'),
                draftAction: pending === 'cleared' ? 'save' : 'retry',
                ...retryValues,
            },
        };
    };
    for (const scenario of [
        {
            name: 'cleared pending, header policy denial',
            pending: 'cleared',
            read: 'header',
            failure: 'policy',
        },
        {
            name: 'cleared pending, child provider failure',
            pending: 'cleared',
            read: 'child',
            failure: 'provider',
        },
        {
            name: 'retained pending, child policy denial',
            pending: 'retained',
            read: 'child',
            failure: 'policy',
        },
        {
            name: 'retained pending, header provider failure',
            pending: 'retained',
            read: 'header',
            failure: 'provider',
        },
    ]) {
        await t.test(scenario.name, async () => {
            const { f, retry } = await partialFailure(scenario.pending);
            if (scenario.failure === 'policy')
                f.deniedReads.add(`${f.ns}:permission.sales_order${scenario.read === 'child' ? '_line' : ''}_read`);
            else
                f.executor.failingQueries.add(scenario.read === 'header'
                    ? f.form.dataSourceQueryId
                    : f.form.documentEditor.lineQueryId);
            const calls = f.executor.calls.length;
            const second = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, f.url.pathname + f.url.search, retry, f.gateways);
            assertDraftOutcomeRedacted(second);
            strict_1.default.equal(f.executor.calls.length, calls);
            assertDraftOutcomeRedacted(await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, f.url.pathname + f.url.search, retry, f.gateways));
            strict_1.default.equal(f.executor.calls.length, calls);
        });
    }
    await t.test('authorized retained retry still completes', async () => {
        const { f, retry } = await partialFailure('retained');
        f.executor.failAt = 0;
        const completed = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, f.url.pathname + f.url.search, retry, f.gateways);
        strict_1.default.equal(completed.statusCode, 303);
    });
    await t.test('invalid and foreign continuations remain refused', async () => {
        const { f, retry } = await partialFailure('retained');
        const calls = f.executor.calls.length;
        for (const [view, submission] of [
            [f.view, { ...retry, draftSession: (0, node_crypto_1.randomUUID)() }],
            [await issuedView(f.entry, 'd'), retry],
        ]) {
            const refused = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, f.url.pathname + f.url.search, submission, f.gateways);
            strict_1.default.equal(refused.statusCode, 422);
            strict_1.default.doesNotMatch(refused.html, /DRAFT_EDITOR_PARTIAL_COMMIT_WITHHELD/);
        }
        strict_1.default.equal(f.executor.calls.length, calls);
    });
    await t.test('uncertain-only execution retains ordinary refusal', async () => {
        const f = await orderEntryWitness();
        const { editor, recordId } = await persistedDraft(f);
        const changed = f.values(editor);
        changed[draftField(changed, recordId, '_notes')] = 'uncertain header';
        f.executor.failAfterCommitAt = f.executor.calls.length + 1;
        const first = (await f.post(editor, 'save', changed));
        strict_1.default.equal(first.statusCode, 422);
        strict_1.default.doesNotMatch(Object.values(first.slots).join(''), /DRAFT_EDITOR_PARTIAL_COMMIT_WITHHELD/);
        f.executor.failAfterCommitAt = 0;
        f.executor.failingQueries.add(f.form.dataSourceQueryId);
        const calls = f.executor.calls.length;
        const refused = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, f.url.pathname + f.url.search, {
            draftSession: hiddenValue(first.slots.keyFacts, 'draftSession'),
            draftVersion: hiddenValue(first.slots.keyFacts, 'draftVersion'),
            draftAction: 'retry',
        }, f.gateways);
        strict_1.default.equal(refused.statusCode, 422);
        strict_1.default.doesNotMatch(refused.html, /DRAFT_EDITOR_PARTIAL_COMMIT_WITHHELD/);
        strict_1.default.equal(f.executor.calls.length, calls);
    });
});
(0, node_test_1.default)('order entry picker and quick create: offered-only selection, verified carrier, governed create with stable keys', async (t) => {
    const html = (rendered) => Object.values(rendered.slots).join('');
    const headerOf = (rendered) => /name="draft:([0-9a-f-]{36}):northstar\.app:field\.sales_order_currency"/.exec(rendered.slots.keyFacts)[1];
    const carrier = (rendered, rowId, fieldId) => new RegExp(`name="draft:${rowId}:${fieldId}" value="([^"]*)"`).exec(html(rendered))[1];
    const creates = (f, local) => f.executor.calls.filter((call) => call.definition.operationId === `${f.ns}:operation.${local}_create`);
    const submitCreate = (f, rendered, values, verb = 'submit', task = hiddenValue(rendered.slots.keyFacts, 'draftCreateTask')) => (0, document_editor_js_1.documentEditor)(f.view, f.form, f.surfaces, f.url, f.scopes[0], f.gateways, {
        draftSession: hiddenValue(rendered.slots.keyFacts, 'draftSession'),
        draftVersion: hiddenValue(rendered.slots.keyFacts, 'draftVersion'),
        draftCreateTask: task,
        draftCreate: verb,
        ...values,
    });
    const openCreate = async (f, term) => {
        const editor = (await f.open());
        const header = headerOf(editor);
        const customer = `${f.ns}:field.sales_order_customer_party_id`;
        const opened = (await f.post(editor, `create:${header}:${customer}`, {
            [`draft:${header}:${f.ns}:field.sales_order_notes`]: 'SO-KEPT',
            [`draftSearch:${header}:${customer}`]: term,
        }));
        return { header, customer, opened };
    };
    await t.test('selection comes only from offered results and is re-read', async () => {
        const f = await orderEntryWitness();
        let editor = (await f.open());
        const header = headerOf(editor);
        const customer = `${f.ns}:field.sales_order_customer_party_id`;
        const forged = (await f.post(editor, `select:${header}:${customer}:${f.party}`));
        strict_1.default.equal(forged.statusCode, 422);
        strict_1.default.equal(carrier(forged, header, customer), '');
        editor = (await f.post(forged, `search:${header}:${customer}`, {
            [`draftSearch:${header}:${customer}`]: 'Readable',
        }));
        strict_1.default.match(editor.slots.keyFacts, /class="reference-option"[^>]*><strong>Readable customer<\/strong>/);
        const selected = (await f.post(editor, `select:${header}:${customer}:${f.party}`));
        strict_1.default.equal(selected.statusCode, 200);
        strict_1.default.equal(carrier(selected, header, customer), f.party);
        strict_1.default.match(selected.slots.keyFacts, /data-selected-label="Readable customer"/);
        strict_1.default.equal(f.executor.calls.length, 0);
    });
    await t.test('a form-changed carrier needs an authorized exact read', async () => {
        const f = await orderEntryWitness();
        const editor = (await f.open());
        const header = headerOf(editor);
        const customer = `${f.ns}:field.sales_order_customer_party_id`;
        const unknown = (await f.post(editor, 'refresh', {
            [`draft:${header}:${customer}`]: (0, node_crypto_1.randomUUID)(),
        }));
        strict_1.default.equal(unknown.statusCode, 422);
        strict_1.default.match(unknown.slots.keyFacts, /data-editor-reference-refused/);
        strict_1.default.equal(carrier(unknown, header, customer), '');
        const other = f.executor.seedParty({
            [`${f.ns}:field.party_name`]: 'Unreadable customer',
        });
        f.deniedReads.add(`${f.ns}:permission.party_read`);
        const denied = (await f.post(unknown, 'refresh', {
            [`draft:${header}:${customer}`]: other,
        }));
        strict_1.default.equal(denied.statusCode, 422);
        strict_1.default.equal(carrier(denied, header, customer), '');
        f.deniedReads.delete(`${f.ns}:permission.party_read`);
        const readable = (await f.post(denied, 'refresh', {
            [`draft:${header}:${customer}`]: other,
        }));
        strict_1.default.equal(readable.statusCode, 200);
        strict_1.default.equal(carrier(readable, header, customer), other);
        // The derived unit is never taken from the form.
        const line = /data-draft-line="([^"]+)"/.exec(readable.slots.sections)[1];
        const item = `${f.ns}:field.sales_order_line_item_id`;
        const derived = (await f.post(readable, 'refresh', {
            [`draft:${line}:${item}`]: f.item,
            [`draft:${line}:${f.ns}:field.sales_order_line_unit_id`]: 'FORGED',
        }));
        strict_1.default.match(derived.slots.sections, /class="derived-value"[^>]*>EA</);
        strict_1.default.doesNotMatch(derived.slots.sections, /FORGED/);
    });
    await t.test('create uses governed steps with stable keys, then selects', async () => {
        const f = await orderEntryWitness();
        const { header, customer, opened } = await openCreate(f, 'Zenith Glazing');
        strict_1.default.match(opened.slots.keyFacts, /<dialog class="editor-create" open/);
        strict_1.default.match(opened.slots.keyFacts, /name="create:northstar\.app:field\.party_name" value="Zenith Glazing"/);
        const paused = (await f.post(opened, 'add'));
        strict_1.default.equal(paused.statusCode, 409);
        strict_1.default.match(paused.slots.keyFacts, /data-editor-paused/);
        strict_1.default.equal(paused.slots.sections.match(/data-draft-line=/g).length, 1);
        const created = await submitCreate(f, paused, {
            [`create:${f.ns}:field.party_number`]: 'C-100',
            [`create:${f.ns}:field.party_name`]: 'Zenith Glazing',
        });
        strict_1.default.equal(created.statusCode, 200);
        strict_1.default.match(created.slots.keyFacts, /data-editor-create-selected/);
        strict_1.default.doesNotMatch(created.slots.keyFacts, /<dialog/);
        strict_1.default.match(created.slots.keyFacts, />\n?SO-KEPT<\/textarea>/);
        const [party] = creates(f, 'party');
        const [role] = creates(f, 'party_role');
        strict_1.default.equal(creates(f, 'party').length, 1);
        strict_1.default.equal(creates(f, 'party_role').length, 1);
        const partyId = String(asRecord(party.input).recordId);
        strict_1.default.equal(carrier(created, header, customer), partyId);
        strict_1.default.deepEqual(asRecord(asRecord(role.input).values), {
            [`${f.ns}:field.party_role_kind`]: `${f.ns}:option.customer`,
            [`${f.ns}:field.party_role_status`]: `${f.ns}:option.active`,
        });
        strict_1.default.deepEqual(asRecord(asRecord(role.input).relations), {
            [`${f.ns}:relation.party_role_party`]: partyId,
        });
        // A replay of the same create form is a stale version; nothing is written.
        const replay = await submitCreate(f, paused, {
            [`create:${f.ns}:field.party_number`]: 'C-100',
            [`create:${f.ns}:field.party_name`]: 'Zenith Glazing',
        });
        strict_1.default.equal(replay.statusCode, 409);
        // A current version carrying a closed task is refused, not re-run.
        const stale = await submitCreate(f, created, { [`create:${f.ns}:field.party_name`]: 'Zenith Glazing' }, 'submit', hiddenValue(paused.slots.keyFacts, 'draftCreateTask'));
        strict_1.default.equal(stale.statusCode, 422);
        strict_1.default.equal(creates(f, 'party').length, 1);
        strict_1.default.equal(creates(f, 'party_role').length, 1);
    });
    await t.test('cancel writes nothing and returns to the kept draft', async () => {
        const f = await orderEntryWitness();
        const { header, customer, opened } = await openCreate(f, 'Ghost Supply');
        const cancelled = await submitCreate(f, opened, {}, 'cancel');
        strict_1.default.equal(cancelled.statusCode, 200);
        strict_1.default.equal(f.executor.calls.length, 0);
        strict_1.default.doesNotMatch(cancelled.slots.keyFacts, /<dialog/);
        strict_1.default.match(cancelled.slots.keyFacts, />\n?SO-KEPT<\/textarea>/);
        strict_1.default.equal(carrier(cancelled, header, customer), '');
        strict_1.default.match(cancelled.slots.keyFacts, /role="combobox"[^>]*aria-label="Customer"[^>]*autofocus/);
    });
    await t.test('a denied create is reported without a write or a selection', async () => {
        const f = await orderEntryWitness();
        const { header, customer, opened } = await openCreate(f, 'Denied Party');
        f.deniedReads.add(`${f.ns}:permission.party_create`);
        const denied = await submitCreate(f, opened, {
            [`create:${f.ns}:field.party_number`]: 'C-DENIED',
            [`create:${f.ns}:field.party_name`]: 'Denied Party',
        });
        strict_1.default.equal(denied.statusCode, 422);
        strict_1.default.match(denied.slots.keyFacts, /data-diagnostic-code="OPERATION_PERMISSION_DENIED"/);
        strict_1.default.match(denied.slots.keyFacts, /<dialog class="editor-create" open/);
        strict_1.default.equal(f.executor.calls.length, 0);
        strict_1.default.equal(carrier(denied, header, customer), '');
    });
    await t.test('a partial create is named, never selected, and retry reuses its keys', async () => {
        const f = await orderEntryWitness();
        const { header, customer, opened } = await openCreate(f, 'Partial Party');
        f.executor.failAt = f.executor.calls.length + 2;
        const partial = await submitCreate(f, opened, {
            [`create:${f.ns}:field.party_number`]: 'C-PART',
            [`create:${f.ns}:field.party_name`]: 'Partial Party',
        });
        strict_1.default.equal(partial.statusCode, 422);
        strict_1.default.match(partial.slots.keyFacts, /1 of 2 create steps committed/);
        strict_1.default.match(partial.slots.keyFacts, />Retry<\/button>/);
        strict_1.default.equal(carrier(partial, header, customer), '');
        f.executor.failAt = 0;
        const retried = await submitCreate(f, partial, {
            [`create:${f.ns}:field.party_name`]: 'forged',
        });
        strict_1.default.equal(retried.statusCode, 200);
        strict_1.default.match(retried.slots.keyFacts, /data-editor-create-selected/);
        const parties = creates(f, 'party');
        const roles = creates(f, 'party_role');
        strict_1.default.equal(parties.length, 1);
        strict_1.default.equal(roles.length, 2);
        strict_1.default.equal(roles[0].idempotencyKey, roles[1].idempotencyKey);
        strict_1.default.deepEqual(roles[0].input, roles[1].input);
        const party = f.executor.rows.get(String(asRecord(parties[0].input).recordId));
        strict_1.default.equal(party.values[`${f.ns}:field.party_name`], 'Partial Party');
        strict_1.default.equal(carrier(retried, header, customer), party.recordId);
    });
    await t.test('a created record that cannot be read back is not selected', async () => {
        const f = await orderEntryWitness();
        const { header, customer, opened } = await openCreate(f, 'Withheld Party');
        f.deniedReads.add(`${f.ns}:permission.party_read`);
        const withheld = await submitCreate(f, opened, {
            [`create:${f.ns}:field.party_number`]: 'C-HELD',
            [`create:${f.ns}:field.party_name`]: 'Withheld Party',
        });
        strict_1.default.match(withheld.slots.keyFacts, /data-editor-create-withheld/);
        strict_1.default.equal(carrier(withheld, header, customer), '');
        strict_1.default.equal(creates(f, 'party').length, 1);
    });
});
(0, node_test_1.default)('order entry values: exact decimals, bounded before any write, choice set and stored values kept', async (t) => {
    await t.test('decimals are canonical, compared by value and bounded before any write', async () => {
        const f = await orderEntryWitness();
        const key = (rendered, suffix) => Object.keys(rendered).find((candidate) => candidate.endsWith(suffix));
        let editor = (await f.open());
        {
            // A header problem: the label holds only the field's name, and the
            // message after the control describes it (aria-describedby).
            const values = f.values(editor);
            const refused = (await f.post(editor, 'save', {
                ...values,
                [key(values, 'field.sales_order_order_date')]: '',
            }));
            strict_1.default.equal(refused.statusCode, 422);
            const header = refused.slots.keyFacts;
            strict_1.default.match(header, /<label class="form-field__label" for="([^"]+)">Order date \*<\/label><input(?=[^>]*\sid="\1")(?=[^>]*\saria-describedby="\1-error")/);
            strict_1.default.match(header, /<small class="field-error" id="[^"]+-error">/);
            strict_1.default.doesNotMatch(header, /<label\b(?:(?!<\/label>)[\s\S])*class="field-error"/);
            strict_1.default.equal(f.executor.calls.length, 0);
            editor = refused;
        }
        for (const [entry, message] of [
            [
                '1.1234567890123456789012',
                /Use at most 18 digits after the decimal point/,
            ],
            ['1e3', /Enter a plain number, such as 12\.5\./],
        ]) {
            const values = f.values(editor);
            editor = (await f.post(editor, 'save', {
                ...values,
                [key(values, '_ordered_quantity')]: entry,
            }));
            strict_1.default.equal(editor.statusCode, 422);
            strict_1.default.match(editor.slots.keyFacts, /data-editor-problems/);
            strict_1.default.match(editor.slots.sections, message);
            // A problem describes its control; it never becomes part of a label.
            strict_1.default.doesNotMatch(editor.slots.keyFacts + editor.slots.sections, /<label\b(?:(?!<\/label>)[\s\S])*class="field-error"/);
            // The refused entry is kept exactly as typed.
            strict_1.default.ok(editor.slots.sections.includes(`value="${entry}"`));
            strict_1.default.equal(f.executor.calls.length, 0);
        }
        const values = f.values(editor);
        const saved = (await f.post(editor, 'save', {
            ...values,
            [key(values, '_ordered_quantity')]: '010.500',
            [key(values, '_unit_price')]: '12.50',
            ['entered:' + key(values, '_unit_price')]: '1',
        }));
        strict_1.default.equal(saved.statusCode, 303);
        const lineCall = f.executor.calls.find((call) => call.definition.operationId.endsWith('.sales_order_line_create'));
        const lineValues = asRecord(asRecord(lineCall.input).values);
        strict_1.default.equal(lineValues[`${f.ns}:field.sales_order_line_ordered_quantity`], '10.5');
        strict_1.default.equal(lineValues[`${f.ns}:field.sales_order_line_unit_price`], '12.5');
        // A stored spelling with trailing zeros is the same exact value:
        // reopening shows it canonically and an unchanged save plans no update.
        const line = f.executor.rows.get(String(asRecord(lineCall.input).recordId));
        f.executor.rows.set(line.recordId, {
            ...line,
            values: {
                ...line.values,
                [`${f.ns}:field.sales_order_line_ordered_quantity`]: '10.500000000000000000',
            },
        });
        f.url.searchParams.set('record', new URL(saved.location, 'http://fixture.local').searchParams.get('record'));
        const reopened = (await f.open());
        strict_1.default.match(reopened.slots.sections, /value="10\.5"/);
        const calls = f.executor.calls.length;
        const unchanged = (await f.post(reopened, 'save'));
        strict_1.default.equal(unchanged.statusCode, 303);
        strict_1.default.equal(f.executor.calls.length, calls);
    });
    await t.test('a choice admits only its offered set; a stored value outside it is kept', async () => {
        const f = await orderEntryWitness();
        const editor = (await f.open());
        strict_1.default.match(editor.slots.keyFacts, /<option value="CAD" selected>CAD · Canadian dollar<\/option>/);
        const values = f.values(editor);
        const currency = Object.keys(values).find((key) => key.endsWith('_currency'));
        const refused = (await f.post(editor, 'save', {
            ...values,
            [currency]: 'XYZ',
        }));
        strict_1.default.equal(refused.statusCode, 422);
        strict_1.default.match(refused.slots.keyFacts, /Currency: choose one of the offered values/);
        strict_1.default.equal(f.executor.calls.length, 0);
        const { recordId } = await persistedDraft(f);
        const header = f.executor.rows.get(recordId);
        f.executor.rows.set(recordId, {
            ...header,
            values: {
                ...header.values,
                [`${f.ns}:field.sales_order_currency`]: 'GBP',
            },
        });
        const reopened = (await f.open());
        strict_1.default.match(reopened.slots.keyFacts, /<option value="GBP" selected>GBP \(current value\)<\/option>/);
        const kept = f.values(reopened);
        kept[draftField(kept, recordId, '_currency')] = 'GBP';
        kept[draftField(kept, recordId, '_notes')] = 'unrelated edit';
        const saved = (await f.post(reopened, 'save', kept));
        strict_1.default.equal(saved.statusCode, 303);
        const update = f.executor.calls.at(-1);
        strict_1.default.equal(asRecord(asRecord(update.input).patch)[`${f.ns}:field.sales_order_currency`], 'GBP');
    });
});
/**
 * RAIN WORKSPACE INTERACTION COMPLETION, milestone A. Customer and vendor
 * pickers offer only parties with an active role of that kind, filtered by the
 * list query itself, and every selection route re-checks it. A quick create is
 * offered only when current policy would let the principal start every step,
 * asked without executing anything; a revocation is observed on the next
 * render and the create action is refused rather than opened.
 */
(0, node_test_1.default)('Milestone A: role-eligible lookups and policy-aware quick create', async (t) => {
    const keyFacts = (rendered) => rendered.slots.keyFacts;
    const headerOf = (rendered) => /name="draft:([0-9a-f-]{36}):northstar\.app:field\.(?:sales|purchase)_order_currency"/.exec(keyFacts(rendered))[1];
    const optionNames = (rendered) => [
        ...keyFacts(rendered).matchAll(/class="reference-option"[^>]*><strong>([^<]+)<\/strong>/g),
    ].map((match) => match[1]);
    const seeded = (f) => ({
        // Server search over the selected fields, as the PostgreSQL executor does.
        paged: (f.executor.pageLists = true),
        supplierOnly: f.executor.seedParty({
            [`${f.ns}:field.party_name`]: 'Supplier only co',
        }, ['supplier']),
        customerOnly: f.executor.seedParty({
            [`${f.ns}:field.party_name`]: 'Customer only co',
        }, ['customer']),
        dual: f.executor.seedParty({
            [`${f.ns}:field.party_name`]: 'Dual role co',
        }),
        inactive: (() => {
            const party = f.executor.seed('party', {
                [`${f.ns}:field.party_name`]: 'Inactive role co',
            });
            f.executor.seed('party_role', {
                [`${f.ns}:field.party_role_kind`]: `${f.ns}:option.customer`,
                [`${f.ns}:field.party_role_status`]: `${f.ns}:option.inactive`,
                [`${f.ns}:relation.party_role_party`]: party,
            });
            return party;
        })(),
        none: f.executor.seed('party', {
            [`${f.ns}:field.party_name`]: 'No role co',
        }),
    });
    await t.test('lookups offer only active roles of the picker kind', async () => {
        for (const variant of [false, true]) {
            const f = await orderEntryWitness(variant);
            seeded(f);
            const editor = (await f.open());
            const header = headerOf(editor);
            const field = `${f.ns}:field.${variant ? 'purchase_order_supplier' : 'sales_order_customer'}_party_id`;
            const searched = (await f.post(editor, `search:${header}:${field}`, {
                [`draftSearch:${header}:${field}`]: 'co',
            }));
            strict_1.default.deepEqual(optionNames(searched).sort(), variant
                ? ['Dual role co', 'Supplier only co']
                : ['Customer only co', 'Dual role co']);
            strict_1.default.equal(f.executor.calls.length, 0, 'a lookup writes nothing');
        }
    });
    await t.test('every selection route re-checks eligibility', async () => {
        const f = await orderEntryWitness();
        const parties = seeded(f);
        const editor = (await f.open());
        const header = headerOf(editor);
        const customer = `${f.ns}:field.sales_order_customer_party_id`;
        // A readable supplier-only party forged into the form carrier is refused.
        const forged = (await f.post(editor, 'refresh', {
            [`draft:${header}:${customer}`]: parties.supplierOnly,
        }));
        strict_1.default.equal(forged.statusCode, 422);
        strict_1.default.match(keyFacts(forged), /data-editor-reference-refused/);
        // An offered party that loses its role before selection is refused.
        const searched = (await f.post(forged, `search:${header}:${customer}`, {
            [`draftSearch:${header}:${customer}`]: 'Customer only',
        }));
        strict_1.default.deepEqual(optionNames(searched), ['Customer only co']);
        for (const row of f.executor.rows.values())
            if (row.values[`${f.ns}:relation.party_role_party`] === parties.customerOnly)
                f.executor.rows.set(row.recordId, {
                    ...row,
                    values: {
                        ...row.values,
                        [`${f.ns}:field.party_role_status`]: `${f.ns}:option.inactive`,
                    },
                });
        const lost = (await f.post(searched, `select:${header}:${customer}:${parties.customerOnly}`));
        strict_1.default.equal(lost.statusCode, 422);
        strict_1.default.doesNotMatch(keyFacts(lost), new RegExp(`name="draft:${header}:${customer}" value="${parties.customerOnly}"`));
        // A dual-role party is a legitimate customer.
        const dual = (await f.post(lost, `search:${header}:${customer}`, {
            [`draftSearch:${header}:${customer}`]: 'Dual',
        }));
        const chosen = (await f.post(dual, `select:${header}:${customer}:${parties.dual}`));
        strict_1.default.equal(chosen.statusCode, 200);
        strict_1.default.match(keyFacts(chosen), new RegExp(`name="draft:${header}:${customer}" value="${parties.dual}"`));
    });
    await t.test('quick create is offered only when every step may start', async () => {
        const f = await orderEntryWitness();
        let editor = (await f.open());
        strict_1.default.match(keyFacts(editor), /\+ New customer/);
        for (const permission of ['party_create', 'party_role_create']) {
            f.deniedReads.add(`${f.ns}:permission.${permission}`);
            editor = (await f.post(editor, 'refresh'));
            strict_1.default.doesNotMatch(keyFacts(editor), /\+ New customer/, permission);
            const header = headerOf(editor);
            const customer = `${f.ns}:field.sales_order_customer_party_id`;
            const refused = (await f.post(editor, `create:${header}:${customer}`));
            strict_1.default.equal(refused.statusCode, 422, permission);
            strict_1.default.doesNotMatch(keyFacts(refused), /<form[^>]*data-editor-create[\s>]/, permission);
            f.deniedReads.delete(`${f.ns}:permission.${permission}`);
            editor = (await f.post(refused, 'refresh'));
            strict_1.default.match(keyFacts(editor), /\+ New customer/, permission);
        }
        strict_1.default.equal(f.executor.calls.length, 0, 'the preview never writes');
    });
    await t.test('quick create names existing matches before a second record is made', async () => {
        const f = await orderEntryWitness();
        seeded(f);
        const editor = (await f.open());
        const header = headerOf(editor);
        const customer = `${f.ns}:field.sales_order_customer_party_id`;
        const opened = (await f.post(editor, `create:${header}:${customer}`, {
            [`draftSearch:${header}:${customer}`]: 'only co',
        }));
        const warning = /<section class="editor-create__duplicates"[\s\S]*?<\/section>/.exec(keyFacts(opened))?.[0] ?? '';
        // Every match is named, read now; only one this field offers can be
        // chosen instead of creating.
        strict_1.default.match(warning, /Customer only co<\/strong>(?:(?!<li>)[\s\S])*already offered in this field/);
        strict_1.default.match(warning, /Supplier only co<\/strong>(?:(?!<li>)[\s\S])*exists, but is not offered in this field/);
        strict_1.default.match(keyFacts(opened), /<form[^>]*data-editor-create[\s>]/);
        strict_1.default.equal(f.executor.calls.length, 0, 'the warning never writes');
        // A failed read omits the warning; nothing read earlier is shown again.
        f.executor.failingQueries.add(`${f.ns}:query.party_list`);
        const failed = (await f.post(opened, 'refresh'));
        strict_1.default.match(keyFacts(failed), /<form[^>]*data-editor-create[\s>]/);
        strict_1.default.doesNotMatch(keyFacts(failed), /editor-create__duplicates|Supplier only co/);
        f.executor.failingQueries.delete(`${f.ns}:query.party_list`);
        // A name nothing matches warns about nothing.
        const cancelled = (await f.post(failed, 'refresh', {
            draftCreateTask: hiddenValue(keyFacts(failed), 'draftCreateTask'),
            draftCreate: 'cancel',
        }));
        const fresh = (await f.post(cancelled, `create:${header}:${customer}`, {
            [`draftSearch:${header}:${customer}`]: 'Unmatched Glazing',
        }));
        strict_1.default.match(keyFacts(fresh), /<form[^>]*data-editor-create[\s>]/);
        strict_1.default.doesNotMatch(keyFacts(fresh), /editor-create__duplicates/);
        strict_1.default.equal(f.executor.calls.length, 0);
    });
});
/**
 * RAIN WORKSPACE INTERACTION COMPLETION, milestone B. A reference field is
 * answered in place: a lookup answers only its own region, a selection only its
 * field and that row's declared dependents. Every answer is bound to the draft
 * session, the field's newest lookup request and its selection generation, so a
 * late or duplicated answer can neither overwrite a newer edit nor select from
 * superseded results, and two fields answering out of order never touch each
 * other. Nothing here captures the form or advances the page's draft version.
 */
(0, node_test_1.default)('Milestone B: reference fields answer in place, bound to their own request and generation', async (t) => {
    const setup = async () => {
        const f = await orderEntryWitness();
        f.executor.pageLists = true;
        const dual = f.executor.seedParty({
            [`${f.ns}:field.party_name`]: 'Dual role co',
        });
        const editor = (await f.open());
        const all = Object.values(editor.slots).join('');
        const header = /name="draft:([0-9a-f-]{36}):northstar\.app:field\.sales_order_currency"/.exec(all)[1];
        const line = /name="draft:([0-9a-f-]{36}):northstar\.app:field\.sales_order_line_item_id"/.exec(all)[1];
        const session = hiddenValue(editor.slots.keyFacts, 'draftSession');
        const version = hiddenValue(editor.slots.keyFacts, 'draftVersion');
        const customer = `${f.ns}:field.sales_order_customer_party_id`;
        const product = `${f.ns}:field.sales_order_line_item_id`;
        const fragment = (values, scope = f.scopes[0]) => (0, document_editor_js_1.documentEditor)(f.view, f.form, f.surfaces, f.url, scope, f.gateways, { draftSession: session, draftVersion: version, ...values }, 'fragment');
        const search = (rowId, fieldId, term, seq) => fragment({
            draftAction: `search:${rowId}:${fieldId}`,
            draftLookupSeq: String(seq),
            [`draftSearch:${rowId}:${fieldId}`]: term,
        });
        const select = (rowId, fieldId, recordId, seq, generation) => fragment({
            draftAction: `select:${rowId}:${fieldId}:${recordId}`,
            draftLookupSeq: String(seq),
            draftFieldGeneration: String(generation),
        });
        const targets = (answer) => [...answer.html.matchAll(/data-fragment-target="([^"]+)"/g)].map((match) => match[1]);
        const id = (rowId, fieldId) => `editor-${rowId}-${fieldId.replace(/[^a-z0-9]/giu, '-')}`;
        // The customer's declared followers (ruling E), in declaration order: a
        // follower that is a picker is replaced whole, any other by its control.
        const customerFollowers = (rowId) => 
        // In the header's order (LOOP-1: the job's fields lead -- currency and
        // the ship-to, then who sells it, the terms and the charges).
        [
            ['currency', false],
            ['ship_to_address_id', true],
            ['ship_to_name', false],
            ['ship_to_street', false],
            ['ship_to_city', false],
            ['ship_to_region', false],
            ['ship_to_postal_code', false],
            ['ship_to_country', false],
            ['salesperson_party_id', true],
            ['payment_terms', false],
            // Ruling B: the order's tax code, then each charge's code and the
            // rate frozen from it.
            ['tax_code_id', true],
            ['freight_tax_code_id', true],
            ['freight_tax_rate_percent', false],
            ['other_fee_tax_code_id', true],
            ['other_fee_tax_rate_percent', false],
        ].map(([name, picker]) => `${id(rowId, `${f.ns}:field.sales_order_${String(name)}`)}${picker ? '-field' : ''}`);
        return {
            f,
            dual,
            header,
            line,
            session,
            customer,
            product,
            fragment,
            search,
            select,
            targets,
            id,
            customerFollowers,
            editor,
        };
    };
    await t.test('a lookup answers only its own region and writes nothing', async () => {
        const s = await setup();
        const answer = await s.search(s.header, s.customer, 'Readable', 1);
        strict_1.default.equal(answer.fragment, true);
        strict_1.default.equal(answer.statusCode, 200);
        strict_1.default.deepEqual(s.targets(answer), [
            `${s.id(s.header, s.customer)}-lookup`,
        ]);
        strict_1.default.match(answer.html, /<strong>Readable customer<\/strong>/);
        // "+ New customer" is the popup's last row.
        strict_1.default.match(answer.html, /\+ New customer<\/button><\/li><\/ul>/);
        // No document: no form, fieldset or other field of the order.
        strict_1.default.doesNotMatch(answer.html, /<form|<fieldset|data-document-editor|sales_order_currency/);
        strict_1.default.equal(s.f.executor.calls.length, 0);
        // The page's draft version did not move: its next full submit applies.
        const page = (await s.f.post(s.editor, 'refresh'));
        strict_1.default.equal(page.statusCode, 200);
    });
    await t.test('an older lookup answer is superseded and cannot be selected from', async () => {
        const s = await setup();
        strict_1.default.equal((await s.search(s.header, s.customer, 'Readable', 2)).statusCode, 200);
        const older = await s.search(s.header, s.customer, 'Dual', 1);
        strict_1.default.equal(older.statusCode, 409);
        strict_1.default.equal(older.html, '');
        const newer = await s.search(s.header, s.customer, 'Dual', 3);
        strict_1.default.match(newer.html, /Dual role co/);
        strict_1.default.doesNotMatch(newer.html, /Readable customer/);
        // A record only the superseded request offered is not selectable any more.
        const stale = await s.select(s.header, s.customer, s.f.party, 2, 0);
        strict_1.default.equal(stale.statusCode, 409);
        strict_1.default.match(stale.html, /Those results changed/);
        const chosen = await s.select(s.header, s.customer, s.dual, 3, 0);
        strict_1.default.equal(chosen.statusCode, 200);
        strict_1.default.match(chosen.html, /data-selected-label="Dual role co"/);
        strict_1.default.equal(s.f.executor.calls.length, 0);
    });
    await t.test('two fields answering out of order never touch each other', async () => {
        const s = await setup();
        // The customer lookup is held; the product lookup and selection finish
        // first; then the customer answer arrives and applies to its field only.
        const release = s.f.executor.hold(`${s.f.ns}:query.party_list`);
        const slowCustomer = s.search(s.header, s.customer, 'Readable', 1);
        const productLookup = await s.search(s.line, s.product, 'Readable', 1);
        strict_1.default.deepEqual(s.targets(productLookup), [
            `${s.id(s.line, s.product)}-lookup`,
        ]);
        const productChosen = await s.select(s.line, s.product, s.f.item, 1, 0);
        strict_1.default.equal(productChosen.statusCode, 200);
        // The field and its declared dependents -- the unit, the price in the
        // order's currency and its list price, the tax code from the order and
        // the rate frozen from it (ruling B) -- and nothing else.
        strict_1.default.deepEqual(s.targets(productChosen), [
            `${s.id(s.line, s.product)}-field`,
            s.id(s.line, `${s.f.ns}:field.sales_order_line_unit_id`),
            s.id(s.line, `${s.f.ns}:field.sales_order_line_unit_price`) + '-value',
            s.id(s.line, `${s.f.ns}:field.sales_order_line_list_price`),
            // SALES-EXTRAS: the price list that priced it, if one did.
            s.id(s.line, `${s.f.ns}:field.sales_order_line_price_list_id`),
            `${s.id(s.line, `${s.f.ns}:field.sales_order_line_tax_code_id`)}-field`,
            s.id(s.line, `${s.f.ns}:field.sales_order_line_tax_rate_percent`),
        ]);
        strict_1.default.match(productChosen.html, /<template data-fragment-target="([^"]+-unit-price-value)"><span id="\1">(?=[^<]*(?:<[^>]+>)*?)[\s\S]*?data-resolved-input[^>]*>[\s\S]*?name="entered:[^"]+" value=""><\/span><\/template>/u, 'the picker left the entered marker outside its replacement');
        strict_1.default.match(productChosen.html, />EA</);
        release();
        const customerLookup = await slowCustomer;
        strict_1.default.equal(customerLookup.statusCode, 200);
        strict_1.default.deepEqual(s.targets(customerLookup), [
            `${s.id(s.header, s.customer)}-lookup`,
        ]);
        strict_1.default.doesNotMatch(customerLookup.html, /Readable product/);
        const customerChosen = await s.select(s.header, s.customer, s.f.party, 1, 0);
        strict_1.default.equal(customerChosen.statusCode, 200);
        // A full save then carries both in-place selections exactly.
        const values = s.f.values(s.editor);
        const saved = (await s.f.post(s.editor, 'save', values));
        strict_1.default.equal(saved.statusCode, 303);
        const stored = [...s.f.executor.rows.values()];
        strict_1.default.ok(stored.some((row) => row.values[s.customer] === s.f.party));
        strict_1.default.ok(stored.some((row) => row.values[s.product] === s.f.item));
    });
    await t.test('a late or replayed selection cannot overwrite a newer one', async () => {
        const s = await setup();
        await s.search(s.header, s.customer, 'Readable', 1);
        const winner = await s.select(s.header, s.customer, s.f.party, 1, 0);
        strict_1.default.equal(winner.statusCode, 200);
        await s.search(s.header, s.customer, 'Dual', 2);
        // Replayed with the generation it was based on: refused, current value shown.
        const replayed = await s.select(s.header, s.customer, s.dual, 2, 0);
        strict_1.default.equal(replayed.statusCode, 409);
        strict_1.default.match(replayed.html, /changed meanwhile/);
        strict_1.default.match(replayed.html, /data-selected-label="Readable customer"/);
        // Overtaken while its exact read was in flight: a clear lands first.
        const hold = s.f.executor.hold(`${s.f.ns}:query.party_get`);
        const overtaken = s.select(s.header, s.customer, s.dual, 2, 1);
        await new Promise((resolve) => setImmediate(resolve));
        const cleared = await s.fragment({
            draftAction: `clear:${s.header}:${s.customer}`,
            draftFieldGeneration: '1',
        });
        strict_1.default.equal(cleared.statusCode, 200);
        hold();
        const late = await overtaken;
        strict_1.default.equal(late.statusCode, 409);
        strict_1.default.doesNotMatch(late.html, /data-selected-label="Dual role co"/);
        strict_1.default.match(late.html, new RegExp(`name="draft:${s.header}:${s.customer}" value=""`));
    });
    await t.test('access withdrawn between a result and its selection refuses the fresh read', async () => {
        const s = await setup();
        const results = await s.search(s.header, s.customer, 'Readable', 1);
        strict_1.default.match(results.html, /Readable customer/);
        s.f.deniedReads.add(`${s.f.ns}:permission.party_read`);
        const denied = await s.select(s.header, s.customer, s.f.party, 1, 0);
        strict_1.default.equal(denied.statusCode, 422);
        strict_1.default.match(denied.html, /data-message="OPERATION_PERMISSION_DENIED"/);
        strict_1.default.doesNotMatch(denied.html, /Readable customer/);
        strict_1.default.equal(s.f.executor.calls.length, 0);
    });
    await t.test('a withdrawn read drops the results and discloses nothing', async () => {
        const s = await setup();
        strict_1.default.match((await s.search(s.header, s.customer, 'Readable', 1)).html, /Readable customer/);
        s.f.deniedReads.add(`${s.f.ns}:permission.party_read`);
        const denied = await s.search(s.header, s.customer, 'Readable', 2);
        strict_1.default.equal(denied.statusCode, 422);
        strict_1.default.doesNotMatch(denied.html, /Readable customer/);
        strict_1.default.match(denied.html, /data-message="OPERATION_PERMISSION_DENIED"/);
        strict_1.default.match(denied.html, /Access denied/);
        strict_1.default.doesNotMatch(denied.html, /Save unavailable/);
        const selectDenied = await s.select(s.header, s.customer, s.f.party, 2, 0);
        strict_1.default.notEqual(selectDenied.statusCode, 200);
        strict_1.default.doesNotMatch(selectDenied.html, /Readable customer/);
        // A conventional form submission reports the same refusal.
        const ordinary = (await s.f.post(s.editor, `search:${s.header}:${s.customer}`, { [`draftSearch:${s.header}:${s.customer}`]: 'Readable' }));
        strict_1.default.equal(ordinary.statusCode, 422);
        strict_1.default.match(ordinary.slots.keyFacts, /data-message="OPERATION_PERMISSION_DENIED"/);
        strict_1.default.doesNotMatch(ordinary.slots.keyFacts, /Readable customer/);
    });
    await t.test('a failed read answers with its refusal and no earlier results', async () => {
        const s = await setup();
        strict_1.default.match((await s.search(s.header, s.customer, 'Readable', 1)).html, /Readable customer/);
        s.f.executor.failingQueries.add(`${s.f.ns}:query.party_list`);
        const failed = await s.search(s.header, s.customer, 'Readable', 2);
        strict_1.default.equal(failed.statusCode, 422);
        strict_1.default.deepEqual(s.targets(failed), [
            `${s.id(s.header, s.customer)}-lookup`,
        ]);
        strict_1.default.doesNotMatch(failed.html, /Readable customer/);
        strict_1.default.match(failed.html, /data-message="OPERATION_UNAVAILABLE"/);
        s.f.executor.failingQueries.delete(`${s.f.ns}:query.party_list`);
        // The dropped lookup offers nothing to select from.
        const orphan = await s.select(s.header, s.customer, s.f.party, 2, 0);
        strict_1.default.equal(orphan.statusCode, 409);
        strict_1.default.equal(s.f.executor.calls.length, 0);
    });
    await t.test('a removed row, another company and an expired session are not answered in place', async () => {
        const s = await setup();
        let editor = (await s.f.post(s.editor, 'add', s.f.values(s.editor)));
        const extra = [
            ...Object.values(editor.slots)
                .join('')
                .matchAll(/name="draft:([0-9a-f-]{36}):northstar\.app:field\.sales_order_line_item_id"/g),
        ]
            .map((match) => match[1])
            .find((rowId) => rowId !== s.line);
        editor = (await s.f.post(editor, `remove:${extra}`));
        strict_1.default.equal(editor.statusCode, 200);
        const removed = await s.search(extra, s.product, 'Readable', 1);
        strict_1.default.equal(removed.statusCode, 422);
        strict_1.default.equal(removed.fragment, true);
        const foreign = await s.fragment({
            draftAction: `search:${s.header}:${s.customer}`,
            draftLookupSeq: '1',
        }, s.f.scopes[1]);
        strict_1.default.equal(foreign.fallback, true);
        const expired = await (0, document_editor_js_1.documentEditor)(s.f.view, s.f.form, s.f.surfaces, s.f.url, s.f.scopes[0], s.f.gateways, {
            draftSession: (0, node_crypto_1.randomUUID)(),
            draftAction: `search:${s.header}:${s.customer}`,
            draftLookupSeq: '1',
        }, 'fragment');
        strict_1.default.equal(expired?.fallback, true);
        strict_1.default.equal(s.f.executor.calls.length, 0);
    });
    await t.test('create opens in place, returns to its field and is truthful when refused', async () => {
        const s = await setup();
        const opened = await s.fragment({
            draftAction: `create:${s.header}:${s.customer}`,
            draftFieldGeneration: '0',
            [`draftSearch:${s.header}:${s.customer}`]: 'Zenith Glazing',
        });
        strict_1.default.deepEqual(s.targets(opened), ['editor-create-slot']);
        strict_1.default.match(opened.html, /data-editor-create-fragment/);
        strict_1.default.match(opened.html, /name="create:[^"]+party_name" value="Zenith Glazing"/);
        strict_1.default.doesNotMatch(opened.html, /data-task-close/);
        const task = hiddenValue(opened.html, 'draftCreateTask');
        // While it is open the order is paused, in place as well as in full.
        const paused = await s.search(s.header, s.customer, 'x', 1);
        strict_1.default.equal(paused.statusCode, 409);
        const created = await s.fragment({
            draftCreateTask: task,
            draftCreate: 'submit',
            [`create:${s.f.ns}:field.party_number`]: 'C-ZEN',
            [`create:${s.f.ns}:field.party_name`]: 'Zenith Glazing',
        });
        strict_1.default.equal(created.statusCode, 200);
        strict_1.default.deepEqual(s.targets(created), [
            'editor-create-slot',
            `${s.id(s.header, s.customer)}-field`,
            ...s.customerFollowers(s.header),
        ]);
        strict_1.default.match(created.html, /data-selected-label="Zenith Glazing"/);
        strict_1.default.match(created.html, /data-editor-create-selected/);
        strict_1.default.equal(s.f.executor.calls.length, 2);
        // Refused by current policy after the flow opened: Cancel only.
        const again = await s.fragment({
            draftAction: `create:${s.header}:${s.customer}`,
            draftFieldGeneration: /data-reference-generation="(\d+)"/.exec(created.html)[1],
            [`draftSearch:${s.header}:${s.customer}`]: 'Refused Co',
        });
        const refusedTask = hiddenValue(again.html, 'draftCreateTask');
        s.f.deniedReads.add(`${s.f.ns}:permission.party_create`);
        const refused = await s.fragment({
            draftCreateTask: refusedTask,
            draftCreate: 'submit',
            [`create:${s.f.ns}:field.party_number`]: 'C-REF',
            [`create:${s.f.ns}:field.party_name`]: 'Refused Co',
        });
        strict_1.default.equal(refused.statusCode, 422);
        strict_1.default.match(refused.html, /data-editor-create-denied/);
        strict_1.default.doesNotMatch(refused.html, /value="submit"/);
        const cancelled = await s.fragment({
            draftCreateTask: refusedTask,
            draftCreate: 'cancel',
        });
        strict_1.default.deepEqual(s.targets(cancelled), [
            'editor-create-slot',
            `${s.id(s.header, s.customer)}-field`,
            ...s.customerFollowers(s.header),
        ]);
        strict_1.default.match(cancelled.html, /data-selected-label="Zenith Glazing"/);
        strict_1.default.equal(s.f.executor.calls.length, 2, 'nothing more was written');
    });
    await t.test('a selection from a superseded offered set is refused after its read', async () => {
        const s = await setup();
        await s.search(s.header, s.customer, 'Dual', 1);
        // The chosen record's exact read is held while a newer search replaces
        // the offered set with one that does not contain it.
        const hold = s.f.executor.hold(`${s.f.ns}:query.party_get`);
        const older = s.select(s.header, s.customer, s.dual, 1, 0);
        await new Promise((resolve) => setImmediate(resolve));
        const newer = await s.search(s.header, s.customer, 'Readable', 2);
        strict_1.default.equal(newer.statusCode, 200);
        strict_1.default.doesNotMatch(newer.html, /Dual role co/);
        hold();
        const late = await older;
        strict_1.default.equal(late.statusCode, 409);
        strict_1.default.doesNotMatch(late.html, /data-selected-label="Dual role co"/);
        strict_1.default.match(late.html, new RegExp(`name="draft:${s.header}:${s.customer}" value=""`));
        // The newer lookup survives, and its own result can be chosen.
        const chosen = await s.select(s.header, s.customer, s.f.party, 2, 0);
        strict_1.default.equal(chosen.statusCode, 200);
        strict_1.default.match(chosen.html, /data-selected-label="Readable customer"/);
        strict_1.default.equal(s.f.executor.calls.length, 0);
    });
    await t.test('a create-open that finishes late never replaces the open create', async () => {
        const s = await setup();
        const open = (name, generation) => s.fragment({
            draftAction: `create:${s.header}:${s.customer}`,
            draftFieldGeneration: generation,
            [`draftSearch:${s.header}:${s.customer}`]: name,
        });
        // The first availability check is held; a second create-open overtakes it.
        const gateway = s.f.gateways.operationGateway;
        const preview = gateway.previewEligibility.bind(gateway);
        let release;
        const gate = new Promise((resolve) => {
            release = resolve;
        });
        let first = true;
        gateway.previewEligibility = (async (...args) => {
            if (first) {
                first = false;
                await gate;
            }
            return preview(...args);
        });
        try {
            const slow = open('Slow Glazing', '0');
            await new Promise((resolve) => setImmediate(resolve));
            const fast = await open('Fast Glazing', '0');
            strict_1.default.deepEqual(s.targets(fast), ['editor-create-slot']);
            const fastTask = hiddenValue(fast.html, 'draftCreateTask');
            release();
            const late = await slow;
            strict_1.default.equal(late.statusCode, 409);
            strict_1.default.doesNotMatch(late.html, /data-editor-create-fragment/);
            // The create that opened first still owns the flow and its keys.
            const cancelled = await s.fragment({
                draftCreateTask: fastTask,
                draftCreate: 'cancel',
            });
            strict_1.default.equal(cancelled.statusCode, 200);
            strict_1.default.deepEqual(s.targets(cancelled), [
                'editor-create-slot',
                `${s.id(s.header, s.customer)}-field`,
                ...s.customerFollowers(s.header),
            ]);
        }
        finally {
            gateway.previewEligibility = preview;
        }
        // A create-open based on an older field generation opens nothing.
        await s.search(s.header, s.customer, 'Readable', 1);
        strict_1.default.equal((await s.select(s.header, s.customer, s.f.party, 1, 0)).statusCode, 200);
        const stale = await open('Stale Glazing', '0');
        strict_1.default.equal(stale.statusCode, 409);
        strict_1.default.match(stale.html, /changed meanwhile/);
        strict_1.default.doesNotMatch(stale.html, /data-editor-create-fragment/);
        strict_1.default.equal(s.f.executor.calls.length, 0);
    });
    await t.test('a refused quick create focuses its first problem', async () => {
        const s = await setup();
        const opened = await s.fragment({
            draftAction: `create:${s.header}:${s.customer}`,
            draftFieldGeneration: '0',
            [`draftSearch:${s.header}:${s.customer}`]: 'Focus Glazing',
        });
        const refused = await s.fragment({
            draftCreateTask: hiddenValue(opened.html, 'draftCreateTask'),
            draftCreate: 'submit',
            [`create:${s.f.ns}:field.party_number`]: 'C-FOCUS',
            [`create:${s.f.ns}:field.party_name`]: '',
        });
        // The number is valid and comes first; the problem is the name, and it
        // alone is marked for the script and autofocused natively.
        strict_1.default.match(refused.html, /name="create:[^"]+party_name"[^>]*data-task-initial-focus autofocus/);
        strict_1.default.equal(refused.html.match(/\sdata-task-initial-focus[\s>]/g)?.length, 1);
        strict_1.default.equal(s.f.executor.calls.length, 0);
    });
});
/**
 * The fragment transport over HTTP: only the owned script's same-origin POST,
 * carrying the custom header, is answered in place. A cross-site request is
 * refused, an ordinary POST stays a page, anything the page must answer asks
 * for the fallback, and the page's CSP admits same-origin fetch and nothing
 * more.
 */
(0, node_test_1.default)('Milestone B: the fragment transport is same-origin, header-bound and falls back to the page', async () => {
    const f = await orderEntryWitness();
    const server = (0, app_server_js_1.createSurfaceRuntimeServer)(f.entry, f.gateways);
    const baseUrl = await listen(server);
    const path = f.url.pathname + f.url.search;
    try {
        const page = await fetch(`${baseUrl}${path}`, {
            headers: { authorization: 'a' },
        });
        const html = await page.text();
        strict_1.default.equal(page.status, 200);
        strict_1.default.match(page.headers.get('content-security-policy'), /connect-src 'self';/);
        strict_1.default.match(html, /<script>/i);
        const session = hiddenValue(html, 'draftSession');
        const header = /name="draft:([0-9a-f-]{36}):northstar\.app:field\.sales_order_currency"/.exec(html)[1];
        const customer = `${f.ns}:field.sales_order_customer_party_id`;
        const body = new URLSearchParams({
            draftSession: session,
            draftVersion: '0',
            draftAction: `search:${header}:${customer}`,
            draftLookupSeq: '1',
            [`draftSearch:${header}:${customer}`]: 'Readable',
        });
        const post = (headers, form = body) => fetch(`${baseUrl}${path}`, {
            method: 'POST',
            headers: {
                authorization: 'a',
                'content-type': 'application/x-www-form-urlencoded',
                ...headers,
            },
            body: form,
            redirect: 'manual',
        });
        const inPlace = await post({
            'x-rain-fragment': '1',
            'sec-fetch-site': 'same-origin',
        });
        strict_1.default.equal(inPlace.status, 200);
        strict_1.default.equal(inPlace.headers.get('x-rain-fragment'), 'fragment');
        const answer = await inPlace.text();
        strict_1.default.match(answer, /^<template data-fragment-target="[^"]+-lookup">/);
        strict_1.default.match(answer, /Readable customer/);
        const crossSite = await post({
            'x-rain-fragment': '1',
            'sec-fetch-site': 'cross-site',
        });
        strict_1.default.equal(crossSite.status, 403);
        strict_1.default.equal(await crossSite.text(), '');
        // Without fetch metadata the request must name this server as its origin.
        const noMetadata = await post({ 'x-rain-fragment': '1' });
        strict_1.default.equal(noMetadata.status, 403);
        const foreignOrigin = await post({
            'x-rain-fragment': '1',
            origin: 'https://elsewhere.example',
        });
        strict_1.default.equal(foreignOrigin.status, 403);
        const next = new URLSearchParams(body);
        next.set('draftLookupSeq', '2');
        const ownOrigin = await post({ 'x-rain-fragment': '1', origin: new URL(baseUrl).origin }, next);
        strict_1.default.equal(ownOrigin.status, 200);
        strict_1.default.equal(ownOrigin.headers.get('x-rain-fragment'), 'fragment');
        const ordinary = await post({});
        strict_1.default.match(await ordinary.text(), /^<!doctype html>/);
        const unknown = new URLSearchParams(body);
        unknown.set('draftSession', (0, node_crypto_1.randomUUID)());
        const expired = await post({ 'x-rain-fragment': '1', 'sec-fetch-site': 'same-origin' }, unknown);
        // OWNER-JOURNEYS-4: answered without an error status (no console
        // error); the header alone tells the script to repeat as the page.
        strict_1.default.equal(expired.status, 200);
        strict_1.default.equal(expired.headers.get('x-rain-fragment-fallback'), 'page');
        strict_1.default.equal(await expired.text(), '');
        strict_1.default.equal(f.executor.calls.length, 0);
    }
    finally {
        await close(server);
    }
    // BATCH-250B (OWNER-JOURNEYS-4 P1): a fragment whose handling throws is a
    // server error (500), never a 200; the header still asks the script to
    // repeat the request as the whole page.
    const throwing = (0, app_server_js_1.createSurfaceRuntimeServer)(new Proxy(f.entry, {
        get(target, key) {
            if (key === 'run')
                return () => Promise.reject(new Error('a failing read'));
            const value = Reflect.get(target, key);
            return typeof value === 'function' ? value.bind(target) : value;
        },
    }), f.gateways);
    const failingUrl = await listen(throwing);
    try {
        const failed = await fetch(`${failingUrl}${path}`, {
            method: 'POST',
            headers: {
                authorization: 'a',
                'content-type': 'application/x-www-form-urlencoded',
                'x-rain-fragment': '1',
                'sec-fetch-site': 'same-origin',
            },
            body: new URLSearchParams({ draftAction: 'search:x:y' }),
            redirect: 'manual',
        });
        strict_1.default.equal(failed.status, 500);
        strict_1.default.equal(failed.headers.get('x-rain-fragment-fallback'), 'page');
        strict_1.default.equal(await failed.text(), '');
    }
    finally {
        await close(throwing);
    }
});
/**
 * RAIN WORKSPACE INTERACTION COMPLETION, milestone C. A composed Task reuses
 * the editor's control semantics. Receiving shows the selected line's product
 * base unit read on the server (a forged unit is ignored), offers the declared
 * currency codes starting from the order's own currency (a forged code is
 * refused), and takes the bound field's exact-decimal bounds for the cost (a
 * malformed cost is named beside its input). Nothing runs until every input is
 * admitted; the committed line carries exactly the reviewed values.
 */
(0, node_test_1.default)('Milestone C: receiving inputs are derived, offered and exact, never free text', async () => {
    const f = await orderEntryWitness(true);
    const ns = f.ns;
    const scope = f.scopes[0];
    const location = f.executor.seed('location', {
        [`${ns}:field.location_name`]: 'Calgary warehouse',
    });
    const otherLocation = f.executor.seed('location', {
        [`${ns}:field.location_name`]: 'Edmonton yard',
    });
    const order = f.executor.seed('purchase_order', {
        [`${ns}:field.purchase_order_number`]: 'PO-RECEIVE',
        [`${ns}:field.purchase_order_supplier_party_id`]: f.party,
        [`${ns}:field.purchase_order_currency`]: 'USD',
        [`${ns}:field.purchase_order_order_date`]: '2026-09-26T09:30:00Z',
        // Selected but unset, as the provider returns them.
        [`${ns}:field.purchase_order_expected_date`]: null,
        [`${ns}:field.purchase_order_notes`]: null,
        // Where the order says its goods are received.
        [`${ns}:field.purchase_order_receiving_location_id`]: location,
        // PURCHASING-PARITY's commercial terms, unset.
        ...Object.fromEntries([
            'payment_terms',
            'tax_code_id',
            'freight_amount',
            'freight_tax_code_id',
            'freight_tax_rate_percent',
            'other_fee_amount',
            'other_fee_tax_code_id',
            'other_fee_tax_rate_percent',
        ].map((name) => [`${ns}:field.purchase_order_${name}`, null])),
        [`${ns}:derived_state_field.machine.purchase_order_lifecycle`]: `${ns}:state.purchase_order_released`,
    }, scope);
    const line = f.executor.seed('purchase_order_line', {
        [`${ns}:field.purchase_order_line_line_number`]: '1',
        [`${ns}:field.purchase_order_line_item_id`]: f.item,
        [`${ns}:field.purchase_order_line_ordered_quantity`]: '10',
        [`${ns}:field.purchase_order_line_unit_price`]: '2.4',
        [`${ns}:field.purchase_order_line_discount_percent`]: null,
        [`${ns}:field.purchase_order_line_tax_code_id`]: null,
        [`${ns}:field.purchase_order_line_tax_rate_percent`]: null,
        [`${ns}:relation.purchase_order_line_order`]: order,
    }, scope);
    const lines = `${ns}:dataset.purchasing_lines`;
    const params = new URLSearchParams({
        surface: `${ns}:surface.purchase_order_detail`,
        record: order,
        // The page reads through the order's totals query (PURCHASING-PARITY).
        [`${ns}:parameter.commercial_purchase_order_get_legal_entity_scope`]: scope,
        dataset: lines,
        selected: line,
        [`select:${lines}`]: line,
    });
    const path = `/?${params}`;
    const input = (name) => `${ns}:input.receive_${name}`;
    const submit = (body) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, path, { compositionAction: `${ns}:action.receive_known`, ...body }, f.gateways);
    const entry = await submit({});
    strict_1.default.equal(entry.statusCode, 200);
    const taskToken = hiddenValue(entry.html, 'taskToken');
    // The unit is shown, not asked for; the currency is a choice starting from
    // the order's USD; the cost is a decimal input.
    strict_1.default.match(entry.html, /<output class="derived-value" data-derived-input>EA<\/output>/);
    strict_1.default.doesNotMatch(entry.html, new RegExp(`name="${input('unit')}"`));
    strict_1.default.match(entry.html, new RegExp(`<select name="${input('currency')}"[^>]*>[\\s\\S]*?<option value="USD" selected>`));
    strict_1.default.match(entry.html, new RegExp(`<input name="${input('cost')}"[^>]*inputmode="decimal"`));
    // The location starts from where the order is received, among the offered
    // locations; the receipt's paperwork is asked for, and neither is required.
    strict_1.default.match(entry.html, new RegExp(`<select name="${input('location')}" required><option value="">Select…</option><option value="${location}" selected>Calgary warehouse</option><option value="${otherLocation}" >Edmonton yard</option></select>`));
    strict_1.default.match(entry.html, new RegExp(`<label class="field">Packing slip / delivery note<input name="${input('packing_slip')}" value=""></label>`));
    strict_1.default.match(entry.html, new RegExp(`<label class="field">Notes<textarea name="${input('notes')}" rows="3"></textarea></label>`));
    const forged = await submit({
        taskToken,
        taskStage: 'prepare',
        [input('quantity')]: '2',
        [input('unit')]: 'BOX',
        [input('location')]: otherLocation,
        [input('cost')]: '2.4.5',
        [input('currency')]: 'GBP',
    });
    // A submitted location is kept over the order's.
    strict_1.default.match(forged.html, new RegExp(`<option value="${location}" >Calgary warehouse</option><option value="${otherLocation}" selected>Edmonton yard</option>`));
    strict_1.default.match(forged.html, /COMPOSITION_INPUT_INVALID/);
    strict_1.default.match(forged.html, /Choose one of the offered values\./);
    strict_1.default.match(forged.html, /Enter a plain number, such as 12\.5\./);
    // The first input with a problem takes focus (autofocus without the script);
    // each message follows its label and describes the input.
    strict_1.default.match(forged.html, new RegExp(`<input name="${input('cost')}"[^>]*data-task-initial-focus autofocus`));
    strict_1.default.equal(forged.html.match(/\sdata-task-initial-focus[\s>]/g)?.length, 1);
    strict_1.default.match(forged.html, /<\/label><small class="field-error" id="[^"]*receive_cost-error">Enter a plain number/);
    strict_1.default.equal(f.executor.calls.length, 0, 'nothing runs before admission');
    const review = await submit({
        taskToken,
        taskStage: 'prepare',
        [input('quantity')]: '2',
        [input('unit')]: 'BOX',
        [input('location')]: location,
        [input('cost')]: '2.450',
        [input('currency')]: 'CAD',
        [input('packing_slip')]: ' PS-4471 ',
        [input('notes')]: '',
    });
    strict_1.default.match(review.html, /<dt>Base unit<\/dt><dd>EA<\/dd>/);
    strict_1.default.match(review.html, /<dd>2\.45<\/dd>/);
    strict_1.default.match(review.html, /<dd>CAD · Canadian dollar<\/dd>/);
    strict_1.default.match(review.html, /<dt>Packing slip \/ delivery note<\/dt><dd>PS-4471<\/dd>/);
    strict_1.default.equal(f.executor.calls.length, 0);
    await submit({
        taskToken,
        taskStage: 'confirm',
        preparedId: hiddenValue(review.html, 'preparedId'),
    });
    // The receipt keeps its paperwork; the notes left empty are no value.
    const receipt = f.executor.calls.find((call) => call.definition.operationId.endsWith(':operation.goods_receipt_create'));
    strict_1.default.ok(receipt, 'the receipt create ran');
    const header = asRecord(asRecord(receipt.input).values);
    strict_1.default.equal(header[`${ns}:field.goods_receipt_location_id`], location);
    strict_1.default.equal(header[`${ns}:field.goods_receipt_packing_slip`], 'PS-4471');
    strict_1.default.equal(header[`${ns}:field.goods_receipt_notes`], null);
    const receiptLine = f.executor.calls.find((call) => call.definition.operationId.endsWith(':operation.goods_receipt_line_create'));
    strict_1.default.ok(receiptLine, 'the receipt line create ran');
    const values = asRecord(asRecord(receiptLine.input).values);
    strict_1.default.equal(values[`${ns}:field.goods_receipt_line_unit_id`], 'EA');
    strict_1.default.equal(values[`${ns}:field.goods_receipt_line_currency`], 'CAD');
    strict_1.default.equal(values[`${ns}:field.goods_receipt_line_unit_cost`], '2.45');
    strict_1.default.equal(values[`${ns}:field.goods_receipt_line_quantity`], '2');
});
/**
 * The same shared semantics in an unrelated, renamed package: a declared
 * choice on a workshop Task admits only its offered values, starting from its
 * declared default, with no Sales or Purchasing identity anywhere in the path.
 */
(0, node_test_1.default)('Milestone C: a renamed non-Sales Task input uses the same declared choice semantics', async () => {
    const definition = workshopComposition('Work title');
    const update = definition.operations.find((operation) => operation.operationId === 'workshop.jobs:operation.job_update');
    update.confirmation = 'none';
    const authoredSurface = definition.surfaces.find((surface) => surface.composition);
    const composition = authoredSurface.composition;
    const ref = (kind, targetId) => ({
        kind,
        schemaVersion: 'v6',
        targetId,
    });
    composition.children = [];
    composition.actions = [
        {
            actionId: 'workshop.jobs:action.classify',
            label: 'Classify work',
            description: 'Choose the work class.',
            orderKey: 10,
            conditions: [],
            inputs: [
                {
                    inputId: 'workshop.jobs:input.class',
                    label: 'Work class',
                    orderKey: 10,
                    type: 'text',
                    required: true,
                    presentation: {
                        kind: 'choice',
                        options: [
                            { value: 'Routine', label: 'Routine work' },
                            { value: 'Urgent', label: 'Urgent work' },
                        ],
                        defaultValue: 'Routine',
                    },
                },
            ],
            steps: [
                {
                    stepId: 'workshop.jobs:step.classify',
                    operation: ref('operationReference', 'workshop.jobs:operation.job_update'),
                    bindings: [
                        {
                            path: ['recordId'],
                            value: { source: 'record', field: 'recordId' },
                        },
                        {
                            path: ['expectedRevision'],
                            value: { source: 'record', field: 'revision' },
                        },
                        {
                            path: ['patch', 'workshop.jobs:field.job_name'],
                            value: { source: 'input', inputId: 'workshop.jobs:input.class' },
                        },
                    ],
                },
            ],
        },
    ];
    const compiled = compileFixture(definition);
    const policy = new RecordingPolicy('ALLOW');
    const view = await issuedView(runtimeEntry(compiled, policy, {
        a: identity(tenantA, environmentA, principalA),
    }), 'a');
    const surface = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((value) => value.surfaceId === 'workshop.jobs:surface.job_record');
    const root = {
        entityId: 'workshop.jobs:entity.job',
        recordId: (0, node_crypto_1.randomUUID)(),
        revision: 3,
        archived: false,
        values: { 'workshop.jobs:field.job_name': 'Original' },
    };
    const calls = [];
    const mediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
    const gateways = {
        queryGateway: fixedQueryGateway('exact', [root]),
        operationMediation: mediation,
        operationGateway: new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, {
            async execute(request) {
                calls.push(request);
                return {
                    kind: 'semanticOperationResult',
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_RESULT_VERSION,
                    operationId: request.definition.operationId,
                    outcome: 'succeeded',
                    readBack: { ...root, revision: 4 },
                    unsupportedReason: null,
                    trust: {
                        invocationId: (0, node_crypto_1.randomUUID)(),
                        changeDocumentId: (0, node_crypto_1.randomUUID)(),
                        domainEventId: (0, node_crypto_1.randomUUID)(),
                        outboxId: (0, node_crypto_1.randomUUID)(),
                    },
                };
            },
            async recordNonAccepted() { },
        }, mediation),
    };
    const url = `/?surface=${encodeURIComponent(surface.surfaceId)}&record=${root.recordId}`;
    const submit = (body) => (0, surface_composition_js_1.submitCompositionAction)(view, surface, url, { compositionAction: 'workshop.jobs:action.classify', ...body }, gateways, (html) => ({ statusCode: 200, html }));
    const initial = await submit({});
    strict_1.default.match(initial.html, /name="taskStage" value="apply">Classify work/u);
    strict_1.default.match(initial.html, /<select name="workshop\.jobs:input\.class" required>[\s\S]*?<option value="Routine" selected>Routine work<\/option>/);
    const taskToken = hiddenValue(initial.html, 'taskToken');
    const unopened = await submit({
        taskStage: 'apply',
        'workshop.jobs:input.class': 'Urgent',
    });
    strict_1.default.match(unopened.html, /COMPOSITION_TASK_UNAVAILABLE/u);
    strict_1.default.equal(calls.length, 0);
    const forged = await submit({
        taskToken,
        taskStage: 'apply',
        'workshop.jobs:input.class': 'Anything',
    });
    strict_1.default.match(forged.html, /Choose one of the offered values\./);
    strict_1.default.equal(calls.length, 0);
    const done = await submit({
        taskToken,
        taskStage: 'apply',
        'workshop.jobs:input.class': 'Urgent',
    });
    strict_1.default.match(done.html, /data-task-result/);
    strict_1.default.match(done.html, /Classify work: done/);
    strict_1.default.match(done.html, /<dd>Urgent work<\/dd>/);
    strict_1.default.equal(calls.length, 1);
    strict_1.default.deepEqual(asRecord(calls[0].input).patch, {
        'workshop.jobs:field.job_name': 'Urgent',
    });
});
(0, node_test_1.default)('FORM-1: unselected lookup results are shown only under the current read authority of each response', async () => {
    const f = await orderEntryWitness();
    const sentinelId = f.executor.seedParty({
        [`${f.ns}:field.party_name`]: 'FORM1_NAME_SENTINEL',
        [`${f.ns}:field.party_number`]: 'FORM1-NUMBER-SENTINEL',
    });
    const protectedResults = /FORM1_NAME_SENTINEL|FORM1-NUMBER-SENTINEL/;
    const path = f.url.pathname + f.url.search;
    const customer = `${f.ns}:field.sales_order_customer_party_id`;
    // Every request below goes through SurfaceRuntime and the real gateways.
    let page = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, path, f.gateways);
    const header = /name="draft:([0-9a-f-]{36}):northstar\.app:field\.sales_order_currency"/.exec(page.html)[1];
    const submit = async (action, extra = {}) => {
        page = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, path, {
            draftSession: hiddenValue(page.html, 'draftSession'),
            draftVersion: hiddenValue(page.html, 'draftVersion'),
            draftAction: action,
            [`draft:${header}:${f.ns}:field.sales_order_notes`]: 'SO-FORM1',
            ...extra,
        }, f.gateways);
        return page;
    };
    const search = { [`draftSearch:${header}:${customer}`]: 'FORM1' };
    await submit(`search:${header}:${customer}`, search);
    strict_1.default.match(page.html, /<strong>FORM1_NAME_SENTINEL<\/strong>/);
    strict_1.default.match(page.html, /<small>FORM1-NUMBER-SENTINEL<\/small>/);
    const calls = f.executor.calls.length;
    // Read access is withdrawn between requests; company/order access remains.
    f.deniedReads.add(`${f.ns}:permission.party_read`);
    await submit('add');
    strict_1.default.equal(page.html.match(/data-draft-line=/g).length, 2);
    strict_1.default.doesNotMatch(page.html, protectedResults);
    await submit(`search:${header}:${customer}`, search);
    strict_1.default.doesNotMatch(page.html, protectedResults);
    await submit(`more:${header}:${customer}`);
    strict_1.default.doesNotMatch(page.html, protectedResults);
    strict_1.default.match(page.html, />\n?SO-FORM1<\/textarea>/);
    // Read handling performed no business mutation.
    strict_1.default.equal(f.executor.calls.length, calls);
    // Authorized control: search, More and selection work again.
    f.deniedReads.delete(`${f.ns}:permission.party_read`);
    await submit(`search:${header}:${customer}`, search);
    strict_1.default.match(page.html, /<strong>FORM1_NAME_SENTINEL<\/strong>/);
    await submit(`more:${header}:${customer}`);
    strict_1.default.match(page.html, /<strong>FORM1_NAME_SENTINEL<\/strong>/);
    await submit(`select:${header}:${customer}:${sentinelId}`);
    strict_1.default.ok(page.html.includes(`name="draft:${header}:${customer}" value="${sentinelId}"`));
    strict_1.default.match(page.html, /data-selected-label="FORM1_NAME_SENTINEL"/);
    strict_1.default.equal(f.executor.calls.length, calls);
});
(0, node_test_1.default)('FORM-PAGING: a bounded lookup says when more matches exist beyond its display limit', async (t) => {
    const limitMessage = 'More matches exist. Refine your search.';
    const paged = async (count) => {
        const f = await orderEntryWitness();
        f.executor.pageLists = true;
        const ids = Array.from({ length: count }, (_, index) => f.executor.seedParty({
            [`${f.ns}:field.party_name`]: `Paging match ${String(index + 1).padStart(3, '0')}`,
            [`${f.ns}:field.party_number`]: `PM-${index + 1}`,
        }));
        const path = f.url.pathname + f.url.search;
        const customer = `${f.ns}:field.sales_order_customer_party_id`;
        // Every request goes through SurfaceRuntime and the real gateways.
        let page = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, path, f.gateways);
        const header = /name="draft:([0-9a-f-]{36}):northstar\.app:field\.sales_order_currency"/.exec(page.html)[1];
        const submit = async (action, extra = {}) => {
            page = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, path, {
                draftSession: hiddenValue(page.html, 'draftSession'),
                draftVersion: hiddenValue(page.html, 'draftVersion'),
                draftAction: action,
                [`draft:${header}:${f.ns}:field.sales_order_notes`]: 'SO-PAGING',
                ...extra,
            }, f.gateways);
            return page;
        };
        const search = (term) => submit(`search:${header}:${customer}`, {
            [`draftSearch:${header}:${customer}`]: term,
        });
        const more = () => submit(`more:${header}:${customer}`);
        const shown = () => page.html.match(/class="reference-option"/g)?.length ?? 0;
        const moreOffered = () => page.html.includes(`value="more:${header}:${customer}"`);
        return {
            f,
            ids,
            header,
            customer,
            submit,
            search,
            more,
            shown,
            moreOffered,
            html: () => page.html,
        };
    };
    await t.test('201 matches: the limit is stated, never presented as exhaustion; narrowing finds match 201', async () => {
        const p = await paged(201);
        await p.search('Paging match');
        strict_1.default.equal(p.shown(), 20);
        strict_1.default.ok(p.moreOffered());
        strict_1.default.ok(!p.html().includes(limitMessage));
        // Below the cap with more pages, More works normally.
        await p.more();
        strict_1.default.equal(p.shown(), 40);
        strict_1.default.ok(p.moreOffered());
        for (let page = 3; page <= 10; page++)
            await p.more();
        strict_1.default.equal(p.shown(), 200);
        strict_1.default.ok(p.html().includes(limitMessage));
        strict_1.default.ok(!p.moreOffered(), 'no More button that cannot advance');
        strict_1.default.doesNotMatch(p.html(), /No customer matches/);
        // The refinement field is described by the message and receives focus.
        const searchBox = /<input type="text" role="combobox"[^>]*>/.exec(p.html())[0];
        const status = /aria-describedby="[^"]*?([^" ]*-status)"/.exec(searchBox)[1];
        strict_1.default.match(p.html(), new RegExp(`id="${status}" role="status"><p class="reference-empty reference-limit"`));
        strict_1.default.match(searchBox, /\sautofocus[\s>]/);
        // A directly submitted More at the cap: bounded work, the same truthful state.
        const partyReads = () => p.f.executor.listReads.get(`${p.f.ns}:query.party_list`) ?? 0;
        const reads = partyReads();
        const capped = await p.more();
        strict_1.default.equal(capped.statusCode, 200);
        // At most the ten displayed pages, re-read once under this request's authority.
        strict_1.default.ok(partyReads() - reads <= 10);
        strict_1.default.equal(p.shown(), 200);
        strict_1.default.ok(p.html().includes(limitMessage));
        strict_1.default.ok(!p.moreOffered());
        // A narrower search starts again at page one and replaces the offered set.
        await p.search('Paging match 201');
        strict_1.default.equal(p.shown(), 1);
        strict_1.default.match(p.html(), /<strong>Paging match 201<\/strong>/);
        strict_1.default.ok(!p.html().includes(limitMessage));
        const earlier = await p.submit(`select:${p.header}:${p.customer}:${p.ids[4]}`);
        strict_1.default.equal(earlier.statusCode, 422);
        strict_1.default.ok(p.html().includes(`name="draft:${p.header}:${p.customer}" value=""`));
        await p.submit(`select:${p.header}:${p.customer}:${p.ids[200]}`);
        strict_1.default.ok(p
            .html()
            .includes(`name="draft:${p.header}:${p.customer}" value="${p.ids[200]}"`));
        strict_1.default.match(p.html(), /data-selected-label="Paging match 201"/);
        strict_1.default.match(p.html(), />\n?SO-PAGING<\/textarea>/);
        strict_1.default.equal(p.f.executor.calls.length, 0);
    });
    await t.test('exactly 200 matches: genuine exhaustion is not called truncation', async () => {
        const p = await paged(200);
        await p.search('Paging match');
        for (let page = 2; page <= 10; page++)
            await p.more();
        strict_1.default.equal(p.shown(), 200);
        strict_1.default.ok(!p.html().includes(limitMessage));
        strict_1.default.ok(!p.moreOffered());
    });
    await t.test('read withdrawn at the limit: no earlier labels and no availability claim', async () => {
        const p = await paged(201);
        await p.search('Paging match');
        for (let page = 2; page <= 10; page++)
            await p.more();
        strict_1.default.ok(p.html().includes(limitMessage));
        p.f.deniedReads.add(`${p.f.ns}:permission.party_read`);
        for (const response of [await p.submit('add'), await p.more()]) {
            strict_1.default.doesNotMatch(response.html, /Paging match|PM-\d/);
            strict_1.default.ok(!response.html.includes(limitMessage));
        }
        strict_1.default.equal(p.f.executor.calls.length, 0);
    });
});
(0, node_test_1.default)('FORM-3: a declared choice inside quick create is rendered, defaulted and admitted before any create step', async (t) => {
    const choice = {
        kind: 'choice',
        options: [
            { value: 'EA', label: 'EA · Each' },
            { value: 'BOX', label: 'BOX · Box' },
        ],
        defaultValue: 'EA',
    };
    const createSubmit = (f, rendered, values) => (0, document_editor_js_1.documentEditor)(f.view, f.form, f.surfaces, f.url, f.scopes[0], f.gateways, {
        draftSession: hiddenValue(rendered.slots.keyFacts, 'draftSession'),
        draftVersion: hiddenValue(rendered.slots.keyFacts, 'draftVersion'),
        draftCreateTask: hiddenValue(rendered.slots.keyFacts, 'draftCreateTask'),
        draftCreate: 'submit',
        ...values,
    });
    const selectFor = (html, name) => new RegExp(`<select[^>]*name="${name}"[^>]*>(.*?)</select>`, 's').exec(html)?.[1];
    await t.test('Sales product create: base unit is a declared choice', async () => {
        const f = await orderEntryWitness(false, (source) => {
            for (const surface of source.surfaces) {
                const editor = surface.documentEditor;
                if (!String(surface.surfaceId).endsWith(':surface.sales_order_form'))
                    continue;
                const product = editor.lineFields.find((field) => field.fieldId.endsWith('_line_item_id'));
                for (const collected of product.reference.create.fields)
                    if (String(collected.fieldId).endsWith(':field.item_base_unit'))
                        collected.presentation = choice;
            }
        });
        const unit = `create:${f.ns}:field.item_base_unit`;
        let editor = (await f.open());
        const line = /data-draft-line="([^"]+)"/.exec(editor.slots.sections)[1];
        const productField = `${f.ns}:field.sales_order_line_item_id`;
        editor = (await f.post(editor, `create:${line}:${productField}`, {
            [`draftSearch:${line}:${productField}`]: 'Pallet jack',
        }));
        const options = selectFor(editor.slots.keyFacts, unit);
        strict_1.default.ok(options, 'the declared choice renders as a select');
        strict_1.default.match(options, /<option value="EA" selected>EA · Each<\/option>/);
        strict_1.default.match(options, /<option value="BOX">BOX · Box<\/option>/);
        const forged = await createSubmit(f, editor, {
            [`create:${f.ns}:field.item_sku`]: 'PJ-1',
            [`create:${f.ns}:field.item_name`]: 'Pallet jack',
            [unit]: 'PALLET',
        });
        strict_1.default.equal(forged.statusCode, 422);
        strict_1.default.match(forged.slots.keyFacts, /Base unit: choose one of the offered values/);
        strict_1.default.equal(f.executor.calls.length, 0);
        // The entered, refused value is not replaced by the default; the form stays open.
        strict_1.default.doesNotMatch(selectFor(forged.slots.keyFacts, unit) ?? '', /value="EA" selected/);
        const created = await createSubmit(f, forged, {
            [`create:${f.ns}:field.item_sku`]: 'PJ-1',
            [`create:${f.ns}:field.item_name`]: 'Pallet jack',
            [unit]: 'BOX',
        });
        strict_1.default.equal(created.statusCode, 200);
        strict_1.default.match(created.slots.keyFacts, /data-editor-create-selected/);
        const [item] = f.executor.calls;
        strict_1.default.equal(f.executor.calls.length, 1);
        strict_1.default.equal(asRecord(asRecord(item.input).values)[`${f.ns}:field.item_base_unit`], 'BOX');
        strict_1.default.match(created.slots.sections, /class="derived-value"[^>]*>BOX</);
    });
    await t.test('non-Sales two-step create: a refused later-step choice commits no step', async () => {
        const id = (kind, local) => `northstar.app:${kind}.${local}`;
        const f = await orderEntryWitness(true, (source) => {
            for (const surface of source.surfaces) {
                if (!String(surface.surfaceId).endsWith(':surface.purchase_order_form'))
                    continue;
                const editor = surface.documentEditor;
                const notes = editor.headerFields.find((field) => String(field.fieldId).endsWith('_notes'));
                delete notes.presentation;
                notes.label = 'Adjustment';
                notes.reference = {
                    queryId: id('query', 'inventory_transaction_list'),
                    getQueryId: id('query', 'inventory_transaction_get'),
                    labelFieldIds: [id('field', 'inventory_transaction_number')],
                    create: {
                        label: 'New adjustment',
                        explanation: 'Creates the adjustment and its first line.',
                        fields: [
                            {
                                fieldId: id('field', 'inventory_transaction_number'),
                                label: 'Adjustment number',
                            },
                            {
                                fieldId: id('field', 'inventory_transaction_line_unit_id'),
                                label: 'Line unit',
                                presentation: choice,
                            },
                        ],
                        steps: [
                            {
                                operationId: id('operation', 'inventory_transaction_create'),
                                fixed: [
                                    {
                                        fieldId: id('field', 'inventory_transaction_state'),
                                        value: id('option', 'inventory_transaction_state_draft'),
                                    },
                                    {
                                        fieldId: id('field', 'inventory_transaction_type'),
                                        value: id('option', 'inventory_transaction_type_adjustment'),
                                    },
                                ],
                            },
                            {
                                operationId: id('operation', 'inventory_transaction_line_create'),
                                relations: [
                                    {
                                        relationId: id('relation', 'inventory_transaction_line_transaction'),
                                        step: 0,
                                    },
                                ],
                            },
                        ],
                        selectStep: 0,
                    },
                };
            }
        });
        const unit = `create:${f.ns}:field.inventory_transaction_line_unit_id`;
        let editor = (await f.open());
        const header = /name="draft:([0-9a-f-]{36}):northstar\.app:field\.purchase_order_currency"/.exec(editor.slots.keyFacts)[1];
        const notes = `${f.ns}:field.purchase_order_notes`;
        editor = (await f.post(editor, `create:${header}:${notes}`));
        strict_1.default.match(selectFor(editor.slots.keyFacts, unit) ?? '', /<option value="EA" selected>/);
        const forged = await createSubmit(f, editor, {
            [`create:${f.ns}:field.inventory_transaction_number`]: 'ADJ-FORM3',
            [unit]: 'PALLET',
        });
        strict_1.default.equal(forged.statusCode, 422);
        strict_1.default.match(forged.slots.keyFacts, /Line unit: choose one of the offered values/);
        // Zero create-step effects: not even the earlier transaction step ran.
        strict_1.default.equal(f.executor.calls.length, 0);
        const created = await createSubmit(f, forged, {
            [`create:${f.ns}:field.inventory_transaction_number`]: 'ADJ-FORM3',
            [unit]: 'BOX',
        });
        strict_1.default.match(created.slots.keyFacts, /data-editor-create-selected/);
        const [transaction, line] = f.executor.calls;
        strict_1.default.equal(f.executor.calls.length, 2);
        strict_1.default.equal(asRecord(asRecord(line.input).values)[`${f.ns}:field.inventory_transaction_line_unit_id`], 'BOX');
        strict_1.default.equal(asRecord(asRecord(line.input).relations)[`${f.ns}:relation.inventory_transaction_line_transaction`], asRecord(transaction.input).recordId);
    });
});
(0, node_test_1.default)('order entry: choice, advisory preference invalidation, foreign scope and identity separation never retarget an open buffer', async () => {
    const f = await orderEntryWitness();
    const entryUrl = new URL(`http://fixture.local/?surface=${encodeURIComponent(f.list.surfaceId)}`);
    strict_1.default.equal((await (0, workspace_entry_js_1.resolveWorkspaceEntry)(f.view, f.list, new URL(entryUrl), f.gateways.queryGateway)).selected, null);
    const explicit = new URL(entryUrl);
    explicit.searchParams.set(`${f.ns}:parameter.sales_order_list_legal_entity_scope`, f.scopes[1]);
    strict_1.default.equal((await (0, workspace_entry_js_1.resolveWorkspaceEntry)(f.view, f.list, explicit, f.gateways.queryGateway)).selected, f.scopes[1]);
    strict_1.default.equal((await (0, workspace_entry_js_1.resolveWorkspaceEntry)(f.view, f.list, new URL(entryUrl), f.gateways.queryGateway)).selected, f.scopes[1]);
    for (const token of ['b', 'c', 'd'])
        strict_1.default.equal((await (0, workspace_entry_js_1.resolveWorkspaceEntry)(await issuedView(f.entry, token), f.list, new URL(entryUrl), f.gateways.queryGateway)).selected, null);
    const duplicate = new URL(explicit);
    duplicate.searchParams.append(`${f.ns}:parameter.sales_order_list_legal_entity_scope`, f.scopes[0]);
    strict_1.default.equal((await (0, workspace_entry_js_1.resolveWorkspaceEntry)(f.view, f.list, duplicate, f.gateways.queryGateway)).invalid, true);
    const company = f.executor.rows.get(f.scopes[1]);
    f.executor.rows.set(company.recordId, {
        ...company,
        values: {
            ...company.values,
            [`${f.ns}:field.legal_entity_status`]: `${f.ns}:option.legal_entity_status_inactive`,
        },
    });
    strict_1.default.equal((await (0, workspace_entry_js_1.resolveWorkspaceEntry)(f.view, f.list, new URL(entryUrl), f.gateways.queryGateway)).selected, f.scopes[0]);
    strict_1.default.equal((await (0, workspace_entry_js_1.resolveWorkspaceEntry)(f.view, f.list, explicit, f.gateways.queryGateway)).invalid, true);
    f.executor.rows.set(company.recordId, company);
    await strict_1.default.rejects(f.gateways.queryGateway.invoke(f.view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: `${f.ns}:query.sales_order_list`,
        arguments: { includeArchived: false },
    }));
    const draft = (await f.open());
    f.allowed.delete(f.scopes[1]);
    strict_1.default.equal((await (0, workspace_entry_js_1.resolveWorkspaceEntry)(f.view, f.list, new URL(entryUrl), f.gateways.queryGateway)).selected, f.scopes[0]);
    strict_1.default.equal((await (0, workspace_entry_js_1.resolveWorkspaceEntry)(f.view, f.list, explicit, f.gateways.queryGateway)).invalid, true);
    explicit.searchParams.set(`${f.ns}:parameter.sales_order_list_legal_entity_scope`, (0, node_crypto_1.randomUUID)());
    strict_1.default.equal((await (0, workspace_entry_js_1.resolveWorkspaceEntry)(f.view, f.list, explicit, f.gateways.queryGateway)).invalid, true);
    const saved = await f.post(draft, 'save', f.values(draft));
    strict_1.default.equal(saved.statusCode, 303);
    strict_1.default.equal(f.executor.owners.get(String(asRecord(f.executor.calls[0].input).recordId)), f.scopes[0]);
    const pinned = (await f.open());
    f.allowed.delete(f.scopes[0]);
    const beforeRevocation = f.executor.calls.length;
    const denied = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, f.url.pathname + f.url.search, {
        draftSession: hiddenValue(pinned.slots.keyFacts, 'draftSession'),
        draftVersion: hiddenValue(pinned.slots.keyFacts, 'draftVersion'),
        draftAction: 'save',
        ...f.values(pinned),
    }, f.gateways);
    strict_1.default.equal(denied.statusCode, 422);
    strict_1.default.match(denied.html, /WORKSPACE_COMPANY_UNAVAILABLE/);
    strict_1.default.equal(f.executor.calls.length, beforeRevocation);
    f.allowed.clear();
    strict_1.default.equal((await (0, workspace_entry_js_1.resolveWorkspaceEntry)(f.view, f.list, new URL(entryUrl), f.gateways.queryGateway)).options.length, 0);
});
(0, node_test_1.default)('order entry: stale edits retain inputs, released documents stay locked, persisted removal confirms immutable archive and committed readback never retries', async () => {
    const f = await orderEntryWitness();
    let editor = (await f.open());
    const initial = await f.post(editor, 'save', f.values(editor));
    const id = new URL(initial.location, 'http://fixture.local').searchParams.get('record');
    f.url.searchParams.set('record', id);
    editor = (await f.open());
    const header = f.executor.rows.get(id);
    f.executor.rows.set(id, { ...header, revision: header.revision + 1 });
    const values = f.values(editor);
    const notes = Object.keys(values).find((key) => key.endsWith('_notes'));
    values[notes] = 'Retained stale input';
    const stale = (await f.post(editor, 'save', values));
    strict_1.default.equal(stale.statusCode, 409);
    strict_1.default.match(stale.slots.keyFacts, /Retained stale input/);
    editor = (await f.open());
    const line = [...f.executor.rows.values()].find((row) => row.entityId.endsWith(':entity.sales_order_line'));
    const removalValues = f.values(editor);
    removalValues[Object.keys(removalValues).find((key) => key.includes(line.recordId) && key.endsWith('_ordered_quantity'))] = '999';
    editor = (await f.post(editor, `remove:${line.recordId}`, removalValues));
    const before = f.executor.calls.length;
    const review = (await f.post(editor, 'save', f.values(editor)));
    strict_1.default.equal(f.executor.calls.length, before);
    strict_1.default.match(review.slots.commandBar, /Confirm removal and save/);
    strict_1.default.doesNotMatch(review.slots.sections, /value="999"/);
    await f.post(review, 'confirm', {
        [`draft:${line.recordId}:${f.ns}:field.sales_order_line_ordered_quantity`]: '999',
    });
    strict_1.default.equal(f.executor.rows.get(line.recordId).archived, true);
    const updated = f.executor.rows.get(id);
    f.executor.rows.set(id, {
        ...updated,
        values: {
            ...updated.values,
            [`${f.ns}:derived_state_field.machine.sales_order_lifecycle`]: `${f.ns}:state.sales_order_released`,
        },
    });
    const locked = await f.open();
    strict_1.default.equal(locked.statusCode, 422);
    strict_1.default.match(locked.html, /DRAFT_EDITOR_LOCKED/);
    const g = await orderEntryWitness();
    const open = (await g.open());
    g.executor.withheld = true;
    const committed = (await g.post(open, 'save', g.values(open)));
    strict_1.default.equal(committed.statusCode, 200);
    strict_1.default.match(committed.html, /OPERATION_COMMITTED_READBACK_WITHHELD/);
    strict_1.default.doesNotMatch(committed.html, /Readable customer|Readable product|Retry save/);
    g.deniedReads.add(`${g.ns}:permission.sales_order_read`);
    g.deniedReads.add(`${g.ns}:permission.sales_order_line_read`);
    strict_1.default.equal((await g.post(open, 'retry')).statusCode, 200);
    strict_1.default.equal(g.executor.calls.length, 1);
});
(0, node_test_1.default)('order entry: buffered persisted lines recheck read authority before edits and redact withheld repeats', async () => {
    const f = await orderEntryWitness();
    const initial = (await f.open());
    const saved = (await f.post(initial, 'save', f.values(initial)));
    f.url.searchParams.set('record', new URL(saved.location, 'http://fixture.local').searchParams.get('record'));
    const editor = (await f.open());
    f.deniedReads.add(`${f.ns}:permission.sales_order_line_read`);
    const before = f.executor.calls.length;
    const denied = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, f.url.pathname + f.url.search, {
        draftSession: hiddenValue(editor.slots.keyFacts, 'draftSession'),
        draftVersion: hiddenValue(editor.slots.keyFacts, 'draftVersion'),
        draftAction: 'save',
        ...f.values(editor),
    }, f.gateways);
    strict_1.default.equal(denied.statusCode, 422);
    strict_1.default.doesNotMatch(denied.html, /Readable customer|Readable product|<fieldset[^>]*data-draft-line/);
    strict_1.default.equal(f.executor.calls.length, before);
});
(0, node_test_1.default)('native Task policy reuses non-Sales forms, fresh Record context and exact prepared identity', async () => {
    const fixture = await correctionTaskFixture(true);
    const review = await fixture.prepare('8', fixture.locations[0].recordId);
    strict_1.default.equal((review.html.match(/<dialog /g) ?? []).length, 1);
    strict_1.default.equal((review.html.match(/<script\b/g) ?? []).length, 1);
    strict_1.default.match(review.html, /data-task-fallback="page"/);
    strict_1.default.match(review.html, /data-task-phase="review"/);
    strict_1.default.match(review.html, /data-composition-dataset="workshop.jobs:dataset.assignments"/);
    strict_1.default.equal((review.html.match(/name="preparedId"/g) ?? []).length, 1);
    strict_1.default.equal(fixture.calls.length, 0);
    const replacement = await fixture.prepare('5', fixture.locations[1].recordId);
    await fixture.submit(fixture.confirmation(review.html));
    strict_1.default.equal(fixture.calls.length, 0);
    const result = await fixture.submit(fixture.confirmation(replacement.html));
    strict_1.default.match(result.html, /data-task-phase="result"/);
    strict_1.default.match(result.html, /Closing this task does not undo submitted work/);
    strict_1.default.equal(fixture.calls.length, 2);
    await fixture.submit(fixture.confirmation(replacement.html));
    strict_1.default.equal(fixture.calls.length, 2);
    fixture.denied.add('workshop.jobs:permission.assignment_read');
    const denied = await fixture.submit(fixture.confirmation(replacement.html));
    assertTaskRedacted(denied);
    strict_1.default.doesNotMatch(denied.html, /<dialog /);
});
(0, node_test_1.default)('P1 task response rechecks root, child and label reads and redacts committed withheld repeats', async (t) => {
    for (const permission of [
        'job_read',
        'assignment_read',
        'location_label_read',
    ])
        await t.test(permission, async () => {
            const fixture = await correctionTaskFixture();
            const preview = await fixture.prepare('8', fixture.locations[0].recordId);
            strict_1.default.match(preview.html, /PROTECTED_LOCATION_A/);
            fixture.denied.add(`workshop.jobs:permission.${permission}`);
            const denied = await fixture.submit({
                taskToken: fixture.taskToken,
                taskStage: 'edit',
            });
            assertTaskRedacted(denied);
            strict_1.default.equal(fixture.calls.length, 0);
        });
    await t.test('committed withheld and repeated requests', async () => {
        const fixture = await correctionTaskFixture();
        const preview = await fixture.prepare('8', fixture.locations[0].recordId);
        fixture.setWithheld();
        fixture.onExecute(async () => {
            fixture.denied.add('workshop.jobs:permission.location_read');
        });
        for (const body of [
            fixture.confirmation(preview.html),
            { taskToken: fixture.taskToken, taskStage: 'retry' },
            fixture.confirmation(preview.html),
        ]) {
            const response = await fixture.submit(body);
            strict_1.default.equal(response.statusCode, 200, 'a committed operation remains success when display is withheld');
            strict_1.default.match(response.html, /COMPOSITION_COMMITTED_WITHHELD/);
            assertTaskRedacted(response);
            strict_1.default.equal(fixture.calls.length, 1);
            strict_1.default.equal(fixture.effects.length, 1);
        }
    });
});
(0, node_test_1.default)('P2 stale review cannot confirm replacement inputs', async () => {
    const fixture = await correctionTaskFixture();
    const first = await fixture.prepare('8', fixture.locations[0].recordId);
    const latest = await fixture.prepare('5', fixture.locations[1].recordId);
    await fixture.submit(fixture.confirmation(first.html));
    strict_1.default.equal(fixture.calls.length, 0, 'stale review form must not dispatch the latest session values');
    await fixture.submit(fixture.confirmation(latest.html));
    strict_1.default.equal(fixture.calls.length, 2);
    strict_1.default.deepEqual(asRecord(fixture.calls[0].input).patch['workshop.jobs:field.job_amount'], '5');
    strict_1.default.deepEqual(asRecord(fixture.calls[0].input).patch['workshop.jobs:field.job_notes'], fixture.locations[1].recordId);
});
(0, node_test_1.default)('P2 missing forged and unprepared confirmations never dispatch', async () => {
    const fixture = await correctionTaskFixture();
    for (const preparedId of ['', 'forged'])
        await fixture.submit({
            taskToken: fixture.taskToken,
            taskStage: 'confirm',
            preparedId,
        });
    strict_1.default.equal(fixture.calls.length, 0);
    const valid = await fixture.prepare('5', fixture.locations[1].recordId);
    for (const preparedId of ['', 'forged'])
        await fixture.submit({
            taskToken: fixture.taskToken,
            taskStage: 'confirm',
            preparedId,
        });
    strict_1.default.equal(fixture.calls.length, 0);
    await fixture.submit(fixture.confirmation(valid.html));
    await fixture.submit(fixture.confirmation(valid.html));
    strict_1.default.equal(fixture.calls.length, 2, 'completed confirmation cannot repost either step');
    strict_1.default.equal(fixture.effects.length, 2);
});
(0, node_test_1.default)('P2 deferred preparation cannot overwrite newer confirmed inputs and retry keeps exact keys', async () => {
    const fixture = await correctionTaskFixture();
    const validating = deferredSignal();
    const finishValidation = deferredSignal();
    let referenceReads = 0;
    fixture.beforeReferences(async () => {
        if (referenceReads++ === 0) {
            validating.resolve();
            await finishValidation.promise;
        }
    });
    const older = fixture.prepare('8', fixture.locations[0].recordId);
    await validating.promise;
    const latest = await fixture.prepare('5', fixture.locations[1].recordId);
    const executing = deferredSignal();
    const finishExecution = deferredSignal();
    fixture.onExecute(async () => {
        if (fixture.calls.length === 1) {
            executing.resolve();
            await finishExecution.promise;
            throw new Error('Controlled response loss after fixture effect');
        }
    });
    const confirmed = fixture.submit(fixture.confirmation(latest.html));
    await executing.promise;
    finishValidation.resolve();
    const superseded = await older;
    strict_1.default.match(superseded.html, /COMPOSITION_TASK_UNAVAILABLE/);
    const duplicate = await fixture.submit(fixture.confirmation(latest.html));
    strict_1.default.match(duplicate.html, /COMPOSITION_BUSY/);
    await fixture.prepare('9', fixture.locations[0].recordId);
    strict_1.default.equal(fixture.calls.length, 1);
    finishExecution.resolve();
    strict_1.default.match((await confirmed).html, /COMPOSITION_UNCERTAIN/);
    const retried = await fixture.submit({
        taskToken: fixture.taskToken,
        taskStage: 'retry',
        'workshop.jobs:input.quantity': '99',
    });
    strict_1.default.match(retried.html, /COMPOSITION_COMPLETE/);
    strict_1.default.equal(fixture.calls.length, 3);
    strict_1.default.deepEqual(fixture.calls[1].input, fixture.calls[0].input, 'generated instant, reviewed values and revision are unchanged');
    strict_1.default.equal(fixture.calls[1].idempotencyKey, fixture.calls[0].idempotencyKey);
    const patch = asRecord(fixture.calls[1].input).patch;
    strict_1.default.equal(patch['workshop.jobs:field.job_amount'], '5');
    strict_1.default.equal(patch['workshop.jobs:field.job_notes'], fixture.locations[1].recordId);
    strict_1.default.equal(fixture.effects.length, 2, 'same-key retry adds no second fixture effect');
});
(0, node_test_1.default)('P1 uncertain response redacts preview inputs after dependency revocation and permits same-key recovery', async () => {
    const fixture = await correctionTaskFixture();
    const prepared = await fixture.prepare('5', fixture.locations[1].recordId);
    fixture.onExecute(async () => {
        if (fixture.calls.length === 1) {
            fixture.denied.add('workshop.jobs:permission.location_read');
            throw new Error('Controlled response loss');
        }
    });
    const uncertain = await fixture.submit(fixture.confirmation(prepared.html));
    strict_1.default.match(uncertain.html, /COMPOSITION_UNCERTAIN/);
    assertTaskRedacted(uncertain);
    strict_1.default.equal(fixture.calls.length, 1);
    fixture.denied.clear();
    const recovered = await fixture.submit({
        taskToken: fixture.taskToken,
        taskStage: 'retry',
    });
    strict_1.default.equal(recovered.statusCode, 200);
    strict_1.default.match(recovered.html, /PROTECTED_ROOT_SENTINEL/);
    strict_1.default.match(recovered.html, /COMPOSITION_COMPLETE/);
    strict_1.default.deepEqual(fixture.calls[1].input, fixture.calls[0].input);
    strict_1.default.equal(fixture.calls[1].idempotencyKey, fixture.calls[0].idempotencyKey);
});
(0, node_test_1.default)('PURCHASING-PARITY: Expected receipts sums, counts and marks late orders in the statement, re-authorizing progress per request', async () => {
    const f = await orderEntryWitness();
    const ns = f.ns;
    const [scope, foreign] = f.scopes;
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const list = id('surface', 'expected_receipt_list');
    const view = (local) => id('list_view', `expected_receipt_list_${local}`);
    const column = (local) => id('list_column', `expected_receipt_list_${local}`);
    // Orders with lines and received quantities, stored as the providers do:
    // a line points at its order, a received row at its line.
    const order = (number, state, expected, lines, company = scope, archivedLine) => {
        const orderId = f.executor.seed('purchase_order', {
            [id('field', 'purchase_order_number')]: number,
            [id('field', 'purchase_order_supplier_party_id')]: f.party,
            [id('field', 'purchase_order_expected_date')]: expected,
            [id('field', 'purchase_order_currency')]: 'CAD',
            [id('derived_state_field', 'machine.purchase_order_lifecycle')]: id('state', `purchase_order_${state}`),
        }, company);
        for (const [ordered, received] of lines) {
            const lineId = f.executor.seed('purchase_order_line', {
                [id('field', 'purchase_order_line_ordered_quantity')]: String(ordered),
                [id('relation', 'purchase_order_line_order')]: orderId,
            }, company);
            if (received > 0)
                f.executor.seed('purchase_order_received', {
                    [id('field', 'purchase_order_received_received_quantity')]: String(received),
                    [id('relation', 'purchase_order_received_order_line')]: lineId,
                }, company);
        }
        if (archivedLine !== undefined) {
            const lineId = f.executor.seed('purchase_order_line', {
                [id('field', 'purchase_order_line_ordered_quantity')]: String(archivedLine),
                [id('relation', 'purchase_order_line_order')]: orderId,
            }, company);
            f.executor.rows.set(lineId, {
                ...f.executor.rows.get(lineId),
                archived: true,
            });
        }
        return orderId;
    };
    const late = order('PO-LATE', 'released', '2026-09-25T12:00:00.000Z', [
        [10, 4],
        [5, 0],
    ]);
    order('PO-FUTURE', 'released', '2026-10-09T00:00:00.000Z', [[6, 0]]);
    order('PO-DONE', 'released', '2026-09-20T00:00:00.000Z', [[3, 3]]);
    order('PO-DRAFT', 'draft', '2026-09-01T00:00:00.000Z', [[7, 0]]);
    order('PO-YESTERDAY', 'released', '2026-09-28T23:00:00.000Z', [[8, 0]], scope, 2);
    order('PO-UNDATED', 'released', null, [[2, 0]]);
    order('PO-FOREIGN', 'released', '2026-09-01T00:00:00.000Z', [[9, 0]], foreign);
    const parameter = `${ns}:parameter.expected_receipt_list_legal_entity_scope`;
    const url = (parameters = {}) => `/?${new URLSearchParams({ surface: list, [parameter]: scope, ...parameters }).toString()}`;
    const at = (instant) => ({
        ...f.gateways,
        clock: () => new Date(instant),
    });
    const counts = (html) => Object.fromEntries([
        ...html.matchAll(/data-view-id="([^"]+)"[^>]*>(?:<span>[^<]*<\/span>)<span class="list-view__count" data-view-count="(\d+)"/gu),
    ].map((match) => [match[1], Number(match[2])]));
    const cell = (html, recordId, local) => new RegExp(`data-record-id="${recordId}"[\\s\\S]*?data-column-id="${column(local)}">([\\s\\S]*?)</td>`, 'u').exec(html)?.[1];
    // Tabs are server counts of the open and before filters, under one clock.
    const today = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, url(), at('2026-09-29T15:00:00.000Z'));
    strict_1.default.equal(today.statusCode, 200);
    strict_1.default.deepEqual(counts(today.html), {
        [view('to_receive')]: 4,
        [view('late')]: 2,
        [view('all_released')]: 5,
    });
    strict_1.default.match(today.html, /data-list-total="4"/u);
    strict_1.default.match(today.html, /data-list-anchor="2026-09-29T00:00:00\.000Z"/u);
    // Order-level units across its active lines; an archived line adds nothing.
    strict_1.default.equal(cell(today.html, late, 'ordered'), '15');
    strict_1.default.equal(cell(today.html, late, 'received'), '4');
    strict_1.default.equal(cell(today.html, late, 'open'), '11');
    strict_1.default.match(cell(today.html, late, 'expected_date') ?? '', /Sep 25, 2026 <span class="status-pill" data-status-role="attention" data-overdue-days="4">4 days late<\/span>/u);
    strict_1.default.match(today.html, /data-overdue-days="1">1 day late/u);
    strict_1.default.equal([...today.html.matchAll(/data-overdue-days=/gu)].length, 2);
    strict_1.default.doesNotMatch(today.html, /PO-DONE|PO-DRAFT|PO-FOREIGN/u);
    // Progress columns are shown, never offered as a sort.
    strict_1.default.doesNotMatch(today.html, new RegExp(`data-sort-column="${column('open')}"`, 'u'));
    // The Late tab is the before-today set; another day moves it.
    const lateTab = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, url({ view: view('late') }), at('2026-09-29T15:00:00.000Z'));
    strict_1.default.match(lateTab.html, /data-list-total="2"/u);
    strict_1.default.match(lateTab.html, /PO-LATE/u);
    strict_1.default.match(lateTab.html, /PO-YESTERDAY/u);
    const earlier = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, url({ view: view('late') }), at('2026-09-26T10:00:00.000Z'));
    strict_1.default.match(earlier.html, /data-list-total="1"/u);
    strict_1.default.match(earlier.html, /data-overdue-days="1">1 day late/u);
    // Every progress read passed current policy for the companies listed --
    // the page's and the sidebar's queue counts' (To ship sums sales order
    // lines), each on every request (SPEED-1).
    const progressCalls = f.policy.calls.filter((call) => call.decisionInput.kind ===
        'registeredSemanticListProgressPolicyInput');
    strict_1.default.deepEqual([...new Set(progressCalls.map((call) => call.permissionId))].sort(), [
        id('permission', 'purchase_order_line_read'),
        id('permission', 'purchase_order_received_read'),
        id('permission', 'sales_order_line_read'),
        id('permission', 'sales_order_shipped_read'),
    ]);
    // Each for the List's company: the page's by its own scope parameter, a
    // queue's by its List's.
    strict_1.default.ok(progressCalls.every((call) => {
        const { arguments: values } = call.decisionInput;
        return call.permissionId.startsWith(id('permission', 'purchase_order_'))
            ? JSON.stringify(values[parameter]) === JSON.stringify([scope])
            : Object.values(values).some((value) => JSON.stringify(value) === JSON.stringify([scope]));
    }));
    // The export carries the figures as exact decimals, one statement per view.
    const exported = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, url({ export: 'csv' }), at('2026-09-29T15:00:00.000Z'));
    strict_1.default.equal(exported.statusCode, 200);
    const rows = exported
        .download.body.replace(/^\uFEFF/u, '')
        .trimEnd()
        .split('\r\n');
    strict_1.default.equal(rows[0], 'Number,Supplier,Expected,Ordered,Received,Open,Currency');
    strict_1.default.equal(rows.length - 1, 4);
    strict_1.default.ok(rows.some((row) => row.startsWith('PO-LATE,') && row.includes(',15,4,11,CAD')));
    // The agent reads the same List through its published preset.
    const presets = f.view.projections.agent.payload.listPresets;
    const preset = presets.find((value) => value.surfaceId === list);
    strict_1.default.ok(preset.progress);
    strict_1.default.deepEqual(preset.views.map((value) => [
        value.viewId,
        value.open === true,
        value.before !== undefined,
    ]), [
        [view('to_receive'), true, false],
        [view('late'), true, true],
        [view('all_released'), false, false],
    ]);
    // Two Lists read purchase orders: the Purchase orders List keeps standing
    // for them -- its navigation and the receipt form's order picker. It reads
    // its orders with their totals (ORDER-PARITY), under its own parameter.
    const orders = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, `/?${new URLSearchParams({ surface: id('surface', 'purchase_order_list'), [`${ns}:parameter.commercial_purchase_order_list_legal_entity_scope`]: scope }).toString()}`, at('2026-09-29T15:00:00.000Z'));
    strict_1.default.match(orders.html, /<strong class="topbar__context">Purchase orders<\/strong>/u);
    strict_1.default.match(today.html, /<strong class="topbar__context">Expected receipts<\/strong>/u);
    for (const [page, current] of [
        [today.html, 'expected_receipt_list'],
        [orders.html, 'purchase_order_list'],
    ]) {
        const marked = [
            ...page.matchAll(/<a href="\/\?surface=northstar\.app%3Asurface\.([a-z_]+)[^"]*" aria-current="page"(?: data-nav-id="[^"]+")?>/gu),
        ].map((match) => match[1]);
        strict_1.default.deepEqual(marked, [current]);
    }
    const receiptForm = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, `/?${new URLSearchParams({ surface: id('surface', 'goods_receipt_form'), [`${ns}:parameter.goods_receipt_get_legal_entity_scope`]: scope }).toString()}`, f.gateways);
    strict_1.default.doesNotMatch(receiptForm.html, /RELATION_ENUMERATION_UNAVAILABLE/u);
    strict_1.default.match(receiptForm.html, /PO-LATE/u);
    // Without received-quantity read the List is refused by the progress
    // query's name; the Purchase orders List reads it as supplementary figures
    // (ORDER-PARITY) and still serves without them.
    f.deniedReads.add(id('permission', 'purchase_order_received_read'));
    const denied = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, url(), at('2026-09-29T15:00:00.000Z'));
    strict_1.default.match(denied.html, /data-diagnostic-code="QUERY_PERMISSION_DENIED"/u);
    strict_1.default.doesNotMatch(denied.html, /PO-LATE/u);
    const refused = await f.gateways.queryGateway
        .invoke(f.view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: id('query', 'expected_receipt_list'),
        arguments: {
            includeArchived: false,
            [parameter]: scope,
            list: {
                cursor: null,
                matchMode: 'substring',
                pageSize: 10,
                relationLabels: [],
                schemaVersion: 'northstar.shared-list-query/v1',
                search: '',
                sort: [],
                progress: {
                    lines: {
                        fieldId: id('field', 'purchase_order_line_ordered_quantity'),
                        queryId: id('query', 'purchase_order_line_list'),
                        relationId: id('relation', 'purchase_order_line_order'),
                    },
                    done: {
                        fieldId: id('field', 'purchase_order_received_received_quantity'),
                        queryId: id('query', 'purchase_order_received_list'),
                        relationId: id('relation', 'purchase_order_received_order_line'),
                    },
                    outputs: {
                        done: id('list_output', 'expected_receipt_list_received'),
                        open: id('list_output', 'expected_receipt_list_open'),
                        ordered: id('list_output', 'expected_receipt_list_ordered'),
                    },
                },
            },
        },
    })
        .then(() => null, (error) => error);
    strict_1.default.ok(refused instanceof semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
    strict_1.default.equal(refused.queryId, id('query', 'purchase_order_received_list'));
    const stillServed = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, `/?${new URLSearchParams({ surface: id('surface', 'purchase_order_list'), [`${ns}:parameter.commercial_purchase_order_list_legal_entity_scope`]: scope }).toString()}`, f.gateways);
    strict_1.default.doesNotMatch(stillServed.html, /QUERY_PERMISSION_DENIED/u);
    strict_1.default.match(stillServed.html, /PO-LATE/u);
});
(0, node_test_1.default)('PURCHASING-PARITY: a line with nothing left to arrive offers no receipt; a withheld open quantity keeps it offered', async () => {
    const f = await orderEntryWitness(true);
    const ns = f.ns;
    const scope = f.scopes[0];
    const order = f.executor.seed('purchase_order', {
        [`${ns}:field.purchase_order_number`]: 'PO-NOTHING-OPEN',
        [`${ns}:field.purchase_order_supplier_party_id`]: f.party,
        [`${ns}:field.purchase_order_currency`]: 'CAD',
        [`${ns}:field.purchase_order_order_date`]: '2026-09-26T09:30:00Z',
        // Selected but unset, as the provider returns them.
        ...Object.fromEntries([
            'expected_date',
            'notes',
            'receiving_location_id',
            'payment_terms',
            'tax_code_id',
            'freight_amount',
            'freight_tax_code_id',
            'freight_tax_rate_percent',
            'other_fee_amount',
            'other_fee_tax_code_id',
            'other_fee_tax_rate_percent',
        ].map((name) => [`${ns}:field.purchase_order_${name}`, null])),
        [`${ns}:derived_state_field.machine.purchase_order_lifecycle`]: `${ns}:state.purchase_order_released`,
    }, scope);
    const line = f.executor.seed('purchase_order_line', {
        [`${ns}:field.purchase_order_line_line_number`]: '1',
        [`${ns}:field.purchase_order_line_item_id`]: f.item,
        [`${ns}:field.purchase_order_line_ordered_quantity`]: '2',
        [`${ns}:field.purchase_order_line_unit_price`]: '2.4',
        [`${ns}:field.purchase_order_line_discount_percent`]: null,
        [`${ns}:field.purchase_order_line_tax_code_id`]: null,
        [`${ns}:field.purchase_order_line_tax_rate_percent`]: null,
        [`${ns}:relation.purchase_order_line_order`]: order,
    }, scope);
    const lines = `${ns}:dataset.purchasing_lines`;
    const path = `/?${new URLSearchParams({
        surface: `${ns}:surface.purchase_order_detail`,
        record: order,
        [`${ns}:parameter.commercial_purchase_order_get_legal_entity_scope`]: scope,
        dataset: lines,
        selected: line,
        [`select:${lines}`]: line,
    })}`;
    // The commercial read model states the line's open quantity as given: a
    // canonical decimal, or nothing when the received read is withheld.
    const gatewaysStating = (open) => ({
        ...f.gateways,
        queryGateway: new semantic_query_gateway_js_1.SemanticQueryGateway(f.policy, f.executor, undefined, undefined, undefined, undefined, {
            'northstar.sales:capability.fulfillment': async ({ result }) => result,
            'northstar.sales:capability.commercial': async ({ definition, result, }) => ({
                ...result,
                records: result.records.map((record) => ({
                    ...record,
                    values: {
                        ...record.values,
                        ...Object.fromEntries(Object.entries(definition.readModel.resultFields).map(([key, fieldId]) => [
                            fieldId,
                            key === 'open_to_receive' ? open : null,
                        ])),
                    },
                })),
            }),
        }),
    });
    const receive = ['receive_known', 'receive_absent'].map((local) => `value="${ns}:action.${local}"`);
    for (const [open, offered] of [
        ['0', false],
        [null, true],
        ['3', true],
    ]) {
        const html = (await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, path, gatewaysStating(open))).html;
        // The line stays selected either way; only what it offers changes.
        strict_1.default.match(html, /aria-current="true">Selected<\/a>/u, String(open));
        for (const action of receive)
            strict_1.default.equal(html.includes(action), offered, `${action} open=${open}`);
    }
    // A stale page cannot start the receipt: submission re-checks the offer.
    const stale = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, path, { compositionAction: `${ns}:action.receive_known` }, gatewaysStating('0'));
    strict_1.default.match(stale.html, /COMPOSITION_TASK_UNAVAILABLE/u);
    strict_1.default.equal(f.executor.calls.length, 0);
});
(0, node_test_1.default)('ORDER-PARITY: order Lists sum their lines, link each row to its work, and serve without figures current policy withholds', async () => {
    const f = await orderEntryWitness();
    const ns = f.ns;
    const [scope, foreign] = f.scopes;
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    // The real commercial read model states each paged order's total from its
    // lines, read through the gateway as the List's own request is.
    const gateways = {
        ...f.gateways,
        clock: () => new Date('2026-09-29T15:00:00.000Z'),
        queryGateway: new semantic_query_gateway_js_1.SemanticQueryGateway(f.policy, f.executor, undefined, undefined, undefined, undefined, {
            'northstar.sales:capability.fulfillment': async ({ result }) => result,
            'northstar.sales:capability.commercial': commercial_read_model_js_1.commercialReadModel,
        }),
    };
    const counts = (html) => Object.fromEntries([
        ...html.matchAll(/data-view-id="([^"]+)"[^>]*>(?:<span>[^<]*<\/span>)(?:<span class="list-view__count" data-view-count="(\d+)")?/gu),
    ].map((match) => [
        match[1],
        match[2] === undefined ? null : Number(match[2]),
    ]));
    const row = (html, recordId) => new RegExp(`<tr data-compact-card="true" data-record-id="${recordId}">([\\s\\S]*?)</tr>`, 'u').exec(html)?.[1] ?? '';
    const cell = (html, recordId, column) => new RegExp(`data-column-id="${column}">([\\s\\S]*?)</td>`, 'u').exec(row(html, recordId))?.[1];
    const action = (html, recordId) => {
        const match = /<a class="secondary-action" href="([^"]+)" data-row-action="([^"]+)" aria-label="([^"]+)">([^<]+)<\/a>/u.exec(row(html, recordId));
        return match
            ? {
                href: match[1].replaceAll('&amp;', '&'),
                actionId: match[2],
                name: match[3],
                label: match[4],
            }
            : null;
    };
    const withheldMark = '<span class="muted">—</span>';
    // Sales: orders with lines and shipped quantities, stored as the providers
    // do -- a line points at its order, a shipped row at its line.
    const salesOrder = (number, state, lines, company = scope) => {
        const orderId = f.executor.seed('sales_order', {
            [id('field', 'sales_order_number')]: number,
            [id('field', 'sales_order_customer_party_id')]: f.party,
            [id('field', 'sales_order_order_date')]: '2026-09-20T12:00:00.000Z',
            [id('field', 'sales_order_currency')]: 'CAD',
            [id('derived_state_field', 'machine.sales_order_lifecycle')]: id('state', `sales_order_${state}`),
        }, company);
        for (const [ordered, shipped] of lines) {
            const lineId = f.executor.seed('sales_order_line', {
                [id('field', 'sales_order_line_ordered_quantity')]: String(ordered),
                [id('relation', 'sales_order_line_order')]: orderId,
            }, company);
            if (shipped > 0)
                f.executor.seed('sales_order_shipped', {
                    [id('field', 'sales_order_shipped_shipped_quantity')]: String(shipped),
                    [id('relation', 'sales_order_shipped_order_line')]: lineId,
                }, company);
        }
        return orderId;
    };
    const open = salesOrder('SO-OPEN', 'released', [
        [10, 4],
        [5, 0],
    ]);
    const shipped = salesOrder('SO-SHIPPED', 'released', [[3, 3]]);
    const draft = salesOrder('SO-DRAFT', 'draft', [[7, 0]]);
    salesOrder('SO-FOREIGN', 'released', [[9, 0]], foreign);
    const salesView = (local) => id('list_view', `sales_order_list_${local}`);
    const salesColumn = (local) => id('list_column', `sales_order_list_${local}`);
    const salesUrl = (parameters = {}) => `/?${new URLSearchParams({
        surface: id('surface', 'sales_order_list'),
        [id('parameter', 'sales_order_list_legal_entity_scope')]: scope,
        ...parameters,
    }).toString()}`;
    const sales = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, salesUrl(), gateways);
    strict_1.default.equal(sales.statusCode, 200);
    // Tabs are server counts; To ship is released with something open. These
    // lines name no stocked item, so what is open on the released order is
    // short (SUPPLY-WARNINGS) and nothing is reserved.
    strict_1.default.deepEqual(counts(sales.html), {
        [salesView('all')]: 3,
        [salesView('to_ship')]: 1,
        [salesView('blocked')]: 1,
        [salesView('reserved')]: 0,
        [salesView('draft')]: 1,
        [salesView('released')]: 2,
        [salesView('closed')]: 0,
        [salesView('cancelled')]: 0,
    });
    strict_1.default.equal(cell(sales.html, open, salesColumn('ordered')), '15');
    strict_1.default.equal(cell(sales.html, open, salesColumn('shipped')), '4');
    strict_1.default.equal(cell(sales.html, open, salesColumn('open')), '11');
    // Open reads 0 outside the released state, and once all has shipped.
    strict_1.default.equal(cell(sales.html, draft, salesColumn('open')), '0');
    strict_1.default.equal(cell(sales.html, shipped, salesColumn('open')), '0');
    strict_1.default.doesNotMatch(sales.html, /SO-FOREIGN/u);
    strict_1.default.match(sales.html, /<th scope="col">Actions<\/th>/u);
    // The row's one action: Fulfill while something is open on a released
    // order, at its fulfillment section; otherwise View, at the page itself.
    const fulfill = action(sales.html, open);
    strict_1.default.deepEqual([fulfill.label, fulfill.name, fulfill.actionId], [
        'Fulfill',
        'Fulfill SO-OPEN',
        id('list_row_action', 'sales_order_list_fulfill'),
    ]);
    const target = new URL(fulfill.href, 'http://fixture.local');
    strict_1.default.equal(target.searchParams.get('surface'), id('surface', 'sales_order_detail'));
    strict_1.default.equal(target.searchParams.get('record'), open);
    strict_1.default.equal(target.searchParams.get(id('parameter', 'commercial_order_get_legal_entity_scope')), scope);
    strict_1.default.equal(target.hash, `#${id('dataset', 'fulfillment_lines')}`);
    // UI-POLISH-1: a View that only repeats the row's title link is dropped;
    // the row's Actions cell is empty.
    for (const other of [shipped, draft]) {
        strict_1.default.equal(action(sales.html, other), null);
        strict_1.default.match(row(sales.html, other), /<td data-column-label="Actions" data-cell-role="actions"><\/td>/u);
    }
    // Progress re-enters current policy for the companies listed, every request
    // -- the page's and the sidebar's queue counts' (To receive sums purchase
    // order lines; SPEED-1).
    const progressCalls = f.policy.calls.filter((call) => call.decisionInput.kind ===
        'registeredSemanticListProgressPolicyInput');
    strict_1.default.deepEqual([...new Set(progressCalls.map((call) => call.permissionId))].sort(), [
        id('permission', 'purchase_order_line_read'),
        id('permission', 'purchase_order_received_read'),
        id('permission', 'sales_order_line_read'),
        id('permission', 'sales_order_shipped_read'),
    ]);
    // One page, seven independent tab counts and the two queues that sum
    // lines: To receive's count is reused by its matching tab (INTERACT-1).
    // Counter sales remain a worklist of their own (INTEGRATION, I-M8(a)).
    strict_1.default.equal(progressCalls.length, 2 * 8 + 2 * 2);
    const toShip = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, salesUrl({ view: salesView('to_ship') }), gateways);
    strict_1.default.match(toShip.html, /data-list-total="1"/u);
    strict_1.default.match(toShip.html, /SO-OPEN/u);
    strict_1.default.doesNotMatch(toShip.html, /SO-SHIPPED|SO-DRAFT/u);
    // Without shipped-quantity read the figures are supplementary: the List
    // serves its other views with "—", saying which figures it reads without;
    // To ship, which only they can judge, is refused by name and not counted.
    f.deniedReads.add(id('permission', 'sales_order_shipped_read'));
    const withheld = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, salesUrl(), gateways);
    strict_1.default.equal(withheld.statusCode, 200);
    strict_1.default.doesNotMatch(withheld.html, /data-diagnostic-code=/u);
    strict_1.default.deepEqual(counts(withheld.html), {
        [salesView('all')]: 3,
        [salesView('to_ship')]: null,
        [salesView('blocked')]: null,
        [salesView('reserved')]: null,
        [salesView('draft')]: 1,
        [salesView('released')]: 2,
        [salesView('closed')]: 0,
        [salesView('cancelled')]: 0,
    });
    // The supply extends the progress, so it is withheld with it.
    for (const local of ['ordered', 'shipped', 'open', 'short'])
        strict_1.default.equal(cell(withheld.html, open, salesColumn(local)), withheldMark);
    strict_1.default.match(withheld.html, new RegExp(`data-list-progress-withheld="${id('query', 'sales_order_shipped_list')}">Ordered, Shipped, Open and Short are withheld by current policy; To ship, Blocked by supply and Reserved need them and are unavailable.<`, 'u'));
    // Nothing open can be stated, so no row promises the work.
    strict_1.default.equal(action(withheld.html, open), null); // UI-POLISH-1: no repeated View
    const refusedView = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, salesUrl({ view: salesView('to_ship') }), gateways);
    strict_1.default.match(refusedView.html, /data-diagnostic-code="QUERY_PERMISSION_DENIED"/u);
    strict_1.default.doesNotMatch(refusedView.html, /SO-OPEN/u);
    strict_1.default.equal(counts(refusedView.html)[salesView('all')], 3);
    strict_1.default.match(refusedView.html, /aria-current="page"><span>To ship<\/span>/u);
    // The export follows the page: the figures' columns are empty; an open
    // view refuses rather than writing every row.
    const exported = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, salesUrl({ export: 'csv' }), gateways);
    strict_1.default.equal(exported.statusCode, 200);
    const csv = exported
        .download.body.replace(/^\uFEFF/u, '')
        .trimEnd()
        .split('\r\n');
    strict_1.default.equal(csv[0], 'Number,Customer,Salesperson,Order date,Requested,Status,Ordered,Shipped,Open,Short,Currency');
    strict_1.default.ok(csv.some((line) => /^SO-OPEN,.*,,,,,CAD$/u.test(line)));
    const refusedExport = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, salesUrl({ view: salesView('to_ship'), export: 'csv' }), gateways);
    strict_1.default.equal(refusedExport.statusCode, 422);
    strict_1.default.match(refusedExport.html, /QUERY_PERMISSION_DENIED/u);
    // The gateway itself still refuses a request carrying the progress, by
    // the progress query's name: the fallback is the runtime's, per request.
    const refused = await gateways.queryGateway
        .invoke(f.view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: id('query', 'sales_order_list'),
        arguments: {
            includeArchived: false,
            [id('parameter', 'sales_order_list_legal_entity_scope')]: scope,
            list: {
                cursor: null,
                matchMode: 'substring',
                pageSize: 10,
                relationLabels: [],
                schemaVersion: 'northstar.shared-list-query/v1',
                search: '',
                sort: [],
                progress: {
                    lines: {
                        fieldId: id('field', 'sales_order_line_ordered_quantity'),
                        queryId: id('query', 'commercial_lines'),
                        relationId: id('relation', 'sales_order_line_order'),
                    },
                    done: {
                        fieldId: id('field', 'sales_order_shipped_shipped_quantity'),
                        queryId: id('query', 'sales_order_shipped_list'),
                        relationId: id('relation', 'sales_order_shipped_order_line'),
                    },
                    outputs: {
                        done: id('list_output', 'sales_order_list_shipped'),
                        open: id('list_output', 'sales_order_list_open'),
                        ordered: id('list_output', 'sales_order_list_ordered'),
                    },
                },
            },
        },
    })
        .then(() => null, (error) => error);
    strict_1.default.ok(refused instanceof semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
    strict_1.default.equal(refused.queryId, id('query', 'sales_order_shipped_list'));
    f.deniedReads.clear();
    // Purchasing: the List reads its commercial clone, so each order states its
    // total from its own lines, beside its received and open units.
    const purchase = (number, state, expected, lines) => {
        const orderId = f.executor.seed('purchase_order', {
            [id('field', 'purchase_order_number')]: number,
            [id('field', 'purchase_order_supplier_party_id')]: f.party,
            [id('field', 'purchase_order_order_date')]: '2026-09-01T12:00:00.000Z',
            [id('field', 'purchase_order_expected_date')]: expected,
            [id('field', 'purchase_order_currency')]: 'CAD',
            [id('derived_state_field', 'machine.purchase_order_lifecycle')]: id('state', `purchase_order_${state}`),
        }, scope);
        for (const [index, [ordered, received, price]] of lines.entries()) {
            const lineId = f.executor.seed('purchase_order_line', {
                [id('field', 'purchase_order_line_line_number')]: String(index + 1),
                [id('field', 'purchase_order_line_ordered_quantity')]: String(ordered),
                [id('field', 'purchase_order_line_unit_price')]: price,
                [id('relation', 'purchase_order_line_order')]: orderId,
            }, scope);
            if (received > 0)
                f.executor.seed('purchase_order_received', {
                    [id('field', 'purchase_order_received_received_quantity')]: String(received),
                    [id('relation', 'purchase_order_received_order_line')]: lineId,
                }, scope);
        }
        return orderId;
    };
    const late = purchase('PO-LATE', 'released', '2026-09-25T12:00:00.000Z', [
        [10, 4, '2.5'],
        [5, 0, '1.2'],
    ]);
    const received = purchase('PO-RECEIVED', 'released', null, [[3, 3, '4']]);
    const unpriced = purchase('PO-UNPRICED', 'draft', null, [[2, 0, null]]);
    const purchaseView = (local) => id('list_view', `purchase_order_list_${local}`);
    const purchaseColumn = (local) => id('list_column', `purchase_order_list_${local}`);
    // The clone renames the company parameter; the List reads by its own.
    const purchaseUrl = (parameters = {}) => `/?${new URLSearchParams({
        surface: id('surface', 'purchase_order_list'),
        [id('parameter', 'commercial_purchase_order_list_legal_entity_scope')]: scope,
        ...parameters,
    }).toString()}`;
    const orders = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, purchaseUrl(), gateways);
    strict_1.default.equal(orders.statusCode, 200);
    strict_1.default.deepEqual(counts(orders.html), {
        [purchaseView('all')]: 3,
        [purchaseView('to_receive')]: 1,
        [purchaseView('late')]: 1,
        [purchaseView('draft')]: 1,
        [purchaseView('released')]: 2,
        [purchaseView('closed')]: 0,
        [purchaseView('cancelled')]: 0,
    });
    strict_1.default.equal(cell(orders.html, late, purchaseColumn('ordered')), '15');
    strict_1.default.equal(cell(orders.html, late, purchaseColumn('received')), '4');
    strict_1.default.equal(cell(orders.html, late, purchaseColumn('open')), '11');
    // 10 × 2.50 + 5 × 1.20, untaxed: the figure the order page states.
    strict_1.default.equal(cell(orders.html, late, purchaseColumn('total')), '31.00');
    strict_1.default.equal(cell(orders.html, received, purchaseColumn('total')), '12.00');
    // An unpriced line states no total, never a guessed one.
    strict_1.default.equal(cell(orders.html, unpriced, purchaseColumn('total')), withheldMark);
    // The Total is shown, never offered as a sort; the Expected date of the
    // row the Late tab counts reads how late it is.
    strict_1.default.doesNotMatch(orders.html, new RegExp(`data-sort-column="${purchaseColumn('total')}"`, 'u'));
    strict_1.default.match(cell(orders.html, late, purchaseColumn('expected_date')) ?? '', /data-overdue-days="4">4 days late/u);
    const receive = action(orders.html, late);
    strict_1.default.deepEqual([receive.label, receive.name], ['Receive', 'Receive PO-LATE']);
    const receiving = new URL(receive.href, 'http://fixture.local');
    strict_1.default.equal(receiving.searchParams.get('surface'), id('surface', 'purchase_order_detail'));
    strict_1.default.equal(receiving.searchParams.get(id('parameter', 'commercial_purchase_order_get_legal_entity_scope')), scope);
    strict_1.default.equal(receiving.hash, `#${id('dataset', 'purchasing_lines')}`);
    strict_1.default.equal(action(orders.html, received), null); // UI-POLISH-1: no repeated View
    strict_1.default.equal(action(orders.html, unpriced), null); // UI-POLISH-1: no repeated View
    // The page read its query and each paged order's lines, nothing else.
    const binding = (0, surface_contract_js_1.readCompiledSurfaceDataBinding)(f.view, f.surfaces.find((value) => value.surfaceId === id('surface', 'purchase_order_list')));
    strict_1.default.equal(binding.query.queryId, id('query', 'commercial_purchase_order_list'));
    // Without line read neither the figures nor the totals can be stated: the
    // List still serves every view that is not open, with "—" for both.
    f.deniedReads.add(id('permission', 'purchase_order_line_read'));
    const linesWithheld = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, purchaseUrl(), gateways);
    strict_1.default.equal(linesWithheld.statusCode, 200);
    strict_1.default.doesNotMatch(linesWithheld.html, /data-diagnostic-code=/u);
    for (const local of ['ordered', 'received', 'open', 'total'])
        strict_1.default.equal(cell(linesWithheld.html, late, purchaseColumn(local)), withheldMark, local);
    strict_1.default.match(linesWithheld.html, new RegExp(`data-list-progress-withheld="${id('query', 'purchase_order_line_list')}">Ordered, Received and Open are withheld by current policy; To receive and Late need them and are unavailable.<`, 'u'));
    strict_1.default.doesNotMatch(linesWithheld.html, /data-overdue-days=/u);
    strict_1.default.equal(action(linesWithheld.html, late), null); // UI-POLISH-1: no repeated View
    const lateRefused = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, purchaseUrl({ view: purchaseView('late') }), gateways);
    strict_1.default.match(lateRefused.html, /data-diagnostic-code="QUERY_PERMISSION_DENIED"/u);
    strict_1.default.deepEqual(counts(lateRefused.html), {
        [purchaseView('all')]: 3,
        [purchaseView('to_receive')]: null,
        [purchaseView('late')]: null,
        [purchaseView('draft')]: 1,
        [purchaseView('released')]: 2,
        [purchaseView('closed')]: 0,
        [purchaseView('cancelled')]: 0,
    });
    // A single order's read keeps refusing: its page is its lines.
    await strict_1.default.rejects(gateways.queryGateway.invoke(f.view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: id('query', 'commercial_purchase_order_get'),
        arguments: {
            recordId: late,
            includeArchived: false,
            [id('parameter', 'commercial_purchase_order_get_legal_entity_scope')]: scope,
        },
    }), semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
    // Expected receipts keeps its refusal: its progress is its purpose.
    f.deniedReads.clear();
    f.deniedReads.add(id('permission', 'purchase_order_received_read'));
    const expected = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, `/?${new URLSearchParams({
        surface: id('surface', 'expected_receipt_list'),
        [id('parameter', 'expected_receipt_list_legal_entity_scope')]: scope,
    }).toString()}`, gateways);
    strict_1.default.match(expected.html, /data-diagnostic-code="QUERY_PERMISSION_DENIED"/u);
    strict_1.default.doesNotMatch(expected.html, /data-view-id=/u);
    // With received read withheld the totals still stand: they read lines.
    const receivedWithheld = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, purchaseUrl(), gateways);
    strict_1.default.equal(cell(receivedWithheld.html, late, purchaseColumn('total')), '31.00');
    strict_1.default.equal(cell(receivedWithheld.html, late, purchaseColumn('received')), withheldMark);
});
(0, node_test_1.default)('SUPPLY-WARNINGS: the Sales orders List counts Blocked by supply and Reserved in the statement, marks what each order is short and links reserved work to its shipments, without the supply current policy withholds', async () => {
    const f = await orderEntryWitness();
    const ns = f.ns;
    const [scope, foreign] = f.scopes;
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const field = (local) => id('field', local);
    const relation = (local) => id('relation', local);
    const salesView = (local) => id('list_view', `sales_order_list_${local}`);
    const salesColumn = (local) => id('list_column', `sales_order_list_${local}`);
    const salesUrl = (parameters = {}) => `/?${new URLSearchParams({
        surface: id('surface', 'sales_order_list'),
        [id('parameter', 'sales_order_list_legal_entity_scope')]: scope,
        ...parameters,
    }).toString()}`;
    const counts = (html) => Object.fromEntries([
        ...html.matchAll(/data-view-id="([^"]+)"[^>]*>(?:<span>[^<]*<\/span>)(?:<span class="list-view__count" data-view-count="(\d+)")?/gu),
    ].map((match) => [
        match[1],
        match[2] === undefined ? null : Number(match[2]),
    ]));
    const row = (html, recordId) => new RegExp(`<tr data-compact-card="true" data-record-id="${recordId}">([\\s\\S]*?)</tr>`, 'u').exec(html)?.[1] ?? '';
    const cell = (html, recordId, local) => new RegExp(`data-column-id="${salesColumn(local)}">([\\s\\S]*?)</td>`, 'u').exec(row(html, recordId))?.[1];
    const action = (html, recordId) => {
        const match = /<a class="secondary-action" href="([^"]+)" data-row-action="([^"]+)" aria-label="([^"]+)">([^<]+)<\/a>/u.exec(row(html, recordId));
        return match
            ? {
                href: match[1].replaceAll('&amp;', '&'),
                actionId: match[2],
                name: match[3],
                label: match[4],
            }
            : null;
    };
    const rows = (html) => [
        ...html.matchAll(/<tr data-compact-card="true" data-record-id="([^"]+)">/gu),
    ]
        .map((match) => match[1])
        .sort();
    const withheldMark = '<span class="muted">—</span>';
    // It stands before the figure, so the column's figures end on one line.
    const shortMark = '<span class="status-pill" data-status-role="blocked" data-short-mark="true"><span aria-hidden="true">!</span><span class="sr-only">Short of stock</span></span> ';
    // Stock as the providers keep it: posted balances by item and location,
    // reservations with what their balances still hold. Free stock of the valve
    // now is the 10 at the warehouse less the 3 + 2 reservations hold there:
    // 5. The 4 in quarantine is on hand but not usable, and what a reservation
    // holds there reduces nothing usable; another company's 100 is its own.
    const location = (code, status) => f.executor.seed('location', {
        [field('location_code')]: code,
        [field('location_name')]: code,
        [field('location_type')]: id('option', 'location_type_warehouse'),
        [field('location_status')]: id('option', `location_status_${status}`),
        [field('location_status_reason')]: null,
        [field('location_status_changed_at')]: null,
    });
    const warehouse = location('WH-1', 'usable');
    const hold = location('QA-HOLD', 'quarantine');
    const valve = f.executor.seed('item', {
        [field('item_name')]: 'Valve',
        [field('item_sku')]: 'VALVE-10',
        [field('item_base_unit')]: 'EA',
    });
    const bolt = f.executor.seed('item', {
        [field('item_name')]: 'Bolt',
        [field('item_sku')]: 'BOLT-20',
        [field('item_base_unit')]: 'EA',
    });
    const balance = (itemId, locationId, quantity, company = scope) => f.executor.seed('posted_stock_balance', {
        [field('posted_stock_balance_item_id')]: itemId,
        [field('posted_stock_balance_location_id')]: locationId,
        [field('posted_stock_balance_posted_quantity')]: quantity,
        [field('posted_stock_balance_unit_id')]: 'EA',
    }, company);
    balance(valve, warehouse, '10');
    balance(valve, hold, '4');
    balance(valve, warehouse, '100', foreign);
    balance(bolt, warehouse, '3');
    const reserve = (itemId, locationId, remaining, lineId) => {
        const reservationId = f.executor.seed('reservation', {
            [field('reservation_number')]: `RSV-${(0, node_crypto_1.randomUUID)()}`,
            [field('reservation_state')]: id('option', 'reservation_state_active'),
            [field('reservation_item_id')]: itemId,
            [field('reservation_location_id')]: locationId,
            [field('reservation_quantity')]: remaining,
            [field('reservation_unit_id')]: 'EA',
            [field('reservation_reason')]: null,
            ...(lineId ? { [relation('reservation_order_line')]: lineId } : {}),
        }, scope);
        f.executor.seed('reservation_balance', {
            [field('reservation_balance_remaining_quantity')]: remaining,
            [field('reservation_balance_unit_id')]: 'EA',
            [relation('reservation_balance_reservation')]: reservationId,
        }, scope);
    };
    // Orders: each line points at its order, a shipped row at its line.
    const sale = (number, state, lines, company = scope) => {
        const orderId = f.executor.seed('sales_order', {
            [field('sales_order_number')]: number,
            [field('sales_order_customer_party_id')]: f.party,
            [field('sales_order_order_date')]: '2026-10-01T12:00:00.000Z',
            [field('sales_order_currency')]: 'CAD',
            [id('derived_state_field', 'machine.sales_order_lifecycle')]: id('state', `sales_order_${state}`),
        }, company);
        const lineIds = lines.map(([itemId, ordered], index) => f.executor.seed('sales_order_line', {
            [field('sales_order_line_item_id')]: itemId,
            [field('sales_order_line_line_number')]: String(index + 1),
            [field('sales_order_line_ordered_quantity')]: ordered,
            [relation('sales_order_line_order')]: orderId,
        }, company));
        return { orderId, lineIds };
    };
    // Two valve lines share the 5 free: 9 ordered with 3 of its own reserved
    // and 5 more leave 11 uncovered, so the order is 6 short.
    const short = sale('SO-SHORT', 'released', [
        [valve, '9'],
        [valve, '5'],
    ]);
    reserve(valve, warehouse, '3', short.lineIds[0]);
    // Stock reserved for another order: covered, so nothing short.
    const elsewhere = sale('SO-ELSEWHERE', 'released', [[valve, '2']]);
    reserve(valve, warehouse, '2', elsewhere.lineIds[0]);
    // Held in quarantine: shown as reserved there, never reducing usable stock.
    reserve(valve, hold, '1', null);
    // Enough bolts free: open, nothing reserved, nothing short.
    const bolts = sale('SO-BOLTS', 'released', [[bolt, '3']]);
    // A draft asking for more bolts than are free is short, as its page says,
    // but not blocked: only a confirmed order waits for supply.
    const draft = sale('SO-DRAFT', 'draft', [[bolt, '5']]);
    // Nothing is short once an order is closed.
    const closed = sale('SO-CLOSED', 'closed', [[valve, '7']]);
    sale('SO-FOREIGN', 'released', [[valve, '50']], foreign);
    const supplyCalls = () => f.policy.calls.filter((call) => call.decisionInput.kind ===
        'registeredSemanticListSupplyPolicyInput');
    const before = supplyCalls().length;
    const sales = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, salesUrl(), f.gateways);
    strict_1.default.equal(sales.statusCode, 200);
    strict_1.default.doesNotMatch(sales.html, /SO-FOREIGN|data-list-supply-withheld/u);
    // Every tab is a server count of exactly its set.
    strict_1.default.deepEqual(counts(sales.html), {
        [salesView('all')]: 5,
        [salesView('to_ship')]: 3,
        [salesView('blocked')]: 1,
        [salesView('reserved')]: 2,
        [salesView('draft')]: 1,
        [salesView('released')]: 3,
        [salesView('closed')]: 1,
        [salesView('cancelled')]: 0,
    });
    // Short is the order's, marked where anything is short.
    strict_1.default.equal(cell(sales.html, short.orderId, 'short'), `${shortMark}6`);
    strict_1.default.equal(cell(sales.html, draft.orderId, 'short'), `${shortMark}2`);
    for (const order of [elsewhere, bolts, closed])
        strict_1.default.equal(cell(sales.html, order.orderId, 'short'), '0');
    strict_1.default.equal(cell(sales.html, short.orderId, 'open'), '14');
    // Reserved stock still to ship leads the row's actions: a link to the
    // order's fulfillment section, where its own ship Task is.
    const post = action(sales.html, short.orderId);
    strict_1.default.deepEqual([post.label, post.name, post.actionId], [
        'Post shipment',
        'Post shipment SO-SHORT',
        id('list_row_action', 'sales_order_list_post_shipment'),
    ]);
    const target = new URL(post.href, 'http://fixture.local');
    strict_1.default.equal(target.searchParams.get('surface'), id('surface', 'sales_order_detail'));
    strict_1.default.equal(target.searchParams.get('record'), short.orderId);
    strict_1.default.equal(target.hash, `#${id('dataset', 'fulfillment_lines')}`);
    strict_1.default.equal(action(sales.html, elsewhere.orderId)?.label, 'Post shipment');
    strict_1.default.equal(action(sales.html, bolts.orderId)?.label, 'Fulfill');
    for (const order of [draft, closed])
        strict_1.default.equal(action(sales.html, order.orderId), null); // UI-POLISH-1: no repeated View
    // The supply re-enters current policy for the List's company on every
    // request -- the page, each of the eight tab counts and the To ship queue
    // count (SPEED-1) -- query by query.
    const calls = supplyCalls().slice(before);
    strict_1.default.deepEqual([...new Set(calls.map((call) => call.permissionId))].sort(), [
        id('permission', 'location_read'),
        id('permission', 'posted_stock_balance_read'),
        id('permission', 'reservation_balance_read'),
        id('permission', 'reservation_read'),
    ]);
    // To ship's already-read queue count also answers its unfiltered tab.
    strict_1.default.equal(calls.length, 5 * 9);
    const scopeParameter = id('parameter', 'sales_order_list_legal_entity_scope');
    for (const call of calls) {
        const input = call.decisionInput;
        strict_1.default.deepEqual(input.arguments[scopeParameter], input.queryId === id('query', 'location_list') ? undefined : [scope], input.queryId);
    }
    // Each supply tab lists, counts and exports exactly its set.
    const blocked = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, salesUrl({ view: salesView('blocked') }), f.gateways);
    strict_1.default.match(blocked.html, /data-list-total="1"/u);
    strict_1.default.deepEqual(rows(blocked.html), [short.orderId]);
    const reserved = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, salesUrl({ view: salesView('reserved') }), f.gateways);
    strict_1.default.match(reserved.html, /data-list-total="2"/u);
    strict_1.default.deepEqual(rows(reserved.html), [short.orderId, elsewhere.orderId].sort());
    const exported = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, salesUrl({ view: salesView('blocked'), export: 'csv' }), f.gateways);
    strict_1.default.equal(exported.statusCode, 200);
    const csv = exported
        .download.body.replace(/^\uFEFF/u, '')
        .trimEnd()
        .split('\r\n');
    strict_1.default.equal(csv[0], 'Number,Customer,Salesperson,Order date,Requested,Status,Ordered,Shipped,Open,Short,Currency');
    strict_1.default.equal(csv.length, 2);
    strict_1.default.match(csv[1], /^SO-SHORT,.*,14,0,14,6,CAD$/u);
    // The agent path: the preset carries the supply as the argument it is.
    const preset = f.view.projections.agent.payload.listPresets.find((value) => value.surfaceId === id('surface', 'sales_order_list'));
    strict_1.default.deepEqual(preset.progress?.supply?.outputs, {
        covered: id('list_output', 'sales_order_list_covered'),
        short: id('list_output', 'sales_order_list_short'),
    });
    strict_1.default.deepEqual(preset.views.flatMap((value) => value.supply ? [[value.viewId, value.supply]] : []), [
        [salesView('blocked'), 'short'],
        [salesView('reserved'), 'covered'],
    ]);
    // Without stock read the supply is supplementary: the List serves with its
    // progress and "—" for Short, says what it reads without, and the two
    // supply tabs are refused by name and uncounted. Nothing reserved can be
    // stated, so no row promises a shipment.
    for (const [permission, queryId] of [
        ['posted_stock_balance_read', 'workspace_stock'],
        ['location_read', 'location_list'],
        ['reservation_balance_read', 'reservation_balance_list'],
    ]) {
        f.deniedReads.add(id('permission', permission));
        const withheld = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, salesUrl(), f.gateways);
        strict_1.default.equal(withheld.statusCode, 200, permission);
        strict_1.default.doesNotMatch(withheld.html, /data-diagnostic-code=/u);
        strict_1.default.deepEqual(counts(withheld.html), {
            [salesView('all')]: 5,
            [salesView('to_ship')]: 3,
            [salesView('blocked')]: null,
            [salesView('reserved')]: null,
            [salesView('draft')]: 1,
            [salesView('released')]: 3,
            [salesView('closed')]: 1,
            [salesView('cancelled')]: 0,
        });
        strict_1.default.equal(cell(withheld.html, short.orderId, 'short'), withheldMark);
        strict_1.default.equal(cell(withheld.html, short.orderId, 'open'), '14');
        strict_1.default.match(withheld.html, new RegExp(`data-list-supply-withheld="${id('query', queryId)}">Short is withheld by current policy; Blocked by supply and Reserved need it and are unavailable.<`, 'u'));
        strict_1.default.equal(action(withheld.html, short.orderId)?.label, 'Fulfill');
        const refused = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, salesUrl({ view: salesView('blocked') }), f.gateways);
        strict_1.default.match(refused.html, /data-diagnostic-code="QUERY_PERMISSION_DENIED"/u);
        strict_1.default.match(refused.html, /data-list-supply-withheld=/u);
        strict_1.default.equal(rows(refused.html).length, 0);
        strict_1.default.equal(counts(refused.html)[salesView('all')], 5);
        // The export follows the page: Short is empty, a supply tab refuses.
        const file = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, salesUrl({ export: 'csv' }), f.gateways);
        strict_1.default.equal(file.statusCode, 200);
        strict_1.default.ok(file
            .download.body.split('\r\n')
            .some((line) => /^SO-SHORT,.*,14,0,14,,CAD$/u.test(line)));
        const refusedFile = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, salesUrl({ view: salesView('reserved'), export: 'csv' }), f.gateways);
        strict_1.default.equal(refusedFile.statusCode, 422);
        f.deniedReads.clear();
    }
    // The gateway itself still refuses a request carrying the supply, by the
    // supply query's name: the fallback is the web runtime's, per request.
    f.deniedReads.add(id('permission', 'posted_stock_balance_read'));
    const list = (0, surface_contract_js_1.readCompiledSurfaceManifest)(f.view).surfaces.find((value) => value.surfaceId === id('surface', 'sales_order_list')).list;
    const denied = await f.gateways.queryGateway
        .invoke(f.view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: id('query', 'sales_order_list'),
        arguments: (0, list_declaration_js_1.declaredListArguments)(list, (0, list_declaration_js_1.readDeclaredListState)(list, new URL('http://list.local/')), {
            mode: 'page',
            now: new Date('2026-10-05T12:00:00.000Z'),
            queryId: id('query', 'sales_order_list'),
            scopeArguments: { [scopeParameter]: scope },
        }),
    })
        .then(() => null, (error) => error);
    strict_1.default.ok(denied instanceof semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
    strict_1.default.equal(denied.queryId, id('query', 'workspace_stock'));
    f.deniedReads.clear();
});
(0, node_test_1.default)('ORDER-PARITY: a picker over purchase orders enumerates their plain list query, never the read-model clone the List reads', async () => {
    const f = await orderEntryWitness();
    const ns = f.ns;
    const scope = f.scopes[0];
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    f.executor.seed('purchase_order', {
        [id('field', 'purchase_order_number')]: 'PO-PICKED',
        [id('field', 'purchase_order_supplier_party_id')]: f.party,
        [id('field', 'purchase_order_currency')]: 'CAD',
        [id('derived_state_field', 'machine.purchase_order_lifecycle')]: id('state', 'purchase_order_released'),
    }, scope);
    // Every query the commercial read model is run for, as the gateway runs it.
    const computed = [];
    const gateways = {
        ...f.gateways,
        queryGateway: new semantic_query_gateway_js_1.SemanticQueryGateway(f.policy, f.executor, undefined, undefined, undefined, undefined, {
            'northstar.sales:capability.fulfillment': async ({ result }) => result,
            'northstar.sales:capability.commercial': async ({ definition, result, }) => {
                computed.push(definition.queryId);
                return result;
            },
        }),
    };
    const clone = id('query', 'commercial_purchase_order_list');
    const plain = id('query', 'purchase_order_list');
    const reads = (queryId) => f.executor.listReads.get(queryId) ?? 0;
    const before = { clone: reads(clone), plain: reads(plain) };
    // The receipt form's order picker: its options are the orders' labels.
    const form = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, `/?${new URLSearchParams({ surface: id('surface', 'goods_receipt_form'), [id('parameter', 'goods_receipt_get_legal_entity_scope')]: scope }).toString()}`, gateways);
    strict_1.default.doesNotMatch(form.html, /RELATION_ENUMERATION_UNAVAILABLE/u);
    strict_1.default.match(form.html, /PO-PICKED/u);
    // Through the plain query, never the clone and never its read model.
    strict_1.default.equal(reads(clone), before.clone);
    strict_1.default.ok(reads(plain) > before.plain);
    // A copy: an assertion on `computed` itself would narrow it to never[].
    strict_1.default.deepEqual([...computed], []);
    // Which List stands for purchase orders is unchanged: Purchase orders, whose
    // query is the clone; the picker chooses the query, not the List. Its entry
    // authorization query is preferred over an equivalent plain clone (the
    // Expected receipts worklist's), and a List without a read model keeps its
    // own query.
    const surface = (local) => f.surfaces.find((value) => value.surfaceId === id('surface', local));
    const listQuery = (local) => {
        const bound = (0, surface_contract_js_1.readCompiledSurfaceDataBinding)(f.view, surface(local)).query;
        strict_1.default.notEqual(bound.queryType, 'aggregate');
        return bound;
    };
    strict_1.default.equal(listQuery('purchase_order_list').queryId, clone);
    strict_1.default.equal((0, surface_contract_js_1.pickerEnumerationQuery)(f.view, surface('purchase_order_list'), listQuery('purchase_order_list')).queryId, plain);
    for (const local of ['expected_receipt_list', 'sales_order_list'])
        strict_1.default.equal((0, surface_contract_js_1.pickerEnumerationQuery)(f.view, surface(local), listQuery(local)).queryId, id('query', local));
    // The List itself still reads its orders with their totals.
    await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, `/?${new URLSearchParams({ surface: id('surface', 'purchase_order_list'), [id('parameter', 'commercial_purchase_order_list_legal_entity_scope')]: scope }).toString()}`, gateways);
    strict_1.default.ok(reads(clone) > before.clone);
    strict_1.default.ok(computed.includes(clone));
});
// ORDER-PARITY increment B: record pages that show their exceptions and their
// progress, link to the records they name, and work through several rows.
const regexpText = (value) => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
/** A submitted value of a named control, as the page renders it. */
function controlValue(html, name) {
    return new RegExp(`name="${regexpText(name)}" value="([^"]*)"`, 'u').exec(html)?.[1];
}
/** Every row a multi-row Task shows, in order. */
function taskRowIds(html) {
    return [...html.matchAll(/data-task-row="([^"]+)"/gu)].map((match) => match[1]);
}
/** A released purchase order and its lines, stored as the providers do. */
function seedPurchaseOrder(f, lines, state = 'released') {
    const ns = f.ns;
    const scope = f.scopes[0];
    const order = f.executor.seed('purchase_order', {
        [`${ns}:field.purchase_order_number`]: 'PO-000042',
        [`${ns}:field.purchase_order_supplier_party_id`]: f.party,
        [`${ns}:field.purchase_order_currency`]: 'CAD',
        [`${ns}:field.purchase_order_order_date`]: '2026-09-26T09:30:00Z',
        ...Object.fromEntries([
            'expected_date',
            'notes',
            'receiving_location_id',
            'payment_terms',
            'tax_code_id',
            'freight_amount',
            'freight_tax_code_id',
            'freight_tax_rate_percent',
            'other_fee_amount',
            'other_fee_tax_code_id',
            'other_fee_tax_rate_percent',
        ].map((name) => [`${ns}:field.purchase_order_${name}`, null])),
        [`${ns}:derived_state_field.machine.purchase_order_lifecycle`]: `${ns}:state.purchase_order_${state}`,
    }, scope);
    const lineIds = lines.map((ordered, index) => f.executor.seed('purchase_order_line', {
        [`${ns}:field.purchase_order_line_line_number`]: String(index + 1),
        [`${ns}:field.purchase_order_line_item_id`]: f.item,
        [`${ns}:field.purchase_order_line_ordered_quantity`]: ordered,
        [`${ns}:field.purchase_order_line_unit_price`]: '2.4',
        [`${ns}:field.purchase_order_line_discount_percent`]: null,
        [`${ns}:field.purchase_order_line_tax_code_id`]: null,
        [`${ns}:field.purchase_order_line_tax_rate_percent`]: null,
        [`${ns}:relation.purchase_order_line_order`]: order,
    }, scope));
    return { order, lines: lineIds };
}
/** A gateway whose read models state the figures a test gives them. */
function statingGateways(f, stated, executor = f.executor) {
    const stating = (state) => async ({ definition, result, }) => ({
        ...result,
        records: result.records.map((record) => ({
            ...record,
            values: {
                ...record.values,
                ...Object.fromEntries(Object.entries(definition.readModel.resultFields).map(([key, fieldId]) => [fieldId, state ? state(key, record) : null])),
            },
        })),
    });
    return {
        ...f.gateways,
        queryGateway: new semantic_query_gateway_js_1.SemanticQueryGateway(f.policy, executor, undefined, undefined, undefined, undefined, {
            'northstar.sales:capability.fulfillment': stated.fulfillment
                ? stating(stated.fulfillment)
                : async ({ result }) => result,
            'northstar.sales:capability.commercial': stating(stated.commercial),
            'northstar.settlement:capability.stated_total': stating((key, row) => key === 'computed_total'
                ? (row.values[`${f.ns}:field.vendor_bill_total`] ?? null)
                : null),
            'northstar.purchasing:capability.receiving': stating(stated.receiving),
            'northstar.inventory:capability.valuation': stating(undefined),
        }),
    };
}
/**
 * The receiving routes as this witness keeps them: a receipt takes its number
 * when it is created, as the server assigns one, and the receiving capability
 * posts it -- marked posted under its next revision, a replayed key answered
 * with its first answer. Every call is recorded with the witness's own.
 */
function receivingGateways(f, gateways) {
    const ns = f.ns;
    let numbered = 0;
    const executor = {
        recordNonAccepted: () => f.executor.recordNonAccepted(),
        async execute(request) {
            const result = await f.executor.execute(request);
            const created = result.readBack;
            if (request.definition.operationId ===
                `${ns}:operation.goods_receipt_create` &&
                created) {
                const stored = f.executor.rows.get(created.recordId);
                f.executor.rows.set(created.recordId, {
                    ...stored,
                    values: {
                        ...stored.values,
                        [`${ns}:field.goods_receipt_number`]: `RCV-${String(++numbered).padStart(6, '0')}`,
                    },
                });
            }
            return result;
        },
    };
    const receiving = {
        capabilityId: 'northstar.purchasing:capability.receiving',
        async prepareAuthorization(request) {
            return {
                decisionInput: request.input,
                legalEntityReadScopeIds: [f.scopes[0]],
                readBackArguments: {
                    recordId: asRecord(request.input).recordId,
                    includeArchived: false,
                },
            };
        },
        async execute(request) {
            f.executor.calls.push(request);
            if (f.executor.failAt === f.executor.calls.length)
                throw new Error('Isolated post failure');
            const cached = f.executor.receipts.get(request.idempotencyKey);
            if (cached)
                return cached;
            const draft = f.executor.rows.get(String(asRecord(request.input).recordId));
            const posted = {
                ...draft,
                revision: draft.revision + 1,
                values: {
                    ...draft.values,
                    [`${ns}:field.goods_receipt_state`]: `${ns}:option.goods_receipt_state_posted`,
                },
            };
            f.executor.rows.set(posted.recordId, posted);
            const result = {
                kind: 'semanticOperationResult',
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_RESULT_VERSION,
                operationId: request.definition.operationId,
                outcome: 'succeeded',
                readBack: posted,
                unsupportedReason: null,
                trust: {
                    changeDocumentId: (0, node_crypto_1.randomUUID)(),
                    domainEventId: (0, node_crypto_1.randomUUID)(),
                    invocationId: (0, node_crypto_1.randomUUID)(),
                    outboxId: (0, node_crypto_1.randomUUID)(),
                },
            };
            f.executor.receipts.set(request.idempotencyKey, result);
            return result;
        },
    };
    return {
        ...gateways,
        operationGateway: new semantic_operation_gateway_js_1.SemanticOperationGateway(f.policy, executor, gateways.operationMediation, undefined, [receiving]),
    };
}
(0, node_test_1.default)('ORDER-PARITY: an invoice states its sales order through its own get, labels it under current policy on every request and opens it', async () => {
    const f = await orderEntryWitness();
    const ns = f.ns;
    const scope = f.scopes[0];
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const order = f.executor.seed('sales_order', {
        [id('field', 'sales_order_number')]: 'SO-000321',
        [id('field', 'sales_order_customer_party_id')]: f.party,
        [id('field', 'sales_order_order_date')]: '2026-09-20T12:00:00.000Z',
        [id('field', 'sales_order_currency')]: 'CAD',
        [id('derived_state_field', 'machine.sales_order_lifecycle')]: id('state', 'sales_order_released'),
    }, scope);
    const invoice = f.executor.seed('customer_invoice', {
        [id('field', 'customer_invoice_number')]: 'INV-000007',
        [id('field', 'customer_invoice_state')]: id('option', 'customer_invoice_state_open'),
        [id('field', 'customer_invoice_invoice_date')]: '2026-09-21T12:00:00.000Z',
        [id('field', 'customer_invoice_due_date')]: '2026-10-21T12:00:00.000Z',
        [id('field', 'customer_invoice_customer_party_id')]: f.party,
        [id('field', 'customer_invoice_currency')]: 'CAD',
        [id('field', 'customer_invoice_payment_terms')]: null,
        ...Object.fromEntries([
            'subtotal',
            'charges',
            'tax',
            'total',
            'paid_amount',
            'credited_amount',
            'balance',
        ].map((name) => [id('field', `customer_invoice_${name}`), '0'])),
        [id('relation', 'customer_invoice_order')]: order,
    }, scope);
    // Like the PostgreSQL provider: a stored relation is no value of a get, and
    // each relation a get is asked to state is resolved by the provider's own
    // planner against the governed compiled storage.
    const storage = await (0, governed_storage_target_js_1.governedStorageTarget)();
    const gets = [];
    const executor = {
        async execute(request) {
            const result = await f.executor.execute(request);
            if (request.definition.queryType !== 'get')
                return result;
            const args = asRecord(request.arguments);
            gets.push({ queryId: request.definition.queryId, ...args });
            const targets = (0, module_runtime_interpreter_js_1.relationTargetPlans)(storage, storage.entities.find((value) => value.entityId === request.definition.sourceEntityId), args.relationTargets);
            return {
                ...result,
                records: result.records.map((record) => ({
                    ...record,
                    values: Object.fromEntries(Object.entries(record.values).filter(([key]) => !key.includes(':relation.'))),
                    ...(targets.length
                        ? {
                            relationLabels: Object.fromEntries(targets.map((target) => [
                                target.relationId,
                                {
                                    label: null,
                                    recordId: record.values[target.relationId] ?? null,
                                },
                            ])),
                        }
                        : {}),
                })),
            };
        },
    };
    const gateways = statingGateways(f, {}, executor);
    const path = `/?${new URLSearchParams({
        surface: id('surface', 'customer_invoice_detail'),
        record: invoice,
        [id('parameter', 'customer_invoice_get_legal_entity_scope')]: scope,
    }).toString()}`;
    const fact = (html) => /<div(?: data-field-quiet)?><dt>Sales order<\/dt><dd>([^<]*)<\/dd><\/div>/u.exec(html)?.[1];
    const page = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, path, gateways);
    strict_1.default.equal(page.statusCode, 200);
    strict_1.default.equal(fact(page.html), 'SO-000321');
    // The invoice's compiled display get states its order, the relation the page names.
    const invoiceQuery = (0, surface_contract_js_1.readCompiledSurfaceManifest)(f.view).surfaces.find((surface) => surface.surfaceId === id('surface', 'customer_invoice_detail')).dataSourceQueryId;
    strict_1.default.ok(invoiceQuery);
    strict_1.default.deepEqual(gets.find((read) => read.queryId === invoiceQuery)?.relationTargets, [id('relation', 'customer_invoice_order')]);
    // Open sales order: the order's own page in this company, with no way
    // "back" to a page that is not the order's.
    const href = /<a class="button" href="([^"]+)">Open sales order<\/a>/u
        .exec(page.html)?.[1]
        ?.replaceAll('&amp;', '&');
    strict_1.default.ok(href);
    const target = new URL(href, 'http://fixture.local');
    strict_1.default.equal(target.searchParams.get('surface'), id('surface', 'sales_order_detail'));
    strict_1.default.equal(target.searchParams.get('record'), order);
    strict_1.default.equal(target.searchParams.get(id('parameter', 'commercial_order_get_legal_entity_scope')), scope);
    strict_1.default.equal(target.searchParams.get('returnTo'), null);
    // Current policy decides the label on every request: withheld, the fact
    // says so (SHARED-LISTS-2: a dash would say there is no order) and the
    // invoice still serves; restored, it reads again.
    f.deniedReads.add(id('permission', 'sales_order_read'));
    const withheld = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, path, gateways);
    strict_1.default.equal(withheld.statusCode, 200);
    strict_1.default.equal(fact(withheld.html), 'not shown to you');
    strict_1.default.match(withheld.html, /INV-000007/u);
    strict_1.default.doesNotMatch(withheld.html, /SO-000321/u);
    f.deniedReads.delete(id('permission', 'sales_order_read'));
    strict_1.default.equal(fact((await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, path, gateways)).html), 'SO-000321');
    // The gateway rules the argument's shape; the provider its meaning.
    const read = (queryId, args) => gateways.queryGateway.invoke(f.view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: id('query', queryId),
        arguments: {
            ...args,
            [id('parameter', `${queryId}_legal_entity_scope`)]: scope,
        },
    });
    for (const relationTargets of [
        [],
        'customer_invoice_order',
        [7],
        ['not a canonical id'],
        Array.from({ length: 5 }, (_, index) => id('relation', `r${index}`)),
        [
            id('relation', 'customer_invoice_order'),
            id('relation', 'customer_invoice_order'),
        ],
    ])
        await strict_1.default.rejects(read('customer_invoice_get', {
            recordId: invoice,
            includeArchived: false,
            relationTargets: relationTargets,
        }), semantic_query_gateway_js_1.MalformedSemanticQueryRequestError, JSON.stringify(relationTargets));
    await strict_1.default.rejects(read('customer_invoice_list', {
        includeArchived: false,
        relationTargets: [id('relation', 'customer_invoice_order')],
    }), /relation targets belong only to a registered get query/u);
    // A relation the invoice does not own, or none at all, is refused by name.
    for (const relation of [
        id('relation', 'sales_order_line_order'),
        id('relation', 'missing'),
    ])
        await strict_1.default.rejects(read('customer_invoice_get', {
            recordId: invoice,
            includeArchived: false,
            relationTargets: [relation],
        }), (error) => error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError &&
            error.code === 'MODULE_RELATION_TARGET_INVALID', relation);
});
(0, node_test_1.default)('ORDER-PARITY: a truck receipt receives several lines in one receipt, filled from what is open, one request key per run', async () => {
    const f = await orderEntryWitness(true);
    const ns = f.ns;
    const scope = f.scopes[0];
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const location = f.executor.seed('location', {
        [id('field', 'location_name')]: 'Receiving dock',
    });
    const { order, lines: [lineA, lineB, lineC, lineD], } = seedPurchaseOrder(f, ['5', '2', '4', '3']);
    // Open to receive, as the commercial read model states it: nothing left on
    // B, and C's received read withheld.
    const open = new Map([
        [lineA, '5'],
        [lineB, '0'],
        [lineC, null],
        [lineD, '3'],
    ]);
    const gateways = receivingGateways(f, statingGateways(f, {
        commercial: (key, record) => key === 'open_to_receive' ? (open.get(record.recordId) ?? null) : null,
    }));
    const action = id('action', 'receive_lines_known');
    const path = `/?${new URLSearchParams({
        surface: id('surface', 'purchase_order_detail'),
        record: order,
        [id('parameter', 'commercial_purchase_order_get_legal_entity_scope')]: scope,
    }).toString()}`;
    const page = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, path, gateways);
    strict_1.default.equal(page.statusCode, 200);
    // Offered on the record, and as the order's next step.
    strict_1.default.match(page.html, new RegExp(`name="compositionAction" value="${regexpText(action)}"`, 'u'));
    strict_1.default.match(page.html, new RegExp(`data-next-action="${regexpText(action)}"`, 'u'));
    strict_1.default.match(page.html, /aria-label="Next action: Receive"/u);
    const start = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, path, { compositionAction: action }, gateways);
    strict_1.default.equal(start.statusCode, 200);
    // Nothing else is started while the Task is open.
    strict_1.default.doesNotMatch(start.html, /data-next-action=/u);
    const token = hiddenValue(start.html, 'taskToken');
    // Every line with something to arrive, and the one whose figure is withheld.
    strict_1.default.deepEqual(taskRowIds(start.html), [lineA, lineC, lineD]);
    const quantity = (line) => `${id('input', 'receive_lines_quantity')}@${line}`;
    const cost = (line) => `${id('input', 'receive_lines_cost')}@${line}`;
    // Each row starts with what is still open (LOOK-1 round 3, ruling); the
    // line whose figure is withheld starts empty -- nothing on a guess.
    strict_1.default.equal(controlValue(start.html, quantity(lineA)), '5');
    strict_1.default.equal(controlValue(start.html, quantity(lineD)), '3');
    strict_1.default.equal(controlValue(start.html, quantity(lineC)), '');
    for (const line of [lineA, lineC, lineD])
        strict_1.default.equal(controlValue(start.html, cost(line)), '2.4');
    // Each row's inputs are named with the line they belong to.
    strict_1.default.match(start.html, /aria-label="Quantity to receive, Readable product, Line 1"/u);
    strict_1.default.match(start.html, /<button type="submit" class="secondary-action" name="taskStage" value="fill" formnovalidate>Fill open quantities<\/button>/u);
    // Enter reviews the Task; it never fills.
    strict_1.default.ok(start.html.indexOf('data-task-default') <
        start.html.indexOf('value="fill"'));
    const post = (values) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, path, { taskToken: token, compositionAction: action, ...values }, gateways);
    const header = {
        [id('input', 'receive_lines_location')]: location,
        [id('input', 'receive_lines_currency')]: 'CAD',
        [id('input', 'receive_lines_packing_slip')]: 'PS-77',
        [id('input', 'receive_lines_notes')]: '',
    };
    // Fill: each row from what is still open; the withheld line stays empty
    // and what was entered elsewhere is kept.
    const filled = await post({ taskStage: 'fill', ...header });
    strict_1.default.equal(controlValue(filled.html, quantity(lineA)), '5');
    strict_1.default.equal(controlValue(filled.html, quantity(lineD)), '3');
    strict_1.default.equal(controlValue(filled.html, quantity(lineC)), '');
    strict_1.default.equal(controlValue(filled.html, id('input', 'receive_lines_packing_slip')), 'PS-77');
    // Nothing entered on any line: refused beside the rows, nothing written.
    const empty = await post({ taskStage: 'prepare', ...header });
    strict_1.default.match(empty.html, /COMPOSITION_INPUT_INVALID/u);
    strict_1.default.match(empty.html, /Enter at least one line\./u);
    // A line given a quantity needs its cost; a bad quantity is named on its line.
    const invalid = await post({
        taskStage: 'prepare',
        ...header,
        [quantity(lineA)]: '5',
        [quantity(lineD)]: '-1',
        [cost(lineD)]: '2',
    });
    strict_1.default.match(invalid.html, new RegExp(`id="${regexpText(`${cost(lineA)}-error`)}">Required\\.<`, 'u'));
    strict_1.default.match(invalid.html, new RegExp(`id="${regexpText(`${quantity(lineD)}-error`)}">Enter a positive exact quantity\\.<`, 'u'));
    strict_1.default.equal(f.executor.calls.length, 0);
    // Two lines of the truck; the withheld line is left empty and skipped.
    const review = await post({
        taskStage: 'prepare',
        ...header,
        [quantity(lineA)]: '5',
        [cost(lineA)]: '2.50',
        [quantity(lineD)]: '2',
        [cost(lineD)]: '1.2',
    });
    strict_1.default.match(review.html, /data-task-phase="review"/u);
    strict_1.default.deepEqual(taskRowIds(review.html), [lineA, lineD]);
    strict_1.default.equal(f.executor.calls.length, 0);
    // The second line's run fails: the reviewed runs are retried as they were.
    f.executor.failAt = 3;
    const failed = await post({
        taskStage: 'confirm',
        preparedId: hiddenValue(review.html, 'preparedId'),
    });
    strict_1.default.match(failed.html, /COMPOSITION_UNCERTAIN/u);
    f.executor.failAt = 0;
    const done = await post({ taskStage: 'retry' });
    strict_1.default.match(done.html, /Receive: done/u);
    const calls = f.executor.calls;
    strict_1.default.deepEqual(calls.map((call) => call.definition.operationId), [
        id('operation', 'goods_receipt_create'),
        id('operation', 'goods_receipt_line_create'),
        id('operation', 'goods_receipt_line_create'),
        id('operation', 'goods_receipt_line_create'),
        id('operation', 'goods_receipt_post'),
    ]);
    // One key per run, and the retried run kept its key and its exact input.
    strict_1.default.equal(calls[3].idempotencyKey, calls[2].idempotencyKey);
    strict_1.default.deepEqual(calls[3].input, calls[2].input);
    strict_1.default.equal(new Set(calls.map((call) => call.idempotencyKey)).size, calls.length - 1);
    const receipt = asRecord(calls[0].input);
    const receiptId = String(receipt.recordId);
    strict_1.default.deepEqual(asRecord(receipt.values), {
        [id('field', 'goods_receipt_state')]: id('option', 'goods_receipt_state_draft'),
        [id('field', 'goods_receipt_kind')]: id('option', 'goods_receipt_kind_initial'),
        [id('field', 'goods_receipt_effective_at')]: asRecord(receipt.values)[id('field', 'goods_receipt_effective_at')],
        [id('field', 'goods_receipt_location_id')]: location,
        [id('field', 'goods_receipt_reason_code')]: 'RECEIVE',
        [id('field', 'goods_receipt_reason_narrative')]: 'Receive from purchase order',
        [id('field', 'goods_receipt_packing_slip')]: 'PS-77',
        [id('field', 'goods_receipt_notes')]: null,
    });
    strict_1.default.deepEqual(asRecord(receipt.relations), {
        [id('relation', 'goods_receipt_order')]: order,
    });
    const lineRuns = [calls[1], calls[3]].map((call) => asRecord(call.input));
    strict_1.default.notEqual(lineRuns[0].recordId, lineRuns[1].recordId);
    strict_1.default.deepEqual(lineRuns.map((run) => {
        const values = asRecord(run.values);
        return [
            values[id('field', 'goods_receipt_line_line_number')],
            values[id('field', 'goods_receipt_line_quantity')],
            values[id('field', 'goods_receipt_line_unit_id')],
            values[id('field', 'goods_receipt_line_unit_cost')],
            values[id('field', 'goods_receipt_line_currency')],
            values[id('field', 'goods_receipt_line_cost_status')],
            asRecord(run.relations)[id('relation', 'goods_receipt_line_order_line')],
            asRecord(run.relations)[id('relation', 'goods_receipt_line_receipt')],
        ];
    }), [
        [
            '1',
            '5',
            'EA',
            '2.5',
            'CAD',
            id('option', 'goods_receipt_line_cost_status_known'),
            lineA,
            receiptId,
        ],
        [
            '4',
            '2',
            'EA',
            '1.2',
            'CAD',
            id('option', 'goods_receipt_line_cost_status_known'),
            lineD,
            receiptId,
        ],
    ]);
    strict_1.default.deepEqual(asRecord(calls[4].input), {
        recordId: receiptId,
        expectedRevision: 1,
    });
    // A line with nothing open anywhere offers no truck receipt.
    const none = statingGateways(f, {
        commercial: (key) => (key === 'open_to_receive' ? '0' : null),
    });
    const closed = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, path, none);
    strict_1.default.doesNotMatch(closed.html, new RegExp(`value="${regexpText(action)}"`, 'u'));
});
(0, node_test_1.default)('ORDER-PARITY: reversing a receipt reverses each line that still adds to stock, at exactly that, through the receiving routes', async () => {
    const f = await orderEntryWitness(true);
    const ns = f.ns;
    const scope = f.scopes[0];
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const location = f.executor.seed('location', {
        [id('field', 'location_name')]: 'Receiving dock',
    });
    const { order, lines: [lineA, lineB], } = seedPurchaseOrder(f, ['5', '2']);
    const receipt = (state) => f.executor.seed('goods_receipt', {
        [id('field', 'goods_receipt_number')]: `RCV-${state}`,
        [id('field', 'goods_receipt_state')]: id('option', `goods_receipt_state_${state}`),
        [id('field', 'goods_receipt_kind')]: id('option', 'goods_receipt_kind_initial'),
        [id('field', 'goods_receipt_effective_at')]: '2026-09-27T10:00:00Z',
        [id('field', 'goods_receipt_location_id')]: location,
        [id('field', 'goods_receipt_packing_slip')]: null,
        [id('relation', 'goods_receipt_order')]: order,
    }, scope);
    const posted = receipt('posted');
    const receiptLine = (parent, number, orderLine, quantity) => f.executor.seed('goods_receipt_line', {
        [id('field', 'goods_receipt_line_line_number')]: number,
        [id('field', 'goods_receipt_line_item_id')]: f.item,
        [id('field', 'goods_receipt_line_quantity')]: quantity,
        [id('field', 'goods_receipt_line_unit_id')]: 'EA',
        [id('field', 'goods_receipt_line_cost_status')]: id('option', 'goods_receipt_line_cost_status_known'),
        // As the PostgreSQL provider reads a stored decimal back: at its
        // column's scale, which is not an input the provider admits.
        [id('field', 'goods_receipt_line_unit_cost')]: '2.500000000000000000',
        [id('field', 'goods_receipt_line_currency')]: 'CAD',
        [id('field', 'goods_receipt_line_reversal_of_movement_id')]: null,
        [id('field', 'goods_receipt_line_tracking_number')]: null,
        [id('relation', 'goods_receipt_line_receipt')]: parent,
        [id('relation', 'goods_receipt_line_order_line')]: orderLine,
    }, scope);
    const first = receiptLine(posted, '1', lineA, '4');
    // Already compensated in full: nothing of it is offered.
    receiptLine(posted, '2', lineB, '2');
    // What each line still adds to stock, its movement and order line, as the
    // receiving read model states them: the second is already compensated.
    const movement = '0b000000-0000-4000-8000-00000000000a';
    let movementsStated = true;
    const receiving = (key, record) => {
        const line = record.recordId === first;
        if (key === 'order_line')
            return line ? lineA : lineB;
        if (!movementsStated)
            return null;
        if (key === 'movement')
            return line ? movement : (0, node_crypto_1.randomUUID)();
        if (key === 'reversible')
            return line ? '4' : '0';
        return line ? '-4' : '0';
    };
    const gateways = receivingGateways(f, statingGateways(f, {
        commercial: (key) => (key === 'open_to_receive' ? '1' : null),
        receiving,
    }));
    const receipts = id('dataset', 'purchasing_receipts');
    const action = id('action', 'reverse_receipt');
    const pathFor = (selected) => `/?${new URLSearchParams({
        surface: id('surface', 'purchase_order_detail'),
        record: order,
        [id('parameter', 'commercial_purchase_order_get_legal_entity_scope')]: scope,
        dataset: receipts,
        selected,
        [`select:${receipts}`]: selected,
    }).toString()}`;
    const path = pathFor(posted);
    const page = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, path, gateways);
    strict_1.default.equal(page.statusCode, 200);
    // The selected receipt shows its lines and offers its reversal.
    strict_1.default.match(page.html, /data-composition-dataset="northstar\.app:dataset\.purchasing_receipt_lines" data-resolution="ready"/u);
    strict_1.default.match(page.html, new RegExp(`name="compositionAction" value="${regexpText(action)}"`, 'u'));
    const start = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, path, { compositionAction: action }, gateways);
    const token = hiddenValue(start.html, 'taskToken');
    strict_1.default.deepEqual(taskRowIds(start.html), [first]);
    const post = (values) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, path, { taskToken: token, compositionAction: action, ...values }, gateways);
    const review = await post({
        taskStage: 'prepare',
        [id('input', 'reverse_receipt_reason')]: 'Wrong item delivered',
    });
    strict_1.default.deepEqual(taskRowIds(review.html), [first]);
    const done = await post({
        taskStage: 'confirm',
        preparedId: hiddenValue(review.html, 'preparedId'),
    });
    strict_1.default.match(done.html, /Reverse receipt: done/u);
    const calls = f.executor.calls;
    strict_1.default.deepEqual(calls.map((call) => call.definition.operationId), [
        id('operation', 'goods_receipt_create'),
        id('operation', 'goods_receipt_line_create'),
        id('operation', 'goods_receipt_post'),
    ]);
    const header = asRecord(calls[0].input);
    const values = asRecord(header.values);
    strict_1.default.deepEqual([
        values[id('field', 'goods_receipt_kind')],
        values[id('field', 'goods_receipt_state')],
        values[id('field', 'goods_receipt_location_id')],
        values[id('field', 'goods_receipt_reason_code')],
        values[id('field', 'goods_receipt_reason_narrative')],
    ], [
        id('option', 'goods_receipt_kind_reversal'),
        id('option', 'goods_receipt_state_draft'),
        location,
        'REVERSE',
        'Wrong item delivered',
    ]);
    strict_1.default.deepEqual(asRecord(header.relations), {
        [id('relation', 'goods_receipt_order')]: order,
        [id('relation', 'goods_receipt_supersedes')]: posted,
    });
    const line = asRecord(calls[1].input);
    const lineValues = asRecord(line.values);
    strict_1.default.deepEqual([
        lineValues[id('field', 'goods_receipt_line_line_number')],
        lineValues[id('field', 'goods_receipt_line_quantity')],
        lineValues[id('field', 'goods_receipt_line_reversal_of_movement_id')],
        lineValues[id('field', 'goods_receipt_line_cost_status')],
        lineValues[id('field', 'goods_receipt_line_unit_cost')],
        lineValues[id('field', 'goods_receipt_line_currency')],
        lineValues[id('field', 'goods_receipt_line_unit_id')],
    ], [
        '1',
        '-4',
        movement,
        id('option', 'goods_receipt_line_cost_status_known'),
        '2.5',
        'CAD',
        'EA',
    ]);
    strict_1.default.deepEqual(asRecord(line.relations), {
        [id('relation', 'goods_receipt_line_receipt')]: header.recordId,
        [id('relation', 'goods_receipt_line_order_line')]: lineA,
    });
    strict_1.default.deepEqual(asRecord(calls[2].input), {
        recordId: header.recordId,
        expectedRevision: 1,
    });
    // Without the movement read nothing is stated, so nothing is offered, and
    // a page opened before cannot start it.
    movementsStated = false;
    const withheld = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, path, gateways);
    strict_1.default.doesNotMatch(withheld.html, new RegExp(`value="${regexpText(action)}"`, 'u'));
    const stale = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, path, { compositionAction: action }, gateways);
    strict_1.default.match(stale.html, /COMPOSITION_TASK_UNAVAILABLE/u);
    // A draft receipt has nothing to reverse.
    movementsStated = true;
    const draft = receipt('draft');
    receiptLine(draft, '1', lineA, '1');
    const drafted = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, pathFor(draft), gateways);
    strict_1.default.doesNotMatch(drafted.html, new RegExp(`value="${regexpText(action)}"`, 'u'));
    strict_1.default.equal(f.executor.calls.length, 3);
});
(0, node_test_1.default)('ORDER-PARITY: an order page names the lines it is short and shows where it stands, with the first next step offered now', async () => {
    const f = await orderEntryWitness();
    const ns = f.ns;
    const scope = f.scopes[0];
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const seedOrder = (state) => {
        const order = f.executor.seed('sales_order', {
            [id('field', 'sales_order_number')]: `SO-${state}`,
            [id('field', 'sales_order_customer_party_id')]: f.party,
            [id('field', 'sales_order_order_date')]: '2026-09-20T12:00:00.000Z',
            [id('field', 'sales_order_requested_date')]: '2026-10-11T00:00:00.000Z',
            [id('field', 'sales_order_currency')]: 'CAD',
            ...Object.fromEntries([
                'notes',
                'salesperson_party_id',
                'payment_terms',
                'ship_to_name',
                'ship_to_region',
                'tax_code_id',
                'freight_amount',
                'freight_tax_code_id',
                'other_fee_amount',
                'other_fee_tax_code_id',
                'counter_sale',
            ].map((name) => [id('field', `sales_order_${name}`), null])),
            // A complete ship-to, which Confirm requires (ruling E).
            [id('field', 'sales_order_ship_to_street')]: '100 Industrial Way',
            [id('field', 'sales_order_ship_to_city')]: 'Calgary',
            [id('field', 'sales_order_ship_to_postal_code')]: 'T2P 0A1',
            [id('field', 'sales_order_ship_to_country')]: 'Canada',
            [id('derived_state_field', 'machine.sales_order_lifecycle')]: id('state', `sales_order_${state}`),
        }, scope);
        const lines = ['5', '3'].map((ordered, index) => f.executor.seed('sales_order_line', {
            [id('field', 'sales_order_line_line_number')]: String(index + 1),
            [id('field', 'sales_order_line_item_id')]: f.item,
            [id('field', 'sales_order_line_ordered_quantity')]: ordered,
            [id('field', 'sales_order_line_unit_id')]: 'EA',
            ...Object.fromEntries([
                'unit_price',
                'list_price',
                'price_list_id',
                'discount_percent',
                'tax_code_id',
            ].map((name) => [id('field', `sales_order_line_${name}`), null])),
            [id('relation', 'sales_order_line_order')]: order,
        }, scope));
        return { order, lines };
    };
    const path = (order) => `/?${new URLSearchParams({
        surface: id('surface', 'sales_order_detail'),
        record: order,
        [id('parameter', 'commercial_order_get_legal_entity_scope')]: scope,
    }).toString()}`;
    const draft = seedOrder('draft');
    let short = new Map([
        [draft.lines[0], '2'],
        [draft.lines[1], '0'],
    ]);
    let toInvoice = null;
    const gateways = statingGateways(f, {
        fulfillment: (key, record) => key === 'short'
            ? (short.get(record.recordId) ?? null)
            : key === 'available_now'
                ? '3'
                : key === 'shipped' || key === 'coverage'
                    ? '0'
                    : String(record.values[id('field', 'sales_order_line_ordered_quantity')]),
        commercial: (key) => key === 'order_to_invoice'
            ? toInvoice
            : key === 'order_total'
                ? toInvoice && '25'
                : null,
    });
    const alert = (html) => /<section class="composition-alert"[^>]*>([\s\S]*?)<\/section>/u.exec(html)?.[1];
    const states = (html) => [...html.matchAll(/<li data-step-state="([a-z]+)"/gu)].map((match) => match[1]);
    const drafted = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, path(draft.order), gateways);
    strict_1.default.equal(drafted.statusCode, 200);
    // The line short of free stock is named; the covered one is not.
    const banner = alert(drafted.html);
    strict_1.default.ok(banner);
    strict_1.default.match(banner, /<h2 id="composition-alert-0">Fulfillment exception<\/h2>/u);
    strict_1.default.deepEqual([...banner.matchAll(/<li data-record-id="([^"]+)">/gu)].map((match) => match[1]), [draft.lines[0]]);
    strict_1.default.match(banner, /<strong>Readable product<\/strong> <span>Short 2<\/span>/u);
    // Never a live region, so it never competes with an outcome's status.
    strict_1.default.doesNotMatch(banner, /role=/u);
    strict_1.default.deepEqual(states(drafted.html), [
        'current',
        'upcoming',
        'upcoming',
        'upcoming',
    ]);
    // Next: the order's own Confirm, as its command bar offers it, under its
    // own name.
    strict_1.default.match(drafted.html, new RegExp(`data-next-operation="${regexpText(id('operation', 'sales_order_release'))}"`, 'u'));
    strict_1.default.match(drafted.html, /aria-label="Next action: [^"]+"/u);
    // Nothing short, or nothing stated: no banner.
    for (const stated of ['0', null]) {
        short = new Map(draft.lines.map((line) => [line, stated]));
        strict_1.default.equal(alert((await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, path(draft.order), gateways)).html), undefined);
    }
    // Confirmed with shipped quantity to invoice: invoicing needs attention,
    // and invoicing it is the next step.
    const released = seedOrder('released');
    toInvoice = '2';
    const confirmed = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, path(released.order), gateways);
    strict_1.default.deepEqual(states(confirmed.html), [
        'complete',
        'current',
        'attention',
        'upcoming',
    ]);
    strict_1.default.match(confirmed.html, new RegExp(`data-next-action="${regexpText(id('action', 'invoice_shipped'))}"`, 'u'));
    strict_1.default.match(confirmed.html, /aria-label="Next action: Invoice"/u);
    // OWNER-REPAIR-1 (review N1): Invoice names no line, but it bills them all.
    // While the lines cannot be read it is refused, not confirmed blind.
    const invoice = () => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, path(released.order), { compositionAction: id('action', 'invoice_shipped') }, gateways);
    strict_1.default.match((await invoice()).html, /name="taskToken"/u);
    f.deniedReads.add(id('permission', 'sales_order_line_read'));
    strict_1.default.doesNotMatch((await invoice()).html, /name="taskToken"/u, 'Invoice was offered while the order lines could not be read');
    f.deniedReads.delete(id('permission', 'sales_order_line_read'));
    // SHARED-LISTS-2 (batch 253): lines that are shown but whose product the
    // person may not name are no better: Invoice still bills them all.
    f.deniedReads.add(id('permission', 'item_read'));
    const called = f.executor.calls.length;
    const unnamed = (await invoice()).html;
    strict_1.default.match(unnamed, /COMPOSITION_TASK_UNAVAILABLE/u, 'Invoice went on over lines whose product the person may not name');
    strict_1.default.doesNotMatch(unnamed, /name="taskToken"/u);
    strict_1.default.equal(f.executor.calls.length, called);
    f.deniedReads.delete(id('permission', 'item_read'));
    // A cancelled order stopped at every step, with nothing next -- even with
    // figures that would otherwise offer a step.
    const cancelled = seedOrder('cancelled');
    const stopped = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, path(cancelled.order), gateways);
    strict_1.default.deepEqual(states(stopped.html), [
        'stopped',
        'stopped',
        'stopped',
        'stopped',
    ]);
    strict_1.default.doesNotMatch(stopped.html, /data-next-(?:action|operation)=/u);
});
(0, node_test_1.default)('APPROVAL-PO: Place order Task dispatches the exact record revision and optional supplier reference through the gateway', async () => {
    const f = await orderEntryWitness(true);
    const ns = f.ns;
    const scope = f.scopes[0];
    const calls = [];
    let dispatchFailure;
    class ObservedGateway extends semantic_operation_gateway_js_1.SemanticOperationGateway {
        async invoke(...args) {
            try {
                calls.push(args[1].input);
                return await super.invoke(...args);
            }
            catch (error) {
                dispatchFailure = error;
                throw error;
            }
        }
    }
    const base = statingGateways(f, {});
    const gateways = {
        ...base,
        operationGateway: new ObservedGateway(f.policy, f.executor, base.operationMediation),
    };
    for (const supplierReference of ['', 'SUP-UI']) {
        const order = seedPurchaseOrder(f, ['5'], 'draft').order;
        const path = `/?${new URLSearchParams({ surface: `${ns}:surface.purchase_order_detail`, record: order, [`${ns}:parameter.commercial_purchase_order_get_legal_entity_scope`]: scope })}`;
        const revision = f.executor.rows.get(order).revision;
        const start = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, path, {
            compositionAction: `${ns}:action.place_order`,
        }, gateways);
        const taskToken = hiddenValue(start.html, 'taskToken');
        const submit = (values) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, path, { compositionAction: `${ns}:action.place_order`, taskToken, ...values }, gateways);
        const review = await submit({
            taskStage: 'prepare',
            [`${ns}:input.place_supplier_reference`]: supplierReference,
        });
        const done = await submit({
            taskStage: 'confirm',
            preparedId: hiddenValue(review.html, 'preparedId'),
        });
        if (dispatchFailure)
            throw dispatchFailure;
        strict_1.default.match(done.html, /Place order: done/u, done.html);
        strict_1.default.deepEqual(calls.at(-1), {
            recordId: order,
            expectedRevision: revision,
            arguments: {
                [`${ns}:field.purchase_order_supplier_reference`]: supplierReference || null,
            },
        });
    }
});
(0, node_test_1.default)('purchase placement with reviewed arguments is offered only through its declared Task', async () => {
    const f = await orderEntryWitness(true);
    const ns = f.ns;
    const order = seedPurchaseOrder(f, ['5'], 'draft').order;
    const url = `/?${new URLSearchParams({ surface: `${ns}:surface.purchase_order_detail`, record: order, [`${ns}:parameter.commercial_purchase_order_get_legal_entity_scope`]: f.scopes[0] })}`;
    const html = (await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, url, statingGateways(f, {}))).html;
    strict_1.default.ok(html.includes(`value="${ns}:action.place_order"`));
    strict_1.default.doesNotMatch(html, /name="operationId" value="northstar.app:operation.purchase_order_release"/u);
});
(0, node_test_1.default)('PAYABLES: the order lists its bills and offers billing only while the order states something to bill; a bill binds its lines, payments and credits and offers each command in its states', async () => {
    const f = await orderEntryWitness(true);
    const ns = f.ns;
    const scope = f.scopes[0];
    const order = f.executor.seed('purchase_order', {
        [`${ns}:field.purchase_order_number`]: 'PO-BILLED',
        [`${ns}:field.purchase_order_supplier_party_id`]: f.party,
        [`${ns}:field.purchase_order_currency`]: 'CAD',
        [`${ns}:field.purchase_order_order_date`]: '2026-09-26T09:30:00Z',
        ...Object.fromEntries([
            'expected_date',
            'notes',
            'receiving_location_id',
            'payment_terms',
            'tax_code_id',
            'freight_amount',
            'freight_tax_code_id',
            'freight_tax_rate_percent',
            'other_fee_amount',
            'other_fee_tax_code_id',
            'other_fee_tax_rate_percent',
        ].map((name) => [`${ns}:field.purchase_order_${name}`, null])),
        [`${ns}:derived_state_field.machine.purchase_order_lifecycle`]: `${ns}:state.purchase_order_released`,
    }, scope);
    const figures = (balance, paid) => Object.fromEntries([
        ['subtotal', '22.5'],
        ['charges', '35'],
        ['tax', '2.38'],
        ['total', '59.88'],
        ['paid_amount', paid],
        ['credited_amount', '0'],
        ['balance', balance],
    ].map(([name, value]) => [`${ns}:field.vendor_bill_${name}`, value]));
    const bill = (number, state, balance, paid) => f.executor.seed('vendor_bill', {
        [`${ns}:field.vendor_bill_number`]: number,
        [`${ns}:field.vendor_bill_state`]: `${ns}:option.vendor_bill_state_${state}`,
        [`${ns}:field.vendor_bill_bill_date`]: '2026-09-30T10:00:00.000Z',
        [`${ns}:field.vendor_bill_due_date`]: '2026-10-30T10:00:00.000Z',
        [`${ns}:field.vendor_bill_supplier_party_id`]: f.party,
        [`${ns}:field.vendor_bill_supplier_invoice_number`]: `INV-${number}`,
        [`${ns}:field.vendor_bill_supplier_total`]: '59.88',
        [`${ns}:field.vendor_bill_currency`]: 'CAD',
        [`${ns}:field.vendor_bill_payment_terms`]: null,
        ...figures(balance, paid),
        [`${ns}:relation.vendor_bill_order`]: order,
    }, scope);
    const open = bill('BILL-000001', 'open', '59.88', '0');
    const paid = bill('BILL-000002', 'paid', '0', '59.88');
    f.executor.seed('vendor_bill_line', {
        [`${ns}:field.vendor_bill_line_line_number`]: '1',
        [`${ns}:field.vendor_bill_line_item_id`]: f.item,
        [`${ns}:field.vendor_bill_line_unit_id`]: 'EA',
        [`${ns}:field.vendor_bill_line_quantity`]: '2',
        [`${ns}:field.vendor_bill_line_unit_price`]: '12.5',
        [`${ns}:field.vendor_bill_line_discount_percent`]: '10',
        [`${ns}:field.vendor_bill_line_tax_rate_percent`]: '5',
        [`${ns}:field.vendor_bill_line_amount`]: '22.5',
        [`${ns}:field.vendor_bill_line_tax`]: '1.13',
        [`${ns}:relation.vendor_bill_line_bill`]: open,
    }, scope);
    f.executor.seed('vendor_payment', {
        [`${ns}:field.vendor_payment_number`]: 'VPAY-000001',
        [`${ns}:field.vendor_payment_state`]: `${ns}:option.vendor_payment_state_posted`,
        [`${ns}:field.vendor_payment_payment_date`]: '2026-09-30T11:00:00.000Z',
        [`${ns}:field.vendor_payment_amount`]: '59.88',
        [`${ns}:field.vendor_payment_method`]: `${ns}:option.vendor_payment_method_cheque`,
        [`${ns}:field.vendor_payment_reference`]: 'CHQ-3301',
        [`${ns}:relation.vendor_payment_bill`]: paid,
    }, scope);
    // The commercial read model states what is to bill as given; the order's
    // total is stated.
    const stating = (toBill) => statingGateways(f, {
        commercial: (key) => key === 'order_to_bill'
            ? toBill
            : key === 'order_total'
                ? '10.00'
                : null,
    });
    const orderPath = `/?${new URLSearchParams({
        surface: `${ns}:surface.purchase_order_detail`,
        record: order,
        [`${ns}:parameter.commercial_purchase_order_get_legal_entity_scope`]: scope,
    })}`;
    for (const [toBill, offered] of [
        ['2', true],
        ['0', false],
        [null, false],
    ]) {
        const html = (await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, orderPath, stating(toBill))).html;
        strict_1.default.equal(html.includes(`value="${ns}:action.bill_received"`), offered, `Bill with ${String(toBill)} to bill`);
        // Its progression's Billing step needs attention exactly then; a
        // released order is otherwise billing as it receives.
        strict_1.default.deepEqual([...html.matchAll(/<li data-step-state="([a-z]+)"/gu)].map((match) => match[1]), [
            'complete',
            'complete',
            'current',
            // Exactly one current step (LOOK-1 round 2): a later reached step
            // that needs nothing waits as upcoming.
            offered ? 'attention' : 'upcoming',
            'upcoming',
        ], `the order's progression with ${String(toBill)} to bill`);
        // The order's bills, each with its balance, whatever it offers.
        strict_1.default.match(html, new RegExp(`data-composition-dataset="${ns}:dataset.purchasing_bills" data-resolution="ready"`, 'u'));
        strict_1.default.match(html, /BILL-000001/u);
        strict_1.default.match(html, /BILL-000002/u);
        strict_1.default.match(html, /INV-BILL-000001/u);
    }
    // A bill binds its lines, payments and credits; each command is offered
    // only where the bill's state admits it.
    const billPath = (recordId) => `/?${new URLSearchParams({
        surface: `${ns}:surface.vendor_bill_detail`,
        record: recordId,
        [`${ns}:parameter.bill_comparison_get_legal_entity_scope`]: scope,
    })}`;
    const offeredOn = (html) => ['bill_record_payment', 'bill_record_credit', 'bill_void'].filter((local) => html.includes(`value="${ns}:action.${local}"`));
    const openHtml = (await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, billPath(open), stating(null))).html;
    // Its line is read; it has no payment or credit yet, and neither read
    // fails.
    for (const [dataset, resolution] of [
        ['bill_lines', 'ready'],
        ['bill_payments', 'empty'],
        ['bill_credits', 'empty'],
    ])
        strict_1.default.match(openHtml, new RegExp(`data-composition-dataset="${ns}:dataset.${dataset}" data-resolution="${resolution}"`, 'u'), dataset);
    strict_1.default.match(openHtml, /BILL-000001/u);
    strict_1.default.match(openHtml, /INV-BILL-000001/u);
    strict_1.default.match(openHtml, /59\.88/u);
    strict_1.default.deepEqual(offeredOn(openHtml), [
        'bill_record_payment',
        'bill_record_credit',
        'bill_void',
    ]);
    const paidHtml = (await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, billPath(paid), stating(null))).html;
    strict_1.default.deepEqual(offeredOn(paidHtml), []);
    strict_1.default.match(paidHtml, new RegExp(`data-composition-dataset="${ns}:dataset.bill_payments" data-resolution="ready"`, 'u'));
    strict_1.default.match(paidHtml, /VPAY-000001/u);
});
(0, node_test_1.default)('inventory valuation executes declared scoped dependencies, pages history and rechecks current policy', async () => {
    const f = await orderEntryWitness();
    const ns = f.ns;
    const scope = f.scopes[0];
    f.executor.pageLists = true;
    const header = f.executor.seed('goods_receipt', {
        [`${ns}:field.goods_receipt_state`]: `${ns}:option.goods_receipt_state_posted`,
    }, scope);
    const line = f.executor.seed('goods_receipt_line', {
        [`${ns}:field.goods_receipt_line_item_id`]: f.item,
        [`${ns}:field.goods_receipt_line_unit_id`]: 'EA',
        [`${ns}:field.goods_receipt_line_cost_status`]: `${ns}:option.goods_receipt_line_cost_status_known`,
        [`${ns}:field.goods_receipt_line_unit_cost`]: '5',
        [`${ns}:field.goods_receipt_line_currency`]: 'CAD',
    }, scope);
    const seedMovement = (company, sourceId, sourceLine, quantity, sourceType = 'goodsReceipt') => f.executor.seed('inventory_movement', Object.fromEntries(Object.entries({
        item_id: f.item,
        unit_id: 'EA',
        quantity_delta: quantity,
        effective_at: '2026-09-30T10:00:00.000Z',
        recorded_at: '2026-09-30T10:00:00.000Z',
        source_type: sourceType,
        source_id: sourceId,
        source_line: sourceLine,
        posting_role: `${ns}:option.inventory_posting_role_receipt`,
        reversal_of_movement_id: null,
    }).map(([key, value]) => [
        `${ns}:field.inventory_movement_${key}`,
        value,
    ])), company);
    seedMovement(scope, header, line, '2');
    // More than one history page, all unvalued, and another company's quantity.
    for (let i = 0; i < 100; i++)
        seedMovement(scope, (0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)(), '1', 'opening');
    seedMovement(f.scopes[1], (0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)(), '999', 'opening');
    const gateway = new semantic_query_gateway_js_1.SemanticQueryGateway(f.policy, f.executor, undefined, undefined, undefined, undefined, {
        'northstar.inventory:capability.valuation': (0, inventory_valuation_read_model_js_1.inventoryValuationReadModel)(),
    });
    const query = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(f.view, `${ns}:query.inventory_value_get`);
    const request = {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
            recordId: f.item,
            includeArchived: false,
            [query.legalEntityScope.operand.parameterId]: scope,
        },
    };
    const read = await gateway.invoke(f.view, request);
    strict_1.default.equal(read.records[0].values[`${ns}:metric.on_hand`], '102');
    strict_1.default.equal(read.records[0].values[`${ns}:metric.inventory_value`], 'CAD 10.00');
    strict_1.default.equal(read.records[0].values[`${ns}:metric.unvalued_quantity`], '100');
    strict_1.default.equal(f.executor.listReads.get(`${ns}:query.inventory_movement_list`), 2);
    f.deniedReads.add(`${ns}:permission.goods_receipt_line_read`);
    await strict_1.default.rejects(gateway.invoke(f.view, request), semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
});
(0, node_test_1.default)('PAYABLES (PY-G): each order line shows its three-way match as the read model states it, and a bill names and opens its order', async () => {
    const f = await orderEntryWitness(true);
    const ns = f.ns;
    const scope = f.scopes[0];
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const { order, lines: [billedAbove, unbilled, matched], } = seedPurchaseOrder(f, ['3', '4', '2']);
    // The match as the purchase-line read model states it, per line; one line
    // unstated, as a withheld bill read leaves it.
    const stated = new Map([
        [
            billedAbove,
            {
                received: '1',
                billed: '2',
                to_bill: '0',
                match_status: 'Billed above received',
            },
        ],
        [
            unbilled,
            {
                received: '4',
                billed: '1',
                to_bill: '3',
                match_status: 'Received, not billed',
            },
        ],
        [
            matched,
            { received: '2', billed: null, to_bill: null, match_status: null },
        ],
    ]);
    const gateways = statingGateways(f, {
        commercial: (key, record) => stated.get(record.recordId)?.[key] ?? null,
    });
    const orderPage = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, `/?${new URLSearchParams({
        surface: id('surface', 'purchase_order_detail'),
        record: order,
        [id('parameter', 'commercial_purchase_order_get_legal_entity_scope')]: scope,
    }).toString()}`, gateways);
    strict_1.default.equal(orderPage.statusCode, 200);
    const section = new RegExp(`<section id="${regexpText(id('dataset', 'purchasing_lines'))}"[\\s\\S]*?</section>`, 'u').exec(orderPage.html)?.[0];
    strict_1.default.ok(section, 'the Order lines section renders');
    // Billed and to bill are each line's supporting details (LOOK-1 round 3).
    for (const label of ['Billed', 'To bill'])
        strict_1.default.match(section, new RegExp(`<span class="composition-cell-label">${label}</span>`, 'u'));
    const row = (line) => new RegExp(`<tr[^>]*data-record-id="${regexpText(line)}"[^>]*>([\\s\\S]*?)</tr>`, 'u').exec(section)?.[1] ?? '';
    const cell = (line, label) => new RegExp(`<span class="composition-cell-label">${label}</span> ([^<]*)</span>`, 'u').exec(row(line))?.[1];
    // The match reads in the line's details.
    const match = (line) => /<span class="composition-cell-label">Match<\/span> ([^<]*)<\/span>/u.exec(row(line))?.[1];
    strict_1.default.equal(match(billedAbove), 'Billed above received');
    strict_1.default.equal(cell(billedAbove, 'Billed'), '2');
    strict_1.default.equal(cell(billedAbove, 'To bill'), '0');
    strict_1.default.equal(match(unbilled), 'Received, not billed');
    strict_1.default.equal(cell(unbilled, 'To bill'), '3');
    // Unstated is shown as unstated, never a zero or a guessed match.
    strict_1.default.equal(match(matched), '—');
    strict_1.default.equal(cell(matched, 'Billed'), '—');
    // Shown, never enforced: receiving is still offered on the line billed
    // above what arrived.
    strict_1.default.match(orderPage.html, new RegExp(`name="compositionAction" value="${regexpText(id('action', 'receive_lines_known'))}"`, 'u'));
    // The bill names its order through the stored relation and opens it.
    const bill = f.executor.seed('vendor_bill', {
        [id('field', 'vendor_bill_number')]: 'BILL-000007',
        [id('field', 'vendor_bill_state')]: id('option', 'vendor_bill_state_open'),
        [id('field', 'vendor_bill_bill_date')]: '2026-09-30T10:00:00.000Z',
        [id('field', 'vendor_bill_due_date')]: '2026-10-30T10:00:00.000Z',
        [id('field', 'vendor_bill_supplier_party_id')]: f.party,
        [id('field', 'vendor_bill_supplier_invoice_number')]: 'INV-5501',
        [id('field', 'vendor_bill_supplier_total')]: '59.88',
        [id('field', 'vendor_bill_currency')]: 'CAD',
        [id('field', 'vendor_bill_payment_terms')]: null,
        ...Object.fromEntries([
            'subtotal',
            'charges',
            'tax',
            'total',
            'paid_amount',
            'credited_amount',
            'balance',
        ].map((name) => [id('field', `vendor_bill_${name}`), '0'])),
        [id('relation', 'vendor_bill_order')]: order,
    }, scope);
    // Like the PostgreSQL provider: a stored relation is no value of a get,
    // and each relation a get is asked to state is resolved against the
    // governed compiled storage.
    const storage = await (0, governed_storage_target_js_1.governedStorageTarget)();
    const gets = [];
    const executor = {
        async execute(request) {
            const result = await f.executor.execute(request);
            if (request.definition.queryType !== 'get')
                return result;
            const args = asRecord(request.arguments);
            gets.push({ queryId: request.definition.queryId, ...args });
            const targets = (0, module_runtime_interpreter_js_1.relationTargetPlans)(storage, storage.entities.find((value) => value.entityId === request.definition.sourceEntityId), args.relationTargets);
            return {
                ...result,
                records: result.records.map((record) => ({
                    ...record,
                    values: Object.fromEntries(Object.entries(record.values).filter(([key]) => !key.includes(':relation.'))),
                    ...(targets.length
                        ? {
                            relationLabels: Object.fromEntries(targets.map((target) => [
                                target.relationId,
                                {
                                    label: null,
                                    recordId: record.values[target.relationId] ?? null,
                                },
                            ])),
                        }
                        : {}),
                })),
            };
        },
    };
    const billGateways = statingGateways(f, {}, executor);
    const billPath = `/?${new URLSearchParams({
        surface: id('surface', 'vendor_bill_detail'),
        record: bill,
        [id('parameter', 'bill_comparison_get_legal_entity_scope')]: scope,
    }).toString()}`;
    const fact = (html) => /<div(?: data-field-quiet)?><dt>Purchase order<\/dt><dd>([^<]*)<\/dd><\/div>/u.exec(html)?.[1];
    const page = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, billPath, billGateways);
    strict_1.default.equal(page.statusCode, 200);
    strict_1.default.equal(fact(page.html), 'PO-000042');
    // The bill's own get stated its order, the one relation the page names.
    strict_1.default.deepEqual(gets.find((read) => read.queryId === id('query', 'bill_comparison_get'))
        ?.relationTargets, [id('relation', 'vendor_bill_order')]);
    const href = /<a class="button" href="([^"]+)">Open purchase order<\/a>/u
        .exec(page.html)?.[1]
        ?.replaceAll('&amp;', '&');
    strict_1.default.ok(href);
    const target = new URL(href, 'http://fixture.local');
    strict_1.default.equal(target.searchParams.get('surface'), id('surface', 'purchase_order_detail'));
    strict_1.default.equal(target.searchParams.get('record'), order);
    strict_1.default.equal(target.searchParams.get(id('parameter', 'commercial_purchase_order_get_legal_entity_scope')), scope);
    // Current policy decides the label on every request: withheld, the fact
    // says so (SHARED-LISTS-2) and the bill still serves.
    f.deniedReads.add(id('permission', 'purchase_order_read'));
    const withheld = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, billPath, billGateways);
    strict_1.default.equal(withheld.statusCode, 200);
    strict_1.default.equal(fact(withheld.html), 'not shown to you');
    strict_1.default.match(withheld.html, /BILL-000007/u);
    strict_1.default.doesNotMatch(withheld.html, /PO-000042/u);
    f.deniedReads.delete(id('permission', 'purchase_order_read'));
});
(0, node_test_1.default)('SHARED-LISTS-2: lines whose product may not be named are shown and say so; the tasks on them and the printed order stay refused', async () => {
    const f = await orderEntryWitness(true);
    const id = (kind, local) => `${f.ns}:${kind}.${local}`;
    const { order, lines: [line], } = seedPurchaseOrder(f, ['3']);
    const gateways = statingGateways(f, { commercial: () => '1' });
    const parameters = {
        surface: id('surface', 'purchase_order_detail'),
        record: order,
        [id('parameter', 'commercial_purchase_order_get_legal_entity_scope')]: f.scopes[0],
    };
    const open = (more = {}) => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, `/?${new URLSearchParams({ ...parameters, ...more }).toString()}`, gateways);
    const receive = `name="compositionAction" value="${id('action', 'receive_lines_known')}"`;
    const named = await open();
    strict_1.default.match(named.html, /Readable product/u);
    strict_1.default.ok(named.html.includes(receive));
    f.deniedReads.add(id('permission', 'item_read'));
    const page = await open();
    strict_1.default.equal(page.statusCode, 200);
    const section = new RegExp(`<section id="${regexpText(id('dataset', 'purchasing_lines'))}"[\\s\\S]*?</section>`, 'u').exec(page.html)?.[0];
    strict_1.default.ok(section, 'the lines did not load');
    strict_1.default.ok(section.includes(`data-record-id="${line}"`), 'no line is shown');
    strict_1.default.match(section, /not shown to you/u);
    strict_1.default.doesNotMatch(page.html, /Readable product/u);
    strict_1.default.ok(!page.html.includes(f.item), 'the page shows the product ID');
    strict_1.default.ok(!page.html.includes(receive), 'a task on lines the person cannot name is offered');
    // Sent anyway, the task is refused before anything is written.
    const calls = f.executor.calls.length;
    const forced = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, `/?${new URLSearchParams(parameters).toString()}`, { compositionAction: id('action', 'receive_lines_known') }, gateways);
    strict_1.default.match(forced.html, /COMPOSITION_TASK_UNAVAILABLE/u);
    strict_1.default.equal(f.executor.calls.length, calls);
    const printed = await open({ print: 'document' });
    strict_1.default.doesNotMatch(printed.html, /data-print-document/u);
    f.deniedReads.delete(id('permission', 'item_read'));
    strict_1.default.match((await open()).html, /Readable product/u);
});
(0, node_test_1.default)('INVENTORY-PARITY: the item page lists the stock and movements of one company by the item field, picks the company like an entry and re-authorizes every read', async () => {
    const f = await orderEntryWitness();
    const ns = f.ns;
    const [scope, foreign] = f.scopes;
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const field = (local) => id('field', local);
    const parameter = id('parameter', 'posted_stock_balance_list_legal_entity_scope');
    // An item and two locations as the providers return them: every field
    // their gets and lists select.
    const item = f.executor.seed('item', {
        [field('item_sku')]: 'VEST-M',
        [field('item_name')]: 'Safety vest (medium)',
        [field('item_description')]: null,
        [field('item_base_unit')]: 'EA',
        [field('item_price_cad')]: '24.5',
        [field('item_price_usd')]: null,
        [field('item_price_eur')]: null,
        // REPLENISHMENT: unset, as an item saved before them reads.
        [field('item_reorder_point')]: null,
        [field('item_reorder_up_to')]: null,
        [field('item_preferred_location_id')]: null,
        [field('item_standard_cost_cad')]: null,
        [field('item_standard_cost_usd')]: null,
        [field('item_standard_cost_eur')]: null,
        // CATALOG-EXTRAS: as PostgreSQL stores them unless set: their defaults.
        [field('item_inventory_policy')]: id('option', 'item_inventory_policy_stocked'),
        [field('item_reorder_rule')]: id('option', 'item_reorder_rule_manual'),
    });
    const location = (code) => f.executor.seed('location', {
        [field('location_code')]: code,
        [field('location_name')]: `${code} warehouse`,
        [field('location_type')]: id('option', 'warehouse'),
        // LOCATIONS: usable, as a location saved before its status reads.
        [field('location_status')]: id('option', 'location_status_usable'),
        [field('location_status_reason')]: null,
        [field('location_status_changed_at')]: null,
    });
    const main = location('CAL-WH');
    const overflow = location('VAN-WH');
    const balance = (itemId, locationId, quantity, company = scope) => f.executor.seed('posted_stock_balance', {
        [field('posted_stock_balance_item_id')]: itemId,
        [field('posted_stock_balance_location_id')]: locationId,
        [field('posted_stock_balance_posted_quantity')]: quantity,
        [field('posted_stock_balance_unit_id')]: 'EA',
    }, company);
    const mainStock = balance(item, main, '13.000000000000000000');
    const overflowStock = balance(item, overflow, '6.000000000000000000');
    balance(f.item, main, '99.000000000000000000');
    const foreignStock = balance(item, main, '7.000000000000000000', foreign);
    // Reservations with the balances the fulfillment projection keeps: what
    // is left on each. A released reservation holds nothing; a draft has no
    // balance yet; another item's reservation is not this item's.
    const reservation = (locationId, state, remaining, itemId = item) => {
        const reservationId = f.executor.seed('reservation', {
            [field('reservation_number')]: `RSV-${(0, node_crypto_1.randomUUID)()}`,
            [field('reservation_state')]: id('option', `reservation_state_${state}`),
            [field('reservation_item_id')]: itemId,
            [field('reservation_location_id')]: locationId,
            [field('reservation_quantity')]: '3',
            [field('reservation_unit_id')]: 'EA',
            [field('reservation_reason')]: null,
        }, scope);
        if (remaining === null)
            return;
        const balanceId = (0, fulfillment_js_1.fulfillmentProjectionIdentity)(f.view, scope, 'reservation', reservationId);
        f.executor.rows.set(balanceId, {
            archived: false,
            entityId: id('entity', 'reservation_balance'),
            recordId: balanceId,
            revision: 1,
            values: {
                [field('reservation_balance_remaining_quantity')]: remaining,
                [field('reservation_balance_unit_id')]: 'EA',
            },
        });
        f.executor.owners.set(balanceId, scope);
    };
    reservation(main, 'partially_consumed', '1');
    reservation(main, 'released', '0');
    reservation(overflow, 'draft', null);
    reservation(main, 'active', '5', f.item);
    // Movements, newest first as the list is asked for them.
    const movement = (effective, role, locationId, delta, source, reason, itemId = item, company = scope) => f.executor.seed('inventory_movement', {
        [field('inventory_movement_item_id')]: itemId,
        [field('inventory_movement_location_id')]: locationId,
        [field('inventory_movement_effective_at')]: effective,
        [field('inventory_movement_recorded_at')]: effective,
        [field('inventory_movement_posting_role')]: id('option', `inventory_posting_role_${role}`),
        [field('inventory_movement_quantity_delta')]: delta,
        [field('inventory_movement_unit_id')]: 'EA',
        [field('inventory_movement_source_type')]: source,
        [field('inventory_movement_reason_code')]: reason,
    }, company);
    const shipped = movement('2026-09-29T15:00:00.000Z', 'shipment', main, '-2.000000000000000000', 'shipment', 'SHIP');
    movement('2026-09-29T14:00:00.000Z', 'receipt', main, '5.000000000000000000', 'goodsReceipt', 'RECEIVE');
    movement('2026-09-29T13:00:00.000Z', 'adjustment', overflow, '6.000000000000000000', 'test', 'SETUP');
    movement('2026-09-29T12:00:00.000Z', 'adjustment', main, '10.000000000000000000', 'test', 'SETUP');
    movement('2026-09-29T11:00:00.000Z', 'adjustment', main, '99.000000000000000000', 'test', 'OTHER-ITEM', f.item);
    const foreignMovement = movement('2026-09-29T10:00:00.000Z', 'adjustment', main, '7.000000000000000000', 'test', 'FOREIGN', item, foreign);
    // The fulfillment read model the product registers, over this storage.
    const readModels = {
        'northstar.sales:capability.fulfillment': fulfillment_read_model_js_1.fulfillmentReadModel,
        'northstar.sales:capability.commercial': async ({ result, }) => result,
    };
    const gateways = (executor = f.executor) => ({
        ...f.gateways,
        queryGateway: new semantic_query_gateway_js_1.SemanticQueryGateway(f.policy, executor, undefined, undefined, undefined, undefined, readModels),
    });
    const page = (parameters = {}) => `/?${new URLSearchParams({
        surface: id('surface', 'item_detail'),
        record: item,
        ...parameters,
    }).toString()}`;
    const escaped = (value) => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    const section = (html, local) => new RegExp(`<section id="${escaped(id('dataset', `item_${local}`))}"[\\s\\S]*?</section>`, 'u').exec(html)?.[0] ?? '';
    const rows = (html, local) => [
        ...section(html, local).matchAll(/<tr data-compact-card="true" data-presented-row="true" data-record-id="([^"]+)"[^>]*>([\s\S]*?)<\/tr>/gu),
    ].map((match) => ({
        recordId: match[1],
        cells: Object.fromEntries([
            ...match[2].matchAll(/<td data-column-label="([^"]+)"[^>]*>([\s\S]*?)<\/td>/gu),
        ].map((cell) => [cell[1], (0, visible_text_js_1.visibleText)(cell[2])])),
    }));
    const reads = (queryLocal) => f.policy.calls.filter((call) => call.decisionInput.kind ===
        'registeredSemanticQueryPolicyInput' &&
        call.decisionInput.queryId ===
            id('query', queryLocal) &&
        // CLOSED-WORDS-1: the menu asks whether the list may be opened at all;
        // that names a company and reads nothing.
        Object.keys(call.decisionInput.arguments).join() !== 'legalEntityId');
    // Two authorized companies and no choice yet: the item and the company bar
    // show, and each company-owned section asks for the company.
    const unchosen = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, page(), gateways());
    strict_1.default.equal(unchosen.statusCode, 200);
    strict_1.default.match(unchosen.html, /<h1>Safety vest \(medium\)<\/h1>/u);
    strict_1.default.match(unchosen.html, new RegExp(`data-scope-parameter-id="${escaped(parameter)}"`, 'u'));
    for (const local of ['stock', 'movements'])
        strict_1.default.match(section(unchosen.html, local), /data-resolution="failed"[\s\S]*data-message="QUERY_LEGAL_ENTITY_SCOPE_REQUIRED"/u);
    strict_1.default.equal(reads('item_stock_positions').length, 0);
    strict_1.default.equal(reads('inventory_movement_list').length, 0);
    // The chosen company: its stock at each location, reserved and available,
    // and its movements of this item, newest first.
    const chosen = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, page({ [parameter]: scope }), gateways());
    strict_1.default.equal(chosen.statusCode, 200);
    strict_1.default.deepEqual(rows(chosen.html, 'stock'), [
        {
            recordId: mainStock,
            cells: {
                Location: 'CAL-WH',
                Status: 'Usable',
                'On hand': '13',
                Reserved: '1',
                Available: '12',
                Unit: 'EA',
            },
        },
        {
            recordId: overflowStock,
            cells: {
                Location: 'VAN-WH',
                Status: 'Usable',
                'On hand': '6',
                Reserved: '0',
                Available: '6',
                Unit: 'EA',
            },
        },
    ]);
    const movements = rows(chosen.html, 'movements');
    strict_1.default.deepEqual(movements.map((row) => [
        row.cells.Role,
        row.cells.Location,
        row.cells.Change,
        row.cells.Source,
        row.cells.Reason,
    ]), [
        ['shipment', 'CAL-WH', '-2', 'shipment', 'SHIP'],
        ['receipt', 'CAL-WH', '5', 'goodsReceipt', 'RECEIVE'],
        ['adjustment', 'VAN-WH', '6', 'test', 'SETUP'],
        ['adjustment', 'CAL-WH', '10', 'test', 'SETUP'],
    ]);
    strict_1.default.equal(movements[0].recordId, shipped);
    strict_1.default.match(movements[0].cells.Date, /Sep 29, 2026.*UTC/u);
    strict_1.default.doesNotMatch(chosen.html, /OTHER-ITEM|FOREIGN/u);
    strict_1.default.ok(!chosen.html.includes(foreignStock));
    // The item's own facts: its unit and prices as money.
    strict_1.default.match(chosen.html, /<dt>Base unit<\/dt><dd>EA<\/dd>/u);
    strict_1.default.match(chosen.html, /<dt>Price \(CAD\)<\/dt><dd>24\.50<\/dd>/u);
    // The bar offers each company on this same item and marks the chosen one;
    // navigation carries the choice to the company's Lists.
    const bar = /<nav class="workspace-context-bar"[\s\S]*?<\/nav>/u.exec(chosen.html)?.[0] ?? '';
    const offered = [
        ...bar.matchAll(/href="([^"]+)" data-legal-entity-id="([^"]+)"([^>]*)>/gu),
    ].map((match) => {
        const url = new URL(match[1], 'http://x');
        return [
            match[2],
            url.searchParams.get('surface'),
            url.searchParams.get('record'),
            url.searchParams.get(parameter),
            match[3].includes('aria-current="true"'),
        ];
    });
    strict_1.default.deepEqual(offered, [
        [scope, id('surface', 'item_detail'), item, scope, true],
        [foreign, id('surface', 'item_detail'), item, foreign, false],
    ]);
    strict_1.default.match(chosen.html, new RegExp(`href="/\\?surface=${escaped(encodeURIComponent(id('surface', 'posted_stock_balance_list')))}&${escaped(encodeURIComponent(parameter))}=${scope}"`, 'u'));
    // Each dataset read passed current policy with its field scope, its sort
    // and the chosen company -- never a broader read filtered afterwards.
    for (const [queryLocal, fieldLocal, sort] of [
        [
            'item_stock_positions',
            'posted_stock_balance_item_id',
            [
                {
                    fieldId: field('posted_stock_balance_posted_quantity'),
                    direction: 'descending',
                },
            ],
        ],
        [
            'inventory_movement_list',
            'inventory_movement_item_id',
            [
                {
                    fieldId: field('inventory_movement_effective_at'),
                    direction: 'descending',
                },
                {
                    fieldId: field('inventory_movement_recorded_at'),
                    direction: 'descending',
                },
            ],
        ],
    ]) {
        const [call] = reads(queryLocal);
        strict_1.default.ok(call, queryLocal);
        const args = call.decisionInput.arguments;
        strict_1.default.deepEqual(args.list.fieldFilters, [
            { fieldId: field(fieldLocal), value: item },
        ]);
        strict_1.default.deepEqual(args.list.sort, sort);
        strict_1.default.equal(args[id('parameter', `${queryLocal}_legal_entity_scope`)], scope);
    }
    // The last company chosen is the default; another company shows its own.
    const remembered = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, page(), gateways());
    strict_1.default.equal(remembered.statusCode, 303);
    strict_1.default.equal(new URL(remembered.location, 'http://x').searchParams.get(parameter), scope);
    strict_1.default.equal(new URL(remembered.location, 'http://x').searchParams.get('record'), item);
    const other = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, page({ [parameter]: foreign }), gateways());
    strict_1.default.deepEqual(rows(other.html, 'stock').map((row) => [
        row.recordId,
        row.cells['On hand'],
        row.cells.Reserved,
        row.cells.Available,
    ]), [[foreignStock, '7', '0', '7']]);
    strict_1.default.deepEqual(rows(other.html, 'movements').map((row) => row.recordId), [foreignMovement]);
    strict_1.default.equal(new URL((await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, page(), gateways()))
        .location, 'http://x').searchParams.get(parameter), foreign);
    // A company outside the offered set is refused by name.
    const invalid = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, page({ [parameter]: (0, node_crypto_1.randomUUID)() }), gateways());
    strict_1.default.equal(invalid.statusCode, 422);
    strict_1.default.match(invalid.html, /WORKSPACE_COMPANY_UNAVAILABLE/u);
    // With one authorized company, it is picked whatever was chosen before.
    f.allowed.delete(foreign);
    const single = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, page(), gateways());
    strict_1.default.equal(single.statusCode, 303);
    strict_1.default.equal(new URL(single.location, 'http://x').searchParams.get(parameter), scope);
    f.allowed.add(foreign);
    // Current authority on every read: without reservation read the stock is
    // refused by the reservation query's name, never shown as unreserved, and
    // the movements still show; without movement read, the reverse.
    f.deniedReads.add(id('permission', 'reservation_read'));
    const withoutReservations = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, page({ [parameter]: scope }), gateways());
    strict_1.default.match(section(withoutReservations.html, 'stock'), /data-resolution="failed"[\s\S]*data-message="COMPOSITION_CHILD_FAILED"/u);
    strict_1.default.equal(rows(withoutReservations.html, 'stock').length, 0);
    strict_1.default.equal(rows(withoutReservations.html, 'movements').length, 4);
    const refused = await gateways()
        .queryGateway.invoke(f.view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: id('query', 'item_stock_positions'),
        arguments: {
            includeArchived: false,
            [id('parameter', 'item_stock_positions_legal_entity_scope')]: scope,
            list: {
                cursor: null,
                fieldFilters: [
                    { fieldId: field('posted_stock_balance_item_id'), value: item },
                ],
                matchMode: 'substring',
                pageSize: 10,
                relationLabels: [],
                schemaVersion: 'northstar.shared-list-query/v1',
                search: '',
                sort: [],
            },
        },
    })
        .then(() => null, (error) => error);
    strict_1.default.ok(refused instanceof semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
    strict_1.default.equal(refused.queryId, id('query', 'workspace_stock_reservations'));
    f.deniedReads.delete(id('permission', 'reservation_read'));
    f.deniedReads.add(id('permission', 'inventory_movement_read'));
    const withoutMovements = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, page({ [parameter]: scope }), gateways());
    strict_1.default.match(section(withoutMovements.html, 'movements'), /data-resolution="failed"[\s\S]*data-message="COMPOSITION_CHILD_FAILED"/u);
    strict_1.default.equal(rows(withoutMovements.html, 'stock').length, 2);
    f.deniedReads.delete(id('permission', 'inventory_movement_read'));
    // An executor that ignores the field scope answers every item's rows
    // without echoing it: each section is refused, never shown as this item's.
    const ignoring = {
        async execute(request) {
            if (!request.list?.query.fieldFilters)
                return f.executor.execute(request);
            const { fieldFilters: _ignored, ...query } = request.list.query;
            void _ignored;
            return f.executor.execute({
                ...request,
                list: { ...request.list, query },
            });
        },
    };
    const broad = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, page({ [parameter]: scope }), gateways(ignoring));
    strict_1.default.equal(broad.statusCode, 200);
    for (const local of ['stock', 'movements']) {
        strict_1.default.match(section(broad.html, local), /data-resolution="failed"[\s\S]*data-message="COMPOSITION_CHILD_FAILED"/u);
        strict_1.default.equal(rows(broad.html, local).length, 0);
    }
    strict_1.default.doesNotMatch(broad.html, /OTHER-ITEM|>99</u);
});
(0, node_test_1.default)('INVENTORY-PARITY: a stock document is entered in the shared editor; its first save writes the draft state and names the document as its own posting source, and nothing later rewrites them', async () => {
    const f = await orderEntryWitness();
    const ns = f.ns;
    const scope = f.scopes[0];
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const field = (local) => id('field', local);
    const location = (code, name) => f.executor.seed('location', {
        [field('location_code')]: code,
        [field('location_name')]: name,
        [field('location_type')]: id('option', 'warehouse'),
    });
    const main = location('CAL-WH', 'Calgary warehouse');
    location('VAN-WH', 'Vancouver warehouse');
    const form = f.surfaces.find((value) => value.surfaceId === id('surface', 'inventory_transaction_form'));
    strict_1.default.ok(form.documentEditor, 'the stock document form is the editor');
    const url = new URL(`http://fixture.local/?surface=${encodeURIComponent(form.surfaceId)}&${encodeURIComponent(id('parameter', 'inventory_transaction_get_legal_entity_scope'))}=${scope}`);
    const open = () => (0, document_editor_js_1.documentEditor)(f.view, form, f.surfaces, url, scope, f.gateways);
    const post = (rendered, action, values = {}) => (0, document_editor_js_1.documentEditor)(f.view, form, f.surfaces, url, scope, f.gateways, {
        draftSession: hiddenValue(rendered.slots.keyFacts, 'draftSession'),
        draftVersion: hiddenValue(rendered.slots.keyFacts, 'draftVersion'),
        draftAction: action,
        ...values,
    });
    const page = (rendered) => Object.values(rendered.slots).join('');
    // Every offered control, as an operator fills a damaged-stock adjustment:
    // two units taken from the Calgary warehouse.
    const entered = {
        inventory_transaction_type: id('option', 'inventory_transaction_type_adjustment'),
        inventory_transaction_reason_code: 'DAMAGED',
        inventory_transaction_reason_narrative: 'Forklift damage',
        inventory_transaction_effective_at: '2026-09-30T00:00',
        inventory_transaction_line_item_id: f.item,
        inventory_transaction_line_from_location_id: main,
        inventory_transaction_line_to_location_id: '',
        inventory_transaction_line_quantity: '-2',
    };
    const fill = (rendered, changed = {}) => {
        const result = {};
        for (const match of page(rendered).matchAll(/name="(draft:[^"]+)"/g)) {
            const local = match[1].split(':field.')[1];
            result[match[1]] = changed[local] ?? entered[local] ?? '';
        }
        return result;
    };
    const editor = (await open());
    const html = page(editor);
    strict_1.default.match(html, /<legend>Stock document<\/legend>/u);
    strict_1.default.match(html, /Saving keeps the document as a draft; stock does not change until you post it\./u);
    // Of the stored types only an adjustment or a transfer is offered, the
    // adjustment first; the reasons include opening stock.
    const type = new RegExp(`<select[^>]*name="draft:[^"]+:${field('inventory_transaction_type').replaceAll('.', '\\.')}"[^>]*>([\\s\\S]*?)</select>`, 'u').exec(html)?.[1];
    strict_1.default.deepEqual([...(type ?? '').matchAll(/<option value="([^"]*)"( selected)?>/gu)].map((option) => [option[1], option[2] === ' selected']), [
        [id('option', 'inventory_transaction_type_adjustment'), true],
        [id('option', 'inventory_transaction_type_transfer'), false],
    ]);
    strict_1.default.match(html, /<option value="OPENING">Opening stock<\/option>/u);
    // The number is the server's, and the state and source are the editor's
    // own: none of them is a control.
    for (const local of [
        'inventory_transaction_number',
        'inventory_transaction_state',
        'inventory_transaction_source_type',
        'inventory_transaction_source_id',
        'inventory_transaction_recorded_at',
        'inventory_transaction_actor_id',
    ])
        strict_1.default.doesNotMatch(html, new RegExp(`name="draft:[^"]+:${field(local)}"`));
    const headerId = new RegExp(`name="draft:([^:"]+):${field('inventory_transaction_type').replaceAll('.', '\\.')}"`, 'u').exec(html)[1];
    // A forged number, state, source or actor rides along and is ignored.
    const saved = (await post(editor, 'save', {
        ...fill(editor),
        [`draft:${headerId}:${field('inventory_transaction_number')}`]: 'STK-FORGED',
        [`draft:${headerId}:${field('inventory_transaction_state')}`]: id('option', 'inventory_transaction_state_posted'),
        [`draft:${headerId}:${field('inventory_transaction_source_id')}`]: 'forged',
        [`draft:${headerId}:${field('inventory_transaction_actor_id')}`]: 'forged',
    }));
    strict_1.default.equal(saved.statusCode, 303);
    const recordId = new URL(saved.location, 'http://fixture.local').searchParams.get('record');
    strict_1.default.equal(recordId, headerId);
    const [create, line] = f.executor.calls;
    strict_1.default.equal(create.definition.operationId, id('operation', 'inventory_transaction_create'));
    const created = asRecord(create.input);
    strict_1.default.equal(created.recordId, recordId);
    strict_1.default.equal(created.legalEntityId, scope);
    // When and by whom it was first recorded: the save's instant and the
    // saving principal, never typed.
    const { [field('inventory_transaction_recorded_at')]: recordedAt, ...firstSave } = asRecord(created.values);
    strict_1.default.match(String(recordedAt), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u);
    strict_1.default.deepEqual(firstSave, {
        [field('inventory_transaction_type')]: id('option', 'inventory_transaction_type_adjustment'),
        [field('inventory_transaction_reason_code')]: 'DAMAGED',
        [field('inventory_transaction_reason_narrative')]: 'Forklift damage',
        [field('inventory_transaction_effective_at')]: '2026-09-30T00:00:00.000Z',
        [field('inventory_transaction_state')]: id('option', 'inventory_transaction_state_draft'),
        [field('inventory_transaction_source_type')]: 'inventoryTransaction',
        [field('inventory_transaction_source_id')]: recordId,
        [field('inventory_transaction_actor_id')]: (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(f.view).principalId,
    });
    // The line: the product, where the stock comes from, the signed quantity,
    // the product's own unit and the next line number, under this document.
    const lineInput = asRecord(line.input);
    strict_1.default.deepEqual(asRecord(lineInput.values), {
        [field('inventory_transaction_line_item_id')]: f.item,
        [field('inventory_transaction_line_from_location_id')]: main,
        [field('inventory_transaction_line_to_location_id')]: null,
        [field('inventory_transaction_line_quantity')]: '-2',
        [field('inventory_transaction_line_unit_id')]: 'EA',
        [field('inventory_transaction_line_line_number')]: '1',
        // LOT-SERIAL-2: this product is not followed by number, so none was typed.
        [field('inventory_transaction_line_tracking_number')]: null,
    });
    strict_1.default.deepEqual(lineInput.relations, {
        [id('relation', 'inventory_transaction_line_transaction')]: recordId,
    });
    strict_1.default.equal(f.executor.calls.length, 2);
    // Reopened, the draft updates only what changed: the create values are
    // never sent again, so the document stays its own posting source.
    url.searchParams.set('record', recordId);
    const reopened = (await open());
    const updated = (await post(reopened, 'save', fill(reopened, {
        inventory_transaction_reason_narrative: 'Forklift damage, bay 4',
    })));
    strict_1.default.equal(updated.statusCode, 303);
    strict_1.default.equal(f.executor.calls.length, 3);
    strict_1.default.deepEqual(asRecord(asRecord(f.executor.calls[2].input).patch), {
        [field('inventory_transaction_type')]: id('option', 'inventory_transaction_type_adjustment'),
        [field('inventory_transaction_reason_code')]: 'DAMAGED',
        [field('inventory_transaction_reason_narrative')]: 'Forklift damage, bay 4',
        [field('inventory_transaction_effective_at')]: '2026-09-30T00:00:00.000Z',
    });
    const stored = f.executor.rows.get(recordId);
    strict_1.default.equal(stored.values[field('inventory_transaction_source_id')], recordId);
    // Once posted, the document is no longer editable here.
    f.executor.rows.set(recordId, {
        ...stored,
        values: {
            ...stored.values,
            [field('inventory_transaction_state')]: id('option', 'inventory_transaction_state_posted'),
        },
    });
    const locked = (await open());
    strict_1.default.equal(locked.statusCode, 422);
    strict_1.default.match(locked.html, /DRAFT_EDITOR_LOCKED/u);
});
(0, node_test_1.default)('INVENTORY-PARITY: a new stock document is dated the instant it opens, not midnight, and a save that keeps that date sends it (ruling INV-A)', async () => {
    const f = await orderEntryWitness();
    const ns = f.ns;
    const scope = f.scopes[0];
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const field = (local) => id('field', local);
    const main = f.executor.seed('location', {
        [field('location_code')]: 'CAL-WH',
        [field('location_name')]: 'Calgary warehouse',
        [field('location_type')]: id('option', 'warehouse'),
    });
    const form = f.surfaces.find((value) => value.surfaceId === id('surface', 'inventory_transaction_form'));
    const url = new URL(`http://fixture.local/?surface=${encodeURIComponent(form.surfaceId)}&${encodeURIComponent(id('parameter', 'inventory_transaction_get_legal_entity_scope'))}=${scope}`);
    // The request clock: an afternoon instant, with milliseconds.
    const gateways = {
        ...f.gateways,
        clock: () => new Date('2026-09-30T14:03:27.456Z'),
    };
    const editor = (await (0, document_editor_js_1.documentEditor)(f.view, form, f.surfaces, url, scope, gateways));
    const html = Object.values(editor.slots).join('');
    const effective = new RegExp(`<input type="datetime-local"[^>]*name="draft:[^"]+:${field('inventory_transaction_effective_at').replaceAll('.', '\\.')}" value="([^"]*)"`, 'u').exec(html);
    // Now, to the second its control shows -- not midnight, which would date a
    // document that takes stock before the stock that arrived this morning.
    strict_1.default.equal(effective?.[1], '2026-09-30T14:03:27');
    // Saved with that date as shown: the create sends the same instant.
    const entered = {
        inventory_transaction_effective_at: effective[1],
        inventory_transaction_type: id('option', 'inventory_transaction_type_adjustment'),
        inventory_transaction_reason_code: 'DAMAGED',
        inventory_transaction_reason_narrative: 'Forklift damage',
        inventory_transaction_line_item_id: f.item,
        inventory_transaction_line_from_location_id: main,
        inventory_transaction_line_quantity: '-2',
    };
    const submission = {};
    for (const match of html.matchAll(/name="(draft:[^"]+)"/g))
        submission[match[1]] = entered[match[1].split(':field.')[1]] ?? '';
    const saved = (await (0, document_editor_js_1.documentEditor)(f.view, form, f.surfaces, url, scope, gateways, {
        draftSession: hiddenValue(editor.slots.keyFacts, 'draftSession'),
        draftVersion: hiddenValue(editor.slots.keyFacts, 'draftVersion'),
        draftAction: 'save',
        ...submission,
    }));
    strict_1.default.equal(saved.statusCode, 303);
    const create = f.executor.calls.find((call) => call.definition.operationId ===
        id('operation', 'inventory_transaction_create'));
    strict_1.default.equal(asRecord(asRecord(create.input).values)[field('inventory_transaction_effective_at')], '2026-09-30T14:03:27.000Z');
});
(0, node_test_1.default)('REPLENISHMENT: Stock by item and the Buying worklist add up each item in one company in the statement, keep a band per tab and refuse a denied figure query by its name', async () => {
    const f = await orderEntryWitness();
    const ns = f.ns;
    const [scope, foreign] = f.scopes;
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const field = (local) => id('field', local);
    const relation = (local) => id('relation', local);
    const stockList = id('surface', 'item_stock_list');
    const buyingList = id('surface', 'item_buying_list');
    const parameter = (list) => id('parameter', `${list}_legal_entity_scope`);
    // Items as the providers return them: every field their lists select.
    const item = (sku, name, reorderPoint, reorderUpTo) => f.executor.seed('item', {
        [field('item_sku')]: sku,
        [field('item_name')]: name,
        [field('item_description')]: null,
        [field('item_base_unit')]: 'EA',
        [field('item_price_cad')]: null,
        [field('item_price_usd')]: null,
        [field('item_price_eur')]: null,
        [field('item_reorder_point')]: reorderPoint,
        [field('item_reorder_up_to')]: reorderUpTo,
        [field('item_preferred_location_id')]: null,
        [field('item_standard_cost_cad')]: '12.5',
        [field('item_standard_cost_usd')]: null,
        [field('item_standard_cost_eur')]: null,
        [field('item_inventory_policy')]: id('option', 'item_inventory_policy_stocked'),
        [field('item_reorder_rule')]: id('option', 'item_reorder_rule_manual'),
    });
    const valve = item('VALVE-10', 'Valve', '10', '40');
    const bolt = item('BOLT-20', 'Bolt', '5', null);
    const nut = item('NUT-30', 'Nut', null, null);
    // Every row here sits at a usable location (LOCATIONS): its stock is usable
    // and what is left of it available.
    const warehouse = f.executor.seed('location', {
        [field('location_code')]: 'WH-1',
        [field('location_name')]: 'Main warehouse',
        [field('location_type')]: id('option', 'warehouse'),
        [field('location_status')]: id('option', 'location_status_usable'),
        [field('location_status_reason')]: null,
        [field('location_status_changed_at')]: null,
    });
    const balance = (itemId, quantity, company = scope) => f.executor.seed('posted_stock_balance', {
        [field('posted_stock_balance_item_id')]: itemId,
        [field('posted_stock_balance_location_id')]: warehouse,
        [field('posted_stock_balance_posted_quantity')]: quantity,
        [field('posted_stock_balance_unit_id')]: 'EA',
    }, company);
    balance(valve, '8');
    balance(valve, '4');
    balance(valve, '50', foreign);
    balance(bolt, '2');
    balance(nut, '100');
    // What each reservation still holds: a released one nothing, a draft one
    // has no balance yet.
    const reservation = (itemId, state, remaining) => {
        const reservationId = f.executor.seed('reservation', {
            [field('reservation_number')]: `RSV-${(0, node_crypto_1.randomUUID)()}`,
            [field('reservation_state')]: id('option', `reservation_state_${state}`),
            [field('reservation_item_id')]: itemId,
            [field('reservation_location_id')]: warehouse,
            [field('reservation_quantity')]: '3',
            [field('reservation_unit_id')]: 'EA',
            [field('reservation_reason')]: null,
        }, scope);
        if (remaining !== null)
            f.executor.seed('reservation_balance', {
                [field('reservation_balance_remaining_quantity')]: remaining,
                [field('reservation_balance_unit_id')]: 'EA',
                [relation('reservation_balance_reservation')]: reservationId,
            }, scope);
    };
    reservation(valve, 'active', '3');
    reservation(valve, 'released', '0');
    reservation(valve, 'draft', null);
    // Purchase orders: a line points at its order, a received row at its line.
    const supplier = (name) => f.executor.seedParty({ [field('party_name')]: name }, ['supplier']);
    const acme = supplier('Acme Supply');
    const brightway = supplier('Brightway Parts');
    const cobalt = supplier('Cobalt Trading');
    const purchase = (state, supplierId, ordered, lines, company = scope) => {
        const orderId = f.executor.seed('purchase_order', {
            [field('purchase_order_number')]: `PO-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`,
            [field('purchase_order_supplier_party_id')]: supplierId,
            [field('purchase_order_order_date')]: ordered,
            [field('purchase_order_currency')]: 'CAD',
            [id('derived_state_field', 'machine.purchase_order_lifecycle')]: id('state', `purchase_order_${state}`),
        }, company);
        for (const [itemId, quantity, received] of lines) {
            const lineId = f.executor.seed('purchase_order_line', {
                [field('purchase_order_line_item_id')]: itemId,
                [field('purchase_order_line_ordered_quantity')]: quantity,
                [relation('purchase_order_line_order')]: orderId,
            }, company);
            if (received !== '0')
                f.executor.seed('purchase_order_received', {
                    [field('purchase_order_received_received_quantity')]: received,
                    [relation('purchase_order_received_order_line')]: lineId,
                }, company);
        }
    };
    // Incoming is what released orders still have to receive, line by line:
    // 10 - 4, and nothing from a line received beyond its order.
    purchase('released', acme, '2026-09-20T09:00:00.000Z', [
        [valve, '10', '4'],
        [valve, '3', '5'],
    ]);
    // A closed order adds nothing incoming but names the latest supplier; a
    // draft, however recent, does neither.
    purchase('closed', brightway, '2026-09-25T09:00:00.000Z', [
        [valve, '5', '5'],
    ]);
    purchase('draft', cobalt, '2026-09-28T09:00:00.000Z', [[valve, '20', '0']]);
    purchase('released', cobalt, '2026-09-29T09:00:00.000Z', [[valve, '30', '0']], foreign);
    // Open demand is what confirmed sales orders still have to ship.
    const sale = (state, lines, company = scope) => {
        const orderId = f.executor.seed('sales_order', {
            [field('sales_order_number')]: `SO-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`,
            [field('sales_order_customer_party_id')]: f.party,
            [field('sales_order_currency')]: 'CAD',
            [id('derived_state_field', 'machine.sales_order_lifecycle')]: id('state', `sales_order_${state}`),
        }, company);
        for (const [itemId, quantity, shipped] of lines) {
            const lineId = f.executor.seed('sales_order_line', {
                [field('sales_order_line_item_id')]: itemId,
                [field('sales_order_line_ordered_quantity')]: quantity,
                [relation('sales_order_line_order')]: orderId,
            }, company);
            if (shipped !== '0')
                f.executor.seed('sales_order_shipped', {
                    [field('sales_order_shipped_shipped_quantity')]: shipped,
                    [relation('sales_order_shipped_order_line')]: lineId,
                }, company);
        }
    };
    sale('released', [
        [valve, '15', '5'],
        [bolt, '6', '0'],
    ]);
    sale('draft', [[valve, '7', '0']]);
    sale('released', [[bolt, '40', '0']], foreign);
    const url = (list, local, parameters = {}) => `/?${new URLSearchParams({ surface: list, [parameter(local)]: scope, ...parameters }).toString()}`;
    const counts = (html) => Object.fromEntries([
        ...html.matchAll(/data-view-id="([^"]+)"[^>]*>(?:<span>[^<]*<\/span>)<span class="list-view__count" data-view-count="(\d+)"/gu),
    ].map((match) => [match[1], Number(match[2])]));
    const cell = (html, recordId, list, local) => new RegExp(`data-record-id="${recordId}"[\\s\\S]*?data-column-id="${id('list_column', `${list}_${local}`)}">([\\s\\S]*?)</td>`, 'u').exec(html)?.[1];
    const view = (list, local) => id('list_view', `${list}_${local}`);
    const figureCalls = () => f.policy.calls.filter((call) => call.decisionInput.kind ===
        'registeredSemanticListFiguresPolicyInput');
    // Stock by item: every item, its figures from this company's rows alone.
    const before = figureCalls().length;
    const stock = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, url(stockList, 'item_stock_list'), f.gateways);
    strict_1.default.equal(stock.statusCode, 200);
    strict_1.default.match(stock.html, /data-list-total="4"/u);
    strict_1.default.deepEqual(counts(stock.html), {
        [view('item_stock_list', 'all')]: 4,
        [view('item_stock_list', 'shortage')]: 1,
        [view('item_stock_list', 'reorder')]: 1,
    });
    const stockCell = (recordId, local) => cell(stock.html, recordId, 'item_stock_list', local);
    // On hand 8 + 4 (the other company's 50 is not this company's), all of it
    // usable, reserved what the active reservation still holds, incoming 6,
    // open demand 10: projected 12 + 6 - 10 = 8, at or below its reorder
    // point of 10.
    strict_1.default.deepEqual([
        'on_hand',
        'usable',
        'reserved',
        'available',
        'incoming',
        'open_demand',
        'projected',
        'reorder_point',
    ].map((local) => stockCell(valve, local)), ['12', '12', '3', '9', '6', '10', '8', '10']);
    strict_1.default.equal(stockCell(valve, 'status'), '<span class="status-pill" data-status-role="attention">Reorder</span>');
    // Projected below zero is a shortage whatever the reorder point.
    strict_1.default.equal(stockCell(bolt, 'projected'), '-4');
    strict_1.default.equal(stockCell(bolt, 'status'), '<span class="status-pill" data-status-role="blocked">Shortage</span>');
    // An item without a reorder point is never due.
    strict_1.default.equal(stockCell(nut, 'reorder_point'), '<span class="muted">—</span>');
    strict_1.default.equal(stockCell(nut, 'status'), '<span class="status-pill" data-status-role="success">Healthy</span>');
    // Figures are shown, never offered as a sort.
    strict_1.default.doesNotMatch(stock.html, new RegExp(`data-sort-column="${id('list_column', 'item_stock_list_projected')}"`, 'u'));
    // Every figure query passed current policy, per request, for this List's
    // company alone; the label query reads no company.
    const stockCalls = figureCalls().slice(before);
    strict_1.default.deepEqual([
        ...new Set(stockCalls.map((call) => call.decisionInput.queryId)),
    ].sort(), [
        'commercial_lines',
        // CATALOG-EXTRAS: the company's reorder percentage.
        'legal_entity_list',
        // LOCATIONS: each row's location, for its status.
        'location_list',
        // SMALL-CURES-1: the menu asks the figures of the lists it offers.
        'party_list',
        'posted_stock_balance_list',
        'purchase_order_line_list',
        'purchase_order_list',
        'purchase_order_received_list',
        'reservation_balance_list',
        'sales_order_list',
        'sales_order_shipped_list',
        'workspace_stock_reservations',
    ].map((local) => id('query', local)));
    // A location, or a party, belongs to no company: read without one.
    const shared = (call) => ['location_list', 'party_list'].some((local) => call.decisionInput.queryId ===
        id('query', local));
    // The company's own record is read as a label is, without a company.
    const companyRead = (call) => call.decisionInput.queryId ===
        id('query', 'legal_entity_list');
    // Each call names this one company, for the page it asks for: this List, or
    // the Buying worklist that the menu offers. No call names any other.
    const own = ['item_stock_list', 'item_buying_list'].map(parameter);
    const companiesOf = (call) => Object.entries(call.decisionInput.arguments).filter(([name]) => !['fieldIds', 'relationIds'].includes(name));
    for (const call of stockCalls.filter((one) => !companyRead(one))) {
        const companies = companiesOf(call);
        strict_1.default.equal(companies.length, shared(call) ? 0 : 1);
        for (const [name, members] of companies) {
            strict_1.default.ok(own.includes(name));
            strict_1.default.deepEqual(members, [scope]);
        }
    }
    strict_1.default.ok(stockCalls.some((call) => companiesOf(call)[0]?.[0] === own[0]));
    strict_1.default.ok(stockCalls
        .filter(companyRead)
        .every((call) => Object.keys(call.decisionInput
        .arguments).join() === 'fieldIds,relationIds'));
    // A tab counts and pages the rows its band keeps.
    const shortage = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, url(stockList, 'item_stock_list', {
        view: view('item_stock_list', 'shortage'),
    }), f.gateways);
    strict_1.default.match(shortage.html, /data-list-total="1"/u);
    strict_1.default.match(shortage.html, /BOLT-20/u);
    strict_1.default.doesNotMatch(shortage.html, /VALVE-10|NUT-30/u);
    // The Buying worklist: what is due, back up to its level, from whom last.
    const buying = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, url(buyingList, 'item_buying_list'), f.gateways);
    strict_1.default.equal(buying.statusCode, 200);
    strict_1.default.match(buying.html, /data-list-total="2"/u);
    strict_1.default.deepEqual(counts(buying.html), {
        [view('item_buying_list', 'to_buy')]: 2,
    });
    strict_1.default.doesNotMatch(buying.html, /NUT-30|SKU-WITNESS/u);
    const buyingCell = (recordId, local) => cell(buying.html, recordId, 'item_buying_list', local);
    strict_1.default.deepEqual([
        'available',
        'projected',
        'reorder_point',
        'reorder_up_to',
        'suggested',
        'last_supplier',
    ].map((local) => buyingCell(valve, local)), ['9', '8', '10', '40', '32', 'Brightway Parts']);
    // Without a level the suggestion is unstated, and without a purchase
    // order there is no last supplier: "—", never 0.
    strict_1.default.equal(buyingCell(bolt, 'suggested'), '<span class="muted">—</span>');
    strict_1.default.equal(buyingCell(bolt, 'last_supplier'), '<span class="muted">—</span>');
    const labelCalls = figureCalls().filter((call) => call.decisionInput.queryId ===
        id('query', 'party_list'));
    strict_1.default.ok(labelCalls.length > 0);
    strict_1.default.ok(labelCalls.every((call) => Object.keys(call.decisionInput
        .arguments).join() === 'fieldIds,relationIds'));
    // The export reads the same figures and names each band by its label.
    const exported = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, url(stockList, 'item_stock_list', { export: 'csv' }), f.gateways);
    strict_1.default.equal(exported.statusCode, 200);
    const rows = exported
        .download.body.replace(/^\uFEFF/u, '')
        .trimEnd()
        .split('\r\n');
    strict_1.default.equal(rows[0], 'SKU,Item,Unit,On hand,Usable,Reserved,Available,Incoming,Open demand,Projected,Reorder point,Status');
    strict_1.default.equal(rows.length - 1, 4);
    strict_1.default.ok(rows.includes('VALVE-10,Valve,EA,12,12,3,9,6,10,8,10,Reorder'));
    // A negative figure is guarded like any cell a spreadsheet would read as a
    // formula.
    strict_1.default.ok(rows.includes("BOLT-20,Bolt,EA,2,2,0,2,0,6,'-4,5,Shortage"));
    // An item with neither level reads empty, never 0.
    strict_1.default.ok(rows.includes('NUT-30,Nut,EA,100,100,0,100,0,0,100,,Healthy'));
    // SMALL-CURES-1: a text that a form offers as a choice reads as its words on
    // a page, and leaves in a file as it is kept: the import reads a text as it
    // stands, so its words would come back as another value.
    const reasonField = field('inventory_transaction_reason_code');
    const document = {
        archived: false,
        entityId: id('entity', 'inventory_transaction'),
        recordId: (0, node_crypto_1.randomUUID)(),
        revision: 1,
        values: { [reasonField]: 'COUNT_ERROR' },
    };
    const shownReason = (value) => (0, field_value_format_js_1.displayFieldValue)(f.view, document, reasonField, value);
    const fileReason = (value) => (0, field_value_format_js_1.valueInFile)(f.view, document, reasonField, value);
    strict_1.default.equal(shownReason('COUNT_ERROR'), 'Count error');
    strict_1.default.equal(shownReason('Something else'), 'Something else');
    for (const kept of ['COUNT_ERROR', 'OPENING', 'Something else']) {
        const cells = [[fileReason(kept)]];
        const back = (0, plan_js_1.readRows)(['Reason'], cells, (0, plan_js_1.profileCsv)(['Reason'], cells, 'CAD'), [
            {
                fieldId: reasonField,
                label: 'Reason',
                kind: 'textFieldType',
                required: false,
            },
        ]);
        strict_1.default.deepEqual(back.refused, []);
        strict_1.default.deepEqual(back.rows, [{ row: 2, cells: [kept] }]);
    }
    // A field that is a choice itself, which a form shows as one too: its label,
    // never the ID it is kept by, and the import finds the same choice by it.
    const typeField = field('inventory_transaction_type');
    const declared = (0, field_value_format_js_1.presentedField)(f.view, typeField);
    strict_1.default.ok(declared?.kind === 'enumFieldType');
    const adjustment = id('option', 'inventory_transaction_type_adjustment');
    const written = (0, field_value_format_js_1.valueInFile)(f.view, document, typeField, adjustment);
    // The form calls it "Adjustment"; the field's own label is what is read back.
    strict_1.default.equal((0, field_value_format_js_1.displayFieldValue)(f.view, document, typeField, adjustment), 'Adjustment');
    strict_1.default.equal(written, 'adjustment', 'a choice left the file as its ID');
    const typed = (0, plan_js_1.readRows)(['Type'], [[written]], (0, plan_js_1.profileCsv)(['Type'], [[written]], 'CAD'), [
        {
            fieldId: typeField,
            label: 'Type',
            kind: declared.kind,
            required: true,
            options: declared.options,
        },
    ]);
    strict_1.default.deepEqual(typed.refused, []);
    strict_1.default.deepEqual(typed.rows, [{ row: 2, cells: [adjustment] }]);
    // The agent reads the same List through its published preset: the
    // figures argument the web sends, each view's band as `keep`.
    const preset = f.view.projections.agent.payload.listPresets.find((value) => value.surfaceId === stockList);
    strict_1.default.equal(preset.figures?.sums.length, 6);
    strict_1.default.deepEqual(preset.figureLabels?.[id('list_figure', 'item_stock_list_status')], {
        // CATALOG-EXTRAS: a non-stocked item's band, named first.
        [id('list_band', 'item_stock_list_not_stocked')]: 'Not stocked',
        [id('list_band', 'item_stock_list_shortage')]: 'Shortage',
        [id('list_band', 'item_stock_list_reorder')]: 'Reorder',
        [id('list_band', 'item_stock_list_healthy')]: 'Healthy',
    });
    strict_1.default.deepEqual(preset.views.map((value) => value.band?.values), [
        undefined,
        [id('list_band', 'item_stock_list_shortage')],
        [id('list_band', 'item_stock_list_reorder')],
    ]);
    // Without reservation balances the List is refused by that query's name:
    // a figure is the List's purpose, never omitted.
    f.deniedReads.add(id('permission', 'reservation_balance_read'));
    const denied = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, url(stockList, 'item_stock_list'), f.gateways);
    strict_1.default.match(denied.html, /data-diagnostic-code="QUERY_PERMISSION_DENIED"/u);
    strict_1.default.doesNotMatch(denied.html, /VALVE-10/u);
    const refused = await f.gateways.queryGateway
        .invoke(f.view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: id('query', 'item_stock_list'),
        arguments: {
            includeArchived: false,
            [parameter('item_stock_list')]: scope,
            list: {
                cursor: null,
                matchMode: 'substring',
                pageSize: 10,
                relationLabels: [],
                schemaVersion: 'northstar.shared-list-query/v1',
                search: '',
                sort: [],
                figures: {
                    sums: [
                        {
                            figureId: id('list_figure', 'item_stock_list_reserved'),
                            rows: {
                                matchFieldId: field('reservation_item_id'),
                                queryId: id('query', 'workspace_stock_reservations'),
                            },
                            related: {
                                fieldId: field('reservation_balance_remaining_quantity'),
                                queryId: id('query', 'reservation_balance_list'),
                                relationId: relation('reservation_balance_reservation'),
                            },
                            sum: 'related',
                        },
                    ],
                },
            },
        },
    })
        .then(() => null, (error) => error);
    strict_1.default.ok(refused instanceof semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
    strict_1.default.equal(refused.queryId, id('query', 'reservation_balance_list'));
});
(0, node_test_1.default)('REPLENISHMENT: the item form chooses its preferred location from the location list by name and keeps the plain control when that list cannot be read', async () => {
    const f = await orderEntryWitness();
    const ns = f.ns;
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const field = (local) => id('field', local);
    const location = (code, name) => f.executor.seed('location', {
        [field('location_code')]: code,
        [field('location_name')]: name,
        [field('location_type')]: id('option', 'warehouse'),
    });
    const vancouver = location('VAN-WH', 'Vancouver warehouse');
    const calgary = location('CAL-WH', 'Calgary warehouse');
    const valve = f.executor.seed('item', {
        [field('item_sku')]: 'VALVE-10',
        [field('item_name')]: 'Valve',
        [field('item_description')]: null,
        [field('item_base_unit')]: 'EA',
        [field('item_price_cad')]: null,
        [field('item_price_usd')]: null,
        [field('item_price_eur')]: null,
        [field('item_reorder_point')]: '10',
        [field('item_reorder_up_to')]: '40',
        [field('item_preferred_location_id')]: vancouver,
        // As PostgreSQL states a numeric: at its column's scale.
        [field('item_standard_cost_cad')]: '12.500000000000000000',
        [field('item_standard_cost_usd')]: null,
        [field('item_standard_cost_eur')]: null,
        [field('item_inventory_policy')]: id('option', 'item_inventory_policy_stocked'),
        [field('item_reorder_rule')]: id('option', 'item_reorder_rule_manual'),
    });
    const form = (record) => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, `/?${new URLSearchParams({ surface: id('surface', 'item_form'), ...(record ? { record } : {}) }).toString()}`, f.gateways);
    const select = (html) => new RegExp(`<select name="value:${field('item_preferred_location_id')}"[^>]*data-form-reference="${field('item_preferred_location_id')}"[^>]*>([\\s\\S]*?)</select>`, 'u').exec(html)?.[1];
    // Offered by name, sorted; the stored id is the one selected and submitted.
    const edit = await form(valve);
    strict_1.default.equal(edit.statusCode, 200);
    strict_1.default.equal(select(edit.html), `<option value="">None</option><option value="${calgary}">Calgary warehouse</option><option value="${vancouver}" selected>Vancouver warehouse</option>`);
    // A stored decimal reads in canonical spelling, the one the write path
    // admits: saved untouched, the form is not refused for trailing zeros.
    strict_1.default.match(edit.html, new RegExp(`name="value:${field('item_standard_cost_cad')}" value="12\\.5"`, 'u'));
    // A new item starts with none chosen.
    const created = await form();
    strict_1.default.match(select(created.html) ?? '', /<option value="" selected>None/u);
    // The item page names the location; the header and facts never depend on
    // reading it.
    const itemPage = () => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, `/?${new URLSearchParams({
        surface: id('surface', 'item_detail'),
        record: valve,
        [id('parameter', 'posted_stock_balance_list_legal_entity_scope')]: f.scopes[0],
    }).toString()}`, f.gateways);
    const preferred = (html) => /<div><dt>Preferred location<\/dt><dd>([^<]*)<\/dd><\/div>/u.exec(html)?.[1];
    const named = await itemPage();
    strict_1.default.equal(named.statusCode, 200);
    strict_1.default.equal(preferred(named.html), 'Vancouver warehouse');
    strict_1.default.match(named.html, /<div><dt>Standard cost \(CAD\)<\/dt><dd>12\.50</u);
    // A location list the principal may not read leaves the plain control:
    // the stored id is kept, never replaced by a partial choice.
    f.deniedReads.add(id('permission', 'location_read'));
    const plain = await form(valve);
    strict_1.default.equal(select(plain.html), undefined);
    strict_1.default.match(plain.html, new RegExp(`name="value:${field('item_preferred_location_id')}" value="${vancouver}"`, 'u'));
    // Withheld, the item's details still read and that one field says it is not
    // shown (SHARED-LISTS-2); nothing of the location is disclosed, its ID
    // included.
    const withheld = await itemPage();
    strict_1.default.equal(preferred(withheld.html), 'not shown to you');
    strict_1.default.match(withheld.html, /<div><dt>Standard cost \(CAD\)<\/dt><dd>12\.50</u);
    strict_1.default.doesNotMatch(withheld.html, /Vancouver warehouse/u);
    strict_1.default.ok(!withheld.html.includes(vancouver));
    f.deniedReads.delete(id('permission', 'location_read'));
    // An archived location is gone from the choice and from the page alike:
    // the page still reads, the empty field unlisted (LOOK-1 round 3: Details
    // lists what the record holds); the item keeps its id.
    f.executor.rows.set(vancouver, {
        ...f.executor.rows.get(vancouver),
        archived: true,
    });
    const gone = await itemPage();
    strict_1.default.match(gone.html, /<h1>Valve<\/h1>/u);
    strict_1.default.equal(preferred(gone.html), undefined);
    strict_1.default.match(select((await form(valve)).html) ?? '', new RegExp(`<option value="${vancouver}" selected>Unavailable \\(`, 'u'));
});
/**
 * LOCATIONS: a location's inventory status says what its stock may be used
 * for. Its page shows the status and changes it only through "Change status",
 * which requires a reason and writes status, reason and instant in one
 * governed update; the generic form leaves all three out. Stock by item, the
 * Buying worklist and the item page count only a usable location's stock as
 * usable or available, reached through the location id each row holds.
 */
(0, node_test_1.default)('LOCATIONS: a location changes its status with a reason in one update, its form leaves the status out, and only usable stock is usable or available', async () => {
    const f = await orderEntryWitness();
    const ns = f.ns;
    const [scope] = f.scopes;
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const field = (local) => id('field', local);
    const relation = (local) => id('relation', local);
    const status = (local) => id('option', `location_status_${local}`);
    const escaped = (value) => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    const location = (code, name, state, reason = null) => f.executor.seed('location', {
        [field('location_code')]: code,
        [field('location_name')]: name,
        [field('location_type')]: id('option', 'warehouse'),
        [field('location_status')]: status(state),
        [field('location_status_reason')]: reason,
        [field('location_status_changed_at')]: reason
            ? '2026-10-01T09:30:00.000Z'
            : null,
        // A get states every relation, null when unset (slice 2).
        [id('relation', 'location_parent')]: null,
    });
    const main = location('WH-1', 'Main warehouse', 'usable');
    const hold = location('QA-1', 'Quality hold', 'quarantine', 'Water damage');
    const closed = location('OLD-1', 'Closed bay', 'usable');
    f.executor.rows.set(closed, {
        ...f.executor.rows.get(closed),
        archived: true,
    });
    const valve = f.executor.seed('item', {
        [field('item_sku')]: 'VALVE-10',
        [field('item_name')]: 'Valve',
        [field('item_description')]: null,
        [field('item_base_unit')]: 'EA',
        [field('item_price_cad')]: null,
        [field('item_price_usd')]: null,
        [field('item_price_eur')]: null,
        [field('item_reorder_point')]: '10',
        [field('item_reorder_up_to')]: '40',
        [field('item_preferred_location_id')]: null,
        [field('item_standard_cost_cad')]: null,
        [field('item_standard_cost_usd')]: null,
        [field('item_standard_cost_eur')]: null,
    });
    const balance = (locationId, quantity) => f.executor.seed('posted_stock_balance', {
        [field('posted_stock_balance_item_id')]: valve,
        [field('posted_stock_balance_location_id')]: locationId,
        [field('posted_stock_balance_posted_quantity')]: quantity,
        [field('posted_stock_balance_unit_id')]: 'EA',
    }, scope);
    const mainStock = balance(main, '8');
    const holdStock = balance(hold, '4');
    const closedStock = balance(closed, '2');
    const reservation = (locationId, remaining) => {
        const reservationId = f.executor.seed('reservation', {
            [field('reservation_number')]: `RSV-${(0, node_crypto_1.randomUUID)()}`,
            [field('reservation_state')]: id('option', 'reservation_state_active'),
            [field('reservation_item_id')]: valve,
            [field('reservation_location_id')]: locationId,
            [field('reservation_quantity')]: remaining,
            [field('reservation_unit_id')]: 'EA',
            [field('reservation_reason')]: null,
        }, scope);
        // Stock by item reads balances by their relation; the item page's read
        // model by the projection's own identity.
        f.executor.seed('reservation_balance', {
            [field('reservation_balance_remaining_quantity')]: remaining,
            [field('reservation_balance_unit_id')]: 'EA',
            [relation('reservation_balance_reservation')]: reservationId,
        }, scope);
        const balanceId = (0, fulfillment_js_1.fulfillmentProjectionIdentity)(f.view, scope, 'reservation', reservationId);
        f.executor.rows.set(balanceId, {
            archived: false,
            entityId: id('entity', 'reservation_balance'),
            recordId: balanceId,
            revision: 1,
            values: {
                [field('reservation_balance_remaining_quantity')]: remaining,
                [field('reservation_balance_unit_id')]: 'EA',
            },
        });
        f.executor.owners.set(balanceId, scope);
    };
    reservation(main, '3');
    reservation(hold, '1');
    // Stock by item: on hand 14 everywhere; usable 8, the main warehouse's
    // alone -- the quarantined 4 and the archived bay's 2 are not; reserved 4,
    // of which 3 at a usable location: available 8 - 3 = 5; projected 8.
    const listUrl = (list, parameters = {}) => `/?${new URLSearchParams({
        surface: id('surface', list),
        [id('parameter', `${list}_legal_entity_scope`)]: scope,
        ...parameters,
    }).toString()}`;
    const cell = (html, list, local) => new RegExp(`data-record-id="${valve}"[\\s\\S]*?data-column-id="${id('list_column', `${list}_${local}`)}">([\\s\\S]*?)</td>`, 'u').exec(html)?.[1];
    const stock = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, listUrl('item_stock_list'), f.gateways);
    strict_1.default.equal(stock.statusCode, 200);
    strict_1.default.deepEqual([
        'on_hand',
        'usable',
        'reserved',
        'available',
        'incoming',
        'open_demand',
        'projected',
    ].map((local) => cell(stock.html, 'item_stock_list', local)), ['14', '8', '4', '5', '0', '0', '8']);
    // At or below its reorder point of 10, so the worklist suggests 40 - 8.
    const buying = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, listUrl('item_buying_list'), f.gateways);
    strict_1.default.deepEqual(['usable', 'available', 'projected', 'suggested'].map((local) => cell(buying.html, 'item_buying_list', local)), ['8', '5', '8', '32']);
    // Every location's status read through the location List, under current
    // policy, by field: no relation names it.
    const locationReads = f.policy.calls.filter((call) => call.decisionInput.kind ===
        'registeredSemanticListFiguresPolicyInput' &&
        call.decisionInput.queryId ===
            id('query', 'location_list'));
    strict_1.default.ok(locationReads.length > 0);
    for (const call of locationReads)
        strict_1.default.deepEqual(call.decisionInput.arguments, { fieldIds: [field('location_status')], relationIds: [] });
    // The location List withheld refuses Stock by item by its name: a usable
    // figure is never guessed.
    f.deniedReads.add(id('permission', 'location_read'));
    const withheld = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, listUrl('item_stock_list'), f.gateways);
    strict_1.default.match(withheld.html, /data-diagnostic-code="QUERY_PERMISSION_DENIED"/u);
    strict_1.default.doesNotMatch(withheld.html, /VALVE-10/u);
    f.deniedReads.delete(id('permission', 'location_read'));
    // The Location List: each location's type and status; the status filter
    // keeps the quarantined location alone.
    const locations = (parameters = {}) => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, `/?${new URLSearchParams({ surface: id('surface', 'location_list'), ...parameters }).toString()}`, f.gateways);
    const all = await locations();
    strict_1.default.equal(all.statusCode, 200);
    strict_1.default.match(all.html, /QA-1/u);
    strict_1.default.match(all.html, /WH-1/u);
    strict_1.default.match(all.html, /<span class="status-pill" data-status-role="attention">Quarantine<\/span>/u);
    strict_1.default.match(all.html, /<span class="status-pill" data-status-role="success">Usable<\/span>/u);
    const quarantined = await locations({
        [id('list_filter', 'location_list_status')]: status('quarantine'),
    });
    strict_1.default.match(quarantined.html, /QA-1/u);
    strict_1.default.doesNotMatch(quarantined.html, /WH-1/u);
    strict_1.default.match(quarantined.html, /Water damage/u);
    // The location page shows its status in its header, with the reason.
    const pageUrl = (recordId) => `/?${new URLSearchParams({ surface: id('surface', 'location_detail'), record: recordId }).toString()}`;
    const holdPage = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, pageUrl(hold), f.gateways);
    strict_1.default.equal(holdPage.statusCode, 200);
    strict_1.default.match(holdPage.html, /<span class="composition-business-status"(?: data-status-role="[a-zA-Z]+")?>Quarantine<\/span>/u);
    strict_1.default.match(holdPage.html, /<dt>Status reason<\/dt><dd>Water damage<\/dd>/u);
    strict_1.default.match(holdPage.html, /Change status/u);
    // The item page names each location's status, and nothing is available at
    // a location that is not usable. (Its Location column reads live locations
    // only, so the archived bay's balance leaves first: filed.)
    f.executor.rows.delete(closedStock);
    const readModels = {
        'northstar.sales:capability.fulfillment': fulfillment_read_model_js_1.fulfillmentReadModel,
        'northstar.sales:capability.commercial': async ({ result, }) => result,
    };
    const itemPage = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, `/?${new URLSearchParams({
        surface: id('surface', 'item_detail'),
        record: valve,
        [id('parameter', 'posted_stock_balance_list_legal_entity_scope')]: scope,
    }).toString()}`, {
        ...f.gateways,
        queryGateway: new semantic_query_gateway_js_1.SemanticQueryGateway(f.policy, f.executor, undefined, undefined, undefined, undefined, readModels),
    });
    strict_1.default.equal(itemPage.statusCode, 200);
    const stockRow = (recordId) => Object.fromEntries([
        ...(new RegExp(`<tr data-compact-card="true" data-presented-row="true" data-record-id="${recordId}"[^>]*>([\\s\\S]*?)</tr>`, 'u').exec(itemPage.html)?.[1] ?? '').matchAll(/<td data-column-label="([^"]+)"[^>]*>([\s\S]*?)<\/td>/gu),
    ].map((match) => [match[1], (0, visible_text_js_1.visibleText)(match[2])]));
    strict_1.default.deepEqual(stockRow(mainStock), {
        Location: 'WH-1',
        Status: 'Usable',
        'On hand': '8',
        Reserved: '3',
        Available: '5',
        Unit: 'EA',
    });
    strict_1.default.deepEqual(stockRow(holdStock), {
        Location: 'QA-1',
        Status: 'Quarantine',
        'On hand': '4',
        Reserved: '1',
        Available: '0',
        Unit: 'EA',
    });
    // "Change status": a reason is required, and the change is one update of
    // the status, the reason and the instant.
    const input = (local) => id('input', local);
    const submit = (body) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, pageUrl(main), { compositionAction: id('action', 'location_change_status'), ...body }, f.gateways);
    const entry = await submit({});
    strict_1.default.equal(entry.statusCode, 200);
    const taskToken = hiddenValue(entry.html, 'taskToken');
    // The status starts from the location's own.
    strict_1.default.match(entry.html, new RegExp(`<option value="${escaped(status('usable'))}" selected>Usable</option>`, 'u'));
    const unexplained = await submit({
        taskToken,
        taskStage: 'prepare',
        [input('location_status')]: status('damaged'),
        [input('location_status_reason')]: '',
    });
    strict_1.default.match(unexplained.html, /COMPOSITION_INPUT_INVALID/u);
    const forged = await submit({
        taskToken,
        taskStage: 'prepare',
        [input('location_status')]: id('option', 'location_type_scrap'),
        [input('location_status_reason')]: 'Forged',
    });
    strict_1.default.match(forged.html, /COMPOSITION_INPUT_INVALID/u);
    strict_1.default.equal(f.executor.calls.length, 0, 'nothing runs before admission');
    const review = await submit({
        taskToken,
        taskStage: 'prepare',
        [input('location_status')]: status('damaged'),
        [input('location_status_reason')]: 'Forklift impact on rack 3',
    });
    strict_1.default.match(review.html, /<dd>Damaged<\/dd>/u);
    strict_1.default.match(review.html, /Forklift impact on rack 3/u);
    strict_1.default.equal(f.executor.calls.length, 0);
    await submit({
        taskToken,
        taskStage: 'confirm',
        preparedId: hiddenValue(review.html, 'preparedId'),
    });
    strict_1.default.equal(f.executor.calls.length, 1);
    const [update] = f.executor.calls;
    strict_1.default.equal(update.definition.operationId, id('operation', 'location_update'));
    const changed = asRecord(update.input);
    strict_1.default.equal(changed.recordId, main);
    const patch = asRecord(changed.patch);
    strict_1.default.deepEqual(Object.keys(patch).sort(), [
        field('location_status'),
        field('location_status_changed_at'),
        field('location_status_reason'),
    ]);
    strict_1.default.equal(patch[field('location_status')], status('damaged'));
    strict_1.default.equal(patch[field('location_status_reason')], 'Forklift impact on rack 3');
    strict_1.default.ok(Number.isFinite(Date.parse(String(patch[field('location_status_changed_at')]))));
    // The generic form edits the code, name and type and leaves the status, its
    // reason and its time to the page: never shown, and never sent.
    const formUrl = (recordId) => `/?${new URLSearchParams({
        surface: id('surface', 'location_form'),
        ...(recordId ? { record: recordId } : {}),
    }).toString()}`;
    const blank = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, formUrl(), f.gateways);
    // UX-FORM-QUIET: the new form shows only its three fields, no fact card.
    strict_1.default.equal(blank.html.match(/<div class="form-field" id="form-field-\d+"(?: data-fillable="[^"]+")?>/gu)?.length, 3);
    strict_1.default.doesNotMatch(blank.html, /key-fact-grid/u);
    const editing = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, formUrl(hold), f.gateways);
    for (const local of ['location_code', 'location_name', 'location_type'])
        strict_1.default.match(editing.html, new RegExp(`name="value:${escaped(field(local))}"`, 'u'));
    for (const local of [
        'location_status',
        'location_status_reason',
        'location_status_changed_at',
    ])
        strict_1.default.doesNotMatch(editing.html, new RegExp(`name="(?:value|empty):${escaped(field(local))}"`, 'u'));
    const save = {
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        operationId: id('operation', 'location_update'),
        recordId: hold,
        expectedRevision: '1',
        [`value:${field('location_code')}`]: 'QA-1',
        [`empty:${field('location_code')}`]: 'nothing',
        [`value:${field('location_name')}`]: 'Quality hold bay',
        [`empty:${field('location_name')}`]: 'nothing',
        [`value:${field('location_type')}`]: id('option', 'location_type_quarantine'),
        // A forged status rides along and is never read.
        [`value:${field('location_status')}`]: status('usable'),
    };
    const preview = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, formUrl(hold), save, f.gateways);
    const grant = /name="confirmationGrant" value="([^"]+)"/u.exec(preview.html)?.[1];
    if (grant)
        await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, formUrl(hold), { ...save, confirmationGrant: grant }, f.gateways);
    strict_1.default.equal(f.executor.calls.length, 2);
    const saved = asRecord(asRecord(f.executor.calls[1].input).patch);
    strict_1.default.deepEqual(Object.keys(saved).sort(), [
        field('location_code'),
        field('location_name'),
        field('location_type'),
    ]);
    strict_1.default.equal(saved[field('location_type')], id('option', 'location_type_quarantine'));
});
(0, node_test_1.default)('LOCATIONS slice 2: a location names the location it is inside, its container lists it, and the create form offers the parent', async () => {
    const f = await orderEntryWitness();
    const ns = f.ns;
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const field = (local) => id('field', local);
    const parent = id('relation', 'location_parent');
    const location = (code, name, type, container) => f.executor.seed('location', {
        [field('location_code')]: code,
        [field('location_name')]: name,
        [field('location_type')]: id('option', type),
        [field('location_status')]: id('option', 'location_status_usable'),
        [field('location_status_reason')]: null,
        [field('location_status_changed_at')]: null,
        [parent]: container,
    });
    const warehouse = location('CAL-WH', 'Calgary warehouse', 'warehouse', null);
    const bin = location('CAL-A1', 'Aisle 1', 'location_type_storage', warehouse);
    location('VAN-WH', 'Vancouver warehouse', 'warehouse', null);
    const page = (recordId) => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, `/?${new URLSearchParams({ surface: id('surface', 'location_detail'), record: recordId }).toString()}`, f.gateways);
    // The bin names its warehouse by name.
    const binPage = await page(bin);
    strict_1.default.equal(binPage.statusCode, 200);
    strict_1.default.match(binPage.html, /<dt>Inside<\/dt><dd>Calgary warehouse<\/dd>/u);
    // The warehouse names no container and lists its bin, never the other
    // warehouse.
    const warehousePage = await page(warehouse);
    strict_1.default.match(warehousePage.html, /<dt>Inside<\/dt><dd>—<\/dd>/u);
    const inside = new RegExp(`<section id="${id('dataset', 'location_children').replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}"[\\s\\S]*?</section>`, 'u').exec(warehousePage.html)?.[0] ?? '';
    strict_1.default.match(inside, /Locations inside/u);
    strict_1.default.match(inside, new RegExp(`data-record-id="${bin}"`, 'u'));
    strict_1.default.match(inside, /CAL-A1/u);
    strict_1.default.doesNotMatch(inside, /VAN-WH/u);
    // Read through the location list scoped by the parent relation, under
    // current policy.
    strict_1.default.ok(f.policy.calls.some((call) => call.decisionInput.queryId ===
        id('query', 'location_list')));
    // The create form offers every location as the parent, chosen once.
    const form = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, `/?${new URLSearchParams({ surface: id('surface', 'location_form') }).toString()}`, f.gateways);
    const picker = new RegExp(`<select name="relation:${parent.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}"[^>]*>([\\s\\S]*?)</select>`, 'u').exec(form.html)?.[1] ?? '';
    strict_1.default.match(picker, /<option value="">None<\/option>/u);
    for (const recordId of [warehouse, bin])
        strict_1.default.match(picker, new RegExp(`<option value="${recordId}">`, 'u'));
    // An existing location's form states the parent is locked.
    const editing = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, `/?${new URLSearchParams({ surface: id('surface', 'location_form'), record: bin }).toString()}`, f.gateways);
    strict_1.default.match(editing.html, /Locked after creation/u);
    strict_1.default.doesNotMatch(editing.html, /name="relation:/u);
});
/**
 * CATALOG-EXTRAS through the real gateway, list runtime and Task runtime: the
 * Items List and a product picker find an item by an active alias -- reading
 * the aliases only when there is text to search -- and the merge Task never
 * offers the item as its own survivor, then writes the merged-SKU alias on
 * the survivor before archiving the duplicate.
 */
(0, node_test_1.default)('CATALOG-EXTRAS: an alias finds its item in the Items List and a product picker, and the merge Task never merges an item into itself', async () => {
    const f = await orderEntryWitness();
    const ns = f.ns;
    const [scope] = f.scopes;
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const field = (local) => id('field', local);
    f.executor.pageLists = true;
    const item = (sku, name) => f.executor.seed('item', {
        [field('item_sku')]: sku,
        [field('item_name')]: name,
        [field('item_description')]: null,
        [field('item_base_unit')]: 'EA',
        [field('item_price_cad')]: null,
        [field('item_price_usd')]: null,
        [field('item_price_eur')]: null,
        [field('item_reorder_point')]: null,
        [field('item_reorder_up_to')]: null,
        [field('item_preferred_location_id')]: null,
        [field('item_standard_cost_cad')]: null,
        [field('item_standard_cost_usd')]: null,
        [field('item_standard_cost_eur')]: null,
        [field('item_inventory_policy')]: id('option', 'item_inventory_policy_stocked'),
        [field('item_reorder_rule')]: id('option', 'item_reorder_rule_manual'),
    });
    const notebook = item('NB-80', 'Notebook');
    const duplicate = item('NB-80-DUP', 'Notebook');
    const alias = (value, kind) => f.executor.seed('item_alias', {
        [field('item_alias_value')]: value,
        [field('item_alias_kind')]: id('option', `item_alias_kind_${kind}`),
        [id('relation', 'item_alias_item')]: notebook,
    });
    alias('BC-0042', 'barcode');
    const removed = alias('OLD-7', 'alternate_sku');
    f.executor.rows.set(removed, {
        ...f.executor.rows.get(removed),
        archived: true,
    });
    const childReads = () => f.policy.calls.filter((call) => call.decisionInput.kind ===
        'registeredSemanticListSearchChildPolicyInput');
    const items = async (q) => {
        const page = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, `/?${new URLSearchParams({ surface: id('surface', 'item_list'), ...(q ? { q } : {}) }).toString()}`, f.gateways);
        strict_1.default.equal(page.statusCode, 200);
        return [...page.html.matchAll(/data-record-id="([^"]+)"/gu)].map((match) => match[1]);
    };
    // The Items List finds the notebook by its barcode, in any case; never by
    // an alias it no longer has.
    const before = childReads().length;
    strict_1.default.deepEqual(await items('bc-0042'), [notebook]);
    const read = childReads().slice(before);
    strict_1.default.ok(read.length > 0);
    strict_1.default.ok(read.every((call) => call.decisionInput.queryId ===
        id('query', 'item_alias_list')));
    strict_1.default.deepEqual(await items('old-7'), []);
    // An unsearched List reads no alias at all.
    const unsearched = childReads().length;
    strict_1.default.ok((await items()).includes(notebook));
    strict_1.default.equal(childReads().length, unsearched);
    const editor = (0, surface_contract_js_1.readCompiledSurfaceManifest)(f.view).surfaces.find((value) => value.surfaceId === id('surface', 'sales_order_detail')).documentEditor;
    const product = editor.lineFields.find((value) => value.fieldId === field('sales_order_line_item_id')).reference;
    const found = await (0, workspace_entry_js_1.workspaceSearch)(f.view, f.gateways.queryGateway, product.queryId, scope, 'BC-0042', null, undefined, undefined, product.searchChildren);
    strict_1.default.deepEqual(found.records.map((record) => record.recordId), [notebook]);
    // Merging the duplicate: the notebook is offered, the duplicate is not.
    const surface = (0, surface_contract_js_1.readCompiledSurfaceManifest)(f.view).surfaces.find((value) => value.surfaceId === id('surface', 'item_detail'));
    const url = `/?${new URLSearchParams({
        surface: surface.surfaceId,
        record: duplicate,
        [id('parameter', 'posted_stock_balance_list_legal_entity_scope')]: scope,
    }).toString()}`;
    const survivor = id('input', 'item_survivor');
    // The item page reads its stock through the fulfillment read model the
    // product registers.
    const pageGateways = {
        ...f.gateways,
        queryGateway: new semantic_query_gateway_js_1.SemanticQueryGateway(f.policy, f.executor, undefined, undefined, undefined, undefined, {
            'northstar.sales:capability.fulfillment': fulfillment_read_model_js_1.fulfillmentReadModel,
            'northstar.sales:capability.commercial': async ({ result, }) => result,
        }),
    };
    const submit = (body) => (0, surface_composition_js_1.submitCompositionAction)(f.view, surface, url, { compositionAction: id('action', 'item_merge'), ...body }, pageGateways, (html) => ({ statusCode: 200, html }));
    const initial = await submit({});
    const offered = [
        ...(new RegExp(`<select name="${survivor.replaceAll('.', '\\.')}"[^>]*>([\\s\\S]*?)</select>`, 'u').exec(initial.html)?.[1] ?? '').matchAll(/<option value="([^"]+)"/gu),
    ].map((match) => match[1]);
    strict_1.default.ok(offered.includes(notebook));
    strict_1.default.ok(!offered.includes(duplicate));
    const taskToken = hiddenValue(initial.html, 'taskToken');
    const calls = f.executor.calls.length;
    // A forged choice of the item itself is refused before anything runs:
    // it never reaches review.
    const forged = await submit({
        taskToken,
        taskStage: 'prepare',
        [survivor]: duplicate,
    });
    strict_1.default.doesNotMatch(forged.html, /name="preparedId"/u);
    strict_1.default.match(forged.html, /Choose an available reference\.|COMPOSITION_TASK_UNAVAILABLE/u);
    strict_1.default.equal(f.executor.calls.length, calls);
    const review = await submit({
        taskToken,
        taskStage: 'prepare',
        [survivor]: notebook,
    });
    const done = await submit({
        taskToken,
        taskStage: 'confirm',
        preparedId: hiddenValue(review.html, 'preparedId'),
    });
    // Both steps committed; the duplicate it retired can no longer be shown,
    // so the Task says it is complete rather than re-reading it.
    strict_1.default.match(done.html, /data-task-result|COMPOSITION_COMPLETE/u);
    const merged = f.executor.calls.slice(calls);
    strict_1.default.deepEqual(merged.map((call) => call.definition.operationId), [id('operation', 'item_alias_create'), id('operation', 'item_archive')]);
    const created = asRecord(merged[0].input);
    strict_1.default.deepEqual(asRecord(created.values), {
        [field('item_alias_value')]: 'NB-80-DUP',
        [field('item_alias_kind')]: id('option', 'item_alias_kind_merged_sku'),
    });
    strict_1.default.deepEqual(asRecord(created.relations), {
        [id('relation', 'item_alias_item')]: notebook,
    });
    strict_1.default.equal(asRecord(merged[1].input).recordId, duplicate);
    // The duplicate's SKU now finds the notebook, and the duplicate is gone.
    strict_1.default.deepEqual(await items('NB-80-DUP'), [notebook]);
});
(0, node_test_1.default)('WAREHOUSE-MODE: the warehouse opens each List view with its count in the company, and a scanned number or SKU opens its record, else keeps the code and says why', async () => {
    const f = await orderEntryWitness();
    // Counts page like the PostgreSQL executor: one row and the total.
    f.executor.pageLists = true;
    const ns = f.ns;
    const [scope, foreign] = f.scopes;
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const field = (local) => id('field', local);
    const warehouse = id('surface', 'inventory_warehouse');
    const scopeParameter = id('parameter', 'on_hand_legal_entity_id');
    // Purchase orders: one released with something to arrive, one received in
    // full, a draft, and one released in the other company.
    const purchase = (number, state, ordered, received, company = scope) => {
        const orderId = f.executor.seed('purchase_order', {
            [field('purchase_order_number')]: number,
            [field('purchase_order_supplier_party_id')]: f.party,
            [field('purchase_order_expected_date')]: '2026-10-01T00:00:00.000Z',
            [field('purchase_order_currency')]: 'CAD',
            [id('derived_state_field', 'machine.purchase_order_lifecycle')]: id('state', `purchase_order_${state}`),
        }, company);
        const lineId = f.executor.seed('purchase_order_line', {
            [field('purchase_order_line_ordered_quantity')]: String(ordered),
            [id('relation', 'purchase_order_line_order')]: orderId,
        }, company);
        if (received)
            f.executor.seed('purchase_order_received', {
                [field('purchase_order_received_received_quantity')]: String(received),
                [id('relation', 'purchase_order_received_order_line')]: lineId,
            }, company);
        return orderId;
    };
    const toReceive = purchase('PO-000001', 'released', 5, 0);
    purchase('PO-000002', 'released', 3, 3);
    purchase('PO-000003', 'draft', 7, 0);
    purchase('PO-000009', 'released', 9, 0, foreign);
    // Sales orders: one released with something still to ship, one shipped.
    const sale = (number, ordered, shipped) => {
        const orderId = f.executor.seed('sales_order', {
            [field('sales_order_number')]: number,
            [field('sales_order_customer_party_id')]: f.party,
            [field('sales_order_currency')]: 'CAD',
            [id('derived_state_field', 'machine.sales_order_lifecycle')]: id('state', 'sales_order_released'),
        }, scope);
        const lineId = f.executor.seed('sales_order_line', {
            [field('sales_order_line_ordered_quantity')]: String(ordered),
            [id('relation', 'sales_order_line_order')]: orderId,
        }, scope);
        if (shipped)
            f.executor.seed('sales_order_shipped', {
                [field('sales_order_shipped_shipped_quantity')]: String(shipped),
                [id('relation', 'sales_order_shipped_order_line')]: lineId,
            }, scope);
        return orderId;
    };
    const toShip = sale('SO-000001', 4, 1);
    sale('SO-000002', 2, 2);
    // Stock documents: two transfers and an adjustment here, a transfer there.
    const stock = (number, type, company = scope) => f.executor.seed('inventory_transaction', {
        [field('inventory_transaction_number')]: number,
        [field('inventory_transaction_type')]: id('option', `inventory_transaction_type_${type}`),
        [field('inventory_transaction_state')]: id('option', 'inventory_transaction_state_draft'),
    }, company);
    const transfer = stock('STK-000001', 'transfer');
    stock('STK-000002', 'transfer');
    stock('STK-000003', 'adjustment');
    stock('STK-000004', 'transfer', foreign);
    const receipt = f.executor.seed('goods_receipt', { [field('goods_receipt_number')]: 'RCV-000001' }, scope);
    const shipment = f.executor.seed('shipment', { [field('shipment_number')]: 'SHP-000001' }, scope);
    const vest = f.executor.seed('item', {
        [field('item_sku')]: 'VEST-M',
        [field('item_name')]: 'Safety vest',
        [field('item_base_unit')]: 'EA',
    });
    // A second item NAMED like a code: typing its name opens nothing.
    f.executor.seed('item', {
        [field('item_sku')]: 'GLOVE-L',
        [field('item_name')]: 'Gloves',
        [field('item_base_unit')]: 'PAIR',
    });
    const page = (parameters = {}) => `/?${new URLSearchParams({ surface: warehouse, ...parameters }).toString()}`;
    const render = (parameters = {}) => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, page(parameters), {
        ...f.gateways,
        clock: () => new Date('2026-10-02T12:00:00.000Z'),
    });
    const surfaceOf = (local) => f.surfaces.find((surface) => surface.surfaceId === id('surface', local));
    const scopeOf = (local) => (0, surface_contract_js_1.readCompiledSurfaceDataBinding)(f.view, surfaceOf(local)).query
        .legalEntityScope.operand.parameterId;
    // Navigation names the Warehouse among Inventory's destinations.
    const unchosen = await render();
    strict_1.default.match(unchosen.html, new RegExp(`<a href="/\\?surface=${encodeURIComponent(warehouse)}[^"]*"[^>]*><span class="nav-icon" aria-hidden="true"><svg[^<]*>(?:<[^>]+>)*</svg></span><span>Warehouse</span>`, 'u'));
    // Two authorized companies and no choice yet: the page asks for one and
    // reads nothing for the tiles.
    strict_1.default.equal(unchosen.statusCode, 422);
    strict_1.default.match(unchosen.html, /data-diagnostic-code="QUERY_LEGAL_ENTITY_SCOPE_REQUIRED"/u);
    strict_1.default.doesNotMatch(unchosen.html, /data-launcher-tile=/u);
    const chosen = await render({ [scopeParameter]: scope });
    strict_1.default.equal(chosen.statusCode, 200);
    strict_1.default.match(chosen.html, /<h1>Warehouse<\/h1>/u);
    const tiles = [
        ...chosen.html.matchAll(/<a class="launcher-tile" href="([^"]+)" data-launcher-tile="([^"]+)"><strong class="launcher-tile__label">([^<]+)<\/strong>(?:<span class="launcher-tile__count" data-launcher-count>(\d+)<\/span>)?(?:<span class="launcher-tile__view">([^<]+)<\/span>)?/gu),
    ].map((match) => ({
        href: match[1].replaceAll('&amp;', '&'),
        tileId: match[2],
        label: match[3],
        count: match[4] === undefined ? null : Number(match[4]),
        view: match[5] ?? null,
    }));
    // Each tile opens its List at its view in the chosen company, and counts
    // that view as the List counts its own tab: the other company's
    // documents, the closed and the draft ones are not work here.
    strict_1.default.deepEqual(tiles.map(({ label, count, view }) => [label, count, view]), [
        ['Receive', 1, 'To receive'],
        ['Put away', 2, 'Transfers'],
        ['Pick and ship', 1, 'To ship'],
    ]);
    const href = (list, view) => `/?${new URLSearchParams({
        surface: id('surface', list),
        view: id('list_view', `${list}_${view}`),
        [scopeOf(list)]: scope,
    }).toString()}`;
    strict_1.default.deepEqual(tiles.map((tile) => tile.href), [
        href('expected_receipt_list', 'to_receive'),
        href('inventory_transaction_list', 'transfers'),
        href('sales_order_list', 'to_ship'),
    ]);
    // The scan box: one field, focused, submitted as a GET in this company.
    strict_1.default.match(chosen.html, new RegExp(`<form id="launcher-scan-[^"]+" class="launcher-scan__form" method="get" action="/" role="search"><input type="hidden" name="surface" value="${warehouse}"><input type="hidden" name="${scopeParameter}" value="${scope}"><label class="launcher-scan__field"><span>Scan or type a SKU or document number</span><input name="scan" value="" data-scan-input="true"[^>]* required autofocus></label></form>`, 'u'));
    strict_1.default.match(chosen.html, /<button type="submit" form="launcher-scan-[^"]+">Open<\/button>/u);
    // A number opens its document in the company, whatever its case; a SKU
    // opens the item at its stock.
    const opened = async (code) => {
        const response = await render({ [scopeParameter]: scope, scan: code });
        strict_1.default.equal(response.statusCode, 303, `${code} opens its record`);
        return response.location;
    };
    const recordPage = (local, recordId, parameter) => `/?${new URLSearchParams({
        surface: id('surface', local),
        record: recordId,
        [parameter]: scope,
    }).toString()}`;
    strict_1.default.equal(await opened('po-000001'), recordPage('purchase_order_detail', toReceive, scopeOf('purchase_order_detail')));
    strict_1.default.equal(await opened(' SO-000001 '), recordPage('sales_order_detail', toShip, scopeOf('sales_order_detail')));
    strict_1.default.equal(await opened('RCV-000001'), recordPage('goods_receipt_detail', receipt, scopeOf('goods_receipt_detail')));
    strict_1.default.equal(await opened('SHP-000001'), recordPage('shipment_detail', shipment, scopeOf('shipment_detail')));
    strict_1.default.equal(await opened('STK-000001'), recordPage('inventory_transaction_detail', transfer, scopeOf('inventory_transaction_detail')));
    // An item is every company's: it opens in this one, under the company
    // parameter its own page's entry reads.
    strict_1.default.equal(await opened('VEST-M'), recordPage('item_detail', vest, id('parameter', 'posted_stock_balance_list_legal_entity_scope')));
    // SCAN-1: a barcode kept on an item is another name of the item. A number a
    // second record has too is asked, never guessed.
    const alias = (value, item) => f.executor.seed('item_alias', {
        [field('item_alias_value')]: value,
        [field('item_alias_kind')]: id('option', 'item_alias_kind_barcode'),
        [id('relation', 'item_alias_item')]: item,
    });
    alias('BC-0042', vest);
    strict_1.default.match((await opened('bc-0042')), new RegExp(`record=${vest}`, 'u'));
    alias('SO-000001', vest);
    const several = await render({ [scopeParameter]: scope, scan: 'SO-000001' });
    strict_1.default.equal(several.statusCode, 422);
    strict_1.default.match(several.html, /data-message="SCAN_SEVERAL"/u);
    strict_1.default.match(several.html, new RegExp(`<ul class="launcher-scan__choices">(?=.*record=${toShip})(?=.*record=${vest})`, 'u'));
    // Another company's number, or nothing at all, opens nothing; the code
    // stays in the box beside the reason.
    const refused = async (code, outcome) => {
        const response = await render({ [scopeParameter]: scope, scan: code });
        strict_1.default.equal(response.statusCode, 422, `${code} opens nothing`);
        strict_1.default.match(response.html, new RegExp(`data-message="${outcome}"`, 'u'), `${code} reads ${outcome}`);
        strict_1.default.match(response.html, new RegExp(`<input name="scan" value="${code}"[^>]* aria-invalid="true"`, 'u'));
        // The tiles still offer the work.
        strict_1.default.match(response.html, /data-launcher-tile=/u);
        return response;
    };
    await refused('PO-000009', 'SCAN_NO_MATCH');
    await refused('NOPE-1', 'SCAN_NO_MATCH');
    // A name is not a code: it matches, but never opens.
    await refused('Safety vest', 'SCAN_NOT_EXACT');
    // A blank scan asks nothing.
    const reads = f.policy.calls.length;
    const blank = await render({ [scopeParameter]: scope, scan: '   ' });
    strict_1.default.equal(blank.statusCode, 200);
    strict_1.default.ok(f.policy.calls
        .slice(reads)
        .every((call) => call.decisionInput.queryId?.endsWith('_resolve') !== true));
    // A document current policy withholds is passed over without a word that
    // it exists: the same answer as no document at all.
    f.deniedReads.add(id('permission', 'goods_receipt_read'));
    await refused('RCV-000001', 'SCAN_NO_MATCH');
    // ... and a List current policy withholds keeps its tile, uncounted.
    f.deniedReads.add(id('permission', 'inventory_transaction_read'));
    const withheld = await render({ [scopeParameter]: scope });
    strict_1.default.match(withheld.html, /data-launcher-tile="[^"]*put_away"><strong class="launcher-tile__label">Put away<\/strong><span class="launcher-tile__view">Transfers<\/span>/u);
});
(0, node_test_1.default)('WAREHOUSE-MODE: the period lock page closes the period through a UTC instant and reopens it to an earlier one, each reviewed and confirmed under its own operation', async () => {
    const f = await orderEntryWitness();
    const ns = f.ns;
    const [scope] = f.scopes;
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const closedThrough = id('field', 'inventory_period_lock_closed_through');
    const lock = f.executor.seed('inventory_period_lock', { [closedThrough]: null }, scope);
    const surface = f.surfaces.find((candidate) => candidate.surfaceId === id('surface', 'inventory_period_lock_detail'));
    const url = `/?${new URLSearchParams({
        surface: surface.surfaceId,
        record: lock,
        [(0, surface_contract_js_1.readCompiledSurfaceDataBinding)(f.view, surface).query.legalEntityScope
            .operand.parameterId]: scope,
    }).toString()}`;
    const command = (local) => id('action', `inventory_period_lock_${local}`);
    const input = (local) => id('input', `inventory_period_lock_${local}_through`);
    // An open period offers only Close: there is nothing to reopen.
    const open = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, url, f.gateways);
    strict_1.default.equal(open.statusCode, 200);
    strict_1.default.match(open.html, /<h2>Posting period<\/h2>/u);
    strict_1.default.match(open.html, new RegExp(`<input type="hidden" name="compositionAction" value="${command('close')}"><button type="submit" data-action-id="${command('close')}">Close period through</button>`, 'u'));
    strict_1.default.doesNotMatch(open.html, /Reopen to/u);
    // The lock offers no other record action: no empty disclosure is shown.
    strict_1.default.doesNotMatch(open.html, /<details class="composition-record-actions">/u);
    const task = async (local) => {
        const submit = (body) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, url, { compositionAction: command(local), ...body }, f.gateways);
        const initial = await submit({});
        return {
            initial,
            submit,
            taskToken: hiddenValue(initial.html, 'taskToken'),
        };
    };
    // Close: an explicit-UTC date and time, to the second.
    const close = await task('close');
    strict_1.default.match(close.initial.html, new RegExp(`<label class="field">Close through \\(UTC\\)<input type="datetime-local" step="1" name="${input('close')}" value="" required>`, 'u'));
    const unreadable = await close.submit({
        taskToken: close.taskToken,
        taskStage: 'prepare',
        [input('close')]: 'end of September',
    });
    strict_1.default.match(unreadable.html, /COMPOSITION_INPUT_INVALID/u);
    strict_1.default.match(unreadable.html, /Enter a date and time\./u);
    strict_1.default.equal(f.executor.calls.length, 0);
    // Reviewed as the field stores it, and only a confirmation changes it.
    const review = await close.submit({
        taskToken: close.taskToken,
        taskStage: 'prepare',
        [input('close')]: '2026-09-30T23:59:59',
    });
    strict_1.default.match(review.html, /2026-09-30T23:59:59\.000Z/u);
    strict_1.default.match(review.html, /Confirm Close period through/u);
    strict_1.default.equal(f.executor.calls.length, 0);
    await close.submit({
        taskToken: close.taskToken,
        taskStage: 'confirm',
        preparedId: hiddenValue(review.html, 'preparedId'),
    });
    strict_1.default.equal(f.executor.calls.length, 1);
    const advanced = f.executor.calls[0];
    strict_1.default.equal(advanced.definition.operationId, id('operation', 'advance_period_lock'));
    strict_1.default.deepEqual(advanced.input, {
        recordId: lock,
        expectedRevision: 1,
        patch: { [closedThrough]: '2026-09-30T23:59:59.000Z' },
    });
    // A closed period offers Reopen, whose operation also asks for its human
    // confirmation: the Task's confirmation carries the grant.
    const closed = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, url, f.gateways);
    strict_1.default.match(closed.html, /Reopen to/u);
    const reopen = await task('reopen');
    strict_1.default.match(reopen.initial.html, /Reopen to \(UTC\)<input type="datetime-local"/u);
    const reopenReview = await reopen.submit({
        taskToken: reopen.taskToken,
        taskStage: 'prepare',
        [input('reopen')]: '2026-09-15T00:00',
    });
    strict_1.default.match(reopenReview.html, /2026-09-15T00:00:00\.000Z/u);
    await reopen.submit({
        taskToken: reopen.taskToken,
        taskStage: 'confirm',
        preparedId: hiddenValue(reopenReview.html, 'preparedId'),
    });
    strict_1.default.equal(f.executor.calls.length, 2);
    const reopened = f.executor.calls[1];
    strict_1.default.equal(reopened.definition.operationId, id('operation', 'reopen_period'));
    strict_1.default.deepEqual(reopened.input, {
        recordId: lock,
        expectedRevision: 2,
        patch: { [closedThrough]: '2026-09-15T00:00:00.000Z' },
    });
    // The gateway executes a human-confirmed operation only with a grant for
    // exactly this input; the Task's confirmation issued it.
    strict_1.default.equal((0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(f.view.projections.operation.payload).find((operation) => operation.operationId === id('operation', 'reopen_period'))?.confirmation, 'humanRequired');
});
(0, node_test_1.default)('VALUATION: shipment and invoice costs follow declared line references; policy denial withholds supplementary cost without guessing margin', async () => {
    const f = await orderEntryWitness();
    const ns = f.ns;
    const scope = f.scopes[0];
    const seed = (local, values, relations = {}) => f.executor.seed(local, {
        ...Object.fromEntries(Object.entries(values).map(([key, value]) => [
            `${ns}:field.${local}_${key}`,
            value,
        ])),
        ...Object.fromEntries(Object.entries(relations).map(([key, value]) => [
            `${ns}:relation.${local}_${key}`,
            value,
        ])),
    }, scope);
    const order = seed('sales_order', { number: 'SO-COST', currency: 'CAD' });
    const orderLine = seed('sales_order_line', {
        line_number: '1',
        item_id: f.item,
        unit_id: 'EA',
        ordered_quantity: '4',
        unit_price: '25',
        discount_percent: null,
    }, { order });
    const shipment = seed('shipment', { number: 'SHIP-COST', state: `${ns}:option.shipment_state_posted` }, { order });
    const packed = seed('shipment_line', { line_number: '1', item_id: f.item, unit_id: 'EA', quantity: '4' }, { shipment, order_line: orderLine });
    const invoice = seed('customer_invoice', {
        number: 'INV-COST',
        state: `${ns}:option.customer_invoice_state_open`,
        currency: 'CAD',
        invoice_date: '2026-09-30T10:00:04.000Z',
    }, { order });
    seed('customer_invoice_line', {
        line_number: '1',
        item_id: f.item,
        unit_id: 'EA',
        quantity: '4',
        amount: '100',
    }, { invoice, order_line: orderLine });
    const movement = (sourceType, sourceId, sourceLine, quantity, instant) => seed('inventory_movement', {
        item_id: f.item,
        unit_id: 'EA',
        quantity_delta: quantity,
        effective_at: `2026-09-30T10:00:0${instant}.000Z`,
        recorded_at: `2026-09-30T10:00:0${instant}.000Z`,
        source_type: sourceType,
        source_id: sourceId,
        source_line: sourceLine,
        posting_role: `${ns}:option.inventory_posting_role_${sourceType === 'shipment' ? 'shipment' : 'receipt'}`,
        reversal_of_movement_id: null,
    });
    for (const [instant, cost] of [
        [1, '5'],
        [2, '15'],
        [4, '30'],
    ]) {
        const header = seed('goods_receipt', {
            state: `${ns}:option.goods_receipt_state_posted`,
        });
        const line = seed('goods_receipt_line', {
            item_id: f.item,
            unit_id: 'EA',
            cost_status: `${ns}:option.goods_receipt_line_cost_status_known`,
            unit_cost: cost,
            currency: 'CAD',
        });
        movement('goodsReceipt', header, line, '10', instant);
    }
    movement('shipment', shipment, packed, '-4', 3);
    const executor = {
        async execute(request) {
            const result = await f.executor.execute(request);
            // Like the provider, the declared/authorized relation labels expose the
            // persisted reference identity separately from its human-readable label.
            return {
                ...result,
                records: result.records.map((row) => ({
                    ...row,
                    relationLabels: Object.fromEntries((request.list?.relationLabels ?? []).map((label) => [
                        label.relationId,
                        {
                            recordId: typeof row.values[label.relationId] === 'string'
                                ? String(row.values[label.relationId])
                                : null,
                            label: null,
                        },
                    ])),
                })),
            };
        },
    };
    const gateway = new semantic_query_gateway_js_1.SemanticQueryGateway(f.policy, executor, undefined, undefined, undefined, undefined, {
        'northstar.inventory:capability.valuation': (0, inventory_valuation_read_model_js_1.inventoryValuationReadModel)(),
        'northstar.sales:capability.commercial': inventory_valuation_read_model_js_1.commercialReadModelWithInventoryCost,
    });
    const read = async (local, recordId) => {
        const query = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(f.view, `${ns}:query.${local}`);
        return gateway.invoke(f.view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: query.queryId,
            arguments: {
                recordId,
                includeArchived: false,
                [query.legalEntityScope.operand.parameterId]: scope,
            },
        });
    };
    for (const [local, id] of [
        ['valuation_shipment_get', shipment],
        ['commercial_order_get', order],
        ['valuation_customer_invoice_get', invoice],
    ]) {
        const row = (await read(local, id)).records[0];
        strict_1.default.equal(row.values[`${ns}:metric.cost_of_goods`], 'CAD 40.00');
        strict_1.default.equal(row.values[`${ns}:metric.cost_unvalued_quantity`], '0');
        if (local !== 'valuation_shipment_get')
            strict_1.default.equal(row.values[`${ns}:metric.product_margin`], 'CAD 60.00');
    }
    strict_1.default.equal((await read('inventory_value_get', f.item)).records[0].values[`${ns}:metric.inventory_value`], 'CAD 460.00');
    f.deniedReads.add(`${ns}:permission.goods_receipt_line_read`);
    const withheld = (await read('commercial_order_get', order)).records[0];
    strict_1.default.equal(withheld.values[`${ns}:metric.order_total`], '100.00');
    strict_1.default.equal(withheld.values[`${ns}:metric.cost_of_goods`], null);
    strict_1.default.equal(withheld.values[`${ns}:metric.product_margin`], null);
    strict_1.default.equal(withheld.values[`${ns}:metric.cost_coverage`], 'Withheld by current policy');
    await strict_1.default.rejects(read('inventory_value_get', f.item), semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
});
/** A database that answers only the Inventory value page's cost read. */
function storedCostPool(reads, book) {
    let current = 'north_star_runtime';
    const client = {
        query(query, values = []) {
            const text = typeof query === 'string' ? query : query.text;
            if (text.includes('inventory_value_costs')) {
                reads.push(values);
                return Promise.resolve({ rows: [{ book }] });
            }
            const switched = /^(SET LOCAL ROLE (\w+)|RESET ROLE); /u.exec(text);
            if (switched)
                current = switched[2] ?? 'north_star_runtime';
            const facts = {
                rows: [
                    {
                        role: current,
                        current_role: current,
                        can_login: true,
                        session_role: 'north_star_runtime',
                        superuser: false,
                        bypass_rls: false,
                    },
                ],
            };
            return Promise.resolve(switched ? [{ rows: [] }, facts] : facts);
        },
        release() { },
    };
    return { connect: () => Promise.resolve(client) };
}
(0, node_test_1.default)('VALUATION: landed bill charges follow authorized bill/receipt/order lineage and refuse denied bill reads', async () => {
    const f = await orderEntryWitness();
    const ns = f.ns;
    const scope = f.scopes[0];
    const seed = (local, values, relations = {}) => f.executor.seed(local, {
        ...Object.fromEntries(Object.entries(values).map(([key, value]) => [
            `${ns}:field.${local}_${key}`,
            value,
        ])),
        ...Object.fromEntries(Object.entries(relations).map(([key, value]) => [
            `${ns}:relation.${local}_${key}`,
            value,
        ])),
    }, scope);
    const order = seed('purchase_order', { number: 'PO-LAND' });
    const ordered = seed('purchase_order_line', { line_number: '1', item_id: f.item, unit_id: 'EA' }, { order });
    const receipt = seed('goods_receipt', { number: 'GR-LAND', state: `${ns}:option.goods_receipt_state_posted` }, { order });
    const receiptLine = seed('goods_receipt_line', {
        item_id: f.item,
        unit_id: 'EA',
        cost_status: `${ns}:option.goods_receipt_line_cost_status_known`,
        unit_cost: '5',
        currency: 'CAD',
    }, { receipt, order_line: ordered });
    const received = seed('inventory_movement', {
        item_id: f.item,
        unit_id: 'EA',
        quantity_delta: '10',
        effective_at: '2026-09-30T10:00:01.000Z',
        recorded_at: '2026-09-30T10:00:01.000Z',
        source_type: 'goodsReceipt',
        source_id: receipt,
        source_line: receiptLine,
        posting_role: `${ns}:option.inventory_posting_role_receipt`,
        reversal_of_movement_id: null,
    });
    const bill = seed('vendor_bill', {
        number: 'BILL-LAND',
        state: `${ns}:option.vendor_bill_state_open`,
        currency: 'CAD',
        charges: '20',
        bill_date: '2026-09-30T10:00:02.000Z',
    }, { order });
    seed('vendor_bill_line', { item_id: f.item, unit_id: 'EA', quantity: '10' }, { bill, order_line: ordered });
    const executor = {
        async execute(request) {
            const result = await f.executor.execute(request);
            // Like the provider, the declared/authorized relation labels expose the
            // persisted reference identity separately from its human-readable label.
            return {
                ...result,
                records: result.records.map((row) => ({
                    ...row,
                    relationLabels: Object.fromEntries((request.list?.relationLabels ?? []).map((label) => [
                        label.relationId,
                        {
                            recordId: typeof row.values[label.relationId] === 'string'
                                ? String(row.values[label.relationId])
                                : null,
                            label: null,
                        },
                    ])),
                })),
            };
        },
    };
    const gateway = new semantic_query_gateway_js_1.SemanticQueryGateway(f.policy, executor, undefined, undefined, undefined, undefined, {
        'northstar.inventory:capability.valuation': (0, inventory_valuation_read_model_js_1.inventoryValuationReadModel)(),
    });
    const read = async (local, recordId, through = gateway) => {
        const query = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(f.view, `${ns}:query.${local}`);
        return through.invoke(f.view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: query.queryId,
            arguments: {
                recordId,
                includeArchived: false,
                [query.legalEntityScope.operand.parameterId]: scope,
            },
        });
    };
    const row = (await read('inventory_value_get', f.item)).records[0];
    strict_1.default.equal(row.values[`${ns}:metric.inventory_value`], 'CAD 70.00');
    strict_1.default.equal(row.values[`${ns}:metric.average_cost`], 'CAD 7');
    strict_1.default.equal(row.values[`${ns}:metric.landed_cost_coverage`], 'Operational estimate · Allocated by actual receipt value');
    // OWNER-DISTRIBUTION-1: with stock accounting the receipt keeps the cost it
    // was posted with. An unrelated owner-built document makes the page read it.
    const stock = seed('inventory_movement', {
        item_id: (0, node_crypto_1.randomUUID)(),
        unit_id: 'EA',
        quantity_delta: '1',
        effective_at: '2026-09-30T10:00:02.000Z',
        recorded_at: '2026-09-30T10:00:02.000Z',
        source_type: 'documentStock',
        source_id: (0, node_crypto_1.randomUUID)(),
        source_line: (0, node_crypto_1.randomUUID)(),
        posting_role: `${ns}:option.inventory_posting_role_receive`,
        reversal_of_movement_id: null,
    });
    const costReads = [];
    const posted = new semantic_query_gateway_js_1.SemanticQueryGateway(f.policy, executor, undefined, undefined, undefined, undefined, {
        'northstar.inventory:capability.valuation': (0, inventory_valuation_read_model_js_1.inventoryValuationReadModel)(storedCostPool(costReads, {
            facts: {
                [received]: {
                    disposition: 'complete',
                    coverageReason: null,
                    unvaluedQuantityDelta: { n: '0', d: '1' },
                    components: [
                        {
                            currency: 'CAD',
                            minorScale: 2,
                            minorDelta: '5000',
                            coveredQuantityDelta: { n: '10', d: '1' },
                            unitCost: { n: '5', d: '1' },
                            valueDelta: { n: '50', d: '1' },
                        },
                    ],
                },
                [stock]: null,
            },
            withheld: [],
            minorUnits: { CAD: 2 },
        })),
    });
    const booked = (await read('inventory_value_get', f.item, posted)).records[0]
        .values;
    strict_1.default.deepEqual(['inventory_value', 'average_cost', 'landed_cost_coverage'].map((metric) => booked[`${ns}:metric.${metric}`]), [
        'CAD 50.00',
        'CAD 5',
        'Operational estimate · Freight and other bill charges are not included: the receipts have a posted cost',
    ], 'the page says charges are in a value that does not hold them');
    strict_1.default.deepEqual(costReads, [[scope, f.view.release.releaseId]]);
    const sale = seed('sales_order', { currency: 'CAD' });
    const sold = seed('sales_order_line', {
        item_id: f.item,
        unit_id: 'EA',
        unit_price: '25',
        discount_percent: null,
    }, { order: sale });
    const shipment = seed('shipment', { state: `${ns}:option.shipment_state_posted` }, { order: sale });
    const packed = seed('shipment_line', { item_id: f.item, unit_id: 'EA', quantity: '2' }, { shipment, order_line: sold });
    seed('inventory_movement', {
        item_id: f.item,
        unit_id: 'EA',
        quantity_delta: '-2',
        effective_at: '2026-09-30T10:00:03.000Z',
        recorded_at: '2026-09-30T10:00:03.000Z',
        source_type: 'shipment',
        source_id: shipment,
        source_line: packed,
        posting_role: `${ns}:option.inventory_posting_role_shipment`,
        reversal_of_movement_id: null,
    });
    strict_1.default.equal((await read('valuation_shipment_get', shipment)).records[0].values[`${ns}:metric.cost_of_goods`], 'CAD 14.00');
    strict_1.default.equal((await read('inventory_value_get', f.item)).records[0].values[`${ns}:metric.inventory_value`], 'CAD 56.00');
    f.deniedReads.add(`${ns}:permission.vendor_bill_read`);
    strict_1.default.equal((await read('valuation_shipment_get', shipment)).records[0].values[`${ns}:metric.cost_coverage`], 'Withheld by current policy');
    await strict_1.default.rejects(read('inventory_value_get', f.item), semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
});
/**
 * SALES-EXTRAS price lists: a sales line's price comes from the customer's
 * highest-priority active list in the order's currency, for the largest
 * quantity break at or below the line's quantity, through the editor's
 * declared tiered default -- re-read when the quantity changes while the
 * price is not one typed by hand.
 */
(0, node_test_1.default)("SALES-EXTRAS: a sales line takes its customer's price list break, follows its quantity, and keeps a typed price", async () => {
    const f = await orderEntryWitness();
    const ns = f.ns;
    const list = (code, priority, currency, status, breaks) => {
        const recordId = f.executor.seed('price_list', {
            [`${ns}:field.price_list_code`]: code,
            [`${ns}:field.price_list_name`]: `${code} prices`,
            [`${ns}:field.price_list_currency`]: currency.toUpperCase(),
            [`${ns}:field.price_list_priority`]: priority,
            [`${ns}:field.price_list_status`]: `${ns}:option.price_list_status_${status}`,
        });
        for (const [minimum, price] of breaks)
            f.executor.seed('price_list_entry', {
                [`${ns}:field.price_list_entry_item_id`]: f.item,
                [`${ns}:field.price_list_entry_valid_from`]: null,
                [`${ns}:field.price_list_entry_valid_to`]: null,
                [`${ns}:field.price_list_entry_minimum_quantity`]: minimum,
                [`${ns}:field.price_list_entry_unit_price`]: price,
                [`${ns}:relation.price_list_entry_price_list`]: recordId,
            });
        f.executor.seed('price_list_assignment', {
            [`${ns}:field.price_list_assignment_party_id`]: f.party,
            [`${ns}:field.price_list_assignment_valid_from`]: null,
            [`${ns}:field.price_list_assignment_valid_to`]: null,
            [`${ns}:relation.price_list_assignment_price_list`]: recordId,
        });
        return recordId;
    };
    list('WHOLESALE', '10', 'cad', 'active', [
        ['1', '11'],
        ['10', '9.5'],
        ['50', '8.75'],
    ]);
    // Lower priority, another currency, or inactive: none of them prices it.
    list('RETAIL', '1', 'cad', 'active', [['1', '12']]);
    list('EXPORT', '20', 'usd', 'active', [['1', '7']]);
    list('PROMO', '99', 'cad', 'inactive', [['1', '5']]);
    let editor = (await f.open());
    const html = () => Object.values(editor.slots).join('');
    const header = /name="draft:([0-9a-f-]{36}):northstar\.app:field\.sales_order_currency"/.exec(html())[1];
    const line = /name="draft:([0-9a-f-]{36}):northstar\.app:field\.sales_order_line_item_id"/.exec(html())[1];
    const name = (row, field) => `draft:${row}:${ns}:field.${field}`;
    const control = (field) => `editor-${line}-${`${ns}:field.${field}`.replace(/[^a-z0-9]/giu, '-')}`;
    const shown = (field) => {
        const match = new RegExp(`<(?:input|output)[^>]*id="${control(field)}"[^>]*?(?:value="([^"]*)"[^>]*)?>([^<]*)`, 'u').exec(html());
        strict_1.default.ok(match, `${field} is rendered`);
        return match[1] ?? match[2];
    };
    const refresh = async (values) => {
        editor = (await f.post(editor, 'refresh', values));
        strict_1.default.equal(editor.statusCode, 200);
    };
    // Customer, currency, product and a quantity of 4: the 1+ break of the
    // highest-priority active CAD list.
    await refresh({
        [name(header, 'sales_order_customer_party_id')]: f.party,
        [name(header, 'sales_order_currency')]: 'CAD',
        [name(line, 'sales_order_line_item_id')]: f.item,
        [name(line, 'sales_order_line_ordered_quantity')]: '4',
    });
    strict_1.default.equal(shown('sales_order_line_unit_price'), '11');
    strict_1.default.equal(shown('sales_order_line_list_price'), '11');
    strict_1.default.equal(shown('sales_order_line_price_list_id'), 'WHOLESALE');
    // 12 crosses the 10 break; the price follows while it is not typed.
    await refresh({ [name(line, 'sales_order_line_ordered_quantity')]: '12' });
    strict_1.default.equal(shown('sales_order_line_unit_price'), '9.5');
    strict_1.default.equal(shown('sales_order_line_list_price'), '9.5');
    // PRICE-LIST-ANY-1: goods that come back have the price of as many sold, as
    // the server finds it: 2 back at 11, 12 back at 9.5.
    for (const [quantity, price] of [
        ['-2', '11'],
        ['-12', '9.5'],
    ]) {
        await refresh({
            [name(line, 'sales_order_line_ordered_quantity')]: quantity,
        });
        strict_1.default.equal(shown('sales_order_line_unit_price'), price, quantity);
        strict_1.default.equal(shown('sales_order_line_list_price'), price, quantity);
    }
    // A typed price stays when the quantity moves again; the list price moves.
    await refresh({
        [name(line, 'sales_order_line_unit_price')]: '13',
        [name(line, 'sales_order_line_ordered_quantity')]: '60',
    });
    strict_1.default.equal(shown('sales_order_line_unit_price'), '13');
    await refresh({ [name(line, 'sales_order_line_ordered_quantity')]: '4' });
    strict_1.default.equal(shown('sales_order_line_unit_price'), '13');
    strict_1.default.equal(shown('sales_order_line_list_price'), '11');
    // Saved as shown: the typed price, the list's price and the list itself.
    const values = f.values(editor);
    delete values[name(line, 'sales_order_line_unit_price')];
    values[name(line, 'sales_order_line_ordered_quantity')] = '4';
    const saved = (await f.post(editor, 'save', values));
    strict_1.default.equal(saved.statusCode, 303);
    const lineCall = f.executor.calls.find((call) => call.definition.operationId.endsWith('.sales_order_line_create'));
    const stored = asRecord(asRecord(lineCall.input).values);
    strict_1.default.deepEqual([
        stored[`${ns}:field.sales_order_line_unit_price`],
        stored[`${ns}:field.sales_order_line_list_price`],
        stored[`${ns}:field.sales_order_line_price_list_id`],
    ], ['13', undefined, undefined]);
});
/**
 * SALES-EXTRAS counter sale: one Task confirms the order, reserves each line,
 * ships every line from one location against that line's own reservation,
 * invoices and takes the payment of the invoice's balance -- each a declared
 * operation the order already has. The capability operations are stood in
 * for here; the PostgreSQL and browser proofs run them for real.
 */
(0, node_test_1.default)('SALES-EXTRAS: a counter sale runs each line’s reserve and ship against that line’s own reservation, then invoices and takes the balance', async () => {
    const f = await orderEntryWitness();
    const ns = f.ns;
    const scope = f.scopes[0];
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const location = f.executor.seed('location', {
        [id('field', 'location_name')]: 'Store counter',
    });
    const shipTo = {
        ship_to_name: 'Picked up at the counter',
        ship_to_street: '120 Industrial Way',
        ship_to_city: 'Calgary',
        ship_to_region: 'AB',
        ship_to_postal_code: 'T2P 0A1',
        ship_to_country: 'Canada',
    };
    const order = f.executor.seed('sales_order', {
        [id('field', 'sales_order_number')]: 'SO-000042',
        [id('field', 'sales_order_customer_party_id')]: f.party,
        [id('field', 'sales_order_currency')]: 'CAD',
        [id('field', 'sales_order_order_date')]: '2026-10-05T09:30:00.000Z',
        ...Object.fromEntries([
            'requested_date',
            'notes',
            'salesperson_party_id',
            'payment_terms',
            'ship_to_address_id',
            'tax_code_id',
            'freight_amount',
            'freight_tax_code_id',
            'freight_tax_rate_percent',
            'other_fee_amount',
            'other_fee_tax_code_id',
            'other_fee_tax_rate_percent',
            'counter_sale',
        ].map((name) => [id('field', `sales_order_${name}`), null])),
        ...Object.fromEntries(Object.entries(shipTo).map(([name, value]) => [
            id('field', `sales_order_${name}`),
            value,
        ])),
        [`${ns}:derived_state_field.machine.sales_order_lifecycle`]: `${ns}:state.sales_order_draft`,
    }, scope);
    const lines = ['3', '2'].map((ordered, index) => f.executor.seed('sales_order_line', {
        [id('field', 'sales_order_line_line_number')]: String(index + 1),
        [id('field', 'sales_order_line_item_id')]: f.item,
        [id('field', 'sales_order_line_ordered_quantity')]: ordered,
        [id('field', 'sales_order_line_unit_id')]: 'EA',
        [id('field', 'sales_order_line_unit_price')]: '12.5',
        ...Object.fromEntries([
            'list_price',
            'discount_percent',
            'tax_code_id',
            'tax_rate_percent',
            'price_list_id',
        ].map((name) => [id('field', `sales_order_line_${name}`), null])),
        [id('relation', 'sales_order_line_order')]: order,
    }, scope));
    // Capability operations stand-ins: each moves its record one revision on,
    // and a posted invoice states a balance of 66.25.
    const capability = (capabilityId) => ({
        capabilityId,
        async prepareAuthorization(request) {
            return {
                decisionInput: request.input,
                legalEntityReadScopeIds: [scope],
                readBackArguments: {
                    recordId: asRecord(request.input).recordId,
                    includeArchived: false,
                    [request.readBackDefinition.legalEntityScope.operand.parameterId]: scope,
                },
            };
        },
        async execute(request) {
            f.executor.calls.push(request);
            const cached = f.executor.receipts.get(request.idempotencyKey);
            if (cached)
                return cached;
            const target = f.executor.rows.get(String(asRecord(request.input).recordId));
            const moved = {
                ...target,
                revision: target.revision + 1,
                values: {
                    ...target.values,
                    ...(request.definition.operationId.endsWith(':operation.customer_invoice_post')
                        ? {
                            [id('field', 'customer_invoice_balance')]: '66.250000000000000000',
                        }
                        : {}),
                },
            };
            f.executor.rows.set(moved.recordId, moved);
            const result = {
                kind: 'semanticOperationResult',
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_RESULT_VERSION,
                operationId: request.definition.operationId,
                outcome: 'succeeded',
                readBack: moved,
                unsupportedReason: null,
                trust: {
                    changeDocumentId: (0, node_crypto_1.randomUUID)(),
                    domainEventId: (0, node_crypto_1.randomUUID)(),
                    invocationId: (0, node_crypto_1.randomUUID)(),
                    outboxId: (0, node_crypto_1.randomUUID)(),
                },
            };
            f.executor.receipts.set(request.idempotencyKey, result);
            return result;
        },
    });
    // Nothing shipped or reserved yet; every line open and in stock.
    const stated = statingGateways(f, {
        fulfillment: (key, row) => key === 'short'
            ? '0'
            : key === 'available_now'
                ? '10'
                : key === 'shipped' || key === 'coverage'
                    ? '0'
                    : String(row.values[id('field', 'sales_order_line_ordered_quantity')]),
    });
    const gateways = {
        ...stated,
        operationGateway: new semantic_operation_gateway_js_1.SemanticOperationGateway(f.policy, f.executor, stated.operationMediation, undefined, [
            capability('northstar.sales:capability.fulfillment'),
            capability('northstar.sales:capability.receivables'),
        ]),
    };
    const action = id('action', 'counter_sale_paid');
    const path = `/?${new URLSearchParams({
        surface: id('surface', 'sales_order_detail'),
        record: order,
        [id('parameter', 'commercial_order_get_legal_entity_scope')]: scope,
    }).toString()}`;
    const page = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, path, gateways);
    strict_1.default.equal(page.statusCode, 200);
    strict_1.default.match(page.html, new RegExp(`name="compositionAction" value="${regexpText(action)}"`, 'u'));
    const start = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, path, { compositionAction: action }, gateways);
    strict_1.default.equal(start.statusCode, 200);
    // Every line of the order is a row of the sale.
    strict_1.default.deepEqual(taskRowIds(start.html), lines);
    const token = hiddenValue(start.html, 'taskToken');
    const post = (values) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, path, { taskToken: token, compositionAction: action, ...values }, gateways);
    const review = await post({
        taskStage: 'prepare',
        [id('input', 'counter_location')]: location,
        [id('input', 'counter_method')]: id('option', 'customer_payment_method_cash'),
        [id('input', 'counter_reference')]: '',
    });
    strict_1.default.match(review.html, /data-task-phase="review"/u);
    const done = await post({
        taskStage: 'confirm',
        preparedId: hiddenValue(review.html, 'preparedId'),
    });
    // Every step committed. The stand-in executor's new shipment and invoice
    // carry only their bound values, so the page's own re-read of them fails
    // and the Task answers with its completion receipt.
    strict_1.default.match(done.html, /COMPOSITION_COMPLETE/u);
    const calls = f.executor.calls;
    const local = (call) => call.definition.operationId.split(':operation.')[1];
    strict_1.default.deepEqual(calls.map(local), [
        'sales_order_update',
        'sales_order_release',
        'reservation_create',
        'reservation_create',
        'reservation_reserve',
        'reservation_reserve',
        'shipment_create',
        'shipment_line_create',
        'shipment_line_create',
        'shipment_post',
        'customer_invoice_create',
        'customer_invoice_post',
        'customer_payment_create',
        'customer_payment_post',
    ]);
    // Each line reserves its own ordered quantity, and its shipment line names
    // that line's own reservation: a per-row step reading its row's read-back.
    const reservations = calls.filter((call) => local(call) === 'reservation_create');
    const reserved = calls.filter((call) => local(call) === 'reservation_reserve');
    const shipped = calls.filter((call) => local(call) === 'shipment_line_create');
    for (const [index, line] of lines.entries()) {
        const reservation = asRecord(reservations[index].input);
        strict_1.default.equal(asRecord(reservation.relations)[id('relation', 'reservation_order_line')], line);
        strict_1.default.equal(asRecord(reservation.values)[id('field', 'reservation_quantity')], ['3', '2'][index]);
        strict_1.default.equal(asRecord(reserved[index].input).recordId, reservation.recordId);
        const relations = asRecord(asRecord(shipped[index].input).relations);
        strict_1.default.equal(relations[id('relation', 'shipment_line_reservation')], reservation.recordId);
        strict_1.default.equal(relations[id('relation', 'shipment_line_order_line')], line);
    }
    // The order is marked a counter sale before it is confirmed, and the
    // payment takes the invoice's whole balance, recorded as cash.
    strict_1.default.deepEqual(asRecord(asRecord(calls[0].input).patch), {
        [id('field', 'sales_order_counter_sale')]: true,
    });
    const payment = asRecord(asRecord(calls[12].input).values);
    strict_1.default.equal(payment[id('field', 'customer_payment_amount')], '66.25');
    strict_1.default.equal(payment[id('field', 'customer_payment_method')], id('option', 'customer_payment_method_cash'));
    strict_1.default.equal(payment[id('field', 'customer_payment_reference')], null);
});
(0, node_test_1.default)('a tenant record button opens, reviews its bound field, and submits one ordinary update through the gateway', async () => {
    const { applyCustomizationPatches, customizationTargets, compileInSandbox, parseSerializedRelease, serializeRelease, parseCustomizationPatch, } = await import('../../packages/customization/src/index.js');
    const { popupCommand, popupOptionId } = await import('../../packages/customization/src/popup-revision.js');
    const { readFile } = await import('node:fs/promises');
    const { readUnboundPermissionAcknowledgementFor } = await import('../../apps/web/scripts/unbound-permission-acknowledgement.js');
    const path = 'apps/web/release/app.authored.json';
    const base = JSON.parse(await readFile(path, 'utf8'));
    const { parseCompiledApplication } = await import('../../packages/postgres-provider/src/composed-application-runtime.js');
    const firstParty = parseCompiledApplication((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'));
    const createType = parseCustomizationPatch({
        kind: 'addRecordType',
        label: 'Cabinet',
        companyOwnership: 'tenantShared',
        fields: [
            { type: 'text', label: 'Name', required: true },
            { type: 'text', label: 'Description' },
        ],
    });
    strict_1.default.ok(createType.status === 'parsed');
    const source = applyCustomizationPatches(base, [createType.patch]);
    strict_1.default.ok(source.status === 'applied');
    const options = customizationTargets((0, index_js_1.normalizeApplicationPackage)(source.authored))
        .popupActions ?? [];
    const option = options.find((o) => o.surface.includes('custom_cabinet') && o.target.kind === 'update');
    strict_1.default.ok(option, 'the tenant record declares a secondary action position');
    const name = option.fields.find((f) => f.label === 'Name'), description = option.fields.find((f) => f.label === 'Description');
    const button = popupCommand([option], {
        option: popupOptionId(option),
        label: 'Copy cabinet name',
        inputs: [{ binding: description.id, source: 'record', fieldId: name.id }],
    });
    const result = await compileInSandbox({
        base,
        acknowledgement: readUnboundPermissionAcknowledgementFor(path, 'northstar.app:package.application'),
        chain: [createType.patch, button],
        tip: serializeRelease(firstParty.application),
    });
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.status === 'compiled' ? null : result));
    const { compiled } = parseSerializedRelease(result.steps.at(-1).release);
    const policy = new RecordingPolicy('ALLOW'), executor = new InMemoryGenericExecutor();
    const view = await issuedView(runtimeEntry(compiled, policy, {
        a: identity(tenantA, environmentA, principalA),
    }), 'a');
    const recordId = executor.seedValues(tenantA, { [name.id]: 'Stores <A>', [description.id]: 'Old description' }, 'northstar.app:entity.custom_cabinet');
    const gateways = semanticGateways(policy, executor);
    const url = '/?' +
        new URLSearchParams({
            surface: option.surface,
            record: recordId,
        }).toString();
    const page = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, url, gateways);
    strict_1.default.ok(page.html.includes(button.actionId), page.html.match(/data-message="[^"]*"/g)?.join(' '));
    const submit = (body) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, url, { compositionAction: button.actionId, ...body }, gateways);
    const open = async () => {
        const { html } = await submit({});
        strict_1.default.match(html, /<dialog open[^>]*data-task-fallback="page"/u);
        return hiddenValue(html, 'taskToken');
    };
    const taskToken = await open(), stale = await open();
    strict_1.default.equal(executor.operationCalls.length, 0);
    const review = await submit({ taskToken, taskStage: 'prepare' });
    strict_1.default.match(review.html, /Record field/u);
    strict_1.default.match(review.html, /Stores &lt;A&gt;/u);
    strict_1.default.equal(executor.operationCalls.length, 0);
    const done = await submit({
        taskToken,
        taskStage: 'confirm',
        preparedId: hiddenValue(review.html, 'preparedId'),
    });
    strict_1.default.match(done.html, /Copy cabinet name: done/u);
    strict_1.default.equal(executor.operationCalls.length, 1);
    strict_1.default.equal(executor.operationCalls[0].definition.operationId, (0, popup_actions_js_1.popupOperationId)(option));
    strict_1.default.deepEqual(asRecord(executor.operationCalls[0].input).patch, {
        [description.id]: 'Stores <A>',
    });
    const refused = await submit({ taskToken: stale, taskStage: 'prepare' });
    strict_1.default.match(refused.html, /COMPOSITION_TASK_UNAVAILABLE/u);
    strict_1.default.equal(executor.operationCalls.length, 1);
});
/**
 * SECTION-BLOCKS S1 parity. The product installs the application extension
 * (apps/api composition roots), so these renders install it too. The
 * purchase order, sales order and shipment pages carry a composition, which
 * never calls the extension's loaders; the goldens pin their rendered pages
 * and the responses to a command sent from each, so removing the dead
 * hand-built sections cannot change what the owner sees. Normalized only for
 * generated identifiers (record, company and key values, and the ids a
 * command mints), timestamps and the clock; the file is committed beside this
 * test and regenerated only with SECTION_BLOCKS_GOLDEN_WRITE=1.
 */
const SECTION_BLOCKS_GOLDEN = 'test/fixtures/section-blocks-s1/golden-renders.json';
async function sectionBlocksRenders() {
    const f = await orderEntryWitness(false, (source) => {
        delete source.staffRoles;
    });
    const ns = f.ns;
    const scope = f.scopes[0];
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const names = new Map([[scope, '<scope-1>']]);
    names.set(f.scopes[1], '<scope-2>');
    const named = (recordId, label) => {
        names.set(recordId, label);
        return recordId;
    };
    named(f.party, '<party>');
    named(f.item, '<item>');
    const po = named(seedPurchaseOrder(f, ['5', '3']).order, '<purchase-order>');
    const so = named(f.executor.seed('sales_order', {
        [id('field', 'sales_order_number')]: 'SO-000042',
        [id('field', 'sales_order_customer_party_id')]: f.party,
        [id('field', 'sales_order_order_date')]: '2026-09-20T12:00:00.000Z',
        [id('field', 'sales_order_currency')]: 'CAD',
        [id('derived_state_field', 'machine.sales_order_lifecycle')]: id('state', 'sales_order_released'),
    }, scope), '<sales-order>');
    const soLines = ['4', '2'].map((ordered, index) => named(f.executor.seed('sales_order_line', {
        [id('field', 'sales_order_line_line_number')]: String(index + 1),
        [id('field', 'sales_order_line_item_id')]: f.item,
        [id('field', 'sales_order_line_ordered_quantity')]: ordered,
        [id('field', 'sales_order_line_unit_id')]: 'EA',
        [id('relation', 'sales_order_line_order')]: so,
    }, scope), `<sales-order-line-${index + 1}>`));
    void soLines;
    const shipment = named(f.executor.seed('shipment', {
        [id('field', 'shipment_number')]: 'SHP-000042',
        [id('field', 'shipment_state')]: id('option', 'shipment_state_posted'),
        [id('field', 'shipment_effective_at')]: '2026-09-21T09:00:00.000Z',
        [id('field', 'shipment_external_reference')]: null,
        [id('field', 'shipment_location_id')]: 'Main warehouse',
        [id('relation', 'shipment_order')]: so,
    }, scope), '<shipment>');
    for (const [index, quantity] of ['3', '1'].entries())
        named(f.executor.seed('shipment_line', {
            [id('field', 'shipment_line_line_number')]: String(index + 1),
            [id('field', 'shipment_line_item_id')]: f.item,
            [id('field', 'shipment_line_quantity')]: quantity,
            [id('field', 'shipment_line_unit_id')]: 'EA',
            [id('relation', 'shipment_line_shipment')]: shipment,
        }, scope), `<shipment-line-${index + 1}>`);
    const receipt = named(f.executor.seed('goods_receipt', { [id('field', 'goods_receipt_number')]: 'RCV-000042' }, scope), '<goods-receipt>');
    const stated = statingGateways(f, {
        commercial: () => '8.5',
        fulfillment: (key, row) => key === 'short'
            ? '0'
            : key === 'available_now'
                ? '10'
                : key === 'shipped' || key === 'coverage'
                    ? '1'
                    : String(row.values[id('field', 'sales_order_line_ordered_quantity')] ??
                        '0'),
    });
    const capability = (capabilityId) => ({
        capabilityId,
        async prepareAuthorization(request) {
            return {
                decisionInput: request.input,
                legalEntityReadScopeIds: [scope],
                readBackArguments: {
                    recordId: asRecord(request.input).recordId,
                    includeArchived: false,
                    [request.readBackDefinition.legalEntityScope.operand.parameterId]: scope,
                },
            };
        },
        async execute(request) {
            const target = f.executor.rows.get(String(asRecord(request.input).recordId));
            const moved = {
                ...target,
                revision: target.revision + 1,
            };
            f.executor.rows.set(moved.recordId, moved);
            return {
                kind: 'semanticOperationResult',
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_RESULT_VERSION,
                operationId: request.definition.operationId,
                outcome: 'succeeded',
                readBack: moved,
                unsupportedReason: null,
                trust: {
                    changeDocumentId: (0, node_crypto_1.randomUUID)(),
                    domainEventId: (0, node_crypto_1.randomUUID)(),
                    invocationId: (0, node_crypto_1.randomUUID)(),
                    outboxId: (0, node_crypto_1.randomUUID)(),
                },
            };
        },
    });
    const gateways = {
        ...stated,
        clock: () => new Date('2026-10-02T12:00:00.000Z'),
        operationGateway: new semantic_operation_gateway_js_1.SemanticOperationGateway(f.policy, f.executor, stated.operationMediation, undefined, [capability('northstar.sales:capability.fulfillment')]),
    };
    const normalize = (html) => {
        let text = html;
        for (const [value, label] of names) {
            text = text.replaceAll(value, label);
            // The page also names a record by its shortened identity.
            text = text.replaceAll(`${value.slice(0, 8)}…${value.slice(-4)}`, label);
        }
        const generated = new Map();
        return text
            .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gu, (uuid) => {
            if (!generated.has(uuid))
                generated.set(uuid, `<generated-${generated.size + 1}>`);
            return generated.get(uuid);
        })
            .replace(/nonce="[^"]*"/gu, 'nonce="<nonce>"')
            .replace(/name="confirmationGrant" value="[^"]*"/gu, 'name="confirmationGrant" value="<grant>"')
            .replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/gu, '<timestamp>');
    };
    const pageUrl = (local, recordId, parameter) => `/?${new URLSearchParams({
        surface: id('surface', local),
        record: recordId,
        [id('parameter', parameter)]: scope,
    })}`;
    const pages = {
        purchase_order_detail: pageUrl('purchase_order_detail', po, 'commercial_purchase_order_get_legal_entity_scope'),
        sales_order_detail: pageUrl('sales_order_detail', so, 'commercial_order_get_legal_entity_scope'),
        shipment_detail: pageUrl('shipment_detail', shipment, 'shipment_get_legal_entity_scope'),
    };
    const out = {};
    for (const [local, url] of Object.entries(pages)) {
        const page = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, url, gateways);
        out[`${local}.page.${page.statusCode}`] = normalize(page.html);
    }
    // A page the extension still serves (the receipt's link panel) proves the
    // extension is installed and live in these renders.
    const receiptPage = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, pageUrl('goods_receipt_detail', receipt, 'goods_receipt_get_legal_entity_scope'), gateways);
    out[`goods_receipt_detail.page.${receiptPage.statusCode}`] = normalize(receiptPage.html);
    // A command sent from each page, through its confirmation and its commit.
    for (const [local, recordId] of [
        ['purchase_order_detail', po],
        ['sales_order_detail', so],
        ['shipment_detail', shipment],
    ]) {
        const surface = f.surfaces.find((candidate) => candidate.surfaceId === id('surface', local));
        const operation = (0, surface_contract_js_1.readCompiledSurfaceDataBinding)(f.view, surface).operations.find((candidate) => candidate.intent === 'command' &&
            (local === 'shipment_detail'
                ? candidate.capabilityId === 'northstar.sales:capability.fulfillment'
                : candidate.capabilityId === null));
        const body = {
            operationId: operation.operationId,
            recordId,
            expectedRevision: String(f.executor.rows.get(recordId).revision),
            idempotencyKey: `5ec7b10c-0000-4000-8000-00000000000${['purchase_order_detail', 'sales_order_detail', 'shipment_detail'].indexOf(local) + 1}`,
        };
        const confirmation = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, pages[local], body, gateways);
        out[`${local}.command.confirm.${confirmation.statusCode}`] = normalize(confirmation.html);
        const committed = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(f.view, pages[local], {
            ...body,
            confirmationGrant: hiddenValue(confirmation.html, 'confirmationGrant'),
        }, gateways);
        out[`${local}.command.done.${committed.statusCode}`] = normalize(committed.html);
    }
    return out;
}
(0, node_test_1.default)('SECTION-BLOCKS-s1: the purchase order, sales order and shipment pages and their command responses render byte-identically to the recorded goldens', async () => {
    const { readFile, writeFile } = await import('node:fs/promises');
    const first = await sectionBlocksRenders();
    const second = await sectionBlocksRenders();
    strict_1.default.deepEqual(first, second, 'the renders are deterministic');
    const text = `${JSON.stringify(Object.fromEntries(Object.entries(first).sort(([a], [b]) => (a < b ? -1 : 1))), null, 2)}\n`;
    if (process.env.SECTION_BLOCKS_GOLDEN_WRITE === '1')
        await writeFile(SECTION_BLOCKS_GOLDEN, text);
    strict_1.default.equal(text, await readFile(SECTION_BLOCKS_GOLDEN, 'utf8'), 'a change to these pages or to a command response from them must be deliberate: regenerate with SECTION_BLOCKS_GOLDEN_WRITE=1');
});
(0, node_test_1.default)('UX-EMPTY-WORDING: New follows create eligibility on both list renderers and archived items remain reachable from Inventory value', async () => {
    const f = await orderEntryWitness();
    const id = (kind, local) => `${f.ns}:${kind}.${local}`;
    const open = async (local, company) => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, `/?${new URLSearchParams({ surface: id('surface', local), ...(company ? { collectionCompany: company } : {}) }).toString()}`, f.gateways);
    // A list whose record type can be created and archived keeps both controls.
    const editable = await open('item_list');
    strict_1.default.equal(editable.statusCode, 200);
    strict_1.default.match(editable.html, /class="primary-action"[^>]*>New</u);
    strict_1.default.match(editable.html, /data-archive-view="hidden"/u);
    strict_1.default.doesNotMatch(editable.html, /data-empty-create/u);
    // Archive every item: the default view is now empty.
    for (const [recordId, row] of f.executor.rows)
        if (row.entityId === id('entity', 'item'))
            f.executor.rows.set(recordId, { ...row, archived: true });
    // The empty state and the heading open the same form.
    const empty = await open('item_list');
    strict_1.default.equal(empty.statusCode, 200);
    const heading = /<a class="primary-action" href="([^"]+)">New<\/a>/u.exec(empty.html);
    strict_1.default.ok(heading, 'the heading offers New');
    const inEmpty = /data-list-empty="view"[\s\S]*?<a class="primary-action" data-empty-create href="([^"]+)">New [^<]+<\/a>/u.exec(empty.html);
    strict_1.default.ok(inEmpty, 'the empty state offers its own New link');
    strict_1.default.equal(inEmpty[1], heading[1]);
    strict_1.default.doesNotMatch(empty.html, /Records appear here as soon as/u);
    f.ineligibleOperationOffers.add(id('operation', 'item_create'));
    const denied = await open('item_list');
    strict_1.default.equal(denied.statusCode, 200);
    strict_1.default.match(denied.html, /data-list-empty="view"/u);
    strict_1.default.doesNotMatch(denied.html, /class="primary-action"[^>]*>New<|data-empty-create/u);
    const tax = await open('tax_code_list');
    strict_1.default.equal(tax.statusCode, 200);
    const taxFormHref = /<a class="primary-action" href="([^"]+)">New<\/a>/u.exec(tax.html)?.[1];
    strict_1.default.ok(taxFormHref?.includes('tax_code_form'));
    strict_1.default.match(tax.html, /data-list-zero-input="true"/u);
    strict_1.default.equal(/data-empty-create href="([^"]+)"/u.exec(tax.html)?.[1], taxFormHref);
    const searched = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, `/?surface=${encodeURIComponent(id('surface', 'tax_code_list'))}&q=absent`, f.gateways);
    strict_1.default.match(searched.html, /No records match this view/u);
    strict_1.default.doesNotMatch(searched.html, /data-empty-create|Start the first/u);
    f.ineligibleOperationOffers.clear();
    const valuation = new URLSearchParams({
        surface: id('surface', 'inventory_value_list'),
        [id('parameter', 'inventory_value_list_company')]: f.scopes[0],
    });
    const readOnly = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, `/?${valuation}`, f.gateways);
    strict_1.default.equal(readOnly.statusCode, 200);
    strict_1.default.match(readOnly.html, /data-platform-slot="list:title"/u);
    strict_1.default.doesNotMatch(readOnly.html, /class="primary-action"[^>]*>New</u);
    const archiveHref = /data-archive-view="hidden" href="([^"]+)">Show archived<\/a>/u.exec(readOnly.html)?.[1];
    strict_1.default.ok(archiveHref);
    const archived = await (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(f.view, archiveHref.replaceAll('&amp;', '&'), f.gateways);
    strict_1.default.equal(archived.statusCode, 200);
    strict_1.default.ok(archived.html.includes(`data-record-id="${f.item}"`));
    strict_1.default.match(archived.html, /data-archive-view="shown"/u);
    strict_1.default.doesNotMatch(readOnly.html, /data-empty-create/u);
});
(0, node_test_1.default)('UI-POLISH-1 fix round 1: only an empty value folds; a zero balance or on-hand figure stays visible', () => {
    for (const shown of [
        'Balance 0.00 USD',
        '0.00 USD',
        'On hand 0',
        '0',
        '0.00',
    ])
        strict_1.default.equal((0, surface_composition_js_1.isQuietFigure)(shown), false, shown);
    for (const empty of ['—', '', undefined])
        strict_1.default.equal((0, surface_composition_js_1.isQuietFigure)(empty), true);
});
(0, node_test_1.default)('UI-POLISH-1 fix round 1: a date-only field comes from its declared type, never from a List display format', async () => {
    const f = await orderEntryWitness();
    const fields = new Set(f.surfaces.flatMap((surface) => (surface.list?.columns ?? []).flatMap((column) => column.format === 'date' ? [column.field] : [])));
    const counted = [...fields].filter((id) => id.endsWith('_counted_at'));
    const effective = [...fields].filter((id) => id.endsWith('_effective_at'));
    strict_1.default.ok(counted.length > 0 && effective.length > 0);
    // Shown with format 'date' in a List, yet an instant with a clock.
    for (const id of [...counted, ...effective])
        strict_1.default.equal((0, field_value_format_js_1.isDateOnlyField)(f.view, id), false, id);
    const id = (local) => `${f.ns}:field.${local}`;
    strict_1.default.equal((0, field_value_format_js_1.isDateOnlyField)(f.view, id('sales_order_requested_date')), true);
    strict_1.default.equal((0, field_value_format_js_1.isDateOnlyField)(f.view, id('sales_order_order_date')), true);
});
(0, node_test_1.default)("UI-POLISH-1 fix round 1: an owner-built record type folds its empty fields, Customize's showWhenEmpty included; a declared header keeps always-show", () => {
    const composition = {
        fields: [
            { columnId: 'a', label: 'Colour', orderKey: 1 },
            { columnId: 'b', label: 'Notes', orderKey: 2 },
            { columnId: 'c', label: 'Pinned', orderKey: 3, showWhenEmpty: true },
            { columnId: 'd', label: 'Weight', orderKey: 4 },
        ],
        children: [],
        actions: [],
    };
    const data = {
        fields: { cells: { a: 'Red', d: '0' } },
        fieldsFailed: false,
    };
    // Owner-built: no declared header. Customize marks its fields showWhenEmpty.
    const built = (0, surface_composition_js_1.renderCompositionFields)({ label: 'Widget', composition }, data);
    strict_1.default.match(built, /<div><dt>Colour<\/dt>/u);
    strict_1.default.match(built, /<div data-field-quiet><dt>Notes<\/dt>/u);
    strict_1.default.match(built, /<div data-field-quiet><dt>Pinned<\/dt>/u);
    strict_1.default.match(built, /<div><dt>Weight<\/dt><dd>0<\/dd>/u, 'a zero is a value');
    strict_1.default.match(built, /Show all fields <span class="muted">\(2 more\)/u);
    // A declared header keeps a field it marks always-show.
    const declared = (0, surface_composition_js_1.renderCompositionFields)({
        label: 'Widget',
        composition: {
            ...composition,
            presentation: { header: { title: 'x', subtitle: [], facts: [] } },
        },
    }, data);
    strict_1.default.match(declared, /<div><dt>Pinned<\/dt>/u);
});
(0, node_test_1.default)('the payment form binds only an unconditional application and refuses a restricted review', async () => {
    for (const permitted of [true, false]) {
        const { authored, bindings } = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true });
        const apply = authored.operations.find((op) => op.operationId === open_item_fixture_js_1.APPLY);
        strict_1.default.ok(apply);
        apply.precondition = {
            kind: 'booleanPredicate',
            schemaVersion: 'v6',
            value: permitted,
        };
        const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
        strict_1.default.equal(compiled.status, 'compiled');
        const policy = new RecordingPolicy('ALLOW');
        const view = await issuedView(runtimeEntry(compiled, policy, {
            a: identity(tenantA, environmentA, principalA),
        }), 'a');
        const surfaceId = 'northstar.app:surface.custom_receipt_detail';
        const surface = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((s) => s.surfaceId === surfaceId);
        strict_1.default.ok(surface);
        const binding = (0, surface_contract_js_1.readCompiledSurfaceDataBinding)(view, surface);
        const offered = binding.operations.some((op) => op.operationId === open_item_fixture_js_1.APPLY && op.paymentApplication);
        strict_1.default.equal(offered, permitted, 'the payment form must respect the declared precondition');
        if (permitted)
            continue;
        const executor = new OrderEntryExecutor();
        const entry = surface.workspace.entry;
        const company = executor.seed('legal_entity', {
            [entry.companyStateFieldId]: entry.activeStateId,
            [entry.companyNameFieldId]: 'Company',
        });
        const params = new URLSearchParams({
            surface: surfaceId,
            record: (0, node_crypto_1.randomUUID)(),
            [binding.query.legalEntityScope.operand.parameterId]: company,
        });
        const rejected = await (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, '/?' + params, {
            operationId: open_item_fixture_js_1.APPLY,
            paymentAction: 'review',
            expectedRevision: '1',
            balanceTarget: (0, node_crypto_1.randomUUID)(),
            balanceAmount: '12.33',
        }, semanticGateways(policy, executor));
        strict_1.default.equal(rejected.statusCode, 422);
        strict_1.default.match(rejected.html, /Operation unavailable/u);
        strict_1.default.deepEqual(executor.calls, []);
    }
});
