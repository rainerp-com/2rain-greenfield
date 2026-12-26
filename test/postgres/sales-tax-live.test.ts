// postgres-suite: postgres-339 (estimate 340 s)
/**
 * SALES-TAX-T3A, asked before anything else: tax turned on for an invoice type
 * and its credits while the type is in use. It has an issued bill, a voided
 * bill, a draft made by "Generate charges" and one typed by hand. The first two
 * stand to the cent; the drafts ask for a tax code, by the name of the line.
 * Rates are invented: tax A 10 %, tax B 4 %.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { hireInvoices, publishedEarlier } from '../helpers/hire-invoices.js';
import {
  controls,
  HOUR,
  UNITS,
  withHires,
  words,
} from '../helpers/rate-hires.js';
import {
  CREDIT,
  INVOICE,
  issueTaxed,
  paper,
  salesTax,
  TAX_ON,
} from '../helpers/sales-tax-world.js';

const HIRES = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'month',
  rule: 'Time rates',
  units: ['month'],
  prices: ['250'],
} as const;
/** A random ID that begins with this digit. */
const ordered = (digit: string) => digit + randomUUID().slice(1);
const since = (day: string) =>
  Date.parse(day) - Date.parse('2026-01-01') + 10 * HOUR;

test(
  'SALES-TAX-T3A: tax turned on for a type with an issued bill, a voided one and two drafts',
  { timeout: 900_000 },
  async (t) => {
    await withHires(
      'sales-tax-live',
      [HIRES],
      false,
      async (hires) => {
        const { app, pool, world, hire, review, change, rollBack, customer } =
          hires;
        const books = await hireInvoices({ app, pool, world });
        const party = await customer('Harbour Works');
        const priced = await hire(UNITS, '2026-01-01T00:00', 2);
        const shown = await review(priced, ['250']);
        await priced.post(controls(shown.html, 'confirmationGrant'));
        await publishedEarlier({ pool });
        const tax = await salesTax(hires, books);

        const generated = async () => {
          const on = await hire(UNITS, '2026-01-01T00:00', 180, party);
          await on.elapsed(since('2026-02-01'));
          await on.generate();
          const [line] = await on.lines();
          return { ...on, ...line! };
        };
        const issued = await generated();
        await books.issue(issued, '2026-02-01', '500');
        const gone = await generated();
        await books.issue(gone, '2026-02-01', '500');
        await books.voidInvoice(gone.invoice);
        const old = await generated();
        await books.issue(old, '2026-02-01', '500');
        const draft = await generated();
        // The ID of line 2 comes before the one of line 1.
        const typed = await tax.byHand(party, '2026-02-01', [
          { amount: '33.33', item: 'Cleaning', id: ordered('f') },
          { amount: '33.33', id: ordered('0') },
        ]);
        const facts = async (id: string) => ({
          values: await tax.stored(INVOICE, id),
          entries: await tax.entries(id),
          printed: await tax.printed(INVOICE, id),
        });
        const before = [await facts(issued.invoice), await facts(gone.invoice)];
        assert.deepEqual(before[0]!.entries, [
          ['openItem.issue', '1100 D 50000', '4000 C 50000'],
        ]);
        /** What one step moves on the income account, in cents. */
        const income = async (step: () => Promise<unknown>) => {
          const before = (await tax.balances())['4000']!;
          await step();
          return (await tax.balances())['4000']! - before;
        };

        await change(TAX_ON);

        await t.test(
          'the issued and the voided bill read, print and add up as before',
          async () => {
            for (const [k, id] of [issued.invoice, gone.invoice].entries()) {
              const now = await facts(id);
              const { values, ...rest } = before[k]!;
              for (const [fieldId, value] of Object.entries(values))
                assert.deepEqual(now.values[fieldId], value, fieldId);
              assert.deepEqual(
                { entries: now.entries, printed: now.printed },
                rest,
                'turning tax on changed a bill that was issued before',
              );
            }
            assert.deepEqual(await tax.figure(INVOICE, issued.invoice), [
              '500.00',
              null,
              '500.00',
              '500.00',
            ]);
          },
        );

        await t.test(
          'the draft typed by hand asks for a code and names its lines',
          async () => {
            const { said } = await tax.press(INVOICE, typed.invoice);
            assert.match(
              said,
              /“Cleaning”, line 2 have no tax code\. Type a tax code on each of them, then issue it again\. Nothing was issued\./u,
              'the lines without a tax code are not named, or not as a person counts them',
            );
            assert.equal((await tax.entries(typed.invoice)).length, 0);
          },
        );

        await t.test(
          'the generated draft asks too; a code typed on its line is taken, and Generate charges leaves it',
          async () => {
            const { said } = await tax.press(INVOICE, draft.invoice);
            assert.match(
              said,
              /has no tax code\. Type a tax code on that line/u,
              'a drafted line without a tax code was not stopped at Issue',
            );
            await books.invoke(`${INVOICE}_lines_update`, {
              recordId: draft.line,
              expectedRevision: await books.revision(
                `${INVOICE}_lines`,
                draft.line,
              ),
              patch: {
                [`northstar.app:field.${INVOICE}_lines_tax_code`]: 'BOTH',
              },
            });
            await books.date(draft.invoice, '2026-02-01');
            assert.match(
              (await draft.prepare()).shown,
              /Nothing new to charge/u,
              'the typed code is drafted away again',
            );
            assert.deepEqual(await tax.generatedOn(draft.invoice), [
              draft.line,
            ]);
            const { said: total, confirm } = await tax.press(
              INVOICE,
              draft.invoice,
            );
            assert.match(total, /Total CAD 570\.00/u);
            assert.equal(await income(confirm), -50000);
            assert.deepEqual(await tax.figure(INVOICE, draft.invoice), [
              '500.00',
              '70.00',
              '570.00',
              '570.00',
            ]);
          },
        );

        await t.test(
          'CREDIT-FREES-1: credited whole and billed again, income and tax stand once',
          async () => {
            const mine = await generated();
            await issueTaxed(tax, books.date, [mine], '2026-02-01');
            const before = await tax.balances();
            const credit = await tax.creditOf(
              { invoice: mine.invoice, party },
              '2026-02-02',
              [[mine.line, '500']],
            );
            const { said, html } = await tax.press(CREDIT, credit);
            assert.match(said, /Nothing is issued yet\..+CAD 500\.00/u);
            const review = await tax.post(CREDIT, credit, {
              ...controls(html, 'voidAgain'),
              voidAgain: 'bill',
            });
            assert.match(words(review.html), /Total CAD 570\.00/u);
            const done = await tax.post(
              CREDIT,
              credit,
              controls(review.html, 'confirmationGrant'),
            );
            assert.ok(done.status < 400, words(done.html));
            await mine.generate();
            const [again] = (await mine.lines()).filter(
              ({ invoice }) => invoice !== mine.invoice,
            );
            assert.ok(again, 'the time was not free');
            assert.deepEqual(
              await issueTaxed(tax, books.date, [again], '2026-02-03'),
              ['500.00', '70.00', '570.00', '570.00'],
            );
            const now = await tax.balances();
            // The receivable too: 570.00 is owed once.
            assert.deepEqual(now, before, 'income or tax stands twice');
          },
        );

        await t.test(
          'an invoice issued before tax is credited without tax',
          async () => {
            const credit = await tax.creditOf(
              { invoice: issued.invoice, party },
              '2026-02-02',
              [[issued.line, '100']],
            );
            const { said, confirm } = await tax.press(CREDIT, credit);
            assert.match(said, /Total CAD 100\.00/u);
            assert.equal(await income(confirm), 10000);
            assert.deepEqual((await tax.figure(CREDIT, credit)).slice(0, 3), [
              '100.00',
              '0.00',
              '100.00',
            ]);
            assert.deepEqual(await tax.entries(credit), [
              ['openItem.issue', '1100 C 10000', '4000 D 10000'],
            ]);
          },
        );
        await t.test(
          'a bill issued before tax is voided after it: its own two lines, and no tax',
          async () => {
            const moved = await income(() =>
              tax
                .voided(INVOICE, old.invoice)
                .catch((error: unknown) =>
                  assert.fail(
                    `a bill issued before tax could not be voided: ${String(error)}`,
                  ),
                ),
            );
            assert.equal(moved, 50000);
            assert.deepEqual(await tax.entries(old.invoice), [
              ['openItem.issue', '1100 D 50000', '4000 C 50000'],
              ['openItem.void', '1100 C 50000', '4000 D 50000'],
            ]);
            assert.equal((await tax.figure(INVOICE, old.invoice))[3], '0.00');
          },
        );
        await t.test(
          'the change rolled back: a taxed bill is not credited without its tax, and its void still mirrors it',
          async () => {
            const taxed = await tax.printed(INVOICE, draft.invoice);
            assert.match(taxed, /Tax A/u, 'the taxed bill prints no tax');
            await rollBack();
            assert.equal(
              await tax.printed(INVOICE, draft.invoice),
              taxed,
              'an issued bill lost its tax on paper',
            );
            const credit = await tax.creditOf(
              { invoice: draft.invoice, party },
              '2026-02-02',
              [[draft.line, '100']],
            );
            const { said } = await tax.press(CREDIT, credit);
            assert.match(
              said,
              /was issued with sales tax, and this kind of credit has none now/u,
              'a taxed invoice was credited and its tax kept',
            );
            await tax.voided(INVOICE, draft.invoice);
            const [, mirrored] = await tax.entries(draft.invoice);
            assert.deepEqual(mirrored, [
              'openItem.void',
              '1100 C 57000',
              '2100 D 5000',
              '2110 D 2000',
              '4000 D 50000',
            ]);
          },
        );
      },
      {
        onTestClock: true,
        credits: true,
        unitRates: { unit: 'month', also: [], schedule: 'month' },
        more: [paper(INVOICE, 'Hire invoice'), paper(CREDIT, 'Hire credit')],
      },
    );
  },
);
