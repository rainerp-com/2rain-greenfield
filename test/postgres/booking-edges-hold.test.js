"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-302 (estimate 362 s)
/**
 * BOOKING-EDGES-1 (N3, N7) on the record page's own Hold: the hours start from
 * the order's dates and are compared when they differ, before and after the
 * booking; and the list of units says which are not free for those hours, why,
 * and by whom only to a person who may read that record.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const one_day_js_1 = require("../helpers/one-day.js");
let opened;
const shared = () => (opened ??= (0, booking_edges_world_js_1.edgesWorld)('booking-edges-hold'));
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
const at = (days, time = '09:00') => `${(0, one_day_js_1.utcDay)(days)}T${time}`;
const shown = (civil) => civil.replace('T', ' ');
const WHEN = `${agent_world_js_1.NS}:input.custom_rental_orders_unit_hold_when`;
const WHICH = `${agent_world_js_1.NS}:input.custom_rental_orders_unit_hold_resource`;
const hours = (start, end, unit = '') => ({
    taskStage: 'prepare',
    [`${WHEN}:start`]: start,
    [`${WHEN}:end`]: end,
    [WHICH]: unit,
});
const refusal = (run) => run.then(() => null, (error) => error);
(0, node_test_1.default)('Hold starts from the order’s dates; other hours are compared; a booked date is not changed beside its booking', async () => {
    const w = await shared();
    const make = await w.setting('D1');
    const unit = (await make.unit('Loader D1')).recordId;
    const [starts, ends] = [at(10), at(12)];
    const rental = await w.agreedRental(make, 'Rental D1', starts, ends);
    const page = (0, booking_edges_world_js_1.pageOf)(w.world, w.TYPES.rental, rental);
    const form = await page.post('unit_hold');
    strict_1.default.match(form, new RegExp(`:start" value="${starts}"`, 'u'), form);
    strict_1.default.match(form, new RegExp(`:end" value="${ends}"`, 'u'));
    // The order's own hours: nothing to compare.
    const same = await page.post('unit_hold', hours(starts, ends, unit));
    strict_1.default.match(same, /data-task-prepared/u, same);
    strict_1.default.doesNotMatch(same, /data-task-period-differs/u);
    // Other hours: both are shown before anything is held.
    const later = at(13);
    const other = await page.post('unit_hold', hours(starts, later, unit));
    strict_1.default.ok(other.includes(`This Rental orders says ${shown(starts)} to ${shown(ends)}. You chose ${shown(starts)} to ${shown(later)}.`), `the review did not compare the hours: ${other}`);
    await w.book(rental, unit, starts, ends);
    strict_1.default.doesNotMatch(await page.actions(), /data-booking-notice="period"/u);
    // HIRE-RIGHT-1: the order's dates are the booking's now: neither is changed
    // to another time, and the refusal says the way out.
    for (const [local, side, value] of [
        ['ends_at', 'end', later],
        ['starts_at', 'start', later],
    ]) {
        const kept = await refusal(w.setDate(rental, local, value));
        strict_1.default.equal(kept.code, 'MODULE_BOOKED_DATE_KEPT');
        strict_1.default.match(kept.message, new RegExp(`is also the ${side} of this record's booking \\(Fleet unit\\).*cancel the booking, change the dates here and hold Fleet unit again\\.`, 'u'));
    }
    strict_1.default.doesNotMatch(await page.actions(), /data-booking-notice="period"/u);
    const [booked] = await bookings(w, rental);
    strict_1.default.deepEqual([booked.start, booked.end, booked.state], [starts, ends, 'confirmed'], 'the booking moved by itself');
    // Other hours were chosen when it was held: the page shows both, and the
    // order's date may still be put to what is booked, and to nothing else.
    const other2 = (await make.unit('Loader D1b')).recordId;
    const second = await w.agreedRental(make, 'Rental D1b', starts, ends);
    await w.book(second, other2, starts, later);
    const said = await (0, booking_edges_world_js_1.pageOf)(w.world, w.TYPES.rental, second).actions();
    strict_1.default.ok(said.includes(`Fleet unit is booked for ${shown(starts)} to ${shown(later)}, but this Rental orders says ${shown(starts)} to ${shown(ends)}. The booking was not moved.`), `the page did not say the dates differ: ${said}`);
    strict_1.default.ok(await refusal(w.setDate(second, 'ends_at', at(14))));
    await w.setDate(second, 'ends_at', later);
    strict_1.default.doesNotMatch(await (0, booking_edges_world_js_1.pageOf)(w.world, w.TYPES.rental, second).actions(), /data-booking-notice="period"/u);
});
(0, node_test_1.default)('the list says which units are not free for the hours, and why', async () => {
    const w = await shared();
    const make = await w.setting('D2');
    const [free, taken, repair] = [
        (await make.unit('Loader D2 free')).recordId,
        (await make.unit('Loader D2 taken')).recordId,
        (await make.unit('Loader D2 repair')).recordId,
    ];
    const [starts, ends] = [at(20), at(22)];
    const first = await w.agreedRental(make, 'Rental D2 first', starts, ends);
    await w.book(first, taken, starts, ends);
    await w.move(w.TYPES.unit, repair, 'send_to_repair');
    const second = await w.agreedRental(make, 'Rental D2 second', starts, ends);
    const page = (0, booking_edges_world_js_1.pageOf)(w.world, w.TYPES.rental, second);
    const option = (html, id) => new RegExp(`<option value="${id}"[^>]*>([^<]*)</option>`, 'u').exec(html)?.[1];
    const form = await page.post('unit_hold');
    strict_1.default.equal(option(form, free), 'Loader D2 free');
    strict_1.default.equal(option(form, repair), 'Loader D2 repair (not available: In repair now)', 'a unit in repair was offered as free');
    strict_1.default.equal(option(form, taken), `Loader D2 taken (not available: booked ${shown(starts)} to ${shown(ends)} by Rental orders Rental D2 first)`, 'a taken unit was offered as free');
    // Free again on other days; the unit in repair is not.
    const moved = await page.post('unit_hold', hours(at(30), at(31)));
    strict_1.default.equal(option(moved, taken), 'Loader D2 taken');
    strict_1.default.match(option(moved, repair), /not available/u);
    // Chosen all the same: the review says so, and Confirm is refused.
    const chosen = await page.post('unit_hold', hours(starts, ends, repair));
    strict_1.default.match(chosen, /Loader D2 repair is not available: In repair now\./u);
    const confirmed = await page.post('unit_hold', {
        taskStage: 'confirm',
        preparedId: /name="preparedId" value="([^"]+)"/u.exec(chosen)[1],
    });
    strict_1.default.match(confirmed, /is marked unavailable and cannot be booked\./u);
    const refused = await refusal(w.book(second, repair, starts, ends));
    strict_1.default.match(String(refused), /booking\.resourceBlocked/u);
});
/** What the order's booking is, as stored. */
async function bookings(w, ownerId) {
    const admin = new pg_1.default.Pool({ connectionString: w.world.databaseUrl });
    try {
        return (await admin.query(`SELECT c.entered_interval->>'start' AS start, c.entered_interval->>'end' AS end, c.state
           FROM platform.booking_commitments c JOIN platform.booking_owner_cursors o USING (owner_key)
          WHERE o.record_id=$1`, [ownerId])).rows;
    }
    finally {
        await admin.end();
    }
}
