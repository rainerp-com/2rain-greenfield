"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-628 (estimate 90 s)
/**
 * INTERCO-STOCK-1 beside BILL-PRICE-1: 12 pieces came in at 5.00 and 4 of them
 * went to another own company for 20.00. The supplier's bill then says 5.90.
 * While that bill stands nothing comes back; once it is void, everything does.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const bill_price_world_js_1 = require("../helpers/bill-price-world.js");
const company_move_world_js_1 = require("../helpers/company-move-world.js");
const supplier_credit_world_js_1 = require("../helpers/supplier-credit-world.js");
const NS = 'northstar.app:';
(0, node_test_1.default)('a bill at another price keeps a move from being taken back', async () => {
    await (0, bill_price_world_js_1.withBillPrice)('company-moves-bill', async (w) => {
        const [t, e] = w.keys;
        const who = await w.runtime.entry.run(w.manager, async (view) => view.principalId);
        /** Statements as the database's own functions run them, kept. */
        const own = async (run) => {
            const db = await w.pool.connect();
            try {
                await db.query('BEGIN');
                await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [t, e, who]);
                const answer = await run(db);
                await db.query('COMMIT');
                return answer;
            }
            catch (error) {
                await db.query('ROLLBACK');
                throw error;
            }
            finally {
                db.release();
            }
        };
        const m = await (0, company_move_world_js_1.companyMoves)({ ...w, ns: NS }, {
            scoped: own,
            supplier: await w.supplier('Mover'),
        });
        await m.company(company_move_world_js_1.RENTAL, 'Rental', true);
        await m.pair(agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL);
        const item = await w.item('BILLED-LATER');
        const lot = await w.lot(item, '12', '5');
        const { shown, moved } = await m.move(m.goods(agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL, [{ item, quantity: '4' }]));
        strict_1.default.equal(shown.total, 'CAD 20.00');
        const { bill } = await w.billed(lot, '12', '5.9');
        // 10.80 more: 7.20 for the eight here, 3.60 a cost of the shop.
        strict_1.default.deepEqual(await m.book(company_move_world_js_1.RENTAL, item), [4, 2000]);
        strict_1.default.deepEqual(await w.told(item), ['8', 'CAD 47.20', 'CAD 5.9']);
        await m.refused({ undoes: moved.moveId }, /has had a cost added in DEFAULT since: freight, or a supplier's bill at another price/u);
        await w.voidIt(supplier_credit_world_js_1.T.bill, bill);
        await m.move({ undoes: moved.moveId });
        strict_1.default.deepEqual(await m.book(company_move_world_js_1.RENTAL, item), [0, 0]);
        strict_1.default.deepEqual(await m.book(agent_world_js_1.COMPANY, item), [12, 6000]);
        strict_1.default.equal(await m.owed(agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL), 0);
    });
});
