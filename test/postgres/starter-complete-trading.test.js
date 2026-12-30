"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-834 (estimate 600 s)
/**
 * STARTER-2, by clicking: a company with every step of the starter buys, sells,
 * bills, takes back and credits. Every figure is worked out by hand.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/domain/src/starters/index.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const starter_rounds_js_1 = require("../helpers/starter-rounds.js");
const starter_trade_js_1 = require("../helpers/starter-trade.js");
const starter_world_js_1 = require("../helpers/starter-world.js");
const shop = (0, starter_rounds_js_1.company)(index_js_1.DISTRIBUTION_STARTER);
(0, starter_rounds_js_1.takeAll)(shop);
const compiled = (0, combined_business_js_1.installableRelease)(shop.changes.map(({ change }) => change));
(0, node_test_1.default)('a company with the whole starter trades on it', async (t) => {
    await (0, starter_world_js_1.withStarterWorld)('starter-trading', async (world) => {
        const { pool } = world;
        const { o } = await world.person('manager');
        await o.home();
        await (0, starter_trade_js_1.setUpCompany)(o, '100');
        await (0, starter_trade_js_1.stockBooks)(pool, world.principal, (0, starter_trade_js_1.stockOperations)(starter_trade_js_1.DISTRIBUTOR));
        // 20 at 2.50 in two receipts of 12 and 8; billed 50.00 and paid.
        await (0, starter_trade_js_1.buy)(o, starter_trade_js_1.DISTRIBUTOR, 'Purchase 1', '20', '50');
        await (0, starter_trade_js_1.receive)(o, starter_trade_js_1.DISTRIBUTOR, 'Purchase 1', 'Delivery 1', '12');
        await (0, starter_trade_js_1.receive)(o, starter_trade_js_1.DISTRIBUTOR, 'Purchase 1', 'Delivery 2', '8');
        await (0, starter_trade_js_1.billAndPay)(o, starter_trade_js_1.DISTRIBUTOR, 'Purchase 1', [
            { receipt: 'Delivery 1', quantity: '12', amount: '30' },
            { receipt: 'Delivery 2', quantity: '8', amount: '20' },
        ], '50.00');
        // 6 at the list price hold 6; 16 hold the 14 left and say 2 short.
        await (0, starter_trade_js_1.draftOrder)(o, starter_trade_js_1.DISTRIBUTOR, 'Sale 1', 'Customer A', '6', '60');
        strict_1.default.match(await o.text(), /10\.00 CAD Price \(CAD\) of Product/u);
        strict_1.default.match(await (0, starter_trade_js_1.act)(o, 'Open'), /Line 1 · Seal kit: 6 EA here and held for this record\./u);
        await (0, starter_trade_js_1.draftOrder)(o, starter_trade_js_1.DISTRIBUTOR, 'Sale 2', 'Customer A', '16', '160');
        strict_1.default.match(await (0, starter_trade_js_1.act)(o, 'Open'), /Line 1 · Seal kit: 14 EA here and held for this record\. .*Line 1 · Seal kit: 2 EA still to order\./u);
        await (0, starter_trade_js_1.ship)(o, starter_trade_js_1.DISTRIBUTOR, 'Sale 1');
        await (0, starter_trade_js_1.invoiceAndCollect)(o, starter_trade_js_1.DISTRIBUTOR, 'Sale 1', 'Customer A', '60.00');
        strict_1.default.match(await (0, starter_trade_js_1.openRecord)(o, starter_trade_js_1.DISTRIBUTOR.orders, 'Sale 1'), /Billed so far 60\.00 CAD.*Order total 60\.00 CAD Not billed 0\.00 CAD/u);
        await (0, starter_trade_js_1.bringBack)(o, starter_trade_js_1.DISTRIBUTOR, 'Sale 1', '6', '1', '10.00');
        strict_1.default.match(await (0, starter_trade_js_1.openRecord)(o, starter_trade_js_1.DISTRIBUTOR.orders, 'Sale 1'), /Billed so far 50\.00 CAD.*1 of 1 that came back is on a credit note already/u);
        // A limit of 100.00 and 160.00 on order: stopped.
        await (0, starter_trade_js_1.draftOrder)(o, starter_trade_js_1.DISTRIBUTOR, 'Sale 3', 'Customer B', '16', '160');
        await o.press('Open');
        strict_1.default.match(await o.text(), /Open is not possible now\. Sale 3 goes over the credit limit of Customer B\..*together CAD 160\.00\. The limit is CAD 100\.00, so CAD 60\.00 is over\./u);
        await o.press('Back to record');
        strict_1.default.match(await o.text(), /Sale 3 is Draft/u);
        const books = await (0, starter_trade_js_1.shownBooks)(o);
        strict_1.default.equal(books.onHand, '15');
        strict_1.default.equal(books.value, 'CAD 37.50');
        strict_1.default.equal(books.average, 'CAD 2.5');
        strict_1.default.deepEqual(books.accounts, [
            ['1000', '0.00', '50.00'],
            ['1050', '60.00', '0.00'],
            ['1100', '0.00', '10.00'],
            ['1200', '37.50', '0.00'],
            ['4000', '0.00', '50.00'],
            ['5000', '12.50', '0.00'],
        ]);
        strict_1.default.deepEqual(books.whole, [
            ['CAD', '110.00', '110.00', '0.00', 'Balanced'],
        ]);
        // Today counts the company's own records.
        await o.home();
        strict_1.default.match(await o.text(), /Open: Sales orders 2 Open: Purchase orders 1 Unpaid: Customer invoices 0/u);
        const { rows } = await pool.query('SELECT pg_database_size(current_database())::text AS size');
        t.diagnostic('database bytes at the end: ' + rows[0].size);
        o.assertClean('on the company the starter made');
    }, compiled);
});
