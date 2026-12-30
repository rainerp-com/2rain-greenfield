"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-602 (estimate 300 s)
/**
 * PRICE-DAYS-1 (the owner, 25 December 2026) on PostgreSQL: price rules as the
 * owner's form drafts them, with a price per month alone, through the record
 * page's own Generate charges and the invoice's own Issue and Void. A whole
 * calendar month costs its price, a part of one its started days, and every
 * rhythm of billing adds up to the same. The clock is the test's.
 *
 * Hires and rooms are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const rent = (local, label, tools, schedule) => ({
    local: `custom_${local}`,
    label,
    tools,
    schedule,
    exchange: true,
    rule: `${label} rent`,
    units: ['month'],
    prices: ['930'],
});
const END = rent('hires', 'Hires', 'Tools', 'end');
const MONTHLY = rent('lets', 'Lets', 'Rooms', 'calendarMonth');
const EVERY28 = rent('stays', 'Stays', 'Beds', 'days28');
const TYPES = [END, MONTHLY, EVERY28];
const JUNE = 'June 11 to 30: 20 of 30 days of 930.00 = 620.00';
const JULY = 'July 1 to 31: 31 of 31 days of 930.00 = 930.00';
(0, node_test_1.default)('PRICE-DAYS-1: a price per month goes by the days of the calendar month', { timeout: 1_800_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('price-days', TYPES, false, async ({ app, pool, world, hire, review, customer }) => {
        for (const type of TYPES) {
            const on = await hire(type, '2026-05-04T10:00', 2);
            const shown = await review(on, type.prices, undefined, '2024-01-01');
            const done = await on.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
            strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
        }
        await (0, hire_invoices_js_1.publishedEarlier)({ pool }, '2024-01-01');
        const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
        /** Its bills that stand, in order: not a draft that was made anew. */
        const cents = async (on) => (await pool.query(`SELECT l.cents::text AS cents FROM platform.billing_charge_lines l
                 JOIN platform.billing_charge_sets s USING (tenant_id,environment_id,charge_set_id)
                 JOIN platform.open_item_supplied_lines i USING (tenant_id,environment_id,line_id)
                WHERE s.service_record=$1 AND i.released_at IS NULL ORDER BY l.period_start`, [on.recordId])).rows.map((line) => Number(line.cents));
        const all = (bills) => bills.reduce((sum, bill) => sum + bill, 0);
        /** Every bill of a hire that is back, each issued before the next. */
        const billed = async (on, length) => {
            await on.elapsed(length + 40 * rate_hires_js_1.DAY);
            for (let press = 0; press < 6; press += 1) {
                const before = (await cents(on)).length;
                const said = await on.generate();
                if (/Nothing new to charge\./u.test(said))
                    return cents(on);
                strict_1.default.ok((await cents(on)).length > before, said);
                await on.issue();
            }
            throw new Error('every press bills something');
        };
        await t.test('out 11 June, back 1 August: 1,550.00 at the end, by month and every 28 days', async () => {
            for (const [type, bills] of [
                [END, [155000]],
                [MONTHLY, [62000, 93000]],
                [EVERY28, null],
            ]) {
                const on = await hire(type, '2026-06-11T00:00', 90);
                await on.out(51 * rate_hires_js_1.DAY);
                const made = await billed(on, 51 * rate_hires_js_1.DAY);
                if (bills)
                    strict_1.default.deepEqual(made, bills, type.label);
                else
                    strict_1.default.equal(made.length, 2);
                strict_1.default.equal(all(made), 155000, type.label);
                if (type === END)
                    strict_1.default.deepEqual(await on.reasons(), [`${JUNE}; ${JULY}.`]);
                if (type === MONTHLY)
                    strict_1.default.deepEqual(await on.reasons(), [`${JUNE}.`, `${JULY}.`]);
            }
        });
        await t.test('the record, the review and the line say the days, before anything is billed', async () => {
            const on = await hire(MONTHLY, '2026-06-11T00:00', 60);
            await on.out(null);
            await on.elapsed(20 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            const page = (0, rate_hires_js_1.words)(await on.get());
            strict_1.default.ok(page.includes(`${JUNE}.`), page.slice(-2500));
            const { shown } = await on.prepare();
            strict_1.default.ok(shown.includes(`${JUNE}.`), shown.slice(-900));
        });
        await t.test('within one month, a whole February in two years, and over New Year', async () => {
            for (const [from, length, bills] of [
                ['2026-07-05T00:00', 10 * rate_hires_js_1.DAY, [30000]],
                // Out at nine and back at five on 14 July: ten started days.
                ['2026-07-05T09:00', 9 * rate_hires_js_1.DAY + 8 * rate_hires_js_1.HOUR, [30000]],
                ['2026-02-01T00:00', 28 * rate_hires_js_1.DAY, [93000]],
                ['2024-02-01T00:00', 29 * rate_hires_js_1.DAY, [93000]],
                ['2025-12-17T00:00', 25 * rate_hires_js_1.DAY, [45000, 30000]],
            ]) {
                const on = await hire(MONTHLY, from, 90);
                await on.out(length);
                strict_1.default.deepEqual(await billed(on, length), bills, from);
                const once = await hire(END, from, 90);
                await once.out(length);
                strict_1.default.deepEqual(await billed(once, length), [all(bills)], from);
            }
        });
        await t.test('handed over late at another time of day, and exchanged: no day counts twice', async () => {
            const on = await hire(MONTHLY, '2026-06-08T09:00', 90);
            const out = await on.out(null, 90, 3 * rate_hires_js_1.DAY + 5 * rate_hires_js_1.HOUR);
            await out.exchange(25 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            await out(51 * rate_hires_js_1.DAY);
            strict_1.default.equal(all(await billed(on, 60 * rate_hires_js_1.DAY)), 155000);
        });
        await t.test('a stop corrected from 14 to 12 July: two days less, once', async () => {
            // Not billed for July yet: the draft is made again.
            const on = await hire(MONTHLY, '2026-06-11T00:00', 60);
            await on.out(33 * rate_hires_js_1.DAY);
            await on.elapsed(40 * rate_hires_js_1.DAY);
            await on.generate();
            await on.issue();
            await on.generate();
            strict_1.default.deepEqual(await cents(on), [62000, 39000]);
            await on.correct({ end: -2 * rate_hires_js_1.DAY });
            await on.elapsed(40 * rate_hires_js_1.DAY);
            await on.generate();
            strict_1.default.deepEqual(await cents(on), [62000, 33000]);
            // Issued already: the bill stays, and the record asks for a credit.
            const tooMuch = async () => {
                const party = await customer('Billed too much');
                const issued = await hire(END, '2026-06-11T00:00', 60, party);
                await issued.out(33 * rate_hires_js_1.DAY);
                await issued.elapsed(40 * rate_hires_js_1.DAY);
                await issued.generate();
                await issued.issue();
                strict_1.default.deepEqual(await cents(issued), [101000]);
                await issued.correct({ end: -2 * rate_hires_js_1.DAY });
                await issued.elapsed(40 * rate_hires_js_1.DAY);
                const page = (0, rate_hires_js_1.words)(await issued.get());
                strict_1.default.match(page, /issued more than the record now owes; that needs a credit/u);
                return { issued, party, line: (await issued.lines())[0] };
            };
            const { issued, party, line } = await tooMuch();
            const { values } = await world.read('custom_hire_invoice', line.invoice);
            const day = String(values['northstar.app:field.custom_hire_invoice_document_date']);
            await (await books.credit(party, line, '60', day)).issue();
            strict_1.default.deepEqual(await cents(issued), [101000]);
            const again = (await tooMuch()).issued;
            await again.voidInvoice();
            await again.generate();
            strict_1.default.deepEqual(await cents(again), [95000]);
        });
        await t.test('February voided and billed again: the line says February', async () => {
            const on = await hire(MONTHLY, '2026-01-01T00:00', 100);
            // To midnight of 1 April: the clocks went forward in March.
            await on.out(90 * rate_hires_js_1.DAY - rate_hires_js_1.HOUR);
            strict_1.default.deepEqual(await billed(on, 90 * rate_hires_js_1.DAY), [93000, 93000, 93000]);
            await on.voidInvoice((await on.lines())[1].invoice);
            strict_1.default.deepEqual(await cents(on), [93000, 93000]);
            await on.generate();
            strict_1.default.deepEqual(await cents(on), [93000, 93000, 93000]);
            const month = (name, days) => `${name} 1 to ${String(days)}: ${String(days)} of ${String(days)} days of 930.00 = 930.00.`;
            const february = month('February', 28);
            strict_1.default.deepEqual(await on.reasons(), [
                month('January', 31),
                february,
                february,
                month('March', 31),
            ]);
        });
        t.diagnostic(await (0, rate_hires_js_1.databaseSize)(pool));
    }, { onTestClock: true, credits: true });
});
