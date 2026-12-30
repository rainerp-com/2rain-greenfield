"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const drop_dangling_read_models_js_1 = require("../helpers/drop-dangling-read-models.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const definitions_js_1 = require("../fixtures/g2/module-conformance/definitions.js");
const inventory_contract_cases_js_1 = require("./inventory-contract.cases.js");
const v3_definition_js_1 = require("./v3-definition.js");
const conformance_js_1 = require("../../packages/compiler/src/conformance.js");
const builder_js_1 = require("../../packages/domain/src/app/builder.js");
const design_in_use_js_1 = require("../helpers/design-in-use.js");
const index_js_3 = require("../../packages/domain/src/catalog/index.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
(0, inventory_contract_cases_js_1.registerInventoryContractCases)((name, run) => (0, node_test_1.default)(name, run));
/** Canonical refusals are failed compilations with a decode diagnostic, not internal errors. */
function assertCanonicalRefusal(result) {
    strict_1.default.equal(result.status, 'failed');
    strict_1.default.ok(result.diagnostics.length > 0);
    for (const diagnostic of result.diagnostics) {
        strict_1.default.equal(diagnostic.code, 'CANON_SCHEMA_INVALID');
        strict_1.default.equal(diagnostic.phase, 'decodeSchemaCheck');
    }
}
(0, node_test_1.default)('INTERACT-1 compiles declared stock impacts and refuses an unavailable stock field', () => {
    const normalized = (0, index_js_1.normalizeApplicationPackage)((0, design_in_use_js_1.composedApplicationDefinition)());
    const compiled = mustCompile(inputNormalized(normalized));
    const surfaces = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest).surfaces;
    const purchase = surfaces.find((surface) => surface.surfaceId === 'northstar.app:surface.purchase_order_detail');
    strict_1.default.equal(purchase?.composition?.actions.find((action) => action.actionId === 'northstar.app:action.receive_lines_known')?.stockImpacts?.[0]?.onHand, 'increase');
    const invalid = structuredClone(normalized);
    const surface = invalid.surfaces.find((candidate) => candidate.surfaceId === 'northstar.app:surface.purchase_order_detail');
    strict_1.default.ok(surface && 'composition' in surface && surface.composition);
    const action = surface.composition.actions.find((candidate) => candidate.actionId === 'northstar.app:action.receive_lines_known');
    strict_1.default.ok(action?.stockImpacts?.[0]);
    const impact = action.stockImpacts[0];
    impact.fields.onHand =
        'northstar.app:field.missing_stock_quantity';
    assertCanonicalRefusal((0, index_js_2.compileApplication)(inputNormalized(invalid)));
    const invalidRows = structuredClone(normalized);
    const stockDocument = invalidRows.surfaces.find((candidate) => candidate.surfaceId ===
        'northstar.app:surface.inventory_transaction_detail');
    strict_1.default.ok(stockDocument &&
        'composition' in stockDocument &&
        stockDocument.composition);
    const posting = stockDocument.composition.actions.find((candidate) => candidate.actionId === 'northstar.app:action.inventory_post_adjustment');
    strict_1.default.equal(posting.stockImpacts?.[0]?.datasetId, 'northstar.app:dataset.inventory_transaction_inventory_transaction_line');
    const itemImpact = posting.stockImpacts[0];
    itemImpact.datasetId =
        'northstar.app:dataset.missing_stock_lines';
    assertCanonicalRefusal((0, index_js_2.compileApplication)(inputNormalized(invalidRows)));
});
(0, node_test_1.default)('INTERACT-1 compiles row defaults and picker details and refuses missing sources', () => {
    const normalized = (0, index_js_1.normalizeApplicationPackage)((0, design_in_use_js_1.composedApplicationDefinition)());
    const compiled = mustCompile(inputNormalized(normalized));
    const surfaces = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest).surfaces;
    const form = surfaces.find((surface) => surface.surfaceId === 'northstar.app:surface.sales_order_form');
    strict_1.default.equal(form.documentEditor?.lineFields.find((field) => field.reference?.details)
        ?.reference?.details?.listSurfaceId, 'northstar.app:surface.item_stock_list');
    const purchase = surfaces.find((surface) => surface.surfaceId === 'northstar.app:surface.purchase_order_detail');
    strict_1.default.ok(purchase.composition?.actions.some((action) => action.inputs.some((input) => input.defaultFrom?.source === 'selected')));
    for (const kind of ['details', 'default']) {
        const invalid = structuredClone(normalized);
        if (kind === 'details') {
            const surface = invalid.surfaces.find((candidate) => candidate.surfaceId === 'northstar.app:surface.sales_order_form');
            strict_1.default.ok('documentEditor' in surface && surface.documentEditor);
            const detail = surface.documentEditor.lineFields.find((field) => field.reference?.details).reference
                .details.values[0];
            detail.fieldId =
                'northstar.app:field.missing_picker_price';
        }
        else {
            const surface = invalid.surfaces.find((candidate) => candidate.surfaceId === 'northstar.app:surface.purchase_order_detail');
            strict_1.default.ok('composition' in surface && surface.composition);
            const input = surface.composition.actions
                .flatMap((action) => action.inputs)
                .find((input) => input.defaultFrom?.source === 'selected');
            const from = input.defaultFrom;
            from.field =
                'northstar.app:field.missing_row_default';
        }
        assertCanonicalRefusal((0, index_js_2.compileApplication)(inputNormalized(invalid)));
    }
});
(0, node_test_1.default)('INTERACT-1 compiles a queue preview and refuses a record page of another entity', () => {
    const normalized = (0, index_js_1.normalizeApplicationPackage)((0, design_in_use_js_1.composedApplicationDefinition)());
    const compiled = mustCompile(inputNormalized(normalized));
    const surfaces = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest).surfaces;
    strict_1.default.equal(surfaces.find((surface) => surface.surfaceId === 'northstar.app:surface.inventory_today')?.launcher?.tiles[0]?.preview?.recordSurface, 'northstar.app:surface.purchase_order_detail');
    const invalid = structuredClone(normalized);
    const today = invalid.surfaces.find((surface) => surface.surfaceId === 'northstar.app:surface.inventory_today');
    strict_1.default.ok(today && 'launcher' in today && today.launcher);
    const launcher = today.launcher;
    const preview = launcher.tiles[0].preview;
    preview.recordSurface =
        'northstar.app:surface.sales_order_detail';
    assertCanonicalRefusal((0, index_js_2.compileApplication)(inputNormalized(invalid)));
});
(0, node_test_1.default)('INTERACT-1 compiles saveThen and refuses an operation on another document', () => {
    const normalized = (0, index_js_1.normalizeApplicationPackage)((0, design_in_use_js_1.composedApplicationDefinition)());
    const compiled = mustCompile(inputNormalized(normalized));
    const surfaces = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest).surfaces;
    strict_1.default.equal(surfaces.find((surface) => surface.surfaceId === 'northstar.app:surface.purchase_order_form')?.documentEditor?.saveThen?.operationId, 'northstar.app:operation.purchase_order_release');
    const invalid = structuredClone(normalized);
    const form = invalid.surfaces.find((surface) => surface.surfaceId === 'northstar.app:surface.purchase_order_form');
    strict_1.default.ok(form && 'documentEditor' in form && form.documentEditor);
    const editor = form.documentEditor;
    const followUp = editor.saveThen;
    followUp.operationId =
        'northstar.app:operation.sales_order_release';
    assertCanonicalRefusal((0, index_js_2.compileApplication)(inputNormalized(invalid)));
});
(0, node_test_1.default)('ordinary v1 and v2 parent/child definitions compile cleanly and twice identically', () => {
    const first = mustCompile(input((0, definitions_js_1.ordinaryModuleV1)()));
    const firstAgain = mustCompile(input((0, definitions_js_1.ordinaryModuleV1)()));
    strict_1.default.equal(first.releaseRoot, firstAgain.releaseRoot);
    strict_1.default.deepEqual(first.bundle.artifacts, firstAgain.bundle.artifacts);
    const secondInput = input((0, definitions_js_1.ordinaryModuleV2)(), (0, index_js_2.expectedActiveReleaseFrom)(first));
    const second = mustCompile(secondInput);
    const secondAgain = mustCompile(secondInput);
    strict_1.default.equal(second.releaseRoot, secondAgain.releaseRoot);
    strict_1.default.deepEqual(second.bundle.artifacts, secondAgain.bundle.artifacts);
    const queryTypes = new Set(projectionPayload(second, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog).queries.map((query) => query.queryType));
    strict_1.default.deepEqual([...queryTypes].sort(), [
        'get',
        'list',
        'resolve',
        'search',
    ]);
    const resolveQueries = projectionPayload(second, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog).queries.filter((query) => query.queryType === 'resolve');
    strict_1.default.deepEqual(resolveQueries.map((query) => ({
        authorities: query.resolveMatchKeys.map((key) => key.authority),
        fields: query.resolveMatchKeys.map((key) => key.fieldId),
        queryId: query.queryId,
    })), [
        {
            authorities: ['identifier', 'advisory'],
            fields: [
                definitions_js_1.FIXTURE_IDS.fieldIds.parentNumber,
                definitions_js_1.FIXTURE_IDS.fieldIds.parentName,
            ],
            queryId: `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_resolve`,
        },
        {
            authorities: ['advisory'],
            fields: [definitions_js_1.FIXTURE_IDS.fieldIds.childRole],
            queryId: `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_role_resolve`,
        },
    ]);
    const transitionReference = second.bundle.releaseManifest.projections.find((projection) => projection.familyId === index_js_2.PROJECTION_FAMILY_IDS.storageTransition);
    strict_1.default.deepEqual({
        languageVersion: first.bundle.releaseManifest.languageVersion,
        normalizationProfileVersion: first.bundle.releaseManifest.normalizationProfileVersion,
        transitionSchemaVersion: transitionReference.payloadSchemaVersion,
        v1ProjectionFamilies: first.bundle.releaseManifest.projections.map((projection) => projection.familyId),
        v1ReleaseRoot: first.releaseRoot,
        v2ReleaseRoot: second.releaseRoot,
    }, JSON.parse((0, node_fs_1.readFileSync)('test/fixtures/g2/module-conformance/v1-v2.release.structural.golden.json', 'utf8')));
});
(0, node_test_1.default)('compiler-derived conformance names the entity and missing family', () => {
    const candidate = (0, definitions_js_1.ordinaryModuleV1)();
    candidate.queries = candidate.queries.filter((query) => query.queryId !== `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_role_search`);
    const result = (0, index_js_2.compileApplication)(input(candidate));
    strict_1.default.equal(result.status, 'failed');
    strict_1.default.deepEqual(structuralDiagnostics(result), [
        {
            code: 'COMPILER_SEARCH_QUERY_REQUIRED',
            path: '$.entities.searchQuery',
            subjectId: definitions_js_1.FIXTURE_IDS.entityIds.child,
        },
    ]);
});
(0, node_test_1.default)('executable conformance survives serialization and rejects missing or tampered results', async () => {
    const compiled = mustCompile(input((0, definitions_js_1.ordinaryModuleV1)()));
    const plan = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.verificationPlan);
    const binding = {
        artifactClosureDigest: 'a'.repeat(64),
        providerRunId: 'compiler-durable-round-trip',
        releaseRoot: 'b'.repeat(64),
        verificationPlanArtifactRoot: 'c'.repeat(64),
        verificationPlanSemanticDigest: 'd'.repeat(64),
    };
    const executed = await (0, index_js_2.executeVerificationPlan)(plan, binding, (scenario) => ({
        negativeProbe: scenario.probePolarity === 'positiveAndNegative'
            ? { observed: 'negative', scenarioId: scenario.scenarioId }
            : undefined,
        positiveProbe: { observed: 'positive', scenarioId: scenario.scenarioId },
    }));
    const serialized = JSON.parse(JSON.stringify(executed));
    const expectedBinding = {
        artifactClosureDigest: binding.artifactClosureDigest,
        releaseRoot: binding.releaseRoot,
        verificationPlanArtifactRoot: binding.verificationPlanArtifactRoot,
        verificationPlanSemanticDigest: binding.verificationPlanSemanticDigest,
    };
    strict_1.default.deepEqual((0, index_js_2.validateExecutedVerificationPlan)(plan, serialized, expectedBinding), { diagnostics: [], status: 'passed' });
    const differentlyRooted = (0, index_js_2.validateExecutedVerificationPlan)(plan, serialized, {
        ...expectedBinding,
        releaseRoot: 'e'.repeat(64),
    });
    strict_1.default.equal(differentlyRooted.status, 'failed');
    strict_1.default.equal(differentlyRooted.diagnostics.some((diagnostic) => diagnostic.code === 'VERIFICATION_RESULT_SET_INVALID'), true);
    const next = mustCompile(input((0, definitions_js_1.ordinaryModuleV2)(), (0, index_js_2.expectedActiveReleaseFrom)(compiled)));
    const nextPlan = projectionPayload(next, index_js_2.PROJECTION_FAMILY_IDS.verificationPlan);
    const stale = (0, index_js_2.validateExecutedVerificationPlan)(nextPlan, serialized);
    strict_1.default.equal(stale.status, 'failed');
    strict_1.default.ok(stale.diagnostics.some((diagnostic) => diagnostic.code === 'VERIFICATION_RESULT_SET_INVALID' ||
        diagnostic.code === 'VERIFICATION_EXECUTED_RESULT_MISSING' ||
        diagnostic.code === 'VERIFICATION_EXECUTED_RESULT_UNDECLARED'));
    const labelsOnly = (0, index_js_2.validateExecutedVerificationPlan)(plan, {
        ...serialized,
        resultSetDigest: '0'.repeat(64),
        results: [],
    });
    strict_1.default.equal(labelsOnly.status, 'failed');
    strict_1.default.equal(labelsOnly.diagnostics.filter((diagnostic) => diagnostic.code === 'VERIFICATION_EXECUTED_RESULT_MISSING').length, plan.scenarios.length);
    const partial = (0, index_js_2.validateExecutedVerificationPlan)(plan, {
        ...serialized,
        results: serialized.results.slice(1),
    });
    strict_1.default.equal(partial.status, 'failed');
    strict_1.default.equal(partial.diagnostics.filter((diagnostic) => diagnostic.code === 'VERIFICATION_EXECUTED_RESULT_MISSING').length, 1);
    const tamperedResult = (0, index_js_2.validateExecutedVerificationPlan)(plan, {
        ...serialized,
        results: serialized.results.map((result, index) => index === 0
            ? {
                ...result,
                positiveProbeDigest: '1'.repeat(64),
            }
            : result),
    });
    strict_1.default.equal(tamperedResult.status, 'failed');
    strict_1.default.equal(tamperedResult.diagnostics.some((diagnostic) => diagnostic.code === 'VERIFICATION_RESULT_SET_INVALID'), true);
    for (const forbidden of [
        { skipVerification: true },
        { sampleSize: 1 },
        { timeBoxMs: 1 },
    ]) {
        await strict_1.default.rejects((0, index_js_2.executeVerificationPlan)(plan, { ...binding, ...forbidden }, () => ({
            positiveProbe: true,
        })), /command is closed/);
    }
});
(0, node_test_1.default)('parent-scoped children receive the complete Q0/O0 and surface quartet', () => {
    const compiled = mustCompile(input((0, definitions_js_1.ordinaryModuleV1)()));
    const queries = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog).queries.filter((query) => query.sourceEntityId === definitions_js_1.FIXTURE_IDS.entityIds.child);
    strict_1.default.deepEqual(queries.map((query) => query.queryType).sort(), [
        'get',
        'list',
        'resolve',
        'search',
    ]);
    const operations = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog).operations.filter((operation) => operation.effect.entity?.targetId === definitions_js_1.FIXTURE_IDS.entityIds.child);
    strict_1.default.deepEqual(operations.map((operation) => operation.effect.kind).sort(), [
        'archiveRecordEffect',
        'createRecordEffect',
        'restoreRecordEffect',
        'updateRecordEffect',
    ]);
    const surfaces = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest).surfaces.filter((surface) => surface.surfaceId.includes('master_role'));
    strict_1.default.deepEqual(surfaces.map((surface) => surface.surfaceRole).sort(), [
        'form',
        'list',
        'record',
    ]);
    const agent = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.agentDiscovery);
    strict_1.default.equal(agent.queries.filter((query) => query.queryId.includes('master_role_'))
        .length, 4);
    strict_1.default.equal(agent.operations.filter((operation) => operation.operationId.includes('master_role_')).length, 4);
});
(0, node_test_1.default)('compiled field/input contracts and enum defenses preserve declared semantics generically', () => {
    const compiled = mustCompile(input((0, definitions_js_1.ordinaryModuleV1)()));
    const operations = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog).operations;
    const childCreate = operations.find((operation) => operation.operationId.endsWith(':operation.master_role_create'));
    strict_1.default.deepEqual(childCreate?.inputContract, {
        closedArgumentKeys: ['recordId', 'relations', 'values'],
        fields: [
            {
                bounds: {
                    maximumLength: null,
                    precision: null,
                    scale: null,
                },
                classification: 'INTERNAL',
                enumOptionIds: [
                    definitions_js_1.FIXTURE_IDS.optionIds.owner,
                    definitions_js_1.FIXTURE_IDS.optionIds.buyer,
                ],
                fieldId: definitions_js_1.FIXTURE_IDS.fieldIds.childRole,
                fieldKind: 'enumFieldType',
                normalization: 'none',
                required: true,
                temporal: { precision: null, timezoneSemantics: null },
                writable: true,
            },
        ],
        // GREW BY `profile-v2-adoption`. This expectation compiles at the DEFAULT
        // profile, which is now v2, so the required relation carries its target and
        // the contract version names the shape it carries. `targetEntityId` is the
        // field `relation-scoped-enumeration` needs in order to resolve a picker
        // list at all: under v1 this relation input had exactly three keys and no
        // target, which is why no record picker could render against the shipped
        // application no matter how well it was built.
        //
        // The v1 shape is not lost. `relation-target-projection.test.ts` pins it
        // literally at an explicit v1 profile, because recorded lineage entries 0-8
        // must keep reproducing it.
        relationInputs: [
            {
                archiveBehavior: 'restrict',
                relationId: `${definitions_js_1.FIXTURE_IDS.namespace}:relation.master_role_parent`,
                required: true,
                targetEntityId: definitions_js_1.FIXTURE_IDS.entityIds.parent,
            },
        ],
        schemaVersion: 'northstar.module-input-contract/v3',
        writableFieldIds: [definitions_js_1.FIXTURE_IDS.fieldIds.childRole],
    });
    const parentCreate = operations.find((operation) => operation.operationId.endsWith(':operation.master_create'));
    strict_1.default.equal(parentCreate?.inputContract?.fields.find((field) => field.fieldId === definitions_js_1.FIXTURE_IDS.fieldIds.parentNumber)?.normalization, 'unicodeCaseFoldNoCompatibilityNormalization');
    const storage = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    const child = storage.entities.find((entity) => entity.entityId === definitions_js_1.FIXTURE_IDS.entityIds.child);
    const childRole = child?.columns.find((column) => column.canonicalFieldId === definitions_js_1.FIXTURE_IDS.fieldIds.childRole);
    strict_1.default.deepEqual(childRole?.fieldContract, {
        bounds: { maximumLength: null, precision: null, scale: null },
        enumOptionIds: [definitions_js_1.FIXTURE_IDS.optionIds.buyer, definitions_js_1.FIXTURE_IDS.optionIds.owner],
        fieldId: definitions_js_1.FIXTURE_IDS.fieldIds.childRole,
        fieldKind: 'enumFieldType',
        normalization: 'none',
        required: true,
        schemaVersion: 'northstar.module-field-contract/v1',
        temporal: { precision: null, timezoneSemantics: null },
        writable: true,
    });
    strict_1.default.deepEqual(child?.checkConstraints, [
        {
            canonicalFieldId: definitions_js_1.FIXTURE_IDS.fieldIds.childRole,
            checkKind: 'enumDomain',
            enumOptionIds: [definitions_js_1.FIXTURE_IDS.optionIds.buyer, definitions_js_1.FIXTURE_IDS.optionIds.owner],
            physicalName: child?.checkConstraints[0]?.physicalName,
            validated: false,
        },
    ]);
    strict_1.default.equal(storage.relations[0]?.archiveBehavior, 'restrict');
    const temporalCompiled = mustCompile(input((0, definitions_js_1.ordinaryModuleV2)()));
    const temporalOperations = projectionPayload(temporalCompiled, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog).operations;
    const temporalFields = temporalOperations
        .find((operation) => operation.operationId.endsWith(':operation.master_update'))
        ?.inputContract?.fields.filter((field) => new Set([
        definitions_js_1.FIXTURE_IDS.fieldIds.parentLocalTime,
        definitions_js_1.FIXTURE_IDS.fieldIds.parentUtcInstant,
    ]).has(field.fieldId))
        .map((field) => ({ fieldId: field.fieldId, temporal: field.temporal }));
    strict_1.default.deepEqual(temporalFields, [
        {
            fieldId: definitions_js_1.FIXTURE_IDS.fieldIds.parentLocalTime,
            temporal: {
                precision: 'second',
                timezoneSemantics: 'localWallTime',
            },
        },
        {
            fieldId: definitions_js_1.FIXTURE_IDS.fieldIds.parentUtcInstant,
            temporal: {
                precision: 'millisecond',
                timezoneSemantics: 'utcInstant',
            },
        },
    ]);
    strict_1.default.deepEqual(temporalOperations
        .find((operation) => operation.operationId.endsWith(':operation.master_update'))
        ?.inputContract?.fields.find((field) => field.fieldId === definitions_js_1.FIXTURE_IDS.fieldIds.parentAmount)?.bounds, { maximumLength: null, precision: 5, scale: 2 });
});
(0, node_test_1.default)('sales compiler scenarios execute input refinements and operation/storage effects', () => {
    const compiled = mustCompile(input((0, design_in_use_js_1.composedApplicationDefinition)()));
    const operations = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog).operations;
    const orderCreate = operations.find((operation) => operation.operationId.endsWith(':operation.sales_order_create'));
    const lineCreate = operations.find((operation) => operation.operationId.endsWith(':operation.sales_order_line_create'));
    // Confirm is the receivables capability's (SALES-EXTRAS: it reads the
    // customer's credit), so the state transition exercised here is a draft's
    // cancel, the other driven transition.
    const release = operations.find((operation) => operation.operationId.endsWith(':operation.sales_order_draft_cancel'));
    const confirm = operations.find((operation) => operation.operationId.endsWith(':operation.sales_order_release'));
    strict_1.default.ok(orderCreate);
    strict_1.default.ok(lineCreate);
    strict_1.default.ok(release);
    strict_1.default.ok(confirm);
    strict_1.default.deepEqual(confirm.effect, {
        capability: {
            kind: 'capabilityReference',
            schemaVersion: index_js_1.ADOPTED_LANGUAGE_VERSION,
            targetId: 'northstar.sales:capability.receivables',
        },
        kind: 'registeredCapabilityEffect',
        schemaVersion: index_js_1.ADOPTED_LANGUAGE_VERSION,
    });
    strict_1.default.deepEqual(confirm.inputContract.fields, []);
    // The semantic-non-empty branch is observed from compiler output, not from
    // the authored declaration: both ordinary create operations have actual
    // writable fields, while transition input remains closed and fieldless.
    for (const create of [orderCreate, lineCreate]) {
        strict_1.default.ok(create.inputContract.fields.length > 0);
        strict_1.default.deepEqual(create.inputContract.writableFieldIds, create.inputContract.fields.map((field) => field.fieldId).sort());
    }
    strict_1.default.deepEqual(release.inputContract.fields, []);
    strict_1.default.deepEqual(release.inputContract.writableFieldIds, []);
    // Exercise the field-type refinement invariants on the emitted line input:
    // text length, exact-decimal precision/scale, requiredness and writability.
    strict_1.default.deepEqual(lineCreate.inputContract.fields.map((field) => ({
        bounds: field.bounds,
        fieldId: field.fieldId,
        fieldKind: field.fieldKind,
        required: field.required,
        writable: field.writable,
    })), [
        salesInputField('line_number', 'integerFieldType', true, null, null, null),
        salesInputField('item_id', 'textFieldType', true, 80, null, null),
        salesInputField('unit_id', 'textFieldType', true, 32, null, null),
        salesInputField('ordered_quantity', 'exactDecimalFieldType', true, null, 38, 18),
        // G15 resolves the stored price even when the caller omits it.
        salesInputField('unit_price', 'exactDecimalFieldType', false, null, 38, 18),
        // SALES-PARITY (ruling B): the list price, discount, tax code and the
        // rate frozen from it -- optional inputs of the line.
        salesInputField('list_price', 'exactDecimalFieldType', false, null, 38, 18),
        salesInputField('discount_percent', 'exactDecimalFieldType', false, null, 38, 18),
        salesInputField('tax_code_id', 'textFieldType', false, 80, null, null),
        salesInputField('tax_rate_percent', 'exactDecimalFieldType', false, null, 38, 18),
        // SALES-EXTRAS: the price list that priced the line.
        salesInputField('price_list_id', 'textFieldType', false, 80, null, null),
        salesInputField('price_basis', 'textFieldType', false, 80, null, null),
        salesInputField('price_source_row_id', 'textFieldType', false, 80, null, null),
        salesInputField('price_source_revision', 'integerFieldType', false, null, null, null),
        salesInputField('price_override_actor', 'textFieldType', false, 240, null, null),
    ]);
    strict_1.default.deepEqual(lineCreate.inputContract.relationInputs, [
        {
            archiveBehavior: 'restrict',
            relationId: 'northstar.app:relation.sales_order_line_order',
            required: true,
            targetEntityId: 'northstar.app:entity.sales_order',
        },
    ]);
    // Operation effect lowering is exercised for both ordinary mutation and the
    // state transition; the transition has no inventory or capability effect.
    strict_1.default.equal(orderCreate.effect.kind, 'createRecordEffect');
    strict_1.default.deepEqual(release.effect, {
        entity: {
            kind: 'entityReference',
            schemaVersion: index_js_1.ADOPTED_LANGUAGE_VERSION,
            targetId: 'northstar.app:entity.sales_order',
        },
        fromStateId: 'northstar.app:state.sales_order_draft',
        kind: 'transitionStateEffect',
        schemaVersion: index_js_1.ADOPTED_LANGUAGE_VERSION,
        stateFieldId: 'northstar.app:derived_state_field.machine.sales_order_lifecycle',
        toStateId: 'northstar.app:state.sales_order_cancelled',
        transition: {
            kind: 'transitionReference',
            schemaVersion: index_js_1.ADOPTED_LANGUAGE_VERSION,
            targetId: 'northstar.app:transition.sales_order_draft_cancel',
        },
    });
    // The storage semantic-effect branch is exercised on a real transition from
    // the same composed application without Sales to the shipped application.
    const prior = mustCompile(input(composedApplicationWithoutSales()));
    const candidate = mustCompile(input((0, design_in_use_js_1.composedApplicationDefinition)(), (0, index_js_2.expectedActiveReleaseFrom)(prior)));
    const transition = projectionPayload(candidate, index_js_2.PROJECTION_FAMILY_IDS.storageTransition);
    const effects = transition.elements.map((element) => ({
        kind: element.kind,
        semanticEffect: element.classification.semanticEffect,
        subjectId: element.subjectId,
    }));
    for (const local of [
        'sales_order',
        'sales_order_line',
        'reservation',
        'reservation_balance',
        'shipment',
        'shipment_line',
        'sales_order_shipped',
    ])
        strict_1.default.ok(effects.some((effect) => effect.kind === 'createTable' &&
            effect.semanticEffect === 'additive' &&
            effect.subjectId.endsWith(`:entity.${local}`)), `missing additive table for ${local}`);
    for (const local of [
        'sales_order_line_order',
        'reservation_order_line',
        'reservation_balance_reservation',
        'shipment_order',
        'shipment_supersedes',
        'shipment_line_shipment',
        'shipment_line_order_line',
        'shipment_line_reservation',
        'sales_order_shipped_order_line',
    ])
        strict_1.default.ok(effects.some((effect) => effect.kind === 'addForeignKey' &&
            effect.semanticEffect === 'additive' &&
            effect.subjectId.endsWith(`:relation.${local}`)), `missing additive relation for ${local}`);
    strict_1.default.equal(effects.every((effect) => ['additive', 'none'].includes(effect.semanticEffect)), true);
});
(0, node_test_1.default)('unsupported field classifications fail closed with one stable compiler diagnostic', () => {
    for (const classification of ['confidential', 'restricted']) {
        const definition = (0, definitions_js_1.ordinaryModuleV1)();
        const field = definition.fields[0];
        field.classification = classification;
        const result = (0, index_js_2.compileApplication)(input(definition));
        strict_1.default.equal(result.status, 'failed');
        strict_1.default.deepEqual(structuralDiagnostics(result), [
            {
                code: 'MODULE_CLASSIFICATION_UNSUPPORTED',
                path: '$.fields.classification',
                subjectId: field.fieldId,
            },
        ]);
    }
    const supported = (0, definitions_js_1.ordinaryModuleV1)();
    supported.fields[0].classification = 'public';
    strict_1.default.equal((0, index_js_2.compileApplication)(input(supported)).status, 'compiled');
});
(0, node_test_1.default)('reporting is a sanctioned required family and has per-entity lineage', () => {
    strict_1.default.equal((0, index_js_2.requiredProjectionFamily)('reporting'), index_js_2.PROJECTION_FAMILY_IDS.reporting);
    const first = mustCompile(input((0, definitions_js_1.ordinaryModuleV1)()));
    const reporting = projectionPayload(first, index_js_2.PROJECTION_FAMILY_IDS.reporting);
    strict_1.default.deepEqual(reporting.entities.map((entity) => entity.entityId).sort(), [definitions_js_1.FIXTURE_IDS.entityIds.child, definitions_js_1.FIXTURE_IDS.entityIds.parent].sort());
    for (const entity of reporting.entities) {
        for (const field of entity.fields) {
            strict_1.default.deepEqual(field.lineage, {
                canonicalEntityId: entity.entityId,
                canonicalFieldId: field.fieldId,
            });
        }
    }
    const second = mustCompile(input((0, definitions_js_1.ordinaryModuleV2)(), (0, index_js_2.expectedActiveReleaseFrom)(first)));
    strict_1.default.ok((0, index_js_2.diffCompiledReleases)(first, second).impactCodes.includes('reporting-projection-changed'));
});
(0, node_test_1.default)('adoption retains the explicit v2 and v1 compatibility authorities', () => {
    strict_1.default.equal(index_js_1.PREVIOUS_LANGUAGE_VERSION, 'v1');
    strict_1.default.equal(index_js_1.PREVIOUS_NORMALIZATION_PROFILE_VERSION, 'northstar.normalization/v1');
    strict_1.default.equal(index_js_1.LANGUAGE_VERSION, 'v2');
    strict_1.default.equal(index_js_1.NORMALIZATION_PROFILE_VERSION, 'northstar.normalization/v2');
    // Derived, not pinned: this control is about adoption LEAVING the older
    // authorities alone, so it must not itself name the adopted version. The
    // adopted value is pinned once, in normalization.test.ts's adoption ratchet.
    strict_1.default.equal(index_js_2.MODULE_COMPILER_PROFILE.languageVersion, index_js_1.ADOPTED_LANGUAGE_VERSION);
    const legacy = replaceVersion((0, definitions_js_1.ordinaryModuleV1)(), definitions_js_1.FIXTURE_LANGUAGE_VERSION, 'v0-experimental');
    delete legacy.impactAnalyses;
    legacy.normalizationProfileVersion =
        'northstar.normalization/v0-experimental';
    strict_1.default.throws(() => (0, index_js_1.normalizeApplicationPackage)(legacy), (error) => error instanceof index_js_1.CanonicalModelError &&
        error.diagnostics.some((diagnostic) => diagnostic.code === 'CANON_QUERY_TYPE_VERSION_UNSUPPORTED'));
});
(0, node_test_1.default)('v3 compiles through explicit profile dispatch with the complete v2 projection structure', () => {
    const authoredV2 = replaceVersion((0, definitions_js_1.ordinaryModuleV1)(), definitions_js_1.FIXTURE_LANGUAGE_VERSION, index_js_1.LANGUAGE_VERSION);
    delete authoredV2.impactAnalyses;
    authoredV2.normalizationProfileVersion = index_js_1.NORMALIZATION_PROFILE_VERSION;
    const normalizedV2 = (0, index_js_1.normalizeApplicationPackage)(authoredV2);
    const v2Input = inputNormalized(normalizedV2);
    v2Input.profile = {
        ...index_js_2.MODULE_COMPILER_PROFILE,
        languageVersion: index_js_1.LANGUAGE_VERSION,
        normalizationProfileVersion: index_js_1.NORMALIZATION_PROFILE_VERSION,
    };
    const v2 = mustCompile(v2Input);
    const authoredV3 = (0, definitions_js_1.ordinaryModuleV1)();
    const authoredOperation = authoredV3.operations[0];
    authoredOperation.precondition = {
        kind: 'booleanPredicate',
        schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
        value: false,
    };
    const normalizedV3 = (0, index_js_1.normalizeApplicationPackage)(authoredV3);
    const v3Input = inputNormalized(normalizedV3);
    v3Input.profile = {
        ...index_js_2.MODULE_COMPILER_PROFILE,
        languageVersion: index_js_1.LANGUAGE_VERSIONS.v3,
        normalizationProfileVersion: index_js_1.NORMALIZATION_PROFILE_VERSIONS.v3,
    };
    const v3 = mustCompile(v3Input);
    const v3TransitionInput = inputNormalized(normalizedV3, (0, index_js_2.expectedActiveReleaseFrom)(v2));
    v3TransitionInput.profile = { ...v3Input.profile };
    const v3Transitioned = mustCompile(v3TransitionInput);
    const versionOnlyTransition = projectionPayload(v3Transitioned, index_js_2.PROJECTION_FAMILY_IDS.storageTransition);
    strict_1.default.deepEqual(versionOnlyTransition.elements, []);
    strict_1.default.deepEqual(v3.bundle.releaseManifest.projections.map((entry) => entry.familyId), v2.bundle.releaseManifest.projections.map((entry) => entry.familyId));
    for (const projection of v2.bundle.releaseManifest.projections) {
        strict_1.default.deepEqual(structuralShape(projectionPayload(v3, projection.familyId)), structuralShape(projectionPayload(v2, projection.familyId)), projection.familyId);
    }
    strict_1.default.equal(v3.bundle.releaseManifest.languageVersion, index_js_1.LANGUAGE_VERSIONS.v3);
    strict_1.default.equal(v3.bundle.releaseManifest.normalizationProfileVersion, index_js_1.NORMALIZATION_PROFILE_VERSIONS.v3);
    const operationCatalog = projectionPayload(v3, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog);
    const normalizedPrecondition = normalizedV3.operations.find((operation) => operation.operationId === authoredOperation.operationId)?.precondition;
    strict_1.default.deepEqual(normalizedPrecondition, {
        kind: 'booleanPredicate',
        schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
        value: false,
    });
    strict_1.default.deepEqual(operationCatalog.operations.find((operation) => operation.operationId === authoredOperation.operationId)?.precondition, normalizedPrecondition);
    const invalidV3 = structuredClone(normalizedV3);
    invalidV3.queries.find((query) => query.queryType === 'resolve').resolveMatchKeys = [];
    const invalidInput = inputNormalized(invalidV3);
    invalidInput.profile = { ...v3Input.profile };
    const rejected = (0, index_js_2.compileApplication)(invalidInput);
    strict_1.default.equal(rejected.status, 'failed');
    strict_1.default.ok(rejected.diagnostics.some((diagnostic) => diagnostic.code === 'COMPILER_RESOLVE_MATCH_AUTHORITY_REQUIRED'));
});
(0, node_test_1.default)('v3 aggregate catalog metadata is derived from one canonical source', () => {
    const normalized = (0, index_js_1.normalizeApplicationPackage)((0, v3_definition_js_1.v3AggregateModule)());
    const compilerInput = inputNormalized(normalized);
    compilerInput.profile = {
        ...index_js_2.MODULE_COMPILER_PROFILE,
        languageVersion: index_js_1.LANGUAGE_VERSIONS.v3,
        normalizationProfileVersion: index_js_1.NORMALIZATION_PROFILE_VERSIONS.v3,
    };
    const compiled = mustCompile(compilerInput);
    const catalog = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog);
    const aggregate = catalog.queries.find((query) => query.queryId === v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery);
    strict_1.default.deepEqual(aggregate, {
        aggregate: {
            fieldId: definitions_js_1.FIXTURE_IDS.fieldIds.parentAmount,
            measureFieldType: {
                kind: 'exactDecimalFieldType',
                precision: 5,
                representation: 'canonicalString',
                scale: 2,
                schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
            },
            operator: 'sum',
            resultType: {
                kind: 'exactDecimalAggregateResultType',
                precision: 38,
                scale: 2,
                schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
            },
            selectionId: v3_definition_js_1.V3_AGGREGATE_IDS.aggregateSelection,
        },
        aggregatePlan: {
            costClass: 'tenantBoundedScan',
            kind: 'queryAggregateLoweringPlan',
            loweringRowId: 'northstar.query-aggregate-lowering/required-sum-v1',
            providerProbeId: 'Q1-P3b/required-sum-tenant-bounded-scan',
            schemaVersion: 'northstar.query-aggregate-lowering-plan/postgres-v1',
            sourceFieldType: {
                kind: 'exactDecimalFieldType',
                precision: 5,
                representation: 'canonicalString',
                scale: 2,
                schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
            },
        },
        filter: normalized.queries.find((query) => query.queryId === v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery).filter,
        filterPlan: {
            costClass: 'tenantBoundedScan',
            kind: 'predicateLoweringPlan',
            positionProfileVersion: 'northstar.predicate-position-profile/v1',
            predicateDigest: 'dcb40bb99f3a2cb9845832fa096bf3a981d26a07aec198a66a7e03d8450f1e2f',
            root: {
                kind: 'allPredicate',
                terms: [
                    {
                        comparisonMode: 'unicodeCaseFold',
                        costClass: 'indexedFoldedEquality',
                        fieldId: definitions_js_1.FIXTURE_IDS.fieldIds.parentNumber,
                        kind: 'fieldComparisonPredicate',
                        loweringRowId: 'northstar.predicate-lowering/folded-equality-v1',
                        operator: 'equals',
                        sourceFieldType: {
                            kind: 'textFieldType',
                            maximumLength: 40,
                            schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
                        },
                        value: {
                            kind: 'queryParameterReference',
                            parameterId: v3_definition_js_1.V3_AGGREGATE_IDS.stockParameter,
                            schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
                        },
                    },
                    {
                        comparisonMode: 'binary',
                        costClass: 'tenantBoundedScan',
                        fieldId: definitions_js_1.FIXTURE_IDS.fieldIds.parentUtcInstant,
                        kind: 'fieldComparisonPredicate',
                        loweringRowId: 'northstar.predicate-lowering/parameterized-comparison-v1',
                        operator: 'lessThanOrEqual',
                        sourceFieldType: {
                            kind: 'dateTimeFieldType',
                            precision: 'millisecond',
                            schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
                            timezoneSemantics: 'utcInstant',
                        },
                        value: {
                            kind: 'queryParameterReference',
                            parameterId: v3_definition_js_1.V3_AGGREGATE_IDS.atTimeParameter,
                            schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
                        },
                    },
                ],
            },
            schemaVersion: 'northstar.predicate-lowering-plan/postgres-parameterized-v1',
        },
        lifecycle: 'active',
        maximumResultCount: 1,
        parameters: [
            {
                orderKey: 10,
                parameterId: v3_definition_js_1.V3_AGGREGATE_IDS.stockParameter,
                parameterType: {
                    kind: 'textFieldType',
                    maximumLength: 40,
                    schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
                },
            },
            {
                orderKey: 20,
                parameterId: v3_definition_js_1.V3_AGGREGATE_IDS.atTimeParameter,
                parameterType: {
                    kind: 'dateTimeFieldType',
                    precision: 'millisecond',
                    schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
                    timezoneSemantics: 'utcInstant',
                },
            },
        ],
        permissionId: `${definitions_js_1.FIXTURE_IDS.namespace}:permission.master_read`,
        queryId: v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery,
        queryType: 'aggregate',
        resultContract: {
            kind: 'semanticAggregateResult',
            outcome: 'exact',
            schemaVersion: 'northstar.semantic-aggregate-result/v1',
        },
        sourceEntityId: definitions_js_1.FIXTURE_IDS.entityIds.parent,
        tier: 'q1',
    });
    const semantic = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.semanticModel);
    strict_1.default.deepEqual(semantic.constructs
        .filter((construct) => construct.subjectId === v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery)
        .map(({ constructKind, subjectId }) => ({ constructKind, subjectId })), [
        {
            constructKind: 'queryDefinition',
            subjectId: v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery,
        },
    ].sort((left, right) => left.subjectId < right.subjectId
        ? -1
        : left.subjectId > right.subjectId
            ? 1
            : 0));
    const tamperedResultType = structuredClone(normalized);
    const tamperedAggregate = tamperedResultType.queries.find((query) => query.queryId === v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery).aggregate;
    tamperedAggregate.resultType.scale = 3;
    const tamperedResultInput = inputNormalized(tamperedResultType);
    tamperedResultInput.profile = { ...compilerInput.profile };
    const tamperedResult = (0, index_js_2.compileApplication)(tamperedResultInput);
    strict_1.default.equal(tamperedResult.status, 'failed');
    strict_1.default.ok(tamperedResult.diagnostics.some((diagnostic) => diagnostic.code === 'CANON_NORMALIZED_DERIVED_MISMATCH'));
    const tamperedParameter = structuredClone(normalized);
    const tamperedFilter = tamperedParameter.queries.find((query) => query.queryId === v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery).filter;
    tamperedFilter.terms[0].value.parameterId =
        'northstar.modulefixture:parameter.missing';
    const tamperedParameterInput = inputNormalized(tamperedParameter);
    tamperedParameterInput.profile = { ...compilerInput.profile };
    const unresolvedParameter = (0, index_js_2.compileApplication)(tamperedParameterInput);
    strict_1.default.equal(unresolvedParameter.status, 'failed');
    strict_1.default.ok(unresolvedParameter.diagnostics.some((diagnostic) => diagnostic.code === 'CANON_QUERY_PARAMETER_UNRESOLVED'));
});
(0, node_test_1.default)('aggregate assertions emit declared-evidence verification scenarios', () => {
    const assertionId = `${definitions_js_1.FIXTURE_IDS.namespace}:assertion.aggregate_verification`;
    const withoutAssertion = mustCompile(input((0, v3_definition_js_1.v3AggregateModule)()));
    const withoutPlan = projectionPayload(withoutAssertion, index_js_2.PROJECTION_FAMILY_IDS.verificationPlan);
    strict_1.default.deepEqual(declaredEvidenceFor(withoutPlan, assertionId), []);
    const definition = (0, v3_definition_js_1.v3AggregateModule)();
    definition.assertions.push(queryAssertion(assertionId, v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery));
    const compiled = mustCompile(input(definition));
    const plan = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.verificationPlan);
    strict_1.default.deepEqual(declaredEvidenceFor(plan, assertionId).map((scenario) => ({
        assertionId: scenario.assertionId,
        entityId: scenario.entityId,
        evidenceKind: scenario.evidenceKind,
        invocation: scenario.invocation,
        kind: scenario.kind,
        subjectId: scenario.subjectId,
    })), [
        {
            assertionId,
            entityId: definitions_js_1.FIXTURE_IDS.entityIds.parent,
            evidenceKind: 'provider',
            invocation: {
                kind: 'queryInvocation',
                query: {
                    kind: 'queryReference',
                    schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
                    targetId: v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery,
                },
                schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
            },
            kind: 'declaredEvidence',
            subjectId: definitions_js_1.FIXTURE_IDS.entityIds.parent,
        },
    ]);
});
(0, node_test_1.default)('unresolvable assertion queries fail compilation with the assertion identity', () => {
    const assertionId = `${definitions_js_1.FIXTURE_IDS.namespace}:assertion.unresolvable_query`;
    const valid = (0, v3_definition_js_1.v3AggregateModule)();
    valid.assertions.push(queryAssertion(assertionId, `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_get`));
    const validCompiled = mustCompile(input(valid));
    const validPlan = projectionPayload(validCompiled, index_js_2.PROJECTION_FAMILY_IDS.verificationPlan);
    strict_1.default.equal(declaredEvidenceFor(validPlan, assertionId).length, 1);
    const unresolved = structuredClone((0, index_js_1.normalizeApplicationPackage)(valid));
    unresolved.assertions.find((assertion) => assertion.assertionId === assertionId).invocation.query.targetId = `${definitions_js_1.FIXTURE_IDS.namespace}:query.missing`;
    const rejected = (0, index_js_2.compileApplication)(inputNormalized(unresolved));
    strict_1.default.equal(rejected.status, 'failed');
    strict_1.default.deepEqual(structuralDiagnostics(rejected), [
        {
            code: 'CANON_REFERENCE_UNRESOLVED',
            path: '$.assertions.invocation.query',
            subjectId: assertionId,
        },
    ]);
});
(0, node_test_1.default)('capability operation assertions derive their scenario subject from read-back', () => {
    const assertionId = `${definitions_js_1.FIXTURE_IDS.namespace}:assertion.capability_operation`;
    const operationId = `${definitions_js_1.FIXTURE_IDS.namespace}:operation.capability_verification`;
    const definition = (0, v3_definition_js_1.v3AggregateModule)();
    const operation = structuredClone(definition.operations[0]);
    operation.operationId = operationId;
    operation.effect = {
        capability: {
            kind: 'capabilityReference',
            schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
            targetId: `${definitions_js_1.FIXTURE_IDS.namespace}:capability.standard_surface_content`,
        },
        kind: 'registeredCapabilityEffect',
        schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
    };
    operation.tier = 'o1';
    definition.operations.push(operation);
    const assertion = operationAssertion(assertionId, operationId);
    assertion.expectedDiagnosticCode = 'EXPECTED_CAPABILITY_REFUSAL';
    assertion.expectedOutcome = 'fails';
    definition.assertions.push(assertion);
    const compiled = mustCompile(input(definition));
    const operationCatalog = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog);
    const capabilityOperation = operationCatalog.operations.find((candidate) => candidate.operationId === operationId);
    strict_1.default.deepEqual(capabilityOperation, {
        confirmation: 'none',
        effect: {
            capability: {
                kind: 'capabilityReference',
                schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
                targetId: `${definitions_js_1.FIXTURE_IDS.namespace}:capability.standard_surface_content`,
            },
            kind: 'registeredCapabilityEffect',
            schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
        },
        inputContract: {
            closedArgumentKeys: ['expectedRevision', 'recordId'],
            fields: [],
            relationInputs: [],
            schemaVersion: 'northstar.module-input-contract/v1',
            writableFieldIds: [],
        },
        infrastructure: {
            archiveRepresentation: 'nullableArchivedAt',
            optimisticRevision: 'compareAndIncrement',
            recordIdentity: 'canonicalUuid',
        },
        lifecycle: 'active',
        operationId,
        permissionId: `${definitions_js_1.FIXTURE_IDS.namespace}:permission.master_create`,
        precondition: {
            kind: 'booleanPredicate',
            schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
            value: true,
        },
        readBackQueryId: `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_get`,
        tier: 'o1',
    });
    const plan = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.verificationPlan);
    strict_1.default.deepEqual(declaredEvidenceFor(plan, assertionId).map((scenario) => ({
        entityId: scenario.entityId,
        expectedDiagnosticCode: scenario.expectedDiagnosticCode,
        expectedOutcome: scenario.expectedOutcome,
        subjectId: scenario.subjectId,
    })), [
        {
            entityId: definitions_js_1.FIXTURE_IDS.entityIds.parent,
            expectedDiagnosticCode: 'EXPECTED_CAPABILITY_REFUSAL',
            expectedOutcome: 'fails',
            subjectId: definitions_js_1.FIXTURE_IDS.entityIds.parent,
        },
    ]);
});
(0, node_test_1.default)('aggregate verification registration preserves row-query assertion scenarios', () => {
    const rowAssertionId = `${definitions_js_1.FIXTURE_IDS.namespace}:assertion.row_regression`;
    const aggregateAssertionId = `${definitions_js_1.FIXTURE_IDS.namespace}:assertion.aggregate_regression`;
    const definition = (0, v3_definition_js_1.v3AggregateModule)();
    definition.assertions.push(queryAssertion(rowAssertionId, `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_get`), queryAssertion(aggregateAssertionId, v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery));
    const compiled = mustCompile(input(definition));
    const plan = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.verificationPlan);
    const rowScenario = declaredEvidenceFor(plan, rowAssertionId);
    strict_1.default.equal(rowScenario.length, 1);
    strict_1.default.equal(rowScenario[0].entityId, definitions_js_1.FIXTURE_IDS.entityIds.parent);
    const retargeted = structuredClone(definition);
    const rowAssertion = retargeted.assertions.find((assertion) => assertion.assertionId === rowAssertionId);
    rowAssertion.invocation.query.targetId = `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_role_get`;
    const retargetedPlan = projectionPayload(mustCompile(input(retargeted)), index_js_2.PROJECTION_FAMILY_IDS.verificationPlan);
    const retargetedScenario = declaredEvidenceFor(retargetedPlan, rowAssertionId);
    strict_1.default.equal(retargetedScenario.length, 1);
    strict_1.default.equal(retargetedScenario[0].entityId, definitions_js_1.FIXTURE_IDS.entityIds.child);
});
(0, node_test_1.default)('compiler rejects a v2 resolve query with no declared match authority', () => {
    const normalized = structuredClone((0, index_js_1.normalizeApplicationPackage)((0, definitions_js_1.ordinaryModuleV1)()));
    const resolve = normalized.queries.find((query) => query.queryId === `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_resolve`);
    resolve.resolveMatchKeys = [];
    const result = (0, index_js_2.compileApplication)(inputNormalized(normalized));
    strict_1.default.equal(result.status, 'failed');
    strict_1.default.deepEqual(structuralDiagnostics(result), [
        {
            code: 'COMPILER_RESOLVE_MATCH_AUTHORITY_REQUIRED',
            path: '$.queries.resolveMatchKeys',
            subjectId: resolve.queryId,
        },
    ]);
});
(0, node_test_1.default)('missing and null storageClass produce the same stable compiler diagnostic', () => {
    for (const mode of ['missing', 'null']) {
        const candidate = (0, definitions_js_1.ordinaryModuleV1)();
        if (mode === 'missing')
            delete candidate.storageMappings[0].storageClass;
        else
            candidate.storageMappings[0].storageClass = null;
        const result = (0, index_js_2.compileApplication)(input(candidate));
        strict_1.default.equal(result.status, 'failed');
        strict_1.default.deepEqual(structuralDiagnostics(result), [
            {
                code: 'COMPILER_STORAGE_CLASS_REQUIRED',
                path: '$.storageMappings.storageClass',
                subjectId: `${definitions_js_1.FIXTURE_IDS.namespace}:storage.master`,
            },
        ]);
    }
});
(0, node_test_1.default)('delete operations and renderer forms fail with compiler-owned diagnostics', () => {
    const destructive = (0, definitions_js_1.ordinaryModuleV1)();
    const create = destructive.operations.find((operation) => operation.operationId.endsWith('master_create'));
    create.effect.kind = 'deleteRecordEffect';
    const deleteResult = (0, index_js_2.compileApplication)(input(destructive));
    strict_1.default.equal(deleteResult.status, 'failed');
    strict_1.default.ok(structuralDiagnostics(deleteResult).some((diagnostic) => diagnostic.code === 'COMPILER_DESTRUCTIVE_OPERATION_UNSUPPORTED' &&
        diagnostic.subjectId === create.operationId));
    const rendered = (0, definitions_js_1.ordinaryModuleV1)();
    rendered.surfaces[0].renderer = {
        kind: 'rendererForm',
        rendererId: `${definitions_js_1.FIXTURE_IDS.namespace}:renderer.destructive_form`,
        schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
    };
    const rendererResult = (0, index_js_2.compileApplication)(input(rendered));
    strict_1.default.equal(rendererResult.status, 'failed');
    strict_1.default.deepEqual(structuralDiagnostics(rendererResult), [
        {
            code: 'COMPILER_RENDERER_FORM_UNSUPPORTED',
            path: '$.surfaces.renderer',
            subjectId: `${definitions_js_1.FIXTURE_IDS.namespace}:surface.master_list`,
        },
    ]);
});
(0, node_test_1.default)('retype and rename-as-add fail with distinct stable diagnostics', () => {
    const first = mustCompile(input((0, definitions_js_1.ordinaryModuleV1)()));
    const retype = (0, definitions_js_1.ordinaryModuleV1)();
    const name = retype.fields.find((field) => field.fieldId === definitions_js_1.FIXTURE_IDS.fieldIds.parentName);
    name.fieldType.maximumLength = 241;
    const retypeResult = (0, index_js_2.compileApplication)(input(retype, (0, index_js_2.expectedActiveReleaseFrom)(first)));
    strict_1.default.equal(retypeResult.status, 'failed');
    strict_1.default.deepEqual(structuralDiagnostics(retypeResult), [
        {
            code: 'COMPILER_STORAGE_RETYPE_UNSUPPORTED',
            path: '$.fields.fieldType',
            subjectId: definitions_js_1.FIXTURE_IDS.fieldIds.parentName,
        },
    ]);
    const renamedId = `${definitions_js_1.FIXTURE_IDS.namespace}:field.master_display_name`;
    const renamed = replaceVersion((0, definitions_js_1.ordinaryModuleV1)(), definitions_js_1.FIXTURE_IDS.fieldIds.parentName, renamedId);
    const renameResult = (0, index_js_2.compileApplication)(input(renamed, (0, index_js_2.expectedActiveReleaseFrom)(first)));
    strict_1.default.equal(renameResult.status, 'failed');
    strict_1.default.deepEqual(structuralDiagnostics(renameResult), [
        {
            code: 'COMPILER_STORAGE_RENAME_AS_ADD_UNSUPPORTED',
            path: '$.fields',
            subjectId: [definitions_js_1.FIXTURE_IDS.fieldIds.parentName, renamedId].sort()[0],
        },
    ]);
});
(0, node_test_1.default)('generatedTyped and promotion reserves normalize and round-trip but compile unsupported', () => {
    const generated = (0, definitions_js_1.ordinaryModuleV1)();
    generated.storageMappings[0].storageClass = 'generatedTyped';
    assertCanonicalRoundTrip(generated);
    const generatedResult = (0, index_js_2.compileApplication)(input(generated));
    strict_1.default.equal(generatedResult.status, 'failed');
    strict_1.default.deepEqual(structuralDiagnostics(generatedResult), [
        {
            code: 'COMPILER_GENERATED_STORAGE_UNSUPPORTED',
            path: '$.storageMappings.storageClass',
            subjectId: `${definitions_js_1.FIXTURE_IDS.namespace}:storage.master`,
        },
    ]);
    const promotion = (0, definitions_js_1.ordinaryModuleV1)();
    promotion.storageMappings[0].promotion = {
        capabilityId: index_js_1.PROMOTE_STORAGE_CLASS_CAPABILITY_ID,
        invariantVersion: 'northstar.storage-class-promotion-invariant/v1',
        kind: 'storageClassPromotionReserve',
        schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
    };
    assertCanonicalRoundTrip(promotion);
    const promotionResult = (0, index_js_2.compileApplication)(input(promotion));
    strict_1.default.equal(promotionResult.status, 'failed');
    strict_1.default.deepEqual(structuralDiagnostics(promotionResult), [
        {
            code: 'COMPILER_STORAGE_PROMOTION_UNSUPPORTED',
            path: '$.storageMappings.promotion.capabilityId',
            subjectId: `${definitions_js_1.FIXTURE_IDS.namespace}:storage.master`,
        },
    ]);
});
(0, node_test_1.default)('relation additions order the column before the FK and debt preserves both release writer sets', () => {
    const first = mustCompile(input((0, definitions_js_1.ordinaryModuleV1)()));
    const previousReaderIds = ['get', 'list', 'resolve', 'search'].map((suffix) => `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_role_${suffix}`);
    const previousWriterIds = ['archive', 'create', 'restore', 'update'].map((suffix) => `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_role_${suffix}`);
    const candidateReaderIds = previousReaderIds.map((id) => `${id}_v2`);
    const candidateWriterIds = previousWriterIds.map((id) => `${id}_v2`);
    let renamedCandidate = (0, definitions_js_1.ordinaryModuleV2)();
    for (const id of [...previousReaderIds, ...previousWriterIds]) {
        renamedCandidate = replaceVersion(renamedCandidate, id, `${id}_v2`);
    }
    const candidate = renamedCandidate;
    candidate.relations.push({
        archiveBehavior: 'retainReference',
        cardinality: 'manyToOne',
        foreignKeyActions: {
            onDelete: 'restrict',
            onUpdate: 'restrict',
            schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
        },
        joinEligibility: 'query',
        kind: 'relationDefinition',
        orderKey: 20,
        ownership: 'reference',
        relationId: `${definitions_js_1.FIXTURE_IDS.namespace}:relation.master_role_secondary_parent`,
        required: false,
        schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
        sourceEntity: {
            kind: 'entityReference',
            schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
            targetId: definitions_js_1.FIXTURE_IDS.entityIds.child,
        },
        targetEntity: {
            kind: 'entityReference',
            schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
            targetId: definitions_js_1.FIXTURE_IDS.entityIds.parent,
        },
    });
    const compiled = mustCompile(input(candidate, (0, index_js_2.expectedActiveReleaseFrom)(first)));
    const transition = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTransition);
    const relationId = `${definitions_js_1.FIXTURE_IDS.namespace}:relation.master_role_secondary_parent`;
    const relationColumn = transition.elements.find((entry) => entry.kind === 'addColumn' && entry.subjectId === relationId);
    const foreignKey = transition.elements.find((entry) => entry.kind === 'addForeignKey' && entry.subjectId === relationId);
    strict_1.default.ok(relationColumn);
    strict_1.default.ok(foreignKey);
    strict_1.default.ok(transition.elements.indexOf(relationColumn) <
        transition.elements.indexOf(foreignKey));
    strict_1.default.deepEqual(foreignKey.declaredDependencyIds, [
        relationColumn.elementId,
    ]);
    strict_1.default.equal(transition.tighteningDebt.length, 1);
    const debt = transition.tighteningDebt[0];
    strict_1.default.equal(debt.admissionConsequence, 'blocksTenantAccessibleModuleCreation');
    strict_1.default.deepEqual(debt.blockingRootIds, [first.releaseRoot]);
    strict_1.default.equal(debt.schemaVersion, 'northstar.tightening-debt/v2');
    strict_1.default.deepEqual(debt.priorAffectedReaderQueryIds, previousReaderIds);
    strict_1.default.deepEqual(debt.candidateAffectedReaderQueryIds, candidateReaderIds);
    strict_1.default.deepEqual(debt.priorAffectedWriterOperationIds, previousWriterIds);
    strict_1.default.deepEqual(debt.candidateAffectedWriterOperationIds, candidateWriterIds);
    for (const ids of [
        debt.priorAffectedReaderQueryIds,
        debt.candidateAffectedReaderQueryIds,
        debt.priorAffectedWriterOperationIds,
        debt.candidateAffectedWriterOperationIds,
    ]) {
        strict_1.default.deepEqual(ids, [...new Set(ids)].sort());
    }
    strict_1.default.equal('affectedReaderQueryIds' in debt, false);
    strict_1.default.equal('affectedWriterOperationIds' in debt, false);
    strict_1.default.equal(debt.liveRootResolution, 'materializerResolvesActiveAndNonTerminalPreparationUnion');
});
function input(definition, expectedActiveRelease = null) {
    return inputNormalized((0, index_js_1.normalizeApplicationPackage)(definition), expectedActiveRelease);
}
function inputNormalized(normalizedDefinition, expectedActiveRelease = null) {
    return {
        dependencies: [],
        expectedActiveRelease,
        kind: 'compilerInput',
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes: new TextEncoder().encode((0, index_js_1.canonicalize)(normalizedDefinition)),
        // Version-from-artifact: when the normalized definition declares its own
        // version, the profile follows it rather than a pinned constant. The
        // parameter stays `unknown` because several callers pass deliberately
        // partial packages to probe tampering; those declare no version, fall back
        // to the adopted profile, and override `profile` themselves anyway.
        profile: profileForNormalized(normalizedDefinition),
    };
}
function profileForNormalized(normalizedDefinition) {
    const declared = typeof normalizedDefinition === 'object' && normalizedDefinition !== null
        ? normalizedDefinition
        : {};
    return {
        ...index_js_2.MODULE_COMPILER_PROFILE,
        ...(declared.languageVersion === undefined
            ? {}
            : { languageVersion: declared.languageVersion }),
        ...(declared.normalizationProfileVersion === undefined
            ? {}
            : {
                normalizationProfileVersion: declared.normalizationProfileVersion,
            }),
    };
}
function mustCompile(compilerInput) {
    const result = (0, index_js_2.compileApplication)(compilerInput);
    if (result.status !== 'compiled')
        throw new Error(JSON.stringify(result.diagnostics));
    return result;
}
function projectionPayload(compiled, familyId) {
    const reference = compiled.bundle.releaseManifest.projections.find((entry) => entry.familyId === familyId);
    const manifestArtifact = compiled.bundle.artifacts.find((entry) => entry.contentHash === reference.artifactRoot);
    const manifest = JSON.parse(new TextDecoder().decode(manifestArtifact.canonicalBytes));
    const chunk = compiled.bundle.artifacts.find((entry) => entry.contentHash === manifest.chunks[0]?.contentHash);
    return JSON.parse(new TextDecoder().decode(chunk.canonicalBytes));
}
function structuralDiagnostics(result) {
    return result.diagnostics.map(({ code, path, subjectId }) => ({
        code,
        path,
        subjectId,
    }));
}
function salesInputField(localId, fieldKind, required, maximumLength, precision, scale) {
    return {
        bounds: { maximumLength, precision, scale },
        fieldId: `northstar.app:field.sales_order_line_${localId}`,
        fieldKind,
        required,
        writable: true,
    };
}
function composedApplicationWithoutSales() {
    const definition = structuredClone((0, design_in_use_js_1.composedApplicationDefinition)());
    const salesModuleId = 'northstar.app:module.sales';
    const salesEntityIds = new Set(definition.entities
        .filter((entry) => referenceTarget(entry.module) === salesModuleId)
        .map((entry) => String(entry.entityId)));
    const belongsToSales = (collectionName, entry) => {
        switch (collectionName) {
            case 'assertions':
                return [...salesEntityIds].some((entityId) => String(entry.assertionId).includes(entityId.split(':entity.')[1]));
            case 'entities':
                return salesEntityIds.has(String(entry.entityId));
            case 'fields':
            case 'stateMachines':
            case 'storageMappings':
                return salesEntityIds.has(referenceTarget(entry.entity) ?? '');
            case 'modules':
                return String(entry.moduleId) === salesModuleId;
            case 'operations':
            case 'surfaces':
                return referenceTarget(entry.module) === salesModuleId;
            case 'queries':
                return salesEntityIds.has(referenceTarget(entry.sourceEntity) ?? '');
            case 'relations':
                return (salesEntityIds.has(referenceTarget(entry.sourceEntity) ?? '') ||
                    salesEntityIds.has(referenceTarget(entry.targetEntity) ?? ''));
            case 'permissions':
                return salesEntityIds.has(referenceTarget(entry.resource) ?? '');
            default:
                return false;
        }
    };
    for (const collectionName of [
        'assertions',
        'entities',
        'fields',
        'modules',
        'operations',
        'permissions',
        'queries',
        'relations',
        'stateMachines',
        'storageMappings',
        'surfaces',
    ]) {
        const entries = definition[collectionName];
        strict_1.default.ok(Array.isArray(entries));
        definition[collectionName] = entries.filter((entry) => !belongsToSales(collectionName, entry));
    }
    // SALES-EXTRAS: the customer's credit reads Sales' invoices and orders;
    // without Sales its read model goes and the party page reads its plain
    // get (dropDanglingReadModels), before the passes below.
    (0, drop_dangling_read_models_js_1.dropDanglingReadModels)(definition);
    // INVENTORY-PARITY: the item page's stock reads what Sales' reservations
    // still hold, through Sales' fulfillment read model over its own copy of
    // the posted stock list. Without Sales that read model has no reservation
    // query to read, so the copy goes with Sales (read models do not nest, so
    // one pass finds every such query), and the item page is Catalog's plain
    // record page, as it was before.
    const queries = definition.queries;
    const remaining = new Set(queries.map((query) => String(query.queryId)));
    definition.queries = queries.filter((query) => Object.values(query.readModel
        ?.queries ?? {}).every((dependency) => remaining.has(referenceTarget(dependency) ?? '')));
    // REPLENISHMENT: Stock by item and the Buying worklist add up Sales' order
    // lines and reservations. Without Sales they go too, with the queries they
    // read through, as the builder cuts a List whose figures' queries are not
    // composed.
    const kept = new Set(definition.queries.map((query) => String(query.queryId)));
    // This partial fixture has no Sales reservation read model, so its stock
    // previews cannot claim to read those absent query results.
    for (const surface of definition.surfaces) {
        const composition = surface.composition;
        for (const action of composition?.actions ?? []) {
            if (action.stockImpacts?.some((impact) => !kept.has(impact.query.targetId)))
                delete action.stockImpacts;
        }
    }
    const figured = definition.surfaces.filter((surface) => {
        const figures = surface.list
            ?.figures;
        return (figures !== undefined &&
            [...JSON.stringify(figures).matchAll(/"targetId":"([^"]+)"/gu)].some(([, queryId]) => !kept.has(queryId)));
    });
    const cut = new Set(figured.map((surface) => String(surface.surfaceId)));
    // The fixture removes figure Lists; its remaining editors cannot read them.
    for (const surface of definition.surfaces) {
        const editor = surface.documentEditor;
        for (const field of [
            ...(editor?.headerFields ?? []),
            ...(editor?.lineFields ?? []),
        ]) {
            if (field.reference?.details &&
                cut.has(field.reference.details.listSurfaceId))
                delete field.reference.details;
        }
    }
    const cutQueries = new Set(figured.map((surface) => referenceTarget(surface.dataSource) ?? ''));
    definition.surfaces = definition.surfaces.filter((surface) => !cut.has(String(surface.surfaceId)));
    definition.queries = definition.queries.filter((query) => !cutQueries.has(String(query.queryId)));
    const itemPage = `${builder_js_1.APPLICATION_NAMESPACE}:surface.item_detail`;
    const plainItemPage = (0, index_js_3.catalogModuleDefinition)(builder_js_1.APPLICATION_NAMESPACE, { sellingPrices: true })
        .surfaces.find((surface) => surface.surfaceId === itemPage);
    strict_1.default.ok(plainItemPage);
    definition.surfaces = definition.surfaces.map((surface) => surface.surfaceId === itemPage
        ? { ...plainItemPage, workspace: { membership: 'contextual' } }
        : surface);
    // WAREHOUSE-MODE: the warehouse launcher's Pick and ship tile and its
    // sales order and shipment scan targets open Sales' pages; without Sales
    // it keeps the tiles and targets whose Lists, queries and pages remain.
    const surfaceIds = new Set(definition.surfaces.map((surface) => String(surface.surfaceId)));
    const queryIds = new Set(definition.queries.map((query) => String(query.queryId)));
    definition.surfaces = definition.surfaces.map((surface) => {
        const launcher = surface.launcher;
        return launcher
            ? {
                ...surface,
                launcher: {
                    ...launcher,
                    tiles: launcher.tiles.filter((tile) => surfaceIds.has(tile.surface)),
                    ...(launcher.scan
                        ? {
                            scan: {
                                ...launcher.scan,
                                targets: launcher.scan.targets.filter((target) => queryIds.has(target.query) &&
                                    surfaceIds.has(target.surface)),
                            },
                        }
                        : {}),
                },
            }
            : surface;
    });
    return definition;
}
function referenceTarget(value) {
    if (typeof value !== 'object' || value === null)
        return null;
    const targetId = value.targetId;
    return typeof targetId === 'string' ? targetId : null;
}
function declaredEvidenceFor(plan, assertionId) {
    return plan.scenarios.filter((scenario) => scenario.kind === 'declaredEvidence' &&
        scenario.assertionId === assertionId);
}
function queryAssertion(assertionId, queryId) {
    return {
        assertionId,
        evidenceKinds: ['provider'],
        expectedDiagnosticCode: null,
        expectedOutcome: 'succeeds',
        invocation: {
            kind: 'queryInvocation',
            query: {
                kind: 'queryReference',
                schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
                targetId: queryId,
            },
            schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
        },
        kind: 'assertionDefinition',
        schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
    };
}
function operationAssertion(assertionId, operationId) {
    return {
        assertionId,
        evidenceKinds: ['provider'],
        expectedDiagnosticCode: null,
        expectedOutcome: 'succeeds',
        invocation: {
            kind: 'operationInvocation',
            operation: {
                kind: 'operationReference',
                schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
                targetId: operationId,
            },
            schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
        },
        kind: 'assertionDefinition',
        schemaVersion: index_js_1.LANGUAGE_VERSIONS.v3,
    };
}
function assertCanonicalRoundTrip(definition) {
    const normalized = (0, index_js_1.normalizeApplicationPackage)(definition);
    const roundTripped = (0, index_js_1.normalizeApplicationPackage)((0, index_js_1.canonicalAuthoredProjection)(normalized));
    strict_1.default.equal((0, index_js_1.canonicalize)(roundTripped), (0, index_js_1.canonicalize)(normalized));
}
function replaceVersion(value, from, to) {
    if (typeof value === 'string')
        return value === from ? to : value;
    if (Array.isArray(value)) {
        return value.map((entry) => replaceVersion(entry, from, to));
    }
    if (typeof value === 'object' && value !== null) {
        return Object.fromEntries(Object.entries(value).map(([key, entry]) => [
            key,
            replaceVersion(entry, from, to),
        ]));
    }
    return value;
}
function structuralShape(value) {
    if (Array.isArray(value)) {
        return value.map(structuralShape).sort((left, right) => {
            const leftShape = JSON.stringify(left);
            const rightShape = JSON.stringify(right);
            return leftShape < rightShape ? -1 : leftShape > rightShape ? 1 : 0;
        });
    }
    if (typeof value === 'object' && value !== null) {
        return Object.fromEntries(Object.keys(value)
            .sort()
            .map((key) => [
            key,
            structuralShape(value[key]),
        ]));
    }
    return typeof value;
}
// ---------------------------------------------------------------------------
// The acknowledged-unbound permission ratchet (program review R7, small a).
// Rule-level and compiler-level tests carry the prefix
// `unbound-permission acknowledgement:`; the two that spawn the real release
// script carry `unbound-permission release script:`. Those prefixes are the
// name patterns test/evidence/policy-unbound-refusal.expected-red.json runs.
// ---------------------------------------------------------------------------
const COMPOSED_PACKAGE_ID = `${builder_js_1.APPLICATION_NAMESPACE}:package.application`;
const PARTY_ENTITY_ID = `${builder_js_1.APPLICATION_NAMESPACE}:entity.party`;
const PARTY_ROLE_ENTITY_ID = `${builder_js_1.APPLICATION_NAMESPACE}:entity.party_role`;
const PARTY_CREATE_PERMISSION_ID = `${builder_js_1.APPLICATION_NAMESPACE}:permission.party_create`;
const APP_AUTHORED_PATH = 'apps/web/release/app.authored.json';
const SHELL_AUTHORED_PATH = 'apps/web/release/shell.authored.json';
const RELEASE_SCRIPT = 'apps/web/scripts/compile-app-release.ts';
(0, node_test_1.default)('unbound-permission acknowledgement: the unchanged frozen design builds only with its exact evaluator-binding census', () => {
    const normalized = (0, index_js_1.normalizeApplicationPackage)((0, design_in_use_js_1.composedApplicationDefinition)());
    // The loader refuses before any compile when the checked-in list has no
    // entry for the package; on the unchanged tree it must return the entries.
    const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(APP_AUTHORED_PATH, COMPOSED_PACKAGE_ID);
    strict_1.default.equal(acknowledgement.packageId, COMPOSED_PACKAGE_ID);
    const result = (0, index_js_2.compileApplication)(inputNormalized(normalized), {
        unboundPermissionAcknowledgement: acknowledgement,
    });
    strict_1.default.equal(result.status, 'compiled', `the unchanged composed application must build with every declared permission acknowledged: ${JSON.stringify(result.status === 'failed' ? result.diagnostics : [])}`);
    // The unbound list is empty and every normalized declaration is instead
    // bound by exact action, id and resource.
    const declared = composedPermissionCensus(normalized);
    strict_1.default.deepEqual(acknowledgement.entries, []);
    const declaredIds = new Set(declared.map((permission) => permission.permissionId));
    const activeBindings = (acknowledgement.evaluatorBindings ?? [])
        .filter((binding) => binding.availability !== 'compatibleExtension' ||
        declaredIds.has(binding.permissionId))
        .map(({ action, permissionId, resource }) => ({
        action,
        permissionId,
        resource,
    }));
    const receiptPermissionIds = new Set(current_policy_js_1.RECEIPT_AUTHORIZATION_DEPENDENCY_BINDINGS.map((binding) => binding.permissionId));
    const receiptBindings = activeBindings.filter((binding) => receiptPermissionIds.has(binding.permissionId));
    strict_1.default.deepEqual([...activeBindings].sort(byPermissionId), normalized.permissions
        .map((permission) => ({
        action: permission.action,
        permissionId: permission.permissionId,
        resource: permission.resource.targetId,
    }))
        .sort(byPermissionId), 'the binding registry must name exactly the action, id and resource of every declared permission');
    strict_1.default.equal(new Set((acknowledgement.evaluatorBindings ?? []).map((entry) => entry.permissionId)).size, acknowledgement.evaluatorBindings?.length);
    strict_1.default.ok(declared.length > 0);
    strict_1.default.deepEqual(receiptBindings
        .map(({ action, permissionId, resource }) => ({
        action,
        permissionId,
        resource,
    }))
        .sort(byPermissionId), current_policy_js_1.RECEIPT_AUTHORIZATION_DEPENDENCY_BINDINGS.map((binding) => ({
        action: binding.action,
        permissionId: binding.permissionId,
        resource: binding.resourceId,
    })).sort(byPermissionId), 'the 14 receiving contracts must be compiler-visible and backed by the real evaluator registry');
    strict_1.default.equal(receiptBindings.length, 14);
    const withReceivingDeclarations = {
        package: normalized.package,
        permissions: normalized.permissions,
    };
    strict_1.default.deepEqual((0, conformance_js_1.validateUnboundPermissionAcknowledgement)(withReceivingDeclarations, acknowledgement), [], 'the integrated receiving declarations must use active bindings without growing the unbound list');
    // `compileApplication` is the FIXTURE entry point and is ungoverned unless a
    // caller supplies an acknowledgement; that is what keeps synthetic packages
    // compiling. It is not reachable from a release path -- see the two controls
    // below, which are round 3's answer to round 2's review.
    strict_1.default.equal((0, index_js_2.compileApplication)(inputNormalized(normalized)).status, 'compiled');
});
(0, node_test_1.default)('unbound-permission acknowledgement: the release entry point governs unconditionally, so casting around its required parameter is refused rather than ungoverned', () => {
    const normalized = composedNormalized();
    // The parameter is required, so omitting it is a TYPE error: a release path
    // cannot reach an ungoverned compile by forgetting an argument. This control
    // covers the only way past the type -- a cast -- and proves the runtime
    // refuses it too, by the package's own name.
    for (const forced of [undefined, null, {}]) {
        const result = (0, index_js_2.compileApplicationRelease)(inputNormalized(normalized), forced);
        strict_1.default.equal(result.status, 'failed', `a release compile handed ${JSON.stringify(forced)} must be refused, never ungoverned`);
        strict_1.default.deepEqual(structuralDiagnostics(result), [
            {
                code: 'COMPILER_PERMISSION_ACKNOWLEDGEMENT_INVALID',
                path: '$.options.unboundPermissionAcknowledgement',
                subjectId: COMPOSED_PACKAGE_ID,
            },
        ]);
    }
    // And the same entry point admits the real thing.
    strict_1.default.equal((0, index_js_2.compileApplicationRelease)(inputNormalized(normalized), (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(APP_AUTHORED_PATH, COMPOSED_PACKAGE_ID)).status, 'compiled');
});
(0, node_test_1.default)('unbound-permission acknowledgement: a recorded revision from an unlisted package is judged unretainable, not crashed on', () => {
    // Truncation must be able to JUDGE a recorded entry to decide whether to drop
    // it. The head loader throws for an unlisted package -- that is what stops a
    // build -- but the retainable reader returns an empty acknowledgement, which
    // is stricter at that entry: every permission the revision declares is then
    // unbound, the compile is refused, and truncation drops it.
    strict_1.default.throws(() => (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(APP_AUTHORED_PATH, 'northstar.unlisted:package.fixture'), /names no entries for package northstar\.unlisted:package\.fixture;/u, 'the head loader must still stop a build whose package is unlisted');
    const retainable = (0, unbound_permission_acknowledgement_js_1.readRetainableAcknowledgementFor)(APP_AUTHORED_PATH, 'northstar.unlisted:package.fixture');
    strict_1.default.deepEqual(retainable, {
        entries: [],
        evaluatorBindings: [],
        packageId: 'northstar.unlisted:package.fixture',
    });
    // Empty is not permissive: a package declaring a permission under it is
    // refused as unbound, which is what makes the entry unretainable.
    const normalized = composedNormalized();
    const refused = (0, conformance_js_1.validateUnboundPermissionAcknowledgement)(normalized, {
        entries: [],
        packageId: COMPOSED_PACKAGE_ID,
    });
    strict_1.default.equal(refused.length, normalized.permissions.length, 'an empty acknowledgement refuses every declared permission by name');
    strict_1.default.ok(refused.every((diagnostic) => diagnostic.code === 'COMPILER_PERMISSION_EVALUATOR_UNBOUND'), 'an empty acknowledgement refuses every declared permission by name');
});
(0, node_test_1.default)('unbound-permission acknowledgement: a recorded revision is governed by the checked-in list narrowed to its own census, which can only shrink it', () => {
    const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(APP_AUTHORED_PATH, COMPOSED_PACKAGE_ID);
    const declared = new Set([PARTY_CREATE_PERMISSION_ID]);
    const narrowed = (0, unbound_permission_acknowledgement_js_1.narrowAcknowledgementToDeclared)(acknowledgement, declared);
    strict_1.default.equal(narrowed.packageId, COMPOSED_PACKAGE_ID);
    strict_1.default.deepEqual(narrowed.evaluatorBindings?.map((entry) => entry.permissionId), [PARTY_CREATE_PERMISSION_ID], 'narrowing keeps exactly the evaluator bindings the revision declares');
    // It can only remove. A permission the revision declares that the checked-in
    // list does not name stays ABSENT, so the compiler refuses it as unbound --
    // which is the correct outcome for a recorded release that declared a
    // permission nothing ever acknowledged.
    const invented = (0, unbound_permission_acknowledgement_js_1.narrowAcknowledgementToDeclared)(acknowledgement, {
        has: () => true,
    });
    strict_1.default.equal(invented.evaluatorBindings?.length, acknowledgement.evaluatorBindings?.length);
    strict_1.default.ok(!invented.entries.some((entry) => entry.permissionId ===
        `${builder_js_1.APPLICATION_NAMESPACE}:permission.never_declared`), 'narrowing never invents an entry, so it cannot certify a revision against itself');
});
(0, node_test_1.default)('unbound-permission acknowledgement: a permission the composed application declares and nothing acknowledges refuses the release by name', () => {
    const definition = (0, design_in_use_js_1.composedApplicationDefinition)();
    const probe = `${builder_js_1.APPLICATION_NAMESPACE}:permission.party_probe_unbound`;
    definition.permissions.push(composedPermission(probe, PARTY_ENTITY_ID));
    const result = (0, index_js_2.compileApplication)(input(definition), {
        unboundPermissionAcknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(APP_AUTHORED_PATH, COMPOSED_PACKAGE_ID),
    });
    strict_1.default.equal(result.status, 'failed', 'a declared permission that nothing binds and nothing acknowledges must refuse compilation');
    strict_1.default.deepEqual(structuralDiagnostics(result), [
        {
            code: 'COMPILER_PERMISSION_EVALUATOR_UNBOUND',
            path: '$.permissions.permissionId',
            subjectId: probe,
        },
    ], 'the refusal must name exactly the one unacknowledged permission and nothing else');
});
(0, node_test_1.default)('unbound-permission acknowledgement: the rule runs at language v0 too — the shell demo builds under its acknowledgement and refuses an unacknowledged permission by name', () => {
    const authored = parseAuthoredShell();
    const normalized = (0, index_js_1.normalizeApplicationPackage)(authored);
    strict_1.default.equal(normalized.languageVersion, 'v0-experimental');
    const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(SHELL_AUTHORED_PATH, normalized.package.packageId);
    strict_1.default.equal((0, index_js_2.compileApplication)(inputNormalized(normalized), {
        unboundPermissionAcknowledgement: acknowledgement,
    }).status, 'compiled');
    const probe = 'northstar.shell:permission.workspace_probe_unbound';
    authored.permissions.push({
        action: 'read',
        kind: 'permissionDefinition',
        label: 'workspace probe',
        permissionId: probe,
        resource: {
            kind: 'entityReference',
            schemaVersion: 'v0-experimental',
            targetId: 'northstar.shell:entity.workspace',
        },
        schemaVersion: 'v0-experimental',
    });
    const refused = (0, index_js_2.compileApplication)(input(authored), {
        unboundPermissionAcknowledgement: acknowledgement,
    });
    strict_1.default.equal(refused.status, 'failed', 'a v0 package declaring an unacknowledged permission must refuse compilation');
    strict_1.default.deepEqual(structuralDiagnostics(refused), [
        {
            code: 'COMPILER_PERMISSION_EVALUATOR_UNBOUND',
            path: '$.permissions.permissionId',
            subjectId: probe,
        },
    ]);
});
(0, node_test_1.default)('unbound-permission acknowledgement: removing the acknowledgement of a permission the package still declares refuses it by name', () => {
    const normalized = composedNormalized();
    const census = composedPermissionCensus(normalized);
    const withoutPartyCreate = census.filter((entry) => entry.permissionId !== PARTY_CREATE_PERMISSION_ID);
    strict_1.default.equal(withoutPartyCreate.length, census.length - 1);
    strict_1.default.deepEqual(structuralOf((0, conformance_js_1.validateUnboundPermissionAcknowledgement)(normalized, acknowledging(withoutPartyCreate))), [
        {
            code: 'COMPILER_PERMISSION_EVALUATOR_UNBOUND',
            path: '$.permissions.permissionId',
            subjectId: PARTY_CREATE_PERMISSION_ID,
        },
    ], 'a declared permission whose acknowledgement was removed must be refused by name');
});
(0, node_test_1.default)('unbound-permission acknowledgement: an entry naming a permission the package does not declare is stale, whether or not its resource exists', () => {
    const normalized = composedNormalized();
    const census = composedPermissionCensus(normalized);
    const stale = `${builder_js_1.APPLICATION_NAMESPACE}:permission.party_probe_stale`;
    const gone = `${builder_js_1.APPLICATION_NAMESPACE}:permission.absent_probe_read`;
    strict_1.default.deepEqual(structuralOf((0, conformance_js_1.validateUnboundPermissionAcknowledgement)(normalized, acknowledging([
        ...census,
        { permissionId: stale, resource: PARTY_ENTITY_ID },
        {
            permissionId: gone,
            resource: `${builder_js_1.APPLICATION_NAMESPACE}:entity.absent_probe`,
        },
    ]))), [
        {
            code: 'COMPILER_PERMISSION_ACKNOWLEDGEMENT_STALE',
            path: '$.permissions.permissionId',
            subjectId: stale,
        },
        {
            code: 'COMPILER_PERMISSION_ACKNOWLEDGEMENT_STALE',
            path: '$.permissions.permissionId',
            subjectId: gone,
        },
    ], 'an acknowledgement naming a permission the package does not declare must be refused as stale');
});
(0, node_test_1.default)('unbound-permission acknowledgement: an entry whose resource disagrees with the declaration is stale', () => {
    const normalized = composedNormalized();
    const census = composedPermissionCensus(normalized).map((entry) => entry.permissionId === PARTY_CREATE_PERMISSION_ID
        ? { ...entry, resource: PARTY_ROLE_ENTITY_ID }
        : entry);
    strict_1.default.deepEqual(structuralOf((0, conformance_js_1.validateUnboundPermissionAcknowledgement)(normalized, acknowledging(census))), [
        {
            code: 'COMPILER_PERMISSION_ACKNOWLEDGEMENT_STALE',
            path: '$.permissions.resource',
            subjectId: PARTY_CREATE_PERMISSION_ID,
        },
    ]);
});
(0, node_test_1.default)('unbound-permission acknowledgement: a permission an evaluator binds leaves the list, and stays listed only as rot', () => {
    const normalized = composedNormalized();
    const census = composedPermissionCensus(normalized);
    const bound = new Set([PARTY_CREATE_PERMISSION_ID]);
    strict_1.default.deepEqual(structuralOf((0, conformance_js_1.validateUnboundPermissionAcknowledgement)(normalized, acknowledging(census), bound)), [
        {
            code: 'COMPILER_PERMISSION_ACKNOWLEDGEMENT_STALE',
            path: '$.permissions.permissionId',
            subjectId: PARTY_CREATE_PERMISSION_ID,
        },
    ]);
    strict_1.default.deepEqual((0, conformance_js_1.validateUnboundPermissionAcknowledgement)(normalized, acknowledging(census.filter((entry) => entry.permissionId !== PARTY_CREATE_PERMISSION_ID)), bound), []);
});
(0, node_test_1.default)('unbound-permission acknowledgement: evaluator bindings match the declared action and resource exactly', () => {
    const normalized = composedNormalized();
    const census = composedPermissionCensus(normalized);
    strict_1.default.deepEqual(structuralOf((0, conformance_js_1.validateUnboundPermissionAcknowledgement)(normalized, {
        entries: census.filter((entry) => entry.permissionId !== PARTY_CREATE_PERMISSION_ID),
        evaluatorBindings: [
            {
                action: 'read',
                permissionId: PARTY_CREATE_PERMISSION_ID,
                resource: PARTY_ENTITY_ID,
            },
        ],
        packageId: COMPOSED_PACKAGE_ID,
    })), [
        {
            code: 'COMPILER_PERMISSION_ACKNOWLEDGEMENT_STALE',
            path: '$.permissions.permissionId',
            subjectId: PARTY_CREATE_PERMISSION_ID,
        },
    ]);
});
(0, node_test_1.default)('unbound-permission acknowledgement: a duplicated entry is stale', () => {
    const normalized = composedNormalized();
    const census = composedPermissionCensus(normalized);
    const duplicate = census.find((entry) => entry.permissionId === PARTY_CREATE_PERMISSION_ID);
    strict_1.default.deepEqual(structuralOf((0, conformance_js_1.validateUnboundPermissionAcknowledgement)(normalized, acknowledging([...census, duplicate]))), [
        {
            code: 'COMPILER_PERMISSION_ACKNOWLEDGEMENT_STALE',
            path: '$.permissions.permissionId',
            subjectId: PARTY_CREATE_PERMISSION_ID,
        },
    ]);
});
(0, node_test_1.default)('unbound-permission acknowledgement: an acknowledgement for another package, or an unreadable one, fails closed rather than ungoverning', () => {
    const normalized = composedNormalized();
    const census = composedPermissionCensus(normalized);
    // The subject is explicit: a mislabelled acknowledgement is refused by the
    // package's name, never read as "this package is not governed".
    strict_1.default.deepEqual(structuralOf((0, conformance_js_1.validateUnboundPermissionAcknowledgement)(normalized, acknowledging(census, `${builder_js_1.APPLICATION_NAMESPACE}:package.applicatio`))), [
        {
            code: 'COMPILER_PERMISSION_ACKNOWLEDGEMENT_INVALID',
            path: '$.options.unboundPermissionAcknowledgement.packageId',
            subjectId: COMPOSED_PACKAGE_ID,
        },
    ], 'an acknowledgement naming another package must refuse this one by name');
    const mismatched = (0, index_js_2.compileApplication)(inputNormalized(normalized), {
        unboundPermissionAcknowledgement: acknowledging(census, `${builder_js_1.APPLICATION_NAMESPACE}:package.applicatio`),
    });
    strict_1.default.equal(mismatched.status, 'failed', 'a mislabelled acknowledgement must refuse the compile rather than ungovern it');
    for (const malformed of [
        undefined,
        null,
        {},
        { packageId: COMPOSED_PACKAGE_ID },
        { entries: census },
        { entries: census, packageId: COMPOSED_PACKAGE_ID, extra: true },
        {
            entries: [{ permissionId: PARTY_CREATE_PERMISSION_ID }],
            packageId: COMPOSED_PACKAGE_ID,
        },
        {
            entries: [{ permissionId: PARTY_CREATE_PERMISSION_ID, resource: 7 }],
            packageId: COMPOSED_PACKAGE_ID,
        },
        {
            entries: [
                {
                    permissionId: PARTY_CREATE_PERMISSION_ID,
                    resource: PARTY_ENTITY_ID,
                    note: 'x',
                },
            ],
            packageId: COMPOSED_PACKAGE_ID,
        },
    ]) {
        const diagnostics = (0, conformance_js_1.validateUnboundPermissionAcknowledgement)(normalized, malformed);
        strict_1.default.equal(diagnostics.length, 1, JSON.stringify(malformed));
        strict_1.default.equal(diagnostics[0]?.code, 'COMPILER_PERMISSION_ACKNOWLEDGEMENT_INVALID');
        strict_1.default.equal(diagnostics[0]?.subjectId, COMPOSED_PACKAGE_ID);
    }
});
(0, node_test_1.default)('unbound-permission acknowledgement: the checked-in document is read strictly and a package with no key is refused before any compile', () => {
    const path = 'apps/web/release/unbound-permission-acknowledgement.json';
    const document = JSON.parse((0, node_fs_1.readFileSync)(path, 'utf8'));
    strict_1.default.ok((0, unbound_permission_acknowledgement_js_1.readAcknowledgementDocument)(document, path).packages.has(COMPOSED_PACKAGE_ID), 'the checked-in list must key the composed application package');
    strict_1.default.throws(() => (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(APP_AUTHORED_PATH, `${builder_js_1.APPLICATION_NAMESPACE}:package.applicatio`), /names no entries for package northstar\.app:package\.applicatio;/u);
    const packages = document.packages;
    const composed = packages[COMPOSED_PACKAGE_ID];
    for (const [label, broken] of [
        ['missing header', { ...document, header: undefined }],
        ['empty header', { ...document, header: [] }],
        ['extra top-level key', { ...document, note: 'x' }],
        [
            'other schemaVersion',
            {
                ...document,
                schemaVersion: 'northstar.web:unbound-permission-acknowledgement/v0',
            },
        ],
        ['packages not an object', { ...document, packages: [] }],
        [
            'entries not an array',
            { ...document, packages: { [COMPOSED_PACKAGE_ID]: {} } },
        ],
        [
            'entry with an extra key',
            {
                ...document,
                packages: {
                    [COMPOSED_PACKAGE_ID]: [{ ...composed[0], note: 'x' }],
                },
            },
        ],
        [
            'entry with a non-string resource',
            {
                ...document,
                packages: {
                    [COMPOSED_PACKAGE_ID]: [
                        { permissionId: PARTY_CREATE_PERMISSION_ID, resource: 7 },
                    ],
                },
            },
        ],
        [
            'entry with an empty permission id',
            {
                ...document,
                packages: {
                    [COMPOSED_PACKAGE_ID]: [
                        { permissionId: '', resource: PARTY_ENTITY_ID },
                    ],
                },
            },
        ],
    ]) {
        strict_1.default.throws(() => (0, unbound_permission_acknowledgement_js_1.readAcknowledgementDocument)(broken, path), /is not the versioned shape/u, label);
    }
});
(0, node_test_1.default)('unbound-permission release script: check:app-release on an untouched copy of the release inputs is green', () => {
    const copy = releaseInputsCopy();
    try {
        const run = runReleaseScriptCheck(copy);
        strict_1.default.equal(run.status, 0, `the untouched release inputs must pass --check under their acknowledgement:\n${run.stderr.slice(-2000)}`);
    }
    finally {
        (0, node_fs_1.rmSync)(copy, { force: true, recursive: true });
    }
});
(0, node_test_1.default)('unbound-permission release script: a list with no key for the composed package makes check:app-release refuse before compiling', () => {
    const copy = releaseInputsCopy();
    try {
        const listPath = (0, node_path_1.join)(copy, 'unbound-permission-acknowledgement.json');
        const document = JSON.parse((0, node_fs_1.readFileSync)(listPath, 'utf8'));
        const entries = document.packages[COMPOSED_PACKAGE_ID];
        delete document.packages[COMPOSED_PACKAGE_ID];
        document.packages[`${builder_js_1.APPLICATION_NAMESPACE}:package.applicatio`] = entries;
        (0, node_fs_1.writeFileSync)(listPath, JSON.stringify(document, null, 2));
        const run = runReleaseScriptCheck(copy);
        strict_1.default.notEqual(run.status, 0, 'the release script must refuse');
        strict_1.default.match(run.stderr, /names no entries for package northstar\.app:package\.application;/u, 'the release script must refuse for the missing subject, not for anything else');
    }
    finally {
        (0, node_fs_1.rmSync)(copy, { force: true, recursive: true });
    }
});
function releaseInputsCopy() {
    const directory = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'unbound-permission-release-'));
    for (const file of [
        'app.authored.json',
        'app.compiled',
        'current-policy-bindings.json',
        'unbound-permission-acknowledgement.json',
    ]) {
        (0, node_fs_1.cpSync)((0, node_path_1.resolve)('apps/web/release', file), (0, node_path_1.join)(directory, file), {
            recursive: true,
        });
    }
    return directory;
}
function runReleaseScriptCheck(directory) {
    const run = (0, node_child_process_1.spawnSync)(process.execPath, ['--import', 'tsx', RELEASE_SCRIPT, '--check'], {
        cwd: (0, node_path_1.resolve)('.'),
        encoding: 'utf8',
        env: {
            ...process.env,
            NORTH_STAR_APP_AUTHORED_PATH: (0, node_path_1.join)(directory, 'app.authored.json'),
            NORTH_STAR_APP_COMPILED_PATH: (0, node_path_1.join)(directory, 'app.compiled'),
        },
        maxBuffer: 64 * 1024 * 1024,
    });
    return { status: run.status, stderr: `${run.stdout}\n${run.stderr}` };
}
function parseAuthoredShell() {
    const authored = JSON.parse((0, node_fs_1.readFileSync)(SHELL_AUTHORED_PATH, 'utf8'));
    strict_1.default.ok(Array.isArray(authored.permissions));
    return authored;
}
function composedNormalized() {
    return (0, index_js_1.normalizeApplicationPackage)((0, design_in_use_js_1.composedApplicationDefinition)());
}
function composedPermission(permissionId, resource) {
    return {
        action: 'read',
        kind: 'permissionDefinition',
        label: 'probe permission',
        permissionId,
        resource: {
            kind: 'entityReference',
            schemaVersion: index_js_1.ADOPTED_LANGUAGE_VERSION,
            targetId: resource,
        },
        schemaVersion: index_js_1.ADOPTED_LANGUAGE_VERSION,
    };
}
function composedPermissionCensus(normalized) {
    return normalized.permissions
        .map((permission) => ({
        permissionId: permission.permissionId,
        resource: permission.resource.targetId,
    }))
        .sort(byPermissionId);
}
function acknowledging(entries, packageId = COMPOSED_PACKAGE_ID) {
    return { entries, packageId };
}
function byPermissionId(left, right) {
    return left.permissionId < right.permissionId
        ? -1
        : left.permissionId > right.permissionId
            ? 1
            : 0;
}
function structuralOf(diagnostics) {
    return diagnostics.map(({ code, path, subjectId }) => ({
        code,
        path,
        subjectId,
    }));
}
