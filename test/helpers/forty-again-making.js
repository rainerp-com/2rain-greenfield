"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.openMakingShop = openMakingShop;
exports.whatFiveNeed = whatFiveNeed;
exports.inTwoParts = inTwoParts;
exports.freightAndMaterial = freightAndMaterial;
exports.framesIntoStock = framesIntoStock;
exports.shippedInTwo = shippedInTwo;
/**
 * FORTY-AGAIN-1: tasks 12, 16, 33 and 34 of the forty, by clicking in the real
 * sign-in, in the fabrication shop of `tasks-making-shop.ts`, by Omar with his
 * own role. The freight of task 22 is put on the goods as well, so that a frame
 * costs what the text says: 96.90. Invented names only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const forty_again_design_js_1 = require("./forty-again-design.js");
const forty_again_ten_js_1 = require("./forty-again-ten.js");
const owner_clicks_journey_js_1 = require("./owner-clicks-journey.js");
const owner_clicks_js_1 = require("./owner-clicks.js");
const stock_tracking_owner_js_1 = require("./stock-tracking-owner.js");
const three_in_one_js_1 = require("./three-in-one.js");
/** The books, the goods, the accounts of stock, and Omar. */
async function openMakingShop(shop) {
    const { o, f } = shop;
    const company = await (0, three_in_one_js_1.setUpCompany)(shop, []);
    for (const [action, cost] of [
        ['Send goods back (Returned to supplier)'],
        ['Take from stock (Work orders parts slip)', '5000'],
        ['Put back in stock (Work orders parts return)', '5000'],
        ['Take from stock (Sales orders order lines slip)', '5000'],
        ['Put back in stock (Sales orders order lines return)', '5000'],
        ['Put into stock (Finished goods)'],
        ['Take out of stock again (Finish undone)'],
    ])
        await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up stock accounting', ...(0, owner_clicks_journey_js_1.stockAccounting)(action, cost));
    // The owner's switch for numbered goods, as its page writes it.
    const { rows } = await f.pool.query("SELECT principal_id::text AS id FROM platform.staff_accounts WHERE display_name='Pilot owner'");
    await (0, stock_tracking_owner_js_1.switchStockTracking)(f.pool, f.realm, rows[0].id, company);
    await (0, three_in_one_js_1.newItem)(o, { sku: 'BAR', name: 'Steel bar' });
    await (0, three_in_one_js_1.newItem)(o, { sku: 'KIT', name: 'Hinge kit' });
    await (0, three_in_one_js_1.newItem)(o, { sku: 'FRAME', name: 'Frame' });
    await o.fill('Tracking', 'By unit');
    await o.press('Save');
    await (0, three_in_one_js_1.newParty)(o, 'S-01', 'Ridge Steel');
    await (0, three_in_one_js_1.newParty)(o, 'S-02', 'Zinc Works');
    await (0, three_in_one_js_1.newParty)(o, 'S-03', 'Fast Carriers');
    await (0, three_in_one_js_1.newParty)(o, 'C-01', 'Delmar Gates');
    let page;
    const omar = await (0, three_in_one_js_1.invitePerson)(shop, {
        name: 'Omar Pike',
        role: forty_again_design_js_1.SHOP_FLOOR.name,
        company,
        onPage: (one) => {
            page = one;
        },
    });
    await omar.home();
    strict_1.default.ok(page);
    return { omar, page };
}
const stillComing = async ({ o }, item) => {
    await o.sidebar('Stock by item');
    const { columns, rows } = await o.table();
    return rows.find((row) => row.includes(item))[columns.indexOf('On order')];
};
const lines = async (omar, all, labels) => {
    for (const [index, [name, quantity, price, amount]] of all.entries()) {
        const at = `Line ${String(index + 1)} `;
        const search = name.split(' ')[0].slice(0, 4);
        if (index)
            await omar.press('Add line');
        await omar.fill(at + 'description', name);
        await omar.fill(at + labels.quantity, quantity);
        await omar.fill(at + labels.price, price);
        if (amount)
            await omar.fill(at + 'amount', amount);
        await omar.choose(at + 'product', search, name);
        if (labels.quantity !== 'ordered' || labels.price === 'unit price')
            if (amount === undefined || !SALE_LINE.has(name))
                await omar.fill(at + 'unit', 'EA');
        if (!labels.received)
            continue;
        await omar.choose(at + 'stock location', 'North', 'North depot');
        await omar.choose(at + 'origin', search, (0, owner_clicks_js_1.lineOf)(name));
    }
};
const SALE_LINE = new Set(['Frame']);
/** 12. A parts list, and what five frames need; four; none; and five again. */
async function whatFiveNeed(shop, { omar }) {
    await omar.sidebar('Parts');
    await omar.press('New');
    await omar.fill('Name', 'Frame');
    await omar.fill('Makes', '1');
    await omar.choose('Makes item', 'Fra', 'Frame');
    for (const [index, [name, quantity]] of [
        ['Steel bar', '4'],
        ['Hinge kit', '1'],
    ].entries()) {
        const at = `Line ${String(index + 1)} `;
        if (index)
            await omar.press('Add line');
        await omar.fill(at + 'description', name);
        await omar.fill(at + 'qty', quantity);
        await omar.choose(at + 'item', name.split(' ')[0], name);
    }
    await omar.press('Save draft');
    /** An open work order with the parts of the list for so many frames. */
    const workOrder = async (name, howMany) => {
        await omar.sidebar('Work orders');
        await omar.press('New');
        await omar.fill('Name', name);
        await omar.fill('How many', howMany);
        await omar.choose('Location', 'North', 'North depot');
        await omar.choose('Makes', 'Fra', 'Frame');
        await omar.choose('List', 'Fra', 'Frame');
        await omar.removeOnlyLine();
        await omar.press('Save draft');
        const address = omar.address();
        // BUTTON-ACTS-2: a button of the work order; its one link is filled in.
        await omar.press('Fill lines');
        await omar.press('Review');
        const review = await omar.text();
        for (const part of ['Frame', 'Steel bar', 'Hinge kit'])
            strict_1.default.ok(review.includes(part), `the fill does not say ${part}`);
        await omar.press('Fill lines');
        strict_1.default.match(await omar.text(), /2 lines were added\./u);
        await omar.visit(address);
        await (0, three_in_one_js_1.move)(omar, 'Open');
        await omar.visit(address);
        return address;
    };
    const missing = async () => [
        ...(await omar.text()).matchAll(/(Steel bar|Hinge kit): (\d+) EA still to order\./gu),
    ].map(([, name, count]) => `${name} ${count}`);
    const trial = await workOrder('Four frames', '4');
    strict_1.default.deepEqual(await missing(), ['Steel bar 16', 'Hinge kit 4']);
    await (0, three_in_one_js_1.move)(omar, 'Cancel');
    await omar.visit(trial);
    strict_1.default.deepEqual(await missing(), [], 'a cancelled work order asks for goods');
    const work = await workOrder('Five frames', '5');
    strict_1.default.deepEqual(await missing(), ['Steel bar 20', 'Hinge kit 5']);
    strict_1.default.deepEqual(await (0, forty_again_ten_js_1.balances)(shop), {});
    return work;
}
/** 16. 24 bars and 6 kits, received in two parts; the second back, and again. */
async function inTwoParts(shop, { omar }) {
    await (0, three_in_one_js_1.ownList)(omar, 'Purchase orders');
    await omar.press('New');
    await omar.fill('Name', 'Bars and kits');
    await omar.fill('Currency', 'CAD');
    await omar.choose('Location', 'North', 'North depot');
    await omar.choose('Supplier', 'Ridge', 'Ridge Steel');
    await lines(omar, [
        ['Steel bar', '24', '14', '336'],
        ['Hinge kit', '6', '22', '132'],
    ], { quantity: 'ordered', price: 'unit price' });
    await omar.press('Save draft');
    await (0, three_in_one_js_1.move)(omar, 'Open');
    const receive = async (name, at, all) => {
        await (0, three_in_one_js_1.ownList)(omar, 'Goods receipts');
        await omar.press('New');
        await omar.fill('Name', name);
        await omar.fill('Currency', 'CAD');
        await omar.fill('Received at', (0, three_in_one_js_1.wall)(at));
        await omar.choose('Location', 'North', 'North depot');
        await omar.choose('Purchase order', 'Bars', 'Bars and kits');
        await lines(omar, all, {
            quantity: 'received',
            price: 'unit cost',
            received: true,
        });
        await omar.press('Save draft');
        const address = omar.address();
        await (0, three_in_one_js_1.move)(omar, 'Mark ready');
        await (0, three_in_one_js_1.move)(omar, 'Receive stock');
        return address;
    };
    const stands = async (bars, coming, worth) => {
        strict_1.default.deepEqual([
            await (0, forty_again_ten_js_1.shelf)(shop, 'Steel bar'),
            await (0, forty_again_ten_js_1.shelf)(shop, 'Hinge kit'),
            await stillComing(shop, 'Steel bar'),
            await (0, forty_again_ten_js_1.balances)(shop),
        ], [bars, '6 / 132.00', coming, { '1200': worth, '2400': `-${worth}` }]);
    };
    await receive('First arrival', -5, [
        ['Steel bar', '16', '14'],
        ['Hinge kit', '6', '22'],
    ]);
    await stands('16 / 224.00', '8', '356.00');
    const second = await receive('Second arrival', -1, [
        ['Steel bar', '8', '14'],
    ]);
    await stands('24 / 336.00', '0', '468.00');
    // Undo: the second arrival goes back to the supplier.
    await omar.visit(second);
    await (0, three_in_one_js_1.task)(omar, 'Send goods back');
    await omar.sidebar('Returned to supplier');
    await omar.openRow('Draft');
    await (0, three_in_one_js_1.move)(omar, 'Mark ready');
    await (0, three_in_one_js_1.move)(omar, 'Send goods back');
    await stands('16 / 224.00', '8', '356.00');
    // The form takes minutes and stock moves in the order of its moments: the
    // arrival is written in the minute after the goods went back.
    await (0, forty_again_ten_js_1.nextMinute)();
    await receive('Second arrival again', 0, [['Steel bar', '8', '14']]);
    await stands('24 / 336.00', '0', '468.00');
    // SMALL-CURES-1: a list that is refused to him does not stand in his menu.
    strict_1.default.ok(!(await omar.hasSidebarEntry('Stock by item')));
    await omar.home();
}
const otherBill = async (omar, supplier, what, amount, workOrder) => {
    await omar.sidebar('Other bills');
    await omar.press('New');
    await omar.fill('Name', what);
    await omar.fill('Currency', 'CAD');
    await omar.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
    await omar.choose('Supplier', supplier.split(' ')[0], supplier);
    await omar.fill('Line 1 item', what);
    await omar.fill('Line 1 amount', amount);
    if (workOrder)
        await omar.choose('Line 1 work order', workOrder.split(' ')[0], workOrder);
    await omar.press('Save draft');
    await (0, three_in_one_js_1.issue)(omar);
};
/** 22 and 25, what 33 needs of them: 23.40 of freight on the goods by value,
 * and 20 bars and 5 kits taken: 409.50. */
async function freightAndMaterial(shop, { omar, page }, work) {
    await otherBill(omar, 'Fast Carriers', 'Carriage', '23.4');
    await omar.press('Add cost to stock');
    await omar.fill('Charge on this bill', '6000 Operating expenses · CAD 23.40 left of CAD 23.40');
    await omar.fill('Amount to add (for example 12.50)', '23.40');
    // The goods that are still here; what went back is offered as well.
    for (const arrival of ['First arrival', 'Second arrival again'])
        for (const box of await page
            .locator('main label')
            .filter({ hasText: `Goods receipts ${arrival} ·` })
            .locator('input[type=checkbox]')
            .all())
            await box.check();
    await omar.fill('Spread it', 'By value: a dearer line takes more');
    await omar.press('Review Add cost to stock');
    await omar.press('Confirm Add cost to stock');
    strict_1.default.deepEqual([await (0, forty_again_ten_js_1.shelf)(shop, 'Steel bar'), await (0, forty_again_ten_js_1.shelf)(shop, 'Hinge kit')], ['24 / 352.80', '6 / 138.60']);
    await omar.visit(work);
    await (0, three_in_one_js_1.task)(omar, 'Take parts from stock');
    await omar.press('Open parts slip');
    await (0, three_in_one_js_1.move)(omar, 'Take from stock');
    strict_1.default.deepEqual([await (0, forty_again_ten_js_1.shelf)(shop, 'Steel bar'), await (0, forty_again_ten_js_1.shelf)(shop, 'Hinge kit')], ['4 / 58.80', '1 / 23.10']);
}
/** 33. 75.00 of galvanising, and five numbered frames with one press. */
async function framesIntoStock(shop, { omar, page }, work) {
    await otherBill(omar, 'Zinc Works', 'Galvanising', '75', 'Five frames');
    const before = await (0, forty_again_ten_js_1.balances)(shop);
    const finish = async () => {
        await omar.visit(work);
        await (0, three_in_one_js_1.task)(omar, 'Finish');
        await omar.sidebar('Finished goods');
        await omar.openRow('Draft');
        await omar.press('Edit');
        const box = page.locator('[data-several-numbers]').first();
        if ((await box.getAttribute('open')) === null)
            await box.locator('summary').click();
        await omar.fill('Line 1 numbers, first number', 'F-001');
        await omar.fill('Line 1 numbers, how many', '5');
        await omar.press('List the numbers');
        strict_1.default.match(await omar.text(), /5 numbers: F-001, F-002, F-003, F-004, F-005\./u);
        await omar.press('Save draft');
        await (0, three_in_one_js_1.move)(omar, 'Mark ready');
        await omar.press('Put into stock');
        strict_1.default.match(await omar.text(), /at CAD 484\.50\. That is CAD 96\.90 each\./u);
        await omar.press('Confirm Put into stock');
        strict_1.default.match(await omar.text(), /Put into stock complete\./u);
        strict_1.default.equal(await (0, forty_again_ten_js_1.shelf)(shop, 'Frame'), '5 / 484.50');
    };
    await finish();
    const finished = await (0, forty_again_ten_js_1.balances)(shop);
    // Undo: all five out of stock again, in a later minute.
    await (0, forty_again_ten_js_1.nextMinute)();
    await omar.sidebar('Finish undone');
    await omar.press('New');
    await omar.fill('Name', 'Taken out again');
    await omar.fill('Taken out at', (0, three_in_one_js_1.wall)(0));
    await omar.choose('Finish', 'Five', 'Five frames');
    for (let n = 0; n < 5; n++) {
        const at = `Line ${String(n + 1)} `;
        if (n)
            await omar.press('Add line');
        await omar.fill(at + 'quantity', '1');
        await omar.fill(at + 'unit', 'EA');
        // SMALL-CURES-1: the five are told apart by their lines.
        await page
            .getByRole('combobox', { name: at + 'finished line', exact: true })
            .click();
        const offered = page.getByRole('option');
        await offered.nth(4).waitFor();
        strict_1.default.deepEqual((await offered.allInnerTexts()).sort(), [1, 2, 3, 4, 5].map((one) => `Line ${String(one)} · Frame`));
        await page
            .getByRole('option', { name: at + '· Frame', exact: true })
            .click();
        await omar.text();
    }
    await omar.press('Save draft');
    await (0, three_in_one_js_1.move)(omar, 'Mark ready');
    await (0, three_in_one_js_1.move)(omar, 'Take out of stock again');
    strict_1.default.equal(await (0, forty_again_ten_js_1.shelf)(shop, 'Frame'), '0 / 0.00');
    strict_1.default.deepEqual(await (0, forty_again_ten_js_1.balances)(shop), before);
    await finish();
    strict_1.default.deepEqual(await (0, forty_again_ten_js_1.balances)(shop), finished);
}
/** 34. Three frames out, one owed; then none; 1,240.00; one back: 310.00. */
async function shippedInTwo(shop, { omar, page }) {
    await (0, three_in_one_js_1.ownList)(omar, 'Sales orders');
    await omar.press('New');
    await omar.fill('Name', 'Frames of Delmar');
    await omar.fill('Currency', 'CAD');
    await omar.choose('Location', 'North', 'North depot');
    await omar.choose('Customer', 'Delmar', 'Delmar Gates');
    await lines(omar, [['Frame', '4', '310', '1240']], {
        quantity: 'ordered',
        price: 'unit price',
    });
    await omar.press('Save draft');
    await (0, three_in_one_js_1.move)(omar, 'Open');
    const sale = omar.address();
    const before = await (0, forty_again_ten_js_1.balances)(shop);
    /** What Omar himself is told is still owed. */
    const owed = async () => {
        await omar.visit(sale);
        return /Line 1 · Frame EA \d+ \d+ \d+ (\d+) /u.exec(await omar.text())?.[1];
    };
    let slips = 0;
    /** The slip of these frames, prepared and taken. */
    const ship = async (numbers, left) => {
        await omar.visit(sale);
        await omar.press('Take order lines from stock');
        for (const number of numbers)
            await omar.fill(`Line 1 · Frame · serial ${number} · enter 1 to take it · ${left} EA left to take`, '1');
        await omar.press('Review Take order lines from stock');
        await omar.press('Confirm Take order lines from stock');
        await omar.press('Back to order');
        slips++;
        await page
            .locator('main tr')
            .filter({ hasText: `Frames of Delmar/${String(slips)}` })
            .getByRole('link', { name: 'Open order lines slip' })
            .click();
        await omar.text();
        const slip = omar.address();
        await (0, three_in_one_js_1.move)(omar, 'Take from stock');
        return slip;
    };
    const changed = async () => {
        const now = await (0, forty_again_ten_js_1.balances)(shop);
        return Object.fromEntries(['1100', '1200', '4000', '5000'].map((code) => [
            code,
            (Number(now[code] ?? 0) - Number(before[code] ?? 0)).toFixed(2),
        ]));
    };
    strict_1.default.equal(await owed(), '4');
    await ship(['F-001', 'F-002', 'F-003'], '4');
    strict_1.default.equal(await owed(), '1');
    strict_1.default.equal(await (0, forty_again_ten_js_1.shelf)(shop, 'Frame'), '2 / 193.80');
    const last = await ship(['F-004'], '1');
    strict_1.default.equal(await owed(), '0');
    await (0, three_in_one_js_1.task)(omar, 'Bill lines');
    await (0, three_in_one_js_1.ownList)(omar, 'Customer invoices');
    await omar.openRow('Delmar Gates', 'Draft');
    await omar.press('Edit');
    await omar.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
    await omar.press('Save draft');
    await (0, three_in_one_js_1.issue)(omar);
    const all = {
        '1100': '1240.00',
        '1200': '-387.60',
        '4000': '-1240.00',
        '5000': '387.60',
    };
    strict_1.default.deepEqual(await changed(), all);
    strict_1.default.equal(await (0, forty_again_ten_js_1.shelf)(shop, 'Frame'), '1 / 96.90');
    // One comes back: 96.90 in stock again, and a credit of 310.00.
    await omar.visit(last);
    await omar.press('Put back');
    await omar.fill('Send them again?', 'Yes, they are still owed');
    await omar.press('Review Put back');
    await omar.press('Confirm Put back');
    await omar.press('Back to order');
    await omar.press('Open return');
    await (0, three_in_one_js_1.move)(omar, 'Put back in stock');
    await omar.visit(sale);
    await (0, three_in_one_js_1.task)(omar, 'Draft a credit for what came back');
    await (0, three_in_one_js_1.ownList)(omar, 'Credit notes');
    await omar.openRow('Draft');
    await omar.press('Edit');
    await omar.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
    await omar.press('Save draft');
    const credit = omar.address();
    await (0, three_in_one_js_1.issue)(omar);
    strict_1.default.deepEqual(await changed(), {
        '1100': '930.00',
        '1200': '-290.70',
        '4000': '-930.00',
        '5000': '290.70',
    });
    strict_1.default.equal(await (0, forty_again_ten_js_1.shelf)(shop, 'Frame'), '2 / 193.80');
    // Once more: the credit taken back, and the frame shipped again.
    await omar.visit(credit);
    await (0, three_in_one_js_1.move)(omar, 'Void');
    await ship(['F-004'], '1');
    strict_1.default.deepEqual(await changed(), all);
    strict_1.default.equal(await owed(), '0');
}
