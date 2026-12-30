"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * RETURN-CREDIT-1: billed goods that came back offer a filled-in credit draft.
 * The arithmetic is checked against figures worked out here by hand; the
 * setting is one more box of "Add to <record type>", there only where part of
 * a slip can come back and a credit note takes back lines of the same invoice.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const line_stock_js_1 = require("../../packages/canonical-model/src/line-stock.js");
const document_generation_js_1 = require("../../packages/canonical-model/src/document-generation.js");
const return_credit_js_1 = require("../../packages/canonical-model/src/return-credit.js");
const taken_billing_words_js_1 = require("../../packages/canonical-model/src/taken-billing-words.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const ns = 'northstar.app:';
const ORDER = `${ns}entity.custom_orders`;
const u = line_stock_js_1.decimalUnits;
const ONE = u('1');
/** One billed line and what credits took of it, in words a person writes. */
const billed = (quantity, cents, ...credits) => ({
    lineId: `line-${quantity}-${String(cents)}`,
    invoiceId: `invoice-${quantity}-${String(cents)}`,
    quantity: u(quantity),
    cents: BigInt(cents),
    credits: credits.map(([q, c]) => ({
        quantity: q === null ? null : u(q),
        cents: BigInt(c),
    })),
});
const worked = (returned, lines, out = '0') => {
    const plan = (0, return_credit_js_1.returnedCredits)({ returned: u(returned), out: u(out) }, lines);
    strict_1.default.equal(plan.status, 'known');
    return plan;
};
const due = (...args) => worked(...args).due.map((d) => [d.quantity / (ONE / 1000n), Number(d.cents)]);
(0, node_test_1.default)('the cents of each part, worked out by hand', () => {
    // 7 at 40.00 less 10%: 36.00 each, 252.00 for the line.
    // back | credited before                  | to credit
    //    2 | nothing                          | 2 for  72.00
    //    2 | 36.00 by hand, no quantity       | 2 for  36.00
    //    3 | that, and 2 for 36.00            | 1 for  36.00
    //    3 | 2 for 72.00, 1 for 36.00         | nothing
    //    7 | 3 for 108.00                     | 4 for 144.00
    strict_1.default.deepEqual(due('3', [billed('7', 25200, ['2', 7200], ['1', 3600])]), [], 'goods credited before were credited a second time');
    strict_1.default.deepEqual(due('2', [billed('7', 25200)]), [[2000n, 7200]]);
    strict_1.default.deepEqual(due('2', [billed('7', 25200, [null, 3600])]), [
        [2000n, 3600],
    ]);
    strict_1.default.deepEqual(due('3', [billed('7', 25200, [null, 3600], ['2', 3600])]), [
        [1000n, 3600],
    ]);
    strict_1.default.deepEqual(due('7', [billed('7', 25200, ['3', 10800])]), [
        [4000n, 14400],
    ]);
});
(0, node_test_1.default)('three for ten cents: every order of parts adds up to what was billed', () => {
    // 0.10 / 3: the first is 0.03, two are 0.07, all are 0.10.
    strict_1.default.deepEqual(due('1', [billed('3', 10)]), [[1000n, 3]]);
    strict_1.default.deepEqual(due('2', [billed('3', 10, ['1', 3])]), [[1000n, 4]]);
    strict_1.default.deepEqual(due('3', [billed('3', 10, ['1', 3], ['1', 4])]), [
        [1000n, 3],
    ]);
    strict_1.default.deepEqual(due('3', [billed('3', 10, ['1', 3])]), [[2000n, 7]]);
});
(0, node_test_1.default)('money without a quantity is taken off once and settles no goods', () => {
    // 10.00 given back by hand: 3 back are 108.00 less 10.00.
    strict_1.default.deepEqual(due('3', [billed('7', 25200, [null, 1000])]), [[3000n, 9800]], 'money credited before was given again');
    // It was taken off then; the next one is credited whole.
    strict_1.default.deepEqual(due('4', [billed('7', 25200, [null, 1000], ['3', 9800])]), [
        [1000n, 3600],
    ]);
    // A person lowered 108.00 to 90.00 (a fee kept back): it stays kept back.
    strict_1.default.deepEqual(due('3', [billed('7', 25200, ['3', 9000])]), []);
    strict_1.default.deepEqual(due('4', [billed('7', 25200, ['3', 9000])]), [
        [1000n, 3600],
    ]);
    // More was given than the goods were worth: never more than is left.
    strict_1.default.deepEqual(due('2', [billed('7', 25200, ['1', 5000])]), [
        [1000n, 2200],
    ]);
});
(0, node_test_1.default)('several invoices: the newest first, each up to what it billed', () => {
    const newest = billed('2', 5000);
    const older = billed('5', 10000);
    const plan = worked('3', [newest, older]);
    strict_1.default.deepEqual(plan.due.map((d) => [d.invoiceId, d.quantity / ONE, Number(d.cents)]), [
        [newest.invoiceId, 2n, 5000],
        [older.invoiceId, 1n, 2000],
    ]);
    strict_1.default.equal(plan.unbilled, 0n);
    // 8 back and 7 billed: one was never billed.
    strict_1.default.equal(worked('8', [newest, older]).unbilled, ONE);
    strict_1.default.deepEqual(worked('1', []), {
        status: 'known',
        due: [],
        credited: 0n,
        unbilled: ONE,
        outAgain: 0n,
        worth: 0n,
        taken: 0n,
        open: 0n,
        rest: [],
        waits: [],
    });
});
(0, node_test_1.default)('goods that were sent again are on the bill they were on', () => {
    // 7 billed. 1 came back and 1 went out again: the customer has all 7.
    const resent = worked('1', [billed('7', 25200)], '7');
    strict_1.default.deepEqual([resent.due, resent.outAgain], [[], ONE], 'goods the customer has were credited');
    // Before it goes out again it is credited.
    strict_1.default.deepEqual(due('1', [billed('7', 25200)], '6'), [[1000n, 3600]]);
    // 5 billed, 5 back, 5 sent again, 2 of those back: 3 stay with the customer.
    const twice = worked('7', [billed('5', 10000)], '3');
    strict_1.default.deepEqual(twice.due.map((d) => [d.quantity / ONE, Number(d.cents)]), [[2n, 4000]]);
    strict_1.default.deepEqual([twice.unbilled, twice.outAgain], [2n * ONE, 3n * ONE]);
    // 10 billed whole, 7 shipped, 2 back: the 3 never shipped are no return.
    strict_1.default.deepEqual(due('2', [billed('10', 10000)], '5'), [[2000n, 2000]]);
});
(0, node_test_1.default)('a line billed by its slip is credited for what came back of that slip', () => {
    const slip = (line, out) => ({ ...line, out: u(out) });
    // 3 of slip 2 are the newest bill, all out; 5 of the 7 of slip 1 are out.
    const [newest, first] = [billed('3', 1500), billed('7', 3500)];
    const two = worked('2', [slip(newest, '3'), slip(first, '5')], '8');
    strict_1.default.deepEqual(two.due.map((d) => [d.invoiceId, d.quantity / ONE, Number(d.cents)]), [[first.invoiceId, 2n, 1000]], 'the bill of another slip was credited');
    // The 2 left again on a slip that is not billed yet: 7 out, 7 billed.
    strict_1.default.deepEqual(due('2', [slip(first, '5')], '7'), [[2000n, 1000]]);
    strict_1.default.equal(worked('2', [slip(first, '5')], '7').outAgain, 0n);
    // Credited before, also while they were still out: nothing more.
    strict_1.default.deepEqual(due('2', [slip(billed('7', 3500, ['2', 1000]), '5')], '5'), []);
    strict_1.default.deepEqual(due('0', [slip(billed('7', 3500, ['2', 1000]), '7')], '7'), []);
});
(0, node_test_1.default)('a line whose billed quantity is not known is left alone', () => {
    strict_1.default.deepEqual((0, return_credit_js_1.returnedCredits)({ returned: u('1'), out: 0n }, [
        { ...billed('7', 25200), quantity: null },
    ]), { status: 'unknown' });
});
(0, node_test_1.default)('the way out of a credit without a quantity is one sentence', () => {
    strict_1.default.equal((0, taken_billing_words_js_1.amountCreditSentence)([{ number: 'CN-1', cents: 1000n }], '2'), 'CN-1 took back 10.00 without saying how many. If it was for these goods, void it and give it again with the quantity 2. If it was only a price reduction, credit the 2 by quantity.');
    // The goods stand on other bills than the credit: those are named.
    strict_1.default.equal((0, taken_billing_words_js_1.amountCreditSentence)([{ number: 'CN-1', cents: 1000n }], '3', true, [
        { bill: 'CB-1', quantity: '2', taken: true, left: true },
        { bill: 'CB-3', quantity: '1', taken: true, left: true },
    ]), 'CN-1 took back 10.00 without saying how many. If it was for these goods, void it and give it again with the quantity 2 on CB-1 and the quantity 1 on CB-3. If it was only a price reduction, credit the 2 on CB-1 and the 1 on CB-3 by quantity.');
    // Only a bill with money left is named for a credit; none has any: no other.
    const both = (left) => (0, taken_billing_words_js_1.amountCreditSentence)([{ number: 'CN-1', cents: 1500n }], '3', true, [
        { bill: 'CB-1', quantity: '1', taken: true, left: false },
        { bill: 'CB-2', quantity: '2', taken: true, left },
    ]);
    const again = 'CN-1 took back 15.00 without saying how many. If it was for these goods, void it and give it again with the quantity 1 on CB-1 and the quantity 2 on CB-2. If it was only a price reduction, ';
    strict_1.default.equal(both(true), `${again}credit the 2 on CB-2 by quantity.`);
    strict_1.default.equal(both(false), `${again}do the same: nothing else of that line is left to credit.`);
    // The whole line given back as money: no credit is proposed any more, and
    // the goods still count as unstated.
    const whole = worked('2', [billed('7', 25200, [null, 25200])]);
    strict_1.default.deepEqual(whole.due.map((d) => [d.quantity / ONE, Number(d.cents)]), [[2n, 0]]);
});
/** A line's credits with when they were issued, as the pages read them. */
const dated = (line, ...credits) => ({
    ...line,
    credits: credits.map(([at, q, c]) => ({
        quantity: q === null ? null : u(q),
        cents: BigInt(c),
        issued: at === 0 ? '' : String(at).padStart(4, '0'),
    })),
});
const lowered = (...lines) => (0, return_credit_js_1.loweredCredits)(lines).map((pair) => [
    Number(pair.by.cents),
    pair.lowered.quantity / ONE,
    Number(pair.cents),
]);
(0, node_test_1.default)('an amount counts for the line, on whichever invoice it stands', () => {
    const [newest, older] = [billed('5', 10000), billed('5', 10000)];
    const cents = (back, ...lines) => due(back, lines).map(([, c]) => c);
    // 2 back are 40.00 on the newest; 40.00 was given on the older one.
    strict_1.default.deepEqual(cents('2', newest, dated(older, [1, null, 4000])), [0], 'an amount on another invoice of the line was given again');
    // 7 back: 100.00 and 40.00. 60.00 on the older: 40.00 there, 20.00 here.
    strict_1.default.deepEqual(cents('7', newest, dated(older, [1, null, 6000])), [8000, 0]);
    strict_1.default.deepEqual(cents('7', dated(newest, [1, null, 6000]), older), [4000, 4000]);
    // It was taken off on the newest already: the older one gives the rest it
    // has, and the newest makes up for what the older one cannot give.
    // 10 back are 200.00: 40.00 and 20.00 were given, 60.00 and 80.00 are left.
    strict_1.default.deepEqual(cents('10', dated(newest, [2, '3', 2000]), dated(older, [1, null, 4000])), [8000, 6000]);
});
(0, node_test_1.default)('a credit was lowered only by an amount given before it, and once', () => {
    const line = billed('7', 25200);
    // 36.00 given, then 2 for 36.00: lowered by it. The next one is whole.
    strict_1.default.deepEqual(lowered(dated(line, [1, null, 3600], [2, '2', 3600], [3, '1', 3600])), [[3600, 2n, 3600]]);
    // An open draft counts, after everything issued.
    strict_1.default.deepEqual(lowered(dated(line, [0, '2', 6200], [1, null, 1000])), [
        [1000, 2n, 1000],
    ]);
    // Given afterwards it lowered nothing: a person kept 36.00 back.
    strict_1.default.deepEqual(lowered(dated(line, [1, '2', 3600], [2, null, 3600])), []);
    // Two amounts, the oldest first, each up to what it gave.
    strict_1.default.deepEqual(lowered(dated(line, [1, null, 1000], [2, null, 5000], [3, '2', 4200])), [
        [1000, 2n, 1000],
        [5000, 2n, 2000],
    ]);
    // On another invoice of the line as well. A cent of rounding is no credit.
    strict_1.default.deepEqual(lowered(dated(billed('5', 10000), [2, '2', 1000]), dated(billed('5', 10000), [1, null, 3000])), [[3000, 2n, 3000]]);
    strict_1.default.deepEqual(lowered(dated(billed('3', 10), [1, null, 1], [2, '1', 2])), []);
});
/** Two bills of one line, by slip: 7 for 35.00 and 3 for 15.00. */
const slips = (first, second, out = ['7', '3']) => [
    {
        ...dated(billed('3', 1500), ...second),
        lineId: 'CB-2',
        out: u(out[1]),
    },
    { ...dated(billed('7', 3500), ...first), lineId: 'CB-1', out: u(out[0]) },
];
(0, node_test_1.default)('what a bill cannot give back of its own goods is named', () => {
    // CN-1: 5.00 on CB-2, taken off 2 of CB-1. 3 of CB-2 are 15.00, 10.00 left.
    const before = slips([[2, '2', 500]], [[1, null, 500]], ['5', '0']);
    const plan = worked('5', before);
    const told = (rest) => rest.map((one) => [
        one.credit === null ? 'proposed' : Number(one.credit.cents),
        one.lineId,
        Number(one.cents),
        one.because.map((b) => [Number(b.by.cents), Number(b.cents), b.lineId]),
        one.given.map((g) => [Number(g.by.cents), Number(g.cents)]),
        one.on.map((o) => [o.lineId, Number(o.cents)]),
    ]);
    strict_1.default.deepEqual([plan.due.map((d) => [d.lineId, Number(d.cents)]), told(plan.rest)], [
        [['CB-2', 1000]],
        [['proposed', 'CB-2', 500, [[500, 500, 'CB-1']], [], [['CB-1', 500]]]],
    ], 'a draft that is too low does not say so');
    // Issued like that it stays named, until 5.00 is given on CB-1.
    const issued = slips([[2, '2', 500]], [
        [1, null, 500],
        [3, '3', 1000],
    ]);
    strict_1.default.deepEqual(told((0, return_credit_js_1.unplacedCredits)(issued)), [
        [1000, 'CB-2', 500, [[500, 500, 'CB-1']], [], [['CB-1', 500]]],
    ]);
    strict_1.default.deepEqual((0, return_credit_js_1.unplacedCredits)(slips([
        [2, '2', 500],
        [4, null, 500],
    ], [
        [1, null, 500],
        [3, '3', 1000],
    ])), []);
    // The other order: 5.00 on CB-1 first. The draft is the same, and complete.
    const first = worked('5', slips([
        [2, '2', 500],
        [3, null, 500],
    ], [[1, null, 500]], ['5', '0']));
    strict_1.default.deepEqual([first.due.map((d) => Number(d.cents)), told(first.rest)], [[1000], [['proposed', 'CB-2', 0, [[500, 500, 'CB-1']], [[500, 500]], []]]]);
    // A fee a person kept back is no such rest, and is never asked for again.
    strict_1.default.deepEqual((0, return_credit_js_1.unplacedCredits)(slips([[1, '2', 800]], [])), []);
    // Billed whole: 30.00 on the older bill was taken off the newest one.
    const [newest, older] = [
        { ...billed('5', 10000), lineId: 'newest' },
        { ...billed('5', 10000), lineId: 'older' },
    ];
    strict_1.default.deepEqual(told(worked('10', [
        dated(newest, [2, '5', 7000]),
        dated(older, [1, null, 3000]),
    ]).rest), [
        [
            'proposed',
            'older',
            3000,
            [[3000, 3000, 'newest']],
            [],
            [['newest', 3000]],
        ],
    ]);
});
(0, node_test_1.default)('the sentence of what a bill cannot give back', () => {
    const one = {
        currency: 'CAD',
        bill: 'CB-2',
        cents: 500n,
        given: [],
        because: [{ number: 'CN-1', cents: 500n, bill: 'CB-1' }],
        on: [{ bill: 'CB-1', cents: 500n }],
    };
    strict_1.default.equal((0, taken_billing_words_js_1.unplacedCreditSentence)(one), 'CAD 5.00 of these goods cannot be credited on CB-2, because CN-1 took 5.00 there that was taken off for goods of CB-1. Credit CAD 5.00 on CB-1 without a quantity as well.');
    strict_1.default.equal((0, taken_billing_words_js_1.unplacedCreditSentence)({
        ...one,
        cents: 200n,
        given: [{ number: 'CN-4', cents: 300n }],
        on: [{ bill: 'CB-1', cents: 200n }],
    }), 'CAD 5.00 of these goods cannot be credited on CB-2, because CN-1 took 5.00 there that was taken off for goods of CB-1. CN-4 gave 3.00 of that back already: leave CN-4 as it is. Credit CAD 2.00 on CB-1 without a quantity as well.');
});
(0, node_test_1.default)('an amount is open until a later credit was lowered by it', () => {
    const open = (...lines) => (0, return_credit_js_1.openAmounts)(lines).map((c) => [
        Number(c.credit.cents),
        Number(c.left),
        c.used,
    ]);
    // 2 for 8.00 (a fee of 2.00 kept), then 5.00 without a quantity.
    strict_1.default.deepEqual(open(...slips([
        [1, '2', 800],
        [2, null, 500],
    ], [])), [[500, 500, false]], 'an amount given after a lower credit counts as used');
    // 5.00 on CB-2 was used, 3 for 10.00, then 5.00 on CB-1: that one is open.
    strict_1.default.deepEqual(open(...slips([
        [2, '2', 500],
        [4, null, 500],
    ], [
        [1, null, 500],
        [3, '3', 1000],
    ])), [
        [500, 0, true],
        [500, 500, false],
    ]);
    // 10.00 lowered 2 by 6.00: 4.00 of it is still to be taken off.
    strict_1.default.deepEqual(open(...slips([
        [1, null, 1000],
        [2, '2', 400],
    ], [])), [[1000, 400, true]]);
});
(0, node_test_1.default)('random histories: exactly what the goods were billed at, or the rest is named', () => {
    // A plain model beside it: what the goods that are credited were billed at,
    // counted line by line, and what every credit gave. Seeded, so a red run is
    // the same run again.
    let seed = 254;
    const roll = (below) => {
        seed = (seed * 48271) % 2147483647;
        return seed % below;
    };
    const worth = (cents, whole, part) => Math.floor((2 * cents * part + whole) / (2 * whole));
    let [exact, onTwo, rests] = [0, 0, 0];
    for (let round = 0; round < 20000; round += 1) {
        const lines = Array.from({ length: 1 + roll(3) }, () => ({
            whole: 1 + roll(6),
            cents: 1 + roll(9999),
            credits: [],
        }));
        const total = lines.reduce((sum, l) => sum + l.whole, 0);
        let back = 0;
        for (let at = 1; at < 12; at += 1) {
            const gave = (l) => l.credits.reduce((sum, [, , c]) => sum + c, 0);
            if (roll(4) === 0) {
                const l = lines[roll(lines.length)];
                const room = l.cents - gave(l);
                if (room > 0)
                    l.credits.push([at, null, 1 + roll(room)]);
                continue;
            }
            back = Math.min(total, back + 1 + roll(3));
            const read = lines.map((l, i) => ({
                ...dated(billed(String(l.whole), l.cents), ...l.credits),
                lineId: String(i),
            }));
            const plan = worked(String(back), read, String(total - back));
            for (const one of plan.due) {
                const l = lines[Number(one.lineId)];
                strict_1.default.ok(Number(one.cents) <= l.cents - gave(l), `round ${String(round)}: an invoice line gave more than it billed`);
                if (one.cents > 0n)
                    l.credits.push([at, String(one.quantity / ONE), Number(one.cents)]);
            }
            if (plan.due.length > 1)
                onTwo += 1;
            // Goods an amount covers whole are on no draft: they count all the same.
            const covered = plan.due.filter((one) => one.cents === 0n);
            const credited = lines.map((l, i) => l.credits.reduce((sum, [, q]) => sum + Number(q ?? 0), 0) +
                covered
                    .filter((one) => one.lineId === String(i))
                    .reduce((sum, one) => sum + Number(one.quantity / ONE), 0));
            const goods = lines.reduce((sum, l, i) => sum + worth(l.cents, l.whole, credited[i]), 0);
            const given = lines.reduce((sum, l) => sum + gave(l), 0);
            // A person may have given more without saying for what; what is
            // proposed never does.
            if (plan.due.some((one) => one.cents > 0n))
                strict_1.default.ok(given <= goods, `round ${String(round)}: ${String(given)} given for goods of ${String(goods)}`);
            // And never too little without a word: what is missing is what is named.
            // A single cent is rounding and is never named (`loweredCredits`).
            const named = Number(plan.rest.reduce((sum, one) => sum + one.cents, 0n));
            strict_1.default.ok(given + named >= goods - 1, `round ${String(round)}: ${String(given)} given for goods of ${String(goods)}, and only ${String(named)} is named`);
            if (named > 0) {
                rests += 1;
                strict_1.default.ok(given + named <= goods, `round ${String(round)}: too much is asked for`);
                strict_1.default.equal(plan.rest.reduce((sum, one) => sum + one.on.reduce((n, o) => n + Number(o.cents), 0), 0), named, `round ${String(round)}: no bill is named that can give the rest`);
                // Sometimes a person does what the page says.
                if (roll(2) === 0)
                    for (const { lineId, cents } of plan.rest.flatMap((one) => one.on))
                        lines[Number(lineId)].credits.push([at, null, Number(cents)]);
            }
            if (given === goods)
                exact += 1;
        }
    }
    strict_1.default.ok(exact > 20000 && onTwo > 5000 && rests > 500, `the walk met too few cases: ${String([exact, onTwo, rests])}`);
});
(0, node_test_1.default)('while a draft is lowered, nothing more of the line is drafted', () => {
    const says = (...args) => {
        const plan = worked(...args);
        return [
            plan.waits.map((c) => Number(c.cents)),
            plan.due.map((d) => [d.lineId, d.quantity / ONE, Number(d.cents)]),
        ];
    };
    // Whole at 10.00: CB-1 is 3, CB-2 is 5; 10.00 was given on CB-1. The first
    // draft is 2 for 10.00 on CB-2; the next would be 3 for 20.00 on CB-1: 70.00
    // for goods of 80.00, and once that one is issued first nobody asks why.
    const whole = (at) => [
        { ...dated(billed('5', 5000), [at, '2', 1000]), lineId: 'CB-2' },
        { ...dated(billed('3', 3000), [1, null, 1000]), lineId: 'CB-1' },
    ];
    strict_1.default.deepEqual(says('8', whole(0))[0], [1000], 'a second draft would hide why the first is low');
    // Issued, the newest gives 10.00 more, which CB-1 cannot: 80.00 in all.
    strict_1.default.deepEqual(says('8', whole(2)), [
        [],
        [
            ['CB-2', 3n, 4000],
            ['CB-1', 3n, 2000],
        ],
    ]);
    // By slip: 5.00 on CB-2, 2 of slip 1 on a draft for 5.00.
    const bySlip = (at) => slips([[at, '2', 500]], [[1, null, 500]], ['5', '0']);
    strict_1.default.deepEqual(says('5', bySlip(0))[0], [500]);
    strict_1.default.deepEqual(says('5', bySlip(2)), [[], [['CB-2', 3n, 1000]]]);
    // An open amount holds the line as before; a whole draft holds nothing.
    strict_1.default.deepEqual(says('2', [dated(billed('7', 25200), [0, null, 900])])[0], [900]);
    strict_1.default.deepEqual(says('3', [dated(billed('7', 25200), [0, '2', 7200])])[0], []);
    // Nor beside a draft on the bill that is to give what the other cannot. By
    // slip: 3.19 on CB-1 was taken off 3 of CB-2; CB-1 has 43.11 left for its
    // 46.30, and CB-2, with 1 on an open draft, gives 3.19 with its last one.
    const plan = worked('7', [
        {
            ...dated(billed('2', 4630), [1, null, 319]),
            lineId: 'CB-1',
            out: 0n,
        },
        {
            ...dated(billed('5', 3592), [2, '3', 1836], [0, '1', 719]),
            lineId: 'CB-2',
            invoiceId: 'open',
            out: 0n,
        },
    ]);
    strict_1.default.deepEqual([plan.waits, plan.due.map((d) => [d.lineId, Number(d.cents)])], [
        [],
        [
            ['CB-1', 4311],
            ['CB-2', 1037],
        ],
    ]);
    strict_1.default.deepEqual((0, return_credit_js_1.draftableNow)(plan, (id) => id === 'open'), { held: true, due: [] }, 'CB-1 was drafted 3.19 too low and nothing said so');
    strict_1.default.equal((0, return_credit_js_1.draftableNow)(plan, () => false).due.length, 2);
});
(0, node_test_1.default)('drafts that stay open, issued in any order: given and named is what is due', () => {
    // Beside the packet's own arithmetic stands a plain one: what the goods on
    // credit notes were billed at, and what every credit gives. Whole invoices
    // and slips, one to three bills; drafts wait, are issued in any order or
    // removed; amounts by hand at any time; voids. Seeded.
    let seed = 2603;
    const roll = (below) => {
        seed = (seed * 48271) % 2147483647;
        return seed % below;
    };
    const worth = (cents, whole, part) => Math.floor((2 * cents * part + whole) / (2 * whole));
    const sum = (of) => of.reduce((n, one) => n + one, 0);
    const met = { late: 0, removed: 0, voided: 0, held: 0, named: 0, settled: 0 };
    for (let round = 0; round < 12000; round += 1) {
        const bySlip = roll(2) === 0;
        const lines = Array.from({ length: 1 + roll(3) }, () => ({
            whole: 1 + roll(6),
            cents: 1 + roll(9999),
            back: 0,
            credits: [],
        }));
        const total = sum(lines.map((l) => l.whole));
        const gave = (l, issued = false) => sum(l.credits.filter((c) => !issued || c.at > 0).map((c) => c.cents));
        /** Each void may cost a cent; so may each amount that is only a cent. */
        let cents = 1;
        let clock = 0;
        let trail = '';
        const plan = () => {
            const read = lines.map((l, i) => ({
                ...dated(billed(String(l.whole), l.cents), ...l.credits.map((c) => [
                    c.at,
                    c.quantity === null ? null : String(c.quantity),
                    c.cents,
                ])),
                lineId: String(i),
                invoiceId: String(i),
                ...(bySlip && { out: u(String(l.whole - l.back)) }),
            }));
            const back = sum(lines.map((l) => l.back));
            return worked(String(back), read, String(total - back));
        };
        const check = () => {
            const now = plan();
            const open = lines.map((l) => l.credits.some((c) => c.at === 0));
            const { held, due: drafted } = (0, return_credit_js_1.draftableNow)(now, (id) => open[Number(id)]);
            /** What the goods on credits and on these lines were billed at. */
            const billedAt = (more) => sum(lines.map((l, i) => worth(l.cents, l.whole, sum(l.credits.map((c) => c.quantity ?? 0)) +
                Number((more.find((d) => d.lineId === String(i))?.quantity ?? 0n) /
                    ONE))));
            const goods = billedAt(drafted);
            // Part of it may wait behind an open draft of its own bill.
            const back = billedAt(now.due);
            const given = sum(lines.map((l) => gave(l))) +
                sum(drafted.map((d) => Number(d.cents)));
            const named = held
                ? 0
                : sum(now.rest
                    .filter((one) => one.credit !== null ||
                    drafted.some((d) => d.lineId === one.lineId))
                    .map((one) => Number(one.cents)));
            if (held)
                met.held += 1;
            if (named)
                met.named += 1;
            strict_1.default.ok(held || given + named >= goods - cents, `round ${String(round)}${trail}: ${String(given)} given for goods of ${String(goods)}, and only ${String(named)} is named`);
            if (named || drafted.some((d) => d.cents > 0n))
                strict_1.default.ok(given + named <= back + cents, `round ${String(round)}${trail}: ${String(given)} and ${String(named)} for goods of ${String(back)}`);
            return { now, drafted, held };
        };
        const issue = (l, credit) => {
            if (credit.cents > l.cents - gave(l, true)) {
                l.credits = l.credits.filter((c) => c !== credit);
                return;
            }
            if (lines.some((x) => x.credits.some((c) => c.at === 0 && c !== credit)))
                met.late += 1;
            credit.at = clock += 1;
        };
        const drafts = () => lines.flatMap((l) => l.credits.filter((c) => c.at === 0).map((c) => [l, c]));
        const press = () => {
            for (const d of check().drafted)
                if (d.cents > 0n)
                    lines[Number(d.lineId)].credits.push({
                        at: 0,
                        quantity: Number(d.quantity / ONE),
                        cents: Number(d.cents),
                    });
        };
        for (let step = 0; step < 14; step += 1) {
            const what = roll(12);
            const l = lines[roll(lines.length)];
            const waiting = drafts();
            trail += ` ${String(what)}`;
            if (what < 2) {
                const room = l.cents - gave(l);
                if (room > 0)
                    l.credits.push({
                        at: (clock += 1),
                        quantity: null,
                        cents: 1 + roll(room),
                    });
            }
            else if (what < 5)
                l.back = Math.min(l.whole, l.back + 1 + roll(3));
            else if (what < 8)
                press();
            else if (what < 10 && waiting.length)
                issue(...waiting[roll(waiting.length)]);
            else if (what === 10 && waiting.length) {
                const [on, gone] = waiting[roll(waiting.length)];
                on.credits = on.credits.filter((c) => c !== gone);
                met.removed += 1;
            }
            else if (what === 11 && roll(3) === 0) {
                const issued = l.credits.filter((c) => c.at > 0);
                const gone = issued[roll(issued.length || 1)];
                // One that lowered another stays, as `creditVoidProblem` has it.
                const lowers = gone &&
                    (0, return_credit_js_1.loweredCredits)(lines.map((x, i) => ({
                        ...dated(billed(String(x.whole), x.cents)),
                        lineId: String(i),
                        credits: x.credits.map((c) => ({
                            own: c,
                            quantity: c.quantity === null ? null : u(String(c.quantity)),
                            cents: BigInt(c.cents),
                            issued: c.at === 0 ? '' : String(c.at).padStart(4, '0'),
                        })),
                    }))).some((pair) => pair.by.own === gone);
                if (gone && !lowers) {
                    l.credits = l.credits.filter((c) => c !== gone);
                    met.voided += 1;
                    cents += 1;
                }
            }
            check();
        }
        // To the end: every draft issued, the newest first, and each sentence
        // followed. Then nothing is missing and nothing is named.
        for (let turn = 0; turn < 12; turn += 1) {
            for (const [l, c] of drafts().reverse())
                issue(l, c);
            press();
            if (drafts().length)
                continue;
            const { rest } = plan();
            const on = rest
                .filter((one) => one.credit !== null)
                .flatMap((one) => one.on);
            if (!on.length)
                break;
            for (const { lineId, cents: more } of on)
                lines[Number(lineId)].credits.push({
                    at: (clock += 1),
                    quantity: null,
                    cents: Number(more),
                });
        }
        const { now } = check();
        strict_1.default.equal(sum(now.due.map((d) => Number(d.cents))), 0, `round ${String(round)}${trail}: something is still to draft`);
        met.settled += 1;
    }
    strict_1.default.ok(met.late > 3000 &&
        met.removed > 3000 &&
        met.voided > 1000 &&
        met.held > 1000 &&
        met.named > 500, `the walk met too few cases: ${JSON.stringify(met)}`);
});
/**
 * Orders with a price reduction, played by the page's own words to the end.
 * `later`: the goods come back in up to three goes, and there can be a second
 * reduction (BATCH-261).
 */
function reductionsPlayed(first, rounds, later = false) {
    // Beside it stands a plain truth: a bill gives back its reduction and what
    // its returned goods were billed at, and never more than it billed. The
    // words are read as a person reads them, one sentence at a time. Seeded.
    let seed = first;
    const roll = (below) => {
        seed = (seed * 48271) % 2147483647;
        return seed % below;
    };
    const sum = (of) => of.reduce((n, one) => n + one, 0);
    const met = { several: 0, same: 0, reduced: 0, used: 0, low: 0 };
    const wrong = [];
    for (let round = 0; round < rounds; round += 1) {
        const bySlip = roll(2) === 0;
        const price = 100 * (1 + roll(9));
        const bills = Array.from({ length: 1 + roll(3) }, (_, i) => {
            const whole = 1 + roll(5);
            return {
                name: `CB-${String(i)}`,
                whole,
                cents: whole * price,
                back: 0,
                reduced: 0,
                credits: [],
            };
        });
        const gave = (b) => sum(b.credits.map(([, , c]) => c));
        let clock = 0;
        const reduced = bills[roll(bills.length)];
        // One that fills its bill is where the words went wrong: often.
        reduced.reduced =
            roll(2) === 0 ? reduced.cents : 100 * (1 + roll(reduced.cents / 100));
        reduced.credits.push([(clock += 1), null, reduced.reduced]);
        const other = bills[(bills.indexOf(reduced) + 1) % bills.length];
        if (later && other !== reduced && roll(2) === 0) {
            other.reduced = 100 * (1 + roll(other.cents / 100));
            other.credits.push([(clock += 1), null, other.reduced]);
        }
        let trail = JSON.stringify([bySlip, price, bills]);
        let returned = 0;
        let untold = false;
        for (let go = later ? 1 + roll(3) : 1; go > 0; go -= 1) {
            // Billed whole, the newest bill is credited first.
            const out = sum(bills.map((b) => b.whole)) - returned;
            if (!bySlip && !out)
                break;
            let left = returned + (bySlip ? 0 : 1 + roll(out));
            for (const b of bills) {
                b.back = bySlip
                    ? b.back + roll(b.whole - b.back + 1)
                    : Math.min(left, b.whole);
                left -= b.back;
            }
            const back = sum(bills.map((b) => b.back));
            returned = back;
            trail += JSON.stringify(bills.map((b) => b.back));
            for (let turn = 0; turn < 8; turn += 1) {
                const read = bills.map((b) => ({
                    ...dated(billed(String(b.whole), b.cents), ...b.credits),
                    lineId: b.name,
                    invoiceId: b.name,
                    ...(bySlip && { out: u(String(b.whole - b.back)) }),
                }));
                const total = sum(bills.map((b) => b.whole));
                const { due: drafted } = worked(String(back), read, String(total - back));
                if (!drafted.length)
                    break;
                const lower = drafted.some((d) => d.full > d.cents);
                // The amounts are taken off in their order, as the page goes through them.
                let short = drafted.reduce((n, d) => n + d.full - d.cents, 0n);
                const off = (0, return_credit_js_1.openAmounts)(read).filter((c) => {
                    const taken = c.left < short ? c.left : short;
                    short -= taken;
                    return taken > 0n;
                });
                const open = off.find((c) => !c.used);
                const again = open
                    ? []
                    : off.flatMap(({ credit }) => {
                        const goods = (0, return_credit_js_1.goodsOfUsedAmount)(read.find((l) => l.credits.includes(credit)).lineId, drafted, read);
                        const said = (0, taken_billing_words_js_1.usedAmountSentence)('CN-1', goods.map((d) => ({
                            bill: d.lineId,
                            quantity: String(d.quantity / ONE),
                        })));
                        return [...said.matchAll(/the (\d+) on (CB-\d)/gu)];
                    });
                if (again.length) {
                    met.used += 1;
                    for (const name of new Set(again.map((m) => m[2]))) {
                        const b = bills.find((one) => one.name === name);
                        const quantity = again.find((m) => m[2] === name)[1];
                        const cents = Math.min(Number(quantity) * price, b.cents - gave(b));
                        strict_1.default.ok(cents > 0, `a credit is advised that is refused: ${trail}`);
                        b.credits.push([(clock += 1), quantity, cents]);
                    }
                    continue;
                }
                if (lower && !open && off.length)
                    untold = true;
                if (!lower || !open) {
                    for (const d of drafted)
                        if (d.cents > 0n)
                            bills
                                .find((b) => b.name === d.lineId)
                                .credits.push([
                                (clock += 1),
                                String(d.quantity / ONE),
                                Number(d.cents),
                            ]);
                    if (lower)
                        break;
                    continue;
                }
                const on = read.find((l) => l.credits.includes(open.credit)).lineId;
                const goods = (0, return_credit_js_1.goodsOfAmount)(on, drafted, read);
                const own = goods.length === 1 && goods[0].lineId === on;
                const said = (0, taken_billing_words_js_1.amountCreditSentence)([{ number: 'CN-1', cents: open.credit.cents }], String(goods.reduce((n, d) => n + d.quantity, 0n) / ONE), goods.some((d) => d.left), own
                    ? []
                    : goods.map((d) => ({
                        bill: d.lineId,
                        quantity: String(d.quantity / ONE),
                        taken: d.taken,
                        left: d.left,
                    })));
                const way = said.slice(said.indexOf('If it was only'));
                if (goods.length > 1)
                    met.several += 1;
                if (way.includes('do the same')) {
                    // Void it and give it again: the same money, now with the quantity.
                    met.same += 1;
                    untold = true;
                    const mine = bills.find((b) => b.name === on);
                    const again = drafted.find((d) => d.lineId === on);
                    if (!again)
                        break;
                    mine.credits = mine.credits.filter(([at]) => String(at).padStart(4, '0') !== open.credit.issued);
                    mine.credits.push([
                        (clock += 1),
                        String(again.quantity / ONE),
                        Number(open.credit.cents),
                    ]);
                    continue;
                }
                met.reduced += 1;
                const named = own
                    ? [[/credit the (\d+) by quantity/u.exec(way)[1], on]]
                    : [...way.matchAll(/the (\d+) on (CB-\d)/gu)].map((m) => [
                        m[1],
                        m[2],
                    ]);
                strict_1.default.ok(named.length, way);
                for (const [quantity, name] of named) {
                    const b = bills.find((one) => one.name === name);
                    const cents = Math.min(Number(quantity) * price, b.cents - gave(b));
                    strict_1.default.ok(cents > 0, `a credit is advised that is refused: ${said}`);
                    b.credits.push([(clock += 1), quantity, cents]);
                }
            }
        }
        const given = sum(bills.map(gave));
        const owed = sum(bills.map((b) => Math.min(b.cents, b.reduced + b.back * price)));
        // Two ways still end too low (listed in BATCH-261's record): a reduction
        // that was given again with a quantity, and one that is used and is taken
        // off later goods of its own bill. Never too much, and nothing else.
        if (later && untold && given < owed)
            met.low += 1;
        else if (given !== owed)
            wrong.push(`${String(given)} given, ${String(owed)} due: ${trail}`);
    }
    return { wrong, met };
}
(0, node_test_1.default)("a price reduction: following the page's own words ends at what is due", () => {
    const { wrong, met } = reductionsPlayed(2605, 6000);
    strict_1.default.deepEqual([wrong.length, wrong.slice(0, 3)], [0, []], 'the page advises to void a true price reduction');
    strict_1.default.ok(met.several > 500 && met.same > 200 && met.reduced > 1000, `the walk met too few cases: ${JSON.stringify(met)}`);
});
(0, node_test_1.default)('goods that come back later, and a second reduction: the words still end at what is due', () => {
    const { wrong, met } = reductionsPlayed(261, 6000, true);
    strict_1.default.deepEqual([wrong.length, wrong.slice(0, 3)], [0, []], 'goods that came back later are credited too low, and nothing says so');
    strict_1.default.ok(met.used > 20 && met.low < 120, `the walk met other cases than before: ${JSON.stringify(met)}`);
});
const order = (over = {}) => (0, index_js_1.draftLinkedDocument)((0, line_stock_fixture_js_1.baseWithArrivals)(), `${ns}entity.location`, 'Orders', 'exactDecimal', {
    linesLabel: 'Entries',
    valueLabel: 'Requested',
    stock: 'demandAndTakeWithCost',
    reference: { label: 'Product', target: `${ns}entity.item` },
    headerReference: { label: 'Customer', target: `${ns}entity.party` },
    columns: [{ label: 'Charge', format: 'money' }],
    invoice: { label: 'Bill', prefix: 'CB', amountLabel: 'Charge' },
    partReturns: true,
    ...over,
});
const authored = (chain) => {
    const result = (0, line_stock_fixture_js_1.applyChainWithArrivals)(chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result.status === 'applied' ? '' : result));
    return result.authored;
};
const credit = (on, role = 'northstar.openitem:credit.invoice_lines') => (0, index_js_1.draftSettlement)(on, 'Bill credit', {
    target: `${ns}entity.custom_bill`,
    applicationLabel: 'Use bill credit',
    prefix: 'CN',
    creditRole: role,
});
(0, node_test_1.default)('the box is there only where part returns and a credit by lines both are', () => {
    const offer = (chain) => (0, index_js_1.recordAdditionOffers)(authored(chain), ORDER)?.returnCredit;
    const orders = authored([order()]);
    strict_1.default.equal(offer([order()]), undefined, 'offered without a credit note');
    strict_1.default.equal(offer([order(), credit(orders, 'northstar.ledger:role.revenue')]), undefined, 'offered for a credit that names no invoice line');
    const whole = order({ partReturns: undefined });
    strict_1.default.equal(offer([whole, credit(authored([whole]))]), undefined, 'offered where only whole slips come back');
    strict_1.default.deepEqual(offer([order(), credit(orders)]), { state: 'offered' });
    // BILL-TAKEN-1: billed by what its slips took. The credit has a Quantity of
    // its own, so the box adds no second one.
    const taken = order({
        columns: [
            { label: 'Charge', format: 'money' },
            { label: 'Unit price', format: 'money' },
        ],
        invoice: {
            label: 'Bill',
            prefix: 'CB',
            amountLabel: 'Charge',
            priceLabel: 'Unit price',
        },
    });
    const bySlip = [taken, credit(authored([taken]))];
    strict_1.default.deepEqual(offer(bySlip), { state: 'offered' });
    // A credit note from before that: another number would not count as goods.
    const old = structuredClone(authored(bySlip));
    for (const item of old.openItems)
        delete item.credits?.quantityFieldId;
    strict_1.default.equal((0, index_js_1.recordAdditionOffers)(old, ORDER)?.returnCredit, undefined, 'offered for a credit note that cannot say how many came back');
    const added = (0, index_js_1.draftRecordAdditions)(authored(bySlip), ORDER, {
        returnCredit: true,
    });
    strict_1.default.deepEqual(added.patches.map((m) => m.field?.label), ['What came back', undefined]);
});
(0, node_test_1.default)('the box adds a number and a button, is rebuilt whole and said in words', async () => {
    const chain = [order(), credit(authored([order()]))];
    const before = authored(chain);
    const change = (0, index_js_1.draftRecordAdditions)(before, ORDER, { returnCredit: true });
    strict_1.default.ok(change);
    strict_1.default.deepEqual(change.patches.map((m) => m.kind), ['addField', 'declareDocumentGeneration']);
    const stored = (0, index_js_1.preparePatchForRecording)((0, line_stock_fixture_js_1.parse)(change));
    strict_1.default.deepEqual((0, index_js_1.savedRecordAdditions)(before, stored), {
        target: ORDER,
        boxes: { returnCredit: true },
    });
    const after = authored([...chain, change]);
    strict_1.default.deepEqual((0, index_js_1.recordAdditionOffers)(after, ORDER)?.returnCredit, {
        state: 'present',
    });
    strict_1.default.equal((0, index_js_1.draftRecordAdditions)(after, ORDER, { returnCredit: true }), null, 'the button was added twice');
    const [button] = after.documentGenerations.filter((g) => g.target.kind === 'credit');
    strict_1.default.deepEqual(button?.target, {
        kind: 'credit',
        documentEntityId: `${ns}entity.custom_bill_credit`,
        takeOperationId: `${ns}operation.custom_orders_lines_stock_draft_take`,
        quantityFieldId: `${ns}field.custom_bill_credit_lines_quantity`,
        describeFieldId: `${ns}field.custom_bill_credit_lines_what_came_back`,
    });
    const said = (0, index_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        from: before,
        to: after,
        storage: [],
    }).lines.join('\n');
    strict_1.default.ok(said.includes(index_js_1.RETURN_CREDIT_SENTENCE), 'the approver does not read what the button does');
    // INVOICE-WORDS-1: “Bill lines” says what each line is, which takes a later
    // reader of its own; without its words the credit button's reader is seen.
    const [worded] = (0, index_js_1.wordedButtons)(before);
    const silent = (0, index_js_1.draftButtonWords)([worded], worded, null).member;
    const compiled = await (0, index_js_1.compileInSandbox)({
        acknowledgement: (0, line_stock_fixture_js_1.acknowledgement)(),
        base: (0, line_stock_fixture_js_1.baseWithArrivals)(),
        chain: [...chain, silent, change]
            .map(line_stock_fixture_js_1.parse)
            .map((patch) => (0, index_js_1.preparePatchForRecording)(patch)),
        tip: (0, line_stock_fixture_js_1.serializeRelease)((0, line_stock_fixture_js_1.tip)()),
    });
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status === 'compiled' ? '' : compiled).slice(0, 1500));
    strict_1.default.match(JSON.stringify(compiled), new RegExp(`"?minimumVersion\\\\*"?:${String(document_generation_js_1.DOCGEN_CREDIT_SURFACE_READER)}`, 'u'), 'an older program would accept a release it cannot read');
});
