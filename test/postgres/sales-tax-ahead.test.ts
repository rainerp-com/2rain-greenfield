// postgres-suite: postgres-458 (estimate 240 s)
/**
 * SALES-TAX-T3A, closing round: the button that credits time billed ahead and
 * not used, on an invoice with sales tax. Rates are invented: tax A 10 %, tax
 * B 4 %. 28 days billed ahead for 1,000.00 and a waiver of 120.00 are 1,276.80
 * with tax. Back after 10 days: 300.00 and 36.00 are drafted, 383.04 with tax.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AGREED,
  AHEAD,
  withAheadHires,
} from '../helpers/credit-ahead-world.js';
import { DAY, HOUR } from '../helpers/rate-hires.js';
import {
  CREDIT,
  issueTaxed,
  salesTax,
  TAX_ON,
} from '../helpers/sales-tax-world.js';

test(
  'time billed ahead with tax and not used: the draft gives its tax back at Issue',
  { timeout: 900_000 },
  async () => {
    await withAheadHires(
      'sales-tax-ahead',
      AHEAD,
      async ({ hires, books, review, drafted }) => {
        const { hire, customer } = hires;
        const tax = await salesTax(hires, books);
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
        const { said } = await tax.press(CREDIT, credit);
        assert.match(said, /Total CAD 383\.04/u);
        // By its own operation: the page's one press for "issue and use" fails
        // on such a credit without tax too (see the record).
        await tax.issue(
          CREDIT,
          credit,
          lines.map(({ line }) => line),
        );
        assert.deepEqual((await tax.figure(CREDIT, credit)).slice(0, 3), [
          '336.00',
          '47.04',
          '383.04',
        ]);
      },
      { more: TAX_ON },
    );
  },
);
