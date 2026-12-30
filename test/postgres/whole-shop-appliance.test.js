"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-2 (estimate 1068 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_contract_js_1 = require("../helpers/owner-clicks-contract.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const whole_shops_run_js_1 = require("../helpers/whole-shops-run.js");
const whole_shops_js_1 = require("../helpers/whole-shops.js");
/**
 * WHOLE-SHOPS-1, a business nothing was built for: appliance repair. The
 * owner alone, from a blank company, on the deployed sign-in, sets it up on
 * Customize and runs one job: visit, diagnosis, quote, parts ordered for the
 * job and used, clocked time, a line under warranty at 0.00, invoice, payment.
 * The amounts were written down first (WHOLE-SHOPS-1-list.md). No clock is
 * moved. The trade is a test case only (rule 17).
 */
const JOB = 'Washer of Customer A';
/** What the customer is quoted: 85.00 + 95.00 + 120.00 + 0.00 = 300.00. */
const QUOTED = [
    ['Visit and diagnosis', '1', '85.00', 'Site visit'],
    ['New drain pump', '1', '95.00', 'Drain pump'],
    ['Bench work', '1.5', '120.00', 'Bench hour'],
    ['Door seal, under warranty', '1', '0.00', 'Door seal'],
];
/** What the two parts cost: 42.00 + 18.00 = 60.00. */
const PARTS = [
    { item: 'Drain pump', quantity: '1', cost: '42' },
    { item: 'Door seal', quantity: '1', cost: '18' },
];
const FOUND = 'Diagnosis: pump seized, door seal torn. Both to be replaced.';
(0, node_test_1.default)('an owner alone sets up an appliance repair shop and runs one job, to balanced books', whole_shops_run_js_1.SHOP_LIMIT, async (t) => {
    await (0, whole_shops_run_js_1.wholeShop)(t, { designs: whole_shops_js_1.APPLIANCE_SHOP }, async (company) => {
        const { f, o, mark } = company;
        // ---- Set-up, the rest: books, goods and services, people.
        await (0, whole_shops_js_1.startBooks)(o, [
            ['Receive stock (Arrivals)'],
            ['Take from stock (Service jobs work lines slip)', '5000'],
        ]);
        for (const [sku, name, policy] of [
            ['PUMP', 'Drain pump', 'Stocked'],
            ['SEAL', 'Door seal', 'Stocked'],
            ['LABOUR', 'Bench hour', 'Non-stocked'],
            ['VISIT', 'Site visit', 'Non-stocked'],
        ])
            await (0, three_in_one_js_1.newItem)(o, { sku, name, policy });
        for (const [number, name] of [
            ['S-01', 'Supplier A'],
            ['C-01', 'Customer A'],
            ['W-01', 'Pilot owner'],
        ])
            await (0, three_in_one_js_1.newParty)(o, number, name);
        await (0, whole_shops_run_js_1.linkOwnContact)(company);
        await o.sidebar('Technicians');
        await o.press('New');
        await o.fill('Name', 'Pat');
        await o.press('Save');
        mark('books, items and contacts');
        // ---- The visit: Pat is booked, goes and comes back.
        const ends = (0, owner_clicks_contract_js_1.wall)(90);
        await o.sidebar('Visits');
        await o.press('New');
        await o.fill('Name', 'Visit 1');
        await o.fill('Currency', 'CAD');
        await o.fill('Customer', 'Customer A');
        await o.fill('Starts at', (0, owner_clicks_contract_js_1.wall)(0));
        await o.fill('Ends at', ends);
        await o.press('Save');
        await o.sidebar('Visits');
        await o.open('Visit 1');
        const visit = o.address();
        const from = (0, owner_clicks_contract_js_1.wall)(new Date().getSeconds() < 30 ? 1 : 2);
        await (0, three_in_one_js_1.task)(o, 'Hold Technicians', {
            Start: from,
            End: ends,
            'Which Technicians': 'Pat',
        });
        await (0, three_in_one_js_1.task)(o, 'Confirm Technicians');
        while ((0, owner_clicks_contract_js_1.wall)(0) < from)
            await new Promise((resolve) => setTimeout(resolve, 1000));
        await o.visit(visit);
        await (0, three_in_one_js_1.task)(o, 'Hand over Technicians');
        await (0, three_in_one_js_1.task)(o, 'Return Technicians');
        mark('visit');
        // ---- The quote, line by line. Diagnosing is clocked on it, and the
        // diagnosis is the note of that time: a job has no field for it.
        await o.sidebar('Service jobs');
        await o.press('New');
        await o.fill('Name', JOB);
        await o.fill('Currency', 'CAD');
        await o.choose('Location', 'North', 'North depot');
        await o.choose('Customer', 'Customer', 'Customer A');
        for (const [index, [words, quantity, charge, item]] of QUOTED.entries()) {
            const line = `Line ${String(index + 1)} `;
            if (index)
                await o.press('Add line');
            await o.fill(line + 'description', words);
            await o.fill(line + 'quantity', quantity);
            await o.fill(line + 'charge', charge);
            await o.choose(line + 'product', item.split(' ')[0], item);
        }
        await o.press('Save draft');
        const job = o.address();
        strict_1.default.deepEqual((await o.table('Work lines')).rows.map((row) => row.slice(1, 5)), QUOTED.map(([words, quantity, charge, item]) => [
            words,
            quantity,
            `${charge} CAD`,
            item,
        ]));
        await (0, three_in_one_js_1.task)(o, 'Clock in as Pilot owner');
        await (0, three_in_one_js_1.task)(o, 'Clock out as Pilot owner', { Note: FOUND });
        strict_1.default.ok((await o.text()).includes(FOUND), 'the diagnosis is not shown');
        // Nobody agreed yet: the page says so, and a press bills nothing.
        strict_1.default.match(await o.text(), /This Service jobs is Draft; bill it once/u);
        await o.press('Bill lines');
        await o.press('Review Bill lines');
        if (await o.offers('Confirm Bill lines'))
            await o
                .refused(() => o.press('Confirm Bill lines'))
                .catch((error) => {
                // The page may answer with its words alone.
                strict_1.default.equal(error.message, 'the step was not refused');
            });
        await o.home();
        await o.sidebar('Service invoice');
        strict_1.default.doesNotMatch(await o.text(), /Customer A/u, 'a quote nobody accepted was billed');
        await o.visit(job);
        await (0, three_in_one_js_1.move)(o, 'Open');
        mark('diagnosed, quoted and agreed');
        // ---- Both parts are ordered from the job, arrive and wait for it.
        await o.press('Order for this');
        await o.fill('Name', 'Order 1');
        await o.fill('Currency', 'CAD');
        await o.fill('Expected on', (0, owner_clicks_journey_js_1.companyToday)());
        await o.choose('Supplier', 'Supplier', 'Supplier A');
        for (const [index, { cost }] of PARTS.entries()) {
            await o.fill(`Line ${String(index + 1)} unit rate`, cost);
            await o.fill(`Line ${String(index + 1)} amount`, cost);
        }
        await o.press('Save draft');
        await (0, three_in_one_js_1.move)(o, 'Open');
        const arrived = await (0, whole_shops_js_1.receiveGoods)(o, 'Order 1', PARTS.map((part) => ({ ...part, words: `${part.item} for ${JOB}` })), (0, owner_clicks_contract_js_1.wall)(-1));
        strict_1.default.deepEqual(arrived.map((row) => [row[0], row[2], row[7]]).sort(), [
            ['Door seal (SEAL)', '1', 'CAD 18.00'],
            ['Drain pump (PUMP)', '1', 'CAD 42.00'],
        ], 'the parts did not arrive at CAD 42.00 and CAD 18.00');
        await o.visit(job);
        for (const line of ['Line 2 · Drain pump', 'Line 4 · Door seal'])
            strict_1.default.ok((await o.text()).includes(`${line}: 1 EA here and held for this record.`), `${line} is not held for the job`);
        strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
            accrued_liability: '-6000',
            inventory_asset: '6000',
        });
        mark('parts ordered and received');
        // ---- Used on the job, the free one too; the time of the work.
        await (0, three_in_one_js_1.task)(o, 'Take work lines from stock');
        await o.press('Open work lines slip');
        await o.press('Take from stock');
        strict_1.default.deepEqual((await o.preview()).rows.map((row) => [row[0], row[6]]).sort(), [
            ['Door seal (SEAL)', 'CAD -18.00'],
            ['Drain pump (PUMP)', 'CAD -42.00'],
        ], 'the parts do not leave at what they cost');
        await o.press('Confirm Take from stock');
        strict_1.default.match(await o.text(), /Take from stock complete\./u);
        await o.visit(job);
        strict_1.default.deepEqual((await o.tables()).find((table) => table.caption === 'Posted to this record')?.rows, [['CAD', '0.00', '60.00', '0.00', '60.00']], 'the job does not show CAD 60.00 of parts as its cost');
        await (0, three_in_one_js_1.task)(o, 'Clock in as Pilot owner');
        await (0, three_in_one_js_1.task)(o, 'Clock out as Pilot owner', { Note: 'Fitted and tested.' });
        strict_1.default.deepEqual(await (0, whole_shops_run_js_1.stockAt)(o), {}, 'a part is left in stock');
        mark('parts used and time clocked');
        // ---- The invoice. TODAY MISSING: a line at 0.00 is left out of it and
        // named, so the owner types it; this turns red once it is billed.
        await o.visit(job);
        await o.press('Bill lines');
        await o.press('Review Bill lines');
        await o.press('Confirm Bill lines');
        strict_1.default.match(await o.text(), /Bill lines: done, with notes Door seal, under warranty on Washer of Customer A is 0\.00 and was not billed\./u);
        await o.sidebar('Service invoice');
        await o.openRow('Customer A', 'Draft');
        const invoice = o.address();
        await o.press('Edit');
        await o.press('Add line');
        await o.fill('Line 4 item', 'Door seal, under warranty');
        await o.fill('Line 4 amount', '0.00');
        await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
        await o.press('Save draft');
        const issued = await (0, three_in_one_js_1.issue)(o);
        strict_1.default.deepEqual([issued.number, issued.rows.map((row) => [row[0], ...row.slice(-2)])], [
            'SI-000001',
            [
                ['1100 Accounts receivable', '300.00', ''],
                ['4000 Revenue', '', '300.00'],
            ],
        ], 'the invoice is not 85.00 + 95.00 + 120.00 + 0.00');
        await o.visit(invoice);
        strict_1.default.deepEqual((await o.table('Lines')).rows.map((row) => [row[1], row[2]]).sort(), QUOTED.map(([words, , charge]) => [words, `${charge} CAD`]).sort(), 'the invoice does not show the four lines, the warranty at 0.00');
        // Pressed again: nothing is billed twice, no second draft is made.
        await o.visit(job);
        await o.press('Bill lines');
        await o.press('Review Bill lines');
        await o.press('Confirm Bill lines');
        strict_1.default.match(await o.text(), /Nothing new to bill on Washer/u);
        await o.sidebar('Service invoice');
        const invoices = (await o.table()).rows.filter((row) => row.includes('Customer A'));
        strict_1.default.equal(invoices.length, 1, 'the job was billed twice');
        strict_1.default.ok(!invoices[0].includes('Draft'), 'a second draft was made');
        await o.visit(job);
        strict_1.default.deepEqual((await o.tables()).find((table) => table.caption === 'Invoiced from this record')?.rows, [['CAD', '300.00', '0.00', '60.00']]);
        mark('invoice');
        // ---- Paid, and the job closed.
        await (0, three_in_one_js_1.money)(o, 'Customer payment', {
            name: 'Card',
            customer: 'Customer A',
            amount: '300',
        });
        await (0, three_in_one_js_1.issue)(o);
        await (0, three_in_one_js_1.applyTo)(o, `Customer A · CAD 300.00 on ${(0, owner_clicks_journey_js_1.companyToday)()} · SI-000001 · CAD 300.00`, '300.00');
        strict_1.default.match(await o.text(), /Balance 0\.00 CAD/u);
        await o.visit(job);
        await (0, three_in_one_js_1.move)(o, 'Close');
        mark('payment and close');
        // ---- Books, on the page first and in storage second.
        strict_1.default.deepEqual(await (0, whole_shops_run_js_1.trialByAccount)(o), {
            'Undeposited funds': '300.00',
            'Accrued liabilities': '-60.00',
            'Income less cost': '-240.00',
        });
        strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
            accrued_liability: '-6000',
            cost_of_sales: '6000',
            inventory_asset: '0',
            receivable: '0',
            revenue: '-30000',
            undeposited_funds: '30000',
        });
        strict_1.default.deepEqual((await (0, owner_clicks_journey_js_1.stockMovements)(f))
            .map((m) => Number(m.value))
            .sort((a, b) => a - b), [-42, -18, 18, 42]);
        mark('books');
    });
});
