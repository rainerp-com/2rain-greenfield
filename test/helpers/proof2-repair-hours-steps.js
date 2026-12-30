"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.HOURS_STEPS = exports.LIST = void 0;
/**
 * PROOF-2, SCENARIOS-REPAIR.md: jobs whose hours are sold at the job's own
 * price: what is typed on the job, else the customer's own, else the general
 * one. Beside it an agreed price stands on the list of other costs. Every
 * change is drafted by the function of its Customize form (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const proof_jobs_js_1 = require("./proof-jobs.js");
const proof_names_js_1 = require("./proof-names.js");
const proof2_repair_stock_steps_js_1 = require("./proof2-repair-stock-steps.js");
const proof2_repair_own_steps_js_1 = require("./proof2-repair-own-steps.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.LIST = 'custom_price_lists';
const step = (name) => {
    const found = proof_jobs_js_1.JOB_STEPS.find((one) => one.name === name);
    strict_1.default.ok(found, name);
    return found;
};
const cad = (label) => ({
    label,
    type: 'money',
    currency: { kind: 'fixed', code: 'CAD' },
});
const own = (one) => (0, proof_names_js_1.field)(`${proof_jobs_js_1.JOB}_${one}`);
const read = (fieldId) => ({ kind: 'field', fieldId });
const derived = (to, expression, absent = []) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
    value: {
        kind: 'derived',
        fieldId: own(to),
        expression,
        ...(absent.length && {
            absentAs: absent.map((one) => ({ fieldId: own(one), value: '-1' })),
        }),
    },
});
const linked = (link, fieldId) => ({
    kind: 'path',
    relationIds: [(0, proof_names_js_1.relation)(`${proof_jobs_js_1.JOB}_${link}`)],
    fieldId,
});
const else_ = (first, second) => ({
    kind: 'conditional',
    when: {
        kind: 'compare',
        operator: 'greaterThanOrEqual',
        left: read(own(first)),
        right: { kind: 'decimalLiteral', value: '0' },
    },
    then: read(own(first)),
    else: second,
});
const prices = [
    {
        name: 'The price of an hour: general, a customer’s own, typed on the job',
        draft: () => (0, three_in_one_setup_js_1.set)([
            {
                kind: 'addField',
                entity: (0, proof_names_js_1.entity)('party'),
                field: cad('Own hourly rate'),
            },
            (0, three_in_one_setup_js_1.recordType)('Price lists', [
                { label: 'Name', type: 'text', required: true },
                cad('Hourly price'),
            ]),
            {
                kind: 'addLink',
                entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
                label: 'Price list',
                target: (0, proof_names_js_1.entity)(exports.LIST),
                required: false,
            },
            ...['Typed rate', 'Customer rate', 'List rate', 'Hour sold at'].map((label) => ({
                kind: 'addField',
                entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
                field: cad(label),
            })),
        ]),
    },
    {
        name: 'What an hour of the job is sold at',
        draft: () => (0, three_in_one_setup_js_1.set)([
            derived('customer_rate', linked('customer', (0, proof_names_js_1.field)('custom_party_own_hourly_rate'))),
            derived('list_rate', linked('price_list', (0, proof_names_js_1.field)(`${exports.LIST}_hourly_price`))),
            derived('hour_sold_at', else_('typed_rate', else_('customer_rate', read(own('list_rate')))), ['typed_rate', 'customer_rate']),
        ]),
    },
];
const billTime = {
    name: 'Bill time at the job’s own price',
    draft: (authored) => {
        const offers = (0, index_js_1.timeBillingTargets)(authored);
        const offer = offers.find(({ rates }) => rates.some(({ label }) => /Hour sold at/u.test(label)));
        strict_1.default.ok(offer, JSON.stringify(offers.map((o) => o.rates.map((r) => r.label))));
        return (0, index_js_1.draftTimeBilling)([offer], 'Bill time', {
            mapping: offer.mapping,
            rate: offer.rates.find(({ label }) => /Hour sold at/u.test(label)).id,
            rounding: 'exact',
            detail: 'entry',
        });
    },
};
exports.HOURS_STEPS = [
    ...proof_jobs_js_1.JOB_STEPS.slice(0, 2),
    step('Jobs'),
    step('Pay rates'),
    step('A job is completed, reopened, and changed while it is open'),
    proof2_repair_stock_steps_js_1.costList,
    proof2_repair_stock_steps_js_1.otherCosts,
    ...prices,
    billTime,
    step('Credit notes, line by line'),
    step('A filled-in credit for billed goods that came back'),
    proof2_repair_stock_steps_js_1.ordered,
    proof2_repair_stock_steps_js_1.hours,
    proof2_repair_stock_steps_js_1.due,
    proof2_repair_stock_steps_js_1.taxed,
    proof2_repair_stock_steps_js_1.withTax,
    ...proof2_repair_own_steps_js_1.OWN_STEPS,
];
