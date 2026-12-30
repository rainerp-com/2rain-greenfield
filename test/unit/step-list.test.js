"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * STEPS-1 (b), (d): an action does a short list of steps. What a list may be,
 * what is stored, what an older runtime may not read, and the words the owner,
 * the approver of the design and the assistant read.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const merged_steps_js_1 = require("../../packages/canonical-model/src/merged-steps.js");
const node_test_1 = require("node:test");
const linked_step_js_1 = require("../../packages/canonical-model/src/linked-step.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const linked_step_js_2 = require("../../packages/customization/src/linked-step.js");
const step_list_words_js_1 = require("../../packages/customization/src/step-list-words.js");
const linked_step_review_js_1 = require("../../apps/web/src/linked-step-review.js");
const linked_move_fixture_js_1 = require("../helpers/linked-move-fixture.js");
const linked_step_fixture_js_1 = require("../helpers/linked-step-fixture.js");
const step_list_fixture_js_1 = require("../helpers/step-list-fixture.js");
const jobLink = (0, step_list_fixture_js_1.hostLink)('delivery', 'job');
const problemOf = (...steps) => (0, linked_step_js_1.compiledLinkedSteps)((0, step_list_fixture_js_1.stepListAuthored)(steps.map((each) => (0, step_list_fixture_js_1.step)(...each)))).problem?.rule;
(0, node_test_1.test)('a list keeps the owner’s order, its first step keeps its ID, and rides rung 191', () => {
    const authored = (0, step_list_fixture_js_1.stepListAuthored)();
    const compiled = (0, linked_step_js_1.compiledLinkedSteps)(authored);
    strict_1.default.equal(compiled.problem, null);
    strict_1.default.deepEqual(compiled.moves
        .get((0, step_list_fixture_js_1.completeOf)('delivery'))
        .map((s) => [s.stepId.split('.').slice(2).join('.'), s.operationId]), [
        ['custom_delivery_complete', linked_step_fixture_js_1.handOverOp],
        ['custom_delivery_complete.2.move', linked_move_fixture_js_1.sendOutOp],
        ['custom_delivery_complete.3.move', step_list_fixture_js_1.startJobOp],
    ]);
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)(authored).includes(linked_step_js_1.LINKED_STEP_LIST_OPERATION_READER), 'an older runtime would read a design with a list');
    strict_1.default.ok((0, step_list_fixture_js_1.stepListRelease)());
    strict_1.default.equal((0, linked_step_js_1.declaresStepList)((0, merged_steps_js_1.mergedSteps)(authored)), true);
    strict_1.default.equal((0, linked_step_js_1.declaresStepList)((0, merged_steps_js_1.mergedSteps)((0, linked_step_fixture_js_1.linkedStepAuthored)())), false, 'one step stored as before asks for nothing new');
});
(0, node_test_1.test)('a list is refused in words where it could never be carried out', () => {
    strict_1.default.equal(problemOf([linked_step_fixture_js_1.deliveryId, linked_step_fixture_js_1.deliveryVisit, linked_move_fixture_js_1.sendOutOp], [linked_step_fixture_js_1.deliveryId, linked_step_fixture_js_1.deliveryVisit, linked_step_fixture_js_1.handOverOp]), 'A list of steps hands over or takes back before it moves the same linked record.');
    strict_1.default.equal(problemOf([linked_step_fixture_js_1.deliveryId, linked_step_fixture_js_1.deliveryVisit, linked_move_fixture_js_1.sendOutOp], [
        linked_step_fixture_js_1.deliveryId,
        linked_step_fixture_js_1.deliveryVisit,
        'northstar.app:operation.custom_visit_action_return_order',
    ]), 'A list of steps moves a linked record only once.');
    strict_1.default.equal(problemOf([linked_step_fixture_js_1.deliveryId, linked_step_fixture_js_1.deliveryVisit, linked_step_fixture_js_1.handOverOp, 'goOn']), 'Only a move of a linked record may stay undone when it is refused.');
    const twice = (0, index_js_1.applyCustomizationPatches)((0, linked_step_fixture_js_1.linkedStepBase)(), [
        ...(0, step_list_fixture_js_1.stepListBefore)(),
        (0, step_list_fixture_js_1.step)(linked_step_fixture_js_1.deliveryId, jobLink, step_list_fixture_js_1.startJobOp),
        (0, step_list_fixture_js_1.step)(linked_step_fixture_js_1.deliveryId, jobLink, step_list_fixture_js_1.startJobOp),
    ]);
    strict_1.default.equal(twice.status, 'unsupported');
    // The compiler says the same of a design that did not come from the form.
    const forged = (0, step_list_fixture_js_1.stepListAuthored)([(0, step_list_fixture_js_1.step)(linked_step_fixture_js_1.deliveryId, jobLink, step_list_fixture_js_1.startJobOp)]);
    const transition = forged.stateMachines.find((m) => m.entity.targetId === linked_step_fixture_js_1.deliveryId).transitions;
    const [only] = transition[0].linkedSteps;
    transition[0].linkedSteps = [
        only,
        { ...only, stepId: `${String(only.stepId)}.x` },
    ];
    strict_1.default.equal((0, linked_step_js_1.compiledLinkedSteps)(forged).problem?.rule, 'A list of steps does the same action on the same record only once.');
});
(0, node_test_1.test)('taking one step off a list names it, and the others stay', () => {
    const base = (0, linked_step_fixture_js_1.linkedStepBase)();
    const before = [
        ...(0, step_list_fixture_js_1.stepListBefore)(base),
        (0, step_list_fixture_js_1.step)(linked_step_fixture_js_1.deliveryId, linked_step_fixture_js_1.deliveryVisit, linked_step_fixture_js_1.handOverOp),
        (0, step_list_fixture_js_1.step)(linked_step_fixture_js_1.deliveryId, jobLink, step_list_fixture_js_1.startJobOp),
    ];
    const off = (which) => (0, index_js_1.applyCustomizationPatches)(base, [
        ...before,
        {
            kind: 'addLinkedStep',
            entity: linked_step_fixture_js_1.deliveryId,
            action: 'Complete',
            remove: true,
            ...which,
        },
    ]);
    strict_1.default.notEqual(off({}).status, 'applied', 'which one was not asked');
    const left = off({ link: linked_step_fixture_js_1.deliveryVisit, operation: linked_step_fixture_js_1.handOverOp });
    strict_1.default.equal(left.status, 'applied', JSON.stringify(left).slice(0, 300));
    const authored = left.authored;
    strict_1.default.deepEqual((0, linked_step_js_1.compiledLinkedSteps)(authored)
        .moves.get((0, step_list_fixture_js_1.completeOf)('delivery'))
        .map((s) => s.operationId), [step_list_fixture_js_1.startJobOp]);
    const whole = (0, index_js_1.applyCustomizationPatches)(base, before);
    const removals = (0, linked_step_js_2.linkedStepRemovals)(whole.authored);
    strict_1.default.throws(() => (0, linked_step_js_2.draftLinkedStepRemoval)(removals, {
        kind: 'addLinkedStep',
        entity: linked_step_fixture_js_1.deliveryId,
        action: 'Complete',
        remove: true,
    }), /Complete does 2 steps\. Say which one to take off: Hand over Rental unit on the Visit, Start on the Job\./u);
    strict_1.default.deepEqual((0, linked_step_js_2.draftLinkedStepRemoval)(removals, {
        kind: 'addLinkedStep',
        entity: linked_step_fixture_js_1.deliveryId,
        action: 'Complete',
        remove: true,
        link: jobLink,
        operation: step_list_fixture_js_1.startJobOp,
    }), {
        kind: 'addLinkedStep',
        entity: linked_step_fixture_js_1.deliveryId,
        action: 'Complete',
        remove: true,
        link: jobLink,
        operation: step_list_fixture_js_1.startJobOp,
    });
});
(0, node_test_1.test)('the form and the assistant offer a further step, and only a move may stay undone', () => {
    const targets = (0, linked_step_js_2.linkedStepTargets)((0, step_list_fixture_js_1.stepListAuthored)([(0, step_list_fixture_js_1.step)(linked_step_fixture_js_1.deliveryId, linked_step_fixture_js_1.deliveryVisit, linked_step_fixture_js_1.handOverOp)]));
    const target = targets.find((t) => t.entityId === linked_step_fixture_js_1.deliveryId);
    strict_1.default.deepEqual(target.moves[0].does, [
        {
            link: linked_step_fixture_js_1.deliveryVisit,
            operation: linked_step_fixture_js_1.handOverOp,
            words: 'Hand over Rental unit on the Visit',
            facts: {
                link: linked_step_fixture_js_1.deliveryVisit,
                operation: linked_step_fixture_js_1.handOverOp,
                family: 'booking',
            },
        },
    ]);
    const draft = (more) => (0, linked_step_js_2.draftLinkedStep)(targets, {
        kind: 'addLinkedStep',
        entity: linked_step_fixture_js_1.deliveryId,
        action: 'Complete',
        ...more,
    });
    strict_1.default.throws(() => draft({ link: linked_step_fixture_js_1.deliveryVisit, operation: linked_step_fixture_js_1.handOverOp }), /already does Hand over/u);
    const member = draft({
        link: jobLink,
        operation: step_list_fixture_js_1.startJobOp,
        whenRefused: 'goOn',
    });
    strict_1.default.equal(member.whenRefused, 'goOn');
    const sentence = (0, linked_step_js_2.linkedStepSentence)(target, target.moves[0], target.steps.find((s) => s.operation === step_list_fixture_js_1.startJobOp), false, 'goOn');
    strict_1.default.match(sentence, /does 2 steps in this order: 1\. Hand over Rental unit on the Visit; 2\. Start on the Job \(may stay undone\)\. Everything else is done together, or none of it\./u);
    strict_1.default.ok(sentence.includes((0, step_list_words_js_1.goesOnSentence)('Delivery', 'Job', 'Start')));
    strict_1.default.throws(() => (0, linked_step_js_2.draftLinkedStep)((0, linked_step_js_2.linkedStepTargets)((0, step_list_fixture_js_1.stepListAuthored)([])), {
        kind: 'addLinkedStep',
        entity: linked_step_fixture_js_1.deliveryId,
        action: 'Complete',
        link: linked_step_fixture_js_1.deliveryVisit,
        operation: linked_step_fixture_js_1.handOverOp,
        whenRefused: 'goOn',
    }), /only a move of a linked record may stay undone/u);
});
(0, node_test_1.test)('whoever approves the design reads the whole list, also when only its order changed', () => {
    const list = (...steps) => (0, step_list_fixture_js_1.stepListAuthored)(steps.map((each) => (0, step_list_fixture_js_1.step)(...each)));
    const one = [
        (0, step_list_fixture_js_1.hostId)('check'),
        (0, step_list_fixture_js_1.hostLink)('check', 'job'),
        step_list_fixture_js_1.startJobOp,
        'goOn',
    ];
    const two = [
        (0, step_list_fixture_js_1.hostId)('check'),
        (0, step_list_fixture_js_1.hostLink)('check', 'visit'),
        linked_move_fixture_js_1.sendOutOp,
    ];
    strict_1.default.deepEqual((0, step_list_words_js_1.stepListSentences)(list(one), list(one, two)), [
        '“Complete” on a Check does 2 steps in this order: 1. “Start” on the Job its “Job” link names (may stay undone); 2. “Send out” on the Visit its “Visit” link names. Everything else is done together, or none of it.',
    ]);
    strict_1.default.deepEqual((0, step_list_words_js_1.stepListSentences)(list(one, two), list(one, two)), []);
    strict_1.default.match((0, step_list_words_js_1.stepListSentences)(list(one, two), list(two, one))[0], /1\. “Send out”.*2\. “Start”/u);
    strict_1.default.ok(step_list_fixture_js_1.jobId);
});
(0, node_test_1.test)('the review numbers the steps in the order they run, and says what stays undone', () => {
    const names = (target, stepLabel) => ({
        step: stepLabel,
        target,
        targetName: 'X-1',
        state: (state) => String(state ?? 'unknown'),
    });
    const line = {
        kind: 'move',
        operationId: step_list_fixture_js_1.startJobOp,
        targetEntityId: step_list_fixture_js_1.jobId,
        targetRecordId: 'j',
        fromStateId: 'Waiting',
        toStateId: 'Started',
    };
    const review = {
        recordId: 'r',
        expectedRevision: 1,
        lines: [],
        order: ['b', 'a'],
        moveLines: [
            { ...line, stepId: 'a', outcome: 'move', currentStateId: 'Waiting' },
            {
                ...line,
                stepId: 'b',
                outcome: 'wrongState',
                currentStateId: 'Started',
                whenRefused: 'goOn',
            },
        ],
        linkedSteps: [],
    };
    const { text } = (0, linked_step_review_js_1.linkedStepSummary)(review, () => strict_1.default.fail('no booking line'), () => names('Job', 'Start'));
    strict_1.default.match(text, /^1\. Job X-1 will not be moved to Started \(Start\): it is Started\. This action goes on without that step\. 2\. This will also move Job X-1 .* Everything else is done together, or none of it\.$/u);
    // Without such a step it is the whole list.
    strict_1.default.match((0, linked_step_review_js_1.linkedStepSummary)({
        ...review,
        moveLines: [
            review.moveLines[0],
            { ...review.moveLines[0], stepId: 'b' },
        ],
    }, () => strict_1.default.fail('no booking line'), () => names('Job', 'Start')).text, / All of it is done together, or none of it\.$/u);
});
