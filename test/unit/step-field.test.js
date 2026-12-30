"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * STEPS-2 (a): a step that sets a field: where it stands in a list, what it
 * may set, which designs are refused in words, and what the owner, the
 * approver and the person read.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const linked_step_js_1 = require("../../packages/canonical-model/src/linked-step.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const linked_step_js_2 = require("../../packages/customization/src/linked-step.js");
const step_actions_js_1 = require("../../packages/runtime/src/step-actions.js");
const approval_linked_step_js_1 = require("../../packages/runtime/src/approval-linked-step.js");
const step_actions_js_2 = require("../../apps/web/src/step-actions.js");
const step_field_fixture_js_1 = require("../helpers/step-field-fixture.js");
const closedOn = (0, step_field_fixture_js_1.fieldOf)('ticket_closed_on');
const authored = (steps) => {
    const result = (0, step_field_fixture_js_1.withFieldSteps)(steps);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 400));
    return result.authored;
};
const problemOf = (...steps) => (0, linked_step_js_1.compiledLinkedSteps)(authored(steps)).problem?.rule;
const setsClosedOn = (0, step_field_fixture_js_1.stepOf)('Close', { operation: step_field_fixture_js_1.EDIT, ...(0, step_field_fixture_js_1.today)(closedOn) });
const target = (design = (0, step_field_fixture_js_1.fieldStepBefore)()) => (0, index_js_1.linkedStepTargets)(design).find(({ entityId }) => entityId === step_field_fixture_js_1.TICKET);
(0, node_test_1.test)('fields are set first, wherever the owner adds them, and an older runtime refuses the design', () => {
    const design = authored();
    const { problem, moves } = (0, linked_step_js_1.compiledLinkedSteps)(design);
    strict_1.default.equal(problem, null);
    strict_1.default.deepEqual(moves
        .get((0, step_field_fixture_js_1.opOf)('ticket_action_close'))
        .map((s) => s.setField?.fieldId ?? s.operationId), [closedOn, (0, step_field_fixture_js_1.fieldOf)('job_crew'), (0, step_field_fixture_js_1.opOf)('job_action_start')]);
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)(design).includes(linked_step_js_1.LINKED_STEP_FIELD_OPERATION_READER), 'an older runtime would read a design that sets a field');
    const plain = authored([
        (0, step_field_fixture_js_1.stepOf)('Close', { link: step_field_fixture_js_1.LINK, operation: (0, step_field_fixture_js_1.opOf)('job_action_start') }),
    ]);
    strict_1.default.ok(!(0, document_posting_engines_js_1.postingOperationReaderFloors)(plain).includes(linked_step_js_1.LINKED_STEP_FIELD_OPERATION_READER));
});
(0, node_test_1.test)('a step sets no amount, no quantity and no value that does not fit', () => {
    const sets = (more) => problemOf((0, step_field_fixture_js_1.stepOf)('Close', { link: step_field_fixture_js_1.LINK, operation: step_field_fixture_js_1.EDIT_JOB, ...more }));
    strict_1.default.match(sets((0, step_field_fixture_js_1.fixed)((0, step_field_fixture_js_1.fieldOf)('job_hours'), '8')), /never an amount/u);
    strict_1.default.match(sets((0, step_field_fixture_js_1.today)((0, step_field_fixture_js_1.fieldOf)('job_crew'))), /Crew is not a date/u);
    strict_1.default.match(sets({}), /names the field and its value/u);
    for (const wrong of ['2026-02-30', 'soon'])
        strict_1.default.match(problemOf((0, step_field_fixture_js_1.stepOf)('Close', { operation: step_field_fixture_js_1.EDIT, ...(0, step_field_fixture_js_1.fixed)(closedOn, wrong) })), /cannot set Closed on to this value/u);
    strict_1.default.match(problemOf((0, step_field_fixture_js_1.stepOf)('Close', {
        operation: step_field_fixture_js_1.EDIT,
        ...(0, step_field_fixture_js_1.fixed)((0, step_field_fixture_js_1.fieldOf)('ticket_outcome'), 'Skipped'),
    })), /cannot set Outcome/u);
    strict_1.default.match(problemOf((0, step_field_fixture_js_1.stepOf)('Close', {
        link: step_field_fixture_js_1.LINK,
        operation: (0, step_field_fixture_js_1.opOf)('job_action_start'),
        ...(0, step_field_fixture_js_1.today)(closedOn),
    })), /Only a step that edits a record sets a field/u);
});
(0, node_test_1.test)('a list that could never be carried out is refused in words', () => {
    const twice = (0, step_field_fixture_js_1.withFieldSteps)([setsClosedOn, setsClosedOn]);
    strict_1.default.equal(twice.status, 'unsupported');
    // The approval covers the ticket as it is; the field would change it first.
    strict_1.default.match(problemOf({
        kind: 'requireApproval',
        entity: step_field_fixture_js_1.TICKET,
        action: 'Close',
    }, setsClosedOn), /needs an approval cannot also set a field of its own record/u);
    const crew = (0, step_field_fixture_js_1.stepOf)('Close', {
        link: step_field_fixture_js_1.LINK,
        operation: step_field_fixture_js_1.EDIT_JOB,
        ...(0, step_field_fixture_js_1.fixed)((0, step_field_fixture_js_1.fieldOf)('job_crew'), step_field_fixture_js_1.CREW),
    });
    strict_1.default.match(problemOf({
        kind: 'requireApproval',
        entity: 'northstar.app:entity.custom_job',
        action: 'Start',
    }, crew, (0, step_field_fixture_js_1.stepOf)('Close', { link: step_field_fixture_js_1.LINK, operation: (0, step_field_fixture_js_1.opOf)('job_action_start') })), /the approval would no longer fit/u);
    // A design that did not come from the form is held to the same order.
    const design = structuredClone(authored());
    const close = design.stateMachines
        .flatMap((machine) => machine.transitions)
        .find((move) => move.label === 'Close' && move.linkedSteps);
    close.linkedSteps = close.linkedSteps.toReversed();
    strict_1.default.match((0, linked_step_js_1.compiledLinkedSteps)(design).problem.rule, /sets fields first/u);
});
(0, node_test_1.test)('the form and the assistant offer the fields, draft the same step, say it in words and take it off again', () => {
    const offered = target().sets;
    strict_1.default.deepEqual(offered.map(({ linkLabel, fields }) => [
        linkLabel,
        fields.map(({ label }) => label),
    ]), [
        ['', ['Name', 'Closed on', 'Checked', 'Outcome']],
        ['Job', ['Name', 'Crew']],
    ]);
    const choice = {
        kind: 'addLinkedStep',
        entity: step_field_fixture_js_1.TICKET,
        action: 'Close',
        operation: step_field_fixture_js_1.EDIT,
    };
    strict_1.default.throws(() => (0, index_js_1.draftLinkedStep)([target()], choice), /Say which field the step sets/u);
    const step = (0, index_js_1.draftLinkedStep)([target()], { ...choice, ...(0, step_field_fixture_js_1.today)(closedOn) });
    strict_1.default.deepEqual(step, { ...choice, ...(0, step_field_fixture_js_1.today)(closedOn) });
    const sentence = (0, linked_step_js_2.linkedStepSentence)(target(), target().moves.find(({ action }) => action === 'Close'), offered[0], false, undefined, step.setField);
    strict_1.default.match(sentence, /also does “Set Closed on to the day the person confirms” on the Ticket itself/u);
    strict_1.default.match(sentence, /written first, before the action/u);
    const design = authored();
    const removals = (0, linked_step_js_2.linkedStepRemovals)(design).filter(({ action }) => action === 'Close');
    strict_1.default.deepEqual(removals.map(({ operationLabel }) => operationLabel), [
        'Set Closed on to the day the person confirms',
        `Set Crew to “${step_field_fixture_js_1.CREW}”`,
        'Start',
    ]);
    const { fieldId } = removals[0];
    const off = (0, index_js_1.applyCustomizationPatches)(design, [
        (0, linked_step_js_2.draftLinkedStepRemoval)(removals, {
            ...choice,
            remove: true,
            fieldId,
        }),
    ]);
    strict_1.default.equal(off.status, 'applied');
    strict_1.default.deepEqual((0, linked_step_js_2.linkedStepRemovals)(off.authored)
        .filter(({ action }) => action === 'Close')
        .map(({ operationLabel }) => operationLabel), [`Set Crew to “${step_field_fixture_js_1.CREW}”`, 'Start']);
    strict_1.default.equal((0, step_field_fixture_js_1.fieldSteps)((0, step_field_fixture_js_1.fieldStepBefore)()).length, 6);
});
(0, node_test_1.test)('the step sends the value that was read, and the page and the approver read it', () => {
    const set = {
        setField: { fieldId: closedOn, value: { kind: 'today' } },
    };
    const told = {
        stepId: 'northstar.app:linkedstep.custom_ticket_close',
        targetRecordId: 'r',
        targetRevision: 4,
        expect: 'run',
        value: '2026-12-23',
    };
    strict_1.default.deepEqual((0, step_actions_js_1.actionInput)('setField', told, 5, set), {
        recordId: 'r',
        expectedRevision: 5,
        patch: { [closedOn]: '2026-12-23' },
    });
    strict_1.default.equal((0, step_actions_js_1.reviewedValueStands)(set, '2026-12-23'), true);
    strict_1.default.equal((0, step_actions_js_1.reviewedValueStands)(set, undefined), false);
    strict_1.default.equal((0, step_actions_js_1.reviewedValueStands)({}, 'x'), false);
    strict_1.default.equal((0, step_actions_js_1.reviewedValueStands)((0, step_field_fixture_js_1.fixed)(closedOn, '2026-01-01'), '2026-01-02'), false, 'another value than the owner chose');
    const names = {
        kind: 'setField',
        step: 'Edit',
        target: 'this ticket',
        made: null,
        typeLabel: 'Ticket',
        sets: { field: 'Closed on', value: '2026-12-23 (today)' },
    };
    const line = {
        kind: 'action',
        stepId: told.stepId,
        operationId: step_field_fixture_js_1.EDIT,
        targetEntityId: step_field_fixture_js_1.TICKET,
        targetRecordId: 'r',
    };
    strict_1.default.equal((0, step_actions_js_2.stepActionLine)({ ...line, outcome: 'run' }, names), 'This will also set Closed on on this ticket to 2026-12-23 (today), before everything else.');
    strict_1.default.match((0, step_actions_js_2.stepActionLine)({ ...line, outcome: 'refused' }, names), /has no calendar yet/u);
    strict_1.default.equal((0, approval_linked_step_js_1.approvalStepSentence)({
        operationId: step_field_fixture_js_1.EDIT_JOB,
        targetEntityId: 'northstar.app:entity.custom_job',
        access: 'read',
        acts: true,
        targetRecordId: 'r',
        name: 'J-1',
        setField: {
            fieldId: 'f',
            value: { kind: 'fixed', value: step_field_fixture_js_1.CREW },
        },
    }, [], { target: 'Job', state: String, field: () => 'Crew' }), `This action also does “Set Crew to ${step_field_fixture_js_1.CREW}” on Job J-1, in the same confirmation: both are done, or neither. Your approval covers this step and its value.`);
});
