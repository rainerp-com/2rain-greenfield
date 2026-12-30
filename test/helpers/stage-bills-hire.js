"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RENT_STEPS = exports.HIRE_STEPS = exports.HIRE_RULES = exports.is = exports.EXTRAS = exports.HIRE = void 0;
/**
 * STAGE-BILLS-1: a hire whose "Close" prepares the last bill. The company of
 * the lost units, at 90.00 a day, with a list of extras on the order: some wait
 * until the pump is back, some until another job is done, and one is an agreed
 * total. Every change is drafted by the function of its Customize form.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const ready_to_bill_draft_js_1 = require("../../packages/customization/src/ready-to-bill-draft.js");
const lost_unit_design_js_1 = require("./lost-unit-design.js");
const stage_bills_steps_js_1 = require("./stage-bills-steps.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const NS = 'northstar.app';
exports.HIRE = three_in_one_setup_js_1.TYPES.rental;
/** The first line table of a type is called its lines, whatever its label. */
exports.EXTRAS = `${exports.HIRE}_lines`;
const is = (label) => `${NS}:option.${exports.EXTRAS}_kind_${label}`;
exports.is = is;
const order = (0, three_in_one_setup_js_1.entity)(exports.HIRE);
exports.HIRE_RULES = {
    marks: {
        fieldId: (0, three_in_one_setup_js_1.field)(`${exports.EXTRAS}_kind`),
        agreed: [(0, exports.is)('agreed_total')],
        extra: [(0, exports.is)('extra'), (0, exports.is)('freight_on_top')],
        waits: [
            { optionId: (0, exports.is)('freight_back'), until: { kind: 'back' } },
            { optionId: (0, exports.is)('freight_on_top'), until: { kind: 'back' } },
            {
                optionId: (0, exports.is)('after_the_job'),
                until: {
                    kind: 'linked',
                    relationId: (0, three_in_one_setup_js_1.relation)(`${exports.HIRE}_cleaning_job`),
                    stateIds: [`${NS}:state.${three_in_one_setup_js_1.TYPES.job}_closed`],
                },
            },
        ],
    },
};
exports.HIRE_STEPS = [
    ...lost_unit_design_js_1.LOST_BASE.flatMap((step) => ['Hand over and Return move the unit in stock', 'Delivery fee'].includes(step.name)
        ? []
        : step.name === 'Time rates'
            ? [
                {
                    name: step.name,
                    draft: (authored) => (0, index_js_1.draftPriceRule)(authored, {
                        record: order,
                        name: 'Time rates',
                        unit: 'day',
                        also: ['week'],
                        schedule: 'end',
                        currency: 'CAD',
                        customer: (0, three_in_one_setup_js_1.relation)(`${exports.HIRE}_customer`),
                        currencyField: (0, three_in_one_setup_js_1.field)(`${exports.HIRE}_currency`),
                        start: (0, three_in_one_setup_js_1.field)(`${exports.HIRE}_starts_at`),
                        end: (0, three_in_one_setup_js_1.field)(`${exports.HIRE}_ends_at`),
                        zone: 'America/Edmonton',
                        slot: lost_unit_design_js_1.LOST_SLOT,
                        early: 'actualEnd',
                        invoice: { target: (0, three_in_one_setup_js_1.entity)(three_in_one_setup_js_1.TYPES.invoice) },
                    }),
                },
            ]
            : [step]),
    {
        name: 'What is charged beside the rent',
        draft: () => (0, three_in_one_setup_js_1.set)([
            {
                kind: 'addLineTable',
                entity: order,
                label: 'Extras',
                fields: [
                    { label: 'What', type: 'text', required: true },
                    {
                        label: 'Kind',
                        type: 'choice',
                        options: [
                            'Ordinary',
                            'Freight back',
                            'Freight on top',
                            'After the job',
                            'Extra',
                            'Agreed total',
                        ],
                    },
                    {
                        label: 'Charge',
                        type: 'money',
                        currency: { kind: 'stored', fieldLabel: 'Currency' },
                        required: true,
                    },
                ],
            },
            (0, three_in_one_setup_js_1.link)(order, 'Cleaning job', (0, three_in_one_setup_js_1.entity)(three_in_one_setup_js_1.TYPES.job), false),
            {
                kind: 'extendLifecycle',
                entity: order,
                states: [],
                transitions: [{ label: 'Undo close', from: 'Closed', to: 'Agreed' }],
            },
        ]),
    },
    {
        name: 'Extras are billed onto the customer invoice',
        draft: (authored) => {
            const offers = (0, index_js_1.lineBillingTargets)(authored).filter((one) => one.source === order &&
                one.document === (0, three_in_one_setup_js_1.entity)(three_in_one_setup_js_1.TYPES.invoice) &&
                (0, index_js_1.lineBillingKey)(one).includes(`${exports.EXTRAS}_charge`));
            strict_1.default.equal(offers.length, 1, 'one way to bill an extra');
            return (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offers[0]), 'Bill extras')
                .member;
        },
    },
    (0, stage_bills_steps_js_1.rulesOf)('Bill extras', exports.HIRE_RULES),
    {
        name: 'A closed order is ready to bill',
        draft: (authored) => {
            const buttons = (0, ready_to_bill_draft_js_1.readyButtons)(authored);
            const button = buttons.find((one) => one.label === 'Bill extras');
            return (0, ready_to_bill_draft_js_1.draftReadyStages)(buttons, {
                button: button.button,
                states: [`${NS}:state.${exports.HIRE}_closed`],
            });
        },
    },
    (0, stage_bills_steps_js_1.whenReached)(exports.HIRE, 'Close', 'Undo close'),
];
/** The same, where the daily run prepares the rent. */
exports.RENT_STEPS = [
    ...exports.HIRE_STEPS,
    {
        name: 'The daily run prepares what is due',
        draft: () => ({
            kind: 'declarePreparedBills',
            entity: order,
            prepare: 'whenDue',
        }),
    },
];
