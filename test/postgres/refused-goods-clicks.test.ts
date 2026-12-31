// postgres-suite: postgres-914 (estimate 420 s)
/**
 * GOODS-ODD-1 in a real browser: the owner of a business that runs turns refused
 * goods on in Customize. Its arrival lines count “Arrived” already, and one that
 * was typed before the change keeps its figures and comes into stock as it was.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { finishDesign, finishSteps } from '../helpers/finish-world.js';
import { clicksOn } from '../helpers/happened-world.js';
import { ARRIVAL } from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import { plainClicks } from '../helpers/plain-clicks.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'GOODS-ODD-1 clicks: refused goods, turned on in a running business',
  { timeout: 2_400_000 },
  async () => {
    await withEphemeralPostgres(
      'refused-goods-clicks',
      async ({ connection, pool }) => {
        const base = await partForRecordService(
          finishDesign(),
          undefined,
          'refused-goods-clicks',
          connection,
          pool,
        );
        const { page, close } = await clicksOn(base.origin);
        page.setDefaultTimeout(60_000);
        const { said, go, record } = plainClicks(page, base.origin);
        try {
          const w = await finishSteps(base, pool);

          // Typed before the choice, not yet received.
          const lamp = await w.item('LAMP');
          const order = await w.order('Lamps', [
            { item: lamp, quantity: '10', rate: '9' },
          ]);
          const before = await w.arrival('Typed before', order.recordId, [
            {
              item: lamp,
              quantity: '4',
              cost: '9',
              origin: order.lines[0]!,
            },
          ]);
          await go('customize');
          const form = page.locator('form', {
            has: page.locator(
              'input[name="changeKind"][value="declareStockCosts"]',
            ),
          });
          await form.evaluate((node) => {
            for (let at = node.parentElement; at; at = at.parentElement)
              if (at instanceof HTMLDetailsElement) at.open = true;
          });
          await form.locator('select[name="offer"]').selectOption({
            label:
              'Arrivals: its lines say how many arrived, how many are refused, and whether those are paid',
          });
          await form.getByRole('button', { name: 'Continue' }).click();
          await page.waitForLoadState('load');
          await page
            .getByRole('button', { name: 'Draft change' })
            .click({ timeout: 180_000 });
          await page.waitForLoadState('load', { timeout: 180_000 });
          assert.match(
            await said(),
            /10 at 9\.00 with 1 refused and borne by them are 9 at 10\.00/u,
          );
          for (const step of ['Approve', 'Activate now']) {
            await page
              .getByRole('button', { name: step, exact: true })
              .first()
              .click({ timeout: 900_000 });
            await page.waitForLoadState('load', { timeout: 900_000 });
          }
          const shown = await record(ARRIVAL, before);
          for (const word of [
            'Arrived in all',
            'Refused, not paid',
            'Price of one',
          ])
            assert.ok(shown.includes(word), `${word}: ${shown}`);
          await w.receive(before);

          assert.deepEqual(await w.held(lamp), ['4', '36.00']);
        } finally {
          await close();
          await base.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
