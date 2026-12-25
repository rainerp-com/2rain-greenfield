// postgres-suite: postgres-471 (estimate 120 s)
/**
 * BUY-FROM-LIST-1 in Chromium: a buyer opens the Buying worklist, ticks two
 * items, reads one order, changes a quantity and a price, confirms, and opens
 * the draft from the page that names it. Clicked from the list to the draft.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium, type Browser } from '@playwright/test';

import { COMPANY } from '../agent/agent-world.js';
import { BUYING } from '../helpers/buying-orders.js';
import { buyingPages } from '../helpers/buying-orders-pages.js';
import { ownerClicks } from '../helpers/owner-clicks.js';
import {
  companyDay,
  ns,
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
          withoutOrderingFor(),
          BUYING,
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
              surface: `${ns}surface.item_buying_list`,
              [`${ns}parameter.item_buying_list_legal_entity_scope`]: COMPANY,
            }).toString()}`,
          );
          const main = tab.locator('main');
          await main
            .getByRole('link', { name: 'Order from this list' })
            .click();
          assert.equal(await o.heading(), 'Order from this list');
          for (const item of ['Sample NUT', 'Sample PIN'])
            await main.getByLabel(`Order ${item}`, { exact: true }).check();
          await o.press('Read the orders');
          assert.equal(await o.heading(), 'Read the orders');
          const field = (label: string) =>
            main.getByLabel(label, { exact: true });
          assert.equal(await field('Quantity of Sample NUT').inputValue(), '3');
          assert.equal(
            await field('Price of one Sample NUT').inputValue(),
            '2.5',
          );
          assert.equal(await field('Quantity of Sample PIN').inputValue(), '5');
          // 7.50 and 20.00.
          assert.match(await o.text(), /Total before tax: CAD 27\.50/u);
          await field('Quantity of Sample NUT').fill('12');
          await field('Price of one Sample NUT').fill('2.25');
          await o.press('Work out the amounts again');
          assert.match(await o.text(), /Total before tax: CAD 47\.00/u);
          if (process.env.BUYING_SHOTS)
            await tab.screenshot({
              path: process.env.BUYING_SHOTS,
              fullPage: true,
            });
          await o.press('Confirm: make the drafts');
          assert.equal(await o.heading(), 'Drafts made');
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
