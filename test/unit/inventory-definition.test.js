"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const use_orders_design_js_1 = require("../helpers/use-orders-design.js");
const node_fs_1 = require("node:fs");
const document_posting_js_1 = require("../../packages/canonical-model/src/document-posting.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const quantity_entry_schema_js_1 = require("../../packages/canonical-model/src/quantity-entry-schema.js");
const document_stock_dependencies_js_1 = require("../../packages/compiler/src/document-stock-dependencies.js");
const document_posting_admission_js_1 = require("../../packages/compiler/src/document-posting-admission.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const document_stock_fixture_js_1 = require("../helpers/document-stock-fixture.js");
const helpers_js_1 = require("../compiler/helpers.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const engine_transition_moves_js_1 = require("../../packages/canonical-model/src/engine-transition-moves.js");
const inventory_document_posting_js_1 = require("../../packages/canonical-model/src/inventory-document-posting.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const index_js_3 = require("../../packages/domain/src/inventory/index.js");
const assert_composed_inventory_js_1 = require("../helpers/assert-composed-inventory.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const ns = 'northstar.app';
const fields = (definition) => new Map(definition.fields.map((value) => [value.fieldId, value]));
const transaction = (name) => `${ns}:field.inventory_transaction_${name}`;
/**
 * The four fields a stock document never has typed (owner ruling R5'). They
 * stay required: the editor's first save writes them, because a released
 * field's NOT NULL is not a storage transition the planner admits.
 */
const WRITTEN_AT_FIRST_SAVE = [
    'source_type',
    'source_id',
    'recorded_at',
    'actor_id',
];
(0, node_test_1.default)('INVENTORY-PARITY: the product mounts stock documents numbered STK-000001, their source, recorded time and actor still required', () => {
    const composed = (0, index_js_3.inventoryModuleDefinition)(ns, { documentEntry: true });
    strict_1.default.doesNotThrow(() => (0, index_js_2.normalizeApplicationPackage)(composed));
    const declared = fields(composed);
    strict_1.default.deepEqual(declared.get(transaction('number')).numbering, {
        kind: 'documentSequence',
        sequenceId: `${ns}:document_sequence.inventory_transaction`,
        prefix: 'STK',
        minimumDigits: 6,
        start: 1,
    });
    for (const name of WRITTEN_AT_FIRST_SAVE) {
        strict_1.default.equal(declared.get(transaction(name)).presence, 'required', name);
        strict_1.default.equal(declared.get(transaction(name)).defaultSemantics, 'none', name);
    }
    // Release verification's probe draft takes the first type option, a goods
    // receipt, so the route's declared refusal is the first one it meets.
    strict_1.default.equal(declared.get(transaction('type')).fieldType.options?.[0]?.optionId, `${ns}:option.inventory_transaction_type_goods_receipt`);
});
(0, node_test_1.default)('INVENTORY-PARITY: the standalone kernel harness keeps the module it has always compiled', () => {
    const standalone = (0, index_js_3.inventoryModuleDefinition)(ns);
    strict_1.default.deepEqual((0, index_js_3.inventoryModuleDefinition)(ns, {}), standalone);
    const declared = fields(standalone);
    strict_1.default.equal(declared.get(transaction('number')).numbering, undefined);
    // Document entry adds numbering and the stock count workflow's evidence.
    const composed = fields((0, index_js_3.inventoryModuleDefinition)(ns, { documentEntry: true }));
    const differing = [...composed.keys()].filter((fieldId) => JSON.stringify(composed.get(fieldId)) !==
        JSON.stringify(declared.get(fieldId)));
    strict_1.default.deepEqual(differing, [
        transaction('number'),
        `${ns}:field.stock_count_number`,
        `${ns}:field.stock_count_state`,
        `${ns}:field.stock_count_count_type`,
        `${ns}:field.stock_count_counting_mode`,
        `${ns}:field.stock_count_line_physical_quantity`,
        // LOT-SERIAL-2: the number each count line speaks for.
        `${ns}:field.stock_count_line_tracking_number`,
    ]);
});
(0, node_test_1.default)('STOCK-COUNTS: the product mounts stock counts numbered CNT-000001 with Start counting, Review, Post, Return to counting and Cancel count on the posting route; a reviewed or cancelled count is frozen and the companion relations are retired', () => {
    const composed = (0, index_js_3.inventoryModuleDefinition)(ns, { documentEntry: true });
    strict_1.default.doesNotThrow(() => (0, index_js_2.normalizeApplicationPackage)(composed));
    strict_1.default.deepEqual(fields(composed).get(`${ns}:field.stock_count_number`).numbering, {
        kind: 'documentSequence',
        sequenceId: `${ns}:document_sequence.stock_count`,
        prefix: 'CNT',
        minimumDigits: 6,
        start: 1,
    });
    const state = (local) => ({
        field: {
            kind: 'fieldReference',
            schemaVersion: 'v6',
            targetId: `${ns}:field.stock_count_state`,
        },
        kind: 'fieldComparisonPredicate',
        operator: 'equals',
        schemaVersion: 'v6',
        value: {
            kind: 'textValue',
            schemaVersion: 'v6',
            value: `${ns}:option.stock_count_state_${local}`,
        },
    });
    const operations = composed.operations;
    const operation = (local) => operations.find((value) => value.operationId === `${ns}:operation.${local}`);
    // Each command acts in its states, on the posting capability's route.
    const either = (...locals) => ({
        kind: 'anyPredicate',
        schemaVersion: 'v6',
        terms: locals.map(state),
    });
    // A reversal is never returned to counting (review round 1, SC-6).
    const notReversal = {
        kind: 'notPredicate',
        schemaVersion: 'v6',
        term: {
            field: {
                kind: 'fieldReference',
                schemaVersion: 'v6',
                targetId: `${ns}:field.stock_count_kind`,
            },
            kind: 'fieldComparisonPredicate',
            operator: 'equals',
            schemaVersion: 'v6',
            value: {
                kind: 'textValue',
                schemaVersion: 'v6',
                value: `${ns}:option.stock_count_kind_reversal`,
            },
        },
    };
    strict_1.default.deepEqual(operation('stock_count_reopen').precondition, {
        kind: 'allPredicate',
        schemaVersion: 'v6',
        terms: [state('reviewed'), notReversal],
    }, 'Return to counting is declared for a reviewed count that is not a reversal (SC-6)');
    strict_1.default.deepEqual(['start', 'review', 'post', 'reopen', 'cancel'].map((action) => {
        const value = operation(`stock_count_${action}`);
        return [
            value.label,
            value.tier,
            value.effect.kind,
            value.effect.capability?.targetId,
            value.confirmation,
            value.precondition,
        ];
    }), [
        ['Start counting', state('draft'), 'none'],
        ['Review', state('counting'), 'none'],
        ['Post', state('reviewed'), 'humanRequired'],
        [
            'Return to counting',
            {
                kind: 'allPredicate',
                schemaVersion: 'v6',
                terms: [state('reviewed'), notReversal],
            },
            'none',
        ],
        [
            'Cancel count',
            either('draft', 'counting', 'reviewed'),
            'humanRequired',
        ],
    ].map(([label, precondition, confirmation]) => [
        label,
        'o1',
        'registeredCapabilityEffect',
        'northstar.inventory:capability.posting',
        confirmation,
        precondition,
    ]));
    // The standalone kernel harness has no count route.
    strict_1.default.equal((0, index_js_3.inventoryModuleDefinition)(ns).operations.some((value) => /:operation\.stock_count_(start|review|post|reopen|cancel)$/u.test(value.operationId)), false);
    // A count and its lines change generically only while a draft or counting.
    for (const action of ['create', 'update', 'archive', 'restore'])
        strict_1.default.deepEqual(operation(`stock_count_${action}`).precondition, {
            kind: 'allPredicate',
            schemaVersion: 'v6',
            terms: ['reviewed', 'posted', 'cancelled'].map((local) => ({
                kind: 'notPredicate',
                schemaVersion: 'v6',
                term: state(local),
            })),
        });
    // The posting kernel's companions are retired from every generic input.
    const relations = composed.relations;
    for (const local of [
        'stock_count_transaction',
        'stock_count_line_transaction_line',
    ])
        strict_1.default.equal(relations.find((value) => value.relationId === `${ns}:relation.${local}`)
            .lifecycle, 'retired', local);
});
(0, node_test_1.default)('INTERACT-1: composed stock tasks retain the governed posting operation', () => {
    const application = (0, use_orders_design_js_1.ordersDesign)();
    const inventory = (0, index_js_3.inventoryModuleDefinition)(ns, {
        companyReorderRule: true,
        listPricingPolicy: true,
        documentEntry: true,
    });
    const surfaces = application.surfaces;
    const check = (candidate) => (0, assert_composed_inventory_js_1.assertComposedInventoryCollection)('surfaces', candidate, inventory.surfaces, ns);
    strict_1.default.doesNotThrow(() => check(surfaces));
    const changed = structuredClone(surfaces);
    const document = changed.find((surface) => surface.surfaceId === `${ns}:surface.inventory_transaction_detail`);
    const composition = document.composition;
    composition.actions[0].steps[0].operation.targetId = `${ns}:operation.inventory_transaction_update`;
    strict_1.default.throws(() => check(changed), /stock task is one governed Post/u);
});
(0, node_test_1.default)('X9 compiles a quantity-only issue with its required cost link on either scope', () => {
    for (const [name, scope] of [
        ['custom_material_slip', 'line'],
        ['custom_kit_draw', 'header'],
    ]) {
        const { app, block, operation } = (0, document_stock_fixture_js_1.stockIssueFixture)(name, scope);
        delete app.staffRoles;
        const result = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(app)));
        const operations = (0, helpers_js_1.projectionPayload)(result, index_js_1.PROJECTION_FAMILY_IDS.operationCatalog);
        if (name === 'custom_material_slip') {
            // Pin the composed fixture (re-pinned at TRAIN-10: the draft gained its reversal date; at batch-244: the comparative statements and the three company Tasks; at batch-245: STOCK-ACCOUNT-SETUP-1's stock setup task, the recognition and bank Tasks; at batch-246: the reservation's held-for record and line; at batch-247A: ACCOUNTING-WIRING-1/2's bank Complete Task confirmation, review reference and page inputs, the Match description and the optional intercompany post preview code; at batch-247: the four fixed-asset Tasks; at batch-253: the stock setup task's description; at LOT-SERIAL-2: the tracking member on item, movement and every stock line, and the number inputs of the Tasks; at SUPPLIER-CREDIT-1: the sentences of Put account and Set up chart; at batch-257: the numbers of LOT-SERIAL-2's two readers, 154 and 155).
            strict_1.default.equal(result.releaseRoot, '6d0bc231a9bdee9bc69d567994d8c733c7b6f3d7043028a3175115fbcfb0d5c8');
        }
        const issued = operations.operations.find((o) => o.operationId === operation.operationId);
        strict_1.default.deepEqual(issued.documentPosting, block);
        (0, semantic_operation_gateway_js_1.assertPinnedOperationDefinition)(issued);
        strict_1.default.equal(result.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_1.PROJECTION_FAMILY_IDS.operationCatalog)?.requiredRuntimeCapability.minimumVersion, inventory_document_posting_js_1.STOCK_ISSUE_OPERATION_READER);
        strict_1.default.deepEqual((0, engine_transition_moves_js_1.engineTransitionMoves)(operations).filter((move) => move.operationId === operation.operationId), [
            {
                operationId: operation.operationId,
                recordTypeId: block.header.entity,
                fieldId: block.state.field,
                from: block.state.from,
                to: block.state.to,
                via: 'command',
            },
        ]);
    }
});
(0, node_test_1.default)('X9 compile, activation and request admission refuse the same invalid declarations', () => {
    const { app, operation } = (0, document_stock_fixture_js_1.stockIssueFixture)();
    const bytes = (0, helpers_js_1.normalizedBytes)(app);
    const result = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)(bytes));
    const originalCatalog = (0, helpers_js_1.projectionPayload)(result, index_js_1.PROJECTION_FAMILY_IDS.operationCatalog);
    const queries = (0, helpers_js_1.projectionPayload)(result, index_js_1.PROJECTION_FAMILY_IDS.queryCatalog);
    const storage = (0, helpers_js_1.projectionPayload)(result, index_js_1.PROJECTION_FAMILY_IDS.storageTarget);
    const checks = [
        [
            'shared cost target',
            (s, _p, roles) => {
                s.relations.find((r) => r.relationId === roles.costObject).targetEntity.targetId = ns + ':entity.item';
            },
            'role.costObject',
        ],
        [
            'optional cost link',
            (s, _p, roles) => {
                s.relations.find((r) => r.relationId === roles.costObject).required = false;
            },
            'role.costObject',
        ],
        [
            'missing cost role',
            (_s, _p, roles) => {
                delete roles.costObject;
            },
            'roles',
        ],
        [
            'two cost scopes',
            (_s, _p, roles) => {
                roles.headerCostObject = roles.costObject;
            },
            'roles',
        ],
        [
            'cost link outside document',
            (_s, _p, roles) => {
                roles.costObject = ns + ':relation.shipment_order';
            },
            'role.costObject',
        ],
        [
            'wrong item type',
            (s, _p, roles) => {
                s.relations.find((r) => r.relationId === roles.item).targetEntity.targetId = ns + ':entity.location';
            },
            'role.item',
        ],
        [
            'line location bound on header',
            (s, p, roles) => {
                s.relations.find((r) => r.relationId === roles.location).sourceEntity.targetId = p.documentPosting.header.entity;
            },
            'role.location',
        ],
        [
            'civil date in instant role',
            (_s, p, roles) => {
                roles.effectiveAt =
                    p.documentPosting.header.entity.replace(':entity.', ':field.') +
                        '_date';
            },
            'role.effectiveAt',
        ],
        [
            'quantity with more than twenty integer digits',
            (s, _p, roles) => {
                s.fields.find((f) => f.fieldId === roles.quantity).fieldType.precision = 38;
            },
            'role.quantity',
        ],
        [
            'text quantity',
            (_s, _p, roles) => {
                roles.quantity = roles.unit;
            },
            'role.quantity',
        ],
        [
            'blockless alias',
            (_s, p) => {
                delete p.documentPosting;
                p.readBack.targetId = ns + ':query.inventory_transaction_get';
            },
            'legacyRoute',
        ],
        [
            'retired blockless alias',
            (_s, p) => {
                delete p.documentPosting;
                p.lifecycle = 'retired';
            },
            'legacyRoute',
        ],
        [
            'old wire on stock capability',
            (_s, p) => {
                p.documentPosting.bindingVersion = 'documentPosting/v1';
                delete p.documentPosting.effect;
                delete p.documentPosting.costing;
            },
            'bindingVersion',
        ],
    ];
    for (const [label, mutate, reason] of checks) {
        const authored = structuredClone(app);
        const authoredPost = authored.operations.find((op) => op.operationId === operation.operationId);
        mutate(authored, authoredPost, authoredPost.documentPosting.roles);
        const state = (0, index_js_2.normalizeApplicationPackage)(authored);
        const post = state.operations.find((op) => op.operationId === operation.operationId);
        const catalog = structuredClone(originalCatalog);
        const entry = catalog.operations.find((op) => op.operationId === post.operationId);
        if (post.documentPosting)
            entry.documentPosting = post.documentPosting;
        else
            delete entry.documentPosting;
        entry.readBackQueryId = post.readBack.targetId;
        entry.lifecycle = post.lifecycle;
        const failure = (0, index_js_1.compileApplication)((0, helpers_js_1.compilerInput)(Buffer.from((0, index_js_2.canonicalize)(state))));
        strict_1.default.equal(failure.status, 'failed', label);
        strict_1.default.ok(failure.diagnostics.some((d) => d.rule === reason), label + ' ' + JSON.stringify(failure.diagnostics));
        for (const plan of [storage, undefined]) {
            const problem = (0, document_posting_admission_js_1.documentPostingReleaseProblem)(state, catalog, queries, plan);
            strict_1.default.equal(problem?.reason, reason, label);
        }
    }
    for (const unsupported of [{ effect: 'reserve' }, { costing: 'average' }]) {
        const { app: changed, block } = (0, document_stock_fixture_js_1.stockIssueFixture)();
        Object.assign(block, unsupported);
        strict_1.default.throws(() => (0, helpers_js_1.normalizedBytes)(changed), /CANON_SCHEMA_INVALID/u);
        const state = JSON.parse(new TextDecoder().decode(bytes));
        const post = state.operations.find((op) => op.operationId === operation.operationId);
        Object.assign(post.documentPosting, unsupported);
        const catalog = structuredClone(originalCatalog);
        catalog.operations.find((op) => op.operationId === post.operationId).documentPosting = post.documentPosting;
        for (const plan of [storage, undefined])
            strict_1.default.equal((0, document_posting_admission_js_1.documentPostingReleaseProblem)(state, catalog, queries, plan)?.reason, 'binding');
    }
    const state = JSON.parse(new TextDecoder().decode(bytes));
    const costLinkId = operation.documentPosting.roles.costObject;
    const misclassified = structuredClone(storage);
    const relation = misclassified.relations.find((r) => r.relationId === costLinkId);
    misclassified.entities.find((e) => e.entityId === relation.targetEntityId).legalEntity.familyClassification = 'tenantShared';
    const nullable = structuredClone(storage);
    nullable.relations.find((r) => r.relationId === costLinkId).relationColumn.nullable = true;
    for (const invalid of [misclassified, nullable]) {
        strict_1.default.equal((0, document_posting_admission_js_1.documentPostingReleaseProblem)(state, originalCatalog, queries, invalid)
            ?.reason, 'role.costObject');
    }
    const missingReadBack = {
        queries: queries.queries.filter((query) => query.queryId !== operation.readBack.targetId),
    };
    const forged = structuredClone(originalCatalog);
    delete forged.operations.find((op) => op.operationId === operation.operationId).documentPosting;
    for (const plan of [storage, undefined]) {
        strict_1.default.equal((0, document_posting_admission_js_1.documentPostingReleaseProblem)(state, originalCatalog, queries, plan), undefined);
        strict_1.default.equal((0, document_posting_admission_js_1.documentPostingReleaseProblem)(state, forged, queries, plan)?.reason, 'catalog');
        strict_1.default.equal((0, document_posting_admission_js_1.documentPostingReleaseProblem)(state, originalCatalog, missingReadBack, plan)?.reason, 'catalog');
    }
});
(0, node_test_1.default)('X9 takes precedence over every legacy command before preparation or execution touches storage', async () => {
    const current = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).application.compiled;
    const catalogs = (0, helpers_js_1.projectionPayload)(current, index_js_1.PROJECTION_FAMILY_IDS.operationCatalog);
    const queries = (0, helpers_js_1.projectionPayload)(current, index_js_1.PROJECTION_FAMILY_IDS.queryCatalog);
    const { block } = (0, document_stock_fixture_js_1.stockIssueFixture)();
    const state = JSON.parse(new TextDecoder().decode(current.normalizedDefinitionBytes));
    const hasField = (id, entityId) => state.fields.some((f) => f.fieldId === id &&
        f.entity.targetId === entityId &&
        f.lifecycle === 'active');
    let reads = 0;
    const executor = inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY.create({
        releaseContentHash: current.releaseRoot,
        releaseId: '00000000-0000-4000-8000-000000000001',
        projection: (family) => {
            reads++;
            if (family === index_js_1.PROJECTION_FAMILY_IDS.operationCatalog)
                return { payload: catalogs, contentHash: 'b'.repeat(64) };
            return {
                payload: (0, helpers_js_1.projectionPayload)(current, index_js_1.PROJECTION_FAMILY_IDS.storageTarget),
                contentHash: 'a'.repeat(64),
            };
        },
    });
    // Made once: the storage plan and the operations; and for the posting kernel
    // the operations and the pages again, which name who holds stock
    // (WAITING-STOCK-1). No command below reads any of them.
    strict_1.default.equal(reads, 4);
    const routes = [];
    for (const op of catalogs.operations.filter((o) => o.effect.capability?.targetId === block.engine)) {
        const readBackDefinition = queries.queries.find((q) => q.queryId === op.readBackQueryId);
        routes.push((0, inventory_document_posting_js_1.legacyInventoryRoute)(op, readBackDefinition.sourceEntityId, hasField));
        const request = {
            definition: { ...op, documentPosting: block },
            readBackDefinition,
        };
        for (const invoke of [
            executor.prepareAuthorization.bind(executor),
            executor.execute.bind(executor),
        ])
            await strict_1.default.rejects(invoke(request), {
                code: 'INVENTORY_DOCUMENT_UNAVAILABLE',
            });
    }
    strict_1.default.deepEqual(routes.sort(), [
        'cancel',
        'document',
        'post',
        'reopen',
        'review',
        'start',
    ]);
    strict_1.default.equal(reads, 4, 'a command read the release before it was refused');
    const legacy = catalogs.operations.find((o) => o.operationId.endsWith(':operation.inventory_transaction_post'));
    const readBackDefinition = queries.queries.find((q) => q.queryId === legacy.readBackQueryId);
    const request = {
        definition: { ...legacy, operationId: ns + ':operation.unknown' },
        readBackDefinition,
    };
    for (const invoke of [
        executor.prepareAuthorization.bind(executor),
        executor.execute.bind(executor),
    ])
        await strict_1.default.rejects(invoke(request), /the posting capability route is not the admitted operation/u);
});
(0, node_test_1.default)('X9 preserves the shipped application and shell release roots and catalog bytes', () => {
    const stored = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'));
    const parent = stored.applications.at(-2) ?? stored.bootstrap;
    const head = stored.application;
    const input = (0, helpers_js_1.compilerInput)(head.normalizedDefinitionBytes, (0, index_js_1.expectedActiveReleaseFrom)(parent.compiled));
    const compiled = (0, helpers_js_1.mustCompile)({
        ...input,
        profile: {
            ...input.profile,
            compilerSemanticProfileVersion: head.compiled.bundle.releaseManifest.compilerSemanticProfileVersion,
        },
    });
    strict_1.default.equal(compiled.releaseRoot, head.compiled.releaseRoot);
    strict_1.default.deepEqual(compiled.bundle.artifacts.map((a) => Buffer.from(a.canonicalBytes)), head.compiled.bundle.artifacts.map((a) => Buffer.from(a.canonicalBytes)));
    const shell = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/shell.authored.json', 'utf8')))));
    strict_1.default.equal(shell.releaseRoot, JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/shell.compiled.json', 'utf8'))
        .releaseRoot);
});
(0, node_test_1.default)('a full return names the posted issue operation and raises the operation reader', () => {
    const fixture = (0, document_stock_fixture_js_1.stockIssueApplication)(true);
    const release = (0, composed_application_runtime_js_1.parseCompiledApplication)(fixture.application).application;
    const projection = release.compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_1.PROJECTION_FAMILY_IDS.operationCatalog);
    strict_1.default.equal(projection?.requiredRuntimeCapability.minimumVersion, inventory_document_posting_js_1.STOCK_RETURN_OPERATION_READER);
    strict_1.default.equal(fixture.storage.documentStock?.version, 6);
    const fullReturn = fixture.fullReturn;
    strict_1.default.equal(fullReturn.block.issueOperation, fixture.operation.operationId);
    strict_1.default.deepEqual(fixture.storage.documentStock.operations.find((o) => o.operationId === fullReturn.operation.operationId)?.block, fullReturn.block);
});
(0, node_test_1.default)('a cumulative v2 issue is admitted and a return requires its own typed issue reference', () => {
    const f = (0, document_stock_fixture_js_1.stockIssueFixture)();
    f.block.bindingVersion = 'documentStock/v2';
    const reverse = (0, document_stock_fixture_js_1.addFullReturn)(f, 'custom_material_slip');
    const valid = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(f.app)));
    const catalog = (0, helpers_js_1.projectionPayload)(valid, index_js_1.PROJECTION_FAMILY_IDS.operationCatalog);
    const queries = (0, helpers_js_1.projectionPayload)(valid, index_js_1.PROJECTION_FAMILY_IDS.queryCatalog);
    const storage = (0, helpers_js_1.projectionPayload)(valid, index_js_1.PROJECTION_FAMILY_IDS.storageTarget);
    const moves = (0, engine_transition_moves_js_1.engineTransitionMoves)(catalog);
    strict_1.default.ok(moves.some((m) => m.operationId === reverse.operation.operationId &&
        m.recordTypeId === reverse.block.header.entity));
    reverse.block.issueOperation = reverse.operation.operationId;
    const invalid = (0, helpers_js_1.normalizedBytes)(f.app);
    const result = (0, index_js_1.compileApplication)((0, helpers_js_1.compilerInput)(invalid));
    strict_1.default.equal(result.status, 'failed');
    strict_1.default.ok(result.diagnostics.some((d) => d.rule === 'originalIssue'));
    catalog.operations.find((o) => o.operationId === reverse.operation.operationId).documentPosting.issueOperation = reverse.operation.operationId;
    const revision = JSON.parse(Buffer.from(invalid).toString());
    for (const plan of [storage, undefined])
        strict_1.default.equal((0, document_posting_admission_js_1.documentPostingReleaseProblem)(revision, catalog, queries, plan)?.reason, 'originalIssue');
});
(0, node_test_1.default)('valued issue and return require the next operation reader and the pinned cost reads', () => {
    const f = (0, document_stock_fixture_js_1.stockIssueApplication)(true, true);
    const release = (0, composed_application_runtime_js_1.parseCompiledApplication)(f.application).application;
    const catalog = release.compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_1.PROJECTION_FAMILY_IDS.operationCatalog);
    strict_1.default.equal(catalog?.requiredRuntimeCapability.minimumVersion, inventory_document_posting_js_1.STOCK_VALUED_OPERATION_READER);
    const route = f.storage.documentStock;
    strict_1.default.ok(route && 'members' in route && 'reversalField' in route.members);
    strict_1.default.equal(route.version, 7);
    strict_1.default.equal(route.dependencySetRoot, document_stock_dependencies_js_1.DOCUMENT_VALUED_DEPENDENCY_ROOT);
    for (const member of [route.members.movement, route.members.transaction]) {
        strict_1.default.equal(Object.hasOwn(member, 'receive'), false, 'v3 acquired a fresh inflow role');
        const physical = f.storage.entities
            .flatMap((e) => e.columns)
            .find((c) => c.canonicalFieldId === member.field);
        strict_1.default.ok(!physical.fieldContract.enumOptionIds.some((id) => id.endsWith('_receive')), 'v3 storage gained a receive option');
    }
    for (const o of route.operations) {
        strict_1.default.equal(o.block.costing, 'movingAverage');
        strict_1.default.ok(o.reads.some((r) => r.queryId === 'northstar.app:query.vendor_bill_list'));
    }
});
(0, node_test_1.default)('a valued declaration refuses a cost operand withheld by its dependency query', () => {
    const { app, block } = (0, document_stock_fixture_js_1.stockIssueFixture)();
    block.bindingVersion = 'documentStock/v3';
    block.costing = 'movingAverage';
    const source = app.queries.find((q) => q.queryId === 'northstar.app:query.goods_receipt_line_list');
    const unitCost = 'northstar.app:field.goods_receipt_line_unit_cost';
    const visible = source.selections.filter((s) => s.field.targetId !== unitCost);
    strict_1.default.equal(visible.length, source.selections.length - 1);
    source.selections = visible;
    const result = (0, index_js_1.compileApplication)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(app)));
    strict_1.default.equal(result.status, 'failed');
    strict_1.default.ok(result.diagnostics.some((d) => d.rule === 'dependencies'));
});
(0, node_test_1.default)('fresh receive pins its own reader, operation, grants and physical roles', () => {
    const f = (0, document_stock_fixture_js_1.stockIssueApplication)(false, false, false, 'receive');
    const { compiled, normalizedDefinitionBytes } = (0, composed_application_runtime_js_1.parseCompiledApplication)(f.application).application;
    const state = JSON.parse(Buffer.from(normalizedDefinitionBytes).toString());
    const family = index_js_1.PROJECTION_FAMILY_IDS.operationCatalog;
    const catalog = (0, helpers_js_1.projectionPayload)(compiled, family);
    const queries = (0, helpers_js_1.projectionPayload)(compiled, index_js_1.PROJECTION_FAMILY_IDS.queryCatalog);
    const op = catalog.operations.find((o) => o.operationId === f.operation.operationId);
    strict_1.default.deepEqual(op.documentPosting, f.block);
    (0, semantic_operation_gateway_js_1.assertPinnedOperationDefinition)(op);
    strict_1.default.equal(compiled.bundle.releaseManifest.projections.find((p) => p.familyId === family)?.requiredRuntimeCapability.minimumVersion, 123, 'fresh receive requires reader 123');
    // Older quantity-entry catalogs allowed a range of compatible floors.
    strict_1.default.equal((0, document_posting_engines_js_1.postingReaderMatches)(catalog, quantity_entry_schema_js_1.QUANTITY_ENTRY_OPERATION_READER, 122), false, 'quantity entry admitted an old receive reader');
    strict_1.default.equal((0, document_posting_engines_js_1.postingReaderMatches)(catalog, quantity_entry_schema_js_1.QUANTITY_ENTRY_OPERATION_READER, 123), true);
    const route = f.storage.documentStock;
    strict_1.default.ok(route?.version === 8, 'receive requires a distinct dependency version');
    strict_1.default.equal(route.dependencySetRoot, document_stock_dependencies_js_1.DOCUMENT_RECEIVE_DEPENDENCY_ROOT);
    strict_1.default.equal(route.extends, document_stock_dependencies_js_1.DOCUMENT_VALUED_DEPENDENCY_ROOT);
    const entry = route.operations.find((o) => o.operationId === f.operation.operationId);
    strict_1.default.deepEqual(entry.block, f.block);
    strict_1.default.equal(entry.block.effect, 'receive');
    strict_1.default.equal(entry.block.costing, 'quantityOnly');
    const problem = (storage) => (0, document_posting_admission_js_1.documentPostingReleaseProblem)(state, catalog, queries, storage)?.reason;
    strict_1.default.equal(problem(f.storage), undefined);
    const oldRoot = structuredClone(f.storage);
    oldRoot.documentStock.dependencySetRoot = document_stock_dependencies_js_1.DOCUMENT_VALUED_DEPENDENCY_ROOT;
    strict_1.default.equal(problem(oldRoot), 'dependencies', 'receive accepted the previous dependency root');
    for (const [key, id] of [
        ['movement', 'inventory_posting_role_receive'],
        ['transaction', 'inventory_transaction_type_receive'],
    ]) {
        const member = route.members[key];
        strict_1.default.equal(member.receive, ns + ':option.' + id);
        const forged = structuredClone(f.storage);
        const changed = forged.documentStock;
        strict_1.default.ok(changed?.version === 8);
        changed.members[key].receive = member.issue;
        strict_1.default.equal(problem(forged), 'dependencies', 'receive trusted a substituted ' + key + ' role');
        const drift = structuredClone(f.storage);
        const col = drift.entities
            .flatMap((e) => e.columns)
            .find((c) => c.canonicalFieldId === member.field);
        const ids = col.fieldContract.enumOptionIds;
        strict_1.default.equal(ids.filter((value) => value === member.receive).length, 1);
        col.fieldContract.enumOptionIds = ids.filter((value) => value !== member.receive);
        strict_1.default.equal(problem(drift), 'dependencies', 'receive ignored the missing ' + key + ' option');
    }
    const item = entry.reads.find((r) => r.entityId === ns + ':entity.item');
    const location = entry.reads.find((r) => r.entityId === ns + ':entity.location');
    strict_1.default.ok(item.queryId && item.permissionId && location.permissionId);
    const switched = structuredClone(f.storage);
    const read = switched
        .documentStock.operations.find((o) => o.operationId === entry.operationId)
        .reads.find((r) => r.queryId === item.queryId);
    read.permissionId = location.permissionId;
    strict_1.default.equal(problem(switched), 'dependencies', 'receive accepted a different read permission');
    // The confirmation follows the released get before the write checks run.
    const line = entry.reads.find((r) => r.entityId === f.block.header.entity + '_line');
    strict_1.default.ok(line.queryId && line.permissionId !== location.permissionId);
    const catalogWith = (change) => {
        const copy = structuredClone(queries);
        const get = copy.queries.find((q) => q.queryId === line.queryId);
        if (change === 'duplicate')
            copy.queries.push({ ...get });
        else
            Object.assign(get, change);
        return copy;
    };
    const withheld = structuredClone(state);
    const lineGet = withheld.queries.find((q) => q.queryId === line.queryId);
    strict_1.default.equal(lineGet.filter.kind, 'booleanPredicate');
    strict_1.default.equal(lineGet.filter.value, true);
    lineGet.filter.value = false;
    for (const storage of [undefined, f.storage]) {
        strict_1.default.equal((0, document_posting_admission_js_1.documentPostingReleaseProblem)(withheld, catalog, queries, storage)?.reason, 'dependencies', 'receive widened a withheld line read');
        strict_1.default.equal((0, document_posting_admission_js_1.documentPostingReleaseProblem)(state, catalog, queries, storage), undefined);
        for (const change of [
            { permissionId: location.permissionId },
            { sourceEntityId: location.entityId },
            { tier: 'q1' },
            { lifecycle: 'retired' },
            { queryType: 'list' },
            'duplicate',
        ]) {
            strict_1.default.equal((0, document_posting_admission_js_1.documentPostingReleaseProblem)(state, catalog, catalogWith(change), storage)?.reason, 'dependencies', 'receive accepted a crossed compiled get ' + JSON.stringify(change));
        }
    }
    // Check the declaration without a storage projection so an independent
    // comparison of the compiled catalog cannot hide a missing grant check.
    const altered = structuredClone(state);
    const permission = altered.permissions.find((p) => p.permissionId === item.permissionId);
    permission.resource.targetId = location.entityId;
    strict_1.default.equal((0, document_posting_admission_js_1.documentPostingReleaseProblem)(altered, catalog, queries)?.reason, 'dependencies', 'receive accepted a crossed item grant');
    const missing = structuredClone(state);
    missing.queries = missing.queries.filter((q) => q.queryId !== item.queryId);
    strict_1.default.equal((0, document_posting_admission_js_1.documentPostingReleaseProblem)(missing, catalog, queries)?.reason, 'dependencies', 'receive admitted a missing item read');
});
(0, node_test_1.default)('fresh receive cannot borrow issue, mirror or valued bindings', () => {
    const { block, operation } = (0, document_stock_fixture_js_1.stockIssueFixture)();
    const valid = {
        ...block,
        bindingVersion: 'documentStock/v4',
        effect: 'receive',
    };
    strict_1.default.ok(document_posting_js_1.DocumentPostingBinding.safeParse(valid).success);
    for (const unsupported of [
        { effect: 'issue' },
        { effect: 'return' },
        { issueOperation: operation.operationId },
        { costing: 'movingAverage' },
        { bindingVersion: 'documentStock/v1' },
        { bindingVersion: 'documentStock/v2' },
        { bindingVersion: 'documentStock/v3' },
    ])
        strict_1.default.equal(document_posting_js_1.DocumentPostingBinding.safeParse({ ...valid, ...unsupported }).success, false, 'receive accepted ' + JSON.stringify(unsupported));
});
(0, node_test_1.default)('an actual receipt binds its price, currency and authorized cost reads to the released columns', () => {
    const f = (0, document_stock_fixture_js_1.stockIssueApplication)(false, true, false, 'receive');
    const { compiled, normalizedDefinitionBytes } = (0, composed_application_runtime_js_1.parseCompiledApplication)(f.application).application;
    const model = JSON.parse(Buffer.from(normalizedDefinitionBytes).toString());
    const family = index_js_1.PROJECTION_FAMILY_IDS.operationCatalog;
    const catalog = (0, helpers_js_1.projectionPayload)(compiled, family);
    const queries = (0, helpers_js_1.projectionPayload)(compiled, index_js_1.PROJECTION_FAMILY_IDS.queryCatalog);
    const op = catalog.operations.find((o) => o.operationId === f.operation.operationId);
    (0, semantic_operation_gateway_js_1.assertPinnedOperationDefinition)(op);
    strict_1.default.ok('documentPosting' in op);
    strict_1.default.deepEqual(op.documentPosting, f.block);
    strict_1.default.equal(compiled.bundle.releaseManifest.projections.find((p) => p.familyId === family)?.requiredRuntimeCapability.minimumVersion, 125, 'actual receipt did not require the priced reader');
    strict_1.default.equal((0, document_posting_engines_js_1.postingReaderMatches)(catalog, quantity_entry_schema_js_1.QUANTITY_ENTRY_OPERATION_READER, 124), false);
    strict_1.default.equal((0, document_posting_engines_js_1.postingReaderMatches)(catalog, quantity_entry_schema_js_1.QUANTITY_ENTRY_OPERATION_READER, 125), true);
    const route = f.storage.documentStock;
    strict_1.default.ok(route?.version === 9, 'actual receipt used an older dependency set');
    strict_1.default.equal(route.dependencySetRoot, document_stock_dependencies_js_1.DOCUMENT_PRICED_RECEIVE_DEPENDENCY_ROOT);
    strict_1.default.equal(route.extends, document_stock_dependencies_js_1.DOCUMENT_RECEIVE_DEPENDENCY_ROOT);
    const entry = route.operations.find((o) => o.operationId === f.operation.operationId);
    strict_1.default.deepEqual(entry.block, f.block);
    strict_1.default.ok('factReadQueryId' in entry &&
        entry.factReadQueryId === f.operation.readBack.targetId, 'actual receipt lost its frozen cost read');
    strict_1.default.ok(entry.reads.some((r) => r.queryId === ns + ':query.goods_receipt_line_list' && r.permissionId), 'actual receipt lost the cost input permissions');
    strict_1.default.equal((0, document_posting_admission_js_1.documentPostingReleaseProblem)(model, catalog, queries, f.storage), undefined);
    const noCurrency = structuredClone(model);
    noCurrency.logicalFields = noCurrency.logicalFields.filter((d) => d.fieldId !== f.block.roles.currency);
    strict_1.default.equal((0, document_posting_admission_js_1.documentPostingReleaseProblem)(noCurrency, catalog, queries)?.reason, 'role.currency', 'ordinary text supplied the receipt currency');
    for (const key of ['unitCost', 'currency']) {
        const id = f.block.roles[key];
        const stripped = structuredClone(f.block);
        delete stripped.roles[key];
        strict_1.default.equal(document_posting_js_1.DocumentPostingBinding.safeParse(stripped).success, false, 'actual receipt omitted ' + key);
        const without = structuredClone(model);
        const field = without.fields.find((v) => v.fieldId === id);
        const ref = entry.reads.find((r) => r.entityId === field.entity.targetId);
        const get = without.queries.find((q) => q.queryId === ref.queryId);
        const released = structuredClone(queries);
        const visible = released.queries.find((q) => q.queryId === ref.queryId);
        visible.selections = visible.selections.filter((s) => s.fieldId !== id);
        strict_1.default.equal((0, document_posting_admission_js_1.documentPostingReleaseProblem)(model, catalog, released, f.storage)
            ?.reason, 'dependencies', 'compiled receipt get omitted ' + key);
        get.selections = get.selections.filter((s) => s.field.targetId !== id);
        strict_1.default.equal((0, document_posting_admission_js_1.documentPostingReleaseProblem)(without, catalog, released)?.reason, 'dependencies', 'declared receipt get omitted ' + key);
        const substituted = structuredClone(f.storage);
        const column = substituted.entities
            .flatMap((e) => e.columns)
            .find((c) => c.canonicalFieldId === id);
        column.physicalName += '_other';
        strict_1.default.equal((0, document_posting_admission_js_1.documentPostingReleaseProblem)(model, catalog, queries, substituted)
            ?.reason, 'dependencies', 'physical receipt column changed for ' + key);
    }
    for (const change of [
        { effect: 'issue' },
        { effect: 'return' },
        { costing: 'movingAverage' },
        { costing: 'quantityOnly' },
        { bindingVersion: 'documentStock/v4' },
    ])
        strict_1.default.equal(document_posting_js_1.DocumentPostingBinding.safeParse({ ...f.block, ...change }).success, false, 'actual receipt accepted ' + JSON.stringify(change));
});
