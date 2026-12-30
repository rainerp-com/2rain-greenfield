"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.pricesWorld = pricesWorld;
/** PRICE-LIST-ANY-1: what the tests of prices press and read, on one world. The
 * designs stand in `line-prices-fixture.ts`, which starts no database. */
const node_crypto_1 = require("node:crypto");
const line_prices_fixture_js_1 = require("./line-prices-fixture.js");
const starting_values_world_js_1 = require("./starting-values-world.js");
const N = 'northstar.app:';
function pricesWorld(w) {
    let lines = 0;
    const item = (name, own = {}) => w.create('item', {
        sku: `I-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`,
        name,
        base_unit: 'EA',
        ...(0, starting_values_world_js_1.typed)(own),
    });
    /** Lists are shared by every company, so none is named. */
    const shared = async (of, values, links = {}) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        await w.press(`${of}_create`, {
            recordId,
            values: Object.fromEntries(Object.entries((0, starting_values_world_js_1.typed)(values)).map(([key, value]) => [
                (0, line_prices_fixture_js_1.field)(`${of}_${key}`),
                value,
            ])),
            relations: Object.fromEntries(Object.entries(links).map(([key, id]) => [
                (0, line_prices_fixture_js_1.relation)(`${of}_${key}`),
                id,
            ])),
        });
        return recordId;
    };
    /** A list with its prices (from how many, the price, since when) and whom it
     * is for. */
    const priceList = async (name, { of, priority = '10', currency = 'CAD', prices, customers, from, to, }) => {
        const list = await shared('price_list', {
            code: name,
            name: `${name} list`,
            currency,
            priority,
            status: `${N}option.price_list_status_active`,
        });
        const entries = [];
        for (const [minimum, price] of prices)
            entries.push(await shared('price_list_entry', {
                item_id: of,
                minimum_quantity: minimum,
                unit_price: price,
                ...(from ? { valid_from: from } : {}),
                ...(to ? { valid_to: to } : {}),
            }, { price_list: list }));
        for (const party of customers)
            await shared('price_list_assignment', { party_id: party }, { price_list: list });
        return { list, entries };
    };
    const supplierPrice = (of, supplier, minimum, price, more = {}) => w.create(line_prices_fixture_js_1.SUPPLIER_PRICES, (0, starting_values_world_js_1.typed)({
        name: 'Price',
        currency: 'CAD',
        price,
        from_quantity: minimum,
        ...more,
    }), { item: of, supplier });
    const order = (party, day, currency = 'CAD', on = line_prices_fixture_js_1.ORDERS) => w.create(on, { name: 'Order', currency, ...(day ? { order_date: day } : {}) }, party ? { [on === line_prices_fixture_js_1.ORDERS ? 'customer' : 'supplier']: party } : {});
    const line = (of, itemId, quantity, values = {}, on = line_prices_fixture_js_1.LINES) => {
        lines += 1;
        return w.create(on, { line_number: String(lines), ...(0, starting_values_world_js_1.typed)({ quantity, ...values }) }, { parent: of, [on === line_prices_fixture_js_1.PARTS ? 'part' : 'item']: itemId });
    };
    /** Price, amount, and where the price comes from. */
    const shown = async (id, on = line_prices_fixture_js_1.LINES) => {
        const { values } = await w.world.read(on, id);
        const at = (name) => values[(0, line_prices_fixture_js_1.field)(`${on}_${name}`)];
        const cents = (value) => value === null || value === undefined ? null : Number(value).toFixed(2);
        return [
            cents(at('price')),
            cents(at('amount')),
            (at('price_comes_from') ?? null),
        ];
    };
    const edit = (id, values, on = line_prices_fixture_js_1.LINES) => w.edit(on, id, (0, starting_values_world_js_1.typed)(values));
    return { item, priceList, supplierPrice, order, line, shown, edit };
}
