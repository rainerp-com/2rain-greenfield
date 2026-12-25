// postgres-suite: postgres-460 (estimate 240 s)
/**
 * SALES-TAX-T3A, closing round: what a corrected return says is too much, on an
 * invoice with sales tax. Rates are invented: tax A 10 %, tax B 4 %. 7 days at
 * 30.00 are 210.00, 239.40 with tax; back after 5 days it is 60.00 too much.
 * Goodwill of 57.00 is used on the invoice: it holds tax and 60.00 does not, so
 * no difference of the two is named.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { AGREED, usedOn } from '../helpers/credit-ahead-world.js';
import { done, put, says } from '../helpers/hire-corrections.js';
import { hireInvoices, publishedEarlier } from '../helpers/hire-invoices.js';
import {
  controls,
  DAY,
  type HireRule,
  withHires,
  words,
} from '../helpers/rate-hires.js';
import { issueTaxed, salesTax, TAX_ON } from '../helpers/sales-tax-world.js';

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
        const { app, pool, world, hire, customer } = hires;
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
      { onTestClock: true, credits: true, payments: true, more: TAX_ON },
    );
  },
);
