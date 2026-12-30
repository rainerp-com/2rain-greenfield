"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-738 (estimate 240 s)
/**
 * TAX-IN-COST-1: whoever may issue a bill may issue it with tax that is not
 * claimed back; where that tax went is told only to who may read what the goods
 * cost, in the database's own answer and not only on the page. And no bill that
 * passes without such a tax waits because of it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const cost_home_world_js_1 = require("../helpers/cost-home-world.js");
const ledger_closed_through_fixture_js_1 = require("../helpers/ledger-closed-through-fixture.js");
const supplier_credit_world_js_1 = require("../helpers/supplier-credit-world.js");
const tax_in_cost_world_js_1 = require("../helpers/tax-in-cost-world.js");
const ago = (days) => new Date(Date.now() - days * 86_400_000);
(0, node_test_1.default)('TAX-IN-COST-1: who may, who is told, and what does not stop a bill', async (t) => {
    await (0, tax_in_cost_world_js_1.withTaxInCost)('tax-in-cost-rights', async (w) => {
        const { operation: op, changed, told, taxed } = w;
        const buyer = await w.runtime.entry.run(cost_home_world_js_1.PEOPLE.BUYER, (view) => Promise.resolve(view.principalId));
        /** The database's own answers for the review, as this person. */
        const raw = async (bill) => (await w.scoped(`SELECT set_config('north_star.principal_id',$4,true),
                  platform.open_item_issue_posting_review(p.release_id,$1,$2,$3) AS review,
                  platform.open_item_post_preview(p.release_id,$1,$2,$3) AS preview
             FROM platform.active_release_pointers p`, [op.issueBill, bill, agent_world_js_1.COMPANY, buyer]))[0];
        await t.test('without the right to costs, or to the job', async (own) => {
            const role = await (0, cost_home_world_js_1.roleOf)(w, w.pool);
            const bought = async (name) => {
                const item = await w.item(name);
                const lot = await w.lot(item, '10', '12');
                const job = await w.takeOut(item, '4');
                const bill = await taxed(lot, '10', '12', '120', 'A-AND-B');
                return { item, lot, job, bill };
            };
            const entry = {
                accrued_liability: 12000,
                cost_of_sales: 336,
                inventory_asset: 504,
                payable: -13440,
                tax_recoverable: 600,
            };
            await own.test('both rights: every line and its record', async () => {
                await role([]);
                const { bill, job } = await bought('TOLD');
                const seen = await (0, cost_home_world_js_1.review)(w, cost_home_world_js_1.PEOPLE.BUYER, op.issueBill, bill);
                strict_1.default.match(seen.review.summary, /CAD 3\.36 goes to cost of sales/u);
                strict_1.default.ok(JSON.stringify((await raw(bill)).preview).includes(job));
            });
            for (const [name, right] of [
                ['to read arrivals’ costs', 'custom_goods_receipts_read'],
                ['to read what stock costs', 'inventory_movement_read'],
            ])
                await own.test(`not ${name}: one total, and it is issued`, async () => {
                    await role([right]);
                    const { bill, job, item } = await bought(`HIDDEN-${right.slice(0, 5)}`);
                    const seen = await (0, cost_home_world_js_1.review)(w, cost_home_world_js_1.PEOPLE.BUYER, op.issueBill, bill);
                    strict_1.default.match(seen.review.summary, /CAD 8\.40 of tax is not claimed back and is part of what the goods cost\./u);
                    const page = JSON.stringify(seen.review);
                    for (const secret of ['5.04', '3.36', job])
                        strict_1.default.ok(!page.includes(secret), `the page tells ${secret}`);
                    strict_1.default.ok(seen.review.rows.some((row) => row[0] === 'Goods on this bill' && row[3] === '8.40'), page);
                    const answers = await raw(bill);
                    for (const answer of [answers.review, answers.preview]) {
                        strict_1.default.equal(answer.priceDifference, undefined);
                        for (const secret of ['"504"', '"336"', job])
                            strict_1.default.ok(!JSON.stringify(answer).includes(secret), `the database tells ${secret}`);
                    }
                    strict_1.default.deepEqual(await changed(() => (0, cost_home_world_js_1.press)(w, cost_home_world_js_1.PEOPLE.BUYER, op.issueBill, seen)), entry);
                    strict_1.default.equal(await w.onRecord(job), 4800 + 336);
                    strict_1.default.deepEqual(await told(item), ['6', 'CAD 77.04', 'CAD 12.84']);
                });
            await own.test('not the job: the amount, never which', async () => {
                await role(['custom_sales_orders_read']);
                const { bill, job } = await bought('CLOSEDJOB');
                const seen = await (0, cost_home_world_js_1.review)(w, cost_home_world_js_1.PEOPLE.BUYER, op.issueBill, bill);
                strict_1.default.match(seen.review.summary, /CAD 3\.36 on a record you cannot open/u);
                strict_1.default.ok(!JSON.stringify(seen.review).includes(job));
                strict_1.default.ok(!JSON.stringify(await raw(bill)).includes(job));
                strict_1.default.deepEqual(await changed(() => (0, cost_home_world_js_1.press)(w, cost_home_world_js_1.PEOPLE.BUYER, op.issueBill, seen)), entry);
                strict_1.default.equal(await w.onRecord(job), 4800 + 336);
            });
            await own.test('another price still asks for both rights', async () => {
                for (const right of [
                    'custom_supplier_bills_stock_cost_add',
                    'custom_goods_receipts_read',
                ]) {
                    await role([right]);
                    const lot = await w.lot(await w.item(`P${right.slice(-9)}`), '10', '12');
                    for (const [quantity, price, amount] of [
                        ['10', '13', '130'],
                        ['6', '12', '72'],
                    ])
                        await strict_1.default.rejects((0, cost_home_world_js_1.review)(w, cost_home_world_js_1.PEOPLE.BUYER, op.issueBill, await taxed(lot, quantity, price, amount, 'A-AND-B')), {
                            message: 'openItemPost.stockLineExpense: northstar.ledger:role.expense',
                        });
                }
                // And another price on goods of a job they may not open.
                await role(['custom_sales_orders_read']);
                const { lot } = await bought('PRICEDJOB');
                const before = await w.balances();
                await strict_1.default.rejects((0, cost_home_world_js_1.review)(w, cost_home_world_js_1.PEOPLE.BUYER, op.issueBill, await taxed(lot, '10', '13', '130', 'A-AND-B')), /taken for a record that is archived, that you may not read/u);
                strict_1.default.deepEqual(await w.balances(), before);
            });
        });
        await t.test('goods that went back before the bill', async () => {
            const item = await w.item('BACKFIRST');
            const lot = await w.lot(item, '10', '12');
            await w.back(lot, '2');
            const bill = await taxed(lot, '8', '12', '96', 'A-AND-B');
            strict_1.default.deepEqual(await changed(() => w.confirm(bill, op.issueBill)), {
                accrued_liability: 9600,
                inventory_asset: 672,
                payable: -10752,
                tax_recoverable: 480,
            });
            strict_1.default.deepEqual(await told(item), ['8', 'CAD 102.72', 'CAD 12.84']);
            strict_1.default.equal(await w.agree('8 billed after 2 went back'), '0');
        });
        await t.test('3 taken, then 2 back: 2.02 on the job', async () => {
            const item = await w.item('TAKENFIRST');
            const lot = await w.lot(item, '10', '12');
            const job = await w.takeOut(item, '3');
            await w.back(lot, '2');
            const bill = await taxed(lot, '8', '12', '96', 'A-AND-B');
            strict_1.default.deepEqual(await changed(() => w.confirm(bill, op.issueBill)), {
                accrued_liability: 9600,
                cost_of_sales: 202,
                inventory_asset: 470,
                payable: -10752,
                tax_recoverable: 480,
            });
            strict_1.default.equal(await w.onRecord(job), 3600 + 202);
            await w.agree('taken before the return');
        });
        await t.test('a bill dated the month before its goods', async () => {
            const item = await w.item('EARLYTAX');
            const lot = await w.lot(item, '10', '12', ago(1));
            const day = (0, supplier_credit_world_js_1.dayOf)(ago(35));
            const bill = await w.draftBill(lot, [{ quantity: '10', price: '12', amount: '120', code: 'A-AND-B' }], { document_date: day });
            await w.confirm(bill, op.issueBill);
            const { rows } = await w.pool.query('SELECT accounting_date::text AS day FROM platform.ledger_entries WHERE record_id=$1', [bill]);
            strict_1.default.deepEqual(rows, [{ day }], 'the paper lost its own day');
            strict_1.default.deepEqual(await told(item), ['10', 'CAD 128.40', 'CAD 12.84']);
            strict_1.default.equal(await w.agree('an early bill'), '0');
            // Another price still wants its goods to be here on that day.
            const other = await w.lot(await w.item('EARLYPRICE'), '10', '12', ago(1));
            await strict_1.default.rejects(w.review(await w.draftBill(other, [{ quantity: '10', price: '13', amount: '130', code: 'A-AND-B' }], { document_date: day }), op.issueBill), /and its goods came in on/u);
            await w.voidIt(supplier_credit_world_js_1.T.bill, bill);
            await w.agree('its void');
        });
        await t.test('a job archived since keeps its share', async () => {
            const item = await w.item('ARCHIVED');
            const lot = await w.lot(item, '10', '12');
            const job = await w.takeOut(item, '4');
            const archived = (at) => w.pool.query(`UPDATE north_star_module.${(0, storage_js_1.physicalNameFor)('table', `northstar.app:entity.${supplier_credit_world_js_1.T.sale}`)}
              SET archived_at=${at} WHERE record_id=$1`, [job]);
            await archived('clock_timestamp()');
            await w.confirm(await taxed(lot, '10', '12', '120', 'A-AND-B'), op.issueBill);
            await archived('NULL');
            strict_1.default.equal(await w.onRecord(job), 4800 + 336);
            await w.agree('on an archived job');
        });
        await t.test('a closed month', async () => {
            const lot = await w.lot(await w.item('CLOSED'), '10', '12', ago(1));
            const bill = await w.draftBill(lot, [{ quantity: '10', price: '12', amount: '120', code: 'A-AND-B' }], { document_date: (0, supplier_credit_world_js_1.dayOf)(ago(70)) });
            const close = (day) => (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(w.pool, 'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1', [agent_world_js_1.COMPANY, day]);
            await close((0, supplier_credit_world_js_1.dayOf)(ago(60)));
            const before = await w.balances();
            await strict_1.default.rejects(w.confirm(bill, op.issueBill), /closed/iu);
            strict_1.default.deepEqual(await w.balances(), before);
            await close(null);
            await w.confirm(bill, op.issueBill);
            await w.agree('after the month was opened');
        });
    });
});
