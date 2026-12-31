// postgres-suite: postgres-347 (estimate 125 s)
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
          /line 2, Sample SEAL.*The difference on line 1 was not booked either\. To book it, take line 2, Sample SEAL.*, out of this count\. The other line keeps its figure and the moment it was counted\./su,
        );
        // One press on that very form: the line is out, and Post is read anew.
        const button = tab.getByRole('button', {
          name: /^Take out line 2, Sample SEAL/u,
        });
        const box = (await button.boundingBox())!;
        assert.ok(
          box.x >= 0 && box.x + box.width <= tab.viewportSize()!.width,
          'the button does not fit on the phone',
        );
        await button.click();
        const done = tab.locator('[data-task-way-done]');
        await done.waitFor();
        assert.match(
          await done.innerText(),
          /^Taken out of this count: line 2, Sample SEAL.*\. The other line keeps its figure and the moment it was counted\. Nothing is posted yet\.$/u,
        );
        assert.deepEqual(await held(), ['20', '19']);
        assert.match(await o.inDialog('Confirm Post'), /Post: done/u);
        assert.deepEqual(await held(), ['19', '19']);
        // Whoever looks later reads it on the posted count itself.
        await o.visit(count);
        assert.equal(
          await tab.locator('[data-stock-booked]').innerText(),
          '1 line was taken out of this count after it was reviewed and before it was posted.',
        );
      },
      devices['iPhone 13'],
    ),
);
