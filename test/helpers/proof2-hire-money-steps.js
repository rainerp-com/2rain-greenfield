"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RHYTHM_STEPS = exports.MONEY_STEPS = exports.FEE_STEPS = exports.openForFees = exports.BILL_FEES = exports.REFUND = exports.HELD = exports.PAYMENT = exports.CREDIT = exports.FEES = exports.KIND = exports.MONTHLY = exports.REACHED = exports.EVERY28 = exports.KINDED = void 0;
/**
 * PROOF-2, SCENARIOS-HIRE.md: the hires whose price differs by kind of pump, by
 * customer and by hire, with fees beside the rent, hours that are included,
 * credits, payments and security. Drafts only, by the functions of Customize's
 * forms; no database.
 *
 * Hires, pumps and their kinds are a test case only (rule 17).
 */
const prepared_source_js_1 = require("../../packages/canonical-model/src/prepared-source.js");
const source_lists_js_1 = require("./source-lists.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const customer_credit_refund_js_1 = require("../../packages/customization/src/customer-credit-refund.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const proof_hire_designs_js_1 = require("./proof-hire-designs.js");
const proof_hire_stock_steps_js_1 = require("./proof-hire-stock-steps.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
__exportStar(require("./proof-hire-designs.js"), exports);
/** Priced by the kind of the pump; fees and hours stand on it. */
exports.KINDED = (0, proof_hire_designs_js_1.hireType)('Hires');
exports.EVERY28 = (0, proof_hire_designs_js_1.hireType)('Long hires', { schedule: 'days28' });
exports.REACHED = (0, proof_hire_designs_js_1.hireType)('Reached hires', { schedule: 'days28Reached' });
exports.MONTHLY = (0, proof_hire_designs_js_1.planned)('Month hires', { schedule: proof_hire_designs_js_1.CALENDAR });
exports.KIND = 'custom_kinds';
exports.FEES = `${exports.KINDED.local}_lines`;
exports.CREDIT = 'custom_hire_credits';
exports.PAYMENT = 'custom_hire_payments';
exports.HELD = 'custom_deposits_held';
exports.REFUND = 'custom_money_given_back';
exports.BILL_FEES = 'Bill fees';
const drafted = (value, what) => {
    strict_1.default.ok(value, `${what}: the form refused these choices`);
    return value;
};
const kinds = {
    name: 'Kinds of pumps',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Kinds', [{ label: 'Name', type: 'text', required: true }]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof_hire_designs_js_1.PUMP), 'Kind', (0, proof_names_js_1.entity)(exports.KIND), false),
    ]),
};
const price = (type, more) => ({
    name: `${type.label}: price rule`,
    draft: (authored) => (0, index_js_1.draftPriceRule)(authored, {
        record: (0, proof_names_js_1.entity)(type.local),
        name: type.rule,
        unit: 'day',
        also: ['week', 'fourWeek'],
        schedule: type.schedule ?? 'end',
        currency: 'CAD',
        customer: (0, proof_names_js_1.relation)(`${type.local}_customer`),
        currencyField: (0, proof_names_js_1.field)(`${type.local}_currency`),
        start: (0, proof_names_js_1.field)(`${type.local}_starts_at`),
        end: (0, proof_names_js_1.field)(`${type.local}_ends_at`),
        zone: proof_names_js_1.ZONE,
        slot: `${proof_names_js_1.N}slot.${type.local}_pumps`,
        early: 'actualEnd',
        invoice: { target: (0, proof_names_js_1.entity)(proof_hire_designs_js_1.INVOICE) },
        ...more,
    }),
});
const f = (name) => ({
    kind: 'field',
    fieldId: (0, proof_names_js_1.field)(`${exports.KINDED.local}_${name}`),
});
const literal = (value) => ({ kind: 'decimalLiteral', value });
const math = (operator, left, right) => ({
    kind: 'arithmetic',
    operator,
    left,
    right,
});
const whole = (operand) => ({
    kind: 'round',
    operand,
    scale: 0,
    rounding: 'floor',
});
/** A number of the hire that is worked out from its other numbers. */
const figure = (name, expression) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, proof_names_js_1.entity)(exports.KINDED.local),
    value: {
        kind: 'derived',
        fieldId: (0, proof_names_js_1.field)(`${exports.KINDED.local}_${name}`),
        expression,
    },
});
/** S33: a month is 30 days; the days are typed as the invoice counts them. */
const hours = {
    name: 'Hours that are included, and hours used',
    draft: () => (0, three_in_one_setup_js_1.set)([
        ...[
            ['Days charged', 0],
            ['Hours a day', 0],
            ['Hours a week', 0],
            ['Hours a month', 0],
            ['Meter out', 1],
            ['Meter in', 1],
            ['Fuel out', 0],
            ['Fuel in', 0],
            ['Months charged', 0],
            ['Days in months', 0],
            ['Days after months', 0],
            ['Weeks charged', 0],
            ['Days left', 0],
            ['Month hours', 0],
            ['Week hours', 0],
            ['Day hours', 0],
            ['Hours included', 0],
            ['Hours used', 1],
            ['Hours over', 1],
            ['Fuel missing', 0],
        ].map(([label, scale]) => ({
            kind: 'addField',
            entity: (0, proof_names_js_1.entity)(exports.KINDED.local),
            field: { label, type: 'decimal', scale },
        })),
        figure('months_charged', whole(math('divide', f('days_charged'), literal('30')))),
        figure('days_in_months', math('multiply', f('months_charged'), literal('30'))),
        figure('days_after_months', math('subtract', f('days_charged'), f('days_in_months'))),
        figure('weeks_charged', whole(math('divide', f('days_after_months'), literal('7')))),
        figure('days_left', math('subtract', f('days_after_months'), math('multiply', f('weeks_charged'), literal('7')))),
        ...[
            ['month_hours', 'months_charged', 'hours_a_month'],
            ['week_hours', 'weeks_charged', 'hours_a_week'],
            ['day_hours', 'days_left', 'hours_a_day'],
        ].map(([name, count, each]) => figure(name, math('multiply', f(count), f(each)))),
        figure('hours_included', math('add', f('month_hours'), math('add', f('week_hours'), f('day_hours')))),
        figure('hours_used', math('subtract', f('meter_in'), f('meter_out'))),
        figure('hours_over', math('subtract', f('hours_used'), f('hours_included'))),
        figure('fuel_missing', math('subtract', f('fuel_out'), f('fuel_in'))),
    ]),
};
/** S32: fees are lines of the hire. A person
 * types the amount: it cannot be worked out while a hire's currency can change
 * ("must be declared create-only and required"). */
const fees = {
    name: 'Fees of a hire',
    draft: () => ({
        kind: 'addLineTable',
        entity: (0, proof_names_js_1.entity)(exports.KINDED.local),
        label: 'Fees',
        fields: [
            { label: 'Fee', type: 'text', required: true },
            { label: 'Quantity', type: 'exactDecimal', precision: 20, scale: 2 },
            {
                label: 'Price',
                type: 'money',
                currency: { kind: 'stored', fieldLabel: 'Currency' },
            },
            {
                label: 'Amount',
                type: 'money',
                currency: { kind: 'stored', fieldLabel: 'Currency' },
            },
        ],
    }),
};
/** A hire that is agreed still takes a fee; its other fields too. */
exports.openForFees = {
    name: 'An agreed hire is still written on',
    draft: () => ({
        kind: 'extendLifecycle',
        entity: (0, proof_names_js_1.entity)(exports.KINDED.local),
        states: [],
        transitions: [],
        editableIn: ['Agreed'],
    }),
};
const billFees = {
    name: exports.BILL_FEES,
    draft: (authored) => {
        const offers = (0, index_js_1.lineBillingTargets)(authored).filter((t) => t.source === (0, proof_names_js_1.entity)(exports.KINDED.local) &&
            t.document === (0, proof_names_js_1.entity)(proof_hire_designs_js_1.INVOICE) &&
            t.amount === (0, proof_names_js_1.field)(`${exports.FEES}_amount`));
        strict_1.default.equal(offers.length, 1, 'one way to bill the fees of a hire');
        return (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offers[0]), exports.BILL_FEES)
            .member;
    },
};
const settled = (label, applicationLabel, prefix, more = {}) => ({
    name: label,
    draft: (authored) => drafted((0, index_js_1.draftSettlement)(authored, label, {
        target: (0, proof_names_js_1.entity)(proof_hire_designs_js_1.INVOICE),
        applicationLabel,
        prefix,
        ...more,
    }), label),
});
const moneyOut = (label, applicationLabel, prefix, heldFor) => ({
    name: label,
    draft: (authored) => {
        const made = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(authored, label, {
            credit: (0, proof_names_js_1.entity)(exports.PAYMENT),
            applicationLabel,
            prefix,
            ...(heldFor && { heldFor }),
        });
        strict_1.default.equal(made.status, 'drafted', label);
        return made.change;
    },
});
/** Fees beside the rent, and a credit that takes back lines of an invoice. */
exports.FEE_STEPS = [
    fees,
    exports.openForFees,
    billFees,
    settled('Hire credits', 'Credit uses', 'HC', {
        creditRole: record_members_js_1.CREDIT_INVOICE_LINES,
    }),
];
/** `hireSteps` with these price rules in the place of the plain ones. */
const withRules = (types, rules, after = {}) => (0, proof_hire_designs_js_1.hireSteps)(types).flatMap((step) => [
    rules.find(({ name }) => name === step.name) ?? step,
    ...(after[step.name] ?? []),
]);
const FIRST_INVOICE = { newLabel: 'Hire invoice', prefix: 'HI' };
exports.MONEY_STEPS = [
    ...withRules([exports.KINDED], [
        price(exports.KINDED, {
            pricedBy: {
                item: { slotId: `${proof_names_js_1.N}slot.${exports.KINDED.local}_pumps` },
                group: (0, proof_names_js_1.relation)(`${proof_hire_designs_js_1.PUMP}_kind`),
            },
            invoice: FIRST_INVOICE,
        }),
    ], { [exports.KINDED.label]: [kinds] }),
    hours,
    ...exports.FEE_STEPS,
    settled('Hire payments', 'Payment uses', 'HP'),
    moneyOut('Deposits held', 'Deposit uses', 'HD', (0, proof_names_js_1.entity)(exports.KINDED.local)),
    moneyOut('Money given back', 'Refund uses', 'RF'),
];
/** Bills along the way: drafts prepared when due, 28 days at the price
 * reached with percentages, and the calendar month. */
exports.RHYTHM_STEPS = [
    ...withRules([exports.EVERY28, exports.REACHED, exports.MONTHLY], [
        price(exports.EVERY28, { prepared: true, invoice: FIRST_INVOICE }),
        price(exports.REACHED, { percentages: ['Protection', 'Environment'] }),
    ]),
    // TICK-ACT-1: the drafts are read, and prepared by hand, on a list.
    { name: 'Ready to check', draft: (0, source_lists_js_1.readyList)(prepared_source_js_1.PREPARED_DRAFTS_SOURCE) },
    { name: 'Not prepared', draft: (0, source_lists_js_1.readyList)(prepared_source_js_1.PREPARED_LEFT_SOURCE) },
    // S43: two boxes on the customer, and a rule of the owner for each.
    {
        name: 'A customer can have ended, and may buy without hiring',
        draft: () => (0, three_in_one_setup_js_1.set)(['No longer active', 'Buys only'].map((label) => ({
            kind: 'addField',
            entity: (0, proof_names_js_1.entity)('party'),
            field: { label, type: 'yesNo' },
        }))),
    },
    ...[
        ['ended', 'no_longer_active', 'This customer is no longer active.'],
        ['buys_only', 'buys_only', 'This customer may buy but not hire.'],
    ].map(([name, box, message]) => (0, proof_hire_stock_steps_js_1.rule)(`long_hire_${name}`, exports.EVERY28.local, ['action_agree'], 'name', message, {
        schemaVersion: 'v6',
        kind: 'all',
        terms: [
            (0, proof_hire_stock_steps_js_1.required)((0, proof_names_js_1.field)(`${exports.EVERY28.local}_name`)),
            {
                schemaVersion: 'v6',
                kind: 'comparison',
                operator: 'equal',
                left: {
                    schemaVersion: 'v6',
                    kind: 'path',
                    relationIds: [(0, proof_names_js_1.relation)(`${exports.EVERY28.local}_customer`)],
                    fieldId: (0, proof_names_js_1.field)(`custom_party_${box}`),
                },
                right: {
                    schemaVersion: 'v6',
                    kind: 'literal',
                    scalar: { kind: 'boolean', value: false },
                },
            },
        ],
    })),
];
