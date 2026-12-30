"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-412 (estimate 304 s)
/**
 * MONEY-TO-BANK-1, suppliers' money: the configured company receives the two
 * lots of the distribution journey (CAD 17.50 and 15.50, which stayed accrued
 * there), enters the supplier's two bills against them, pays both with one
 * payment from the account the owner picks, and the books come out clean:
 * nothing accrued, nothing owed, stock at cost and the bank down by it.
 */
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const three_in_one_money_js_1 = require("../helpers/three-in-one-money.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const ITEM = 'Seal kit';
const LOTS = [
    { name: 'Lot 1', quantity: '7', cost: '2.5', amount: '17.50' },
    { name: 'Lot 2', quantity: '5', cost: '3.1', amount: '15.50' },
];
(0, node_test_1.default)('one configured company is billed for what it received, pays from the picked account, and nothing stays accrued', async (t) => {
    await (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
        const { f, o, page, mark } = shop;
        await (0, three_in_one_js_1.setUpCompany)(shop, [], true);
        await (0, three_in_one_js_1.newItem)(o, { sku: 'PART-AX19', name: ITEM });
        await (0, three_in_one_js_1.newParty)(o, 'S-01', 'Supplier A');
        for (const lot of LOTS)
            await (0, three_in_one_js_1.buy)(o, { ...lot, item: ITEM });
        strict_1.default.deepEqual(await (0, three_in_one_js_1.trialBalance)(o), [
            ['1200', 'Inventory', '33.00', '0.00'],
            ['2400', 'Accrued liabilities', '0.00', '33.00'],
        ]);
        mark('received, not billed');
        for (const lot of LOTS) {
            await (0, three_in_one_js_1.ownList)(o, 'Supplier bills');
            await o.press('New');
            await o.fill('Name', 'Bill for ' + lot.name);
            await o.fill('Currency', 'CAD');
            await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
            await o.choose('Supplier', 'Supplier', 'Supplier A');
            const goods = 'Goods of ' + lot.name;
            await o.fill('Line 1 description', goods);
            await o.fill('Line 1 billed', lot.quantity);
            await o.fill('Line 1 unit', 'EA');
            await o.fill('Line 1 price', lot.cost);
            await o.fill('Line 1 amount', lot.amount);
            await o.choose('Line 1 request', 'Goods', (0, owner_clicks_js_1.lineOf)(goods));
            await o.choose('Line 1 delivery', 'Goods', (0, owner_clicks_js_1.lineOf)(goods));
            await o.choose('Line 1 product', 'Seal', ITEM);
            await o.press('Save draft');
            const { rows } = await (0, three_in_one_js_1.issue)(o);
            strict_1.default.deepEqual(rows.map((row) => [row[0], row.at(-2), row.at(-1)]), [
                ['2400 Accrued liabilities', lot.amount, ''],
                ['2000 Accounts payable', '', lot.amount],
            ]);
        }
        mark('billed');
        await (0, three_in_one_js_1.ownList)(o, 'Supplier payments');
        await o.press('New');
        await o.fill('Supplier', 'Supplier A');
        await o.fill('Name', 'Payment 1');
        await o.fill('Currency', 'CAD');
        await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
        await o.fill('Amount', '33');
        await o.press('Save');
        await o.open('Payment 1');
        await o.press('Issue');
        strict_1.default.deepEqual(await (0, three_in_one_money_js_1.pickAccount)(o, page, three_in_one_money_js_1.BANK), [
            [three_in_one_money_js_1.BANK, '', '33.00'],
            ['2000 Accounts payable', '33.00', ''],
        ]);
        await (0, three_in_one_js_1.applyTo)(o, 'Bill for Lot 1 · BILL-000001 · CAD 17.50', '17.50');
        await (0, three_in_one_js_1.ownList)(o, 'Supplier payments');
        await o.open('Payment 1');
        await (0, three_in_one_money_js_1.applyMore)(o, 'Bill for Lot 2 · BILL-000002 · CAD 15.50', '15.50', '33.00');
        mark('paid');
        strict_1.default.deepEqual(await (0, three_in_one_js_1.trialBalance)(o), [
            ['1010', 'Bank', '0.00', '33.00'],
            ['1200', 'Inventory', '33.00', '0.00'],
        ]);
        const net = await (0, from_blank_journey_js_1.netByRole)(f);
        strict_1.default.deepEqual(Object.fromEntries(Object.entries(net).filter(([, amount]) => amount !== '0')), { cash: '-3300', inventory_asset: '3300' });
    });
});
