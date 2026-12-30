"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-737 (estimate 160 s)
/**
 * RENT-STOPS-1 beside LOST-UNIT-1B: what was collected cannot have been lost by
 * the customer before that; one that is lost on its way back is charged until
 * its charge stopped, and no day after it. 100.00 a day, 400.00 a week and a
 * replacement price of 9,400.00, worked out by hand.
 *
 * Rentals and fleet units are a test case only (rule 17).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const booking_slot_moments_js_1 = require("../../packages/customization/src/booking-slot-moments.js");
const booking_slot_stop_js_1 = require("../../packages/customization/src/booking-slot-stop.js");
const hire_correct_world_js_1 = require("../helpers/hire-correct-world.js");
const lost_unit_world_js_1 = require("../helpers/lost-unit-world.js");
(0, node_test_1.default)('RENT-STOPS-1: lost before it was collected is refused; lost on its way back is charged until the stop', { timeout: 600_000 }, async () => {
    const w = await (0, lost_unit_world_js_1.lostWorld)('rent-stops-lost', {
        more: (authored) => [
            (0, booking_slot_stop_js_1.draftSlotStop)((0, booking_slot_stop_js_1.slotStopTargets)(authored), {
                action: 'allowChargeStop',
                slotId: hire_correct_world_js_1.SLOT,
            }),
            (0, booking_slot_moments_js_1.draftSlotMoments)((0, booking_slot_moments_js_1.slotMomentsTargets)(authored), {
                action: 'allowCollection',
                slotId: hire_correct_world_js_1.SLOT,
            }),
        ],
    });
    try {
        await w.receive(['9400']);
        const rental = await w.out('Hire 1', await w.unit('Loader 1'), 10);
        const moment = async (verb, reason, day) => {
            const { id, revision } = await w.booking(rental);
            await w.press(rental, verb, {
                bookingId: id,
                bookingRevision: revision,
                pauseReason: reason,
                reason: 'Told by phone',
                effectiveAt: await w.instant((0, lost_unit_world_js_1.at)(day)),
            });
        };
        await moment('charge_stop', 'operatorRequested', -5);
        await moment('collected', 'collected', -4);
        const stock = await w.stock();
        const early = await w.review(lost_unit_world_js_1.REPORT, rental, w.lostOn(w.day(-6)));
        strict_1.default.equal(early.grant, undefined, w.said(early));
        strict_1.default.match(w.said(early), new RegExp(`It was collected on ${w.day(-4)}, so it was not lost before that\\. Enter a day from ${w.day(-4)} on, or take the collection back first\\.`, 'u'));
        strict_1.default.deepEqual(await w.stock(), stock);
        // Out for 5 days until the stop: 400.00, where 8 days would be 500.00.
        const known = new Set((await w.bills()).map(({ id }) => id));
        const reviewed = await w.review(lost_unit_world_js_1.REPORT, rental, w.lostOn(w.day(-3)));
        strict_1.default.ok(reviewed.grant, w.said(reviewed));
        strict_1.default.match(w.said(reviewed), /Total CAD 11725\.00/u);
        await w.report(rental, w.day(-3));
        const bills = (await w.bills()).filter(({ id }) => !known.has(id));
        strict_1.default.equal(bills.length, 1);
        strict_1.default.equal(Number(bills[0].total), 11725);
    }
    finally {
        await w.admin.end();
    }
});
