// postgres-suite: postgres-547 (estimate 233 s)
/**
 * BUY-FROM-LIST-1 in Chromium: a buyer opens the list “What to order”, ticks two
 * items, presses “Order”, reads one order, changes a quantity and a price, confirms, and opens
 * the draft from the page that names it. Clicked from the list to the draft.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium, type Browser } from '@playwright/test';

import { COMPANY } from '../agent/agent-world.js';
import { BUYING } from '../helpers/buying-orders.js';
import { withBuyingList, buyingPages } from '../helpers/buying-orders-pages.js';
import { ownerClicks } from '../helpers/owner-clicks.js';
import {
  companyDay,
  ns,
  ORDER,
  withoutOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'BUY-FROM-LIST-1: from the list to the draft by clicking',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'buying-orders-clicks',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          ...withBuyingList(withoutOrderingFor(), BUYING),
          'buying-orders-clicks',
          connection,
          pool,
        );
        let browser: Browser | undefined;
        try {
          const stored = buyingPages(w, pool);
          const nut = await w.item('NUT', { reorder_point: '10' });
          const pin = await w.item('PIN', { reorder_point: '6' });
          await w.item('CAP', { reorder_point: '2' });
          await w.order('Order 1', [
            { item: nut, quantity: '7', rate: '2.5' },
            { item: pin, quantity: '1', rate: '4' },
          ]);
          const installed = [
            chromium.executablePath(),
            '/opt/pw-browsers/chromium',
            '/usr/bin/google-chrome',
          ].find((path) => existsSync(path));
          browser = await chromium.launch({
            ...(installed ? { executablePath: installed } : {}),
          });
          const context = await browser.newContext();
          await context.addCookies([
            { name: 'northstar-demo-actor', value: 'manager', url: w.origin },
          ]);
          const tab = await context.newPage();
          const o = ownerClicks(tab, w.origin, w.origin);
          await o.visit(
            `${w.origin}/?${new URLSearchParams({
              surface: `${ns}surface.custom_what_to_order_list`,
              [`${ns}parameter.${ORDER}_list_legal_entity_scope`]: COMPANY,
            }).toString()}`,
          );
          const main = tab.locator('main');
          assert.equal(await o.heading(), 'What to order');
          for (const item of ['NUT', 'PIN'])
            await main
              .getByRole('checkbox', {
                name: new RegExp(`Sample ${item}$`, 'u'),
              })
              .check();
          await o.press('Order');
          assert.equal(await o.heading(), 'Order');
          const field = (label: string) =>
            main.getByLabel(label, { exact: true });
          assert.equal(await field('Quantity, Sample NUT').inputValue(), '3');
          assert.equal(
            await field('Price of one, Sample NUT').inputValue(),
            '2.5',
          );
          assert.equal(await field('Quantity, Sample PIN').inputValue(), '5');
          await o.press('Read what will happen');
          // 7.50 and 20.00.
          assert.match(await o.text(), /CAD 27\.50/u);
          await o.press('Change the answers');
          await field('Quantity, Sample NUT').fill('12');
          await field('Price of one, Sample NUT').fill('2.25');
          await o.press('Read what will happen');
          assert.match(await o.text(), /CAD 47\.00/u);
          if (process.env.BUYING_SHOTS)
            await tab.screenshot({
              path: process.env.BUYING_SHOTS,
              fullPage: true,
            });
          await o.press('Confirm: Order, CAD 47.00');
          assert.match(await o.text(), /Done: 2 rows/u);
          const name = `Supplier A ${companyDay()}`;
          await main.getByRole('link', { name, exact: true }).click();
          assert.equal(await o.heading(), name);
          assert.match(await o.text(), /Draft/u);
          assert.deepEqual(
            (await stored.stored(nut))
              .filter((l) => l.name === name)
              .map((l) => [l.quantity, l.price, l.amount, l.state]),
            [['12', '2.25', '27.00', 'draft']],
          );
          // The list knows of it at once.
          const now = await stored.open();
          assert.equal(
            stored.row(now, 'NUT')['On drafts already'],
            `12 EA on ${name}`,
          );
          assert.equal(stored.row(now, 'CAP')['To order'], '2 EA');
        } finally {
          await browser?.close();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
