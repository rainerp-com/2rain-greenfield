"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.inShares = exports.supplierCredit = exports.withTax = exports.bought = exports.sold = exports.SUPPLIER_CREDIT = exports.SUPPLIER_BILL = exports.FIXED_ASSET = exports.OTHER_EXPENSE = exports.EXPENSE = exports.OTHER_INCOME = exports.REVENUE = exports.projects = exports.PHASE = exports.PROJECT = void 0;
/**
 * CREDIT-LINE-ACCOUNT-1: the changes of `line-account-world.ts`, without a
 * database, so a unit test may use them: bills whose lines choose between
 * accounts, a supplier's credit line by line, and projects agreed in phases
 * and billed in shares.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const BILL = 'custom_customer_bill';
exports.PROJECT = 'custom_projects';
exports.PHASE = `${exports.PROJECT}_lines`;
const stored = { kind: 'stored', fieldLabel: 'Currency' };
exports.projects = {
    name: 'Projects agreed in phases',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Projects', [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
        ]),
        (0, three_in_one_setup_js_1.link)((0, three_in_one_setup_js_1.entity)(exports.PROJECT), 'Customer', (0, three_in_one_setup_js_1.entity)('party')),
        {
            kind: 'addLineTable',
            entity: (0, three_in_one_setup_js_1.entity)(exports.PROJECT),
            label: 'Phases',
            fields: [
                { label: 'Phase', type: 'text' },
                { label: 'Agreed', type: 'money', currency: stored },
                { label: 'Deposit', type: 'money', currency: stored },
            ],
        },
    ]),
};
exports.REVENUE = 'northstar.ledger:role.revenue';
exports.OTHER_INCOME = 'northstar.ledger:role.other_income';
exports.EXPENSE = 'northstar.ledger:role.expense';
exports.OTHER_EXPENSE = 'northstar.ledger:role.other_expense';
exports.FIXED_ASSET = 'northstar.ledger:role.fixed_asset';
exports.SUPPLIER_BILL = 'custom_supplier_bill';
exports.SUPPLIER_CREDIT = 'custom_supplier_credit';
const choosing = (type, label, prefix, direction, roles) => ({
    name: `${label}: its lines choose between two accounts`,
    draft: () => {
        const patches = (0, linked_document_draft_js_1.openDocument)((0, three_in_one_setup_js_1.entity)(type), label, (0, three_in_one_setup_js_1.entity)('party'), prefix, 'debit', direction);
        return (0, three_in_one_setup_js_1.set)([
            ...patches.slice(0, -1),
            { ...patches.at(-1), allowedRoleIds: roles, lineChoosesAccount: true },
        ]);
    },
});
exports.sold = choosing(BILL, 'Customer bill', 'CB', 'receivable', [
    exports.OTHER_INCOME,
    exports.REVENUE,
]);
exports.bought = choosing(exports.SUPPLIER_BILL, 'Supplier bill', 'SB', 'payable', [exports.EXPENSE, exports.FIXED_ASSET, exports.OTHER_EXPENSE]);
const withTax = (type) => ({
    name: `Sales tax on ${type}`,
    draft: () => ({
        kind: 'declareDocumentTax',
        schemaVersion: 'v6',
        entity: (0, three_in_one_setup_js_1.entity)(type),
    }),
});
exports.withTax = withTax;
exports.supplierCredit = {
    name: 'A credit of that supplier bill, line by line',
    draft: (authored) => {
        const made = (0, index_js_1.draftSettlement)(authored, 'Supplier credit', {
            target: (0, three_in_one_setup_js_1.entity)(exports.SUPPLIER_BILL),
            applicationLabel: 'Supplier credit use',
            prefix: 'SC',
            creditRole: record_members_js_1.CREDIT_INVOICE_LINES,
        });
        strict_1.default.ok(made, 'no credit line by line is offered for a supplier bill');
        return made;
    },
};
/** Row (11): the account is asked beside the choice, as for a whole line. */
exports.inShares = {
    name: 'Projects bill their phases in shares, onto 4500',
    draft: (authored) => {
        const offers = (0, index_js_1.shareBillingTargets)(authored).filter((t) => t.source === (0, three_in_one_setup_js_1.entity)(exports.PROJECT) &&
            t.document === (0, three_in_one_setup_js_1.entity)(BILL) &&
            t.amount === (0, three_in_one_setup_js_1.field)(`${exports.PHASE}_agreed`) &&
            t.share?.deposit === undefined);
        strict_1.default.equal(offers.length, 1, 'no offer to bill the phases in shares');
        const [offer] = offers;
        strict_1.default.throws(() => (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offer), 'Bill phases'), /Choose the one these lines are posted to: /u, 'the account of a share was not asked');
        const drafted = (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offer), 'Bill phases', {}, undefined, undefined, undefined, exports.OTHER_INCOME);
        strict_1.default.match(drafted.account ?? '', /^Each line is posted to /u);
        return drafted.member;
    },
};
