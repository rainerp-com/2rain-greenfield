"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BUILD_STEPS = exports.taskLabour = exports.ADD_COST = exports.VISIT = exports.CART = exports.UNDONE = exports.FINISHED = exports.OUTSIDE = exports.RECEIPT = exports.ORDER = exports.PRICE = exports.SECTION = exports.TASK = exports.PART = exports.JOB = exports.TYPES = void 0;
/**
 * PROOF-2, SCENARIOS-MAKE.md: a workshop that builds things for stock and for
 * its own fleet. A work order takes parts at cost, people clock time on its
 * tasks, outside work is billed on it, parts are ordered and held for it, and
 * what it makes goes into stock. Every change is drafted by the functions of
 * Customize's forms. Nothing here is known to the program (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const declare_stock_costs_js_1 = require("../../packages/customization/src/apply/declare-stock-costs.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
Object.defineProperty(exports, "TYPES", { enumerable: true, get: function () { return three_in_one_setup_js_1.TYPES; } });
exports.JOB = 'custom_jobs';
exports.PART = `${exports.JOB}_lines`;
exports.TASK = `${exports.JOB}_tasks`;
exports.SECTION = 'custom_sections';
exports.PRICE = `${exports.JOB}_prices`;
exports.ORDER = 'custom_purchase_orders';
exports.RECEIPT = 'custom_goods_receipts';
exports.OUTSIDE = 'custom_outside_bill';
exports.FINISHED = 'custom_finished_goods';
exports.UNDONE = 'custom_finish_undone';
exports.CART = 'custom_equipment';
exports.VISIT = 'custom_visit';
exports.ADD_COST = (0, declare_stock_costs_js_1.stockCostsIds)((0, proof_names_js_1.entity)(exports.OUTSIDE), 'add').operationId;
const drafted = (value, what) => {
    strict_1.default.ok(value, `${what}: the form refused these choices`);
    return value;
};
/** Time on a line has no cost: refused in words, see the unit test. */
exports.taskLabour = {
    name: 'What an hour on a task costs',
    draft: () => ({
        kind: 'declareLabourCost',
        entity: (0, proof_names_js_1.entity)(exports.TASK),
        worker: (0, proof_names_js_1.entity)('party'),
    }),
};
const waits = (action, requires) => ({
    name: `${action} waits: ${String(requires.kind)}`,
    draft: () => ({
        kind: 'guardMove',
        entity: (0, proof_names_js_1.entity)(exports.JOB),
        action,
        requires,
    }),
});
/** "Add to Jobs" with one box ticked. */
const addToJobs = (name, boxes) => ({
    name,
    draft: (authored) => drafted((0, index_js_1.draftRecordAdditions)(authored, (0, proof_names_js_1.entity)(exports.JOB), boxes), name),
});
exports.BUILD_STEPS = [
    // Orders, receipts, supplier bills, and sales, by the starter.
    ...three_in_one_setup_js_1.STEPS.slice(0, 3),
    ...three_in_one_setup_js_1.STEPS.slice(4, 5),
    {
        name: 'Work orders',
        draft: (authored) => drafted((0, index_js_1.draftLinkedDocument)(authored, (0, proof_names_js_1.entity)('location'), 'Jobs', 'exactDecimal', {
            linesLabel: 'Parts',
            valueLabel: 'Needed',
            headerReference: { target: (0, proof_names_js_1.entity)('party'), label: 'Customer' },
            reference: { target: (0, proof_names_js_1.entity)('item'), label: 'Product' },
            stock: 'demandAndTakeWithCost',
            columns: [{ label: 'Charge', format: 'money' }],
            partReturns: true,
            recordCost: true,
            timeEntries: true,
        }), 'Jobs'),
    },
    {
        name: 'What a work order needs is held when it opens',
        draft: () => ({
            kind: 'extendLifecycle',
            entity: (0, proof_names_js_1.entity)(exports.JOB),
            states: [],
            transitions: [],
            editableIn: ['Open'],
            stock: {
                lines: (0, proof_names_js_1.relation)(`${exports.PART}_parent`),
                moves: [
                    { action: 'Open', does: 'holds' },
                    { action: 'Close', does: 'releases' },
                    { action: 'Cancel', does: 'releases' },
                ],
                takeIn: ['Open'],
            },
        }),
    },
    {
        name: 'Tasks, and why a work order was cancelled',
        draft: () => (0, three_in_one_setup_js_1.set)([
            {
                kind: 'addField',
                entity: (0, proof_names_js_1.entity)(exports.JOB),
                field: { label: 'Reason', type: 'text' },
            },
            {
                kind: 'addLineTable',
                entity: (0, proof_names_js_1.entity)(exports.JOB),
                label: 'Tasks',
                fields: [
                    { label: 'Task', type: 'text', required: true },
                    { label: 'Planned', type: 'decimal', scale: 2 },
                ],
            },
            {
                kind: 'addLineTable',
                entity: (0, proof_names_js_1.entity)(exports.JOB),
                label: 'Prices',
                fields: [
                    { label: 'Section', type: 'text', required: true },
                    {
                        label: 'Agreed',
                        type: 'money',
                        currency: { kind: 'stored', fieldLabel: 'Currency' },
                    },
                ],
            },
        ]),
    },
    // Each rule of an action is a change of its own, as the service asks it.
    waits('Cancel', { kind: 'partsBack' }),
    waits('Cancel', { kind: 'textGiven', field: (0, proof_names_js_1.field)(`${exports.JOB}_reason`) }),
    {
        name: 'People clock in on a task',
        draft: (authored) => (0, index_js_1.timeEntriesChange)(authored, { entityId: (0, proof_names_js_1.entity)(exports.TASK) }),
    },
    {
        name: 'A work order shows the hours of its tasks',
        draft: (authored) => (0, index_js_1.draftLineHours)((0, index_js_1.clockedLines)(authored).find((one) => one.entityId === (0, proof_names_js_1.entity)(exports.TASK)), 'Hours so far', { showOn: ['page'] }),
    },
    {
        name: 'A section, and the hours of its tasks on any work order',
        draft: (authored) => {
            const hours = (0, index_js_1.clockedLines)(authored).find((one) => one.entityId === (0, proof_names_js_1.entity)(exports.TASK)).hoursFieldId;
            return (0, three_in_one_setup_js_1.set)([
                (0, three_in_one_setup_js_1.recordType)('Sections', [
                    { label: 'Name', type: 'text', required: true },
                ]),
                (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.TASK), 'Of section', (0, proof_names_js_1.entity)(exports.SECTION), false),
                {
                    kind: 'addDerivedValue',
                    schemaVersion: 'v6',
                    entity: (0, proof_names_js_1.entity)(exports.SECTION),
                    value: {
                        kind: 'total',
                        label: 'Hours',
                        relationId: (0, proof_names_js_1.relation)(`${exports.TASK}_of_section`),
                        operator: 'sum',
                        aggregandFieldId: hours,
                    },
                },
            ]);
        },
    },
    {
        name: 'What an hour costs',
        draft: () => ({
            kind: 'declareLabourCost',
            entity: (0, proof_names_js_1.entity)(exports.JOB),
            worker: (0, proof_names_js_1.entity)('party'),
        }),
    },
    {
        name: 'An agreed price is billed up to a percent',
        draft: (authored) => {
            const offers = (0, index_js_1.shareBillingTargets)(authored).filter((one) => one.source === (0, proof_names_js_1.entity)(exports.JOB) &&
                one.document === (0, proof_names_js_1.entity)(three_in_one_setup_js_1.TYPES.invoice) &&
                one.amount === (0, proof_names_js_1.field)(`${exports.PRICE}_agreed`) &&
                !one.share?.deposit);
            strict_1.default.equal(offers.length, 1, 'one way to bill a price in shares');
            return (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offers[0]), 'Bill prices')
                .member;
        },
    },
    addToJobs('Parts are ordered for a work order', {
        orderedOn: { recordType: (0, proof_names_js_1.entity)(exports.ORDER), expected: true },
    }),
    {
        name: 'Work done outside, billed on a work order',
        draft: () => {
            const patches = [
                ...(0, linked_document_draft_js_1.openDocument)((0, proof_names_js_1.entity)(exports.OUTSIDE), 'Outside bill', (0, proof_names_js_1.entity)('party'), 'OB', 'debit', 'payable'),
            ];
            const posting = patches.pop();
            return (0, three_in_one_setup_js_1.set)([
                ...patches,
                (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(`${exports.OUTSIDE}_lines`), 'Job', (0, proof_names_js_1.entity)(exports.JOB), false),
                { ...posting, costObjectLink: (0, proof_names_js_1.relation)(`${exports.OUTSIDE}_lines_job`) },
            ]);
        },
    },
    {
        name: 'A cost can be added to stock',
        draft: () => ({ kind: 'declareStockCosts', entity: (0, proof_names_js_1.entity)(exports.OUTSIDE) }),
    },
    {
        name: 'What a work order makes',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.JOB), 'Makes', (0, proof_names_js_1.entity)('item'), false),
            {
                kind: 'addField',
                entity: (0, proof_names_js_1.entity)(exports.JOB),
                field: { label: 'How many', type: 'decimal', scale: 2 },
            },
        ]),
    },
    addToJobs('What it makes goes into stock', {
        finishedGoods: {
            label: 'Finished goods',
            undoLabel: 'Finish undone',
            makes: {
                item: (0, proof_names_js_1.relation)(`${exports.JOB}_makes`),
                quantity: (0, proof_names_js_1.field)(`${exports.JOB}_how_many`),
            },
        },
    }),
    {
        name: 'The fleet, which goes out and comes back',
        draft: (authored) => drafted((0, index_js_1.draftStockedBooking)(authored, 'Visit', {
            record: 'Equipment',
            itemLink: 'Stock item',
            homeLink: 'Available at',
            outLink: 'Out at',
        }), 'Visits'),
    },
    {
        name: 'What a unit says of the work order it came from',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.JOB), 'Rents out at', (0, proof_names_js_1.entity)('location'), false),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.CART), 'Finish', (0, proof_names_js_1.entity)(exports.FINISHED), false),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.CART), 'Work order', (0, proof_names_js_1.entity)(exports.JOB), false),
            {
                kind: 'addField',
                entity: (0, proof_names_js_1.entity)(exports.CART),
                field: { label: 'Made on', type: 'date' },
            },
        ]),
    },
    {
        name: 'A finished unit becomes a record of its own',
        draft: (authored) => {
            const targets = (0, index_js_1.openedRecordTargets)((0, three_in_one_setup_js_1.normalized)(authored));
            const target = drafted(targets.find((t) => t.piece && t.opens.id === (0, proof_names_js_1.entity)(exports.CART)), 'A record of a finished unit');
            const line = `${exports.FINISHED}_lines`;
            return (0, index_js_1.draftOpenedRecord)(targets, target.operation, {
                record: (0, proof_names_js_1.entity)(exports.CART),
                link: (0, proof_names_js_1.relation)(`${exports.CART}_finish`),
                copies: [
                    [(0, proof_names_js_1.field)(`${exports.CART}_name`), (0, proof_names_js_1.field)(`${line}_lot_or_serial_number`)],
                    [(0, proof_names_js_1.relation)(`${exports.CART}_stock_item`), (0, proof_names_js_1.relation)(`${line}_item`)],
                    [
                        (0, proof_names_js_1.relation)(`${exports.CART}_available_at`),
                        (0, proof_names_js_1.relation)(`${line}_stock_location`),
                    ],
                    [(0, proof_names_js_1.relation)(`${exports.CART}_out_at`), (0, proof_names_js_1.relation)(`${exports.JOB}_rents_out_at`)],
                    [(0, proof_names_js_1.relation)(`${exports.CART}_work_order`), (0, proof_names_js_1.relation)(`${exports.FINISHED}_made_on`)],
                    [(0, proof_names_js_1.field)(`${exports.CART}_made_on`), (0, proof_names_js_1.field)(`${exports.FINISHED}_finished_at`)],
                ].map(([to, from]) => ({ to: to, from: from })),
            });
        },
    },
];
