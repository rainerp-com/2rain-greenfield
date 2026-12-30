"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BATCH-262, STEPS-1 beside the pieces it met here, without a database: what
 * a list of steps may not be since a record it opens (GREEN-TAG-1), a stored
 * hold (BOOKING-EDGES-1), a stage in which nothing is billed
 * (BILL-LINES-STAGE-1) and lines that were taken (BILL-TAKEN-1) exist.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const linked_step_js_1 = require("../../packages/canonical-model/src/linked-step.js");
const move_condition_js_1 = require("../../packages/canonical-model/src/move-condition.js");
const opened_record_js_1 = require("../../packages/canonical-model/src/opened-record.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const ai_draft_js_1 = require("../../packages/customization/src/ai-draft.js");
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const record_holds_js_1 = require("../../packages/postgres-provider/src/record-holds.js");
const docgen_fixture_js_1 = require("../helpers/docgen-fixture.js");
const linked_step_fixture_js_1 = require("../helpers/linked-step-fixture.js");
const returned_unit_setup_js_1 = require("../helpers/returned-unit-setup.js");
const step_edges_fixture_js_1 = require("../helpers/step-edges-fixture.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const ref = (targetId) => ({
    kind: 'canonicalReference',
    schemaVersion: 'v6',
    targetId,
});
const movesOf = (revision) => revision.stateMachines.flatMap((machine) => machine.transitions);
let orders;
/** The work order whose lines a button bills; it names no stages. */
const world = () => structuredClone((orders ??= (0, step_edges_fixture_js_1.edgesBefore)((0, linked_step_fixture_js_1.linkedStepBase)())));
const billOf = (revision) => revision.documentGenerations.find((one) => one.operationId === docgen_fixture_js_1.DOCGEN_BILL.operation);
(0, node_test_1.default)('“cancel, then bill the lines” is refused in the design: a cancelled record is not billed', () => {
    const problem = (cancels, chosen = false, wayBack = false) => {
        const revision = world();
        const bill = billOf(revision);
        delete bill.gateStateIds;
        const move = movesOf(revision).find((one) => one.label === 'Close' &&
            String(one.transitionId).includes('work_order'));
        const to = move.toState.targetId;
        // The stage is an end, and every action into it cancels the order.
        for (const machine of revision.stateMachines)
            machine.transitions = machine.transitions.filter((one) => one.fromState?.targetId !== to &&
                (one === move || one.toState?.targetId !== to));
        if (wayBack)
            revision.stateMachines.find((one) => one.transitions.includes(move)).transitions.push({
                ...move,
                transitionId: `${String(move.transitionId)}_back`,
                fromState: move.toState,
                toState: move.fromState,
                meaning: undefined,
                linkedSteps: undefined,
            });
        if (cancels)
            move.meaning = 'cancels';
        else
            delete move.meaning;
        if (chosen)
            bill.gateStateIds = [to];
        move.linkedSteps = [
            {
                kind: 'linkedStep',
                schemaVersion: 'v6',
                stepId: 'northstar.app:linkedstep.cancel_then_bill',
                operationId: docgen_fixture_js_1.DOCGEN_BILL.operation,
                operationKind: 'action',
                time: 'confirmation',
                whenLinkEmpty: 'stop',
            },
        ];
        return (0, linked_step_js_1.compiledLinkedSteps)(revision).problem?.rule;
    };
    strict_1.default.equal(problem(true), 'This step’s button does not work in the stage the action leads to.', 'a bill that can never be drafted is accepted');
    strict_1.default.equal(problem(false), undefined, 'a finished order is billed');
    strict_1.default.equal(problem(true, true), undefined, 'the owner chose that stage');
    // The press bills nothing there; the design was accepted before, and is.
    strict_1.default.equal(problem(true, false, true), undefined, 'a recorded change to a stage with a way back is refused now');
});
(0, node_test_1.default)('a button that bills lines, what was taken or clocked time is a step: not one that credits or collects', () => {
    const kindOf = (lines, target) => {
        const revision = world();
        const bill = billOf(revision);
        bill.target.lines.kind = lines;
        if (target)
            bill.target.kind = target;
        return (0, linked_step_js_1.linkableAction)(revision, docgen_fixture_js_1.DOCGEN_BILL.operation, step_edges_fixture_js_1.ORDER)
            ?.kind;
    };
    strict_1.default.deepEqual([
        kindOf('relation'),
        kindOf('taken'),
        kindOf('time'),
        kindOf('relation', 'credit'),
        kindOf('relation', 'collect'),
    ], ['billLines', 'billLines', 'billLines', null, null]);
});
(0, node_test_1.default)('an action that opens a record takes no draft and no clock into its list, by one sentence in the form and the compiler', () => {
    const revision = structuredClone((0, three_in_one_setup_js_1.normalized)((0, returned_unit_setup_js_1.composeReturnedUnit)().authored));
    strict_1.default.equal((0, opened_record_js_1.openedRecordsProblem)(revision), null);
    const opening = revision.operations.find((one) => one.opens && one.effect.transition);
    const id = opening.effect.transition.targetId;
    const move = movesOf(revision).find((one) => one.transitionId === id);
    const draft = {
        kind: 'linkedStep',
        operationId: 'northstar.app:operation.custom_any_button',
        operationKind: 'action',
    };
    move.linkedSteps = [...(move.linkedSteps ?? []), draft];
    strict_1.default.deepEqual((0, opened_record_js_1.openedRecordsProblem)(revision), {
        subject: opening.operationId,
        rule: opened_record_js_1.LIST_AND_OPENED_RECORD,
    });
    // The form and the assistant say the same, whichever is asked first.
    const targets = (0, index_js_1.customizationTargets)((0, three_in_one_setup_js_1.normalized)((0, returned_unit_setup_js_1.composeReturnedUnit)().authored));
    const host = targets.linkedSteps.find(({ moves }) => moves.some(({ opens }) => opens));
    strict_1.default.ok(host, 'no listed move opens a record');
    const target = {
        ...host,
        steps: [
            {
                linkLabel: '',
                targetEntityId: host.entityId,
                targetLabel: host.label,
                operation: draft.operationId,
                operationLabel: 'Any button',
                acts: 'makeRecord',
                facts: { operation: draft.operationId, family: 'action' },
            },
        ],
    };
    strict_1.default.throws(() => (0, index_js_1.draftLinkedStep)([target], {
        kind: 'addLinkedStep',
        entity: host.entityId,
        action: host.moves.find(({ opens }) => opens).action,
        operation: draft.operationId,
    }), { message: opened_record_js_1.LIST_AND_OPENED_RECORD });
    const [first] = targets.openedRecords ?? [];
    strict_1.default.ok(first, 'no listed step can open a record');
    strict_1.default.throws(() => (0, index_js_1.draftOpenedRecord)([{ ...first, engineStep: true }], first.operation, {
        record: first.opens.id,
        link: first.links[0].id,
    }), { message: opened_record_js_1.LIST_AND_OPENED_RECORD });
    // An opened record’s own first move: nobody would read what it drafts.
    const opened = opening.opens.entityId;
    const [own] = (0, opened_record_js_1.firstMovesOf)(revision, opened);
    strict_1.default.ok(own, 'the opened record has no first move: this proves nothing');
    const made = revision.operations.find((one) => one.operationId === own.operationId).effect.transition.targetId;
    const refusesStep = (step, says) => {
        movesOf(revision).find((one) => one.transitionId === made).linkedSteps = [
            step,
        ];
        strict_1.default.ok(!(0, opened_record_js_1.firstMovesOf)(revision, opened).some(({ operationId }) => operationId === own.operationId), says);
    };
    refusesStep(draft, 'a first move that makes a draft is offered');
    // BATCH-263: nor what STEPS-2 lets a list do.
    refusesStep({ ...draft, madeBy: 'northstar.app:operation.custom_other_button' }, 'a first move that posts what it makes is offered');
    refusesStep({
        ...draft,
        setField: {
            fieldId: 'northstar.app:field.custom_any_day',
            value: { kind: 'today' },
        },
    }, 'a first move that sets a field is offered');
});
(0, node_test_1.default)('a step that may stay undone keeps no promise: the action’s own wait stands', () => {
    const [there, link] = [
        'northstar.app:state.job_started',
        'northstar.app:relation.visit_job',
    ];
    const revision = {
        operations: [
            {
                operationId: 'northstar.app:operation.job_start',
                effect: { transition: ref('northstar.app:transition.job_start') },
            },
        ],
        stateMachines: [
            {
                transitions: [
                    {
                        transitionId: 'northstar.app:transition.job_start',
                        toState: ref(there),
                    },
                ],
            },
        ],
    };
    const done = (more) => (0, move_condition_js_1.doneByOwnStep)(revision, {
        linkedSteps: [
            {
                operationId: 'northstar.app:operation.job_start',
                operationKind: 'move',
                relationId: link,
                ...more,
            },
        ],
    }, { kind: 'linkedIn', relationId: link, stateIds: [there] });
    strict_1.default.equal(done({}), true);
    strict_1.default.equal(done({ whenRefused: 'goOn' }), false, 'a visit may be completed though its job never started');
});
(0, node_test_1.default)('who has the unit after a list is said by the step that moves it, not by the first one over the link', () => {
    const catalog = structuredClone((0, three_in_one_setup_js_1.normalized)((0, returned_unit_setup_js_1.composeReturnedUnit)().authored).operations);
    const link = (0, three_in_one_setup_js_1.relation)(`${three_in_one_setup_js_1.TYPES.job}_fleet_unit`);
    const stops = catalog.find((one) => one.booking?.resourceBlocks);
    const block = stops.booking.resourceBlocks;
    // The owner lists a second stage in which a unit cannot be booked.
    const paint = 'northstar.app:state.in_paint';
    block.values = [...block.values, paint];
    const effect = {
        kind: 'transitionStateEffect',
        entity: ref(String(stops.booking.resourceEntity)),
        stateFieldId: block.fieldId,
        fromStateId: block.values[0],
        toStateId: paint,
    };
    const does = (steps) => (0, record_holds_js_1.stepOf)(catalog, { effect: { linkedSteps: steps } }, link, effect).does;
    const move = { relationId: link, operationKind: 'move', keeps: true };
    strict_1.default.equal(does([move]), 'keeps');
    strict_1.default.equal(does([{ relationId: link }, move]), 'keeps', 'a hand-over before it lets the unit go');
});
(0, node_test_1.default)('a move between stages that stop bookings promises no stage: the unit may stay where another record has it', () => {
    const revision = (0, three_in_one_setup_js_1.normalized)((0, returned_unit_setup_js_1.composeReturnedUnit)().authored);
    const unit = `northstar.app:entity.${three_in_one_setup_js_1.TYPES.unit}`;
    const leads = (action) => (0, linked_step_js_1.linkableMove)(revision, `northstar.app:operation.${three_in_one_setup_js_1.TYPES.unit}_action_${action}`, unit);
    strict_1.default.ok(leads('back_in_service'));
    strict_1.default.equal(leads('back_in_service').toStateId, undefined);
});
(0, node_test_1.default)('the owner’s word on who has the unit goes to the step that moves it, never to a hand-over over the same link', () => {
    const [entity, link] = [
        'northstar.app:entity.job',
        'northstar.app:relation.r',
    ];
    const steps = [
        { relationId: link },
        { relationId: link, operationKind: 'move' },
    ];
    (0, booking_rules_js_1.saySteps)({
        stateMachines: [
            {
                entity: ref(entity),
                transitions: [{ label: 'Start', linkedSteps: steps }],
            },
        ],
    }, { entity, link, action: 'Start', keeps: true });
    strict_1.default.deepEqual(steps.map((one) => one.keeps), [undefined, true]);
});
(0, node_test_1.default)('the assistant takes off what was named: a step of the list, or the record an operation opens', () => {
    const at = { entityId: 'e', label: 'Job', action: 'Close' };
    const targets = {
        linkedStepRemovals: [
            {
                ...at,
                targetLabel: 'Job',
                operationLabel: 'Make docket',
                operation: 'docket',
                own: true,
            },
            {
                ...at,
                targetLabel: 'Unit',
                operationLabel: 'Back',
                link: 'unit',
                operation: 'back',
            },
        ],
        openedRecordRemovals: [{ ...at, operation: 'close', opensLabel: 'Check' }],
    };
    const off = (more) => {
        const made = (0, ai_draft_js_1.draftStepOff)(targets, {
            kind: 'addLinkedStep',
            entity: 'e',
            action: 'Close',
            remove: true,
            ...more,
        });
        return [made.link, made.operation];
    };
    strict_1.default.deepEqual(off({ operation: 'docket' }), [undefined, 'docket']);
    strict_1.default.deepEqual(off({ link: 'unit', operation: 'back' }), ['unit', 'back']);
    strict_1.default.deepEqual(off({ operation: 'close' }), [undefined, 'close']);
});
