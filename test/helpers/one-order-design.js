"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ONE_ORDER_STEPS = exports.GROUND_RATE = exports.CHECKER = exports.AHEAD = exports.PAID_OUT = exports.NOTE = exports.WISH = exports.REQUEST = exports.WORK = void 0;
/**
 * BATCH-285: one order on which every way to a bill meets. Its work is agreed
 * line by line; one line rests on something bought for it, so that what the
 * supplier charged is billed on; its ground is charged by the day, but not while the order is
 * struck off; an extra agreed beside it has a price and a bill of its own;
 * and its tent goes out only when it is paid. A note of the outfitter that is
 * dearer than agreed waits for a yes; money paid to the outfitter ahead says for
 * which order, and is no payment of the customer. All of it by the forms of
 * Customize, over the company of `going-out-design.ts`. The words are of this
 * test only; no code knows one of them.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const customer_credit_refund_js_1 = require("../../packages/customization/src/customer-credit-refund.js");
const guard_move_js_1 = require("../../packages/customization/src/guard-move.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const going_out_design_js_1 = require("./going-out-design.js");
const money_asks_design_js_1 = require("./money-asks-design.js");
const proof_names_js_1 = require("./proof-names.js");
const stage_bills_steps_js_1 = require("./stage-bills-steps.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.WORK = `${money_asks_design_js_1.JOB}_lines`;
exports.REQUEST = 'custom_requests';
exports.WISH = `${exports.REQUEST}_lines`;
exports.NOTE = 'custom_outfitter_notes';
exports.PAID_OUT = 'custom_outfitter_payments';
exports.AHEAD = 'custom_paid_ahead';
exports.CHECKER = 'checker';
exports.GROUND_RATE = 'Ground rate';
const money = (label) => ({
    label,
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
});
const counted = [
    { label: 'Count', type: 'decimal', scale: 3 },
    { label: 'Measure', type: 'text' },
];
const named = { label: 'Name', type: 'text', required: true };
const currency = { label: 'Currency', type: 'currency', required: true };
/** 20 % on what it cost, by the supplier's own bill where nobody typed it. */
const DEARER = {
    difference: {
        expectedFieldId: (0, proof_names_js_1.field)(`${exports.WORK}_guessed`),
        actualFieldId: (0, proof_names_js_1.field)(`${exports.WORK}_turned_out`),
        bought: { relationId: (0, proof_names_js_1.relation)(`${exports.WORK}_asked_for_as`) },
        percent: '20',
    },
};
const dated = ['starts_at', 'ends_at'].map((name) => ({
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: (0, proof_names_js_1.entity)(money_asks_design_js_1.JOB) },
    fieldId: (0, proof_names_js_1.field)(`${money_asks_design_js_1.JOB}_${name}`),
    label: name === 'starts_at' ? 'Starts at' : 'Ends at',
    required: true,
    zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
}));
/** 100.00 for each day, billed at the end. */
const groundRate = (0, index_js_1.pricePlan)({
    name: exports.GROUND_RATE,
    unit: 'day',
    schedule: 'end',
    currency: 'CAD',
});
exports.ONE_ORDER_STEPS = [
    ...money_asks_design_js_1.HIRE_STEPS,
    {
        name: 'What a line of work was guessed at, and what it turned out',
        draft: () => (0, three_in_one_setup_js_1.set)([
            ...['Guessed', 'Turned out'].map((label) => ({
                kind: 'addField',
                entity: (0, proof_names_js_1.entity)(exports.WORK),
                field: money(label),
            })),
            { kind: 'declareJournalCostObject', entityId: (0, proof_names_js_1.entity)(money_asks_design_js_1.JOB) },
            (0, three_in_one_setup_js_1.recordType)('Requests', [named, currency]),
            {
                kind: 'addLineTable',
                entity: (0, proof_names_js_1.entity)(exports.REQUEST),
                label: 'Wishes',
                fields: [
                    { label: 'Wish', type: 'text', required: true },
                    ...counted,
                    { label: 'Worth', type: 'decimal', scale: 2 },
                    money('Agreed'),
                ],
            },
            {
                kind: 'declareLifecycle',
                entity: (0, proof_names_js_1.entity)(exports.REQUEST),
                initial: 'Sent',
                states: [
                    { label: 'Sent', role: 'inProgress' },
                    { label: 'Ended', role: 'success' },
                ],
                transitions: [{ label: 'End', from: 'Sent', to: 'Ended' }],
            },
        ]),
    },
    {
        name: 'Which wish is for which line of work',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.WISH), 'For the job', (0, proof_names_js_1.entity)(money_asks_design_js_1.JOB), false),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.WORK), 'Asked for as', (0, proof_names_js_1.entity)(exports.WISH), false),
        ]),
    },
    {
        name: 'What the outfitter bills',
        draft: () => {
            const patches = [
                ...(0, linked_document_draft_js_1.openDocument)((0, proof_names_js_1.entity)(exports.NOTE), 'Outfitter notes', (0, proof_names_js_1.entity)('party'), 'ON', 'debit', 'payable'),
            ];
            const posting = patches.pop();
            return (0, three_in_one_setup_js_1.set)([
                ...patches,
                ...counted.map((one) => ({
                    kind: 'addField',
                    entity: (0, proof_names_js_1.entity)(`${exports.NOTE}_lines`),
                    field: one,
                })),
                (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(`${exports.NOTE}_lines`), 'Job', (0, proof_names_js_1.entity)(money_asks_design_js_1.JOB), false),
                (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(`${exports.NOTE}_lines`), 'Wish', (0, proof_names_js_1.entity)(exports.WISH), false),
                { ...posting, costObjectLink: (0, proof_names_js_1.relation)(`${exports.NOTE}_lines_job`) },
            ]);
        },
    },
    {
        name: 'What is wished for a job counts until its note comes',
        draft: () => ({
            kind: 'declareOrderedCost',
            entity: (0, proof_names_js_1.entity)(money_asks_design_js_1.JOB),
            link: (0, proof_names_js_1.relation)(`${exports.WISH}_for_the_job`),
            amountField: (0, proof_names_js_1.field)(`${exports.WISH}_worth`),
            stages: [`${proof_names_js_1.N}state.${exports.REQUEST}_sent`],
            quantityField: (0, proof_names_js_1.field)(`${exports.WISH}_count`),
            unitField: (0, proof_names_js_1.field)(`${exports.WISH}_measure`),
            billedQuantities: [(0, proof_names_js_1.field)(`${exports.NOTE}_lines_count`)],
            billedUnits: [(0, proof_names_js_1.field)(`${exports.NOTE}_lines_measure`)],
        }),
    },
    (0, stage_bills_steps_js_1.rulesOf)('Bill the job', DEARER),
    {
        name: 'A note more than 10 % above what was agreed waits for a yes',
        draft: () => ({
            kind: 'requireApproval',
            entity: (0, proof_names_js_1.entity)(exports.NOTE),
            action: 'Issue',
        }),
    },
    {
        name: 'Who gives that yes',
        draft: () => ({
            kind: 'saveStaffRole',
            role: {
                roleKey: exports.CHECKER,
                label: 'Checker',
                applicationPermissions: [
                    'legal_entity_read',
                    'party_read',
                    `${exports.NOTE}_read`,
                    `${exports.NOTE}_lines_read`,
                    `${exports.REQUEST}_read`,
                    `${exports.WISH}_read`,
                    `${exports.NOTE}_approve_issue`,
                ].map((one) => `${proof_names_js_1.N}permission.${one}`),
            },
        }),
    },
    {
        name: 'The limit of its lines',
        draft: () => ({
            kind: 'requireApproval',
            entity: (0, proof_names_js_1.entity)(exports.NOTE),
            action: 'Issue',
            lines: {
                relationId: (0, proof_names_js_1.relation)(`${exports.NOTE}_lines_parent`),
                checks: [
                    {
                        fieldId: (0, proof_names_js_1.field)(`${exports.NOTE}_lines_amount`),
                        through: [(0, proof_names_js_1.relation)(`${exports.NOTE}_lines_wish`)],
                        againstFieldId: (0, proof_names_js_1.field)(`${exports.WISH}_agreed`),
                        percent: '10',
                    },
                ],
                approver: { kind: 'role', roleKey: exports.CHECKER },
            },
        }),
    },
    {
        name: 'What the outfitter is paid',
        draft: (authored) => (0, index_js_1.draftSettlement)(authored, 'Outfitter payments', {
            target: (0, proof_names_js_1.entity)(exports.NOTE),
            applicationLabel: 'Outfitter payment uses',
            prefix: 'OP',
        }),
    },
    {
        name: 'And paid before its note comes',
        draft: (authored) => {
            const made = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(authored, 'Paid ahead', {
                credit: (0, proof_names_js_1.entity)(exports.PAID_OUT),
                applicationLabel: 'Paid ahead uses',
                prefix: 'PA',
                standsOn: 'northstar.ledger:role.prepaid_expense',
            });
            strict_1.default.equal(made.status, 'drafted', JSON.stringify(made));
            return made.change;
        },
    },
    {
        // An ordinary link of the company's own, by the very words that name the
        // record a customer's money is held for.
        name: 'Money paid ahead says for which job',
        draft: () => (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.AHEAD), 'Held for', (0, proof_names_js_1.entity)(money_asks_design_js_1.JOB), false),
    },
    {
        name: 'The days of a job on its ground',
        draft: () => (0, three_in_one_setup_js_1.set)(dated),
    },
    {
        name: 'What the ground costs, by the day',
        draft: () => (0, three_in_one_setup_js_1.set)([
            {
                kind: 'addRatePlanVersion',
                schemaVersion: 'v6',
                ratePlan: groundRate,
            },
            {
                kind: 'bindRatePlan',
                schemaVersion: 'v6',
                plan: { id: groundRate.id, version: '1' },
                billedType: (0, proof_names_js_1.entity)(money_asks_design_js_1.JOB),
                roles: {
                    customer: (0, proof_names_js_1.relation)(`${money_asks_design_js_1.JOB}_customer`),
                    currency: (0, proof_names_js_1.field)(`${money_asks_design_js_1.JOB}_currency`),
                    start: (0, proof_names_js_1.field)(`${money_asks_design_js_1.JOB}_starts_at`),
                    end: (0, proof_names_js_1.field)(`${money_asks_design_js_1.JOB}_ends_at`),
                    zone: proof_names_js_1.ZONE,
                },
                source: { kind: 'agreedInterval' },
                drafts: {
                    documentType: (0, proof_names_js_1.entity)(money_asks_design_js_1.BILL),
                    wordsField: (0, proof_names_js_1.field)(`${money_asks_design_js_1.BILL}_lines_item`),
                },
            },
        ]),
    },
    going_out_design_js_1.STAGES,
    {
        name: 'A job is struck off, and taken up again',
        draft: () => ({
            kind: 'extendLifecycle',
            entity: (0, proof_names_js_1.entity)(money_asks_design_js_1.JOB),
            states: [{ label: 'Struck off' }],
            transitions: [
                {
                    label: 'Strike off',
                    from: 'Draft',
                    to: 'Struck off',
                    cancels: true,
                },
                { label: 'Take up again', from: 'Struck off', to: 'Draft' },
            ],
        }),
    },
    {
        name: 'Make ready waits for the money, with every kind ticked on offer',
        draft: (authored) => (0, going_out_design_js_1.paidRule)(money_asks_design_js_1.JOB, 'Make ready', {
            through: 'Let go unpaid',
            held: (0, guard_move_js_1.guardMoveTargets)(authored)
                .find(({ entityId }) => entityId === (0, proof_names_js_1.entity)(money_asks_design_js_1.JOB))
                .billsPaid.held.map(({ entityId }) => entityId),
        }).draft(authored),
    },
    // Here nothing that is held is ticked.
    (0, going_out_design_js_1.paidRule)(money_asks_design_js_1.JOB, 'Settle', { atOut: false }),
    (0, going_out_design_js_1.paidRule)(money_asks_design_js_1.EXTRA, 'Go', { share: '50' }),
];
