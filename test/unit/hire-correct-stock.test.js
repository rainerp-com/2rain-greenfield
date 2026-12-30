"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * HIRE-CORRECT-1: what stock is told so that it says of a unit what its booking
 * says of its use, however often a hand-over or return was corrected; and what
 * a person is told to do about the bill, to the cent.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const booking_correction_review_js_1 = require("../../apps/web/src/booking-correction-review.js");
const unit_stock_timeline_js_1 = require("../../packages/postgres-provider/src/unit-stock-timeline.js");
const at = (hour) => new Date(Date.UTC(2026, 11, 1) + hour * 3_600_000).toISOString();
const before = (instant) => new Date(Date.parse(instant) - 1).toISOString();
/** Stock counts by the moment, then in the order written. */
function tell(told, uses) {
    const all = [...told];
    for (const { phase, from, until } of (0, unit_stock_timeline_js_1.stretchesToCorrect)(told, uses)) {
        all.push({ out: phase === 'out', at: from, nth: all.length });
        if (until)
            all.push({ out: phase === 'back', at: until, nth: all.length });
    }
    return all.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.nth - b.nth);
}
/** Never twice away or twice at home, and as the uses say, bar a millisecond. */
function agrees(told, uses) {
    let away = false;
    for (const [i, one] of told.entries()) {
        strict_1.default.notEqual(one.out, away, `it is ${away ? 'away' : 'at home'} already`);
        away = one.out;
        const [from, until] = [
            Date.parse(one.at),
            Date.parse(told[i + 1]?.at ?? at(9999)),
        ];
        if (until - from <= 1)
            continue;
        const middle = (from + until) / 2;
        strict_1.default.equal(uses.some((use) => Date.parse(use.start) <= middle &&
            (use.end === null || Date.parse(use.end) > middle)), away, `${one.at} to ${told[i + 1]?.at ?? 'now'}`);
    }
}
(0, node_test_1.default)('the first hand-over and return tell what they always told', () => {
    strict_1.default.deepEqual((0, unit_stock_timeline_js_1.stretchesToCorrect)([], [{ start: at(9), end: null }]), [
        { phase: 'out', from: at(9), until: null },
    ]);
    strict_1.default.deepEqual((0, unit_stock_timeline_js_1.stretchesToCorrect)([{ out: true, at: at(9) }], [{ start: at(9), end: at(17) }]), [{ phase: 'back', from: at(17), until: null }]);
});
(0, node_test_1.default)('another time is the stretch between the two moments, and what never was goes back where it began', () => {
    const out = [{ out: true, at: at(9) }];
    const over = [...out, { out: false, at: at(17) }];
    const cases = [
        [out, [{ start: at(7), end: null }], ['out', at(7), before(at(9))]],
        [out, [{ start: at(11), end: null }], ['back', at(9), at(11)]],
        [over, [{ start: at(9), end: at(15) }], ['back', at(15), before(at(17))]],
        [over, [{ start: at(9), end: at(18) }], ['out', at(17), at(18)]],
        [out, [], ['back', at(9), null]],
        [over, [{ start: at(9), end: null }], ['out', at(17), null]],
    ];
    for (const [steps, uses, [phase, from, until]] of cases)
        strict_1.default.deepEqual((0, unit_stock_timeline_js_1.stretchesToCorrect)(steps, uses), [{ phase, from, until }]);
});
(0, node_test_1.default)('a hand-over that is taken back after its time was moved earlier leaves nothing out', () => {
    const steps = [
        { out: true, at: at(8) },
        { out: false, at: before(at(9)) },
        { out: true, at: at(9) },
    ];
    strict_1.default.deepEqual((0, unit_stock_timeline_js_1.stretchesToCorrect)(steps, []), [
        { phase: 'back', from: at(8), until: before(before(at(9))) },
        { phase: 'back', from: at(9), until: null },
    ]);
});
(0, node_test_1.default)('any order of hand-overs, returns, other times and take-backs ends with stock and use saying the same', () => {
    let seed = 20261223;
    const pick = (n) => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        return Math.floor((seed / 2147483648) * n);
    };
    for (let run = 0; run < 400; run += 1) {
        let told = [];
        let use = null;
        for (let press = 0; press < 14; press += 1) {
            const hour = pick(48);
            if (!use)
                use = { start: at(hour), end: null };
            else if (pick(4) === 0)
                use = use.end === null ? null : { ...use, end: null };
            else if (use.end === null)
                use =
                    pick(2) && Date.parse(at(hour + 1)) > Date.parse(use.start)
                        ? { ...use, end: at(hour + 1) }
                        : { ...use, start: at(hour) };
            else if (pick(2) && Date.parse(at(hour)) < Date.parse(use.end))
                use = { ...use, start: at(hour) };
            else if (Date.parse(at(hour + 1)) > Date.parse(use.start))
                use = { ...use, end: at(hour + 1) };
            const uses = use ? [use] : [];
            told = tell(told, uses);
            agrees(told, uses);
            strict_1.default.deepEqual((0, unit_stock_timeline_js_1.stretchesToCorrect)(told, uses), [], 'said once, there is nothing more to tell');
        }
    }
});
(0, node_test_1.default)('the bill, to the cent: what is too much is credited, what was credited and is owed again is billed by hand', () => {
    // The sum itself is hire-correct-one-sum.test.ts; here, what the page says.
    const say = (then, issued, credited, next = '0', balances) => (0, booking_correction_review_js_1.correctionPriceWords)({
        status: 'price',
        currency: 'CAD',
        amounts: ['210.00', then],
        byUse: true,
        balances: balances ?? [
            {
                currency: 'CAD',
                cost: then.replace('.', ''),
                issued,
                byHand: '0',
                credits: credited === '0' ? [] : [{ number: 'CR-1', cents: credited }],
                invoices: [{ number: 'INV-1', cents: String(+issued - +credited) }],
                loose: [],
                next,
                goesOn: false,
                mark: 'ABCD1234',
            },
        ],
    }, null).join(' ');
    // 7 days issued, 5 days now: 60.00 too much; 20.00 of it credited before.
    strict_1.default.match(say('150.00', '21000', '0'), /That is CAD 60\.00 too much: give a credit for CAD 60\.00 on INV-1\./u);
    strict_1.default.match(say('150.00', '21000', '2000'), /That is CAD 40\.00 too much: give a credit for CAD 40\.00 on INV-1\./u);
    // It never was, all of it credited; then 5 days of a real hire.
    strict_1.default.match(say('0.00', '21000', '21000'), /Nothing more is owed/u);
    strict_1.default.match(say('150.00', '21000', '21000'), /bill CAD 150\.00 by hand\./u);
    // 10 days after 7 were issued and credited: 90.00 comes by itself.
    strict_1.default.match(say('300.00', '21000', '21000', '9000'), /The next charge bills CAD 90\.00 by itself\. .*bill CAD 210\.00 by hand/u);
    strict_1.default.match(say('300.00', '21000', '0', '9000'), /The next charge bills the other CAD 90\.00\./u);
    strict_1.default.match(say('150.00', '21000', '0', '0', 'withheld'), /You may not see what is invoiced already\./u);
});
