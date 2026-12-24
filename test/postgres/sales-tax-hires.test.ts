// postgres-suite: postgres-360 (estimate 260 s)
/**
 * SALES-TAX-T3A, closing round: the other two places that say what to credit,
 * each pressed once on an invoice with sales tax. Rates are invented: tax A
 * 10 %, tax B 4 %. Worked out by hand:
 *
 * - 28 days billed ahead for 1,000.00 and a waiver of 120.00: 1,276.80 with
 *   tax. Back after 10 days: 300.00 and 36.00 are drafted, 383.04 with tax.
 * - 7 days at 30.00 are 210.00, 239.40 with tax; back after 5 days it is 60.00
 *   too much. Goodwill of 57.00 is used on the invoice: it holds tax and 60.00
 *   does not, so no difference of the two is named.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AGREED,
  AHEAD,
  usedOn,
  withAheadHires,
} from '../helpers/credit-ahead-world.js';
import { done, put, says } from '../helpers/hire-corrections.js';
import { hireInvoices, publishedEarlier } from '../helpers/hire-invoices.js';
import {
  controls,
  DAY,
  HOUR,
  type HireRule,
  withHires,
  words,
} from '../helpers/rate-hires.js';
import {
  CREDIT,
  INVOICE,
  salesTax,
  TAX_ON,
  type SalesTax,
} from '../helpers/sales-tax-world.js';

/** A code typed on every drafted line, the invoice dated and issued. */
const issueTaxed = async (
  tax: SalesTax,
  date: (invoice: string, day: string) => Promise<void>,
  lines: readonly { readonly invoice: string; readonly line: string }[],
  day: string,
) => {
  const { invoice } = lines[0]!;
  await tax.typeCode(
    lines.map(({ line }) => line),
    'BOTH',
  );
  await date(invoice, day);
  await (await tax.press(INVOICE, invoice)).confirm();
  return tax.figure(INVOICE, invoice);
};

test(
  'time billed ahead with tax and not used: the draft gives its tax back at Issue',
  { timeout: 900_000 },
  async () => {
    await withAheadHires(
      'sales-tax-ahead',
      AHEAD,
      async ({ hires, books, review, drafted }) => {
        const { hire, customer, change } = hires;
        const tax = await salesTax(hires, books);
        await change(TAX_ON);
        const party = await customer('Harbour Works');
        const on = await hire(AHEAD, AGREED, 90, party);
        const returned = await on.out(null);
        await on.elapsed(2 * HOUR);
        await on.generate();
        const billed = await issueTaxed(
          tax,
          books.date,
          await on.lines(),
          '2026-06-01',
        );
        assert.deepEqual(billed, ['1120.00', '156.80', '1276.80', '1276.80']);
        await on.elapsed(28 * DAY + HOUR);
        await returned(29 * DAY);
        await on.correct({ end: (10 - 29) * DAY });
        await on.elapsed(40 * DAY);
        await (await review(on)).confirm();
        const lines = await drafted(on);
        assert.deepEqual(
          lines.map(({ cents }) => cents).sort((a, b) => b - a),
          [30_000, 3_600],
        );
        const { credit } = lines[0]!;
        const { said, confirm } = await tax.press(CREDIT, credit);
        assert.match(said, /Total CAD 383\.04/u);
        await confirm();
        assert.deepEqual((await tax.figure(CREDIT, credit)).slice(0, 3), [
          '336.00',
          '47.04',
          '383.04',
        ]);
      },
    );
  },
);

const HIRES = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'end',
  rule: 'Day rate',
  units: ['day'],
  prices: ['30'],
  corrections: true,
} as const satisfies HireRule;

test(
  'a corrected return on a taxed invoice: an amount before tax and a credit with tax are never taken off each other',
  { timeout: 900_000 },
  async () => {
    await withHires(
      'sales-tax-corrected',
      [HIRES],
      false,
      async (hires) => {
        const { app, pool, world, hire, customer, change } = hires;
        const first = await hire(HIRES, AGREED, 2);
        const form = controls(
          await first.get(true),
          'name="priceAmount0"',
          `name="pricePlan" value="${HIRES.rule}"`,
        );
        const priced = await first.post({
          ...form,
          priceAmount0: '30',
          priceFrom: '2026-01-01',
        });
        await first.post(controls(priced.html, 'confirmationGrant'));
        await publishedEarlier({ pool });
        const books = await hireInvoices({ app, pool, world });
        const tax = await salesTax(hires, books);
        await change(TAX_ON);
        const party = await customer('Back early');
        const on = await hire(HIRES, AGREED, 90, party);
        await on.out(7 * DAY);
        await on.elapsed(8 * DAY);
        await on.generate();
        const [line] = await on.lines();
        assert.deepEqual(
          await issueTaxed(tax, books.date, [line!], '2026-05-12'),
          ['210.00', '29.40', '239.40', '239.40'],
        );
        await usedOn(books).use('custom_goodwill', party, line!.invoice, '57');
        const earlier = await put(on, 'back', '2026-05-09T10:00');
        assert.match(
          earlier.shown,
          /CAD 60\.00 too much: CAD 60\.00 before sales tax is to be credited on HI-\S+\. GW-\d+ CAD 57\.00, sales tax included, was used there already and names no line\./u,
          'a credit with tax is taken off an amount without it',
        );
        assert.doesNotMatch(earlier.shown, /CAD 3\.00/u);
        await done(earlier.press());
        says(
          words(await on.get()) + (await on.prepare()).shown,
          'CAD 60.00 before sales tax is to be credited on ',
        );
      },
      { onTestClock: true, credits: true },
    );
  },
);
