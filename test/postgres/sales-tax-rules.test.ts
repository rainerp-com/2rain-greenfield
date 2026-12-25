// postgres-suite: postgres-501 (estimate 240 s)
/**
 * SALES-TAX-T4A: the company's own rules name the tax code of each line, by its
 * kind and its place, and the invoice says why. Invented: tax A 10 %, tax B 4 %.
 * 28 days for 1,000.00 and a cover of 10 % = 100.00; Rent bears both taxes and
 * Fee only A: A 110.00, B 40.00, in all 1,250.00.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  taxAnswerRefusal,
  taxReasonRows,
} from '../../packages/canonical-model/src/tax-answer-words.js';
import { hireInvoices, publishedEarlier } from '../helpers/hire-invoices.js';
import {
  controls,
  DAY,
  UNITS,
  withHires,
  words,
} from '../helpers/rate-hires.js';
import {
  atOnce,
  INVOICE,
  salesTax,
  TAX_A,
  TAX_ON,
} from '../helpers/sales-tax-world.js';
import {
  HANDED_OVER,
  HIRE_TYPE,
  lineField,
  PLACE,
  PLACE_FIELD,
  RULED_HIRES,
  RULES_ON,
  taxRules,
} from '../helpers/tax-rules-world.js';

const AGREED = '2026-05-04T10:00';
const DATE = '2026-06-01';

test(
  'SALES-TAX-T4A: the tax code of each line by the rules of the company, and why',
  { timeout: 900_000 },
  async (t) => {
    await withHires(
      'sales-tax-rules',
      [RULED_HIRES],
      false,
      async (hires) => {
        const { app, pool, world, hire, review, change, customer } = hires;
        const books = await hireInvoices({ app, pool, world });
        const party = await customer('Harbour Works');
        const priced = await hire(RULED_HIRES, AGREED, 2);
        const shown = await review(priced, RULED_HIRES.prices);
        const done = await priced.post(
          controls(shown.html, 'confirmationGrant'),
        );
        assert.equal(done.status, 303, words(done.html));
        await publishedEarlier({ pool });
        const tax = await salesTax(hires, books);
        const rules = taxRules(hires);

        /** A dated draft of 28 days and the cover, for a hire at a place. */
        const billed = async (
          place: string | null = 'Place 1',
          back: number | null = null,
        ) => {
          const on = await hire(RULED_HIRES, AGREED, 90, party);
          if (place !== null)
            await rules.change(HIRE_TYPE, on.recordId, {
              [HANDED_OVER]: place,
            });
          await on.out(back);
          await on.elapsed(back === null ? 18 * DAY : back + DAY);
          await on.generate();
          const [line] = await on.lines();
          const { invoice } = line!;
          await books.date(invoice, DATE);
          return { ...on, bill: invoice };
        };
        const said = async (invoice: string) =>
          (await tax.press(INVOICE, invoice)).said;
        const issue = async (invoice: string) => {
          const { said, confirm } = await tax.press(INVOICE, invoice);
          const { status, html } = await confirm();
          assert.ok(status < 400, words(html).slice(0, 600));
          return said;
        };
        const figures = (invoice: string) => tax.figure(INVOICE, invoice);

        const before = await billed(null);
        await tax.typeCode(await tax.generatedOn(before.bill), 'BOTH');
        await issue(before.bill);
        assert.deepEqual((await figures(before.bill)).slice(0, 3), [
          '1100.00',
          '154.00',
          '1254.00',
        ]);

        await change([RULES_ON]);

        await t.test(
          'an invoice issued before the rules were turned on stays as it was, and shows no reason',
          async () => {
            assert.deepEqual((await figures(before.bill)).slice(0, 3), [
              '1100.00',
              '154.00',
              '1254.00',
            ]);
            assert.equal(await rules.reasons(before.bill), null);
          },
        );

        const first = await billed();
        await t.test(
          'without a rule nothing is guessed: each line is named, and nothing is issued',
          async () => {
            assert.deepEqual(
              (await rules.drafted(first.bill)).map(({ kind }) => kind),
              ['Fee', 'Rent'],
            );
            const text = await said(first.bill);
            assert.match(
              text,
              /there is no tax rule for “Rent” in Place 1\. Ask whoever keeps the Sales tax page/u,
              'a line without a rule is not named',
            );
            assert.match(text, /there is no tax rule for “Fee” in Place 1/u);
            assert.match(text, /Nothing was issued\./u);
            assert.deepEqual(await tax.entries(first.bill), []);
          },
        );

        await rules.enter('Rent', 'BOTH');
        await t.test(
          'one rule is missing: only that line is named',
          async () => {
            const text = await said(first.bill);
            assert.match(text, /there is no tax rule for “Fee” in Place 1/u);
            assert.doesNotMatch(text, /for “Rent”/u);
          },
        );
        await rules.enter('Fee', 'ONLY-A');

        await t.test(
          'Rent with A and B, Fee with A: A 110.00, B 40.00, in all 1,250.00, and the entry',
          async () => {
            const draft = await rules.reasons(first.bill);
            assert.equal(draft?.issued, false);
            const text = await issue(first.bill);
            assert.match(text, /Total CAD 1,?250\.00/u);
            assert.deepEqual(
              await figures(first.bill),
              ['1100.00', '150.00', '1250.00', '1250.00'],
              'the taxes by the rules are not 110.00 and 40.00',
            );
            assert.deepEqual(await tax.entries(first.bill), [
              [
                'openItem.issue',
                '1100 D 125000',
                '2100 C 11000',
                '2110 C 4000',
                '4000 C 110000',
              ],
            ]);
            const issued = await rules.reasons(first.bill);
            assert.equal(issued?.issued, true);
            const rows = (all: NonNullable<typeof issued>) =>
              taxReasonRows(all)
                .map(([, code, why]) => [code, why])
                .sort();
            assert.deepEqual(rows(issued), [
              [
                'BOTH',
                'Tax A 10 %, Tax B 4 %. Rent, Place 1, rule from 2020-01-01',
              ],
              ['ONLY-A', 'Tax A 10 %. Fee, Place 1, rule from 2020-01-01'],
            ]);
            assert.deepEqual(rows(draft!), rows(issued));
            const page = words(await tax.page(INVOICE, first.bill));
            assert.match(page, /Tax code of each line/u);
            assert.match(page, /Rent, Place 1, rule from 2020-01-01/u);
          },
        );

        const waiting = await billed();
        await rules.enter('Rent', 'ONLY-A');
        await t.test(
          'a rule changed between the draft and Issue: refused with both codes',
          async () => {
            const text = await said(waiting.bill);
            assert.match(
              text,
              /when it was drafted its tax code was BOTH; now the rule for “Rent” in Place 1 from 2020-01-01 says ONLY-A\. Type ONLY-A on the line to take it, or BOTH and the reason to keep it\./u,
              'a rule changed after drafting is not said with both codes',
            );
            assert.doesNotMatch(text, /“Fee”/u);
            assert.deepEqual(await tax.entries(waiting.bill), []);
          },
        );
        await t.test(
          'what was issued before that change keeps its code and its reason, and its void mirrors it',
          async () => {
            const kept = taxReasonRows((await rules.reasons(first.bill))!);
            assert.deepEqual(
              kept.map(([, code]) => code).sort(),
              ['BOTH', 'ONLY-A'],
              'a later rule changed the reason of an issued invoice',
            );
            await tax.voided(INVOICE, first.bill);
            assert.deepEqual((await tax.entries(first.bill))[1]!.slice(1), [
              '1100 C 125000',
              '2100 D 11000',
              '2110 D 4000',
              '4000 D 110000',
            ]);
          },
        );
        await t.test(
          'the new code typed on the drafted line is taken: A 110.00, in all 1,210.00',
          async () => {
            const rent = (await rules.drafted(waiting.bill))[1]!;
            await tax.typeCode([rent.id], 'ONLY-A');
            await issue(waiting.bill);
            assert.deepEqual((await figures(waiting.bill)).slice(0, 3), [
              '1100.00',
              '110.00',
              '1210.00',
            ]);
          },
        );

        const chosen = await billed();
        await t.test(
          'another code needs a reason, on a line a button drafted too, and the reason is kept',
          async () => {
            const rent = (await rules.drafted(chosen.bill))[1]!;
            await tax.typeCode([rent.id], 'NONE');
            const text = await said(chosen.bill);
            assert.match(
              text,
              /its tax code is NONE, but the rule for “Rent” in Place 1 from 2020-01-01 says ONLY-A\. Type ONLY-A, or keep NONE and type the reason\./u,
              'another code without a reason is not stopped',
            );
            await rules.change(`${INVOICE}_lines`, rent.id, {
              [lineField('reason_for_another_tax_code')]: 'Agreed in writing',
            });
            await issue(chosen.bill);
            assert.deepEqual((await figures(chosen.bill)).slice(0, 3), [
              '1100.00',
              '10.00',
              '1110.00',
            ]);
            assert.ok(
              taxReasonRows((await rules.reasons(chosen.bill))!).some(
                ([, code, why]) =>
                  code === 'NONE' &&
                  why ===
                    'No tax. Chosen by a person: Agreed in writing. The rule says ONLY-A.',
              ),
              'the reason of a chosen code is not kept',
            );
          },
        );

        const typed = async (
          lines: readonly Record<string, string>[],
          place?: string,
        ) => {
          const bill = await tax.byHand(
            party,
            DATE,
            lines.map(({ code }) => ({
              amount: '100',
              ...(code && { code }),
            })),
          );
          for (const [k, { kind }] of lines.entries())
            if (kind)
              await rules.change(`${INVOICE}_lines`, bill.lines[k]!, {
                [lineField('kind_of_line')]: kind,
              });
          if (place)
            await rules.change(INVOICE, bill.invoice, { [PLACE]: place });
          return bill.invoice;
        };
        await t.test(
          'a line typed by a person meets the same check: its kind, and the place of the invoice',
          async () => {
            const invoice = await typed([
              { kind: 'fee' },
              {},
              { code: 'BOTH' },
            ]);
            const first = await said(invoice);
            assert.match(
              first,
              /Line 1: neither what it was drafted from nor this invoice names a place/u,
            );
            assert.match(
              first,
              /Line 2: it does not say what kind of line it is/u,
            );
            assert.match(
              first,
              /Line 3: it does not say what kind of line it is/u,
              'a typed code without a reason passed the check',
            );
            const placed = await typed([{ kind: 'fee' }], 'Plce 1');
            assert.match(
              await said(placed),
              /“Plce 1” is not a place on the Sales tax page/u,
            );
            await rules.change(INVOICE, placed, { [PLACE]: ' place 1 ' });
            await issue(placed);
            assert.deepEqual((await figures(placed)).slice(0, 3), [
              '100.00',
              '10.00',
              '110.00',
            ]);
          },
        );

        await t.test(
          'a rule entered while an invoice is being issued waits for it',
          async () => {
            const invoice = await typed([{ kind: 'Fee' }], 'Place 1');
            const { confirm } = await tax.press(INVOICE, invoice);
            const scope = books.scope as [string, string, string];
            assert.deepEqual(
              await atOnce(pool, scope, confirm, () =>
                rules.enter('Fee', 'NONE'),
              ),
              ['done', 'done', 0],
            );
            assert.deepEqual(
              (await figures(invoice)).slice(0, 3),
              ['100.00', '10.00', '110.00'],
              'a rule entered meanwhile reached an invoice under way',
            );
            await rules.enter('Fee', 'ONLY-A');
          },
        );

        const other = await rules.place('Place 2');
        await rules.enter('Rent', 'BOTH', { place: other });
        await rules.enter('Fee', 'NONE', { place: other });
        await t.test(
          'the place is that of the record a line came from; the invoice is asked only where it has none',
          async () => {
            const there = await billed('Place 2');
            await rules.change(INVOICE, there.bill, { [PLACE]: 'Place 1' });
            await issue(there.bill);
            assert.deepEqual(
              (await figures(there.bill)).slice(0, 3),
              ['1100.00', '140.00', '1240.00'],
              'the place of the invoice came before that of the hire',
            );
            const nowhere = await billed(null);
            assert.match(
              await said(nowhere.bill),
              /nor this invoice names a place/u,
            );
            await rules.change(INVOICE, nowhere.bill, { [PLACE]: 'Place 2' });
            await issue(nowhere.bill);
            assert.deepEqual((await figures(nowhere.bill)).slice(1, 3), [
              '140.00',
              '1240.00',
            ]);
          },
        );

        await t.test(
          "a person's code and reason stay when the button drafts 1,000.00 again as 1,100.00: tax 110.00, not 154.00",
          async () => {
            // Two weeks and two days are 1,000.00, one day more is 1,100.00.
            const on = await hire(RULED_HIRES, AGREED, 90, party);
            await rules.change(HIRE_TYPE, on.recordId, {
              [HANDED_OVER]: 'Place 2',
            });
            const own = await review(on, ['100', '400', '1100', '10'], 'own');
            const saved = await on.post(
              controls(own.html, 'confirmationGrant'),
            );
            assert.equal(saved.status, 303, words(saved.html));
            await publishedEarlier({ pool });
            await on.out(16 * DAY);
            await on.elapsed(20 * DAY);
            await on.generate();
            const bill = (await on.lines())[0]!.invoice;
            await books.date(bill, DATE);
            const chosen = async () => {
              const rent = (await rules.drafted(bill))[1]!;
              const values = await tax.stored(`${INVOICE}_lines`, rent.id);
              return [
                rent.id,
                values[lineField('tax_code')],
                values[lineField('reason_for_another_tax_code')],
              ];
            };
            const [first] = await chosen();
            await tax.typeCode([first as string], 'ONLY-A');
            await rules.change(`${INVOICE}_lines`, first as string, {
              [lineField('reason_for_another_tax_code')]: 'Agreed in writing',
            });
            assert.match(await said(bill), /Total CAD 1,?200\.00/u);
            await on.correct({ end: DAY });
            await on.elapsed(40 * DAY);
            await on.generate();
            const [now, ...kept] = await chosen();
            assert.notEqual(now, first, 'the line was not drafted again');
            assert.deepEqual(
              kept,
              ['ONLY-A', 'Agreed in writing'],
              'a chosen code was lost when the button was pressed again',
            );
            await issue(bill);
            assert.deepEqual((await figures(bill)).slice(0, 3), [
              '1210.00',
              '110.00',
              '1320.00',
            ]);
          },
        );
        await t.test(
          'a charge that names a fixed code leaves a chosen one alone, however often it is pressed',
          async () => {
            const fixed = await hire(UNITS, AGREED, 2, party);
            const prices = await review(fixed, ['25', '100', '400', '1000']);
            await fixed.post(controls(prices.html, 'confirmationGrant'));
            await publishedEarlier({ pool });
            await fixed.elapsed(3 * DAY);
            await fixed.generate();
            const [{ line, invoice } = { line: '', invoice: '' }] =
              await fixed.lines();
            assert.equal(
              (await tax.stored(`${INVOICE}_lines`, line))[
                lineField('tax_code')
              ],
              'NONE',
            );
            await rules.change(`${INVOICE}_lines`, line, {
              [lineField('tax_code')]: 'ONLY-A',
              [lineField('kind_of_line')]: 'Rent',
              [lineField('reason_for_another_tax_code')]: 'Agreed',
            });
            const [task] = await Promise.all([
              fixed.refused().catch(() => fixed.generate()),
            ]);
            assert.ok(task);
            assert.deepEqual(
              (await tax.generatedOn(invoice)).filter((id) => id !== line),
              [],
              'a line nobody changed was drafted again',
            );
            await books.date(invoice, DATE);
            await rules.change(INVOICE, invoice, { [PLACE]: 'Place 2' });
            await issue(invoice);
            assert.deepEqual((await figures(invoice)).slice(0, 3), [
              '400.00',
              '40.00',
              '440.00',
            ]);
          },
        );
        await t.test(
          'a fixed code that a person cleared, with a reason, is not put back when the line is drafted again: 84.00, not 0.00',
          async () => {
            const cleared = await hire(UNITS, AGREED, 2, party);
            await cleared.elapsed(9 * DAY);
            await cleared.generate();
            const [{ line, invoice } = { line: '', invoice: '' }] =
              await cleared.lines();
            await rules.change(`${INVOICE}_lines`, line, {
              [lineField('tax_code')]: null,
              [lineField('kind_of_line')]: 'Rent',
              [lineField('reason_for_another_tax_code')]: 'Should be taxed',
            });
            await cleared.extend(3);
            await cleared.generate();
            await books.date(invoice, DATE);
            await rules.change(INVOICE, invoice, { [PLACE]: 'Place 2' });
            await issue(invoice);
            assert.deepEqual(
              (await figures(invoice)).slice(0, 3),
              ['600.00', '84.00', '684.00'],
              'a cleared tax code was put back',
            );
          },
        );
        await t.test(
          'a chosen code that cannot stay is named on the page of Generate charges: 140.00 instead of 100.00 is never silent',
          async () => {
            // Back after two weeks and two days: 1,000.00 at the list's prices and
            // at the customer's own, and the next press has nothing more to bill.
            const on = await billed('Place 2', 16 * DAY);
            const rent = (await rules.drafted(on.bill))[1]!;
            await rules.change(`${INVOICE}_lines`, rent.id, {
              [lineField('kind_of_line')]: 'Fee',
              [lineField('tax_code')]: 'ONLY-A',
              [lineField('reason_for_another_tax_code')]: 'Agreed in writing',
            });
            const pressed = await (await on.prepare()).press();
            assert.match(
              pressed,
              /The tax code that stood on a line was not kept.*“ONLY-A, Agreed in writing”.*before you issue/u,
              'Generate charges dropped a chosen code without a word',
            );
            await issue(on.bill);
            assert.deepEqual((await figures(on.bill)).slice(0, 3), [
              '1100.00',
              '140.00',
              '1240.00',
            ]);
          },
        );
        await t.test(
          'a code without a rate yet, or one no longer used, is not shown as "no tax"',
          async () => {
            await tax.code('LATER', { [TAX_A]: '10' }, '2027-01-01');
            await tax.code('OLD', { [TAX_A]: '10' });
            for (const code of ['LATER', 'OLD'])
              await rules.enter(`On ${code}`, code);
            await pool.query(
              "UPDATE platform.tax_catalog_codes SET active=false WHERE code='OLD'",
            );
            const invoice = await typed(
              [{ kind: 'On LATER' }, { kind: 'On OLD' }],
              'Place 1',
            );
            const rows = taxReasonRows((await rules.reasons(invoice))!);
            assert.match(
              rows[0]![2],
              /^This code has no rate yet on the day of the invoice/u,
              'a code without a rate is shown as no tax',
            );
            assert.match(rows[1]![2], /^This code is no longer used/u);
            assert.match(
              (await said(invoice)) + (await said(invoice)),
              /Nothing was issued\./u,
            );
          },
        );
        await t.test(
          'the day of the invoice picks the rule; "no answer" stops it again; the last one entered counts',
          async () => {
            await rules.enter('Work', 'BOTH', { from: '2026-01-01' });
            await rules.enter('Work', 'ONLY-A', { from: '2026-05-01' });
            await rules.enter('Work', null, { from: '2026-09-01' });
            const on = async (day: string) => {
              const invoice = await typed([{ kind: 'Work' }], 'Place 1');
              await books.date(invoice, day);
              const [line] = (await rules.reasons(invoice))!.lines;
              return line!.code ?? line!.problem;
            };
            assert.deepEqual(
              [
                await on('2025-12-31'),
                await on('2026-04-30'),
                await on('2026-05-01'),
                await on('2026-09-01'),
              ],
              ['rule', 'BOTH', 'ONLY-A', 'rule'],
              'the rule of another day answered',
            );
            await rules.enter('Work', 'NONE', { from: '2026-04-01' });
            assert.equal(await on('2026-09-01'), 'NONE');
          },
        );

        await t.test(
          'a rule of another company never answers here',
          async () => {
            const {
              rows: [row],
            } = await pool.query<{ lines: never[] }>(
              `SELECT count(*)::int AS lines FROM platform.tax_rules WHERE company_id<>$1`,
              [books.scope[2]],
            );
            assert.equal(Number(row!.lines), 0);
            const { rows } = await pool.query<{ receipt: string }>(
              'SELECT receipt_id::text AS receipt FROM platform.tax_rules LIMIT 1',
            );
            await pool.query(
              `INSERT INTO platform.tax_rules(tenant_id,environment_id,rule_id,company_id,version,kind,jurisdiction_id,effective_from,code_id,receipt_id)
               SELECT $1,$2,gen_random_uuid(),gen_random_uuid(),99,'Elsewhere','place-1','2020-01-01',code_id,$3 FROM platform.tax_catalog_codes WHERE code='BOTH'`,
              [books.scope[0], books.scope[1], rows[0]!.receipt],
            );
            const invoice = await typed([{ kind: 'Elsewhere' }], 'Place 1');
            const reasons = (await rules.reasons(invoice))!;
            assert.equal(
              reasons.lines[0]!.problem,
              'rule',
              'the rule of another company answered',
            );
            assert.match(
              taxAnswerRefusal(
                reasons.lines.map((answer) => ({
                  name: null,
                  number: answer.number,
                  answer,
                })),
              )!,
              /^Line 1: there is no tax rule for “Elsewhere” in Place 1/u,
            );
          },
        );
      },
      { more: [TAX_ON[0]!, PLACE_FIELD] },
    );
  },
);
