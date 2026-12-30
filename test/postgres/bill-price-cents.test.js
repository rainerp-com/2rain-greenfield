"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-674 (estimate 170 s)
/**
 * BILL-PRICE-1, to the cent: differences of one and two cents over three pieces
 * of which one is gone, both ways; two bills of one arrival at two prices;
 * freight and price on the same goods, taken out in either order; a closed
 * month; and a bill at the price its goods came in at, which plans the same
 * entry with the same digest as before this packet.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const ledger_closed_through_fixture_js_1 = require("../helpers/ledger-closed-through-fixture.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const bill_price_world_js_1 = require("../helpers/bill-price-world.js");
const supplier_credit_world_js_1 = require("../helpers/supplier-credit-world.js");
(0, node_test_1.default)('BILL-PRICE-1: every cent has one place', async (t) => {
    await (0, bill_price_world_js_1.withBillPrice)('bill-price-cents', async (w) => {
        const { operation: op, changed, told } = w;
        await w.account('1000', 'cash');
        await t.test('three pieces, one gone, both ways', async () => {
            // [price of one, cents that stay in stock, cents that are gone].
            for (const [price, stays, gone] of [
                ['1.0033', 1, 0],
                ['1.0066', 1, 1],
                ['1.3333', 67, 33],
                ['0.9967', -1, 0],
                ['0.9933', -1, -1],
                ['0.6667', -67, -33],
            ]) {
                const item = await w.item(`THREE${price}`);
                const lot = await w.lot(item, '3', '1');
                await w.takeOut(item, '1');
                const total = 300 + stays + gone;
                strict_1.default.deepEqual(await changed(() => w.billed(lot, '3', price)), Object.fromEntries(Object.entries({
                    accrued_liability: 300,
                    cost_of_sales: gone,
                    inventory_asset: stays,
                    payable: -total,
                }).filter(([, cents]) => cents !== 0)), price);
                await w.agree(price);
            }
        });
        await t.test('two bills of one arrival at two prices', async () => {
            const item = await w.item('TWOPRICES');
            const lot = await w.lot(item, '10', '12');
            const { bill: first } = await w.billed(lot, '6', '13');
            const { bill: second } = await w.billed(lot, '4', '14');
            strict_1.default.deepEqual(await told(item), ['10', 'CAD 134.00', 'CAD 13.4']);
            // Which bill's pieces go back is not known: they leave at the mean.
            const sent = await w.draftReturn(lot, [{ quantity: '5' }]);
            strict_1.default.deepEqual(await changed(() => w.confirm(sent.id, op.sendBack)), {
                accrued_liability: 6700,
                inventory_asset: -6700,
            });
            // While they are away neither bill is void.
            for (const bill of [first, second])
                await strict_1.default.rejects(w.voidIt(supplier_credit_world_js_1.T.bill, bill), /Goods of this bill went back to the supplier/u);
            await w.confirm(await w.draftAgain(sent, lot, '5'), op.takeBack);
            await w.voidIt(supplier_credit_world_js_1.T.bill, first);
            strict_1.default.deepEqual(await told(item), ['10', 'CAD 128.00', 'CAD 12.8']);
            await w.agree('one of two bills void');
        });
        await t.test('a closed month takes neither the bill nor its void', async () => {
            const item = await w.item('CLOSED');
            const yesterday = new Date(Date.now() - 86_400_000);
            const lot = await w.lot(item, '10', '12', new Date(yesterday.valueOf() - 86_400_000));
            const bill = await w.drafted(lot, '10', '13', {
                document_date: (0, supplier_credit_world_js_1.dayOf)(yesterday),
            });
            const seen = await w.review(bill, op.issueBill);
            const through = (day) => (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(w.pool, 'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1', [w.keys[2], day]);
            try {
                await through((0, supplier_credit_world_js_1.dayOf)(yesterday));
                const before = await w.balances();
                await strict_1.default.rejects(w.post(seen, op.issueBill), /closed/iu);
                strict_1.default.deepEqual(await w.balances(), before);
                await through(null);
                await w.confirm(bill, op.issueBill);
                // A void is of today; with today closed it is refused as any void is.
                await through((0, supplier_credit_world_js_1.dayOf)());
                await strict_1.default.rejects(w.voidIt(supplier_credit_world_js_1.T.bill, bill), /closed/iu);
                strict_1.default.deepEqual(await told(item), ['10', 'CAD 130.00', 'CAD 13']);
            }
            finally {
                await through(null);
            }
            await w.voidIt(supplier_credit_world_js_1.T.bill, bill);
            await w.agree('after the month was open again');
        });
        await t.test('an item merged into another since', async () => {
            const [old, kept] = [await w.item('MERGEOLD'), await w.item('MERGENEW')];
            const lot = await w.lot(old, '10', '12');
            const { bill } = await w.billed(lot, '10', '13');
            const payment = await w.create(supplier_credit_world_js_1.T.payment, {
                name: 'Paid',
                currency: 'CAD',
                document_date: (0, supplier_credit_world_js_1.dayOf)(),
                amount: '130',
            }, { supplier: lot.supplierId });
            await w.confirm(payment, `northstar.app:operation.${supplier_credit_world_js_1.T.payment}_action_issue`);
            const used = await w.world.invoke('custom_supplier_payment_uses_create', {
                recordId: payment,
                expectedRevision: await w.revision(supplier_credit_world_js_1.T.payment, payment),
                arguments: {
                    lines: [{ applicationId: (0, node_crypto_1.randomUUID)(), target: bill, amount: '130' }],
                },
            });
            strict_1.default.equal(used.outcome, 'succeeded', JSON.stringify(used));
            await w.move(supplier_credit_world_js_1.T.order, lot.order, 'close');
            const pair = {
                entityId: 'northstar.app:entity.item',
                duplicateId: old,
                keepId: kept,
            };
            const merged = await w.runtime.entry.run(w.manager, async (view) => {
                const seen = await w.runtime.recordMerges.preview(view, pair);
                strict_1.default.ok(seen.kind === 'preview' && seen.confirmation, JSON.stringify(seen));
                return w.runtime.recordMerges.confirm(view, {
                    ...pair,
                    ...seen.confirmation,
                    requestKey: (0, node_crypto_1.randomUUID)(),
                });
            });
            strict_1.default.equal(merged.kind, 'merged', JSON.stringify(merged));
            // The difference went along with the goods.
            strict_1.default.deepEqual(await told(kept), ['10', 'CAD 130.00', 'CAD 13']);
            await w.agree('merged');
            // Even were the bill not paid, its void could not take it out again.
            await strict_1.default.rejects(w.scoped(`SELECT north_star_internal.bill_price_void_ready($1,entry_id,accounting_date) FROM platform.ledger_entries
            WHERE record_id=$2 AND reason_code='openItem.issue'`, [w.keys[2], bill]), /billPrice\.mergedSince/u);
        });
        await t.test('a credit of its lines, one by one, is refused by its true cause', async () => {
            const item = await w.item('LINECREDIT');
            const { bill } = await w.billed(await w.lot(item, '10', '12'), '10', '13');
            const type = `northstar.app:entity.${supplier_credit_world_js_1.T.bill}`;
            const { rows } = await w.pool.query(`SELECT s.bill_line_id::text AS line FROM platform.bill_clearing_settlements s
           JOIN platform.bill_clearing_claims c USING (tenant_id,environment_id,company_id,claim_id) WHERE c.record_id=$1`, [bill]);
            // No design offers it beside arrivals; one put in place since could ask.
            const binding = {
                item: {
                    entityId: `${type}_lines`,
                    direction: 'payable',
                    credits: {
                        invoiceRelationId: `northstar.app:relation.${supplier_credit_world_js_1.T.bill}_lines_parent`,
                        invoice: { entityId: type },
                    },
                },
            };
            await strict_1.default.rejects(w.scoped(`SELECT north_star_internal.open_item_credited_roles($1,north_star_internal.ledger_release_projection(p.release_id,
              'northstar.compiler:projection-family.storage-target'),$2,$3,'{}') FROM platform.active_release_pointers p`, [JSON.stringify(binding), rows[0].line, agent_world_js_1.COMPANY]), /openItemPost\.creditOtherPrice/u);
        });
        await t.test('at the same price nothing is new', async () => {
            const lot = await w.lot(await w.item('SAMEPRICE'), '10', '12');
            const bill = await w.drafted(lot, '10', '12');
            const seen = await w.review(bill, op.issueBill);
            const now = seen.review.input.arguments
                .postingDigest;
            const text = (0, node_fs_1.readFileSync)('db/migrations/0317_supplier_tax.sql', 'utf8');
            const before = [
                'bill_issue_exact_review',
                'open_item_post_claim_plan',
            ].map((name) => new RegExp(`CREATE OR REPLACE FUNCTION north_star_internal\\.${name}\\([\\s\\S]*?AS \\$\\$[\\s\\S]*?\\$\\$;`, 'u').exec(text)[0]);
            const principal = await w.runtime.entry.run(w.manager, (view) => Promise.resolve(view.principalId));
            const db = await w.pool.connect();
            try {
                await db.query('BEGIN');
                await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [w.scope.t, w.scope.e, principal]);
                const digest = async () => (await db.query(`SELECT platform.open_item_post_preview((SELECT release_id FROM platform.active_release_pointers),$1,$2,$3)->>'postingDigest' AS d`, [op.issueBill, bill, w.keys[2]])).rows[0].d;
                strict_1.default.equal(await digest(), now);
                for (const body of before)
                    await db.query(body);
                strict_1.default.equal(await digest(), now, 'the old functions plan another entry');
            }
            finally {
                await db.query('ROLLBACK');
                db.release();
            }
            await w.confirm(bill, op.issueBill);
            const { rows } = await w.pool.query('SELECT count(*)::text AS n FROM platform.stock_cost_additions WHERE source_record_id=$1', [bill]);
            strict_1.default.equal(rows[0].n, '0');
        });
    });
});
