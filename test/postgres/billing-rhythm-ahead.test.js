"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-611 (estimate 400 s)
/**
 * RHYTHM-CUSTOMER-1 on PostgreSQL: a customer who is billed ahead, on the same
 * kind of hire as one who is not. 90.00 a day, 330.00 a week, 840.00 for 28
 * days. Time ahead that was not used is given back by the one button, also when
 * the hire is not billed ahead any more.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const proof_hire_designs_js_1 = require("../helpers/proof-hire-designs.js");
const proof_hire_price_js_1 = require("../helpers/proof-hire-price.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const rhythm_hires_js_1 = require("../helpers/rhythm-hires.js");
const [START, END] = ['2027-06-01T00:00', '2027-08-01T00:00'];
(0, node_test_1.default)('billed ahead as the customer says', { timeout: 1_200_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('billing-rhythm-ahead', rhythm_hires_js_1.RHYTHM_AHEAD_STEPS, async (w) => {
        await w.books();
        await (0, rhythm_hires_js_1.historyOnTheClock)(w);
        await w.clock('2027-05-01T09:00');
        const h = (0, proof_hire_price_js_1.hires)(w);
        const [elm, fir] = [await w.party('Elm'), await w.party('Fir')];
        await (0, rhythm_hires_js_1.says)(w, 'party', elm, { days: 28, ahead: true });
        await (0, rhythm_hires_js_1.says)(w, 'party', fir, { days: 28 });
        const publish = await h.priced(rhythm_hires_js_1.HIRE, fir, proof_hire_designs_js_1.STANDARD);
        strict_1.default.ok(publish);
        // The fee once at the start has a price of nothing, so only time is billed.
        const holder = await h.hire(rhythm_hires_js_1.HIRE, fir, '2026-05-01T09:00', '2026-05-02T09:00');
        await w.publish(rhythm_hires_js_1.HIRE.local, holder.id, 'Delivery', { price: '0' });
        const out = async (customer) => {
            await w.clock('2027-05-20T09:00');
            const one = await h.hire(rhythm_hires_js_1.HIRE, customer, START, END);
            await one.book();
            await one.out();
            return one;
        };
        const time = async (one) => (await w.charges(one.id))
            .filter((c) => c.component !== 'delivery')
            .map((c) => (Number(c.cents) / 100).toFixed(2));
        const billed = async (one, moment, stand) => {
            await w.clock(moment);
            strict_1.default.equal(await one.generate(), 'succeeded');
            strict_1.default.deepEqual(await time(one), stand, moment);
        };
        const button = w.authored().documentGenerations.find((g) => g.target.kind === 'unusedTime');
        const giveBack = async (id) => w.tried(String(button.operationId).split(':operation.')[1], await w.onRecord(rhythm_hires_js_1.HIRE.local, id));
        const credited = async () => {
            const credits = await w.world.list('northstar.app:query.custom_hire_credit_list');
            const lines = await Promise.all(credits.map((c) => w.linesOf('custom_hire_credit', c.recordId)));
            return lines
                .flat()
                .map(({ values }) => Number(values['northstar.app:field.custom_hire_credit_lines_amount']));
        };
        await t.test('Elm ahead, Fir after: the same 2,010.00', async () => {
            const a = await out(elm);
            await billed(a, '2027-06-01T01:00', ['840.00']);
            await billed(a, '2027-06-28T23:00', ['840.00']);
            await w.clock('2027-06-29T00:00');
            await a.issue('2027-06-28');
            await billed(a, '2027-06-29T01:00', ['840.00', '840.00']);
            await w.clock('2027-07-27T00:00');
            await a.issue('2027-07-26');
            await billed(a, '2027-07-27T01:00', ['840.00', '840.00', '330.00']);
            await a.back(END);
            await billed(a, END, ['840.00', '840.00', '330.00']);
            const b = await out(fir);
            await billed(b, '2027-06-01T01:00', []);
            await billed(b, '2027-06-29T00:00', ['840.00']);
        });
        await t.test('back early: what was not used is given back once', async () => {
            const a = await out(elm);
            await billed(a, '2027-06-01T01:00', ['840.00']);
            await w.clock('2027-06-29T00:00');
            await a.issue('2027-06-28');
            await billed(a, '2027-06-29T01:00', ['840.00', '840.00']);
            await w.clock('2027-07-27T00:00');
            await a.issue('2027-07-26');
            // Back at that moment; it was billed for 56 days and costs 56.
            await a.back('2027-07-27T00:00');
            await billed(a, '2027-07-27T01:00', ['840.00', '840.00']);
            strict_1.default.deepEqual(await credited(), []);
        });
        await t.test('not billed ahead any more, and ahead again', async () => {
            const a = await out(elm);
            await billed(a, '2027-06-01T01:00', ['840.00']);
            await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, a.id, { days: 28 });
            // Its draft for days to come is not due now: it comes off.
            await billed(a, '2027-06-01T02:00', []);
            await billed(a, '2027-06-29T00:00', ['840.00']);
            await a.issue('2027-06-28');
            // Ahead from now on: the period that runs is due at once.
            await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, a.id, { ahead: true });
            await billed(a, '2027-06-30T00:00', ['840.00', '840.00']);
            await w.clock((0, proof_hire_price_js_1.later)(START, 57));
            await a.issue('2027-07-26');
            // After its end nobody is billed ahead; one period is open.
            await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, a.id, { ahead: false });
            await billed(a, '2027-07-29T00:00', ['840.00', '840.00']);
            await a.back(END);
            await billed(a, END, ['840.00', '840.00', '330.00']);
            strict_1.default.deepEqual(await credited(), []);
        });
        await t.test('written down late: 90.00 back, also when it is not billed ahead now', async () => {
            await w.clock('2027-05-01T09:00');
            const oak = await w.party('Oak');
            // Each 3 days ahead: 270.00. Back after one day and a bit: 180.00.
            await (0, rhythm_hires_js_1.says)(w, 'party', oak, { days: 3, ahead: true });
            for (const [k, now] of [{}, { days: 3, ahead: false }].entries()) {
                const a = await out(oak);
                await billed(a, '2027-06-01T01:00', ['270.00']);
                await w.clock('2027-06-04T00:00');
                await a.issue('2027-06-03');
                if (Object.keys(now).length)
                    await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, a.id, now);
                await a.lateBack('2027-06-02T12:00');
                strict_1.default.equal(await giveBack(a.id), 'succeeded');
                strict_1.default.deepEqual(await credited(), Array(k + 1).fill(90));
                await billed(a, '2027-06-04T01:00', ['270.00']);
            }
        });
        /** What the button gives back for one hire, by a press of its own. */
        const givenBack = async (one) => {
            const all = async () => (await credited()).reduce((sum, amount) => sum + amount, 0);
            const before = await all();
            strict_1.default.equal(await giveBack(one.id), 'succeeded');
            return (await all()) - before;
        };
        /** Billed 840.00 ahead on the first day, issued when it has passed. */
        const issuedAhead = async () => {
            const one = await out(elm);
            await billed(one, '2027-06-01T01:00', ['840.00']);
            await w.clock('2027-06-29T00:00');
            await one.issue('2027-06-28');
            return one;
        };
        await t.test('back after 10 days: 240.00 given back, whatever is said since', async () => {
            const plain = await issuedAhead();
            await plain.lateBack('2027-06-11T00:00');
            strict_1.default.equal(await givenBack(plain), 240);
            const done = await issuedAhead();
            await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, done.id, { done: true });
            await done.lateBack('2027-06-11T00:00');
            strict_1.default.equal(await givenBack(done), 240);
            // No day is billed again, and the open draft is not made twice.
            await billed(done, '2027-06-29T01:00', ['840.00']);
            strict_1.default.match(await giveBack(done.id), /takes these invoice lines back already/u);
            // Said while the bill was a draft: the draft goes, 600.00 stands once.
            const early = await out(elm);
            await billed(early, '2027-06-01T01:00', ['840.00']);
            await w.clock('2027-06-05T00:00');
            await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, early.id, { done: true });
            await billed(early, '2027-06-05T01:00', []);
            await early.back('2027-06-11T00:00');
            await billed(early, '2027-06-11T01:00', ['600.00']);
        });
        await t.test('every 7 days since, back after 10 days: 240.00, not what 7 days cost less', async () => {
            const weekly = await issuedAhead();
            await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, weekly.id, { days: 7, ahead: false });
            await weekly.lateBack('2027-06-11T00:00');
            strict_1.default.equal(await givenBack(weekly), 240);
            await billed(weekly, '2027-06-29T01:00', ['840.00']);
            await billed(weekly, '2027-06-29T01:00', ['840.00']);
        });
        await t.test('ahead, then by the month, ahead or not', async () => {
            const after = await issuedAhead();
            await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, after.id, { day: 31 });
            await billed(after, '2027-06-29T01:00', ['840.00']);
            await billed(after, '2027-07-01T00:00', ['840.00', '180.00']);
            await after.issue('2027-06-30');
            await after.back(END);
            await billed(after, END, ['840.00', '180.00', '990.00']);
            const ahead = await issuedAhead();
            await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, ahead.id, { day: 31, ahead: true });
            await billed(ahead, '2027-06-29T01:00', ['840.00', '180.00']);
            await w.clock('2027-07-01T00:00');
            await ahead.issue('2027-06-30');
            await billed(ahead, '2027-07-01T01:00', ['840.00', '180.00', '990.00']);
            await ahead.back(END);
            await billed(ahead, END, ['840.00', '180.00', '990.00']);
            // Billed after its time until now, and ahead from here on.
            const turned = await out(fir);
            await billed(turned, '2027-06-29T00:00', ['840.00']);
            await turned.issue('2027-06-28');
            await w.clock('2027-07-10T09:00');
            await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, turned.id, { day: 31, ahead: true });
            await billed(turned, '2027-07-10T09:05', ['840.00', '1170.00']);
            await turned.back(END);
            await billed(turned, END, ['840.00', '1170.00']);
        });
    });
});
