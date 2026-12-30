"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * STEPS-2 (b), (c): a step that posts what an earlier step of the same list
 * made: where it may stand, what is refused in words, what the yes binds, and
 * what the owner, the approver and the person read.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const linked_step_js_1 = require("../../packages/canonical-model/src/linked-step.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const linked_step_js_2 = require("../../packages/customization/src/linked-step.js");
const step_list_words_js_1 = require("../../packages/customization/src/step-list-words.js");
const step_actions_js_1 = require("../../packages/runtime/src/step-actions.js");
const approval_linked_step_js_1 = require("../../packages/runtime/src/approval-linked-step.js");
const move_approval_js_1 = require("../../packages/postgres-provider/src/move-approval.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const step_actions_js_2 = require("../../apps/web/src/step-actions.js");
const step_posting_fixture_js_1 = require("../helpers/step-posting-fixture.js");
const before = (0, step_posting_fixture_js_1.postingBefore)();
const BILL = (0, step_posting_fixture_js_1.billOp)(before);
const design = (steps) => {
    const result = (0, index_js_1.applyCustomizationPatches)(before, steps);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 400));
    return result.authored;
};
const finishOf = (authored) => authored.stateMachines
    .flatMap((machine) => machine.transitions)
    .find((move) => move.label === 'Finish');
/** The refusal of Finish with its stored steps changed by hand. */
const forged = (change) => {
    const authored = structuredClone(design((0, step_posting_fixture_js_1.postingSteps)(before)));
    const finish = finishOf(authored);
    finish.linkedSteps = change(finish.linkedSteps);
    return (0, linked_step_js_1.compiledLinkedSteps)(authored).problem?.rule ?? '';
};
(0, node_test_1.test)('a posting step names the step that makes what it posts, in the owner’s order, and an older runtime refuses it', () => {
    const authored = design([
        (0, step_posting_fixture_js_1.orderStep)('Finish', { operation: BILL }),
        (0, step_posting_fixture_js_1.orderStep)('Finish', { operation: step_posting_fixture_js_1.ISSUE, madeBy: BILL }),
    ]);
    const { problem, moves } = (0, linked_step_js_1.compiledLinkedSteps)(authored);
    strict_1.default.equal(problem, null);
    const [bill, issue] = [...moves.values()][0];
    strict_1.default.equal(issue.madeBy, bill.stepId);
    strict_1.default.equal(issue.relationId, undefined);
    strict_1.default.equal(issue.targetEntityId, 'northstar.app:entity.custom_invoice');
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)(authored).includes(linked_step_js_1.LINKED_STEP_FIELD_OPERATION_READER), 'an older runtime would read a design that posts by a step');
});
(0, node_test_1.test)('a posting step without what it posts is refused in words', () => {
    const orphan = (0, index_js_1.applyCustomizationPatches)(before, [
        (0, step_posting_fixture_js_1.orderStep)('Finish', { operation: step_posting_fixture_js_1.ISSUE, madeBy: BILL }),
    ]);
    strict_1.default.equal(orphan.status, 'refused');
    strict_1.default.match(JSON.stringify(orphan), /Add the step that makes it first/u);
    // Without a maker it would be Issue of nothing in particular.
    strict_1.default.match(forged((steps) => steps.map((step) => {
        const { madeBy, ...rest } = step;
        void madeBy;
        return rest;
    })), /A step makes a slip, a record or an invoice draft/u);
    // Posted before it is made.
    strict_1.default.match(forged((steps) => [steps[0], steps[2], steps[1], ...steps.slice(3)]), /takes from stock the slip that an earlier step/u);
    // The invoice's Issue on the slip.
    strict_1.default.match(forged((steps) => steps.map((step) => step.operationId === step_posting_fixture_js_1.ISSUE
        ? { ...step, madeBy: steps[1].stepId }
        : step)), /with that record’s own action/u);
    // A maker cannot leave while another step posts what it makes.
    const off = (0, index_js_1.applyCustomizationPatches)(design((0, step_posting_fixture_js_1.postingSteps)(before)), [
        (0, step_posting_fixture_js_1.orderStep)('Finish', { operation: step_posting_fixture_js_1.MAKE_SLIP, remove: true }),
    ]);
    strict_1.default.equal(off.status, 'unsupported');
    strict_1.default.match(JSON.stringify(off), /Take that step off first/u);
});
(0, node_test_1.test)('it is offered only where the action makes such a record; the words say whose right, which figures, and that nothing is sent', () => {
    const at = (authored) => (0, index_js_1.linkedStepTargets)(authored).find(({ entityId }) => entityId === step_posting_fixture_js_1.ORDER);
    strict_1.default.equal(at(before).posts, undefined);
    const made = design([(0, step_posting_fixture_js_1.orderStep)('Finish', { operation: BILL })]);
    const target = at(made);
    strict_1.default.deepEqual(target.posts.map(({ operation, madeBy, acts }) => [
        operation,
        madeBy,
        acts,
    ]), [[step_posting_fixture_js_1.ISSUE, BILL, 'issueBill']]);
    const choice = {
        kind: 'addLinkedStep',
        entity: step_posting_fixture_js_1.ORDER,
        action: 'Finish',
        operation: step_posting_fixture_js_1.ISSUE,
        madeBy: BILL,
    };
    const drafted = (0, index_js_1.draftLinkedStep)([target], choice);
    strict_1.default.deepEqual(drafted, choice);
    strict_1.default.throws(() => (0, index_js_1.draftLinkedStep)([target], { ...choice, action: 'Close' }), /Add that step first/u);
    const sentence = (0, linked_step_js_2.linkedStepSentence)(target, target.moves.find(({ action }) => action === 'Finish'), (0, linked_step_js_2.listedSteps)(target).find((step) => (0, linked_step_js_2.isChoice)(step, drafted)));
    strict_1.default.match(sentence, /also does “Issue” on the Invoice that “Bill work order” makes/u);
    strict_1.default.match(sentence, /separate right to issue/u);
    strict_1.default.match(sentence, /Nothing is sent to the customer/u);
    strict_1.default.match(sentence, /exactly those are posted/u);
    strict_1.default.match(sentence, /An automation never does it/u);
    const full = design((0, step_posting_fixture_js_1.postingSteps)(before));
    const finish = finishOf(full);
    const issue = finish.linkedSteps.at(-1);
    const machine = full.stateMachines.find((m) => m.transitions.includes(finish));
    strict_1.default.match((0, step_list_words_js_1.storedActionSentence)(full, machine, finish, issue), /“Issue” on the Invoice that “Bill work order” makes/u);
    const removals = (0, linked_step_js_2.linkedStepRemovals)(full).filter(({ action }) => action === 'Finish');
    const member = (0, linked_step_js_2.draftLinkedStepRemoval)(removals, { ...choice, remove: true });
    const off = (0, index_js_1.applyCustomizationPatches)(full, [member]);
    strict_1.default.equal(off.status, 'applied');
    strict_1.default.equal(finishOf(off.authored).linkedSteps.length, 4);
    strict_1.default.equal(linked_step_js_1.LINKED_STEP_LIMIT, 10);
});
(0, node_test_1.test)('the yes binds every figure, the day and the posted record, and nothing that only the press can know', () => {
    const figures = {
        summary: 'Issue stock effective 23 December 2026, 10:00. Total CAD 5.00.',
        columns: ['Item', 'Quantity'],
        rows: [
            ['Filter', '2'],
            ['Belt', '1'],
        ],
    };
    const read = (0, step_actions_js_1.figuresDigest)(figures, '2026-12-23', 'lines');
    strict_1.default.equal((0, step_actions_js_1.figuresDigest)({
        ...figures,
        summary: figures.summary.replace('10:00', '10:07'),
        rows: figures.rows.toReversed(),
    }, '2026-12-23', 'lines'), read, 'the moment of the press, or the order of new records, is no change');
    for (const [what, digest] of [
        [
            'total',
            (0, step_actions_js_1.figuresDigest)({ ...figures, summary: figures.summary.replace('5.00', '6.00') }, '2026-12-23', 'lines'),
        ],
        [
            'quantity',
            (0, step_actions_js_1.figuresDigest)({ ...figures, rows: [['Filter', '3'], figures.rows[1]] }, '2026-12-23', 'lines'),
        ],
        ['day', (0, step_actions_js_1.figuresDigest)(figures, '2026-12-24', 'lines')],
        ['posted record', (0, step_actions_js_1.figuresDigest)(figures, '2026-12-23', 'other lines')],
    ])
        strict_1.default.notEqual(digest, read, `another ${what} would be posted unread`);
});
(0, node_test_1.test)('an approval covers the figures of what is posted, and an approval of any other list keeps its bytes', () => {
    const step = {
        operationId: step_posting_fixture_js_1.ISSUE,
        stepId: 'northstar.app:linkedstep.x.2',
        targetEntityId: step_posting_fixture_js_1.SLIP,
        time: 'confirmation',
        whenLinkEmpty: 'stop',
        operationKind: 'action',
    };
    const digest = (shown, madeBy) => (0, move_approval_js_1.approvalArgumentsDigest)('move', { recordId: 'r', linkedSteps: [{ stepId: step.stepId, shown }] }, undefined, [{ ...step, ...(madeBy ? { madeBy } : {}) }]);
    strict_1.default.notEqual(digest('a', 'northstar.app:linkedstep.x'), digest('b', 'northstar.app:linkedstep.x'), 'an approval would cover figures nobody read');
    strict_1.default.equal(digest('a'), digest('b'));
});
(0, node_test_1.test)('the person reads the button’s own figures, or that there is nothing to post', () => {
    const line = {
        kind: 'action',
        stepId: 's',
        operationId: step_posting_fixture_js_1.TAKE_SLIP,
        targetEntityId: step_posting_fixture_js_1.SLIP,
        targetRecordId: null,
        madeBy: 'm',
    };
    const names = {
        kind: 'issueBill',
        step: 'Issue',
        target: 'an invoice',
        made: null,
        typeLabel: 'Invoice',
    };
    const said = (0, step_actions_js_2.stepActionLine)({
        ...line,
        outcome: 'run',
        figures: { summary: 'Total CAD 150.50.', columns: [], rows: [] },
    }, names);
    strict_1.default.match(said, /also issue the Invoice \(Issue\): Total CAD 150\.50\./u);
    strict_1.default.match(said, /Exactly these figures are issued, or nothing/u);
    strict_1.default.equal((0, step_actions_js_2.stepActionLine)({ ...line, outcome: 'rule', refusal: (0, step_actions_js_1.nothingToPost)('issueBill', 0) }, names), 'There is no invoice to issue: nothing was billed.');
});
(0, node_test_1.test)('a step dates the invoice the list makes: after it is made, before it is issued, wherever the owner adds it', () => {
    const taxed = design([...(0, step_posting_fixture_js_1.postingSteps)(before), (0, step_posting_fixture_js_1.dateInvoice)(before)]);
    strict_1.default.equal((0, linked_step_js_1.compiledLinkedSteps)(taxed).problem, null);
    const steps = finishOf(taxed).linkedSteps;
    strict_1.default.deepEqual(steps.slice(-3).map(({ operationId }) => operationId), [BILL, step_posting_fixture_js_1.EDIT_INVOICE, step_posting_fixture_js_1.ISSUE]);
    const moved = (order) => {
        const authored = structuredClone(taxed);
        const finish = finishOf(authored);
        finish.linkedSteps = order.map((at) => finish.linkedSteps[at]);
        return (0, linked_step_js_1.compiledLinkedSteps)(authored).problem?.rule ?? '';
    };
    const late = /after the step that makes it, and before the step that posts it/u;
    strict_1.default.match(moved([0, 1, 2, 3, 5, 4]), late);
    strict_1.default.match(moved([0, 1, 2, 4, 3, 5]), late);
    // A slip's fields are the stock engine's.
    const onSlip = structuredClone(taxed);
    const maker = steps.find(({ operationId }) => operationId === step_posting_fixture_js_1.MAKE_SLIP);
    for (const step of finishOf(onSlip).linkedSteps)
        if (step.operationId === step_posting_fixture_js_1.EDIT_INVOICE)
            step.madeBy = maker.stepId;
    strict_1.default.notEqual((0, linked_step_js_1.compiledLinkedSteps)(onSlip).problem, null);
    // Never the number: it is given when the invoice is issued.
    strict_1.default.ok(!(0, linked_step_js_1.settableFields)(taxed, 'northstar.app:entity.custom_invoice').some(({ fieldId }) => fieldId === 'northstar.app:field.custom_invoice_number'));
});
(0, node_test_1.test)('the form and the assistant offer that date only where the invoice is made, and say when it is written', () => {
    const authored = design([
        (0, step_posting_fixture_js_1.orderStep)('Finish', { operation: BILL }),
        (0, step_posting_fixture_js_1.orderStep)('Finish', { operation: step_posting_fixture_js_1.ISSUE, madeBy: BILL }),
    ]);
    const target = (0, index_js_1.linkedStepTargets)(authored).find(({ entityId }) => entityId === step_posting_fixture_js_1.ORDER);
    const choice = {
        kind: 'addLinkedStep',
        entity: step_posting_fixture_js_1.ORDER,
        action: 'Finish',
        operation: step_posting_fixture_js_1.EDIT_INVOICE,
        madeBy: BILL,
        setField: { fieldId: step_posting_fixture_js_1.DOCUMENT_DATE, value: { kind: 'today' } },
    };
    const step = (0, index_js_1.draftLinkedStep)([target], choice);
    const move = target.moves.find(({ action }) => action === 'Finish');
    const said = (0, linked_step_js_2.linkedStepSentence)(target, move, (0, linked_step_js_2.listedSteps)(target).find((one) => (0, linked_step_js_2.isChoice)(one, step)), false, undefined, step.setField);
    strict_1.default.match(said, /“Set Document date to the day the person confirms” on the Invoice that “Bill work order” makes/u);
    strict_1.default.match(said, /written on the new record, before anything of it is posted/u);
    strict_1.default.match(said, /2\. Set Document date.*3\. .*Issue/su);
    strict_1.default.throws(() => (0, index_js_1.draftLinkedStep)([target], { ...choice, action: 'Take' }), /does not do Bill work order|Add that step first/u);
    const removal = (0, linked_step_js_2.draftLinkedStepRemoval)((0, linked_step_js_2.linkedStepRemovals)(design([...(0, step_posting_fixture_js_1.postingSteps)(before), (0, step_posting_fixture_js_1.dateInvoice)(before)])), {
        kind: 'addLinkedStep',
        entity: step_posting_fixture_js_1.ORDER,
        action: 'Finish',
        remove: true,
        operation: step_posting_fixture_js_1.EDIT_INVOICE,
        madeBy: BILL,
        fieldId: step_posting_fixture_js_1.DOCUMENT_DATE,
    });
    const without = (0, index_js_1.applyCustomizationPatches)(before, [
        ...(0, step_posting_fixture_js_1.postingSteps)(before),
        (0, step_posting_fixture_js_1.dateInvoice)(before),
        removal,
    ]);
    strict_1.default.equal(without.status, 'applied', JSON.stringify(without).slice(0, 300));
});
(0, node_test_1.test)('the Customize page: the owner chooses each line of the three forms as it is printed there', async () => {
    let authored = before;
    const choose = async (move, pick, field) => {
        let drafted;
        const service = {
            draft: (member) => {
                drafted = member;
                return Promise.resolve({
                    canonicalDiffDigest: 'c'.repeat(64),
                    patchId: '11111111-1111-4111-8111-111111111111',
                    releaseId: 'r',
                    releaseRoot: 'b'.repeat(64),
                    renderedDigest: 'd'.repeat(64),
                    renderedDiff: 'drafted',
                    revisionId: 'v',
                    reused: false,
                    status: 'drafted',
                });
            },
            status: () => Promise.resolve({
                rollbackAvailable: false,
                activeChain: [],
                activeFence: 1,
                upgrades: [],
                upgradeRefusal: null,
                activeReleaseId: 'r',
                patches: [],
            }),
            targets: () => Promise.resolve((0, index_js_1.customizationTargets)(authored)),
        };
        const url = 'http://local/?customize';
        const { html } = await (0, customize_screen_js_1.renderCustomizeScreen)(service, url, null);
        // The form of this record type with that choice, exactly as posted.
        const found = [...html.matchAll(/<form method="post">.*?<\/form>/gsu)]
            .map(([text]) => text)
            .filter((text) => text.includes(`name="entity" value="${step_posting_fixture_js_1.ORDER}"`) &&
            text.includes(`name="${field}"`))
            .map((form) => ({
            form,
            value: [
                ...form.matchAll(/<option value="([^"]*)"[^>]*>(.*?)</gsu),
            ].find(([, , words]) => pick.test(words))?.[1],
        }))
            .find(({ value }) => value !== undefined);
        strict_1.default.ok(found, `no form offers ${String(pick)}`);
        const { form } = found;
        const hidden = Object.fromEntries([...form.matchAll(/type="hidden" name="([^"]+)" value="([^"]*)"/gu)].map((m) => [m[1], m[2]]));
        const answer = await (0, customize_screen_js_1.renderCustomizeScreen)(service, url, {
            ...hidden,
            move,
            [field]: found.value,
        });
        strict_1.default.equal(answer.statusCode, 200, answer.html);
        const applied = (0, index_js_1.applyCustomizationPatches)(authored, [
            drafted,
        ]);
        strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
        authored = applied.authored;
        return answer.html;
    };
    await choose('Finish', /^Bill work order on the Work order itself/u, 'step');
    const issue = await choose('Finish', /^Issue on the Invoice that Bill work order makes/u, 'step');
    strict_1.default.match(issue, /An automation never does it/u);
    await choose('Finish', /^Document date to the day they confirm, on the Invoice that Bill work order makes/u, 'setField');
    await choose('Finish', /^Closed on to the day they confirm, on the Work order itself/u, 'setField');
    strict_1.default.deepEqual(finishOf(authored).linkedSteps.map(({ operationId }) => operationId), [step_posting_fixture_js_1.EDIT_ORDER, BILL, step_posting_fixture_js_1.EDIT_INVOICE, step_posting_fixture_js_1.ISSUE]);
    strict_1.default.equal((0, linked_step_js_1.compiledLinkedSteps)(authored).problem, null);
});
(0, node_test_1.test)('the approver reads the date the list writes on the invoice it makes, and nothing about a linked record', () => {
    strict_1.default.equal((0, approval_linked_step_js_1.approvalStepSentence)({
        operationId: step_posting_fixture_js_1.EDIT_INVOICE,
        targetEntityId: 'northstar.app:entity.custom_invoice',
        access: 'read',
        acts: true,
        made: true,
        setField: { fieldId: step_posting_fixture_js_1.DOCUMENT_DATE, value: { kind: 'today' } },
    }, [], { target: 'Invoice', state: String, listed: true, field: () => 'Date' }), 'This action also does “Set Date to the day the person confirms” on the Invoice it makes. Your approval covers this step and its value.');
});
