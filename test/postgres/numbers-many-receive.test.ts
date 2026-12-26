// postgres-suite: postgres-733 (estimate 200 s)
/**
 * NUMBERS-MANY-1 on the application's own pages: goods received with a first
 * number and how many, two hundred of them in one press, and numbers found in
 * a stock count, clicked in a real browser. All of a press goes in, or none.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import { chromium } from '@playwright/test';

import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import { trackedStockWorld } from '../helpers/tracked-stock-world.js';

const ns = 'northstar.app';

test(
  'NUMBERS-MANY-1: received and counted with several numbers',
  { timeout: 900_000 },
  async (t) => {
    await withOrderEntryFixture(async (f) => {
      const w = await trackedStockWorld(f);
      const drill = await w.item('unit', 'Drill');
      const paint = await w.item('batch', 'Paint');
      const receive = async (
        [order, line]: readonly [string, string],
        quantity: string,
        numbers: Record<string, string>,
      ) =>
        w.task(w.purchasePage(order), 'receive_lines_known', {
          receive_lines_location: f.location,
          receive_lines_currency: 'CAD',
          [`receive_lines_quantity@${line}`]: quantity,
          [`receive_lines_cost@${line}`]: '40',
          ...Object.fromEntries(
            Object.entries(numbers).map(([name, value]) => [
              `receive_lines_numbers@${line}${name}`,
              value,
            ]),
          ),
        });
      const bought = async (item: string, quantity: string) => {
        const order = await w.buy([[item, quantity, '40']]);
        return [order.orderId, order.lines[0]!] as const;
      };

      await t.test('five from a first number; all or none', async () => {
        const five = await bought(drill, '5');
        const wrong = await receive(five, '5', {
          '+first': 'S-1',
          '+count': '4',
        });
        assert.match(wrong.review, /add up to 4, and the quantity is 5/u);
        // What was typed is still in its boxes, and not in the list as well.
        assert.match(wrong.review, /numbers@[^"]*\+first" value="S-1"/u);
        assert.doesNotMatch(wrong.review, />S-1\nS-2/u);
        const guess = await receive(five, '5', {
          '+first': 'S',
          '+count': '5',
        });
        assert.match(guess.review, /does not end in a digit/u);
        const right = await receive(five, '5', {
          '+first': 'S-1',
          '+count': '5',
        });
        for (const number of ['S-1', 'S-3', 'S-5'])
          assert.ok(right.review.includes(number), number);
        await right.confirm();
        const held = {
          'S-1': '1',
          'S-2': '1',
          'S-3': '1',
          'S-4': '1',
          'S-5': '1',
        };
        assert.deepEqual(await w.stock(drill), held);
        // One of them is there already: not one of the three goes in.
        const more = await bought(drill, '3');
        const clash = await receive(more, '3', {
          '+first': 'S-5',
          '+count': '3',
        });
        assert.match(clash.review, /Number S-5 is in stock already/u);
        assert.deepEqual(await w.stock(drill), held);
      });

      await t.test('two lots on one line', async () => {
        const cans = await bought(paint, '20');
        const lots = await receive(cans, '20', { '': 'L-1 = 12\nL-2 = 8' });
        await lots.confirm();
        assert.deepEqual(await w.stock(paint), { 'L-1': '12', 'L-2': '8' });
      });

      await t.test('two hundred in one press', async (one) => {
        const saw = await w.item('unit', 'Saw');
        const most = await bought(saw, '201');
        const over = await receive(most, '201', {
          '+first': 'W-001',
          '+count': '201',
        });
        assert.match(over.review, /at most 200 numbers in one press/u);
        const all = await receive(most, '200', {
          '+first': 'W-001',
          '+count': '200',
        });
        const from = performance.now();
        await all.confirm();
        const seconds = (performance.now() - from) / 1000;
        one.diagnostic(`received in ${seconds.toFixed(1)} s`);
        assert.equal(Object.keys(await w.stock(saw)).length, 200);
        assert.ok(seconds < 60, `${seconds.toFixed(1)} s`);
      });

      await t.test('three found in a count', async () => {
        const jack = await w.item('unit', 'Jack');
        const option = (name: string) => `${ns}:option.stock_count_${name}`;
        const header = await f.create('stock_count', {
          state: option('state_draft'),
          kind: option('kind_initial'),
          counted_at: new Date().toISOString(),
          location_id: '71000000-0000-4000-8000-000000000023',
          count_type: option('count_type_cycle'),
          counting_mode: option('counting_mode_open'),
          reason_code: 'CYCLE',
          reason_narrative: 'Counted',
        });
        await w.operate('stock_count_start', header);
        await f.create(
          'stock_count_line',
          {
            line_number: '1',
            item_id: jack,
            unit_id: 'EA',
            expected_quantity: '0',
            counted_quantity: '0',
            variance_quantity: '0',
            physical_quantity: '3',
          },
          { session: header.recordId },
        );
        const browser = await chromium.launch({
          ...(existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : {}),
        });
        try {
          const context = await browser.newContext();
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: f.app.baseUrl,
            },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(20_000);
          const at = new URL(f.app.baseUrl);
          at.searchParams.set('surface', `${ns}:surface.stock_count_detail`);
          at.searchParams.set(
            `${ns}:parameter.stock_count_get_legal_entity_scope`,
            f.scope,
          );
          at.searchParams.set('record', header.recordId);
          at.searchParams.set('mode', 'edit');
          await page.goto(at.href);
          const said = async () =>
            (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
          if (!(await page.locator('[data-several-numbers]').count()))
            await page
              .locator('main a, main button')
              .filter({ hasText: /^\s*(Edit|Enter count|Enter counts)\s*$/u })
              .first()
              .click()
              .catch(async () =>
                assert.fail(`no form: ${(await said()).slice(0, 1200)}`),
              );
          await page.locator('[data-several-numbers] summary').first().click();
          await page.getByLabel('Line 1 numbers, first number').fill('J-08');
          await page.getByLabel('Line 1 numbers, how many').fill('3');
          await page
            .getByRole('button', { name: 'List the numbers of line 1' })
            .click();
          await page.waitForLoadState('load');
          assert.match(await said(), /3 numbers: J-08, J-09, J-10\./u);
          await page
            .locator('button[name="draftAction"][value="save"]')
            .first()
            .click();
          await page.waitForLoadState('load');
        } finally {
          await browser.close();
        }
        for (const [at, step] of ['review', 'post'].entries())
          await w.operate(`stock_count_${step}`, {
            ...header,
            revision: header.revision + 1 + at,
          });
        assert.deepEqual(await w.stock(jack), {
          'J-08@other': '1',
          'J-09@other': '1',
          'J-10@other': '1',
        });
      });
    });
  },
);
