// postgres-suite: postgres-489 (estimate 200 s)
/**
 * SECTIONS-ONE-BILL-1 clicked in a real browser: a person makes the work orders
 * of a job with one press and reads first for which sections and how many
 * lines go with them, bills two sections up to a percent, and finds both on one
 * draft.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium, type Page } from '@playwright/test';

import {
  BILL,
  CONTRACT_STEPS,
  DEAL,
  SECTION,
  WORK,
} from '../helpers/proof2-make-contract.js';
import { office } from '../helpers/proof2-make-deal.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';

test('sections of a job, clicked', { timeout: 900_000 }, (t) =>
  withMakeWorld('sections-one-bill-clicks', CONTRACT_STEPS, async (w) => {
    await w.books();
    const o = office(w, await w.party('Customer A'));
    const browser = await chromium.launch({
      ...(existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
    });
    try {
      const context = await browser.newContext();
      await context.addCookies([
        { name: 'northstar-demo-actor', value: 'manager', url: w.app.baseUrl },
      ]);
      const page: Page = await context.newPage();
      page.setDefaultTimeout(20_000);
      const said = async () =>
        (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
      const stage = (value: string) =>
        page.locator(`button[name="taskStage"][value="${value}"]`).last();
      /** Opens a button of a record's page; fills its boxes; reviews; says yes. */
      const press = async (
        type: string,
        id: string,
        action: string,
        fill: () => Promise<unknown> = () => Promise.resolve(),
      ) => {
        await page.goto(w.urlOf(type, id).href);
        const start = page
          .locator(`button[data-action-id$="action.${action}"]`)
          .first();
        await start.waitFor({ state: 'attached' });
        if (!(await start.isVisible()))
          await page
            .locator('details.composition-record-actions > summary')
            .click();
        await start.click();
        await page.waitForLoadState('load');
        await fill();
        await stage('prepare').click();
        await stage('confirm').waitFor();
        const review = await said();
        await stage('confirm').click();
        await stage('confirm').waitFor({ state: 'detached' });
        return { review, result: await said() };
      };
      const deal = await o.deal('Hall', [
        {
          name: 'North',
          agreed: '2400',
          tasks: [
            { task: 'Weld', planned: '8.4', person: 'Ana' },
            { task: 'Grind', planned: '1.25', person: 'Ben' },
          ],
        },
        {
          name: 'South',
          agreed: '1500',
          tasks: [{ task: 'Paint', planned: '3' }],
        },
        { name: 'Notes', agreed: '10' },
      ]);
      await o.move(DEAL, deal.id, 'agree');

      await t.test(
        'one press: two work orders, read by name and lines before the yes',
        async () => {
          const { review, result } = await press(
            DEAL,
            deal.id,
            `${DEAL}_work_orders_generate`,
          );
          assert.match(
            review,
            /Confirm makes 2 records, one for each linked record below.*Nothing is made for Hall Notes: there are no lines to copy\..*Made for Lines copied Hall North 2 Hall South 1/u,
          );
          assert.match(
            result,
            /Made 2, one for each linked record\. Nothing is made for Hall Notes/u,
          );
          const north = (await o.worksOf('Hall North'))[0]!.recordId;
          await page.goto(w.urlOf(WORK, north).href);
          const shown = await said();
          assert.match(shown, /Weld.*8\.4.*Ana/u);
          assert.match(shown, /Grind.*1\.25.*Ben/u);
        },
      );

      await t.test('two sections billed: one draft of 3,900.00', async () => {
        const bills: string[] = [];
        for (const { id } of deal.sections.slice(0, 2)) {
          await o.move(SECTION, id, 'start_work');
          const { result } = await press(
            SECTION,
            id,
            `${SECTION}_bill_generate`,
            () => page.getByLabel(/up to/iu).first().fill('100'),
          );
          bills.push(result);
        }
        assert.doesNotMatch(bills[0]!, /belong together/u);
        assert.match(
          bills[1]!,
          /It stands on the draft bill .*of CAD 3900\.00.*\. CAD 2400\.00 of that bills other records that belong together with Hall South/u,
        );
        const all = await o.all(BILL);
        assert.equal(all.length, 1, 'more than one draft was made');
        await page.goto(w.urlOf(BILL, all[0]!.recordId).href);
        const draft = await said();
        assert.match(draft, /2,?400\.00/u);
        assert.match(draft, /1,?500\.00/u);
      });
    } finally {
      await browser.close();
    }
  }),
);
