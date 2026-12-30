"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-614 (estimate 400 s)
/**
 * BATCH-275: what the joined pieces come to together, how often a hire is billed.
 * Two companies, each on a database of its own. Hires are a test case only
 * (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const proof_world_js_1 = require("../helpers/proof-world.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const proof_hire_price_js_1 = require("../helpers/proof-hire-price.js");
const proof_hire_designs_js_1 = require("../helpers/proof-hire-designs.js");
const credit_frees_world_js_1 = require("../helpers/credit-frees-world.js");
const rhythm_hires_js_1 = require("../helpers/rhythm-hires.js");
/**
 * BATCH-275: a price per month by the calendar (PRICE-DAYS-1) billed as each
 * customer says (RHYTHM-CUSTOMER-1). 930.00 a month, 11 June to 1 August: 20 of
 * 30 days, 620.00, and a whole July, 930.00, are 1,550.00 under every rhythm,
 * and every bill tells the days it charges.
 */
{
    const [START, END] = ['2027-06-11T00:00', '2027-08-01T00:00'];
    const STEPS = rhythm_hires_js_1.RHYTHM_STEPS.map((step) => step.name === `${rhythm_hires_js_1.HIRE.label}: price rule`
        ? {
            ...step,
            draft: (authored) => (0, index_js_1.draftPriceRule)(authored, (0, rhythm_hires_js_1.ruleChoice)({
                unit: 'month',
                also: [],
                schedule: 'calendarMonth',
                invoice: { newLabel: 'Hire invoice', prefix: 'HI' },
            })),
        }
        : step);
    const JUNE = 'June 11 to 30: 20 of 30 days of 930.00 = 620.00';
    const JULY = 'July 1 to 31: 31 of 31 days of 930.00 = 930.00';
    (0, node_test_1.default)('930.00 a month: 1,550.00 in all, however often it is billed', { timeout: 1_200_000 }, async (t) => {
        await (0, proof_world_js_1.withProofWorld)('batch-275-month-rhythm', STEPS, async (w) => {
            await w.books();
            await (0, rhythm_hires_js_1.historyOnTheClock)(w);
            await w.clock('2027-05-01T09:00');
            const h = (0, proof_hire_price_js_1.hires)(w);
            const customer = async (name, what) => {
                await w.clock('2027-05-01T09:00');
                const id = await w.party(name);
                await (0, rhythm_hires_js_1.says)(w, 'party', id, what);
                return id;
            };
            await h.priced(rhythm_hires_js_1.HIRE, await w.party('Prices'), { price: '930' });
            /** What the lines of its bills say, in their order. */
            const reasons = async (one) => {
                const said = [];
                for (const charge of await w.charges(one.id)) {
                    const line = (await w.linesOf(proof_hire_designs_js_1.INVOICE, charge.invoice)).find(({ recordId }) => recordId === charge.line);
                    said.push(Object.values(line.values)
                        .map(String)
                        .find((v) => v.includes(' days of ')) ?? 'no days');
                }
                return said;
            };
            /** Out on 11 June, billed and issued at each moment, back on 1 August. */
            const billed = async (who, bills) => {
                await w.clock('2027-05-20T09:00');
                const one = await h.hire(rhythm_hires_js_1.HIRE, who, START, END);
                await one.book();
                await one.out();
                for (const [moment, stand] of bills) {
                    if (moment === END)
                        await one.back(moment);
                    else
                        await w.clock(moment);
                    const before = (await one.amounts()).length;
                    await h.billed(one, stand, `at ${moment}`);
                    if (stand.length > before)
                        await one.issue((0, proof_hire_price_js_1.later)(moment, -0.5).slice(0, 10));
                }
                await one.generate();
                const amounts = await one.amounts();
                strict_1.default.deepEqual(amounts, bills.at(-1)[1], 'nothing more to bill');
                strict_1.default.equal(amounts.reduce((sum, amount) => sum + Number(amount), 0), 1550);
                return one;
            };
            await t.test('by the month: 620.00 and 930.00', async () => {
                const one = await billed(await customer('Birch', { day: 31 }), [
                    ['2027-06-30T00:00', []],
                    ['2027-07-01T00:00', ['620.00']],
                    [END, ['620.00', '930.00']],
                ]);
                strict_1.default.deepEqual(await reasons(one), [`${JUNE}.`, `${JULY}.`]);
            });
            await t.test('every 28 days: 860.00 and 690.00', async () => {
                const one = await billed(await customer('Cedar', { days: 28 }), [
                    ['2027-07-08T00:00', []],
                    ['2027-07-09T00:00', ['860.00']],
                    [END, ['860.00', '690.00']],
                ]);
                const [first, second] = await reasons(one);
                strict_1.default.ok(first.startsWith(`${JUNE}; `), first);
                strict_1.default.match(first, /July 1 to 8: 8 of 31 days of 930\.00 = 240\.00/u);
                strict_1.default.match(second, /31 of 31 days of 930\.00/u);
            });
            await t.test('once, when it is done: 1,550.00', async () => {
                const one = await billed(await customer('Elm', { done: true }), [
                    ['2027-07-09T00:00', []],
                    [END, ['1550.00']],
                ]);
                strict_1.default.deepEqual(await reasons(one), [`${JUNE}; ${JULY}.`]);
            });
            await t.test('through the 15th of each month: 155.00, 915.00 and 480.00', async () => {
                const one = await billed(await customer('Fir', { day: 15 }), [
                    ['2027-06-16T00:00', ['155.00']],
                    ['2027-07-16T00:00', ['155.00', '915.00']],
                    [END, ['155.00', '915.00', '480.00']],
                ]);
                for (const said of await reasons(one))
                    strict_1.default.match(said, / of 3[01] days of 930\.00/u);
            });
            await t.test('changed on the running hire: no day twice, none left out', async () => {
                const who = await customer('Oak', { days: 28 });
                await w.clock('2027-05-20T09:00');
                const one = await h.hire(rhythm_hires_js_1.HIRE, who, START, END);
                await one.book();
                await one.out();
                await w.clock('2027-07-09T00:00');
                await h.billed(one, ['860.00']);
                await one.issue('2027-07-08');
                await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, one.id, { day: 31 });
                await one.back(END);
                await h.billed(one, ['860.00', '690.00']);
            });
        });
    });
}
/**
 * A bill credited whole and freed (CREDIT-FREES-1), then billed again under
 * another rhythm (RHYTHM-CUSTOMER-1). 90.00 a day, 330.00 a week, 840.00 for 28
 * days: 1 June to 1 August is 2,010.00, whatever was credited and whichever
 * rhythm bills it again: no day twice, none left out.
 */
{
    const CREDIT = 'custom_hire_credit';
    const END = '2027-08-01T00:00';
    /** Hires of one customer, with an invoice, its credit note and a price. */
    const company = async (w, price, start) => {
        await w.books();
        await (0, rhythm_hires_js_1.historyOnTheClock)(w);
        await w.clock('2027-05-01T09:00');
        const h = (0, proof_hire_price_js_1.hires)(w);
        const cedar = await w.party('Cedar');
        await (0, rhythm_hires_js_1.says)(w, 'party', cedar, { days: 28 });
        await h.priced(rhythm_hires_js_1.HIRE, cedar, price);
        // The fee once at the start has a price of nothing: only time counts.
        const holder = await h.hire(rhythm_hires_js_1.HIRE, cedar, '2026-05-01T09:00', '2026-05-02T09:00');
        await w.publish(rhythm_hires_js_1.HIRE.local, holder.id, 'Delivery', { price: '0' });
        const { issued } = (0, credit_frees_world_js_1.answering)(w.app.runtime, CREDIT);
        const out = async () => {
            await w.clock('2027-05-20T09:00');
            const one = await h.hire(rhythm_hires_js_1.HIRE, cedar, start, END);
            await one.book();
            await one.out();
            return one;
        };
        /** The live charges for time, in their order. */
        const time = async (one) => (await w.charges(one.id)).filter((c) => c.component !== 'delivery');
        const stands = async (one, expected) => strict_1.default.deepEqual((await time(one)).map((c) => (Number(c.cents) / 100).toFixed(2)), expected);
        const billed = async (one, expected) => {
            strict_1.default.equal(await one.generate(), 'succeeded');
            await stands(one, expected);
        };
        /** The bill of this charge, credited whole: "Bill it again". */
        const credited = async (charge, day, which = 0) => {
            const { invoice, line, cents } = (await w.charges(charge)).filter((c) => c.component !== 'delivery')[which];
            const id = await w.create(CREDIT, { name: 'Wrong', currency: 'CAD', document_date: day }, { customer: cedar, invoice });
            await w.create(`${CREDIT}_lines`, { line_number: '1', amount: String(Number(cents) / 100) }, { parent: id, invoice_line: line });
            await issued(id, 'bill');
            return id;
        };
        const voidCredit = async (id) => w.press(`${CREDIT}_action_void`, await w.onRecord(CREDIT, id, {})).then(() => 'done', (error) => error.sentence ?? error.message);
        return { out, billed, stands, time, credited, voidCredit };
    };
    (0, node_test_1.default)('credited whole, billed again in another rhythm: 2,010.00', { timeout: 1_200_000 }, async (t) => {
        await (0, proof_world_js_1.withProofWorld)('batch-275-freed-rhythm', rhythm_hires_js_1.RHYTHM_AHEAD_STEPS, async (w) => {
            const { out, billed, stands, time, credited, voidCredit } = await company(w, proof_hire_designs_js_1.STANDARD, '2027-06-01T00:00');
            await t.test('the only bill, then by the month: 1,020.00 and 990.00', async () => {
                const one = await out();
                await w.clock('2027-06-29T00:00');
                await billed(one, ['840.00']);
                await one.issue('2027-06-28');
                await w.clock('2027-06-30T09:00');
                const credit = await credited(one.id, '2027-06-30');
                await stands(one, []);
                await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, one.id, { day: 31 });
                await w.clock('2027-07-01T00:00');
                await billed(one, ['1020.00']);
                // The credited days stand on the new bill, so they do not come back.
                strict_1.default.match(await voidCredit(credit), /creditVoidBilledAgain|would be billed twice/u);
                await one.issue('2027-06-30');
                await one.back(END);
                await billed(one, ['1020.00', '990.00']);
                await billed(one, ['1020.00', '990.00']);
            });
            await t.test('the first of two bills, then once at the end: 2,010.00 in all', async () => {
                const one = await out();
                for (const [moment, day, stand] of [
                    ['2027-06-29T00:00', '2027-06-28', ['840.00']],
                    ['2027-07-27T00:00', '2027-07-26', ['840.00', '840.00']],
                ]) {
                    await w.clock(moment);
                    await billed(one, stand);
                    await one.issue(day);
                }
                await w.clock('2027-07-28T09:00');
                await credited(one.id, '2027-07-28');
                await stands(one, ['840.00']);
                await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, one.id, { done: true });
                await billed(one, ['840.00']);
                await one.back(END);
                strict_1.default.equal(await one.generate(), 'succeeded');
                const cents = (await time(one)).map((c) => Number(c.cents));
                strict_1.default.equal(cents.reduce((sum, one) => sum + one, 0), 201000, cents.join(' '));
                strict_1.default.equal(await one.generate(), 'succeeded');
                strict_1.default.equal((await time(one)).length, cents.length);
            });
            /** 28 days ahead, twice: both issued, the second credited and freed. */
            const secondFreed = async () => {
                const one = await out();
                await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, one.id, { days: 28, ahead: true });
                await w.clock('2027-06-01T01:00');
                await billed(one, ['840.00']);
                await w.clock('2027-06-29T00:00');
                await one.issue('2027-06-28');
                await w.clock('2027-06-29T01:00');
                await billed(one, ['840.00', '840.00']);
                // A bill for days to come is issued once they have passed.
                await w.clock('2027-07-27T00:00');
                await one.issue('2027-07-26');
                await w.clock('2027-07-28T09:00');
                await credited(one.id, '2027-07-28', 1);
                await stands(one, ['840.00']);
                return one;
            };
            await t.test('billed ahead, credited, then by the month: 180.00 and 990.00', async () => {
                const one = await secondFreed();
                await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, one.id, {
                    days: null,
                    day: 31,
                    ahead: false,
                });
                await billed(one, ['840.00', '180.00']);
                await one.issue('2027-06-30');
                await one.back(END);
                await billed(one, ['840.00', '180.00', '990.00']);
                await billed(one, ['840.00', '180.00', '990.00']);
            });
            await t.test('billed ahead, credited, back after 37 days: 510.00 and no more', async () => {
                // 28 days, a week and two days: 840.00 + 330.00 + 180.00.
                const one = await secondFreed();
                await one.lateBack('2027-07-08T00:00');
                await billed(one, ['840.00', '510.00']);
                await billed(one, ['840.00', '510.00']);
            });
        });
    });
    /**
     * The same with a price per month by the calendar (PRICE-DAYS-1): 930.00, from
     * 11 June to 1 August 1,550.00.
     */
    (0, node_test_1.default)('a month credited whole, billed again every 28 days: 1,550.00', { timeout: 1_200_000 }, async () => {
        const steps = rhythm_hires_js_1.RHYTHM_AHEAD_STEPS.map((step) => step.name === `${rhythm_hires_js_1.HIRE.label}: price rule`
            ? {
                ...step,
                draft: (authored) => (0, index_js_1.draftPriceRule)(authored, (0, rhythm_hires_js_1.ruleChoice)({
                    unit: 'month',
                    also: [],
                    schedule: 'calendarMonth',
                    rhythm: { ahead: true },
                })),
            }
            : step);
        await (0, proof_world_js_1.withProofWorld)('batch-275-freed-month', steps, async (w) => {
            const { out, billed, stands, time, credited, voidCredit } = await company(w, { price: '930' }, '2027-06-11T00:00');
            const one = await out();
            await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, one.id, { day: 31 });
            await w.clock('2027-07-01T00:00');
            await billed(one, ['620.00']);
            await one.issue('2027-06-30');
            await w.clock('2027-07-02T09:00');
            const credit = await credited(one.id, '2027-07-02');
            await stands(one, []);
            await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, one.id, { days: 28, day: null });
            await w.clock('2027-07-09T00:00');
            await billed(one, ['860.00']);
            strict_1.default.match(await voidCredit(credit), /creditVoidBilledAgain|would be billed twice/u);
            await one.issue('2027-07-08');
            await one.back(END);
            await billed(one, ['860.00', '690.00']);
            await billed(one, ['860.00', '690.00']);
            /** Billed ahead by the month: June 620.00 and July 930.00, both issued
             * once their days have passed; then this one credited and freed. */
            const ahead = async (freed) => {
                const hire = await out();
                await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, hire.id, { day: 31, ahead: true });
                await w.clock('2027-06-11T01:00');
                await billed(hire, ['620.00']);
                await w.clock('2027-07-01T00:00');
                await hire.issue('2027-06-30');
                await w.clock('2027-07-01T01:00');
                await billed(hire, ['620.00', '930.00']);
                await w.clock('2027-08-01T00:00');
                await hire.issue('2027-07-31');
                await w.clock('2027-08-01T09:00');
                await credited(hire.id, '2027-08-01', freed);
                await stands(hire, [freed ? '620.00' : '930.00']);
                return hire;
            };
            /** What stands for time once Generate has nothing more to add. */
            const inAll = async (hire) => {
                for (let press = 0; press < 2; press += 1)
                    strict_1.default.equal(await hire.generate(), 'succeeded');
                return (await time(hire)).map((c) => Number(c.cents) / 100);
            };
            const sum = (amounts) => amounts.reduce((all, amount) => all + amount, 0);
            // Nine of 31 days of July: 270.00, with June 890.00.
            const early = await ahead(1);
            await early.lateBack('2027-07-10T00:00');
            strict_1.default.deepEqual(await inAll(early), [620, 270]);
            // July again every 28 days: 860.00 - 620.00 = 240.00, then 690.00.
            const other = await ahead(1);
            await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, other.id, {
                days: 28,
                day: null,
                ahead: false,
            });
            await other.lateBack(END);
            const again = await inAll(other);
            strict_1.default.equal(sum(again), 1550, again.join(' '));
            strict_1.default.equal(again[0], 620);
            // June again while July stands: 620.00, and July is not touched.
            const june = await ahead(0);
            await (0, rhythm_hires_js_1.says)(w, rhythm_hires_js_1.HIRE.local, june.id, {
                days: 28,
                day: null,
                ahead: false,
            });
            await june.lateBack(END);
            strict_1.default.deepEqual(await inAll(june), [620, 930]);
        });
    });
}
