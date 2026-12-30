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
// postgres-suite: postgres-395 (estimate 310 s)
/**
 * HIRE-CORRECT-1, slice 1: "Change dates" on the record that carries the
 * booking. Prices worked out by hand: a day is 100.00 and each order has one
 * delivery of 25.00, so 2 days are 225.00, 3 days 325.00 and 1 day 125.00.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const hire_correct_world_js_1 = require("../helpers/hire-correct-world.js");
let opened;
const shared = () => (opened ??= (0, hire_correct_world_js_1.correctWorld)('hire-dates').then(async (w) => {
    await w.publishPrices();
    return w;
}));
(0, node_test_1.after)(async () => {
    await (await opened)?.close().catch(() => undefined);
});
const refused = (run) => run.then(() => 'done', (error) => String(error.message));
const DATES = 'unit_change_dates';
/** A confirmed booking of one unit, from day `from` to day `until`. */
async function hired(code, from, until) {
    const w = await shared();
    const make = await w.setting(code);
    const unit = (await make.unit(`Loader ${code}`)).recordId;
    const [starts, ends] = [(0, hire_correct_world_js_1.at)(from), (0, hire_correct_world_js_1.at)(until)];
    const rental = await w.agreedRental(make, `Rental ${code}`, starts, ends);
    const booked = await w.book(rental, unit, starts, ends);
    return { w, make, unit, rental, starts, ends, booked };
}
(0, node_test_1.default)('longer and shorter: the page opens with the booked dates, shows the price before the yes, and booking and order change together', async () => {
    const { w, rental, starts, ends } = await hired('H1', 10, 12);
    const page = (0, booking_edges_world_js_1.pageOf)(w.world, hire_correct_world_js_1.RENTAL, rental);
    const form = await page.post(DATES);
    strict_1.default.match(form, new RegExp(`:start" value="${starts}"`, 'u'), form);
    strict_1.default.match(form, new RegExp(`:end" value="${ends}"`, 'u'));
    const same = await page.post(DATES, (0, hire_correct_world_js_1.typed)(starts, ends));
    strict_1.default.match(same, /is booked for these dates already/u, same);
    const later = (0, hire_correct_world_js_1.at)(13);
    const review = await page.post(DATES, (0, hire_correct_world_js_1.typed)(starts, later));
    for (const words of [
        `The booking of Loader H1 changes from ${(0, hire_correct_world_js_1.shown)(starts)} to ${(0, hire_correct_world_js_1.shown)(ends)} to ${(0, hire_correct_world_js_1.shown)(starts)} to ${(0, hire_correct_world_js_1.shown)(later)}.`,
        `“Ends at” of this Rental orders changes with it, to ${(0, hire_correct_world_js_1.shown)(later)}.`,
        'CAD 325.00 before tax. For the dates now: CAD 225.00.',
    ])
        strict_1.default.ok(review.includes(words), `${words}\n${review}`);
    // Nothing before the yes.
    strict_1.default.deepEqual(await w.booked(rental), [starts, ends]);
    strict_1.default.deepEqual(await w.dates(rental), [starts, ends]);
    const confirm = { taskStage: 'confirm', preparedId: (0, hire_correct_world_js_1.preparedId)(review) };
    const done = await page.post(DATES, confirm);
    strict_1.default.match(done, /data-task-result/u, done);
    strict_1.default.deepEqual(await w.booked(rental), [starts, later]);
    strict_1.default.deepEqual(await w.dates(rental), [starts, later]);
    const { revision } = await w.booking(rental);
    await page.post(DATES, confirm);
    strict_1.default.equal((await w.booking(rental)).revision, revision, 'moved twice');
    const sooner = (0, hire_correct_world_js_1.at)(11);
    const shorter = await (0, booking_edges_world_js_1.pageOf)(w.world, hire_correct_world_js_1.RENTAL, rental).post(DATES, (0, hire_correct_world_js_1.typed)(starts, sooner));
    strict_1.default.ok(shorter.includes('CAD 125.00 before tax. For the dates now: CAD 325.00.'), shorter);
});
(0, node_test_1.default)('another booking in the way is named and refused; one made after the review is refused too, and neither the booking nor the order moves', async () => {
    const { w, make, unit, rental, starts, ends } = await hired('H2', 20, 22);
    const other = await w.agreedRental(make, 'Next one', (0, hire_correct_world_js_1.at)(24), (0, hire_correct_world_js_1.at)(26));
    await w.book(other, unit, (0, hire_correct_world_js_1.at)(24), (0, hire_correct_world_js_1.at)(26));
    const page = (0, booking_edges_world_js_1.pageOf)(w.world, hire_correct_world_js_1.RENTAL, rental);
    const blocked = await page.post(DATES, (0, hire_correct_world_js_1.typed)(starts, (0, hire_correct_world_js_1.at)(25)));
    strict_1.default.ok(blocked.includes(`Loader H2 is not free for these dates: booked ${(0, hire_correct_world_js_1.shown)((0, hire_correct_world_js_1.at)(24))} to ${(0, hire_correct_world_js_1.shown)((0, hire_correct_world_js_1.at)(26))} by Rental orders Next one.`), blocked);
    strict_1.default.doesNotMatch(blocked, /value="confirm"/u);
    // Up to the very moment the next one begins it is free.
    const review = await page.post(DATES, (0, hire_correct_world_js_1.typed)(starts, (0, hire_correct_world_js_1.at)(24)));
    strict_1.default.match(review, /data-task-prepared/u, review);
    const between = await w.agreedRental(make, 'Between', (0, hire_correct_world_js_1.at)(22), (0, hire_correct_world_js_1.at)(23));
    await w.book(between, unit, (0, hire_correct_world_js_1.at)(22), (0, hire_correct_world_js_1.at)(23));
    const late = await page.post(DATES, {
        taskStage: 'confirm',
        preparedId: (0, hire_correct_world_js_1.preparedId)(review),
    });
    strict_1.default.match(late, /was taken for part of these hours/u, late);
    strict_1.default.deepEqual(await w.booked(rental), [starts, ends]);
    strict_1.default.deepEqual(await w.dates(rental), [starts, ends]);
});
(0, node_test_1.default)('once handed over only the end changes, also when the start was a moment and not a minute', async () => {
    const w = await shared();
    const make = await w.setting('H3');
    const unit = await w.stocked(make, 'Loader H3');
    const [starts, ends] = [(0, hire_correct_world_js_1.at)(-1, '00:00'), (0, hire_correct_world_js_1.at)(3)];
    const rental = await w.agreedRental(make, 'Rental H3', starts, ends);
    const held = await w.press(rental, 'hold', {
        resourceId: unit,
        quantity: '1',
        interval: { kind: 'now', end: ends },
    });
    const agreed = await w.press(rental, 'confirm', {
        bookingId: held.bookingId,
        bookingRevision: held.revision,
    });
    const start0 = (0, booking_edges_world_js_1.pageOf)(w.world, hire_correct_world_js_1.RENTAL, rental);
    const handOver = await start0.post('unit_start', { taskStage: 'prepare' });
    const out = await start0.post('unit_start', {
        taskStage: 'confirm',
        preparedId: (0, hire_correct_world_js_1.preparedId)(handOver),
    });
    strict_1.default.match(out, /data-task-result/u, out);
    const before = await w.booking(rental);
    strict_1.default.equal(before.state, 'inUse');
    strict_1.default.ok(agreed.revision < before.revision);
    const start = await w.wall(before.start);
    const page = (0, booking_edges_world_js_1.pageOf)(w.world, hire_correct_world_js_1.RENTAL, rental);
    const moved = await page.post(DATES, (0, hire_correct_world_js_1.typed)((0, hire_correct_world_js_1.at)(1), (0, hire_correct_world_js_1.at)(4)));
    strict_1.default.match(moved, /its booking can no longer change/u, moved);
    const review = await page.post(DATES, (0, hire_correct_world_js_1.typed)(start, (0, hire_correct_world_js_1.at)(4)));
    strict_1.default.ok(review.includes(`Price if it comes back on ${(0, hire_correct_world_js_1.shown)((0, hire_correct_world_js_1.at)(4))}: CAD `), review);
    const done = await page.post(DATES, {
        taskStage: 'confirm',
        preparedId: (0, hire_correct_world_js_1.preparedId)(review),
    });
    strict_1.default.match(done, /data-task-result/u, done);
    const now = await w.booking(rental);
    strict_1.default.deepEqual(now.start, before.start);
    strict_1.default.equal(await w.wall(now.end), (0, hire_correct_world_js_1.at)(4));
    // The order's own start was another one, and stays.
    strict_1.default.deepEqual(await w.dates(rental), [starts, (0, hire_correct_world_js_1.at)(4)]);
});
(0, node_test_1.default)('the same press twice is one change; of two people one wins; a press that did not read whether the order follows is refused', async () => {
    const { w, rental, starts, booked } = await hired('H4', 30, 32);
    const press = (end, key, ownerDates) => w.world.invoke(`${hire_correct_world_js_1.RENTAL}_unit_change_interval`, {
        recordId: rental,
        expectedRevision: revision,
        arguments: {
            bookingId: booked.bookingId,
            bookingRevision: booked.revision,
            interval: { kind: 'time', start: starts, end },
            ...(ownerDates !== undefined && { ownerDates }),
        },
    }, { idempotencyKey: key });
    const revision = await w.revision(rental);
    strict_1.default.match(await refused(press((0, hire_correct_world_js_1.at)(33), (0, node_crypto_1.randomUUID)())), /datesReviewRequired/u);
    strict_1.default.match(await refused(press((0, hire_correct_world_js_1.at)(33), (0, node_crypto_1.randomUUID)(), false)), /datesReviewChanged/u);
    const key = (0, node_crypto_1.randomUUID)();
    const both = await Promise.allSettled([
        press((0, hire_correct_world_js_1.at)(33), key, true),
        press((0, hire_correct_world_js_1.at)(33), key, true),
        press((0, hire_correct_world_js_1.at)(34), (0, node_crypto_1.randomUUID)(), true),
    ]);
    const won = both.filter((one) => one.status === 'fulfilled');
    strict_1.default.ok(won.length >= 1, JSON.stringify(both));
    const after = await w.booking(rental);
    strict_1.default.equal(after.revision, booked.revision + 1);
    strict_1.default.deepEqual(await w.dates(rental), await w.booked(rental));
    strict_1.default.equal(await w.revision(rental), revision + 1);
});
(0, node_test_1.default)('a second booking by the same dates of the order is named, and nothing moves', async () => {
    const { w, make, rental, starts, ends, booked } = await hired('H6', 50, 52);
    const spare = (await make.unit('Loader H6 spare')).recordId;
    await w.world.invoke(`${hire_correct_world_js_1.RENTAL}_spare_hold`, {
        recordId: rental,
        expectedRevision: await w.revision(rental),
        arguments: {
            resourceId: spare,
            quantity: '1',
            interval: { kind: 'time', start: starts, end: ends },
        },
    });
    const page = (0, booking_edges_world_js_1.pageOf)(w.world, hire_correct_world_js_1.RENTAL, rental);
    const review = await page.post(DATES, (0, hire_correct_world_js_1.typed)(starts, (0, hire_correct_world_js_1.at)(53)));
    strict_1.default.ok(review.includes(`The dates of this Rental orders are also those of Loader H6 spare (booked ${(0, hire_correct_world_js_1.shown)(starts)} to ${(0, hire_correct_world_js_1.shown)(ends)}), which would be left behind.`), review);
    strict_1.default.match(await refused(w.press(rental, 'change_interval', {
        bookingId: booked.bookingId,
        bookingRevision: booked.revision,
        interval: { kind: 'time', start: starts, end: (0, hire_correct_world_js_1.at)(53) },
        ownerDates: true,
    })), /datesShared/u);
    strict_1.default.deepEqual(await w.booked(rental), [starts, ends]);
    strict_1.default.deepEqual(await w.dates(rental), [starts, ends]);
});
(0, node_test_1.default)('when the order cannot be written the booking does not move either', async () => {
    const { w, rental, starts, ends, booked } = await hired('H5', 40, 42);
    const table = await w.tableOf(hire_correct_world_js_1.RENTAL);
    await w.admin.query(`CREATE FUNCTION public.no_write() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'kept'; END $$`);
    await w.admin.query(`CREATE TRIGGER no_write BEFORE UPDATE ON ${table} FOR EACH ROW EXECUTE FUNCTION public.no_write()`);
    try {
        strict_1.default.notEqual(await refused(w.press(rental, 'change_interval', {
            bookingId: booked.bookingId,
            bookingRevision: booked.revision,
            interval: { kind: 'time', start: starts, end: (0, hire_correct_world_js_1.at)(43) },
            ownerDates: true,
        })), 'done');
    }
    finally {
        await w.admin.query(`DROP TRIGGER no_write ON ${table}`);
    }
    strict_1.default.deepEqual(await w.booked(rental), [starts, ends]);
    strict_1.default.deepEqual(await w.dates(rental), [starts, ends]);
    strict_1.default.equal((await w.booking(rental)).revision, booked.revision);
});
