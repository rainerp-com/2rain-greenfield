"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-591 (estimate 90 s)
/**
 * CUSTOMER-TERMS-1 on PostgreSQL, the side we owe: a supplier's bill is due
 * after the days agreed with that supplier, else the company's. The list of
 * bills to pay and "Who we owe" read the bill's own date, and an old bill
 * brought in keeps the date it came with.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const as_drafted_js_1 = require("../helpers/as-drafted.js");
const change_history_fixture_js_1 = require("../helpers/change-history-fixture.js");
const move_in_world_js_1 = require("../helpers/move-in-world.js");
const plus = (day, days) => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
/** As a list writes a day. */
const shownDay = (day) => new Date(day).toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
    year: 'numeric',
});
(0, node_test_1.default)('a supplier’s bill is due after his days', { timeout: 900_000 }, () => (0, monthly_books_world_js_1.withMonthlyBooks)('customer-terms-supplier', [
    (0, monthly_books_world_js_1.supplierTypes)(),
    (0, monthly_books_world_js_1.ticksToPay)(),
    { kind: 'declareDueTerms', entity: monthly_books_world_js_1.BILL_TYPE, companyDays: '30' },
    (0, as_drafted_js_1.asDrafted)((0, change_history_fixture_js_1.authoredWith)([(0, monthly_books_world_js_1.supplierTypes)()]), {
        kind: 'declareOpenItemCarryIn',
        entity: monthly_books_world_js_1.BILL_TYPE,
    }),
], async (w) => {
    await w.asOwner("SELECT north_star_internal.ledger_put_account($1,gen_random_uuid(),'3900','northstar.ledger:role.opening_balance','Opening balances',true)", [agent_world_js_1.COMPANY]);
    const due = async (id) => (await w.world.read('custom_office_bill', id)).values[`${monthly_books_world_js_1.NS}:field.custom_office_bill_due_date`];
    const days = async (id, count) => {
        const done = await w.world.invoke('party_update', {
            recordId: id,
            expectedRevision: (await w.world.read('party', id)).revision,
            patch: { [`${monthly_books_world_js_1.NS}:field.custom_party_days_to_pay`]: String(count) },
        });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    };
    const day = (0, monthly_books_world_js_1.firstOf)(-2);
    const steel = await w.supplier('Steel');
    const paper = await w.supplier('Paper');
    await days(steel, 14);
    const first = await w.bill(steel, 'Plates', '100', day);
    const second = await w.bill(paper, 'Rolls', '50', day);
    strict_1.default.equal(await due(first), plus(day, 14));
    strict_1.default.equal(await due(second), plus(day, 30));
    // Agreed anew: what is issued stays, the next one follows.
    await days(steel, 60);
    strict_1.default.equal(await due(first), plus(day, 14));
    strict_1.default.equal(await due(await w.bill(steel, 'Bars', '25', day)), plus(day, 60));
    const open = await w.visit(w.listUrl('custom_office_bill'));
    for (const shown of [plus(day, 14), plus(day, 30), plus(day, 60)])
        strict_1.default.ok(open.text.includes(shownDay(shown)), open.text.slice(0, 1200));
    const owed = await w.visit(`${w.app.baseUrl}/?openAccounts=payable&company=${agent_world_js_1.COMPANY}&account=${steel}`);
    // 100.00 and 25.00 stand in different ages, by their own dates.
    strict_1.default.match(owed.text, /We owe Paper .*50\.00.* Steel .*100\.00/u);
    strict_1.default.doesNotMatch(owed.text, /Steel 0\.00 0\.00 0\.00 125\.00/u);
    // Brought in from the old system: its own date, not ours.
    const list = `${w.app.baseUrl}/?${new URLSearchParams({
        importFile: `${monthly_books_world_js_1.NS}:surface.custom_office_bill_list`,
        importCompany: agent_world_js_1.COMPANY,
    }).toString()}`;
    const old = plus((0, monthly_books_world_js_1.firstOf)(-8), -20);
    const read = await w.visit(list, (0, move_in_world_js_1.pastedBills)([['Steel', 'OLD-1', old, plus(old, 3), '7.00']], '7.00'));
    const entered = await w.visit(list, (0, move_in_world_js_1.formOf)(read.html));
    strict_1.default.match(entered.text, /Added 1 record/u, read.text.slice(0, 900));
    const { rows } = await w.pool.query(`SELECT count(*)::text AS n FROM ${w.table(monthly_books_world_js_1.BILL_TYPE).name}
          WHERE ${w.table(monthly_books_world_js_1.BILL_TYPE).column(`${monthly_books_world_js_1.NS}:field.custom_office_bill_due_date`)} = $1`, [plus(old, 3)]);
    strict_1.default.equal(rows[0].n, '1');
}));
