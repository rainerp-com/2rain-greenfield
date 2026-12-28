// postgres-suite: postgres-584 (estimate 120 s)
/**
 * RECORD-FOLLOWS-1, clicked in a real browser: the person reads what follows
 * before the yes, on the order's own form with its lines, on a record's form
 * and on the confirmation of a stage action. Nothing is saved before it.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { COMPANY } from '../agent/agent-world.js';
import { id, LINE, NS } from '../helpers/record-follows-fixture.js';
import { followsWorld } from '../helpers/record-follows-world.js';

const J12 = '2031-06-12';
const J15 = '2031-06-15';

test('what follows is read before the yes', { timeout: 600_000 }, (t) =>
  followsWorld(async (w) => {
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
      const shot = async (name: string) => {
        if (process.env.FOLLOWS_SHOTS)
          await page.screenshot({
            path: `${process.env.FOLLOWS_SHOTS}/${name}.png`,
            fullPage: true,
          });
      };
      const said = async () =>
        (await page.locator('body').innerText()).replace(/\s+/gu, ' ');
      const open = (type: string, role: string, record: string) => {
        const url = new URL('/', w.app.baseUrl);
        url.searchParams.set('surface', id('surface', `${type}_${role}`));
        url.searchParams.set('record', record);
        url.searchParams.set(
          `${NS}:parameter.custom_${type}_get_legal_entity_scope`,
          COMPANY,
        );
        return page.goto(url.href);
      };
      const press = async (name: string) => {
        const button = page
          .locator('main')
          .locator('button, a')
          .filter({ hasText: new RegExp(`^\\s*${name}\\s*$`, 'u') });
        if (!(await button.first().isVisible()))
          await page
            .locator('main summary', { hasText: 'More' })
            .first()
            .click();
        await button.first().click();
        await page.waitForLoadState('load');
        return said();
      };
      const order = await w.add('order', { name: 'O-1' });
      await w.move('order', order.recordId, 'confirm');
      const lines = [
        (await w.line(order.recordId, 'Pump A', J12)).recordId,
        (await w.line(order.recordId, 'Pump B')).recordId,
      ];

      await t.test(
        'the order’s form: each line that changes a record is read and confirmed',
        async () => {
          await open('order', 'form', order.recordId);
          const days = page.locator('input[type="date"]');
          assert.ok((await days.count()) >= 2, await said());
          await days.nth(0).fill(J15);
          await days.nth(1).fill(J15);
          // GOING-OUT-1: a date years ahead is said once before it is saved.
          let text = await press('Save draft');
          assert.match(text, /is 2031-06-15, \d+ days from today/u);
          text = await press('Save draft');
          await shot('form-first');
          assert.match(
            text,
            /Collection “Pump [AB]” moves from 12 June 2031 to 15 June 2031|Collection for 15 June 2031 is planned/u,
          );
          assert.deepEqual(await w.plan('collection', lines[0]!), [
            `planned ${J12}`,
          ]);
          assert.deepEqual(await w.plan('collection', lines[1]!), []);
          text = await press('Confirm and save');
          await shot('form-second');
          assert.match(text, /Saved already: /u);
          await press('Confirm and save');
          assert.deepEqual(await w.plan('collection', lines[0]!), [
            `planned ${J15}`,
          ]);
          assert.deepEqual(await w.plan('collection', lines[1]!), [
            `planned ${J15}`,
          ]);
        },
      );
      await t.test('the order goes back to a quote', async () => {
        await open('order', 'detail', order.recordId);
        let text = await press('Back to quote');
        // Without a confirmation of its own the action asks on a page of its
        // own; with one, the same page tells both.
        await shot('back-to-quote');
        assert.match(text, /This also changes records that follow:/u);
        assert.match(
          text,
          /Collection “Pump A” for 15 June 2031 is called off \(Line “Pump A”\)\./u,
        );
        assert.deepEqual(await w.plan('collection', lines[0]!), [
          `planned ${J15}`,
        ]);
        text = await press('Confirm Back to quote');
        assert.deepEqual(await w.plan('collection', lines[0]!), [
          `not_needed ${J15}`,
        ]);
      });
      await t.test(
        'a repair: its form, and one that changed meanwhile',
        async () => {
          const repair = await w.add('repair', { name: 'R-1', promised: J12 });
          await w.move('repair', repair.recordId, 'agree');
          await open('repair', 'form', repair.recordId);
          await page.locator('input[type="date"]').first().fill(J15);
          await page
            .getByRole('button', { name: /^(save|update)/iu })
            .first()
            .click();
          await page.waitForLoadState('load');
          let text = await said();
          // GOING-OUT-1: the same on a form that saves at once.
          assert.match(text, /is 2031-06-15, \d+ days from today/u);
          await page.locator('main button[type="submit"]').first().click();
          await page.waitForLoadState('load');
          text = await said();
          await shot('repair-ask');
          assert.match(
            text,
            /Test “R-1” moves from 12 June 2031 to 15 June 2031 \(Repair “R-1”\)\./u,
          );
          // Somebody starts the test before the yes.
          const [job] = await w.following('test', repair.recordId);
          await w.move('test', job!.recordId, 'start');
          const confirm = page.locator('main button[type="submit"]').first();
          await confirm.click();
          await page.waitForLoadState('load');
          text = await said();
          assert.match(text, /Something changed since you read this/u);
          assert.match(text, /is started already, so it stays as it is/u);
          await page.locator('main button[type="submit"]').first().click();
          await page.waitForLoadState('load');
          text = await said();
          assert.match(text, /is started already, so it stays as it is/u);
          assert.deepEqual(await w.plan('test', repair.recordId), [
            `under_way ${J12}`,
          ]);
          assert.ok(
            JSON.stringify(
              (await w.stored('repair', repair.recordId)).values,
            ).includes(J15),
          );
        },
      );
      await t.test('the line’s own page has the button', async () => {
        const text = await open(LINE, 'detail', lines[1]!).then(said);
        assert.match(text, /Pump B/u);
        assert.match(text, /Plan collection/u);
      });
    } finally {
      await browser.close();
    }
  }, 'record-follows-clicks'),
);
