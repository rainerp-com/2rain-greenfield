"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-630 (estimate 100 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const line_account_world_js_1 = require("../helpers/line-account-world.js");
const supplier_tax_world_js_1 = require("../helpers/supplier-tax-world.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_credit_lines_js_1 = require("../helpers/staff-credit-lines.js");
const staff_held_money_js_1 = require("../helpers/staff-held-money.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
// CREDIT-LINE-ACCOUNT-1 with sales tax: invented rates, tax A 10 %, tax B 4 %.
// The price goes back to the account of its line, each tax to its own.
(0, node_test_1.default)('a credit with sales tax lowers the account of each line and gives each tax back', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f);
        const model = await session.active();
        const c = await (0, staff_credit_lines_js_1.creditBench)(f, session, model.permissions);
        const { b, accounts, credit } = c;
        const w = await (0, line_account_world_js_1.lineAccountBench)(f, model.permissions, c);
        const taxes = await (0, supplier_tax_world_js_1.supplierTaxes)(f.pool, c.scope);
        await taxes.account('2100', [supplier_tax_world_js_1.TAX_A], 'tax_payable');
        await taxes.account('2110', [supplier_tax_world_js_1.TAX_B], 'tax_payable');
        await taxes.account('1300', [supplier_tax_world_js_1.TAX_A, supplier_tax_world_js_1.TAX_H]);
        const bill = await w.billed(['30', line_account_world_js_1.REVENUE, 'BOTH'], ['15', line_account_world_js_1.OTHER_INCOME, 'ONLY-A']);
        strict_1.default.deepEqual(await accounts(bill.id), [
            '1100 D 5070',
            '2100 C 450',
            '2110 C 120',
            '4000 C 3000',
            '4500 C 1500',
        ]);
        const [work, hall] = bill.lines;
        const part = await credit(bill, [[hall, '5']]);
        await b.issue(staff_held_money_js_1.CREDIT, part);
        strict_1.default.deepEqual(await accounts(part), ['1100 C 550', '2100 D 50', '4500 D 500'], 'a taxed credit lowered another account than its line’s');
        const rest = await credit(bill, [
            [work, '30'],
            [hall, '10'],
        ]);
        await b.issue(staff_held_money_js_1.CREDIT, rest);
        strict_1.default.deepEqual(await accounts(rest), [
            '1100 C 4520',
            '2100 D 400',
            '2110 D 120',
            '4000 D 3000',
            '4500 D 1000',
        ]);
        strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, bill.id)).balance, '0');
        strict_1.default.deepEqual(await b.net(), {}, 'the books are not as before');
        // ---- a supplier's bill, its tax claimed back: both go back with it
        const cost = await w.supplied(['30', line_account_world_js_1.EXPENSE, 'ONLY-A'], ['15', line_account_world_js_1.OTHER_EXPENSE, 'ONLY-A']);
        strict_1.default.deepEqual(await accounts(cost.id), [
            '1300 D 450',
            '2000 C 4950',
            '6000 D 3000',
            '6900 D 1500',
        ]);
        const less = await w.supplierCredit(cost, [
            [cost.lines[0], '30'],
            [cost.lines[1], '15'],
        ]);
        await b.issue(line_account_world_js_1.SUPPLIER_CREDIT, less);
        strict_1.default.deepEqual(await accounts(less), ['1300 C 450', '2000 D 4950', '6000 C 3000', '6900 C 1500'], 'a taxed supplier credit lowered another account than its line’s');
        strict_1.default.deepEqual(await b.net(), {}, 'the books are not as before');
        // TAX-IN-COST-1: a tax claimed by half stands in the cost by half, and the
        // credit takes both halves back from where they stand.
        const half = await w.supplied(['20', line_account_world_js_1.EXPENSE, 'ONLY-H']);
        const halved = await w.supplierCredit(half, [[half.lines[0], '20']]);
        await b.issue(line_account_world_js_1.SUPPLIER_CREDIT, halved);
        strict_1.default.deepEqual(await accounts(halved), ['1300 C 100', '2000 D 2200', '6000 C 2100'], 'a credit gave back another tax than was claimed');
        strict_1.default.deepEqual(await b.net(), {}, 'the books are not as before');
    }, { drafts: true, initial: (0, line_account_world_js_1.lineAccountInitial)('taxed') });
});
