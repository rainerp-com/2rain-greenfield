"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-417 (estimate 303 s)
/**
 * PROOF-1, SCENARIOS-HIRE.md S1 to S4, S6, S8 and the money of S27: what the
 * time costs, billed at the end, along the way and by calendar month. Every
 * expected amount is the scenario's own. The company is set up as its owner
 * does it (`proof-world.ts`); only the clock is the test's.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const proof_hire_price_js_1 = require("../helpers/proof-hire-price.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const END = (0, proof_hire_price_js_1.hireType)('Hires');
const EVERY28 = (0, proof_hire_price_js_1.hireType)('Long hires', { schedule: 'days28' });
const EVERY7 = (0, proof_hire_price_js_1.hireType)('Week hires', { schedule: 'days7' });
const MONTHLY = (0, proof_hire_price_js_1.planned)('Month hires', { schedule: proof_hire_price_js_1.CALENDAR });
const TYPES = [END, EVERY28, EVERY7, MONTHLY];
const JUNE = '2027-06-01T09:00';
const from = (0, proof_world_js_1.at)(JUNE);
(0, node_test_1.default)('hires, price of time', { timeout: 900_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('proof-hire-price', (0, proof_hire_price_js_1.hireSteps)(TYPES), async (w) => {
        await w.books();
        const h = (0, proof_hire_price_js_1.hires)(w);
        const alder = await w.party('Alder');
        const [, publish28] = [
            await h.priced(END, alder, proof_hire_price_js_1.STANDARD),
            await h.priced(EVERY28, alder, proof_hire_price_js_1.STANDARD),
            await h.priced(EVERY7, alder, proof_hire_price_js_1.STANDARD),
            await h.priced(MONTHLY, alder, proof_hire_price_js_1.STANDARD),
        ];
        await t.test('S4 billed by calendar month, cut at midnight', async () => {
            const one = await h.hire(MONTHLY, alder, '2027-06-20T09:00', '2027-07-12T09:00');
            await one.book();
            await one.out();
            await w.clock('2027-07-01T08:00');
            await h.billed(one, ['660.00']);
            await one.issue('2027-06-30');
            await one.back('2027-07-12T09:00');
            await w.clock('2027-08-01T08:00');
            await h.billed(one, ['660.00', '180.00']);
            // Undo: void July and bill again, once.
            const july = await one.issue('2027-07-31');
            strict_1.default.equal(await w.voided(proof_hire_price_js_1.INVOICE, july), 'succeeded');
            strict_1.default.deepEqual(await one.amounts(), ['660.00']);
            await h.billed(one, ['660.00', '180.00']);
            await h.billed(one, ['660.00', '180.00'], 'pressed again');
        });
        await t.test('S3 bills along the way add up to the whole', async () => {
            const p1 = await h.hire(EVERY28, alder, JUNE, (0, proof_hire_price_js_1.later)(JUNE, 61));
            await p1.book();
            await p1.out();
            const bills = [];
            for (const days of [28, 56]) {
                await w.clock(from + days * proof_world_js_1.DAY);
                bills.push('840.00');
                await h.billed(p1, bills);
                await h.billed(p1, bills, 'pressed again');
                await p1.issue((0, proof_hire_price_js_1.later)(JUNE, days).slice(0, 10));
            }
            await p1.back((0, proof_hire_price_js_1.later)(JUNE, 61));
            const whole = [...bills, '330.00'];
            // Two people press at the same moment: one bill.
            strict_1.default.deepEqual(await Promise.all([p1.generate(), p1.generate()]), [
                'succeeded',
                'succeeded',
            ]);
            strict_1.default.deepEqual(await p1.amounts(), whole);
            // Undo: void the last one and bill it again on purpose.
            const last = await p1.issue('2027-08-01');
            strict_1.default.equal(await w.voided(proof_hire_price_js_1.INVOICE, last), 'succeeded');
            strict_1.default.deepEqual(await p1.amounts(), bills);
            await h.billed(p1, whole);
            // And two people billing at once with a void between them.
            const again = await p1.issue('2027-08-01');
            await Promise.all([
                p1.generate(),
                w.voided(proof_hire_price_js_1.INVOICE, again),
                p1.generate(),
            ]);
            await h.billed(p1, whole, 'billed twice, or a part was lost');
            const p2 = await h.hire(EVERY7, alder, JUNE, (0, proof_hire_price_js_1.later)(JUNE, 17));
            await p2.book();
            await p2.out();
            for (const days of [7, 14]) {
                await w.clock(from + days * proof_world_js_1.DAY);
                strict_1.default.equal(await p2.generate(), 'succeeded');
                await p2.issue((0, proof_hire_price_js_1.later)(JUNE, days).slice(0, 10));
            }
            await p2.back((0, proof_hire_price_js_1.later)(JUNE, 17));
            await h.billed(p2, ['330.00', '330.00', '180.00']);
            await h.billed(p2, ['330.00', '330.00', '180.00'], 'pressed again');
        });
        await t.test('S3, a note: drafts not issued before the return are made again one press at a time', async () => {
            const one = await h.hire(EVERY7, alder, JUNE, (0, proof_hire_price_js_1.later)(JUNE, 17));
            await one.book();
            await one.out();
            for (const [days, bills] of [
                [7, ['330.00']],
                [14, ['330.00', '330.00']],
            ]) {
                await w.clock(from + days * proof_world_js_1.DAY);
                await h.billed(one, bills);
            }
            await one.back((0, proof_hire_price_js_1.later)(JUNE, 17));
            // One press leaves less on the draft than stood there before it.
            await h.billed(one, ['330.00']);
            await h.billed(one, ['330.00', '330.00']);
            await h.billed(one, ['330.00', '330.00', '180.00']);
            await h.billed(one, ['330.00', '330.00', '180.00']);
        });
        await t.test('S1 the cheapest combination', async () => {
            for (const [days, charged] of [
                [3, '270.00'],
                [4, '330.00'],
                [10, '600.00'],
                [15, '750.00'],
                [17, '840.00'],
                [30, '1020.00'],
                [37, '1350.00'],
            ])
                await h.billed(await h.whole(END, alder, JUNE, (0, proof_hire_price_js_1.later)(JUNE, days)), [charged], `${String(days)} days`);
            // Undo: the draft is removed and generated again; the same, once.
            const one = await h.whole(END, alder, JUNE, (0, proof_hire_price_js_1.later)(JUNE, 10));
            await h.billed(one, ['600.00']);
            const draft = await one.invoice();
            // A draft is removed line first: with a line on it, it is refused.
            const remove = async (type, id) => w.tried(`${type}_archive`, await w.onRecord(type, id));
            strict_1.default.equal(await remove(proof_hire_price_js_1.INVOICE, draft), 'MODULE_ARCHIVE_RESTRICTED record has active dependent records');
            const [line] = await w.linesOf(proof_hire_price_js_1.INVOICE, draft);
            strict_1.default.equal(await remove(`${proof_hire_price_js_1.INVOICE}_lines`, line.recordId), 'succeeded');
            strict_1.default.equal(await remove(proof_hire_price_js_1.INVOICE, draft), 'succeeded');
            strict_1.default.deepEqual(await one.amounts(), []);
            await h.billed(one, ['600.00']);
            await h.billed(one, ['600.00'], 'pressed again');
        });
        await t.test('S2 when a new day starts', async () => {
            for (const [out, back, charged] of [
                ['2027-06-07T09:00', '2027-06-08T09:00', '90.00'],
                ['2027-06-07T09:00', '2027-06-08T10:00', '180.00'],
                ['2027-06-07T09:00', '2027-06-07T09:20', '90.00'],
                // The scenario asks to write this one down: a started day is a day.
                ['2027-06-07T09:00', '2027-06-08T09:05', '180.00'],
                // The night the clocks change, in spring and in autumn.
                ['2026-03-07T09:00', '2026-03-08T09:00', '90.00'],
                ['2025-11-01T09:00', '2025-11-02T09:00', '90.00'],
            ]) {
                const one = await h.whole(END, alder, out, back, (0, proof_hire_price_js_1.later)(out, 2));
                // The price was published today, so a past hire is billed today.
                if (out < '2027')
                    await w.clock(Date.now());
                await h.billed(one, [charged], `${out} to ${back}`);
            }
        });
        await t.test('S6 kept past the agreed end: the charge', async () => {
            const one = await h.whole(END, alder, JUNE, (0, proof_hire_price_js_1.later)(JUNE, 8), (0, proof_hire_price_js_1.later)(JUNE, 3));
            await h.billed(one, ['420.00']);
        });
        await t.test('S27 an exchange, once and twice: one bill', async () => {
            for (const others of [1, 2]) {
                const one = await h.hire(END, alder, JUNE, (0, proof_hire_price_js_1.later)(JUNE, 10));
                await one.book();
                await one.out();
                await one.exchange((0, proof_hire_price_js_1.later)(JUNE, 4), await h.pump('P-2'));
                if (others === 2)
                    await one.exchange((0, proof_hire_price_js_1.later)(JUNE, 6), await h.pump('P-3'));
                await one.back((0, proof_hire_price_js_1.later)(JUNE, 10));
                await h.billed(one, ['600.00']);
                await h.billed(one, ['600.00'], 'pressed again');
            }
            // Exchanged in the middle of a day, with bills along the way.
            const long = await h.hire(EVERY28, alder, JUNE, (0, proof_hire_price_js_1.later)(JUNE, 61));
            await long.book();
            await long.out();
            for (const [exchanged, days] of [
                [19, 28],
                [31, 56],
            ]) {
                await long.exchange((0, proof_hire_price_js_1.later)(JUNE, exchanged + (6.5 * proof_world_js_1.HOUR) / proof_world_js_1.DAY), await h.pump(`P-${String(days)}`));
                await w.clock(from + days * proof_world_js_1.DAY);
                strict_1.default.equal(await long.generate(), 'succeeded');
                await long.issue((0, proof_hire_price_js_1.later)(JUNE, days).slice(0, 10));
            }
            await long.back((0, proof_hire_price_js_1.later)(JUNE, 61));
            await h.billed(long, ['840.00', '840.00', '330.00']);
        });
        await t.test('S8 a later price leaves a running hire alone', async () => {
            const p1 = await h.hire(EVERY28, alder, JUNE, (0, proof_hire_price_js_1.later)(JUNE, 31));
            await p1.book();
            await p1.out();
            await w.clock(from + 28 * proof_world_js_1.DAY);
            await h.billed(p1, ['840.00']);
            const first = await p1.issue('2027-06-29');
            await publish28({ day: '100' }, { from: '2027-06-29T15:00:00.000Z' });
            await p1.back((0, proof_hire_price_js_1.later)(JUNE, 31));
            // Three more days at the first price: 270.00, not 300.00.
            await h.billed(p1, ['840.00', '270.00']);
            const afterwards = async (starts, charged) => {
                const one = await h.whole(EVERY28, alder, starts, (0, proof_hire_price_js_1.later)(starts, 3));
                await h.billed(one, [charged]);
                return one;
            };
            const second = await afterwards('2027-07-03T09:00', '300.00');
            // Nobody changes what is on an issued invoice.
            const [line] = await w.linesOf(proof_hire_price_js_1.INVOICE, first);
            const change = async (type, id, values) => w.edit(type, id, { ...values }).then(() => 'changed', (error) => String(error.code));
            strict_1.default.equal(await change(`${proof_hire_price_js_1.INVOICE}_lines`, line.recordId, { amount: '1' }), 'MODULE_POSTED_VALUE_FROZEN');
            // Undo: 90.00 again; new hires follow it, the two above stay.
            await publish28({}, { from: '2027-07-20T06:00:00.000Z' });
            await afterwards('2027-07-21T09:00', '270.00');
            await h.billed(p1, ['840.00', '270.00']);
            await h.billed(second, ['300.00']);
            // The hire's own start can still be typed over; what is billed stays
            // and the next charge is refused in words until it is put back.
            strict_1.default.equal(await change(EVERY28.local, p1.id, {
                starts_at: (0, proof_world_js_1.when)((0, proof_hire_price_js_1.later)(JUNE, 1)),
            }), 'changed');
            strict_1.default.match(await p1.generate(), /Change its start back to 1 Jun, then generate charges again\./u);
            strict_1.default.deepEqual(await p1.amounts(), ['840.00', '270.00']);
        });
    });
});
