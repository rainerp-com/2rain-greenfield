"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.payHours = exports.FILTER = void 0;
exports.openWorkshop = openWorkshop;
exports.sellHours = sellHours;
exports.repairDay = repairDay;
/**
 * PROOF-1, SCENARIOS-REPAIR.md: the clicks of a workshop day on the signed-in
 * pages, over the jobs of `proof-jobs.ts`. Time is clocked by the page's own
 * buttons while the time clock of the database is held by the test, so hours
 * are exact; everything else runs by the real clock.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const owner_clicks_js_1 = require("./owner-clicks.js");
const owner_clicks_journey_js_1 = require("./owner-clicks-journey.js");
const owner_clicks_repair_js_1 = require("./owner-clicks-repair.js");
const from_blank_journey_js_1 = require("./from-blank-journey.js");
const three_in_one_js_1 = require("./three-in-one.js");
const cents = (value) => (value ?? '').replaceAll(',', '').replace(/^CAD\s*/u, '');
/** What the job "Pump" of S1 is sold at, unless a scenario says otherwise. */
const FILTER = (needed, price = '18.00') => ({
    words: 'Filter',
    needed,
    price,
    charge: (Number(needed) * Number(price)).toFixed(2),
    product: 'Oil filter',
});
exports.FILTER = FILTER;
/**
 * The workshop: books, stock accounts, items at cost, one customer, and the
 * signed-in owner as the person whose hours are clocked. No price of an hour
 * yet: the first scenario needs a company without one.
 */
async function openWorkshop(shop, stock) {
    const { o, page, f } = shop;
    await (0, three_in_one_js_1.setUpCompany)(shop, []);
    await o.sidebar('Companies');
    await o.open('DEFAULT');
    for (const source of [
        'Take from stock (Jobs parts slip)',
        'Put back in stock (Jobs parts return)',
    ])
        await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up stock accounting', ...(0, owner_clicks_journey_js_1.stockAccounting)(source, '5000'));
    for (const [n, [name]] of stock.entries())
        await (0, three_in_one_js_1.newItem)(o, { sku: `P-${String(n + 1)}`, name });
    await (0, three_in_one_js_1.newItem)(o, { sku: 'VISIT', name: 'Site visit', policy: 'Non-stocked' });
    await (0, three_in_one_js_1.newParty)(o, 'S-01', 'Supplier A');
    await (0, three_in_one_js_1.newParty)(o, 'C-01', 'Customer A');
    await (0, three_in_one_js_1.newParty)(o, 'W-01', 'Ana Tech');
    await o.sidebar('Customers and suppliers');
    await o.open('Ana Tech');
    const contact = o.record();
    await o.taskWindow('Add role', { Role: 'Worker' });
    const { rows } = await f.pool.query('SELECT principal_id::text AS id FROM platform.staff_accounts');
    strict_1.default.equal(rows.length, 1, 'only the owner is on the staff');
    await shop.unwatched(async () => {
        await page.goto(f.realm.identityOrigin + '/staff');
        await (0, owner_clicks_repair_js_1.linkStaffRecord)(page, rows[0].id, contact);
        await o.home();
    });
    for (const [n, [item, quantity, cost]] of stock.entries())
        await (0, three_in_one_js_1.buy)(o, { name: `Lot ${String(n + 1)}`, item, quantity, cost });
}
/** What an hour of the technician is sold at. */
async function sellHours(o, rate) {
    await o.sidebar('Billing rates');
    await o.press('New');
    await o.fill('Name', 'Ana');
    await o.fill('Rate per hour', rate);
    await o.fill('Person', 'Ana Tech');
    await o.press('Save');
}
/** What an hour of the technician costs, from a day on; on any job. */
const payHours = async (o, job, rate, from = '2026-01-01') => {
    await o.visit(job);
    await (0, three_in_one_js_1.task)(o, 'Add a pay rate', {
        Person: 'Ana Tech',
        'From date (YYYY-MM-DD)': from,
        'Rate per hour': rate,
        'Currency (for example CAD)': 'CAD',
    });
};
exports.payHours = payHours;
function repairDay(shop, worker, as, 
/** The first clocked minute; every later entry follows the one before. */
first = Date.now() - 2 * 86_400_000) {
    const { o, page, f } = shop;
    /** Later goods, received now: after everything that moved this item. */
    const buyNow = async (item, quantity, cost) => {
        await (0, three_in_one_js_1.buy)(o, {
            name: `Lot more ${item}`,
            item,
            quantity,
            cost,
            receivedAt: async () => {
                // The field counts minutes: the next one is after every take so far.
                await page.waitForTimeout(60_500 - (Date.now() % 60_000));
                return (0, three_in_one_js_1.wall)(0);
            },
        });
    };
    const clock = (instant) => f.pool.query(`CREATE OR REPLACE FUNCTION north_star_internal.time_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT ${instant ? `'${instant}'::timestamptz` : 'clock_timestamp()'} $$`);
    let last = first;
    /** Clocked in and out on a job, exactly so many minutes. */
    const clocked = async (job, minutes, daysBack) => {
        const from = daysBack === undefined
            ? last + 60_000
            : Date.parse(`${(0, three_in_one_js_1.daysAgo)(daysBack, '18:00')}:00Z`);
        const until = from + minutes * 60_000;
        if (daysBack === undefined)
            last = until;
        await clock(new Date(from).toISOString());
        await worker.visit(job);
        await (0, three_in_one_js_1.task)(worker, `Clock in as ${as}`);
        await clock(new Date(until).toISOString());
        await worker.visit(job);
        await (0, three_in_one_js_1.task)(worker, `Clock out as ${as}`);
        await clock(null);
    };
    /** On and off the clock by the real time, seconds apart. */
    const clockIn = async (job) => {
        await worker.visit(job);
        await (0, three_in_one_js_1.task)(worker, `Clock in as ${as}`);
    };
    const clockOut = async (job) => {
        await worker.visit(job);
        await (0, three_in_one_js_1.task)(worker, `Clock out as ${as}`);
    };
    const fillLine = async (n, line) => {
        const at = `Line ${String(n)} `;
        await o.fill(at + 'description', line.words);
        await o.fill(at + 'needed', line.needed);
        await o.fill(at + 'price', line.price);
        await o.fill(at + 'charge', line.charge);
        await o.choose(at + 'product', line.product.split(' ')[0], line.product);
    };
    /** A job with its lines, opened; its address. */
    const job = async (name, lines) => {
        await o.sidebar('Jobs');
        await o.press('New');
        await o.fill('Name', name);
        await o.fill('Currency', 'CAD');
        await o.choose('Location', 'North', 'North depot');
        await o.choose('Customer', 'Customer', 'Customer A');
        for (const [k, line] of lines.entries()) {
            if (k)
                await o.press('Add line');
            await fillLine(k + 1, line);
        }
        await o.press('Save draft');
        const address = o.address();
        await (0, three_in_one_js_1.move)(o, 'Open');
        return address;
    };
    /** Everything owed leaves the shelf, on one slip; the slip's address. */
    const take = async (at) => {
        await o.visit(at);
        await (0, three_in_one_js_1.task)(o, 'Take parts from stock');
        await o.visit(at);
        const slips = page
            .locator('tr', { hasText: 'Ready' })
            .filter({ hasText: 'slip' });
        strict_1.default.equal(await slips.count(), 1, 'one slip waits');
        const href = await slips
            .locator('a', { hasText: 'Open parts slip' })
            .getAttribute('href');
        await o.visit(new URL(href, page.url()).href);
        const slip = o.address();
        await o.press('Take from stock');
        await o.press('Confirm Take from stock');
        strict_1.default.match(await o.text(), /Take from stock complete\./u);
        return slip;
    };
    /** Some of a slip's one line put back on the shelf. */
    const putBack = async (slip, item, [out, back], sendAgain) => {
        await o.visit(slip);
        await (0, three_in_one_js_1.task)(o, 'Put back', {
            [`Line 1 · ${item} · ${out} EA still out`]: back,
            'Send them again?': sendAgain,
        });
        const row = page
            .locator('tr', { hasText: 'Ready' })
            .filter({ hasText: 'Open return' });
        strict_1.default.equal(await row.count(), 1, 'one return waits');
        const href = await row
            .locator('a', { hasText: 'Open return' })
            .getAttribute('href');
        await o.visit(new URL(href, page.url()).href);
        const address = o.address();
        await (0, three_in_one_js_1.move)(o, 'Put back in stock');
        return address;
    };
    /** Both bill buttons; what the reviews and results said. */
    const bill = async (at) => {
        const said = [];
        for (const button of ['Bill what was taken', 'Bill time']) {
            await o.visit(at);
            await o.press(button);
            await o.press('Review ' + button);
            said.push(await o.text());
            await o.press('Confirm ' + button);
            said.push(await o.text());
            strict_1.default.match(said.at(-1), new RegExp(`${button}: done|(?:Nothing|No) new (?:time )?to bill|nothing new was drafted`, 'u'));
        }
        return said.join('\n');
    };
    /** The draft invoices of the customer, by the list. */
    const drafts = async () => {
        await (0, three_in_one_js_1.ownList)(o, 'Job invoice');
        return (await o.tables()).flatMap((table) => table.rows.filter((row) => row.includes('Draft'))).length;
    };
    /** One bill button that must refuse; what the page says. */
    const refusedBill = async (at, button) => {
        await o.visit(at);
        await o.press(button);
        await o.press('Review ' + button);
        const said = await o.text();
        if (!/Confirm /u.test(said))
            return said;
        await o.press('Confirm ' + button);
        const answered = await o.text();
        strict_1.default.doesNotMatch(answered, new RegExp(`${button}: done`, 'u'));
        return answered;
    };
    /** Both bill buttons confirmed in two windows at the same moment. */
    const billTogether = async (at) => {
        const other = await page.context().newPage();
        const second = (0, owner_clicks_js_1.ownerClicks)(other, f.realm.erpOrigin, f.realm.identityOrigin);
        await second.watch();
        shop.joins(second);
        for (const button of ['Bill what was taken', 'Bill time']) {
            for (const one of [o, second]) {
                await one.visit(at);
                await one.press(button);
                await one.press('Review ' + button);
            }
            await Promise.all([o, second].map((w) => w.press('Confirm ' + button)));
        }
        second.stop();
        // A window left behind another one is slowed down by the browser.
        await other.close();
    };
    const CREDIT = 'Draft a credit for what came back';
    /** The credit the button drafts for what came back, dated and issued. */
    const credit = async (at) => {
        await o.visit(at);
        await o.press(CREDIT);
        await o.press('Review ' + CREDIT);
        await o.press('Confirm ' + CREDIT);
        strict_1.default.match(await o.text(), /: done/u);
        await (0, three_in_one_js_1.ownList)(o, 'Credit notes');
        await o.openRow('Customer A', 'Draft');
        await o.press('Edit');
        await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
        await o.press('Save draft');
        const address = o.address();
        await o.press('Issue');
        const { rows } = await o.preview();
        await o.press('Confirm Issue');
        const shown = await o.text();
        strict_1.default.match(shown, /Issue complete\./u);
        return {
            address,
            number: / Number ([A-Z]+-\d+)/u.exec(shown)?.[1] ?? '',
            total: cents(rows.flatMap((row) => row.slice(-2)).find((cell) => /\d/u.test(cell))),
        };
    };
    /** How many drafts a second press of the credit button makes. */
    const creditAgain = async (at) => {
        await o.visit(at);
        if ((await o.text()).includes(CREDIT)) {
            await o.press(CREDIT);
            await o.press('Review ' + CREDIT);
            if (/Confirm Draft/u.test(await o.text()))
                await o.press('Confirm ' + CREDIT);
        }
        await (0, three_in_one_js_1.ownList)(o, 'Credit notes');
        return (await o.tables()).flatMap(({ rows }) => rows.filter((row) => row.includes('Draft'))).length;
    };
    /** The figures of "Invoiced from this record" on a job, and its papers. */
    const invoiced = async (at) => {
        await o.visit(at);
        const said = await o.text();
        const [, issued, draft] = /Invoiced from this record .*? CAD ([\d,.]+) ([\d,.]+) /u.exec(said) ??
            [];
        return {
            issued: cents(issued) || '0.00',
            draft: cents(draft) || '0.00',
            papers: (said.match(/JI-\d+ · CAD [\d,.]+/gu) ?? []).length,
            drafts: (said.match(/Draft job invoice · CAD [\d,.]+/gu) ?? []).length,
        };
    };
    const openDraft = async (at) => {
        await o.visit(at);
        await o.open('Draft job invoice');
    };
    /** Its lines and then the draft itself taken away. */
    const removeDraft = async (at) => {
        await openDraft(at);
        const address = o.address();
        while (/Open line/u.test(await o.text())) {
            const line = page
                .locator('main tr', { hasText: 'Open line' })
                .first()
                .locator('a', { hasText: 'Open line' });
            const href = await line.getAttribute('href');
            await o.visit(new URL(href, page.url()).href);
            await o.press('Archive');
            await o.press('Confirm Archive');
            await o.visit(address);
        }
        await o.press('Archive');
        await o.press('Confirm Archive');
        strict_1.default.match(await o.text(), /Archive complete\./u);
    };
    /** The draft of a job dated and issued; its number and its total. */
    const issue = async (at) => {
        await openDraft(at);
        await o.press('Edit');
        await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
        await o.press('Save draft');
        const address = o.address();
        await o.press('Issue');
        const { rows } = await o.preview();
        await o.press('Confirm Issue');
        const shown = await o.text();
        strict_1.default.match(shown, /Issue complete\./u);
        return {
            address,
            number: / Number ([A-Z]+-\d+)/u.exec(shown)?.[1] ?? '',
            total: cents(rows[0]?.at(-2)),
        };
    };
    /** What the job's page says it cost, and what is left on the shelf. */
    const costs = async (at) => {
        await o.visit(at);
        const tables = await o.tables();
        const row = (caption) => tables.find((one) => one.caption === caption)?.rows[0] ?? [];
        return {
            parts: cents(row('Posted to this record')[2]),
            labour: cents(row('Labour')[1]),
        };
    };
    /** Pieces and value of an item, by the two stock lists. */
    const shelf = async (item) => {
        const { onHand, value } = await (0, three_in_one_js_1.stockOf)(o, item);
        return `${String(onHand)} / ${cents(value)}`;
    };
    /** What the customer owes, by the books. */
    const owed = async () => {
        const net = await (0, from_blank_journey_js_1.netByRole)(f);
        return (Number(net.receivable ?? 0) / 100).toFixed(2);
    };
    /** The job's lines changed on its own form. */
    const edit = async (at, change) => {
        await o.visit(at);
        await o.press('Edit');
        await change();
        await o.press('Save draft');
    };
    /** A charge typed as its own record, and made ready to be collected. */
    const charge = async (name, amount, of = '') => {
        await o.sidebar('Charges');
        await o.press('New');
        await o.fill('Customer', 'Customer A');
        if (of)
            await o.fill('Job', of);
        await o.fill('Name', name);
        await o.fill('Currency', 'CAD');
        await o.fill('Quantity', '1');
        await o.fill('Amount', amount);
        await o.fill('Charged on', (0, owner_clicks_journey_js_1.companyToday)());
        await o.press('Save');
        await o.sidebar('Charges');
        await o.open(name);
        const address = o.address();
        await (0, three_in_one_js_1.move)(o, 'Make ready');
        return address;
    };
    /**
     * A new invoice of the customer for this month, and its "Collect charges"
     * button; what the lines on it say after that.
     */
    const collect = async (name) => {
        const today = (0, owner_clicks_journey_js_1.companyToday)();
        await (0, three_in_one_js_1.ownList)(o, 'Job invoice');
        await o.press('New');
        await o.fill('Name', name);
        await o.fill('Currency', 'CAD');
        await o.fill('Document date', today);
        await o.fill('Period from', today.slice(0, 8) + '01');
        await o.fill('Period to', today);
        await o.choose('Customer', 'Customer', 'Customer A');
        await page
            .locator('main')
            .getByRole('button', { name: /^Remove/u })
            .first()
            .click();
        await o.press('Save draft');
        const address = o.address();
        await o.press('Collect charges');
        await o.press('Review Collect charges');
        await o.press('Confirm Collect charges');
        const said = await o.text();
        await o.visit(address);
        const lines = (await o.tables())
            .filter(({ columns }) => columns.includes('Amount'))
            .flatMap(({ rows }) => rows.map((row) => row.join(' ')));
        return { address, said, lines };
    };
    /** An invoice typed by hand, issued. */
    const typed = async (words, amount) => {
        await (0, three_in_one_js_1.ownList)(o, 'Job invoice');
        await o.press('New');
        await o.fill('Name', words);
        await o.fill('Currency', 'CAD');
        await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
        await o.choose('Customer', 'Customer', 'Customer A');
        await o.fill('Line 1 item', words);
        await o.fill('Line 1 amount', amount);
        await o.press('Save draft');
        const address = o.address();
        const { number } = await (0, three_in_one_js_1.issue)(o);
        return { address, number };
    };
    /** What a role of the books holds, as a person reads a balance. */
    const held = async (role, sign = -1) => {
        const net = await (0, from_blank_journey_js_1.netByRole)(f);
        return ((sign * Number(net[role] ?? 0)) / 100).toFixed(2);
    };
    /** The draft of a job given a period, and the open charges put on it. */
    const collectOnto = async (at) => {
        const today = (0, owner_clicks_journey_js_1.companyToday)();
        await openDraft(at);
        const address = o.address();
        await o.press('Edit');
        await o.fill('Period from', today.slice(0, 8) + '01');
        await o.fill('Period to', today);
        await o.fill('Document date', today);
        await o.press('Save draft');
        await o.visit(address);
        await (0, three_in_one_js_1.task)(o, 'Collect charges');
    };
    return {
        bill,
        billTogether,
        buyNow,
        charge,
        collect,
        collectOnto,
        clock,
        clockIn,
        clockOut,
        clocked,
        costs,
        credit,
        creditAgain,
        drafts,
        edit,
        fillLine,
        held,
        invoiced,
        issue,
        job,
        owed,
        openDraft,
        putBack,
        refusedBill,
        removeDraft,
        shelf,
        take,
        typed,
    };
}
