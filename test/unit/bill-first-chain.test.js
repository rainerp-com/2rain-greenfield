"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BILL-FIRST-1: what a supplier sent, its order, the arrival and the bill in one
 * press, set up in Customize alone; and the lists that could never finish, which
 * are refused where they are designed.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const step_list_words_js_1 = require("../../packages/customization/src/step-list-words.js");
const bill_first_design_js_1 = require("../helpers/bill-first-design.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const base = (0, bill_first_design_js_1.billFirstDesign)();
const listOf = (design, label = 'Book it') => design.stateMachines
    .flatMap(({ transitions }) => transitions)
    .find((one) => one.label === label).linkedSteps;
(0, node_test_1.default)('the nine steps of “Book it” are chosen one after another, and compile', () => {
    const design = (0, bill_first_design_js_1.bookIt)(base);
    const steps = listOf(design);
    strict_1.default.deepEqual(steps.map(({ operationId }) => operationId), bill_first_design_js_1.BOOK_IT.map(({ operation }) => (0, bill_first_design_js_1.id)('operation', operation)));
    const { compiled } = (0, bill_first_design_js_1.application)(design);
    strict_1.default.ok(compiled);
    // Whoever approves it is not told that the bill cannot stand beside its goods.
    const words = (0, step_list_words_js_1.stepListSentences)(base, design).join(' ');
    strict_1.default.match(words, /“Book it” on a Reed papers does 9 steps/u);
    strict_1.default.doesNotMatch(words, /journal entr/u);
});
(0, node_test_1.default)('no action takes back one that moved goods by a document', () => {
    const design = (0, part_for_record_designs_js_1.changed)((0, bill_first_design_js_1.bookIt)(base), {
        kind: 'extendLifecycle',
        entity: (0, bill_first_design_js_1.id)('entity', bill_first_design_js_1.R.paper),
        states: [],
        transitions: [{ label: 'Undo all', from: 'Booked', to: 'Checked' }],
    });
    const offered = (0, index_js_1.linkedStepTargets)(design).find(({ entityId }) => entityId === (0, bill_first_design_js_1.id)('entity', bill_first_design_js_1.R.paper));
    strict_1.default.doesNotMatch(JSON.stringify(offered), /Take back Book it/u);
    // Nor does the compiler take it, whoever drafts it.
    strict_1.default.throws(() => (0, bill_first_design_js_1.application)((0, part_for_record_designs_js_1.changed)(design, {
        kind: 'addLinkedStep',
        entity: (0, bill_first_design_js_1.id)('entity', bill_first_design_js_1.R.paper),
        action: 'Undo all',
        operation: (0, bill_first_design_js_1.id)('operation', `${bill_first_design_js_1.R.paper}_action_book_it`),
        undoes: `northstar.app:transition.${bill_first_design_js_1.R.paper}_book_it`,
    })), /does not take back|void the bill, then send the goods back/u);
});
(0, node_test_1.default)('lists that could never finish are refused in the form', () => {
    const refused = (steps, words) => strict_1.default.throws(() => (0, bill_first_design_js_1.bookIt)(base, steps), words);
    const [order, open, arrival, day, ready, receive, bill, , issue] = bill_first_design_js_1.BOOK_IT;
    // Not moved to the stage in which its button works.
    refused([order, open, arrival, { ...open, operation: `${bill_first_design_js_1.R.order}_action_open` }], /already does|only once/u);
    // The day after the goods are in, and a second arrival out of one.
    refused([order, open, arrival, ready, receive, receive], /already does/u);
    refused([arrival], /Add that step first|Choose one of the listed steps/u);
    // Its day is put before what needs it, wherever it is added.
    strict_1.default.deepEqual(listOf((0, bill_first_design_js_1.bookIt)(base, [order, open, arrival, ready, receive, day])).map(({ operationId }) => operationId), [order, open, arrival, day, ready, receive].map(({ operation }) => (0, bill_first_design_js_1.id)('operation', operation)));
    void [bill, issue];
});
(0, node_test_1.default)('nothing of it is offered on a record that is not made', () => {
    const targets = (0, index_js_1.linkedStepTargets)(base).find(({ entityId }) => entityId === (0, bill_first_design_js_1.id)('entity', bill_first_design_js_1.R.paper));
    strict_1.default.equal(targets.posts, undefined);
});
