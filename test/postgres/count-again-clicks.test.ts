// postgres-suite: postgres-807 (estimate 200 s)
/**
 * COUNT-ORDER-2 in Chromium, on a phone: one line of a count was counted again
 * later. The person does what the page says and posts the other line, with the
 * figure it has.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { devices } from '@playwright/test';

import { managerClicks } from '../helpers/part-for-record-clicks.js';
import {
  ns,
  waitsChange,
  withOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { waitingSteps } from '../helpers/waiting-stock-steps.js';

test(
  'COUNT-ORDER-2: on a phone, a line counted later is taken off and the other one posts',
  { timeout: 900_000 },
  () =>
    managerClicks(
      'count-again-clicks',
      withOrderingFor(),
      waitsChange('Draft'),
      async ({ w, tab, o, page }) => {
        const { bring, countedAll } = waitingSteps(w);
        /** A task of the count's page, up to and with its yes. */
        const task = async (name: string) => {
          const opened = await o.inDialog(name);
          if (opened.includes(`Review ${name}`))
            await o.inDialog(`Review ${name}`, `Confirm ${name}`);
          return o.inDialog(`Confirm ${name}`);
        };
        /** What the ledger holds, added up in PostgreSQL. */
        const held = () =>
          Promise.all(
            [bolt, seal].map(async (item) => {
              const m = w.table(`${ns}entity.inventory_movement`);
              const at = (name: string) =>
                m.column(`${ns}field.inventory_movement_${name}`);
              const { rows } = await w.pool.query<{ held: string }>(
                `SELECT trim_scale(sum(${at('quantity_delta')}))::text AS held FROM ${m.name} WHERE ${at('item_id')}=$1`,
                [item],
              );
              return rows[0]!.held;
            }),
          );
        const [bolt, seal] = [await w.item('BOLT'), await w.item('SEAL')];
        await bring(bolt, '20');
        await bring(seal, '20');
        const monday = await countedAll([bolt, '19'], [seal, '19']);
        await (await countedAll([seal, '19'])).post();
        const count = page('stock_count', monday.recordId);
        await o.visit(count);
        await o.inDialog('Post');
        const said = await o.inDialog('Review Post');
        assert.match(
          said,
          /line 2, Sample SEAL.*The difference on line 1 was not booked either\. To book it, press Return to counting, then Edit, remove line 2, save and confirm the removal\. Then review and post again\./su,
        );
        await o.visit(count);
        assert.match(
          await task('Return to counting'),
          /Return to counting: done/u,
        );
        await o.visit(count);
        await o.press('Edit');
        const lines = tab.locator('tr[data-draft-line]');
        assert.equal(await lines.count(), 2);
        await tab.getByRole('button', { name: 'Remove line 2' }).click();
        await tab.locator('tr.draft-line--removed').waitFor();
        await o.press('Save draft');
        await o.press('Confirm removal and save');
        await o.visit(count);
        assert.match(await task('Review'), /Review: done/u);
        await o.visit(count);
        assert.match(await task('Post'), /Post: done/u);
        assert.deepEqual(await held(), ['19', '19']);
      },
      devices['iPhone 13'],
    ),
);
