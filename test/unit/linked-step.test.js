"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * LINKED-STEP S1 (docs/design-notes/LINKED-STEP.md, Status AMENDED 2): the
 * Customize member, the compiler's admission rules with their sentences, the
 * preview the approver reads, the compiled catalog effect, and the pure parts
 * of the step (outcome from the booking state, derived keys, the one command,
 * the page's lines). The writer, the grant chokepoint and the engine are
 * pinned in test/postgres/linked-step.test.ts.
 */
const rows_js_1 = require("../../apps/web/src/engine-answers/rows.js");
const pressed_facts_source_js_1 = require("../../packages/canonical-model/src/pressed-facts-source.js");
const record_part_pages_js_1 = require("../helpers/record-part-pages.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const merged_steps_js_1 = require("../../packages/canonical-model/src/merged-steps.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const linked_step_review_js_1 = require("../../apps/web/src/linked-step-review.js");
const document_editor_js_1 = require("../../apps/web/src/document-editor.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const workflow_sdk_js_1 = require("../../packages/postgres-provider/src/workflow-sdk.js");
const semantic_operation_gateway_js_2 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const linked_step_admission_js_1 = require("../../packages/compiler/src/linked-step-admission.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const booking_capability_executor_js_1 = require("../../packages/postgres-provider/src/booking-capability-executor.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const linked_step_runner_js_1 = require("../../packages/postgres-provider/src/linked-step-runner.js");
const linked_step_fixture_js_1 = require("../helpers/linked-step-fixture.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const NS = 'northstar.app';
const transitionOf = (d) => d.stateMachines.find((m) => m.entity.targetId === linked_step_fixture_js_1.deliveryId).transitions[0];
(0, node_test_1.default)('addLinkedStep declares one step on the action, and remove: true takes it off', () => {
    const d = (0, linked_step_fixture_js_1.linkedStepAuthored)();
    strict_1.default.deepEqual(transitionOf(d).linkedSteps, [
        {
            kind: 'linkedStep',
            operationId: linked_step_fixture_js_1.handOverOp,
            relationId: linked_step_fixture_js_1.deliveryVisit,
            schemaVersion: 'v6',
            stepId: linked_step_fixture_js_1.linkedStepId,
            time: 'confirmation',
            whenLinkEmpty: 'stop',
        },
    ]);
    strict_1.default.ok((0, index_js_1.declaresLinkedSteps)((0, merged_steps_js_1.mergedSteps)(d)));
    const base = (0, linked_step_fixture_js_1.linkedStepBase)();
    const { before, step } = (0, linked_step_fixture_js_1.linkedStepChain)(base);
    const twice = (0, index_js_2.applyCustomizationPatches)(base, [...before, step, step]);
    strict_1.default.equal(twice.status, 'unsupported', JSON.stringify(twice));
    const removed = (0, index_js_2.applyCustomizationPatches)(base, [
        ...before,
        step,
        {
            kind: 'addLinkedStep',
            entity: linked_step_fixture_js_1.deliveryId,
            action: 'Complete',
            remove: true,
        },
    ]);
    strict_1.default.equal(removed.status, 'applied');
    strict_1.default.equal('linkedSteps' in transitionOf(removed.authored), false);
    // A removal names nothing else; a step names its link and operation.
    const bad = (0, index_js_2.applyCustomizationPatches)(base, [
        ...before,
        { kind: 'addLinkedStep', entity: linked_step_fixture_js_1.deliveryId, action: 'Complete' },
    ]);
    strict_1.default.notEqual(bad.status, 'applied');
});
(0, node_test_1.default)('the compiled move carries its step, admits the one generated key, and rides rung 103', () => {
    const d = (0, linked_step_fixture_js_1.linkedStepAuthored)();
    const compiled = (0, index_js_1.compiledLinkedSteps)(d);
    strict_1.default.equal(compiled.problem, null);
    strict_1.default.deepEqual(compiled.moves.get(linked_step_fixture_js_1.completeOp), [
        {
            operationId: linked_step_fixture_js_1.handOverOp,
            relationId: linked_step_fixture_js_1.deliveryVisit,
            stepId: linked_step_fixture_js_1.linkedStepId,
            targetEntityId: `${NS}:entity.custom_visit`,
            time: 'confirmation',
            whenLinkEmpty: 'stop',
        },
    ]);
    strict_1.default.ok((0, index_js_1.postingOperationReaderFloors)(d).includes(index_js_1.LINKED_STEP_OPERATION_READER));
    const release = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, linked_step_fixture_js_1.linkedStepRelease)()).application;
    const text = release.compiled.stagedArtifacts
        .map((artifact) => Buffer.from(artifact.canonicalBytes).toString())
        .join('\n');
    strict_1.default.match(text, /"kind":"transitionStateEffect","linkedSteps":\[\{/u);
    strict_1.default.match(text, /"closedArgumentKeys":\["expectedRevision","linkedSteps","recordId"\]/u);
    strict_1.default.match(text, /"kind":"linkedStepWitness"/u);
});
(0, node_test_1.default)('a linked action does not block AI drafting of unrelated changes', () => {
    const release = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, linked_step_fixture_js_1.linkedStepRelease)()).application;
    const payload = release.compiled.stagedArtifacts
        .map((artifact) => Buffer.from(artifact.canonicalBytes).toString())
        .find((text) => text.includes('"operationCatalogPayload"'));
    strict_1.default.ok(payload);
    const catalog = (0, semantic_operation_gateway_js_2.parsePinnedOperationCatalog)(JSON.parse(payload));
    const linked = catalog.find((op) => op.operationId === linked_step_fixture_js_1.completeOp);
    strict_1.default.ok(linked);
    strict_1.default.ok(linked.inputContract?.closedArgumentKeys.includes('linkedSteps'));
    strict_1.default.equal(linked.lifecycle, 'active');
    strict_1.default.equal(linked.tier, 'o0');
    const create = catalog.find((op) => op.operationId ===
        linked_step_fixture_js_1.deliveryId.replace(':entity.', ':operation.') + '_create');
    strict_1.default.ok(create);
    // A long list of incompatible actions must not crowd out a valid choice.
    const offered = (0, workflow_sdk_js_1.workflowDraftOperationIds)([linked, create]);
    strict_1.default.deepEqual(offered, [create.operationId]);
    strict_1.default.deepEqual((0, workflow_sdk_js_1.workflowDraftOperationIds)([
        ...Array.from({ length: 64 }, () => linked),
        create,
    ]), offered);
});
(0, node_test_1.default)('the approver reads the preview sentence and the standing line', async () => {
    const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
    const base = (0, linked_step_fixture_js_1.linkedStepBase)();
    const { before, step } = (0, linked_step_fixture_js_1.linkedStepChain)(base);
    const compiled = await (0, index_js_2.compileInSandbox)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application'),
        base,
        chain: [...before, step],
        tip: (0, index_js_2.serializeRelease)((0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application),
    });
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 1500));
    const lines = compiled.steps.at(-1).rendered.lines;
    strict_1.default.ok(lines.includes("When a person moves a Delivery to Completed, that same confirmation also marks the Equipment on the Visit it links to as Out (Hand over), recorded when they confirm. If the person's review showed the unit already handed over on that visit's booking, and nothing changed before they confirm, the delivery completes and both records say who handed it over and when. If the unit cannot be handed over — the booking is not confirmed, there is no open booking, or its hours have not started or have already ended — the delivery does not move. A delivery completed before the booked hours start cannot be completed until they do."), lines.join('\n'));
    strict_1.default.ok(lines.includes('A person confirms; no workflow or assistant can do this step on its own.'));
});
// ------------------------------------------------------------ admission
function refusalOf(mutate) {
    const d = structuredClone((0, linked_step_fixture_js_1.linkedStepAuthored)());
    mutate(d);
    return (0, index_js_1.compiledLinkedSteps)(d).problem?.rule;
}
(0, node_test_1.default)('admission refuses each rule by its own sentence', () => {
    // ONE-DOOR-1 (b): an approval covers the step too; with values to enter as
    // well it is still refused, wherever the values are declared.
    const approval = {
        kind: 'moveApproval',
        decider: {
            kind: 'permissionReference',
            schemaVersion: 'v6',
            targetId: 'x',
        },
        schemaVersion: 'v6',
    };
    strict_1.default.equal(refusalOf((d) => {
        transitionOf(d).approval = approval;
    }), undefined);
    const values = [
        { kind: 'fieldReference', schemaVersion: 'v6', targetId: 'y' },
    ];
    for (const asks of [
        { approval: { ...approval, argumentFields: values } },
        { approval, argumentFields: values },
    ])
        strict_1.default.equal(refusalOf((d) => {
            Object.assign(transitionOf(d), asks);
        }), 'A move that needs an approval and asks for values cannot also do a linked step yet.');
    strict_1.default.equal(refusalOf((d) => {
        const t = transitionOf(d);
        t.linkedSteps = [
            ...t.linkedSteps,
            { ...t.linkedSteps[0], stepId: `${NS}:linkedstep.other` },
        ];
    }), 'A list of steps does the same action on the same record only once.');
    strict_1.default.equal(refusalOf((d) => {
        transitionOf(d).linkedSteps[0].operationId =
            `${NS}:operation.custom_visit_rental_hold`;
    }), 'A linked step does Hand over or Return on a unit or pool booking of the linked record type.');
    strict_1.default.equal(refusalOf((d) => {
        const op = d.operations.find((o) => o.operationId === linked_step_fixture_js_1.handOverOp);
        op.booking.kind = 'class';
    }), 'A linked step cannot hand over or return a class booking.');
    strict_1.default.equal(refusalOf((d) => {
        transitionOf(d).linkedSteps[0].relationId =
            `${NS}:relation.custom_equipment_lines_parent`;
    }), 'A linked step follows a single stored link on the moved record type.');
    strict_1.default.equal(refusalOf((d) => {
        const op = d.operations.find((o) => o.operationId === linked_step_fixture_js_1.completeOp);
        op.confirmation = 'none';
    }), 'A linked step rides one active move that a person confirms.');
});
(0, node_test_1.default)('admission refuses mutual steps (A-then-B and B-then-A)', () => {
    const ref = (targetId) => ({ targetId });
    const step = (stepId, relationId, operationId) => ({
        kind: 'linkedStep',
        stepId,
        relationId,
        operationId,
        time: 'confirmation',
        whenLinkEmpty: 'stop',
        schemaVersion: 'v6',
    });
    const booking = (owner) => ({
        bindingVersion: 'booking.fulfilment/v1',
        operation: 'start',
        kind: 'unit',
        ownerEntity: owner,
        resourceEntity: `${NS}:entity.r`,
        slotId: `${NS}:slot.s`,
    });
    const source = {
        stateMachines: [
            {
                entity: ref(`${NS}:entity.a`),
                transitions: [
                    {
                        transitionId: `${NS}:transition.a`,
                        linkedSteps: [
                            step(`${NS}:linkedstep.a`, `${NS}:relation.ab`, `${NS}:operation.b_start`),
                        ],
                    },
                ],
            },
            {
                entity: ref(`${NS}:entity.b`),
                transitions: [
                    {
                        transitionId: `${NS}:transition.b`,
                        linkedSteps: [
                            step(`${NS}:linkedstep.b`, `${NS}:relation.ba`, `${NS}:operation.a_start`),
                        ],
                    },
                ],
            },
        ],
        operations: [
            {
                operationId: `${NS}:operation.a_move`,
                confirmation: 'humanRequired',
                effect: {
                    kind: 'transitionStateEffect',
                    transition: ref(`${NS}:transition.a`),
                },
            },
            {
                operationId: `${NS}:operation.b_move`,
                confirmation: 'humanRequired',
                effect: {
                    kind: 'transitionStateEffect',
                    transition: ref(`${NS}:transition.b`),
                },
            },
            {
                operationId: `${NS}:operation.b_start`,
                confirmation: 'humanRequired',
                effect: { kind: 'registeredCapabilityEffect' },
                booking: booking(`${NS}:entity.b`),
            },
            {
                operationId: `${NS}:operation.a_start`,
                confirmation: 'humanRequired',
                effect: { kind: 'registeredCapabilityEffect' },
                booking: booking(`${NS}:entity.a`),
            },
        ],
        relations: [
            {
                relationId: `${NS}:relation.ab`,
                ownership: 'reference',
                sourceEntity: ref(`${NS}:entity.a`),
                targetEntity: ref(`${NS}:entity.b`),
            },
            {
                relationId: `${NS}:relation.ba`,
                ownership: 'reference',
                sourceEntity: ref(`${NS}:entity.b`),
                targetEntity: ref(`${NS}:entity.a`),
            },
        ],
    };
    strict_1.default.equal((0, index_js_1.compiledLinkedSteps)((0, merged_steps_js_1.mergedSteps)(source)).problem?.rule, 'Two record types cannot step into each other.');
    // One direction alone binds.
    const one = { ...source, stateMachines: [source.stateMachines[0]] };
    strict_1.default.equal((0, index_js_1.compiledLinkedSteps)((0, merged_steps_js_1.mergedSteps)(one)).problem, null);
    // Storage rules: one company through the link, and disjoint ownership trees.
    const entity = (entityId, company = true, columns = []) => ({
        entityId,
        columns,
        ...(company ? { legalEntity: { column: 'legal_entity_id' } } : {}),
    });
    const relation = (relationId, sourceEntityId, targetEntityId, ownership = 'reference', company = true) => ({
        relationId,
        sourceEntityId,
        targetEntityId,
        ownership,
        foreignKey: {
            sourceColumns: company ? ['x', 'legal_entity_id'] : ['x'],
            targetColumns: company ? ['record_id', 'legal_entity_id'] : ['record_id'],
        },
    });
    const storage = (entities, relations) => ({ entities, relations });
    const ab = relation(`${NS}:relation.ab`, `${NS}:entity.a`, `${NS}:entity.b`);
    strict_1.default.equal((0, linked_step_admission_js_1.linkedStepProblem)((0, merged_steps_js_1.mergedSteps)(one), storage([
        entity(`${NS}:entity.a`),
        entity(`${NS}:entity.b`),
        entity(`${NS}:entity.r`),
    ], [ab])), null);
    // Rule 1, second sentence: the move's own arguments may not write the link
    // column the step follows (nor the company it carries).
    const withArgument = {
        ...one,
        stateMachines: [
            {
                ...one.stateMachines[0],
                transitions: [
                    {
                        ...one.stateMachines[0].transitions[0],
                        argumentFields: [ref(`${NS}:field.a_note`)],
                    },
                ],
            },
        ],
    };
    const columnFor = (physicalName) => [
        { canonicalFieldId: `${NS}:field.a_note`, physicalName },
    ];
    strict_1.default.equal((0, linked_step_admission_js_1.linkedStepProblem)((0, merged_steps_js_1.mergedSteps)(withArgument), storage([
        entity(`${NS}:entity.a`, true, columnFor('note')),
        entity(`${NS}:entity.b`),
        entity(`${NS}:entity.r`),
    ], [ab])), null, 'an argument that writes another column binds');
    strict_1.default.equal((0, linked_step_admission_js_1.linkedStepProblem)((0, merged_steps_js_1.mergedSteps)(withArgument), storage([
        entity(`${NS}:entity.a`, true, columnFor('x')),
        entity(`${NS}:entity.b`),
        entity(`${NS}:entity.r`),
    ], [ab]))?.rule, 'A move with a linked step cannot change the link the step follows.');
    strict_1.default.equal((0, linked_step_admission_js_1.linkedStepProblem)((0, merged_steps_js_1.mergedSteps)(one), storage([entity(`${NS}:entity.a`), entity(`${NS}:entity.b`, false)], [ab]))?.rule, 'A linked step joins two record types that belong to one company, through a link that carries the company.');
    strict_1.default.equal((0, linked_step_admission_js_1.linkedStepProblem)((0, merged_steps_js_1.mergedSteps)(one), storage([
        entity(`${NS}:entity.a`),
        entity(`${NS}:entity.b`),
        entity(`${NS}:entity.r`),
    ], [
        ab,
        relation(`${NS}:relation.ar`, `${NS}:entity.a`, `${NS}:entity.r`, 'parentScopedChild'),
    ]))?.rule, 'A linked step cannot reach a record type that shares an owner with the moved record type.');
    strict_1.default.equal((0, linked_step_admission_js_1.linkedStepProblem)((0, merged_steps_js_1.mergedSteps)(one), storage([
        entity(`${NS}:entity.a`),
        entity(`${NS}:entity.b`),
        entity(`${NS}:entity.r`),
        entity(`${NS}:entity.h`),
    ], [
        ab,
        relation(`${NS}:relation.ah`, `${NS}:entity.a`, `${NS}:entity.h`, 'parentScopedChild'),
        relation(`${NS}:relation.bh`, `${NS}:entity.b`, `${NS}:entity.h`, 'parentScopedChild'),
    ]))?.rule, 'A linked step cannot reach a record type that shares an owner with the moved record type.');
});
// ------------------------------------------------------------ the step
const state = (over = {}) => ({
    ownerCompany: '76000000-0000-4000-8000-000000000010',
    ownerRevision: 3,
    mayHandOver: true,
    now: '2031-03-04T10:00:00Z',
    latestState: null,
    live: {
        bookingId: '76000000-0000-4000-8000-000000000020',
        state: 'confirmed',
        kind: 'unit',
        revision: 2,
        resourceId: '76000000-0000-4000-8000-000000000030',
        agreed: { start: '2031-03-04T09:00:00Z', end: '2031-03-04T17:00:00Z' },
        handedOverAt: null,
        handedOverBy: null,
    },
    ...over,
});
(0, node_test_1.default)('the booking state gives one outcome; permission is required on both branches (R4)', () => {
    strict_1.default.equal((0, linked_step_runner_js_1.linkedStepOutcome)(state()), 'handOver');
    const out = {
        ...state().live,
        state: 'inUse',
        handedOverAt: '2031-03-04T09:12:00Z',
        handedOverBy: '76000000-0000-4000-8000-000000000050',
    };
    strict_1.default.equal((0, linked_step_runner_js_1.linkedStepOutcome)(state({ live: out })), 'alreadyOut');
    // An imported in-use booking has no hand-over row: who and when are unknown,
    // so the review refuses with its own sentence and never issues a token.
    strict_1.default.equal((0, linked_step_runner_js_1.linkedStepOutcome)(state({
        live: { ...out, handedOverAt: null, handedOverBy: null },
    })), 'notRecorded', 'an in-use booking with no hand-over row reviewed as already out');
    strict_1.default.equal((0, linked_step_runner_js_1.linkedStepOutcome)(state({ mayHandOver: false, live: { ...state().live, state: 'inUse' } })), 'permission');
    strict_1.default.equal((0, linked_step_runner_js_1.linkedStepOutcome)(state({ live: null })), 'noBooking');
    strict_1.default.equal((0, linked_step_runner_js_1.linkedStepOutcome)(state({ live: { ...state().live, state: 'hold' } })), 'notConfirmed');
    strict_1.default.equal((0, linked_step_runner_js_1.linkedStepOutcome)(state({ now: '2031-03-04T08:59:59Z' })), 'notStarted');
    strict_1.default.equal((0, linked_step_runner_js_1.linkedStepOutcome)(state({ now: '2031-03-04T17:00:00Z' })), 'ended');
});
(0, node_test_1.default)('step keys derive from the grant and the request key (A4); the command is built once, with no time or reason', () => {
    // Cross-checked with an independent RFC 4122 implementation (Python's
    // uuid.uuid5) under a fixture-style namespace.
    strict_1.default.equal((0, linked_step_runner_js_1.uuidV5)('76000000-0000-4000-8000-000000000001', 'www.example.com'), '4a246fae-1ffc-558b-aaa2-69e64a51a559');
    const grant = '76000000-0000-4000-8000-000000000001';
    const first = (0, linked_step_runner_js_1.linkedStepKeys)(grant, '76000000-0000-4000-8000-000000000002', linked_step_fixture_js_1.linkedStepId);
    const fresh = (0, linked_step_runner_js_1.linkedStepKeys)(grant, '76000000-0000-4000-8000-000000000003', linked_step_fixture_js_1.linkedStepId);
    strict_1.default.notEqual(first.grantId, fresh.grantId);
    strict_1.default.notEqual(first.requestKey, fresh.requestKey);
    strict_1.default.deepEqual((0, linked_step_runner_js_1.linkedStepKeys)(grant, '76000000-0000-4000-8000-000000000002', linked_step_fixture_js_1.linkedStepId), first);
    const command = (0, booking_capability_executor_js_1.buildBookingCommand)({ bookingId: '76000000-0000-4000-8000-000000000020', bookingRevision: 2 }, '76000000-0000-4000-8000-000000000040', 3);
    strict_1.default.deepEqual(command, {
        bookingId: '76000000-0000-4000-8000-000000000020',
        bookingRevision: 2,
        recordId: '76000000-0000-4000-8000-000000000040',
        expectedOwnerRevision: 3,
        expectedRevision: 2,
    });
    strict_1.default.equal('effectiveAt' in command || 'reason' in command, false);
});
(0, node_test_1.default)('engine codes map to the step reasons, raised or returned (A8)', () => {
    strict_1.default.equal((0, linked_step_runner_js_1.refusalForEngineCode)('booking.stalePolicy'), 'tryAgain');
    strict_1.default.equal((0, linked_step_runner_js_1.refusalForEngineCode)('booking.tryAgain'), 'tryAgain');
    for (const code of [
        'booking.approvalRequired',
        'booking.approvalSpent',
        'booking.staleOwnerRevision',
    ])
        strict_1.default.equal((0, linked_step_runner_js_1.refusalForEngineCode)(code), 'stale');
    strict_1.default.equal((0, linked_step_runner_js_1.refusalForEngineCode)('booking.endpointUnavailable'), 'unavailable');
    strict_1.default.equal((0, linked_step_runner_js_1.refusalForEngineCode)('booking.invalidStart'), 'refused');
    // The join writer's refusal is a re-review, never a raw database error.
    strict_1.default.equal((0, linked_step_runner_js_1.refusalForEngineCode)('linkedStep.unavailable'), 'stale');
});
(0, node_test_1.default)('the page tells not started, ended, not confirmed, not recorded and no booking apart; it names B, the unit and who', () => {
    const names = {
        step: 'hand over rental unit',
        target: 'Visit',
        targetName: 'Order A',
        unitName: 'U-7',
        unitRole: 'vehicle',
        zone: 'America/Toronto',
        source: 'delivery',
        move: 'complete',
    };
    const line = (outcome, extra = {}, over = {}) => (0, linked_step_review_js_1.linkedStepLine)({
        stepId: linked_step_fixture_js_1.linkedStepId,
        operationId: linked_step_fixture_js_1.handOverOp,
        targetEntityId: `${NS}:entity.custom_visit`,
        targetRecordId: '76000000-0000-4000-8000-000000000040',
        outcome: outcome,
        agreed: { start: '2031-03-04T09:00:00Z', end: '2031-03-04T17:00:00Z' },
        ...extra,
    }, { ...names, ...over });
    const sentences = [
        line('notStarted'),
        line('ended'),
        line('notConfirmed'),
        line('notRecorded'),
        line('noBooking'),
        line('noBooking', { latestState: 'cancelled' }),
        line('noBooking', { latestState: 'noShow' }),
        line('permission'),
        line('linkEmpty'),
    ];
    strict_1.default.equal(new Set(sentences).size, sentences.length);
    strict_1.default.equal(line('notStarted'), "The booking on Visit Order A starts at 4 March 2031, 04:00; it can't be handed over before then.");
    strict_1.default.equal(line('notRecorded'), 'This vehicle was already out when it was imported, and no hand-over was recorded. Return it on Visit Order A, then complete this delivery.');
    // Note §4 / owner ruling: who will be recorded, the unit and B's name.
    strict_1.default.equal(line('handOver', { viewerName: 'Sam' }), 'This will also hand over rental unit U-7 on Visit Order A, recorded as Sam when you confirm.');
    strict_1.default.equal(line('handOver'), 'This will also hand over rental unit U-7 on Visit Order A, recorded as you when you confirm.');
    strict_1.default.equal(line('alreadyOut', {
        handedOverByName: 'Kim',
        handedOverAt: '2031-03-04T09:12:00Z',
        viewerName: 'Sam',
    }), 'U-7 was already handed over on Visit Order A by Kim at 4 March 2031, 04:12. Confirming records that, as Sam; nothing is handed over again.');
    // D2: no staff display name for the hand-over person reads "someone".
    strict_1.default.equal(line('alreadyOut', { handedOverAt: '2031-03-04T09:12:00Z' }), 'U-7 was already handed over on Visit Order A by someone at 4 March 2031, 04:12. Confirming records that, as you; nothing is handed over again.');
    strict_1.default.equal(line('handOver', {}, { targetName: null }), 'This will also hand over rental unit U-7 on a visit you cannot see, recorded as you when you confirm.');
});
(0, node_test_1.default)("B's record shows each linked run: which record moved, who and when", () => {
    const run = {
        stepId: linked_step_fixture_js_1.linkedStepId,
        aRecord: '76000000-0000-4000-8000-000000000041',
        aOperation: linked_step_fixture_js_1.completeOp,
        bRecord: '76000000-0000-4000-8000-000000000040',
        handedOverBy: '76000000-0000-4000-8000-000000000050',
        handedOverByName: 'Kim',
        handedOverAt: '2031-03-04T09:12:00Z',
        humanId: '76000000-0000-4000-8000-000000000050',
        humanName: 'Kim',
        createdAt: '2031-03-04T10:00:00Z',
    };
    strict_1.default.equal((0, linked_step_review_js_1.linkedStepRunLine)({ ...run, outcome: 'handedOver' }, 'Delivery D-33', 'Complete', 'America/Toronto'), 'Handed over by Kim at 4 March 2031, 04:12, from Delivery D-33.');
    // D2: the move's own label, not a hard-coded "completed".
    strict_1.default.equal((0, linked_step_review_js_1.linkedStepRunLine)({ ...run, outcome: 'alreadyOut' }, 'Delivery D-33', 'Dispatch', 'America/Toronto'), 'Delivery D-33 (Dispatch) on 4 March 2031, 05:00; already handed over by Kim at 4 March 2031, 04:12.');
    // D2: no staff display name on the run line reads "someone".
    const nameless = { ...run, handedOverByName: null, humanName: null };
    strict_1.default.equal((0, linked_step_review_js_1.linkedStepRunLine)({ ...nameless, outcome: 'handedOver' }, 'Delivery D-33', 'Complete', 'America/Toronto'), 'Handed over by someone at 4 March 2031, 04:12, from Delivery D-33.');
    strict_1.default.match((0, linked_step_review_js_1.linkedStepRunLine)({ ...nameless, outcome: 'alreadyOut' }, 'Delivery D-33', 'Complete', 'America/Toronto'), /already handed over by someone at /u);
    // What a record is called is never markup.
    strict_1.default.match((0, record_part_pages_js_1.drawnByDefault)([
        {
            source: pressed_facts_source_js_1.LINKED_STEPS_SOURCE,
            columns: (0, rows_js_1.named)(pressed_facts_source_js_1.SAID_COLUMNS),
            rows: [(0, rows_js_1.row)(pressed_facts_source_js_1.SAID_COLUMNS, '0', ['a <b>'])],
            say: [],
        },
    ]), /<h2>Linked steps<\/h2>.*a &lt;b&gt;/u);
});
(0, node_test_1.default)('D3: the composed-action door shows only for one step bound to the page record whose own conditions pass', () => {
    const door = (over = {}) => ({
        actionId: 'a1',
        label: 'Complete delivery',
        operationId: 'op1',
        door: true,
        sentence: 'Open the delivery to complete; it also hands over the vehicle on the visit.',
        ...over,
    });
    const action = (over = {}) => ({
        actionId: 'a1',
        datasetId: undefined,
        conditions: [],
        navigate: undefined,
        rows: undefined,
        ...over,
    });
    const render = (doors, actions) => (0, surface_composition_js_1.linkedStepDoorForms)({
        record: { recordId: 'r1', revision: 3, values: {} },
        url: '/x',
        offeredActionIds: new Set(),
        linkedStepDoors: doors,
        children: [],
    }, actions);
    const holds = {
        value: { source: 'literal', value: 'a' },
        operator: 'equals',
        compare: 'a',
    };
    const fails = { ...holds, compare: 'b' };
    // Applicable and bound: the door, posting the page's record and revision.
    const shown = render([door()], [action({ conditions: [holds] })]);
    strict_1.default.match(shown, /data-linked-step-door="a1"/u);
    strict_1.default.match(shown, /name="recordId" value="r1"/u);
    strict_1.default.match(shown, /name="expectedRevision" value="3"/u);
    // The action's own condition fails (delivery already completed): nothing.
    strict_1.default.equal(render([door()], [action({ conditions: [fails] })]), '', 'a door shows though the action own condition fails');
    // Several steps, or a step bound elsewhere: no door, a plain sentence.
    const note = render([door({ door: false })], [action()]);
    strict_1.default.doesNotMatch(note, /<form|<button/u);
    strict_1.default.match(note, /Open the delivery to complete; it also hands over the vehicle on the visit\./u);
    // A multi-row action with no selected row is not applicable: nothing.
    strict_1.default.equal(render([door()], [action({ datasetId: 'rows1' })]), '');
});
(0, node_test_1.default)('D3: the after-save door names the move, sends the person to the record page, and chains nothing', () => {
    const html = (0, document_editor_js_1.linkedFollowUpDoor)('Complete delivery', '/records/d-33?x=1&y=2');
    strict_1.default.match(html, /^<p data-linked-step-door>Complete delivery also does a step/u);
    strict_1.default.match(html, /save the draft, then review Complete delivery on <a href="\/records\/d-33\?x=1&amp;y=2">the record's page<\/a>\./u);
    strict_1.default.doesNotMatch(html, /<form|<button/u);
    strict_1.default.match((0, document_editor_js_1.linkedFollowUpDoor)('Complete', null), /on the record's page\./u);
});
// ------------------------------------------------- the writer, by itself
/** A scripted client: the state read says one thing, the writer another. */
function scriptedClient(state, join) {
    const calls = [];
    const client = {
        query: async (text) => {
            calls.push(text);
            if (text.includes('booking_linked_state'))
                return { rows: [{ state }] };
            if (text.includes('record_linked_step_run'))
                return { rows: [{ result: join() }] };
            if (text.includes('booking_apply'))
                return { rows: [{ result: {} }] };
            // readLinkedRecord
            return {
                rows: [
                    {
                        revision: '2',
                        company: '76000000-0000-4000-8000-000000000010',
                        target: '76000000-0000-4000-8000-000000000040',
                    },
                ],
            };
        },
    };
    return { client: client, calls };
}
const storageOf = {
    entities: [
        {
            entityId: linked_step_fixture_js_1.deliveryId,
            physicalTableName: 'custom_delivery',
            legalEntity: { column: 'legal_entity_id' },
            recordIdentity: { column: 'record_id' },
            optimisticRevision: { column: 'revision' },
            archive: { archivedAtColumn: 'archived_at' },
        },
    ],
    relations: [
        {
            relationId: linked_step_fixture_js_1.deliveryVisit,
            sourceEntityId: linked_step_fixture_js_1.deliveryId,
            targetEntityId: `${NS}:entity.custom_visit`,
            relationColumn: { physicalName: 'custom_delivery_visit' },
        },
    ],
};
const compiledStep = {
    operationId: linked_step_fixture_js_1.handOverOp,
    relationId: linked_step_fixture_js_1.deliveryVisit,
    stepId: linked_step_fixture_js_1.linkedStepId,
    targetEntityId: `${NS}:entity.custom_visit`,
    time: 'confirmation',
    whenLinkEmpty: 'stop',
};
const moveDefinition = {
    operationId: linked_step_fixture_js_1.completeOp,
    effect: {
        kind: 'transitionStateEffect',
        entity: { targetId: linked_step_fixture_js_1.deliveryId },
        linkedSteps: [compiledStep],
    },
};
const outState = state({
    ownerRevision: 3,
    live: {
        ...state().live,
        state: 'inUse',
        handedOverAt: '2031-03-04T09:12:00Z',
        handedOverBy: '76000000-0000-4000-8000-000000000050',
    },
});
const alreadyOutPlan = {
    human: '76000000-0000-4000-8000-000000000050',
    steps: [
        {
            compiled: compiledStep,
            reviewed: {
                stepId: linked_step_fixture_js_1.linkedStepId,
                targetRecordId: '76000000-0000-4000-8000-000000000040',
                targetRevision: 3,
                bookingId: '76000000-0000-4000-8000-000000000020',
                bookingRevision: 2,
                expect: 'alreadyOut',
            },
        },
    ],
};
const runRequest = {
    input: { recordId: '76000000-0000-4000-8000-000000000041' },
    idempotencyKey: '76000000-0000-4000-8000-000000000060',
    channel: 'UI',
    view: {
        release: { releaseId: 'r' },
        pointer: { fence: 1 },
        // DELIVER-UNIT-1: a release in which this role moves no stock.
        projections: {
            operation: {
                payload: {
                    kind: 'operationCatalogPayload',
                    schemaVersion: semantic_operation_gateway_js_1.OPERATION_CATALOG_PAYLOAD_VERSION,
                    operations: [],
                },
            },
        },
    },
};
const run = (client) => (0, linked_step_runner_js_1.runLinkedSteps)(client, storageOf, runRequest, moveDefinition, alreadyOutPlan, '76000000-0000-4000-8000-000000000010', { actor: {}, requestId: 'q' }, 'p', (body) => body());
(0, node_test_1.default)('a Return committing between the state read and the join insert is a re-review, not a raw error (fix round 1)', async () => {
    // The state read saw the unit out (as reviewed); by the insert a Return had
    // committed, so the join writer finds no hand-over row and refuses.
    const raced = scriptedClient(outState, () => {
        throw Object.assign(new Error('linkedStep.unavailable'), {
            code: 'P0001',
        });
    });
    await strict_1.default.rejects(run(raced.client), (error) => {
        strict_1.default.ok(error instanceof linked_step_runner_js_1.LinkedStepRefusalError, String(error));
        strict_1.default.equal(error.reason, 'stale');
        strict_1.default.equal(error.details.engineCode, 'linkedStep.unavailable');
        return true;
    });
    strict_1.default.ok(raced.calls.some((text) => text.includes('record_linked_step_run')));
    // The page turns that reason into its re-review sentence.
    strict_1.default.equal((0, linked_step_review_js_1.linkedStepRefusalReason)(new linked_step_runner_js_1.LinkedStepRefusalError('stale', linked_step_fixture_js_1.linkedStepId, 'linkedStep.unavailable')), 'stale');
    // An unrelated database error is not mistaken for a refusal.
    const broken = scriptedClient(outState, () => {
        throw Object.assign(new Error('deadlock detected'), { code: '40P01' });
    });
    await strict_1.default.rejects(run(broken.client), /deadlock detected/u);
    // Untouched, the same plan records already out.
    const fine = scriptedClient(outState, () => ({
        handedOverBy: '76000000-0000-4000-8000-000000000050',
        handedOverAt: '2031-03-04T09:12:00Z',
    }));
    const runs = await run(fine.client);
    strict_1.default.equal(runs[0].outcome, 'alreadyOut');
});
(0, node_test_1.default)('an in-use booking with no hand-over row is refused at confirm as well (never recorded as already out)', async () => {
    const imported = scriptedClient(state({
        ownerRevision: 3,
        live: { ...outState.live, handedOverAt: null, handedOverBy: null },
    }), () => strict_1.default.fail('the join writer was reached'));
    await strict_1.default.rejects(run(imported.client), (error) => {
        strict_1.default.ok(error instanceof linked_step_runner_js_1.LinkedStepRefusalError, String(error));
        strict_1.default.equal(error.reason, 'stale');
        return true;
    });
});
(0, node_test_1.default)('only a person on the page confirms a linked step: any channel but UI is refused on the confirm side', async () => {
    for (const channel of ['SYSTEM', 'AGENT', 'WORKFLOW', 'IMPORT', 'API'])
        await strict_1.default.rejects((0, linked_step_runner_js_1.prepareLinkedSteps)({}, { ...runRequest, channel }, moveDefinition, {}), (error) => {
            strict_1.default.ok(error instanceof linked_step_runner_js_1.LinkedStepRefusalError, String(error));
            strict_1.default.equal(error.details.engineCode, 'linkedStep.channel');
            return true;
        }, channel);
    strict_1.default.deepEqual([...linked_step_runner_js_1.LINKED_STEP_CHANNELS], ['UI']);
    strict_1.default.deepEqual([...semantic_operation_gateway_js_2.LINKED_STEP_REVIEW_CHANNELS], ['UI']);
});
(0, node_test_1.default)('a release that holds no design declares no step and is still read', () => {
    strict_1.default.doesNotThrow(() => (0, index_js_1.declaresLinkedSteps)((0, merged_steps_js_1.mergedSteps)(null)), 'a release without a design cannot be read');
    for (const none of [null, undefined, {}])
        strict_1.default.deepEqual((0, index_js_1.postingOperationReaderFloors)(none), (0, index_js_1.postingOperationReaderFloors)({ stateMachines: [], operations: [] }));
});
