"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-491 (estimate 270 s)
/**
 * MERGE-RECORDS-1, clicked: one customer was entered twice. While the
 * duplicate has an open order, an unpaid invoice or unused money, the merge is
 * refused and names them; once everything is settled it goes through, the paid
 * invoice keeps the name it was issued to, and no balance moves.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const as_saved_js_1 = require("../helpers/as-saved.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
(0, node_test_1.default)('a customer is merged only when nothing is owed or open under it', async (t) => {
    await (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
        const { o, mark } = shop;
        await (0, three_in_one_js_1.setUpCompany)(shop, []);
        await (0, three_in_one_js_1.newItem)(o, { sku: 'KIT-1', name: 'Seal kit' });
        await (0, three_in_one_js_1.newParty)(o, 'C-01', 'Customer A');
        await (0, three_in_one_js_1.newParty)(o, 'C-02', 'Customer Alpha');
        const order = await (0, three_in_one_js_1.sell)(o, {
            name: 'Order 1',
            item: 'Seal kit',
            quantity: '7',
            price: '5',
        });
        await (0, three_in_one_js_1.task)(o, 'Bill lines');
        const invoice = await (0, three_in_one_js_1.issueDraftInvoice)(o, 'Customer A');
        mark('sold and billed');
        const look = async () => {
            await o.sidebar('Customers and suppliers');
            await o.open('Customer A');
            await o.press('Merge duplicate');
            await o.fill('Search The other record', 'Alpha');
            await o.press('Search');
            await o.fill('The other record', 'Customer Alpha (C-02)');
        };
        const refused = async () => {
            await look();
            return o.pressRefused('Review');
        };
        const unpaid = await refused();
        strict_1.default.match(unpaid, /cannot be merged yet/u);
        strict_1.default.match(unpaid, new RegExp('Customer invoices: .*' + invoice.number, 'u'));
        strict_1.default.match(unpaid, /Sales orders: Order 1/u);
        const payment = await (0, three_in_one_js_1.money)(o, 'Customer payments', {
            name: 'Transfer 1',
            customer: 'Customer A',
            amount: '35',
        });
        strict_1.default.ok(payment);
        await (0, three_in_one_js_1.issue)(o);
        // Money received and not used yet is a balance too.
        const paymentPage = o.address();
        const unused = await refused();
        strict_1.default.match(unused, /Customer payments: /u);
        await o.visit(paymentPage);
        await (0, three_in_one_js_1.applyTo)(o, `${invoice.called} · CAD 35.00`, '35.00');
        await o.visit(order);
        await (0, three_in_one_js_1.move)(o, 'Close');
        mark('paid and closed');
        const before = await (0, three_in_one_js_1.trialBalance)(o);
        await look();
        await o.press('Review');
        const preview = await o.text();
        strict_1.default.match(preview, /What happens/u, preview);
        await o.press('Merge duplicate');
        strict_1.default.match(await o.text(), /was merged into .*Customer Alpha/u);
        await o.open('Customer A (C-01)');
        strict_1.default.match(await o.text(), /Merged into .*Customer Alpha/u);
        strict_1.default.deepEqual(await (0, three_in_one_js_1.trialBalance)(o), before);
        // The paid invoice still names the customer it was issued to.
        await (0, three_in_one_js_1.ownList)(o, 'Customer invoices');
        const listed = (await o.table()).rows.find((row) => row.some((cell) => cell.includes(invoice.number)));
        strict_1.default.ok(listed?.includes('Customer A'), JSON.stringify(listed));
    }, { place: (0, as_saved_js_1.placeButtons)(['party', 'mergeDuplicate']) });
});
