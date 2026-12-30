"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-613 (estimate 400 s)
/**
 * RHYTHM-CUSTOMER-1 on PostgreSQL, through the product alone: Birch is billed
 * every month through its last day, Cedar each 28 days, whoever says nothing as
 * the company bills, all on one kind of hire. 90.00 a day, 330.00 a week,
 * 840.00 for 28 days; 1 June to 1 August is 2,010.00 under every rhythm.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const proof_hire_price_js_1 = require("../helpers/proof-hire-price.js");
const proof_hire_designs_js_1 = require("../helpers/proof-hire-designs.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const rhythm_hires_js_1 = require("../helpers/rhythm-hires.js");
const [START, END] = ['2027-06-01T00:00', '2027-08-01T00:00'];
(0, node_test_1.default)('one kind of hire, each customer’s rhythm', { timeout: 1_200_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('billing-rhythm', rhythm_hires_js_1.RHYTHM_STEPS, async (w) => {
        await w.books();
        await (0, rhythm_hires_js_1.historyOnTheClock)(w);
        await w.clock('2027-05-01T09:00');
        const h = (0, proof_hire_price_js_1.hires)(w);
        const [birch, cedar, dune] = [
            await w.party('Birch'),
            await w.party('Cedar'),
            await w.party('Dune'),
        ];
        await (0, rhythm_hires_js_1.says)(w, 'party', birch, { day: 31 });
        await (0, rhythm_hires_js_1.says)(w, 'party', cedar, { days: 28 });
        await h.priced(rhythm_hires_js_1.HIRE, dune, proof_hire_designs_js_1.STANDARD);
        const customer = async (name, what) => {
            await w.clock('2027-05-01T09:00');
            const id = await w.party(name);
            await (0, rhythm_hires_js_1.says)(w, 'party', id, what);
            return id;
        };
        const out = async (customer) => {
            await w.clock('2027-05-20T09:00');
            const one = await h.hire(rhythm_hires_js_1.HIRE, customer, START, END);
            await one.book();
            await one.out();
            return one;
        };
        /** Pressed, and issued, at each moment: what stands billed after it. */
        const run = async (one, bills) => {
            for (const [moment, stand] of bills) {
                if (moment === END)
                    await one.back(moment);
                else
                    await w.clock(moment);
                const before = (await one.amounts()).length;
                // One press bills one period.
                for (let left = stand.length - before; left > 1; left--)
                    strict_1.default.equal(await one.generate(), 'succeeded');
                await h.billed(one, stand, `at ${moment}`);
                if (stand.length > before)
                    await one.issue((0, proof_hire_price_js_1.later)(moment, -0.5).slice(0, 10));
            }
            // Pressed again, twice at once: nothing more.
            await Promise.all([one.generate(), one.generate()]);
            strict_1.default.deepEqual(await one.amounts(), bills.at(-1)[1]);
        };
        await t.test('Birch by the month, Cedar each 28 days, Dune as the company', async () => {
            await run(await out(birch), [
                ['2027-06-29T00:00', []],
                ['2027-07-01T00:00', ['1020.00']],
                [END, ['1020.00', '990.00']],
            ]);
            await run(await out(cedar), [
                // The company's own 28 days: also as soon as they are cheapest.
                ['2027-06-16T00:00', []],
                ['2027-06-17T00:00', ['840.00']],
                ['2027-07-27T00:00', ['840.00', '840.00']],
                [END, ['840.00', '840.00', '330.00']],
            ]);
            // The company's own rule stays: billed as soon as 28 days are cheapest.
            await run(await out(dune), [
                ['2027-06-17T00:00', ['840.00']],
                ['2027-07-01T00:00', ['840.00']],
                [END, ['840.00', '840.00', '330.00']],
            ]);
        });
        await t.test('the page and the press say whose rhythm it is', async () => {
            const one = await out(cedar);
            await w.clock('2027-06-29T00:00');
            strict_1.default.match(await one.page(), /Billed every 28 days, as the Customer says\./u);
            const other = await out(dune);
            await w.clock('2027-06-17T00:00');
            strict_1.default.doesNotMatch(await other.page(), /as the Customer says/u);
        });
        await t.test('a customer who changes: a running hire keeps what was agreed', async () => {
            const pine = await customer('Pine', { days: 28 });
            await w.clock('2027-05-20T10:00');
            // Written down before the change, and agreed after it.
            const quoted = await h.hire(rhythm_hires_js_1.HIRE, pine, '2027-06-02T00:00', END);
            const running = await h.hire(rhythm_hires_js_1.HIRE, pine, START, END);
            await running.book();
            await w.clock('2027-05-31T12:00');
            await (0, rhythm_hires_js_1.says)(w, 'party', pine, { days: null, day: 31 });
            await quoted.book();
            await running.out();
            await quoted.out();
            await run(quoted, [
                ['2027-06-30T00:00', []],
                ['2027-07-01T00:00', ['930.00']],
            ]);
            await run(running, [
                ['2027-06-29T00:00', ['840.00']],
                [END, ['840.00', '840.00', '330.00']],
            ]);
        });
        await t.test('typed on a running hire: no day twice, none left out', async () => {
            const a = await out(cedar);
            await run(a, [['2027-06-29T00:00', ['840.00']]]);
            await w.clock('2027-07-10T09:00');
            await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, a.id, { day: 31 });
            await run(a, [
                ['2027-07-10T09:05', ['840.00', '180.00']],
                [END, ['840.00', '180.00', '990.00']],
            ]);
            const b = await out(birch);
            await run(b, [['2027-07-01T00:00', ['1020.00']]]);
            await w.clock('2027-07-10T09:00');
            await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, b.id, { days: 28 });
            await run(b, [
                ['2027-07-10T09:05', ['1020.00']],
                ['2027-07-27T00:00', ['1020.00', '660.00']],
                [END, ['1020.00', '660.00', '330.00']],
            ]);
            const c = await out(cedar);
            await run(c, [['2027-06-29T00:00', ['840.00']]]);
            await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, c.id, { done: true });
            await run(c, [
                ['2027-07-27T00:00', ['840.00']],
                [END, ['840.00', '1170.00']],
            ]);
        });
        await t.test('a draft made under the old rhythm is made anew', async () => {
            const one = await out(cedar);
            await w.clock('2027-06-29T00:00');
            await h.billed(one, ['840.00']);
            await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, one.id, { day: 31 });
            await w.clock('2027-07-01T00:00');
            await h.billed(one, ['1020.00']);
            await one.issue('2027-06-30');
            await run(one, [[END, ['1020.00', '990.00']]]);
        });
        await t.test('two answers on one record are refused by its name', async () => {
            const one = await out(cedar);
            await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, one.id, { days: 14, day: 31 });
            await w.clock('2027-07-10T09:00');
            const refused = await one.generate();
            strict_1.default.match(refused, /The Hires says more than one thing/u);
            strict_1.default.deepEqual(await one.amounts(), []);
            await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, one.id, { days: null });
            await h.billed(one, ['1020.00']);
        });
        await t.test('billed early by the company, then by the month: 180.00 and 990.00', async () => {
            const one = await out(dune);
            await run(one, [['2027-06-17T00:00', ['840.00']]]);
            await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, one.id, { day: 31 });
            await run(one, [
                ['2027-06-29T00:00', ['840.00']],
                ['2027-07-01T00:00', ['840.00', '180.00']],
                [END, ['840.00', '180.00', '990.00']],
            ]);
        });
        await t.test('an agreement without a booking keeps what counted when it was made', async () => {
            const larch = await customer('Larch', { day: 31 });
            await h.priced(rhythm_hires_js_1.STORE, larch, proof_hire_designs_js_1.STANDARD);
            const made = async (moment) => {
                await w.clock(moment);
                return h.hire(rhythm_hires_js_1.STORE, larch, START, END);
            };
            const first = await made('2027-05-20T09:00');
            await w.clock('2027-05-25T09:00');
            await (0, rhythm_hires_js_1.says)(w, 'party', larch, { day: null, days: 28 });
            const second = await made('2027-05-26T09:00');
            const bills = async (one, moment) => {
                await w.clock(moment);
                strict_1.default.equal(await one.generate(), 'succeeded');
                return one.amounts();
            };
            strict_1.default.deepEqual(await bills(first, '2027-06-29T00:00'), []);
            strict_1.default.deepEqual(await bills(second, '2027-06-29T00:00'), ['840.00']);
            strict_1.default.deepEqual(await bills(first, '2027-07-01T00:00'), ['1020.00']);
            strict_1.default.deepEqual(await bills(first, END), ['1020.00', '990.00']);
        });
    });
});
