"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const line_account_js_1 = require("../../packages/canonical-model/src/line-account.js");
const line_stock_js_1 = require("../../packages/canonical-model/src/line-stock.js");
const line_stock_position_read_js_1 = require("../../packages/postgres-provider/src/line-stock-position-read.js");
const line_position_js_1 = require("../../apps/web/src/line-position.js");
const return_credit_js_1 = require("../../packages/canonical-model/src/return-credit.js");
/** QUANTITY-1: the account by hand figures, then over generated histories. */
const line = (more = {}) => ({
    lineId: 'L',
    lineNumber: 1,
    itemId: 'kit',
    stocked: true,
    direct: false,
    quantity: '10',
    unit: null,
    baseUnit: 'EA',
    ...more,
});
const slip = (slipLineId, quantity, back = '0', more = {}) => ({
    slipId: slipLineId,
    slipLineId,
    slipName: slipLineId,
    slipState: 'taken',
    returned: false,
    returnedQuantity: back,
    hostLineId: 'L',
    itemId: 'kit',
    quantity,
    ...more,
});
const bill = (slipLineId, quantity, credits = []) => ({
    billLineId: `bill of ${slipLineId ?? 'all'}`,
    lineId: 'L',
    slipLineId,
    quantity,
    amountMinor: quantity === null ? null : String(Number(quantity) * 500),
    issued: true,
    credits: credits.map(([q, amountMinor], k) => ({
        credit: `CN-${String(k + 1)}`,
        quantity: q,
        amountMinor,
        at: `2026-01-0${String(k + 1)}`,
    })),
});
const account = (facts) => (0, line_account_js_1.lineAccounts)({
    lines: [line()],
    slipLines: [],
    claims: [],
    holds: new Map(),
    ...facts,
})[0];
const figures = (a) => Object.fromEntries([
    'asked',
    'taken',
    'putBack',
    'out',
    'toTake',
    'billed',
    'credited',
    'overBilled',
    'kept',
    'toBill',
].map((key) => {
    const figure = a[key];
    return [key, figure.quantity === null ? figure.why : figure.quantity];
}));
(0, node_test_1.default)('asked 10, taken 6, put back 1, billed 4: 1 is still to bill', () => {
    strict_1.default.deepEqual(figures(account({
        slipLines: [slip('A', '4'), slip('B', '2', '1')],
        claims: [bill('A', '4')],
    })), {
        asked: '10',
        taken: '6',
        putBack: '1',
        out: '5',
        toTake: '5',
        billed: '4',
        credited: '0',
        overBilled: '0',
        kept: '0',
        toBill: '1',
    });
});
(0, node_test_1.default)('goods that came back after their bill are to credit, and hide nothing that is to bill', () => {
    const facts = {
        slipLines: [slip('A', '7', '2'), slip('B', '3')],
        claims: [bill('A', '7')],
    };
    const before = figures(account(facts));
    strict_1.default.equal(before.overBilled, '2');
    strict_1.default.equal(before.toBill, '3', 'a plain subtraction would say 1');
    const after = figures(account({ ...facts, claims: [bill('A', '7', [['2', '1000']])] }));
    strict_1.default.deepEqual([after.credited, after.overBilled, after.toBill], ['2', '0', '3']);
});
(0, node_test_1.default)('a credit without a quantity is money, and settles no goods', () => {
    const a = account({
        slipLines: [slip('A', '7', '2')],
        claims: [bill('A', '7', [[null, '1000']])],
    });
    strict_1.default.equal(figures(a).credited, '0', 'money settled goods');
    strict_1.default.equal(figures(a).overBilled, '2');
    strict_1.default.equal(a.moneyBack, 1000n);
    // The same rule as everywhere (`loweredCredits`): given once, not twice.
    const later = account({
        slipLines: [slip('A', '7', '2')],
        claims: [
            bill('A', '7', [
                [null, '400'],
                ['2', '600'],
            ]),
        ],
    });
    strict_1.default.equal(later.moneyBack, 0n);
    strict_1.default.deepEqual(later.lowered?.map((l) => [l.lowered.stored.credit, l.cents]), [['CN-2', 400n]]);
});
(0, node_test_1.default)('goods credited and kept by the customer are not billed again', () => {
    const a = figures(account({
        slipLines: [slip('A', '7')],
        claims: [bill('A', '7', [['2', '1000']])],
    }));
    strict_1.default.deepEqual([a.kept, a.toBill, a.overBilled], ['2', '0', '0'], 'kept goods are to bill again');
});
(0, node_test_1.default)('what is not known is said, never 0', () => {
    const whole = figures(account({ slipLines: [slip('A', '7')], claims: [bill(null, null)] }));
    for (const key of ['billed', 'credited', 'overBilled', 'kept', 'toBill'])
        strict_1.default.equal(whole[key], 'billedWhole', `whole: ${key}`);
    // Nor what was given back, nor what is billed of an item it named before.
    const wholly = account({
        lines: [line({ itemId: 'pump' })],
        slipLines: [slip('A', '7')],
        claims: [bill('A', '7', [[null, '400']]), bill(null, null)],
    });
    strict_1.default.equal(wholly.moneyBack, null, 'money of a whole bill is told as 0');
    strict_1.default.equal(wholly.lowered, null);
    strict_1.default.deepEqual(wholly.apart, { out: '7', billed: null, overBilled: null });
    const hidden = account({
        slipLines: [slip('A', '7')],
        claims: null,
        holds: null,
    });
    for (const key of ['billed', 'credited', 'overBilled', 'kept', 'toBill'])
        strict_1.default.equal(figures(hidden)[key], 'notShown', `hidden: ${key}`);
    strict_1.default.equal(hidden.booked.quantity, null);
    strict_1.default.equal(hidden.moneyBack, null);
    strict_1.default.equal(hidden.apart.billed, null);
    strict_1.default.equal(figures(hidden).taken, '7');
});
(0, node_test_1.default)('two units are never added: 10 BOX less 6 EA is not 4', () => {
    const a = account({
        lines: [line({ unit: 'BOX' })],
        slipLines: [slip('A', '6')],
    });
    strict_1.default.deepEqual(a.asked, { quantity: '10', unit: 'BOX', from: 'line' });
    strict_1.default.deepEqual(a.taken, { quantity: '6', unit: 'EA', from: 'slips' });
    strict_1.default.deepEqual(a.toTake, { quantity: null, why: 'otherUnit', from: 'slips' }, 'EA were taken off BOX');
    // Before anything was taken nothing is mixed: 10 BOX are asked.
    strict_1.default.deepEqual(account({ lines: [line({ unit: 'BOX' })] }).toTake, {
        quantity: '10',
        unit: 'BOX',
        from: 'slips',
    });
    const [order] = (0, line_account_js_1.accountsToOrder)([a], new Map([['L', { fromStock: true, orders: [], shelf: null }]]), new Map());
    strict_1.default.equal(order.quantity, null);
});
(0, node_test_1.default)('slips of the item the line named before stand apart, bill and all', () => {
    const a = account({
        lines: [line({ itemId: 'pump' })],
        slipLines: [slip('A', '7')],
        claims: [bill('A', '7')],
    });
    strict_1.default.deepEqual(a.apart, { out: '7', billed: '7', overBilled: '0' });
    // Come back, they are to credit, and still not this line's.
    strict_1.default.equal(account({
        lines: [line({ itemId: 'pump' })],
        slipLines: [slip('A', '7', '2')],
        claims: [bill('A', '7')],
    }).apart.overBilled, '2');
    strict_1.default.deepEqual([figures(a).taken, figures(a).billed, figures(a).overBilled], ['0', '0', '0'], 'goods of another item are counted as this one');
});
(0, node_test_1.default)('out comes from the movements where they were read, and says so', () => {
    const read = account({ slipLines: [slip('A', '7', '2', { moved: '5' })] });
    strict_1.default.deepEqual(read.out, { quantity: '5', unit: 'EA', from: 'movements' });
    const told = account({ slipLines: [slip('A', '7', '2')] });
    strict_1.default.deepEqual(told.out, { quantity: '5', unit: 'EA', from: 'slips' });
});
(0, node_test_1.default)('still to order: lines share what is free, and an unknown one has no answer', () => {
    const lines = ['a', 'b', 'c'].map((lineId, k) => line({
        lineId,
        lineNumber: k + 1,
        quantity: '4',
        unit: k === 2 ? 'BOX' : null,
    }));
    const accounts = (0, line_account_js_1.lineAccounts)({
        lines,
        slipLines: [],
        claims: [],
        holds: new Map([['a', '1']]),
    });
    strict_1.default.deepEqual((0, line_account_js_1.accountsToOrder)(accounts, new Map(lines.map((l) => [
        l.lineId,
        { fromStock: true, orders: [], shelf: 'S' },
    ])), new Map([['S', '5']])).map((f) => f.quantity), ['0', '2', null]);
});
(0, node_test_1.default)('whatever happened: out = billed - credited - overBilled + kept + toBill', () => {
    let state = 7;
    const below = (n) => {
        state = (Math.imul(state ^ (state >>> 15), 2_246_822_519) + 11) >>> 0;
        return ((state ^ (state >>> 13)) >>> 0) % n;
    };
    const units = (a, key) => (0, line_stock_js_1.decimalUnits)(a[key].quantity);
    const met = new Set();
    for (let k = 0; k < 3000; k += 1) {
        const slips = Array.from({ length: 1 + below(4) }, (_, n) => {
            const quantity = 1 + below(9);
            return slip(`S${String(n)}`, `${String(quantity)}.5`, String(below(quantity + 1)));
        });
        const claims = slips.flatMap((s) => {
            if (below(3) === 0)
                return [];
            const credited = below(4);
            return [
                bill(s.slipLineId, s.quantity, [
                    ...(credited
                        ? [
                            [
                                String(Math.min(credited, Math.floor(Number(s.quantity)))),
                                '100',
                            ],
                        ]
                        : []),
                    ...(below(3) === 0 ? [[null, '50']] : []),
                ]),
            ];
        });
        const a = account({ slipLines: slips, claims });
        for (const key of ['overBilled', 'kept', 'toBill'])
            if (units(a, key) > 0n)
                met.add(key);
        strict_1.default.equal(units(a, 'out'), units(a, 'billed') -
            units(a, 'credited') -
            units(a, 'overBilled') +
            units(a, 'kept') +
            units(a, 'toBill'), `the figures do not add up: ${JSON.stringify({ slips, claims })}`);
    }
    strict_1.default.equal(met.size, 3, 'each kind of difference was met');
});
(0, node_test_1.default)('the credit button proposes exactly what is over-billed', () => {
    let state = 5;
    const below = (n) => {
        state = (Math.imul(state ^ (state >>> 15), 2_246_822_519) + 11) >>> 0;
        return ((state ^ (state >>> 13)) >>> 0) % n;
    };
    const units = (n) => (0, line_stock_js_1.decimalUnits)(String(n));
    let met = 0;
    for (let k = 0; k < 3000; k += 1) {
        const slips = Array.from({ length: 1 + below(3) }, (_, n) => {
            const taken = 1 + below(6);
            const billed = below(4) > 0;
            return {
                id: `S${String(n)}`,
                taken,
                back: below(taken + 1),
                billed,
                credited: billed && below(3) === 0 ? 1 + below(taken) : 0,
            };
        });
        const a = account({
            slipLines: slips.map((s) => slip(s.id, String(s.taken), String(s.back))),
            claims: slips
                .filter((s) => s.billed)
                .map((s) => bill(s.id, String(s.taken), s.credited ? [[String(s.credited), String(s.credited * 500)]] : [])),
        });
        const button = (0, return_credit_js_1.returnedCredits)({
            returned: units(slips.reduce((n, s) => n + s.back, 0)),
            out: units(slips.reduce((n, s) => n + s.taken - s.back, 0)),
        }, slips
            .filter((s) => s.billed)
            .map((s) => ({
            lineId: s.id,
            invoiceId: s.id,
            quantity: units(s.taken),
            cents: BigInt(s.taken * 500),
            out: units(s.taken - s.back),
            credits: s.credited
                ? [
                    {
                        quantity: units(s.credited),
                        cents: BigInt(s.credited * 500),
                        issued: '2026-01-01',
                    },
                ]
                : [],
        })));
        strict_1.default.ok(button.status === 'known');
        const due = button.due.reduce((n, one) => n + one.quantity, 0n);
        if (due > 0n)
            met += 1;
        strict_1.default.equal(due, (0, line_stock_js_1.decimalUnits)(a.overBilled.quantity), JSON.stringify(slips));
    }
    strict_1.default.ok(met > 500);
});
(0, node_test_1.default)('FINDING: 6 EA were taken, then the line was changed to 10 BOX', () => {
    const box = {
        ...line({ unit: 'BOX' }),
        item: 'Kit',
        lineUnit: 'BOX',
        limit: null,
    };
    const slipLines = [slip('A', '6')];
    // The page and Take say 4: a number of no unit. Not switched here.
    strict_1.default.equal((0, line_stock_js_1.lineStockFigures)([box], slipLines)[0].owed, '4');
    strict_1.default.equal(account({ lines: [box], slipLines }).toTake.quantity, null, 'EA were taken off BOX');
});
(0, node_test_1.default)('each credit is named once, beside the item its bill is of', () => {
    let state = 9;
    const below = (n) => {
        state = (Math.imul(state ^ (state >>> 15), 2_246_822_519) + 11) >>> 0;
        return ((state ^ (state >>> 13)) >>> 0) % n;
    };
    const words = (claims, offers = []) => {
        const numbers = new Map(claims.flatMap((c) => c.credits.map((one) => [one.credit, one.credit])));
        const of = (before) => claims.filter((c) => c.before === before);
        const told = (before) => (0, line_stock_position_read_js_1.lineCredits)(of(before), claims, true, numbers);
        const [now, then] = [told(false), told(true)];
        const sum = (all, each) => String(all.reduce((n, c) => n + each(c), 0));
        const over = (c) => Math.max(0, Number(c.quantity) - Number(c.out));
        return (0, line_position_js_1.linePositionWords)({
            takeOperationId: 'take',
            noun: 'goods',
            status: 'ready',
            waiting: null,
            strays: false,
            lines: [
                {
                    lineId: 'L',
                    lineNumber: 1,
                    item: 'Filter',
                    unit: 'EA',
                    ordered: '10',
                    taken: sum(of(false), (c) => Number(c.claimed)),
                    putBack: sum(of(false), (c) => Number(c.claimed) - Number(c.out)),
                    owed: '0',
                    next: '0',
                    limit: null,
                    billed: sum(of(false), (c) => Number(c.quantity)),
                    toBill: '0',
                    overBilled: sum(of(false), over),
                    ...(now && { credit: now }),
                    ...(then && {
                        apart: {
                            billed: sum(of(true), (c) => Number(c.quantity)),
                            overBilled: sum(of(true), over),
                            others: false,
                            byHand: { drafted: '0', issued: [] },
                            credit: then,
                        },
                    }),
                },
            ],
        }, offers).notes;
    };
    // Beside the credit button too: nothing is left on the bill of the pumps.
    const given = { quantity: null, amountMinor: '3500', at: '2026-01-01' };
    const pumps = {
        id: 'INV-1',
        before: true,
        claimed: '7',
        quantity: '7',
        amount_minor: '3500',
        credited: '0',
        credits: [{ credit: 'CN-1', ...given }],
        out: '5',
    };
    const button = {
        takeOperationId: 'take',
        operationId: 'credit',
        label: 'Credit returns',
        entityId: 'order',
        recordId: 'O-1',
        recordName: 'O-1',
        offered: true,
        notes: [],
    };
    strict_1.default.deepEqual(words([pumps], [button]).flatMap((n) => n.includes('CN-1') ? [n.slice(0, n.indexOf(':'))] : []), ['Line 1 · the item it named before']);
    let both = 0;
    for (let k = 0; k < 3000; k += 1) {
        const claims = Array.from({ length: 1 + below(3) }, (_, n) => {
            const claimed = 1 + below(8);
            const credits = Array.from({ length: below(3) }, (_, c) => ({
                credit: `CN-${String(n)}${String(c)}`,
                quantity: null,
                amountMinor: String(50 * (1 + below(6))),
                at: `2026-01-0${String(1 + below(9))}`,
            }));
            return {
                id: `bill ${String(n)}`,
                before: below(2) === 0,
                claimed: String(claimed),
                quantity: String(claimed),
                amount_minor: String(claimed * 500),
                credited: '0',
                credits,
                out: String(below(claimed + 1)),
            };
        });
        const notes = words(claims);
        if (new Set(claims.map((c) => c.before)).size === 2)
            both += 1;
        for (const claim of claims)
            for (const { credit } of claim.credits) {
                const at = notes.filter((n) => n.includes(`${credit} took back`));
                strict_1.default.equal(at.length, 1, `${credit}: ${notes.join('\n')}`);
                strict_1.default.equal(at[0].startsWith('Line 1 · the item it named before:'), claim.before, `a credit is named beside an item it does not bill: ${at[0]}`);
            }
    }
    strict_1.default.ok(both > 500);
});
(0, node_test_1.default)('followed to its end, every sentence of the page bills exactly what is out', () => {
    let state = 11;
    const below = (n) => {
        state = (Math.imul(state ^ (state >>> 15), 2_246_822_519) + 11) >>> 0;
        return ((state ^ (state >>> 13)) >>> 0) % n;
    };
    const total = (all) => all.reduce((n, one) => n + one, 0);
    const creditedOf = (c) => total(c.credits.map((x) => x.quantity ?? 0));
    const left = (c) => c.quantity - creditedOf(c);
    const page = (slips, claims) => {
        const stock = {
            lines: [line({ itemId: 'filter' })],
            slipLines: slips.map((s) => slip(s.id, String(s.taken), String(s.taken - s.out), {
                itemId: s.before ? 'pump' : 'filter',
                moved: String(s.out),
            })),
        };
        const rows = claims.map((c, n) => ({
            id: `line ${String(n)}`,
            item: c.bill,
            line: 'L',
            slip: c.slip.id,
            issued: c.issued,
            claimed: String(c.quantity),
            quantity: String(left(c)),
            credited: String(creditedOf(c)),
            amount_minor: String(c.quantity * 500),
            out: String(c.slip.out),
            credits: c.credits.map((x) => ({
                credit: x.credit,
                quantity: x.quantity === null ? null : String(x.quantity),
                amountMinor: String(x.cents),
                at: x.credit,
            })),
        }));
        const { figure } = (0, line_stock_position_read_js_1.billedFigures)({
            stock,
            claims: rows,
            whole: new Set(),
            offered: true,
            numbers: new Map(rows.flatMap((c) => c.credits.map((x) => [x.credit, x.credit]))),
            bills: new Map(rows.map((c) => [c.item, c.item])),
        }, ['L']).get('L');
        const now = slips.filter((s) => !s.before);
        return (0, line_position_js_1.linePositionWords)({
            takeOperationId: 'take',
            noun: 'goods',
            status: 'ready',
            waiting: null,
            strays: false,
            lines: [
                {
                    lineId: 'L',
                    lineNumber: 1,
                    item: 'Filter',
                    unit: 'EA',
                    ordered: '99',
                    taken: String(total(now.map((s) => s.taken))),
                    putBack: String(total(now.map((s) => s.taken - s.out))),
                    owed: '0',
                    next: '0',
                    limit: null,
                    ...figure,
                },
            ],
        }).notes;
    };
    const DRAFT = /takes all of it off the draft: bill the (\d+) still out by/u;
    const VOID = /If you void (INV-\d+) itself, bill the (\d+) of it still/u;
    const met = { draft: 0, void: 0, creditOnly: 0, afterVoidedCredit: 0 };
    for (let k = 0; k < 4000; k += 1) {
        let number = 0;
        const slips = Array.from({ length: 1 + below(3) }, (_, n) => {
            const taken = 1 + below(7);
            return {
                id: `S${String(n)}`,
                before: below(3) > 0,
                taken,
                out: below(taken + 1),
            };
        });
        let claims = slips.map((s) => {
            const issued = below(4) > 0;
            const back = s.taken - s.out;
            const credits = [];
            const some = issued && back > 0 && below(4) === 0 ? 1 + below(back) : 0;
            if (some)
                credits.push({
                    credit: `CN-${String((number += 1))}`,
                    quantity: some,
                    cents: some * 500,
                });
            if (issued && below(3) === 0)
                credits.push({
                    credit: `CN-${String((number += 1))}`,
                    quantity: null,
                    cents: 50 * (1 + below((s.taken - some) * 10 || 1)),
                });
            return {
                slip: s,
                bill: issued ? `INV-${String(1 + below(2))}` : 'draft',
                issued,
                quantity: s.taken,
                credits,
            };
        });
        /** Typed by hand for the item before: nothing stored ties it to a slip. */
        let typed = 0;
        let voidedCredit = false;
        const start = JSON.stringify(claims);
        const told = [];
        for (let turn = 0;; turn += 1) {
            strict_1.default.ok(turn < 12, `the advice never ends: ${start}\n${told.join('\n')}`);
            const notes = page(slips, claims);
            const said = notes.find((n) => n.includes('the item it named before: '));
            const due = claims.filter((c) => c.slip.before && left(c) > c.slip.out);
            if (!due.length)
                break;
            told.push(...notes);
            strict_1.default.ok(said, `nothing is said of a bill that is too high: ${start}`);
            const draft = DRAFT.exec(said);
            if (draft || due.some((c) => !c.issued)) {
                met.draft += draft ? 1 : 0;
                claims = claims.filter((c) => c.issued || !c.slip.before);
                typed += Number(draft?.[1] ?? 0);
                continue;
            }
            const voids = VOID.exec(said);
            const creditIsTheWay = said.includes('is corrected like this');
            if (creditIsTheWay) {
                met.creditOnly += 1;
                strict_1.default.doesNotMatch(said, /by hand/u, `the way out is a credit, and the page says to bill by hand: ${said}`);
            }
            if (voids && below(2) === 0) {
                met.void += 1;
                met.afterVoidedCredit += voidedCredit ? 1 : 0;
                claims = claims.filter((c) => c.bill !== voids[1]);
                typed += Number(voids[2]);
                continue;
            }
            // The credit notes it says to void, then all that came back by quantity.
            const first = [
                ...(/Void (.*?), and then credit all/u.exec(said)?.[1] ?? '').matchAll(/CN-\d+/gu),
            ].map(([one]) => one);
            const goods = said.includes('If it was for these goods') && below(2) === 0;
            const gone = new Set([
                ...first,
                ...(goods
                    ? [...said.matchAll(/(CN-\d+) took back/gu)].map(([, one]) => one)
                    : []),
            ]);
            voidedCredit ||= gone.size > 0;
            for (const c of claims)
                c.credits = c.credits.filter((x) => !gone.has(x.credit));
            if (gone.size && below(2) === 0)
                continue; // The page is read again.
            for (const c of claims) {
                const more = left(c) - c.slip.out;
                const cents = c.quantity * 500 - total(c.credits.map((x) => x.cents));
                if (c.slip.before && more > 0 && cents > 0)
                    c.credits.push({
                        credit: `CN-${String((number += 1))}`,
                        quantity: more,
                        cents: Math.min(more * 500, cents),
                    });
            }
        }
        const own = claims.filter((c) => c.slip.before);
        const out = total(slips.map((s) => (s.before ? s.out : 0)));
        strict_1.default.equal(total(own.map(left)) + typed, out, `followed to the end, ${String(out)} are out and another number is billed: ${start}\n${told.join('\n')}`);
    }
    for (const [way, times] of Object.entries(met))
        strict_1.default.ok(times > 50, `${way} was met ${String(times)} times`);
});
