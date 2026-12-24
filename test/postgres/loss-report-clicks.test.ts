// postgres-suite: postgres-362 (estimate 350 s)
/**
 * LOST-UNIT-1A clicked in a real browser: a person hands a pump over, reports it
 * lost, reads every figure, says yes, opens the invoice it made, and takes the
 * whole of it back. Hires and pumps are a test case only.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import {
  HIRE,
  LOSS_STEPS,
  PUMP,
  day,
  ledger,
  lossCompany,
  present,
} from '../helpers/loss-report-world.js';
import { withProofWorld } from '../helpers/proof-world.js';

test('a person hands a pump over, reports it lost, opens the invoice and undoes it', async () => {
  await withProofWorld('loss-clicks', LOSS_STEPS, async (w) => {
    const s = await lossCompany(w);
    const customer = await w.party('Hillside Works');
    await w.clock(day(-2, '10:00'));
    const h = await s.booked(customer, s.p1, day(-1, '09:00'), day(4, '09:00'));
    const later = await s.booked(
      customer,
      s.p1,
      day(10, '09:00'),
      day(12, '09:00'),
    );
    await present(w);
    const before = await ledger(w);
    const browser = await chromium.launch({
      ...(existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
    });
    try {
      const context = await browser.newContext();
      await context.addCookies([
        { name: 'northstar-demo-actor', value: 'manager', url: w.app.baseUrl },
      ]);
      const page = await context.newPage();
      page.setDefaultTimeout(20_000);
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(String(error)));
      page.on('console', (one) => {
        if (one.type() === 'error') problems.push(one.text());
      });
      const said = async () =>
        (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
      const press = async (name: string | RegExp) => {
        const button = page
          .locator('main')
          .locator('button, a')
          .filter({ hasText: name })
          .first();
        if (!(await button.isVisible()))
          await page
            .locator('main summary')
            .filter({ hasText: 'More' })
            .click();
        await button.click();
        await page.waitForLoadState();
      };
      const open = (type: string, id: string) =>
        page.goto(w.urlOf(type, id).toString());

      const shot = (name: string) =>
        process.env.LOSS_SHOTS
          ? page.screenshot({
              path: `${process.env.LOSS_SHOTS}/${name}.png`,
              fullPage: true,
            })
          : Promise.resolve();

      await open(HIRE, h.id);
      assert.doesNotMatch(await said(), /Report lost/u, 'nothing is out yet');
      await press(/^Hand over/u);
      await press(/^Review Hand over/u);
      await press(/^Confirm Hand over/u);
      assert.match(await said(), /Hand over Pump: done/u);
      const out = await s.pieces();
      assert.equal(out, '2/1');

      await present(w);
      await open(HIRE, h.id);
      await shot('out');
      await press(/^Report lost$/u);
      await page.getByLabel('The day it was lost').fill(day(0));
      await press(/^Show every figure$/u);
      await shot('figures');
      const figures = await said();
      for (const one of [
        `P-1 was lost on ${day(0)}`,
        'Issued to Hillside Works',
        'CAD 100.00',
        'CAD 2000.00',
        'Total CAD 2100.00',
        '1100 Accounts receivable',
        'With customers',
        'CAD 1250.00',
        `Hire from ${day(10, '09:00')}`,
        'All of this happens, or none of it.',
      ])
        assert.ok(figures.includes(one), `${one} in: ${figures}`);
      assert.deepEqual(await ledger(w), before, 'reading posted something');

      await press(/^Report lost$/u);
      assert.match(await said(), /Reported lost\. The invoice is issued: HI-/u);
      assert.equal(await s.pieces(), '2/0');
      await press(/^HI-/u);
      await shot('invoice');
      const invoice = await said();
      assert.match(invoice, /2,?100\.00/u);
      assert.match(invoice, /lost on/u);

      await open(HIRE, later.id);
      assert.match(
        await said(),
        /Needs another unit\. P-1 was reported lost\./u,
      );
      await open(PUMP, s.p1);
      await shot('unit');
      assert.match(
        await said(),
        /Lost since .* cannot be booked or handed out/u,
      );

      assert.equal(
        await page.locator('main .composition-business-status').innerText(),
        'Lost',
      );

      await press(/^Undo loss report$/u);
      await shot('undo');
      const undo = await said();
      for (const one of [
        'HI-000001 of CAD 2100.00 is voided',
        'exactly the cost it left at',
        'CAD 1250.00',
      ])
        assert.ok(undo.includes(one), `${one} in: ${undo}`);
      await press(/^Undo loss report$/u);
      assert.match(await said(), /The report is undone\./u);
      assert.deepEqual(await ledger(w), before);
      assert.equal(await s.pieces(), out);
      await press(/^Back to the record$/u);
      const unit = await said();
      assert.doesNotMatch(unit, /Lost since/u);
      await open(HIRE, later.id);
      assert.doesNotMatch(await said(), /Needs another unit/u);
      assert.deepEqual(problems, []);
    } finally {
      await browser.close();
    }
  });
});
