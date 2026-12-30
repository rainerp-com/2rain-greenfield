"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-658 (estimate 240 s)
/**
 * CANCELLED-CHARGES-1 on PostgreSQL: a price by time and an amount that repeats
 * stop at the moment the record is cancelled, on record types nobody of us has
 * heard of, billed as their own page does it. The days before stay owed;
 * opened again, the record is charged on from then.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const cancelled_charges_js_1 = require("../helpers/cancelled-charges.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const TYPES = [cancelled_charges_js_1.MOORINGS, cancelled_charges_js_1.VAULTS, cancelled_charges_js_1.CRYPTS, cancelled_charges_js_1.BERTHS];
/** 10:00 of the company's day. */
const AGREED = '2026-05-04T10:00';
/** 09:00 and 23:30 on the day so many days later. */
const nine = (days) => days * rate_hires_js_1.DAY - rate_hires_js_1.HOUR;
const late = (days) => days * rate_hires_js_1.DAY + 13.5 * rate_hires_js_1.HOUR;
(0, node_test_1.default)('CANCELLED-CHARGES-1: what a cancelled record still charges', { timeout: 1_800_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('cancelled-charges', [cancelled_charges_js_1.LOANS], false, async (w) => {
        const f = await (0, cancelled_charges_js_1.cancelledWorld)(w, TYPES);
        await t.test('two rules on one record, struck off at 09:00 and at 23:30: the days before, once, and no later one', async () => {
            for (const [at, days] of [
                [nine(12), 12],
                [late(12), 13],
            ]) {
                const on = await f.taken(cancelled_charges_js_1.MOORINGS, AGREED, 90);
                await on.elapsed(at);
                await on.act('strike_off');
                await on.elapsed(70 * rate_hires_js_1.DAY);
                const page = (0, rate_hires_js_1.words)(await on.get());
                strict_1.default.ok(page.includes(`Cancelled on 16 May 2026, ${days === 12 ? '09:00' : '23:30'}, and its charges stopped then: CAD ${days === 12 ? '1,300.00' : '1,400.00'} for the time before is still to bill.`), page.slice(-2500));
                const billed = {
                    mooring_rate: [days * 10000],
                    upkeep: [5000, 5000],
                };
                strict_1.default.deepEqual(await f.press(on), billed);
                await on.elapsed(200 * rate_hires_js_1.DAY);
                strict_1.default.deepEqual(await f.press(on), billed, 'it goes on');
                strict_1.default.match((0, rate_hires_js_1.words)(await on.get()), /its charges stopped then: nothing for the time before is left to bill\./u);
            }
        });
        await t.test('struck off before the first day: nothing, also no fee', async () => {
            for (const type of TYPES) {
                const on = await f.taken(type, AGREED, 90);
                await on.elapsed(-2 * rate_hires_js_1.DAY);
                await on.act('strike_off');
                await on.elapsed(60 * rate_hires_js_1.DAY);
                strict_1.default.deepEqual(await f.press(on), {}, type.label);
                strict_1.default.match((0, rate_hires_js_1.words)(await on.get()), /Cancelled on 2 May 2026, 10:00, before its time began: nothing is charged for it\./u);
            }
        });
        await t.test('in advance, struck off on day 5 with nothing issued: 500.00, the whole period only where the plan says so', async () => {
            for (const [type, rate, owed, said] of [
                [
                    cancelled_charges_js_1.VAULTS,
                    'vault_rate',
                    50000,
                    'Cancelled on 9 May 2026, 10:00, and its charges stopped then: CAD 500.00 for the time before is still to bill.',
                ],
                [
                    cancelled_charges_js_1.CRYPTS,
                    'crypt_rate',
                    100000,
                    'Cancelled on 9 May 2026, 10:00; it is charged until 1 June 2026, 10:00, by its price rule or by a bill that stands: CAD 1,000.00 is still to bill.',
                ],
            ]) {
                const on = await f.taken(type, AGREED, 90);
                await on.elapsed(5 * rate_hires_js_1.DAY);
                await on.act('strike_off');
                await on.elapsed(60 * rate_hires_js_1.DAY);
                const page = (0, rate_hires_js_1.words)(await on.get());
                strict_1.default.ok(page.includes(said), page.slice(-2500));
                strict_1.default.deepEqual(await f.press(on), { [rate]: [owed] });
                await on.issue();
                await on.elapsed(80 * rate_hires_js_1.DAY);
                strict_1.default.deepEqual(await f.press(on), { [rate]: [owed] });
            }
        });
        await t.test('a draft made before the striking off is not issued, and made anew for five days', async () => {
            const on = await f.taken(cancelled_charges_js_1.VAULTS, AGREED, 90);
            await on.elapsed(rate_hires_js_1.HOUR);
            strict_1.default.deepEqual(await f.press(on), { vault_rate: [100000] });
            await on.elapsed(5 * rate_hires_js_1.DAY);
            await on.act('strike_off');
            await strict_1.default.rejects(on.issue(), /openItem\.lineSourceChanged/u);
            strict_1.default.deepEqual(await f.press(on), { vault_rate: [50000] });
            await on.issue();
        });
        await t.test('struck off and then filed: it stays so; fetched back it counts from then, and is told before', async () => {
            const on = await f.taken(cancelled_charges_js_1.MOORINGS, AGREED, 90);
            await on.elapsed(5 * rate_hires_js_1.DAY);
            await on.act('strike_off');
            await on.elapsed(8 * rate_hires_js_1.DAY);
            await on.act('file');
            await on.elapsed(40 * rate_hires_js_1.DAY);
            strict_1.default.deepEqual(await f.press(on), {
                mooring_rate: [50000],
                upkeep: [5000],
            });
            // Its agreed end is over by the real clock: nothing is promised.
            strict_1.default.doesNotMatch(await f.asked(cancelled_charges_js_1.MOORINGS, on, 'fetch_back'), /charge again/u);
            await on.act('fetch_back');
            await on.elapsed(56 * rate_hires_js_1.DAY);
            const all = await f.press(on);
            // Five days, and sixteen since day 40.
            strict_1.default.equal(all.mooring_rate.reduce((sum, cents) => sum + cents, 0), 210000);
        });
        await t.test('taking up again is told before the yes, and only what is true', async () => {
            const day = (days) => new Intl.DateTimeFormat('en-CA', {
                timeZone: 'America/Edmonton',
            }).format(new Date(Date.now() + days * rate_hires_js_1.DAY));
            const told = async (type) => {
                const on = await f.taken(type, `${day(-10)}T10:00`, 90);
                await on.elapsed(5 * rate_hires_js_1.DAY);
                await on.act('strike_off');
                await on.elapsed(9 * rate_hires_js_1.DAY);
                return [
                    await f.asked(type, on, 'take_up_again'),
                    await f.warned(type, on, 'take_up_again'),
                    await f.warned(type, on, 'file'),
                ];
            };
            const [page, assistant, file] = await told(cancelled_charges_js_1.MOORINGS);
            for (const words of [page, assistant])
                strict_1.default.match(words, /Its price rules charge again from this moment, never for the time since \d+ \w+ \d{4}, 10:00, when it was cancelled\./u);
            strict_1.default.doesNotMatch(file, /charge again/u);
            // The plan keeps a period whole: no "never" is promised.
            const [kept] = await told(cancelled_charges_js_1.CRYPTS);
            strict_1.default.match(kept, /Its price rules charge again from this moment\./u);
            strict_1.default.doesNotMatch(kept, /never for the time/u);
        });
        await t.test('with a way back to the first stage: 500.00, taken up on day 9, and 8,600.00 at the end', async () => {
            const on = await f.taken(cancelled_charges_js_1.BERTHS, AGREED, 90);
            await on.elapsed(5 * rate_hires_js_1.DAY);
            await on.act('strike_off');
            await on.elapsed(9 * rate_hires_js_1.DAY);
            strict_1.default.deepEqual(await f.press(on), { berth_rate: [50000] });
            await on.issue();
            await on.act('take_up_again');
            await on.elapsed(100 * rate_hires_js_1.DAY);
            const { berth_rate: all } = await f.press(on);
            strict_1.default.equal(all.reduce((sum, cents) => sum + cents, 0), 860000);
        });
        await t.test('billed ahead and credited, then struck off: that period stays billed, no other comes; void is advised', async () => {
            const party = await w.customer('Credited customer');
            const on = await f.taken(cancelled_charges_js_1.VAULTS, AGREED, 90, undefined, party);
            await on.elapsed(rate_hires_js_1.HOUR);
            strict_1.default.deepEqual(await f.press(on), { vault_rate: [100000] });
            await on.issue();
            await on.elapsed(5 * rate_hires_js_1.DAY);
            await strict_1.default.rejects(on.act('strike_off'), (error) => {
                strict_1.default.match(error.message, /void it first/u);
                strict_1.default.doesNotMatch(error.message, /credit/u);
                return true;
            });
            const [line] = await f.standing(on);
            const today = new Intl.DateTimeFormat('en-CA', {
                timeZone: 'America/Edmonton',
            }).format(new Date());
            await (await f.books.credit(party, line, '1000', today)).issue();
            await on.act('strike_off');
            await on.elapsed(9 * rate_hires_js_1.DAY);
            strict_1.default.deepEqual(await f.press(on), { vault_rate: [100000] });
            await on.act('take_up_again');
            await on.elapsed(27 * rate_hires_js_1.DAY);
            strict_1.default.deepEqual(await f.press(on), { vault_rate: [100000] });
            await on.elapsed(29 * rate_hires_js_1.DAY);
            strict_1.default.deepEqual(await f.press(on), {
                vault_rate: [100000, 100000],
            });
        });
        await t.test('a draft of days after the striking off, from before this rule: made anew, and issued as it stands where nobody presses', async () => {
            const drafted = async () => {
                const on = await f.taken(cancelled_charges_js_1.MOORINGS, AGREED, 90);
                await on.elapsed(28 * rate_hires_js_1.DAY);
                await on.act('strike_off');
                strict_1.default.deepEqual((await f.press(on)).mooring_rate, [280000]);
                // As the program before made it: it was struck off on day 5.
                await f.changedEarlier(on.recordId, 23 * rate_hires_js_1.DAY);
                return on;
            };
            const on = await drafted();
            strict_1.default.deepEqual(await f.press(on), {
                mooring_rate: [50000],
                upkeep: [5000],
            });
            const other = await drafted();
            await other.issue();
            strict_1.default.deepEqual((await f.stands(other)).mooring_rate, [280000]);
        });
        await t.test('taken up again: on from that moment, never for the time between', async () => {
            const on = await f.taken(cancelled_charges_js_1.MOORINGS, AGREED, 90);
            await on.elapsed(5 * rate_hires_js_1.DAY);
            await on.act('strike_off');
            await on.elapsed(6 * rate_hires_js_1.DAY);
            strict_1.default.deepEqual(await f.press(on), {
                mooring_rate: [50000],
                upkeep: [5000],
            });
            await on.issue();
            await on.elapsed(22 * rate_hires_js_1.DAY);
            await on.act('take_up_again');
            await on.elapsed(28 * rate_hires_js_1.DAY);
            // Six days more; the second ten days lay wholly in between.
            strict_1.default.deepEqual(await f.press(on), {
                mooring_rate: [50000, 60000],
                upkeep: [5000],
            });
            strict_1.default.ok((0, rate_hires_js_1.words)(await on.get()).includes('Not charged from 9 May 2026, 10:00 to 26 May 2026, 10:00, while it was cancelled.'));
            await on.elapsed(30 * rate_hires_js_1.DAY);
            strict_1.default.deepEqual(await f.press(on), {
                mooring_rate: [50000, 60000],
                upkeep: [5000, 5000],
            });
            // An issued bill stands: it is not struck off before that is void,
            // and then the days until now are billed once more, and no other.
            await strict_1.default.rejects(on.act('strike_off'), /void it, or credit each of its lines in full first/u);
            await on.voidInvoice((await f.standing(on))[0].invoice);
            await on.act('strike_off');
            await on.elapsed(90 * rate_hires_js_1.DAY);
            const all = await f.press(on);
            strict_1.default.equal(all.mooring_rate.reduce((sum, cents) => sum + cents, 0), 
            // Five days, six and two.
            130000);
            strict_1.default.deepEqual(all.upkeep, [5000, 5000]);
        });
        await t.test('two presses at one moment: once', async () => {
            const on = await f.taken(cancelled_charges_js_1.MOORINGS, AGREED, 90);
            await on.elapsed(5 * rate_hires_js_1.DAY);
            await on.act('strike_off');
            await on.elapsed(40 * rate_hires_js_1.DAY);
            const both = [await on.prepare(), await on.prepare()];
            await Promise.all(both.map(({ press }) => press()));
            strict_1.default.deepEqual(await f.stands(on), {
                mooring_rate: [50000],
                upkeep: [5000],
            });
        });
        await t.test('a bill seen before the striking off is not made after it', async () => {
            const on = await f.taken(cancelled_charges_js_1.MOORINGS, AGREED, 90);
            await on.elapsed(28 * rate_hires_js_1.DAY);
            const seen = await on.prepare();
            await on.act('strike_off');
            strict_1.default.doesNotMatch(await seen.press(), /Generate charges: done/u);
            strict_1.default.deepEqual(await f.stands(on), {});
            strict_1.default.deepEqual(await f.press(on), {
                mooring_rate: [280000],
                upkeep: [5000, 5000, 5000],
            });
        });
        t.diagnostic(await (0, rate_hires_js_1.databaseSize)(w.pool));
    }, { onTestClock: true, credits: true, more: (0, cancelled_charges_js_1.design)(TYPES) });
});
