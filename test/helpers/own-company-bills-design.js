"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OWN_BILL_STEPS = exports.HARBOUR_COST = exports.BERTH = exports.BEFORE_OWN_BILLS = exports.asDrafted = exports.becomesBill = exports.EXPENSE = exports.BILL_CREDIT = exports.PAYMENT = exports.BILL = exports.CREDIT = exports.INVOICE = void 0;
exports.ownBillsDesign = ownBillsDesign;
/**
 * INTERCO-BILL-1: the design the tests of bills between own companies start
 * from: the shipped goods starter, credit notes, plain office bills with their
 * payments and credits, and the part itself. No database is needed here.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const starter_js_1 = require("../../packages/customization/src/starter.js");
const index_js_2 = require("../../packages/domain/src/starters/index.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.INVOICE = 'custom_customer_invoices';
exports.CREDIT = 'custom_credit_notes';
exports.BILL = 'custom_office_bill';
exports.PAYMENT = 'custom_office_payment';
exports.BILL_CREDIT = 'custom_office_credit';
exports.EXPENSE = 'northstar.ledger:role.expense';
const becomesBill = (show = true, cells = [
    `${(0, three_in_one_setup_js_1.field)(`${exports.INVOICE}_lines_item`)} ${(0, three_in_one_setup_js_1.field)(`${exports.BILL}_lines_item`)}`,
]) => ({
    kind: 'declareOwnCompanyBills',
    invoice: (0, three_in_one_setup_js_1.entity)(exports.INVOICE),
    bill: (0, three_in_one_setup_js_1.entity)(exports.BILL),
    cells: show ? cells : [],
    show,
});
exports.becomesBill = becomesBill;
/** As Save stores it: with the buttons that are written into a change when it is
 * drafted. */
const asDrafted = (input) => (authored) => {
    const parsed = (0, index_js_1.parseCustomizationPatch)(input);
    strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed));
    const others = (authored.ownCompanyBills ?? []).filter((one) => one.invoiceEntityId !== input.invoice);
    return (0, index_js_1.withEngineButtons)(parsed.patch, (0, three_in_one_setup_js_1.normalized)(authored), (0, three_in_one_setup_js_1.normalized)({
        ...authored,
        ownCompanyBills: [
            ...others,
            {
                invoiceEntityId: input.invoice,
                billEntityId: input.bill,
                copies: [],
            },
        ],
    }));
};
exports.asDrafted = asDrafted;
const starter = (0, starter_js_1.builderStarter)(index_js_2.DISTRIBUTION_STARTER).steps.length;
const named = (name) => {
    const step = three_in_one_setup_js_1.STEPS.find((one) => one.name === name);
    strict_1.default.ok(step, name);
    return step;
};
/** What a company has before it adds the part. */
exports.BEFORE_OWN_BILLS = [
    ...three_in_one_setup_js_1.STEPS.slice(0, starter),
    named('Credit notes'),
    {
        name: 'Office bills',
        draft: (authored) => (0, index_js_1.draftSupplierSettlement)(authored, 'Office bill', {
            target: (0, three_in_one_setup_js_1.entity)('party'),
            prefix: 'OB',
            paymentLabel: 'Office payment',
            paymentPrefix: 'OP',
            applicationLabel: 'Office payment use',
        }),
    },
    {
        name: 'Office credits',
        draft: (authored) => {
            return (0, index_js_1.draftSettlement)(authored, 'Office credit', {
                target: (0, three_in_one_setup_js_1.entity)(exports.BILL),
                applicationLabel: 'Office credit use',
                prefix: 'OC',
                creditRole: exports.EXPENSE,
            });
        },
    },
];
/** What the owner's own design works out on a bill, which no invoice says. */
const worksOut = {
    name: 'A bill works out what is approved at once',
    draft: () => (0, three_in_one_setup_js_1.set)([
        {
            kind: 'addField',
            entity: (0, three_in_one_setup_js_1.entity)(`${exports.BILL}_lines`),
            field: {
                label: 'Approved at once',
                type: 'money',
                currency: { kind: 'stored', fieldLabel: 'Currency' },
            },
        },
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: (0, three_in_one_setup_js_1.entity)(`${exports.BILL}_lines`),
            value: {
                kind: 'derived',
                fieldId: (0, three_in_one_setup_js_1.field)(`${exports.BILL}_lines_approved_at_once`),
                expression: {
                    kind: 'arithmetic',
                    operator: 'multiply',
                    left: { kind: 'field', fieldId: (0, three_in_one_setup_js_1.field)(`${exports.BILL}_lines_amount`) },
                    right: { kind: 'decimalLiteral', value: '0.5' },
                },
            },
        },
    ]),
};
/**
 * RULE ZERO, point 11: a pair of types a company made up in Customize, in
 * another trade and with its own words. No code names either of them.
 */
exports.BERTH = 'custom_berth_charge';
exports.HARBOUR_COST = 'custom_harbour_cost';
const madeUp = [
    {
        name: 'Berths and what they charge',
        draft: (authored) => (0, index_js_1.draftLinkedDocument)(authored, (0, three_in_one_setup_js_1.entity)('location'), 'Berth stay', 'exactDecimal', {
            linesLabel: 'Nights',
            valueLabel: 'Metres',
            columns: [
                { label: 'A metre', format: 'money' },
                { label: 'Fee', format: 'money' },
            ],
            headerReference: { target: (0, three_in_one_setup_js_1.entity)('party'), label: 'Skipper' },
            reference: { target: (0, three_in_one_setup_js_1.entity)('item'), label: 'Berth' },
            stock: 'demandAndTakeWithCost',
            invoice: { label: 'Berth charge', amountLabel: 'Fee', prefix: 'BC' },
        }),
    },
    {
        name: 'Harbour costs',
        draft: (authored) => (0, index_js_1.draftSupplierSettlement)(authored, 'Harbour cost', {
            target: (0, three_in_one_setup_js_1.entity)('party'),
            prefix: 'HC',
            paymentLabel: 'Harbour payment',
            paymentPrefix: 'HP',
            applicationLabel: 'Harbour payment use',
        }),
    },
];
exports.OWN_BILL_STEPS = [
    ...exports.BEFORE_OWN_BILLS,
    ...madeUp,
    worksOut,
    { name: 'Bills between own companies', draft: (0, exports.asDrafted)((0, exports.becomesBill)()) },
    {
        name: 'Berth charges become harbour costs',
        draft: (0, exports.asDrafted)({
            kind: 'declareOwnCompanyBills',
            invoice: (0, three_in_one_setup_js_1.entity)(exports.BERTH),
            bill: (0, three_in_one_setup_js_1.entity)(exports.HARBOUR_COST),
            cells: [
                `${(0, three_in_one_setup_js_1.field)(`${exports.BERTH}_lines_item`)} ${(0, three_in_one_setup_js_1.field)(`${exports.HARBOUR_COST}_lines_item`)}`,
            ],
            show: true,
        }),
    },
];
const made = new Map();
function ownBillsDesign(steps = exports.OWN_BILL_STEPS) {
    const known = made.get(steps) ?? (0, three_in_one_setup_js_1.composeSteps)(steps);
    made.set(steps, known);
    return known;
}
