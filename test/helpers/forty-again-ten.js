"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.aQuarterLater = exports.ITEMS = exports.nextMinute = exports.companyPage = exports.day = void 0;
exports.balances = balances;
exports.shelf = shelf;
exports.openTheBooks = openTheBooks;
exports.journal = journal;
exports.ownersMoney = ownersMoney;
exports.goodsAndAccounts = goodsAndAccounts;
exports.fourSignIn = fourSignIn;
exports.customersFromAFile = customersFromAFile;
exports.officeBill = officeBill;
exports.pay = pay;
exports.unpaid = unpaid;
exports.twoLoaders = twoLoaders;
exports.rentAndInsurance = rentAndInsurance;
exports.machinesAndPrices = machinesAndPrices;
exports.twoMachines = twoMachines;
exports.quote = quote;
exports.approved = approved;
exports.contracted = contracted;
exports.bookedOnce = bookedOnce;
exports.deposit = deposit;
exports.trialJob = trialJob;
exports.monthNotOver = monthNotOver;
/**
 * FORTY-AGAIN-1: the first ten of the forty everyday tasks (FORTY-TASKS.md), in
 * a row, in one company on one database, by clicking in the real sign-in. Every
 * record, design, approval and posting is a press a person makes. Day 3 of the
 * text is yesterday here, so that nine o'clock of that day is over and nothing
 * is dated ahead. Invented names and amounts only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const customer_signer_js_1 = require("./customer-signer.js");
const owner_clicks_journey_js_1 = require("./owner-clicks-journey.js");
const one_day_js_1 = require("./one-day.js");
const forty_again_design_js_1 = require("./forty-again-design.js");
const three_in_one_js_1 = require("./three-in-one.js");
/** Day `n` of the text's month, as a date. */
const day = (n) => (0, one_day_js_1.dayOfCompany)(n - 4);
exports.day = day;
/** The accounts that stand on the trial balance, debit less credit. */
async function balances({ o }, 
/** The day they are read at; today unless given. */
asOf) {
    await (0, exports.companyPage)(o);
    await o.open('Trial balance');
    if (asOf) {
        await o.fill('As of', asOf);
        await o.press('Run report');
    }
    const [accounts, whole] = await o.tables();
    strict_1.default.equal(accounts?.caption, 'Account balances');
    // Before the first entry there is no account and no sum on it.
    if (accounts.rows.length)
        strict_1.default.equal(whole?.rows[0]?.at(-1), 'Balanced');
    const net = new Map();
    for (const [, code, name, , debit, credit] of accounts.rows) {
        // In January the rent of day 2 is of the year before, and its undo of this
        // one: the two stand on two rows and are one account here.
        const at = /^Prior years/u.test(name) ? '6050' : code;
        net.set(at, (net.get(at) ?? 0) + Number(debit) - Number(credit));
    }
    return Object.fromEntries([...net]
        .map(([code, sum]) => [code, sum.toFixed(2)])
        .filter(([, sum]) => Number(sum) !== 0));
}
const companyPage = async (o) => {
    await o.sidebar('Companies');
    await o.open('DEFAULT');
};
exports.companyPage = companyPage;
/** Pieces of an item and their worth, as the owner reads them. */
async function shelf({ o }, item) {
    const { onHand, value } = await (0, three_in_one_js_1.stockOf)(o, item);
    return `${String(onHand)} / ${String(value).replace(/^CAD /u, '')}`;
}
/** Waits until the clock on the wall shows another minute. */
const nextMinute = async () => {
    const now = (0, three_in_one_js_1.wall)(0);
    while ((0, three_in_one_js_1.wall)(0) === now)
        await new Promise((done) => setTimeout(done, 500));
};
exports.nextMinute = nextMinute;
const account = (code, kind, name) => ({
    'Account code': code,
    'Kind (a core role name, such as cash)': kind,
    Name: name,
    'Active (yes or no)': 'yes',
});
/** 1. Open the books: 60,000.00 of the owner's money. */
async function openTheBooks(shop) {
    const { o } = shop;
    await (0, owner_clicks_journey_js_1.clickFirstLocation)(o);
    await o.sidebar('Companies');
    await o.open('DEFAULT');
    const company = o.record();
    const start = { 'Books start (YYYY-MM-DD)': (0, exports.day)(1) };
    await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set books start', start, start);
    await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up chart', owner_clicks_journey_js_1.STARTER_CHART, owner_clicks_journey_js_1.STARTER_CHART);
    const unused = {
        ...account('1000', 'cash', 'Cash on hand'),
        'Active (yes or no)': 'no',
        'Current name (empty for a new code)': 'Cash on hand',
        'Currently active (yes or no; empty for a new code)': 'yes',
    };
    await (0, owner_clicks_journey_js_1.companyTask)(o, 'Put account', unused, unused);
    for (const added of [
        account('1590', 'accumulated_depreciation', 'Accumulated depreciation'),
        account('6200', 'other_expense', 'Depreciation'),
        account('6050', 'expense', 'Rent'),
    ])
        await (0, owner_clicks_journey_js_1.companyTask)(o, 'Put account', added, added);
    return company;
}
/** A journal typed in full, made ready and posted. */
async function journal({ o }, memo, lines) {
    await o.sidebar('Books');
    await o.press('New');
    await o.fill('Currency (CAD, USD, EUR)', 'CAD');
    await o.fill('Date', (0, exports.day)(1));
    await o.fill('Memo', memo);
    for (const [index, [code, side, amount]] of lines.entries()) {
        const line = `Line ${String(index + 1)} `;
        if (index)
            await o.press('Add line');
        await o.fill(line + 'account code', code);
        await o.fill(line + 'side', side);
        await o.fill(line + 'amount', amount);
    }
    await o.press('Save draft');
    await o.press('Mark ready');
    await o.press('Post');
    await o.press('Confirm Post');
    strict_1.default.match(await o.text(), /Post complete\./u);
}
/** The owner's 60,000.00 in, taken back by its opposite, and in again. */
async function ownersMoney(shop) {
    const put = () => journal(shop, 'The owner puts money in', [
        ['1010', 'Debit', '60000'],
        ['3000', 'Credit', '60000'],
    ]);
    const IN = { '1010': '60000.00', '3000': '-60000.00' };
    await put();
    strict_1.default.deepEqual(await balances(shop), IN);
    // A posted journal has no Reverse: its undo is the opposite journal.
    strict_1.default.ok(!(await shop.o.offers('Reverse')));
    await journal(shop, 'The same journal the other way round', [
        ['3000', 'Debit', '60000'],
        ['1010', 'Credit', '60000'],
    ]);
    strict_1.default.deepEqual(await balances(shop), {});
    await put();
    strict_1.default.deepEqual(await balances(shop), IN);
}
/** 2. The place, the four items and the accounts of stock. */
exports.ITEMS = [
    ['BAR', 'Steel bar'],
    ['KIT', 'Hinge kit'],
    ['PUMP', 'Fuel pump'],
    ['FILTER', 'Oil filter'],
];
async function goodsAndAccounts(shop) {
    const { o } = shop;
    await o.sidebar('Locations');
    await o.press('New');
    await o.fill('Code', 'MAIN');
    await o.fill('Name', 'Main store');
    await o.fill('Type', 'Warehouse');
    await o.press('Save');
    for (const [sku, name] of exports.ITEMS)
        await (0, three_in_one_js_1.newItem)(o, { sku, name });
    await o.sidebar('Companies');
    await o.open('DEFAULT');
    for (const [action, cost] of [
        ['Receive stock (Goods receipts)'],
        ['Take from stock (Sales orders order lines slip)', '5000'],
        ['Take from stock (Jobs work lines slip)', '5000'],
    ])
        await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up stock accounting', ...(0, owner_clicks_journey_js_1.stockAccounting)(action, cost));
    // An item that nobody used is archived again.
    await (0, three_in_one_js_1.newItem)(o, { sku: 'WRONG', name: 'Never used' });
    await o.sidebar('Items');
    await o.open('WRONG');
    await o.press('Archive');
    await o.press('Confirm Archive');
    strict_1.default.match(await o.text(), /Archive complete\./u);
}
async function fourSignIn(shop, company) {
    const people = {};
    let desk;
    for (const [name, role, computer] of [
        ['Ilse Crane', forty_again_design_js_1.ILSE.name, '127.0.0.3'],
        ['Theo Marsh', forty_again_design_js_1.DESK.name, '127.0.0.4'],
        ['Omar Pike', forty_again_design_js_1.OMAR.name, '127.0.0.5'],
        ['Priya Holt', forty_again_design_js_1.OFFICE.name, '127.0.0.6'],
    ]) {
        const person = await (0, three_in_one_js_1.invitePerson)(shop, {
            name,
            role,
            computer,
            company,
            onPage: (page) => {
                if (role === forty_again_design_js_1.DESK.name)
                    desk = page;
            },
        });
        await person.home();
        people[name.split(' ')[0].toLowerCase()] = person;
    }
    strict_1.default.ok(desk);
    return { ...people, desk };
}
/** 4. Twelve rows: row 7 has no name, row 11 is the number of row 3. */
const CUSTOMERS = [
    'Aldo Reyes',
    'Tamsin Howe',
    'Casey Lund',
    'Ruben Oak',
    'Brightwater Farm',
    'Elm Yard',
    '',
    'Maple Farm',
    'Corner Bakery',
    'North Marina',
    'Casey Lund',
    'Delmar Gates',
];
async function customersFromAFile(shop, priya) {
    const { o, page } = shop;
    await o.sidebar('Customers and suppliers');
    // TODAY MISSING: the office, whose task it is, has the right to customers and
    // is offered neither the file nor "New": its role holds in one company.
    await priya.home();
    await priya.sidebar('Customers and suppliers');
    strict_1.default.ok(!(await priya.offers('Import from a file')));
    strict_1.default.ok(!(await priya.offers('New')));
    const bring = async () => {
        await o.sidebar('Customers and suppliers');
        await o.press('Import from a file');
        await page.getByLabel('CSV file').setInputFiles({
            name: 'customers.csv',
            mimeType: 'text/csv',
            buffer: Buffer.from([
                'Party number,Party name',
                ...CUSTOMERS.map((name, at) => `C-${String(at === 10 ? 3 : at + 1)},${name}`),
                '',
            ].join('\r\n')),
        });
        await o.press('Read the file');
        await o.tick('Customer');
        await o.press('Check the file');
        const read = await o.text();
        strict_1.default.match(read, /8 Party name This value is required\./u);
        strict_1.default.match(read, /The same in every cell: rows 4, 12\./u);
        await o.press('Written twice: add one of each');
        strict_1.default.match(await o.text(), /10 of 11 rows are good/u);
        await o.press('Save the 10 good rows');
        const done = await o.text();
        strict_1.default.match(done, /Added 10 records/u);
        strict_1.default.match(done, /Left out: row 12, the same as row 4\./u);
    };
    const listed = async () => {
        await o.sidebar('Customers and suppliers');
        const { rows } = await o.table();
        return CUSTOMERS.filter((name) => name && rows.some((r) => r.includes(name))).length;
    };
    const books = await balances(shop);
    await bring();
    // Eleven names stand in the file, Casey Lund twice.
    strict_1.default.equal(await listed(), 11);
    await o.press('Import from a file');
    await o.press('Take this import back');
    strict_1.default.match(await o.text(), /10 records archived/u);
    strict_1.default.equal(await listed(), 0);
    await bring();
    strict_1.default.equal(await listed(), 11);
    strict_1.default.deepEqual(await balances(shop), books);
}
async function officeBill(o, supplier, name, on, lines) {
    await o.sidebar('Office bill');
    await o.press('New');
    await o.fill('Name', name);
    await o.fill('Currency', 'CAD');
    await o.fill('Document date', on);
    await o.choose('Supplier', supplier.split(' ')[0], supplier);
    for (const [index, line] of lines.entries()) {
        const at = `Line ${String(index + 1)} `;
        if (index)
            await o.press('Add line');
        await o.fill(at + 'item', line.item);
        await o.fill(at + 'amount', line.amount);
        if (line.role)
            await o.fill(at + 'posting role', line.role);
        if (line.account)
            await o.fill(at + 'account number', line.account);
        if (line.months) {
            await o.fill(at + 'cost from', line.from ?? (0, exports.day)(1));
            await o.fill(at + 'number of months', line.months);
        }
    }
    await o.press('Save draft');
    const address = o.address();
    return { address, ...(await (0, three_in_one_js_1.issue)(o)) };
}
/** Money out for one or more office bills, issued and used on them. */
async function pay(o, supplier, name, uses, on = (0, exports.day)(2)) {
    await o.sidebar('Office payment');
    await o.press('New');
    await o.fill('Supplier', supplier);
    await o.fill('Name', name);
    await o.fill('Currency', 'CAD');
    await o.fill('Document date', on);
    await o.fill('Amount', uses.reduce((sum, [, amount]) => sum + Number(amount), 0).toFixed(2));
    await o.press('Save');
    await o.open(name);
    const address = o.address();
    await (0, three_in_one_js_1.issue)(o);
    for (const [document, amount] of uses) {
        await o.press('Show open balances');
        await o.fill('Document', document);
        await o.fill('Amount to apply (CAD)', amount);
        await o.press('Review payment');
        await o.press('Confirm payment application');
    }
    strict_1.default.match(await o.text(), /Balance 0\.00 CAD/u, name + ' is not used up');
    return address;
}
/** A payment taken off its bills and voided, then the bill. */
async function unpaid(o, payment, bill) {
    await o.visit(payment);
    await o.press('Show applied amounts');
    await o.press('Release');
    await o.press('Confirm release of an applied amount');
    await o.visit(payment);
    await (0, three_in_one_js_1.move)(o, 'Void');
    await o.visit(bill);
    await (0, three_in_one_js_1.move)(o, 'Void');
}
const EQUIPMENT = {
    amount: '14400',
    role: 'Fixed asset',
    account: '1500 Equipment (Fixed asset)',
};
/** 5. One bill with both loaders, paid on day 2, both in service from day 1. */
async function twoLoaders(shop) {
    const { o } = shop;
    await (0, three_in_one_js_1.newParty)(o, 'S-1', 'Northern Machines');
    await (0, exports.companyPage)(o);
    const accounts = {
        'Accumulated depreciation: account code': '1590',
        'Depreciation expense: account code': '6200',
        'Gain or loss on disposal: account code': '6900',
    };
    await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set fixed asset accounts', accounts, {});
    const bought = async () => {
        const bill = await officeBill(o, 'Northern Machines', 'Two loaders', (0, exports.day)(1), ['Loader L-1', 'Loader L-2'].map((item) => ({ item, ...EQUIPMENT })));
        strict_1.default.deepEqual(bill.rows.map((row) => [row[0], row.at(-2), row.at(-1)]), [
            ['1500 Equipment', '14400.00', ''],
            ['1500 Equipment', '14400.00', ''],
            ['2000 Accounts payable', '', '28800.00'],
        ], 'two machines are not two lines in the books');
        const paid = await pay(o, 'Northern Machines', 'Loaders paid', [
            [`Two loaders · ${bill.number} · CAD 28800.00`, '28800.00'],
        ]);
        return { bill: bill.address, paid };
    };
    /** The journal entry a person looks up, and its two lines on Equipment. */
    const linesOnEquipment = async () => {
        await (0, exports.companyPage)(o);
        await o.open('General ledger detail');
        // On the first days of January day 1 is of the year before.
        await o.fill('From', (0, exports.day)(1));
        await o.fill('Through', (0, one_day_js_1.dayOfCompany)());
        await o.press('Run report');
        const [, lines] = await o.tables();
        const rows = lines.rows.filter((row) => row.includes('1500'));
        return rows.slice(-2).map((row) => [row[2], row[3]]);
    };
    const inService = async () => {
        for (const [at, [entry, line]] of (await linesOnEquipment()).entries()) {
            await (0, exports.companyPage)(o);
            await (0, owner_clicks_journey_js_1.companyTask)(o, 'Put asset in service', {
                Description: `Loader L-${String(at + 1)}`,
                'Purchase: journal entry number': entry,
                'Purchase: line number of the asset cost': line,
                'In service from (YYYY-MM-DD)': (0, exports.day)(1),
                'Useful life in months': '48',
                'Residual value (for example 100.00)': '0',
            }, {});
        }
    };
    const HAVE = { '1010': '31200.00', '1500': '28800.00', '3000': '-60000.00' };
    const first = await bought();
    strict_1.default.deepEqual(await balances(shop), HAVE);
    await inService();
    // Undo: both out of service, the payment and then the bill voided.
    for (const asset of ['1', '2']) {
        await (0, exports.companyPage)(o);
        const back = {
            'To take back an asset put in service by mistake instead: asset number (leave the rest empty)': asset,
        };
        await (0, owner_clicks_journey_js_1.companyTask)(o, 'Put asset in service', back, {});
    }
    await unpaid(o, first.paid, first.bill);
    strict_1.default.deepEqual(await balances(shop), {
        '1010': '60000.00',
        '3000': '-60000.00',
    });
    await bought();
    await inService();
    strict_1.default.deepEqual(await balances(shop), HAVE);
}
/** 8. The rent and a year of insurance, by Priya; the month's share too. */
async function rentAndInsurance(shop, priya) {
    const { o } = shop;
    await (0, three_in_one_js_1.newParty)(o, 'S-2', 'Yard Lane Rentals');
    await (0, three_in_one_js_1.newParty)(o, 'S-3', 'Harbour Insurance');
    const before = await balances(shop);
    await priya.home();
    const COST = { role: 'Expense' };
    const both = async () => {
        const rent = await officeBill(priya, 'Yard Lane Rentals', 'Rent', (0, exports.day)(2), [
            {
                item: 'Yard rent of the month',
                amount: '850',
                ...COST,
                account: '6050 Rent (Expense)',
            },
        ]);
        const cover = await officeBill(priya, 'Harbour Insurance', 'Insurance', (0, exports.day)(2), [
            {
                item: 'Insurance of 12 months',
                amount: '1440',
                ...COST,
                account: '6000 Operating expenses (Expense)',
                months: '12',
            },
        ]);
        const paid = [
            await pay(priya, 'Yard Lane Rentals', 'Rent paid', [
                [`Rent · ${rent.number} · CAD 850.00`, '850.00'],
            ]),
            await pay(priya, 'Harbour Insurance', 'Insurance paid', [
                [`Insurance · ${cover.number} · CAD 1440.00`, '1440.00'],
            ]),
        ];
        return { bills: [rent.address, cover.address], paid };
    };
    const PAID = {
        ...before,
        '1010': '28910.00',
        '1400': '1440.00',
        '6050': '850.00',
    };
    const first = await both();
    strict_1.default.deepEqual(await balances(shop), PAID);
    for (const at of [0, 1])
        await unpaid(priya, first.paid[at], first.bills[at]);
    strict_1.default.deepEqual(await balances(shop), before);
    await both();
    strict_1.default.deepEqual(await balances(shop), PAID);
}
/** 6. The two machines, and the prices everyone pays from day 1. */
async function machinesAndPrices(shop, hire) {
    const { o } = shop;
    await o.visit(hire);
    await o.press('Show prices');
    const publish = async (rule, shown) => {
        await o.press(`Review ${rule} price`);
        strict_1.default.deepEqual((await o.preview()).rows, [[rule, shown, (0, exports.day)(1)]]);
        await o.press('Confirm price');
    };
    for (const [unit, price] of [
        ['per day', '120'],
        ['per week', '480'],
        ['per 4 weeks (28 days)', '1200'],
    ])
        await o.fill(`Hire price ${unit} (CAD)`, price);
    await o.fill('Hire price applies from', (0, exports.day)(1));
    await publish('Hire price', 'CAD 120.00 per day, CAD 480.00 per week, CAD 1200.00 per 4 weeks (28 days)');
    await o.fill('Hire fee once, at the start (CAD)', '30');
    await o.fill('Hire fee applies from', (0, exports.day)(1));
    await publish('Hire fee', 'CAD 30.00 once, at the start');
}
async function twoMachines({ o }) {
    for (const name of ['L-1', 'L-2']) {
        await o.sidebar('Machines');
        await o.press('New');
        await o.fill('Name', name);
        await o.press('Save');
    }
}
/** A quote of the desk; its address. */
async function quote(theo, name, customer, [from, until], price) {
    await theo.sidebar('Hires');
    await theo.press('New');
    await theo.fill('Name', name);
    await theo.fill('Currency', 'CAD');
    await theo.fill('Customer', customer);
    await theo.fill('Starts at', from);
    await theo.fill('Ends at', until);
    await theo.fill('Agreed price', price);
    await theo.press('Save');
    await theo.sidebar('Hires');
    await theo.open(name);
    return theo.address();
}
/** Theo asks, Nora says yes on her list of approvals, Theo presses again. */
async function approved({ o }, theo, address) {
    await theo.visit(address);
    await theo.press('Approve');
    await theo.press('Ask for approval');
    // SOURCES-MORE-1: what waits is one link; the yes is given on the record.
    await o.home();
    await o.openWaiting();
    await o.approveWaiting('Price and days are fine');
    strict_1.default.match(await o.text(), /Decision recorded\./u);
    await theo.visit(address);
    await (0, three_in_one_js_1.move)(theo, 'Approve');
}
/** The sign-in takes 30 requests in 15 minutes from one address, and four
 * invitations use them up: the page says how long to wait. Those minutes pass
 * on the test's clock. */
const aQuarterLater = ({ f }) => f.pool.query("UPDATE platform.staff_attempts SET window_start=window_start-interval '16 minutes'");
exports.aQuarterLater = aQuarterLater;
/** The desk makes the contract and sends it; the customer reads and signs it
 * on a screen of their own; the desk makes it a contract. */
async function contracted({ f, o, page }, { theo, desk }, address, who) {
    strict_1.default.ok(f.signing);
    await theo.visit(address);
    await theo.reveal('Files');
    await theo.generate();
    // TODAY MISSING: a customer who never signed here is let in by the owner; no
    // box of a role gives that (ROLE-SEND-1, question 1).
    // BUTTON-ACTS-2: one button for all of it, which offers each their own acts.
    await theo.reload();
    await theo.press('Customer access');
    strict_1.default.doesNotMatch(await theo.text(), /Enroll contact/u);
    await o.visit(address);
    await (0, customer_signer_js_1.goToCustomerAccess)(o, 'Enroll contact');
    const access = await (0, customer_signer_js_1.confirmCustomerAccess)(page, 'Attended enrollment link');
    await o.home();
    const browser = await (0, customer_signer_js_1.launchCustomerBrowser)(f.signing);
    f.review.onClose(() => browser.close(), 'the customer’s browser');
    const customer = await (0, customer_signer_js_1.customerSigner)(browser, f.signing);
    await customer.enroll(access.link);
    await theo.visit(address);
    strict_1.default.match(await (0, customer_signer_js_1.goToCustomerAccess)(theo, 'Ask to sign'), /Send for signature · Hire contract\.pdf/u);
    const invited = await (0, customer_signer_js_1.confirmCustomerAccess)(desk, 'Customer invitation');
    await customer.open(invited.link, 'Send for signature');
    await customer.read();
    strict_1.default.match((await customer.sign(who)).signed, /^Signed v1 on /u);
    await browser.close();
    await theo.visit(address);
    await (0, three_in_one_js_1.move)(theo, 'Contract');
    strict_1.default.match(await theo.text(), new RegExp(`Customer access sign · .* To ${who} `, 'u'));
}
/** What day 2 presses on the hire: a booking begins no earlier than now. */
const onDayTwo = (shop, run) => (0, three_in_one_js_1.bookingClockBack)(shop, 48, run);
const hold = (theo, from, until) => (0, three_in_one_js_1.task)(theo, 'Hold Machines', {
    Start: from,
    End: until,
    'Which Machines': 'L-1',
});
/** 9, the end of it: L-1 is booked for the one, refused to the other. */
async function bookedOnce(shop, { theo }, first, other) {
    const before = await balances(shop);
    await onDayTwo(shop, async () => {
        const book = async () => {
            await theo.visit(first);
            await hold(theo, `${(0, exports.day)(3)}T09:00`, `${(0, exports.day)(5)}T09:00`);
            await (0, three_in_one_js_1.task)(theo, 'Confirm Machines');
        };
        /** The other hire asks for L-1 on day 4; what its page says. */
        const alsoAsked = async () => {
            await theo.visit(other);
            await theo.press('Hold Machines');
            await theo.fill('Start', `${(0, exports.day)(4)}T09:00`);
            await theo.fill('End', `${(0, exports.day)(5)}T09:00`);
            await theo.fill('Which Machines', 'L-1');
            await theo.press('Review Hold Machines');
            const read = await theo.text();
            if (TAKEN.test(read))
                return read;
            await theo.press('Confirm Hold Machines');
            return theo.text();
        };
        await book();
        strict_1.default.match(await alsoAsked(), TAKEN);
        // Undo: the booking is cancelled, and L-1 is free: the other gets it.
        await theo.visit(first);
        await (0, three_in_one_js_1.task)(theo, 'Cancel Machines');
        strict_1.default.match(await alsoAsked(), /Hold Machines: done/u);
        await theo.visit(other);
        await (0, three_in_one_js_1.task)(theo, 'Cancel Machines');
        await book();
        strict_1.default.match(await alsoAsked(), TAKEN);
    });
    strict_1.default.deepEqual(await balances(shop), before, 'a booking is in the books');
}
const TAKEN = /L-1 is not available: booked \S+ 09:00 to \S+ 09:00 by Hires H-1\./u;
/** 10. 400.00 of Aldo, held against the hire; then L-1 goes out at nine. */
async function deposit(shop, { theo, desk }, hire) {
    const before = await balances(shop);
    /** Money in or held, on its form, with day 3 on it. */
    const paper = async (list, name, heldFor) => {
        await (0, three_in_one_js_1.ownList)(theo, list);
        await theo.press('New');
        await theo.fill('Customer', 'Aldo Reyes');
        if (heldFor)
            await theo.fill('Held for', heldFor);
        await theo.fill('Name', name);
        await theo.fill('Currency', 'CAD');
        await theo.fill('Document date', (0, exports.day)(3));
        await theo.fill('Amount', '400');
        await theo.press('Save');
        await theo.open(name);
        return theo.address();
    };
    const taken = async () => {
        const money = await paper('Customer payments', 'Deposit of Aldo');
        const { number } = await (0, three_in_one_js_1.issue)(theo);
        const held = await paper('Deposits held', 'Deposit for H-1', 'H-1');
        await (0, three_in_one_js_1.issueFrom)(theo, desk, `Deposit of Aldo · ${number}`);
        return { money, held };
    };
    // Held money stands on 2500 (owner's ruling), the text says 2300.
    const HELD = { ...before, '1050': '400.00', '2500': '-400.00' };
    const first = await taken();
    strict_1.default.deepEqual(await balances(shop), HELD);
    // Undo: the hold released and voided, then the receipt.
    await theo.visit(first.money);
    await theo.press('Show held amounts');
    await theo.press('Release');
    await theo.press('Confirm release of an applied amount');
    for (const paperOf of [first.held, first.money]) {
        await theo.visit(paperOf);
        await (0, three_in_one_js_1.move)(theo, 'Void');
    }
    strict_1.default.deepEqual(await balances(shop), before);
    await taken();
    strict_1.default.deepEqual(await balances(shop), HELD);
    await (0, three_in_one_js_1.bookingClockBack)(shop, 0, async () => {
        await theo.visit(hire);
        await (0, three_in_one_js_1.task)(theo, 'Hand over Machines', {
            'When it was handed over': `${(0, exports.day)(3)}T09:00`,
            Note: 'Handed over at nine',
        });
    });
    await theo.visit(hire);
    strict_1.default.match(await theo.text(), /400\.00/u);
}
/** 7. A job is Draft, then Open, then Closed. */
async function trialJob(shop) {
    const { o } = shop;
    const before = await balances(shop);
    await o.sidebar('Jobs');
    await o.press('New');
    await o.fill('Name', 'Trial');
    await o.fill('Currency', 'CAD');
    await o.choose('Location', 'Main', 'Main store');
    await o.choose('Customer', 'Casey', 'Casey Lund');
    await o.fill('Line 1 description', 'New fuel pump');
    await o.fill('Line 1 quantity', '1');
    await o.fill('Line 1 charge', '88');
    await o.choose('Line 1 product', 'Fuel', 'Fuel pump');
    await o.press('Save draft');
    const stands = async (stage) => strict_1.default.match(await o.text(), new RegExp(`Current ${stage}\\b`, 'u'));
    await stands('Draft');
    await (0, three_in_one_js_1.move)(o, 'Open');
    await stands('Open');
    await (0, three_in_one_js_1.move)(o, 'Close');
    await stands('Closed');
    strict_1.default.deepEqual(await balances(shop), before);
}
/** 8, its end: the 120.00 of a month can be booked from its last day on. Most
 * days that has not come, and the page says so; nothing is booked here. */
async function monthNotOver(shop, priya) {
    const REVIEW = 'Review Book the months that are due';
    const before = await balances(shop);
    const last = new Date(`${(0, exports.day)(1)}T00:00Z`);
    last.setUTCMonth(last.getUTCMonth() + 1, 0);
    await priya.home();
    await (0, exports.companyPage)(priya);
    if (last.toISOString().slice(0, 10) <= (0, exports.day)(4)) {
        await priya.press(REVIEW);
        strict_1.default.match((await priya.preview()).summary, /\(1 of 12\): 120\.00\./u);
    }
    else
        strict_1.default.match(await priya.pressRefused(REVIEW), /No month is due to be booked now\. A month can be booked from its last day\./u);
    await priya.home();
    strict_1.default.deepEqual(await balances(shop), before);
}
