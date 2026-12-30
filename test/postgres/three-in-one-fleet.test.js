"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-230 (estimate 408 s)
/**
 * THREE-IN-ONE-1, in its own copy of the configured company, a unit's repair between two rentals: the unit that a
 * rental order books is the unit a job repairs, with parts from the stock
 * goods are sold from. While the job has it the unit cannot be booked, and a
 * booking made before it went in cannot be handed over; once the job gives
 * it back, the next rental books it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const UNIT = 'Loader 1';
(0, node_test_1.default)('a rented unit is repaired between two rentals and cannot be booked meanwhile', async (t) => {
    await (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
        const { f, o, mark } = shop;
        const company = await (0, three_in_one_js_1.setUpCompany)(shop, ['job']);
        await (0, three_in_one_js_1.newItem)(o, { sku: 'PART-AX19', name: 'Seal kit' });
        await (0, three_in_one_js_1.newItem)(o, { sku: 'LOADER', name: 'Compact loader' });
        for (const [number, name] of [
            ['S-01', 'Supplier A'],
            ['C-01', 'Customer A'],
            ['O-01', 'Own fleet'],
        ])
            await (0, three_in_one_js_1.newParty)(o, number, name);
        await (0, three_in_one_js_1.buy)(o, {
            name: 'Lot 1',
            item: 'Compact loader',
            quantity: '1',
            cost: '5000',
        });
        await (0, three_in_one_js_1.newFleetUnit)(o, UNIT, 'Compact loader');
        const approver = await (0, three_in_one_js_1.invitePerson)(shop, {
            name: 'Alex Approver',
            role: three_in_one_setup_js_1.APPROVER_ROLE.name,
            company,
        });
        await approver.home();
        mark('company, stock, unit and approver');
        // The first rental, out and back.
        const agreed = (0, three_in_one_js_1.twoDays)();
        const first = {
            name: 'Rental 1',
            address: await (0, three_in_one_js_1.quoteRental)(o, 'Rental 1', agreed),
        };
        await (0, three_in_one_js_1.agreeRental)(o, approver, first);
        await (0, three_in_one_js_1.bookSinceEarlier)(shop, UNIT, first.address, agreed[1]);
        await (0, three_in_one_js_1.buy)(o, {
            name: 'Lot 2',
            item: 'Seal kit',
            quantity: '10',
            cost: '2.5',
        });
        const next = (0, three_in_one_js_1.twoDays)();
        const second = {
            name: 'Rental 2',
            address: await (0, three_in_one_js_1.quoteRental)(o, 'Rental 2', next),
        };
        await (0, three_in_one_js_1.agreeRental)(o, approver, second);
        const job = await (0, three_in_one_js_1.newJob)(o, {
            name: 'Service 1',
            customer: 'Own fleet',
            parts: '2',
            charge: '0',
            unit: UNIT,
        });
        // Sent to repair on the unit itself before it leaves, the booking stays
        // and the hand-over is refused until the unit is back in service.
        const press = async (label) => {
            await o.sidebar('Fleet units');
            await o.open(UNIT);
            await (0, three_in_one_js_1.move)(o, label);
        };
        await press('Send to repair');
        await o.visit(first.address);
        await o.press('Hand over Fleet unit');
        await o.press('Review Hand over Fleet unit');
        await o.press('Confirm Hand over Fleet unit');
        strict_1.default.match(await o.text(), /Loader 1 is In repair now, so it is not handed over\. Nothing was changed\./u, 'a unit in repair was handed over');
        await press('Back in service');
        await (0, three_in_one_js_1.handOver)(o, first.address);
        await (0, three_in_one_js_1.task)(o, 'Return Fleet unit');
        mark('first rental out and back');
        // The job takes the unit in: one press moves both records.
        await o.visit(job.address);
        await o.press('Take unit in');
        strict_1.default.match(await o.text(), /This will also move Fleet units Loader 1 from Available to In repair/u);
        await o.press('Confirm Take unit in');
        // Booked while in repair: refused in words, and nothing is held.
        await o.visit(second.address);
        await o.press('Hold Fleet unit');
        for (const [label, value] of [
            ['Start', (0, three_in_one_js_1.wall)(2)],
            ['End', next[1]],
            // BOOKING-EDGES-1 (N7): the list itself says it is not free.
            ['Which Fleet units', `${UNIT} (not available: In repair now)`],
        ])
            await o.fill(label, value);
        await o.press('Review Hold Fleet unit');
        strict_1.default.match(await o.text(), /Loader 1 is not available: In repair now\./u);
        await o.press('Confirm Hold Fleet unit');
        strict_1.default.match(await o.text(), /Loader 1 is marked unavailable and cannot be booked\./u, 'a unit in repair was booked');
        const slip = await (0, three_in_one_js_1.takeParts)(o, o, job.address, {
            quantity: '2',
            value: 'CAD -5.00',
        });
        await o.visit(job.address);
        await (0, three_in_one_js_1.move)(o, 'Return unit to service');
        mark('repaired, not bookable meanwhile');
        // Back in service: the next rental books it.
        await (0, three_in_one_js_1.bookUnit)(o, UNIT, second.address, next[1]);
        mark('booked again');
        strict_1.default.deepEqual(await (0, three_in_one_js_1.stockOf)(o, 'Seal kit'), {
            onHand: '8',
            owed: '0',
            value: 'CAD 20.00',
        });
        strict_1.default.deepEqual(await (0, three_in_one_js_1.stockOf)(o, 'Compact loader'), {
            onHand: '1',
            owed: '0',
            value: 'CAD 5000.00',
        });
        strict_1.default.deepEqual(await (0, three_in_one_js_1.trialBalance)(o), [
            ['1200', 'Inventory', '5020.00', '0.00'],
            ['2400', 'Accrued liabilities', '0.00', '5025.00'],
            ['5000', 'Cost of sales', '5.00', '0.00'],
        ]);
        const moves = await (0, owner_clicks_journey_js_1.stockMovements)(f);
        // Two receipts, out, back and the parts: a move of the unit is two rows.
        strict_1.default.equal(moves.length, 2 + 2 + 2 + 1);
        strict_1.default.deepEqual(moves.filter((one) => one.record === slip), [{ record: slip, quantity: '-2', value: '-5' }]);
        mark('books and stock agree');
    }, { worker: true });
});
