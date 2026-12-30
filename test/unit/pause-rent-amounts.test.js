"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PAUSE-RENT-1: what time that did not work takes off, in every way of
 * billing, against amounts worked out by hand. The first day is Monday 4 May
 * 2026, 09:00; `d(2)` is two days later, 09:00. The hires are a test case only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const booking_pauses_js_1 = require("../../apps/web/src/booking-pauses.js");
const pause_words_js_1 = require("../../packages/customization/src/pause-words.js");
const billing_credited_js_1 = require("../../packages/postgres-provider/src/billing-credited.js");
const billing_generate_js_1 = require("../../packages/postgres-provider/src/billing-generate.js");
const bill_at_cap_js_1 = require("../helpers/bill-at-cap.js");
const rate_start_js_1 = require("../helpers/rate-start.js");
const start = (0, rate_start_js_1.at)('2026-05-04T09:00');
const d = (days, hours = 0) => start + days * rate_start_js_1.DAY + hours * rate_start_js_1.HOUR;
const hire = (days, use = {}) => ({
    prices: { day: 30 },
    agreed: start,
    out: start,
    back: d(days),
    ...use,
});
/** Every bill, pressed until nothing more is due a day after the return. */
const bills = (use) => (0, bill_at_cap_js_1.pressAll)(use, use.back + rate_start_js_1.DAY).bills.map((cents) => Number(cents) / 100);
for (const [name, use, expected] of [
    // Tuesday 09:00 to Thursday 09:00: 7 - 2 = 5 days, 5 x 30 = 150.
    ['whole days', hire(7, { pauses: [[d(1), d(3)]] }), [150]],
    // 6 hours: 6 days 18 hours are 7 started days, 7 x 30 = 210.
    ['part of a day', hire(7, { pauses: [[d(1), d(1, 6)]] }), [210]],
    // Twice 12 hours: 6 whole days are left, 6 x 30 = 180.
    [
        'two halves of a day',
        hire(7, {
            pauses: [
                [d(1), d(1, 12)],
                [d(4), d(4, 12)],
            ],
        }),
        [180],
    ],
    // Days 5 to 8 over the week's end: 5 x 30 = 150, then (14 - 3) x 30 = 330
    // less 150 = 180.
    [
        'over a change of week',
        hire(14, { schedule: 'days7', pauses: [[d(5), d(8)]] }),
        [150, 180],
    ],
    // 4 May to 10 June, down 30 May to 7 June. To 4 June: 31 days less 5 are 26,
    // 780. In all 37 less 8 are 29, 870, so 90 more.
    [
        'over a change of month',
        hire(37, { schedule: 'month', pauses: [[d(26), d(34)]] }),
        [780, 90],
    ],
    // 56 days, down days 26 to 30: 26 x 30 = 780, then 52 x 30 less that = 780.
    [
        'every 28 days',
        hire(56, { schedule: 'days28', pauses: [[d(26), d(30)]] }),
        [780, 780],
    ],
    // Days 1 to 3 and 2 to 5 overlap: days 1 to 5 are 4 days, 3 x 30 = 90.
    [
        'two that overlap',
        hire(7, {
            pauses: [
                [d(1), d(3)],
                [d(2), d(5)],
            ],
        }),
        [90],
    ],
    // Down all the time: nothing to bill.
    ['the whole hire', hire(7, { pauses: [[d(0), d(7)]] }), []],
    // Several prices, 100/400/1000: 9 days are 1 week and 2 days, 600; without
    // 2 of them 1 week, 400.
    [
        'cheapest of day and week',
        hire(9, { prices: bill_at_cap_js_1.LONG, pauses: [[d(3), d(5)]] }),
        [400],
    ],
])
    (0, node_test_1.default)(`the amounts by hand: ${name}`, () => {
        strict_1.default.deepEqual(bills(use), expected);
    });
(0, node_test_1.default)('billed early at the 28-day price: two days down move the moment by two days', () => {
    // 2 weeks 800, day 15 is 100 more, and on day 16 four hours of 25 cost the
    // last 100: 1000, the 28-day price, from day 15 and 4 hours on. With 2 days
    // down it is from day 17 and 4 hours on.
    const plain = hire(40, { prices: bill_at_cap_js_1.LONG, schedule: 'days28Reached' });
    const down = { ...plain, pauses: [[d(3), d(5)]] };
    const cents = (use, asOf) => (0, bill_at_cap_js_1.press)(use, asOf).cents;
    strict_1.default.equal(cents(plain, d(15, 4)), 100000n);
    strict_1.default.equal(cents(down, d(15, 4)), 0n);
    strict_1.default.equal(cents(down, d(16, 20)), 0n);
    strict_1.default.equal(cents(down, d(17, 4)), 100000n);
});
(0, node_test_1.default)('a pause that goes on counts to now, and is billed on when it ends', () => {
    // Out 21 days, down since day 8. Day 14: 7 x 30 = 210, then day 8 = 30.
    const open = hire(21, { schedule: 'days7', pauses: [[d(8), Infinity]] });
    const at14 = (0, bill_at_cap_js_1.pressAll)(open, d(14));
    strict_1.default.deepEqual(at14.bills, [21000n, 3000n]);
    // It works again on day 16: 21 - 8 = 13 days, 390 less 240 = 150.
    const ended = { ...open, pauses: [[d(8), d(16)]] };
    strict_1.default.deepEqual((0, bill_at_cap_js_1.pressAll)(ended, d(22), at14.prior).bills, [15000n]);
});
(0, node_test_1.default)('entered after a bill: the next bill is smaller, and at the end a credit is owed', () => {
    // Week 1 is billed at 210. Two days of it were down: 12 x 30 less 210 = 150.
    const plain = hire(14, { schedule: 'days7' });
    const week = (0, bill_at_cap_js_1.pressAll)(plain, d(7));
    strict_1.default.deepEqual(week.bills, [21000n]);
    const down = { ...plain, pauses: [[d(2), d(4)]] };
    strict_1.default.deepEqual((0, bill_at_cap_js_1.pressAll)(down, d(15), week.prior).bills, [15000n]);
    // Over after one week: 5 x 30 less 210 = -60, which only a credit settles.
    const short = hire(7, { schedule: 'days7', pauses: [[d(2), d(4)]] });
    const last = (0, rate_start_js_1.review)(short, d(8), week.prior);
    strict_1.default.ok(last.status === 'due');
    strict_1.default.equal(last.quote.lines[0].differenceCents, '-6000');
});
const iso = (value) => new Date(value).toISOString();
const pause = (from, to, more = {}) => ({
    start: iso(from),
    end: to === null ? null : iso(to),
    recordedAt: iso(to ?? from),
    reason: 'serviceInterrupted',
    ...more,
});
const line = (over = {}) => ({
    spans: [[d(0), d(7)]],
    earlier: [],
    corrects: false,
    samePrice: false,
    ...over,
});
(0, node_test_1.default)('the words name the time inside the line, and nothing else', () => {
    const said = (pauses, of = line(), takenBack = []) => (0, pause_words_js_1.pausedChargeWords)({ pauses, takenBack }, of, rate_start_js_1.ZONE);
    strict_1.default.equal(said([pause(d(1), d(3))]), '2 days not charged: unit down (5 May, 09:00 to 7 May, 09:00).');
    strict_1.default.equal(said([pause(d(8), d(9))]), '');
    strict_1.default.equal(said([pause(d(5), d(9))]), '2 days not charged: unit down (9 May, 09:00 to 11 May, 09:00).');
    strict_1.default.equal(said([pause(d(5), null)]), '2 days not charged: unit down (since 9 May, 09:00).');
    strict_1.default.equal(said([pause(d(1), d(1, 6))], line({ samePrice: true })), '6 hours not charged: unit down (5 May, 09:00 to 5 May, 15:00). The price of the time stays the same.');
    strict_1.default.equal(said([pause(d(1), d(2)), pause(d(3), d(4)), pause(d(5), d(6))]), '3 days not charged: unit down (5 May, 09:00 to 6 May, 09:00; 7 May, 09:00 to 8 May, 09:00; 1 more).');
});
(0, node_test_1.default)('a line says what it settles of an earlier bill, and only then', () => {
    const second = {
        spans: [[d(7), d(14)]],
        earlier: [{ spans: [[d(0), d(7)]], suppliedAt: iso(d(7, 1)) }],
        samePrice: false,
    };
    const late = pause(d(2), d(4), { recordedAt: iso(d(8)) });
    const said = (corrects, p = late) => (0, pause_words_js_1.pausedChargeWords)({ pauses: [p], takenBack: [] }, { ...second, corrects }, rate_start_js_1.ZONE);
    strict_1.default.equal(said(true), '2 days not charged: unit down (6 May, 09:00 to 8 May, 09:00). This was entered or changed after an earlier bill, and is settled here.');
    // The bill before knew it, or took nothing for it: it is not named again.
    strict_1.default.equal(said(true, pause(d(2), d(4))), '');
    strict_1.default.equal(said(false), '');
    strict_1.default.equal((0, pause_words_js_1.pausedChargeWords)({ pauses: [], takenBack: [late] }, { ...second, corrects: true }, rate_start_js_1.ZONE), '2 days charged after all: no longer marked as down (6 May, 09:00 to 8 May, 09:00).');
});
(0, node_test_1.default)('a pause inside a bill that was made early is said by the next one, once', () => {
    // Billed on day 17 to day 28; stopped on day 18, on again from day 20.
    const stop = pause(d(18), d(20), { reason: 'operatorRequested' });
    const bill = (from, to, suppliedAt) => ({
        spans: [[d(from), d(to)]],
        suppliedAt: iso(d(suppliedAt)),
    });
    const said = (from, to, ...earlier) => (0, pause_words_js_1.pausedChargeWords)({ pauses: [stop], takenBack: [] }, line({ spans: [[d(from), d(to)]], earlier }), rate_start_js_1.ZONE);
    const early = bill(0, 28, 17);
    strict_1.default.equal(said(30, 40, early), '2 days not charged: charge stopped (22 May, 09:00 to 24 May, 09:00).');
    strict_1.default.equal(said(40, 47, early, bill(30, 40, 40)), '');
    // A bill made after it said it itself.
    strict_1.default.equal(said(30, 40, bill(0, 28, 28)), '');
});
(0, node_test_1.default)('a day is a day of the wall clock, also when the clocks change', () => {
    // 1 November 2026, 02:00: the night has one hour more.
    const [from, to] = [(0, rate_start_js_1.at)('2026-10-31T09:00'), (0, rate_start_js_1.at)('2026-11-01T09:00')];
    strict_1.default.equal(to - from, 25 * rate_start_js_1.HOUR);
    strict_1.default.equal((0, pause_words_js_1.timeLength)([[from, to]], rate_start_js_1.ZONE), '1 day');
    strict_1.default.equal((0, pause_words_js_1.notChargedWords)([], rate_start_js_1.ZONE), '');
});
(0, node_test_1.default)('hours a meter counts: a pause without a reading at both its ends is refused, never left off the bill', () => {
    // 7 days, 100 h to 180 h, down days 2 to 4: without readings at day 2 and at
    // day 4 the calculation has no hours for the period at all.
    const pending = [{ start: iso(d(0)), end: iso(d(7)) }];
    const refused = (readings, pauses = [[d(2), d(4)]], of = pending) => {
        try {
            (0, billing_generate_js_1.refuseUnreadPauses)({ components: [{ kind: 'meter', streamId: 'hours' }] }, {
                zone: rate_start_js_1.ZONE,
                pauses: pauses.map(([from, to]) => pause(from, to)),
                meterReadings: readings.map((at) => ({
                    streamId: 'hours',
                    at: iso(at),
                })),
            }, of);
            return null;
        }
        catch (error) {
            return error.sentence ?? String(error);
        }
    };
    strict_1.default.match(refused([d(0), d(7)]) ?? '', /a reading is needed at 6 May, 09:00 and 8 May, 09:00\. Enter them on this record/u);
    // Only the one that is missing is asked for.
    strict_1.default.match(refused([d(0), d(2), d(7)]) ?? '', /needed at 8 May, 09:00\. Enter it on this record/u);
    strict_1.default.equal(refused([d(0), d(2), d(4), d(7)]), null);
    // One that goes on needs the reading at its start; one of another period,
    // or a period whose hours are known, asks for nothing.
    strict_1.default.match(refused([d(0)], [[d(2), null]]) ?? '', /needed at 6 May, 09:00\. Enter it on this record/u);
    strict_1.default.equal(refused([d(0), d(7)], [[d(8), d(9)]]), null);
    strict_1.default.equal(refused([d(0), d(7)], [[d(2), d(4)]], []), null);
});
(0, node_test_1.default)('too much for use in a period that is over is a credit, also while the hire goes on', () => {
    const said = (over) => (0, pause_words_js_1.overBilledByPauseWords)(over);
    const both = { cents: '8000', goesOn: true, ended: '5000' };
    strict_1.default.equal(said(both), 'Billed 30.00 more than the time costs so far, because some of it is not charged. The next bills are smaller by it: do not credit it. Billed 50.00 more for use in a period that is over, because some of its time is not charged. No later bill can take it off, so credit it.');
    // Credited in part, in full, and with nothing of the running time left.
    strict_1.default.match(said((0, billing_credited_js_1.endedStillTooMuch)(both, 2000n)), /Billed 30\.00 more for/u);
    strict_1.default.doesNotMatch(said((0, billing_credited_js_1.endedStillTooMuch)(both, 5000n)), /over, because/u);
    const hours = { ...both, cents: '5000' };
    strict_1.default.doesNotMatch(said(hours), /do not credit/u);
    strict_1.default.equal((0, billing_credited_js_1.endedStillTooMuch)(hours, 5000n), null);
    // A credit for the running time takes nothing off here: the bills do.
    const time = { cents: '3000', goesOn: true };
    strict_1.default.equal((0, billing_credited_js_1.endedStillTooMuch)(time, 9000n).cents, '3000');
});
(0, node_test_1.default)('a planned stop that is taken back says what stays uncharged if it begins first', () => {
    const of = (now) => ({
        slotId: 's',
        bookingId: 'b',
        revision: 1,
        state: 'inUse',
        now: iso(now),
        times: [
            {
                id: 'p',
                revision: 1,
                start: iso(d(5)),
                end: null,
                reason: 'operatorRequested',
            },
        ],
    });
    const lines = (now) => (0, booking_pauses_js_1.pauseReviewLines)('goOn', of(now), { from: null, until: null }, rate_start_js_1.ZONE);
    strict_1.default.deepEqual(lines(d(5) - 60_000), [
        'The stop planned for 2026-05-09 09:00 is taken back: the charge goes on. If this is confirmed later than that, the time from then until the confirmation is not charged.',
    ]);
    strict_1.default.match(lines(d(6)).join(), /1 day not charged\. Time from then on/u);
});
(0, node_test_1.default)('a quote made before this packet has the same digests, with and without a pause', () => {
    // Read from the code before the packet: who entered a time, when and why
    // are words beside the figures and never part of them.
    for (const [use, input, result] of [
        [
            hire(7),
            '1a126ff900aaf7ea7d7882e8d61aa58951a522aa3fb76ce77b78ce8765c9ff9a',
            '5c392d45182322b64409e4377be16dd74cc789e957457233660c4d7cc1297a02',
        ],
        [
            hire(9, { prices: { day: 100, week: 400 }, pauses: [[d(3), d(5)]] }),
            'c21003137c91575c6dc2e4f9e15fee55ea390a2aec43e68453b018c54312c94f',
            'b64417d829687f574843da959cb50f1ca835c06c46bf1734ce783b036cdee564',
        ],
    ]) {
        const quote = (0, rate_start_js_1.atOnce)(use);
        strict_1.default.deepEqual([quote.inputDigest, quote.resultDigest], [input, result]);
    }
});
