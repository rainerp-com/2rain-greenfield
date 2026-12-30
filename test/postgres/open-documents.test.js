"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-228 (estimate 70 s)
/**
 * TICK-ACT-1: a list over the source "open documents", made in Customize from
 * its ready design, with a button over its ticked rows: bills of two types of
 * one supplier are paid with one payment.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const one_list_away_js_1 = require("../helpers/one-list-away.js");
const monthly_books_designs_js_1 = require("../helpers/monthly-books-designs.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const source_lists_js_1 = require("../helpers/source-lists.js");
const LIST = 'custom_bills_to_pay';
const SURFACE = `${monthly_books_world_js_1.NS}:surface.${LIST}_list`;
const FREIGHT = 'custom_freight_bill';
(0, node_test_1.default)('TICK-ACT-1: bills of two types stand in one list, and one payment settles both', { timeout: 900_000 }, async (t) => {
    const types = [(0, monthly_books_world_js_1.supplierTypes)(), (0, monthly_books_designs_js_1.freightTypes)()];
    // The ready list brings its button "Pay".
    const list = (0, source_lists_js_1.readyList)(index_js_1.OPEN_DOCUMENTS_SOURCE)((0, monthly_books_designs_js_1.booksAuthored)(types));
    await (0, monthly_books_world_js_1.withMonthlyBooks)('open-documents', [...types, list], async (w) => {
        const a = await w.supplier('Supplier A');
        const b = await w.supplier('Supplier B');
        const bank = w.accounts.get(`${agent_world_js_1.COMPANY} 1010`);
        const day = (0, monthly_books_world_js_1.firstOf)(-1);
        const goods = await w.bill(a, 'A goods', '100', day);
        const freight = await w.bill(a, 'A freight', '50', day, agent_world_js_1.COMPANY, undefined, FREIGHT);
        const other = await w.bill(b, 'B goods', '25', day);
        const read = () => w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => (0, source_lists_js_1.readSourceView)(w.app.runtime.queryGateway, view, SURFACE, 'To pay', agent_world_js_1.COMPANY));
        const page = `${w.app.baseUrl}/?${new URLSearchParams({ surface: SURFACE, [`${monthly_books_world_js_1.NS}:parameter.custom_office_bill_list_legal_entity_scope`]: agent_world_js_1.COMPANY }).toString()}`;
        await t.test('without one list, each in turn, no other bill', async () => {
            const { asked } = await (0, one_list_away_js_1.oneListAway)({
                admin: w.pool,
                gateway: w.app.runtime.queryGateway,
                run: (work) => w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => work(view)),
                company: agent_world_js_1.COMPANY,
            });
            strict_1.default.deepEqual(asked, ['northstar.documents:source.open']);
        });
        await t.test('the list holds both types, with their sum', async () => {
            const shown = await read();
            strict_1.default.equal(shown.total, 3);
            strict_1.default.deepEqual(shown.rows
                .map(({ entityId, recordId }) => `${entityId} ${recordId}`)
                .sort(), [
                `${monthly_books_world_js_1.BILL_TYPE} ${goods}`,
                `${monthly_books_world_js_1.BILL_TYPE} ${other}`,
                `${monthly_books_world_js_1.NS}:entity.${FREIGHT} ${freight}`,
            ].sort());
            strict_1.default.deepEqual(shown.totals.map(({ sums }) => sums), [[{ in: 'CAD', value: '175' }]]);
            const open = await w.visit(page);
            for (const words of ['A goods', 'A freight', 'Supplier A', '175.00'])
                strict_1.default.ok(open.text.includes(words), open.text.slice(0, 900));
            for (const id of [goods, freight, other])
                strict_1.default.match(open.html, new RegExp(`name="tick_${id}"`, 'u'));
        });
        await t.test('ticked and paid: 150.00 to A for two types, 25.00 to B, bank −175.00', async () => {
            const ticked = {
                tickButton: 'Pay',
                ...Object.fromEntries((await read()).rows.map(({ entityId, recordId }) => [
                    `tick_${recordId}`,
                    `0 ${entityId}`,
                ])),
            };
            const asked = await w.visit(page, ticked);
            strict_1.default.equal(asked.status, 200, asked.text.slice(0, 600));
            const review = await w.visit(page, {
                ...asked.fields,
                ask_date: (0, monthly_books_world_js_1.today)(),
                ask_account: bank,
                tickStep: 'review',
            });
            strict_1.default.match(review.text, /3 rows, CAD 175\.00/u);
            strict_1.default.match(review.text, /Supplier A: CAD 150\.00/u);
            strict_1.default.match(review.text, /Supplier B: CAD 25\.00/u);
            strict_1.default.equal((await w.documents(monthly_books_world_js_1.PAYMENT_TYPE)).length, 0);
            const yes = { ...review.fields, tickStep: 'press' };
            const done = await w.visit(page, yes);
            strict_1.default.match(done.text, /Done: 3 rows, CAD 175\.00/u);
            strict_1.default.deepEqual((await w.documents(monthly_books_world_js_1.PAYMENT_TYPE)).map((p) => [
                p.total,
                p.balance,
                p.state,
            ]), [
                ['150', '0', 'settled'],
                ['25', '0', 'settled'],
            ]);
            for (const type of [monthly_books_world_js_1.BILL_TYPE, `${monthly_books_world_js_1.NS}:entity.${FREIGHT}`])
                for (const bill of await w.documents(type))
                    strict_1.default.equal(bill.balance, '0', bill.name);
            strict_1.default.deepEqual(await w.books(), {
                '1010': '-17500',
                '2000': '0',
                '6000': '17500',
            });
            strict_1.default.equal(await w.entries(), 5);
            strict_1.default.match((await w.visit(page, yes)).text, /This form was sent before/u);
            strict_1.default.equal(await w.entries(), 5, 'a bill was paid twice');
            strict_1.default.equal((await read()).total, 0);
        });
        await t.test('an open payment stands in the source and has no box', async () => {
            const paid = crypto.randomUUID();
            const own = (local) => `${monthly_books_world_js_1.NS}:field.custom_office_payment_${local}`;
            await w.world.invoke('custom_office_payment_create', {
                recordId: paid,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [own('name')]: 'In advance',
                    [own('currency')]: 'CAD',
                    [own('document_date')]: (0, monthly_books_world_js_1.today)(),
                    [own('amount')]: '40',
                },
                relations: {
                    [`${monthly_books_world_js_1.NS}:relation.custom_office_payment_supplier`]: b,
                },
            });
            await w.issue('custom_office_payment', paid, bank);
            // Not among what is owed; a made-up tick of it does nothing.
            strict_1.default.equal((await read()).total, 0);
            strict_1.default.ok(index_js_1.OPEN_DOCUMENT_WHAT.paid);
            const refused = await w.visit(page, {
                tickButton: 'Pay',
                [`tick_${paid}`]: `2 ${monthly_books_world_js_1.PAYMENT_TYPE}`,
            });
            strict_1.default.equal(refused.status, 422);
            strict_1.default.match(refused.text, /None of the rows you ticked/u);
        });
        await t.test('on page 2 of the list: its own rows are ticked, read and paid', async () => {
            for (let at = 0; at < 53; at++)
                await w.bill(b, `Small ${String(at + 1).padStart(2, '0')}`, '1', day);
            const next = `${page}&page=2`;
            const second = await w.visit(next);
            strict_1.default.equal(second.status, 200, second.text.slice(0, 600));
            strict_1.default.match(second.text, /Page 2 of 2/u);
            const boxes = Object.fromEntries([
                ...second.html.matchAll(/name="(tick_[^"]+)" type="checkbox" value="([^"]+)"/gu),
            ].map(([, name, value]) => [name, value]));
            // By hand: 53 bills, 50 on page 1.
            strict_1.default.equal(Object.keys(boxes).length, 3);
            const before = await w.books();
            const asked = await w.visit(next, { tickButton: 'Pay', ...boxes });
            strict_1.default.equal(asked.status, 200, asked.text.slice(0, 600));
            const review = await w.visit(next, {
                ...asked.fields,
                ask_date: (0, monthly_books_world_js_1.today)(),
                ask_account: bank,
                tickStep: 'review',
            });
            strict_1.default.match(review.text, /3 rows, CAD 3\.00/u);
            const paid = await w.visit(next, {
                ...review.fields,
                tickStep: 'press',
            });
            strict_1.default.match(paid.text, /Done: 3 rows, CAD 3\.00/u);
            strict_1.default.equal(Number((await w.books())['1010']) - Number(before['1010']), -300);
            strict_1.default.equal((await read()).total, 50);
        });
    });
});
