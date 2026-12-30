"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * STEPS-2, review round 1: what the owner, the approver and the person read of
 * a list that issues: for whom and dated when, which date is missing, what the
 * books cannot do in one confirmation, which fields no step may set, and what
 * each refusal asks them to do.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const linked_step_js_1 = require("../../packages/canonical-model/src/linked-step.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const linked_step_js_2 = require("../../packages/customization/src/linked-step.js");
const step_list_words_js_1 = require("../../packages/customization/src/step-list-words.js");
const approval_linked_step_js_1 = require("../../packages/runtime/src/approval-linked-step.js");
const step_actions_js_1 = require("../../packages/runtime/src/step-actions.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const step_actions_js_2 = require("../../apps/web/src/step-actions.js");
const presses_js_1 = require("../../apps/web/src/engine-answers/presses.js");
const record_part_pages_js_1 = require("../helpers/record-part-pages.js");
const docgen_fixture_js_1 = require("../helpers/docgen-fixture.js");
const step_posting_fixture_js_1 = require("../helpers/step-posting-fixture.js");
const [posting, tax] = (0, docgen_fixture_js_1.docgenBillPosting)();
const before = (0, step_posting_fixture_js_1.postingBefore)([tax, posting], { due: true });
const BILL = (0, step_posting_fixture_js_1.billOp)(before);
const field = (local) => `northstar.app:field.custom_${local}`;
const design = (steps, from = before) => {
    const result = (0, index_js_1.applyCustomizationPatches)(from, steps);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 400));
    return result.authored;
};
const targetOf = (authored) => (0, index_js_1.linkedStepTargets)(authored).find(({ entityId }) => entityId === step_posting_fixture_js_1.ORDER);
const UNDATED = /No step of “Finish” dates the Invoice it issues, and the books need its Document date/u;
const TWO = /The books take such a document only by itself, so in a company that books both, “Finish” is refused each time/u;
(0, node_test_1.test)('a list that issues without a date step: the owner reads which step is missing, is offered it, and the approver reads the same', () => {
    const made = design([(0, step_posting_fixture_js_1.orderStep)('Finish', { operation: BILL })]);
    const target = targetOf(made);
    const move = target.moves.find(({ action }) => action === 'Finish');
    const step = (0, linked_step_js_2.draftLinkedStep)([target], {
        kind: 'addLinkedStep',
        entity: step_posting_fixture_js_1.ORDER,
        action: 'Finish',
        operation: step_posting_fixture_js_1.ISSUE,
        madeBy: BILL,
    });
    const choice = (0, linked_step_js_2.listedSteps)(target).find((one) => (0, linked_step_js_2.isChoice)(one, step));
    const said = (0, linked_step_js_2.linkedStepSentence)(target, move, choice);
    strict_1.default.match(said, UNDATED, 'nobody told the owner that no step dates it');
    strict_1.default.match(said, /Also add the step “Set Document date to the day the person confirms” on the Invoice that “Bill work order” makes/u);
    strict_1.default.match(said, /a due date nobody gave stays blank/u);
    // The step that is offered, drafted with it: applied, dated, no warning.
    const date = (0, linked_step_js_2.draftIssueDate)([target], step);
    strict_1.default.deepEqual(date, {
        kind: 'addLinkedStep',
        entity: step_posting_fixture_js_1.ORDER,
        action: 'Finish',
        operation: step_posting_fixture_js_1.EDIT_INVOICE,
        madeBy: BILL,
        setField: { fieldId: step_posting_fixture_js_1.DOCUMENT_DATE, value: { kind: 'today' } },
    });
    strict_1.default.doesNotMatch((0, linked_step_js_2.linkedStepSentence)(target, move, choice, false, undefined, undefined, true), UNDATED);
    const both = design([step, date], made);
    strict_1.default.equal((0, linked_step_js_1.compiledLinkedSteps)(both).problem, null);
    strict_1.default.doesNotMatch((0, step_list_words_js_1.stepListSentences)(made, both).join(' '), UNDATED);
    // A warning, no refusal: an owner who dates drafts by hand may save it.
    const alone = design([step], made);
    strict_1.default.match((0, step_list_words_js_1.stepListSentences)(made, alone).join(' '), UNDATED, 'the approver of the change is not told');
    strict_1.default.equal((0, linked_step_js_2.draftIssueDate)([targetOf(both)], step), null);
    const off = (0, linked_step_js_2.linkedStepRemovals)(both).find(({ fieldId }) => fieldId === step_posting_fixture_js_1.DOCUMENT_DATE);
    strict_1.default.match((0, linked_step_js_2.linkedStepRemovalSentence)(off), /Finish still issues the Invoice, and the books need its date/u);
    // An invoice type that does not post needs no date.
    const plain = (0, step_posting_fixture_js_1.postingBefore)();
    strict_1.default.doesNotMatch((0, step_list_words_js_1.stepListSentences)(plain, design((0, step_posting_fixture_js_1.postingSteps)(plain), plain)).join(' '), UNDATED);
});
(0, node_test_1.test)('parts at their cost and a customer’s invoice go into the books in one list, and nobody is warned; with a credit or a supplier’s bill the owner and the approver read that it cannot be done', () => {
    const costed = (0, step_posting_fixture_js_1.postingBefore)([tax, posting], { costed: true });
    const steps = [...(0, step_posting_fixture_js_1.postingSteps)(costed), (0, step_posting_fixture_js_1.dateInvoice)(costed)];
    const all = design(steps, costed);
    const without = design(steps.filter((one) => one.operation !== step_posting_fixture_js_1.ISSUE), costed);
    /** What both of them read when Issue is of an open item that is `other`. */
    const said = (other) => {
        const as = (authored) => ({
            ...authored,
            openItems: authored.openItems.map((item) => ({
                ...item,
                ...other,
            })),
        });
        const target = targetOf(as(without));
        return [
            (0, step_list_words_js_1.stepListSentences)(costed, as(all)).join(' '),
            (0, linked_step_js_2.linkedStepSentence)(target, target.moves.find(({ action }) => action === 'Finish'), target.posts.find(({ operation }) => operation === step_posting_fixture_js_1.ISSUE)),
        ];
    };
    for (const words of said({}))
        strict_1.default.doesNotMatch(words, TWO);
    for (const other of [
        { direction: 'payable', side: 'credit' },
        { side: 'credit' },
        { credits: {} },
    ])
        for (const words of said(other))
            strict_1.default.match(words, TWO, JSON.stringify(other));
    // The action's own posting rule posts the record too: one more entry.
    const finish = all.stateMachines
        .flatMap(({ transitions }) => transitions)
        .find(({ label }) => label === 'Finish');
    const ruled = (authored) => ({
        ...authored,
        postingRules: [{ postStepId: finish.transitionId }],
    });
    const target = targetOf(ruled(without));
    for (const words of [
        (0, step_list_words_js_1.stepListSentences)(costed, ruled(all)).join(' '),
        (0, linked_step_js_2.linkedStepSentence)(target, target.moves.find(({ action }) => action === 'Finish'), target.posts.find(({ operation }) => operation === step_posting_fixture_js_1.ISSUE)),
    ])
        strict_1.default.match(words, /“Finish” also posts the record itself into the books, by its posting rule\..*“Finish” is refused each time/u);
    // Quantities only: one entry, nothing to warn of.
    strict_1.default.doesNotMatch((0, step_list_words_js_1.stepListSentences)(before, design([...(0, step_posting_fixture_js_1.postingSteps)(before), (0, step_posting_fixture_js_1.dateInvoice)(before)])).join(' '), TWO);
});
(0, node_test_1.test)('no step sets a currency, a tax code or another field that says what a figure means, not even in a design that did not come from the form', () => {
    const offered = (0, linked_step_js_1.settableFields)(design((0, step_posting_fixture_js_1.postingSteps)(before)), 'northstar.app:entity.custom_invoice').map(({ fieldId }) => fieldId);
    strict_1.default.ok(offered.includes(step_posting_fixture_js_1.DOCUMENT_DATE));
    for (const local of ['invoice_currency', 'invoice_number'])
        strict_1.default.ok(!offered.includes(field(local)), `a step may set ${local}: the same digits become other money`);
    strict_1.default.deepEqual((0, linked_step_js_1.settableFields)(before, 'northstar.app:entity.custom_invoice_lines')
        .map(({ fieldId }) => fieldId)
        .filter((id) => /tax_code|posting_role/u.test(id)), []);
    const wrong = (0, index_js_1.applyCustomizationPatches)(before, [
        (0, step_posting_fixture_js_1.orderStep)('Finish', {
            operation: step_posting_fixture_js_1.EDIT_ORDER,
            setField: {
                fieldId: field('work_order_currency'),
                value: { kind: 'fixed', value: 'USD' },
            },
        }),
    ]);
    const said = wrong.status === 'applied'
        ? (0, linked_step_js_1.compiledLinkedSteps)(wrong.authored)
            .problem?.rule
        : JSON.stringify(wrong);
    strict_1.default.match(said ?? 'saved', /never .* a currency, a tax code/u);
});
(0, node_test_1.test)('the Customize form offers the date with the step that issues, ticked, and drafts both in one change', async () => {
    const made = design([(0, step_posting_fixture_js_1.orderStep)('Finish', { operation: BILL })]);
    let drafted = {};
    const service = {
        draft: (member) => {
            drafted = member;
            return Promise.resolve({
                patchId: '11111111-1111-4111-8111-111111111111',
                renderedDiff: 'drafted',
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
        targets: () => Promise.resolve((0, index_js_1.customizationTargets)(made)),
    };
    const url = 'http://local/?customize';
    const { html } = await (0, customize_screen_js_1.renderCustomizeScreen)(service, url, null);
    strict_1.default.match(html, /name="dateIt" value="yes" checked/u);
    const submit = async (more) => (await (0, customize_screen_js_1.renderCustomizeScreen)(service, url, {
        action: 'draft',
        kind: 'addLinkedStep',
        entity: step_posting_fixture_js_1.ORDER,
        move: 'Finish',
        step: ` ${step_posting_fixture_js_1.ISSUE} ${BILL}`,
        ...more,
    })).html;
    strict_1.default.match(await submit({ dateIt: 'yes' }), /This change also sets Document date of the Invoice/u);
    strict_1.default.deepEqual(drafted.patches.map(({ operation }) => operation), [step_posting_fixture_js_1.ISSUE, step_posting_fixture_js_1.EDIT_INVOICE]);
    strict_1.default.match(await submit({}), UNDATED);
    strict_1.default.equal(drafted.kind, 'addLinkedStep');
});
const figures = {
    summary: 'Total CAD 150.00.',
    columns: ['Account'],
    rows: [['1100']],
    day: '2026-12-23',
    issued: {
        customer: 'Acme',
        customerRecord: { entityId: 'c', recordId: 'r' },
        documentDate: '2026-11-28',
        dueDate: '2026-12-12',
    },
};
(0, node_test_1.test)('the customer and both dates are told, an earlier month and a passed due date in words, and what moved is named', () => {
    strict_1.default.equal((0, step_actions_js_1.issuedWords)(figures), 'Customer: Acme. Document date: 2026-11-28. Due date: 2026-12-12. Its document date is before 2026-12-23, the day this was worked out, and in another month: it counts in 2026-11, not in 2026-12. It is already overdue: that due date has passed.');
    const now = {
        ...figures,
        issued: { ...figures.issued, documentDate: '2026-12-23', dueDate: null },
    };
    strict_1.default.equal((0, step_actions_js_1.issuedWords)(now), 'Customer: Acme. Document date: 2026-12-23. No due date.');
    const read = (0, step_actions_js_1.issuedParts)(figures);
    strict_1.default.deepEqual((0, step_actions_js_1.issuedPartsMoved)(read, figures), []);
    strict_1.default.deepEqual((0, step_actions_js_1.issuedPartsMoved)(read, now), ['documentDate', 'dueDate']);
    strict_1.default.match(new step_actions_js_1.StepOutcomeChanged('Issue', now, (0, step_actions_js_1.issuedPartsMoved)(read, now)).message, /nothing was done\. What changed: the document date, the due date\. Now: Total CAD 150\.00\. Customer: Acme\. .*No due date\./u);
    // Each of them is bound: another name, date or day is another digest.
    const digest = (one) => (0, step_actions_js_1.figuresDigest)(one, one.day ?? null, 'posted');
    for (const other of [
        now,
        { ...figures, day: '2026-12-24' },
        { ...figures, issued: { ...figures.issued, customer: 'Other' } },
    ])
        strict_1.default.notEqual(digest(other), digest(figures));
    const said = (0, approval_linked_step_js_1.approvalStepSentence)({
        operationId: step_posting_fixture_js_1.ISSUE,
        targetEntityId: 'i',
        posts: true,
        access: 'read',
        figures,
    }, [{ operationId: step_posting_fixture_js_1.ISSUE, label: 'Issue' }], { target: 'Invoice', state: String });
    strict_1.default.match(said, /Total CAD 150\.00\. Customer: Acme\. Document date/u);
    strict_1.default.match(said, /Its lines could not be shown here/u);
    strict_1.default.match(said, /It holds only for 2026-12-23, the day it was asked in the company: an action confirmed on a later day needs a new approval\./u);
});
(0, node_test_1.test)('each refusal of Issue inside a list says what to do, and none opens a record that the list gave back', () => {
    const names = {
        kind: 'issueBill',
        step: 'Issue',
        typeLabel: 'Invoice',
        press: { action: 'Finish', record: 'work order', instead: [] },
        inList: { maker: 'Bill work order', dated: false },
    };
    const engine = (message) => Object.assign(new Error(message), { code: 'P0001' });
    for (const [message, said] of [
        ['openItemPost.documentDateMissing', /no document date.*in Customize/u],
        ['openItemPost.forwardDate', /after today.*Correct the date/u],
        [
            'ledger.closedBooks: 2026-11-30',
            /closed through 2026-11-30.*open the period/u,
        ],
        ['ledger.beforeBooksStart', /before the day the books start/u],
        ['ledger.accountInactive', /needs an active account/u],
        [
            'ledger.unmappedRole: northstar.ledger:role.tax_payable ca.gst',
            /account is set up for the tax ca\.gst/u,
        ],
        [
            'ledger.unmappedRole: northstar.ledger:role.revenue ',
            /No account is set up for this posting/u,
        ],
        ['ledger.oneEntryPerTransaction', /these two only one at a time/u],
        ['openItem.lineTaxCodeMissing', /has no tax code/u],
        ['openItem.somethingElse', /do the steps one by one: “Bill work order”/u],
    ]) {
        const words = (0, step_actions_js_2.stepActionRefusal)(engine(message), names);
        strict_1.default.match(words, said, message);
        strict_1.default.match(words, /^Nothing was done\. /u);
        strict_1.default.doesNotMatch(words, /Open the record and choose|openItem|ledger\./u, 'the person is sent to a record that is not there');
    }
});
(0, node_test_1.test)('nothing to take, or nothing to bill: the form says it when the step is added, and the refusal names the button that leads on', () => {
    const target = targetOf(before);
    const move = target.moves.find(({ action }) => action === 'Finish');
    const told = (operation) => (0, linked_step_js_2.linkedStepSentence)(target, move, target.steps.find((one) => one.operation === operation));
    strict_1.default.match(told(step_posting_fixture_js_1.MAKE_SLIP), /a Work order without parts, or whose parts were all taken by hand, cannot be moved by it, and needs another action/u);
    strict_1.default.match(told(BILL), /a Work order that was already billed by hand cannot be moved by it, and needs another action/u);
    const refused = (kind, error, instead) => (0, step_actions_js_2.stepActionRefusal)(error, {
        kind,
        step: 'Take',
        typeLabel: 'Work order',
        press: { action: 'Finish', record: 'work order', instead },
    });
    const take = Object.assign(new Error('Nothing on this record is left to take from stock.'), { name: 'LineStockDraftRefusal' });
    strict_1.default.match(refused('makeSlip', take, [{ label: 'Write off', leaves: 'bill' }]), /“Finish” also takes parts, so nothing of it was done: .* put that slip back and press “Finish” again\. Or press “Write off”, which leads to the same stage without it; it does not bill either\./u);
    const bill = Object.assign(new Error('Nothing new to bill on J-1.'), {
        code: 'SEMANTIC_OPERATION_INPUT_INVALID',
    });
    strict_1.default.match(refused('billLines', bill, []), /“Finish” also bills, .* No other action that you may press leads to the stage of “Finish”: ask whoever may change the application/u);
});
(0, node_test_1.test)('a job whose lines are all free has a way on, and an approver who sees no lines is told why', () => {
    const free = Object.assign(new Error('Every line on J-1 is 0.00 or blank; nothing was billed.'), { code: 'SEMANTIC_OPERATION_INPUT_INVALID' });
    strict_1.default.match((0, step_actions_js_2.stepActionRefusal)(free, {
        kind: 'billLines',
        step: 'Bill work order',
        typeLabel: 'Work order',
        press: {
            action: 'Finish',
            record: 'work order',
            instead: [{ label: 'Write off', leaves: 'take' }],
        },
    }), /give its line an amount and press “Finish” again\. Or press “Write off”, which leads to the same stage without it; it takes no parts either\./u);
    const said = (lines) => (0, approval_linked_step_js_1.approvalStepSentence)({
        operationId: step_posting_fixture_js_1.ISSUE,
        targetEntityId: 'i',
        posts: true,
        access: 'read',
        figures: { ...figures, ...(lines ? { lines } : {}) },
    }, [{ operationId: step_posting_fixture_js_1.ISSUE, label: 'Issue' }], { target: 'Invoice', state: String });
    strict_1.default.match(said({ tables: [], queryIds: [] }), /Its lines are not shown here: the page of that record has no table of them/u);
    strict_1.default.doesNotMatch(said({
        tables: [{ title: 'Lines', columns: ['Item'], rows: [['A']] }],
        queryIds: [],
    }), /Its lines/u);
});
const undoHtml = (postings) => (0, record_part_pages_js_1.drawnByDefault)([(0, presses_js_1.undoAnswer)(postings)]);
(0, node_test_1.test)('how to undo it names what was posted, the last one first, and is silent when nothing of it stands', () => {
    strict_1.default.equal((0, presses_js_1.undoAnswer)([]), null);
    strict_1.default.match(undoHtml([
        {
            action: 'Finish',
            posted: [
                { kind: 'taken', type: 'Slip', name: 'S-1' },
                { kind: 'issued', type: 'Invoice', name: null },
            ],
        },
    ]), /<h2>How to undo it<\/h2>.*<p>1\. Void the invoice you cannot see, on its own page, or credit it\.<\/p><p>2\. Put the parts back that are still out, from the Slip S-1\.<\/p>/u);
    // LOST-UNIT-1B: where the owner made an action that takes it all back.
    strict_1.default.match(undoHtml([
        {
            action: 'Finish',
            takenBackBy: 'Reopen',
            posted: [{ kind: 'taken', type: 'Slip', name: 'S-1' }],
        },
    ]), /“Reopen” takes all of it back at once\./u);
});
