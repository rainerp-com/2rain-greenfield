"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.postingSteps = exports.settleSteps = exports.orderStep = exports.billOp = exports.dateInvoice = exports.DOCUMENT_DATE = exports.EDIT_INVOICE = exports.DUE_DATE = exports.EDIT_ORDER = exports.ISSUE = exports.SLIP_LINES = exports.SLIP = exports.TAKE_SLIP = exports.MAKE_SLIP = exports.CLOSED_ON = exports.LINES = exports.ORDER = void 0;
exports.postingBefore = postingBefore;
exports.withFollowUp = withFollowUp;
exports.postingRelease = postingRelease;
/**
 * STEPS-2 (b), (c): one installed release in which one press finishes a job.
 * A Work order whose lines name a part, a quantity and an amount takes its
 * parts from stock and is billed onto an Invoice. Every piece goes through the
 * Customize members; the words are of the tests only.
 *   Work order  Finish  1. set Closed on to today, 2. make the slip, 3. take
 *                       it, 4. bill the lines, 5. issue the invoice
 *               Take    1. make the slip, 2. take it; needs an approval
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const line_stock_js_1 = require("../../packages/customization/src/line-stock.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const cost_home_designs_js_1 = require("./cost-home-designs.js");
const docgen_fixture_js_1 = require("./docgen-fixture.js");
const line_stock_fixture_js_1 = require("./line-stock-fixture.js");
const linked_step_fixture_js_1 = require("./linked-step-fixture.js");
const step_edges_fixture_js_1 = require("./step-edges-fixture.js");
const id = (kind, local) => `northstar.app:${kind}.custom_${local}`;
exports.ORDER = docgen_fixture_js_1.DOCGEN_BILL.order;
exports.LINES = docgen_fixture_js_1.DOCGEN_BILL.orderLines;
exports.CLOSED_ON = id('field', 'work_order_closed_on');
exports.MAKE_SLIP = id('operation', 'work_order_lines_stock_draft_take');
exports.TAKE_SLIP = id('operation', 'work_order_lines_stock_slip_take');
exports.SLIP = id('entity', 'work_order_lines_stock_slip');
exports.SLIP_LINES = id('entity', 'work_order_lines_stock_slip_lines');
exports.ISSUE = id('operation', 'invoice_action_issue');
exports.EDIT_ORDER = id('operation', 'work_order_update');
exports.DUE_DATE = id('field', 'invoice_due_on');
/**
 * Everything but the steps; `more` comes after the invoice is declared.
 * `due`: the invoice has a due date. `costed`: each slip is posted at its cost.
 * `ways`: Take also works while the order is open; Write off, another way to Done, which does nothing else; and Settle,
 * which needs an approval, bills and issues (`settleSteps`). `untaxed`: `more` declares neither a tax nor a line's account.
 * `late`: parts are also taken and put back while the order is Closed.
 */
function postingBefore(more = [], { due = false, costed = false, ways = false, untaxed = false, late = false, } = {}) {
    const start = (0, linked_step_fixture_js_1.linkedStepBase)();
    // Slips at their cost need a record that brings goods in at one.
    const base = costed && !(0, line_stock_js_1.takesAtCost)(start)
        ? (0, cost_home_designs_js_1.withDeliveries)((0, cost_home_designs_js_1.withPurchases)(start))
        : start;
    const types = (0, docgen_fixture_js_1.docgenBillTypes)().patches.map((patch) => {
        const row = patch;
        if (due && row.kind === 'addRecordType' && row.label === 'Invoice')
            return {
                ...row,
                fields: [...row.fields, { label: 'Due on', type: 'date' }],
            };
        if (due && row.kind === 'declareOpenItem')
            return { ...row, dueDateField: exports.DUE_DATE };
        if (row.kind === 'addLineTable' && row.entity === exports.ORDER)
            return {
                ...row,
                fields: [
                    ...row.fields,
                    { label: 'Qty', type: 'decimal', scale: 2 },
                ],
            };
        if (row.kind === 'addRecordType' && row.label === 'Work order')
            return {
                ...row,
                fields: [
                    ...row.fields,
                    { label: 'Closed on', type: 'date' },
                ],
            };
        if (row.kind === 'declareLifecycle' && row.entity === exports.ORDER)
            return {
                ...row,
                states: [
                    ...row.states,
                    { label: 'Taken' },
                    ...(ways ? [{ label: 'Settled' }] : []),
                ],
                transitions: [
                    ...row.transitions,
                    { label: 'Take', from: 'Open', to: 'Taken' },
                    ...(ways
                        ? [
                            { label: 'Write off', from: 'Open', to: 'Done' },
                            { label: 'Settle', from: 'Open', to: 'Settled' },
                        ]
                        : []),
                ],
            };
        return row;
    });
    const plain = (0, docgen_fixture_js_1.billWorkOrder)();
    // Lines are billed, and stay billed, where Settle leads to.
    const settled = ways ? [id('state', 'work_order_settled')] : [];
    const bill = {
        ...plain,
        gate: {
            states: [...plain.gate.states, ...settled],
        },
        target: {
            ...plain.target,
            holdStates: [
                ...plain.target.holdStates,
                ...settled,
            ],
        },
    };
    // With `ways`, parts can be taken by hand while the order is open.
    const closed = late ? [id('state', 'work_order_closed')] : [];
    const early = ways ? [id('state', 'work_order_open')] : [];
    const target = bill.target;
    const { role, taxCode, ...billed } = target.lines;
    void role;
    void taxCode;
    const result = (0, index_js_1.applyCustomizationPatches)(base, [
        ...types,
        {
            kind: 'addLink',
            entity: exports.ORDER,
            label: 'Take from',
            target: 'northstar.app:entity.location',
        },
        {
            kind: 'addLink',
            entity: exports.LINES,
            label: 'Item',
            target: 'northstar.app:entity.item',
        },
        { kind: 'requireApproval', entity: exports.ORDER, action: 'Take' },
        ...(ways
            ? [{ kind: 'requireApproval', entity: exports.ORDER, action: 'Settle' }]
            : []),
        (0, line_stock_fixture_js_1.parse)({
            kind: 'declareLineStock',
            schemaVersion: 'v6',
            recordType: exports.ORDER,
            lines: docgen_fixture_js_1.DOCGEN_BILL.orderLinesParent,
            noun: 'parts',
            item: id('relation', 'work_order_lines_item'),
            quantity: id('field', 'work_order_lines_qty'),
            location: { on: 'header', link: id('relation', 'work_order_take_from') },
            take: {
                when: 'button',
                inStates: [
                    ...early,
                    id('state', 'work_order_taken'),
                    id('state', 'work_order_done'),
                    ...closed,
                ],
            },
            costing: costed ? 'withCost' : 'quantityOnly',
            // Taken needs an approval; Done does not, and the owner says so.
            beforeApproval: {
                take: [...early, id('state', 'work_order_done'), ...closed],
                hold: [],
            },
        }),
        ...more,
        {
            ...bill,
            target: {
                ...target,
                lines: more.length && !untaxed ? target.lines : billed,
            },
        },
    ]);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
    const authored = result.authored;
    authored.package = base.package;
    return authored;
}
exports.EDIT_INVOICE = id('operation', 'invoice_update');
exports.DOCUMENT_DATE = id('field', 'invoice_document_date');
/** The invoice is dated the day it is issued: a taxed one needs a date. */
const dateInvoice = (before) => (0, exports.orderStep)('Finish', {
    operation: exports.EDIT_INVOICE,
    madeBy: (0, exports.billOp)(before),
    setField: { fieldId: exports.DOCUMENT_DATE, value: { kind: 'today' } },
});
exports.dateInvoice = dateInvoice;
const billOp = (before) => (0, step_edges_fixture_js_1.buttonOf)(before, 'Bill work order');
exports.billOp = billOp;
const orderStep = (action, more) => ({
    kind: 'addLinkedStep',
    entity: exports.ORDER,
    action,
    ...more,
});
exports.orderStep = orderStep;
/** Settle: bills the lines and issues the invoice, after an approval. */
const settleSteps = (before) => [
    (0, exports.orderStep)('Settle', { operation: (0, exports.billOp)(before) }),
    (0, exports.orderStep)('Settle', { operation: exports.ISSUE, madeBy: (0, exports.billOp)(before) }),
];
exports.settleSteps = settleSteps;
/**
 * LEDGER-ENTRIES-1: Write off takes the parts, bills, dates and issues as
 * Finish does, and also makes a Follow up that names the client and, on its
 * lines, each item of the job. The design with that button, and the steps.
 */
function withFollowUp(before) {
    const FOLLOW = id('entity', 'follow_up');
    const result = (0, index_js_1.applyCustomizationPatches)(before, [
        {
            kind: 'addRecordType',
            label: 'Follow up',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text' }],
        },
        { kind: 'addLink', entity: FOLLOW, label: 'Job', target: exports.ORDER },
        {
            kind: 'addLink',
            entity: FOLLOW,
            label: 'Client',
            target: docgen_fixture_js_1.DOCGEN_BILL.client,
        },
        ...[exports.ORDER, FOLLOW].map((entity) => ({
            kind: 'addLink',
            entity,
            label: 'Spare',
            target: 'northstar.app:entity.item',
        })),
        {
            kind: 'addLineTable',
            entity: FOLLOW,
            label: 'Lines',
            fields: [{ label: 'Part', type: 'text' }],
        },
        {
            kind: 'addLink',
            entity: id('entity', 'follow_up_lines'),
            label: 'Item',
            target: 'northstar.app:entity.item',
        },
        {
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: 'Make follow up',
            source: exports.ORDER,
            target: {
                kind: 'create',
                entity: FOLLOW,
                backLink: id('relation', 'follow_up_job'),
                header: [
                    {
                        from: id('field', 'work_order_name'),
                        to: id('field', 'follow_up_name'),
                    },
                    {
                        from: id('relation', 'work_order_client'),
                        to: id('relation', 'follow_up_client'),
                    },
                    {
                        from: id('relation', 'work_order_spare'),
                        to: id('relation', 'follow_up_spare'),
                    },
                ],
                lines: {
                    from: docgen_fixture_js_1.DOCGEN_BILL.orderLinesParent,
                    to: id('relation', 'follow_up_lines_parent'),
                    map: [
                        {
                            from: id('field', 'work_order_lines_part'),
                            to: id('field', 'follow_up_lines_part'),
                        },
                        {
                            from: id('relation', 'work_order_lines_item'),
                            to: id('relation', 'follow_up_lines_item'),
                        },
                    ],
                },
                repeat: 'eachPress',
            },
        },
    ]);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
    const authored = result.authored;
    authored.package = before.package;
    return {
        before: authored,
        steps: [
            { operation: exports.MAKE_SLIP },
            { operation: exports.TAKE_SLIP, madeBy: exports.MAKE_SLIP },
            { operation: (0, exports.billOp)(authored) },
            { operation: exports.ISSUE, madeBy: (0, exports.billOp)(authored) },
            { operation: (0, step_edges_fixture_js_1.buttonOf)(authored, 'Make follow up') },
            {
                operation: exports.EDIT_INVOICE,
                madeBy: (0, exports.billOp)(authored),
                setField: { fieldId: exports.DOCUMENT_DATE, value: { kind: 'today' } },
            },
        ].map((one) => (0, exports.orderStep)('Write off', one)),
    };
}
const postingSteps = (before) => [
    (0, exports.orderStep)('Finish', { operation: exports.MAKE_SLIP }),
    (0, exports.orderStep)('Finish', { operation: exports.TAKE_SLIP, madeBy: exports.MAKE_SLIP }),
    (0, exports.orderStep)('Finish', { operation: (0, exports.billOp)(before) }),
    (0, exports.orderStep)('Finish', { operation: exports.ISSUE, madeBy: (0, exports.billOp)(before) }),
    (0, exports.orderStep)('Finish', {
        operation: exports.EDIT_ORDER,
        setField: { fieldId: exports.CLOSED_ON, value: { kind: 'today' } },
    }),
    (0, exports.orderStep)('Take', { operation: exports.MAKE_SLIP }),
    (0, exports.orderStep)('Take', { operation: exports.TAKE_SLIP, madeBy: exports.MAKE_SLIP }),
];
exports.postingSteps = postingSteps;
function postingRelease(before = postingBefore(), more = [], 
/** What a test changes of the finished design, as a supplier of it would. */
supplied = (authored) => authored, 
/** The release it follows, when one is live already. */
previous = undefined) {
    const result = (0, index_js_1.applyCustomizationPatches)(before, [
        ...(0, exports.postingSteps)(before),
        ...more,
    ]);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
    const authored = supplied(result.authored);
    authored.package = before.package;
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)(previous ?? (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, index_js_1.customPermissionBindings)(authored));
}
