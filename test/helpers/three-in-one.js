"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.returnedAt = exports.twoDays = exports.OUT = exports.daysAgo = exports.wall = exports.ownList = void 0;
exports.withThreeInOne = withThreeInOne;
exports.setUpCompany = setUpCompany;
exports.setUpBooks = setUpBooks;
exports.newItem = newItem;
exports.newParty = newParty;
exports.invitePerson = invitePerson;
exports.bookingClockBack = bookingClockBack;
exports.allowLateStock = allowLateStock;
exports.newFleetUnit = newFleetUnit;
exports.quoteRental = quoteRental;
exports.publishRentalPrices = publishRentalPrices;
exports.agreeRental = agreeRental;
exports.bookUnit = bookUnit;
exports.handOver = handOver;
exports.bookSinceEarlier = bookSinceEarlier;
exports.bookInThePast = bookInThePast;
exports.handOverInThePast = handOverInThePast;
exports.takeDeposit = takeDeposit;
exports.settleDeposit = settleDeposit;
exports.sell = sell;
exports.shipWhole = shipWhole;
exports.takeBack = takeBack;
exports.giveMoneyBack = giveMoneyBack;
exports.newJob = newJob;
exports.takeParts = takeParts;
exports.buy = buy;
exports.buyTogether = buyTogether;
exports.task = task;
exports.move = move;
exports.issueDraftInvoice = issueDraftInvoice;
exports.billShipment = billShipment;
exports.issue = issue;
exports.money = money;
exports.applyTo = applyTo;
exports.useDeposit = useDeposit;
exports.issueFrom = issueFrom;
exports.stockOf = stockOf;
exports.trialBalance = trialBalance;
/**
 * THREE-IN-ONE-1: the configured company (`three-in-one-setup.ts`) installed
 * as a deployment's own application, and the daily work its people do on the
 * signed-in staff pages. Every press is made in a real browser and found by
 * the words a person reads (`owner-clicks.ts`); the ERP, the identity service
 * and, where a role is given, the staff worker are the deployed processes.
 * What the database holds is only read.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const from_blank_debts_js_1 = require("./from-blank-debts.js");
const from_blank_journey_js_1 = require("./from-blank-journey.js");
const owner_clicks_journey_js_1 = require("./owner-clicks-journey.js");
const owner_clicks_repair_js_1 = require("./owner-clicks-repair.js");
const owner_clicks_starter_js_1 = require("./owner-clicks-starter.js");
Object.defineProperty(exports, "ownList", { enumerable: true, get: function () { return owner_clicks_starter_js_1.ownList; } });
const owner_clicks_js_1 = require("./owner-clicks.js");
const staff_browser_fixture_js_1 = require("./staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("./staff-browser-sign-in.js");
const staff_worker_process_js_1 = require("./staff-worker-process.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const one_day_js_1 = require("./one-day.js");
/** One configured company, its owner signed in, no record in it yet. */
async function withThreeInOne(t, run, options = {}) {
    const clock = (0, from_blank_journey_js_1.phaseClock)();
    const debts = new from_blank_debts_js_1.DebtLedger();
    const requests = [];
    const people = [];
    let recording = false;
    let output = () => '';
    const initial = options.initial
        ? options.initial()
        : (0, three_in_one_setup_js_1.threeInOneInitial)(options.steps ?? (options.costs ? three_in_one_setup_js_1.COST_STEPS : undefined), options.place);
    clock.mark('configuration compiled');
    // The deployment's own setting: the installed application is this
    // company's, so the worker does not stage the shipped one over it.
    const upgrades = process.env.STAFF_WORKER_UPGRADES;
    process.env.STAFF_WORKER_UPGRADES = 'hold';
    try {
        await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
            clock.mark('installed');
            if (options.worker)
                output = (0, staff_worker_process_js_1.startStaffWorkerProcess)(f).output;
            const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
            f.review.onClose(() => browser.close());
            const { page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            options.onPage?.(page);
            const o = (0, owner_clicks_js_1.ownerClicks)(page, f.realm.erpOrigin, f.realm.identityOrigin);
            people.push(o);
            recording = true;
            await o.watch();
            // A page that has just loaded may still have a font on its way: what
            // the browser has already sent gets ten seconds to reach the listener.
            // A request that never arrives fails as before.
            const compare = async () => {
                const asked = people.flatMap((one) => one.takeRequests());
                const onTheWay = () => {
                    const dropped = people.flatMap((one) => one.aborted());
                    const received = new Map();
                    for (const { method, path } of requests)
                        received.set(`${method} ${path}`, (received.get(`${method} ${path}`) ?? 0) + 1);
                    return asked.some((sent) => {
                        const left = received.get(sent) ?? 0;
                        received.set(sent, left - 1);
                        return left <= 0 && !dropped.includes(sent);
                    });
                };
                for (const deadline = Date.now() + 10_000; onTheWay() && Date.now() < deadline;) {
                    await page.waitForTimeout(50);
                    asked.push(...people.flatMap((one) => one.takeRequests()));
                }
                (0, owner_clicks_journey_js_1.assertBrowserOnly)(requests.splice(0), asked, people.flatMap((one) => one.aborted()));
            };
            // Whether the last stretch of the journey was already compared.
            let compared = false;
            await run({
                f,
                o,
                page,
                mark: (phase) => clock.mark(phase),
                joins: (person) => {
                    people.push(person);
                },
                unwatched: async (work, again = true) => {
                    await compare();
                    compared = true;
                    recording = false;
                    try {
                        return await work();
                    }
                    finally {
                        recording = true;
                        for (const one of people)
                            one.takeRequests();
                        compared = !again;
                    }
                },
            });
            for (const one of people)
                one.assertClean('during the daily work');
            if (!compared)
                await compare();
            for (const one of people)
                one.stop();
            const { rows } = await f.pool.query('SELECT pg_database_size(current_database())::text AS size');
            t.diagnostic('database bytes at the end: ' + rows[0].size);
        }, {
            drafts: true,
            blank: true,
            deployed: true,
            clientAddresses: true,
            debts,
            initial,
            // The owner's own rights send the document (DOC-GRANTS-1).
            ...(options.signing && { signing: [] }),
            onErpRequest: ({ method, path }) => {
                if (recording)
                    requests.push({ method, path });
            },
        });
    }
    catch (error) {
        if (error instanceof Error)
            error.message +=
                '\nphases so far: ' +
                    JSON.stringify(clock.seconds) +
                    '\nstaff worker: ' +
                    output().slice(-1500) +
                    people
                        .map((one, index) => `\nlast steps of person ${String(index + 1)}:\n` +
                        one.trace().slice(-14).join('\n'))
                        .join('');
        throw error;
    }
    finally {
        if (upgrades === undefined)
            delete process.env.STAFF_WORKER_UPGRADES;
        else
            process.env.STAFF_WORKER_UPGRADES = upgrades;
    }
    t.diagnostic('phases: ' + JSON.stringify(clock.seconds));
    (0, from_blank_debts_js_1.assertDebts)(debts, {
        operatorInstallsTenantWithCompany: 1,
        operatorInvitesFirstOwner: 1,
    });
}
const RECEIVE = 'Receive stock (Goods receipts)';
const TAKES = {
    sale: 'Take from stock (Sales orders order lines slip)',
    saleBack: 'Put back in stock (Sales orders order lines return)',
    job: 'Take from stock (Jobs work lines slip)',
    jobBack: 'Put back in stock (Jobs work lines return)',
    /** Only with `costs`: a rental's supplies. */
    rental: 'Take from stock (Rental orders supplies slip)',
};
/** The first warehouse, the books, one cash account and the stock accounts. */
async function setUpCompany(shop, takes, 
/** MONEY-TO-BANK-1: keep both cash accounts of the chart in use. */
bothCashAccounts = false) {
    await (0, owner_clicks_journey_js_1.clickFirstLocation)(shop.o);
    return setUpBooks(shop, takes, bothCashAccounts);
}
/** The same without the warehouse, for a company that already has one. */
async function setUpBooks({ o }, takes, bothCashAccounts = false) {
    await o.sidebar('Companies');
    await o.open('DEFAULT');
    const company = o.record();
    const start = { 'Books start (YYYY-MM-DD)': '2020-01-01' };
    await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set books start', start, start);
    await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up chart', owner_clicks_journey_js_1.STARTER_CHART, owner_clicks_journey_js_1.STARTER_CHART);
    // The starter chart has two cash accounts and a refund needs one.
    const unused = {
        'Account code': '1000',
        'Kind (a core role name, such as cash)': 'cash',
        Name: 'Cash on hand',
        'Active (yes or no)': 'no',
        'Current name (empty for a new code)': 'Cash on hand',
        'Currently active (yes or no; empty for a new code)': 'yes',
    };
    if (!bothCashAccounts)
        await (0, owner_clicks_journey_js_1.companyTask)(o, 'Put account', unused, unused);
    for (const [values, chosen] of [
        (0, owner_clicks_journey_js_1.stockAccounting)(RECEIVE),
        ...takes.map((take) => (0, owner_clicks_journey_js_1.stockAccounting)(TAKES[take], '5000')),
    ])
        await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up stock accounting', values, chosen);
    return company;
}
/** An item of the one item master. */
async function newItem(o, item) {
    await o.sidebar('Items');
    await o.press('New');
    await o.fill('SKU', item.sku);
    await o.fill('Name', item.name);
    await o.fill('Base unit', item.unit ?? 'EA');
    await o.fill('Inventory policy', item.policy ?? 'Stocked');
    await o.press('Save');
    strict_1.default.equal(await o.heading(), 'Edit ' + item.name);
}
async function newParty(o, number, name) {
    await o.sidebar('Customers and suppliers');
    await o.press('New');
    await o.fill('Number', number);
    await o.fill('Name', name);
    await o.press('Save');
    strict_1.default.equal(await o.heading(), 'Edit ' + name);
}
/**
 * The owner invites a person, who enrols and signs in at their own computer
 * and is given one company role; `contact` links them to their record.
 */
async function invitePerson(shop, given) {
    const { f, page } = shop;
    return shop.unwatched(async () => {
        const { token, staffId } = await (0, owner_clicks_repair_js_1.inviteStaff)(page, f, given.name);
        const computer = await (0, staff_browser_sign_in_js_1.secondComputer)(f, given.computer);
        const context = await computer.newContext();
        const theirs = await context.newPage();
        theirs.setDefaultTimeout(15000);
        await (0, staff_browser_sign_in_js_1.passkeyDevice)(context, theirs);
        await (0, staff_browser_sign_in_js_1.enroll)(theirs, f, token);
        await (0, staff_browser_sign_in_js_1.signIn)(theirs, f);
        given.onPage?.(theirs);
        if (given.contact)
            await (0, owner_clicks_repair_js_1.linkStaffRecord)(page, staffId, given.contact);
        await (0, owner_clicks_repair_js_1.giveRole)(page, f, { ...given, staffId, person: given.name });
        const person = (0, owner_clicks_js_1.ownerClicks)(theirs, f.realm.erpOrigin, f.realm.identityOrigin);
        await person.watch();
        shop.joins(person);
        await shop.o.home();
        return person;
    });
}
/** A minute on the company's wall clock, `minutes` from now. */
const wall = (minutes) => new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Edmonton',
    dateStyle: 'short',
    timeStyle: 'short',
})
    .format(new Date(Date.now() + minutes * 60_000))
    .replace(' ', 'T');
exports.wall = wall;
/** The company's calendar day `back` days before today, at `time`. */
const daysAgo = (back, time = '09:00') => `${(0, one_day_js_1.dayOfCompany)(-back)}T${time}`;
exports.daysAgo = daysAgo;
/**
 * FIXTURE: runs `run` with the booking engine's clock `hours` hours back, by
 * the means the rental tests use. A hold cannot start in the past, and a unit
 * leaves only during its booked time; the stated times, the stock clock and
 * every click are real.
 */
async function bookingClockBack({ f }, hours, run) {
    const { rows } = await f.pool.query("SELECT pg_get_functiondef('north_star_internal.booking_now()'::regprocedure) AS sql");
    await f.pool.query(`CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp() - interval '${String(hours)} hours' $$`);
    try {
        return await run();
    }
    finally {
        await f.pool.query(rows[0].sql);
    }
}
/**
 * FIXTURE: a hosted company records stock at most 7 days late (one setting of
 * the installation, no screen changes it). A hire of weeks cannot be waited
 * for, so this company may record it `days` days late.
 */
async function allowLateStock({ f }, days) {
    const { rowCount } = await f.pool.query(`UPDATE platform.inventory_posting_configurations SET maximum_backdate_days=$3
      WHERE (tenant_id,environment_id)=($1,$2) AND maximum_backdate_days=7`, [f.realm.tenantId, f.realm.environmentId, days]);
    strict_1.default.equal(rowCount, 1, 'the installed limit is no longer 7 days');
}
/** The place a unit is at while a customer has it. */
exports.OUT = 'Out with customers';
async function newFleetUnit(o, name, item, another = false, more = {}) {
    if (!another) {
        await o.sidebar('Locations');
        await o.press('New');
        await o.fill('Code', 'OUT');
        await o.fill('Name', exports.OUT);
        await o.fill('Type', 'Warehouse');
        await o.press('Save');
    }
    await o.sidebar('Fleet units');
    await o.press('New');
    await o.fill('Name', name);
    await o.fill('Stock item', item);
    await o.fill('Kept at', 'North depot');
    await o.fill('Out at', exports.OUT);
    for (const [label, value] of Object.entries(more))
        await o.fill(label, value);
    await o.press('Save');
    strict_1.default.equal(await o.heading(), 'Edit ' + name);
}
/** From now for two days: what a quote is given and its booking repeats. */
const twoDays = () => [(0, exports.wall)(-1), (0, exports.wall)(2 * 24 * 60)];
exports.twoDays = twoDays;
/** A rental quote for Customer A, on screen, for the `agreed` time. */
async function quoteRental(o, name, agreed) {
    await o.sidebar('Rental orders');
    await o.press('New');
    await o.fill('Name', name);
    await o.fill('Customer', 'Customer A');
    await o.fill('Currency', 'CAD');
    await o.fill('Starts at', agreed[0]);
    await o.fill('Ends at', agreed[1]);
    await o.press('Save');
    await o.sidebar('Rental orders');
    await o.open(name);
    return o.address();
}
const TIME_PRICES = [
    ['per hour', '25'],
    ['per day', '100'],
    ['per week', '400'],
    ['per month', '1000'],
];
/** The rental prices everyone pays, from the order on screen: four time
 * prices on one form, and the fee. */
async function publishRentalPrices(o) {
    await o.press('Show prices');
    for (const [unit, price] of TIME_PRICES)
        await o.fill(`Time rates ${unit} (CAD)`, price);
    await o.fill('Time rates applies from', '2026-01-01');
    await o.press('Review Time rates price');
    strict_1.default.deepEqual((await o.preview()).rows, [
        [
            'Time rates',
            TIME_PRICES.map(([unit, price]) => `CAD ${price}.00 ${unit}`).join(', '),
            '2026-01-01',
        ],
    ]);
    await o.press('Confirm price');
    await o.fill('Delivery fee once, at the start (CAD)', '25');
    await o.fill('Delivery fee applies from', '2026-01-01');
    await o.press('Review Delivery fee price');
    strict_1.default.deepEqual((await o.preview()).rows, [
        ['Delivery fee', 'CAD 25.00 once, at the start', '2026-01-01'],
    ]);
    await o.press('Confirm price');
}
/** The quote is agreed only with the named role's approval. */
async function agreeRental(o, approver, rental, 
/** What is looked at while the request waits. */
waiting) {
    await o.visit(rental.address);
    strict_1.default.ok(!(await o.offers('Hold Fleet unit')), 'an unapproved quote could be booked');
    await o.press('Agree');
    strict_1.default.equal(await o.heading(), 'Agree needs an approval');
    await o.press('Ask for approval');
    await waiting?.();
    await approver.sidebar('Rental orders');
    await approver.open(rental.name);
    await approver.fill('Reason', 'Price and dates are fine');
    await approver.press('Approve');
    strict_1.default.match(await approver.text(), /Decision recorded\./u);
    await o.visit(rental.address);
    await move(o, 'Agree');
}
/**
 * Book `unit` from the next minute until `until`: the very end the quote was
 * given, for a rental billed to its agreed end is refused when the two differ.
 * Returns the minute it opens.
 */
async function bookUnit(o, unit, address, until) {
    await o.visit(address);
    const opens = (0, exports.wall)(new Date().getSeconds() > 45 ? 2 : 1);
    await task(o, 'Hold Fleet unit', {
        Start: opens,
        End: until,
        'Which Fleet units': unit,
    });
    await task(o, 'Confirm Fleet unit');
    return opens;
}
/** Hand the booked unit over once its minute has come (a real clock). */
async function handOver(o, address, opens = '') {
    while ((0, exports.wall)(0) < opens)
        await new Promise((r) => setTimeout(r, 500));
    await o.visit(address);
    const reviewed = await task(o, 'Hand over Fleet unit');
    strict_1.default.match(reviewed, new RegExp(`Stock: 1 EA of .* moves from North depot to ${exports.OUT}\\.`, 'u'));
}
/** Book `unit` since half an hour ago, so it can be handed over at once. */
async function bookSinceEarlier(shop, unit, address, until) {
    const { o } = shop;
    await o.visit(address);
    await bookingClockBack(shop, 1, async () => {
        await task(o, 'Hold Fleet unit', {
            Start: (0, exports.wall)(-30),
            End: until,
            'Which Fleet units': unit,
        });
        await task(o, 'Confirm Fleet unit');
    });
}
const LATE_NOTE = 'Written down later';
/** `unit` booked for the whole agreed time, 40 days ago. */
async function bookInThePast(shop, rental) {
    const { o } = shop;
    await o.visit(rental.address);
    await bookingClockBack(shop, 40 * 24, async () => {
        await task(o, 'Hold Fleet unit', {
            Start: rental.agreed[0],
            End: rental.agreed[1],
            'Which Fleet units': rental.unit,
        });
        await task(o, 'Confirm Fleet unit');
    });
}
/** Handed over at `out`: typed into the page's own field that evening. */
async function handOverInThePast(shop, rental) {
    const [days, time] = rental.out;
    await bookingClockBack(shop, (days - 1) * 24, () => task(shop.o, 'Hand over Fleet unit', {
        'When it was handed over': (0, exports.daysAgo)(days, time),
        Note: LATE_NOTE,
    }));
}
/** Returned `days` days ago, typed in today. */
const returnedAt = (o, days, time) => task(o, 'Return Fleet unit', {
    'When it came back': (0, exports.daysAgo)(days, time),
    Note: LATE_NOTE,
});
exports.returnedAt = returnedAt;
/** Money taken from Customer A and held for `rental` until it comes back. */
async function takeDeposit({ o, page }, rental, amount, receipt) {
    await money(o, 'Customer payments', {
        name: 'Deposit in',
        customer: 'Customer A',
        amount,
    });
    strict_1.default.equal((await issue(o)).number, receipt);
    await money(o, 'Deposits held', {
        name: 'Deposit 1',
        customer: 'Customer A',
        amount,
        heldFor: rental,
    });
    strict_1.default.deepEqual((await issueFrom(o, page, `Deposit in · ${receipt}`)).map((row) => row[0]), ['2500 Other current liabilities', '1100 Accounts receivable'], 'a deposit is owed back, not income');
}
/**
 * The deposit pays `invoice` and the rest goes back: its use released, its
 * hold voided, `used` applied and `back` refunded.
 */
async function settleDeposit({ o, page }, invoice, receipt, used, back) {
    await (0, owner_clicks_starter_js_1.ownList)(o, 'Customer payments');
    await o.open('Deposit in');
    await o.press('Show held amounts');
    await o.press('Release');
    await o.press('Confirm release of an applied amount');
    await o.sidebar('Deposits held');
    await o.open('Deposit 1');
    await move(o, 'Void');
    await (0, owner_clicks_starter_js_1.ownList)(o, 'Customer payments');
    await o.open('Deposit in');
    await applyTo(o, `${invoice} · CAD ${used}`, used);
    await money(o, 'Customer refunds', {
        name: 'Deposit back',
        customer: 'Customer A',
        amount: back,
    });
    await issueFrom(o, page, `Deposit in · ${receipt}`);
}
/** An open sales order of one line for Customer A; its address. */
async function sell(o, sale) {
    await (0, owner_clicks_starter_js_1.ownList)(o, 'Sales orders');
    await o.press('New');
    await o.fill('Name', sale.name);
    await o.fill('Currency', 'CAD');
    await o.choose('Location', 'North', 'North depot');
    await o.choose('Customer', 'Customer', 'Customer A');
    await o.fill('Line 1 description', 'Goods of ' + sale.name);
    await o.fill('Line 1 ordered', sale.quantity);
    await o.fill('Line 1 unit price', sale.price);
    await o.fill('Line 1 amount', String(Number(sale.quantity) * Number(sale.price)));
    await o.choose('Line 1 product', sale.item.split(' ')[0], sale.item);
    await o.press('Save draft');
    const address = o.address();
    await move(o, 'Open');
    return address;
}
/** The whole order leaves stock on one slip; the slip's address. */
async function shipWhole(o, sale) {
    await o.visit(sale);
    await task(o, 'Take order lines from stock');
    await o.press('Open order lines slip');
    const slip = o.address();
    await o.press('Take from stock');
    await o.press('Confirm Take from stock');
    strict_1.default.match(await o.text(), /Take from stock complete\./u);
    return slip;
}
/** A shipment comes back whole, at `value`; the return's record. */
async function takeBack(o, slip, value) {
    await o.visit(slip);
    await task(o, 'Prepare return');
    await o.press('Open return');
    const back = o.record();
    await o.press('Put back in stock');
    strict_1.default.equal((await o.preview()).rows[0].at(-2), value, 'the return did not come back at the cost it left at');
    await o.press('Confirm Put back in stock');
    strict_1.default.match(await o.text(), /Put back in stock complete\./u);
    return back;
}
/** A paid invoice undone and its money given back: release, void, refund,
 * issue. The refund's record. */
async function giveMoneyBack({ o, page }, paid) {
    await (0, owner_clicks_starter_js_1.ownList)(o, 'Customer payments');
    await o.open(paid.payment);
    await o.press('Show applied amounts');
    await o.press('Release');
    await o.press('Confirm release of an applied amount');
    await o.visit(paid.invoice);
    await move(o, 'Void');
    const refund = await money(o, 'Customer refunds', {
        name: 'Refund 1',
        customer: 'Customer A',
        amount: paid.amount,
    });
    await issueFrom(o, page, `${paid.payment} · ${paid.receipt}`);
    return refund;
}
/** A job with one line of parts and, unless it is ours, one of labour. */
async function newJob(o, job) {
    await o.sidebar('Jobs');
    await o.press('New');
    await o.fill('Name', job.name);
    await o.fill('Currency', 'CAD');
    await o.choose('Location', 'North', 'North depot');
    await o.choose('Customer', job.customer.split(' ')[0], job.customer);
    if (job.unit)
        await o.choose('Fleet unit', 'Loader', job.unit);
    await o.fill('Line 1 description', 'Replace the seals');
    await o.fill('Line 1 quantity', job.parts);
    await o.fill('Line 1 charge', job.charge);
    await o.choose('Line 1 product', 'Seal', 'Seal kit');
    if (job.labour) {
        await o.press('Add line');
        await o.fill('Line 2 description', 'Bench work');
        await o.fill('Line 2 quantity', '2');
        await o.fill('Line 2 charge', job.labour);
        await o.choose('Line 2 product', 'Bench', 'Bench work');
    }
    await o.press('Save draft');
    const record = { record: o.record(), address: o.address() };
    await move(o, 'Open');
    return record;
}
/** The owner prepares a slip of the job's parts; `taker` confirms it. */
async function takeParts(o, taker, job, expected) {
    await o.visit(job);
    await task(o, 'Take work lines from stock');
    await taker.visit(job);
    await taker.press('Open work lines slip');
    const slip = taker.record();
    await taker.press('Take from stock');
    const [row, ...more] = (await taker.preview()).rows;
    strict_1.default.deepEqual([row?.[2], row?.at(-2), more.length], [expected.quantity, expected.value, 0], 'the parts do not leave at what they cost');
    await taker.press('Confirm Take from stock');
    strict_1.default.match(await taker.text(), /Take from stock complete\./u);
    return slip;
}
/** Bought and received at cost: a purchase order, then its goods receipt. */
async function buy(o, lot) {
    return buyTogether(o, lot.name, [lot], lot.receivedAt);
}
/** The same for several items on one order and one receipt. */
async function buyTogether(o, name, items, receivedAt, 
/** ROLE-LINE-1: the receipt stays a draft. */
draftOnly = false) {
    const lines = items.map((item, index) => ({
        ...item,
        at: `Line ${String(index + 1)}`,
        description: 'Goods of ' + name + (index ? `, line ${String(index + 1)}` : ''),
        search: item.item.split(' ')[0],
    }));
    await (0, owner_clicks_starter_js_1.ownList)(o, 'Purchase orders');
    await o.press('New');
    await o.fill('Name', name);
    await o.fill('Currency', 'CAD');
    await o.choose('Location', 'North', 'North depot');
    await o.choose('Supplier', 'Supplier', 'Supplier A');
    for (const line of lines) {
        if (line !== lines[0])
            await o.press('Add line');
        await o.fill(`${line.at} description`, line.description);
        await o.fill(`${line.at} ordered`, line.quantity);
        await o.fill(`${line.at} unit`, 'EA');
        await o.fill(`${line.at} unit price`, line.cost);
        await o.fill(`${line.at} amount`, (Number(line.quantity) * Number(line.cost)).toFixed(2));
        await o.choose(`${line.at} product`, line.search, line.item);
    }
    await o.press('Save draft');
    await o.press('Open');
    await o.press('Confirm Open');
    strict_1.default.match(await o.text(), / Open Open complete\./u);
    await (0, owner_clicks_starter_js_1.ownList)(o, 'Goods receipts');
    await o.press('New');
    await o.fill('Name', 'Delivery of ' + name);
    await o.fill('Currency', 'CAD');
    const yesterday = new Date(Date.now() - 86_400_000);
    await o.fill('Received at', receivedAt
        ? await receivedAt()
        : yesterday.toISOString().slice(0, 10) + 'T12:00');
    await o.choose('Location', 'North', 'North depot');
    await o.choose('Purchase order', 'Lot', name);
    for (const line of lines) {
        if (line !== lines[0])
            await o.press('Add line');
        await o.fill(`${line.at} description`, line.description);
        await o.fill(`${line.at} received`, line.quantity);
        await o.fill(`${line.at} unit cost`, line.cost);
        await o.fill(`${line.at} unit`, 'EA');
        await o.choose(`${line.at} product`, line.search, line.item);
        await o.choose(`${line.at} stock location`, 'North', 'North depot');
        await o.choose(`${line.at} origin`, 'Goods', (0, owner_clicks_js_1.lineOf)(line.description));
    }
    await o.press('Save draft');
    const receipt = o.record();
    if (draftOnly)
        return receipt;
    await o.press('Mark ready');
    await o.press('Confirm Mark ready');
    await o.press('Receive stock');
    await o.press('Confirm Receive stock');
    strict_1.default.match(await o.text(), /Receive stock complete\./u);
    return receipt;
}
/** A task on the record's page: pressed, filled, reviewed, confirmed. */
async function task(o, label, fields = {}) {
    await o.press(label);
    for (const [name, value] of Object.entries(fields))
        await o.fill(name, value);
    await o.press('Review ' + label);
    const reviewed = await o.text();
    await o.press('Confirm ' + label);
    strict_1.default.match(await o.text(), new RegExp(label + ': done', 'u'));
    await o.press('Back to order');
    return reviewed;
}
/** One move of the record on screen, reviewed and confirmed. */
async function move(o, label) {
    if (label === 'Void')
        await o.pressVoid('Entered by mistake');
    else
        await o.press(label);
    await o.press('Confirm ' + label);
    strict_1.default.match(await o.text(), new RegExp(label + ' complete\\.', 'u'));
}
/**
 * Date and issue the customer's draft invoice; its record and rows, and what
 * a picker calls it: its name (INVOICE-WORDS-1), when it has one, and number.
 */
async function issueDraftInvoice(o, customer) {
    await (0, owner_clicks_starter_js_1.ownList)(o, 'Customer invoices');
    await o.openRow(customer, 'Draft');
    const record = o.record();
    await o.press('Edit');
    await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
    await o.press('Save draft');
    const address = o.address();
    const name = await o.heading();
    const issued = await issue(o);
    const called = name === '—' ? issued.number : `${name} · ${issued.number}`;
    return { record, address, called, ...issued };
}
/**
 * PLACE FOR BILL-TAKEN-1 / PRICED-SUPPLY-1: billing exactly what a slip took.
 * Until it joins, "Bill lines" bills the whole order whatever was shipped, so
 * the invoice of one shipment is typed by hand (gap table, row D3).
 */
async function billShipment(o, name, amount, 
/** The line's own words, by which a credit's picker finds it. */
words) {
    await (0, owner_clicks_starter_js_1.ownList)(o, 'Customer invoices');
    await o.press('New');
    await o.fill('Name', name);
    await o.fill('Currency', 'CAD');
    await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
    await o.choose('Customer', 'Customer', 'Customer A');
    await o.fill('Line 1 item', words);
    await o.fill('Line 1 amount', amount);
    await o.press('Save draft');
    const record = o.record();
    const { rows, number } = await issue(o);
    strict_1.default.deepEqual(rows.map((row) => [row[0], row.at(-2), row.at(-1)]), [
        ['1100 Accounts receivable', amount + '.00', ''],
        ['4000 Revenue', '', amount + '.00'],
    ]);
    return { record, number };
}
/** Issue of the document on screen: what its review showed, its number. */
async function issue(o) {
    await o.press('Issue');
    const { rows } = await o.preview();
    await o.press('Confirm Issue');
    const shown = await o.text();
    strict_1.default.match(shown, /Issue complete\./u);
    return { rows, number: / Number ([A-Z]+-\d+)/u.exec(shown)?.[1] ?? '' };
}
/** Money in or out on its ordinary form, saved and opened, not issued. */
async function money(o, entry, given) {
    await (0, owner_clicks_starter_js_1.ownList)(o, entry);
    await o.press('New');
    await o.fill('Customer', given.customer);
    if (given.heldFor)
        await o.fill('Held for', given.heldFor);
    await o.fill('Name', given.name);
    await o.fill('Currency', 'CAD');
    await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
    await o.fill('Amount', given.amount);
    await o.press('Save');
    await o.open(given.name);
    return o.record();
}
/** Use money received on an open invoice, from the payment on screen. */
async function applyTo(o, document, amount) {
    await o.press('Show open balances');
    await o.fill('Document', document);
    await o.fill('Amount to apply (CAD)', amount);
    await o.press('Review payment');
    await o.press('Confirm payment application');
    strict_1.default.match(await o.text(), new RegExp(`Applied ${amount.replace('.', '\\.')} CAD`, 'u'));
}
/**
 * CREDIT-PART-1: the deposit held on `Deposit in` pays an open invoice in one
 * confirmed press: released, its hold voided and applied, together.
 */
async function useDeposit(o, document, amount) {
    await (0, owner_clicks_starter_js_1.ownList)(o, 'Customer payments');
    await o.open('Deposit in');
    await o.press('Show held amounts');
    await o.fill('Apply it to', document);
    await o.fill('Amount to apply (CAD)', amount);
    await o.press('Review held money');
    strict_1.default.deepEqual((await o.preview()).rows.map((row) => row[0]), ['Release and void the hold', 'Apply', 'Left as credit']);
    await o.press('Confirm use of held money');
    await o.sidebar('Deposits held');
    await o.open('Deposit 1');
    strict_1.default.match(await o.text(), /Void/u);
}
/** Issue of money that comes out of a payment: a refund or a held deposit. */
async function issueFrom(o, page, payment) {
    await o.press('Issue');
    await page.getByLabel(payment, { exact: true }).check();
    await o.press('Review');
    const { rows } = await o.preview();
    await o.press('Confirm Issue');
    strict_1.default.match(await o.text(), /Issue complete\./u);
    return rows;
}
/** An item's row on "Stock by item" and "Inventory value", by column words. */
async function stockOf(o, item) {
    const row = async (name) => {
        await o.sidebar(name);
        const table = await o.table();
        const cells = table.rows.find((one) => one.includes(item));
        strict_1.default.ok(cells, name + ' does not show ' + item);
        return Object.fromEntries(table.columns.map((column, i) => [column, cells[i] ?? '']));
    };
    const stock = await row('Stock by item');
    const value = await row('Inventory value');
    strict_1.default.equal(value['Unvalued quantity'], '0', item + ' has unvalued stock');
    return {
        onHand: stock['On hand'],
        owed: stock.Committed,
        value: value['Known value'],
    };
}
/** The company's trial balance page: account, name, debit and credit. */
async function trialBalance(o) {
    await o.sidebar('Companies');
    await o.open('DEFAULT');
    await o.open('Trial balance');
    const [accounts, whole] = await o.tables();
    strict_1.default.equal(accounts?.caption, 'Account balances');
    strict_1.default.equal(whole?.rows[0]?.at(-1), 'Balanced');
    return accounts.rows.map(([, code, name, , debit, credit]) => [
        code,
        name,
        debit,
        credit,
    ]);
}
