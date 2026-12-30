"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-690 (estimate 240 s)
/**
 * PRICE-LIST-ANY-1 on PostgreSQL: a bought line starts from what the supplier
 * asks, whether typed by hand or made from the buying list; with none, from
 * the last price paid, and it says which. Exact amounts throughout.
 *
 * Orders and arrivals are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const buying_orders_js_1 = require("../helpers/buying-orders.js");
const buying_orders_pages_js_1 = require("../helpers/buying-orders-pages.js");
const line_prices_fixture_js_1 = require("../helpers/line-prices-fixture.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const LINES = `${part_for_record_designs_js_1.ORDER}_lines`;
(0, node_test_1.default)('a bought line starts from what the supplier asks, else from the last price paid', { timeout: 900_000 }, async (t) => {
    const base = (0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.withoutOrderingFor)(), buying_orders_js_1.BUYING), buying_orders_js_1.SUPPLIER_PRICED), buying_orders_js_1.AMOUNT_WORKED_OUT);
    await (0, postgres_js_1.withEphemeralPostgres)('line-prices-buying', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordService)(...(0, buying_orders_pages_js_1.withBuyingList)(base), 'line-prices-buying', connection, pool);
        try {
            const p = (0, buying_orders_pages_js_1.buyingPages)(w, pool);
            const x = w.supplier;
            const y = await w.made('party', {
                number: 'S-Y',
                name: 'Supplier Y',
            });
            const bolt = await w.item('BOLT', { reorder_point: '90' });
            const seal = await w.item('SEAL', { reorder_point: '50' });
            const old = await w.item('OLD', { reorder_point: '4' });
            const asks = (item, supplier, from, price) => w.world.create(line_prices_fixture_js_1.SUPPLIER_PRICES, { name: 'Price', currency: 'CAD', price, from_quantity: from }, { item, supplier });
            await asks(bolt, x, '1', '2.5');
            await asks(bolt, x, '100', '2.2');
            await asks(seal, y, '1', '2.4');
            /** An order with one line; its price and amount are left out. */
            const line = async (supplier, item, requested, { open = false, currency = 'CAD', more = {} } = {}) => {
                const order = await w.world.create(part_for_record_designs_js_1.ORDER, { name: 'By hand', currency }, { supplier, location: w.main });
                const made = await w.world.create(LINES, {
                    line_number: '1',
                    description: 'Entry',
                    requested,
                    unit: 'EA',
                    ...more,
                }, { parent: order.recordId, product: item });
                if (open)
                    await w.move(part_for_record_designs_js_1.ORDER, order.recordId, 'open');
                const { values } = await w.world.read(LINES, made.recordId);
                const at = (name) => values[(0, part_for_record_designs_js_1.field)(`${LINES}_${name}`)];
                return [
                    at('unit_rate') === null ? null : Number(at('unit_rate')),
                    at('amount') === null ? null : Number(at('amount')),
                    String(at('unit_rate_comes_from')).replace(/\d{4}-\d\d-\d\d/u, 'DAY'),
                ];
            };
            await t.test('made from the buying list: the same prices', async () => {
                const page = await p.open();
                strict_1.default.equal(page.status, 200, page.text.slice(-900));
                const asked = await p.ask(page, [bolt, seal]);
                strict_1.default.equal(asked.status, 200, asked.text.slice(-900));
                const wanted = Number(asked.fields[`quantity_${bolt}`]);
                strict_1.default.ok(wanted > 0 && wanted < 120, String(wanted));
                // Nobody bought either before: the page asks from whom, and then
                // says what that supplier asks for so many.
                strict_1.default.equal(asked.fields[`supplier_${bolt}`], '');
                const from = {
                    [`supplier_${bolt}`]: x,
                    [`supplier_${seal}`]: y,
                    place: w.main,
                };
                const first = await p.read(asked, from);
                strict_1.default.equal(first.status, 200, first.text.slice(-900));
                strict_1.default.match(first.text, wanted >= 100
                    ? /\d EA 2\.20 Price of this supplier/u
                    : /\d EA 2\.50 Price of this supplier/u);
                // For 120 the supplier asks 2.20: read before anything is made.
                const more = {
                    ...from,
                    [`quantity_${bolt}`]: '120',
                    [`quantity_${seal}`]: '50',
                };
                const count = await p.count();
                // Another currency on the order: the price in dollars of here goes.
                const [currency, price] = [`currency_${bolt}`, `price_${bolt}`];
                const other = await p.read(asked, { ...more, [currency]: 'USD' });
                strict_1.default.equal(other.status, 422, other.text.slice(-900));
                strict_1.default.match(other.text, /Sample BOLT: type the price of one/u);
                strict_1.default.match(other.text, /No price of this supplier in USD/u);
                // Back again, and it is found anew.
                const back = await p.read(other, { ...more, [currency]: 'CAD' });
                strict_1.default.equal(back.status, 200, back.text.slice(-900));
                strict_1.default.match(back.text, /120 EA 2\.20 [^|]*?264\.00/u);
                // What a person typed over it stays, whatever the currency.
                const typed = await p.read(asked, {
                    ...more,
                    [currency]: 'USD',
                    [price]: '2.35',
                });
                strict_1.default.equal(typed.status, 200, typed.text.slice(-900));
                strict_1.default.match(typed.text, /120 EA 2\.35 Typed by you [^|]*?282\.00/u);
                strict_1.default.equal(await p.count(), count, 'made before a yes');
                const told = await p.read(asked, more);
                strict_1.default.equal(told.status, 200, told.text.slice(-900));
                strict_1.default.match(told.text, /120 EA 2\.20 [^|]*?264\.00/u);
                const made = await p.confirm(told);
                strict_1.default.equal(made.status, 200, made.text.slice(-900));
                const last = (await p.stored(bolt)).find((one) => one.quantity === '120' && one.name.startsWith('Supplier A'));
                strict_1.default.deepEqual([last?.price, last?.amount], ['2.2', '264.00']);
                const seals = (await p.stored(seal)).find((one) => one.name.startsWith('Supplier Y'));
                strict_1.default.deepEqual([seals?.price, seals?.amount], ['2.4', '120.00']);
            });
            await t.test('typed by hand: 264.00 and 120.00', async () => {
                strict_1.default.deepEqual(await line(x, bolt, '120'), [
                    2.2,
                    264,
                    'Price of this supplier, from 100',
                ]);
                strict_1.default.deepEqual(await line(y, seal, '50'), [
                    2.4,
                    120,
                    'Price of this supplier',
                ]);
            });
            await t.test('with none, the last price paid', async () => {
                strict_1.default.deepEqual(await line(x, old, '3'), [
                    null,
                    null,
                    'No price of this supplier in CAD',
                ]);
                // A draft was never agreed; an order that was placed is.
                await line(x, old, '3', { more: { unit_rate: '9' } });
                strict_1.default.equal((await line(x, old, '3'))[0], null);
                await line(x, old, '3', { more: { unit_rate: '4' }, open: true });
                await line(x, old, '3', {
                    more: { unit_rate: '4.25' },
                    open: true,
                });
                strict_1.default.deepEqual(await line(x, old, '2'), [
                    4.25,
                    8.5,
                    'No price of this supplier in CAD: the last price paid, on the order of DAY',
                ]);
                // Not of another supplier, nor in another currency.
                strict_1.default.equal((await line(y, old, '2'))[0], null);
                strict_1.default.equal((await line(x, old, '2', { currency: 'USD' }))[0], null);
            });
            await t.test('a line in another unit gets no price', async () => {
                strict_1.default.deepEqual(await line(x, bolt, '120', { more: { unit: 'BOX' } }), [
                    null,
                    null,
                    'Counted in another unit than the item, so no price',
                ]);
            });
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
(0, node_test_1.default)('a business starts on a design whose lines take the price of today', () => {
    // The check of the first release saves sample lines before anybody belongs
    // to a company, so nobody can tell it that company's day.
    const { authored } = (0, three_in_one_setup_js_1.composeSteps)([...line_prices_fixture_js_1.PRICE_SETUP, ...line_prices_fixture_js_1.PRICE_RULES]);
    return (0, postgres_js_1.withEphemeralPostgres)('line-prices-first', async ({ connection }) => {
        const app = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'line-prices-first',
            port: 0,
            compiledApplication: (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, apply_js_1.customPermissionBindings)(authored)),
        });
        await app.close();
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
