"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.HIRE_STEPS = exports.PRICE_STEPS = exports.MONEY_STEPS = exports.HELD = exports.PAYMENT = exports.BILL = exports.EXTRA = exports.JOB = void 0;
/**
 * MONEY-ASKS-1: the design of `money-asks-world.ts`, drafted by Customize's own
 * forms. It starts nothing, so a unit test can read it. Jobs and extras are
 * words of these tests only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const customer_credit_refund_js_1 = require("../../packages/customization/src/customer-credit-refund.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.JOB = 'custom_jobs';
exports.EXTRA = 'custom_extras';
exports.BILL = 'custom_bill';
exports.PAYMENT = 'custom_payments';
exports.HELD = 'custom_deposits_held';
const named = { label: 'Name', type: 'text', required: true };
const currency = { label: 'Currency', type: 'currency', required: true };
const work = (type) => ({
    kind: 'addLineTable',
    entity: (0, proof_names_js_1.entity)(type),
    label: 'Work',
    fields: [
        { label: 'Work', type: 'text', required: true },
        {
            label: 'Agreed',
            type: 'money',
            currency: { kind: 'stored', fieldLabel: 'Currency' },
        },
    ],
});
const billed = (type, label) => ({
    name: `${type} is billed line by line`,
    draft: (authored) => {
        const offers = (0, index_js_1.lineBillingTargets)(authored).filter((one) => one.source === (0, proof_names_js_1.entity)(type) &&
            one.document === (0, proof_names_js_1.entity)(exports.BILL) &&
            one.amount === (0, proof_names_js_1.field)(`${type}_lines_agreed`));
        strict_1.default.ok(offers.length, `${type} can be billed`);
        return (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offers[0]), label).member;
    },
});
const held = (label, prefix, heldFor) => ({
    name: label,
    draft: (authored) => {
        const made = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(authored, label, {
            credit: (0, proof_names_js_1.entity)(exports.PAYMENT),
            applicationLabel: `${label} uses`,
            prefix,
            heldFor: (0, proof_names_js_1.entity)(heldFor),
        });
        strict_1.default.equal(made.status, 'drafted', JSON.stringify(made));
        return made.change;
    },
});
exports.MONEY_STEPS = [
    {
        name: 'Jobs, and the extras of a job',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Jobs', [named, currency]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.JOB), 'Customer', (0, proof_names_js_1.entity)('party')),
            work(exports.JOB),
            (0, three_in_one_setup_js_1.recordType)('Extras', [named, currency]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.EXTRA), 'Job', (0, proof_names_js_1.entity)(exports.JOB)),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.EXTRA), 'Customer', (0, proof_names_js_1.entity)('party')),
            work(exports.EXTRA),
        ]),
    },
    {
        name: 'Bills',
        draft: () => (0, three_in_one_setup_js_1.set)((0, linked_document_draft_js_1.openDocument)((0, proof_names_js_1.entity)(exports.BILL), 'Bill', (0, proof_names_js_1.entity)('party'), 'B')),
    },
    billed(exports.JOB, 'Bill the job'),
    billed(exports.EXTRA, 'Bill the extra'),
    {
        name: 'Payments',
        draft: (authored) => (0, index_js_1.draftSettlement)(authored, 'Payments', {
            target: (0, proof_names_js_1.entity)(exports.BILL),
            applicationLabel: 'Payment uses',
            prefix: 'P',
        }),
    },
    held('Deposits held', 'D', exports.JOB),
];
/** The same, and the company says that a deposit is a part of the price. */
exports.PRICE_STEPS = [
    ...exports.MONEY_STEPS,
    {
        name: 'A deposit is a part of the price',
        draft: () => ({
            kind: 'declareHeldMoney',
            entity: (0, proof_names_js_1.entity)(exports.HELD),
            partOfPrice: true,
        }),
    },
];
/** The first, where a job also hands over a unit that comes back. */
exports.HIRE_STEPS = [
    ...exports.MONEY_STEPS,
    {
        name: 'Tents that a job books',
        draft: () => (0, three_in_one_setup_js_1.recordType)('Tents', [named]),
    },
    {
        name: 'A job books a tent, hands it over and takes it back',
        draft: (authored) => {
            const resources = (0, index_js_1.bookableResourceTargets)(authored);
            const resource = (0, index_js_1.draftBookableResource)(resources, {
                kind: 'declareBookableResource',
                bookableResource: {
                    action: 'declare',
                    entityId: (0, proof_names_js_1.entity)('custom_tents'),
                },
            });
            return (0, three_in_one_setup_js_1.set)([
                resource,
                (0, index_js_1.draftBookingSlot)(resources, (0, index_js_1.bookingOwnerTargets)(authored), {
                    kind: 'declareBookingSlot',
                    bookingSlot: {
                        action: 'declare',
                        ownerEntityId: (0, proof_names_js_1.entity)(exports.JOB),
                        resourceEntityId: (0, proof_names_js_1.entity)('custom_tents'),
                        role: 'unit',
                        roleLabel: 'Tent',
                        fulfilment: 'tracked',
                        maxBackdateDays: 31,
                    },
                }, [resource]),
            ]);
        },
    },
];
