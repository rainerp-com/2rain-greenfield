"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-149 (estimate 479 s)
/**
 * FEE-28-1 on PostgreSQL: a rule rolled back and made again under its own
 * name, with or without its percentages, through the Customize service. Time
 * invoiced without a fee never gets that fee afterwards, a fee invoiced is
 * never billed again, and a draft is simply made anew.
 *
 * Hires and tools are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const HIRES = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'days28Reached',
    rule: 'Time rates',
    units: ['day', 'week', 'fourWeek'],
    prices: ['100', '400', '1000'],
};
const LOANS = {
    ...HIRES,
    local: 'custom_loans',
    label: 'Loans',
    tools: 'Lifts',
    rule: 'Loan rates',
    later: true,
};
const WITH = { ...LOANS, percentages: ['Waiver'] };
const TWO = { ...LOANS, percentages: ['Waiver', 'Eco fee'] };
const AGREED = '2026-05-04T10:00';
const REFUSAL = /Nothing was drafted\. The time of this record was billed under an earlier form of this rule \(“Loan rates”\), which priced it another way/u;
(0, node_test_1.default)('FEE-28-1: a rule made again with or without its percentage never bills one on time invoiced without it', { timeout: 1_800_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('reached-percentages-remade', [HIRES, LOANS], false, async ({ app, pool, world, hire, review, remake }) => {
        const price = async (amounts) => {
            const on = await hire(LOANS, AGREED, 2);
            const shown = await review(on, amounts);
            const done = await on.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
            strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
            await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        };
        const cents = async (on) => (await pool.query(`SELECT l.component_id AS component, l.cents::text AS cents
                 FROM platform.billing_charge_lines l
                 JOIN platform.billing_charge_sets s USING (tenant_id,environment_id,charge_set_id)
                 JOIN platform.open_item_supplied_lines p USING (tenant_id,environment_id,line_id)
                WHERE s.service_record=$1 AND p.released_at IS NULL
                ORDER BY l.period_start, l.component_id`, [on.recordId])).rows.map((row) => [row.component, row.cents]);
        const billed = async () => {
            const on = await hire(LOANS, AGREED, 90);
            await on.out(null);
            await on.elapsed(18 * rate_hires_js_1.DAY);
            await on.generate();
            return on;
        };
        const TIME = [['loan_rates', '100000']];
        const BOTH = [
            ['loan_rates', '100000'],
            ['waiver', '12000'],
        ];
        await price(LOANS.prices);
        await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
        const plain = { issued: await billed(), draft: await billed() };
        await plain.issued.issue();
        strict_1.default.deepEqual(await cents(plain.issued), TIME);
        await remake([HIRES, WITH]);
        await price([...LOANS.prices, '12']);
        await t.test('made again with a percentage: issued time is refused in words, on day 18 and in the next period', async () => {
            for (const day of [18, 40]) {
                await plain.issued.elapsed(day * rate_hires_js_1.DAY);
                const said = await plain.issued.refused();
                strict_1.default.deepEqual(await cents(plain.issued), TIME, 'a percentage is billed on time invoiced without it');
                strict_1.default.match(said, REFUSAL);
            }
        });
        await t.test('made again with a percentage: a draft is made anew, time and percentage together', async () => {
            await plain.draft.elapsed(18 * rate_hires_js_1.DAY);
            await plain.draft.generate();
            strict_1.default.deepEqual(await cents(plain.draft), BOTH);
        });
        await t.test('made again with a percentage: the invoice voided, both are billed once', async () => {
            await plain.issued.voidInvoice();
            await plain.issued.elapsed(18 * rate_hires_js_1.DAY);
            await plain.issued.generate();
            strict_1.default.deepEqual(await cents(plain.issued), BOTH);
        });
        const fee = await billed();
        const drafts = [await billed(), await billed()];
        for (const on of [fee, ...drafts])
            strict_1.default.deepEqual(await cents(on), BOTH);
        await fee.issue();
        await remake([HIRES, TWO]);
        await price([...LOANS.prices, '2', '12']);
        await t.test('made again with one more percentage: a draft that has one is made anew, all together', async () => {
            const [on] = drafts;
            await on.elapsed(18 * rate_hires_js_1.DAY);
            await on.generate();
            strict_1.default.deepEqual(await cents(on), [['eco_fee', '2000'], ...BOTH]);
            strict_1.default.match(await fee.refused(), REFUSAL);
        });
        // The first rule again: the prices published for it apply again.
        await remake([HIRES, LOANS]);
        await t.test('made again without it: an issued percentage stays, and nothing is billed beside it', async () => {
            await fee.elapsed(40 * rate_hires_js_1.DAY);
            strict_1.default.match(await fee.refused(), REFUSAL);
            strict_1.default.deepEqual(await cents(fee), BOTH);
        });
        await t.test('made again without it: a draft that has one is made anew, the time alone', async () => {
            for (const on of drafts) {
                await on.elapsed(18 * rate_hires_js_1.DAY);
                await on.generate();
                strict_1.default.deepEqual(await cents(on), TIME);
            }
        });
        t.diagnostic(await (0, rate_hires_js_1.databaseSize)(pool));
    }, { onTestClock: true });
});
