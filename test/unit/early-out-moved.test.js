"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * EARLY-OUT-1, review round 1, pure and at random: time that is billed is never
 * priced again, however often the start of a hire moves: a hand-over corrected
 * under a rule that charges from it, or the agreed start edited under any rule.
 * One price, month by month and one stretch; bills issued, credited, drafted
 * and voided; price lists published in between. And where no start moved, what
 * is billed and stored is byte for byte what it was without the carried prices.
 *
 * Hires are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const early_out_js_1 = require("../helpers/early-out.js");
const rate_start_js_1 = require("../helpers/rate-start.js");
const START = (0, rate_start_js_1.at)('2026-05-04T09:00');
const MIN = 60_000;
const NEGATIVE = 'billing.negativeDifference';
const KINDS = [
    ['one price', { day: 100 }, false],
    ['one hourly price', { hour: 25 }, false],
    ['month by month', rate_start_js_1.FOUR, true],
    ['one stretch', rate_start_js_1.FOUR, false],
];
const times = (prices, factor) => Object.fromEntries(Object.entries(prices).map(([unit, price]) => [unit, price * factor]));
/** Numbers in [0, 1), the same on every run. */
function numbers(seed) {
    let state = seed;
    return () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 2 ** 32;
    };
}
/** Moves the one start of a hire: its hand-over, or its agreed start. */
function move(hire, by, start) {
    if (by === 'handOver')
        hire.correct({ out: start });
    else
        hire.startAt(start);
}
for (const [kind, prices, eachPeriod] of KINDS)
    (0, node_test_1.default)(`${kind}: a start moved a second time, further or back, asks nothing more for billed time`, () => {
        // Charged from the hand-over, the agreed start is the start when the unit
        // went out on time, so an ordinary edit of it moves that rule too.
        for (const [early, by] of [
            ['handOver', 'handOver'],
            ['handOver', 'agreed'],
            ['agreedStart', 'agreed'],
            ['ask', 'agreed'],
        ])
            for (const [first, second, third] of [
                [-60, -70, -80],
                [-60, -70, -60],
                [0, -60, -120],
                [0, 30, -30],
                [-60, -3 * 1440, -60],
            ]) {
                const out = by === 'handOver' ? START + first * MIN : START;
                const hire = new early_out_js_1.Hire({ prices, schedule: 'days28', early, eachPeriod }, {
                    start: by === 'handOver' ? START : START + Math.min(first, 0) * MIN,
                    end: START + 200 * rate_start_js_1.DAY,
                }, out, null);
                hire.pressAll(START + 29 * rate_start_js_1.DAY);
                // Under "ask" a unit may not go out before the agreed start.
                const moved = (minutes) => move(hire, by, START + (early === 'ask' ? Math.min(minutes, 0) : minutes) * MIN);
                moved(second);
                hire.pressAll(START + 57 * rate_start_js_1.DAY);
                const now = START + 58 * rate_start_js_1.DAY;
                hire.published.push({ prices: times(prices, 2), from: 0, at: now });
                moved(third);
                const before = hire.billed;
                try {
                    hire.pressAll(now + rate_start_js_1.HOUR);
                }
                catch (error) {
                    strict_1.default.equal(error.message, NEGATIVE);
                }
                const through = Math.max(...hire.live.map((line) => Date.parse(line.periodEnd)));
                const whole = new early_out_js_1.Hire({ prices, schedule: 'end', early, eachPeriod }, hire.agreed, hire.out, through);
                whole.pressAll(through + rate_start_js_1.HOUR);
                strict_1.default.ok(hire.billed <= Math.max(before, whole.billed), `billed time was priced again: ${String(hire.billed)} for ${String(whole.billed)}, ${JSON.stringify([early, by, first, second, third])}`);
            }
    });
(0, node_test_1.default)('two and three moves at random, some of days, bills issued, credited, drafted and voided: billed time keeps its prices', (t) => {
    const next = numbers(23);
    const pick = (from) => from[Math.floor(next() * from.length)];
    const seen = new Map();
    const count = (key) => seen.set(key, (seen.get(key) ?? 0) + 1);
    for (let k = 0; k < 600; k++) {
        const [kind, prices, eachPeriod] = pick(KINDS);
        const early = pick(['handOver', 'agreedStart', 'ask']);
        const by = early === 'handOver' ? early : 'agreed';
        // An agreed start moves before the unit goes out, days late.
        const shift = () => {
            const size = pick([10 * MIN, rate_start_js_1.HOUR, 26 * rate_start_js_1.HOUR, 5 * rate_start_js_1.DAY, 10 * rate_start_js_1.DAY]);
            return Math.round((next() * 2 - 1) * (size / MIN)) * MIN;
        };
        const first = START + (by === 'handOver' ? Math.min(shift(), -MIN) : 0);
        const out = by === 'handOver' ? first : START + 10 * rate_start_js_1.DAY;
        const hire = new early_out_js_1.Hire({
            prices,
            schedule: pick(['days7', 'days28', 'month']),
            early,
            eachPeriod,
        }, { start: START, end: START + 300 * rate_start_js_1.DAY }, out, null);
        let now = START + (12 + next() * 50) * rate_start_js_1.DAY;
        hire.pressAll(now);
        const moves = 2 + Math.floor(next() * 2);
        const said = [kind, early, hire.rule.schedule, out - START];
        const stood = new Set([by === 'handOver' ? out : START]);
        for (let m = 1; m < moves; m++) {
            const to = START + (by === 'handOver' ? Math.min(shift(), 0) : shift());
            said.push((to - START) / rate_start_js_1.HOUR);
            stood.add(to);
            move(hire, by, to);
            now += (5 + next() * 30) * rate_start_js_1.DAY;
            try {
                // A draft goes stale with the next move and is made again.
                if (next() < 0.3)
                    hire.press(now, false);
                else
                    hire.pressAll(now);
            }
            catch (error) {
                strict_1.default.equal(error.message, NEGATIVE, said.join());
            }
        }
        const issued = [
            ...new Set(hire.live.filter((l) => l.issued).map((l) => l.documentId)),
        ];
        if (!issued.length)
            continue;
        // All the bills are void, all but the first, or none.
        const voided = pick(['none', 'none', 'later', 'all']);
        if (voided === 'all')
            hire.void();
        if (voided === 'later')
            for (const id of issued.slice(1))
                hire.void(id);
        const standing = hire.live.filter((l) => l.issued);
        const through = standing.length
            ? Math.max(...standing.map((l) => Date.parse(l.periodEnd)))
            : START + 12 * rate_start_js_1.DAY;
        now += rate_start_js_1.DAY;
        hire.published.push({ prices: times(prices, 2), from: 0, at: now });
        const last = START +
            (by === 'handOver' ? Math.min(shift(), -MIN) : shift() || 7 * MIN);
        said.push((last - START) / rate_start_js_1.HOUR);
        if (by === 'handOver')
            hire.correct({ out: last, back: through });
        else {
            hire.startAt(last);
            hire.correct({ back: through });
        }
        /** The hire as it now is, billed once at one price list. */
        const once = (list) => {
            const whole = new early_out_js_1.Hire({ prices: list, schedule: 'end', early, eachPeriod }, hire.agreed, hire.out, through);
            whole.pressAll(now + rate_start_js_1.HOUR);
            return whole.billed;
        };
        const before = hire.billed;
        count(voided);
        const words = `${said.join()}, ${voided}`;
        try {
            hire.pressAll(now + rate_start_js_1.HOUR);
        }
        catch (error) {
            strict_1.default.equal(error.message, NEGATIVE, words);
            strict_1.default.ok(before > once(prices), `a credit nobody needs: ${words}`);
            count('credit');
            continue;
        }
        // Priced from the very moment it once was, a voided bill's prices stand:
        // a start put back, or one stretch, which opens when the unit goes out.
        if (voided === 'all' &&
            (stood.has(last) || (kind === 'one stretch' && by === 'agreed')))
            count('back');
        else if (voided === 'all')
            strict_1.default.equal(hire.billed, once(times(prices, 2)), `not anew: ${words}`);
        else
            strict_1.default.equal(hire.billed, once(prices), `priced again: ${words} ${JSON.stringify([before, once(times(prices, 2)), through, hire.agreed, hire.live.map((l) => [l.cents, l.periodStart, l.periodEnd, l.fence.agreedAt])])}`);
        if (hire.billed > before)
            count('more');
    }
    t.diagnostic(JSON.stringify([...seen]));
    strict_1.default.ok((seen.get('later') ?? 0) > 100 && (seen.get('more') ?? 0) > 100);
});
(0, node_test_1.default)('a price list each month and starts moved by hours: every month keeps the price it was first billed at', (t) => {
    // The test's own model of a daily price: months counted from the start, each
    // at the price of the first bill that charged it, else the newest list.
    const next = numbers(31);
    const month = (start, k) => {
        const day = new Date(start + 0);
        day.setUTCMonth(day.getUTCMonth() + k);
        return day.valueOf();
    };
    let repriced = 0;
    for (let k = 0; k < 150; k++) {
        const early = next() < 0.5 ? 'handOver' : 'agreedStart';
        const by = early === 'handOver' ? early : 'agreed';
        const offset = () => -Math.ceil(next() * 11 * 60) * MIN;
        let start = START + offset();
        const hire = new early_out_js_1.Hire({ prices: { day: 100 }, schedule: 'days28', early }, {
            start: by === 'handOver' ? START : start,
            end: START + 300 * rate_start_js_1.DAY,
        }, by === 'handOver' ? start : START, null);
        const priceOf = new Map();
        let list = 100;
        const press = (now) => {
            const through = START + Math.floor((now - START) / (28 * rate_start_js_1.DAY)) * 28 * rate_start_js_1.DAY;
            for (let m = 0; month(start, m) < through - rate_start_js_1.DAY; m++)
                if (!priceOf.has(m))
                    priceOf.set(m, list);
            hire.pressAll(now);
            let expected = 0;
            for (let d = 0; d < Math.round((through - START) / rate_start_js_1.DAY); d++) {
                let m = 0;
                while (month(start, m + 1) <= start + d * rate_start_js_1.DAY)
                    m++;
                expected += 100 * priceOf.get(m);
            }
            strict_1.default.equal(hire.billed, expected, `a month changed its price: ${JSON.stringify([early, [...priceOf], start - START])}`);
        };
        for (let bill = 1; bill <= 4; bill++) {
            const now = START + bill * 28 * rate_start_js_1.DAY + 13 * rate_start_js_1.HOUR;
            press(now);
            list = 100 + Math.ceil(next() * 20) * 10;
            hire.published.push({
                prices: { day: list },
                from: 0,
                at: now + rate_start_js_1.HOUR,
            });
            if (next() < 0.8) {
                start = START + offset();
                move(hire, by, start);
                press(now + 2 * rate_start_js_1.HOUR);
                repriced++;
            }
        }
    }
    t.diagnostic(`${String(repriced)} moves`);
});
(0, node_test_1.default)('days billed at two prices in one pricing month: refused with a way out that works, never guessed', () => {
    const make = () => {
        const hire = new early_out_js_1.Hire({ prices: { day: 100 }, schedule: 'days28', early: 'agreedStart' }, { start: START, end: START + 300 * rate_start_js_1.DAY }, START, null);
        hire.pressAll(START + 29 * rate_start_js_1.DAY);
        hire.published.push({
            prices: { day: 200 },
            from: 0,
            at: START + 30 * rate_start_js_1.DAY,
        });
        hire.pressAll(START + 57 * rate_start_js_1.DAY);
        strict_1.default.equal(hire.billed, (31 * 100 + 25 * 200) * 100);
        hire.startAt(START - 10 * rate_start_js_1.DAY);
        return hire;
    };
    const hire = make();
    strict_1.default.throws(() => hire.pressAll(START + 58 * rate_start_js_1.DAY), {
        message: /^billing\.movedAcrossPrices: Its start was moved, .*Put the start back, or void those invoices/u,
    });
    hire.startAt(START);
    hire.pressAll(START + 58 * rate_start_js_1.DAY);
    strict_1.default.equal(hire.billed, 810000);
    const voided = make();
    voided.void();
    voided.pressAll(START + 58 * rate_start_js_1.DAY);
    strict_1.default.ok(voided.billed > 0);
});
(0, node_test_1.default)('where no start moved, the carried prices change no byte, identity or amount', (t) => {
    const next = numbers(41);
    const pick = (from) => from[Math.floor(next() * from.length)];
    /** What is stored, with its random identities named by their order. */
    const stored = (hire) => {
        const names = new Map();
        return JSON.stringify(hire.coverage).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gu, (id) => {
            if (!names.has(id))
                names.set(id, `id${String(names.size)}`);
            return names.get(id);
        });
    };
    let lines = 0;
    for (let k = 0; k < 300; k++) {
        const [, prices, eachPeriod] = pick(KINDS);
        const early = pick(['handOver', 'agreedStart', 'ask']);
        const schedule = pick(['days7', 'days28', 'month', 'end']);
        const late = pick(early === 'ask' ? [0, rate_start_js_1.HOUR, 9 * rate_start_js_1.DAY] : [-rate_start_js_1.HOUR, 0, 2 * rate_start_js_1.DAY]);
        const pair = [true, false].map((carries) => new early_out_js_1.Hire({ prices, schedule, early, eachPeriod }, { start: START, end: START + 200 * rate_start_js_1.DAY }, START + late, null, '1', carries));
        let now = START;
        for (let step = 0; step < 6; step++) {
            now += (3 + next() * 25) * rate_start_js_1.DAY;
            const what = next(), at = Math.floor(now), issue = next() < 0.7, factor = 1 + Math.ceil(next() * 4) / 2;
            const documents = pair[0].live.map((l) => l.documentId);
            const which = Math.floor(next() * documents.length);
            const said = pair.map((hire) => {
                if (what < 0.2)
                    hire.published.push({ prices: times(prices, factor), from: 0, at });
                else if (what < 0.35 && documents.length)
                    hire.void(hire.live[which].documentId);
                else if (what < 0.45)
                    hire.correct({ back: at });
                try {
                    return JSON.stringify(hire.press(at, issue)?.lines.map((l) => [l.occurrence, l.cents]));
                }
                catch (error) {
                    return error.message;
                }
            });
            strict_1.default.equal(said[0], said[1]);
        }
        const [carried, before] = pair.map(stored);
        strict_1.default.equal(carried, before);
        // Only a first line that begins after the start (a week it was not out
        // yet) cannot say the start by its own date, so it names it.
        const [line] = pair[0].coverage.lines;
        strict_1.default.equal(carried.includes('agreedAt'), early !== 'handOver' && !!line && Date.parse(line.periodStart) !== START, 'a line stores something new');
        lines += pair[0].coverage.lines.length;
    }
    strict_1.default.ok(lines > 500, String(lines));
    t.diagnostic(`${String(lines)} lines`);
});
