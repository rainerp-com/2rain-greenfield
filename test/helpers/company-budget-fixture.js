"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.noBudget = exports.newBudget = exports.isBudget = exports.budgetType = exports.budgetField = exports.BUDGET = exports.NS = void 0;
exports.budgetRelease = budgetRelease;
/**
 * BUDGET-CHARTS-1 test fixture (rule 17: a test case only): a company's own
 * record type with an account code, a month and an amount, named as its
 * budget. Invented figures.
 */
const apply_js_1 = require("../../packages/customization/src/apply.js");
const as_drafted_js_1 = require("./as-drafted.js");
const change_history_fixture_js_1 = require("./change-history-fixture.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
exports.NS = 'northstar.app';
exports.BUDGET = `${exports.NS}:entity.custom_budget_row`;
const budgetField = (name) => `${exports.NS}:field.custom_budget_row_${name}`;
exports.budgetField = budgetField;
const budgetType = (more = []) => ({
    kind: 'addRecordType',
    label: 'Budget row',
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Account', type: 'text', required: true },
        { label: 'Month', type: 'date', required: true },
        {
            label: 'Amount',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
            required: true,
        },
        ...more,
    ],
});
exports.budgetType = budgetType;
exports.isBudget = {
    kind: 'declareBudget',
    entity: exports.BUDGET,
    account: (0, exports.budgetField)('account'),
    month: (0, exports.budgetField)('month'),
    amountField: (0, exports.budgetField)('amount'),
};
/** The same as it is drafted today: with the page for its rows. */
exports.newBudget = (0, as_drafted_js_1.asDrafted)({}, exports.isBudget);
exports.noBudget = {
    kind: 'declareBudget',
    entity: exports.BUDGET,
    remove: 'yes',
};
/** The compiled application, ready to install. */
function budgetRelease(chain = [(0, exports.budgetType)(), exports.isBudget]) {
    const authored = (0, change_history_fixture_js_1.authoredWith)(chain);
    authored.package = (0, change_history_fixture_js_1.baseAuthored)().package;
    return (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, apply_js_1.customPermissionBindings)(authored));
}
