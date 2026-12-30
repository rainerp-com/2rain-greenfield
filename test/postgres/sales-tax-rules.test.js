"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-575 (estimate 240 s)
/**
 * SALES-TAX-T4A: the company's own rules name the tax code of each line, by its
 * kind and its place, and the invoice says why. Invented: tax A 10 %, tax B 4 %.
 * 28 days for 1,000.00 and a cover of 10 % = 100.00; Rent bears both taxes and
 * Fee only A: A 110.00, B 40.00, in all 1,250.00.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const tax_answer_words_js_1 = require("../../packages/canonical-model/src/tax-answer-words.js");
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const sales_tax_world_js_1 = require("../helpers/sales-tax-world.js");
const tax_rules_world_js_1 = require("../helpers/tax-rules-world.js");
const AGREED = '2026-05-04T10:00';
const DATE = '2026-06-01';
(0, node_test_1.default)('SALES-TAX-T4A: the tax code of each line by the rules of the company, and why', { timeout: 900_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('sales-tax-rules', [tax_rules_world_js_1.RULED_HIRES], false, async (hires) => {
        const { app, pool, world, hire, review, change, customer } = hires;
        const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
        const party = await customer('Harbour Works');
        const priced = await hire(tax_rules_world_js_1.RULED_HIRES, AGREED, 2);
        const shown = await review(priced, tax_rules_world_js_1.RULED_HIRES.prices);
        const done = await priced.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
        strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        const tax = await (0, sales_tax_world_js_1.salesTax)(hires, books);
        const rules = (0, tax_rules_world_js_1.taxRules)(hires);
        /** A dated draft of 28 days and the cover, for a hire at a place. */
        const billed = async (place = 'Place 1', back = null) => {
            const on = await hire(tax_rules_world_js_1.RULED_HIRES, AGREED, 90, party);
            if (place !== null)
                await rules.change(tax_rules_world_js_1.HIRE_TYPE, on.recordId, {
                    [tax_rules_world_js_1.HANDED_OVER]: place,
                });
            await on.out(back);
            await on.elapsed(back === null ? 18 * rate_hires_js_1.DAY : back + rate_hires_js_1.DAY);
            await on.generate();
            const [line] = await on.lines();
            const { invoice } = line;
            await books.date(invoice, DATE);
            return { ...on, bill: invoice };
        };
        const said = async (invoice) => (await tax.press(sales_tax_world_js_1.INVOICE, invoice)).said;
        const issue = async (invoice) => {
            const { said, confirm } = await tax.press(sales_tax_world_js_1.INVOICE, invoice);
            const { status, html } = await confirm();
            strict_1.default.ok(status < 400, (0, rate_hires_js_1.words)(html).slice(0, 600));
            return said;
        };
        const figures = (invoice) => tax.figure(sales_tax_world_js_1.INVOICE, invoice);
        const before = await billed(null);
        await tax.typeCode(await tax.generatedOn(before.bill), 'BOTH');
        await issue(before.bill);
        strict_1.default.deepEqual((await figures(before.bill)).slice(0, 3), [
            '1100.00',
            '154.00',
            '1254.00',
        ]);
        await change([tax_rules_world_js_1.RULES_ON]);
        await t.test('an invoice issued before the rules were turned on stays as it was, and shows no reason', async () => {
            strict_1.default.deepEqual((await figures(before.bill)).slice(0, 3), [
                '1100.00',
                '154.00',
                '1254.00',
            ]);
            strict_1.default.equal(await rules.reasons(before.bill), null);
        });
        const first = await billed();
        await t.test('without a rule nothing is guessed: each line is named, and nothing is issued', async () => {
            strict_1.default.deepEqual((await rules.drafted(first.bill)).map(({ kind }) => kind), ['Fee', 'Rent']);
            const text = await said(first.bill);
            strict_1.default.match(text, /there is no tax rule for “Rent” in Place 1\. Ask whoever keeps the Sales tax page/u, 'a line without a rule is not named');
            strict_1.default.match(text, /there is no tax rule for “Fee” in Place 1/u);
            strict_1.default.match(text, /Nothing was issued\./u);
            strict_1.default.deepEqual(await tax.entries(first.bill), []);
        });
        await rules.enter('Rent', 'BOTH');
        await t.test('one rule is missing: only that line is named', async () => {
            const text = await said(first.bill);
            strict_1.default.match(text, /there is no tax rule for “Fee” in Place 1/u);
            strict_1.default.doesNotMatch(text, /for “Rent”/u);
        });
        await rules.enter('Fee', 'ONLY-A');
        await t.test('Rent with A and B, Fee with A: A 110.00, B 40.00, in all 1,250.00, and the entry', async () => {
            const draft = await rules.reasons(first.bill);
            strict_1.default.equal(draft?.issued, false);
            const text = await issue(first.bill);
            strict_1.default.match(text, /Total CAD 1,?250\.00/u);
            strict_1.default.deepEqual(await figures(first.bill), ['1100.00', '150.00', '1250.00', '1250.00'], 'the taxes by the rules are not 110.00 and 40.00');
            strict_1.default.deepEqual(await tax.entries(first.bill), [
                [
                    'openItem.issue',
                    '1100 D 125000',
                    '2100 C 11000',
                    '2110 C 4000',
                    '4000 C 110000',
                ],
            ]);
            const issued = await rules.reasons(first.bill);
            strict_1.default.equal(issued?.issued, true);
            const rows = (all) => (0, tax_answer_words_js_1.taxReasonRows)(all)
                .map(([, code, why]) => [code, why])
                .sort();
            strict_1.default.deepEqual(rows(issued), [
                [
                    'BOTH',
                    'Tax A 10 %, Tax B 4 %. Rent, Place 1, rule from 2020-01-01',
                ],
                ['ONLY-A', 'Tax A 10 %. Fee, Place 1, rule from 2020-01-01'],
            ]);
            strict_1.default.deepEqual(rows(draft), rows(issued));
            const page = (0, rate_hires_js_1.words)(await tax.page(sales_tax_world_js_1.INVOICE, first.bill));
            strict_1.default.match(page, /Tax code of each line/u);
            strict_1.default.match(page, /Rent, Place 1, rule from 2020-01-01/u);
        });
        const waiting = await billed();
        await rules.enter('Rent', 'ONLY-A');
        await t.test('a rule changed between the draft and Issue: refused with both codes', async () => {
            const text = await said(waiting.bill);
            strict_1.default.match(text, /when it was drafted its tax code was BOTH; now the rule for “Rent” in Place 1 from 2020-01-01 says ONLY-A\. Type ONLY-A on the line to take it, or BOTH and the reason to keep it\./u, 'a rule changed after drafting is not said with both codes');
            strict_1.default.doesNotMatch(text, /“Fee”/u);
            strict_1.default.deepEqual(await tax.entries(waiting.bill), []);
        });
        await t.test('what was issued before that change keeps its code and its reason, and its void mirrors it', async () => {
            const kept = (0, tax_answer_words_js_1.taxReasonRows)((await rules.reasons(first.bill)));
            strict_1.default.deepEqual(kept.map(([, code]) => code).sort(), ['BOTH', 'ONLY-A'], 'a later rule changed the reason of an issued invoice');
            await tax.voided(sales_tax_world_js_1.INVOICE, first.bill);
            strict_1.default.deepEqual((await tax.entries(first.bill))[1].slice(1), [
                '1100 C 125000',
                '2100 D 11000',
                '2110 D 4000',
                '4000 D 110000',
            ]);
        });
        await t.test('the new code typed on the drafted line is taken: A 110.00, in all 1,210.00', async () => {
            const rent = (await rules.drafted(waiting.bill))[1];
            await tax.typeCode([rent.id], 'ONLY-A');
            await issue(waiting.bill);
            strict_1.default.deepEqual((await figures(waiting.bill)).slice(0, 3), [
                '1100.00',
                '110.00',
                '1210.00',
            ]);
        });
        const chosen = await billed();
        await t.test('another code needs a reason, on a line a button drafted too, and the reason is kept', async () => {
            const rent = (await rules.drafted(chosen.bill))[1];
            await tax.typeCode([rent.id], 'NONE');
            const text = await said(chosen.bill);
            strict_1.default.match(text, /its tax code is NONE, but the rule for “Rent” in Place 1 from 2020-01-01 says ONLY-A\. Type ONLY-A, or keep NONE and type the reason\./u, 'another code without a reason is not stopped');
            await rules.change(`${sales_tax_world_js_1.INVOICE}_lines`, rent.id, {
                [(0, tax_rules_world_js_1.lineField)('reason_for_another_tax_code')]: 'Agreed in writing',
            });
            await issue(chosen.bill);
            strict_1.default.deepEqual((await figures(chosen.bill)).slice(0, 3), [
                '1100.00',
                '10.00',
                '1110.00',
            ]);
            strict_1.default.ok((0, tax_answer_words_js_1.taxReasonRows)((await rules.reasons(chosen.bill))).some(([, code, why]) => code === 'NONE' &&
                why ===
                    'No tax. Chosen by a person: Agreed in writing. The rule says ONLY-A.'), 'the reason of a chosen code is not kept');
        });
        const typed = async (lines, place) => {
            const bill = await tax.byHand(party, DATE, lines.map(({ code }) => ({
                amount: '100',
                ...(code && { code }),
            })));
            for (const [k, { kind }] of lines.entries())
                if (kind)
                    await rules.change(`${sales_tax_world_js_1.INVOICE}_lines`, bill.lines[k], {
                        [(0, tax_rules_world_js_1.lineField)('kind_of_line')]: kind,
                    });
            if (place)
                await rules.change(sales_tax_world_js_1.INVOICE, bill.invoice, { [tax_rules_world_js_1.PLACE]: place });
            return bill.invoice;
        };
        await t.test('a line typed by a person meets the same check: its kind, and the place of the invoice', async () => {
            const invoice = await typed([
                { kind: 'fee' },
                {},
                { code: 'BOTH' },
            ]);
            const first = await said(invoice);
            strict_1.default.match(first, /Line 1: neither what it was drafted from nor this invoice names a place/u);
            strict_1.default.match(first, /Line 2: it does not say what kind of line it is/u);
            strict_1.default.match(first, /Line 3: it does not say what kind of line it is/u, 'a typed code without a reason passed the check');
            const placed = await typed([{ kind: 'fee' }], 'Plce 1');
            strict_1.default.match(await said(placed), /“Plce 1” is not a place on the Sales tax page/u);
            await rules.change(sales_tax_world_js_1.INVOICE, placed, { [tax_rules_world_js_1.PLACE]: ' place 1 ' });
            await issue(placed);
            strict_1.default.deepEqual((await figures(placed)).slice(0, 3), [
                '100.00',
                '10.00',
                '110.00',
            ]);
        });
        await t.test('a rule entered while an invoice is being issued waits for it', async () => {
            const invoice = await typed([{ kind: 'Fee' }], 'Place 1');
            const { confirm } = await tax.press(sales_tax_world_js_1.INVOICE, invoice);
            const scope = books.scope;
            strict_1.default.deepEqual(await (0, sales_tax_world_js_1.atOnce)(pool, scope, confirm, () => rules.enter('Fee', 'NONE')), ['done', 'done', 0]);
            strict_1.default.deepEqual((await figures(invoice)).slice(0, 3), ['100.00', '10.00', '110.00'], 'a rule entered meanwhile reached an invoice under way');
            await rules.enter('Fee', 'ONLY-A');
        });
        const other = await rules.place('Place 2');
        await rules.enter('Rent', 'BOTH', { place: other });
        await rules.enter('Fee', 'NONE', { place: other });
        await t.test('the place is that of the record a line came from; the invoice is asked only where it has none', async () => {
            const there = await billed('Place 2');
            await rules.change(sales_tax_world_js_1.INVOICE, there.bill, { [tax_rules_world_js_1.PLACE]: 'Place 1' });
            await issue(there.bill);
            strict_1.default.deepEqual((await figures(there.bill)).slice(0, 3), ['1100.00', '140.00', '1240.00'], 'the place of the invoice came before that of the hire');
            const nowhere = await billed(null);
            strict_1.default.match(await said(nowhere.bill), /nor this invoice names a place/u);
            await rules.change(sales_tax_world_js_1.INVOICE, nowhere.bill, { [tax_rules_world_js_1.PLACE]: 'Place 2' });
            await issue(nowhere.bill);
            strict_1.default.deepEqual((await figures(nowhere.bill)).slice(1, 3), [
                '140.00',
                '1240.00',
            ]);
        });
        await t.test("a person's code and reason stay when the button drafts 1,000.00 again as 1,100.00: tax 110.00, not 154.00", async () => {
            // Two weeks and two days are 1,000.00, one day more is 1,100.00.
            const on = await hire(tax_rules_world_js_1.RULED_HIRES, AGREED, 90, party);
            await rules.change(tax_rules_world_js_1.HIRE_TYPE, on.recordId, {
                [tax_rules_world_js_1.HANDED_OVER]: 'Place 2',
            });
            const own = await review(on, ['100', '400', '1100', '10'], 'own');
            const saved = await on.post((0, rate_hires_js_1.controls)(own.html, 'confirmationGrant'));
            strict_1.default.equal(saved.status, 303, (0, rate_hires_js_1.words)(saved.html));
            await (0, hire_invoices_js_1.publishedEarlier)({ pool });
            await on.out(16 * rate_hires_js_1.DAY);
            await on.elapsed(20 * rate_hires_js_1.DAY);
            await on.generate();
            const bill = (await on.lines())[0].invoice;
            await books.date(bill, DATE);
            const chosen = async () => {
                const rent = (await rules.drafted(bill))[1];
                const values = await tax.stored(`${sales_tax_world_js_1.INVOICE}_lines`, rent.id);
                return [
                    rent.id,
                    values[(0, tax_rules_world_js_1.lineField)('tax_code')],
                    values[(0, tax_rules_world_js_1.lineField)('reason_for_another_tax_code')],
                ];
            };
            const [first] = await chosen();
            await tax.typeCode([first], 'ONLY-A');
            await rules.change(`${sales_tax_world_js_1.INVOICE}_lines`, first, {
                [(0, tax_rules_world_js_1.lineField)('reason_for_another_tax_code')]: 'Agreed in writing',
            });
            strict_1.default.match(await said(bill), /Total CAD 1,?200\.00/u);
            await on.correct({ end: rate_hires_js_1.DAY });
            await on.elapsed(40 * rate_hires_js_1.DAY);
            await on.generate();
            const [now, ...kept] = await chosen();
            strict_1.default.notEqual(now, first, 'the line was not drafted again');
            strict_1.default.deepEqual(kept, ['ONLY-A', 'Agreed in writing'], 'a chosen code was lost when the button was pressed again');
            await issue(bill);
            strict_1.default.deepEqual((await figures(bill)).slice(0, 3), [
                '1210.00',
                '110.00',
                '1320.00',
            ]);
        });
        await t.test('a charge that names a fixed code leaves a chosen one alone, however often it is pressed', async () => {
            const fixed = await hire(rate_hires_js_1.UNITS, AGREED, 2, party);
            const prices = await review(fixed, ['25', '100', '400', '1000']);
            await fixed.post((0, rate_hires_js_1.controls)(prices.html, 'confirmationGrant'));
            await (0, hire_invoices_js_1.publishedEarlier)({ pool });
            await fixed.elapsed(3 * rate_hires_js_1.DAY);
            await fixed.generate();
            const [{ line, invoice } = { line: '', invoice: '' }] = await fixed.lines();
            strict_1.default.equal((await tax.stored(`${sales_tax_world_js_1.INVOICE}_lines`, line))[(0, tax_rules_world_js_1.lineField)('tax_code')], 'NONE');
            await rules.change(`${sales_tax_world_js_1.INVOICE}_lines`, line, {
                [(0, tax_rules_world_js_1.lineField)('tax_code')]: 'ONLY-A',
                [(0, tax_rules_world_js_1.lineField)('kind_of_line')]: 'Rent',
                [(0, tax_rules_world_js_1.lineField)('reason_for_another_tax_code')]: 'Agreed',
            });
            const [task] = await Promise.all([
                fixed.refused().catch(() => fixed.generate()),
            ]);
            strict_1.default.ok(task);
            strict_1.default.deepEqual((await tax.generatedOn(invoice)).filter((id) => id !== line), [], 'a line nobody changed was drafted again');
            await books.date(invoice, DATE);
            await rules.change(sales_tax_world_js_1.INVOICE, invoice, { [tax_rules_world_js_1.PLACE]: 'Place 2' });
            await issue(invoice);
            strict_1.default.deepEqual((await figures(invoice)).slice(0, 3), [
                '400.00',
                '40.00',
                '440.00',
            ]);
        });
        await t.test('a fixed code that a person cleared, with a reason, is not put back when the line is drafted again: 84.00, not 0.00', async () => {
            const cleared = await hire(rate_hires_js_1.UNITS, AGREED, 2, party);
            await cleared.elapsed(9 * rate_hires_js_1.DAY);
            await cleared.generate();
            const [{ line, invoice } = { line: '', invoice: '' }] = await cleared.lines();
            await rules.change(`${sales_tax_world_js_1.INVOICE}_lines`, line, {
                [(0, tax_rules_world_js_1.lineField)('tax_code')]: null,
                [(0, tax_rules_world_js_1.lineField)('kind_of_line')]: 'Rent',
                [(0, tax_rules_world_js_1.lineField)('reason_for_another_tax_code')]: 'Should be taxed',
            });
            await cleared.extend(3);
            await cleared.generate();
            await books.date(invoice, DATE);
            await rules.change(sales_tax_world_js_1.INVOICE, invoice, { [tax_rules_world_js_1.PLACE]: 'Place 2' });
            await issue(invoice);
            strict_1.default.deepEqual((await figures(invoice)).slice(0, 3), ['600.00', '84.00', '684.00'], 'a cleared tax code was put back');
        });
        await t.test('a chosen code that cannot stay is named on the page of Generate charges: 140.00 instead of 100.00 is never silent', async () => {
            // Back after two weeks and two days: 1,000.00 at the list's prices and
            // at the customer's own, and the next press has nothing more to bill.
            const on = await billed('Place 2', 16 * rate_hires_js_1.DAY);
            const rent = (await rules.drafted(on.bill))[1];
            await rules.change(`${sales_tax_world_js_1.INVOICE}_lines`, rent.id, {
                [(0, tax_rules_world_js_1.lineField)('kind_of_line')]: 'Fee',
                [(0, tax_rules_world_js_1.lineField)('tax_code')]: 'ONLY-A',
                [(0, tax_rules_world_js_1.lineField)('reason_for_another_tax_code')]: 'Agreed in writing',
            });
            const pressed = await (await on.prepare()).press();
            strict_1.default.match(pressed, /The tax code that stood on a line was not kept.*“ONLY-A, Agreed in writing”.*before you issue/u, 'Generate charges dropped a chosen code without a word');
            await issue(on.bill);
            strict_1.default.deepEqual((await figures(on.bill)).slice(0, 3), [
                '1100.00',
                '140.00',
                '1240.00',
            ]);
        });
        await t.test('a code without a rate yet, or one no longer used, is not shown as "no tax"', async () => {
            await tax.code('LATER', { [sales_tax_world_js_1.TAX_A]: '10' }, '2027-01-01');
            await tax.code('OLD', { [sales_tax_world_js_1.TAX_A]: '10' });
            for (const code of ['LATER', 'OLD'])
                await rules.enter(`On ${code}`, code);
            await pool.query("UPDATE platform.tax_catalog_codes SET active=false WHERE code='OLD'");
            const invoice = await typed([{ kind: 'On LATER' }, { kind: 'On OLD' }], 'Place 1');
            const rows = (0, tax_answer_words_js_1.taxReasonRows)((await rules.reasons(invoice)));
            strict_1.default.match(rows[0][2], /^This code has no rate yet on the day of the invoice/u, 'a code without a rate is shown as no tax');
            strict_1.default.match(rows[1][2], /^This code is no longer used/u);
            strict_1.default.match((await said(invoice)) + (await said(invoice)), /Nothing was issued\./u);
        });
        await t.test('the day of the invoice picks the rule; "no answer" stops it again; the last one entered counts', async () => {
            await rules.enter('Work', 'BOTH', { from: '2026-01-01' });
            await rules.enter('Work', 'ONLY-A', { from: '2026-05-01' });
            await rules.enter('Work', null, { from: '2026-09-01' });
            const on = async (day) => {
                const invoice = await typed([{ kind: 'Work' }], 'Place 1');
                await books.date(invoice, day);
                const [line] = (await rules.reasons(invoice)).lines;
                return line.code ?? line.problem;
            };
            strict_1.default.deepEqual([
                await on('2025-12-31'),
                await on('2026-04-30'),
                await on('2026-05-01'),
                await on('2026-09-01'),
            ], ['rule', 'BOTH', 'ONLY-A', 'rule'], 'the rule of another day answered');
            await rules.enter('Work', 'NONE', { from: '2026-04-01' });
            strict_1.default.equal(await on('2026-09-01'), 'NONE');
        });
        await t.test('a rule of another company never answers here', async () => {
            const { rows: [row], } = await pool.query(`SELECT count(*)::int AS lines FROM platform.tax_rules WHERE company_id<>$1`, [books.scope[2]]);
            strict_1.default.equal(Number(row.lines), 0);
            const { rows } = await pool.query('SELECT receipt_id::text AS receipt FROM platform.tax_rules LIMIT 1');
            await pool.query(`INSERT INTO platform.tax_rules(tenant_id,environment_id,rule_id,company_id,version,kind,jurisdiction_id,effective_from,code_id,receipt_id)
               SELECT $1,$2,gen_random_uuid(),gen_random_uuid(),99,'Elsewhere','place-1','2020-01-01',code_id,$3 FROM platform.tax_catalog_codes WHERE code='BOTH'`, [books.scope[0], books.scope[1], rows[0].receipt]);
            const invoice = await typed([{ kind: 'Elsewhere' }], 'Place 1');
            const reasons = (await rules.reasons(invoice));
            strict_1.default.equal(reasons.lines[0].problem, 'rule', 'the rule of another company answered');
            strict_1.default.match((0, tax_answer_words_js_1.taxAnswerRefusal)(reasons.lines.map((answer) => ({
                name: null,
                number: answer.number,
                answer,
            }))), /^Line 1: there is no tax rule for “Elsewhere” in Place 1/u);
        });
    }, { more: [sales_tax_world_js_1.TAX_ON[0], tax_rules_world_js_1.PLACE_FIELD] });
});
