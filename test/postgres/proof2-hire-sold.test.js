"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-212 (estimate 420 s)
/**
 * PROOF-2, SCENARIOS-HIRE.md S31, by clicking: a pump of the fleet that is free
 * is sold for 5,200.00 at the cost it was bought for, and taken back; one that
 * is booked, or is with a customer, is not. Every figure is the scenario's own.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const ITEM = 'Loader pump';
const NOT_FREE = /This stock is booked, or is out with somebody on a booking, so it is not free to take\. Nothing was moved\./u;
/** An amount without its currency and its thousands' commas. */
const plain = (value) => String(value).replace(/CAD |,/gu, '');
(0, node_test_1.default)('S31 selling a pump of the fleet', { timeout: 1_500_000 }, async (t) => {
    await (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
        const { o } = shop;
        const company = await (0, three_in_one_js_1.setUpCompany)(shop, ['sale', 'saleBack']);
        await (0, three_in_one_js_1.newItem)(o, { sku: 'PUMP', name: ITEM });
        for (const [number, name] of [
            ['S-01', 'Supplier A'],
            ['C-01', 'Customer A'],
        ])
            await (0, three_in_one_js_1.newParty)(o, number, name);
        await (0, three_in_one_js_1.buy)(o, { name: 'Lot 1', item: ITEM, quantity: '2', cost: '4000' });
        await (0, three_in_one_js_1.newFleetUnit)(o, 'Loader 1', ITEM);
        await (0, three_in_one_js_1.newFleetUnit)(o, 'Loader 2', ITEM, true);
        const stock = async () => {
            const { onHand, value } = await (0, three_in_one_js_1.stockOf)(o, ITEM);
            return `${String(onHand)} ${plain(value)}`;
        };
        /** What the books hold on an account, as the trial balance shows it. */
        const held = async (code) => {
            const row = (await (0, three_in_one_js_1.trialBalance)(o)).find(([one]) => one === code);
            const amount = (cell) => Number(plain(cell)) || 0;
            return amount(row?.[2]) - amount(row?.[3]);
        };
        strict_1.default.equal(await stock(), '2 8000.00');
        // Loader 2 is free: sold at 5,200.00, at the cost of 4,000.00.
        const sale = await (0, three_in_one_js_1.sell)(o, {
            name: 'Sale 1',
            item: ITEM,
            quantity: '1',
            price: '5200',
        });
        const slip = await (0, three_in_one_js_1.shipWhole)(o, sale);
        strict_1.default.equal(await stock(), '1 4000.00');
        const { address: bill, total } = await typedInvoice(shop, '5200');
        strict_1.default.equal(total, '5200.00');
        // Sold for 5,200.00 at a cost of 4,000.00: 1,200.00 is earned.
        strict_1.default.deepEqual([await held('4000'), await held('5000')], [-5200, 4000]);
        // Loader 1 is booked and then out: a sale takes neither.
        const agreed = (0, three_in_one_js_1.twoDays)();
        const rental = {
            name: 'Rental 1',
            address: await (0, three_in_one_js_1.quoteRental)(o, 'Rental 1', agreed),
        };
        const approver = await (0, three_in_one_js_1.invitePerson)(shop, {
            name: 'Alex Approver',
            role: three_in_one_setup_js_1.APPROVER_ROLE.name,
            company,
        });
        await approver.home();
        await (0, three_in_one_js_1.agreeRental)(o, approver, rental);
        await (0, three_in_one_js_1.bookSinceEarlier)(shop, 'Loader 1', rental.address, agreed[1]);
        const second = await (0, three_in_one_js_1.sell)(o, {
            name: 'Sale 2',
            item: ITEM,
            quantity: '1',
            price: '5200',
        });
        const refused = async () => {
            await o.visit(second);
            const waiting = await o.text();
            if (!waiting.includes('Open order lines slip'))
                await (0, three_in_one_js_1.task)(o, 'Take order lines from stock');
            await o.press('Open order lines slip');
            await o.press('Take from stock');
            const said = await o.pressRefused('Confirm Take from stock');
            await o.home();
            return said;
        };
        strict_1.default.match(await refused(), NOT_FREE);
        await (0, three_in_one_js_1.handOver)(o, rental.address);
        // Out with a customer it is not at the depot at all.
        strict_1.default.match(await refused(), /There is not enough of an item at its location for this quantity, so nothing was taken from stock\./u);
        strict_1.default.equal(await stock(), '1 4000.00');
        // Undo: Loader 2 comes back at the cost it left at, the invoice is void.
        await o.visit(slip);
        await (0, three_in_one_js_1.task)(o, 'Prepare return');
        await o.press('Open return');
        await o.press('Put back in stock');
        strict_1.default.equal(plain((await o.preview()).rows[0].at(-2)), '4000.00');
        await o.press('Confirm Put back in stock');
        await o.visit(bill);
        await (0, three_in_one_js_1.move)(o, 'Void');
        strict_1.default.equal(await stock(), '2 8000.00');
        strict_1.default.deepEqual([await held('4000'), await held('5000')], [0, 0]);
    }, { worker: true });
});
/** The invoice of what was sold, typed and issued. */
async function typedInvoice({ o }, amount) {
    await (0, three_in_one_js_1.ownList)(o, 'Customer invoices');
    await o.press('New');
    await o.fill('Name', 'Bill 1');
    await o.fill('Currency', 'CAD');
    await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
    await o.choose('Customer', 'Customer', 'Customer A');
    await o.fill('Line 1 item', 'Pump sold');
    await o.fill('Line 1 amount', amount);
    await o.press('Save draft');
    const address = o.address();
    const { rows } = await (0, three_in_one_js_1.issue)(o);
    return { address, total: plain(rows[0].at(-2)) };
}
