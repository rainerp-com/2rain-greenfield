"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.saidInitial = exports.USUAL = void 0;
/**
 * BILL-ACCOUNT-1: the taxed bills of `line-account-design.ts`, whose lines say
 * their account as well, as Customize adds it to a type that posts already; and
 * a supplier with a usual account that fills the line in.
 */
const line_account_design_js_1 = require("./line-account-design.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const staff_credit_lines_js_1 = require("./staff-credit-lines.js");
const staff_held_money_js_1 = require("./staff-held-money.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const saying = (type, roles) => ({
    name: `The lines of ${type} say their account`,
    draft: () => ({
        kind: 'declareOpenItemPosting',
        entity: (0, three_in_one_setup_js_1.entity)(type),
        defaultRoleId: roles[0],
        allowedRoleIds: roles,
        ...(roles.length > 1 && { lineChoosesAccount: true }),
        lineAccounts: true,
    }),
});
const usual = {
    name: 'The usual account of a supplier starts the line',
    draft: () => ({
        kind: 'addField',
        entity: (0, three_in_one_setup_js_1.entity)('party'),
        field: { label: 'Usual account', type: 'text' },
    }),
};
const starts = {
    name: 'The account of a line starts as the usual one of its supplier',
    draft: () => ({
        kind: 'declareStartingValue',
        entity: (0, three_in_one_setup_js_1.entity)(`${line_account_design_js_1.SUPPLIER_BILL}_lines`),
        fieldId: (0, three_in_one_setup_js_1.field)(`${line_account_design_js_1.SUPPLIER_BILL}_lines_account_number`),
        from: `${(0, three_in_one_setup_js_1.relation)(`${line_account_design_js_1.SUPPLIER_BILL}_lines_parent`)} ${(0, three_in_one_setup_js_1.relation)(`${line_account_design_js_1.SUPPLIER_BILL}_supplier`)} ${(0, three_in_one_setup_js_1.field)('custom_party_usual_account')}`,
    }),
};
exports.USUAL = {
    table: (0, storage_js_1.physicalNameFor)('table', (0, three_in_one_setup_js_1.entity)('party')),
    column: (0, storage_js_1.physicalNameFor)('column', (0, three_in_one_setup_js_1.field)('custom_party_usual_account')),
};
const saidInitial = () => (0, staff_credit_lines_js_1.billInitialWith)({
    bill: [
        line_account_design_js_1.sold,
        (0, line_account_design_js_1.withTax)(staff_held_money_js_1.BILL),
        line_account_design_js_1.bought,
        (0, line_account_design_js_1.withTax)(line_account_design_js_1.SUPPLIER_BILL),
        saying(staff_held_money_js_1.BILL, [line_account_design_js_1.REVENUE, line_account_design_js_1.OTHER_INCOME]),
        saying(line_account_design_js_1.SUPPLIER_BILL, [line_account_design_js_1.EXPENSE, line_account_design_js_1.FIXED_ASSET, line_account_design_js_1.OTHER_EXPENSE]),
        usual,
        starts,
    ],
    after: [line_account_design_js_1.supplierCredit, saying(staff_held_money_js_1.TYPED, [line_account_design_js_1.REVENUE])],
}, 'lineCredit', 'typedCredit');
exports.saidInitial = saidInitial;
