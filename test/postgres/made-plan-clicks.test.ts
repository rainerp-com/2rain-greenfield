// postgres-suite: postgres-541 (estimate 230 s)
/**
 * MADE-PLAN-1 clicked in a real browser: from the list “Plan for
 * made parts” a job and an order drafted, the job opened on its own
 * page, and its planned cost there. By hand: 4 frames of 3 parts are 12; 5 on
 * hand and 2 on the way leave 5; 12 at 2.00 are planned at 24.00.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { type Browser, chromium } from '@playwright/test';
import { COMPANY } from '../agent/agent-world.js';
import { withBuyingList, buyingPages } from '../helpers/buying-orders-pages.js';
import { KEEPING, PLANNING_DAYS, withoutPlan } from '../helpers/made-plan.js';
import { madeSteps } from '../helpers/made-plan-world.js';
import { ownerClicks } from '../helpers/owner-clicks.js';
import { partForRecordBooks } from '../helpers/part-for-record-books.js';
import { companyDay, ns, ORDER } from '../helpers/part-for-record-designs.js';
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
          ...withBuyingList(withoutPlan(), PLANNING_DAYS, 'plan'),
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
              surface: `${ns}surface.custom_plan_for_made_parts_list`,
              [`${ns}parameter.${ORDER}_list_legal_entity_scope`]: COMPANY,
            }).toString()}`,
          );
          const main = tab.locator('main');
          assert.equal(await o.heading(), 'Plan for made parts');
          const row = main.locator('tr', { hasText: 'PART · Sample PART' });
          assert.match(
            (await row.innerText()).replace(/\s+/gu, ' '),
            new RegExp(
              `Buy 5 EA 12 EA 5 EA 0 EA 2 EA — 0 EA ${companyDay(15)}`,
              'u',
            ),
          );
          if (process.env.MADE_PLAN_SHOTS)
            await tab.screenshot({
              path: `${process.env.MADE_PLAN_SHOTS}-plan.png`,
              fullPage: true,
            });
          for (const item of ['FRAME', 'PART'])
            await main
              .getByRole('checkbox', {
                name: new RegExp(`Sample ${item}$`, 'u'),
              })
              .check();
          await o.press('Make the drafts');
          assert.equal(await o.heading(), 'Make the drafts');
          const field = (label: string) =>
            main.getByLabel(label, { exact: true });
          assert.equal(await field('Quantity, Sample FRAME').inputValue(), '4');
          assert.equal(await field('Quantity, Sample PART').inputValue(), '5');
          await field('Make at').selectOption({ label: 'MAIN' });
          await o.press('Read what will happen');
          // Five parts at the last price, 2.00.
          await o.press('Confirm: Make the drafts, CAD 10.00');
          assert.match(await o.text(), /Done: 2 rows/u);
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
          assert.doesNotMatch(plan.html, /name="tick_/u);
        } finally {
          await browser?.close();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
