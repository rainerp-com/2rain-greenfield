"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-255 (estimate 393 s)
/**
 * COST-MANY-1 on the THREE-IN-ONE-1 company, the rental half: a rental takes
 * supplies from stock at cost and is billed, and a job repairs the same unit
 * at cost (`three-in-one-profit` bills a job). The unit then shows what its
 * rental was invoiced beside what its repair cost, each once. Every rental must name its unit here and no booking names
 * another, so the page may say a plain "Together". Reading posts nothing.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const UNIT = 'Loader 1';
/** The rows of one named table on the page. */
const rowsOf = async (o, caption) => (await o.tables()).find((table) => table.caption === caption)?.rows;
(0, node_test_1.default)('a rental shows its own profit, and its unit shows it beside a repair', async (t) => {
    await (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
        const { f, o, mark } = shop;
        await (0, owner_clicks_journey_js_1.clickFirstLocation)(o);
        await (0, three_in_one_js_1.newItem)(o, { sku: 'PART-AX19', name: 'Seal kit' });
        await (0, three_in_one_js_1.newItem)(o, { sku: 'LOADER', name: 'Compact loader' });
        await (0, three_in_one_js_1.newParty)(o, 'S-01', 'Supplier A');
        await (0, three_in_one_js_1.newParty)(o, 'C-01', 'Customer A');
        await (0, three_in_one_js_1.newFleetUnit)(o, UNIT, 'Compact loader');
        mark('company and unit');
        // The rental names its unit and one kit that goes out with it.
        await o.sidebar('Rental orders');
        await o.press('New');
        await o.fill('Name', 'Rental 1');
        await o.choose('Customer', 'Customer', 'Customer A');
        await o.fill('Currency', 'CAD');
        const agreed = (0, three_in_one_js_1.twoDays)();
        await o.fill('Starts at', agreed[0]);
        await o.fill('Ends at', agreed[1]);
        await o.choose('Rented unit', 'Loader', UNIT);
        await o.fill('Line 1 quantity', '1');
        await o.fill('Line 1 unit', 'EA');
        await o.choose('Line 1 product', 'Seal', 'Seal kit');
        await o.choose('Line 1 location', 'North', 'North depot');
        await o.press('Save draft');
        const rental = { name: 'Rental 1', address: o.address() };
        await (0, three_in_one_js_1.publishRentalPrices)(o);
        mark('rental quoted');
        await o.visit(rental.address);
        await (0, three_in_one_js_1.move)(o, 'Agree');
        // Booked before the books, the goods and the job: that work fills the
        // wait for the booked minute.
        const opens = await (0, three_in_one_js_1.bookUnit)(o, UNIT, rental.address, agreed[1]);
        mark('agreed and booked');
        await (0, three_in_one_js_1.setUpBooks)(shop, ['job', 'rental']);
        await (0, three_in_one_js_1.buyTogether)(o, 'Lot 1', [
            { item: 'Seal kit', quantity: '10', cost: '2.5' },
            { item: 'Compact loader', quantity: '1', cost: '5000' },
        ]);
        await o.visit(rental.address);
        await (0, three_in_one_js_1.task)(o, 'Take supplies from stock');
        await o.press('Open supplies slip');
        await o.press('Take from stock');
        strict_1.default.equal((await o.preview()).rows[0]?.at(-2), 'CAD -2.50');
        await o.press('Confirm Take from stock');
        strict_1.default.match(await o.text(), /Take from stock complete\./u);
        mark('books, goods and supplies');
        const job = await (0, three_in_one_js_1.newJob)(o, {
            name: 'Job 1',
            customer: 'Customer A',
            parts: '3',
            charge: '45',
            unit: UNIT,
        });
        await (0, three_in_one_js_1.takeParts)(o, o, job.address, {
            quantity: '3',
            value: 'CAD -7.50',
        });
        mark('repaired');
        await (0, three_in_one_js_1.handOver)(o, rental.address, opens);
        mark('handed over');
        await (0, three_in_one_js_1.task)(o, 'Return Fleet unit');
        // One started hour at 25.00 and the fee of 25.00.
        strict_1.default.match(await (0, three_in_one_js_1.task)(o, 'Generate charges'), /Total CAD 50\.00\./u);
        strict_1.default.equal((await (0, three_in_one_js_1.issueDraftInvoice)(o, 'Customer A')).rows[0].at(-2), '50.00');
        mark('returned and billed');
        const net = await (0, from_blank_journey_js_1.netByRole)(f);
        const moves = await (0, owner_clicks_journey_js_1.stockMovements)(f);
        const figures = async (address) => {
            await o.visit(address);
            return {
                invoiced: await rowsOf(o, 'Invoiced from this record'),
                margin: (await rowsOf(o, 'Margin'))?.[0]?.at(-1),
            };
        };
        strict_1.default.deepEqual(await figures(rental.address), { invoiced: [['CAD', '50.00', '0.00', '2.50']], margin: '47.50' }, 'the rental does not show its own profit');
        await o.sidebar('Fleet units');
        await o.open(UNIT);
        strict_1.default.deepEqual(await rowsOf(o, 'This record and the records linked to it'), [
            ['This record', 'CAD', '0.00', '0.00', '0.00'],
            ['Jobs (1)', 'CAD', '0.00', '7.50', '-7.50'],
            ['Rental orders (1)', 'CAD', '50.00', '2.50', '47.50'],
            ['Together', 'CAD', '50.00', '10.00', '40.00'],
        ], 'the unit does not show its rentals beside its repairs');
        const said = await o.text();
        strict_1.default.match(said, /Rental orders: counts only records whose Rented unit names this record\./u);
        strict_1.default.doesNotMatch(said, /Left out:|names no such link/u);
        mark('profit read on two pages');
        // The records' costs add up to the account, and reading posted nothing.
        strict_1.default.deepEqual(await (0, three_in_one_js_1.trialBalance)(o), [
            ['1100', 'Accounts receivable', '50.00', '0.00'],
            ['1200', 'Inventory', '5015.00', '0.00'],
            ['2400', 'Accrued liabilities', '0.00', '5025.00'],
            ['4000', 'Revenue', '0.00', '50.00'],
            ['5000', 'Cost of sales', '10.00', '0.00'],
        ]);
        strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), net);
        strict_1.default.deepEqual(await (0, owner_clicks_journey_js_1.stockMovements)(f), moves);
        mark('books and stock agree');
    }, { costs: true });
});
