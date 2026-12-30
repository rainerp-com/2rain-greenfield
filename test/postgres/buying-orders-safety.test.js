"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-373 (estimate 318 s)
/**
 * BUY-FROM-LIST-1 on PostgreSQL: two people who confirm at one moment, in a
 * forced order; a press of which one order is refused; and people who lack a
 * right. A need is ordered once, all orders are made or none, and nobody makes
 * or reads more here than on the order's own form.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const promises_1 = require("node:timers/promises");
const buying_orders_js_1 = require("../../packages/postgres-provider/src/buying-orders.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const buying_orders_js_2 = require("../helpers/buying-orders.js");
const one_list_away_js_1 = require("../helpers/one-list-away.js");
const buying_orders_pages_js_1 = require("../helpers/buying-orders-pages.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('BUY-FROM-LIST-1: one need is ordered once, whole, and only with the right to', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('buying-orders-safety', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordService)(...(0, buying_orders_pages_js_1.withBuyingList)((0, part_for_record_designs_js_1.withoutOrderingFor)(), buying_orders_js_2.BUYING), 'buying-orders-safety', connection, pool);
        try {
            const p = (0, buying_orders_pages_js_1.buyingPages)(w, pool);
            const other = await w.made('party', {
                number: 'S-20',
                name: 'Supplier B',
                contact_summary: 'Agreed terms',
            });
            const nut = await w.item('NUT', { reorder_point: '10' });
            const pin = await w.item('PIN', { reorder_point: '6' });
            const cap = await w.item('CAP', { reorder_point: '2' });
            await w.order('Order 1', [
                { item: nut, quantity: '1', rate: '1.5' },
                { item: pin, quantity: '1', rate: '4' },
            ]);
            /** From the list to the page before the yes. */
            const read = async (items, typed = {}) => {
                const page = await p.read(await p.ask(await p.open(), items), typed);
                strict_1.default.equal(page.status, 200, page.text.slice(-900));
                return page;
            };
            const waits = async (n) => {
                for (let i = 0;; i += 1) {
                    const { rows } = await pool.query(`SELECT wait_event AS on FROM pg_stat_activity
                  WHERE datname = current_database() AND wait_event_type = 'Lock' ORDER BY 1`);
                    if (rows.length >= n)
                        return rows.map((r) => r.on);
                    strict_1.default.ok(i < 400, `only ${String(rows.length)} sessions queued`);
                    await (0, promises_1.setTimeout)(25);
                }
            };
            await t.test('two people at one moment: the second is told', async () => {
                const one = await read([nut, pin]);
                // The other person ticked them the other way round.
                const two = await read([pin, nut]);
                strict_1.default.notEqual(one.sent.tickKey, two.sent.tickKey);
                const blocker = await pool.connect();
                const both = [];
                try {
                    await blocker.query('BEGIN');
                    // A write's evidence is written last, after what it changed.
                    await blocker.query('LOCK TABLE platform.trust_business_change_documents IN SHARE MODE');
                    both.push(p.confirm(one));
                    await waits(1);
                    both.push(p.confirm(two));
                    strict_1.default.deepEqual(await waits(2), ['advisory', 'relation'], 'the second press does not wait for the first');
                    await blocker.query('COMMIT');
                }
                catch (error) {
                    await blocker.query('ROLLBACK').catch(() => undefined);
                    throw error;
                }
                finally {
                    blocker.release();
                    await Promise.allSettled(both);
                }
                const [first, second] = await Promise.all(both);
                strict_1.default.match(first.text, /Done: 2 rows, CAD 33\.50/u);
                strict_1.default.equal(second.status, 422, second.text.slice(-600));
                strict_1.default.match(second.text, /Nothing was done.*it changed, was done or was taken off.*it changed/u);
                strict_1.default.deepEqual((await p.stored(nut)).map((l) => l.quantity), ['1', '9'], 'two people ordered one need twice');
                strict_1.default.deepEqual((await p.stored(pin)).map((l) => l.quantity), ['1', '5']);
            });
            const bolt = await w.item('BOLT', {
                reorder_point: '3',
                preferred_supplier_id: other,
            });
            const both = [cap, bolt];
            const typed = {
                [`supplier_${cap}`]: w.supplier,
                [`price_${cap}`]: '1',
                [`price_${bolt}`]: '1',
                [`currency_${cap}`]: 'CAD',
                [`currency_${bolt}`]: 'CAD',
                place: w.main,
            };
            await t.test('one refused order: none is made, and it says why', async () => {
                const asked = await p.ask(await p.open(), both);
                const before = await p.count();
                // Three letters, but none this kind of order may have. The review
                // is the very press, undone, so it is refused there already.
                const refused = await p.read(asked, {
                    ...typed,
                    [`currency_${bolt}`]: 'XXX',
                });
                strict_1.default.equal(refused.status, 422, refused.text.slice(-600));
                strict_1.default.match(refused.text, /Nothing was done.*CAD, USD or EUR/u);
                strict_1.default.equal(await p.count(), before, 'a part of a press was kept');
            });
            const right = async (local, on) => {
                const { rowCount } = await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${on ? 'NULL' : 'statement_timestamp()'}
                WHERE permission_id=$1 AND revoked_at IS ${on ? 'NOT NULL' : 'NULL'}`, [`${part_for_record_designs_js_1.ns}permission.${local}`]);
                strict_1.default.ok(rowCount, `nobody holds ${local}`);
            };
            for (const local of [`${part_for_record_designs_js_1.ORDER}_create`, `${part_for_record_designs_js_1.ORDER}_lines_create`])
                await t.test(`without ${local} nothing is offered or made`, async () => {
                    const open = await p.open();
                    const review = await read(both, typed);
                    const before = await p.count();
                    await right(local, false);
                    try {
                        const page = await p.open();
                        // The list is read; no button and no box is on it.
                        strict_1.default.equal(p.row(page, 'CAP')['To order'], '2 EA');
                        strict_1.default.doesNotMatch(page.html, /name="tickButton"/u);
                        strict_1.default.equal(p.box(page, cap), false);
                        strict_1.default.equal((await p.ask(open, both)).status, 403);
                        strict_1.default.equal((await p.confirm(review)).status, 403);
                        strict_1.default.equal(await p.count(), before);
                    }
                    finally {
                        await right(local, true);
                    }
                });
            await t.test('who may not read the orders is shown no proposal', async () => {
                const review = await read(both, typed);
                const before = await p.count();
                await right(`${part_for_record_designs_js_1.ORDER}_lines_read`, false);
                try {
                    const page = await p.open();
                    strict_1.default.equal(page.status === 200, false, page.text.slice(0, 300));
                    strict_1.default.doesNotMatch(page.text, /Sample CAP/u);
                    // The list refuses by itself; what is read beside it does too.
                    const { queryGateway, operationGateway, operationMediation } = w.runtime;
                    const beside = await w.runtime.entry.run(w.manager, (view) => (0, buying_orders_js_1.buyingOrders)(pool, queryGateway, operationGateway, operationMediation).read(view, agent_world_js_1.COMPANY, [{ itemId: cap, unit: 'EA' }]));
                    strict_1.default.equal(beside === 'withheld' ? beside : 'told', 'withheld', 'drafts and suppliers are told without the right to read them');
                    strict_1.default.notEqual((await p.confirm(review)).status, 200);
                    strict_1.default.equal(await p.count(), before);
                }
                finally {
                    await right(`${part_for_record_designs_js_1.ORDER}_lines_read`, true);
                }
            });
            await t.test('without one list, each in turn, no other figure', async () => {
                const { asked } = await (0, one_list_away_js_1.oneListAway)({
                    admin: pool,
                    gateway: w.runtime.queryGateway,
                    run: (work) => w.runtime.entry.run(w.manager, (view) => work(view)),
                    company: agent_world_js_1.COMPANY,
                });
                strict_1.default.deepEqual(asked, ['northstar.buying:source.to_order']);
            });
            await t.test('with every right again the same form goes through', async () => {
                const made = await p.confirm(await read(both, typed));
                strict_1.default.match(made.text, /Done: 2 rows/u, made.text.slice(-600));
                strict_1.default.deepEqual((await p.stored(bolt)).map((l) => [l.quantity, l.supplier]), [['3', other]]);
            });
            await t.test('a price in another currency is never taken over', async () => {
                const coil = await w.item('COIL', { reorder_point: '4' });
                const abroad = await w.world.create(part_for_record_designs_js_1.ORDER, { name: 'Order abroad', currency: 'USD' }, { supplier: w.supplier, location: w.main });
                await w.world.create(`${part_for_record_designs_js_1.ORDER}_lines`, {
                    line_number: '1',
                    description: 'Entry',
                    requested: '1',
                    unit: 'EA',
                    unit_rate: '9',
                    amount: '9',
                }, { parent: abroad.recordId, product: coil });
                await w.move(part_for_record_designs_js_1.ORDER, abroad.recordId, 'open');
                const last = await w.item('LAST', { reorder_point: '5' });
                await w.order('Order at home', [
                    { item: last, quantity: '1', rate: '3' },
                ]);
                // One order has one currency: the first line's. Its price stands.
                const asked = await p.ask(await p.open(), [last, coil]);
                strict_1.default.equal(asked.fields[`currency_${last}`], 'CAD');
                strict_1.default.equal(asked.fields[`price_${last}`], '3');
                strict_1.default.equal(asked.fields[`price_${coil}`], '', 'nine US dollars became nine Canadian ones');
                strict_1.default.match(asked.text, /Last USD 9\.00 on \d{4}-\d\d-\d\d, Order abroad: another currency/u);
            });
            await t.test('an order cancelled with its own Cancel gives no last price', async () => {
                const mast = await w.item('MAST', { reorder_point: '4' });
                // Opened by mistake, and cancelled with the button the form of
                // orders comes with: nobody marked it as cancelling.
                const { recordId } = await w.order('Order by mistake', [
                    { item: mast, quantity: '1', rate: '250' },
                ]);
                await w.move(part_for_record_designs_js_1.ORDER, recordId, 'cancel');
                const page = await p.open();
                strict_1.default.equal(p.row(page, 'MAST')['To order'], '4 EA');
                const asked = await p.ask(page, [mast]);
                // Nor when that supplier is chosen.
                const chosen = await p.read(asked, {
                    [`supplier_${mast}`]: w.supplier,
                    [`currency_${mast}`]: 'CAD',
                    place: w.main,
                });
                strict_1.default.match(chosen.text, /type the price of one/u);
                strict_1.default.doesNotMatch(chosen.text, /250/u);
                strict_1.default.equal(`${asked.fields[`supplier_${mast}`]}/${asked.fields[`price_${mast}`]}`, '/', 'the price and supplier of a cancelled order are offered');
            });
            await t.test('taken off, the list orders nothing more', async () => {
                await w.publish({
                    kind: buying_orders_js_2.BUYING.kind,
                    entity: buying_orders_js_2.BUYING.entity,
                    ordering: 'no',
                });
                // The list stays, and is empty: nothing says any more what an order
                // is. Its button does nothing.
                const page = await p.open();
                strict_1.default.doesNotMatch(page.html, /name="tickButton"/u);
                strict_1.default.doesNotMatch(page.text, /Sample/u);
            });
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
