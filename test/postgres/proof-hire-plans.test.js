"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-498 (estimate 267 s)
/**
 * PROOF-1, SCENARIOS-HIRE.md S7, S9 to S13: a customer's own price, parts of a
 * period, a monthly price by calendar days, percentages, and a bill as soon as
 * the 28-day price is reached.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const proof_hire_price_js_1 = require("../helpers/proof-hire-price.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const REACHED = (0, proof_hire_price_js_1.hireType)('Reached hires', { schedule: 'days28Reached' });
const PARTS = (0, proof_hire_price_js_1.planned)('Part hires', proof_hire_price_js_1.PLANS.parts);
const MONTHLY = (0, proof_hire_price_js_1.planned)('Calendar hires', proof_hire_price_js_1.PLANS.monthly);
const MONTH_TIME = (0, proof_hire_price_js_1.planned)('Month time hires', proof_hire_price_js_1.PLANS.monthTime);
const SHARES = (0, proof_hire_price_js_1.planned)('Percent hires', proof_hire_price_js_1.PLANS.shares);
const DISCOUNT = (0, proof_hire_price_js_1.planned)('Discount hires', proof_hire_price_js_1.PLANS.discount);
const TYPES = [REACHED, PARTS, MONTHLY, MONTH_TIME, SHARES, DISCOUNT];
const JUNE = '2027-06-01T09:00';
const from = (0, proof_world_js_1.at)(JUNE);
(0, node_test_1.default)('hires, other prices', { timeout: 900_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('proof-hire-plans', (0, proof_hire_price_js_1.hireSteps)(TYPES), async (w) => {
        await w.books();
        const h = (0, proof_hire_price_js_1.hires)(w);
        const alder = await w.party('Alder');
        const birk = await w.party('Birk');
        const cedar = await w.party('Cedar');
        const reached = await h.priced(REACHED, alder, proof_hire_price_js_1.STANDARD);
        await h.priced(PARTS, alder, {
            week: '350',
            fourWeek: '980',
            least: '350',
        });
        await h.priced(MONTHLY, alder, { month: '930' });
        await h.priced(MONTH_TIME, alder, { month: '930' });
        const shares = await h.priced(SHARES, alder, {
            ...proof_hire_price_js_1.STANDARD,
            protection: '8',
            environment: '3',
        });
        const discount = await h.priced(DISCOUNT, alder, { ...proof_hire_price_js_1.STANDARD, off: '0' });
        /** The charge of one whole hire of some days. */
        const cost = async (type, customer, days, starts = JUNE) => {
            const one = await h.whole(type, customer, starts, (0, proof_hire_price_js_1.later)(starts, days));
            strict_1.default.equal(await one.generate(), 'succeeded');
            return one;
        };
        await t.test("S7 a customer's own price, and its end", async () => {
            await reached({ day: '80' }, { customer: birk });
            const before = await cost(REACHED, birk, 3);
            strict_1.default.deepEqual(await before.amounts(), ['240.00']);
            strict_1.default.deepEqual(await (await cost(REACHED, alder, 3)).amounts(), [
                '270.00',
            ]);
            await before.issue('2027-06-04');
            // Undo: the own price ends; the next hire takes the ordinary one.
            await reached({ day: '80' }, {
                customer: birk,
                from: '2027-06-10T06:00:00.000Z',
                until: '2027-06-10T06:00:01.000Z',
            });
            const next = await cost(REACHED, birk, 3, '2027-06-12T09:00');
            strict_1.default.deepEqual(await next.amounts(), ['270.00']);
            await h.billed(before, ['240.00']);
        });
        await t.test('S10 part of a period, no day price', async () => {
            for (const [days, charged] of [
                [3, '350.00'],
                [9, '450.00'],
                [30, '1080.00'],
            ])
                strict_1.default.deepEqual(await (await cost(PARTS, alder, days)).amounts(), [
                    charged,
                ]);
        });
        // The owner decided it on 25 December 2026: a share goes by started days.
        await t.test('S10 8 days and 12 hours are 9 days: 450.00', async () => {
            strict_1.default.deepEqual(await (await cost(PARTS, alder, 8.5)).amounts(), [
                '450.00',
            ]);
        });
        await t.test('S11 a monthly price by calendar days', async () => {
            const one = await h.hire(MONTHLY, alder, '2027-06-11T00:00', '2027-08-01T00:00');
            await one.book();
            await one.out();
            await w.clock('2027-07-01T08:00');
            await h.billed(one, ['620.00']);
            await one.issue('2027-06-30');
            await one.back('2027-08-01T00:00');
            await h.billed(one, ['620.00', '930.00']);
            const july = await one.issue('2027-07-31');
            strict_1.default.equal(await w.voided(proof_hire_price_js_1.INVOICE, july), 'succeeded');
            await h.billed(one, ['620.00', '930.00']);
            await h.billed(one, ['620.00', '930.00'], 'pressed again');
        });
        // The owner decided it on 25 December 2026: a month goes by the calendar.
        await t.test('S11, set up as a price per month for the time used: 620.00 and 930.00', async () => {
            const one = await h.hire(MONTH_TIME, alder, '2027-06-11T00:00', '2027-08-01T00:00');
            await one.book();
            await one.out();
            await w.clock('2027-07-01T08:00');
            await h.billed(one, ['620.00']);
            await one.issue('2027-06-30');
            await one.back('2027-08-01T00:00');
            await h.billed(one, ['620.00', '930.00']);
        });
        await t.test('S12 percentages on the rent', async () => {
            await shares({ protection: '5' }, { customer: birk });
            await shares({ protection: '0' }, { customer: cedar });
            const lines = async (one) => (await w.charges(one.id)).map((c) => [c.component, c.cents]);
            const first = await cost(SHARES, alder, 10);
            const billed = [
                ['environment', '1800'],
                ['protection', '4800'],
                ['rent', '60000'],
            ];
            strict_1.default.deepEqual(await lines(first), billed);
            strict_1.default.deepEqual(await lines(await cost(SHARES, birk, 10)), [
                ['environment', '1800'],
                ['protection', '3000'],
                ['rent', '60000'],
            ]);
            // None is no line, not a line of 0.00.
            strict_1.default.deepEqual(await lines(await cost(SHARES, cedar, 10)), [
                ['environment', '1800'],
                ['rent', '60000'],
            ]);
            const invoice = await first.issue('2027-06-11');
            await shares({ protection: '10' }, { customer: alder, from: '2027-06-15T06:00:00.000Z' });
            strict_1.default.equal(await first.generate(), 'succeeded');
            strict_1.default.deepEqual(await lines(first), billed);
            // Undo: void and bill again, 666.00 once.
            strict_1.default.equal(await w.voided(proof_hire_price_js_1.INVOICE, invoice), 'succeeded');
            strict_1.default.deepEqual(await lines(first), []);
            for (let press = 0; press < 2; press += 1)
                strict_1.default.equal(await first.generate(), 'succeeded');
            strict_1.default.deepEqual(await lines(first), billed);
        });
        await t.test('S13 billed as soon as the 28-day price is reached, the rent alone', async () => {
            const p1 = await h.hire(REACHED, alder, JUNE, (0, proof_hire_price_js_1.later)(JUNE, 28));
            await p1.book();
            await p1.out();
            await w.clock(from + 15 * proof_world_js_1.DAY);
            await h.billed(p1, [], 'due before day 16');
            await w.clock(from + 15 * proof_world_js_1.DAY + 60_000);
            await h.billed(p1, ['840.00']);
            const first = await p1.issue('2027-06-16');
            await p1.back((0, proof_hire_price_js_1.later)(JUNE, 20));
            await h.billed(p1, ['840.00'], 'back on day 20');
            // Undo: voided, and billed again only because a person asks.
            strict_1.default.equal(await w.voided(proof_hire_price_js_1.INVOICE, first), 'succeeded');
            strict_1.default.deepEqual(await p1.amounts(), []);
            await h.billed(p1, ['840.00']);
            await h.billed(p1, ['840.00'], 'pressed again');
            const p2 = await h.hire(REACHED, alder, JUNE, (0, proof_hire_price_js_1.later)(JUNE, 30));
            await p2.book();
            await p2.out();
            await w.clock(from + 16 * proof_world_js_1.DAY);
            await h.billed(p2, ['840.00']);
            await p2.issue('2027-06-17');
            await p2.back((0, proof_hire_price_js_1.later)(JUNE, 30));
            await h.billed(p2, ['840.00', '180.00']);
        });
        await t.test('S13 percentages beside a bill at the reached price can be set up (FEE-28-1, whose own tests hold the amounts)', () => {
            const both = (0, proof_hire_price_js_1.planned)('Both hires', {
                ...proof_hire_price_js_1.PLANS.shares,
                schedule: { kind: 'fixedDays', days: 28, orWhen: 'priceReached' },
            });
            strict_1.default.doesNotThrow(() => (0, three_in_one_setup_js_1.composeSteps)((0, proof_hire_price_js_1.hireSteps)([REACHED, both])));
        });
        await t.test("S9 a discount written in the price rule is the customer's: both hires of Alder 510.00; one hire's own is in proof2-hire-money (PRICE-KIND-1)", async () => {
            await discount({ off: '15' }, { customer: alder });
            const amounts = async (customer) => (await cost(DISCOUNT, customer, 10)).amounts();
            strict_1.default.deepEqual(await amounts(alder), ['510.00']);
            strict_1.default.deepEqual(await amounts(alder), ['510.00']);
            strict_1.default.deepEqual(await amounts(birk), ['600.00']);
        });
    });
});
