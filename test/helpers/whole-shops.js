"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.APPLIANCE_SHOP = exports.RENTAL_SHOP = exports.LONG = exports.CONTRACT = void 0;
exports.countHands = countHands;
exports.hireClock = hireClock;
exports.buyGoods = buyGoods;
exports.receiveGoods = receiveGoods;
exports.startBooks = startBooks;
const strict_1 = __importDefault(require("node:assert/strict"));
const owner_clicks_designs_js_1 = require("./owner-clicks-designs.js");
const owner_clicks_contract_js_1 = require("./owner-clicks-contract.js");
const owner_clicks_journey_js_1 = require("./owner-clicks-journey.js");
const three_in_one_js_1 = require("./three-in-one.js");
const owner_clicks_rental_designs_js_1 = require("./owner-clicks-rental-designs.js");
const owner_clicks_purchase_designs_js_1 = require("./owner-clicks-purchase-designs.js");
const owner_clicks_repair_js_1 = require("./owner-clicks-repair.js");
const owner_clicks_js_1 = require("./owner-clicks.js");
const SUPPLY = owner_clicks_purchase_designs_js_1.SUPPLY_DESIGNS.filter((design) => design.kind === 'record');
/**
 * Counts every click, tick, typed field and picked option the test's browser
 * pages are given, whichever helper gives them. Passkey prompts are answered
 * by a virtual device and are not counted.
 */
function countHands(page) {
    const total = { clicks: 0, entries: 0 };
    const proto = Object.getPrototypeOf(page.locator('html'));
    const kept = [];
    for (const [name, what] of [
        ['click', 'clicks'],
        ['check', 'clicks'],
        ['fill', 'entries'],
        ['selectOption', 'entries'],
    ]) {
        const real = proto[name];
        kept.push([name, real]);
        proto[name] = function (...given) {
            total[what]++;
            return real.apply(this, given);
        };
    }
    return {
        total,
        stop() {
            for (const [name, real] of kept)
                proto[name] = real;
        },
    };
}
/** Every read of "now" that a hire, its charge and its invoice share takes. */
const HIRE_CLOCKS = [
    'billing_quote_terms',
    'billing_quote_terms_page',
    'booking_owner_live',
    'booking_owner_usage',
    'booking_owner_page',
];
/**
 * FIXTURE: nobody can wait five weeks. The clock of the booking engine and of
 * a charge review is set ahead, in the database only, and keeps running; what a
 * person sees and types is not touched. The same reads as proof-world.ts. So is
 * the books' "today", in every ledger function that asks for it (16 of them):
 * the guard that refuses a document dated ahead and the trial balance are among
 * them. Stock is not moved: it is recorded on the real day. The clock only goes
 * forward: a price is found from the day it was published on, and stock is
 * recorded in the order it moves.
 */
async function hireClock(pool) {
    const { rows } = await pool.query(`SELECT pg_get_functiondef(p.oid) AS sql
       FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE (n.nspname='north_star_internal' AND p.proname='booking_now')
         OR (n.nspname='platform' AND p.proname = ANY($1))
         OR (n.nspname IN ('platform','north_star_internal') AND p.prokind='f'
             AND p.prosrc ~ 'ledger_business_day\\(\\s*company\\s*,\\s*(statement|clock)_timestamp')`, [HIRE_CLOCKS]);
    strict_1.default.ok(rows.length > HIRE_CLOCKS.length, 'the clocks were not found');
    const back = async () => {
        for (const { sql } of rows)
            await pool.query(sql);
    };
    return {
        /** `hours` ahead of the real time, from this moment on. */
        async ahead(hours) {
            const now = `(clock_timestamp() + interval '${String(hours)} hours')`;
            for (const { sql } of rows) {
                const own = sql.includes('FUNCTION north_star_internal.booking_now()')
                    ? sql.replace(/AS (\$\w*\$)[\s\S]*\1/u, `AS $1 SELECT ${now} $1`)
                    : sql.replace(HIRE_CLOCKS.some((name) => sql.includes(`platform.${name}(`))
                        ? /statement_timestamp\(\)/gu
                        : /(?<=ledger_business_day\(\s*company\s*,\s*)(?:statement|clock)_timestamp\(\)/gu, now);
                strict_1.default.notEqual(own, sql, sql.slice(0, 120));
                await pool.query(own);
            }
        },
        back,
    };
}
/** Several goods bought on one request and received on one arrival. */
async function buyGoods(o, name, goods, 
/** Received at, as typed. */
receivedAt) {
    const lines = goods.map((one, index) => ({
        ...one,
        at: `Line ${String(index + 1)}`,
        words: `Goods ${String(index + 1)} of ${name}`,
        search: one.item.split(' ')[0],
        amount: (Number(one.quantity) * Number(one.cost)).toFixed(2),
    }));
    await o.sidebar('Source requests');
    await o.press('New');
    await o.fill('Name', name);
    await o.fill('Currency', 'CAD');
    await o.choose('Location', 'North', 'North depot');
    await o.choose('Supplier', 'Supplier', 'Supplier A');
    for (const line of lines) {
        if (line !== lines[0])
            await o.press('Add line');
        await o.fill(`${line.at} description`, line.words);
        await o.fill(`${line.at} requested`, line.quantity);
        await o.fill(`${line.at} unit`, 'EA');
        await o.fill(`${line.at} unit rate`, line.cost);
        await o.fill(`${line.at} amount`, line.amount);
        await o.choose(`${line.at} product`, line.search, line.item);
    }
    await o.press('Save draft');
    await (0, three_in_one_js_1.move)(o, 'Open');
    await receiveGoods(o, name, lines, receivedAt);
}
/** What was ordered on `order` arrives, line by line, at its cost. */
async function receiveGoods(o, order, lines, receivedAt) {
    await o.sidebar('Arrivals');
    await o.press('New');
    await o.fill('Name', 'Delivery of ' + order);
    await o.fill('Currency', 'CAD');
    await o.fill('Received at', receivedAt);
    await o.choose('Location', 'North', 'North depot');
    await o.choose('Source', order.split(' ')[0], order);
    for (const [index, line] of lines.entries()) {
        const at = `Line ${String(index + 1)}`;
        if (index)
            await o.press('Add line');
        await o.fill(`${at} description`, line.words);
        await o.fill(`${at} arrived`, line.quantity);
        await o.fill(`${at} unit cost`, line.cost);
        await o.fill(`${at} unit`, 'EA');
        await o.choose(`${at} product`, line.item.split(' ')[0], line.item);
        await o.choose(`${at} stock location`, 'North', 'North depot');
        await o.choose(`${at} origin`, line.words.split(' ')[0], (0, owner_clicks_js_1.lineOf)(line.words));
    }
    await o.press('Save draft');
    await (0, three_in_one_js_1.move)(o, 'Mark ready');
    await o.press('Receive stock');
    const { rows } = await o.preview();
    await o.press('Confirm Receive stock');
    strict_1.default.match(await o.text(), /Receive stock complete\./u);
    return rows;
}
/** The books, the chart and the accounts each stock action posts to. */
async function startBooks(o, actions) {
    await (0, owner_clicks_contract_js_1.clickBooks)(o);
    for (const [action, cost] of actions)
        await (0, owner_clicks_journey_js_1.companyTask)(o, 'Set up stock accounting', ...(0, owner_clicks_journey_js_1.stockAccounting)(action, cost));
}
const said = (text) => text.replaceAll('Visit', 'Rentals').replaceAll('Tool', 'Machines');
exports.CONTRACT = 'Rental contract';
const CONSENT = 'I agree to the terms of this rental contract.';
/** The booked record's own answers, where the hire shop's differ. */
const HIRE_WORDS = {
    'Amount 1 name (optional)': 'Price per day',
    'Amount 2 name (optional)': 'Price per week',
    'Document name': exports.CONTRACT,
    'Text printed under the name': 'We hire out what is named here at these prices.',
    'Fields to print, one name on each line': 'Name\nCurrency\nStarts at\nEnds at\nPrice per day\nPrice per week\nPrice per 28 days',
    'Consent title': 'Rental contract consent',
    [owner_clicks_contract_js_1.VISIT_DESIGN.fields.at(-1)[0]]: CONSENT,
};
exports.LONG = 'per 4 weeks (28 days)';
const DECIMAL = 'Decimal (up to 20 whole digits and 9 decimal places)';
/** One form: quote, approval, contract to sign, stock and exchange. */
const RENTALS = {
    ...owner_clicks_contract_js_1.VISIT_DESIGN,
    entry: 'Rentals',
    name: 'Machines',
    title: 'Machines and Rentals: new record types and 17 more changes',
    fields: [
        ...owner_clicks_contract_js_1.VISIT_DESIGN.fields.map(([label, value]) => [label, HIRE_WORDS[label] ?? said(value)]),
        ['Amount 3 name (optional)', 'Price per 28 days'],
    ],
    ticks: [
        'The booked one can be exchanged for another while the booking goes on',
    ],
    says: owner_clicks_contract_js_1.VISIT_DESIGN.says.map((text) => said(text).replace('Agreed price, Deposit', 'Price per day, Price per week, Price per 28 days')),
};
/** Day, week and 28 days in one rule, billed as the form proposes. */
const RATES = {
    ...owner_clicks_rental_designs_js_1.TIME_RATES_DESIGN,
    section: 'Price rule for Rentals',
    fields: owner_clicks_rental_designs_js_1.TIME_RATES_DESIGN.fields.map(([label, value]) => [
        label,
        label === 'The price is' ? 'per day' : value,
    ]),
    ticks: ['Also per week', `Also ${exports.LONG}`],
    says: [
        'When it is billed: at least every 28 days, and as soon as the 28-day price is reached.',
    ],
};
/** Work on one of the shop's own machines: parts, clocked time, its cost. */
const REPAIRS = {
    name: 'Repairs',
    title: 'Repairs: new record type and 10 more changes',
    header: { type: 'Machines', name: 'Machine' },
    lines: 'Parts',
    value: 'Quantity',
    valueType: DECIMAL,
    line: { type: 'Item', name: 'Product' },
    boxes: ['People clock in and out on each record'],
    stock: 'Plan outgoing stock · Take at moving average cost',
    stockBoxes: ['Record the cost of taken stock on each record'],
};
/** What the hire shop's owner makes, in this order. */
exports.RENTAL_SHOP = [
    RENTALS,
    RATES,
    owner_clicks_rental_designs_js_1.RENTAL_DESIGNS[3],
    ...SUPPLY,
    { ...REPAIRS, kind: 'record', entry: 'Repairs' },
];
/** A job quoted line by line, opened when agreed, billed and paid. */
const SERVICE_JOBS = {
    ...owner_clicks_repair_js_1.JOB_DESIGN,
    name: 'Service jobs',
    title: 'Service jobs and 3 more: new record types and 23 more changes',
    // No "Opening a record needs an approval": an owner who works alone could
    // never open a job (the record names the way out).
    stockBoxes: ['Record the cost of taken stock on each record'],
    invoice: {
        ...owner_clicks_repair_js_1.JOB_DESIGN.invoice,
        name: 'Service invoice',
        prefix: 'SI',
        // Without them a quote nobody accepted can be billed.
        stages: ['Open', 'Closed'],
        payment: {
            name: 'Customer payment',
            prefix: 'CP',
            application: 'Payment allocation',
        },
    },
};
const VISITS = {
    ...owner_clicks_rental_designs_js_1.BOOKED_RECORD_DESIGN,
    entry: 'Visits',
    name: 'Technicians',
    title: 'Technicians and Visits: new record types and 5 more changes',
    fields: [
        ['Booking record name', 'Visits'],
        ['Customer record type', 'Party'],
        ['Customer link name', 'Customer'],
        ['Name of what is booked', 'Technicians'],
    ],
    says: ['One of them cannot be booked twice for the same time.'],
};
/** What a job is short of is ordered from its own page. */
const ORDERED_FOR_JOBS = 'Order what a record is short of: added';
exports.APPLIANCE_SHOP = [
    ...SUPPLY,
    { ...SERVICE_JOBS, kind: 'record', entry: 'Service jobs' },
    VISITS,
    {
        kind: 'clicked',
        async click(o) {
            await (0, owner_clicks_designs_js_1.openBuilder)(o);
            await o.reveal('Add to Service jobs');
            const form = o
                .form('Preview additions')
                .filter({ has: o.valued('previewLabel', 'Service jobs') });
            await o.fill('Order what its lines are short of on', 'Source requests', form);
            await o.press('Preview additions');
            return (0, owner_clicks_designs_js_1.saveAndSend)(o, 'Order what a record is short of', ORDERED_FOR_JOBS, /^Order what a record is short of: added/u);
        },
    },
];
