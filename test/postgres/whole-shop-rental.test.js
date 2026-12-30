"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-3 (estimate 1068 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const customer_signer_js_1 = require("../helpers/customer-signer.js");
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_contract_js_1 = require("../helpers/owner-clicks-contract.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const whole_shops_run_js_1 = require("../helpers/whole-shops-run.js");
const whole_shops_js_1 = require("../helpers/whole-shops.js");
/**
 * WHOLE-SHOPS-1, the hire business, one company and one journey: the owner
 * alone, from a blank company, on the deployed sign-in, sets everything up on
 * Customize and runs one hire from the quote to balanced books. The amounts
 * were written down first (docs/execution/packets/WHOLE-SHOPS-1-list.md).
 *
 * Not done by a person: the hosting company's two steps, the passkeys, the
 * virus scanner's stand-in, and the clock: the booking engine, the charge
 * review and the day of the books are set ahead (`hireClock`), because nobody
 * can wait 33 days. Stock is recorded on the real day.
 * Machines are a test case only (rule 17).
 */
const [ONE, TWO] = ['Loader 1', 'Loader 2'];
const HIRE = 'Rental 1';
const DAY = 24;
const PRICES = [
    ['per day', '100'],
    ['per week', '400'],
    [whole_shops_js_1.LONG, '1000'],
];
(0, node_test_1.default)('an owner alone sets up a hire business and runs one hire, with a repair, to balanced books', whole_shops_run_js_1.SHOP_LIMIT, async (t) => {
    await (0, whole_shops_run_js_1.wholeShop)(t, { designs: whole_shops_js_1.RENTAL_SHOP, signing: true }, async (company) => {
        const { f, o, page, mark } = company;
        strict_1.default.ok(f.signing);
        // ---- Set-up, the rest: books, places, goods, people, machines.
        await (0, whole_shops_js_1.startBooks)(o, [
            ['Receive stock (Arrivals)'],
            ['Take from stock (Repairs parts slip)', '5000'],
        ]);
        await (0, three_in_one_js_1.newItem)(o, { sku: 'LOADER', name: 'Compact loader' });
        await (0, three_in_one_js_1.newItem)(o, { sku: 'FILTER', name: 'Oil filter' });
        for (const [number, name] of [
            ['S-01', 'Supplier A'],
            ['C-01', 'Customer A'],
            ['W-01', 'Pilot owner'],
        ])
            await (0, three_in_one_js_1.newParty)(o, number, name);
        // The first requests may be spent: asking twice for a list is enough.
        await (0, whole_shops_run_js_1.waitToDecide)(t, f, 2);
        await (0, whole_shops_run_js_1.linkOwnContact)(company);
        await o.sidebar('Locations');
        await o.press('New');
        await o.fill('Code', 'OUT');
        await o.fill('Name', three_in_one_js_1.OUT);
        await o.fill('Type', 'Warehouse');
        await o.press('Save');
        mark('books, items, contacts and places');
        // Two machines at 12,000.00 and four filters at 18.50 = 24,074.00.
        await (0, whole_shops_js_1.buyGoods)(o, 'Order 1', [
            { item: 'Compact loader', quantity: '2', cost: '12000' },
            { item: 'Oil filter', quantity: '4', cost: '18.5' },
        ], (0, three_in_one_js_1.daysAgo)(1, '12:00'));
        for (const name of [ONE, TWO]) {
            await o.sidebar('Machines');
            await o.press('New');
            await o.fill('Name', name);
            await o.fill('Stock item', 'Compact loader');
            await o.fill('Kept at', 'North depot');
            await o.fill('Out at', three_in_one_js_1.OUT);
            await o.press('Save');
        }
        strict_1.default.deepEqual(await (0, whole_shops_run_js_1.stockAt)(o), {
            'Compact loader at NORTH': '2',
            'Oil filter at NORTH': '4',
        });
        const bought = {
            accrued_liability: '-2407400',
            inventory_asset: '2407400',
        };
        strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), bought);
        mark('machines and parts bought');
        // ---- The quote, its prices, the approval.
        const starts = (0, owner_clicks_contract_js_1.wall)(1);
        await o.sidebar('Rentals');
        await o.press('New');
        await o.fill('Name', HIRE);
        await o.fill('Currency', 'CAD');
        await o.fill('Customer', 'Customer A');
        await o.fill('Starts at', starts);
        await o.fill('Ends at', (0, owner_clicks_contract_js_1.wall)(40 * DAY * 60));
        await o.fill('Price per day', '100.00');
        await o.fill('Price per week', '400.00');
        await o.fill('Price per 28 days', '1000.00');
        await o.press('Save');
        await o.sidebar('Rentals');
        await o.open(HIRE);
        const hire = o.address();
        await o.press('Show prices');
        for (const [unit, price] of PRICES)
            await o.fill(`Time rates ${unit} (CAD)`, price);
        await o.fill('Time rates applies from', '2026-01-01');
        await o.press('Review Time rates price');
        strict_1.default.deepEqual((await o.preview()).rows, [
            [
                'Time rates',
                `CAD 100.00 per day, CAD 400.00 per week, CAD 1000.00 ${whole_shops_js_1.LONG}`,
                '2026-01-01',
            ],
        ]);
        await o.press('Confirm price');
        await o.visit(hire);
        strict_1.default.ok(!(await o.offers('Hold Machines')), 'a machine can be booked on a quote nobody agreed');
        await o.press('Approve');
        await o.press('Ask for approval');
        await o.press('Back to record');
        await o.openWaiting();
        await o.approveWaiting('Prices agreed by phone');
        strict_1.default.match(await o.text(), /Decision recorded\./u);
        await o.visit(hire);
        await (0, three_in_one_js_1.move)(o, 'Approve');
        mark('quoted, priced and approved');
        // ---- The contract: the customer signs in a browser of their own.
        await o.visit(hire);
        await o.reveal('Files');
        await o.generate();
        await o.reload();
        await (0, whole_shops_run_js_1.waitToDecide)(t, f, 6);
        await (0, customer_signer_js_1.goToCustomerAccess)(o, 'Enroll contact');
        const access = await (0, customer_signer_js_1.confirmCustomerAccess)(page, 'Attended enrollment link');
        const theirs = await (0, customer_signer_js_1.launchCustomerBrowser)(f.signing);
        f.review.onClose(() => theirs.close(), 'the customer’s browser');
        const customer = await (0, customer_signer_js_1.customerSigner)(theirs, f.signing);
        await customer.enroll(access.link);
        await o.visit(hire);
        strict_1.default.ok((await (0, customer_signer_js_1.goToCustomerAccess)(o, 'Ask to sign')).includes(`Send for signature · ${whole_shops_js_1.CONTRACT} ${HIRE}.pdf`));
        const invitation = await (0, customer_signer_js_1.confirmCustomerAccess)(page, 'Customer invitation');
        await customer.open(invitation.link, 'Send for signature');
        await customer.read();
        strict_1.default.match((await customer.sign('Customer A')).signed, /^Signed v1 on /u);
        await o.visit(hire);
        await (0, three_in_one_js_1.move)(o, 'Contract');
        strict_1.default.match(await o.text(), /Signed v1 by Customer A, /u);
        mark('contract signed');
        // ---- Booked and out: the machine moves, its value does not.
        const clock = await (0, whole_shops_js_1.hireClock)(f.pool);
        const from = (0, owner_clicks_contract_js_1.wall)(2);
        await (0, three_in_one_js_1.task)(o, 'Hold Machines', {
            Start: from,
            End: (0, owner_clicks_contract_js_1.wall)(39 * DAY * 60),
            'Which Machines': ONE,
        });
        await (0, three_in_one_js_1.task)(o, 'Confirm Machines');
        await clock.ahead(0.1);
        strict_1.default.match(await (0, three_in_one_js_1.task)(o, 'Hand over Machines'), /1 EA of Compact loader moves from North depot to Out with customers\./u);
        const oneOut = {
            'Compact loader at NORTH': '1',
            'Compact loader at OUT': '1',
            'Oil filter at NORTH': '4',
        };
        strict_1.default.deepEqual(await (0, whole_shops_run_js_1.stockAt)(o), oneOut);
        strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), bought);
        mark('out');
        // ---- 15 started days: 2 x 400.00 + 100.00 = 900.00, nothing due.
        const due = async () => {
            await o.sidebar('Rentals');
            await o.press('Ready to bill');
            return (await o.offers('Make the draft invoices of the picked records'))
                ? (await o.table('Due now')).rows.map((row) => row.slice(1, 4))
                : [];
        };
        await clock.ahead(14 * DAY + 23);
        strict_1.default.deepEqual(await due(), [], 'billed before 28 days is cheapest');
        // The 16th day has started: 800.00 + 200.00 reaches 1,000.00.
        await clock.ahead(15 * DAY + 1);
        strict_1.default.deepEqual(await due(), [[HIRE, 'Customer A', 'CAD 1,000.00']], 'the 28-day price is not billed as soon as it is the cheapest');
        /** The charges on the hire's page: drafted, then dated and issued. */
        const bill = async (day) => {
            await o.visit(hire);
            await o.press('Generate charges');
            await o.press('Review Generate charges');
            const { rows } = await o.table();
            await o.press('Confirm Generate charges');
            await o.sidebar('Rental invoice');
            await o.openRow('Customer A', 'Draft');
            await o.press('Edit');
            await o.fill('Document date', day);
            await o.press('Save draft');
            return { amounts: rows.map((row) => row[3]), ...(await (0, three_in_one_js_1.issue)(o)) };
        };
        const dayAt = (hours) => (0, owner_clicks_contract_js_1.wall)(hours * 60).slice(0, 10);
        const first = await bill(dayAt(15 * DAY + 1));
        strict_1.default.deepEqual([first.amounts, first.number], [['CAD 1000.00'], 'RI-000001']);
        mark('28 days billed on day 16, still out');
        // ---- Exchanged on day 20: one is out as before, nothing is charged.
        await clock.ahead(20 * DAY);
        await o.visit(hire);
        strict_1.default.match(await (0, three_in_one_js_1.task)(o, 'Exchange Machines', {
            'Which other Machines': TWO,
            Note: 'Leaking hose',
        }), /Loader 1 comes back and Loader 2 goes out\..*Time is billed as one stretch\./u);
        strict_1.default.deepEqual(await (0, whole_shops_run_js_1.stockAt)(o), oneOut);
        strict_1.default.deepEqual(await due(), [], 'the exchange was charged');
        mark('exchanged');
        // ---- Back on day 33: 1,000.00 + min(5 x 100.00, 400.00).
        await clock.ahead(32 * DAY + 1);
        await o.visit(hire);
        await (0, three_in_one_js_1.task)(o, 'Return Machines');
        strict_1.default.deepEqual(await (0, whole_shops_run_js_1.stockAt)(o), {
            'Compact loader at NORTH': '2',
            'Oil filter at NORTH': '4',
        });
        mark('returned');
        // ---- The check of the machine that broke down and its repair, on one
        // record: 2 filters at 18.50 and the owner's clocked time. Nothing
        // opens a check by itself, and the machine's page shows neither.
        const clocked = async (note) => {
            await (0, three_in_one_js_1.task)(o, 'Clock in as Pilot owner');
            await (0, three_in_one_js_1.task)(o, 'Clock out as Pilot owner', { Note: note });
            strict_1.default.ok((await o.text()).includes(note), 'the note is not shown');
        };
        await o.sidebar('Repairs');
        await o.press('New');
        await o.fill('Name', 'Hose of ' + ONE);
        await o.choose('Location', 'North', 'North depot');
        await o.choose('Machine', 'Loader', ONE);
        await o.fill('Line 1 description', 'New filters');
        await o.fill('Line 1 quantity', '2');
        await o.choose('Line 1 product', 'Oil', 'Oil filter');
        await o.press('Save draft');
        const repair = o.address();
        await (0, three_in_one_js_1.move)(o, 'Open');
        await clocked('Check: brakes hold, the hose leaks.');
        // TODAY MISSING: a machine in repair is offered for the next hire
        // without a word. This turns red once a repair stops the booking.
        await o.visit(hire);
        await o.press('Hold Machines');
        await o.fill('Start', (0, owner_clicks_contract_js_1.wall)(33 * DAY * 60));
        await o.fill('End', (0, owner_clicks_contract_js_1.wall)(34 * DAY * 60));
        await o.fill('Which Machines', ONE);
        await o.press('Review Hold Machines');
        const unwarned = await o.text();
        strict_1.default.ok(await o.offers('Confirm Hold Machines'));
        strict_1.default.doesNotMatch(unwarned, /repair|check|not free|cannot/iu);
        await o.visit(repair);
        await (0, three_in_one_js_1.task)(o, 'Take parts from stock');
        await o.press('Open parts slip');
        await o.press('Take from stock');
        strict_1.default.deepEqual((await o.preview()).rows.map((row) => [row[0], row[2], row[6]]), [['Oil filter (FILTER)', '2', 'CAD -37.00']], 'two filters do not leave at 2 x 18.50');
        await o.press('Confirm Take from stock');
        strict_1.default.match(await o.text(), /Take from stock complete\./u);
        await o.visit(repair);
        strict_1.default.deepEqual((await o.tables()).find((table) => table.caption === 'Margin')?.rows, [['CAD', '0.00', '37.00', '0.00', '37.00', '-37.00']], 'the repair does not show CAD 37.00 of parts as its cost');
        await clocked('Hose tightened, checked again: green.');
        await (0, three_in_one_js_1.move)(o, 'Close');
        mark('checked, repaired and checked again');
        // ---- The last invoice, one payment for both, and the end.
        const last = await bill(dayAt(32 * DAY + 1));
        strict_1.default.deepEqual([last.amounts, last.number], [['CAD 400.00'], 'RI-000002'], 'the last invoice is not 1,400.00 less the 1,000.00 billed');
        await (0, three_in_one_js_1.money)(o, 'Customer receipt', {
            name: 'Transfer',
            customer: 'Customer A',
            amount: '1400',
        });
        await o.press('Edit');
        await o.fill('Document date', dayAt(32 * DAY + 1));
        await o.press('Save');
        await o.sidebar('Customer receipt');
        await o.open('Transfer');
        await (0, three_in_one_js_1.issue)(o);
        for (const [document, amount, left] of [
            ['RI-000001 · CAD 1000.00', '1000.00', '400.00'],
            ['RI-000002 · CAD 400.00', '400.00', '0.00'],
        ]) {
            if (await o.offers('Show open balances'))
                await o.press('Show open balances');
            await o.fill('Document', document);
            await o.fill('Amount to apply (CAD)', amount);
            await o.press('Review payment');
            await o.press('Confirm payment application');
            strict_1.default.ok((await o.text()).includes(`Balance ${left} CAD`), amount);
        }
        await o.visit(hire);
        await (0, three_in_one_js_1.move)(o, 'Close');
        mark('last invoice, payment and close');
        // ---- Stock and books, on the pages first and in storage second.
        strict_1.default.deepEqual(await (0, whole_shops_run_js_1.stockAt)(o), {
            'Compact loader at NORTH': '2',
            'Oil filter at NORTH': '2',
        });
        strict_1.default.deepEqual(await (0, whole_shops_run_js_1.trialByAccount)(o), {
            'Undeposited funds': '1400.00',
            Inventory: '24037.00',
            'Accrued liabilities': '-24074.00',
            // Revenue 1,400.00 less 37.00 of parts; in two rows when the hire
            // ends in another year than its repair.
            'Income less cost': '-1363.00',
        });
        strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
            accrued_liability: '-2407400',
            cost_of_sales: '3700',
            inventory_asset: '2403700',
            receivable: '0',
            revenue: '-140000',
            undeposited_funds: '140000',
        });
        strict_1.default.deepEqual((await (0, owner_clicks_journey_js_1.stockMovements)(f)).map((m) => Number(m.quantity)).sort(), 
        // Bought 2 and 4; out, exchanged both ways, back; 2 filters used.
        [-1, -1, -1, -1, -2, 1, 1, 1, 1, 2, 4]);
        await clock.back();
        strict_1.default.deepEqual(customer.problems, []);
        mark('books');
    });
});
