"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SHOP = exports.SHOP_BEFORE = exports.SHOP_RULES = exports.whenReached = exports.rulesOf = exports.kind = exports.KIND = void 0;
/**
 * STAGE-BILLS-1: a repair shop whose "Complete" prepares the bill. The jobs of
 * the proofs, with parts, clocked hours and a list of other costs, and on that
 * list one choice that says what a line is. Every change is drafted by the
 * function of its Customize form; no code knows these words.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const bill_rules_draft_js_1 = require("../../packages/customization/src/bill-rules-draft.js");
const proof_jobs_js_1 = require("./proof-jobs.js");
const proof_names_js_1 = require("./proof-names.js");
const proof2_repair_hours_steps_js_1 = require("./proof2-repair-hours-steps.js");
const proof2_repair_stock_steps_js_1 = require("./proof2-repair-stock-steps.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.KIND = (0, proof_names_js_1.field)(`${proof2_repair_stock_steps_js_1.COST}_kind`);
const kind = (label) => `${proof_names_js_1.N}option.${proof2_repair_stock_steps_js_1.COST}_kind_${label}`;
exports.kind = kind;
const inJobs = (label) => ({
    kind: 'addField',
    entity: (0, proof_names_js_1.entity)(proof2_repair_stock_steps_js_1.COST),
    field: {
        label,
        type: 'money',
        currency: { kind: 'stored', fieldId: (0, proof_names_js_1.field)(`${proof_jobs_js_1.JOB}_currency`) },
    },
});
const named = (name) => {
    const found = proof2_repair_hours_steps_js_1.HOURS_STEPS.find((one) => typeof name === 'string' ? one.name === name : name.test(one.name));
    strict_1.default.ok(found, String(name));
    return found;
};
/** The rules of a live bill button, as the form sends them. */
const rulesOf = (label, rules) => ({
    name: `What the lines of ${label} are`,
    draft: (authored) => {
        const buttons = (0, bill_rules_draft_js_1.billRuleButtons)(authored);
        const button = buttons.find((one) => one.label === label);
        strict_1.default.ok(button, buttons.map((one) => one.label).join(', '));
        return (0, bill_rules_draft_js_1.draftBillRules)(buttons, { button: button.button, rules });
    },
});
exports.rulesOf = rulesOf;
const whenReached = (type, action, back) => ({
    name: `${action} prepares the bill`,
    draft: (authored) => (0, bill_rules_draft_js_1.draftStageBill)((0, bill_rules_draft_js_1.stageBillTargets)(authored), {
        entity: (0, proof_names_js_1.entity)(type),
        action,
        ...(back && { back }),
    }).member,
});
exports.whenReached = whenReached;
exports.SHOP_RULES = {
    marks: {
        fieldId: exports.KIND,
        agreed: [(0, exports.kind)('agreed_total')],
        extra: [(0, exports.kind)('extra')],
        never: [(0, exports.kind)('ours')],
    },
    difference: {
        expectedFieldId: (0, proof_names_js_1.field)(`${proof2_repair_stock_steps_js_1.COST}_expected`),
        actualFieldId: (0, proof_names_js_1.field)(`${proof2_repair_stock_steps_js_1.COST}_came_in_at`),
        percent: '20',
    },
};
/** The shop as it was: the agreed price is one more line of the other costs. */
exports.SHOP_BEFORE = [
    ...proof_jobs_js_1.JOB_STEPS.slice(0, 2),
    named('Jobs'),
    named('Pay rates'),
    named('A job is completed, reopened, and changed while it is open'),
    {
        ...proof2_repair_stock_steps_js_1.costList,
        // A price may be filled in later here.
        draft: (authored) => {
            const table = structuredClone(proof2_repair_stock_steps_js_1.costList.draft(authored));
            delete table.fields.find(({ label }) => label === 'Sold at').required;
            return table;
        },
    },
    {
        name: 'A cost says what it is, what it was to cost and what it did cost',
        draft: () => (0, three_in_one_setup_js_1.set)([
            {
                kind: 'addField',
                entity: (0, proof_names_js_1.entity)(proof2_repair_stock_steps_js_1.COST),
                field: {
                    label: 'Kind',
                    type: 'choice',
                    options: ['Agreed total', 'Extra', 'Ours', 'Ordinary'],
                },
            },
            inJobs('Expected'),
            inJobs('Came in at'),
        ]),
    },
    {
        // Reopen stays what it was: a job that is billed is opened again by it.
        name: 'A way back that also takes the draft back',
        draft: () => ({
            kind: 'extendLifecycle',
            entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
            states: [],
            transitions: [{ label: 'Undo complete', from: 'Completed', to: 'Open' }],
        }),
    },
    proof2_repair_stock_steps_js_1.otherCosts,
    named('The price of an hour: general, a customer’s own, typed on the job'),
    named('What an hour of the job is sold at'),
    named('Bill time at the job’s own price'),
    named('Credit notes, line by line'),
];
exports.SHOP = [
    ...exports.SHOP_BEFORE,
    (0, exports.rulesOf)('Bill costs', exports.SHOP_RULES),
    (0, exports.whenReached)(proof_jobs_js_1.JOB, 'Complete', 'Undo complete'),
];
