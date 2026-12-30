"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-208 (estimate 421 s)
/**
 * THREE-IN-ONE-1, ONE company finishes all three: with one item master, one
 * stock, one invoice series and one set of books, goods are sold and paid, a
 * customer's job is repaired with a technician's clocked time, and a unit
 * goes out on rental against a deposit. The books are read twice: once with
 * everything open, and once when the unit is back and billed, the deposit
 * settled, the job paid and the sold goods returned and refunded.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_repair_js_1 = require("../helpers/owner-clicks-repair.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
/** "Stock by location" declares no order, so places are compared by code. */
const byPlace = (a, b) => a[0] < b[0] ? -1 : 1;
(0, node_test_1.default)('one company finishes a sale, a repair and a rental in one stock and one set of books', async (t) => {
    await (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
        const { f, o, mark } = shop;
        const company = await (0, three_in_one_js_1.setUpCompany)(shop, ['sale', 'saleBack', 'job']);
        await (0, three_in_one_js_1.newItem)(o, { sku: 'PART-AX19', name: 'Seal kit' });
        await (0, three_in_one_js_1.newItem)(o, {
            sku: 'LABOUR',
            name: 'Bench work',
            unit: 'HR',
            policy: 'Non-stocked',
        });
        await (0, three_in_one_js_1.newItem)(o, { sku: 'LOADER', name: 'Compact loader' });
        await (0, three_in_one_js_1.newParty)(o, 'S-01', 'Supplier A');
        await (0, three_in_one_js_1.newParty)(o, 'C-01', 'Customer A');
        await (0, three_in_one_js_1.newParty)(o, 'W-01', 'Terry Tech');
        await o.sidebar('Customers and suppliers');
        await o.open('Terry Tech');
        const contact = o.record();
        await o.taskWindow('Add role', { Role: 'Worker' });
        // The unit goes out three days ago, so it must be there before that.
        const receivedAt = () => Promise.resolve((0, three_in_one_js_1.daysAgo)(6, '12:00'));
        await (0, three_in_one_js_1.buy)(o, {
            name: 'Lot 1',
            item: 'Seal kit',
            quantity: '10',
            cost: '2.5',
            receivedAt,
        });
        await (0, three_in_one_js_1.buy)(o, {
            name: 'Lot 2',
            item: 'Compact loader',
            quantity: '1',
            cost: '5000',
            receivedAt,
        });
        await (0, three_in_one_js_1.newFleetUnit)(o, 'Loader 1', 'Compact loader');
        const approver = await (0, three_in_one_js_1.invitePerson)(shop, {
            name: 'Alex Approver',
            role: three_in_one_setup_js_1.APPROVER_ROLE.name,
            company,
        });
        await approver.home();
        const technician = await (0, three_in_one_js_1.invitePerson)(shop, {
            name: 'Terry Tech',
            role: three_in_one_setup_js_1.TECHNICIAN_ROLE.name,
            company,
            contact,
            computer: '127.0.0.4',
        });
        await technician.home();
        mark('company, stock and people');
        // Rental: approved, booked, deposit held; agreed from five days ago,
        // collected three days ago.
        const agreed = [(0, three_in_one_js_1.daysAgo)(5), (0, three_in_one_js_1.daysAgo)(-1)];
        const rental = {
            name: 'Rental 1',
            address: await (0, three_in_one_js_1.quoteRental)(o, 'Rental 1', agreed),
        };
        await (0, three_in_one_js_1.publishRentalPrices)(o);
        await (0, three_in_one_js_1.agreeRental)(o, approver, rental);
        const past = {
            address: rental.address,
            unit: 'Loader 1',
            agreed,
            out: [3],
        };
        await (0, three_in_one_js_1.bookInThePast)(shop, past);
        await (0, three_in_one_js_1.takeDeposit)(shop, rental.name, '300', 'RCPT-000001');
        await o.visit(rental.address);
        await (0, three_in_one_js_1.handOverInThePast)(shop, past);
        mark('rental approved, booked and out, deposit held');
        // Sale: four kits, shipped whole, billed by the button and paid.
        const sale = await (0, three_in_one_js_1.sell)(o, {
            name: 'Sale 1',
            item: 'Seal kit',
            quantity: '4',
            price: '10',
        });
        const shipped = await (0, three_in_one_js_1.shipWhole)(o, sale);
        await o.visit(sale);
        await (0, three_in_one_js_1.task)(o, 'Bill lines');
        const sold = await (0, three_in_one_js_1.issueDraftInvoice)(o, 'Customer A');
        await (0, three_in_one_js_1.money)(o, 'Customer payments', {
            name: 'Transfer 1',
            customer: 'Customer A',
            amount: '40',
        });
        await (0, three_in_one_js_1.issue)(o);
        await (0, three_in_one_js_1.applyTo)(o, `${sold.called} · CAD 40.00`, '40.00');
        mark('sold, shipped, billed and paid');
        // Repair: three kits from the same stock, billed on the same series.
        const job = await (0, three_in_one_js_1.newJob)(o, {
            name: 'Job 1',
            customer: 'Customer A',
            parts: '3',
            charge: '45',
            labour: '120',
        });
        await (0, three_in_one_js_1.task)(o, 'Add a pay rate', {
            Person: 'Terry Tech',
            'From date (YYYY-MM-DD)': '2026-01-01',
            'Rate per hour': '36',
            'Currency (for example CAD)': 'CAD',
        });
        await technician.sidebar('Jobs');
        await technician.open('Job 1');
        await (0, three_in_one_js_1.task)(technician, 'Clock in as Terry Tech');
        await new Promise((resolve) => setTimeout(resolve, 2000));
        await (0, three_in_one_js_1.task)(technician, 'Clock out as Terry Tech');
        await (0, three_in_one_js_1.takeParts)(o, technician, job.address, {
            quantity: '3',
            value: 'CAD -7.50',
        });
        await o.visit(job.address);
        await (0, three_in_one_js_1.task)(o, 'Bill lines');
        const repaired = await (0, three_in_one_js_1.issueDraftInvoice)(o, 'Customer A');
        strict_1.default.deepEqual([sold.number, repaired.number], ['INV-000001', 'INV-000002']);
        mark('repaired and billed, not paid');
        // The pages: 3 kits left and one loader, which is with the customer.
        strict_1.default.deepEqual(await (0, three_in_one_js_1.stockOf)(o, 'Seal kit'), {
            onHand: '3',
            owed: '0',
            value: 'CAD 7.50',
        });
        strict_1.default.equal((await (0, three_in_one_js_1.stockOf)(o, 'Compact loader')).onHand, '1');
        await o.sidebar('Stock by location');
        strict_1.default.deepEqual((await o.table()).rows
            .filter((row) => row.includes('Compact loader'))
            .map((row) => row.slice(2, 4))
            .sort(byPlace), [
            ['NORTH', '0'],
            ['OUT', '1'],
        ], 'the unit is not shown where it is');
        strict_1.default.deepEqual(await (0, three_in_one_js_1.trialBalance)(o), [
            ['1050', 'Undeposited funds', '340.00', '0.00'],
            ['1100', 'Accounts receivable', '165.00', '0.00'],
            ['1200', 'Inventory', '5007.50', '0.00'],
            ['2400', 'Accrued liabilities', '0.00', '5025.00'],
            ['2500', 'Other current liabilities', '0.00', '300.00'],
            ['4000', 'Revenue', '0.00', '205.00'],
            ['5000', 'Cost of sales', '17.50', '0.00'],
        ]);
        // The same as stored: movements, ledger and documents.
        const moves = await (0, owner_clicks_journey_js_1.stockMovements)(f);
        // Received at cost, the unit out (two rows of one instant, in either
        // order), then the kits sold and the kits for the job.
        const rows = moves.map((m) => [m.quantity, m.value]);
        strict_1.default.deepEqual([...rows.slice(0, 2), ...rows.slice(2, 4).sort(), ...rows.slice(4)], [
            ['10', '25'],
            ['1', '5000'],
            ['-1', null],
            ['1', null],
            ['-4', '-10'],
            ['-3', '-7.5'],
        ], 'the unit went out more than once, or goods moved at another cost');
        const value = moves.reduce((sum, m) => sum + Number(m.value ?? 0), 0);
        const net = await (0, from_blank_journey_js_1.netByRole)(f);
        strict_1.default.equal(net.inventory_asset, String(value * 100));
        strict_1.default.deepEqual(net, {
            accrued_liability: '-502500',
            cost_of_sales: '1750',
            inventory_asset: '500750',
            other_current_liability: '-30000',
            receivable: '16500',
            revenue: '-20500',
            undeposited_funds: '34000',
        });
        strict_1.default.deepEqual(await (0, owner_clicks_journey_js_1.clickedDocument)(f, three_in_one_setup_js_1.TYPES.invoice, repaired.record), {
            state: 'open',
            number: 'INV-000002',
            balance: '165',
        });
        mark('the books with everything open');
        // The job: the technician's time stands on it, and it is paid.
        const [entry, ...more] = await (0, owner_clicks_repair_js_1.clockedEntries)(f);
        strict_1.default.deepEqual([entry?.person, more.length], ['Terry Tech', 0]);
        const cents = Number(entry.entry.seconds);
        strict_1.default.ok(cents >= 2, 'the clock did not run');
        await o.visit(job.address);
        const shown = await o.tables();
        strict_1.default.deepEqual(shown.find((t) => t.caption === 'Labour')?.rows, [
            ['CAD', (cents / 100).toFixed(2)],
        ]);
        // One margin: billed 165.00 less the part and the technician's time.
        strict_1.default.deepEqual(shown.find((t) => t.caption === 'Margin')?.rows, [
            [
                'CAD',
                '165.00',
                '7.50',
                (cents / 100).toFixed(2),
                ((750 + cents) / 100).toFixed(2),
                ((15_750 - cents) / 100).toFixed(2),
            ],
        ]);
        await (0, three_in_one_js_1.money)(o, 'Customer payments', {
            name: 'Transfer 2',
            customer: 'Customer A',
            amount: '165',
        });
        await (0, three_in_one_js_1.issue)(o);
        await (0, three_in_one_js_1.applyTo)(o, `${repaired.called} · CAD 165.00`, '165.00');
        await o.visit(job.address);
        await (0, three_in_one_js_1.move)(o, 'Close');
        mark('job paid and closed');
        // The rental: back yesterday, out two days, billed once, the deposit
        // used and the rest given back. From the agreed start it would be 400.
        await o.visit(rental.address);
        await (0, three_in_one_js_1.returnedAt)(o, 1);
        strict_1.default.match(await (0, three_in_one_js_1.task)(o, 'Generate charges'), /Total CAD 225\.00\.(?=.*Delivery fee .* CAD 25\.00)(?=.*Time rates .* CAD 200\.00)/u, 'the rental was not billed for the two days it was out');
        const rented = await (0, three_in_one_js_1.issueDraftInvoice)(o, 'Customer A');
        strict_1.default.equal(rented.number, 'INV-000003');
        await (0, three_in_one_js_1.settleDeposit)(shop, rented.number, 'RCPT-000001', '225.00', '75');
        await o.visit(rental.address);
        await (0, three_in_one_js_1.move)(o, 'Close');
        mark('unit back, billed, deposit settled');
        // The goods come back, and their money goes back.
        await (0, three_in_one_js_1.takeBack)(o, shipped, 'CAD 10.00');
        await o.visit(sale);
        await (0, three_in_one_js_1.move)(o, 'Close');
        await (0, three_in_one_js_1.giveMoneyBack)(shop, {
            payment: 'Transfer 1',
            receipt: 'RCPT-000002',
            invoice: sold.address,
            amount: '40',
        });
        mark('goods returned and refunded');
        // Everything finished: 7 kits and the loader, both at the depot.
        strict_1.default.deepEqual(await (0, three_in_one_js_1.stockOf)(o, 'Seal kit'), {
            onHand: '7',
            owed: '0',
            value: 'CAD 17.50',
        });
        await o.sidebar('Stock by location');
        strict_1.default.deepEqual((await o.table()).rows
            .filter((row) => row.includes('Compact loader'))
            .map((row) => row.slice(2, 4))
            .sort(byPlace), [
            ['NORTH', '1'],
            ['OUT', '0'],
        ]);
        strict_1.default.deepEqual(await (0, three_in_one_js_1.trialBalance)(o), [
            ['1010', 'Bank', '0.00', '115.00'],
            ['1050', 'Undeposited funds', '505.00', '0.00'],
            ['1200', 'Inventory', '5017.50', '0.00'],
            ['2400', 'Accrued liabilities', '0.00', '5025.00'],
            ['4000', 'Revenue', '0.00', '390.00'],
            ['5000', 'Cost of sales', '7.50', '0.00'],
        ]);
        const every = await (0, owner_clicks_journey_js_1.stockMovements)(f);
        strict_1.default.equal(every.reduce((sum, one) => sum + Number(one.value ?? 0), 0), 5017.5);
        strict_1.default.deepEqual(await (0, from_blank_journey_js_1.netByRole)(f), {
            accrued_liability: '-502500',
            cash: '-11500',
            cost_of_sales: '750',
            inventory_asset: '501750',
            other_current_liability: '0',
            receivable: '0',
            revenue: '-39000',
            undeposited_funds: '50500',
        });
        mark('the books with everything finished');
    }, { worker: true });
});
