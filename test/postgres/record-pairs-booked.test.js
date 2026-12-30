"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-599 (estimate 150 s)
/**
 * RECORD-FOLLOWS-2 on a database: the end of a booking is the date that is
 * followed. "Change dates" moves the booking, the order's own dates and the job
 * that brings the thing back, in one commit and with one yes; nobody types the
 * day twice.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const record_follows_js_1 = require("../../packages/runtime/src/record-follows.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const booked_pairs_js_1 = require("../helpers/booked-pairs.js");
const hire_correct_world_js_1 = require("../helpers/hire-correct-world.js");
const record_follows_fixture_js_1 = require("../helpers/record-follows-fixture.js");
const press_followed_js_1 = require("../helpers/press-followed.js");
const DATES = 'unit_change_dates';
const day = (days) => (0, hire_correct_world_js_1.at)(days).slice(0, 10);
(0, node_test_1.default)('the end of a booking is followed', { timeout: 900_000 }, async (t) => {
    const w = await (0, hire_correct_world_js_1.correctWorld)('record-pairs-booked', (authored) => [
        (0, hire_correct_world_js_1.datesChange)(authored),
        ...(0, booked_pairs_js_1.bookedPairs)(),
    ]);
    /** The rides of an order, by day: which way, its stage, its day. */
    const rides = async (rental) => {
        const { rows } = await w.admin.query(`SELECT to_jsonb(f) AS row FROM ${await w.tableOf(`custom_${booked_pairs_js_1.JOB}`)} f WHERE to_jsonb(f)::text LIKE '%' || $1 || '%'`, [rental]);
        return rows
            .map(({ row }) => {
            const cells = Object.values(row).map(String);
            const last = (part) => cells.find((v) => v.includes(`:${part}.`))?.split(`${booked_pairs_js_1.JOB}_`)[1];
            return {
                recordId: String(row.record_id),
                words: `${String(last('option')).replace('direction_', '')} ${String(last('state'))} ${String(cells.find((v) => /^\d{4}-\d\d-\d\d$/u.test(v)))}`,
            };
        })
            .sort((a, b) => (a.words.slice(-10) < b.words.slice(-10) ? -1 : 1));
    };
    const words = async (rental) => (await rides(rental)).map((one) => one.words);
    let prices;
    /** A confirmed booking of one thing; the order's dates are typed once, and
     * the two rides are asked for with them. */
    const hired = async (code, from, until) => {
        await (prices ??= w.publishPrices());
        const make = await w.setting(code);
        const unit = (await make.unit(`Loader ${code}`)).recordId;
        const { recordId: rental } = await make.rental(`Rental ${code}`, (0, hire_correct_world_js_1.at)(from), (0, hire_correct_world_js_1.at)(until));
        const agree = (0, record_follows_fixture_js_1.act)(hire_correct_world_js_1.RENTAL.replace('custom_', ''), 'agree');
        await w.approved(hire_correct_world_js_1.RENTAL, rental, 'agree');
        await (0, press_followed_js_1.pressFollowed)(w.world.runtime, agree, {
            recordId: rental,
            expectedRevision: await w.revision(rental),
        });
        const booked = await w.book(rental, unit, (0, hire_correct_world_js_1.at)(from), (0, hire_correct_world_js_1.at)(until));
        return { make, unit, rental, booked };
    };
    try {
        await t.test('the page says the ride moves, before one yes; booking, order and ride move together, once', async () => {
            const { rental } = await hired('P1', 10, 12);
            strict_1.default.deepEqual(await words(rental), [
                `out planned ${day(10)}`,
                `back planned ${day(12)}`,
            ]);
            const before = await rides(rental);
            const page = (0, booking_edges_world_js_1.pageOf)(w.world, hire_correct_world_js_1.RENTAL, rental);
            const review = await page.post(DATES, (0, hire_correct_world_js_1.typed)((0, hire_correct_world_js_1.at)(10), (0, hire_correct_world_js_1.at)(14)));
            strict_1.default.match(review, /<section data-follows>.*<li>Ride \(Back\) “Rental P1” moves from [^<]+<\/li><\/ul>/u, review);
            strict_1.default.doesNotMatch(review, /Ride \(Out\)/u);
            // Nothing before the yes.
            strict_1.default.deepEqual(await w.booked(rental), [(0, hire_correct_world_js_1.at)(10), (0, hire_correct_world_js_1.at)(12)]);
            strict_1.default.deepEqual(await words(rental), [
                `out planned ${day(10)}`,
                `back planned ${day(12)}`,
            ]);
            const confirm = {
                taskStage: 'confirm',
                preparedId: (0, hire_correct_world_js_1.preparedId)(review),
            };
            const done = await page.post(DATES, confirm);
            strict_1.default.match(done, /data-task-result/u, done);
            strict_1.default.match(done, /Ride \(Back\) “Rental P1” moves from/u);
            const { revision } = await w.booking(rental);
            await page.post(DATES, confirm);
            strict_1.default.equal((await w.booking(rental)).revision, revision);
            strict_1.default.deepEqual(await w.booked(rental), [(0, hire_correct_world_js_1.at)(10), (0, hire_correct_world_js_1.at)(14)]);
            strict_1.default.deepEqual(await w.dates(rental), [(0, hire_correct_world_js_1.at)(10), (0, hire_correct_world_js_1.at)(14)]);
            strict_1.default.deepEqual(await words(rental), [
                `out planned ${day(10)}`,
                `back planned ${day(14)}`,
            ]);
            strict_1.default.deepEqual((await rides(rental)).map((one) => one.recordId), before.map((one) => one.recordId), 'the same two rides');
            // Another hour of the same day moves the booking and no ride.
            const hour = await (0, booking_edges_world_js_1.pageOf)(w.world, hire_correct_world_js_1.RENTAL, rental).post(DATES, (0, hire_correct_world_js_1.typed)((0, hire_correct_world_js_1.at)(10), (0, hire_correct_world_js_1.at)(14, '15:00')));
            strict_1.default.match(hour, /data-task-prepared/u, hour);
            strict_1.default.doesNotMatch(hour, /data-follows/u, hour);
        });
        await t.test('without the yes, or by an assistant, neither the booking nor anything else moves', async () => {
            const { rental, booked } = await hired('P2', 20, 22);
            const press = (channel) => w.press(rental, 'change_interval', {
                bookingId: booked.bookingId,
                bookingRevision: booked.revision,
                interval: { kind: 'time', start: (0, hire_correct_world_js_1.at)(20), end: (0, hire_correct_world_js_1.at)(25) },
                ownerDates: true,
            }, channel ? { channel } : {});
            await strict_1.default.rejects(press(), (error) => error instanceof record_follows_js_1.RecordFollowsReview &&
                error.sentences.length === 1);
            await strict_1.default.rejects(press('AGENT'), (error) => error instanceof record_follows_js_1.RecordFollowsRefusal);
            strict_1.default.deepEqual(await w.booked(rental), [(0, hire_correct_world_js_1.at)(20), (0, hire_correct_world_js_1.at)(22)]);
            strict_1.default.deepEqual(await w.dates(rental), [(0, hire_correct_world_js_1.at)(20), (0, hire_correct_world_js_1.at)(22)]);
            strict_1.default.deepEqual(await words(rental), [
                `out planned ${day(20)}`,
                `back planned ${day(22)}`,
            ]);
        });
        await t.test('the ride has begun: the dates change all the same, and it is named', async () => {
            const { rental } = await hired('P3', 30, 32);
            const [, back] = await rides(rental);
            await (0, press_followed_js_1.pressFollowed)(w.world.runtime, (0, record_follows_fixture_js_1.act)(booked_pairs_js_1.JOB, 'start'), {
                recordId: back.recordId,
                expectedRevision: (await w.world.read(`custom_${booked_pairs_js_1.JOB}`, back.recordId)).revision,
            });
            const page = (0, booking_edges_world_js_1.pageOf)(w.world, hire_correct_world_js_1.RENTAL, rental);
            const review = await page.post(DATES, (0, hire_correct_world_js_1.typed)((0, hire_correct_world_js_1.at)(30), (0, hire_correct_world_js_1.at)(34)));
            strict_1.default.match(review, /is started already, so it stays as it is/u, review);
            const done = await page.post(DATES, {
                taskStage: 'confirm',
                preparedId: (0, hire_correct_world_js_1.preparedId)(review),
            });
            strict_1.default.match(done, /data-task-result/u, done);
            strict_1.default.deepEqual(await w.booked(rental), [(0, hire_correct_world_js_1.at)(30), (0, hire_correct_world_js_1.at)(34)]);
            strict_1.default.deepEqual(await words(rental), [
                `out planned ${day(30)}`,
                `back under_way ${day(32)}`,
            ]);
        });
        await t.test('two people at once: one change, and the ride stands where the booking ends', async () => {
            const { rental } = await hired('P4', 40, 42);
            const [a, b] = [43, 44].map((end) => ({
                end,
                page: (0, booking_edges_world_js_1.pageOf)(w.world, hire_correct_world_js_1.RENTAL, rental),
            }));
            const reviews = await Promise.all([a, b].map(({ page, end }) => page.post(DATES, (0, hire_correct_world_js_1.typed)((0, hire_correct_world_js_1.at)(40), (0, hire_correct_world_js_1.at)(end)))));
            await Promise.all([a, b].map(({ page }, n) => page.post(DATES, {
                taskStage: 'confirm',
                preparedId: (0, hire_correct_world_js_1.preparedId)(reviews[n]),
            })));
            const [, end] = await w.booked(rental);
            strict_1.default.ok([(0, hire_correct_world_js_1.at)(43), (0, hire_correct_world_js_1.at)(44)].includes(end), end);
            strict_1.default.deepEqual(await w.dates(rental), [(0, hire_correct_world_js_1.at)(40), end]);
            strict_1.default.deepEqual(await words(rental), [
                `out planned ${day(40)}`,
                `back planned ${end.slice(0, 10)}`,
            ]);
        });
    }
    finally {
        await w.close();
    }
});
