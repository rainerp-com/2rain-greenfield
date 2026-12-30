"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const without_stated_total_js_1 = require("../helpers/without-stated-total.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const without_capability_moves_js_1 = require("../helpers/without-capability-moves.js");
const node_test_1 = __importDefault(require("node:test"));
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const formula_validation_js_1 = require("../../packages/canonical-model/src/formula-validation.js");
const record_template_js_1 = require("../../packages/canonical-model/src/record-template.js");
const booking_js_1 = require("../../packages/canonical-model/src/booking.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const builder_js_1 = require("../../packages/domain/src/app/builder.js");
const archived_customization_runtime_js_1 = require("../helpers/archived-customization-runtime.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const helpers_js_1 = require("./helpers.js");
(0, node_test_1.default)('both tenant runners reproduce the pre-booking v6 release without booking declarations', { skip: !process.env.CI }, () => (0, archived_customization_runtime_js_1.withArchivedCustomizationRuntime)('47594bc60c4349d9a8b76dcdefe81503119aeaf8', archived_customization_runtime_js_1.assertArchivedTenantEnvelope));
function bookingSource() {
    const source = (0, without_capability_moves_js_1.withoutCapabilityMoves)((0, without_stated_total_js_1.withoutCommerceReaders)((0, builder_js_1.composedApplicationDefinition)()));
    // Books' journal post carries a document-posting block, whose reader tops
    // the operation ladder (DOCUMENT-POSTING); these floors are measured
    // without it.
    const ops = source.operations.filter((op) => !('documentPosting' in op));
    const capabilityRequirements = source.capabilityRequirements;
    const registered = ops.find((op) => op.effect.kind === 'registeredCapabilityEffect');
    const owner = ops.find((op) => op.operationId === 'northstar.app:operation.item_update');
    const capability = {
        ...capabilityRequirements.find((cap) => cap.declaredEffects.includes('appendFact')),
        capabilityVersion: 1,
    };
    const effect = registered.effect;
    const operationId = 'northstar.app:operation.commit_time';
    const entity = 'northstar.app:entity.item';
    const queries = source.queries;
    const read = queries.find((q) => q.queryId === owner.readBack.targetId).permission.targetId;
    const binding = {
        bindingVersion: 'booking.commitment/v1',
        declarationRevision: 'northstar.app:revision.unit',
        slotRevision: 'northstar.app:revision.appointment',
        slotId: 'northstar.app:slot.time',
        resourceEntity: entity,
        ownerEntity: entity,
        resourceReadPermission: read,
        ownerReadPermission: read,
        operation: 'confirm',
        kind: 'unit',
        fulfilmentMode: 'scheduled',
        maxBackdateDays: 0,
        holdSeconds: 60,
        unit: 'each',
        scale: 0,
    };
    const operation = {
        ...owner,
        operationId,
        tier: registered.tier,
        confirmation: 'humanRequired',
        precondition: {
            kind: 'booleanPredicate',
            schemaVersion: owner.schemaVersion,
            value: true,
        },
        effect: {
            ...effect,
            capability: { ...effect.capability, targetId: booking_js_1.BOOKING_CAPABILITY },
        },
        booking: binding,
    };
    return {
        source,
        ops,
        capabilityRequirements,
        capability,
        owner,
        read,
        operation,
        operationId,
        binding,
    };
}
(0, node_test_1.default)('an authored booking operation compiles to the pinned gateway contract and demands its operation reader', () => {
    const { source, ops, capabilityRequirements, capability, owner, read, operation, operationId, binding, } = bookingSource();
    const input = (op) => (0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)({
        ...source,
        capabilityRequirements: [
            ...capabilityRequirements,
            { ...capability, capabilityId: booking_js_1.BOOKING_CAPABILITY },
        ],
        operations: [...ops, op],
    }));
    strict_1.default.equal((0, index_js_2.compileApplication)(input({
        ...operation,
        permission: { ...owner.permission, targetId: read },
    })).status, 'failed', 'booking commands require a write permission on the owner');
    const compiled = (0, helpers_js_1.mustCompile)(input(operation));
    const family = index_js_2.PROJECTION_FAMILY_IDS.operationCatalog;
    const payload = (0, helpers_js_1.projectionPayload)(compiled, family);
    const declared = payload.operations.find((op) => op.operationId === operationId);
    strict_1.default.deepEqual(declared.booking, binding);
    (0, semantic_operation_gateway_js_1.assertPinnedOperationDefinition)(declared);
    strict_1.default.ok(declared.inputContract?.closedArgumentKeys.includes('arguments'));
    const ref = compiled.bundle.releaseManifest.projections.find((p) => p.familyId === family);
    strict_1.default.equal(ref.requiredRuntimeCapability.minimumVersion, booking_js_1.BOOKING_OPERATION_READER);
    strict_1.default.equal((0, index_js_2.compileApplication)(input({ ...operation, confirmation: 'none' })).status, 'failed');
});
(0, node_test_1.default)('a class command compiles at the class operation reader, which tops the ladder above document posting', () => {
    const { source, capabilityRequirements, capability, operation, read } = bookingSource();
    const classOperation = {
        ...operation,
        booking: {
            ...operation.booking,
            bindingVersion: 'booking.class/v1',
            declarationRevision: 'northstar.app:revision.class',
            kind: 'class',
            operation: 'assignUnit',
            memberEntity: operation.booking.resourceEntity,
            memberReadPermission: read,
        },
    };
    const input = (op) => (0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)({
        ...source,
        capabilityRequirements: [
            ...capabilityRequirements,
            { ...capability, capabilityId: booking_js_1.BOOKING_CAPABILITY },
        ],
        // The composed base keeps Books' document-posting block (reader 11).
        operations: [...source.operations, op],
    }));
    const compiled = (0, helpers_js_1.mustCompile)(input(classOperation));
    const family = index_js_2.PROJECTION_FAMILY_IDS.operationCatalog;
    const declared = (0, helpers_js_1.projectionPayload)(compiled, family).operations.find((op) => op.operationId === operation.operationId);
    strict_1.default.deepEqual(declared.booking, classOperation.booking);
    (0, semantic_operation_gateway_js_1.assertPinnedOperationDefinition)(declared);
    strict_1.default.equal(compiled.bundle.releaseManifest.projections.find((p) => p.familyId === family).requiredRuntimeCapability.minimumVersion, booking_js_1.BOOKING_CLASS_OPERATION_READER);
    // A member type needs its own released read.
    strict_1.default.equal((0, index_js_2.compileApplication)(input({
        ...classOperation,
        booking: {
            ...classOperation.booking,
            memberReadPermission: 'northstar.app:permission.nobody',
        },
    })).status, 'failed');
});
/** A custom record type with a template binding, added to `source` with `more`
 * and compiled as a first-party package: the floor check is the subject, not
 * the tenant sandbox gate. */
function boundTemplate(source, more = []) {
    const changes = (base, list) => {
        const result = customization.applyCustomizationPatches(base, list.map((c) => customization.CustomizationPatchSchema.parse(c)));
        strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
        return result.authored;
    };
    const entity = 'northstar.app:entity.custom_inspection';
    const withLines = changes(source, [
        {
            kind: 'addRecordType',
            label: 'Inspection',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
            kind: 'addLineTable',
            entity,
            label: 'Steps',
            fields: [{ label: 'Step', type: 'text' }],
        },
    ]);
    const offer = customization
        .customizationTargets((0, index_js_1.normalizeApplicationPackage)(withLines))
        .templateBindings.find((o) => o.frame.entityId === entity);
    const bound = changes(withLines, [
        customization.draftTemplateBinding([offer], {
            formId: offer.frame.formId,
            lifecycle: 'active',
            required: false,
            contextId: null,
            fields: offer.columns.map((c) => ({
                fieldId: c.fieldId,
                copyEligible: true,
            })),
        }),
        ...more,
    ]);
    const firstParty = {
        ...bound,
        package: {
            ...bound.package,
            provenance: source.package.provenance,
        },
    };
    const compiled = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(firstParty)));
    const ref = compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_2.PROJECTION_FAMILY_IDS.operationCatalog);
    strict_1.default.equal(ref.requiredRuntimeCapability.minimumVersion, record_template_js_1.RECORD_TEMPLATE_OPERATION_READER);
    return compiled;
}
(0, node_test_1.default)('a record template binding compiles beside a booking operation at the template operation reader', () => {
    const { source, ops, capabilityRequirements, capability, operation } = bookingSource();
    const compiled = boundTemplate({
        ...source,
        capabilityRequirements: [
            ...capabilityRequirements,
            { ...capability, capabilityId: booking_js_1.BOOKING_CAPABILITY },
        ],
        operations: [...ops, operation],
    });
    strict_1.default.ok((0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog).operations.some((op) => op.booking), 'the booking operation is still in the catalog');
});
(0, node_test_1.default)('a record template binding compiles beside a validation rule at the template operation reader', () => {
    const { source, ops } = bookingSource();
    const price = 'northstar.app:field.item_price_cad';
    const schemaVersion = formula_validation_js_1.VALIDATION_NODE_VERSION;
    const compiled = boundTemplate({ ...source, operations: ops }, [
        {
            kind: 'addValidation',
            rule: {
                kind: 'validationRule',
                schemaVersion,
                ruleId: 'northstar.app:rule.custom_minimum_item_price',
                targetId: 'northstar.app:entity.item',
                boundOperationIds: [
                    'northstar.app:operation.item_create',
                    'northstar.app:operation.item_update',
                ],
                trigger: { schemaVersion, kind: 'afterDefaultsOrChangedFields' },
                absence: { schemaVersion, kind: 'validationThreeValued' },
                effect: 'refuse',
                existingRecords: 'grandfather',
                message: 'Enter a price of at least $10.',
                fieldAnchors: [price],
                predicate: {
                    schemaVersion,
                    kind: 'comparison',
                    operator: 'greaterThanOrEqual',
                    left: {
                        schemaVersion,
                        kind: 'field',
                        fieldId: price,
                        select: 'value',
                    },
                    right: {
                        schemaVersion,
                        kind: 'literal',
                        scalar: {
                            kind: 'decimal',
                            value: '10',
                            precision: 38,
                            scale: 4,
                            currency: null,
                            unit: null,
                        },
                    },
                },
            },
        },
    ]);
    strict_1.default.match(JSON.stringify((0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.formulaRule)), /rule\.custom_minimum_item_price/u, 'the validation rule is still in the release');
});
