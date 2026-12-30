"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-663 (estimate 200 s)
/**
 * GOING-OUT-1 on PostgreSQL: a pump whose booked end has passed goes out with a
 * new end, on the hand-over's own page, in one yes: its booking, the dates of
 * the hire, the stock and the price follow, or none of it does. A day is 90.00.
 * Hires and pumps are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const far_dates_js_1 = require("../../packages/canonical-model/src/far-dates.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const proof_hire_price_js_1 = require("../helpers/proof-hire-price.js");
const proof_hire_stock_js_1 = require("../helpers/proof-hire-stock.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const dates = {
    name: 'The dates of a hire can be changed',
    draft: (authored) => {
        const targets = (0, index_js_1.slotDatesTargets)(authored);
        return (0, index_js_1.draftSlotDates)(targets, {
            action: 'allowDates',
            slotId: proof_hire_stock_js_1.SLOT,
            ...targets.find((t) => t.slotId === proof_hire_stock_js_1.SLOT).suggested,
        });
    },
};
const late = {
    name: 'A pump goes out after its booked end',
    draft: (authored) => (0, index_js_1.draftSlotLate)((0, index_js_1.slotLateTargets)(authored), {
        action: 'allowLate',
        slotId: proof_hire_stock_js_1.SLOT,
    }),
};
(0, node_test_1.default)('out after its booked end', { timeout: 900_000 }, (t) => 
// Installed as one application, as a company that begins with it.
(0, proof_world_js_1.withProofWorld)('going-out-late', [], (w) => story(t, w), [
    ...proof_hire_stock_js_1.STOCK_STEPS,
    dates,
    late,
]));
async function story(t, w) {
    await w.books();
    const alder = await w.party('Alder');
    const birk = await w.party('Birk');
    // The day of the company, which is not the day in UTC for some hours.
    const today = (0, proof_hire_price_js_1.later)((0, far_dates_js_1.todayIn)(proof_world_js_1.ZONE, Date.now()) + 'T09:00', 0);
    const day = (n, time = '09:00') => (0, proof_hire_price_js_1.later)(today, n).slice(0, 11) + time;
    const iso = (civil) => new Date((0, proof_world_js_1.at)(civil)).toISOString();
    const y = await (0, proof_hire_stock_js_1.stocked)(w, { since: iso(day(-6)) });
    const holder = await y.hire(alder, day(-6), day(-5));
    await w.publish(proof_hire_stock_js_1.HIRE, holder.id, 'Hire rate', {
        day: '90',
        week: '700',
        fourWeek: '3000',
    });
    /** Booked six days ago; now it is today. */
    const booked = async (who, pump, from, to) => {
        await w.clock(day(-6, '10:00'));
        const one = await y.booked(who, pump, day(from), day(to));
        await w.clock(Date.now());
        return one;
    };
    const booking = async (one) => (await w.pool.query(`SELECT state,lower(agreed_interval) AS start,upper(agreed_interval) AS end
             FROM platform.booking_commitments WHERE booking_id=$1`, [one.booking().bookingId])).rows[0];
    /** Until when it is booked, and until when the hire says. */
    const ends = async (one) => [
        (await booking(one)).end.toISOString(),
        new Date((await w.world.read(proof_hire_stock_js_1.HIRE, one.id)).values[`${proof_world_js_1.N}field.${proof_hire_stock_js_1.HIRE}_ends_at`].instant).toISOString(),
    ];
    const interval = (from, to) => ({
        kind: 'time',
        start: day(from),
        end: to,
    });
    const out = (one, from, to) => (0, proof_hire_stock_js_1.refusal)(one.step('start', {
        ...one.now(),
        reason: null,
        interval: interval(from, to),
        ownerDates: true,
    }));
    const handOver = async (id, typed) => {
        const task = (0, booking_edges_world_js_1.pageOf)(w.world, proof_hire_stock_js_1.HIRE, id);
        const opened = await task.post('pump_start');
        const review = await task.post('pump_start', {
            taskStage: 'prepare',
            ...typed,
        });
        const preparedId = /name="preparedId" value="([^"]+)"/u.exec(review)?.[1];
        return {
            opened: (0, proof_world_js_1.words)(opened),
            review: (0, proof_world_js_1.words)(review),
            yes: async () => (0, proof_world_js_1.words)(await task.post('pump_start', {
                taskStage: 'confirm',
                preparedId: preparedId,
            })),
            offered: preparedId !== undefined,
        };
    };
    /** What the review said it comes to. */
    let said = '';
    const old = await booked(alder, y.p1, -3, -1);
    await t.test('never without the new end; with it, all of it', async () => {
        const none = await handOver(old.id, {});
        strict_1.default.match(none.opened, /Until when it is out now/u);
        strict_1.default.match(none.review, /Enter until when it is out now\./u);
        strict_1.default.equal(none.offered, false);
        strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(old.out()), /booking\.invalidStart/u);
        const past = await handOver(old.id, { bookingNewEnd: day(-1, '12:00') });
        strict_1.default.match(past.review, /has to be still to come/u);
        // A slip of the keyboard is said, and could be confirmed all the same.
        const far = await handOver(old.id, { bookingNewEnd: day(400) });
        strict_1.default.match(far.review, /“Until when it is out now” is \S+, 400 days from today\. That is further away than a year\./u);
        strict_1.default.ok(far.offered, far.review);
        const read = await handOver(old.id, { bookingNewEnd: day(2) });
        strict_1.default.doesNotMatch(read.review, /days from today/u);
        // It is billed from when it goes out, each day that has begun at 90.00.
        const days = Math.ceil(((0, proof_world_js_1.at)(day(2)) - Date.now()) / 86_400_000);
        said = `${String(days * 90)}.00`;
        for (const words of [
            /The booking of P-1 changes from .* to /u,
            /“Ends at” of this Hires changes with it/u,
            new RegExp(`CAD ${said.replace('.', '\\.')} before tax`, 'u'),
            // Two days were booked; after nine in the morning two are left as well.
            days === 2
                ? /That is the same as for the dates now\./u
                : /For the dates now: CAD 180\.00\./u,
        ])
            strict_1.default.match(read.review, words);
        strict_1.default.equal(await y.pieces(), '3/0', 'before the yes');
        strict_1.default.match(await read.yes(), /P-1|Hand over|done/u);
        strict_1.default.equal((await booking(old)).state, 'inUse');
        strict_1.default.deepEqual(await ends(old), [iso(day(2)), iso(day(2))]);
        strict_1.default.equal((await booking(old)).start.toISOString(), iso(day(-3)));
        strict_1.default.equal(await y.pieces(), '2/1');
    });
    await t.test('promised to somebody else: neither happens', async () => {
        const first = await booked(alder, y.p2, -3, -1);
        const next = await booked(birk, y.p2, 2, 4);
        const read = await handOver(first.id, { bookingNewEnd: day(3) });
        strict_1.default.match(read.review, /P-2 is not free for these dates: booked/u);
        strict_1.default.equal(read.offered, false);
        // Somebody who never saw the page.
        strict_1.default.match(await out(first, -3, day(3)), /booking\.newEndTaken/u);
        strict_1.default.notEqual((await booking(first)).state, 'inUse');
        strict_1.default.deepEqual(await ends(first), [iso(day(-1)), iso(day(-1))]);
        strict_1.default.equal(await y.pieces(), '2/1');
        // Another start, or an end before the booked one, is no new end.
        strict_1.default.match(await out(first, -2, day(1)), /booking\.(?:newEndOnly|startInPast)/u);
        strict_1.default.equal(await out(first, -3, day(1)), 'done');
        strict_1.default.equal((await booking(next)).state, 'confirmed');
        strict_1.default.equal(await y.pieces(), '1/2');
    });
    await t.test('the dates fail, so nothing went out', async () => {
        const one = await booked(alder, y.p3, -3, -1);
        // The booking and the stock are written first; the hire's own date is
        // what fails here, by a rule of the database.
        const { rows } = await w.pool.query(`SELECT x->>'physicalTableName' AS t,c->>'physicalName' AS c
         FROM platform.active_release_pointers p,
           jsonb_array_elements(north_star_internal.booking_projection(p.tenant_id,p.environment_id,p.release_id,'storageTargetPayload')->'entities') x,
           jsonb_array_elements(x->'columns') c
        WHERE x->>'entityId'=$1 AND c->>'canonicalFieldId'=$2`, [`${proof_world_js_1.N}entity.${proof_hire_stock_js_1.HIRE}`, `${proof_world_js_1.N}field.${proof_hire_stock_js_1.HIRE}_ends_at`]);
        const { t: table, c: column } = rows[0];
        await w.pool.query(`ALTER TABLE north_star_module.${table} ADD CONSTRAINT no_new_end CHECK (${column} < now()) NOT VALID`);
        strict_1.default.notEqual(await out(one, -3, day(1)), 'done');
        await w.pool.query(`ALTER TABLE north_star_module.${table} DROP CONSTRAINT no_new_end`);
        strict_1.default.equal(await y.pieces(), '1/2');
        strict_1.default.deepEqual(await ends(one), [iso(day(-1)), iso(day(-1))]);
        // Two people at once with the same page: it goes out once.
        const both = await Promise.all([
            out(one, -3, day(1)),
            out(one, -3, day(2)),
        ]);
        strict_1.default.deepEqual(both.filter((one) => one === 'done').length, 1, both.join());
        strict_1.default.equal(await y.pieces(), '0/3');
        const [end, dated] = await ends(one);
        strict_1.default.equal(end, dated, 'the booking and the hire say two things');
    });
    await t.test('the price is that of an end moved by hand', async () => {
        /** The booking as it stands now; the page moved it on. */
        const latest = async (one) => ({
            bookingId: one.booking().bookingId,
            bookingRevision: (await w.pool.query('SELECT revision FROM platform.booking_commitments WHERE booking_id=$1', [one.booking().bookingId])).rows[0].revision,
            reason: null,
        });
        await w.clock(day(2));
        await old.step('return', await latest(old));
        strict_1.default.equal(await old.generate(), 'succeeded');
        const late = await old.amounts();
        strict_1.default.deepEqual(late, [said], 'what the review said');
        // The same hire, whose end was changed while it could be.
        await w.clock(day(2, '10:00'));
        const byHand = await y.booked(alder, y.p1, day(3), day(5));
        await byHand.step('change_interval', {
            ...byHand.now(),
            interval: { kind: 'time', start: day(3), end: day(8) },
            ownerDates: true,
        });
        const went = (await w.pool.query(`SELECT effective_at AS at FROM platform.booking_history WHERE booking_id=$1 AND after_fact->>'state'='inUse' ORDER BY revision LIMIT 1`, [old.booking().bookingId])).rows[0].at;
        await w.clock(went.getTime() + 6 * 86_400_000);
        await byHand.step('start', await latest(byHand));
        await w.clock(day(8));
        await byHand.back();
        strict_1.default.equal(await byHand.generate(), 'succeeded');
        strict_1.default.deepEqual(late, await byHand.amounts());
    });
}
