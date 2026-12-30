"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-321 (estimate 353 s)
/**
 * PAIRS-1: pairs whose design reads differently by which part came first,
 * pressed on PostgreSQL. Two of them behave the same. The third was silent: a
 * second action into the stage that posts, posts nothing. JOB-RIGHT-1 refuses
 * it when it is made (kept-records.test.ts of test/unit), and an app that has
 * one from before keeps it and is told.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const part_pairs_world_js_1 = require("../helpers/part-pairs-world.js");
const BOOKED = ['booking.tracked', 'booking.job', 'booking.hours'];
const HOURS_FIRST = ['booking.tracked', 'booking.hours', 'booking.job'];
for (const [name, parts] of [
    ['pairs-hours-last', BOOKED],
    ['pairs-hours-first', HOURS_FIRST],
])
    (0, node_test_1.default)(`${parts.join(', ')}: working hours hold for both records`, async () => {
        const { book } = await (0, part_pairs_world_js_1.hoursWorld)(name, parts);
        // 2 March 2031 is a Sunday.
        for (const from of ['order', 'job']) {
            const hour = from === 'order' ? '10' : '12';
            strict_1.default.match(await book(from, `2031-03-02T${hour}:00`, `2031-03-02T${hour}:30`), /booking\.outsideWorkingCalendar/u);
            strict_1.default.equal(await book(from, `2031-03-03T${hour}:00`, `2031-03-03T${hour}:30`), 'booked');
        }
    });
for (const [name, parts] of [
    ['pairs-stages-first', ['stage.plain', 'books.bill', 'price.once']],
    ['pairs-price-first', ['books.bill', 'price.once', 'stage.plain']],
])
    (0, node_test_1.default)(`${parts.join(', ')}: a price is published from an agreed order`, async () => {
        strict_1.default.equal(await (0, part_pairs_world_js_1.priceAfterAgreed)(name, parts), 'succeeded');
    });
(0, node_test_1.default)('an app that has a second action into the stage that posts keeps it as it was, and it says so', async () => {
    strict_1.default.deepEqual(await (0, part_pairs_world_js_1.secondWayIn)('pairs-second-way'), {
        says: 'This action does not write to the books: only “Agree” posts.',
        agreeSays: null,
        phone: 'succeeded',
        stage: 'agreed',
        entries: 0,
        reopen: 'succeeded',
        after: 'draft',
    });
});
