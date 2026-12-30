"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerInventoryContractCases = registerInventoryContractCases;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const conformance_js_1 = require("../../packages/compiler/src/conformance.js");
const index_js_3 = require("../../packages/domain/src/inventory/index.js");
const definition_js_1 = require("../../packages/domain/src/catalog/definition.js");
const definition_js_2 = require("../../packages/domain/src/party/definition.js");
function registerInventoryContractCases(register) {
    register('posted stock is an operationless legal-entity row model whose labels state its temporal limit', () => {
        const definition = (0, index_js_3.inventoryModuleDefinition)();
        const entityId = `${index_js_3.INVENTORY_NAMESPACE}:entity.posted_stock_balance`;
        const assertHonestLabels = (candidate) => {
            strict_1.default.equal(candidate.entities.find((entity) => entity.entityId === entityId)
                ?.label, 'Posted stock balance');
            strict_1.default.deepEqual(candidate.surfaces
                .filter((surface) => surface.surfaceId.includes('.posted_stock_balance_'))
                .map((surface) => surface.label), ['Posted stock list', 'Posted stock detail']);
        };
        assertHonestLabels(definition);
        strict_1.default.equal(definition.operations.some((operation) => operation.effect.entity?.targetId === entityId), false, 'the platform-written projection authors no operation');
        strict_1.default.deepEqual(index_js_3.INVENTORY_PROVIDER_WRITTEN_READ_MODELS_V1, [
            {
                classification: 'providerWritten',
                familyId: 'posted_stock_balance',
                maintainerId: 'northstar.postgresql-module-provider:posted-stock-balance/v1',
            },
            {
                classification: 'providerWritten',
                familyId: 'purchase_order_received',
                maintainerId: 'northstar.postgresql-module-provider:received-quantity/v1',
            },
            {
                classification: 'providerWritten',
                familyId: 'sales_order_shipped',
                maintainerId: 'northstar.postgresql-module-provider:shipped-quantity/v1',
            },
            {
                classification: 'providerWritten',
                familyId: 'reservation_balance',
                maintainerId: 'northstar.postgresql-module-provider:reservation-balance/v1',
            },
        ]);
        strict_1.default.deepEqual((0, conformance_js_1.resolvePinnedInventoryProviderWrittenReadModel)(`${index_js_3.INVENTORY_NAMESPACE}:package.inventory`, entityId), index_js_3.INVENTORY_PROVIDER_WRITTEN_READ_MODELS_V1[0], 'the pinned candidate rule is resolved by canonical family before ABI qualification');
        strict_1.default.equal((0, conformance_js_1.resolvePinnedInventoryProviderWrittenReadModel)('northstar.catalog:package.catalog', 'northstar.catalog:entity.unpinned_projection'), null, 'an unpinned family cannot earn the exemption');
        const admitted = (0, index_js_2.compileApplication)(moduleInput(definition));
        strict_1.default.equal(admitted.status, 'compiled', 'removing the provider-written conformance branch must red here with missing CRUD/form diagnostics');
        const assertProviderOperationRefused = (candidate, message) => {
            const refused = (0, index_js_2.compileApplication)(moduleInput(candidate));
            strict_1.default.equal(refused.status, 'failed', message);
            if (refused.status !== 'failed')
                return;
            strict_1.default.deepEqual(refused.diagnostics
                .filter((diagnostic) => diagnostic.path === '$.operations.providerWritten')
                .map((diagnostic) => [diagnostic.code, diagnostic.subjectId]), [['COMPILER_DESTRUCTIVE_OPERATION_UNSUPPORTED', entityId]], message);
        };
        for (const probe of [
            { label: 'active o0', lifecycle: undefined, tier: 'o0' },
            { label: 'active o1', lifecycle: undefined, tier: 'o1' },
            { label: 'retired o0', lifecycle: 'retired', tier: 'o0' },
        ]) {
            const withAuthoredOperation = structuredClone(definition);
            const exemplar = withAuthoredOperation.operations.find((operation) => operation.operationId ===
                `${index_js_3.INVENTORY_NAMESPACE}:operation.legal_entity_create`);
            strict_1.default.ok(exemplar);
            const operation = structuredClone(exemplar);
            strict_1.default.ok(operation.effect.entity);
            operation.operationId = `${index_js_3.INVENTORY_NAMESPACE}:operation.posted_stock_balance_create_${probe.label.replace(' ', '_')}_probe`;
            operation.effect.entity.targetId = entityId;
            operation.permission.targetId = `${index_js_3.INVENTORY_NAMESPACE}:permission.posted_stock_balance_read`;
            operation.readBack.targetId = `${index_js_3.INVENTORY_NAMESPACE}:query.posted_stock_balance_get`;
            operation.tier = probe.tier;
            if (probe.lifecycle)
                operation.lifecycle = probe.lifecycle;
            withAuthoredOperation.operations.push(operation);
            assertProviderOperationRefused(withAuthoredOperation, `a direct ${probe.label} operation must hit the provider-written refusing twin by entity name`);
        }
        const malformedCompanionWithAuthoredOperation = structuredClone(definition);
        const malformedMovementSourceType = malformedCompanionWithAuthoredOperation.fields.find((field) => field.fieldId ===
            `${index_js_3.INVENTORY_NAMESPACE}:field.inventory_movement_source_type`);
        strict_1.default.ok(malformedMovementSourceType);
        malformedMovementSourceType.businessKey =
            'tenantEnvironmentCaseInsensitiveUnique';
        const malformedCompanionOperation = structuredClone(malformedCompanionWithAuthoredOperation.operations.find((operation) => operation.operationId ===
            `${index_js_3.INVENTORY_NAMESPACE}:operation.legal_entity_create`));
        strict_1.default.ok(malformedCompanionOperation);
        strict_1.default.ok(malformedCompanionOperation.effect.entity);
        malformedCompanionOperation.operationId = `${index_js_3.INVENTORY_NAMESPACE}:operation.posted_stock_balance_malformed_companion_probe`;
        malformedCompanionOperation.effect.entity.targetId = entityId;
        malformedCompanionOperation.permission.targetId = `${index_js_3.INVENTORY_NAMESPACE}:permission.posted_stock_balance_read`;
        malformedCompanionOperation.readBack.targetId = `${index_js_3.INVENTORY_NAMESPACE}:query.posted_stock_balance_get`;
        malformedCompanionOperation.tier = 'o0';
        malformedCompanionWithAuthoredOperation.operations.push(malformedCompanionOperation);
        assertProviderOperationRefused(malformedCompanionWithAuthoredOperation, 'the refusing twin must remain pinned-candidate-based when the movement companion fails storage ABI qualification');
        const withTransitionOperation = structuredClone(definition);
        const transitionPermission = structuredClone(withTransitionOperation.permissions.find((permission) => permission.permissionId ===
            `${index_js_3.INVENTORY_NAMESPACE}:permission.inventory_transaction_post`));
        strict_1.default.ok(transitionPermission);
        transitionPermission.permissionId = `${index_js_3.INVENTORY_NAMESPACE}:permission.posted_stock_balance_transition_probe`;
        transitionPermission.label = 'posted stock transition probe';
        transitionPermission.resource.targetId = entityId;
        withTransitionOperation.permissions.push(transitionPermission);
        const transitionId = `${index_js_3.INVENTORY_NAMESPACE}:transition.posted_stock_balance_probe`;
        const openStateId = `${index_js_3.INVENTORY_NAMESPACE}:state.posted_stock_balance_open_probe`;
        const closedStateId = `${index_js_3.INVENTORY_NAMESPACE}:state.posted_stock_balance_closed_probe`;
        const reference = (kind, targetId) => ({
            kind,
            schemaVersion: definition.languageVersion,
            targetId,
        });
        withTransitionOperation.stateMachines.push({
            entity: reference('entityReference', entityId),
            initialState: reference('stateReference', openStateId),
            kind: 'stateMachineDefinition',
            machineId: `${index_js_3.INVENTORY_NAMESPACE}:machine.posted_stock_balance_probe`,
            schemaVersion: definition.languageVersion,
            states: [
                {
                    kind: 'stateDefinition',
                    label: 'Open',
                    orderKey: 10,
                    schemaVersion: definition.languageVersion,
                    stateId: openStateId,
                },
                {
                    kind: 'stateDefinition',
                    label: 'Closed',
                    orderKey: 20,
                    schemaVersion: definition.languageVersion,
                    stateId: closedStateId,
                    terminal: true,
                },
            ],
            transitions: [
                {
                    fromState: reference('stateReference', openStateId),
                    kind: 'transitionDefinition',
                    label: 'Close probe',
                    orderKey: 10,
                    permission: reference('permissionReference', transitionPermission.permissionId),
                    schemaVersion: definition.languageVersion,
                    toState: reference('stateReference', closedStateId),
                    transitionId,
                },
            ],
        });
        const transitionOperation = structuredClone(withTransitionOperation.operations.find((operation) => operation.operationId ===
            `${index_js_3.INVENTORY_NAMESPACE}:operation.legal_entity_create`));
        strict_1.default.ok(transitionOperation);
        transitionOperation.operationId = `${index_js_3.INVENTORY_NAMESPACE}:operation.posted_stock_balance_transition_probe`;
        transitionOperation.effect = {
            kind: 'transitionStateEffect',
            schemaVersion: definition.languageVersion,
            transition: reference('transitionReference', transitionId),
        };
        transitionOperation.permission.targetId =
            transitionPermission.permissionId;
        transitionOperation.readBack.targetId = `${index_js_3.INVENTORY_NAMESPACE}:query.posted_stock_balance_get`;
        transitionOperation.tier = 'o0';
        withTransitionOperation.operations.push(transitionOperation);
        assertProviderOperationRefused(withTransitionOperation, 'a transition effect must resolve through its machine to the provider-written entity');
        const impliedAsOf = structuredClone(definition);
        impliedAsOf.entities.find((entity) => entity.entityId === entityId).label = 'On-hand balance';
        strict_1.default.throws(() => assertHonestLabels(impliedAsOf), /Posted stock balance/u, 'one changed label makes the honesty control red');
    });
    register('posted-stock provider status requires the exact maintainer storage ABI', () => {
        const definition = (0, index_js_3.inventoryModuleDefinition)();
        const postedStockBalanceEntityId = `${index_js_3.INVENTORY_NAMESPACE}:entity.posted_stock_balance`;
        const missingProviderAuthoredProjectionPaths = [
            '$.conformance.operation.archive',
            '$.conformance.operation.create',
            '$.conformance.operation.restore',
            '$.conformance.operation.update',
            '$.conformance.surface.form',
        ];
        const assertProviderExemptionWithheld = (result, message) => {
            strict_1.default.equal(result.status, 'failed', message);
            if (result.status !== 'failed')
                return;
            strict_1.default.deepEqual(result.diagnostics
                .filter((diagnostic) => diagnostic.code === 'COMPILER_ENTITY_PROJECTION_MISSING' &&
                diagnostic.subjectId === postedStockBalanceEntityId)
                .map((diagnostic) => diagnostic.path)
                .sort(), missingProviderAuthoredProjectionPaths, message);
        };
        strict_1.default.equal((0, index_js_2.compileApplication)(moduleInput(definition)).status, 'compiled', 'the exact maintainer ABI remains the admission twin');
        const movementEntityId = `${index_js_3.INVENTORY_NAMESPACE}:entity.inventory_movement`;
        const movementRelationLocalIds = definition.relations
            .filter((relation) => relation.sourceEntity.targetId === movementEntityId)
            .map((relation) => relation.relationId.split(':relation.')[1]);
        strict_1.default.deepEqual(movementRelationLocalIds, [
            'inventory_movement_transaction',
            'inventory_movement_transaction_line',
        ], 'the admission twin declares exactly the two relations maintained by posting');
        const assertMovementRelationIncompatible = (candidate, diagnosticPath, subjectId, message) => {
            const result = (0, index_js_2.compileApplication)(moduleInput(candidate));
            assertProviderExemptionWithheld(result, message);
            if (result.status !== 'failed')
                return;
            strict_1.default.equal(result.diagnostics.some((diagnostic) => diagnostic.code === 'INVENTORY_CONTRACT_INVALID' &&
                diagnostic.path === diagnosticPath &&
                diagnostic.subjectId === subjectId), true, `${message}: exact movement-relation ABI diagnostic`);
        };
        const movementTransactionRelationId = `${index_js_3.INVENTORY_NAMESPACE}:relation.inventory_movement_transaction`;
        const movementTransactionLineRelationId = `${index_js_3.INVENTORY_NAMESPACE}:relation.inventory_movement_transaction_line`;
        const extraRelation = structuredClone(definition);
        const relationExemplar = extraRelation.relations.find((relation) => relation.relationId === movementTransactionLineRelationId);
        strict_1.default.ok(relationExemplar);
        const duplicateRelation = structuredClone(relationExemplar);
        duplicateRelation.relationId = `${index_js_3.INVENTORY_NAMESPACE}:relation.inventory_movement_transaction_line_duplicate_probe`;
        duplicateRelation.orderKey = 35;
        extraRelation.relations.push(duplicateRelation);
        assertMovementRelationIncompatible(extraRelation, '$.relations.inventory_movement_transaction_line_duplicate_probe', duplicateRelation.relationId, 'an extra declared movement relation must not retain the provider-written exemption');
        const missingRelation = structuredClone(definition);
        missingRelation.relations = missingRelation.relations.filter((relation) => relation.relationId !== movementTransactionLineRelationId);
        assertMovementRelationIncompatible(missingRelation, '$.relations.inventory_movement_transaction_line', movementTransactionLineRelationId, 'a missing declared movement relation must not retain the provider-written exemption');
        const movementRelationMutations = [
            {
                diagnosticSuffix: '.archiveBehavior',
                label: 'movement relation archive behavior',
                relationId: movementTransactionLineRelationId,
                mutate: (relation) => {
                    relation.archiveBehavior = 'retainReference';
                },
            },
            {
                diagnosticSuffix: '.lifecycle',
                label: 'movement relation lifecycle',
                relationId: movementTransactionLineRelationId,
                mutate: (relation) => {
                    relation.lifecycle = 'retired';
                },
            },
            {
                diagnosticSuffix: '.ownership',
                label: 'movement relation ownership',
                relationId: movementTransactionRelationId,
                mutate: (relation) => {
                    relation.ownership = 'reference';
                },
            },
            {
                diagnosticSuffix: '.required',
                label: 'movement relation nullability',
                relationId: movementTransactionLineRelationId,
                mutate: (relation) => {
                    relation.required = false;
                },
            },
            {
                diagnosticSuffix: '.sourceEntity',
                label: 'movement relation source',
                relationId: movementTransactionLineRelationId,
                mutate: (relation) => {
                    relation.sourceEntity.targetId = `${index_js_3.INVENTORY_NAMESPACE}:entity.stock_count_line`;
                },
            },
            {
                diagnosticSuffix: '.targetEntity',
                label: 'movement relation target',
                relationId: movementTransactionLineRelationId,
                mutate: (relation) => {
                    relation.targetEntity.targetId = `${index_js_3.INVENTORY_NAMESPACE}:entity.inventory_transaction`;
                },
            },
        ];
        for (const { diagnosticSuffix, label, relationId, mutate, } of movementRelationMutations) {
            const incompatible = structuredClone(definition);
            const relation = incompatible.relations.find((candidate) => candidate.relationId === relationId);
            strict_1.default.ok(relation);
            mutate(relation);
            assertMovementRelationIncompatible(incompatible, `$.relations.${relationId.split(':relation.')[1]}${diagnosticSuffix}`, relationId, `${label} incompatibility must return every authored CRUD/Form requirement`);
        }
        const unitFieldId = `${index_js_3.INVENTORY_NAMESPACE}:field.posted_stock_balance_unit_id`;
        const renamedUnitFieldId = `${index_js_3.INVENTORY_NAMESPACE}:field.posted_stock_balance_unit_identifier`;
        const renamed = replaceExactString(definition, unitFieldId, renamedUnitFieldId);
        const renamedResult = (0, index_js_2.compileApplication)(moduleInput(renamed));
        strict_1.default.equal(renamedResult.status, 'failed');
        if (renamedResult.status === 'failed') {
            strict_1.default.deepEqual(new Set(renamedResult.diagnostics
                .filter((diagnostic) => diagnostic.code === 'INVENTORY_CONTRACT_INVALID' &&
                diagnostic.path.startsWith('$.fields.posted_stock_balance_unit_'))
                .map((diagnostic) => diagnostic.path)), new Set([
                '$.fields.posted_stock_balance_unit_id',
                '$.fields.posted_stock_balance_unit_identifier',
            ]), 'renaming the provider unit field must name both the missing ABI slot and the unmaintained replacement');
        }
        assertProviderExemptionWithheld(renamedResult, 'a renamed provider field must return every authored CRUD/Form requirement for the exact posted-stock subject');
        const fieldMutations = [
            {
                diagnosticSuffix: '',
                fieldLocalId: 'posted_stock_balance_item_id',
                label: 'item type',
                mutate: (field) => {
                    field.fieldType.maximumLength = 81;
                },
            },
            {
                diagnosticSuffix: '',
                fieldLocalId: 'posted_stock_balance_location_id',
                label: 'location type',
                mutate: (field) => {
                    field.fieldType.maximumLength = 81;
                },
            },
            {
                diagnosticSuffix: '',
                fieldLocalId: 'posted_stock_balance_posted_quantity',
                label: 'quantity type',
                mutate: (field) => {
                    field.fieldType.scale = 17;
                },
            },
            {
                diagnosticSuffix: '',
                fieldLocalId: 'posted_stock_balance_unit_id',
                label: 'unit type',
                mutate: (field) => {
                    field.fieldType.maximumLength = 33;
                },
            },
            ...[
                'posted_stock_balance_item_id',
                'posted_stock_balance_location_id',
                'posted_stock_balance_posted_quantity',
                'posted_stock_balance_unit_id',
            ].map((fieldLocalId) => ({
                diagnosticSuffix: '.businessKey',
                fieldLocalId,
                label: `${fieldLocalId} business key`,
                mutate: (field) => {
                    field.businessKey = 'tenantEnvironmentCaseInsensitiveUnique';
                },
            })),
            {
                diagnosticSuffix: '.collation',
                fieldLocalId: 'posted_stock_balance_item_id',
                label: 'item collation',
                mutate: (field) => {
                    field.collation = 'unicodeCaseInsensitive';
                },
            },
            {
                diagnosticSuffix: '.defaultSemantics',
                fieldLocalId: 'posted_stock_balance_location_id',
                label: 'location default semantics',
                mutate: (field) => {
                    field.defaultSemantics = 'nullable';
                },
            },
            {
                diagnosticSuffix: '.searchable',
                fieldLocalId: 'posted_stock_balance_item_id',
                label: 'item search mapping',
                mutate: (field) => {
                    field.searchable = false;
                },
            },
            {
                diagnosticSuffix: '.searchable',
                fieldLocalId: 'posted_stock_balance_location_id',
                label: 'location search mapping',
                mutate: (field) => {
                    field.searchable = true;
                },
            },
            {
                diagnosticSuffix: '.storageEvolution',
                fieldLocalId: 'posted_stock_balance_unit_id',
                label: 'unit storage evolution',
                mutate: (field) => {
                    field.storageEvolution = {
                        kind: 'backfillEvolution',
                        residualReadSemantics: 'requiresCompleteness',
                        schemaVersion: definition.languageVersion,
                    };
                },
            },
            {
                diagnosticSuffix: '',
                fieldLocalId: 'posted_stock_balance_item_id',
                label: 'item presence',
                mutate: (field) => {
                    field.presence = 'optional';
                },
            },
            {
                diagnosticSuffix: '',
                fieldLocalId: 'posted_stock_balance_item_id',
                label: 'item lifecycle',
                mutate: (field) => {
                    field.lifecycle = 'retired';
                },
            },
        ];
        for (const { diagnosticSuffix, fieldLocalId, label, mutate, } of fieldMutations) {
            const incompatible = structuredClone(definition);
            const field = incompatible.fields.find((candidate) => candidate.fieldId ===
                `${index_js_3.INVENTORY_NAMESPACE}:field.${fieldLocalId}`);
            strict_1.default.ok(field);
            mutate(field);
            const result = (0, index_js_2.compileApplication)(moduleInput(incompatible));
            assertProviderExemptionWithheld(result, `${label} incompatibility must return every authored CRUD/Form requirement`);
            if (result.status !== 'failed')
                continue;
            strict_1.default.equal(result.diagnostics.some((diagnostic) => diagnostic.code === 'INVENTORY_CONTRACT_INVALID' &&
                diagnostic.path ===
                    `$.fields.${fieldLocalId}${diagnosticSuffix}` &&
                diagnostic.subjectId === field.fieldId), true, `${label} must be refused by its exact provider ABI path and subject`);
        }
        const withoutActiveMovement = structuredClone(definition);
        const movement = withoutActiveMovement.entities.find((entity) => entity.entityId ===
            `${index_js_3.INVENTORY_NAMESPACE}:entity.inventory_movement`);
        strict_1.default.ok(movement);
        movement.lifecycle = 'retired';
        const withoutMovementResult = (0, index_js_2.compileApplication)(moduleInput(withoutActiveMovement));
        strict_1.default.equal(withoutMovementResult.status, 'failed');
        if (withoutMovementResult.status === 'failed') {
            strict_1.default.equal(withoutMovementResult.diagnostics.some((diagnostic) => diagnostic.code === 'INVENTORY_CONTRACT_INVALID' &&
                diagnostic.path === '$.entities.inventory_movement'), true, 'the named maintainer requires exactly one active movement companion');
        }
        assertProviderExemptionWithheld(withoutMovementResult, 'a provider family without its active movement companion must return every authored CRUD/Form requirement');
        const withMalformedMovement = structuredClone(definition);
        const malformedMovementField = withMalformedMovement.fields.find((field) => field.fieldId ===
            `${index_js_3.INVENTORY_NAMESPACE}:field.inventory_movement_item_id`);
        strict_1.default.ok(malformedMovementField);
        malformedMovementField.fieldType.maximumLength = 81;
        const malformedMovementResult = (0, index_js_2.compileApplication)(moduleInput(withMalformedMovement));
        assertProviderExemptionWithheld(malformedMovementResult, 'a malformed active movement companion must return every authored CRUD/Form requirement');
        if (malformedMovementResult.status === 'failed') {
            strict_1.default.equal(malformedMovementResult.diagnostics.some((diagnostic) => diagnostic.code === 'INVENTORY_CONTRACT_INVALID' &&
                diagnostic.path === '$.fields.inventory_movement_item_id' &&
                diagnostic.subjectId === malformedMovementField.fieldId), true, 'the malformed movement companion must retain its exact pinned-ABI diagnostic');
        }
        const movementFieldLocalIds = definition.fields
            .filter((field) => field.entity.targetId === movementEntityId)
            .map((field) => field.fieldId.split(':field.')[1])
            .filter((fieldLocalId) => Boolean(fieldLocalId));
        strict_1.default.equal(movementFieldLocalIds.length, 17, 'the movement storage-metadata table must cover the complete pinned field set');
        const movementStorageMutations = [
            ...movementFieldLocalIds.map((fieldLocalId) => ({
                diagnosticSuffix: '.businessKey',
                fieldLocalId,
                label: `${fieldLocalId} business key`,
                mutate: (field) => {
                    field.businessKey = 'tenantEnvironmentCaseInsensitiveUnique';
                },
            })),
            {
                diagnosticSuffix: '.collation',
                fieldLocalId: 'inventory_movement_source_type',
                label: 'movement source-type collation',
                mutate: (field) => {
                    field.collation = 'unicodeCaseInsensitive';
                },
            },
            {
                diagnosticSuffix: '.defaultSemantics',
                fieldLocalId: 'inventory_movement_location_id',
                label: 'required movement default semantics',
                mutate: (field) => {
                    field.defaultSemantics = 'nullable';
                },
            },
            {
                diagnosticSuffix: '.defaultSemantics',
                fieldLocalId: 'inventory_movement_reason_code',
                label: 'optional movement default semantics',
                mutate: (field) => {
                    field.defaultSemantics = 'none';
                },
            },
            {
                diagnosticSuffix: '.searchable',
                fieldLocalId: 'inventory_movement_source_id',
                label: 'movement indexed search mapping',
                mutate: (field) => {
                    field.searchable = false;
                },
            },
            {
                diagnosticSuffix: '.searchable',
                fieldLocalId: 'inventory_movement_source_type',
                label: 'movement unindexed search mapping',
                mutate: (field) => {
                    field.searchable = true;
                },
            },
            {
                diagnosticSuffix: '.storageEvolution',
                fieldLocalId: 'inventory_movement_source_line',
                label: 'movement storage evolution',
                mutate: (field) => {
                    field.storageEvolution = {
                        kind: 'backfillEvolution',
                        residualReadSemantics: 'requiresCompleteness',
                        schemaVersion: definition.languageVersion,
                    };
                },
            },
        ];
        for (const { diagnosticSuffix, fieldLocalId, label, mutate, } of movementStorageMutations) {
            const incompatible = structuredClone(definition);
            const field = incompatible.fields.find((candidate) => candidate.fieldId ===
                `${index_js_3.INVENTORY_NAMESPACE}:field.${fieldLocalId}`);
            strict_1.default.ok(field);
            mutate(field);
            const result = (0, index_js_2.compileApplication)(moduleInput(incompatible));
            assertProviderExemptionWithheld(result, `${label} incompatibility must return every authored CRUD/Form requirement`);
            if (result.status !== 'failed')
                continue;
            strict_1.default.equal(result.diagnostics.some((diagnostic) => diagnostic.code === 'INVENTORY_CONTRACT_INVALID' &&
                diagnostic.path ===
                    `$.fields.${fieldLocalId}${diagnosticSuffix}` &&
                diagnostic.subjectId === field.fieldId), true, `${label} must be refused by its exact movement ABI path and subject`);
        }
    });
    register('entity-owned Inventory reads declare one legal-entity operand while the master stays tenant-shared', () => {
        const authoredModule = (0, index_js_3.inventoryModuleDefinition)();
        // `5g3-sm-impl` finding 4: `normalize.ts` MINTS this parameter type, and
        // minted it at a hand-written 'v4'. The emitter now derives from
        // `authored.languageVersion`; this assertion did not, so it went on
        // pinning the literal the emitter had stopped producing. The fact under
        // test is that the minted node carries ITS OWN PACKAGE's version -- an
        // emitter naming any other version is `CANON_VERSION_MIXED` -- so the
        // package under test is the source, not a constant and not a literal.
        const mintedNodeVersion = authoredModule
            .languageVersion;
        const compiled = mustCompileModule(authoredModule);
        const queries = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog).queries;
        const scoped = queries.filter((query) => query.legalEntityScope);
        strict_1.default.equal(scoped.length, 27);
        const scopedRowQueries = scoped.filter((query) => query.queryType !== 'aggregate');
        strict_1.default.equal(scopedRowQueries.length, 26);
        strict_1.default.equal(queries.some((query) => query.queryId ===
            'northstar.inventory:query.inventory_period_lock_resolve'), false, 'the timestamp-only period-lock family declares no unusable text resolver');
        for (const query of scopedRowQueries) {
            strict_1.default.equal(query.legalEntityScope?.cardinality, 'exactlyOne');
            strict_1.default.deepEqual(query.parameters, [
                {
                    orderKey: 10,
                    parameterId: query.legalEntityScope?.operand.parameterId,
                    parameterType: {
                        kind: 'legalEntityReferenceParameterType',
                        schemaVersion: mintedNodeVersion,
                    },
                },
            ]);
        }
        const scopedAggregateQueries = scoped.filter((query) => query.queryType === 'aggregate');
        strict_1.default.equal(scopedAggregateQueries.length, 1);
        const onHand = scopedAggregateQueries[0];
        strict_1.default.equal(onHand.queryId, `${index_js_3.INVENTORY_NAMESPACE}:query.inventory_movement_on_hand`);
        strict_1.default.equal(onHand.legalEntityScope?.cardinality, 'exactlyOne');
        strict_1.default.deepEqual(onHand.parameters?.filter((parameter) => parameter.parameterId ===
            onHand.legalEntityScope?.operand.parameterId), [
            {
                orderKey: 10,
                parameterId: `${index_js_3.INVENTORY_NAMESPACE}:parameter.on_hand_legal_entity_id`,
                parameterType: {
                    kind: 'legalEntityReferenceParameterType',
                    schemaVersion: mintedNodeVersion,
                },
            },
        ]);
        strict_1.default.equal(queries
            .filter((query) => query.queryId.includes(':query.legal_entity_'))
            .some((query) => query.legalEntityScope), false);
    });
    register('inventory fact storage lowers to payload v3 with compiled partitions and an append-only companion', () => {
        strict_1.default.deepEqual(index_js_3.INVENTORY_FACT_STORAGE_V1, [
            {
                familyId: 'inventory_movement',
                mutability: 'appendOnly',
                partitionBy: 'tenantBusinessPeriod',
            },
        ]);
        strict_1.default.equal(index_js_3.INVENTORY_STORAGE_REFERENCES_V1.length, 7);
        strict_1.default.deepEqual(index_js_3.INVENTORY_PERIOD_LOCK_STORAGE_V1, {
            advanceOperationLocalId: 'advance_period_lock',
            familyId: 'inventory_period_lock',
            reopenOperationLocalId: 'reopen_period',
            scope: 'onePerLegalEntity',
        });
        const compiled = mustCompileModule((0, index_js_3.inventoryModuleDefinition)());
        const target = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
        strict_1.default.equal(target.schemaVersion, 'northstar.storage-target-payload/v3');
        const movement = target.entities.find((entity) => entity.entityId.endsWith(':entity.inventory_movement'));
        strict_1.default.ok(movement?.factStorage);
        strict_1.default.deepEqual(movement.primaryKey.columns, [
            'tenant_id',
            'business_period',
            'environment_id',
            'legal_entity_id',
            'record_id',
        ]);
        strict_1.default.deepEqual(movement.consumerWriterRoots.writerOperationIds, []);
        strict_1.default.equal(movement.factStorage.mutability, 'appendOnly');
        strict_1.default.equal(movement.factStorage.partitioning.kind, 'tenantBusinessPeriodHash');
        strict_1.default.deepEqual(movement.factStorage.partitioning.keyColumns, [
            'tenant_id',
            'business_period',
        ]);
        strict_1.default.deepEqual(movement.factStorage.partitioning.partitions.map(({ modulus, remainder }) => ({ modulus, remainder })), Array.from({ length: 8 }, (_, remainder) => ({
            modulus: 8,
            remainder,
        })));
        strict_1.default.match(movement.factStorage.companion.physicalTableName, /^nsm_t_[a-z2-7]{52}$/u);
        strict_1.default.match(movement.factStorage.companion.reservationTriggerName, /^nsm_g_[a-z2-7]{52}$/u);
        const periodLock = target.entities.find((entity) => entity.entityId.endsWith(':entity.inventory_period_lock'));
        strict_1.default.ok(periodLock?.periodLock);
        strict_1.default.deepEqual(periodLock.primaryKey.columns, [
            'tenant_id',
            'environment_id',
            'legal_entity_id',
            'record_id',
        ]);
        strict_1.default.deepEqual(periodLock.periodLock.scopeUniqueIndex.columns, [
            'tenant_id',
            'environment_id',
            'legal_entity_id',
        ]);
        strict_1.default.equal(periodLock.consumerWriterRoots.writerOperationIds.includes('northstar.inventory:operation.inventory_period_lock_create'), false);
        strict_1.default.equal(target.relations.filter((relation) => relation.foreignKey.sourceColumns.includes('legal_entity_id') &&
            relation.foreignKey.targetColumns.includes('legal_entity_id')).length, 7);
        const legalEntity = target.entities.find((entity) => entity.entityId.endsWith(':entity.legal_entity'));
        strict_1.default.equal(legalEntity?.legalEntityMaster?.provisioning, 'oneDefaultPerTenantEnvironment');
        strict_1.default.ok(legalEntity);
        const declaredDefaultIndex = legalEntity.legalEntityMaster?.defaultUniqueIndex;
        strict_1.default.ok(declaredDefaultIndex);
        strict_1.default.deepEqual(declaredDefaultIndex.columns, [
            'tenant_id',
            'environment_id',
        ]);
        strict_1.default.match(declaredDefaultIndex.predicate, /^nsm_c_[a-z2-7]{52} IS TRUE AND archived_at IS NULL$/u);
        strict_1.default.deepEqual(legalEntity.indexes.find((index) => index.indexKind === 'legalEntityDefaultUnique'), {
            columnNames: ['tenant_id', 'environment_id'],
            indexKind: 'legalEntityDefaultUnique',
            physicalName: declaredDefaultIndex.physicalName,
            predicate: declaredDefaultIndex.predicate,
        });
        const invalid = structuredClone((0, index_js_3.inventoryModuleDefinition)());
        const transactionUpdate = invalid.operations.find((operation) => operation.operationId ===
            'northstar.inventory:operation.inventory_transaction_update');
        strict_1.default.ok(transactionUpdate);
        invalid.operations.push({
            ...replaceExactString(transactionUpdate, 'northstar.inventory:entity.inventory_transaction', 'northstar.inventory:entity.inventory_movement'),
            operationId: 'northstar.inventory:operation.inventory_movement_update_regression',
        });
        const rejected = (0, index_js_2.compileApplication)(moduleInput(invalid));
        strict_1.default.equal(rejected.status, 'failed');
        if (rejected.status === 'failed') {
            strict_1.default.equal(rejected.diagnostics.some((diagnostic) => diagnostic.code ===
                'COMPILER_DESTRUCTIVE_OPERATION_UNSUPPORTED' &&
                diagnostic.subjectId ===
                    'northstar.inventory:entity.inventory_movement'), true);
        }
    });
    register('inventory declarations compile to one deterministic quantity-only contract release', () => {
        const first = mustCompile();
        const second = mustCompile();
        strict_1.default.equal(first.releaseRoot, second.releaseRoot);
        strict_1.default.deepEqual(first.canonicalBytes, second.canonicalBytes);
        const contract = first.release.contract;
        const stock = contract.stockDimensionSet;
        const movement = contract.movement;
        const dependencies = contract.authoritativeDependencies;
        strict_1.default.deepEqual(stock, {
            dimensions: ['legalEntityId', 'itemId', 'locationId'],
            extension: {
                addition: 'governedVersionedEvent',
                reBaselineOperationId: 'northstar.inventory:operation.re_baseline',
                removal: 'unsupported',
                unspecifiedFromVersion: 2,
            },
            setId: 'northstar.stock-dimension-set/v1',
            v1: {
                allowedVersions: ['v1'],
                membersRequiredAtPosting: true,
                unspecifiedMembers: 'structurallyUnreachable',
            },
            // LOT-SERIAL-1 (ADR-0016 v2, Proposed): one added member.
            v2: {
                addedMember: 'trackingNumber',
                allowedVersions: ['v1', 'v2'],
                membersRequiredAtPosting: true,
                unspecifiedMember: 'northstar.stock-tracking-number:unspecified',
                unspecifiedMembers: 'resolvedFromVersionStamp',
            },
        });
        strict_1.default.equal(movement.kind, 'quantityOnlyMovement');
        strict_1.default.equal(movement.updatePath, 'none');
        strict_1.default.deepEqual(movement.fields.map((field) => [field.fieldId, field.semantic]), [
            ['movementId', 'identifier'],
            ['stockDimensionSetVersion', 'stockDimensionSetVersion'],
            ['quantityDelta', 'quantity'],
            ['unitId', 'unit'],
            ['effectiveAt', 'instant'],
            ['recordedAt', 'instant'],
            ['sourceType', 'sourceType'],
            ['sourceId', 'identifier'],
            ['sourceLine', 'sourceLine'],
            ['postingRole', 'postingRole'],
        ]);
        strict_1.default.deepEqual(movement.fields.find((field) => field.fieldId === 'quantityDelta')
            ?.valueShape, {
            precision: 38,
            representation: 'canonicalDecimalStringV2',
            scale: 18,
            signed: true,
            unitFieldId: 'unitId',
        });
        strict_1.default.equal(dependencies.exhaustiveByConstruction, true);
        strict_1.default.equal(dependencies.undeclaredAccess, 'compileFailure');
        strict_1.default.equal(dependencies.version, 4);
        strict_1.default.equal(dependencies.dependencies.length, 35);
        strict_1.default.deepEqual(contract.countEvidence, index_js_3.INVENTORY_CONTRACT_V1.countEvidence);
        strict_1.default.deepEqual(contract.legalEntity, index_js_3.INVENTORY_CONTRACT_V1.legalEntity);
        const golden = JSON.parse((0, node_fs_1.readFileSync)('test/compiler/inventory-contract.release.golden.json', 'utf8'));
        strict_1.default.deepEqual(releaseSummary(first), golden);
    });
    register('the compiled movement entity is bound to the quantity-only movement contract', () => {
        const withMoney = structuredClone((0, index_js_3.inventoryModuleDefinition)());
        const quantity = withMoney.fields.find((field) => String(field.fieldId).endsWith(':field.inventory_movement_quantity_delta'));
        strict_1.default.ok(quantity);
        withMoney.fields.push({
            ...structuredClone(quantity),
            fieldId: 'northstar.inventory:field.inventory_movement_unit_cost',
            label: 'Unit cost',
            orderKey: 170,
        });
        const moneyResult = (0, index_js_2.compileApplication)(moduleInput(withMoney));
        strict_1.default.equal(moneyResult.status, 'failed');
        strict_1.default.equal(moneyResult.diagnostics.some(({ code, subjectId }) => code === 'INVENTORY_MOVEMENT_MONEY_FORBIDDEN' &&
            subjectId ===
                'northstar.inventory:field.inventory_movement_unit_cost'), true);
        const withRetiredMoney = structuredClone((0, index_js_3.inventoryModuleDefinition)());
        const retiredQuantity = withRetiredMoney.fields.find((field) => String(field.fieldId).endsWith(':field.inventory_movement_quantity_delta'));
        strict_1.default.ok(retiredQuantity);
        withRetiredMoney.fields.push({
            ...structuredClone(retiredQuantity),
            fieldId: 'northstar.inventory:field.inventory_movement_unit_cost',
            label: 'Unit cost',
            lifecycle: 'retired',
            orderKey: 170,
        });
        const retiredMoneyResult = (0, index_js_2.compileApplication)(moduleInput(withRetiredMoney));
        strict_1.default.equal(retiredMoneyResult.status, 'failed');
        strict_1.default.equal(retiredMoneyResult.diagnostics.some(({ code, subjectId }) => code === 'INVENTORY_MOVEMENT_MONEY_FORBIDDEN' &&
            subjectId ===
                'northstar.inventory:field.inventory_movement_unit_cost'), true);
        const withRetiredMovement = structuredClone((0, index_js_3.inventoryModuleDefinition)());
        const retiredMovement = withRetiredMovement.entities.find((entity) => entity.entityId.endsWith(':entity.inventory_movement'));
        strict_1.default.ok(retiredMovement);
        retiredMovement.lifecycle = 'retired';
        const retiredMovementResult = (0, index_js_2.compileApplication)(moduleInput(withRetiredMovement));
        strict_1.default.equal(retiredMovementResult.status, 'failed');
        strict_1.default.equal(retiredMovementResult.diagnostics.some(({ code, path, subjectId }) => code === 'INVENTORY_CONTRACT_INVALID' &&
            path === '$.entities.inventory_movement.lifecycle' &&
            subjectId === 'northstar.inventory:entity.inventory_movement'), true);
        const withoutQuantity = inventoryDefinitionWithoutMovementField('inventory_movement_quantity_delta');
        const quantityResult = (0, index_js_2.compileApplication)(moduleInput(withoutQuantity));
        strict_1.default.equal(quantityResult.status, 'failed');
        strict_1.default.equal(quantityResult.diagnostics.some(({ code, subjectId }) => code === 'INVENTORY_CONTRACT_INVALID' &&
            subjectId ===
                'northstar.inventory:field.inventory_movement_quantity_delta'), true);
        const withoutVersion = inventoryDefinitionWithoutMovementField('inventory_movement_stock_dimension_set_version');
        const versionResult = (0, index_js_2.compileApplication)(moduleInput(withoutVersion));
        strict_1.default.equal(versionResult.status, 'failed');
        strict_1.default.equal(versionResult.diagnostics.some(({ code, subjectId }) => code === 'INVENTORY_STOCK_DIMENSION_VERSION_REQUIRED' &&
            subjectId ===
                'northstar.inventory:field.inventory_movement_stock_dimension_set_version'), true);
        const withRenamedVersion = structuredClone((0, index_js_3.inventoryModuleDefinition)());
        const versionField = withRenamedVersion.fields.find((field) => field.fieldId.endsWith(':field.inventory_movement_stock_dimension_set_version'));
        strict_1.default.ok(versionField?.fieldType.options?.[0]);
        // LOT-SERIAL-1: v2 is now a declared member, so an undeclared v3 refuses.
        versionField.fieldType.options[0].optionId =
            'northstar.inventory:option.stock_dimension_set_version_v3';
        const renamedVersionResult = (0, index_js_2.compileApplication)(moduleInput(withRenamedVersion));
        strict_1.default.equal(renamedVersionResult.status, 'failed');
        strict_1.default.equal(renamedVersionResult.diagnostics.some(({ code, subjectId }) => code === 'INVENTORY_STOCK_DIMENSION_VERSION_REQUIRED' &&
            subjectId ===
                'northstar.inventory:field.inventory_movement_stock_dimension_set_version'), true);
    });
    for (const familyLocalId of [
        'legal_entity',
        'inventory_transaction',
        'inventory_transaction_line',
        'inventory_period_lock',
        'inventory_movement',
        'stock_count',
        'stock_count_line',
    ]) {
        register(`the Inventory module requires the ${familyLocalId} family`, () => {
            const result = (0, index_js_2.compileApplication)(moduleInput(inventoryDefinitionWithoutFamily(familyLocalId)));
            assertCompileDiagnostic(result, 'INVENTORY_CONTRACT_INVALID', `$.entities.${familyLocalId}`, `northstar.inventory:entity.${familyLocalId}`);
        });
    }
    register('stock-count entities preserve expected, counted, and variance as three exact recorded fields', () => {
        const definition = (0, index_js_3.inventoryModuleDefinition)();
        const lineFields = definition.fields
            .filter((field) => String(field.entity.targetId).endsWith(':entity.stock_count_line'))
            .map((field) => String(field.fieldId).split(':field.').at(-1));
        strict_1.default.deepEqual(lineFields, [
            'stock_count_line_line_number',
            'stock_count_line_item_id',
            'stock_count_line_expected_quantity',
            'stock_count_line_counted_quantity',
            'stock_count_line_variance_quantity',
            'stock_count_line_unit_id',
            'stock_count_line_reversal_of_movement_id',
        ]);
        for (const victim of [
            'stock_count_line_expected_quantity',
            'stock_count_line_counted_quantity',
            'stock_count_line_variance_quantity',
        ]) {
            const mutation = inventoryDefinitionWithoutCountEvidenceField(victim);
            const result = (0, index_js_2.compileApplication)(moduleInput(mutation));
            assertOnlyCompileDiagnostic(result, 'INVENTORY_COUNT_EVIDENCE_INVALID', `$.fields.${victim}`, `northstar.inventory:field.${victim}`);
        }
        for (const relationLocalId of [
            'stock_count_transaction',
            'stock_count_supersedes',
            'stock_count_line_session',
            'stock_count_line_transaction_line',
        ]) {
            const mutation = structuredClone((0, index_js_3.inventoryModuleDefinition)());
            mutation.relations = mutation.relations.filter((relation) => !relation.relationId.endsWith(`:relation.${relationLocalId}`));
            const result = (0, index_js_2.compileApplication)(moduleInput(mutation));
            assertCompileDiagnostic(result, 'INVENTORY_COUNT_EVIDENCE_INVALID', `$.relations.${relationLocalId}`, `northstar.inventory:relation.${relationLocalId}`);
        }
    });
    for (const fieldLocalId of [
        'inventory_transaction_line_item_id',
        'inventory_transaction_line_from_location_id',
        'inventory_transaction_line_to_location_id',
    ]) {
        for (const mutation of ['retired', 'boolean']) {
            register(`the Inventory ${fieldLocalId} reference rejects a ${mutation} field`, () => {
                const definition = structuredClone((0, index_js_3.inventoryModuleDefinition)());
                const field = definition.fields.find((candidate) => String(candidate.fieldId).endsWith(`:field.${fieldLocalId}`));
                strict_1.default.ok(field);
                if (mutation === 'retired')
                    field.lifecycle = 'retired';
                else {
                    field.fieldType = {
                        kind: 'booleanFieldType',
                        schemaVersion: definition.languageVersion,
                    };
                }
                const result = (0, index_js_2.compileApplication)(moduleInput(definition));
                assertCompileDiagnostic(result, 'INVENTORY_CONTRACT_INVALID', `$.fields.${fieldLocalId}`, `northstar.inventory:field.${fieldLocalId}`);
            });
        }
    }
    for (const mutation of ['retired', 'boolean']) {
        register(`the Catalog base-unit binding rejects a ${mutation} field`, () => {
            const definition = structuredClone((0, definition_js_1.catalogModuleDefinition)());
            const field = definition.fields.find((candidate) => String(candidate.fieldId).endsWith(':field.item_base_unit'));
            strict_1.default.ok(field);
            if (mutation === 'retired')
                field.lifecycle = 'retired';
            else {
                field.fieldType = {
                    kind: 'booleanFieldType',
                    schemaVersion: definition.languageVersion,
                };
            }
            const result = (0, index_js_2.compileApplication)(moduleInput(definition));
            assertCompileDiagnostic(result, 'INVENTORY_CONTRACT_INVALID', '$.fields.item_base_unit', 'northstar.catalog:field.item_base_unit');
        });
    }
    register('every Inventory movement query retains recordedAt', () => {
        const definition = structuredClone((0, index_js_3.inventoryModuleDefinition)());
        let changedQueries = 0;
        for (const query of definition.queries) {
            if (!query.sourceEntity.targetId.endsWith(':entity.inventory_movement')) {
                continue;
            }
            // Aggregates have no selections to strip. They retain recorded time by
            // ANCHORING to a recorded horizon in their filter, which G3-P0 item 5
            // requires ("discards"), not by projecting the column. The separate
            // aggregate case below is what keeps this a skip rather than an
            // exemption.
            if (query.selections === undefined)
                continue;
            const retained = query.selections.filter((selection) => !selection.field.targetId.endsWith(':field.inventory_movement_recorded_at'));
            if (retained.length !== query.selections.length)
                changedQueries += 1;
            query.selections = retained;
        }
        strict_1.default.equal(changedQueries, 4);
        const result = (0, index_js_2.compileApplication)(moduleInput(definition));
        assertCompileDiagnostic(result, 'INVENTORY_CONTRACT_INVALID', '$.queries.inventory_movement_recorded_at', 'northstar.inventory:field.inventory_movement_recorded_at');
    });
    register('every Inventory movement aggregate anchors to a recorded horizon', () => {
        const definition = structuredClone((0, index_js_3.inventoryModuleDefinition)());
        const aggregates = definition.queries.filter((query) => query.sourceEntity.targetId.endsWith(':entity.inventory_movement') &&
            query.selections === undefined);
        strict_1.default.ok(aggregates.length > 0, 'no movement aggregate found; this control would be vacuous');
        for (const aggregate of aggregates) {
            strict_1.default.ok(JSON.stringify(aggregate.filter ?? null).includes(':field.inventory_movement_recorded_at'), `${aggregate.queryId} does not anchor to a recorded horizon`);
        }
    });
    register('period-lock advance is bound to its matching permission', () => {
        const definition = structuredClone((0, index_js_3.inventoryModuleDefinition)());
        const advance = definition.operations.find((operation) => operation.operationId.endsWith(':operation.advance_period_lock'));
        strict_1.default.ok(advance);
        advance.permission.targetId =
            'northstar.inventory:permission.reopen_period';
        const result = (0, index_js_2.compileApplication)(moduleInput(definition));
        assertCompileDiagnostic(result, 'INVENTORY_CONTRACT_INVALID', '$.operations.advance_period_lock.permission', 'northstar.inventory:operation.advance_period_lock');
    });
    register('period locks expose only the named advance and reopen mutation authority', () => {
        const definition = structuredClone((0, index_js_3.inventoryModuleDefinition)());
        const operations = definition.operations;
        const permissions = definition.permissions;
        const templateOperation = operations.find((operation) => String(operation.operationId).endsWith(':operation.inventory_transaction_create'));
        const templatePermission = permissions.find((permission) => String(permission.permissionId).endsWith(':permission.inventory_transaction_create'));
        strict_1.default.ok(templateOperation);
        strict_1.default.ok(templatePermission);
        const periodEntityId = 'northstar.inventory:entity.inventory_period_lock';
        const permissionId = 'northstar.inventory:permission.inventory_period_lock_create';
        permissions.push({
            ...structuredClone(templatePermission),
            permissionId,
            resource: {
                kind: 'entityReference',
                schemaVersion: definition.languageVersion,
                targetId: periodEntityId,
            },
        });
        operations.push({
            ...structuredClone(templateOperation),
            effect: {
                entity: {
                    kind: 'entityReference',
                    schemaVersion: definition.languageVersion,
                    targetId: periodEntityId,
                },
                kind: 'createRecordEffect',
                schemaVersion: definition.languageVersion,
            },
            operationId: 'northstar.inventory:operation.inventory_period_lock_create',
            permission: {
                kind: 'permissionReference',
                schemaVersion: definition.languageVersion,
                targetId: permissionId,
            },
            readBack: {
                kind: 'queryReference',
                schemaVersion: definition.languageVersion,
                targetId: 'northstar.inventory:query.inventory_period_lock_get',
            },
        });
        const result = (0, index_js_2.compileApplication)(moduleInput(definition));
        strict_1.default.equal(result.status, 'failed');
        if (result.status !== 'failed')
            return;
        strict_1.default.equal(result.diagnostics.some((diagnostic) => diagnostic.code === 'COMPILER_ENTITY_PROJECTION_MISSING' &&
            diagnostic.path === '$.conformance.operation.periodLockLifecycle' &&
            diagnostic.subjectId === periodEntityId), true, JSON.stringify(result.diagnostics));
    });
    register('legal-entity families and relation endpoint semantics have no default', () => {
        const compiled = mustCompile();
        const legalEntity = compiled.release.contract.legalEntity;
        strict_1.default.deepEqual(legalEntity.families, index_js_3.LEGAL_ENTITY_FAMILY_MAP_V1);
        strict_1.default.deepEqual(legalEntity.relations, index_js_3.LEGAL_ENTITY_RELATION_SEMANTICS_V1);
        strict_1.default.deepEqual(compiled.release.contract.readModels, {
            authoredOperations: 'forbidden',
            providerWritten: index_js_3.INVENTORY_PROVIDER_WRITTEN_READ_MODELS_V1,
        });
        const wrongMaintainer = mutableContract();
        wrongMaintainer.readModels.providerWritten[0].maintainerId =
            'northstar.postgresql-module-provider:unmaintained/v1';
        const wrongMaintainerResult = (0, conformance_js_1.compileInventoryContract)(wrongMaintainer);
        strict_1.default.equal(wrongMaintainerResult.status, 'failed');
        assertHasDiagnostic(wrongMaintainerResult.diagnostics, 'INVENTORY_CONTRACT_INVALID', '$.readModels.providerWritten.posted_stock_balance', 'posted_stock_balance');
        const missingFamily = mutableContract();
        missingFamily.legalEntity.families =
            missingFamily.legalEntity.families.filter((rule) => rule.familyId !== 'inventory_movement');
        const missingFamilyResult = (0, conformance_js_1.compileInventoryContract)(missingFamily);
        strict_1.default.equal(missingFamilyResult.status, 'failed');
        assertHasDiagnostic(missingFamilyResult.diagnostics, 'INVENTORY_LEGAL_ENTITY_FAMILY_UNDECLARED', '$.legalEntity.families.inventory_movement', 'inventory_movement');
        const missingPostedStockFamily = mutableContract();
        missingPostedStockFamily.legalEntity.families =
            missingPostedStockFamily.legalEntity.families.filter((rule) => rule.familyId !== 'posted_stock_balance');
        const missingPostedStockResult = (0, conformance_js_1.compileInventoryContract)(missingPostedStockFamily);
        strict_1.default.equal(missingPostedStockResult.status, 'failed');
        assertHasDiagnostic(missingPostedStockResult.diagnostics, 'INVENTORY_LEGAL_ENTITY_FAMILY_UNDECLARED', '$.legalEntity.families.posted_stock_balance', 'posted_stock_balance');
        const missingRelation = mutableContract();
        missingRelation.legalEntity.relations =
            missingRelation.legalEntity.relations.filter((rule) => !(rule.sourceFamilyId === 'inventory_movement' &&
                rule.targetFamilyId === 'location'));
        const missingRelationResult = (0, conformance_js_1.compileInventoryContract)(missingRelation);
        strict_1.default.equal(missingRelationResult.status, 'failed');
        assertHasDiagnostic(missingRelationResult.diagnostics, 'INVENTORY_RELATION_ENTITY_SEMANTICS_UNDECLARED', '$.legalEntity.relations.inventory_movement->location', 'inventory_movement->location');
        const reclassified = mutableContract();
        const movement = reclassified.legalEntity.families.find((rule) => rule.familyId === 'inventory_movement');
        strict_1.default.ok(movement);
        movement.classification = 'tenantShared';
        const reclassifiedResult = (0, conformance_js_1.compileInventoryContract)(reclassified);
        strict_1.default.equal(reclassifiedResult.status, 'failed');
        assertHasDiagnostic(reclassifiedResult.diagnostics, 'INVENTORY_CONTRACT_INVALID', '$.legalEntity.families.inventory_movement.classification', 'inventory_movement');
        const hiddenDefault = mutableContract();
        hiddenDefault.legalEntity.defaultClassification = 'tenantShared';
        const hiddenDefaultResult = (0, conformance_js_1.compileInventoryContract)(hiddenDefault);
        strict_1.default.equal(hiddenDefaultResult.status, 'failed');
        assertHasDiagnostic(hiddenDefaultResult.diagnostics, 'INVENTORY_CONTRACT_INVALID', '$.legalEntity', 'legalEntity');
        const reordered = mutableContract();
        reordered.legalEntity.families.reverse();
        const reorderedResult = (0, conformance_js_1.compileInventoryContract)(reordered);
        strict_1.default.equal(reorderedResult.status, 'failed');
        assertHasDiagnostic(reorderedResult.diagnostics, 'INVENTORY_CONTRACT_INVALID', '$.legalEntity.families', 'order');
    });
    register('canonical relation endpoints derive pinned entity semantics at compilation', () => {
        const accepted = (0, index_js_2.compileApplication)(moduleInput((0, definition_js_2.partyModuleDefinition)()));
        strict_1.default.equal(accepted.status, 'compiled', accepted.status === 'failed'
            ? JSON.stringify(accepted.diagnostics)
            : undefined);
        const undeclaredFamily = replaceExactString((0, definition_js_2.partyModuleDefinition)(), 'northstar.party:entity.party_role', 'northstar.party:entity.undeclared_role');
        const familyResult = (0, index_js_2.compileApplication)(moduleInput(undeclaredFamily));
        strict_1.default.equal(familyResult.status, 'failed');
        strict_1.default.deepEqual(familyResult.diagnostics
            .filter((diagnostic) => diagnostic.code === 'INVENTORY_LEGAL_ENTITY_FAMILY_UNDECLARED')
            .map(({ code, path, subjectId }) => ({ code, path, subjectId })), [
            {
                code: 'INVENTORY_LEGAL_ENTITY_FAMILY_UNDECLARED',
                path: '$.entities.entityId',
                subjectId: 'northstar.party:entity.undeclared_role',
            },
        ]);
        const undeclaredRelation = (0, definition_js_2.partyModuleDefinition)();
        undeclaredRelation.relations[0].ownership = 'reference';
        undeclaredRelation.relations[0].sourceEntity.targetId =
            'northstar.party:entity.party';
        undeclaredRelation.relations[0].targetEntity.targetId =
            'northstar.party:entity.party_role';
        const relationResult = (0, index_js_2.compileApplication)(moduleInput(undeclaredRelation));
        strict_1.default.equal(relationResult.status, 'failed');
        strict_1.default.deepEqual(relationResult.diagnostics
            .filter((diagnostic) => diagnostic.code ===
            'INVENTORY_RELATION_ENTITY_SEMANTICS_UNDECLARED')
            .map(({ code, path, subjectId }) => ({ code, path, subjectId })), [
            {
                code: 'INVENTORY_RELATION_ENTITY_SEMANTICS_UNDECLARED',
                path: '$.relations',
                subjectId: 'northstar.party:relation.party_role_party',
            },
        ]);
    });
    register('compiled release data is detached, frozen, and still matches its canonical bytes', () => {
        const candidate = mutableContract();
        const result = (0, conformance_js_1.compileInventoryContract)(candidate);
        strict_1.default.equal(result.status, 'compiled');
        candidate.configuration.dials.negativeStock = { default: 'allow' };
        strict_1.default.equal(result.release.release.configuration.negativeStock, 'reject');
        strict_1.default.equal(Object.isFrozen(result.release.release), true);
        strict_1.default.equal(Object.isFrozen(result.release.release.contract), true);
        strict_1.default.deepEqual(JSON.parse(new TextDecoder().decode(result.release.canonicalBytes)), result.release.release);
    });
    register('configuration rejects a missing required dial and an out-of-range value', () => {
        const missing = mutableContract();
        delete missing.configuration.dials.reasonRequirements;
        const missingResult = (0, conformance_js_1.compileInventoryContract)(missing);
        strict_1.default.equal(missingResult.status, 'failed');
        strict_1.default.deepEqual(diagnosticView(missingResult.diagnostics), [
            {
                bindingMovementId: null,
                code: 'INVENTORY_CONFIGURATION_REQUIRED',
                path: '$.configuration.dials.reasonRequirements',
                subjectId: 'reasonRequirements',
            },
            {
                bindingMovementId: null,
                code: 'INVENTORY_CONFIGURATION_REQUIRED',
                path: '$.configuration.dials.reasonRequirements.default',
                subjectId: null,
            },
            {
                bindingMovementId: null,
                code: 'INVENTORY_CONTRACT_INVALID',
                path: '$.configuration.dials.reasonRequirements.kind',
                subjectId: 'kind',
            },
        ]);
        const outOfRange = (0, conformance_js_1.compileInventoryContract)(index_js_3.INVENTORY_CONTRACT_V1, {
            maximumBackdateDays: 3651,
        });
        strict_1.default.equal(outOfRange.status, 'failed');
        strict_1.default.deepEqual(diagnosticView(outOfRange.diagnostics), [
            {
                bindingMovementId: null,
                code: 'INVENTORY_CONFIGURATION_OUT_OF_RANGE',
                path: '$.configuration.values.maximumBackdateDays',
                subjectId: '3651',
            },
        ]);
    });
    register('negative stock defaults from declaration data and is recorded in release bytes', () => {
        const compiled = mustCompile();
        strict_1.default.equal(compiled.release.configurationScope, 'legalEntity');
        strict_1.default.equal(compiled.release.configuration.negativeStock, 'reject');
        strict_1.default.match(new TextDecoder().decode(compiled.canonicalBytes), /"configuration":\{"approvalThresholds".*"negativeStock":"reject"/u);
        const explicit = mustCompile({ negativeStock: 'allowWithFlag' });
        strict_1.default.equal(explicit.release.configuration.negativeStock, 'allowWithFlag');
        strict_1.default.notEqual(explicit.releaseRoot, compiled.releaseRoot);
    });
    register('approval thresholds are release-recorded exact base-unit quantities', () => {
        const thresholds = {
            adjustment: '12.5',
            correction: null,
            count: null,
            reBaseline: null,
            transfer: '100',
        };
        const compiled = mustCompile({ approvalThresholds: thresholds });
        strict_1.default.deepEqual(compiled.release.configuration.approvalThresholds, thresholds);
        const invalid = (0, conformance_js_1.compileInventoryContract)(index_js_3.INVENTORY_CONTRACT_V1, {
            approvalThresholds: {
                ...thresholds,
                adjustment: '0.1234567890123456789',
            },
        });
        strict_1.default.equal(invalid.status, 'failed');
        strict_1.default.deepEqual(diagnosticView(invalid.diagnostics), [
            {
                bindingMovementId: null,
                code: 'INVENTORY_CONFIGURATION_OUT_OF_RANGE',
                path: '$.configuration.values.approvalThresholds.adjustment',
                subjectId: 'adjustment',
            },
        ]);
    });
    register('money fields and movement-derived monetary artifacts fail compilation separately', () => {
        const moneyField = mutableContract();
        moneyField.movement.fields.push({
            fieldId: 'monetaryAmount',
            immutable: true,
            presence: 'required',
            semantic: 'money',
            valueShape: { kind: 'moneyFieldType' },
        });
        const fieldResult = (0, conformance_js_1.compileInventoryContract)(moneyField);
        strict_1.default.equal(fieldResult.status, 'failed');
        strict_1.default.deepEqual(diagnosticView(fieldResult.diagnostics), [
            {
                bindingMovementId: null,
                code: 'INVENTORY_MOVEMENT_MONEY_FORBIDDEN',
                path: '$.movement.fields.monetaryAmount',
                subjectId: 'monetaryAmount',
            },
        ]);
        const monetaryProjection = mutableContract();
        monetaryProjection.compiledArtifacts.push({
            artifactId: 'northstar.inventory:artifact.movement_value',
            outputSemantic: 'money',
            source: 'inventoryMovement',
        });
        const artifactResult = (0, conformance_js_1.compileInventoryContract)(monetaryProjection);
        strict_1.default.equal(artifactResult.status, 'failed');
        strict_1.default.deepEqual(diagnosticView(artifactResult.diagnostics), [
            {
                bindingMovementId: null,
                code: 'INVENTORY_MOVEMENT_VALUE_DERIVATION_FORBIDDEN',
                path: '$.compiledArtifacts.outputSemantic',
                subjectId: 'northstar.inventory:artifact.movement_value',
            },
        ]);
        const countMoneyValue = mutableContract();
        countMoneyValue.countEvidence.lineValues.push({
            fieldId: 'unitCost',
            presence: 'required',
            semantic: 'ordinaryQuantity',
            valueShape: { representation: 'canonicalDecimalStringV2' },
        });
        const countMoneyResult = (0, conformance_js_1.compileInventoryContract)(countMoneyValue);
        strict_1.default.equal(countMoneyResult.status, 'failed');
        assertHasDiagnostic(countMoneyResult.diagnostics, 'INVENTORY_COUNT_EVIDENCE_MONEY_FORBIDDEN', '$.countEvidence.lineValues.3.fieldId', 'unitCost');
    });
    register('the count-evidence contract requires expected, counted, and variance independently', () => {
        for (const fieldId of [
            'expectedQuantity',
            'countedQuantity',
            'varianceQuantity',
        ]) {
            const candidate = mutableContract();
            candidate.countEvidence.lineValues =
                candidate.countEvidence.lineValues.filter((value) => value.fieldId !== fieldId);
            const result = (0, conformance_js_1.compileInventoryContract)(candidate);
            strict_1.default.equal(result.status, 'failed');
            assertHasDiagnostic(result.diagnostics, 'INVENTORY_COUNT_EVIDENCE_INVALID', '$.countEvidence.lineValues', null);
        }
    });
    register('missing and unknown stock-dimension versions are rejected', () => {
        const compiled = mustCompile();
        const missingCandidate = validMovementCandidate();
        delete missingCandidate.stockDimensionSetVersion;
        const missing = (0, conformance_js_1.validateInventoryMovementCandidate)(compiled, missingCandidate);
        strict_1.default.equal(missing.status, 'rejected');
        strict_1.default.deepEqual(diagnosticView(missing.diagnostics), [
            {
                bindingMovementId: null,
                code: 'INVENTORY_STOCK_DIMENSION_VERSION_REQUIRED',
                path: '$.movement.stockDimensionSetVersion',
                subjectId: null,
            },
        ]);
        const unknown = (0, conformance_js_1.validateInventoryMovementCandidate)(compiled, {
            ...validMovementCandidate(),
            stockDimensionSetVersion: 'v99',
        });
        strict_1.default.equal(unknown.status, 'rejected');
        strict_1.default.deepEqual(diagnosticView(unknown.diagnostics), [
            {
                bindingMovementId: null,
                code: 'INVENTORY_STOCK_DIMENSION_VERSION_UNKNOWN',
                path: '$.movement.stockDimensionSetVersion',
                subjectId: 'v99',
            },
        ]);
    });
    register('LOT-SERIAL-1: the v2 set adds exactly one tracking member', () => {
        for (const [member, value] of [
            ['addedMember', 'lot'],
            ['unspecifiedMembers', 'null'],
            ['unspecifiedMember', ''],
        ]) {
            const declaration = mutableContract();
            declaration.stockDimensionSet.v2[member] = value;
            const result = (0, conformance_js_1.compileInventoryContract)(declaration);
            strict_1.default.equal(result.status, 'failed', member);
            strict_1.default.equal(result.diagnostics.some((diagnostic) => diagnostic.path === `$.stockDimensionSet.v2.${member}`), true, member);
        }
        const candidate = (0, conformance_js_1.validateInventoryMovementCandidate)(mustCompile(), {
            ...validMovementCandidate(),
            stockDimensionSetVersion: 'v2',
        });
        strict_1.default.equal(candidate.status, 'accepted');
    });
    register('v1 unspecified members are structurally unreachable', () => {
        const declaration = mutableContract();
        declaration.stockDimensionSet.v1.unspecifiedMembers = 'declared';
        const declarationResult = (0, conformance_js_1.compileInventoryContract)(declaration);
        strict_1.default.equal(declarationResult.status, 'failed');
        strict_1.default.deepEqual(diagnosticView(declarationResult.diagnostics), [
            {
                bindingMovementId: null,
                code: 'INVENTORY_STOCK_DIMENSION_UNSPECIFIED_FORBIDDEN',
                path: '$.stockDimensionSet.v1.unspecifiedMembers',
                subjectId: 'unspecifiedMembers',
            },
        ]);
        const result = (0, conformance_js_1.validateInventoryMovementCandidate)(mustCompile(), {
            ...validMovementCandidate(),
            stockIdentity: {
                itemId: 'item-1',
                legalEntityId: 'entity-1',
                locationId: 'northstar.location:member.unspecified',
            },
        });
        strict_1.default.equal(result.status, 'rejected');
        strict_1.default.deepEqual(diagnosticView(result.diagnostics), [
            {
                bindingMovementId: null,
                code: 'INVENTORY_STOCK_DIMENSION_UNSPECIFIED_FORBIDDEN',
                path: '$.movement.stockIdentity.locationId',
                subjectId: 'northstar.location:member.unspecified',
            },
        ]);
    });
    register('movement candidates reject monetary and other undeclared fields', () => {
        strict_1.default.deepEqual((0, conformance_js_1.validateInventoryMovementCandidate)(mustCompile(), validMovementCandidate()), { diagnostics: [], status: 'accepted' });
        const result = (0, conformance_js_1.validateInventoryMovementCandidate)(mustCompile(), {
            ...validMovementCandidate(),
            currency: 'CAD',
            monetaryAmount: '125.00',
            warehouseNote: 'ordinary undeclared field',
        });
        strict_1.default.equal(result.status, 'rejected');
        strict_1.default.deepEqual(diagnosticView(result.diagnostics), [
            {
                bindingMovementId: null,
                code: 'INVENTORY_MOVEMENT_MONEY_FORBIDDEN',
                path: '$.movement.currency',
                subjectId: 'currency',
            },
            {
                bindingMovementId: null,
                code: 'INVENTORY_MOVEMENT_MONEY_FORBIDDEN',
                path: '$.movement.monetaryAmount',
                subjectId: 'monetaryAmount',
            },
            {
                bindingMovementId: null,
                code: 'INVENTORY_CONTRACT_INVALID',
                path: '$.movement.warehouseNote',
                subjectId: 'warehouseNote',
            },
        ]);
    });
    register('base-unit mutation rejection names the binding movement', () => {
        const result = (0, conformance_js_1.validateInventoryBaseUnitChange)(mustCompile(), {
            bindingMovementId: 'movement-00017',
            currentBaseUnitId: 'unit.each',
            itemId: 'item-42',
            requestedBaseUnitId: 'unit.case',
        });
        strict_1.default.equal(result.status, 'rejected');
        strict_1.default.deepEqual(diagnosticView(result.diagnostics), [
            {
                bindingMovementId: 'movement-00017',
                code: 'INVENTORY_BASE_UNIT_IMMUTABLE',
                path: '$.item.baseUnitId',
                subjectId: 'item-42',
            },
        ]);
    });
    register('undeclared posting dependencies fail conformance', () => {
        for (const entry of [
            {
                access: 'read',
                authority: 'catalog',
                dependencyId: 'northstar.catalog:item.description',
            },
            {
                access: 'append',
                authority: 'trust',
                dependencyId: 'northstar.trust:undeclared_append',
            },
            {
                access: 'transition',
                authority: 'inventory',
                dependencyId: 'northstar.inventory:undeclared_transition',
            },
        ]) {
            const candidate = mutableContract();
            candidate.authoritativeDependencies.accessPlan.push(entry);
            const result = (0, conformance_js_1.compileInventoryContract)(candidate);
            strict_1.default.equal(result.status, 'failed');
            assertHasDiagnostic(result.diagnostics, 'INVENTORY_POSTING_DEPENDENCY_UNDECLARED', '$.authoritativeDependencies.accessPlan', entry.dependencyId);
        }
        const mutation = mutableContract();
        mutation.authoritativeDependencies.accessPlan[0].dependencyId =
            'northstar.context:undeclared';
        const mutationResult = (0, conformance_js_1.compileInventoryContract)(mutation);
        strict_1.default.equal(mutationResult.status, 'failed');
        assertHasDiagnostic(mutationResult.diagnostics, 'INVENTORY_POSTING_DEPENDENCY_UNDECLARED', '$.authoritativeDependencies.accessPlan', 'northstar.context:undeclared');
        const coordinatedRemoval = mutableContract();
        coordinatedRemoval.authoritativeDependencies.dependencies.pop();
        coordinatedRemoval.authoritativeDependencies.accessPlan.pop();
        const coordinatedResult = (0, conformance_js_1.compileInventoryContract)(coordinatedRemoval);
        strict_1.default.equal(coordinatedResult.status, 'failed');
        assertHasDiagnostic(coordinatedResult.diagnostics, 'INVENTORY_CONTRACT_INVALID', '$.authoritativeDependencies.dependencies', 'dependencies');
        assertHasDiagnostic(coordinatedResult.diagnostics, 'INVENTORY_CONTRACT_INVALID', '$.authoritativeDependencies.accessPlan', 'accessPlan');
        for (const dependencyId of [
            'northstar.inventory:transaction_line',
            'northstar.trust:outbox_event',
        ]) {
            const missingRequiredRead = mutableContract();
            for (const key of ['dependencies', 'accessPlan']) {
                missingRequiredRead.authoritativeDependencies[key] =
                    missingRequiredRead.authoritativeDependencies[key].filter((entry) => entry.dependencyId !== dependencyId);
            }
            const missingRequiredReadResult = (0, conformance_js_1.compileInventoryContract)(missingRequiredRead);
            strict_1.default.equal(missingRequiredReadResult.status, 'failed');
            assertHasDiagnostic(missingRequiredReadResult.diagnostics, 'INVENTORY_CONTRACT_INVALID', '$.authoritativeDependencies.dependencies', 'dependencies');
        }
        const oldDependencyProtocol = mutableContract();
        for (const key of ['dependencies', 'accessPlan']) {
            oldDependencyProtocol.authoritativeDependencies[key] =
                oldDependencyProtocol.authoritativeDependencies[key].filter((entry) => ![
                    'northstar.inventory:stock_count',
                    'northstar.inventory:stock_count_line',
                    'northstar.inventory:stock_count.state',
                ].includes(String(entry.dependencyId)));
        }
        oldDependencyProtocol.authoritativeDependencies.version = 3;
        oldDependencyProtocol.authoritativeDependencies.dependencySetRoot =
            '35fc38eaca7fbe47d8da5030ceefce8211a2194a25d233c45282ef0450d553ad';
        const oldDependencyProtocolResult = (0, conformance_js_1.compileInventoryContract)(oldDependencyProtocol);
        strict_1.default.equal(oldDependencyProtocolResult.status, 'failed');
        assertHasDiagnostic(oldDependencyProtocolResult.diagnostics, 'INVENTORY_CONTRACT_INVALID', '$.authoritativeDependencies.version', 'version');
    });
    register('malformed artifact and dial declarations fail closed', () => {
        for (const artifact of [
            { outputSemantic: 'money' },
            {
                artifactId: 'northstar.inventory:artifact.bad_source',
                outputSemantic: 'quantity',
                source: 'movementGuess',
            },
        ]) {
            const candidate = mutableContract();
            candidate.compiledArtifacts.push(artifact);
            const result = (0, conformance_js_1.compileInventoryContract)(candidate);
            strict_1.default.equal(result.status, 'failed');
            assertHasDiagnostic(result.diagnostics, 'INVENTORY_CONTRACT_INVALID', '$.compiledArtifacts', 'artifactId' in artifact ? artifact.artifactId : null);
        }
        const extraDial = mutableContract();
        extraDial.configuration.dials.sameInstantOrder = {
            default: 'sourceId',
        };
        const dialResult = (0, conformance_js_1.compileInventoryContract)(extraDial);
        strict_1.default.equal(dialResult.status, 'failed');
        assertHasDiagnostic(dialResult.diagnostics, 'INVENTORY_CONFIGURATION_MALFORMED', '$.configuration.dials.sameInstantOrder', 'sameInstantOrder');
    });
    register('temporal operations, global tie-break, and the v2 decimal limit stay explicit', () => {
        const contract = mustCompile().release.contract;
        strict_1.default.deepEqual(contract.temporal, index_js_3.INVENTORY_CONTRACT_V1.temporal);
        strict_1.default.deepEqual(contract.sameInstantTieBreak, index_js_3.INVENTORY_CONTRACT_V1.sameInstantTieBreak);
        strict_1.default.equal(contract.sameInstantTieBreak
            .configurable, false);
        const limit = contract.v2DecimalLimit;
        const v2Decimal = new RegExp(limit.canonicalPattern);
        strict_1.default.equal(v2Decimal.test('-0.25'), false);
        strict_1.default.equal(v2Decimal.test('-1.25'), true);
        strict_1.default.equal(limit.signedSubUnitExample, '-0.25');
        strict_1.default.equal(limit.signedSubUnitValues, 'inexpressibleUntilV3');
    });
}
function mustCompile(configuration = {}) {
    const result = (0, conformance_js_1.compileInventoryContract)(index_js_3.INVENTORY_CONTRACT_V1, configuration);
    strict_1.default.equal(result.status, 'compiled', result.status === 'failed' ? JSON.stringify(result.diagnostics) : undefined);
    return result.release;
}
function mutableContract() {
    return structuredClone(index_js_3.INVENTORY_CONTRACT_V1);
}
function validMovementCandidate() {
    return {
        effectiveAt: '2026-07-28T18:00:00.000Z',
        movementId: 'movement-1',
        postingRole: 'adjustment',
        quantityDelta: '-1.25',
        recordedAt: '2026-07-28T18:00:01.000Z',
        sourceId: 'adjustment-1',
        sourceLine: '1',
        sourceType: 'inventoryAdjustment',
        stockDimensionSetVersion: 'v1',
        stockIdentity: {
            itemId: 'item-1',
            legalEntityId: 'entity-1',
            locationId: 'location-1',
        },
        unitId: 'unit.each',
    };
}
function moduleInput(definition) {
    const normalized = (0, index_js_1.normalizeApplicationPackage)(definition);
    return {
        dependencies: [],
        expectedActiveRelease: null,
        kind: 'compilerInput',
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes: new TextEncoder().encode((0, index_js_1.canonicalize)(normalized)),
        // Version-from-artifact: the profile follows the definition's own declared
        // version, never a pinned constant.
        profile: {
            ...index_js_2.MODULE_COMPILER_PROFILE,
            languageVersion: normalized.languageVersion,
            normalizationProfileVersion: normalized.normalizationProfileVersion,
        },
    };
}
function mustCompileModule(definition) {
    const result = (0, index_js_2.compileApplication)(moduleInput(definition));
    strict_1.default.equal(result.status, 'compiled', result.status === 'failed' ? JSON.stringify(result.diagnostics) : undefined);
    return result;
}
function storageTargetPayloadVersion(definition) {
    const compiled = mustCompileModule(definition);
    const reference = compiled.bundle.releaseManifest.projections.find((projection) => projection.familyId === index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    strict_1.default.ok(reference);
    return reference.payloadSchemaVersion;
}
function projectionPayload(compiled, familyId) {
    const reference = compiled.bundle.releaseManifest.projections.find((projection) => projection.familyId === familyId);
    strict_1.default.ok(reference);
    const manifestArtifact = compiled.bundle.artifacts.find((artifact) => artifact.contentHash === reference.artifactRoot);
    strict_1.default.ok(manifestArtifact);
    const manifest = JSON.parse(new TextDecoder().decode(manifestArtifact.canonicalBytes));
    strict_1.default.equal(manifest.chunks.length, 1);
    const chunk = compiled.bundle.artifacts.find((artifact) => artifact.contentHash === manifest.chunks[0]?.contentHash);
    strict_1.default.ok(chunk);
    return JSON.parse(new TextDecoder().decode(chunk.canonicalBytes));
}
function entityOwnedStorageDefinition() {
    return (0, index_js_3.inventoryModuleDefinition)();
}
function inventoryDefinitionWithoutMovementField(fieldLocalId) {
    const definition = structuredClone((0, index_js_3.inventoryModuleDefinition)());
    const suffix = `:field.${fieldLocalId}`;
    definition.fields = definition.fields.filter((field) => !field.fieldId.endsWith(suffix));
    // An aggregate references the removed field through its aggregate and filter
    // rather than through selections, so stripping selections alone leaves a
    // dangling reference and normalization fails with CANON_REFERENCE_UNRESOLVED
    // BEFORE the inventory contract rule this fixture exists to provoke. Drop the
    // referencing aggregate so the fixture stays valid until its target rule --
    // the discipline G3-P4b recorded after the same trap.
    const droppedQueryIds = definition.queries
        .filter((query) => query.selections === undefined &&
        JSON.stringify(query).includes(suffix))
        .map((query) => query.queryId);
    definition.queries = definition.queries.filter((query) => !droppedQueryIds.includes(query.queryId));
    // Dropping a query orphans whatever referenced it, so removal must be
    // transitive or normalization fails on an orphaned assertion or surface
    // instead of on the field this fixture exists to remove.
    definition.assertions = definition.assertions.filter((assertion) => !droppedQueryIds.some((queryId) => JSON.stringify(assertion).includes(queryId)));
    definition.surfaces = definition.surfaces.filter((surface) => !droppedQueryIds.some((queryId) => JSON.stringify(surface).includes(queryId)));
    for (const query of definition.queries) {
        if (query.selections === undefined)
            continue;
        query.selections = query.selections.filter((selection) => !selection.field.targetId.endsWith(suffix));
    }
    return definition;
}
function inventoryDefinitionWithoutCountEvidenceField(fieldLocalId) {
    const definition = structuredClone((0, index_js_3.inventoryModuleDefinition)());
    const fieldId = `northstar.inventory:field.${fieldLocalId}`;
    definition.fields = definition.fields.filter((field) => field.fieldId !== fieldId);
    let removedSelections = 0;
    let replacedMatchKeys = 0;
    for (const query of definition.queries) {
        // Aggregate queries carry no `selections`. Inventory's first aggregate
        // arrived with onHand, so a helper that assumed every query is a row query
        // would throw here rather than mutate the fixture it was asked to mutate.
        if (query.selections !== undefined) {
            const retained = query.selections.filter((selection) => selection.field.targetId !== fieldId);
            removedSelections += query.selections.length - retained.length;
            query.selections = retained;
        }
        for (const matchKey of query.resolveMatchKeys ?? []) {
            if (matchKey.field.targetId !== fieldId)
                continue;
            replacedMatchKeys += 1;
        }
    }
    strict_1.default.equal(removedSelections, 4);
    strict_1.default.equal(replacedMatchKeys, 0);
    strict_1.default.equal(containsAnyExactString(definition, new Set([fieldId])), false);
    return definition;
}
function inventoryDefinitionWithoutFamily(familyLocalId) {
    const definition = structuredClone((0, index_js_3.inventoryModuleDefinition)());
    const entityId = `northstar.inventory:entity.${familyLocalId}`;
    const fields = definition.fields;
    const storageMappings = definition.storageMappings;
    const queries = definition.queries;
    const operations = definition.operations;
    const permissions = definition.permissions;
    const fieldIds = new Set(fields
        .filter((field) => referenceTarget(field.entity) === entityId)
        .map((field) => String(field.fieldId)));
    const storageIds = new Set(storageMappings
        .filter((mapping) => referenceTarget(mapping.entity) === entityId)
        .map((mapping) => String(mapping.storageMappingId)));
    const queryIds = new Set(queries
        .filter((query) => referenceTarget(query.sourceEntity) === entityId)
        .map((query) => String(query.queryId)));
    const operationIds = new Set(operations
        .filter((operation) => (typeof operation.effect === 'object' &&
        operation.effect !== null &&
        referenceTarget(operation.effect.entity) === entityId) ||
        queryIds.has(referenceTarget(operation.readBack) ?? ''))
        .map((operation) => String(operation.operationId)));
    const permissionIds = new Set(permissions
        .filter((permission) => referenceTarget(permission.resource) === entityId)
        .map((permission) => String(permission.permissionId)));
    const removedIds = new Set([
        entityId,
        ...fieldIds,
        ...storageIds,
        ...queryIds,
        ...operationIds,
        ...permissionIds,
    ]);
    for (const collection of [
        'assertions',
        'entities',
        'fields',
        'operations',
        'permissions',
        'queries',
        'relations',
        'stateMachines',
        'storageMappings',
        'surfaces',
    ]) {
        definition[collection] = definition[collection].filter((entry) => !containsAnyExactString(entry, removedIds));
    }
    return definition;
}
function referenceTarget(value) {
    if (typeof value !== 'object' || value === null)
        return null;
    const targetId = value.targetId;
    return typeof targetId === 'string' ? targetId : null;
}
function containsAnyExactString(value, removedIds) {
    if (typeof value === 'string')
        return removedIds.has(value);
    if (Array.isArray(value)) {
        return value.some((entry) => containsAnyExactString(entry, removedIds));
    }
    if (typeof value === 'object' && value !== null) {
        return Object.values(value).some((entry) => containsAnyExactString(entry, removedIds));
    }
    return false;
}
function assertCompileDiagnostic(result, code, path, subjectId) {
    strict_1.default.equal(result.status, 'failed', result.status === 'compiled'
        ? JSON.stringify(result.diagnostics)
        : undefined);
    if (result.status !== 'failed')
        return;
    strict_1.default.equal(result.diagnostics.some((diagnostic) => diagnostic.code === code &&
        diagnostic.path === path &&
        diagnostic.subjectId === subjectId), true, JSON.stringify(result.diagnostics));
}
function assertOnlyCompileDiagnostic(result, code, path, subjectId) {
    strict_1.default.equal(result.status, 'failed', result.status === 'compiled'
        ? JSON.stringify(result.diagnostics)
        : undefined);
    if (result.status !== 'failed')
        return;
    strict_1.default.deepEqual(result.diagnostics.map((diagnostic) => ({
        code: diagnostic.code,
        path: diagnostic.path,
        subjectId: diagnostic.subjectId,
    })), [{ code, path, subjectId }]);
}
function replaceExactString(value, from, to) {
    if (value === from)
        return to;
    if (Array.isArray(value)) {
        return value.map((entry) => replaceExactString(entry, from, to));
    }
    if (typeof value === 'object' && value !== null) {
        return Object.fromEntries(Object.entries(value).map(([key, entry]) => [
            key,
            replaceExactString(entry, from, to),
        ]));
    }
    return value;
}
function diagnosticView(diagnostics) {
    return diagnostics.map(({ bindingMovementId, code, path, subjectId }) => ({
        bindingMovementId,
        code,
        path,
        subjectId,
    }));
}
function assertHasDiagnostic(diagnostics, code, path, subjectId) {
    strict_1.default.equal(diagnostics.some((diagnostic) => diagnostic.code === code &&
        diagnostic.path === path &&
        diagnostic.subjectId === subjectId), true, JSON.stringify(diagnosticView(diagnostics)));
}
function releaseSummary(compiled) {
    const contract = compiled.release.contract;
    const movement = contract.movement;
    const dependencies = contract.authoritativeDependencies;
    return {
        configuration: compiled.release.configuration,
        configurationScope: compiled.release.configurationScope,
        countEvidence: contract.countEvidence,
        dependencySet: dependencies.dependencies.map((entry) => `${entry.access}:${entry.dependencyId}`),
        dependencySetRoot: dependencies.dependencySetRoot,
        dependencySetVersion: dependencies.version,
        legalEntity: contract.legalEntity,
        readModels: contract.readModels,
        movement: {
            fields: movement.fields.map((field) => ({
                fieldId: field.fieldId,
                semantic: field.semantic,
            })),
            kind: movement.kind,
        },
        releaseRoot: compiled.releaseRoot,
        storageTargetPayloadVersions: {
            entityOwned: storageTargetPayloadVersion(entityOwnedStorageDefinition()),
            tenantShared: storageTargetPayloadVersion((0, definition_js_2.partyModuleDefinition)()),
        },
        stockDimensions: contract.stockDimensionSet
            .dimensions,
    };
}
