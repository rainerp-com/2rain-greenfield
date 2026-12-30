"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.UNITS_TOTAL_STEPS = exports.BILL_EXTRAS = exports.TOTAL = exports.EXTRA = void 0;
/**
 * STAGE-BILLS-1: an order with a line for each unit, billed by its days, and a
 * list of extras beside them on which one line is the agreed total. No stages,
 * so that the total may be agreed after rent was drafted.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const proof_names_js_1 = require("./proof-names.js");
const several_units_steps_js_1 = require("./several-units-steps.js");
const stage_bills_steps_js_1 = require("./stage-bills-steps.js");
exports.EXTRA = `${several_units_steps_js_1.ORDER}_extras`;
exports.TOTAL = `${proof_names_js_1.N}option.${exports.EXTRA}_kind_agreed_total`;
exports.BILL_EXTRAS = `${several_units_steps_js_1.ORDER}_order_invoice_generate`;
exports.UNITS_TOTAL_STEPS = [
    ...several_units_steps_js_1.OPEN_STEPS,
    {
        name: 'What is agreed beside the units',
        draft: () => ({
            kind: 'addLineTable',
            entity: (0, proof_names_js_1.entity)(several_units_steps_js_1.ORDER),
            label: 'Extras',
            fields: [
                { label: 'What', type: 'text', required: true },
                {
                    label: 'Kind',
                    type: 'choice',
                    options: ['Ordinary', 'Agreed total'],
                },
                {
                    label: 'Charge',
                    type: 'money',
                    currency: { kind: 'stored', fieldLabel: 'Currency' },
                    required: true,
                },
            ],
        }),
    },
    {
        name: 'Extras are billed onto the order invoice',
        draft: (authored) => {
            const offers = (0, index_js_1.lineBillingTargets)(authored).filter((one) => one.source === (0, proof_names_js_1.entity)(several_units_steps_js_1.ORDER) &&
                one.document === (0, proof_names_js_1.entity)(several_units_steps_js_1.INVOICE) &&
                one.amount === (0, proof_names_js_1.field)(`${exports.EXTRA}_charge`));
            strict_1.default.ok(offers.length, 'no way to bill an extra');
            return (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offers[0]), 'Bill extras')
                .member;
        },
    },
    (0, stage_bills_steps_js_1.rulesOf)('Bill extras', {
        marks: { fieldId: (0, proof_names_js_1.field)(`${exports.EXTRA}_kind`), agreed: [exports.TOTAL] },
    }),
];
