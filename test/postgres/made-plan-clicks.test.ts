// postgres-suite: postgres-487 (estimate 230 s)
/**
 * MADE-PLAN-1 clicked in a real browser: from the Buying worklist to the plan
 * for made parts, a job and an order drafted from it, the job opened on its own
 * page, and its planned cost there. By hand: 4 frames of 3 parts are 12; 5 on
 * hand and 2 on the way leave 5; 12 at 2.00 are planned at 24.00.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { type Browser, chromium } from '@playwright/test';
import { COMPANY } from '../agent/agent-world.js';
import { buyingPages } from '../helpers/buying-orders-pages.js';
import { KEEPING, PLANNING_DAYS, withoutPlan } from '../helpers/made-plan.js';
import { madeSteps } from '../helpers/made-plan-world.js';
import { ownerClicks } from '../helpers/owner-clicks.js';
import { partForRecordBooks } from '../helpers/part-for-record-books.js';
import { companyDay, ns } from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'MADE-PLAN-1 clicks: from the plan to two drafts, and a job’s planned cost',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'made-plan-clicks',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          withoutPlan(),
          PLANNING_DAYS,
          'made-plan-clicks',
          connection,
          pool,
        );
        let browser: Browser | undefined;
        try {
          await w.publish(KEEPING);
          await partForRecordBooks(w, pool);
          const m = madeSteps(w);
          const frame = await w.item('FRAME', { lead_time_days: '5' });
          const part = await w.item('PART', {
            lead_time_days: '10',
            standard_cost_cad: '2',
          });
          await m.partsList('Frame parts', frame, [[part, '3']], {
            usual_one: true,
          });
          const order = await w.order('Order 1', [
            { item: part, quantity: '7', rate: '2' },
          ]);
          await w.receive(
            await w.arrival('Truck 1', order.recordId, [
              { item: part, quantity: '5', origin: order.lines[0]!, cost: '2' },
            ]),
          );
          await m.sale('Sale 1', [[frame, '4']], companyDay(30));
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
          await main.getByRole('link', { name: 'Plan for made parts' }).click();
          assert.equal(await o.heading(), 'Plan for made parts');
          const row = main.locator('tr', { hasText: 'PART · Sample PART' });
          assert.match(
            (await row.innerText()).replace(/\s+/gu, ' '),
            new RegExp(`12 EA 5 EA 0 EA 2 EA 0 EA 5 EA ${companyDay(15)}`, 'u'),
          );
          if (process.env.MADE_PLAN_SHOTS)
            await tab.screenshot({
              path: `${process.env.MADE_PLAN_SHOTS}-plan.png`,
              fullPage: true,
            });
          for (const item of ['Sample FRAME', 'Sample PART'])
            await main.getByLabel(`Draft ${item}`, { exact: true }).check();
          await o.press('Read the drafts');
          assert.equal(await o.heading(), 'Read the drafts');
          const field = (label: string) =>
            main.getByLabel(label, { exact: true });
          assert.equal(
            await field('How many Sample FRAME to make').inputValue(),
            '4',
          );
          assert.equal(
            await field('Quantity of Sample PART').inputValue(),
            '5',
          );
          await field('Where Sample FRAME is made').selectOption({
            label: 'MAIN',
          });
          await o.press('Confirm: make the drafts');
          assert.equal(await o.heading(), 'Drafts made');
          await main
            .getByRole('link', {
              name: `Sample FRAME ${companyDay()}`,
              exact: true,
            })
            .click();
          assert.equal(await o.heading(), `Sample FRAME ${companyDay()}`);
          assert.match(
            await o.text(),
            /No plan was kept: it is not opened yet/u,
          );
          // Opened on its own page: the plan of its cost is kept.
          const job = o.address();
          await o.press('Open');
          await o.press('Confirm Open');
          await o.visit(job);
          assert.match(
            await o.text(),
            /PART · Sample PART 12 CAD 24\.00 0 CAD 0\.00 CAD 24\.00 less/u,
          );
          if (process.env.MADE_PLAN_SHOTS)
            await tab.screenshot({
              path: `${process.env.MADE_PLAN_SHOTS}-cost.png`,
              fullPage: true,
            });
          // Taken off, it is shown nowhere; what was kept stays stored.
          await w.publish({
            kind: KEEPING.kind,
            entity: KEEPING.entity,
            keeping: 'no',
          });
          await o.visit(job);
          assert.doesNotMatch(await o.text(), /Planned and actual cost/u);
          const { rows } = await pool.query<{ kept: number }>(
            'SELECT count(*)::int AS kept FROM platform.cost_plans',
          );
          assert.deepEqual(rows, [{ kept: 1 }]);
          const plan = await buyingPages(w, pool, 'plan').open();
          assert.match(plan.text, /Nothing is missing for the open orders/u);
        } finally {
          await browser?.close();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
