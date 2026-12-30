"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-646 (estimate 100 s)
/**
 * COST-HOME-1, slice 3: a company whose stock is in its books, without the
 * built-in purchase and sales orders. Arrivals at cost, a take, the supplier's
 * bill, freight that comes later and goods sent back, all on an owner's own
 * documents. The expected cents are worked out here, never by the code.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const cost_home_designs_js_1 = require("../helpers/cost-home-designs.js");
const cost_home_world_js_1 = require("../helpers/cost-home-world.js");
const stock_cost_world_js_1 = require("../helpers/stock-cost-world.js");
const supplier_credit_design_js_1 = require("../helpers/supplier-credit-design.js");
const supplier_credit_world_js_1 = require("../helpers/supplier-credit-world.js");
(0, node_test_1.default)('COST-HOME-1: freight joins goods whose arrivals an owner built', async (t) => {
    await (0, supplier_credit_world_js_1.withSupplierCredit)('cost-home-freight', async (w) => {
        const { operation: op } = w;
        const supplier = await w.supplier('ACME');
        const freight = await w.account('5900', 'expense');
        await w.setup.enableIssue(op.takeOut);
        const principal = await w.runtime.entry.run(w.manager, (view) => Promise.resolve(view.principalId));
        const scoped = async (run) => {
            const db = await w.pool.connect();
            try {
                await db.query('BEGIN');
                await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [w.scope.t, w.scope.e, principal]);
                const result = await run(db);
                await db.query('COMMIT');
                return result;
            }
            catch (error) {
                await db.query('ROLLBACK');
                throw error;
            }
            finally {
                db.release();
            }
        };
        const { rows: named } = await w.pool.query("SELECT split_part(kind_role_id,'role.',2) AS role,account_id AS id FROM platform.ledger_accounts");
        const of = (role) => named.find((row) => row.role === role).id;
        const c = await (0, stock_cost_world_js_1.stockCosts)(w, {
            accounts: {
                asset: of('inventory_asset'),
                clearing: of('accrued_liability'),
                cost: of('cost_of_sales'),
                owed: of('payable'),
                freight,
            },
            scoped,
            account: () => strict_1.default.fail('this world has its own accounts'),
        });
        const item = await w.item('PUMP');
        const told = async () => {
            const value = await (0, cost_home_world_js_1.valueOf)(w.runtime, cost_home_world_js_1.PEOPLE.MANAGER, item);
            strict_1.default.ok(typeof value === 'object', String(value));
            return [value.on_hand, value.inventory_value, value.average_cost];
        };
        const booked = async () => {
            const { inventory_asset: stock, cost_of_sales: sold } = await w.balances();
            return [stock, sold];
        };
        await w.buy(supplier, item, [{ quantity: '10', cost: '8' }]);
        const lot = await w.buy(supplier, item, [{ quantity: '10', cost: '12' }]);
        await t.test('10 at 8.00 and 10 at 12.00, 5 out at 10.00', async () => {
            strict_1.default.deepEqual(await told(), ['20', 'CAD 200.00', 'CAD 10']);
            await w.takeOut(item, '5');
            strict_1.default.deepEqual(await told(), ['15', 'CAD 150.00', 'CAD 10']);
            strict_1.default.deepEqual(await booked(), ['15000', '5000']);
        });
        await t.test('a bill at 13.00 is refused as today, and changes nothing', async () => {
            const dear = await w.draftBill(lot, [
                { quantity: '10', price: '13', amount: '130' },
            ]);
            await strict_1.default.rejects(w.confirm(dear, op.issueBill), 
            // Which the bill's page puts in words; an owner's question is open.
            /openItemPost\.stockLineExpense/u);
            strict_1.default.deepEqual(await booked(), ['15000', '5000']);
            await w.confirm(await w.draftBill(lot, [
                { quantity: '10', price: '12', amount: '120' },
            ]), op.issueBill);
            strict_1.default.deepEqual(await booked(), ['15000', '5000']);
        });
        await t.test('20.00 of freight: 15.00 stays, 5.00 is gone', async () => {
            const { rows } = await w.pool.query('SELECT movement_id::text AS id FROM platform.inventory_movement_facts WHERE source_record_id=$1', [lot.receipt]);
            await c.add(await c.bill(2000), {
                amount: '20',
                split: 'value',
                receipts: rows[0].id,
            });
            strict_1.default.deepEqual(await booked(), ['16500', '5500']);
            strict_1.default.deepEqual(await told(), ['15', 'CAD 165.00', 'CAD 11']);
            strict_1.default.equal(await w.agree('after the freight'), '0');
        });
        await t.test('one of the 12.00 goes back at its own cost', async () => {
            const sent = await w.draftReturn(lot, [{ quantity: '1' }]);
            await w.confirm(sent.id, op.sendBack);
            strict_1.default.deepEqual(await booked(), ['15300', '5500']);
            strict_1.default.deepEqual(await told(), ['14', 'CAD 153.00', 'CAD 10.928571']);
            strict_1.default.equal(await w.agree('after the return'), '1200');
        });
    }, true, (0, supplier_credit_design_js_1.supplierCreditOn)((0, cost_home_designs_js_1.withoutOrders)()));
});
