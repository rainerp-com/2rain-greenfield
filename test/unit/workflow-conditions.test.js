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
 * X4-CONDITION-TRIGGERS (ADR-0073 A1 conditionOnRecord): the member, its
 * admission (A8), the drafter's text and eval cases (rule 12). The replay is
 * in workflow-condition-replay.test.ts; the PostgreSQL proofs are in
 * test/postgres/workflow-condition.test.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const workflow_trigger_events_js_1 = require("../../packages/canonical-model/src/workflow-trigger-events.js");
const workflows_js_1 = require("../../packages/canonical-model/src/workflows.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const workflow_condition_js_1 = require("../../packages/canonical-model/src/workflow-condition.js");
const workflow_consumer_js_1 = require("../../packages/postgres-provider/src/workflow-consumer.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_3 = require("../../packages/compiler/src/index.js");
const build_eval_cases_js_1 = require("../agent/build-eval-cases.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const file = 'apps/web/release/app.authored.json';
const base = JSON.parse((0, node_fs_1.readFileSync)(file, 'utf8'));
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).application;
const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(file, 'northstar.app:package.application');
const id = (s) => 'northstar.app:' + s;
const patch = (input) => customization.CustomizationPatchSchema.parse(input);
function applied(source, changes) {
    const result = customization.applyCustomizationPatches(source, changes.map(patch));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
}
const machine = id('entity.custom_machine');
const reading = id('field.custom_machine_meter_reading');
const nextService = id('field.custom_machine_next_service_reading');
const serviceDate = id('field.custom_machine_service_date');
const notes = id('field.custom_machine_notes');
const machines = applied(base, [
    {
        kind: 'addRecordType',
        label: 'Machine',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Notes', type: 'text' },
            { label: 'Meter reading', type: 'number' },
            { label: 'Next service reading', type: 'number' },
            { label: 'Service date', type: 'date' },
        ],
    },
]);
const v6 = 'v6';
const field = (fieldId) => ({ kind: 'field', schemaVersion: v6, fieldId, select: 'value' });
const compare = (operator, left, right) => ({ kind: 'comparison', schemaVersion: v6, operator, left, right });
const meterDue = {
    kind: 'conditionOnRecord',
    triggerVersion: 'v1',
    recordTypeId: machine,
    condition: compare('greaterThanOrEqual', field(reading), field(nextService)),
    rearm: 'eachTimeTurnsTrue',
};
const save = (trigger) => ({
    kind: 'saveWorkflow',
    workflow: {
        schemaVersion: 'v6',
        workflowId: 'machine-service',
        trigger,
        bodyDigest: 'a'.repeat(64),
        grants: { queries: [], operations: [] },
    },
});
const parseSaved = (trigger) => schemas_js_1.WorkflowDefinitionSchema.parse(save(trigger).workflow).trigger;
const compileOn = (source, trigger) => customization.compileInSandbox({
    acknowledgement,
    base: source,
    chain: [patch(save(trigger))],
    tip: customization.serializeRelease(tip),
});
(0, node_test_1.default)('conditionOnRecord is a strict member with its own event fields, declaration, source and rung', () => {
    const trigger = parseSaved(meterDue);
    strict_1.default.equal((0, schemas_js_1.workflowTriggerMember)(trigger), 'conditionOnRecord');
    strict_1.default.deepEqual((0, workflow_consumer_js_1.workflowTriggerSource)(trigger), {
        eventType: workflows_js_1.CONDITION_TRUE_EVENT_TYPE,
        recordType: machine,
        toState: null,
        fromState: null,
        factId: null,
        fieldId: null,
        schedule: null,
        condition: {
            condition: meterDue.condition,
            rearm: 'eachTimeTurnsTrue',
            fieldIds: [reading, nextService].sort(),
        },
    });
    strict_1.default.equal((0, workflow_trigger_events_js_1.workflowEventDeclaration)(trigger), "type TriggerEvent = Readonly<{ type: 'conditionOnRecord'; eventId: string; recordTypeId: 'northstar.app:entity.custom_machine'; recordId: string; edgeGeneration: string; revision: string; legalEntityId: string }>;");
    const event = {
        type: 'conditionOnRecord',
        eventId: '6f1c1f64-3c9b-4b39-9b8a-5f2a8f6f0c11',
        recordTypeId: machine,
        recordId: '6f1c1f64-3c9b-4b39-9b8a-5f2a8f6f0c12',
        edgeGeneration: '1',
        revision: '13',
        legalEntityId: '6f1c1f64-3c9b-4b39-9b8a-5f2a8f6f0c13',
    };
    strict_1.default.ok(workflow_trigger_events_js_1.WorkflowFixtureEventSchema.safeParse(event).success);
    strict_1.default.ok((0, workflow_trigger_events_js_1.fixtureEventMatchesTrigger)(event, trigger));
    for (const bad of [
        { ...meterDue, label: 'x' },
        { ...meterDue, triggerVersion: 'v2' },
        { ...meterDue, rearm: 'always' },
        { ...meterDue, condition: { kind: 'comparison' } },
    ])
        strict_1.default.equal(schemas_js_1.WorkflowDefinitionSchema.safeParse(save(bad).workflow).success, false, JSON.stringify(bad));
    strict_1.default.equal(workflow_trigger_events_js_1.WORKFLOW_TRIGGER_READER.conditionOnRecord, workflows_js_1.CONDITION_TRIGGER_READER);
    strict_1.default.equal((0, workflow_trigger_events_js_1.workflowTriggerReaderFloor)([trigger]), workflows_js_1.CONDITION_TRIGGER_READER);
    strict_1.default.ok(workflows_js_1.CONDITION_TRIGGER_READER > workflows_js_1.SCHEDULED_FIELD_TRIGGER_READER);
    strict_1.default.equal(reader_rungs_js_1.SURFACE_READER_RUNGS.CONDITION_TRIGGER_READER, workflows_js_1.CONDITION_TRIGGER_READER);
});
(0, node_test_1.default)('a conditionOnRecord workflow compiles on own stored fields and declares its member', async () => {
    const compiled = await compileOn(machines, meterDue);
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled));
    const release = customization.parseSerializedRelease(compiled.steps.at(-1).release);
    const surface = release.compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_3.PROJECTION_FAMILY_IDS.surfaceManifest);
    // The feature is read from its declaration; the floor only has to admit it.
    strict_1.default.ok(surface.requiredRuntimeCapability.minimumVersion >=
        workflows_js_1.CONDITION_TRIGGER_READER);
});
(0, node_test_1.default)('A8: admission refuses "today", relation paths, unstored or mistyped operands by name', async () => {
    const refusedOn = async (condition, pattern) => {
        const refused = await compileOn(machines, { ...meterDue, condition });
        strict_1.default.notEqual(refused.status, 'compiled', JSON.stringify(condition));
        strict_1.default.match(JSON.stringify(refused), pattern);
    };
    await refusedOn(compare('lessThan', field(serviceDate), {
        kind: 'field',
        schemaVersion: v6,
        fieldId: 'northstar.runtime:field.business_date',
        select: 'value',
    }), /business date/u);
    await refusedOn(compare('greaterThan', field(reading), {
        kind: 'path',
        schemaVersion: v6,
        relationIds: [id('relation.custom_machine_site')],
        fieldId: id('field.custom_site_limit'),
    }), /relation|visible field/u);
    await refusedOn(compare('greaterThan', field(reading), field(serviceDate)), /same type/u);
    await refusedOn(compare('greaterThan', field(id('field.custom_machine_missing')), {
        kind: 'literal',
        schemaVersion: v6,
        scalar: { kind: 'integer', value: '5' },
    }), /supported field/u);
});
(0, node_test_1.default)('the drafter lists each type’s condition fields with their types, labels as quoted data', () => {
    const revision = (0, index_js_2.normalizeApplicationPackage)(machines);
    const offered = (0, workflow_condition_js_1.workflowConditionFieldTargets)(revision).find(({ recordTypeId }) => recordTypeId === machine);
    strict_1.default.deepEqual(offered?.fields.map(({ fieldId, type }) => [fieldId, type.kind]), [
        [id('field.custom_machine_name'), 'text'],
        [notes, 'text'],
        [reading, 'integer'],
        [nextService, 'integer'],
        [serviceDate, 'date'],
    ].filter(([fieldId]) => offered?.fields.some((candidate) => candidate.fieldId === fieldId)));
    strict_1.default.ok(offered?.fields.some(({ fieldId }) => fieldId === reading));
    const lines = (0, workflow_trigger_events_js_1.workflowTriggerDrafterLines)([machine], [], [], [], offered ? [offered] : []).join('\n');
    strict_1.default.match(lines, /kind:"conditionOnRecord"/u);
    strict_1.default.match(lines, /northstar\.app:field\.custom_machine_meter_reading \("Meter reading"; integer\)/u);
    strict_1.default.match(lines, /Today's date, linked records/u);
    strict_1.default.match((0, workflow_trigger_events_js_1.workflowTriggerDrafterLines)([machine]).join('\n'), /No record type in this release has a field a condition can read yet/u);
});
(0, node_test_1.default)('each conditionOnRecord eval case names fields its base offers', () => {
    for (const c of build_eval_cases_js_1.WORKFLOW_CONDITION_CASES) {
        if (c.expect.outcome !== 'workflow')
            continue;
        const revision = (0, index_js_2.normalizeApplicationPackage)(applied(base, c.base ?? []));
        const targets = customization.customizationTargets(revision);
        const type = id(`entity.${c.expect.trigger}`);
        strict_1.default.ok(targets.linkTargets?.some((t) => t.entityId === type && t.companyOwned), `${c.id} names ${type}`);
        const offered = (0, workflow_condition_js_1.workflowConditionFieldTargets)(revision).find(({ recordTypeId }) => recordTypeId === type);
        for (const local of c.expect.conditionFields ?? [])
            strict_1.default.ok(offered?.fields.some(({ fieldId }) => fieldId === id(`field.${local}`)), `${c.id} reads ${local}`);
        strict_1.default.ok(c.expect.rearm, c.id);
        for (const operation of c.expect.operations)
            strict_1.default.ok(JSON.stringify(targets).includes(id(`operation.${operation}`)), `${c.id} grants ${operation}`);
    }
});
(0, node_test_1.default)('a drafted condition workflow reaches the model with its fields and is repaired from a refusal (fake model)', async () => {
    const revision = (0, index_js_2.normalizeApplicationPackage)(machines);
    const targets = {
        ...customization.customizationTargets(revision),
        workflowSdk: 'declare const sdk: unknown;',
        workflowRecordTypeIds: [machine],
        workflowConditionFieldTargets: (0, workflow_condition_js_1.workflowConditionFieldTargets)(revision),
    };
    const today = {
        ...meterDue,
        condition: compare('lessThan', field(serviceDate), {
            kind: 'field',
            schemaVersion: v6,
            fieldId: 'northstar.runtime:field.business_date',
            select: 'value',
        }),
    };
    const draft = (trigger) => ({
        kind: 'saveWorkflow',
        workflow: {
            schemaVersion: 'v6',
            workflowId: 'machine-service',
            trigger,
            grants: { queries: [], operations: [] },
        },
        body: 'return;',
        fixtures: [
            {
                event: {
                    type: 'conditionOnRecord',
                    eventId: '6f1c1f64-3c9b-4b39-9b8a-5f2a8f6f0c11',
                    recordTypeId: machine,
                    recordId: '6f1c1f64-3c9b-4b39-9b8a-5f2a8f6f0c12',
                    edgeGeneration: '0',
                    revision: '2',
                    legalEntityId: '6f1c1f64-3c9b-4b39-9b8a-5f2a8f6f0c13',
                },
                effects: [],
            },
        ],
    });
    const answers = [draft(today), draft(meterDue)];
    const systems = [];
    let turn = 0;
    const model = {
        modelId: 'scripted',
        next(request) {
            if (request.tools.some((tool) => tool.name === 'choose_customization_kinds'))
                return Promise.resolve({
                    text: '',
                    toolCalls: [
                        {
                            id: 'choose',
                            name: 'choose_customization_kinds',
                            input: { kinds: ['saveWorkflow'] },
                        },
                    ],
                });
            systems.push(request.system);
            const input = answers[turn++];
            if (!input)
                throw new Error('scripted model exhausted');
            return Promise.resolve({
                text: '',
                toolCalls: [
                    { id: `call-${String(turn)}`, name: 'draft_customization', input },
                ],
            });
        },
    };
    const outcome = await (0, index_js_1.draftPatchFromRequest)(model, "Every time a machine's meter reading reaches its next service reading, start the service workflow.", targets, {
        check: (checked) => {
            const value = checked;
            const condition = JSON.stringify(value.patch?.workflow?.trigger?.condition ?? checked);
            return Promise.resolve(condition.includes('business_date')
                ? {
                    status: 'repair',
                    diagnostics: [
                        "A condition cannot compare with today's business date: its truth would change at midnight with no saved change (named gap).",
                    ],
                    value: null,
                }
                : { status: 'accepted', value: checked });
        },
    });
    strict_1.default.equal(outcome.status, 'checked', JSON.stringify(outcome));
    strict_1.default.equal(turn, 2, 'the refused "today" draft was repaired once');
    strict_1.default.ok(systems[0]?.includes('kind:"conditionOnRecord"'));
    strict_1.default.ok(systems[0]?.includes(`${reading} ("Meter reading"; integer)`), 'the model reads the listed condition fields');
});
