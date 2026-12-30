"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-522 (estimate 259 s)
/**
 * SUPPLIER-CREDIT-1, clicked by the owner alone, after the goods went back:
 * one of the four comes in again, the supplier credits the other three at
 * cost, the credit is used on the bill, and the bill can no longer be voided.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const owner_clicks_part_purchase_js_1 = require("../helpers/owner-clicks-part-purchase.js");
const supplier_credit_clicks_js_1 = require("../helpers/supplier-credit-clicks.js");
(0, node_test_1.default)('goods sent back come in again, the rest is credited and used on the bill, by clicking', async (t) => {
    await (0, supplier_credit_clicks_js_1.withCreditShop)(t, async ({ o, mark }) => {
        await (0, supplier_credit_clicks_js_1.setUpBooks)(o);
        await (0, supplier_credit_clicks_js_1.newItem)(o, 'KIT-1', 'Seal kit');
        await (0, supplier_credit_clicks_js_1.newSupplier)(o, 'S-01', 'Supplier A');
        await o.sidebar('Customers and suppliers');
        await o.open('Supplier A');
        const supplier = new URL(o.address()).searchParams.get('record');
        /** "What we owe" and the supplier's statement, read against the ledger. */
        const owed = async () => {
            const at = new URL(`/?openAccounts=payable&company=${agent_world_js_1.COMPANY}`, o.address()).href;
            await o.visit(at);
            strict_1.default.match(await o.text(), /this total equals the ledger’s payable account, 35\.00\./u);
            await o.visit(`${at}&party=${supplier}`);
            strict_1.default.match(await o.text(), /Supplier bills BILL-000001 50\.00 50\.00 .*Supplier credit SC-000001 15\.00 35\.00 .*Closing balance 50\.00 15\.00 35\.00/u);
        };
        const lot = {
            name: 'Lot one',
            item: 'Seal kit',
            quantity: '10',
            cost: '5',
            amount: '50.00',
        };
        const { receipt } = await (0, supplier_credit_clicks_js_1.buy)(o, lot);
        const billed = await (0, supplier_credit_clicks_js_1.bill)(o, lot, { quantity: '10', amount: '50.00' });
        const back = await (0, supplier_credit_clicks_js_1.sendBack)(o, receipt, 'Return one', '4');
        mark('sent back');
        const again = await (0, supplier_credit_clicks_js_1.takeAgain)(o, back.address, 'Again one', '1');
        strict_1.default.match(again.summary, /Take in again 1 of 4 at the cents they went back at, CAD 5\.00\..*no longer expected for them/u);
        strict_1.default.deepEqual(await (0, supplier_credit_clicks_js_1.stockOf)(o, 'Seal kit'), {
            onHand: '7',
            onOrder: '3',
            value: 'CAD 35.00',
        });
        strict_1.default.deepEqual(await (0, supplier_credit_clicks_js_1.creditsWaiting)(o, back.address), [
            ['Return one', '3 EA', '4 EA', 'CAD 15.00'],
        ]);
        mark('taken in again');
        const credit = await (0, supplier_credit_clicks_js_1.draftCredit)(o, {
            name: 'Credit one',
            goods: 'Return one',
            line: 'Goods of Lot one',
            quantity: '3',
            amount: '15.00',
        });
        await (0, supplier_credit_clicks_js_1.move)(o, 'Issue');
        await owed();
        await o.visit(credit);
        strict_1.default.deepEqual(await (0, owner_clicks_part_purchase_js_1.useOnBill)(o, 'Bill for Lot one · BILL-000001 · CAD 50.00', '15'), [['CAD 15.00', 'CAD 50.00', 'CAD 15']]);
        await o.visit(billed);
        strict_1.default.match(await o.text(), /Applied 15\.00 CAD Balance 35\.00 CAD/u);
        strict_1.default.deepEqual((await (0, supplier_credit_clicks_js_1.trialBalance)(o)).filter((row) => row[2] !== row[3]), [
            ['1200', 'Inventory', '35.00', '0.00'],
            ['2000', 'Accounts payable', '0.00', '35.00'],
        ]);
        await owed();
        mark('credited and used');
    });
});
