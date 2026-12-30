"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.billRentals = billRentals;
/**
 * THREE-IN-ONE-1, what a rental costs: one copy of the configured company with
 * 25 an hour, 100 a day, 400 a week and 1,000 a month in one price rule, and
 * one unit for each rental. Each is billed for the time its unit was OUT, at
 * the cheapest combination, and the page says why.
 *
 * Nobody can wait three weeks: the units are booked with the booking engine's
 * clock set back, both times are typed into the page's own fields, and this
 * company may record stock 60 days late instead of 7 (all three named under
 * Fixtures in the record).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const billing_refusals_js_1 = require("../../packages/canonical-model/src/billing-refusals.js");
const from_blank_journey_js_1 = require("./from-blank-journey.js");
const owner_clicks_rental_reads_js_1 = require("./owner-clicks-rental-reads.js");
const three_in_one_js_1 = require("./three-in-one.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
async function billRentals(t, rentals) {
    await (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
        const { f, o, mark } = shop;
        const company = await (0, three_in_one_js_1.setUpCompany)(shop, []);
        await (0, three_in_one_js_1.allowLateStock)(shop, 60);
        await (0, three_in_one_js_1.newItem)(o, { sku: 'LOADER', name: 'Compact loader' });
        await (0, three_in_one_js_1.newParty)(o, 'S-01', 'Supplier A');
        await (0, three_in_one_js_1.newParty)(o, 'C-01', 'Customer A');
        await (0, three_in_one_js_1.buy)(o, {
            name: 'Lot 1',
            item: 'Compact loader',
            quantity: '4',
            cost: '5000',
            receivedAt: () => Promise.resolve((0, three_in_one_js_1.daysAgo)(40)),
        });
        for (const index of rentals.keys())
            await (0, three_in_one_js_1.newFleetUnit)(o, `Loader ${String(index + 1)}`, 'Compact loader', index > 0);
        const approver = await (0, three_in_one_js_1.invitePerson)(shop, {
            name: 'Alex Approver',
            role: three_in_one_setup_js_1.APPROVER_ROLE.name,
            company,
        });
        await approver.home();
        mark('company, four units and approver');
        for (const [index, rental] of rentals.entries()) {
            const address = await (0, three_in_one_js_1.quoteRental)(o, rental.name, rental.agreed);
            if (index === 0)
                await (0, three_in_one_js_1.publishRentalPrices)(o);
            await (0, three_in_one_js_1.agreeRental)(o, approver, { name: rental.name, address });
            const past = {
                address,
                unit: `Loader ${String(index + 1)}`,
                agreed: rental.agreed,
                out: rental.out,
            };
            await (0, three_in_one_js_1.bookInThePast)(shop, past);
            await (rental.handOver ?? three_in_one_js_1.handOverInThePast)(shop, past);
            await (0, three_in_one_js_1.returnedAt)(o, rental.back[0], rental.back[1]);
            const record = o.record();
            await o.press('Generate charges');
            await o.press('Review Generate charges');
            const { rows } = await o.table();
            // BOOKING-EDGES-1 (N5): the time says when it went out, beside the
            // agreed start where the two differ; the fee has only the agreed one.
            const from = rental.agreed[0].replace('T', ' ');
            const out = (0, three_in_one_js_1.daysAgo)(...rental.out).replace('T', ' ');
            strict_1.default.deepEqual(
            // The page declares no order of the rules.
            rows.map((row) => [row[0], row[1], row[3], row[4]]).sort(), [
                ['Delivery fee', from, 'CAD 25.00', ''],
                [
                    'Time rates',
                    out === from ? from : `${out} (agreed ${from})`,
                    `CAD ${(rental.cents / 100).toFixed(2)}`,
                    // RATE-START-1: the whole time is one stretch from the hand-over,
                    // and the reason names that moment.
                    rental.why.replace(': ', `, counted from the hand-over on ${(0, billing_refusals_js_1.reading)('UTC', true)((0, three_in_one_js_1.daysAgo)(...rental.out) + 'Z')}: `),
                ],
            ], 'not billed at the cheapest rate for the time it was out');
            await o.press('Confirm Generate charges');
            strict_1.default.match(await o.text(), /Generate charges: done/u);
            strict_1.default.deepEqual((await (0, owner_clicks_rental_reads_js_1.chargesOf)(f, record)).map((one) => [one.plan, one.cents]), [
                ['Delivery fee', '2500'],
                ['Time rates', String(rental.cents)],
            ]);
            const invoice = await (0, three_in_one_js_1.issueDraftInvoice)(o, 'Customer A');
            strict_1.default.equal(invoice.rows[0].at(-2).replaceAll(',', ''), (rental.cents / 100 + 25).toFixed(2));
            await rental.billed?.(shop, past);
            mark(rental.name);
        }
        // The books hold exactly the rentals and one fee of 25 for each.
        const total = rentals.reduce((sum, one) => sum + one.cents + 2500, 0);
        const net = await (0, from_blank_journey_js_1.netByRole)(f);
        strict_1.default.deepEqual([net.receivable, net.revenue], [String(total), String(-total)], 'the books do not hold what the rentals cost');
    }, { worker: true });
}
