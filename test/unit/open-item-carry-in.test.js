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
/**
 * OO-2a (OPENING-OPEN-ITEMS note §2, design read amendment 11): the declared
 * carry-in on the tenant-named fixture (fee notes; no first-party name). The
 * declaration half only: schema, binding, compile refusals, the Customize
 * member and the older-reader refusal. The executor is OO-2b's, so until then
 * nothing executes the binding.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const engine_transition_moves_js_1 = require("../../packages/canonical-model/src/engine-transition-moves.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const capability_operation_executor_factory_js_1 = require("../../packages/postgres-provider/src/capability-operation-executor-factory.js");
const catalog_js_1 = require("../../packages/operations-agent/src/catalog.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const RELEASE_ID = 'a3000000-0000-4000-8000-000000000001';
const POINTER_ID = 'a2000000-0000-4000-8000-000000000001';
const IDENTITY = Object.freeze({
    environmentId: 'a1000000-0000-4000-8000-000000000001',
    principalId: 'aa000000-0000-4000-8000-000000000001',
    tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
});
const allowAll = () => ({
    readCurrentVersion: async () => ({ policyVersion: 'fixture-policy/1' }),
    authorize: async () => ({
        decision: 'ALLOW',
        decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
        policyVersion: 'fixture-policy/1',
    }),
});
const runtimeProjection = (familyId, payload) => ({
    artifactRoot: 'b'.repeat(64),
    familyId,
    instanceId: `northstar.bootstrap:projection.${familyId.split('.').at(-1)}`,
    payload: payload,
    payloadSchemaVersion: payload.schemaVersion,
    semanticDigest: 'c'.repeat(64),
});
const bound = (authored) => {
    const result = (0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(authored));
    strict_1.default.equal(result.status, 'bound', JSON.stringify(result));
    return result.status === 'bound' ? result.binding : undefined;
};
const refusal = (authored) => {
    const result = (0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(authored));
    strict_1.default.equal(result.status, 'refused', 'the binder accepted it');
    return result.status === 'refused' ? result : undefined;
};
const compiled = (authored, bindings) => {
    const result = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
    strict_1.default.equal(result.status, 'compiled', JSON.stringify(result.status === 'compiled' ? [] : result.diagnostics));
    return result.status === 'compiled' ? result : undefined;
};
const operationFloor = (authored, bindings) => compiled(authored, bindings).bundle.releaseManifest.projections.find(({ familyId }) => familyId === index_js_2.PROJECTION_FAMILY_IDS.operationCatalog).requiredRuntimeCapability;
const catalogOperations = (authored, bindings) => {
    const bundle = compiled(authored, bindings).bundle;
    const catalog = bundle.artifacts
        .map((artifact) => JSON.parse(new TextDecoder().decode(artifact.canonicalBytes)))
        .find((payload) => payload.kind === 'operationCatalogPayload');
    return catalog.operations;
};
(0, node_test_1.default)('a declared carry-in binds openItem.carryIn/v1 on the type’s own item binding', () => {
    const { authored } = (0, open_item_fixture_js_1.openItemAuthored)({
        posting: true,
        carryIn: 'originalGross',
    });
    const binding = bound(authored);
    const carry = binding.operations.get(open_item_fixture_js_1.CARRY_IN_NOTE);
    const issue = binding.operations.get(open_item_fixture_js_1.ISSUE_NOTE);
    const voiding = binding.operations.get((0, open_item_fixture_js_1.operation)('fee_note_action_void'));
    strict_1.default.equal(carry?.bindingVersion, 'openItem.carryIn/v1');
    if (carry?.bindingVersion !== 'openItem.carryIn/v1')
        return;
    strict_1.default.ok(issue && 'item' in issue);
    strict_1.default.deepEqual(carry.item, issue.item);
    strict_1.default.ok(carry.item.posting, 'the carry-in carries its posting rule');
    strict_1.default.ok(voiding?.bindingVersion === 'openItem.void/v1');
    strict_1.default.deepEqual(carry.ledger, voiding.ledger);
    strict_1.default.equal(carry.documentDateFieldId, (0, open_item_fixture_js_1.note)('document_date'));
    strict_1.default.equal(carry.legacyGrossFieldId, open_item_fixture_js_1.NOTE_ORIGINAL_GROSS);
    strict_1.default.ok(!('tax' in carry), 'a carry-in never carries a tax block');
    // The original gross is core-written: out of every create and update.
    strict_1.default.ok(binding.protectedFields.get(open_item_fixture_js_1.NOTE)?.has(open_item_fixture_js_1.NOTE_ORIGINAL_GROSS), 'the original gross is writable outside the carry-in');
});
(0, node_test_1.default)('the original gross leaves the fee note’s create and update', () => {
    const writes = (carryIn) => {
        const { authored, bindings } = (0, open_item_fixture_js_1.openItemAuthored)({
            posting: true,
            carryIn: 'originalGross',
        });
        if (!carryIn) {
            const fee = authored.openItems.find((item) => item.entityId === open_item_fixture_js_1.NOTE);
            delete fee.carryIn;
            authored.operations = authored.operations.filter((entry) => entry.operationId !== open_item_fixture_js_1.CARRY_IN_NOTE);
        }
        return catalogOperations(authored, bindings)
            .filter((entry) => [(0, open_item_fixture_js_1.operation)('fee_note_create'), (0, open_item_fixture_js_1.operation)('fee_note_update')].includes(entry.operationId))
            .map((entry) => JSON.stringify(entry).includes(open_item_fixture_js_1.NOTE_ORIGINAL_GROSS));
    };
    strict_1.default.deepEqual(writes(false), [true, true]);
    strict_1.default.deepEqual(writes(true), [false, false], 'a generic write offers the original gross');
});
(0, node_test_1.default)('a release without a carry-in keeps its bindings and reader floor; one with it floors at 115', () => {
    const plain = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true });
    const carried = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true, carryIn: true });
    const before = bound(plain.authored);
    const after = bound(carried.authored);
    for (const [operationId, binding] of before.operations)
        strict_1.default.deepEqual(after.operations.get(operationId), binding, operationId);
    strict_1.default.deepEqual([...after.operations.keys()].filter((id) => !before.operations.has(id)), [open_item_fixture_js_1.CARRY_IN_NOTE]);
    strict_1.default.ok(operationFloor(plain.authored, plain.bindings).minimumVersion <
        index_js_1.CARRY_IN_OPERATION_READER);
    strict_1.default.equal(operationFloor(carried.authored, carried.bindings).minimumVersion, index_js_1.CARRY_IN_OPERATION_READER, 'the carry-in release does not floor at its reader');
});
(0, node_test_1.default)('a runtime below reader 115 refuses the carry-in release by name', () => {
    const { authored, bindings } = (0, open_item_fixture_js_1.openItemAuthored)({
        posting: true,
        carryIn: true,
    });
    const requirement = operationFloor(authored, bindings);
    const family = index_js_2.PROJECTION_FAMILY_IDS.operationCatalog;
    const reader = (maximumSupportedVersion) => ({
        [family]: {
            capabilityId: requirement.capabilityId,
            maximumSupportedVersion,
        },
    });
    strict_1.default.match((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(family, requirement, reader(index_js_1.CARRY_IN_OPERATION_READER - 1)) ?? '', new RegExp(`requires version ${String(index_js_1.CARRY_IN_OPERATION_READER)} and this runtime supports ${String(index_js_1.CARRY_IN_OPERATION_READER - 1)}`, 'u'), 'an older runtime admits the carry-in release');
    strict_1.default.equal((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(family, requirement, reader(index_js_1.CARRY_IN_OPERATION_READER)), null);
});
(0, node_test_1.default)('compile refuses a carry-in without the type’s posting rule', () => {
    const { authored, bindings } = (0, open_item_fixture_js_1.openItemAuthored)({
        posting: ['receipt', 'credit_note'],
        carryIn: true,
    });
    const fee = authored.openItems.find((item) => item.entityId === open_item_fixture_js_1.NOTE);
    fee.documentDateFieldId = (0, open_item_fixture_js_1.note)('document_date');
    const refused = refusal(authored);
    strict_1.default.equal(refused.subjectId, open_item_fixture_js_1.CARRY_IN_NOTE);
    strict_1.default.match(refused.message, /^openItem\.carryInWithoutPosting/u);
    const result = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
    strict_1.default.equal(result.status, 'failed');
    strict_1.default.match(JSON.stringify('diagnostics' in result ? result.diagnostics : []), /openItem\.carryInWithoutPosting/u);
});
(0, node_test_1.default)('the carry-in is its own active, person-confirmed operation on the carry-in capability', () => {
    const reuse = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true, carryIn: true }).authored;
    reuse.openItems.find((item) => item.entityId === open_item_fixture_js_1.NOTE).carryIn = {
        operationId: open_item_fixture_js_1.ISSUE_NOTE,
    };
    strict_1.default.match(refusal(reuse).message, /^Carry-in is its own/u);
    const unconfirmed = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true, carryIn: true });
    unconfirmed.authored.operations.find((entry) => entry.operationId === open_item_fixture_js_1.CARRY_IN_NOTE).confirmation = 'none';
    strict_1.default.equal(refusal(unconfirmed.authored).subjectId, open_item_fixture_js_1.CARRY_IN_NOTE);
    const wrongCapability = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true, carryIn: true });
    wrongCapability.authored.operations.find((entry) => entry.operationId === open_item_fixture_js_1.CARRY_IN_NOTE).effect.capability.targetId =
        'northstar.openitem:capability.open_item_issue';
    strict_1.default.equal(refusal(wrongCapability.authored).subjectId, open_item_fixture_js_1.CARRY_IN_NOTE);
});
(0, node_test_1.default)('a carry-in operation no declaration names is refused', () => {
    const { authored } = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true, carryIn: true });
    delete authored.openItems.find((item) => item.entityId === open_item_fixture_js_1.NOTE)
        .carryIn;
    const refused = refusal(authored);
    strict_1.default.equal(refused.subjectId, open_item_fixture_js_1.CARRY_IN_NOTE);
    strict_1.default.match(refused.message, /named by an open-item declaration/u);
});
(0, node_test_1.default)('the original gross is its own optional money field at the item’s scale', () => {
    for (const [label, fieldId] of [
        ['a role field', (0, open_item_fixture_js_1.note)('total')],
        ['a text field', (0, open_item_fixture_js_1.note)('name')],
        ['another type’s field', 'northstar.app:field.custom_receipt_amount'],
    ]) {
        const { authored } = (0, open_item_fixture_js_1.openItemAuthored)({
            posting: true,
            carryIn: 'originalGross',
        });
        authored.openItems.find((item) => item.entityId === open_item_fixture_js_1.NOTE).carryIn.legacyGrossFieldId = fieldId;
        strict_1.default.match(refusal(authored).message, /original gross/u, label);
    }
    const required = (0, open_item_fixture_js_1.openItemAuthored)({
        posting: true,
        carryIn: 'originalGross',
    }).authored;
    required.fields.find((entry) => entry.fieldId === open_item_fixture_js_1.NOTE_ORIGINAL_GROSS).presence = 'required';
    strict_1.default.equal(refusal(required).subjectId, open_item_fixture_js_1.NOTE_ORIGINAL_GROSS);
});
(0, node_test_1.default)('a carry-in moves no state across a transition', () => {
    const { authored, bindings } = (0, open_item_fixture_js_1.openItemAuthored)({
        posting: true,
        carryIn: true,
    });
    const moves = (0, engine_transition_moves_js_1.engineTransitionMoves)({
        operations: catalogOperations(authored, bindings),
    });
    strict_1.default.ok(moves.some((move) => move.operationId === open_item_fixture_js_1.ISSUE_NOTE));
    strict_1.default.ok(!moves.some((move) => move.operationId === open_item_fixture_js_1.CARRY_IN_NOTE));
});
(0, node_test_1.default)('Customize declares the same carry-in after the posting rule, once', () => {
    const posting = {
        kind: 'declareOpenItemPosting',
        entity: open_item_fixture_js_1.NOTE,
        defaultRoleId: 'northstar.ledger:role.revenue',
        allowedRoleIds: ['northstar.ledger:role.revenue'],
    };
    const withDate = (authored) => {
        authored.openItems.find((item) => item.entityId === open_item_fixture_js_1.NOTE).documentDateFieldId = (0, open_item_fixture_js_1.note)('document_date');
        return authored;
    };
    const apply = (base, patches) => customization.applyCustomizationPatches(base, patches.map((patch) => customization.CustomizationPatchSchema.parse(patch)));
    const declared = withDate((0, open_item_fixture_js_1.openItemCustomized)().authored);
    const gross = {
        kind: 'addField',
        entity: open_item_fixture_js_1.NOTE,
        field: {
            label: 'Original gross',
            type: 'money',
            currency: { kind: 'stored', fieldLabel: 'Currency' },
        },
    };
    const carryIn = {
        kind: 'declareOpenItemCarryIn',
        entity: open_item_fixture_js_1.NOTE,
        legacyGrossField: open_item_fixture_js_1.NOTE_ORIGINAL_GROSS,
    };
    const result = apply(declared, [gross, posting, carryIn]);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    const authored = result.authored;
    const carryOperation = authored.operations.find((entry) => entry.operationId === open_item_fixture_js_1.CARRY_IN_NOTE);
    strict_1.default.equal(carryOperation.effect.capability.targetId, index_js_1.OPEN_ITEM_CARRY_IN_CAPABILITY);
    strict_1.default.equal(carryOperation.confirmation, 'humanRequired');
    const binding = bound(authored).operations.get(open_item_fixture_js_1.CARRY_IN_NOTE);
    strict_1.default.equal(binding?.bindingVersion, 'openItem.carryIn/v1');
    strict_1.default.ok(binding?.bindingVersion === 'openItem.carryIn/v1' &&
        binding.legacyGrossFieldId === open_item_fixture_js_1.NOTE_ORIGINAL_GROSS);
    for (const surface of authored.surfaces)
        strict_1.default.ok(!JSON.stringify(surface.documentEditor ?? {}).includes(open_item_fixture_js_1.NOTE_ORIGINAL_GROSS), 'no editor offers the original gross');
    // Before the posting rule: refused by name, nothing applied.
    const early = apply(withDate((0, open_item_fixture_js_1.openItemCustomized)().authored), [carryIn]);
    strict_1.default.equal(early.status, 'refused');
    strict_1.default.match(JSON.stringify(early), /openItem\.carryInWithoutPosting/u);
    // Twice: the second is a collision.
    const twice = apply(declared, [
        posting,
        { kind: carryIn.kind, entity: open_item_fixture_js_1.NOTE },
        { kind: carryIn.kind, entity: open_item_fixture_js_1.NOTE },
    ]);
    strict_1.default.equal(twice.status, 'refused');
    strict_1.default.match(JSON.stringify(twice), /already has its carry-in/u);
});
/** The carry-in fixture compiled, its payloads by kind. */
const carryInRelease = () => {
    const { authored, bindings } = (0, open_item_fixture_js_1.openItemAuthored)({
        posting: true,
        carryIn: true,
    });
    const payloads = compiled(authored, bindings).bundle.artifacts.map((artifact) => JSON.parse(new TextDecoder().decode(artifact.canonicalBytes)));
    return (kind) => payloads.find((entry) => entry.kind === kind);
};
/** A pinned request view over the compiled release, as the runtime issues it. */
const viewOf = (payload, policy) => new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => IDENTITY), {
    load: async (context) => ({
        environmentId: context.environmentId,
        pointer: { fence: 1, pointerId: POINTER_ID },
        projections: {
            agent: runtimeProjection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.agent, payload('agentDiscoveryPayload')),
            catalog: runtimeProjection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.catalog, payload('semanticModelPayload')),
            operation: runtimeProjection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.operation, payload('operationCatalogPayload')),
            query: runtimeProjection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.query, payload('queryCatalogPayload')),
            surface: runtimeProjection(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.surface, payload('surfaceManifestPayload')),
        },
        release: { contentHash: 'a'.repeat(64), releaseId: RELEASE_ID },
        tenantId: context.tenantId,
    }),
}, policy).run({ headers: {} }, (value) => Promise.resolve(value));
// MOVE-IN-1 registers the executor (OO-2b). An installation that does not have
// it, an older one for instance, still answers with a refusal and nothing else.
const answersCarryIn = erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES.filter(({ capabilityId }) => capabilityId === index_js_1.OPEN_ITEM_CARRY_IN_CAPABILITY);
const withoutCarryIn = erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES.filter((factory) => factory !== answersCarryIn.at(-1));
(0, node_test_1.default)('one executor of this program answers the carry-in', () => {
    strict_1.default.equal(answersCarryIn.length, 1);
    strict_1.default.equal(answersCarryIn[0].singleUseConfirmation, true);
});
(0, node_test_1.default)('invoking the carry-in is refused at the gateway: no executor is registered on its capability', async () => {
    const payload = carryInRelease();
    const operationCatalog = payload('operationCatalogPayload');
    const required = (0, capability_operation_executor_factory_js_1.registeredCapabilityIdsFromOperationCatalog)(operationCatalog);
    strict_1.default.ok(required.has(index_js_1.OPEN_ITEM_CARRY_IN_CAPABILITY));
    // The product's real registry, built for this release as serving builds it.
    const reached = [];
    const executors = (0, capability_operation_executor_factory_js_1.createRegisteredCapabilityExecutors)(withoutCarryIn, required, Object.freeze({
        actorIssuer: undefined,
        currentInstant: () => new Date().toISOString(),
        pool: undefined,
        queryGateway: undefined,
        releaseContentHash: 'a'.repeat(64),
        releaseId: RELEASE_ID,
        projection: (familyId) => ({
            contentHash: 'b'.repeat(64),
            payload: familyId === index_js_2.PROJECTION_FAMILY_IDS.storageTarget
                ? payload('storageTargetPayload')
                : familyId === index_js_2.PROJECTION_FAMILY_IDS.operationCatalog
                    ? operationCatalog
                    : payload('queryCatalogPayload'),
        }),
    })).map((executor) => Object.freeze({
        capabilityId: executor.capabilityId,
        prepareAuthorization: (...args) => {
            reached.push(executor.capabilityId);
            return executor.prepareAuthorization(...args);
        },
        execute: (...args) => {
            reached.push(executor.capabilityId);
            return executor.execute(...args);
        },
    }));
    strict_1.default.ok(executors.some(({ capabilityId }) => capabilityId === index_js_1.OPEN_ITEM_ISSUE_CAPABILITY), 'the registry built no open-item executor at all');
    const mediation = (0, capability_operation_executor_factory_js_1.capabilityMediationAuthority)(withoutCarryIn);
    const policy = allowAll();
    const gateway = new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, undefined, mediation, undefined, executors);
    const view = await viewOf(payload, policy);
    const input = Object.freeze({
        expectedRevision: 1,
        recordId: 'ab000000-0000-4000-8000-000000000002',
        arguments: {},
    });
    await strict_1.default.rejects(gateway.invoke(view, {
        confirmationGrant: mediation.issueConfirmationGrant(view, open_item_fixture_js_1.CARRY_IN_NOTE, input),
        idempotencyKey: 'ab000000-0000-4000-8000-000000000003',
        input,
        operationId: open_item_fixture_js_1.CARRY_IN_NOTE,
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, mediation.issueInvocation(view, 'UI')), (error) => {
        strict_1.default.ok(error instanceof semantic_operation_gateway_js_1.NoSuchRegisteredCapabilityError, `an executor answered the carry-in: ${String(error)}`);
        strict_1.default.equal(error.capabilityId, index_js_1.OPEN_ITEM_CARRY_IN_CAPABILITY);
        return true;
    });
    strict_1.default.deepEqual(reached, [], 'an executor answered the carry-in');
    strict_1.default.ok(!withoutCarryIn.some(({ capabilityId }) => capabilityId === index_js_1.OPEN_ITEM_CARRY_IN_CAPABILITY), 'an executor answered the carry-in: a factory registers its capability');
});
(0, node_test_1.default)('the assistant is not offered the carry-in until it can execute (OO-2b)', async () => {
    const payload = carryInRelease();
    const discovery = payload('agentDiscoveryPayload');
    const offered = discovery.operations.map(({ operationId }) => operationId);
    strict_1.default.ok(offered.includes(open_item_fixture_js_1.ISSUE_NOTE), 'discovery offers no fee-note action');
    strict_1.default.ok(!offered.includes(open_item_fixture_js_1.CARRY_IN_NOTE), 'agent discovery offers the carry-in');
    strict_1.default.ok(!JSON.stringify(discovery.reversibility ?? {}).includes(open_item_fixture_js_1.CARRY_IN_NOTE), 'agent discovery offers the carry-in');
    const catalog = (0, catalog_js_1.pinnedCatalog)(await viewOf(payload, allowAll()));
    strict_1.default.ok(catalog.operation(open_item_fixture_js_1.ISSUE_NOTE));
    strict_1.default.equal(catalog.operation(open_item_fixture_js_1.CARRY_IN_NOTE), undefined, 'agent discovery offers the carry-in');
    strict_1.default.ok(payload('operationCatalogPayload').operations.some(({ operationId }) => operationId === open_item_fixture_js_1.CARRY_IN_NOTE), 'the declared carry-in left the operation catalog');
});
/** The carry-in fixture as activation parses it (install, swap, Customize). */
const carryInParsed = () => {
    const { authored, bindings } = (0, open_item_fixture_js_1.openItemAuthored)({
        posting: true,
        carryIn: true,
    });
    return (0, composed_application_runtime_js_1.parseCompiledApplication)((0, open_item_fixture_js_1.installableOpenItems)(authored, bindings))
        .application;
};
/** The release with its agent discovery payload rewritten (unit-only forgery). */
const withDiscovery = (release, edit) => {
    const { compiled } = release;
    const family = compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_2.PROJECTION_FAMILY_IDS.agentDiscovery);
    const manifest = compiled.bundle.artifacts.find((a) => a.contentHash === family.artifactRoot);
    const chunk = JSON.parse(new TextDecoder().decode(manifest.canonicalBytes)).chunks[0];
    const artifacts = compiled.bundle.artifacts.map((artifact) => {
        if (artifact.contentHash !== chunk.contentHash)
            return artifact;
        const profile = JSON.parse(new TextDecoder().decode(artifact.canonicalBytes));
        edit(profile);
        return {
            ...artifact,
            canonicalBytes: new TextEncoder().encode(JSON.stringify(profile)),
        };
    });
    return {
        ...release,
        compiled: { ...compiled, bundle: { ...compiled.bundle, artifacts } },
    };
};
(0, node_test_1.default)('a release declaring the carry-in passes the activation parity check: the withholding is a declared marker', () => {
    // Without the marker (the round-1 tree) this refuses activation: the skip
    // is the marker's, not the operation name's (control oo-2a-withheld-marker).
    const release = carryInParsed();
    strict_1.default.doesNotThrow(() => (0, composed_application_runtime_js_1.assertAgentOperationsPlannable)(release), 'activation refuses the carry-in release');
    const discovery = carryInRelease()('agentDiscoveryPayload');
    strict_1.default.deepEqual(discovery.withheldOperations, [
        {
            operationId: open_item_fixture_js_1.CARRY_IN_NOTE,
            reason: index_js_2.AGENT_WITHHELD_NOT_YET_EXECUTABLE,
        },
    ], 'agent discovery declares no withholding of the carry-in');
    // A release without a carry-in declares no marker: its payload is unchanged.
    const { authored, bindings } = (0, open_item_fixture_js_1.openItemAuthored)({ posting: true });
    const plain = compiled(authored, bindings).bundle.artifacts
        .map((artifact) => JSON.parse(new TextDecoder().decode(artifact.canonicalBytes)))
        .find((payload) => payload.kind === 'agentDiscoveryPayload');
    strict_1.default.equal(Object.hasOwn(plain, 'withheldOperations'), false);
});
(0, node_test_1.default)('every operation the marker does not name is still checked, and a marker is only a declared not-yet-executable withholding', () => {
    const release = carryInParsed();
    // Another operation missing from discovery still refuses activation.
    strict_1.default.throws(() => (0, composed_application_runtime_js_1.assertAgentOperationsPlannable)(withDiscovery(release, (profile) => {
        profile.operations = profile.operations.filter(({ operationId }) => operationId !== open_item_fixture_js_1.ISSUE_NOTE);
    })), new RegExp(`cannot plan and read back declared operation ${open_item_fixture_js_1.ISSUE_NOTE.replaceAll('.', '\\.')}`, 'u'), 'an operation outside the marker went unchecked');
    // A marker with another reason is refused.
    strict_1.default.throws(() => (0, composed_application_runtime_js_1.assertAgentOperationsPlannable)(withDiscovery(release, (profile) => {
        profile.withheldOperations = [
            { operationId: open_item_fixture_js_1.CARRY_IN_NOTE, reason: 'hidden' },
        ];
    })), /not a declared not-yet-executable withholding/u, 'a marker with another reason was honoured');
    // A marker on an operation the assistant is still offered is refused.
    strict_1.default.throws(() => (0, composed_application_runtime_js_1.assertAgentOperationsPlannable)(withDiscovery(release, (profile) => {
        profile.withheldOperations = [
            ...(profile.withheldOperations ?? []),
            {
                operationId: open_item_fixture_js_1.ISSUE_NOTE,
                reason: index_js_2.AGENT_WITHHELD_NOT_YET_EXECUTABLE,
            },
        ];
    })), /not a declared not-yet-executable withholding/u, 'a marker on an operation the assistant is offered was honoured');
});
// OO-1 (review finding 6): OO-2a withholds a declared carry-in from agent
// discovery until OO-2b's executor exists. The boot and Customize-activation
// plannable check skips exactly those operations, and nothing else.
(0, node_test_1.default)('OO-1: a release declaring a carry-in passes the plannable check; an ordinary unexposed operation still refuses', () => {
    const release = customization.parseSerializedRelease((0, open_item_fixture_js_1.openItemApplication)({ posting: true, carryIn: true }).application);
    strict_1.default.doesNotThrow(() => (0, composed_application_runtime_js_1.assertAgentOperationsPlannable)(release));
    const { compiled } = release;
    const family = compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_2.PROJECTION_FAMILY_IDS.agentDiscovery);
    const manifest = compiled.bundle.artifacts.find((a) => a.contentHash === family.artifactRoot);
    const chunk = JSON.parse(new TextDecoder().decode(manifest.canonicalBytes)).chunks[0];
    const profile = JSON.parse(new TextDecoder().decode(compiled.bundle.artifacts.find((a) => a.contentHash === chunk.contentHash).canonicalBytes));
    strict_1.default.ok(!profile.operations.some((op) => op.operationId === open_item_fixture_js_1.CARRY_IN_NOTE), 'the carry-in is offered to the assistant before it executes');
    const artifacts = compiled.bundle.artifacts.map((artifact) => artifact.contentHash === chunk.contentHash
        ? {
            ...artifact,
            canonicalBytes: new TextEncoder().encode(JSON.stringify({
                ...profile,
                operations: profile.operations.filter((op) => op.operationId !== open_item_fixture_js_1.ISSUE_NOTE),
            })),
        }
        : artifact);
    strict_1.default.throws(() => (0, composed_application_runtime_js_1.assertAgentOperationsPlannable)({
        ...release,
        compiled: { ...compiled, bundle: { ...compiled.bundle, artifacts } },
    }), new RegExp(`cannot plan and read back declared operation ${open_item_fixture_js_1.ISSUE_NOTE}`, 'u'));
});
