"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LAST = exports.MONTH = exports.on = void 0;
exports.theMonth = theMonth;
exports.hiresBilled = hiresBilled;
exports.whatEachEarned = whatEachEarned;
exports.budgetEntered = budgetEntered;
exports.againstBudget = againstBudget;
exports.budgetCompared = budgetCompared;
exports.monthOfInsurance = monthOfInsurance;
exports.depreciated = depreciated;
exports.monthClosed = monthClosed;
/**
 * FORTY-AGAIN-1: tasks 37, 38 and 40 of the forty, by clicking in the real
 * sign-in, in the company of the first ten: the last month that is over is
 * lived, reported by machine, held against its budget and closed. The amounts
 * are the text's for the loaders, the hires, the rent and the insurance.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const forty_again_design_js_1 = require("./forty-again-design.js");
const forty_again_ten_js_1 = require("./forty-again-ten.js");
const owner_clicks_journey_js_1 = require("./owner-clicks-journey.js");
const one_day_js_1 = require("./one-day.js");
const three_in_one_js_1 = require("./three-in-one.js");
const FIRST = (() => {
    const d = new Date(`${(0, one_day_js_1.dayOfCompany)()}T00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - 1, 1);
    return d;
})();
/** Day `n` of the last month that is over, as a date. */
const on = (n) => new Date(FIRST.getTime() + (n - 1) * 86_400_000).toISOString().slice(0, 10);
exports.on = on;
exports.MONTH = (0, exports.on)(1).slice(0, 7);
/** Its last day. */
exports.LAST = (() => {
    const d = new Date(FIRST);
    d.setUTCMonth(d.getUTCMonth() + 1, 0);
    return d.toISOString().slice(0, 10);
})();
/** The accounts on the last day of that month. */
const books = (shop) => (0, forty_again_ten_js_1.balances)(shop, exports.LAST);
/** The books of the month: the owner's money, the loaders, rent, insurance. */
async function theMonth(shop) {
    const { o } = shop;
    await (0, owner_clicks_journey_js_1.clickFirstLocation)(o);
    await (0, forty_again_ten_js_1.companyPage)(o);
    const company = o.record();
    const start = { 'Books start (YYYY-MM-DD)': (0, exports.on)(1) };
    await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set books start', start, start);
    await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up chart', owner_clicks_journey_js_1.STARTER_CHART, owner_clicks_journey_js_1.STARTER_CHART);
    const put = (code, kind, name, off = false) => {
        const values = {
            'Account code': code,
            'Kind (a core role name, such as cash)': kind,
            Name: name,
            'Active (yes or no)': off ? 'no' : 'yes',
            ...(off && {
                'Current name (empty for a new code)': name,
                'Currently active (yes or no; empty for a new code)': 'yes',
            }),
        };
        return (0, owner_clicks_journey_js_1.companyTask)(o, 'Put account', values, values);
    };
    await put('1000', 'cash', 'Cash on hand', true);
    await put('1590', 'accumulated_depreciation', 'Accumulated depreciation');
    await put('6200', 'expense', 'Depreciation');
    const accounts = {
        'Accumulated depreciation: account code': '1590',
        'Depreciation expense: account code': '6200',
        'Gain or loss on disposal: account code': '6900',
    };
    await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set fixed asset accounts', accounts, {});
    for (const [number, name] of [
        ['S-1', 'Northern Machines'],
        ['S-2', 'Yard Lane Rentals'],
        ['S-3', 'Harbour Insurance'],
        ['C-1', 'Aldo Reyes'],
        ['C-2', 'Tamsin Howe'],
        ['C-5', 'Brightwater Farm'],
    ])
        await (0, three_in_one_js_1.newParty)(o, number, name);
    await o.sidebar('Books');
    await o.press('New');
    await o.fill('Currency (CAD, USD, EUR)', 'CAD');
    await o.fill('Date', (0, exports.on)(1));
    await o.fill('Memo', 'The owner puts money in');
    await o.press('Add line');
    for (const [at, code, side] of [
        ['Line 1 ', '1010', 'Debit'],
        ['Line 2 ', '3000', 'Credit'],
    ]) {
        await o.fill(at + 'account code', code);
        await o.fill(at + 'side', side);
        await o.fill(at + 'amount', '60000');
    }
    await o.press('Save draft');
    await o.press('Mark ready');
    await o.press('Post');
    await o.press('Confirm Post');
    const bills = [
        [
            'Northern Machines',
            'Two loaders',
            ['Loader L-1', 'Loader L-2'].map((item) => ({
                item,
                amount: '14400',
                role: 'Fixed asset',
                account: '1500 Equipment (Fixed asset)',
            })),
            '28800.00',
            (0, exports.on)(1),
        ],
        [
            'Yard Lane Rentals',
            'Rent',
            [
                {
                    item: 'Yard rent',
                    amount: '850',
                    role: 'Expense',
                    account: '6000 Operating expenses (Expense)',
                },
            ],
            '850.00',
            (0, exports.on)(2),
        ],
        [
            'Harbour Insurance',
            'Insurance',
            [
                {
                    item: 'Insurance of 12 months',
                    amount: '1440',
                    role: 'Expense',
                    account: '6000 Operating expenses (Expense)',
                    months: '12',
                    from: (0, exports.on)(1),
                },
            ],
            '1440.00',
            (0, exports.on)(2),
        ],
    ];
    for (const [supplier, name, lines, amount, day] of bills) {
        const { number } = await (0, forty_again_ten_js_1.officeBill)(o, supplier, name, day, lines);
        await (0, forty_again_ten_js_1.pay)(o, supplier, name + ' paid', [[`${name} · ${number} · CAD ${amount}`, amount]], (0, exports.on)(2));
    }
    return company;
}
/** What the desk billed: 270.00 and 270.00 for L-1, 1,230.00 for L-2. */
async function hiresBilled(theo) {
    for (const [customer, machine, amount, day] of [
        ['Aldo Reyes', 'L-1', '270', 5],
        ['Tamsin Howe', 'L-1', '270', 11],
        ['Brightwater Farm', 'L-2', '1230', 17],
    ]) {
        await theo.sidebar('Hire invoice');
        await theo.press('New');
        await theo.fill('Name', `Hire of ${machine}, ${customer}`);
        await theo.fill('Currency', 'CAD');
        await theo.fill('Document date', (0, exports.on)(day));
        await theo.fill('Machine', machine);
        await theo.choose('Customer', customer.split(' ')[0], customer);
        await theo.fill('Line 1 item', `Hire of ${machine}`);
        await theo.fill('Line 1 amount', amount);
        await theo.press('Save draft');
        await (0, three_in_one_js_1.issue)(theo);
    }
}
/** 37. L-1 540.00 and L-2 1,230.00, with bars; a figure opens its invoices. */
async function whatEachEarned({ o, page }) {
    await o.sidebar('Hire invoice');
    await o.press(forty_again_design_js_1.EARNED);
    await o.fill('From', (0, exports.on)(1));
    await o.fill('Before', dayAfter(exports.LAST));
    await o.press('Apply filters');
    const [table] = await o.tables();
    strict_1.default.deepEqual(table.rows.map((row) => row.map((cell) => cell.replace(/ .*$/u, ''))), [
        ['l-1', 'CAD', '540.00'],
        ['l-2', 'CAD', '1,230.00'],
    ]);
    strict_1.default.match(await o.text(), /All groups CAD 1,770\.00/u);
    strict_1.default.match((await page.locator('[data-report-chart]').first().innerText()).replace(/\s+/gu, ' '), /l-2 1,230\.00 l-1 540\.00/u);
    await o.press('540.00');
    const opened = await o.text();
    strict_1.default.match(opened, /Aldo Reyes/u);
    strict_1.default.match(opened, /Tamsin Howe/u);
    strict_1.default.doesNotMatch(opened, /Brightwater/u);
}
const dayAfter = (day) => new Date(Date.parse(`${day}T00:00Z`) + 86_400_000).toISOString().slice(0, 10);
/** 38, day 1: income, cost of sales and operating expenses of the month. */
async function budgetEntered({ o }) {
    for (const [account, amount] of [
        ['4000', '5500'],
        ['5000', '500'],
        ['6000', '1000'],
    ]) {
        await o.sidebar('Budget row');
        await o.press('New');
        await o.fill('Account', account);
        await o.fill('Month', (0, exports.on)(1));
        await o.fill('Amount CAD', amount);
        await o.press('Save');
    }
}
/** The result of the month beside its budget: line, amount, budget and what
 * lies between them. */
async function againstBudget({ o }) {
    await (0, forty_again_ten_js_1.companyPage)(o);
    await o.open('Income statement');
    await o.fill('Through', exports.LAST);
    await o.fill('From', (0, exports.on)(1));
    await o.press('Run report');
    const [, result] = await o.tables();
    return Object.fromEntries(result.rows.map((row) => [row[1], row.slice(2, 5)]));
}
/** 38. The three groups and the result; a changed row moves only the budget. */
async function budgetCompared(shop) {
    const { o } = shop;
    const before = await books(shop);
    const SEEN = {
        Income: ['1770.00', '5500.00', '-3730.00, less income than budgeted'],
        'Cost of sales': ['0.00', '500.00', '500.00 under budget'],
        'Gross result': ['1770.00', '5000.00', '-3230.00, worse than budgeted'],
        // 850.00 of rent, 120.00 of insurance and 600.00 of depreciation.
        'Operating expenses': ['1570.00', '1000.00'],
        Result: ['200.00', '4000.00'],
    };
    const shown = await againstBudget(shop);
    for (const [line, expected] of Object.entries(SEEN))
        strict_1.default.deepEqual(shown[line]?.slice(0, expected.length), expected, line);
    strict_1.default.match(shown['Operating expenses'][2], /^570\.00 over budget/u);
    strict_1.default.match(shown.Result[2], /^-3800\.00, worse than budgeted/u);
    // Undo: another figure for the expenses; the books do not move.
    const change = async (amount) => {
        await o.sidebar('Budget row');
        await o.openRow('6000');
        await o.press('Edit');
        await o.fill('Amount CAD', amount);
        await o.press('Save');
    };
    await change('1200');
    strict_1.default.deepEqual((await againstBudget(shop))['Operating expenses'].slice(0, 2), ['1570.00', '1200.00']);
    await change('1000');
    strict_1.default.deepEqual(await books(shop), before);
}
/** 8, day 31: the office books 120.00 of the insurance; taken back; again. */
async function monthOfInsurance(shop, priya) {
    const { o } = shop;
    const before = await books(shop);
    const BOOK = 'Book the months that are due';
    const booked = async () => {
        await (0, forty_again_ten_js_1.companyPage)(priya);
        await priya.press('Review ' + BOOK);
        strict_1.default.match((await priya.preview()).summary, /\(1 of 12\): 120\.00\./u);
        await priya.press('Confirm ' + BOOK);
        strict_1.default.equal((await books(shop))['1400'], '1320.00');
    };
    await booked();
    await (0, forty_again_ten_js_1.companyPage)(o);
    await o.press('Review Reverse last recognition');
    await o.press('Confirm Reverse last recognition');
    strict_1.default.deepEqual(await books(shop), before);
    await booked();
}
/** 5 and 40: both loaders in service from day 1, and their month: 600.00. */
async function depreciated(shop) {
    const { o } = shop;
    await (0, forty_again_ten_js_1.companyPage)(o);
    await o.open('General ledger detail');
    // The page fills "From" with the first day of the running year: in January
    // that is after the month that is over.
    await o.fill('From', (0, exports.on)(1));
    await o.fill('Through', exports.LAST);
    await o.press('Run report');
    const [, lines] = await o.tables();
    const bought = lines.rows.filter((row) => row.includes('1500'));
    strict_1.default.equal(bought.length, 2);
    for (const [at, row] of bought.entries()) {
        await (0, forty_again_ten_js_1.companyPage)(o);
        await (0, owner_clicks_journey_js_1.companyTask)(o, 'Put asset in service', {
            Description: `Loader L-${String(at + 1)}`,
            'Purchase: journal entry number': row[2],
            'Purchase: line number of the asset cost': row[3],
            'In service from (YYYY-MM-DD)': (0, exports.on)(1),
            'Useful life in months': '48',
            'Residual value (for example 100.00)': '0',
        }, {});
    }
    await run(o);
    strict_1.default.equal((await books(shop))['1590'], '-600.00');
}
const run = async (o, asset) => {
    await (0, forty_again_ten_js_1.companyPage)(o);
    await (0, owner_clicks_journey_js_1.companyTask)(o, 'Depreciate fixed assets', {
        'Month (YYYY-MM)': exports.MONTH,
        ...(asset && {
            'To undo that month for one asset instead: asset number': asset,
        }),
    }, {});
};
/** 40. Read, closed, a late bill refused; reopened, one machine's month taken
 * back and run again, and closed. */
async function monthClosed(shop) {
    const { o } = shop;
    await (0, forty_again_ten_js_1.companyPage)(o);
    await o.open('Balance sheet');
    await o.fill('As at', exports.LAST);
    // In January the page fills this too with a day after the one asked for.
    await o.fill('Compare with the day before', (0, exports.on)(1));
    await o.press('Run report');
    const [, check] = await o.tables();
    const line = (name) => check.rows.find((row) => row[1] === name);
    // 28,910.00, 1,770.00, 1,320.00 and 28,200.00 are 60,000.00 and 200.00.
    strict_1.default.equal(line('Assets')?.[2], '60200.00');
    strict_1.default.equal(line('Liabilities and equity')?.[2], '60200.00');
    strict_1.default.equal(line('Difference')?.at(-1), 'Balanced');
    const close = async (closedNow) => {
        await (0, forty_again_ten_js_1.companyPage)(o);
        const through = {
            'Close books through (YYYY-MM-DD)': exports.LAST,
            ...(closedNow && {
                'Books closed through now (empty if never closed)': closedNow,
            }),
        };
        await (0, owner_clicks_journey_js_1.companyTask)(o, 'Close books through', through, through);
    };
    await close();
    await o.sidebar('Office bill');
    await o.press('New');
    await o.fill('Name', 'Late');
    await o.fill('Currency', 'CAD');
    await o.fill('Document date', exports.LAST);
    await o.choose('Supplier', 'Yard', 'Yard Lane Rentals');
    await o.fill('Line 1 item', 'Late');
    await o.fill('Line 1 amount', '10');
    await o.fill('Line 1 posting role', 'Expense');
    await o.fill('Line 1 account number', '6000 Operating expenses (Expense)');
    await o.press('Save draft');
    const late = o.address();
    const refused = async () => {
        await o.visit(late);
        strict_1.default.match(await o.pressRefused('Issue'), /The books are closed through \d+ \w+ \d{4}\. Use a later date, or ask who may reopen them\./u);
        await o.home();
    };
    const end = await books(shop);
    await refused();
    // Undo: opened again with a reason, 300.00 of one machine back, run again.
    await (0, forty_again_ten_js_1.companyPage)(o);
    await (0, owner_clicks_journey_js_1.companyTask)(o, 'Reopen books to', {
        'Reopen books to (YYYY-MM-DD)': dayBefore((0, exports.on)(1)),
        'Books closed through now': exports.LAST,
        Reason: 'The month of loader L-1 again',
    }, {});
    await run(o, '1');
    strict_1.default.equal((await books(shop))['1590'], '-300.00');
    await run(o);
    strict_1.default.deepEqual(await books(shop), end);
    await close(dayBefore((0, exports.on)(1)));
    await refused();
    return end;
}
const dayBefore = (day) => new Date(Date.parse(`${day}T00:00Z`) - 86_400_000).toISOString().slice(0, 10);
