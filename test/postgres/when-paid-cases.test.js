"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.figures = figures;
exports.drawn = drawn;
// postgres-suite: postgres-847 (estimate 115 s)
/**
 * CASH-BASIS-1: income and costs when paid, held against figures worked out by
 * hand and against a plain model. Three hundred drawn cases of papers, parts paid,
 * payments undone, papers voided, tax, goods, spread lines, journals: every period
 * adds up, the rows of money are the movement of the money accounts, and the proof
 * from the profit in the books to the profit when paid ends at nothing left.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const declared_report_js_1 = require("../../packages/runtime/src/declared-report.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const when_paid_drawn_js_1 = require("../helpers/when-paid-drawn.js");
const when_paid_model_js_1 = require("../helpers/when-paid-model.js");
const when_paid_world_js_1 = require("../helpers/when-paid-world.js");
const write_off_designs_js_1 = require("../helpers/write-off-designs.js");
const lines = (...all) => all.map(([account, amount]) => ({
    account,
    amount: Math.round(amount * 100),
}));
/** Amounts as a person writes them. */
const told = (all) => Object.fromEntries(Object.entries(all).map(([key, cents]) => [key, cents / 100]));
function on(company) {
    const b = (0, when_paid_world_js_1.booksOf)();
    const paid = async (since, through, goods = 'paid') => told((0, when_paid_world_js_1.sums)(await (0, when_paid_world_js_1.whenPaid)(company, goods, since, through), ({ what, account }) => `${what} ${account ?? '-'}`));
    const proof = async (since, through, goods = 'paid') => told((0, when_paid_world_js_1.sums)(await (0, when_paid_world_js_1.steps)(company, goods, since, through), ({ reason }) => reason));
    return {
        ...b,
        write: () => (0, when_paid_world_js_1.writeBooks)(company, b),
        paid,
        proof,
        /** A month: its rows, and its proof, which has to end at the same profit. */
        async month(month, goods = 'paid') {
            const [year, at] = month.split('-').map(Number);
            const last = new Date(Date.UTC(year, at, 0)).toISOString().slice(0, 10);
            const rows = await paid(`${month}-01`, last, goods);
            const why = await proof(`${month}-01`, last, goods);
            const cents = (all, keep) => Object.entries(all).reduce((sum, [key, amount]) => sum + (keep(key) ? Math.round(amount * 100) : 0), 0);
            strict_1.default.equal(why.not_explained ?? why.tie_money ?? why.tie_owed, undefined, `${month}: ${JSON.stringify(why)}`);
            strict_1.default.equal(cents(why, () => true), cents(rows, (key) => when_paid_model_js_1.PROFIT.includes(key.split(' ')[0])), `${month}: the proof ends elsewhere: ${JSON.stringify({ rows, why })}`);
            return { rows, why };
        },
    };
}
(0, node_test_1.default)('income and costs when paid', { timeout: 900_000 }, async (t) => {
    const chain = [(0, write_off_designs_js_1.mooringInvoice)()];
    chain.push((0, write_off_designs_js_1.mooringPayment)(chain));
    chain.push((0, write_off_designs_js_1.takenBack)(chain));
    chain.push((0, write_off_designs_js_1.neverPaid)(chain));
    await (0, monthly_books_world_js_1.withMonthlyBooks)('when-paid-cases', [...chain, (0, monthly_books_world_js_1.supplierTypes)()], async (w) => {
        const principalId = await w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => Promise.resolve((0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view).principalId));
        const first = {
            pool: w.pool,
            tenantId: w.tenantId,
            environmentId: w.environmentId,
            releaseId: w.releaseId,
            principalId,
            company: agent_world_js_1.COMPANY,
            accounts: new Map(),
            table: w.table,
        };
        await figures(t, first);
        await drawn(t, first);
    });
});
async function figures(t, first) {
    const fresh = async () => on(await (0, when_paid_world_js_1.anotherCompany)(first));
    const receipt = (b, day, amount, at = (0, when_paid_world_js_1.noon)(day)) => b.paper(when_paid_world_js_1.RECEIPT, day, lines(['1010', -amount], ['1100', amount]), { at });
    const payout = (b, day, amount, at = (0, when_paid_world_js_1.noon)(day)) => b.paper(when_paid_world_js_1.PAYOUT, day, lines(['2000', -amount], ['1010', amount]), { at });
    const invoice = (b, day, amount) => b.paper(when_paid_world_js_1.INVOICE, day, lines(['1100', -amount], ['4000', amount]));
    const bill = (b, day, amount, account = '6000') => b.paper(when_paid_world_js_1.SUPPLIED, day, lines([account, -amount], ['2000', amount]));
    await t.test('goods bought in December and paid in January, a sale paid half and half', async () => {
        const b = await fresh();
        b.entry('2026-12-03', lines(['1200', -40000], [when_paid_world_js_1.CLEARING, 40000]), {
            kind: 'posting',
            reason: 'stock.receipt',
        });
        const goods = bill(b, '2026-12-05', 40000, when_paid_world_js_1.CLEARING);
        const sale = invoice(b, '2026-12-10', 60000);
        b.entry('2026-12-10', lines(['5000', -25000], ['1200', 25000]), {
            kind: 'posting',
            reason: 'stock.shipment',
        });
        b.use(receipt(b, '2026-12-20', 30000), sale, 3000000, (0, when_paid_world_js_1.noon)('2026-12-20'));
        b.use(receipt(b, '2027-01-08', 30000), sale, 3000000, (0, when_paid_world_js_1.noon)('2027-01-08'));
        b.use(payout(b, '2027-01-15', 40000), goods, 4000000, (0, when_paid_world_js_1.noon)('2027-01-15'));
        await b.write();
        strict_1.default.deepEqual(await b.paid('2026-12-01', '2026-12-31'), { 'income 4000': 30000 }, 'goods counted when sold and again when paid for');
        const december = await b.month('2026-12');
        strict_1.default.deepEqual(december.rows, { 'income 4000': 30000 });
        strict_1.default.deepEqual(december.why, {
            books: 35000,
            goods_billed: -40000,
            goods_sold: 25000,
            not_yet: 10000,
        });
        strict_1.default.deepEqual((await b.month('2027-01')).rows, {
            'goods 2250': -40000,
            'income 4000': 30000,
        });
        // When sold or used: the cost as in the books, and the purchase is no cost.
        strict_1.default.deepEqual((await b.month('2026-12', 'sold')).rows, {
            'goods 5000': -25000,
            'income 4000': 30000,
        });
        strict_1.default.deepEqual((await b.month('2027-01', 'sold')).rows, {
            'income 4000': 30000,
            'stock 2250': -40000,
        });
    });
    await t.test('a bill with tax, half paid, then the rest', async () => {
        const b = await fresh();
        const one = b.paper(when_paid_world_js_1.SUPPLIED, '2027-02-01', lines(['6000', -1000], ['1300', -50], ['2000', 1050]));
        b.use(payout(b, '2027-02-10', 525), one, 52500, (0, when_paid_world_js_1.noon)('2027-02-10'));
        b.use(payout(b, '2027-03-10', 525), one, 52500, (0, when_paid_world_js_1.noon)('2027-03-10'));
        await b.write();
        strict_1.default.deepEqual((await b.month('2027-02')).rows, {
            'cost 6000': -500,
            'tax 1300': -25,
        });
        strict_1.default.deepEqual(await b.paid('2027-02-01', '2027-03-31'), {
            'cost 6000': -1000,
            'tax 1300': -50,
        });
    });
    await t.test('three lines paid in three parts, one undone and paid again: to the cent', async () => {
        const b = await fresh();
        const sale = b.paper(when_paid_world_js_1.INVOICE, '2027-02-01', lines(['1100', -100], ['4000', 33.33], ['4100', 33.33], ['6900', 33.34]));
        b.use(receipt(b, '2027-02-02', 33.33), sale, 3333, (0, when_paid_world_js_1.noon)('2027-02-02'));
        b.use(receipt(b, '2027-02-03', 33.33), sale, 3333, (0, when_paid_world_js_1.noon)('2027-02-03'), (0, when_paid_world_js_1.noon)('2027-02-04'));
        b.use(receipt(b, '2027-02-05', 33.34), sale, 3334, (0, when_paid_world_js_1.noon)('2027-02-05'));
        b.use(receipt(b, '2027-02-06', 33.33), sale, 3333, (0, when_paid_world_js_1.noon)('2027-02-06'));
        await b.write();
        const at = async (day) => {
            const { 'income 4000': a = 0, 'income 4100': c = 0, 'cost 6900': d = 0, 'unmatched 1100': waits = 0, } = await b.paid('2027-02-01', day);
            return [a, c, d, waits];
        };
        strict_1.default.deepEqual(await at('2027-02-02'), [11.11, 11.11, 11.11, 0], 'a part that was paid is not split to the cent');
        strict_1.default.deepEqual(await at('2027-02-03'), [22.22, 22.22, 22.22, 0], 'a part that was undone does not stand where it was undone');
        strict_1.default.deepEqual(await at('2027-02-04'), [11.11, 11.11, 11.11, 33.33], 'a part that was undone does not stand where it was undone');
        strict_1.default.deepEqual(await at('2027-02-05'), [22.22, 22.22, 22.23, 33.33], 'a part that was undone does not stand where it was undone');
        strict_1.default.deepEqual(await at('2027-02-06'), [33.33, 33.33, 33.34, 33.33], 'a part that was undone does not stand where it was undone');
        await b.month('2027-02');
    });
    await t.test('one payment for three bills', async () => {
        const b = await fresh();
        const money = payout(b, '2027-02-10', 600);
        for (const [account, amount] of [
            ['6000', 100],
            ['6010', 200],
            ['6100', 300],
        ])
            b.use(money, bill(b, '2027-02-01', amount, account), amount * 100, (0, when_paid_world_js_1.noon)('2027-02-10'));
        await b.write();
        strict_1.default.deepEqual((await b.month('2027-02')).rows, {
            'cost 6000': -100,
            'cost 6010': -200,
            'cost 6100': -300,
        });
    });
    await t.test('a credit of 20.00 and 80.00 paid; 40.00 paid and 60.00 written off', async () => {
        const b = await fresh();
        const credit = (type, day, amount, account) => b.paper(type, day, lines([account, -amount], ['1100', amount]));
        const sale = invoice(b, '2027-02-01', 100);
        const less = credit(when_paid_world_js_1.CREDIT, '2027-02-05', 20, '4000');
        b.use(less, sale, 2000, (0, when_paid_world_js_1.noon)('2027-02-05'));
        b.use(receipt(b, '2027-02-10', 80), sale, 8000, (0, when_paid_world_js_1.noon)('2027-02-10'));
        const never = invoice(b, '2027-03-01', 100);
        b.use(receipt(b, '2027-03-10', 40), never, 4000, (0, when_paid_world_js_1.noon)('2027-03-10'));
        const lost = credit(when_paid_world_js_1.WRITTEN_OFF, '2027-04-20', 60, '6900');
        b.use(lost, never, 6000, (0, when_paid_world_js_1.noon)('2027-04-20'));
        await b.write();
        strict_1.default.deepEqual((await b.month('2027-02')).rows, { 'income 4000': 80 });
        strict_1.default.deepEqual((await b.month('2027-03')).rows, { 'income 4000': 40 });
        // The 60.00 were never counted: now they are no income and no cost.
        const april = await b.month('2027-04');
        strict_1.default.deepEqual(april.rows, {}, 'what was never paid counts');
        strict_1.default.deepEqual(april.why, { books: -60, not_yet: 60 });
        // In the end both profits are 80.00 and 40.00.
        const all = await b.proof('2027-01-01', '2027-12-31');
        strict_1.default.deepEqual(all, { books: 120 });
    });
    await t.test('written off with its share of the sales tax, taken back, and paid after all', async () => {
        const b = await fresh();
        const sale = b.paper(when_paid_world_js_1.INVOICE, '2027-02-01', lines(['1100', -105], ['4000', 100], ['2100', 5]));
        b.use(receipt(b, '2027-02-10', 42), sale, 4200, (0, when_paid_world_js_1.noon)('2027-02-10'));
        const lost = b.paper(when_paid_world_js_1.WRITTEN_OFF, '2027-03-20', lines(['6900', -60], ['2100', -3], ['1100', 63]));
        b.use(lost, sale, 6300, (0, when_paid_world_js_1.noon)('2027-03-20'), (0, when_paid_world_js_1.noon)('2027-05-04'));
        b.void(lost, '2027-05-04');
        b.use(receipt(b, '2027-06-08', 63), sale, 6300, (0, when_paid_world_js_1.noon)('2027-06-08'));
        await b.write();
        const february = { 'income 4000': 40, 'tax 2100': 2 };
        strict_1.default.deepEqual((await b.month('2027-02')).rows, february);
        const march = await b.month('2027-03');
        strict_1.default.deepEqual(march.rows, {}, 'what was never paid counts');
        strict_1.default.deepEqual(march.why, { books: -60, not_yet: 60 });
        // Until here: 40.00 in the books, and 40.00 when paid.
        strict_1.default.deepEqual(await b.proof('2027-02-01', '2027-03-31'), {
            books: 40,
        });
        const may = await b.month('2027-05');
        strict_1.default.deepEqual(may.rows, {}, 'what was never paid counts');
        strict_1.default.deepEqual(may.why, { books: 60, earlier: -60 });
        strict_1.default.deepEqual((await b.month('2027-06')).rows, {
            'income 4000': 60,
            'tax 2100': 3,
        });
        strict_1.default.deepEqual(await b.proof('2027-02-01', '2027-06-30'), {
            books: 100,
        });
    });
    await t.test('a journal turned back counts as it did, on its own day; money between own accounts never', async () => {
        const b = await fresh();
        const turned = (day, back, ...all) => {
            const { entryId } = b.entry(day, lines(...all));
            b.entry(back, lines(...all.map(([a, x]) => [a, -x])), {
                kind: 'reversal',
                reverses: entryId,
            });
        };
        // A fee from the bank; wages against another debt; costs owed.
        turned('2027-02-03', '2027-03-05', ['6100', -12], ['1010', 12]);
        turned('2027-02-28', '2027-03-06', ['6000', -500], ['2400', 500]);
        turned('2027-02-28', '2027-03-07', ['6010', -80], ['2200', 80]);
        // 900.00 from one account to the other, and 100.00 of it back again.
        b.entry('2027-02-11', lines(['1020', -900], ['1010', 900]));
        turned('2027-02-12', '2027-03-08', ['1010', -100], ['1020', 100]);
        await b.write();
        strict_1.default.deepEqual((await b.month('2027-02')).rows, { 'by_hand 6010': -80, 'cost 6100': -12, 'hand 6000': -500 }, 'a journal counts as something else');
        strict_1.default.deepEqual((await b.month('2027-03')).rows, {
            'by_hand 6010': 80,
            'cost 6100': 12,
            'hand 6000': 500,
        });
        strict_1.default.deepEqual(await b.paid('2027-02-01', '2027-03-31'), {});
        strict_1.default.deepEqual(await b.proof('2027-02-01', '2027-03-31'), {});
    });
    await t.test('money that is matched later waits under its own name, and a finished month never changes', async () => {
        const b = await fresh();
        const sale = invoice(b, '2026-12-01', 100);
        const money = receipt(b, '2026-12-28', 100);
        await b.write();
        const before = await b.month('2026-12');
        strict_1.default.deepEqual(before.rows, { 'unmatched 1100': 100 });
        b.entries.length = 0;
        b.use(money, sale, 10000, (0, when_paid_world_js_1.noon)('2027-01-06'), (0, when_paid_world_js_1.noon)('2027-02-03'));
        // Only the settlement is new; "applied" is what stands on the papers today.
        await b.write();
        strict_1.default.deepEqual(await b.month('2026-12'), before, 'a finished month changed');
        strict_1.default.deepEqual(await b.paid('2027-01-01', '2027-01-31'), { 'income 4000': 100, 'unmatched 1100': -100 }, 'an undone payment turned the day it was made');
        await b.month('2027-01');
        strict_1.default.deepEqual((await b.month('2027-02')).rows, { 'income 4000': -100, 'unmatched 1100': 100 }, 'an undone payment turned another day');
    });
    await t.test('the day: entered and matched in one go, and money dated ahead', async () => {
        const b = await fresh();
        b.use(receipt(b, '2027-01-30', 100, (0, when_paid_world_js_1.noon)('2027-02-02')), invoice(b, '2027-01-02', 100), 10000, '2027-02-02T13:00:00Z');
        b.use(receipt(b, '2027-03-02', 50, (0, when_paid_world_js_1.noon)('2027-02-27')), invoice(b, '2027-01-02', 50), 5000, (0, when_paid_world_js_1.noon)('2027-02-28'));
        await b.write();
        strict_1.default.deepEqual((await b.month('2027-01')).rows, { 'income 4000': 100 });
        strict_1.default.deepEqual((await b.month('2027-02')).rows, {}, 'money counted before it moved');
        strict_1.default.deepEqual((await b.month('2027-03')).rows, { 'income 4000': 50 });
    });
    await t.test('a machine, a loan, a fee, an own transfer, depreciation, the owner', async () => {
        const b = await fresh();
        b.use(payout(b, '2027-02-10', 12000), bill(b, '2027-02-01', 12000, '1500'), 1200000, (0, when_paid_world_js_1.noon)('2027-02-10'));
        b.entry('2027-02-02', lines(['1010', -5000], ['2500', 5000]));
        b.entry('2027-02-03', lines(['6100', -12.5], ['1010', 12.5]), {
            kind: 'posting',
            reason: 'bank.fee',
        });
        b.entry('2027-02-04', lines(['1020', -700], ['1010', 700]));
        b.entry('2027-02-05', lines(['1010', -90], ['1050', 90]), {
            kind: 'posting',
            reason: 'bank.deposit',
        });
        b.entry('2027-02-28', lines(['6010', -200], ['1550', 200]), {
            kind: 'posting',
            reason: 'fixedAsset.depreciation',
        });
        b.entry('2027-02-20', lines(['3000', -300], ['1010', 300]));
        // Sold for 500.00: it cost 12,000.00 and 11,000.00 was written off.
        b.entry('2027-02-25', lines(['1500', 12000], ['1550', -11000], ['1010', -500], ['6900', -500]), { kind: 'posting', reason: 'fixedAsset.disposal' });
        // A rent of 100.00 paid with 80.00 and a loan of 20.00: nobody can say.
        b.entry('2027-02-26', lines(['6000', -100], ['1010', 80], ['2500', 20]));
        // A sale of 100.00 less a fee of 3.00: all of it is profit.
        b.entry('2027-02-27', lines(['1010', -97], ['6100', -3], ['4000', 100]));
        await b.write();
        const { rows, why } = await b.month('2027-02');
        strict_1.default.deepEqual(rows, {
            'apart 1500': -11500,
            'apart 2500': 5000,
            'apart 3000': -300,
            'cost 6100': -15.5,
            'hand 6010': -200,
            'hand 6900': -500,
            'income 4000': 100,
            'mixed -': -80,
        });
        strict_1.default.deepEqual(why, { books: -715.5, mixed: 100 });
    });
    await t.test('a prepaid year: counted when paid, and its months are left out', async () => {
        const b = await fresh();
        const year = b.paper(when_paid_world_js_1.SUPPLIED, '2027-01-10', lines(['1400', -1200], ['2000', 1200]));
        b.use(payout(b, '2027-01-20', 1200), year, 120000, (0, when_paid_world_js_1.noon)('2027-01-20'));
        const january = b.entry('2027-01-31', lines(['6000', -58.33], ['6010', -41.67], ['1400', 100]), {
            kind: 'recognition',
            reason: 'recognition.run',
            type: 'northstar.ledger:source.recognition_run',
        });
        // Insurance 700.00 and software 500.00 wait on ONE line of the entry.
        const plan = (account, total, share, said) => ({
            paper: year,
            entry: year.entry,
            waits: '1400',
            role: 'expense',
            account: said ? account : null,
            lineId: `0000000${account.slice(2)}-0000-4000-8000-000000000001`.replace(/^0{7}(..)-/u, '000000$1-'),
            months: [
                { amount: share, ran: january, to: account },
                { amount: total - share, ran: null, to: account },
            ],
        });
        b.plans.push(plan('6000', 70000, 5833, true), plan('6010', 50000, 4167, false));
        await b.write();
        const { rows, why } = await b.month('2027-01');
        strict_1.default.deepEqual(rows, { 'cost 6000': -700, 'cost 6010': -500 });
        strict_1.default.deepEqual(why, { books: -100, spread: -1100 });
    });
    await t.test('costs owed by hand are no cost until they are paid', async () => {
        const b = await fresh();
        b.entry('2026-12-31', lines(['6000', -500], ['2200', 500]));
        b.entry('2027-01-01', lines(['6000', 500], ['2200', -500]), {
            kind: 'reversal',
        });
        b.use(payout(b, '2027-01-20', 500), bill(b, '2027-01-10', 500), 50000, (0, when_paid_world_js_1.noon)('2027-01-20'));
        // Never turned back: the bill is booked on the costs owed, and paid.
        b.entry('2027-02-28', lines(['6010', -300], ['2200', 300]));
        b.use(payout(b, '2027-03-20', 300), bill(b, '2027-03-10', 300, '2200'), 30000, (0, when_paid_world_js_1.noon)('2027-03-20'));
        await b.write();
        strict_1.default.deepEqual((await b.month('2026-12')).rows, {
            'by_hand 6000': -500,
        });
        strict_1.default.deepEqual((await b.month('2027-01')).rows, {
            'by_hand 6000': 500,
            'cost 6000': -500,
        });
        strict_1.default.deepEqual((await b.month('2027-02')).why, {
            books: -300,
            by_hand: 300,
        });
        strict_1.default.deepEqual((await b.month('2027-03')).rows, {
            'earlier 2200': -300,
        });
    });
    await t.test('a cost written against another debt counts once, on its own day', async () => {
        const b = await fresh();
        // Wages of 5,000.00 against wages to pay, paid the month after.
        b.entry('2027-01-31', lines(['6000', -5000], ['2400', 5000]));
        b.entry('2027-02-03', lines(['2400', -5000], ['1010', 5000]));
        // A deposit by hand, given back: never a cost.
        b.entry('2027-01-05', lines(['1010', -70], ['2400', 70]));
        b.entry('2027-02-05', lines(['2400', -70], ['1010', 70]));
        // Costs another company of ours paid.
        b.entry('2027-02-10', lines(['6010', -30], ['2400', 30]), {
            kind: 'posting',
            reason: 'intercompany.post',
        });
        await b.write();
        strict_1.default.deepEqual((await b.month('2027-01')).rows, { 'apart 2400': 70, 'hand 6000': -5000 }, 'a cost against another debt is told as owed');
        strict_1.default.deepEqual((await b.month('2027-02')).rows, {
            'apart 2400': -5070,
            'hand 6010': -30,
        });
        // The profit in the books and the profit when paid are the same.
        strict_1.default.deepEqual(await b.proof('2027-01-01', '2027-12-31'), {
            books: -5030,
        });
    });
    await t.test('one entry with costs owed and something else is sorted line by line', async () => {
        const b = await fresh();
        b.entry('2027-01-31', lines(['6000', -5000], ['2200', 1200], ['2400', 3800]));
        b.entry('2027-02-03', lines(['2400', -3800], ['1010', 3800]));
        b.entry('2027-03-03', lines(['2200', -1200], ['1010', 1200]));
        // 100.00 and 5.00 of tax, owed together, then paid.
        b.entry('2027-04-30', lines(['6010', -100], ['1300', -5], ['2200', 105]));
        b.entry('2027-05-20', lines(['2200', -105], ['1010', 105]));
        // Goods by hand against another debt: their cost counts once too.
        b.entry('2027-06-10', lines(['1200', -60], ['2400', 60]));
        b.entry('2027-07-10', lines(['5000', -60], ['1200', 60]));
        await b.write();
        const all = ['01', '02', '03', '04', '05', '06', '07'];
        const rows = [];
        for (const month of all)
            rows.push((await b.month(`2027-${month}`)).rows);
        strict_1.default.deepEqual(rows, [
            { 'earlier 2200': 1200, 'hand 6000': -5000 },
            { 'apart 2400': -3800 },
            { 'earlier 2200': -1200 },
            { 'earlier 2200': 105, 'hand 6010': -100 },
            { 'earlier 2200': -105 },
            { 'goods 1200': -60 },
            {},
        ], 'a line of an entry counts never, or twice');
        const sold = [];
        for (const month of all.slice(5))
            sold.push((await b.month(`2027-${month}`, 'sold')).rows);
        strict_1.default.deepEqual(sold, [{}, { 'goods 5000': -60 }]);
    });
    await t.test('a dated line and a plain one on the same account of prepaid costs', async () => {
        const b = await fresh();
        const both = b.paper(when_paid_world_js_1.SUPPLIED, '2027-01-10', lines(['1400', -1500], ['2000', 1500]));
        b.use(payout(b, '2027-01-20', 1500), both, 150000, (0, when_paid_world_js_1.noon)('2027-01-20'));
        // No month has run and the line names no account: it is the one account
        // of its kind, where its months will go.
        b.plans.push({
            paper: both,
            entry: both.entry,
            waits: '1400',
            role: 'other_expense',
            account: null,
            lineId: '00000000-0000-4000-8000-000000000001',
            months: [{ amount: 120000, ran: null, to: '6900' }],
        });
        await b.write();
        const { rows, why } = await b.month('2027-01');
        strict_1.default.deepEqual(rows, { 'ahead 1400': -300, 'cost 6900': -1200 });
        strict_1.default.deepEqual(why, { by_hand: -300, spread: -1200 });
    });
    await t.test('a voided bill, a paper from before these books', async () => {
        const b = await fresh();
        b.void(bill(b, '2027-02-01', 80), '2027-03-02');
        const old = b.paper(when_paid_world_js_1.INVOICE, '2019-12-31', lines(['1100', -600], ['3900', 600]), { kind: 'opening', reason: 'openItem.carryIn' });
        b.use(receipt(b, '2027-02-20', 600), old, 60000, (0, when_paid_world_js_1.noon)('2027-02-20'));
        await b.write();
        strict_1.default.deepEqual((await b.month('2027-02')).rows, { 'before 3900': 600 });
        const march = await b.month('2027-03');
        strict_1.default.deepEqual([march.rows, march.why], [{}, { books: 80, earlier: -80 }]);
    });
    await t.test('a paper carried in with what was left of it: what was settled before is not told', async () => {
        const b = await fresh();
        const record = '00000000-0000-4000-8000-0000000003e8';
        // 1,000.00 of which 400.00 was settled before these books knew either paper.
        const before = {
            type: when_paid_world_js_1.RECEIPT,
            record: '00000000-0000-4000-8000-000000000190',
        };
        const adopted = b.paper(when_paid_world_js_1.INVOICE, '2019-12-31', lines(['1100', -600], ['3900', 600]), {
            kind: 'opening',
            reason: 'openItem.carryIn',
            record,
            at: (0, when_paid_world_js_1.noon)('2020-02-01'),
        });
        b.use(before, adopted, 40000, (0, when_paid_world_js_1.noon)('2019-11-01'));
        b.use(receipt(b, '2027-02-20', 600), adopted, 60000, (0, when_paid_world_js_1.noon)('2027-02-20'));
        await b.write();
        strict_1.default.deepEqual((await b.month('2027-02')).rows, { 'before 3900': 600 });
    });
    await t.test('sold or used: what a bill itself says goods cost is in the profit of its own day', async () => {
        const b = await fresh();
        // Ten at 10.00 came, four were sold, and the bill says 110.00.
        b.entry('2027-02-01', lines(['1200', -100], [when_paid_world_js_1.CLEARING, 100]), {
            kind: 'posting',
            reason: 'stock.receipt',
        });
        b.entry('2027-02-05', lines(['5000', -40], ['1200', 40]), {
            kind: 'posting',
            reason: 'stock.shipment',
        });
        const one = b.paper(when_paid_world_js_1.SUPPLIED, '2027-02-10', lines([when_paid_world_js_1.CLEARING, -100], ['1200', -6], ['5000', -4], ['2000', 110]));
        b.use(payout(b, '2027-03-10', 110), one, 11000, (0, when_paid_world_js_1.noon)('2027-03-10'));
        await b.write();
        strict_1.default.deepEqual((await b.month('2027-02', 'sold')).rows, {
            'goods 5000': -44,
        });
        strict_1.default.deepEqual((await b.month('2027-03', 'sold')).rows, {
            'stock 1200': -6,
            'stock 2250': -100,
            'stock 5000': -4,
        });
        strict_1.default.deepEqual((await b.month('2027-02')).rows, {}, 'the cost in the books stands beside the bill');
        strict_1.default.deepEqual((await b.month('2027-03')).rows, {
            'goods 1200': -6,
            'goods 2250': -100,
            'goods 5000': -4,
        });
    });
    for (const [name, days, expected] of [
        [
            'not paid',
            ['2027-03-10'],
            [{ 'goods 5000': -20 }, { 'stock 6050': -50 }],
        ],
        [
            'paid before',
            ['2027-02-05'],
            [{ 'goods 5000': -20, 'stock 6050': -50 }, {}],
        ],
        [
            'half paid',
            ['2027-02-05', '2027-03-10'],
            [{ 'goods 5000': -20, 'stock 6050': -25 }, { 'stock 6050': -25 }],
        ],
    ])
        await t.test(`sold or used: freight of 50.00 that went into goods, ${name}`, async () => {
            const b = await fresh();
            const freight = bill(b, '2027-02-01', 50, '6050');
            for (const day of days)
                b.use(payout(b, day, 50 / days.length), freight, 5000 / days.length, (0, when_paid_world_js_1.noon)(day));
            const took = b.entry('2027-02-20', lines(['1200', -30], ['5000', -20], ['6050', 50]), { kind: 'posting', reason: 'stock.costAdded' });
            const undone = b.entry('2027-04-02', lines(['1200', 30], ['5000', 20], ['6050', -50]), { kind: 'posting', reason: 'stock.costUndone' });
            b.added.push({
                entry: freight.entry,
                line: 1,
                amount: 5000,
                took,
                undone,
            });
            await b.write();
            strict_1.default.deepEqual([
                (await b.month('2027-02', 'sold')).rows,
                (await b.month('2027-03', 'sold')).rows,
            ], expected);
            strict_1.default.deepEqual((await b.month('2027-04', 'sold')).rows, {
                'cost 6050': -50,
                'goods 5000': 20,
                'stock 6050': 50,
            });
        });
    for (const [name, day, months] of [
        [
            'before',
            '2027-01-20',
            [
                { 'cost 6000': -50, 'goods 5000': -40 },
                { 'goods 5000': 40, 'moved 6000': 50 },
                { 'goods 5000': -90 },
            ],
        ],
        [
            'after',
            '2027-03-20',
            [
                { 'goods 5000': -40 },
                { 'goods 5000': 40, 'moved 6000': 50 },
                { 'cost 6000': -50, 'goods 5000': -90 },
            ],
        ],
    ])
        await t.test(`sold or used: costs that finished goods took over count once, the bill paid ${name}`, async () => {
            const b = await fresh();
            // Outside work for 50.00 and parts for 40.00 become goods for 90.00.
            b.use(payout(b, day, 50), bill(b, '2027-01-05', 50), 5000, (0, when_paid_world_js_1.noon)(day));
            const engine = (reason) => ({ kind: 'posting', reason });
            const finished = lines(['1200', -90], ['5000', 40], ['6000', 50]);
            b.entry('2027-01-10', lines(['5000', -40], ['1200', 40]), engine('stock.shipment'));
            b.entry('2027-02-20', finished, engine('stock.finished'));
            // Undone and finished again: the same once more.
            b.entry('2027-02-21', finished.map((one) => ({ ...one, amount: -one.amount })), engine('stock.finishUndone'));
            b.entry('2027-02-22', finished, engine('stock.finished'));
            b.entry('2027-03-25', lines(['5000', -90], ['1200', 90]), engine('stock.shipment'));
            await b.write();
            const rows = [];
            for (const month of ['2027-01', '2027-02', '2027-03'])
                rows.push((await b.month(month, 'sold')).rows);
            strict_1.default.deepEqual(rows, months);
            const why = await b.proof('2027-01-01', '2027-03-31', 'sold');
            strict_1.default.equal(Object.values(why).reduce((sum, one) => sum + one, 0), -90, 'what goods took over counts twice');
            // When paid for: the outside work alone, and parts by their bill.
            strict_1.default.deepEqual(await b.paid('2027-01-01', '2027-03-31'), { 'cost 6000': -50 }, 'the cost in the books stands beside the bill');
        });
    await t.test('hours that wait, goods made of them, and a piece kept as own equipment count once', async () => {
        const b = await fresh();
        const engine = (reason) => ({ kind: 'posting', reason });
        // Parts for 653.00, billed at once and paid in February.
        b.entry('2027-01-05', lines(['1200', -653], [when_paid_world_js_1.CLEARING, 653]), engine('stock.receipt'));
        const parts = b.paper(when_paid_world_js_1.SUPPLIED, '2027-01-06', lines([when_paid_world_js_1.CLEARING, -653], ['2000', 653]));
        b.use(payout(b, '2027-02-10', 653), parts, 65300, (0, when_paid_world_js_1.noon)('2027-02-10'));
        b.entry('2027-01-10', lines(['5000', -653], ['1200', 653]), engine('stock.shipment'));
        // Wages of 247.00 are paid, and wait at the end of the month.
        b.entry('2027-01-25', lines(['6000', -247], ['1010', 247]));
        b.entry('2027-01-31', lines([when_paid_world_js_1.BEING_BUILT, -247], ['6000', 247]), engine('stock.costWaits'));
        b.entry('2027-02-20', lines(['1200', -900], [when_paid_world_js_1.BEING_BUILT, 247], ['5000', 653]), engine('stock.finished'));
        // One of the two is kept, wears 60.00, comes back, and both are sold.
        b.entry('2027-03-05', lines(['1500', -450], ['1200', 450]), engine('stock.ownUse'));
        b.entry('2027-04-30', lines(['6010', -60], ['1550', 60]), engine('fixedAsset.depreciation'));
        b.entry('2027-05-10', lines(['1200', -390], ['1550', -60], ['1500', 450]), engine('stock.fromOwnUse'));
        b.entry('2027-06-01', lines(['5000', -840], ['1200', 840]), engine('stock.shipment'));
        await b.write();
        const told = async (goods) => {
            const rows = [];
            for (const month of ['01', '02', '03', '04', '05', '06'])
                rows.push((await b.month(`2027-${month}`, goods)).rows);
            return rows;
        };
        // Both ways come to 900.00 of cost, as the books do.
        strict_1.default.deepEqual(await told('paid'), [
            { 'cost 6000': -247 },
            { 'goods 2250': -653 },
            { 'goods 1200': 450 },
            { 'hand 6010': -60 },
            { 'goods 1200': -390 },
            {},
        ], 'a wage that waits counts twice, or a piece never');
        strict_1.default.deepEqual(await told('sold'), [
            { 'cost 6000': -247, 'goods 5000': -653, 'moved 6000': 247 },
            { 'goods 5000': 653, 'stock 2250': -653 },
            {},
            { 'hand 6010': -60 },
            {},
            { 'goods 5000': -840 },
        ], 'a cost that waits is told as owed');
    });
    await t.test('what nobody can explain stands there with its amount', async () => {
        const b = await fresh();
        // Months that ran, and no plan that says for what.
        b.entry('2027-02-28', lines(['6000', -25], ['1400', 25]), {
            kind: 'recognition',
            reason: 'recognition.run',
        });
        // Owed by a customer, and no paper that says so.
        b.entry('2027-02-10', lines(['1100', -10], ['4000', 10]));
        await b.write();
        strict_1.default.deepEqual(await b.proof('2027-02-01', '2027-02-28'), { books: -15, not_explained: 25, tie_owed: 10 }, 'what is left is not said');
        strict_1.default.deepEqual(await b.paid('2027-02-01', '2027-02-28'), {
            'hand 4000': 10,
        });
    });
    await t.test('no figure while a settlement cannot be followed, or the choice is missing', async () => {
        const company = await (0, when_paid_world_js_1.anotherCompany)(first);
        const b = (0, when_paid_world_js_1.booksOf)();
        const sale = b.paper(when_paid_world_js_1.INVOICE, '2027-02-01', lines(['1100', -100], ['4000', 100]));
        const use = b.use(b.paper(when_paid_world_js_1.RECEIPT, '2027-02-02', lines(['1010', -100], ['1100', 100])), sale, 10000, (0, when_paid_world_js_1.noon)('2027-02-02'));
        await (0, when_paid_world_js_1.writeBooks)(company, b);
        strict_1.default.equal((await (0, when_paid_world_js_1.whenPaid)(company, 'paid', '2027-02-01', '2027-02-28')).length, 1);
        const hidden = await company.pool.connect();
        try {
            await hidden.query('SET session_replication_role = replica');
            await hidden.query(`UPDATE platform.trust_domain_events SET payload=payload-'applications' WHERE payload#>'{applications,value}' ? $1`, [use.id]);
        }
        finally {
            await hidden.query('RESET session_replication_role');
            hidden.release();
        }
        // Also in a month in which nothing was settled.
        for (const read of [when_paid_world_js_1.whenPaid, when_paid_world_js_1.steps])
            for (const [since, through] of [
                ['2027-02-01', '2027-02-28'],
                ['2026-01-01', '2026-01-31'],
            ])
                await strict_1.default.rejects(read(company, 'paid', since, through), /ledger\.settlementsUnknown/u);
        for (const goods of [null, 'both', ''])
            for (const read of [when_paid_world_js_1.whenPaid, when_paid_world_js_1.steps])
                await strict_1.default.rejects(read(company, goods, '2027-02-01', '2027-02-28'), /ledger\.goodsNotSaid/u);
    });
}
async function drawn(t, first) {
    await t.test('three hundred drawn cases against a plain model', async () => {
        const company = await (0, when_paid_world_js_1.anotherCompany)(first);
        const { rows, said, periods } = (0, when_paid_drawn_js_1.drawnBooks)(300);
        await (0, when_paid_world_js_1.writeBooks)(company, rows);
        let compared = 0;
        for (const goods of ['paid', 'sold']) {
            const plain = (0, when_paid_model_js_1.model)(rows, said, goods);
            for (const [since, through] of periods) {
                const inside = (all) => all.filter(({ day }) => day >= since && day <= through);
                const found = await (0, when_paid_world_js_1.whenPaid)(company, goods, since, through);
                const key = ({ day, what, account, }) => `${day} ${what} ${account ?? ''}`;
                strict_1.default.deepEqual((0, when_paid_world_js_1.sums)(found, key), (0, when_paid_world_js_1.sums)(inside(plain), key), `a drawn case comes to another figure: ${goods} ${since} ${through}`);
                const why = (0, when_paid_world_js_1.sums)(await (0, when_paid_world_js_1.steps)(company, goods, since, through), ({ reason }) => reason);
                strict_1.default.deepEqual(['not_explained', 'tie_money', 'tie_owed'].filter((one) => one in why), [], `${goods} ${since} ${through}: ${JSON.stringify(why)}`);
                const total = (all) => all.reduce((sum, one) => sum + one.amount, 0);
                const booked = total(inside(rows.entries).flatMap((one) => one.lines.filter(({ account }) => account >= '4000')));
                strict_1.default.equal(why.books ?? 0, booked);
                strict_1.default.equal(Object.values(why).reduce((a, b) => a + b, 0), total(found.filter(({ counts }) => counts === 'yes')));
                strict_1.default.equal(-total(inside(rows.entries).flatMap((one) => one.lines.filter(({ account }) => when_paid_model_js_1.MONEY.includes(account)))), total(inside(plain).filter(({ written }) => !written)));
                compared += found.length;
                // The same movement as the report of the balances tells.
                const [held] = await (0, when_paid_world_js_1.asked)(company, `SELECT coalesce(sum(b.net*way*100),0)::float8 AS moved FROM (
             SELECT kind,net,1 AS way FROM north_star_internal.ledger_source_balances($1,$2,$3,$4,$5::date)
             UNION ALL SELECT kind,net,-1 FROM north_star_internal.ledger_source_balances($1,$2,$3,$4,$6::date-1)) b
            WHERE kind IN ('cash','undeposited_funds')`, [through, since]);
                strict_1.default.equal(held.moved, total(inside(plain).filter(({ written }) => !written)));
            }
        }
        strict_1.default.ok(compared > 5000, `only ${String(compared)} rows were compared`);
    });
    await t.test('when all is paid, matched, turned back or sold in the end, both profits are the same to the cent', async () => {
        const company = await (0, when_paid_world_js_1.anotherCompany)(first);
        // More of them, now that MADE-COST-1 gives an entry eight ways more.
        const { rows, said } = (0, when_paid_drawn_js_1.drawnBooks)(380, 'settled');
        await (0, when_paid_world_js_1.writeBooks)(company, rows);
        // Money that nobody can sort is in no profit: whoever drew it says which.
        const unsorted = new Set([...said].flatMap(([entry, told]) => told.paid.some(({ what }) => what === 'mixed') ? [entry] : []));
        const profit = rows.entries
            .filter((one) => !unsorted.has(one))
            .flatMap((one) => one.lines)
            .filter(({ account }) => account >= '4000')
            .reduce((sum, { amount }) => sum + amount, 0);
        const ways = new Set(rows.entries.map(({ reason }) => reason));
        strict_1.default.ok(ways.size > 25, [...ways].join(' '));
        // The ways of batch 286 are among them, and some were paid after all.
        const lost = rows.uses.filter(({ source }) => source.type === when_paid_world_js_1.WRITTEN_OFF);
        const undone = lost.filter((one) => one.undoneAt !== null).length;
        const turned = rows.entries.filter(({ kind }) => kind === 'reversal');
        strict_1.default.ok(undone > 5 && lost.length - undone > 5, String(lost.length));
        strict_1.default.ok(turned.length > 10, String(turned.length));
        for (const goods of ['paid', 'sold']) {
            const found = await (0, when_paid_world_js_1.whenPaid)(company, goods, '2020-01-01', '2030-12-31');
            strict_1.default.equal(found
                .filter(({ counts }) => counts === 'yes')
                .reduce((sum, { amount }) => sum + amount, 0), profit, `goods ${goods}: something never counts, or twice`);
            const why = (0, when_paid_world_js_1.sums)(await (0, when_paid_world_js_1.steps)(company, goods, '2020-01-01', '2030-12-31'), ({ reason }) => reason);
            // Nothing is left between the two but the money that is not sorted.
            for (const left of ['not_yet', 'earlier', 'spread', 'not_explained'])
                strict_1.default.equal(why[left], undefined, JSON.stringify(why));
            const { books, mixed = 0, ...others } = why;
            strict_1.default.equal(Object.values(others).reduce((sum, one) => sum + one, 0), 0, JSON.stringify(why));
            strict_1.default.equal(books + mixed, profit);
        }
    });
    await t.test('a busy year with a year behind it stays within the time a report has', async () => {
        // Measured with 10,000 payments a year and three years behind them: see
        // the record. Here it guards that no plan of the database gets lost.
        const company = await (0, when_paid_world_js_1.anotherCompany)(first);
        const books = (0, when_paid_drawn_js_1.busyBooks)(2, 2026, 4_000);
        await (0, when_paid_world_js_1.writeBooks)(company, books);
        const plain = (0, when_paid_model_js_1.model)(books, new Map(), 'paid').filter(({ day }) => day >= '2027-01-01');
        const { deadlineMs } = declared_report_js_1.REPORT_READER_POLICY;
        const start = performance.now();
        const found = await (0, when_paid_world_js_1.whenPaid)(company, 'paid', '2027-01-01', '2027-12-31');
        const read = performance.now();
        const why = await (0, when_paid_world_js_1.steps)(company, 'paid', '2027-01-01', '2027-12-31');
        const proved = performance.now();
        strict_1.default.deepEqual((0, when_paid_world_js_1.sums)(found, ({ what }) => what), (0, when_paid_world_js_1.sums)(plain, ({ what }) => what));
        strict_1.default.ok(why.every(({ reason }) => !/^(?:not_e|tie)/u.test(reason)));
        strict_1.default.ok(read - start < deadlineMs, `${String(read - start)} ms`);
        strict_1.default.ok(proved - read < deadlineMs, `${String(proved - read)} ms`);
    });
}
