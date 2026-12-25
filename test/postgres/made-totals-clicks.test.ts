// postgres-suite: postgres-490 (estimate 220 s)
/**
 * MADE-PLAN-1, part 3, clicked in a real browser: an owner asks on Customize
 * for the total of what a work order's button bills, and what is left of its
 * amount, and reads both on the order's page before and after a bill is issued.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { DOCGEN_BILL } from '../helpers/docgen-fixture.js';
import { HOURS } from '../helpers/many-makers-fixture.js';
import { withManyMakersClicks } from '../helpers/many-makers-clicks.js';

const { order, field } = DOCGEN_BILL;

test(
  'MADE-PLAN-1 clicks: billed so far, and what is left',
  { timeout: 900_000 },
  async () => {
    await withManyMakersClicks(
      'made-totals-clicks',
      async ({ w, change, read }) => {
        // The order's own amount, as "Total of its lines" makes it.
        await change('Total of its lines', 'Draft the total', async (form) => {
          const of = form.locator('select').first();
          const wanted = (await of.locator('option').all()).map(
            async (option) => [
              await option.getAttribute('value'),
              await option.innerText(),
            ],
          );
          const all = await Promise.all(wanted);
          const [value] =
            all.find(
              ([v]) =>
                v?.includes(HOURS.parent) &&
                v.includes(field('work_order_hours_amount')),
            ) ?? [];
          assert.ok(value, `no hours amount in ${JSON.stringify(all)}`);
          await of.selectOption(value);
          await form.locator('input[name="label"]').fill('Whole amount');
        });
        const said = await change(
          'Total of what its button made',
          'Draft this total',
          async (form) => {
            await form
              .locator('select[name="of"]')
              .selectOption({ label: 'Work order: Invoice, amount billed' });
            await form
              .locator('select[name="leftOf"]')
              .selectOption({ label: 'Work order: Whole amount' });
          },
        );
        assert.match(
          said,
          /an issued credit note takes off what it gives back/u,
        );
        assert.ok(order);
        const made = await w.order('A', [['6', '100']], []);
        assert.match(
          await read('work_order', made.id),
          /Billed so far 0\.00 CAD.*Left to bill 600\.00 CAD|Left to bill 600\.00 CAD.*Billed so far 0\.00 CAD/u,
        );
        await w.pressed('hours', made.id);
        await w.issue((await w.invoices('A'))[0]!.id, '600.00');
        await w.world.create(
          'custom_work_order_hours',
          { line_number: '2', work: 'A work 2', worked: '4', rate: '100' },
          { parent: made.id },
        );
        assert.match(
          await read('work_order', made.id),
          /Billed so far 600\.00 CAD.*Left to bill 400\.00 CAD|Left to bill 400\.00 CAD.*Billed so far 600\.00 CAD/u,
        );
      },
    );
  },
);
