"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-422 (estimate 301 s)
/**
 * BILL-AT-CAP-1 on PostgreSQL, "Ready to bill": the page beside the list of a
 * record type a price rule bills. It names what is due on 25 records at a
 * time, one press makes a draft for each picked record, all or nothing, a
 * refused one is named while the others go through, and pressing twice makes
 * nothing twice. A voided invoice or a removed draft holds its record until
 * somebody bills it again on purpose, and a draft a person changed is left.
 *
 * Hires and tools are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const ready_to_bill_js_1 = require("../helpers/ready-to-bill.js");
const PRICES = ['25', '100', '400', '1000'];
const HIRES = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'days28Reached',
    rule: 'Time rates',
    units: ['hour', 'day', 'week', 'fourWeek'],
    prices: PRICES,
};
const AGREED = '2026-05-04T10:00';
const REACHED = 15 * rate_hires_js_1.DAY + 4 * rate_hires_js_1.HOUR;
const NS = 'northstar.app:';
(0, node_test_1.default)('BILL-AT-CAP-1: ready to bill lists what is due and bills the picked records once each', { timeout: 1_800_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('ready-to-bill', [HIRES], false, async ({ app, pool, world, hire, review }) => {
        const priced = await hire(HIRES, AGREED, 2);
        const shown = await review(priced, PRICES);
        const done = await priced.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
        strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
        // The rule on Unit orders is priced the same.
        const unit = await hire(rate_hires_js_1.UNITS, AGREED, 2);
        const prices = await review(unit, PRICES);
        strict_1.default.equal((await unit.post((0, rate_hires_js_1.controls)(prices.html, 'confirmationGrant'))).status, 303);
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
        const { headers, listUrl, readyUrl, pages, section, rowOf, press, standing, } = (0, ready_to_bill_js_1.readyPages)({ app, pool }, HIRES.local);
        const cents = async (on) => (await standing(on)).map((l) => l.cents);
        const out = async () => {
            const on = await hire(HIRES, AGREED, 90);
            await on.out(null);
            return on;
        };
        await t.test('the list links to it; what is due is named with its amount, reason and moment', async () => {
            const on = await out();
            await on.elapsed(15 * rate_hires_js_1.DAY);
            const list = await (await fetch(listUrl, { headers })).text();
            strict_1.default.match(list, />Ready to bill<\/a>/u);
            strict_1.default.equal(await rowOf(on), null, 'nothing is due yet');
            await on.elapsed(REACHED);
            const row = await rowOf(on);
            strict_1.default.equal(row?.title, 'Due now');
            strict_1.default.match(row.says, /Hire Standard customer CAD 1,000\.00 Whole 28 days, 4 May to 1 Jun: the 28-day price was reached on 19 May\..* 19 May, 13:00/u);
            strict_1.default.match((0, rate_hires_js_1.words)(row.html), /Nothing is issued or sent\./u);
        });
        await t.test('two picked, one of them changed since: it is named, the other is billed, twice pressed bills once', async () => {
            const [good, stale] = [await out(), await out()];
            await good.elapsed(REACHED);
            const key = crypto.randomUUID();
            const picked = {
                [good.recordId]: '1000.00',
                [stale.recordId]: '900.00',
            };
            const said = await press(picked, { key });
            strict_1.default.match(said, /Hire : draft invoice of CAD 1,000\.00 made\..*Hire : not billed\. The amount is CAD 1,000\.00 now\. Look at it again\./u);
            strict_1.default.deepEqual(await cents(good), ['100000']);
            strict_1.default.deepEqual(await cents(stale), []);
            for (const again of [key, crypto.randomUUID()])
                strict_1.default.match(await press(picked, { key: again }), /not billed\. Nothing is due on it any more: it was billed already\./u);
            strict_1.default.deepEqual(await cents(good), ['100000'], 'the list bills a record twice');
            // Two people, each with a page of their own, at the same moment.
            await Promise.all([
                press({ [stale.recordId]: '1000.00' }),
                press({ [stale.recordId]: '1000.00' }),
            ]);
            strict_1.default.deepEqual(await cents(stale), ['100000'], 'the list bills a record twice');
        });
        await t.test('two periods behind: one press, one invoice, all of it', async () => {
            const on = await out();
            await on.elapsed(44 * rate_hires_js_1.DAY);
            strict_1.default.match((await rowOf(on)).says, /CAD 2,000\.00/u);
            strict_1.default.match(await press({ [on.recordId]: '2000.00' }), /draft invoice of CAD 2,000\.00 made/u);
            const lines = await standing(on);
            strict_1.default.deepEqual(lines.map((l) => [l.cents, l.days]), [
                ['100000', 28],
                ['100000', 28],
            ]);
            strict_1.default.equal(new Set(lines.map((l) => l.invoice)).size, 1);
            strict_1.default.equal(await rowOf(on), null);
        });
        await t.test('a voided invoice holds its record until it is billed again on purpose', async () => {
            const on = await out();
            await on.elapsed(REACHED);
            await press({ [on.recordId]: '1000.00' });
            const [line] = await standing(on);
            await books.issue(line, '2026-05-19', '1000');
            await books.voidInvoice(line.invoice);
            const row = await rowOf(on);
            strict_1.default.equal(row?.title, 'Held', 'a voided invoice is offered');
            strict_1.default.match(row.says, /Invoice HI-\d+ was voided on \d+ \w+/u);
            strict_1.default.doesNotMatch(section(row.html, 'Due now'), new RegExp(on.recordId, 'u'));
            // Picked all the same, by a page made up: refused by its reason.
            strict_1.default.match(await press({ [on.recordId]: '1000.00' }), /not billed\. Invoice HI-\d+ was voided/u);
            strict_1.default.deepEqual(await cents(on), [], 'a held record is billed');
            await press({ [on.recordId]: '1000.00' }, { again: true });
            strict_1.default.deepEqual(await cents(on), ['100000']);
            strict_1.default.equal(await rowOf(on), null);
            // The next period is offered like any other: the hold is over.
            const [again] = await standing(on);
            await books.issue(again, '2026-05-19', '1000');
            await on.elapsed(44 * rate_hires_js_1.DAY);
            strict_1.default.equal((await rowOf(on))?.title, 'Due now');
        });
        await t.test('a draft that went out of date is due again, and the row names it', async () => {
            const on = await hire(HIRES, AGREED, 90);
            const back = await on.out(null);
            await on.elapsed(REACHED);
            await press({ [on.recordId]: '1000.00' });
            await back(30 * rate_hires_js_1.DAY);
            const row = await rowOf(on);
            strict_1.default.equal(row?.title, 'Due now');
            strict_1.default.match(row.says, /CAD 1,200\.00 .*A draft invoice of CAD 1,000\.00 made on \d+ \w+ stands already; what is out of date on it is replaced\./u);
            await press({ [on.recordId]: '1200.00' });
            const lines = await standing(on);
            strict_1.default.deepEqual(lines.map((l) => l.cents), ['100000', '20000']);
            strict_1.default.equal(new Set(lines.map((l) => l.invoice)).size, 1);
        });
        await t.test('a removed draft holds its record too', async () => {
            const on = await out();
            await on.elapsed(REACHED);
            await press({ [on.recordId]: '1000.00' });
            const [line] = await standing(on);
            // A draft can be removed once its lines are.
            await books.invoke(hire_invoices_js_1.HIRE_INVOICE + '_lines_archive', {
                recordId: line.line,
                expectedRevision: await books.revision(hire_invoices_js_1.HIRE_INVOICE + '_lines', line.line),
            });
            await books.invoke(hire_invoices_js_1.HIRE_INVOICE + '_archive', {
                recordId: line.invoice,
                expectedRevision: await books.revision(hire_invoices_js_1.HIRE_INVOICE, line.invoice),
            });
            const row = await rowOf(on);
            strict_1.default.equal(row?.title, 'Held');
            strict_1.default.match(row.says, /Its draft invoice was removed/u);
            await press({ [on.recordId]: '1000.00' }, { again: true });
            strict_1.default.deepEqual(await cents(on), ['100000']);
        });
        await t.test('a draft a person changed is neither refreshed nor added to', async () => {
            const on = await out();
            await on.elapsed(REACHED);
            await press({ [on.recordId]: '1000.00' });
            const before = await standing(on);
            await books.date(before[0].invoice, '2026-05-19');
            await on.elapsed(44 * rate_hires_js_1.DAY);
            const row = await rowOf(on);
            strict_1.default.equal(row?.title, 'Not billed from here');
            strict_1.default.match(row.says, /A person changed its draft invoice/u);
            for (const again of [false, true])
                strict_1.default.match(await press({ [on.recordId]: '1000.00' }, { again }), /not billed\. A person changed its draft invoice/u);
            strict_1.default.deepEqual(await standing(on), before, 'a draft a person changed is written over');
        });
        await t.test('INVOICE-WORDS-1: corrected words are no change of a draft: the list bills on, and keeps them', async () => {
            const on = await out();
            await on.elapsed(REACHED);
            await press({ [on.recordId]: '1000.00' });
            const [line] = await standing(on);
            const edit = async (patch) => books.invoke(hire_invoices_js_1.HIRE_INVOICE + '_lines_update', {
                recordId: line.line,
                expectedRevision: await books.revision(hire_invoices_js_1.HIRE_INVOICE + '_lines', line.line),
                patch: Object.fromEntries(Object.entries(patch).map(([k, v]) => [
                    `${NS}field.${hire_invoices_js_1.HIRE_INVOICE}_lines_${k}`,
                    v,
                ])),
            });
            await edit({ item: 'Hire of the first four weeks' });
            await on.elapsed(44 * rate_hires_js_1.DAY);
            const row = await rowOf(on);
            strict_1.default.equal(row?.title, 'Due now');
            const due = /CAD ([\d,.]+\d)/u.exec(row.says)[1];
            await press({ [on.recordId]: due.replaceAll(',', '') });
            const after = await standing(on);
            strict_1.default.equal(after.length, 2);
            strict_1.default.ok(after.some((l) => l.line === line.line));
            // An amount changed by hand still is one.
            await edit({ amount: '1' });
            strict_1.default.equal((await rowOf(on))?.title, 'Not billed from here');
        });
        await t.test('INVOICE-WORDS-1: the list says which typed words its press could not keep', async () => {
            const on = await hire(HIRES, AGREED, 90);
            const back = await on.out(null);
            await on.elapsed(REACHED);
            await press({ [on.recordId]: '1000.00' });
            const [line] = await standing(on);
            await books.invoke(hire_invoices_js_1.HIRE_INVOICE + '_lines_update', {
                recordId: line.line,
                expectedRevision: await books.revision(hire_invoices_js_1.HIRE_INVOICE + '_lines', line.line),
                patch: {
                    [`${NS}field.${hire_invoices_js_1.HIRE_INVOICE}_lines_item`]: 'Four weeks',
                },
            });
            await back(30 * rate_hires_js_1.DAY);
            const row = await rowOf(on);
            strict_1.default.equal(row?.title, 'Due now');
            strict_1.default.match(await press({ [on.recordId]: '1200.00' }), /draft invoice of CAD 1,200\.00 made\. Words typed on the draft were not kept, because their lines were drafted anew from what is billed now: “Four weeks”\. Read the new words, and type yours again if they still fit\./u);
        });
        await t.test('INVOICE-WORDS-1: another quantity and the next period in one press: the list quotes the words that went', async () => {
            const units = (0, ready_to_bill_js_1.readyPages)({ app, pool }, rate_hires_js_1.UNITS.local);
            // Four weeks of two units corrected to other words, then a unit more.
            const on = await hire(rate_hires_js_1.UNITS, AGREED, 90);
            await on.elapsed(REACHED);
            strict_1.default.match(await units.press({ [on.recordId]: '2000.00' }), /draft invoice of CAD 2,000\.00 made\./u);
            const [line] = await units.standing(on);
            await books.invoke(hire_invoices_js_1.HIRE_INVOICE + '_lines_update', {
                recordId: line.line,
                expectedRevision: await books.revision(hire_invoices_js_1.HIRE_INVOICE + '_lines', line.line),
                patch: {
                    [`${NS}field.${hire_invoices_js_1.HIRE_INVOICE}_lines_item`]: 'First four weeks, tower 3',
                },
            });
            await books.invoke(rate_hires_js_1.UNITS.local + '_update', {
                recordId: on.recordId,
                expectedRevision: await books.revision(rate_hires_js_1.UNITS.local, on.recordId),
                patch: { [`${NS}field.${rate_hires_js_1.UNITS.local}_units`]: '3' },
            });
            await on.elapsed(44 * rate_hires_js_1.DAY);
            const { says } = (await units.rowOf(on));
            const due = /CAD ([\d,.]+\d)/u.exec(says)[1];
            const answer = await units.press({
                [on.recordId]: due.replaceAll(',', ''),
            });
            strict_1.default.ok(answer.includes('Words typed on the draft were not kept') &&
                answer.includes('“First four weeks, tower 3”'), 'the list does not say which typed words went');
        });
        await t.test('who may not generate sees no press, and none is taken', async () => {
            const on = await out();
            await on.elapsed(REACHED);
            const permission = `${NS}permission.custom_hires_billing_generate`;
            const taken = await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL', [permission]);
            strict_1.default.ok(taken.rowCount, 'nobody held ' + permission);
            try {
                const row = await rowOf(on);
                strict_1.default.equal(row?.title, 'Due now');
                strict_1.default.doesNotMatch(row.html, /name="billPress"/u);
                strict_1.default.match((0, rate_hires_js_1.words)(row.html), /You may see these charges but not generate them\./u);
                const answer = await fetch(readyUrl(), {
                    method: 'POST',
                    headers: { ...headers, origin: readyUrl().origin },
                    body: new URLSearchParams({
                        billPress: 'pick',
                        billKey: crypto.randomUUID(),
                        ['bill_' + on.recordId]: '1000.00',
                    }),
                });
                strict_1.default.equal(answer.status, 403);
                strict_1.default.deepEqual(await cents(on), []);
            }
            finally {
                await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1', [permission]);
            }
        });
        await t.test('more than 25 records: each page says what it looked at and what is left', async () => {
            for (let k = 0; k < 20; k++)
                await hire(HIRES, AGREED, 90);
            const all = await pages();
            strict_1.default.ok(all.length > 1);
            const total = Number(/looked at records 1 to 25 of (\d+)\./u.exec((0, rate_hires_js_1.words)(all[0]))[1]);
            strict_1.default.match((0, rate_hires_js_1.words)(all[0]), new RegExp(`${String(total - 25)} not looked at yet`, 'u'));
            strict_1.default.match((0, rate_hires_js_1.words)(all.at(-1)), new RegExp(`to ${String(total)} of ${String(total)}\\.`, 'u'));
        });
        t.diagnostic(await (0, rate_hires_js_1.databaseSize)(pool));
    }, {
        onTestClock: true,
        unitRates: {
            schedule: 'days28Reached',
            unit: 'hour',
            also: ['day', 'week', 'fourWeek'],
        },
    });
});
