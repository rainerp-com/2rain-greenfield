// postgres-suite: postgres-422 (estimate 300 s)
/**
 * SMALL-GAPS-271, REPAIR S33 by clicking, in a real browser: an owner says in
 * Customize that what is ordered counts for a job while the order is open,
 * reads what that means, puts it live, opens the order with its own button and
 * finds 120.00 on the job, under its own name and with a way to the order.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { clicksOn } from '../helpers/happened-world.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  JOB,
  ORDER,
  orderedCostBase,
} from '../helpers/ordered-cost-designs.js';
import { partForRecordStepsOf } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { move } from '../helpers/three-in-one.js';

test(
  'an owner lets ordered work count for a job, and reads it there',
  { timeout: 900_000 },
  () =>
    withEphemeralPostgres(
      'ordered-cost-clicks',
      async ({ connection, pool }) => {
        const authored = orderedCostBase();
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'ordered-cost-clicks',
          compiledApplication: rentalApplication(
            authored as never,
            customPermissionBindings(authored),
          ),
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const { o, page, close } = await clicksOn(app.baseUrl);
        try {
          const w = await partForRecordStepsOf(app.runtime, connection, pool);
          const grinding = await w.item('GRIND', {
            inventory_policy: `${NS}:option.item_inventory_policy_non_stocked`,
          });
          const job = await w.job(
            'Pump of Birch Dairy',
            [[grinding, '1']],
            true,
          );
          const order = await w.order(
            'Order 7',
            [
              {
                item: grinding,
                quantity: '1',
                rate: '120',
                for: job.lines[0]!,
              },
            ],
            true,
          );
          page.setDefaultTimeout(240_000);
          await page.goto(`${app.baseUrl}/?customize`);
          const offered = page
            .getByRole('group', { name: 'Ordered cost', exact: true })
            .last();
          await offered
            .getByLabel('On')
            .selectOption({
              label: 'Jobs: what is ordered on Orders (For Jobs)',
            });
          await offered.getByRole('button', { name: 'Continue' }).click();
          const choose = page.locator('main');
          await choose
            .getByLabel('What an ordered line comes to')
            .selectOption({ label: 'Amount' });
          await choose.getByLabel('Open', { exact: true }).check();
          if (process.env.ORDERED_SHOTS)
            await page.screenshot({
              path: `${process.env.ORDERED_SHOTS}-form.png`,
              fullPage: true,
            });
          await choose
            .getByRole('button', { name: /^(?:Draft|Review)/u })
            .click();
          const said = (
            await page.locator('[data-customize-diff]').innerText()
          ).replace(/\s+/gu, ' ');
          assert.match(
            said,
            /A page of Jobs shows, beside the posted cost, what is ordered for the record and not billed: “Amount” of every line of Orders whose “For Jobs” names it, while the order is Open\./u,
          );
          await page
            .getByRole('button', { name: 'Approve', exact: true })
            .click();
          await page.getByRole('button', { name: 'Activate now' }).click();
          await page.locator('[data-customize-result="activated"]').waitFor();

          const address = (type: string, record: string) =>
            `${app.baseUrl}/?${new URLSearchParams({
              surface: `${NS}:surface.${type}_detail`,
              record,
              [`${NS}:parameter.${type}_get_legal_entity_scope`]: COMPANY,
            }).toString()}`;
          await o.visit(address(JOB, job.recordId));
          assert.match(
            await o.text(),
            /Nothing is ordered for this record that is not billed\./u,
          );
          await o.visit(address(ORDER, order.recordId));
          await move(o, 'Open');
          await o.visit(address(JOB, job.recordId));
          assert.match(
            await o.text(),
            /Posted cost Ordered, not billed Posted and ordered together CAD 0\.00 120\.00 120\.00/iu,
          );
          if (process.env.ORDERED_SHOTS)
            await page.screenshot({
              path: `${process.env.ORDERED_SHOTS}-job.png`,
              fullPage: true,
            });
          await o.open('Entry, Order 7: 120.00 CAD');
          assert.equal(await o.heading(), 'Order 7');
        } finally {
          await close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
