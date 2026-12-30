"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-353 (estimate 330 s)
/**
 * MOVE-IN-1, by clicking, on the signed-in pages: a business that already runs
 * moves over. Customers owe 1,200.00 and 300.00, one supplier is owed 450.00,
 * ten of an item lie on the shelf at 12.50. Opening balances then stand at
 * -1,175.00 and the balance sheet balances. What came over is aged, paid and
 * credited like any other, a wrong one is taken back, and the average cost of
 * the item starts from what was there.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const owner_clicks_count_js_1 = require("../helpers/owner-clicks-count.js");
const move_in_design_js_1 = require("../helpers/move-in-design.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const staff_parts_js_1 = require("../helpers/staff-parts.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const ITEM = 'Seal kit';
const CREDIT = {
    name: 'Credits given',
    draft: (authored) => (0, index_js_1.draftSettlement)(authored, 'Credits given', {
        target: (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.INVOICE),
        applicationLabel: 'Credit given uses',
        prefix: 'CG',
        creditRole: 'northstar.ledger:role.revenue',
    }),
};
(0, node_test_1.default)('a running business moves over: open bills and opening stock, by clicking', { timeout: 1_500_000 }, async (t) => {
    await (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
        const { f, o, page, mark } = shop;
        await (0, three_in_one_js_1.setUpCompany)(shop, ['sale']);
        await (0, three_in_one_js_1.newItem)(o, { sku: 'PART-AX19', name: ITEM });
        await (0, three_in_one_js_1.newParty)(o, 'C-01', 'Customer A');
        await (0, three_in_one_js_1.newParty)(o, 'C-02', 'Customer B');
        await (0, three_in_one_js_1.newParty)(o, 'S-01', 'Supplier A');
        mark('company, item and parties');
        await bringIn(shop, 'Customer invoices', '1500.00', [
            ['Customer A', 'INV-71', '2019-11-20', '2019-12-20', '1,200.00'],
            ['Customer B', 'INV-82', '2019-12-10', '2020-01-31', '300.00'],
        ]);
        strict_1.default.match(await o.text(), /On 2019-12-31, CAD 1,500\.00 is owed by customers in all, and the receivable account holds the same\./u);
        if (process.env.MOVE_IN_SHOTS)
            await page.screenshot({
                path: `${process.env.MOVE_IN_SHOTS}/bills.png`,
                fullPage: true,
            });
        await bringIn(shop, 'Supplier bills', '450.00', [
            ['Supplier A', '1001', '2019-12-01', '2020-01-15', '450.00'],
        ]);
        mark('bills');
        await (0, staff_parts_js_1.setStaffPart)(f, 'open-kinds', 'openingStock');
        await countOpening(shop, '10');
        await (0, owner_clicks_count_js_1.openCount)(o);
        await o.inDialog('Post');
        strict_1.default.match(await o.inDialog('Review Post'), /Seal kit, needs what one costs/u);
        await o.inDialog('Edit inputs');
        await o.fill('Line 1 · Seal kit · +10 EA · what one costs in CAD', '12.50');
        const read = await o.inDialog('Review Post', 'Confirm Post');
        strict_1.default.match(read, /CAD 125\.00 comes into Inventory against 3900 Opening balance equity\. Booked on 2019-12-31, the day before your books start\./u);
        if (process.env.MOVE_IN_SHOTS)
            await page.screenshot({
                path: `${process.env.MOVE_IN_SHOTS}/stock.png`,
                fullPage: true,
            });
        strict_1.default.match(await o.inDialog('Confirm Post'), /Post: done/u);
        strict_1.default.deepEqual(await (0, three_in_one_js_1.stockOf)(o, ITEM), {
            onHand: '10',
            owed: '0',
            value: 'CAD 125.00',
        });
        mark('opening stock');
        // The brief's own figure: -1,500.00 + 450.00 - 125.00.
        const books = async () => Object.fromEntries((await (0, three_in_one_js_1.trialBalance)(o)).map(([code, , debit, credit]) => [
            code,
            Number(debit || 0) - Number(credit || 0),
        ]));
        const start = await books();
        strict_1.default.deepEqual([start['1100'], start['1200'], start['2000'], start['3900']], [1500, 125, -450, -1175]);
        await o.sidebar('Companies');
        await o.open('DEFAULT');
        await o.open('Balance sheet');
        const sheet = await o.text();
        strict_1.default.match(sheet, /Opening balance equity/u);
        strict_1.default.match(sheet, /1,?175\.00/u);
        t.diagnostic('balance sheet: ' + sheet.slice(0, 1500));
        // Paid in part, credited in part, like any other.
        await (0, three_in_one_js_1.money)(o, 'Customer payments', {
            name: 'Payment 1',
            customer: 'Customer A',
            amount: '500.00',
        });
        await (0, three_in_one_js_1.issue)(o);
        await (0, three_in_one_js_1.applyTo)(o, 'INV-71 · CAD 1200.00', '500.00');
        await (0, three_in_one_js_1.ownList)(o, 'Credits given');
        await o.press('New');
        await o.fill('Name', 'Credit 1');
        await o.fill('Currency', 'CAD');
        await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
        await o.choose('Customer', 'Customer', 'Customer A');
        await o.fill('Line 1 item', 'Allowance on the old invoice');
        await o.fill('Line 1 amount', '100');
        await o.press('Save draft');
        await (0, three_in_one_js_1.issue)(o);
        await (0, three_in_one_js_1.applyTo)(o, 'INV-71 · CAD 700.00', '100.00');
        await o.visit(`${f.realm.erpOrigin}/?openAccounts=receivable`);
        const owed = await o.text();
        t.diagnostic('who owes us: ' + owed.slice(0, 1200));
        strict_1.default.match(owed, /Customer A (?:0\.00 ){4}600\.00 .*Total CAD .*900\.00/u);
        mark('paid and credited');
        // Something is paid on it: it is not taken back. The other one is.
        await (0, three_in_one_js_1.ownList)(o, 'Customer invoices');
        await o.openRow('Customer B', 'Open');
        await o.pressVoid('Entered by mistake');
        await o.press('Confirm Void');
        strict_1.default.match(await o.text(), /Void complete\./u);
        await bringIn(shop, 'Customer invoices', '', [
            ['Customer B', 'INV-82', '2019-12-10', '2020-01-31', '310.00'],
        ]);
        strict_1.default.equal((await books())['3900'], -1185);
        mark('taken back and entered again');
        // Undone while nothing followed, entered again, and then in use.
        await (0, owner_clicks_count_js_1.openCount)(o);
        await o.inDialog('Reverse');
        await o.fill('Reason', 'Counted twice');
        await o.inDialog('Review Reverse', 'Confirm Reverse');
        strict_1.default.match(await o.inDialog('Confirm Reverse'), /Reverse: done/u);
        strict_1.default.equal((await books())['3900'], -1060);
        await countOpening(shop, '10');
        await (0, owner_clicks_count_js_1.openCount)(o, 'CNT-000003');
        await o.inDialog('Post');
        await o.fill('Line 1 · Seal kit · +10 EA · what one costs in CAD', '12.50');
        await o.inDialog('Review Post', 'Confirm Post');
        strict_1.default.match(await o.inDialog('Confirm Post'), /Post: done/u);
        await (0, three_in_one_js_1.buy)(o, {
            name: 'Lot 1',
            item: ITEM,
            quantity: '10',
            cost: '13.5',
        });
        // 125.00 and 135.00 on twenty.
        strict_1.default.equal((await (0, three_in_one_js_1.stockOf)(o, ITEM)).value, 'CAD 260.00');
        await (0, owner_clicks_count_js_1.openCount)(o, 'CNT-000003');
        await o.inDialog('Reverse');
        await o.fill('Reason', 'Too late');
        await o.inDialog('Review Reverse', 'Confirm Reverse');
        strict_1.default.match(await o.inDialog('Confirm Reverse'), /Seal kit moved after this opening stock was brought in, so it cannot be taken back/u);
        await o.press('Back to order');
        strict_1.default.equal((await (0, three_in_one_js_1.stockOf)(o, ITEM)).value, 'CAD 260.00');
        mark('undone, entered again, in use');
    }, { steps: [...move_in_design_js_1.MOVE_IN_STEPS, CREDIT] });
});
/** Paste, read and confirm the open bills of one list. */
async function bringIn({ o }, list, total, rows) {
    await (0, three_in_one_js_1.ownList)(o, list);
    await o.open('Open bills at the start day');
    strict_1.default.equal(await o.heading(), 'Open bills at the start day');
    strict_1.default.match(await o.text(), /tax inside an open one is not worked out here/iu);
    // The page is the block “Records from a file” (IMPORT-BOOKS-1).
    const form = o.form('Check the rows');
    await o.fill('Currency of Amount left', 'CAD', form);
    if (total)
        await o.fill('Total of Amount left in your list', total, form);
    await o.fill('Rows copied from a spreadsheet', rows.map((row) => row.join('\t')).join('\n'), form);
    await o.press('Check the rows');
    const many = `${String(rows.length)} ${rows.length === 1 ? 'record' : 'records'}`;
    await o.press(`Bring in: ${String(rows.length)} ${rows.length === 1 ? 'row' : 'rows'} to Default legal entity`);
    strict_1.default.match(await o.text(), new RegExp(`Added ${many}`, 'u'));
}
/** An opening count of the item, entered and reviewed. */
async function countOpening({ o }, quantity) {
    await o.sidebar('Stock counts');
    await o.press('New');
    await o.choose('Location', 'North', 'North depot', 'North depot NORTH');
    await o.fill('Narrative', 'What was there when the books started');
    await o.fill('Count type', 'Opening inventory');
    await o.choose('Line 1 product', 'Seal', ITEM, 'Seal kit PART-AX19 · EA');
    await o.fill('Line 1 physical count', quantity);
    await o.press('Save draft');
    strict_1.default.match(await (0, owner_clicks_count_js_1.countTask)(o, 'Start counting'), /Start counting: done/u);
    strict_1.default.match(await (0, owner_clicks_count_js_1.countTask)(o, 'Review'), /Review: done/u);
}
