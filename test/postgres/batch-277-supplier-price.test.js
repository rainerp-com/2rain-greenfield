"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-696 (estimate 230 s)
/**
 * BATCH-277: PRICE-LIST-ANY-1 and BILL-PRICE-1 in one company. The order starts
 * from what this supplier asks (12.00), the goods come in at that, and the bill
 * says 13.00: the difference follows the goods, and nobody's price changes.
 * Every expected cent is worked out here, never by the code.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const bill_price_design_js_1 = require("../helpers/bill-price-design.js");
const bill_price_world_js_1 = require("../helpers/bill-price-world.js");
const line_prices_fixture_js_1 = require("../helpers/line-prices-fixture.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const supplier_credit_world_js_1 = require("../helpers/supplier-credit-world.js");
const N = 'northstar.app:';
const LINES = `${supplier_credit_world_js_1.T.order}_lines`;
const design = () => (0, part_for_record_designs_js_1.changed)((0, bill_price_design_js_1.billPriceDesign)(), {
    kind: 'declareStartingValue',
    entity: `${N}entity.${LINES}`,
    fieldId: `${N}field.${LINES}_unit_price`,
    from: `supplierPrices ${N}relation.${LINES}_product`,
    quantityField: `${N}field.${LINES}_ordered`,
    whose: `${N}relation.${supplier_credit_world_js_1.T.order}_supplier`,
    day: 'today',
});
(0, node_test_1.default)('BATCH-277: ordered at the supplier’s own price, billed dearer', async () => {
    await (0, bill_price_world_js_1.withBillPrice)('batch-277-supplier-price', async (w) => {
        const other = await w.supplier('BIRCH');
        const item = await w.item('VALVE');
        const asks = (supplier, price) => w.create(line_prices_fixture_js_1.SUPPLIER_PRICES, { name: 'Price', currency: 'CAD', price, from_quantity: '1' }, { item, supplier });
        const prices = [
            await asks(w.supplierId, '12'),
            await asks(other, '11.5'),
        ];
        const listed = async () => Promise.all(prices.map(async (id) => Number((await w.world.read(line_prices_fixture_js_1.SUPPLIER_PRICES, id)).values[`${N}field.${line_prices_fixture_js_1.SUPPLIER_PRICES}_price`])));
        /** An order of these goods, its price left empty. */
        const ordered = async (supplier, quantity) => {
            const order = await w.create(supplier_credit_world_js_1.T.order, { name: 'Order', currency: 'CAD' }, { location: w.location, supplier });
            const line = await w.create(LINES, {
                line_number: '1',
                description: 'Goods',
                ordered: quantity,
                unit: 'EA',
                amount: '0',
            }, { parent: order, product: item });
            const { values } = await w.world.read(LINES, line);
            const at = (name) => values[`${N}field.${LINES}_${name}`];
            return {
                order,
                line,
                price: [Number(at('unit_price')), at('unit_price_comes_from')],
            };
        };
        const made = await ordered(w.supplierId, '10');
        strict_1.default.deepEqual(made.price, [12, 'Price of this supplier']);
        await w.move(supplier_credit_world_js_1.T.order, made.order, 'open');
        const bought = await w.arrived({
            order: made.order,
            orderLines: [made.line],
            receipt: made.order,
            lines: [],
            supplierId: w.supplierId,
            itemId: item,
        }, '10', String(made.price[0]));
        strict_1.default.deepEqual(await w.told(item), ['10', 'CAD 120.00', 'CAD 12']);
        // 4 leave for a job: 48.00 there, 72.00 on the six that stay.
        const job = await w.takeOut(item, '4');
        strict_1.default.equal(await w.onRecord(job), 4800);
        strict_1.default.deepEqual(await w.told(item), ['6', 'CAD 72.00', 'CAD 12']);
        // 10 x 13.00 = 130.00: 6.00 more on the six, 4.00 more on what left.
        let bill = '';
        strict_1.default.deepEqual(await w.changed(async () => {
            ({ bill } = await w.billed(bought, '10', '13'));
        }), {
            accrued_liability: 12000,
            cost_of_sales: 400,
            inventory_asset: 600,
            payable: -13000,
        });
        strict_1.default.deepEqual(await w.told(item), ['6', 'CAD 78.00', 'CAD 13']);
        strict_1.default.equal(await w.onRecord(job), 5200);
        strict_1.default.equal(await w.agree('billed at 13.00'), '0');
        // Of a supplier who gives no price the person types it: the bill is
        // compared with it later, so the order never stands without one.
        await strict_1.default.rejects(ordered(await w.supplier('CEDAR'), '3'), /No price of this supplier in CAD, and this field must be filled\. Type the value yourself\./u);
        // A price that is there no more: 10 to 12 pieces is refused whole, for
        // the old price is not kept in silence and nobody typed another.
        const dogwood = await w.supplier('DOGWOOD');
        const once = await asks(dogwood, '9');
        const { line, price } = await ordered(dogwood, '10');
        strict_1.default.deepEqual(price, [9, 'Price of this supplier']);
        const saved = async (of, id) => ({
            recordId: id,
            expectedRevision: (await w.world.read(of, id)).revision,
        });
        const gone = await w.world.invoke(`${line_prices_fixture_js_1.SUPPLIER_PRICES}_archive`, await saved(line_prices_fixture_js_1.SUPPLIER_PRICES, once));
        strict_1.default.equal(gone.outcome, 'succeeded');
        const twelve = async (more = {}) => w.world.invoke(`${LINES}_update`, {
            ...(await saved(LINES, line)),
            patch: Object.fromEntries(Object.entries({ ordered: '12', ...more }).map(([name, value]) => [
                `${N}field.${LINES}_${name}`,
                value,
            ])),
        });
        const stands = async () => {
            const { values } = await w.world.read(LINES, line);
            return ['ordered', 'unit_price'].map((name) => Number(values[`${N}field.${LINES}_${name}`]));
        };
        await strict_1.default.rejects(twelve(), /Type the value yourself\./u);
        strict_1.default.deepEqual(await stands(), [10, 9]);
        strict_1.default.equal((await twelve({ unit_price: '9.5' })).outcome, 'succeeded');
        strict_1.default.deepEqual(await stands(), [12, 9.5]);
        // Neither supplier's price moved, and the next orders start from them.
        strict_1.default.deepEqual(await listed(), [12, 11.5]);
        strict_1.default.deepEqual((await ordered(w.supplierId, '3')).price, [
            12,
            'Price of this supplier',
        ]);
        strict_1.default.deepEqual((await ordered(other, '3')).price, [
            11.5,
            'Price of this supplier',
        ]);
        // The bill void: as before it, and the prices as they were.
        await w.voidIt(supplier_credit_world_js_1.T.bill, bill);
        strict_1.default.deepEqual(await w.told(item), ['6', 'CAD 72.00', 'CAD 12']);
        strict_1.default.equal(await w.onRecord(job), 4800);
        strict_1.default.equal(await w.agree('void'), '0');
        strict_1.default.deepEqual(await listed(), [12, 11.5]);
    }, (0, bill_price_design_js_1.billPriceApplication)(design()));
});
