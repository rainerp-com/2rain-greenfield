"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.drawnBooks = drawnBooks;
exports.busyBooks = busyBooks;
/**
 * CASH-BASIS-1: drawn books: customers and suppliers whose papers are paid in
 * parts, ahead, late, undone and paid again, voided and written off, with tax,
 * goods, spread lines and journals between them. The same in every run.
 */
const when_paid_world_js_1 = require("./when-paid-world.js");
const when_paid_model_js_1 = require("./when-paid-model.js");
function dice(seed) {
    let at = seed;
    const next = () => {
        at = (at * 48_271) % 2_147_483_647;
        return at / 2_147_483_647;
    };
    const below = (n) => Math.floor(next() * n);
    return {
        below,
        one: (of) => of[below(of.length)],
        chance: (of) => next() < of,
    };
}
const START = Date.UTC(2027, 0, 1);
const dayOf = (n) => new Date(START + n * 86_400_000).toISOString().slice(0, 10);
function drawnBooks(cases, 
/** `settled`: in the end all is paid, matched, turned back or sold. */
end = 'open') {
    const b = (0, when_paid_world_js_1.booksOf)();
    const said = new Map();
    for (let n = 1; n <= cases; n += 1) {
        const d = dice(n * 7919);
        (d.chance(0.65) ? settled : journal)(d, b, said, n);
    }
    if (end === 'settled')
        closeAll(b);
    return {
        rows: b,
        said,
        periods: [
            ['2027-01-01', '2027-12-31'],
            ['2027-01-01', '2027-01-31'],
            ['2027-02-01', '2027-02-28'],
            ['2027-03-10', '2027-04-20'],
            ['2027-05-17', '2027-05-17'],
        ],
    };
}
/** Papers of one customer or supplier, and what is done with them in turn. */
function settled(d, b, _, n) {
    let day = d.below(100);
    let minute = 0;
    /** The next moment something is written down: no two are the same. */
    const now = () => {
        day += d.one([0, 0, 0, 1, 3, 17]);
        minute += 1;
        const [hours, minutes] = [8 + Math.floor(minute / 60), minute % 60];
        return `${dayOf(day)}T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}.${String(n).padStart(3, '0')}Z`;
    };
    /** Mostly of that day; sometimes earlier, seldom ahead. */
    const dated = () => dayOf(day - d.one([0, 0, 0, 2, 9]) + (d.chance(0.05) ? 4 : 0));
    const selling = d.chance(0.5);
    const cents = () => d.one([1, 7, 100, 3333, 3334, 5000, 12345, 999_999, 40_000_00]);
    const owed = selling ? '1100' : '2000';
    const sign = selling ? 1 : -1;
    const papers = Array.from({ length: 1 + d.below(3) }, () => {
        const at = now();
        const own = Array.from({ length: 1 + d.below(4) }, () => ({
            account: d.one(selling
                ? ['4000', '4100', '4000', '2100', '2400', '6900']
                : [
                    '6000',
                    '6010',
                    '1300',
                    '1500',
                    when_paid_world_js_1.CLEARING,
                    '1200',
                    '5000',
                    '2200',
                    '1400',
                    '3000',
                ]),
            amount: sign * cents() * (d.chance(0.15) ? -1 : 1),
        }));
        // A discount never makes a paper that owes the other way round.
        const total = own.reduce((sum, { amount }) => sum + amount, 0) * sign;
        if (total <= 0)
            own.push({
                account: selling ? '4000' : '6000',
                amount: sign * (100 - total),
            });
        const freight = !selling && d.chance(0.2) ? cents() : 0;
        if (freight)
            own.unshift({ account: '6050', amount: -freight });
        const later = d.chance(0.2) ? 2 + d.below(3) : 0;
        const shares = Array.from({ length: later }, cents);
        const plan = shares.reduce((sum, one) => sum + one, 0);
        // The one line that waits: an account no other line of this paper is on.
        const waits = selling ? '2300' : '1400';
        const kept = plan ? own.filter(({ account }) => account !== waits) : own;
        if (plan)
            kept.push({ account: waits, amount: sign * plan });
        const whole = kept.reduce((sum, { amount }) => sum + amount, 0);
        const paper = b.paper(selling ? when_paid_world_js_1.INVOICE : when_paid_world_js_1.SUPPLIED, dated(), [...kept, { account: owed, amount: -whole }], { at });
        if (plan) {
            const to = selling ? '4100' : '6010';
            const ran = d.below(later + 1);
            b.plans.push({
                paper,
                entry: paper.entry,
                waits,
                role: selling ? 'revenue' : 'expense',
                account: d.chance(0.5) || ran === 0 ? to : null,
                lineId: crypto.randomUUID(),
                months: shares.map((amount, i) => ({
                    amount,
                    to,
                    ran: i < ran
                        ? b.entry(dayOf(day + 30 * (i + 1)), [
                            { account: waits, amount: -sign * amount },
                            { account: to, amount: sign * amount },
                        ], {
                            kind: 'recognition',
                            reason: 'recognition.run',
                            type: 'northstar.ledger:source.recognition_run',
                            record: crypto.randomUUID(),
                        })
                        : null,
                })),
            });
        }
        return {
            ...paper,
            left: Math.abs(whole),
            uses: 0,
            freight,
            spread: plan > 0,
        };
    });
    const uses = [];
    const wallet = [];
    for (let turn = 0; turn < 4 + d.below(8); turn += 1) {
        const paper = d.one(papers);
        const act = d.below(10);
        if (act < 3) {
            const amount = d.one([cents(), Math.max(1, paper.left)]);
            const at = now();
            const fee = amount > 1 && d.chance(0.1) ? 1 : 0;
            const off = selling && d.chance(0.2);
            const made = b.paper(off ? when_paid_world_js_1.CREDIT : selling ? when_paid_world_js_1.RECEIPT : when_paid_world_js_1.PAYOUT, dated(), off
                ? [
                    { account: d.one(['6900', '4000']), amount: -amount },
                    { account: owed, amount },
                ]
                : [
                    { account: owed, amount: sign * amount },
                    {
                        account: '1010',
                        amount: -sign * amount - (selling ? -fee : 0),
                    },
                    ...(fee && selling ? [{ account: '6100', amount: -fee }] : []),
                ].filter((line) => line.amount !== 0), { at });
            if (!off && fee && selling)
                _.set(made.entry, both([
                    {
                        day: made.entry.day,
                        what: 'cost',
                        account: '6100',
                        amount: -fee,
                    },
                ]));
            wallet.push({ ...made, left: amount, live: 0 });
        }
        const money = wallet.length ? d.one(wallet) : undefined;
        if (act < 8 && money && money.left > 0 && paper.left > 0) {
            const most = Math.min(money.left, paper.left);
            const amount = d.chance(0.5) ? most : 1 + d.below(most);
            const use = b.use(money, paper, amount, now());
            money.left -= amount;
            paper.left -= amount;
            money.live += 1;
            paper.uses += 1;
            uses.push({ use, paper, money });
        }
        else if (act === 8 && uses.length) {
            const [gone] = uses.splice(d.below(uses.length), 1);
            const { use, paper: of } = gone;
            const place = b.uses.indexOf(use);
            b.uses[place] = { ...use, undoneAt: now() };
            of.left += use.amount;
            of.uses -= 1;
            const from = wallet.find((one) => one.record === use.source.record);
            from.left += use.amount;
            from.live -= 1;
        }
    }
    // What a customer never pays is written off: the sales tax in it is no loss.
    // Now and then they pay after all: then it is taken back first. An invoice
    // with money for somebody else on it is not drawn: see the record.
    for (const paper of papers.filter(({ left, entry }) => selling &&
        left > 0 &&
        !entry.lines.some(({ account }) => account === '2400') &&
        d.chance(0.4))) {
        const at = now();
        const { left } = paper;
        const own = paper.entry.lines.filter(({ account }) => account !== owed);
        const whole = own.reduce((sum, { amount }) => sum + amount, 0);
        let upto = 0;
        let tax = 0;
        for (const { account, amount } of own) {
            const before = (0, when_paid_model_js_1.halfUp)(upto, whole - left, whole);
            upto += amount;
            if (account === '2100')
                tax += amount - ((0, when_paid_model_js_1.halfUp)(upto, whole - left, whole) - before);
        }
        const off = b.paper(when_paid_world_js_1.WRITTEN_OFF, [dayOf(day), paper.entry.day].sort().at(-1), [
            { account: '6900', amount: tax - left },
            { account: '2100', amount: -tax },
            { account: owed, amount: left },
        ].filter(({ amount }) => amount !== 0), { at });
        const use = b.use(off, paper, left, now());
        if (d.chance(0.4)) {
            const undone = now();
            b.uses[b.uses.indexOf(use)] = { ...use, undoneAt: undone };
            b.void(off, [dayOf(day), off.entry.day].sort().at(-1), now());
        }
        else {
            paper.left = 0;
            paper.uses += 1;
        }
    }
    // Freight that went into goods: all of the line, and now and then back again.
    for (const paper of papers.filter((one) => one.freight > 0 && d.chance(0.7))) {
        now();
        const amount = paper.freight;
        const [gone, kept] = [
            Math.floor(amount / 3),
            amount - Math.floor(amount / 3),
        ];
        const move = (way, reason) => b.entry([dayOf(day), paper.entry.day].sort().at(-1), [
            { account: '1200', amount: -way * kept },
            { account: '5000', amount: -way * gone },
            { account: '6050', amount: way * amount },
        ].filter((line) => line.amount !== 0), {
            kind: 'posting',
            reason,
            type: 'northstar.stock:costAddition',
            record: crypto.randomUUID(),
        });
        const took = move(1, 'stock.costAdded');
        if (gone)
            _.set(took, {
                paid: [],
                sold: [written({ day: took.day, account: '5000', amount: -gone })],
            });
        let undone = null;
        if (d.chance(0.4)) {
            day += 1 + d.below(20);
            undone = move(-1, 'stock.costUndone');
            if (gone)
                _.set(undone, {
                    paid: [],
                    sold: [written({ day: undone.day, account: '5000', amount: gone })],
                });
            if (undone.day === took.day)
                throw new Error('an undo of the same day');
        }
        b.added.push({ entry: paper.entry, line: 1, amount, took, undone });
    }
    // A paper on which nothing stands is voided, by its own mirror.
    for (const paper of [
        ...papers.filter((one) => one.uses === 0 &&
            !one.spread &&
            !b.added.some((a) => a.entry === one.entry)),
        ...wallet.filter((one) => one.live === 0),
    ])
        if (d.chance(0.4)) {
            const at = now();
            const mirror = b.void(paper, [dayOf(day), paper.entry.day].sort().at(-1), at);
            const fee = _.get(paper.entry);
            if (fee)
                _.set(mirror, both(fee.paid.map((row) => ({
                    ...row,
                    day: mirror.day,
                    amount: -row.amount,
                }))));
        }
}
const written = (row) => ({
    ...row,
    what: 'goods',
    written: true,
});
const both = (rows) => ({ paid: rows, sold: rows });
/** An entry that is no paper, with what it comes to, said here by hand. */
function journal(d, b, said) {
    const day = dayOf(d.below(200));
    const x = 1 + d.below(500_000);
    const y = 1 + d.below(x);
    const l = (...all) => all.map(([account, amount]) => ({ account, amount }));
    const r = (what, account, amount) => ({
        day,
        what,
        account,
        amount,
    });
    /** The same without money. */
    const w = (what, account, amount) => ({
        ...r(what, account, amount),
        written: true,
    });
    const engine = (...reasons) => ({
        kind: 'posting',
        reason: d.one(reasons),
        type: 'invented.books:entity.slip',
        record: crypto.randomUUID(),
    });
    const GOES = ['stock.shipment', 'stock.release', 'stock.difference'];
    const [lines, paid, sold, more] = d.one([
        [
            l(['6100', -x], ['1010', x]),
            [r('cost', '6100', -x)],
            null,
            engine('bank.fee', 'postingRule.post'),
        ],
        [
            l(['1010', -x], ['4000', x]),
            [r('income', '4000', x)],
            null,
            engine('bank.interest', 'bank.postReversal', 'postingRule.reverse'),
        ],
        [l(['1010', -x], ['1020', x]), [], null, engine('bank.deposit')],
        // Between two accounts of our own, by a person.
        [l(['1020', -x], ['1010', x]), [], null],
        [l(['1010', -x], ['2500', x]), [r('apart', '2500', x)], null],
        [l(['1500', -x], ['1010', x]), [r('apart', '1500', -x)], null],
        [
            l(['6000', -x], ['1550', x]),
            [w('hand', '6000', -x)],
            null,
            engine('fixedAsset.depreciation'),
        ],
        [
            l(['1550', -x], ['6000', x]),
            [w('hand', '6000', x)],
            null,
            engine('fixedAsset.depreciationReversal'),
        ],
        // Sold for x, with y more than it still stood for in the books.
        [
            l(['1010', -x], ['1550', -7], ['1500', x - y + 7], ['4100', y]),
            [r('apart', '1500', x), w('hand', '4100', y)],
            null,
            engine('fixedAsset.disposal'),
        ],
        [l(['6000', -x], ['2200', x]), [w('by_hand', '6000', -x)], null],
        [l(['2200', -x], ['1010', x]), [r('earlier', '2200', -x)], null],
        [l(['1400', -x], ['1010', x]), [r('ahead', '1400', -x)], null],
        [l(['6010', -x], ['1400', x]), [w('by_hand', '6010', -x)], null],
        [l(['2300', -x], ['4000', x]), [w('by_hand', '4000', x)], null],
        [l(['6000', -x - y], ['1010', x], ['2500', y]), [r('mixed', '', -x)], null],
        // Against another debt, and that debt paid: a cost once, when written.
        [
            l(['6000', -x], ['2400', x]),
            [w('hand', '6000', -x)],
            null,
            engine('intercompany.post', 'postingRule.post'),
        ],
        [
            l(['2400', -x], ['6010', x]),
            [w('hand', '6010', x)],
            null,
            engine('intercompany.reversal'),
        ],
        [l(['2400', -x], ['1010', x]), [r('apart', '2400', -x)], null],
        // One entry with costs owed and something else, line by line.
        [
            l(['6000', -x - y], ['2200', x], ['2400', y]),
            [w('hand', '6000', -x - y), w('earlier', '2200', x)],
            null,
        ],
        [
            l(['6010', -x], ['1300', -y], ['2200', x + y]),
            [w('hand', '6010', -x), w('earlier', '2200', x + y)],
            null,
        ],
        [l(['1500', -x], ['2200', x]), [w('earlier', '2200', x)], null],
        [
            l(['1010', -x], ['6100', -y], ['4000', x + y]),
            [r('cost', '6100', -y), r('income', '4000', x + y)],
            null,
        ],
        [
            l(['1010', -x - y], ['4000', x], ['2100', y]),
            [r('income', '4000', x), r('tax', '2100', y)],
            null,
        ],
        [
            l(['1200', -x], [when_paid_world_js_1.CLEARING, x]),
            [],
            null,
            engine('stock.receipt', 'stock.supplierTakeBack'),
        ],
        [
            l([when_paid_world_js_1.CLEARING, -x], ['1200', x]),
            [],
            null,
            engine('stock.receiptMirror', 'stock.supplierReturn'),
        ],
        [
            l(['5000', -x], ['1200', x]),
            [],
            [w('goods', '5000', -x)],
            engine(...GOES),
        ],
        [
            l(['1200', -x], ['5000', x]),
            [],
            [w('goods', '5000', x)],
            engine(...GOES.map((one) => `${one}Mirror`), 'stock.shipmentPartReturn'),
        ],
        [l(['5000', -x], ['1200', x]), [], [w('goods', '5000', -x)]],
        [
            l(['1200', -x - y], ['5000', x], ['6000', y]),
            [],
            [w('goods', '5000', x), w('moved', '6000', y)],
            engine('stock.finished'),
        ],
        [
            l(['5000', -x], ['6000', -y], ['1200', x + y]),
            [],
            [w('goods', '5000', -x), w('moved', '6000', -y)],
            engine('stock.finishUndone'),
        ],
        // MADE-COST-1: hours that wait as an asset, and go into goods with parts.
        [
            l([when_paid_world_js_1.BEING_BUILT, -x], ['6000', x]),
            [],
            [w('moved', '6000', x)],
            engine('stock.costWaits'),
        ],
        [
            l([when_paid_world_js_1.BEING_BUILT, -x - y], ['6000', x], ['5000', y]),
            [],
            [w('moved', '6000', x), w('goods', '5000', y)],
            engine('stock.costWaits'),
        ],
        [
            l(['6000', -x], [when_paid_world_js_1.BEING_BUILT, x]),
            [],
            [w('moved', '6000', -x)],
            engine('stock.costWaitsBack'),
        ],
        [
            l(['1200', -x - y - 7], [when_paid_world_js_1.BEING_BUILT, x], ['5000', y], ['6000', 7]),
            [],
            [w('goods', '5000', y), w('moved', '6000', 7)],
            engine('stock.finished'),
        ],
        [
            l([when_paid_world_js_1.BEING_BUILT, -x], ['6000', -y], ['1200', x + y]),
            [],
            [w('moved', '6000', -y)],
            engine('stock.finishUndone'),
        ],
        // A piece of stock that becomes own equipment, and comes back.
        [
            l(['1500', -x], ['1200', x]),
            [w('goods', '1200', x)],
            [],
            engine('stock.ownUse'),
        ],
        [
            l(['1200', -x], ['1500', x]),
            [w('goods', '1200', -x)],
            [],
            engine('stock.ownUseMirror'),
        ],
        [
            l(['1200', -x], ['1550', -y], ['1500', x + y]),
            [w('goods', '1200', -x)],
            [],
            engine('stock.fromOwnUse'),
        ],
        [
            l(['1200', -x], ['1010', x]),
            [r('goods', '1200', -x)],
            [r('stock', '1200', -x)],
        ],
        // Goods from another company of ours, and goods and their cost by hand.
        [
            l(['1200', -x], ['2400', x]),
            [w('goods', '1200', -x)],
            [],
            engine('stock.companyMove'),
        ],
        [
            l(['2400', -x], ['1200', x]),
            [w('goods', '1200', x)],
            [],
            engine('stock.companyMoveMirror'),
        ],
        [l(['5000', -x], ['2400', x]), [w('goods', '5000', -x)], null],
        [l(['5000', -x], ['2200', x]), [], [w('by_hand', '5000', -x)]],
        [l(['1200', -x], ['2200', x]), [], [w('earlier', '2200', x)]],
        [
            l(['6000', -x], ['4000', x]),
            [w('hand', '6000', -x), w('hand', '4000', x)],
            null,
        ],
    ]);
    const first = b.entry(day, lines, more);
    said.set(first, { paid, sold: sold ?? paid });
    // A journal somebody turned back: all of it once more, on its own day.
    if (more === undefined && d.chance(0.3)) {
        const back = dayOf(d.below(100) + Math.round((Date.parse(day) - START) / 86_400_000));
        const turned = (rows) => rows.map((row) => ({ ...row, day: back, amount: -row.amount }));
        said.set(b.entry(back, lines.map((line) => ({ ...line, amount: -line.amount })), { kind: 'reversal', reverses: first.entryId }), { paid: turned(paid), sold: turned(sold ?? paid) });
    }
}
/** Everything comes to its end: papers paid or used, months run, goods billed,
 * received and sold, and what is owed or paid ahead by hand paid or turned back. */
function closeAll(b) {
    const day = '2029-06-01';
    let second = 0;
    const now = () => {
        second += 1;
        return `${day}T${new Date(second * 1000).toISOString().slice(11, 19)}Z`;
    };
    const live = new Map();
    for (const { source, target, amount, undoneAt } of b.uses)
        if (undoneAt === null)
            for (const { record } of [source, target])
                live.set(record, (live.get(record) ?? 0) + amount);
    const voided = new Set(b.entries
        .filter(({ reason }) => reason === 'openItem.void')
        .map(({ record }) => record));
    for (const entry of b.entries.filter((one) => one.reason === 'openItem.issue' &&
        [when_paid_world_js_1.INVOICE, when_paid_world_js_1.SUPPLIED, when_paid_world_js_1.CREDIT].includes(one.type) &&
        !voided.has(one.record))) {
        const owed = entry.lines.find(({ account }) => ['1100', '2000'].includes(account));
        const left = Math.abs(owed.amount) - (live.get(entry.record) ?? 0);
        if (left === 0)
            continue;
        const paper = { type: entry.type, record: entry.record, entry };
        const way = -Math.sign(owed.amount) * left;
        const other = b.paper({ [when_paid_world_js_1.INVOICE]: when_paid_world_js_1.RECEIPT, [when_paid_world_js_1.SUPPLIED]: when_paid_world_js_1.PAYOUT, [when_paid_world_js_1.CREDIT]: when_paid_world_js_1.INVOICE }[entry.type], day, [
            { account: owed.account, amount: way },
            { account: entry.type === when_paid_world_js_1.CREDIT ? '4000' : '1010', amount: -way },
        ], { at: now() });
        if (entry.type === when_paid_world_js_1.CREDIT)
            b.use(paper, other, left, now());
        else
            b.use(other, paper, left, now());
    }
    b.plans.forEach((plan, at) => {
        const way = plan.role === 'revenue' ? 1 : -1;
        b.plans[at] = {
            ...plan,
            months: plan.months.map((month) => ({
                ...month,
                ran: month.ran ??
                    b.entry(day, [
                        { account: plan.waits, amount: -way * month.amount },
                        { account: month.to, amount: way * month.amount },
                    ], {
                        kind: 'recognition',
                        reason: 'recognition.end',
                        type: 'northstar.ledger:source.recognition_run',
                        record: crypto.randomUUID(),
                    }),
            })),
        };
    });
    const close = (account, to, reason) => {
        const left = b.entries
            .flatMap((one) => one.lines)
            .filter((line) => line.account === account)
            .reduce((sum, { amount }) => sum + amount, 0);
        if (left)
            b.entry(day, [
                { account, amount: -left },
                { account: to, amount: left },
            ], reason === null ? {} : { kind: 'posting', reason });
    };
    close(when_paid_world_js_1.CLEARING, '1200', 'stock.receipt');
    close(when_paid_world_js_1.BEING_BUILT, '1200', 'stock.finished');
    close('1200', '5000', 'stock.shipment');
    close('2200', '1010', null);
    close('1400', '6010', null);
    close('2300', '4100', null);
    close('2400', '1010', null);
}
/** Years of a busy company: each year 10,000 payments on 12,000 lines of bills
 * and invoices, most of them paid in parts and over the end of a month. */
function busyBooks(years, first = 2024, payments = 10_000) {
    const b = (0, when_paid_world_js_1.booksOf)();
    const papers = (payments * 2) / 5;
    for (let year = 0; year < years; year += 1)
        for (let n = 0; n < papers; n += 1) {
            const selling = n % 2 === 0;
            const sign = selling ? 1 : -1;
            const owed = selling ? '1100' : '2000';
            const day = (add) => new Date(Date.UTC(first + year, 0, 1 + Math.floor((n * 330) / papers) + add))
                .toISOString()
                .slice(0, 10);
            const own = [10_000 + n, 3_333, 667].map((amount, i) => ({
                account: (selling
                    ? ['4000', '4100', '2100']
                    : ['6000', when_paid_world_js_1.CLEARING, '1300'])[i],
                amount: sign * amount,
            }));
            const whole = own.reduce((sum, { amount }) => sum + amount, 0);
            const paper = b.paper(selling ? when_paid_world_js_1.INVOICE : when_paid_world_js_1.SUPPLIED, day(0), [
                ...own,
                { account: owed, amount: -whole },
            ]);
            const parts = n % 2 === Math.floor(n / 2) % 2 ? 3 : 2;
            let left = Math.abs(whole);
            for (let part = 1; part <= parts; part += 1) {
                const amount = part === parts ? left : Math.floor(Math.abs(whole) / parts);
                left -= amount;
                const on = day(part * 11);
                const money = b.paper(selling ? when_paid_world_js_1.RECEIPT : when_paid_world_js_1.PAYOUT, on, [
                    { account: owed, amount: sign * amount },
                    { account: '1010', amount: -sign * amount },
                ]);
                b.use(money, paper, amount, `${on}T12:0${String(part)}:00Z`);
            }
        }
    return b;
}
