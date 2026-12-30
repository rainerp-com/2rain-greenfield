"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OWN_STEPS = exports.OWN_LINE = exports.OWN = void 0;
/**
 * PROOF-2, SCENARIOS-REPAIR.md S7 and S12: a second kind of job, "Works",
 * beside the jobs of `proof-jobs.ts`. Its customer may be left empty, as on a
 * machine of our own, and a number on the job makes all of it free: the price
 * of each part and of an hour is multiplied by nothing. Every change is
 * drafted by the function of its Customize form (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const proof_jobs_js_1 = require("./proof-jobs.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.OWN = 'custom_works';
exports.OWN_LINE = `${exports.OWN}_lines`;
const money = (label, more = {}) => ({
    label,
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
    ...more,
});
const read = (id) => ({ kind: 'field', fieldId: (0, proof_names_js_1.field)(id) });
const times = (left, right) => ({
    kind: 'arithmetic',
    operator: 'multiply',
    left,
    right,
});
const derived = (type, to, expression, more = {}) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, proof_names_js_1.entity)(type),
    value: {
        kind: 'derived',
        fieldId: (0, proof_names_js_1.field)(`${type}_${to}`),
        expression,
        ...more,
    },
});
const works = {
    name: 'Works, for a customer or for ourselves',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Works', [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
            { label: 'For', type: 'choice', options: ['Customer', 'Ourselves'] },
            // Typed 1 when the customer pays nothing; empty is not free.
            { label: 'Free of charge', type: 'decimal', scale: 0 },
            { label: 'Share charged', type: 'decimal', scale: 0 },
            money('Hour price'),
            money('Hour charged at'),
        ]),
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: (0, proof_names_js_1.entity)(exports.OWN),
            value: { kind: 'createOnly', fieldId: (0, proof_names_js_1.field)(`${exports.OWN}_currency`) },
        },
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.OWN), 'Customer', (0, proof_names_js_1.entity)('party'), false),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.OWN), 'Location', (0, proof_names_js_1.entity)('location')),
        {
            kind: 'addLineTable',
            entity: (0, proof_names_js_1.entity)(exports.OWN),
            label: 'Works parts',
            fields: [
                { label: 'Description', type: 'text', required: true },
                { label: 'Needed', type: 'decimal', scale: 2, required: true },
                money('Normal price', { required: true }),
                money('Price'),
                money('Charge'),
            ],
        },
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.OWN_LINE), 'Product', (0, proof_names_js_1.entity)('item')),
        derived(exports.OWN, 'share_charged', {
            kind: 'arithmetic',
            operator: 'subtract',
            left: { kind: 'decimalLiteral', value: '1' },
            right: read(`${exports.OWN}_free_of_charge`),
        }, {
            absentAs: [{ fieldId: (0, proof_names_js_1.field)(`${exports.OWN}_free_of_charge`), value: '0' }],
        }),
    ]),
};
const priced = {
    name: 'What a part and an hour of it are sold at',
    draft: () => (0, three_in_one_setup_js_1.set)([
        derived(exports.OWN, 'hour_charged_at', times(read(`${exports.OWN}_hour_price`), read(`${exports.OWN}_share_charged`))),
        derived(exports.OWN_LINE, 'price', times(read(`${exports.OWN_LINE}_normal_price`), {
            kind: 'path',
            relationIds: [(0, proof_names_js_1.relation)(`${exports.OWN_LINE}_parent`)],
            fieldId: (0, proof_names_js_1.field)(`${exports.OWN}_share_charged`),
        })),
        derived(exports.OWN_LINE, 'charge', times(read(`${exports.OWN_LINE}_needed`), read(`${exports.OWN_LINE}_price`))),
    ]),
};
const adds = (name, box) => ({
    name,
    draft: (authored) => {
        const made = (0, index_js_1.draftRecordAdditions)(authored, (0, proof_names_js_1.entity)(exports.OWN), box);
        strict_1.default.ok(made, JSON.stringify((0, index_js_1.recordAdditionOffers)(authored, (0, proof_names_js_1.entity)(exports.OWN))));
        return made;
    },
});
const takes = {
    name: 'Its parts are taken from stock at their cost',
    draft: (authored) => {
        const targets = (0, index_js_1.lineStockTargets)(authored, (0, proof_names_js_1.entity)(exports.OWN));
        const [t] = targets;
        strict_1.default.ok(t, 'its lines take no stock');
        return (0, index_js_1.draftLineStock)(targets, {
            kind: 'declareLineStock',
            lineTable: t.lines,
            item: t.items[0].id,
            quantity: t.quantities.find(({ label }) => label === 'Needed').id,
            location: { on: 'header', link: t.locations[0].id },
            costing: 'withCost',
        });
    },
};
const billsParts = {
    name: 'Bill what the work took',
    draft: (authored) => {
        const [offer] = (0, index_js_1.takenBillingTargets)(authored).filter((one) => one.source === (0, proof_names_js_1.entity)(exports.OWN) &&
            one.document === (0, proof_names_js_1.entity)(proof_jobs_js_1.BILL) &&
            one.amount === (0, proof_names_js_1.field)(`${exports.OWN_LINE}_price`));
        strict_1.default.ok(offer, 'no way to bill what the work took');
        return (0, index_js_1.lineBillingMember)(offer, 'Bill parts', {
            total: (0, proof_names_js_1.field)(`${exports.OWN_LINE}_charge`),
        });
    },
};
const billsTime = {
    name: 'Bill the time of the work',
    draft: (authored) => {
        const offer = (0, index_js_1.timeBillingTargets)(authored).find(({ rates }) => rates.some(({ label }) => /Hour charged at/u.test(label)));
        strict_1.default.ok(offer, 'no way to bill the time of the work');
        return (0, index_js_1.draftTimeBilling)([offer], 'Bill hours', {
            mapping: offer.mapping,
            rate: offer.rates.find(({ label }) => /Hour charged at/u.test(label)).id,
            rounding: 'exact',
            detail: 'entry',
        });
    },
};
exports.OWN_STEPS = [
    works,
    priced,
    takes,
    adds('Its cost stands on it, and parts come back', {
        recordCost: true,
        partReturns: true,
    }),
    {
        name: 'People clock in on it',
        draft: (authored) => (0, index_js_1.timeEntriesChange)(authored, { entityId: (0, proof_names_js_1.entity)(exports.OWN) }),
    },
    {
        name: 'What its hours cost',
        draft: () => ({
            kind: 'declareLabourCost',
            entity: (0, proof_names_js_1.entity)(exports.OWN),
            worker: (0, proof_names_js_1.entity)('party'),
        }),
    },
    billsParts,
    billsTime,
];
