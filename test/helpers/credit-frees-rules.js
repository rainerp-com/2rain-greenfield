"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.rule = exports.ORDER_STEPS = exports.RULE = exports.CREDIT = exports.UNIT = exports.ORDER = exports.INVOICE = void 0;
/**
 * CREDIT-FREES-1: orders billed by the day, whose price rule goes live again as
 * a newer version, or on the lines of the order. Drafts only, by the functions
 * of Customize's forms. Orders are a test case only (rule 17).
 */
const index_js_1 = require("../../packages/customization/src/index.js");
const proof_names_js_1 = require("./proof-names.js");
const several_units_steps_js_1 = require("./several-units-steps.js");
Object.defineProperty(exports, "INVOICE", { enumerable: true, get: function () { return several_units_steps_js_1.INVOICE; } });
Object.defineProperty(exports, "ORDER", { enumerable: true, get: function () { return several_units_steps_js_1.ORDER; } });
Object.defineProperty(exports, "UNIT", { enumerable: true, get: function () { return several_units_steps_js_1.UNIT; } });
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.CREDIT = 'custom_order_credit';
exports.RULE = 'Daily rate';
const choice = (type, invoice) => ({
    record: (0, proof_names_js_1.entity)(type),
    name: exports.RULE,
    unit: 'day',
    schedule: 'end',
    currency: 'CAD',
    customer: (0, proof_names_js_1.relation)(`${several_units_steps_js_1.ORDER}_customer`),
    currencyField: (0, proof_names_js_1.field)(`${several_units_steps_js_1.ORDER}_currency`),
    start: (0, proof_names_js_1.field)(type === several_units_steps_js_1.UNIT ? `${several_units_steps_js_1.UNIT}_starts_at` : `${several_units_steps_js_1.ORDER}_from`),
    end: (0, proof_names_js_1.field)(type === several_units_steps_js_1.UNIT ? `${several_units_steps_js_1.UNIT}_ends_at` : `${several_units_steps_js_1.ORDER}_until`),
    zone: proof_names_js_1.ZONE,
    invoice,
});
const members = (change) => change.patches;
const own = (name) => several_units_steps_js_1.AHEAD_STEPS.find((step) => step.name === name);
exports.ORDER_STEPS = [
    own('Orders, with a line for each unit'),
    own('The order has dates of its own'),
    own('Each unit has its own dates'),
    {
        name: 'An invoice',
        draft: (authored) => (0, three_in_one_setup_js_1.set)(members((0, index_js_1.draftPriceRule)(authored, choice(several_units_steps_js_1.ORDER, { newLabel: 'Order invoice', prefix: 'OI' }))).filter(({ kind }) => !['addRatePlanVersion', 'bindRatePlan'].includes(`${kind}`))),
    },
    own('A credit note that takes invoice lines back'),
];
/** A price on the other type that only quotes: every change below then stores
 * the same fields, as a rolled back one must. */
const quoteOnly = (authored, type) => members((0, index_js_1.draftPriceRule)(authored, {
    ...choice(type, { target: (0, proof_names_js_1.entity)(several_units_steps_js_1.INVOICE) }),
    unit: 'atStart',
})).map((member) => {
    const id = 'Only quoted';
    if (member.kind === 'addRatePlanVersion')
        return { ...member, ratePlan: { ...member.ratePlan, id } };
    const { drafts, ...bind } = member;
    void drafts;
    return { ...bind, plan: { id, version: '1' } };
});
/** The rule of this type in this version: its part for the days has this name,
 * and `fee` is a second part, charged once a week. */
const rule = (type, version, part, fee = false) => ({
    name: `${exports.RULE} of ${type}, version ${version}`,
    draft: (authored) => (0, three_in_one_setup_js_1.set)([
        ...members((0, index_js_1.draftPriceRule)(authored, choice(type, { target: (0, proof_names_js_1.entity)(several_units_steps_js_1.INVOICE) }))).map((member) => {
            if (member.kind === 'bindRatePlan')
                return { ...member, plan: { id: exports.RULE, version } };
            if (member.kind !== 'addRatePlanVersion')
                return member;
            const plan = member.ratePlan;
            return {
                ...member,
                ratePlan: {
                    ...plan,
                    version,
                    slots: [
                        ...plan.slots,
                        ...(fee ? [{ ...plan.slots[0], id: 'desk' }] : []),
                    ],
                    components: [
                        { ...plan.components[0], id: part },
                        ...(fee
                            ? [
                                {
                                    id: 'desk',
                                    kind: 'fixed',
                                    base: 'enrollment',
                                    stage: 'afterCapBeforeTax',
                                    taxClassification: 'standard',
                                    amount: 'desk',
                                    occurrence: {
                                        kind: 'recurring',
                                        cadence: { kind: 'fixedDays', days: 7 },
                                        feeProration: 'none',
                                    },
                                },
                            ]
                            : []),
                    ],
                },
            };
        }),
        ...quoteOnly(authored, type === several_units_steps_js_1.UNIT ? several_units_steps_js_1.ORDER : several_units_steps_js_1.UNIT),
    ]),
});
exports.rule = rule;
