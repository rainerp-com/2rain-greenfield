"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-259 (estimate 90 s)
/**
 * BATCH-271, a joined test on PostgreSQL: a supplier's bill from the old system
 * (MOVE-IN-1) is paid in a payment run like any other, and the cash flow
 * statement (BOOKS-MONTH-1) shows that payment and nothing of the opening:
 * 450.00 brought in, payable 0.00, bank -450.00, opening balances unchanged.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const source_report_designs_js_1 = require("../helpers/source-report-designs.js");
const as_drafted_js_1 = require("../helpers/as-drafted.js");
const change_history_fixture_js_1 = require("../helpers/change-history-fixture.js");
const move_in_world_js_1 = require("../helpers/move-in-world.js");
const CASH_FLOW = (0, source_report_designs_js_1.cashFlowReport)();
(0, node_test_1.default)('an opening supplier bill is paid in a run, and only the payment is cash', { timeout: 900_000 }, () => (0, monthly_books_world_js_1.withMonthlyBooks)('batch-271-opening', [
    (0, monthly_books_world_js_1.supplierTypes)(),
    (0, monthly_books_world_js_1.ticksToPay)(),
    CASH_FLOW,
    (0, as_drafted_js_1.asDrafted)((0, change_history_fixture_js_1.authoredWith)([(0, monthly_books_world_js_1.supplierTypes)()]), {
        kind: 'declareOpenItemCarryIn',
        entity: monthly_books_world_js_1.BILL_TYPE,
    }),
], async (w) => {
    await w.asOwner("SELECT north_star_internal.ledger_put_account($1,gen_random_uuid(),'3900','northstar.ledger:role.opening_balance','Opening balances',true)", [agent_world_js_1.COMPANY]);
    await w.supplier('Supplier A');
    const start = (0, monthly_books_world_js_1.firstOf)(-8);
    const before = new Date(Date.parse(start) - 86_400_000)
        .toISOString()
        .slice(0, 10);
    const cash = async (from, through) => {
        const page = await w.visit((0, source_report_designs_js_1.booksReportUrl)(w.app.baseUrl, CASH_FLOW, agent_world_js_1.COMPANY, {
            from,
            through,
        }));
        strict_1.default.equal(page.status, 200, page.text.slice(0, 500));
        return page.text;
    };
    const list = `${w.app.baseUrl}/?${new URLSearchParams({
        importFile: `${monthly_books_world_js_1.NS}:surface.custom_office_bill_list`,
        importCompany: agent_world_js_1.COMPANY,
    }).toString()}`;
    const read = await w.visit(list, (0, move_in_world_js_1.pastedBills)([['Supplier A', 'OLD-7', before, '', '450.00']], '450.00'));
    strict_1.default.equal(read.status, 200, read.text.slice(0, 900));
    const entered = await w.visit(list, (0, move_in_world_js_1.formOf)(read.html));
    strict_1.default.match(entered.text, /Added 1 record/u);
    strict_1.default.deepEqual(await w.books(), {
        '2000': '-45000',
        '3900': '45000',
    });
    const [bill] = await w.documents(monthly_books_world_js_1.BILL_TYPE);
    strict_1.default.equal(bill.balance, '450');
    strict_1.default.doesNotMatch(await cash(start, (0, monthly_books_world_js_1.today)()), /450\.00/u, 'a bill of the old system moved cash');
    const run = w.listUrl('custom_office_bill');
    const open = await w.visit(run);
    const name = `tick_${bill.id}`;
    const ticked = new RegExp(`name="${name}" type="checkbox" value="([^"]+)"`, 'u').exec(open.html);
    strict_1.default.ok(ticked, 'an opening bill is not among those to pay');
    const review = await w.visit(run, {
        [name]: ticked[1],
        tickButton: 'Pay the ticked bills',
        ask_date: (0, monthly_books_world_js_1.today)(),
        ask_account: w.accounts.get(`${agent_world_js_1.COMPANY} 1010`),
        tickStep: 'review',
    });
    strict_1.default.match(review.text, /1 row, CAD 450\.00/u);
    const paid = await w.visit(run, {
        ...review.fields,
        tickStep: 'press',
    });
    strict_1.default.match(paid.text, /Done: 1 row, CAD 450\.00/u);
    strict_1.default.deepEqual(await w.books(), { '1010': '-45000', '2000': '0', '3900': '45000' }, 'the payment of an opening bill is not payable against the bank');
    strict_1.default.equal((await w.documents(monthly_books_world_js_1.BILL_TYPE))[0].state, 'settled');
    const flow = await cash((0, monthly_books_world_js_1.firstOf)(0), (0, monthly_books_world_js_1.today)());
    strict_1.default.match(flow, /Suppliers and costs owed 0\.00 450\.00 -450\.00/u, 'the payment of an opening bill is not in the cash flow');
    strict_1.default.match(flow, /Movement 0\.00 450\.00 -450\.00/u);
}));
