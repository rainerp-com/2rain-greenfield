// postgres-suite: postgres-637 (estimate 120 s)
/**
 * START-UNDO-1, clicked in a real browser: on the quote, "Undo this start",
 * a reason, the three jobs by name, one yes; and the refusal that names the
 * half hour.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { COMPANY } from '../agent/agent-world.js';
import { id, NS } from '../helpers/record-follows-fixture.js';
import { startUndoWorld } from '../helpers/start-undo-world.js';

test('undone on the page of the quote', { timeout: 600_000 }, (t) =>
  startUndoWorld(async (w) => {
    const browser = await chromium.launch({
      ...(existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
    });
    try {
      const context = await browser.newContext({ deviceScaleFactor: 1 });
      await context.addCookies([
        { name: 'northstar-demo-actor', value: 'manager', url: w.app.baseUrl },
      ]);
      const page = await context.newPage();
      page.setDefaultTimeout(20_000);
      const shot = async (name: string) => {
        if (process.env.UNDO_SHOTS)
          await page.screenshot({
            path: `${process.env.UNDO_SHOTS}/${name}.png`,
            fullPage: true,
          });
      };
      const said = async () =>
        (await page.locator('body').innerText()).replace(/\s+/gu, ' ');
      const open = (record: string) => {
        const url = new URL('/', w.app.baseUrl);
        url.searchParams.set('surface', id('surface', 'quote_detail'));
        url.searchParams.set('record', record);
        url.searchParams.set(
          `${NS}:parameter.custom_quote_get_legal_entity_scope`,
          COMPANY,
        );
        return page.goto(url.href);
      };
      const stage = (value: string) =>
        page.locator(`button[name="taskStage"][value="${value}"]`).last();
      const ask = async (record: string, reason: string) => {
        await open(record);
        const start = page.locator('button[data-action-id*="_undo_"]').first();
        await start.waitFor({ state: 'attached' });
        if (!(await start.isVisible()))
          await page
            .locator('details.composition-record-actions > summary')
            .click();
        await start.click();
        await page.waitForLoadState('load');
        await page.getByLabel('Reason').fill(reason);
        await shot('reason');
        await stage('prepare').click();
        await page.waitForLoadState('load');
      };
      const three = async (name: string) => {
        const q = await w.quote(name, [
          ['North', '2400.00'],
          ['South', '1500.00'],
          ['Notes', '700.00'],
        ]);
        await w.startJobs(q.recordId);
        return q;
      };
      await t.test('read, one yes, all three are called off', async () => {
        const q = await three('Q1');
        await ask(q.recordId, 'started by mistake');
        await stage('confirm').waitFor();
        const review = await said();
        for (const words of [
          'Confirm calls off the 3 records below, all of them or none.',
          'Q1 North nothing',
          'Q1 Notes nothing',
          'Q1 South nothing',
        ])
          assert.ok(
            review.includes(words),
            `${words}: ${review.slice(0, 2500)}`,
          );
        await shot('review');
        assert.equal(
          (await w.stages(q.phases)).join().includes('cancelled'),
          false,
        );
        await stage('confirm').click();
        await stage('confirm').waitFor({ state: 'detached' });
        assert.match(await said(), /Undone: 3 records are called off\./u);
        await shot('done');
        assert.deepEqual(await w.stages(q.phases), [
          'Q1 North cancelled',
          'Q1 South cancelled',
          'Q1 Notes cancelled',
        ]);
      });
      await t.test('half an hour on one job: the page names it', async () => {
        const q = await three('Q2');
        const [north] = await w.jobs(q.phases);
        await w.clock(north!.recordId, 1800);
        await ask(q.recordId, 'started by mistake');
        await page.locator('[data-task-review-refusal]').waitFor();
        await shot('refused');
        assert.match(
          await said(),
          /none of it is taken back\. Job “Q2 North” has 0\.50 h clocked\./u,
        );
        assert.equal(await stage('confirm').count(), 0);
      });
    } finally {
      await browser.close();
    }
  }, 'start-undo-clicks'),
);
