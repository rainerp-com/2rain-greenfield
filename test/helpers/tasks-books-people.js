"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.fourPeople = fourPeople;
/**
 * TASKS-BOOKS, task 3: four people of the company of `tasks-books-company.ts`,
 * invited one after the other, each at a computer of their own with a passkey
 * and a role, all four signed in at once.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const tasks_books_company_js_1 = require("./tasks-books-company.js");
const owner_clicks_repair_js_1 = require("./owner-clicks-repair.js");
const owner_clicks_count_js_1 = require("./owner-clicks-count.js");
const owner_clicks_journey_js_1 = require("./owner-clicks-journey.js");
const three_in_one_js_1 = require("./three-in-one.js");
const DENIED = /Access denied|Company access required/u;
/** A step that shows this person nothing: a refusal page, or a page that says
 * that access is denied. */
async function denied(who, step) {
    await who
        .refused(async () => {
        await step();
    })
        .catch((error) => {
        if (!/the step was not refused/u.test(error.message))
            throw error;
    });
    strict_1.default.match(await who.text(), DENIED, 'a person reached what no role of theirs gives them');
}
async function fourPeople(shop) {
    const { o, page, f } = shop;
    const company = await (0, three_in_one_js_1.setUpCompany)(shop, []);
    await (0, three_in_one_js_1.newItem)(o, { sku: 'PUMP', name: 'Fuel pump' });
    await (0, three_in_one_js_1.newParty)(o, 'S-01', 'Supplier A');
    await (0, three_in_one_js_1.newParty)(o, 'C-01', 'Casey Lund');
    await (0, three_in_one_js_1.newParty)(o, 'W-01', 'Ilse Crane');
    await o.sidebar('Customers and suppliers');
    await o.open('Ilse Crane');
    const contact = o.record();
    await o.taskWindow('Add role', { Role: 'Worker' });
    await o.sidebar('Jobs');
    await o.press('New');
    await o.fill('Name', 'J-1');
    await o.fill('Currency', 'CAD');
    await o.choose('Location', 'North', 'North depot');
    await o.choose('Customer', 'Casey', 'Casey Lund');
    await o.fill('Line 1 description', 'New fuel pump');
    await o.fill('Line 1 quantity', '1');
    await o.fill('Line 1 charge', '88');
    await o.choose('Line 1 product', 'Fuel', 'Fuel pump');
    await o.press('Save draft');
    const job = o.address();
    await (0, three_in_one_js_1.move)(o, 'Open');
    await (0, three_in_one_js_1.ownList)(o, 'Customer invoices');
    const invoices = o.address();
    await o.press('New');
    await o.fill('Name', 'Invoice of J-1');
    await o.fill('Currency', 'CAD');
    await o.choose('Customer', 'Casey', 'Casey Lund');
    await o.fill('Line 1 item', 'Work and parts');
    await o.fill('Line 1 amount', '373');
    await o.press('Save draft');
    const invoice = o.address();
    shop.mark('a job and an invoice');
    const people = [
        { name: 'Ilse Crane', role: tasks_books_company_js_1.ILSE.name, computer: '127.0.0.3', contact },
        { name: 'Theo Marsh', role: tasks_books_company_js_1.THEO.name, computer: '127.0.0.4' },
        { name: 'Omar Pike', role: tasks_books_company_js_1.OMAR.name, computer: '127.0.0.5' },
        { name: 'Priya Holt', role: tasks_books_company_js_1.PRIYA.name, computer: '127.0.0.6' },
    ];
    const signedIn = [];
    for (const one of people) {
        const person = await (0, three_in_one_js_1.invitePerson)(shop, { ...one, company });
        await person.home();
        signedIn.push(person);
        shop.mark(one.name);
    }
    const [ilse, theo, omar, priya] = signedIn;
    // All four at once, each with the lists of their own role.
    // The office writes bills; the desk writes invoices and reads no bill.
    await theo.visit(invoice);
    strict_1.default.match(await theo.text(), /Invoice of J-1/u);
    strict_1.default.ok(!(await theo.hasSidebarEntry('Office bill')));
    await omar.sidebar('Stock counts');
    strict_1.default.match(await omar.text(), /New/u);
    await priya.sidebar('Office bill');
    strict_1.default.match(await priya.text(), /New/u);
    shop.mark('three with their own lists');
    // Ilse: her job, with the names of the item and the customer; no invoice.
    await ilse.visit(job);
    const read = await ilse.text();
    strict_1.default.match(read, /Customer Casey Lund/u);
    strict_1.default.match(read, /New fuel pump 1 88\.00 CAD Fuel pump/u);
    strict_1.default.ok(await ilse.offers('Clock in as Ilse Crane'));
    strict_1.default.ok(await ilse.offers('Take work lines from stock'));
    // The list she may not open is not in her menu; by its address she reads that
    // it is not hers, and whom to ask (CLOSED-WORDS-1).
    strict_1.default.ok(!(await ilse.hasSidebarEntry('Customer invoices')));
    for (const address of [invoice, invoices]) {
        await ilse.refused(() => ilse.visit(address));
        strict_1.default.match(await ilse.text(), /You may not open Customer invoices(?: detail)?\. Ask who gives out roles here\./u);
        strict_1.default.doesNotMatch(await ilse.text(), /373/u);
    }
    shop.mark('what Ilse may read');
    // TODAY MISSING: a role is held in one company, and customers belong to all
    // of them: the office reads their names and can add none.
    await priya.home();
    await priya.sidebar('Customers and suppliers');
    strict_1.default.match(await priya.text(), /Casey Lund/u);
    strict_1.default.ok(!(await priya.offers('New')));
    // She orders goods and writes that they arrived (ROLE-LINE-1).
    await (0, three_in_one_js_1.buyTogether)(priya, 'Lot 1', [
        { item: 'Fuel pump', quantity: '2', cost: '52' },
    ]);
    // Omar starts a count of the store.
    await (0, owner_clicks_count_js_1.startBlindCount)(omar);
    shop.mark('what the office and the shop floor write');
    // The month cannot be closed on its last day, and an invoice in a closed
    // month is refused: both say why.
    const companyPage = async () => {
        await o.home();
        await o.sidebar('Companies');
        await o.open('DEFAULT');
    };
    const through = 'Close books through (YYYY-MM-DD)';
    await companyPage();
    await o.press('Close books through');
    await o.fill(through, (0, owner_clicks_journey_js_1.companyToday)());
    await o.press('Review Close books through');
    await o.press('Confirm Close books through');
    strict_1.default.match(await o.text(), /A month can be closed from the day after its last day\./u);
    await companyPage();
    const closed = { [through]: '2025-12-31' };
    await (0, owner_clicks_journey_js_1.companyTask)(o, 'Close books through', closed, closed);
    await o.visit(invoice);
    await o.press('Edit');
    await o.fill('Document date', '2025-12-15');
    await o.press('Save draft');
    const late = await o.pressRefused('Issue');
    strict_1.default.match(late, /The books are closed through 31 December 2025\. Use a later date, or ask who may reopen them\./u);
    await o.home();
    shop.mark('a closed month');
    // Undo: the role taken away; her next page is refused. Then given again.
    await ilse.visit(job);
    const { rows } = await f.pool.query("SELECT principal_id::text AS id FROM platform.staff_accounts WHERE display_name='Ilse Crane'");
    const her = { staffId: rows[0].id, person: 'Ilse Crane', company };
    // The sign-in takes 30 requests in 15 minutes from one address; those minutes
    // pass on the test's clock.
    await f.pool.query("UPDATE platform.staff_attempts SET window_start=window_start-interval '16 minutes'");
    await shop.unwatched(async () => {
        await (0, owner_clicks_repair_js_1.takeRole)(page, f, her);
        await o.home();
    });
    await denied(ilse, () => ilse.visit(job));
    await shop.unwatched(async () => {
        await (0, owner_clicks_repair_js_1.giveRole)(page, f, { ...her, role: tasks_books_company_js_1.ILSE.name });
        await o.home();
    });
    await ilse.visit(job);
    strict_1.default.match(await ilse.text(), /Casey Lund/u);
    shop.mark('taken away and given again');
}
