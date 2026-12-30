"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-657 (estimate 240 s)
/**
 * CANCELLED-CHARGES-1 on PostgreSQL, the bills made together: the action that
 * cancels a record prepares its last bill in the same yes, up to that moment;
 * a record that is cancelled takes its lines with it, and a line that is
 * cancelled alone stops alone. Beside them a price by calendar month.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const cancelled_charges_js_1 = require("../helpers/cancelled-charges.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const TYPES = [cancelled_charges_js_1.KILNS, cancelled_charges_js_1.LOFTS, cancelled_charges_js_1.RACKS];
const AGREED = '2026-05-04T10:00';
const nine = (days) => days * rate_hires_js_1.DAY - rate_hires_js_1.HOUR;
(0, node_test_1.default)('CANCELLED-CHARGES-1: the bill a cancelling prepares, a record with its lines, and months', { timeout: 1_800_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('cancelled-charges-together', [cancelled_charges_js_1.LOANS], false, async (w) => {
        const f = await (0, cancelled_charges_js_1.cancelledWorld)(w, TYPES);
        await t.test('the stage prepares the bill: 1,200.00, 240.00 and 30.00, up to that moment and once', async () => {
            const on = await f.taken(cancelled_charges_js_1.KILNS, AGREED, 90);
            await on.elapsed(nine(30));
            // Read on its page before the yes: up to now, not only full periods.
            const asked = (0, rate_hires_js_1.words)((await on.post({
                operationId: `northstar.app:operation.${cancelled_charges_js_1.KILNS.local}_action_strike_off`,
                recordId: on.recordId,
                expectedRevision: String((await w.world.read(cancelled_charges_js_1.KILNS.local, on.recordId)).revision),
            })).html);
            for (const amount of [/1,?200\.00/u, /240\.00/u, /30\.00/u])
                strict_1.default.match(asked, amount, asked.slice(-2500));
            await on.act('strike_off');
            const bill = { first_firing: [3000], kiln_rate: [120000, 24000] };
            strict_1.default.deepEqual(await f.stands(on), bill);
            await on.elapsed(90 * rate_hires_js_1.DAY);
            strict_1.default.deepEqual(await f.press(on), bill);
            // Taken up again: that bill is undone, and all of it is owed anew.
            await on.act('take_up_again');
            strict_1.default.match((0, rate_hires_js_1.words)(await on.get()), /Already on an invoice, drafts included CAD 0\.00/u);
            await on.elapsed(120 * rate_hires_js_1.DAY);
            strict_1.default.deepEqual(await f.press(on), {
                first_firing: [3000],
                kiln_rate: [120000, 24000],
            });
        });
        await t.test('by month: 28 days of May and nine of June', async () => {
            const on = await f.taken(cancelled_charges_js_1.LOFTS, AGREED, 120);
            await on.elapsed(nine(37));
            await on.act('strike_off');
            await on.elapsed(110 * rate_hires_js_1.DAY);
            strict_1.default.deepEqual(await f.press(on), { loft_rent: [90323, 30000] });
        });
        await t.test('a rack and its places: struck off, all of them stop, and it is said once', async () => {
            const places = [];
            const rack = await f.taken(cancelled_charges_js_1.RACKS, AGREED, 90, async (id) => {
                for (const [from, to] of [
                    [AGREED, '2026-05-08T10:00'],
                    [AGREED, '2026-07-01T10:00'],
                    // Its own days begin only after the rack was struck off.
                    ['2026-06-01T10:00', '2026-07-01T10:00'],
                ])
                    places.push(await f.place(id, from, to));
                await f.placePrice(places[0].recordId, '100');
            });
            const [one, two, three] = places;
            await rack.elapsed(nine(12));
            await rack.act('strike_off');
            await rack.elapsed(80 * rate_hires_js_1.DAY);
            strict_1.default.equal((0, rate_hires_js_1.words)(await rack.get()).split('Cancelled on 16 May 2026, 09:00, and its charges stopped then: CAD 1,600.00 for the time before is still to bill.').length, 2, (0, rate_hires_js_1.words)(await rack.get()).slice(-2500));
            await f.press(rack);
            strict_1.default.deepEqual(await f.stands(one), { place_rate: [40000] });
            strict_1.default.deepEqual(await f.stands(two), { place_rate: [120000] });
            strict_1.default.deepEqual(await f.stands(three), {});
        });
        await t.test('a place moved to another rack brings its own days, and takes none of that rack', async () => {
            const open = [];
            const other = [];
            const two = '2026-08-01T10:00';
            const from = await f.rack(async (id) => {
                open.push((await f.place(id, AGREED, two)).recordId);
                open.push((await f.place(id, AGREED, two)).recordId);
            });
            const into = await f.rack(async (id) => {
                other.push((await f.place(id, AGREED, two)).recordId);
                other.push((await f.place(id, AGREED, two)).recordId);
            });
            await into.elapsed(0);
            await into.act('take');
            await into.elapsed(5 * rate_hires_js_1.DAY);
            await into.act('strike_off');
            await into.elapsed(15 * rate_hires_js_1.DAY);
            await into.act('start_over');
            await into.elapsed(20 * rate_hires_js_1.DAY);
            await f.movePlaces(from.recordId, [open[0]], into.recordId);
            await into.elapsed(21 * rate_hires_js_1.DAY);
            await f.movePlaces(into.recordId, [other[0]], from.recordId);
            // Both racks are struck off for good on day 30.
            await into.elapsed(30 * rate_hires_js_1.DAY);
            for (const rack of [from, into]) {
                await rack.act('take');
                await rack.act('strike_off');
            }
            await into.elapsed(100 * rate_hires_js_1.DAY);
            for (const rack of [from, into])
                await f.press(rack);
            const of = async (recordId) => (await f.stands({ recordId })).place_rate;
            // Thirty days, and twenty where ten were cancelled.
            strict_1.default.deepEqual(await of(open[0]), [300000]);
            strict_1.default.deepEqual(await of(open[1]), [300000]);
            strict_1.default.deepEqual(await of(other[0]), [200000]);
            strict_1.default.deepEqual(await of(other[1]), [200000]);
        });
        t.diagnostic(await (0, rate_hires_js_1.databaseSize)(w.pool));
    }, { onTestClock: true, more: (0, cancelled_charges_js_1.design)(TYPES) });
});
