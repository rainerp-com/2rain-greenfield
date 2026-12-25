// postgres-suite: postgres-465 (estimate 200 s)
/**
 * SALES-TAX-T3A, closing round: the button that credits returned goods, on an
 * invoice with sales tax. What is left of the invoice holds tax and the lines
 * do not. Rates are invented: tax A 10 %, tax B 4 %. Worked out by hand:
 *
 * | billed       | used already            | left   | the draft               |
 * |--------------|-------------------------|--------|-------------------------|
 * | 100 + 14     | nothing                 | 114.00 | 100.00, 114.00 with tax |
 * | 100 + 14     | goodwill 40.00          |  74.00 | 64.91 + 6.49 + 2.60     |
 * | 50, 50 + 14  | goodwill 40.00          |  74.00 | 50.00 and 14.91         |
 * | 100 + 14     | line 50 + 7, goodwill 57|   0.00 | nothing                 |
 * | 100 + 14     | goodwill 113.86         |   0.14 | 0.12 + 0.01 (0.13: 0.15)|
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  draftSalesTax,
  salesTaxTargets,
} from '../../packages/customization/src/index.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  returnCreditBench,
  returnCreditInitial,
} from '../helpers/return-credit-world.js';
import { taxCatalog } from '../helpers/sales-tax-world.js';
import { BILL, CREDIT } from '../helpers/staff-held-money.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';

const taxOn = {
  name: 'Sales tax',
  draft: (authored: unknown) => {
    const targets = salesTaxTargets(authored);
    const invoice = `northstar.app:entity.${BILL}`;
    const { makers } = targets.find((one) => one.invoice === invoice)!;
    return draftSalesTax(targets, {
      invoice,
      codes: Object.fromEntries(makers.map(({ maker }) => [maker, 'BOTH'])),
    });
  },
};

test('the credit for returned goods on a taxed invoice reckons with tax', async (t) => {
  await withStaffBrowser(
    async (f) => {
      const session = await passkeyPlanningSession(f);
      const w = await returnCreditBench(f, session);
      const { b } = w;
      await taxCatalog(f.pool, w.scope as [string, string, string]);
      const kit = await w.item('KIT-T', '500');
      let orders = 0;
      /** Billed with tax, and `used` of it covered by a credit of goodwill. */
      const sold = async (amounts: readonly string[], used?: string) => {
        const order = await w.order(
          `Taxed ${String(++orders)}`,
          ...amounts.map((amount) => [kit, '1', amount] as const),
        );
        const slip = await w.ship(order.id);
        const invoice = await w.billed(order.id);
        const { number } = await b.header(BILL, invoice.id);
        const goodwill = async (amount: string) =>
          w.useTyped((await w.typed(amount)).id, invoice.id, amount);
        if (used) await goodwill(used);
        const allBack = () =>
          w.back(
            order.id,
            slip,
            order.lines.map((line) => [line, '1'] as const),
          );
        return { ...order, invoice, number, goodwill, allBack };
      };
      const said = async (order: string) => {
        const shown = await w.preview(order);
        assert.equal(shown?.kind, 'preview', JSON.stringify(shown));
        return (shown as { summary: string }).summary;
      };
      /** Drafts it, and issues what was drafted: its lines and its total. */
      const credited = async (order: string, invoice: string) => {
        await w.done(w.draftCredit(order));
        const [draft, ...more] = (await w.credits()).filter(
          (c) => c.state === 'draft' && c.invoice === invoice,
        );
        assert.ok(draft && !more.length, 'expected one draft credit');
        await b.issue(CREDIT, draft.id);
        const { rows } = await f.pool.query<{ total: string }>(
          'SELECT grand_total::text AS total FROM platform.document_tax_assessments WHERE record_id=$1',
          [draft.id],
        );
        return [...draft.lines.map((l) => Number(l.amount)), rows[0]!.total];
      };
      const owed = async (invoice: string) =>
        Number((await b.header(BILL, invoice)).balance);

      await t.test('nothing used: the whole line, and its tax', async () => {
        const s = await sold(['100']);
        assert.equal(await owed(s.invoice.id), 114);
        await s.allBack();
        assert.doesNotMatch(await said(s.id), /is left to credit/u);
        assert.deepEqual(await credited(s.id, s.invoice.id), [100, '114.00']);
        assert.equal(await owed(s.invoice.id), 0);
      });

      await t.test(
        'goodwill of 40.00 used: 64.91 before tax is 74.00 with it, and Issue takes it',
        async () => {
          const s = await sold(['100'], '40');
          await s.allBack();
          const summary = await said(s.id);
          assert.ok(
            summary.includes(
              `Only CAD 74.00 of ${s.number} is left to credit, sales tax included; the goods were billed at CAD 114.00 with tax. The draft takes back CAD 64.91 before tax, CAD 74.00 with it.`,
            ),
            `the button does not reckon with tax: ${summary}`,
          );
          assert.deepEqual(await credited(s.id, s.invoice.id), [
            64.91,
            '74.00',
          ]);
          assert.equal(await owed(s.invoice.id), 0);
        },
      );

      await t.test('two lines: the first whole, then what fits', async () => {
        const s = await sold(['50', '50'], '40');
        await s.allBack();
        assert.deepEqual(await credited(s.id, s.invoice.id), [
          50,
          14.91,
          '74.00',
        ]);
      });

      await t.test(
        'a line credit of 57.00 with tax and goodwill of 57.00: nothing is left, and nothing is drafted',
        async () => {
          const s = await sold(['100']);
          await b.issue(
            CREDIT,
            await w.credit(s.invoice, [[s.invoice.lines[0]!, '50']]),
          );
          await s.goodwill('57');
          await s.allBack();
          await w.refusedCredit(
            s.id,
            /Only CAD 0\.00 of \S+ is left to credit, sales tax included.*Nothing is drafted\./su,
            'the tax of a line credit is left out of what is left',
          );
        },
      );

      await t.test(
        'where a cent does not fit, the largest amount that does, and it says so',
        async () => {
          const s = await sold(['100'], '113.86');
          await s.allBack();
          assert.match(
            await said(s.id),
            /The draft takes back CAD 0\.12 before tax, CAD 0\.13 with it: one cent more would not fit\./u,
          );
          assert.deepEqual(await credited(s.id, s.invoice.id), [0.12, '0.13']);
        },
      );
    },
    {
      drafts: true,
      initial: returnCreditInitial({}, false, [], false, [taxOn]),
    },
  );
});
