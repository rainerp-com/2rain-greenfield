"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * HIRE-CORRECT-1, review round 2: what is owed after a correction is one sum
 * that does not know the order. Hundreds of short orders are played over plain
 * documents, and the amount a person reads is compared with a sum written here
 * on its own; whoever then does what is said ends exactly even.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const charge_balance_js_1 = require("../../packages/canonical-model/src/charge-balance.js");
const billing_charge_set_js_1 = require("../../packages/canonical-model/src/billing-charge-set.js");
const billing_corrected_js_1 = require("../../packages/postgres-provider/src/billing-corrected.js");
/** 30.00 for each day. */
const DAY = 3000;
const PLAN = 'Day rate';
const began = (givesBack = false) => ({
    days: 7,
    booking: 1,
    since: undefined,
    again: undefined,
    givesBack,
    cursor: 2,
    lines: [{ line: 'l1', number: 'INV-1', cents: 7 * DAY, by: { charge: 1 } }],
    credits: [],
    loose: [],
});
const total = (rows) => rows.reduce((sum, row) => sum + row.cents, 0);
const amount = (cents) => (cents / 100).toFixed(2);
const isBefore = (by, change) => 'charge' in by &&
    (0, billing_charge_set_js_1.ofEarlierBooking)({
        issued: true,
        released: false,
        fence: { cursor: String(by.charge) },
    }, change === undefined ? undefined : String(change));
/** Of the credits on a line of a charge: those the charges bill again. */
const creditsOf = (w, l) => {
    const on = w.credits.filter((c) => c.lineId === l.line);
    const own = on.filter((c) => isBefore(l.by, w.again) || (w.givesBack && c.drafted));
    return { own: total(own), other: total(on) - total(own) };
};
/** It never was out: its hand-over is taken back. */
const never = (w) => {
    w.days = 0;
    w.again = w.cursor;
    w.cursor += 1;
};
const mark = (booking) => (0, billing_corrected_js_1.handMark)(`booking-${String(booking)}`, PLAN);
/** The lines of the booking that stands, or of those before it, found as the
 * page finds them: by the change of the record and by the mark. */
const linesOf = (w, earlier) => w.lines.filter((l) => 'charge' in l.by
    ? isBefore(l.by, w.since) === earlier
    : l.by.text.includes(mark(w.booking)) !== earlier);
const documents = (w, earlier) => {
    const lines = linesOf(w, earlier);
    const has = new Set(lines.map((l) => l.line));
    const on = new Set(lines.map((l) => l.number));
    return {
        lines,
        credits: w.credits.filter((c) => has.has(c.lineId)),
        loose: w.loose.filter((c) => on.has(c.on)),
    };
};
const standingIn = (w, earlier) => {
    const { lines, credits, loose } = documents(w, earlier);
    return {
        ...(0, billing_corrected_js_1.addedUp)(lines.map((l) => ({ ...l, cents: String(l.cents) })), credits.map((c) => ({ ...c, cents: BigInt(c.cents) })), new Set(lines.filter((l) => 'charge' in l.by).map((l) => l.line))),
        loose: loose.map((c) => ({ ...c, cents: String(c.cents) })),
    };
};
/** The page's words, by the code the page uses. */
const read = async (w) => {
    const balance = await (0, billing_corrected_js_1.chargeBalance)({
        currency: 'CAD',
        mark: mark(w.booking),
        goesOn: false,
        exchanged: false,
        givesBack: w.givesBack && w.days > 0,
    }, standingIn(w, false), (0, billing_corrected_js_1.notBilledAgain)(linesOf(w, false)
        .filter((l) => 'charge' in l.by)
        .map((l) => ({
        lineId: l.line,
        componentId: 'time',
        cents: String(l.cents),
        periodStart: '2026-05-04T14:00:00.000Z',
    })), new Map(w.lines.map((l) => {
        const { own, other } = creditsOf(w, l);
        return [l.line, { own: BigInt(own), other: BigInt(other) }];
    })), new Map()), () => Promise.resolve({
        cents: String(w.days * DAY),
        parts: { time: String(w.days * DAY) },
    }));
    return { ...asked((0, charge_balance_js_1.balanceWords)(balance).words), ...(0, charge_balance_js_1.balanceWords)(balance) };
};
/** What a person is asked, out of the words. */
const asked = (words) => {
    const one = (pattern) => pattern.exec(words)?.[1] ?? null;
    return {
        next: one(/next charge bills (?:the other )?CAD (\d+\.\d\d)/u),
        byHand: one(/bill CAD (\d+\.\d\d) by hand/u),
        credit: one(/give a credit for (?:the rest, )?CAD (\d+\.\d\d)/u),
        drafts: one(/for CAD (\d+\.\d\d) of it this record drafts/u) ??
            (/: this record drafts the credit/u.test(words)
                ? one(/That is CAD (\d+\.\d\d) too much/u)
                : null),
        none: /nothing is left to credit/u.test(words),
    };
};
/** What is asked to be credited: all of it, or, beside a credit that names no
 * line, only the rest of it. */
const toCredit = (cents, loose) => ({
    credit: cents - loose > 0 ? amount(cents - loose) : null,
    none: loose > 0 && cents - loose <= 0,
});
/** The sum written on its own: the cost, less all that stands. A charge bills
 * the cost above what still counts of its own lines, the record's own draft
 * takes back what is below; the rest is a person's. */
const plain = (w) => {
    const { lines, credits, loose } = documents(w, false);
    const cost = w.days * DAY;
    let counts = 0;
    let other = 0;
    for (const l of lines)
        if ('charge' in l.by) {
            const of = creditsOf(w, l);
            counts += l.cents - of.own;
            other += of.other;
        }
    const next = Math.max(cost - counts, 0);
    const drafts = w.givesBack && cost > 0 ? Math.max(counts - cost - other, 0) : 0;
    const stands = total(lines) - total(credits);
    const person = cost - stands - next;
    return {
        next,
        drafts,
        person: person < 0 ? person + drafts : person,
        loose: total(loose),
        even: !person && !next,
    };
};
const compare = async (w, how) => {
    const page = await read(w);
    const { next, drafts, person, loose, even } = plain(w);
    const at = `${how}\n${page.words}`;
    const { lines, credits, loose: unnamed } = documents(w, false);
    strict_1.default.equal(page.next, next > 0 && lines.length ? amount(next) : page.next, at);
    strict_1.default.equal(page.drafts, drafts > 0 ? amount(drafts) : null, at);
    strict_1.default.equal(page.byHand, person > 0 ? amount(person) : null, at);
    strict_1.default.deepEqual({ credit: page.credit, none: page.none }, person < 0 ? toCredit(-person, loose) : { credit: null, none: false }, at);
    strict_1.default.equal(/Nothing more is owed/u.test(page.words), even, at);
    // Every document that is counted, and every one that is not, is named.
    for (const { number } of [...lines, ...credits, ...unnamed])
        strict_1.default.ok(page.words.includes(number) || / and \d+ more/u.test(page.words), `${number} is not named: ${at}`);
    // What stands for a booking that was taken back is asked until it is credited.
    const before = documents(w, true);
    const left = total(before.lines) - total(before.credits);
    strict_1.default.ok(left >= 0, at);
    if (left > 0) {
        const words = (0, charge_balance_js_1.creditWords)(BigInt(left), standingIn(w, true), 'CAD');
        const { credit, none } = asked(words);
        strict_1.default.deepEqual({ credit, none }, toCredit(left, total(before.loose)), `${how}\n${words}`);
        for (const { number } of before.loose)
            strict_1.default.ok(words.includes(number), `${number} is not named: ${words}`);
    }
    return { ...page, person };
};
const left = (w, line) => w.lines.find((l) => l.line === line).cents -
    total(w.credits.filter((c) => c.lineId === line));
const bill = (w, cents, by) => {
    const n = String(w.lines.length + 1);
    w.lines.push({
        line: 'l' + n,
        number: 'INV-' + n,
        cents,
        by: by === 'charge'
            ? { charge: w.cursor }
            : { text: `Rent ${mark(w.booking)}` },
    });
};
/** A credit on one line, or over several, never above what stands of each. */
const credit = (w, cents, first, earlier = false, drafted) => {
    const number = `CR-${String(new Set(w.credits.map((c) => c.number)).size + 1)}`;
    let rest = cents;
    // Its own draft credits lines of charges only.
    const order = linesOf(w, earlier)
        .filter((l) => !drafted || 'charge' in l.by)
        .sort((a, b) => Number(b.line === first) - Number(a.line === first));
    for (const { line } of order) {
        const taken = Math.min(rest, left(w, line));
        if (taken > 0)
            w.credits.push({
                number,
                lineId: line,
                cents: taken,
                ...(drafted && { drafted }),
            });
        rest -= Math.max(taken, 0);
    }
};
(0, node_test_1.test)('credited, taken back and out again, in any order and under any rule: the next charge bills all of it, and nothing is by hand', async () => {
    for (const givesBack of [false, true])
        for (const order of ['credited first', 'taken back first']) {
            const w = began(givesBack);
            if (order === 'credited first')
                credit(w, 7 * DAY);
            never(w);
            if (order === 'taken back first')
                credit(w, 7 * DAY);
            strict_1.default.match((await read(w)).words, /Nothing more is owed/u, order);
            w.days = 5;
            const { words, byHand } = await read(w);
            strict_1.default.match(words, /The next charge bills the other CAD 150\.00/u, order);
            strict_1.default.equal(byHand, null, order);
        }
});
(0, node_test_1.test)('a credit by hand under a rule that gives time back is owed again when the time turns out longer; one of its own draft the charge bills', async () => {
    for (const drafted of [undefined, true]) {
        const w = began(true);
        w.days = 5;
        strict_1.default.equal((await read(w)).drafts, '60.00');
        credit(w, 6000, 'l1', false, drafted);
        strict_1.default.match((await read(w)).words, /Nothing more is owed/u);
        w.days = 7;
        const { words, byHand } = await read(w);
        strict_1.default.equal(byHand, drafted ? null : '60.00');
        strict_1.default.equal(/The next charge bills the other CAD 60\.00/u.test(words), !!drafted, words);
    }
});
(0, node_test_1.test)('credited, billed by hand, and credited again on the first invoice: 60.00 is owed the second time too', async () => {
    const w = began();
    for (const time of ['first', 'second']) {
        w.days = 5;
        strict_1.default.equal((await read(w)).credit, '60.00', time);
        credit(w, 6000, 'l1');
        w.days = 7;
        strict_1.default.equal((await read(w)).byHand, '60.00', time);
        if (time === 'first')
            bill(w, 6000, 'hand');
    }
});
(0, node_test_1.test)('a credit that names no line is named beside what is too much, and the whole is never asked again beside it', async () => {
    const w = began();
    w.loose.push({ number: 'GW-1', on: 'INV-1', cents: 7 * DAY });
    w.days = 0;
    const { words, credit: whole, none } = await read(w);
    strict_1.default.match(words, /GW-1 CAD 210\.00 was used on INV-1 already and names no line\. If that was for this, nothing is left to credit; if it was for something else, that much is to be credited too\./u);
    strict_1.default.deepEqual([whole, none], [null, true]);
    w.loose[0].cents = 5000;
    strict_1.default.match((await read(w)).words, /give a credit for the rest, CAD 160\.00, on INV-1/u);
});
(0, node_test_1.test)('any order of corrections, dates, credits, bills by hand, charges and a second booking says the plain sum, and done as said it ends even', async () => {
    let seed = 20261224;
    const pick = (n) => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        return Math.floor((seed / 2147483648) * n);
    };
    const met = new Map();
    const count = (what) => met.set(what, (met.get(what) ?? 0) + 1);
    for (let run = 0; run < 600; run += 1) {
        const w = began(run % 2 === 1);
        const played = [];
        const does = [
            // Longer and shorter: the time of a hand-over or return, or the dates.
            ['longer', () => !!w.days && !!(w.days += 1 + pick(4))],
            ['shorter', () => w.days > 1 && !!(w.days -= 1 + pick(w.days - 1))],
            [
                'never',
                () => {
                    if (w.days)
                        never(w);
                    return true;
                },
            ],
            ['out again', () => !w.days && !!(w.days = 1 + pick(10))],
            [
                'credit',
                () => {
                    const own = linesOf(w, false);
                    const stands = own.reduce((sum, l) => sum + left(w, l.line), 0);
                    if (stands <= 0)
                        return false;
                    credit(w, 1 + pick(stands), own[pick(own.length)].line);
                    return true;
                },
            ],
            [
                'its own draft',
                () => {
                    const { drafts } = plain(w);
                    const [own] = linesOf(w, false);
                    if (drafts)
                        credit(w, drafts, own.line, false, true);
                    return drafts > 0;
                },
            ],
            [
                'credit without a line',
                () => {
                    const on = w.lines[pick(w.lines.length)];
                    w.loose.push({
                        number: `GW-${String(w.loose.length + 1)}`,
                        on: on.number,
                        cents: 1 + pick(on.cents),
                    });
                    return true;
                },
            ],
            [
                'by hand',
                () => {
                    bill(w, (1 + pick(5)) * 1000, 'hand');
                    return true;
                },
            ],
            [
                'charge',
                () => {
                    const { next } = plain(w);
                    if (next)
                        bill(w, next, 'charge');
                    return next > 0;
                },
            ],
            [
                'booked again',
                () => {
                    if (w.days || w.booking > 2)
                        return false;
                    w.booking += 1;
                    w.since = w.cursor;
                    w.again = undefined;
                    w.days = 1 + pick(10);
                    return true;
                },
            ],
        ];
        for (let step = 0; step < 6; step += 1) {
            const [name, play] = does[pick(does.length)];
            if (play()) {
                played.push(`${name} ${String(w.days)}`);
                count(name);
            }
            w.cursor += 1;
            count((await compare(w, played.join(', '))).kind);
        }
        // What is said is done: the charge first, then its own draft, then the
        // person. A credit on a line of a hand-over that was taken back lets the
        // next charge bill that much, so it may be said once more.
        for (let round = 0; round < 6 && !plain(w).even; round += 1) {
            const { next } = plain(w);
            if (next)
                bill(w, next, 'charge');
            const { drafts } = plain(w);
            const own = w.lines.findLast((l) => 'charge' in l.by);
            if (drafts)
                credit(w, drafts, own.line, false, true);
            const { person } = await compare(w, played.join(', '));
            if (person > 0)
                bill(w, person, 'hand');
            // On the invoices in the order in which the page names them.
            const hand = linesOf(w, false).find((l) => 'text' in l.by && left(w, l.line) > 0);
            if (person < 0)
                credit(w, -person, hand?.line);
            w.cursor += 1;
        }
        const before = documents(w, true);
        credit(w, total(before.lines) - total(before.credits), undefined, true);
        const end = await compare(w, `${played.join(', ')}, done`);
        strict_1.default.equal(end.kind, 'even');
        strict_1.default.equal(total(w.lines) - total(w.credits), w.days * DAY);
    }
    for (const [what, times] of met)
        strict_1.default.ok(times > 20, `${what} was hardly met: ${String(times)}`);
    strict_1.default.equal(met.size, 13, [...met.keys()].join());
});
(0, node_test_1.test)('what cannot be known is said, with every number, and never that nothing is owed', async () => {
    const standing = {
        issued: '21000',
        byHand: '0',
        credits: [{ number: 'CR-1', cents: '6000' }],
        invoices: [{ number: 'INV-1', cents: '15000' }],
        loose: [{ number: 'GW-1', cents: '5000' }],
    };
    const told = {
        currency: 'CAD',
        mark: 'ABCD1234',
        goesOn: false,
        givesBack: false,
    };
    const price = () => Promise.resolve({ cents: '15000', parts: { time: '15000' } });
    const lines = [{ componentId: 'time', cents: '21000', other: 6000n }];
    const swapped = (0, charge_balance_js_1.balanceWords)(await (0, billing_corrected_js_1.chargeBalance)({ ...told, exchanged: true }, standing, lines, price));
    strict_1.default.equal(swapped.kind, 'unknown');
    for (const words of [
        'INV-1',
        'CR-1 CAD 60.00',
        'GW-1 CAD 50.00',
        'exchanged',
    ])
        strict_1.default.ok(swapped.words.includes(words), swapped.words);
    strict_1.default.doesNotMatch(swapped.words, /Nothing more is owed/u);
    const failed = (0, charge_balance_js_1.balanceWords)(await (0, billing_corrected_js_1.chargeBalance)({ ...told, exchanged: false }, standing, lines, () => Promise.reject(new Error('no price'))));
    strict_1.default.equal(failed.kind, 'unknown');
    // A credit that names no line is named and not counted.
    const even = (0, charge_balance_js_1.balanceWords)(await (0, billing_corrected_js_1.chargeBalance)({ ...told, exchanged: false }, standing, lines, price));
    strict_1.default.match(even.words, /Nothing more is owed\. Not counted.*GW-1 CAD 50\.00/u);
});
