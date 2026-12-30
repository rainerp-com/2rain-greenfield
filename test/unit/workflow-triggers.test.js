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
require("../helpers/use-orders-design.js");
const release_verification_service_js_1 = require("../../packages/postgres-provider/src/release-verification-service.js");
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const request_runtime_view_service_js_1 = require("../../packages/postgres-provider/src/request-runtime-view-service.js");
const engine_transition_moves_js_1 = require("../../packages/canonical-model/src/engine-transition-moves.js");
const helpers_js_1 = require("../compiler/helpers.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const canonical_model_1 = require("@north-star/canonical-model");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const ai_draft_js_1 = require("../../packages/customization/src/ai-draft.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const workflow_trigger_events_js_1 = require("../../packages/canonical-model/src/workflow-trigger-events.js");
const workflows_js_1 = require("../../packages/canonical-model/src/workflows.js");
const workflow_schedule_js_1 = require("../../packages/canonical-model/src/workflow-schedule.js");
const booking_js_1 = require("../../packages/canonical-model/src/booking.js");
const workflows_js_2 = require("../../packages/compiler/src/workflows.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const workflow_consumer_js_1 = require("../../packages/postgres-provider/src/workflow-consumer.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const upgrade_replay_js_1 = require("../../packages/customization/src/upgrade-replay.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const last_function_text_js_1 = require("../helpers/last-function-text.js");
const build_eval_cases_js_1 = require("../agent/build-eval-cases.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const file = 'apps/web/release/app.authored.json';
// LOT-SERIAL-2: without the later rung the shipped number inputs need.
const base = (0, without_line_numbers_js_1.withoutNumberInputs)(JSON.parse((0, node_fs_1.readFileSync)(file, 'utf8')));
delete base.staffRoles;
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).application;
const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(file, 'northstar.app:package.application');
const id = (s) => 'northstar.app:' + s;
const patch = (input) => customization.CustomizationPatchSchema.parse(input);
function applied(source, changes) {
    const result = customization.applyCustomizationPatches(source, changes.map(patch));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
}
const appointment = id('entity.custom_appointment');
const clinic = applied(base, [
    {
        kind: 'addRecordType',
        label: 'Appointment',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
    },
]);
const recordCreated = {
    kind: 'recordCreated',
    triggerVersion: 'v1',
    recordTypeId: appointment,
};
const save = (trigger) => ({
    kind: 'saveWorkflow',
    workflow: {
        schemaVersion: 'v6',
        workflowId: 'appointment-follow-up',
        trigger,
        bodyDigest: 'a'.repeat(64),
        grants: { queries: [], operations: [] },
    },
});
/**
 * Rule 12, fail closed. Every trigger member sits inside the one saveWorkflow
 * patch kind, so the patch-kind gate alone would miss a member. Each member
 * needs a generated drafter line, a fixture event whose keys are its declared
 * event fields, and a scored eval case (or a dated, named exception here).
 */
const TRIGGER_EVAL_EXCEPTIONS = Object.freeze({
    // No eval base can declare an engine binding: Customize cannot add a
    // Booking operation, and the first-party release has none. EF01 scores the
    // unsupported side on the plain base; a positive case is owed with an eval
    // base that serves a Booking release.
    engineFactChanged: { since: '2026-11-28', owner: 'WORKFLOW-3 s1b' },
    // Offered only on releases recorded before the application stopped shipping
    // a goods receipt of its own; it goes with the old posting code.
    goodsReceiptPosted: { since: '2026-12-27', owner: 'BUILT-IN-OUT-1' },
});
(0, node_test_1.default)('every workflow trigger member has generated drafter text, fixtures and an eval case', () => {
    const members = Object.keys(schemas_js_1.WORKFLOW_TRIGGER_MEMBERS);
    strict_1.default.deepEqual(members.sort(), Object.keys(workflow_trigger_events_js_1.WORKFLOW_TRIGGER_EVENT_FIELDS).sort());
    const lines = (0, workflow_trigger_events_js_1.workflowTriggerDrafterLines)([appointment], [], [], [], [], true).join('\n');
    const prompt = (0, ai_draft_js_1.workflowPromptSection)('declare const sdk: unknown;', [], [appointment], [], [], [], [], true);
    strict_1.default.ok(lines.includes('"recordTransitioned"') &&
        lines.includes('kind:"recordTransitioned"'));
    const fixtures = workflow_trigger_events_js_1.WorkflowFixtureEventSchema.options;
    const cases = [
        ...build_eval_cases_js_1.BUILD_CASES,
        ...build_eval_cases_js_1.WORKFLOW_TRIGGER_CASES,
        ...build_eval_cases_js_1.WORKFLOW_TRANSITION_CASES,
        ...build_eval_cases_js_1.WORKFLOW_SCHEDULE_CASES,
        ...build_eval_cases_js_1.WORKFLOW_CONDITION_CASES,
    ];
    for (const member of members) {
        strict_1.default.ok(lines.includes(`"${member}"`), `${member} has a drafter line`);
        strict_1.default.ok(prompt.includes(`"${member}"`), `${member} reaches the prompt`);
        const fixture = fixtures.find((option) => option.shape.type.value === member);
        strict_1.default.ok(fixture, `${member} has a fixture event`);
        strict_1.default.deepEqual(Object.keys(fixture.shape)
            .filter((key) => key !== 'type')
            .sort(), [...workflow_trigger_events_js_1.WORKFLOW_TRIGGER_EVENT_FIELDS[member]].sort(), `${member} fixture keys are its declared event fields`);
        const scored = cases.some((c) => c.expect.outcome === 'workflow' &&
            (c.expect.triggerMember ?? 'goodsReceiptPosted') === member &&
            (member === 'goodsReceiptPosted') === (c.expect.trigger === undefined));
        strict_1.default.ok(scored || TRIGGER_EVAL_EXCEPTIONS[member], `${member} has an eval case or a dated exception`);
    }
});
(0, node_test_1.default)('the receipt member keeps its bytes, declaration and persisted source', () => {
    const receipt = schemas_js_1.WorkflowDefinitionSchema.parse(save('goodsReceiptPosted').workflow);
    strict_1.default.equal((0, canonical_model_1.canonicalize)(receipt), (0, canonical_model_1.canonicalize)(save('goodsReceiptPosted').workflow));
    strict_1.default.equal((0, workflow_trigger_events_js_1.workflowEventDeclaration)('goodsReceiptPosted'), "type ReceiptEvent = Readonly<{ type: 'goodsReceiptPosted'; eventId: string; receiptId: string; legalEntityId: string }>;");
    strict_1.default.deepEqual((0, workflow_consumer_js_1.workflowTriggerSource)('goodsReceiptPosted'), {
        eventType: 'northstar.purchasing:event.receipt_posted',
        recordType: null,
        toState: null,
        fromState: null,
        factId: null,
        fieldId: null,
        schedule: null,
    });
    const general = schemas_js_1.WorkflowDefinitionSchema.parse(save(recordCreated).workflow);
    strict_1.default.equal((0, schemas_js_1.workflowTriggerMember)(general.trigger), 'recordCreated');
    strict_1.default.deepEqual((0, workflow_consumer_js_1.workflowTriggerSource)(general.trigger), {
        eventType: 'northstar.runtime:event.record-created',
        recordType: appointment,
        toState: null,
        fromState: null,
        factId: null,
        fieldId: null,
        schedule: null,
    });
    // B4 at the SDK: the recordCreated declaration keeps its exact bytes.
    strict_1.default.equal((0, workflow_trigger_events_js_1.workflowEventDeclaration)(general.trigger), "type TriggerEvent = Readonly<{ type: 'recordCreated'; eventId: string; recordTypeId: 'northstar.app:entity.custom_appointment'; recordId: string; legalEntityId: string }>;");
    strict_1.default.match((0, workflow_trigger_events_js_1.workflowEventDeclaration)(general.trigger), /recordTypeId: 'northstar\.app:entity\.custom_appointment'; recordId: string/u);
    // Strict, add-only members: an unknown key or a later version is refused.
    for (const trigger of [
        { ...recordCreated, label: 'Appointment' },
        { ...recordCreated, triggerVersion: 'v2' },
        { kind: 'recordCreated', triggerVersion: 'v1' },
    ])
        strict_1.default.throws(() => schemas_js_1.WorkflowDefinitionSchema.parse(save(trigger).workflow));
});
(0, node_test_1.default)('a recordCreated workflow compiles at its reader rung, and only on a company-owned stored type', async () => {
    const compiled = await customization.compileInSandbox({
        acknowledgement,
        base: clinic,
        chain: [patch(save(recordCreated))],
        tip: customization.serializeRelease(tip),
    });
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled));
    const release = customization.parseSerializedRelease(compiled.steps.at(-1).release);
    const surface = release.compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest);
    strict_1.default.equal(surface.requiredRuntimeCapability.minimumVersion, workflows_js_1.RECORD_CREATED_TRIGGER_READER);
    const receiptOnly = (0, helpers_js_1.mustCompile)((0, helpers_js_1.compilerInput)((0, helpers_js_1.normalizedBytes)(base)));
    const receiptSurface = receiptOnly.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest);
    strict_1.default.ok(receiptSurface.requiredRuntimeCapability.minimumVersion <
        workflows_js_1.RECORD_CREATED_TRIGGER_READER, 'the first-party release, receipt workflows included, does not need the general-trigger reader');
    // A shared master has no single owning company per record; a company-owned
    // ledger row has no create operation, so no governed writer records it.
    for (const recordTypeId of [
        id('entity.item'),
        id('entity.inventory_movement'),
    ]) {
        const refused = await customization.compileInSandbox({
            acknowledgement,
            base: clinic,
            chain: [patch(save({ ...recordCreated, recordTypeId }))],
            tip: customization.serializeRelease(tip),
        });
        strict_1.default.notEqual(refused.status, 'compiled', recordTypeId);
        strict_1.default.match(JSON.stringify(refused), new RegExp(recordTypeId.replaceAll('.', '\\.'), 'u'));
    }
});
/** Ruling 1 of batch 284 (CODE-FLOW-1): what a workflow names stops no upgrade.
 * It is replayed as it was saved; the compiler then lets it rest (last test). */
const giveWay = (replayed) => {
    strict_1.default.ok(replayed.status === 'applied', JSON.stringify(replayed));
    strict_1.default.deepEqual(replayed.authored.workflows.map(({ workflowId }) => workflowId), ['appointment-follow-up']);
};
(0, node_test_1.default)('recordCreated replays clean over a label rename, and a retired record type is no conflict: it rests', () => {
    const renamed = structuredClone(clinic);
    const entities = renamed.entities;
    const target = entities.find((e) => e.entityId === appointment);
    target.label = 'Visit';
    const origin = [{ parent: clinic, differentBase: true, patchId: 'saved' }];
    const clean = (0, upgrade_replay_js_1.replayCustomizationPatches)(renamed, [patch(save(recordCreated))], origin);
    strict_1.default.notEqual(clean.status, 'replayConflict', JSON.stringify(clean));
    const retired = structuredClone(clinic);
    retired.entities.find((e) => e.entityId === appointment).lifecycle = 'retired';
    const without = (0, upgrade_replay_js_1.replayCustomizationPatches)(retired, [patch(save(recordCreated))], origin);
    giveWay(without);
});
(0, node_test_1.default)('each general-trigger eval case names a company-owned type its base creates', () => {
    for (const c of [...build_eval_cases_js_1.WORKFLOW_TRIGGER_CASES, ...build_eval_cases_js_1.WORKFLOW_TRANSITION_CASES]) {
        strict_1.default.ok(c.expect.outcome === 'workflow' && c.expect.trigger, c.id);
        const targets = customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(applied(base, c.base ?? [])));
        const type = id(`entity.${c.expect.trigger}`);
        strict_1.default.ok(targets.linkTargets?.some((t) => t.entityId === type && t.companyOwned), `${c.id} names ${type}`);
        for (const operation of c.expect.operations)
            strict_1.default.ok(JSON.stringify(targets).includes(id(`operation.${operation}`)), `${c.id} grants ${operation}`);
    }
});
(0, node_test_1.default)('eval case ids are unique across every set build-eval-run loads', () => {
    const ids = [
        ...build_eval_cases_js_1.BUILD_CASES,
        ...build_eval_cases_js_1.RECORD_TEMPLATE_CASES,
        ...build_eval_cases_js_1.WORKFLOW_TRIGGER_CASES,
        ...build_eval_cases_js_1.WORKFLOW_TRANSITION_CASES,
    ].map((c) => c.id);
    strict_1.default.deepEqual(ids.filter((value, index) => ids.indexOf(value) !== index), []);
});
(0, node_test_1.default)('a run never restarts its own workflow and a chain stops after depth three', () => {
    const person = { cause_workflow_id: null, cause_depth: null };
    strict_1.default.equal((0, workflow_consumer_js_1.recordStartSkip)(person, 'a'), null);
    strict_1.default.equal((0, workflow_consumer_js_1.recordStartSkip)({ cause_workflow_id: 'a', cause_depth: 0 }, 'a'), 'self-caused');
    strict_1.default.equal((0, workflow_consumer_js_1.recordStartSkip)({ cause_workflow_id: 'c', cause_depth: 2 }, 'd'), null, 'depth three still starts');
    strict_1.default.equal((0, workflow_consumer_js_1.recordStartSkip)({ cause_workflow_id: 'd', cause_depth: 3 }, 'e'), 'depth-exceeded');
});
// WORKFLOW-3 s1: the recordTransitioned member (ADR-0073 A1; orchestrator
// ruling Q3, 2026-11-28).
const inspection = id('entity.custom_inspection');
const state = (local) => id(`state.custom_inspection_${local}`);
const lifecycle = {
    kind: 'declareLifecycle',
    entity: inspection,
    initial: 'Scheduled',
    states: [
        { label: 'Scheduled' },
        { label: 'Passed' },
        { label: 'Failed' },
        { label: 'In progress' },
    ],
    transitions: [
        { label: 'Pass', from: 'Scheduled', to: 'Passed' },
        { label: 'Fail', from: 'Scheduled', to: 'Failed' },
        { label: 'Start', from: 'Scheduled', to: 'In progress' },
        { label: 'Abandon', from: 'In progress', to: 'Failed' },
    ],
};
const inspections = applied(clinic, [
    {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Inspection',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text' }],
            },
            lifecycle,
        ],
    },
]);
const failed = {
    kind: 'recordTransitioned',
    triggerVersion: 'v1',
    recordTypeId: inspection,
    toStateId: state('failed'),
    fromStateId: state('scheduled'),
};
const compileOn = (source, trigger) => customization.compileInSandbox({
    acknowledgement,
    base: source,
    chain: [patch(save(trigger))],
    tip: customization.serializeRelease(tip),
});
(0, node_test_1.default)('recordTransitioned is a strict member with its own event fields and declaration', () => {
    const general = schemas_js_1.WorkflowDefinitionSchema.parse(save(failed).workflow);
    strict_1.default.equal((0, schemas_js_1.workflowTriggerMember)(general.trigger), 'recordTransitioned');
    strict_1.default.deepEqual((0, workflow_consumer_js_1.workflowTriggerSource)(general.trigger), {
        eventType: 'northstar.runtime:event.record-transitioned',
        recordType: inspection,
        toState: state('failed'),
        fromState: state('scheduled'),
        factId: null,
        fieldId: null,
        schedule: null,
    });
    strict_1.default.equal((0, workflow_trigger_events_js_1.workflowEventDeclaration)(general.trigger), "type TriggerEvent = Readonly<{ type: 'recordTransitioned'; eventId: string; recordTypeId: 'northstar.app:entity.custom_inspection'; recordId: string; fromStateId: 'northstar.app:state.custom_inspection_scheduled'; toStateId: 'northstar.app:state.custom_inspection_failed'; legalEntityId: string }>;");
    const anyFrom = {
        kind: 'recordTransitioned',
        triggerVersion: 'v1',
        recordTypeId: inspection,
        toStateId: state('failed'),
    };
    strict_1.default.match((0, workflow_trigger_events_js_1.workflowEventDeclaration)(schemas_js_1.WorkflowDefinitionSchema.parse(save(anyFrom).workflow).trigger), /fromStateId: string; toStateId: 'northstar\.app:state\.custom_inspection_failed'/u);
    for (const trigger of [
        { ...failed, label: 'Failed' },
        { ...failed, triggerVersion: 'v2' },
        {
            kind: 'recordTransitioned',
            triggerVersion: 'v1',
            recordTypeId: inspection,
        },
    ])
        strict_1.default.throws(() => schemas_js_1.WorkflowDefinitionSchema.parse(save(trigger).workflow));
    const event = {
        type: 'recordTransitioned',
        recordTypeId: inspection,
        fromStateId: state('scheduled'),
        toStateId: state('failed'),
    };
    const parsed = schemas_js_1.WorkflowDefinitionSchema.parse(save(failed).workflow).trigger;
    const parsedAny = schemas_js_1.WorkflowDefinitionSchema.parse(save(anyFrom).workflow).trigger;
    strict_1.default.ok((0, workflow_trigger_events_js_1.fixtureEventMatchesTrigger)(event, parsed));
    strict_1.default.ok(!(0, workflow_trigger_events_js_1.fixtureEventMatchesTrigger)({ ...event, toStateId: state('passed') }, parsed), 'a fixture into another state does not replay this trigger');
    strict_1.default.ok(!(0, workflow_trigger_events_js_1.fixtureEventMatchesTrigger)({ ...event, fromStateId: state('in_progress') }, parsed), 'a fixture from another state does not replay a from-pinned trigger');
    strict_1.default.ok((0, workflow_trigger_events_js_1.fixtureEventMatchesTrigger)({ ...event, fromStateId: state('in_progress') }, parsedAny));
});
(0, node_test_1.default)('each member raises the reader floor to its own rung', () => {
    const parse = (trigger) => schemas_js_1.WorkflowDefinitionSchema.parse(save(trigger).workflow).trigger;
    strict_1.default.deepEqual(Object.keys(workflow_trigger_events_js_1.WORKFLOW_TRIGGER_READER).sort(), [
        'conditionOnRecord',
        'engineFactChanged',
        'recordCreated',
        'recordTransitioned',
        'scheduledOnField',
    ]);
    strict_1.default.equal((0, workflow_trigger_events_js_1.workflowTriggerReaderFloor)(['goodsReceiptPosted']), 0);
    strict_1.default.equal((0, workflow_trigger_events_js_1.workflowTriggerReaderFloor)([parse(recordCreated)]), workflows_js_1.RECORD_CREATED_TRIGGER_READER);
    strict_1.default.equal((0, workflow_trigger_events_js_1.workflowTriggerReaderFloor)([
        'goodsReceiptPosted',
        parse(recordCreated),
        parse(failed),
    ]), workflows_js_1.RECORD_TRANSITIONED_TRIGGER_READER, 'a recordTransitioned release needs the recordTransitioned reader');
    strict_1.default.ok(workflows_js_1.RECORD_TRANSITIONED_TRIGGER_READER > workflows_js_1.RECORD_CREATED_TRIGGER_READER);
});
(0, node_test_1.default)('a recordTransitioned workflow compiles at its own rung on a machine only generic operations move', async () => {
    const compiled = await compileOn(inspections, failed);
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled));
    const release = customization.parseSerializedRelease(compiled.steps.at(-1).release);
    const surface = release.compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest);
    strict_1.default.equal(surface.requiredRuntimeCapability.minimumVersion, workflows_js_1.RECORD_TRANSITIONED_TRIGGER_READER, 'the compiled floor is the recordTransitioned rung');
});
(0, node_test_1.default)('recordTransitioned admission refuses by name what no generic writer alone moves', async () => {
    const refusedOn = async (source, trigger, subject) => {
        const refused = await compileOn(source, trigger);
        strict_1.default.notEqual(refused.status, 'compiled', subject);
        strict_1.default.match(JSON.stringify(refused), new RegExp(subject.replaceAll('.', '\\.'), 'u'), `the refusal names ${subject}`);
    };
    // Capability executors move the purchase order: refused by its machine.
    await refusedOn(inspections, {
        kind: 'recordTransitioned',
        triggerVersion: 'v1',
        recordTypeId: id('entity.purchase_order'),
        toStateId: id('state.purchase_order_closed'),
    }, id('machine.purchase_order_lifecycle'));
    // No admitted transition enters the initial state.
    await refusedOn(inspections, {
        kind: 'recordTransitioned',
        triggerVersion: 'v1',
        recordTypeId: inspection,
        toStateId: state('scheduled'),
    }, state('scheduled'));
    // No admitted transition goes from Passed to Failed.
    await refusedOn(inspections, { ...failed, fromStateId: state('passed') }, state('passed'));
    // A stored, company-owned, created type that declares no machine.
    await refusedOn(inspections, { ...failed, recordTypeId: appointment }, appointment);
});
(0, node_test_1.default)('only machines every transition of which a generic operation performs offer states', () => {
    const targets = (0, workflows_js_2.workflowTransitionTargets)((0, index_js_1.normalizeApplicationPackage)(inspections));
    const offered = targets.get(inspection);
    strict_1.default.ok(offered, 'the tenant lifecycle is admissible');
    strict_1.default.deepEqual([...offered.states.keys()].sort(), [state('failed'), state('in_progress'), state('passed')].sort());
    strict_1.default.deepEqual(offered.states.get(state('failed'))?.fromStateIds, [
        state('scheduled'),
        state('in_progress'),
    ]);
    strict_1.default.equal(targets.has(id('entity.purchase_order')), false, 'a machine another writer moves offers no state');
    strict_1.default.equal(targets.has(id('entity.sales_order')), false, 'a machine another writer moves offers no state');
    const lines = (0, workflow_trigger_events_js_1.workflowTriggerDrafterLines)([inspection], [
        {
            recordTypeId: inspection,
            states: [...offered.states].map(([stateId, s]) => ({
                stateId,
                label: s.label,
                fromStateIds: s.fromStateIds,
            })),
        },
    ]).join('\n');
    strict_1.default.match(lines, /custom_inspection_failed \("Failed"; from /u);
    strict_1.default.doesNotMatch(lines, /custom_inspection_scheduled \(/u);
});
(0, node_test_1.default)('an occurrence starts only the definitions its kind and states match', () => {
    const transitioned = 'northstar.runtime:event.record-transitioned';
    const created = 'northstar.runtime:event.record-created';
    const definition = {
        event_type: transitioned,
        record_type: inspection,
        to_state: state('failed'),
        from_state: state('scheduled'),
        fact_id: null,
    };
    const occurrence = {
        record_type: inspection,
        kind: 'transitioned',
        from_state: state('scheduled'),
        to_state: state('failed'),
    };
    strict_1.default.ok((0, workflow_consumer_js_1.occurrenceMatchesDefinition)(occurrence, definition));
    strict_1.default.ok(!(0, workflow_consumer_js_1.occurrenceMatchesDefinition)({ ...occurrence, from_state: state('in_progress') }, definition), 'a move from another state does not match a from-pinned definition');
    strict_1.default.ok((0, workflow_consumer_js_1.occurrenceMatchesDefinition)({ ...occurrence, from_state: state('in_progress') }, { ...definition, from_state: null }));
    strict_1.default.ok(!(0, workflow_consumer_js_1.occurrenceMatchesDefinition)({ ...occurrence, to_state: state('passed') }, definition), 'a move into another state does not match');
    strict_1.default.ok(!(0, workflow_consumer_js_1.occurrenceMatchesDefinition)({
        record_type: inspection,
        kind: 'created',
        from_state: null,
        to_state: null,
    }, definition), 'a creation does not start a transition workflow');
    strict_1.default.ok((0, workflow_consumer_js_1.occurrenceMatchesDefinition)({
        record_type: inspection,
        kind: 'created',
        from_state: null,
        to_state: null,
    }, {
        event_type: created,
        record_type: inspection,
        to_state: null,
        from_state: null,
        fact_id: null,
    }));
    strict_1.default.ok(!(0, workflow_consumer_js_1.occurrenceMatchesDefinition)(occurrence, {
        event_type: created,
        record_type: inspection,
        to_state: null,
        from_state: null,
        fact_id: null,
    }), 'a transition does not start a creation workflow');
});
(0, node_test_1.default)('recordTransitioned replays clean over a state label rename, and a retired record type is no conflict: it rests', () => {
    const renamed = structuredClone(inspections);
    const machine = renamed.stateMachines.find((m) => m.entity.targetId === inspection);
    machine.states.find((s) => s.stateId === state('failed')).label =
        'Did not pass';
    const origin = [
        { parent: inspections, differentBase: true, patchId: 'saved' },
    ];
    const clean = (0, upgrade_replay_js_1.replayCustomizationPatches)(renamed, [patch(save(failed))], origin);
    strict_1.default.notEqual(clean.status, 'replayConflict', JSON.stringify(clean));
    const retired = structuredClone(inspections);
    retired.entities.find((e) => e.entityId === inspection).lifecycle = 'retired';
    const without = (0, upgrade_replay_js_1.replayCustomizationPatches)(retired, [patch(save(failed))], origin);
    giveWay(without);
});
(0, node_test_1.default)('each recordTransitioned eval case names a state an admitted transition enters', () => {
    for (const c of build_eval_cases_js_1.WORKFLOW_TRANSITION_CASES) {
        strict_1.default.ok(c.expect.outcome === 'workflow' && c.expect.trigger && c.expect.toState, c.id);
        const offered = (0, workflows_js_2.workflowTransitionTargets)((0, index_js_1.normalizeApplicationPackage)(applied(base, c.base ?? []))).get(id(`entity.${c.expect.trigger}`));
        const target = offered?.states.get(id(`state.${c.expect.toState}`));
        strict_1.default.ok(target, `${c.id} names an admitted target state`);
        if (c.expect.fromState)
            strict_1.default.ok(target.fromStateIds.includes(id(`state.${c.expect.fromState}`)), `${c.id} names an admitted from-state`);
    }
});
(0, node_test_1.default)('every reader-floor gate reads the per-member rung table (B6)', () => {
    for (const path of [
        'packages/compiler/src/workflows.ts',
        'packages/postgres-provider/src/release-verification-service.ts',
        'packages/postgres-provider/src/request-runtime-view-service.ts',
    ]) {
        const source = (0, node_fs_1.readFileSync)(path, 'utf8');
        strict_1.default.match(source, /workflowTriggerReaderFloor\(/u, `${path} gates each member at its own rung`);
        strict_1.default.doesNotMatch(source, /RECORD_CREATED_TRIGGER_READER/u, `${path} maps a member to one fixed rung`);
    }
});
// ---- WORKFLOW-3 s1b: engineFactChanged ----
const rental = id('entity.custom_rental');
const fact = booking_js_1.BOOKING_COMMITMENT_STATE_FACT;
const value = booking_js_1.BOOKING_COMMITMENT_VALUES;
const confirmed = {
    kind: 'engineFactChanged',
    triggerVersion: 'v1',
    factId: fact,
    recordTypeId: rental,
    toValueId: value.confirmed,
};
/** A revision whose one engine binding names `owner`, plus the storage and
 * operation catalogs the record-type rule reads. */
function engineRelease(owner, companyOwned = true) {
    const binding = {
        bindingVersion: 'booking.commitment/v1',
        declarationRevision: id('revision.bookable'),
        slotRevision: id('revision.slot'),
        slotId: id('slot.time'),
        resourceEntity: owner,
        ownerEntity: owner,
        ownerReadPermission: id('permission.read'),
        resourceReadPermission: id('permission.read'),
        operation: 'confirm',
        kind: 'unit',
        fulfilmentMode: 'tracked',
        maxBackdateDays: 1,
        holdSeconds: 900,
        unit: 'each',
        scale: 0,
    };
    return {
        revision: {
            operations: [
                {
                    operationId: id('operation.confirm'),
                    lifecycle: 'active',
                    booking: binding,
                    effect: { kind: 'registeredCapabilityEffect' },
                },
            ],
        },
        storage: {
            entities: [
                {
                    entityId: owner,
                    lifecycle: 'active',
                    storageClass: 'dedicatedTable',
                    ...(companyOwned ? { legalEntity: { nullable: false } } : {}),
                },
            ],
        },
        operations: {
            operations: [
                {
                    lifecycle: 'active',
                    effect: { kind: 'createRecordEffect', entity: { targetId: owner } },
                },
            ],
        },
    };
}
const admit = (trigger, release = engineRelease(rental)) => (0, workflows_js_2.assertWorkflowTriggers)([schemas_js_1.WorkflowDefinitionSchema.parse(save(trigger).workflow)], release.storage, release.operations, release.revision);
(0, node_test_1.default)('engineFactChanged is a strict member with its own event fields and declaration', () => {
    const general = schemas_js_1.WorkflowDefinitionSchema.parse(save(confirmed).workflow);
    strict_1.default.equal((0, schemas_js_1.workflowTriggerMember)(general.trigger), 'engineFactChanged');
    strict_1.default.deepEqual((0, workflow_consumer_js_1.workflowTriggerSource)(general.trigger), {
        eventType: 'northstar.runtime:event.engine-fact-changed',
        recordType: rental,
        toState: value.confirmed,
        fromState: null,
        factId: fact,
        fieldId: null,
        schedule: null,
    });
    strict_1.default.equal((0, workflow_trigger_events_js_1.workflowEventDeclaration)(general.trigger), "type TriggerEvent = Readonly<{ type: 'engineFactChanged'; eventId: string; factId: 'northstar.booking:fact.commitment-state'; recordTypeId: 'northstar.app:entity.custom_rental'; recordId: string; subjectId: string; fromValueId: string; toValueId: 'northstar.booking:value.confirmed'; legalEntityId: string }>;");
    for (const trigger of [
        { ...confirmed, label: 'Confirmed' },
        { ...confirmed, triggerVersion: 'v2' },
        { kind: 'engineFactChanged', triggerVersion: 'v1', recordTypeId: rental },
    ])
        strict_1.default.throws(() => schemas_js_1.WorkflowDefinitionSchema.parse(save(trigger).workflow));
    const event = {
        type: 'engineFactChanged',
        factId: fact,
        recordTypeId: rental,
        fromValueId: value.hold,
        toValueId: value.confirmed,
    };
    strict_1.default.ok((0, workflow_trigger_events_js_1.fixtureEventMatchesTrigger)(event, general.trigger));
    strict_1.default.ok(!(0, workflow_trigger_events_js_1.fixtureEventMatchesTrigger)({ ...event, toValueId: value.cancelled }, general.trigger));
});
(0, node_test_1.default)('engineFactChanged admits only declared, command-entered values on a company-owned owner type', () => {
    for (const toValueId of [value.confirmed, value.inUse, value.returned])
        strict_1.default.equal(admit({ ...confirmed, toValueId }), workflows_js_1.ENGINE_FACT_TRIGGER_READER);
    strict_1.default.equal(admit({ ...confirmed, toValueId: value.inUse, fromValueId: value.noShow }), workflows_js_1.ENGINE_FACT_TRIGGER_READER, 'a recovered handover (no-show to in use) is a command move');
    const refused = (trigger, subject, release) => strict_1.default.throws(() => admit(trigger, release), (error) => error.subject === subject, subject);
    // E3: a value any timer enters runs under an older release: refused by name.
    for (const toValueId of [value.cancelled, value.completed, value.noShow])
        refused({ ...confirmed, toValueId }, toValueId);
    refused({ ...confirmed, factId: id('fact.undeclared') }, id('fact.undeclared'));
    refused({ ...confirmed, toValueId: id('value.undeclared') }, id('value.undeclared'));
    refused({ ...confirmed, fromValueId: value.returned }, value.returned);
    refused({ ...confirmed, fromValueId: value.confirmed }, value.confirmed);
    // A shared owner (no company of its own) cannot be a trigger record.
    refused(confirmed, rental, engineRelease(rental, false));
    // A stored, company-owned, created type no engine binding names.
    refused({ ...confirmed, recordTypeId: id('entity.custom_other') }, fact, {
        ...engineRelease(id('entity.custom_other')),
        revision: { operations: [] },
    });
});
(0, node_test_1.default)('the drafter offers only the command-entered values an engine binding declares', () => {
    const targets = [
        ...(0, workflows_js_2.workflowEngineFactTargets)(engineRelease(rental).revision).values(),
    ];
    strict_1.default.equal(targets.length, 1);
    const offered = targets[0];
    strict_1.default.deepEqual([...offered.values.keys()].sort(), [value.confirmed, value.inUse, value.returned].sort(), 'the drafter offers exactly the command-entered values');
    const lines = (0, workflow_trigger_events_js_1.workflowTriggerDrafterLines)([rental], [], targets.map(({ factId, recordTypeId, values }) => ({
        factId,
        recordTypeId,
        values: [...values].map(([valueId, v]) => ({
            valueId,
            label: v.label,
            fromValueIds: v.fromValueIds,
        })),
    }))).join('\n');
    strict_1.default.match(lines, /northstar\.booking:value\.confirmed \("Confirmed"; from /u);
    strict_1.default.doesNotMatch(lines, /northstar\.booking:value\.cancelled \(/u);
    strict_1.default.match((0, workflow_trigger_events_js_1.workflowTriggerDrafterLines)([]).join('\n'), /No engine fact in this release can start a workflow yet\./u);
});
(0, node_test_1.default)('an engine fact starts only definitions of its own kind and fact (E4)', () => {
    const engineEvent = 'northstar.runtime:event.engine-fact-changed';
    const occurrence = {
        record_type: rental,
        kind: 'engineFact',
        from_state: value.hold,
        to_state: value.confirmed,
        fact_id: fact,
    };
    const definition = {
        event_type: engineEvent,
        record_type: rental,
        to_state: value.confirmed,
        from_state: null,
        fact_id: fact,
    };
    strict_1.default.ok((0, workflow_consumer_js_1.occurrenceMatchesDefinition)(occurrence, definition), 'a fact starts a definition of its own kind, fact and value');
    strict_1.default.ok(!(0, workflow_consumer_js_1.occurrenceMatchesDefinition)(occurrence, {
        ...definition,
        fact_id: id('fact.other'),
    }), 'another fact does not match');
    strict_1.default.ok(!(0, workflow_consumer_js_1.occurrenceMatchesDefinition)(occurrence, {
        ...definition,
        event_type: 'northstar.runtime:event.record-transitioned',
        fact_id: null,
    }), 'a fact does not start a recordTransitioned workflow on its owner type');
    strict_1.default.ok(!(0, workflow_consumer_js_1.occurrenceMatchesDefinition)({ ...occurrence, kind: 'transitioned', fact_id: null }, definition), 'a record move into an equal ID does not start a fact workflow');
    strict_1.default.ok(!(0, workflow_consumer_js_1.occurrenceMatchesDefinition)({
        record_type: rental,
        kind: 'created',
        from_state: null,
        to_state: null,
        fact_id: null,
    }, definition));
});
(0, node_test_1.default)("Booking's SQL emit maps exactly the seven stored states to the declared values", () => {
    const states = /CHECK \(state IN \(([^)]*)\)\)/u
        .exec((0, node_fs_1.readFileSync)('db/migrations/0059_booking_fulfilment.sql', 'utf8'))[1]
        .split(',')
        .map((s) => s.trim().replaceAll("'", ''))
        .sort();
    strict_1.default.deepEqual(states, Object.keys(value).sort());
    const emit = (0, last_function_text_js_1.lastFunctionText)('north_star_internal.booking_emit_state_fact');
    const mapping = /'northstar\.booking:value\.' \|\| CASE state ([^]*?) END/u.exec((0, last_function_text_js_1.lastFunctionText)('north_star_internal.booking_state_value'))[1];
    const mapped = (state) => {
        const hit = new RegExp(`WHEN '${state}' THEN '([a-z-]+)'`, 'u').exec(mapping);
        return `northstar.booking:value.${hit ? hit[1] : state}`;
    };
    for (const state of states)
        strict_1.default.equal(mapped(state), value[state], `${state} maps to its declared value`);
    strict_1.default.match(emit, new RegExp(`'${fact}'`, 'u'));
});
(0, node_test_1.default)('an issue-with-application declares the one move it performs on its source, draft -> settled', () => {
    // ACCT-DOC-CORE (review 7): the executor records one net move per record
    // (netMoves), so the combined operation declares exactly that move.
    const { authored, bindings } = (0, open_item_fixture_js_1.openItemAuthored)({
        posting: true,
        issueWithApplication: true,
    });
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled.status === 'failed' && compiled.diagnostics));
    const state = (local, suffix) => `${open_item_fixture_js_1.NS}:state.custom_${local}_${suffix}`;
    const declared = (0, engine_transition_moves_js_1.engineTransitionMoves)((0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog))
        .filter((move) => move.operationId === open_item_fixture_js_1.ISSUE_APPLY_RECEIPT)
        .map((move) => [move.recordTypeId, move.from, move.to]);
    strict_1.default.deepEqual(declared, [
        [open_item_fixture_js_1.RECEIPT, state('receipt', 'draft'), state('receipt', 'settled')],
        [open_item_fixture_js_1.NOTE, state('fee_note', 'open'), state('fee_note', 'partially_settled')],
        [open_item_fixture_js_1.NOTE, state('fee_note', 'open'), state('fee_note', 'settled')],
        [
            open_item_fixture_js_1.NOTE,
            state('fee_note', 'partially_settled'),
            state('fee_note', 'settled'),
        ],
    ], 'the combined operation declares a move it does not perform');
});
(0, node_test_1.default)('an open-item machine admits all ten bound moves, and offers every source for the chosen state', () => {
    const { authored, bindings } = (0, open_item_fixture_js_1.openItemAuthored)();
    delete authored.staffRoles;
    const state = (suffix) => `${open_item_fixture_js_1.NS}:state.custom_fee_note_${suffix}`;
    const workflow = {
        schemaVersion: 'v6',
        workflowId: 'fee-note-follow-up',
        trigger: {
            kind: 'recordTransitioned',
            triggerVersion: 'v1',
            recordTypeId: open_item_fixture_js_1.NOTE,
            toStateId: state('open'),
        },
        bodyDigest: 'a'.repeat(64),
        grants: { queries: [], operations: [] },
    };
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)((0, without_line_numbers_js_1.withoutNumberInputs)({ ...authored, workflows: [workflow] }), bindings);
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled.status === 'failed' && compiled.diagnostics));
    strict_1.default.equal(compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest)?.requiredRuntimeCapability.minimumVersion, workflows_js_1.ENGINE_TRANSITION_TRIGGER_READER);
    const revision = (0, index_js_1.normalizeApplicationPackage)(authored);
    const operations = (0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog);
    const workflowPayload = (0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.workflow);
    const queries = (0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog);
    strict_1.default.equal((0, request_runtime_view_service_js_1.workflowServingBindingsMatch)(workflowPayload, workflows_js_1.ENGINE_TRANSITION_TRIGGER_READER, operations, queries), true);
    strict_1.default.equal((0, request_runtime_view_service_js_1.workflowServingBindingsMatch)(workflowPayload, workflows_js_1.RECORD_TRANSITIONED_TRIGGER_READER, operations, queries), false, 'serving accepted an engine subscription at the generic transition floor');
    strict_1.default.doesNotThrow(() => (0, release_verification_service_js_1.releaseVerificationBinding)(compiled));
    const manifest = compiled.bundle.releaseManifest;
    strict_1.default.throws(() => (0, release_verification_service_js_1.releaseVerificationBinding)({
        ...compiled,
        bundle: {
            ...compiled.bundle,
            releaseManifest: {
                ...manifest,
                projections: manifest.projections.map((ref) => ref.familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest
                    ? {
                        ...ref,
                        requiredRuntimeCapability: {
                            ...ref.requiredRuntimeCapability,
                            minimumVersion: workflows_js_1.RECORD_TRANSITIONED_TRIGGER_READER,
                        },
                    }
                    : ref),
            },
        },
    }), { code: 'WORKFLOW_PROJECTION_MISMATCH' }, 'verification accepted an engine subscription at the generic transition floor');
    const moves = (0, engine_transition_moves_js_1.engineTransitionMoves)(operations);
    const offered = (0, workflows_js_2.workflowTransitionTargets)(revision, moves).get(open_item_fixture_js_1.NOTE);
    const expected = {
        open: ['draft', 'partially_settled', 'settled'],
        settled: ['draft', 'open', 'partially_settled'],
        // ACCT-DOC-CORE: a zero-total item voids from settled.
        void: ['open', 'settled'],
        partially_settled: ['open', 'settled'],
    };
    strict_1.default.deepEqual([...offered.states.keys()].sort(), Object.keys(expected).map(state).sort());
    for (const [to, from] of Object.entries(expected))
        strict_1.default.deepEqual([...offered.states.get(state(to)).fromStateIds].sort(), from.map(state).sort(), to);
    strict_1.default.equal((0, workflows_js_2.workflowTransitionTargets)(revision, moves.filter((m) => m.to !== state('void'))).has(open_item_fixture_js_1.NOTE), false, 'an uncovered machine edge refuses the entire machine');
    strict_1.default.equal((0, workflows_js_2.workflowTransitionTargets)(revision, [
        ...moves,
        { ...moves.find((m) => m.to === state('open')), via: 'timer' },
    ])
        .get(open_item_fixture_js_1.NOTE)
        ?.states.has(state('open')), false, 'a timer entering a destination excludes every source');
    const lines = (0, workflow_trigger_events_js_1.workflowTriggerDrafterLines)([open_item_fixture_js_1.NOTE], [
        {
            recordTypeId: open_item_fixture_js_1.NOTE,
            engineMoved: offered.engineMoved,
            states: [...offered.states].map(([stateId, s]) => ({ stateId, ...s })),
        },
    ]);
    strict_1.default.match(lines.join(' '), /pin fromStateId by default/u);
});
// ---- X4-DATE-TRIGGERS: scheduledOnField ----
const job = id('entity.custom_job');
const jobDate = id('field.custom_job_scheduled_date');
const jobName = id('field.custom_job_name');
const jobs = applied(base, [
    {
        kind: 'addRecordType',
        label: 'Job',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text' },
            { label: 'Scheduled date', type: 'date' },
        ],
    },
]);
const threeDaysBefore = {
    kind: 'scheduledOnField',
    triggerVersion: 'v1',
    recordTypeId: job,
    fieldId: jobDate,
    fieldContract: { logicalType: 'date', zoneSource: 'companyBusinessCalendar' },
    offset: { direction: 'before', amount: 3, unit: 'civilDays' },
};
(0, node_test_1.default)('scheduledOnField is a strict member with its own event fields, declaration and source', () => {
    const general = schemas_js_1.WorkflowDefinitionSchema.parse(save(threeDaysBefore).workflow);
    strict_1.default.equal((0, schemas_js_1.workflowTriggerMember)(general.trigger), 'scheduledOnField');
    strict_1.default.deepEqual((0, workflow_consumer_js_1.workflowTriggerSource)(general.trigger), {
        eventType: workflows_js_1.SCHEDULED_FIELD_EVENT_TYPE,
        recordType: job,
        toState: null,
        fromState: null,
        factId: null,
        fieldId: jobDate,
        schedule: {
            fieldContract: threeDaysBefore.fieldContract,
            offset: threeDaysBefore.offset,
        },
    });
    strict_1.default.equal((0, workflow_trigger_events_js_1.workflowEventDeclaration)(general.trigger), "type TriggerEvent = Readonly<{ type: 'scheduledOnField'; eventId: string; recordTypeId: 'northstar.app:entity.custom_job'; recordId: string; fieldId: 'northstar.app:field.custom_job_scheduled_date'; anchor: string; dueAt: string; legalEntityId: string }>;");
    const event = {
        type: 'scheduledOnField',
        eventId: '6f1c1f64-3c9b-4b39-9b8a-5f2a8f6f0c11',
        recordTypeId: job,
        recordId: '6f1c1f64-3c9b-4b39-9b8a-5f2a8f6f0c12',
        fieldId: jobDate,
        anchor: '2027-03-10',
        dueAt: '2027-03-07T14:00:00.000Z',
        legalEntityId: '6f1c1f64-3c9b-4b39-9b8a-5f2a8f6f0c13',
    };
    strict_1.default.ok(workflow_trigger_events_js_1.WorkflowFixtureEventSchema.safeParse(event).success);
    strict_1.default.ok((0, workflow_trigger_events_js_1.fixtureEventMatchesTrigger)(event, general.trigger));
    strict_1.default.ok(!(0, workflow_trigger_events_js_1.fixtureEventMatchesTrigger)({ ...event, fieldId: jobName }, general.trigger), 'a fixture on another field belongs to another trigger');
    // Strict, add-only, and one spelling per offset.
    for (const trigger of [
        { ...threeDaysBefore, label: 'x' },
        { ...threeDaysBefore, triggerVersion: 'v2' },
        { ...threeDaysBefore, offset: { ...threeDaysBefore.offset, amount: 0 } },
        {
            ...threeDaysBefore,
            offset: { direction: 'at', amount: 1, unit: 'civilDays' },
        },
        {
            ...threeDaysBefore,
            offset: { direction: 'before', amount: 367, unit: 'civilDays' },
        },
        {
            ...threeDaysBefore,
            offset: { direction: 'before', amount: 3, unit: 'workingDays' },
        },
        {
            ...threeDaysBefore,
            offset: { direction: 'before', amount: 3, unit: 'hours' },
        },
        {
            ...threeDaysBefore,
            fieldContract: { logicalType: 'date', zoneSource: 'perRecordIana' },
        },
    ])
        strict_1.default.equal(schemas_js_1.WorkflowDefinitionSchema.safeParse(save(trigger).workflow).success, false, JSON.stringify(trigger));
    strict_1.default.ok(schemas_js_1.WorkflowDefinitionSchema.safeParse(save({
        ...threeDaysBefore,
        fieldContract: {
            logicalType: 'dateTime',
            zoneSource: 'companyBusinessCalendar',
        },
        offset: { direction: 'after', amount: 8784, unit: 'hours' },
    }).workflow).success, 'a date-time moves by up to 8,784 hours');
    strict_1.default.equal((0, workflow_trigger_events_js_1.workflowTriggerReaderFloor)([parseSaved(threeDaysBefore)]), workflows_js_1.SCHEDULED_FIELD_TRIGGER_READER);
    strict_1.default.ok(workflows_js_1.SCHEDULED_FIELD_TRIGGER_READER > workflows_js_1.ENGINE_FACT_TRIGGER_READER);
});
const parseSaved = (trigger) => schemas_js_1.WorkflowDefinitionSchema.parse(save(trigger).workflow).trigger;
(0, node_test_1.default)('a scheduledOnField workflow compiles at its own rung on a stored date field', async () => {
    const compiled = await compileOn(jobs, threeDaysBefore);
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled));
    const release = customization.parseSerializedRelease(compiled.steps.at(-1).release);
    const surface = release.compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest);
    strict_1.default.equal(surface.requiredRuntimeCapability.minimumVersion, workflows_js_1.SCHEDULED_FIELD_TRIGGER_READER);
});
(0, node_test_1.default)('scheduledOnField admission refuses by name a field that is not a stored date of the type, or a changed contract', async () => {
    const refusedOn = async (trigger, pattern) => {
        const refused = await compileOn(jobs, trigger);
        strict_1.default.notEqual(refused.status, 'compiled', JSON.stringify(trigger));
        strict_1.default.match(JSON.stringify(refused), pattern);
    };
    await refusedOn({ ...threeDaysBefore, fieldId: jobName }, /Workflow trigger field is not a date or UTC date-time field of this record type/u);
    await refusedOn({ ...threeDaysBefore, fieldId: id('field.custom_job_missing') }, /custom_job_missing/u);
    // The author pinned a date-time; the field is a date (INCOMPATIBLE_TYPE).
    await refusedOn({
        ...threeDaysBefore,
        fieldContract: {
            logicalType: 'dateTime',
            zoneSource: 'companyBusinessCalendar',
        },
    }, /INCOMPATIBLE_TYPE/u);
    // A field of another type.
    await refusedOn({ ...threeDaysBefore, recordTypeId: appointment }, /custom_appointment/u);
});
(0, node_test_1.default)('the drafter lists each date field with the contract to pin, labels as quoted data', () => {
    const targets = (0, workflow_schedule_js_1.workflowScheduleFieldTargets)((0, index_js_1.normalizeApplicationPackage)(jobs));
    const offered = targets.find(({ recordTypeId }) => recordTypeId === job);
    strict_1.default.deepEqual(offered?.fields, [
        {
            fieldId: jobDate,
            label: 'Scheduled date',
            fieldContract: {
                logicalType: 'date',
                zoneSource: 'companyBusinessCalendar',
            },
        },
    ]);
    const lines = (0, workflow_trigger_events_js_1.workflowTriggerDrafterLines)([job], [], [], targets).join('\n');
    strict_1.default.match(lines, /kind:"scheduledOnField"/u);
    strict_1.default.match(lines, /northstar\.app:field\.custom_job_scheduled_date \("Scheduled date"; fieldContract \{logicalType:"date", zoneSource:"companyBusinessCalendar"\}\)/u);
    strict_1.default.match(lines, /reminder rule/u, 'a notify-only request is redirected');
    strict_1.default.match((0, workflow_trigger_events_js_1.workflowTriggerDrafterLines)([job]).join('\n'), /No record type in this release has a date field/u);
});
(0, node_test_1.default)('each scheduledOnField eval case names a date field its base offers', () => {
    const ids = [
        ...build_eval_cases_js_1.BUILD_CASES,
        ...build_eval_cases_js_1.RECORD_TEMPLATE_CASES,
        ...build_eval_cases_js_1.WORKFLOW_TRIGGER_CASES,
        ...build_eval_cases_js_1.WORKFLOW_TRANSITION_CASES,
        ...build_eval_cases_js_1.WORKFLOW_SCHEDULE_CASES,
        ...build_eval_cases_js_1.WORKFLOW_CONDITION_CASES,
    ].map((c) => c.id);
    strict_1.default.deepEqual(ids.filter((value, index) => ids.indexOf(value) !== index), []);
    for (const c of build_eval_cases_js_1.WORKFLOW_SCHEDULE_CASES) {
        const revision = (0, index_js_1.normalizeApplicationPackage)(applied(base, c.base ?? []));
        if (c.expect.outcome !== 'workflow')
            continue;
        strict_1.default.ok(c.expect.trigger && c.expect.field && c.expect.offset, c.id);
        const targets = customization.customizationTargets(revision);
        const type = id(`entity.${c.expect.trigger}`);
        strict_1.default.ok(targets.linkTargets?.some((t) => t.entityId === type && t.companyOwned), `${c.id} names ${type}`);
        strict_1.default.ok((0, workflow_schedule_js_1.scheduleFieldContract)(revision, type, id(`field.${c.expect.field}`)), `${c.id} names a date field of ${type}`);
        for (const operation of c.expect.operations)
            strict_1.default.ok(JSON.stringify(targets).includes(id(`operation.${operation}`)), `${c.id} grants ${operation}`);
    }
});
const dateContract = {
    logicalType: 'date',
    zoneSource: 'companyBusinessCalendar',
};
const instantContract = {
    logicalType: 'dateTime',
    zoneSource: 'companyBusinessCalendar',
};
(0, node_test_1.default)('a date anchor moves by civil days and fires at the business-day boundary in the company zone (ADR-0083 A1)', () => {
    const at = (anchor, offset, boundary, contract = dateContract) => (0, workflow_schedule_js_1.resolveScheduleInstant)({
        anchor,
        fieldContract: contract,
        offset,
        zone: 'America/New_York',
        dayBoundary: boundary,
    });
    strict_1.default.deepEqual(at('2027-03-10', threeDaysBefore.offset, '06:00:00'), {
        status: 'resolved',
        anchorAt: '2027-03-10T11:00:00.000Z',
        dueAt: '2027-03-07T11:00:00.000Z',
    });
    // 2027-03-14 02:30 does not occur in New York: the first valid instant
    // after it is the 03:00 EDT transition (07:00Z).
    strict_1.default.equal(at('2027-03-14', { direction: 'at', amount: 0, unit: 'civilDays' }, '02:30:00').dueAt, '2027-03-14T07:00:00.000Z');
    // 2027-11-07 01:30 happens twice: the earlier (EDT) instant.
    strict_1.default.equal(at('2027-11-07', { direction: 'at', amount: 0, unit: 'civilDays' }, '01:30:00').dueAt, '2027-11-07T05:30:00.000Z');
    // A date-time keeps its wall time across a DST change for civil days, and
    // moves by elapsed time for hours.
    strict_1.default.equal(at('2027-03-13T14:00:00.000Z', { direction: 'after', amount: 1, unit: 'civilDays' }, '00:00:00', instantContract).dueAt, '2027-03-14T13:00:00.000Z');
    strict_1.default.equal(at('2027-03-13T14:00:00.000Z', { direction: 'after', amount: 24, unit: 'hours' }, '00:00:00', instantContract).dueAt, '2027-03-14T14:00:00.000Z');
    strict_1.default.deepEqual((0, workflow_schedule_js_1.resolveScheduleInstant)({
        anchor: '2027-03-10',
        fieldContract: dateContract,
        offset: threeDaysBefore.offset,
        zone: null,
        dayBoundary: null,
    }), { status: 'refused', reason: 'calendar.undeclared' }, 'a missing calendar never refuses the write; the registration is unarmed');
    strict_1.default.equal((0, workflow_schedule_js_1.localWallInstant)(Date.UTC(2027, 0, 1), 'Etc/UTC'), Date.UTC(2027, 0, 1));
});
(0, node_test_1.default)('dates already past start nothing, an anchor still ahead fires at once, archive and clearing close', () => {
    const derive = (anchor, enteredAt, archived = false, backfill = false) => {
        const derived = (0, workflow_schedule_js_1.deriveScheduleRegistration)({
            anchor,
            archived,
            fieldContract: dateContract,
            offset: threeDaysBefore.offset,
            zone: 'Etc/UTC',
            dayBoundary: '00:00:00',
            enteredAt: enteredAt === null ? null : new Date(enteredAt),
            activatedAt: new Date('2027-03-01T00:00:00.000Z'),
            backfill,
        });
        return 'reason' in derived
            ? `${derived.status}/${derived.reason}`
            : derived.status;
    };
    // Entered before activation, due before it: activation never fires a burst.
    strict_1.default.equal(derive('2027-03-02', '2027-02-01T00:00:00Z'), 'past/pre-activation', 'activation never fires a burst for a date already past');
    // Entered before activation but due after it: armed.
    strict_1.default.equal(derive('2027-03-20', '2027-02-01T00:00:00Z'), 'armed');
    // Entered after activation, both instant and anchor already past.
    strict_1.default.equal(derive('2027-03-05', '2027-03-10T00:00:00Z'), 'past/already-past');
    // Entered after activation, instant past, anchor ahead: fires once at once.
    strict_1.default.equal(derive('2027-03-12', '2027-03-10T00:00:00Z'), 'armed');
    strict_1.default.equal(derive('2027-03-20', '2027-03-10T00:00:00Z', true), 'closed/archived');
    strict_1.default.equal(derive(null, '2027-03-10T00:00:00Z'), 'closed/no-value');
    // Fix round 3 (R1): with no identified write (an engine's), a date whose
    // instant has passed arms and fires late, never skipped for a lagging
    // worker; the activation backfill alone keeps the activation rule.
    strict_1.default.equal(derive('2027-03-05', null), 'armed', 'an unidentified write was judged already past');
    strict_1.default.equal(derive('2027-02-20', null), 'armed');
    strict_1.default.equal(derive('2027-02-20', null, false, true), 'past/pre-activation', 'activation never fires a burst for a date already past');
    strict_1.default.equal(derive('2027-03-20', null, false, true), 'armed');
});
(0, node_test_1.default)('a per-record-zone date-time moves by elapsed time only in v1', () => {
    strict_1.default.match((0, workflow_schedule_js_1.scheduleOffsetRefusal)(parseSaved({
        ...threeDaysBefore,
        fieldContract: { logicalType: 'dateTime', zoneSource: 'perRecordIana' },
    })) ?? '', /named gap/u);
    strict_1.default.equal((0, workflow_schedule_js_1.scheduleOffsetRefusal)(parseSaved({
        ...threeDaysBefore,
        fieldContract: { logicalType: 'dateTime', zoneSource: 'perRecordIana' },
        offset: { direction: 'before', amount: 2, unit: 'hours' },
    })), null);
    strict_1.default.notEqual((0, workflow_schedule_js_1.scheduleDigest)(parseSaved(threeDaysBefore)), (0, workflow_schedule_js_1.scheduleDigest)(parseSaved({
        ...threeDaysBefore,
        offset: { direction: 'before', amount: 2, unit: 'civilDays' },
    })), 'a changed offset re-derives every registration');
});
(0, node_test_1.default)('a stored value with no representable instant is invalid by name, never a thrown claim (X4 fix round F2)', () => {
    const derive = (anchor, offset, contract = dateContract, zone = 'Etc/UTC') => {
        const derived = (0, workflow_schedule_js_1.deriveScheduleRegistration)({
            anchor,
            archived: false,
            fieldContract: contract,
            offset,
            zone,
            dayBoundary: '00:00:00',
            enteredAt: new Date('2027-03-02T00:00:00.000Z'),
            activatedAt: new Date('2027-03-01T00:00:00.000Z'),
            backfill: false,
        });
        return 'reason' in derived
            ? `${derived.status}/${derived.reason}`
            : derived.status;
    };
    const before = { direction: 'before', amount: 3, unit: 'civilDays' };
    const after = { direction: 'after', amount: 3, unit: 'civilDays' };
    // An import's 0001-01-01 "empty" moved before lands in year 0000.
    strict_1.default.equal(derive('0001-01-01', before), 'invalid/anchor.out-of-range');
    strict_1.default.equal(derive('0001-01-01T00:00:00.000Z', before, instantContract), 'invalid/anchor.out-of-range');
    strict_1.default.equal(derive('0001-01-01T00:00:00.000Z', { direction: 'before', amount: 1, unit: 'minutes' }, instantContract), 'invalid/anchor.out-of-range');
    // 9999-12-31 "never" moved after lands in year 10000.
    strict_1.default.equal(derive('9999-12-31', after), 'invalid/anchor.out-of-range');
    strict_1.default.equal(derive('9999-12-31T23:00:00.000Z', after, instantContract), 'invalid/anchor.out-of-range');
    // Years below 100 are their own years, not 19xx (Date.UTC's mapping): an
    // in-range early date resolves exactly, and is already past.
    strict_1.default.deepEqual((0, workflow_schedule_js_1.resolveScheduleInstant)({
        anchor: '0050-06-10',
        fieldContract: dateContract,
        offset: before,
        zone: 'Etc/UTC',
        dayBoundary: '00:00:00',
    }), {
        status: 'resolved',
        anchorAt: '0050-06-10T00:00:00.000Z',
        dueAt: '0050-06-07T00:00:00.000Z',
    });
    strict_1.default.equal(derive('0001-01-10', before), 'past/already-past');
    // A zone the runtime cannot convert is the value's refusal, by name.
    strict_1.default.equal(derive('2027-03-10', before, dateContract, 'Not/AZone'), 'invalid/anchor.unconvertible');
    // The bounds themselves still resolve.
    strict_1.default.equal(derive('9999-12-28', after), 'armed');
    strict_1.default.equal(derive('0001-01-04', before), 'past/already-past');
});
(0, node_test_1.default)('a kept workflow whose start is gone rests: it stops no upgrade and no other change, and is refused only when it is drafted', async () => {
    const kept = patch(save(failed));
    // The type and the stage it starts from are not in this version of ours.
    const without = {
        acknowledgement,
        base: clinic,
        tip: customization.serializeRelease(tip),
    };
    const drafted = await customization.compileInSandbox({
        ...without,
        chain: [kept],
    });
    strict_1.default.notEqual(drafted.status, 'compiled', 'drafting it is refused');
    const upgraded = await customization.compileInSandbox({
        ...without,
        chain: [kept],
        // Saved over a version of ours that had both.
        origins: [{ patchId: '1', differentBase: true, parent: inspections }],
        upgradeBaseRoot: tip.compiled.releaseRoot,
    });
    strict_1.default.ok(upgraded.status === 'compiled', JSON.stringify(upgraded));
    const first = upgraded.steps.at(-1);
    const flows = (step) => customization.restingWorkflows(customization.parseSerializedRelease(step.release).compiled);
    strict_1.default.deepEqual(flows(first), ['appointment-follow-up']);
    strict_1.default.match(first.rendered.text, /The workflow “appointment-follow-up” rests from now on: nothing starts it\. What starts it, or an action or list it uses, is not there any more/u);
    const next = await customization.compileInSandbox({
        ...without,
        tip: first.release,
        startAt: 1,
        chain: [
            kept,
            patch({
                kind: 'addRecordType',
                label: 'Zibbet',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text' }],
            }),
        ],
    });
    strict_1.default.ok(next.status === 'compiled', JSON.stringify(next));
    strict_1.default.deepEqual(flows(next.steps.at(-1)), ['appointment-follow-up']);
    strict_1.default.doesNotMatch(next.steps.at(-1).rendered.text, /rests from now on/u);
});
