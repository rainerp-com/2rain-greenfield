"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-536 (estimate 252 s)
/**
 * SUPPLIER-CREDIT-1 on PostgreSQL, around the credit itself: goods used at an
 * average with the way out the refusal names, "Returned, credit expected" on
 * each page that shows it, a confirmation repeated later and a closed
 * day.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const stock_facts_source_js_1 = require("../../packages/canonical-model/src/stock-facts-source.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const ledger_closed_through_fixture_js_1 = require("../helpers/ledger-closed-through-fixture.js");
const record_part_pages_js_1 = require("../helpers/record-part-pages.js");
const supplier_credit_world_js_1 = require("../helpers/supplier-credit-world.js");
(0, node_test_1.default)('SUPPLIER-CREDIT-1: used goods, waiting goods, repeats and closed days', async (t) => {
    await (0, supplier_credit_world_js_1.withSupplierCredit)('supplier-credit-edges', async (w) => {
        const { operation: op } = w;
        const supplier = await w.supplier('ACME');
        await w.account('5100', 'purchase_price_variance');
        await w.account('5900', 'expense');
        const billed = async (item, quantity, cost) => {
            const lot = await w.buy(supplier, item, [{ quantity, cost }]);
            const amount = String(Number(quantity) * Number(cost));
            const bill = await w.draftBill(lot, [{ quantity, price: cost, amount }]);
            await w.confirm(bill, op.issueBill);
            return { lot, bill };
        };
        await t.test('goods used at an average: refused, and the way out ends right', async () => {
            const item = await w.item('MIXED');
            await billed(item, '10', '5');
            const dear = await billed(item, '10', '10');
            await w.setup.enableIssue(op.takeOut);
            await w.takeOut(item, '15');
            // Left: 5 at an average of 7.50. The dear 5 would take 50.00 of 37.50.
            const sent = await w.draftReturn(dear.lot, [{ quantity: '5' }]);
            await strict_1.default.rejects(w.review(sent.id, op.sendBack), /take the goods out as used goods, at the value stock holds for them, and enter the supplier credit as an ordinary credit note/u);
            // Three of them fit: 2 stay, worth 7.50.
            const fewer = await w.draftReturn(dear.lot, [{ quantity: '3' }]);
            strict_1.default.match((await w.review(fewer.id, op.sendBack)).review.summary, /In stock after this: .*: 2, worth CAD 7\.50, on average CAD 3\.75 each\./u);
            // The way out, whole: used goods at 37.50, an ordinary credit of 50.00.
            const before = await w.balances();
            await w.takeOut(item, '5');
            await w.confirm(await w.plainCredit(supplier, '50'), op.issuePlain);
            const after = await w.balances();
            strict_1.default.deepEqual(Object.fromEntries(Object.keys(before).map((k) => [
                k,
                Number(after[k] ?? 0) - Number(before[k]),
            ])), {
                cost_of_sales: 3750,
                inventory_asset: -3750,
                payable: 5000,
            });
            strict_1.default.equal(after.inventory_asset, undefined);
            strict_1.default.equal(after.expense, '-5000');
            strict_1.default.equal(await w.agree('the way out'), '0');
        });
        await t.test('the return, the arrival, the order and the supplier say what waits', async () => {
            const { lot } = await billed(await w.item('SHOWN'), '10', '5');
            const pages = (sent) => [
                [supplier_credit_world_js_1.T.sent, sent.id],
                [supplier_credit_world_js_1.T.receipt, lot.receipt],
                [supplier_credit_world_js_1.T.order, lot.order],
                ['party', supplier],
            ];
            const sent = await w.draftReturn(lot, [{ quantity: '4' }]);
            for (const [entity, id] of pages(sent))
                strict_1.default.equal(await w.waiting(entity, id), null, entity);
            await w.confirm(sent.id, op.sendBack);
            const line = (quantity, amount) => ({
                rows: [
                    { name: 'Return', quantity, sentBack: '4', unit: 'EA', amount },
                ],
                totals: [amount],
            });
            for (const [entity, id] of pages(sent))
                strict_1.default.deepEqual(await w.waiting(entity, id), line('4', 'CAD 20.00'), entity);
            // Goods billed before they went back stay on the bill; others do not.
            strict_1.default.equal(await w.offTheBill(lot.lines[0]), '0');
            const open = await w.buy(supplier, await w.item('NOT-BILLED'), [
                { quantity: '3', cost: '5' },
            ]);
            await w.confirm((await w.draftReturn(open, [{ quantity: '1' }])).id, op.sendBack);
            strict_1.default.equal(await w.offTheBill(open.lines[0]), '1');
            const part = await w.draftCredit(supplier, sent, [
                { line: sent.lines[0], quantity: '3', amount: '14' },
            ]);
            await w.confirm(part, op.issueCredit);
            for (const [entity, id] of pages(sent))
                strict_1.default.deepEqual(await w.waiting(entity, id), line('1', 'CAD 5.00'), entity);
            strict_1.default.equal(await w.waiting('party', await w.supplier('NOBODY')), null);
            strict_1.default.equal(await w.agree('one waits'), '500');
            // BATCH-258: no switch to a design that would show this nowhere.
            const before = (await w.pool.query(`SELECT r.release_id AS id FROM platform.tenant_releases r JOIN platform.active_release_pointers p USING (tenant_id,environment_id)
              WHERE r.release_id<>p.release_id LIMIT 1`)).rows[0].id;
            const stranded = async (next) => (await w.pool.query('SELECT north_star_internal.supplier_credits_stranded($1,$2,$3)::text AS n', [w.scope.t, w.scope.e, next])).rows[0].n;
            const live = (await w.pool.query('SELECT release_id AS id FROM platform.active_release_pointers')).rows[0].id;
            strict_1.default.deepEqual([await stranded(before), await stranded(live)], ['1', '0']);
            const swap = async () => {
                const db = await w.pool.connect();
                try {
                    await db.query('BEGIN');
                    return await db
                        .query('UPDATE platform.active_release_pointers SET release_id=$1, fence=fence+1 WHERE (tenant_id,environment_id)=($2,$3)', [before, w.scope.t, w.scope.e])
                        .then(() => 'switched', (e) => `${e.message} ${String(e.detail)}`);
                }
                finally {
                    await db.query('ROLLBACK');
                    db.release();
                }
            };
            strict_1.default.equal(await swap(), 'stock.creditsWaiting 1', 'a design that shows no waiting credit went live');
            // BATCH-258: without the right to read costs (or one other read of the
            // return) the question tells no amount and no quantity. RECORD-PARTS-1:
            // it says that a right is missing, the same where nothing waits.
            // What goods cost is read from the supplier invoices among others.
            const costRight = 'northstar.app:permission.vendor_bill_read';
            const nobody = await w.supplier('NOTHING BACK');
            const placed = (entity, recordId) => w.runtime.entry.run(w.manager, async (view) => {
                const told = await (0, record_part_pages_js_1.placedWords)({
                    view,
                    engines: w.runtime,
                    company: agent_world_js_1.COMPANY,
                    record: {
                        entityId: `northstar.app:entity.${entity}`,
                        recordId,
                    },
                }, stock_facts_source_js_1.CREDIT_EXPECTED_SOURCE);
                return told[stock_facts_source_js_1.CREDIT_EXPECTED_SOURCE];
            });
            strict_1.default.match((await placed('party', supplier)), /Credit expected in all: CAD 5\.00/u);
            strict_1.default.equal(await placed('party', nobody), null);
            const lost = await w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=now()
            WHERE (tenant_id,environment_id)=($1,$2) AND permission_id=$3 AND revoked_at IS NULL RETURNING role_id`, [w.scope.t, w.scope.e, costRight]);
            strict_1.default.ok(lost.rowCount);
            const told = [];
            try {
                for (const [entity, id] of [...pages(sent), ['party', nobody]])
                    if ((await w.waiting(entity, id)) !== 'withheld' ||
                        (await placed(entity, id)) !== 'Not shown to you.')
                        told.push(entity);
                strict_1.default.equal(await w.offTheBill(lot.lines[0]), null);
            }
            finally {
                await w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=NULL
              WHERE (tenant_id,environment_id)=($1,$2) AND permission_id=$3 AND role_id=ANY($4::uuid[])`, [w.scope.t, w.scope.e, costRight, lost.rows.map((r) => r.role_id)]);
            }
            await w.confirm(await w.draftAgain(sent, lot, '1'), op.takeBack);
            for (const [entity, id] of pages(sent))
                strict_1.default.equal(await w.waiting(entity, id), null, entity);
            strict_1.default.equal(await stranded(before), '0', 'nothing waits any more');
            strict_1.default.deepEqual(told, [], 'a person without the cost right was told what waits');
        });
        await t.test('an ordinary bill at another price than the goods came in at stays refused', async () => {
            const lot = await w.buy(supplier, await w.item('DEARER'), [
                { quantity: '10', cost: '5' },
            ]);
            const before = await w.balances();
            for (const [price, amount] of [
                ['4.5', '45'],
                ['5.1', '51'],
            ]) {
                const bill = await w.draftBill(lot, [
                    { quantity: '10', price, amount },
                ]);
                await strict_1.default.rejects(w.confirm(bill, op.issueBill), /stockLineExpense/u, 'an ordinary bill booked a difference');
            }
            strict_1.default.deepEqual(await w.balances(), before);
        });
        await t.test('one confirmation sent twice, also after a later return, moves once', async () => {
            const { lot } = await billed(await w.item('TWICE'), '10', '5');
            const first = await w.draftReturn(lot, [{ quantity: '4' }]);
            const looked = await w.review(first.id, op.sendBack);
            const key = (0, node_crypto_1.randomUUID)();
            const answer = await w.post(looked, op.sendBack, key);
            const later = await w.draftReturn(lot, [{ quantity: '2' }]);
            await w.confirm(later.id, op.sendBack);
            const before = await w.balances();
            const again = await w.post(looked, op.sendBack, key);
            strict_1.default.deepEqual([again.outcome, again.readBack?.recordId], [answer.outcome, answer.readBack?.recordId]);
            strict_1.default.deepEqual(await w.balances(), before);
            strict_1.default.equal(await w.agree('sent twice'), '3000');
            await strict_1.default.rejects(w.review(first.id, op.sendBack));
        });
        await t.test('closed books refuse the return, the credit and its void', async () => {
            const { lot } = await billed(await w.item('CLOSED'), '10', '5');
            const sent = await w.draftReturn(lot, [{ quantity: '4' }]);
            await w.confirm(sent.id, op.sendBack);
            const line = { line: sent.lines[0], quantity: '2', amount: '10' };
            const issued = await w.draftCredit(supplier, sent, [line]);
            await w.confirm(issued, op.issueCredit);
            const credit = await w.draftCredit(supplier, sent, [line]);
            const more = await w.draftReturn(lot, [{ quantity: '1' }]);
            const before = await w.balances();
            const refused = (what, run) => strict_1.default.rejects(run(), /closed/iu, what);
            await w.setup.close();
            try {
                await refused('return', () => w.confirm(more.id, op.sendBack));
                await refused('credit', () => w.confirm(credit, op.issueCredit));
                await refused('void', () => w.voidIt(supplier_credit_world_js_1.T.credit, issued));
            }
            finally {
                await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(w.pool, 'UPDATE platform.ledger_companies SET closed_through=NULL WHERE company_id=$1', [agent_world_js_1.COMPANY]);
            }
            strict_1.default.deepEqual(await w.balances(), before);
            await w.confirm(more.id, op.sendBack);
            await w.confirm(credit, op.issueCredit);
            await w.agree('open again');
        });
    });
});
