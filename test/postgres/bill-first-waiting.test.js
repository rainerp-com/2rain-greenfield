"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-760 (estimate 300 s)
/**
 * BILL-FIRST-1 on PostgreSQL, on the ready-made set-up itself: two sales orders
 * wait for goods, and the supplier's paper brings them in with one press. They
 * go to the order that waited longest. When that order is cancelled while the
 * press runs, the press waits for it before it takes the books, never behind
 * them; nothing is held for an order that ended.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/domain/src/starters/index.js");
const bill_first_design_js_1 = require("../helpers/bill-first-design.js");
const bill_first_world_js_1 = require("../helpers/bill-first-world.js");
const starter_rounds_js_1 = require("../helpers/starter-rounds.js");
const two_sessions_js_1 = require("../helpers/two-sessions.js");
const STARTER = index_js_2.DISTRIBUTION_STARTER;
const PAPER = 'custom_supplier_papers';
const SALE = 'custom_sales_orders';
const press = (0, bill_first_design_js_1.id)('operation', `${PAPER}_action_book_it`);
function design() {
    const shop = (0, starter_rounds_js_1.company)(STARTER);
    for (const steps of [
        ['purchase-orders'],
        // What takes goods at cost waits for what brings them in at one.
        ['goods-receipts'],
        ['sales-orders', 'supplier-bills'],
        ['hold-stock', 'supplier-papers'],
        ['bill-first'],
    ]) {
        const set = shop.draft(steps.map((step) => ({
            step,
            ...(0, index_js_1.starterNames)(STARTER.steps.find((one) => one.id === step)),
        })));
        strict_1.default.ok('change' in set, JSON.stringify(set));
        shop.put(set.change);
    }
    return shop.design();
}
(0, node_test_1.default)('BILL-FIRST-1: goods that others wait for come in with one press', async (t) => {
    await (0, bill_first_world_js_1.withBillFirst)('bill-first-waiting', design(), async (w) => {
        await w.books.enable((0, bill_first_design_js_1.id)('operation', 'custom_goods_receipts_action_receive_stock'));
        const { inOrder, deadlocks } = (0, two_sessions_js_1.twoSessions)(w.pool);
        const customer = await w.supplier('CUSTOMER');
        /** An open sales order whose line waits for 10. */
        const sale = async (item) => {
            const order = await w.create(SALE, { name: 'Sale', currency: 'CAD' }, { location: w.location, customer });
            const line = await w.create(`${SALE}_lines`, {
                line_number: '1',
                description: 'Reeds',
                ordered: '10',
                unit_price: '20',
                amount: '200',
            }, { parent: order, product: item });
            await w.move(SALE, order, 'open');
            return { order, line };
        };
        const paper = async (item) => {
            const record = await w.create(PAPER, {
                name: 'Paper',
                currency: 'CAD',
                number: (0, node_crypto_1.randomUUID)().slice(0, 8),
                dated: (0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(1)),
                came_on: (0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(1)),
            }, { location: w.location, supplier: w.supplierId });
            await w.create(`${PAPER}_lines`, {
                line_number: '1',
                description: 'Reeds',
                quantity: '10',
                unit: 'EA',
                unit_price: '12',
                amount: '120',
            }, { parent: record, product: item, place: w.location });
            await w.move(PAPER, record, 'check');
            return record;
        };
        const table = (0, storage_js_1.physicalNameFor)('table', (0, bill_first_design_js_1.id)('entity', 'reservation'));
        const column = (name) => (0, storage_js_1.physicalNameFor)('column', (0, bill_first_design_js_1.id)('field', `reservation_${name}`));
        const held = async (line) => Number((await w.pool.query(`SELECT coalesce(sum(${column('quantity')}),0)::text AS n FROM north_star_module.${table}
              WHERE ${column('held_for_line')}::text=$1 AND ${column('state')} LIKE '%active'`, [line])).rows[0].n);
        await t.test('they go to the one that waited longest', async () => {
            const item = await w.item('WAIT');
            const [first, second] = [await sale(item), await sale(item)];
            const looked = await w.look(await paper(item), press);
            strict_1.default.ok(looked.grant, JSON.stringify(looked));
            await w.say(looked, press);
            strict_1.default.deepEqual([await held(first.line), await held(second.line)], [10, 0]);
            await w.agree('goods that were waited for');
        });
        await t.test('that one is cancelled while the press runs', async () => {
            const item = await w.item('ENDS');
            const [ends, stays] = [await sale(item), await sale(item)];
            const record = await paper(item);
            const looked = await w.look(record, press);
            strict_1.default.ok(looked.grant);
            const before = await w.journal();
            const ended = await deadlocks();
            let outcome = '';
            await inOrder(
            // The cancellation has its row and stops at its evidence.
            'platform.trust_business_change_documents', () => w.move(SALE, ends.order, 'cancel'), () => w.say(looked, press).catch((error) => {
                outcome = String(error.details?.message ??
                    error);
            }), async () => {
                // Whoever posts meanwhile is not held up: the books are free.
                const other = await w.pool.connect();
                try {
                    await other.query('BEGIN');
                    await other.query('SELECT FROM platform.ledger_companies WHERE company_id=$1 FOR UPDATE NOWAIT', [w.company]);
                }
                finally {
                    await other.query('ROLLBACK');
                    other.release();
                }
            });
            // Who waits is another one now: nothing was done, and it is read again.
            strict_1.default.match(outcome, /linkedStep\.tryAgain/u);
            strict_1.default.deepEqual(await w.journal(), before);
            await w.say(await w.look(record, press), press);
            strict_1.default.equal(await deadlocks(), ended);
            strict_1.default.deepEqual([await held(ends.line), await held(stays.line)], [0, 10], 'held for an order that ended');
            strict_1.default.equal((await w.journal()).length, before.length + 2);
            await w.agree('an order ended meanwhile');
        });
    });
});
