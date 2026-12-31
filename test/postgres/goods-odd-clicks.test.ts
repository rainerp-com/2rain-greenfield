// postgres-suite: postgres-913 (estimate 200 s)
/**
 * GOODS-ODD-1 in a real browser, in a business that runs: a person uses 5 where
 * the list has 3, reads it before the yes, finds the 2 on the list, settles them,
 * and says another cost of what was taken; the page of the job says both.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { finishSteps } from '../helpers/finish-world.js';
import {
  oddDesign,
  oddSteps,
  tick,
  USED_LIST,
} from '../helpers/goods-odd-world.js';
import { clicksOn } from '../helpers/happened-world.js';
import { JOB } from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import { plainClicks } from '../helpers/plain-clicks.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'GOODS-ODD-1 clicks: used beyond the list, settled, another cost',
  { timeout: 1_500_000 },
  async (t) => {
    await withEphemeralPostgres(
      'goods-odd-clicks',
      async ({ connection, pool }) => {
        const authored = oddDesign();
        const base = await partForRecordService(
          authored,
          undefined,
          'goods-odd-clicks',
          connection,
          pool,
        );
        const w = await oddSteps(
          await finishSteps(base, pool),
          base.runtime,
          pool,
          authored,
        );
        const { page, close } = await clicksOn(base.origin);
        page.setDefaultTimeout(60_000);
        const { said, go, record, press } = plainClicks(page, base.origin);
        try {
          await w.open(true, 'usedBeyond', 'workCost');
          await tick(
            pool,
            w.scope,
            await w.principalOf('manager'),
            COMPANY,
            'beyond',
            'cost',
          );
          const tube = await w.item('TUBE');
          await w.shelf([[tube, '3', '4']]);
          const { recordId: job } = await w.job('Bike 1', [[tube, '5']]);

          await t.test('5 used where the list has 3', async () => {
            await record(JOB, job);
            await press('Used more than the list says');
            await page
              .getByLabel('Line', { exact: false })
              .first()
              .selectOption({ index: 1 });
            await page
              .getByLabel('How many of it were used now, all together')
              .fill('5');
            await page.getByLabel(/^Why/u).fill('The box had more in it');
            const review = await press('Review');
            assert.match(review, /On the list, on a slip now 3 EA/u);
            assert.match(review, /Used, not on the list 2 EA/u);
            const done = await press('Used more than the list says');
            assert.match(done, /2 EA/u);
            await page.locator('[data-step-made] a').first().click();
            await page.waitForLoadState('load');
            await press('Take from stock');
            await press('Confirm Take from stock');
            assert.equal(await w.onHand(tube), 0);
          });

          await t.test('the list says both, and it is settled', async () => {
            const rows = await go(`surface=${encodeURIComponent(USED_LIST)}`);
            assert.match(rows, /The box had more in it/u);
            assert.match(rows, /8\.00/u);
            await press('Settle');
            await page
              .getByLabel('What became of it')
              .selectOption({ label: 'They were not used' })
              .catch(async () => assert.fail(await said()));
            await page.getByLabel(/^Why/u).fill('They lay under the bench');
            await press('Review');
            await press('Settle');
            assert.equal((await w.used(job))[0]!.said.split(' ')[1], 'notUsed');
          });

          await t.test('another cost for this record', async () => {
            await go(`surface=${encodeURIComponent(USED_LIST)}`);
            await press('Everything(?:\\s*\\d+)?');
            await press('Another cost for this record');
            await page.getByLabel(/^What one counts here/u).fill('3');
            await page.getByLabel(/^Why/u).fill('An old box');
            const review = await press('Review');
            assert.match(review, /CAD 12\.00/u);
            assert.match(review, /CAD 9\.00/u);
            await press('Another cost for this record');
            assert.ok(
              (await w.used(job)).some(
                ({ said }) => said === '3 stock 12.00 9.00',
              ),
            );
            // The page of the record itself says both.
            assert.match(
              await record(JOB, job),
              /From stock CAD 12\.00 CAD 9\.00 An old box/u,
            );
          });
        } finally {
          await close();
          await base.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
