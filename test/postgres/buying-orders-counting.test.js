"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-333 (estimate 344 s)
/**
 * BUY-FROM-LIST-1 on PostgreSQL: what counts as ordered already, and which
 * price is the last one. A cancelled draft covers nothing, an order sent back
 * covers once, a box of twelve is twelve, and a unit nobody explained stops the
 * proposal instead of being read as the item's own. A last price is one that
 * was really agreed, for one, and shown only to who may read it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const buying_orders_js_1 = require("../helpers/buying-orders.js");
const buying_orders_pages_js_1 = require("../helpers/buying-orders-pages.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('BUY-FROM-LIST-1: what is ordered already is counted once, in the item’s own unit', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('buying-orders-counting', async ({ connection, pool }) => {
        const authored = (0, buying_orders_js_1.ordersInAnyStage)();
        // The lists of units are checked with the release's own rights.
        const client = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)('db/migrations'));
        }
        finally {
            client.release();
        }
        const scope = await (0, composed_application_runtime_js_1.ensureScope)(pool, 'buying-orders-counting', 'production');
        await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, scope.runtime, (0, serving_gateways_js_1.releasePolicyBindings)((0, composed_application_runtime_js_1.parseCompiledApplication)((0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_1.customPermissionBindings)(authored))).application.normalizedDefinitionBytes, true));
        const w = await (0, part_for_record_world_js_1.partForRecordService)(...(0, buying_orders_pages_js_1.withBuyingList)(authored, buying_orders_js_1.BUYING), 'buying-orders-counting', connection, pool);
        try {
            const p = (0, buying_orders_pages_js_1.buyingPages)(w, pool);
            /** The page that asks, for one item. */
            const asked = async (item) => p.ask(await p.open(), [item]);
            /** An order for one item, moved as its buttons would. */
            const order = async (name, item, quantity, { unit = 'EA', rate = '1', supplier = w.supplier, moves = [], } = {}) => {
                const { recordId } = await w.world.create(part_for_record_designs_js_1.ORDER, { name, currency: 'CAD' }, { supplier, location: w.main });
                const line = await w.world.create(`${part_for_record_designs_js_1.ORDER}_lines`, {
                    line_number: '1',
                    description: 'Entry',
                    requested: quantity,
                    unit,
                    unit_rate: rate,
                    amount: String(Number(quantity) * Number(rate)),
                }, { parent: recordId, product: item });
                for (const move of moves)
                    await w.move(part_for_record_designs_js_1.ORDER, recordId, move);
                return { recordId, lineId: line.recordId };
            };
            const toOrder = async (sku) => p.row(await p.open(), sku)['To order'];
            /** What will be there, how it is made up, and what is missing. */
            const there = async (sku) => {
                const row = p.row(await p.open(), sku);
                return `${row['Will be there']} (${row.Usable} usable, ${row['On order']} on order, ${row.Promised} promised); drafts ${row['On drafts already']}; order ${row['To order']}`;
            };
            await t.test('a cancelled draft covers nothing, and covers again once it is reopened', async () => {
                const nut = await w.item('NUT', { reorder_point: '10' });
                await order('Nuts on order', nut, '7', { moves: ['open'] });
                const { recordId: draft } = await order('Nuts drafted', nut, '3');
                strict_1.default.equal(await toOrder('NUT'), '0 EA');
                await w.move(part_for_record_designs_js_1.ORDER, draft, 'cancel_draft');
                const row = p.row(await p.open(), 'NUT');
                strict_1.default.equal(`${row['To order']}, ${row['On drafts already']}`, '3 EA, —', 'a cancelled order covers the need');
                await w.move(part_for_record_designs_js_1.ORDER, draft, 'reopen');
                strict_1.default.equal(await toOrder('NUT'), '0 EA');
            });
            await t.test('an order sent back to draft is counted once', async () => {
                const pin = await w.item('PIN', { reorder_point: '10' });
                const { recordId: sent } = await order('Pins', pin, '4', {
                    moves: ['open'],
                });
                strict_1.default.equal(await there('PIN'), '4 EA (0 EA usable, 4 EA on order, 0 EA promised); drafts —; order 6 EA');
                await w.move(part_for_record_designs_js_1.ORDER, sent, 'send_back');
                strict_1.default.equal(await there('PIN'), '0 EA (0 EA usable, 0 EA on order, 0 EA promised); drafts 4 EA on Pins; order 6 EA', 'an order sent back is not counted once');
            });
            const unit = (code) => w.made('custom_unit', { code, name: code, places: '0' });
            const each = await unit('EA');
            const box = await unit('BOX');
            const pair = await unit('PAIR');
            const conversion = (name, from, stock, item) => w.world.create('custom_unit_conversion', { name, stock_units: stock, entered_units: '1' }, { from_unit: from, to_unit: each, ...(item && { item }) });
            await t.test('a box of twelve on a draft is twelve', async () => {
                const cap = await w.item('CAP', { reorder_point: '20' });
                // Any item's box holds ten; this one's holds twelve.
                await conversion('A box of anything', box, '10');
                await conversion('A box of caps', box, '12', cap);
                await order('Caps drafted', cap, '1', { unit: 'BOX' });
                const row = p.row(await p.open(), 'CAP');
                strict_1.default.equal(`${row['On drafts already']}; order ${row['To order']}`, '1 BOX (12 EA) on Caps drafted; order 8 EA', 'a box is counted as one');
            });
            await t.test('a box of twelve on order is twelve', async () => {
                const belt = await w.item('BELT', { reorder_point: '20' });
                await conversion('A box of belts', box, '12', belt);
                await order('Belts on order', belt, '1', {
                    unit: 'BOX',
                    rate: '30',
                    moves: ['open'],
                });
                const page = await p.open();
                const row = p.row(page, 'BELT');
                strict_1.default.equal(`${await there('BELT')}; ${row.Remarks}`, '12 EA (0 EA usable, 12 EA on order, 0 EA promised); drafts —; order 8 EA; On order: 1 BOX (12 EA) on Belts on order', 'a box on order is counted as one');
                // Thirty is the price of a box.
                const review = await p.ask(page, [belt]);
                strict_1.default.equal(review.fields[`quantity_${belt}`], '8');
                strict_1.default.equal(review.fields[`price_${belt}`], '', 'the price of a box became the price of one');
                strict_1.default.match(review.text, /Bought from this supplier only in another unit: type the price of one/u);
            });
            await t.test('what arrived of an order sent back is not still to come', async () => {
                const wire = await w.item('WIRE', { reorder_point: '14' });
                const { recordId, lineId } = await order('Wires', wire, '10', {
                    moves: ['open'],
                });
                const start = await asked(wire);
                strict_1.default.equal(start.fields[`quantity_${wire}`], '4');
                const read = await p.read(start);
                strict_1.default.match(read.text, /1 row, CAD 4\.00/u);
                const arrival = await w.world.create(part_for_record_designs_js_1.ARRIVAL, { name: 'Truck', currency: 'CAD', received_at: w.now() }, { source: recordId, location: w.main });
                await w.world.create(`${part_for_record_designs_js_1.ARRIVAL}_lines`, {
                    line_number: '1',
                    description: 'Entry',
                    entered_quantity: '4',
                    entered_unit: 'EA',
                    entered_unit_cost: '1',
                }, {
                    parent: arrival.recordId,
                    product: wire,
                    origin: lineId,
                    stock_location: w.main,
                });
                await w.move(part_for_record_designs_js_1.ARRIVAL, arrival.recordId, 'mark_ready');
                await w.receive(arrival.recordId);
                strict_1.default.equal(await there('WIRE'), '10 EA (4 EA usable, 6 EA on order, 0 EA promised); drafts —; order 4 EA');
                // The press reads what arrived too, under its key.
                const late = await p.confirm(read);
                strict_1.default.equal(late.status, 422, late.text.slice(0, 300));
                strict_1.default.match(late.text, /changed since you read it/u);
                await w.move(part_for_record_designs_js_1.ORDER, recordId, 'send_back');
                strict_1.default.equal(await there('WIRE'), '4 EA (4 EA usable, 0 EA on order, 0 EA promised); drafts 6 of 10 EA on Wires; order 4 EA', 'what arrived is counted on the shelf and on the draft');
            });
            await t.test('a unit nobody explained: not proposed, and the page names the line', async () => {
                const hose = await w.item('HOSE', { reorder_point: '9' });
                const clip = await w.item('CLIP', { reorder_point: '9' });
                await order('Hoses drafted', hose, '1', { unit: 'PAIR' });
                await order('Clips on order', clip, '2', {
                    unit: 'PAIR',
                    moves: ['open'],
                });
                const page = await p.open();
                for (const [id, sku, line] of [
                    [hose, 'HOSE', '1 PAIR on Hoses drafted'],
                    [clip, 'CLIP', '2 PAIR on Clips on order'],
                ]) {
                    strict_1.default.equal(p.box(page, id), false, 'an item is proposed beside a line that cannot be counted');
                    const row = p.row(page, sku);
                    strict_1.default.equal(row['To order'], '—');
                    strict_1.default.ok(row.Remarks.includes(`${line} cannot be counted in EA`), row.Remarks);
                }
                const ticked = await p.press({ [`tick_${hose}`]: '1' });
                strict_1.default.equal(ticked.status, 422);
                strict_1.default.match(ticked.text, /Sample HOSE is not proposed: 1 PAIR on Hoses drafted cannot be counted in EA/u);
                // Explained, it counts.
                await conversion('A pair', pair, '2');
                strict_1.default.equal(await toOrder('HOSE'), '7 EA');
                strict_1.default.equal(await toOrder('CLIP'), '5 EA');
            });
            await t.test('an item the Buying worklist leaves out for its unit is named', async () => {
                await unit('CRUMB');
                const loaf = await w.item('LOAF', { reorder_point: '5' });
                // Six crumbs read as six loaves: the worklist sees no need.
                await order('Crumbs', loaf, '6', {
                    unit: 'CRUMB',
                    moves: ['open'],
                });
                const page = await p.open();
                strict_1.default.match(page.text, /LOAF · Sample LOAF.*Not looked at here, though it may have to be ordered: 6 CRUMB on Crumbs/u);
                strict_1.default.equal(p.box(page, loaf), false);
                // Ticked all the same, it is not told that nothing is missing.
                const forced = await p.press({ [`tick_${loaf}`]: '1' });
                strict_1.default.equal(forced.status, 422);
                strict_1.default.match(forced.text, /it may have to be ordered/u);
                strict_1.default.doesNotMatch(forced.text, /Nothing more has to be/u);
            });
            await t.test('the last price is of an order that was really placed', async () => {
                const bolt = await w.item('BOLT', { reorder_point: '50' });
                const known = async () => {
                    const { fields } = await asked(bolt);
                    return {
                        chosen: fields[`supplier_${bolt}`],
                        price: fields[`price_${bolt}`],
                    };
                };
                const none = { chosen: '', price: '' };
                await order('Bolts drafted', bolt, '1', { rate: '11' });
                strict_1.default.deepEqual(await known(), none, 'the price of a draft');
                await order('Bolts dropped', bolt, '1', {
                    rate: '12',
                    moves: ['cancel_draft'],
                });
                strict_1.default.deepEqual(await known(), none, 'the price of a cancelled draft');
                // Cancelled after it was placed.
                await order('Bolts by mistake', bolt, '1', {
                    rate: '250',
                    moves: ['open', 'cancel'],
                });
                strict_1.default.deepEqual(await known(), none, 'the price of a cancelled order');
                // A dead end before it was ever placed.
                await order('Bolts refused', bolt, '1', {
                    rate: '13',
                    moves: ['refuse'],
                });
                strict_1.default.deepEqual(await known(), none, 'the price of an order never placed');
                await order('Bolts bought', bolt, '1', {
                    rate: '3.5',
                    moves: ['open', 'close'],
                });
                strict_1.default.deepEqual(await known(), {
                    chosen: w.supplier,
                    price: '3.5',
                });
            });
            await t.test('a price kept from a person stays kept from them here', async () => {
                const seal = await w.item('SEAL', { reorder_point: '5' });
                await order('Seals', seal, '1', { rate: '77', moves: ['open'] });
                const { queryGateway } = w.runtime;
                const ask = queryGateway.invoke.bind(queryGateway);
                const priceNow = async () => (await asked(seal)).fields[`price_${seal}`];
                strict_1.default.equal(await priceNow(), '77');
                // The order line, answered as for who may not read its price.
                queryGateway.invoke = async (...asked) => {
                    const answer = await ask(...asked);
                    const { queryId } = asked[1];
                    return queryId === `${part_for_record_designs_js_1.ns}query.${part_for_record_designs_js_1.ORDER}_lines_get`
                        ? {
                            ...answer,
                            records: answer.records.map((row) => ({
                                ...row,
                                withheldFieldIds: [buying_orders_js_1.BUYING.price],
                            })),
                        }
                        : answer;
                };
                try {
                    strict_1.default.equal(await priceNow(), '', 'a price is told that the person may not read');
                }
                finally {
                    queryGateway.invoke = ask;
                }
            });
            await t.test('the day beside the last price is the company’s own', async () => {
                const ring = await w.item('RING', { reorder_point: '5' });
                const { recordId: made } = await order('Rings', ring, '1', {
                    rate: '6',
                    moves: ['open'],
                });
                // Half past six in the evening in Edmonton, or an hour before.
                const at = `${new Date(Date.parse((0, part_for_record_designs_js_1.companyDay)()) + 3 * 86_400_000).toISOString().slice(0, 10)}T01:30:00Z`;
                const db = await pool.connect();
                try {
                    await db.query('BEGIN');
                    await db.query("SET LOCAL session_replication_role='replica'");
                    const { rowCount } = await db.query(`UPDATE platform.trust_business_change_documents SET recorded_at = $2
                    WHERE record_type = $3 AND record_id = $1`, [made, at, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER)]);
                    strict_1.default.ok(rowCount);
                    await db.query('COMMIT');
                }
                finally {
                    db.release();
                }
                const review = await asked(ring);
                strict_1.default.equal(/Last CAD 6\.00 on (\S+), Rings/u.exec(review.text)?.[1], (0, part_for_record_designs_js_1.companyDay)(2), 'the day is not the company’s');
            });
            await t.test('after a change, a supplier with nothing left does not stop the others', async () => {
                const other = await w.made('party', {
                    number: 'S-30',
                    name: 'Supplier C',
                    contact_summary: 'Agreed terms',
                });
                const left = await w.item('LEFT', { reorder_point: '2' });
                const gone = await w.item('GONE', { reorder_point: '2' });
                const typed = {
                    [`supplier_${gone}`]: w.supplier,
                    [`supplier_${left}`]: other,
                    [`currency_${gone}`]: 'CAD',
                    [`currency_${left}`]: 'CAD',
                    [`price_${gone}`]: '5',
                    [`price_${left}`]: '1',
                    place: w.main,
                };
                const review = await p.read(await p.ask(await p.open(), [gone, left]), typed);
                await order('Somebody else’s', gone, '2');
                const before = await p.count();
                const told = await p.confirm(review);
                strict_1.default.equal(told.status, 422);
                strict_1.default.match(told.text, /Sample GONE ?: it changed/u);
                strict_1.default.equal(await p.count(), before);
                // What is left is read again, and waits for a new yes.
                strict_1.default.match(told.text, /1 row, CAD 2\.00/u);
                const made = await p.confirm(told);
                strict_1.default.equal(made.status, 200, `a supplier with nothing to order stops the others: ${made.text.slice(0, 400)}`);
                strict_1.default.match(made.text, /Done: 1 row, CAD 2\.00.*Supplier C/u);
                strict_1.default.doesNotMatch(made.text, /Supplier A/u);
                strict_1.default.deepEqual((await p.stored(gone)).map((l) => l.name), ['Somebody else’s']);
                // Sent once more it names the one draft it made.
                const same = await p.confirm(told);
                strict_1.default.match(same.text, /Done before.*Supplier C/u);
                strict_1.default.doesNotMatch(same.text, /Supplier A/u);
            });
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
