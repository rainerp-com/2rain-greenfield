// postgres-suite: postgres-386 (estimate 166 s)
/**
 * LOT-SERIAL-2: one company, clicked in a real browser. Five serials and a lot
 * of twenty come in; two serials and seven of the lot are sold; one serial and
 * three of the lot come back; one serial and five of the lot go back to the
 * supplier; a count finds what the books say. "Where did a number go" on
 * the item's page shows all of it, and the stock and its value agree.
 *
 * The orders, the customer's return (it has no page of its own) and the count
 * are saved as records, the way the editor and the assistant save them.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium } from '@playwright/test';

import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import { trackedStockWorld } from '../helpers/tracked-stock-world.js';

const ns = 'northstar.app';

test('LOT-SERIAL-2 clicks', { timeout: 600_000 }, async (t) => {
  await withOrderEntryFixture(async (f) => {
    const w = await trackedStockWorld(f);
    const drill = await w.item('unit', 'Drill');
    const paint = await w.item('batch', 'Paint');
    const browser = await chromium.launch({
      ...(existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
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
      page.setDefaultTimeout(10_000);
      const said = async () =>
        (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
      const input = (name: string) =>
        page.locator(`[name="${ns}:input.${name}"]`);
      const start = (action: string) =>
        page
          .locator(`button[data-action-id="${ns}:action.${action}"]`)
          .first()
          .click();
      const reviewAndConfirm = async () => {
        await page
          .locator('button[name="taskStage"][value="prepare"]')
          .last()
          .click();
        const confirm = page.locator(
          'button[name="taskStage"][value="confirm"]',
        );
        await confirm.waitFor({ timeout: 15_000 }).catch(async () => {
          assert.fail(`nothing to confirm: ${(await said()).slice(-1500)}`);
        });
        const review = await said();
        await confirm.click();
        // The page answers once every row of the Task has run.
        await confirm.waitFor({ state: 'detached', timeout: 60_000 });
        return review;
      };

      const order = await w.buy([
        [drill, '5', '40'],
        [paint, '20', '3'],
      ]);
      const [drills, paints] = order.lines as [string, string];

      await t.test(
        'LOT-SERIAL-2 clicks: the switch is not a colleague’s to turn on',
        async () => {
          await page.goto(`${f.app.baseUrl}/?customize=stock-tracking`);
          assert.match(await said(), /Only the owner can turn this on/u);
          assert.equal(
            await page.getByRole('button', { name: /Turn on/u }).count(),
            0,
          );
        },
      );

      await t.test('LOT-SERIAL-2 clicks: receive', async () => {
        await page.goto(w.purchasePage(order.orderId));
        await start('receive_lines_known');
        await input('receive_lines_location').selectOption(f.location);
        await input('receive_lines_currency')
          .fill('CAD')
          .catch(async () => {
            await input('receive_lines_currency').selectOption('CAD');
          });
        await input(`receive_lines_quantity@${drills}`).fill('5');
        await input(`receive_lines_cost@${drills}`).fill('40');
        await input(`receive_lines_numbers@${drills}`).fill(
          'S-1\nS-2\nS-3\nS-4\nS-5',
        );
        await input(`receive_lines_quantity@${paints}`).fill('20');
        await input(`receive_lines_cost@${paints}`).fill('3');
        await input(`receive_lines_numbers@${paints}`).fill('L-1');
        assert.match(await reviewAndConfirm(), /S-3/u);
        assert.deepEqual(await w.stock(drill), {
          'S-1': '1',
          'S-2': '1',
          'S-3': '1',
          'S-4': '1',
          'S-5': '1',
        });
        assert.deepEqual(await w.stock(paint), { 'L-1': '20' });
      });

      const sale = await w.sell([
        [drill, '2'],
        [paint, '7'],
      ]);
      const [sold, soldPaint] = sale.lines as [string, string];
      await t.test(
        'LOT-SERIAL-2 clicks: sell what is chosen from the stock at that place',
        async () => {
          await page.goto(w.salesPage(sale.orderId));
          await start('ship_lines');
          await input('ship_lines_location').selectOption(f.location);
          await input('ship_lines_reference_kind').selectOption({ index: 1 });
          await page
            .locator('button[name="taskStage"][value="prepare"]')
            .last()
            .click();
          await input(`ship_lines_numbers@${sold}~S-1`).waitFor();
          await input(`ship_lines_quantity@${sold}`).fill('2');
          await input(`ship_lines_numbers@${sold}~S-1`).check();
          await input(`ship_lines_numbers@${sold}~S-2`).check();
          await input(`ship_lines_quantity@${soldPaint}`).fill('7');
          await input(`ship_lines_numbers@${soldPaint}~L-1`).fill('7');
          await reviewAndConfirm();
          assert.deepEqual(await w.stock(drill), {
            'S-3': '1',
            'S-4': '1',
            'S-5': '1',
          });
          assert.deepEqual(await w.stock(paint), { 'L-1': '13' });
        },
      );

      const shipped = await w.lastShipment(sale.orderId);
      const left = await w.movementsOf(shipped.shipmentId);
      const comesBack = async (
        number: string,
        item: string,
        quantity: string,
        orderLine: string,
      ) => {
        const from = left.find((row) => row.number === number)!;
        const header = await f.create(
          'shipment',
          {
            state: `${ns}:option.shipment_state_draft`,
            kind: `${ns}:option.shipment_kind_correction`,
            effective_at: new Date().toISOString(),
            location_id: f.location,
            reason_code: 'CORRECT',
            reason_narrative: 'Came back',
          },
          { order: sale.orderId, supersedes: shipped.shipmentId },
        );
        await f.create(
          'shipment_line',
          {
            line_number: '1',
            item_id: item,
            quantity,
            unit_id: 'EA',
            reversal_of_movement_id: from.id,
            tracking_number: number,
          },
          {
            shipment: header.recordId,
            order_line: orderLine,
            reservation: shipped.reservations.get(from.line)!,
          },
        );
        await w.operate('shipment_post', header);
      };
      await comesBack('S-1', drill, '1', sold);
      await comesBack('L-1', paint, '3', soldPaint);

      await t.test(
        'LOT-SERIAL-2 clicks: send back to the supplier',
        async () => {
          await page.goto(w.purchasePage(order.orderId));
          const receipts = `${ns}:dataset.purchasing_receipts`;
          const html = await page.content();
          const receiptId = new RegExp(
            `select%3A[^"]*purchasing_receipts=([0-9a-f-]{36})|name="select:${receipts}" value="([^"]+)"`,
            'u',
          ).exec(html);
          await page.goto(
            w.purchasePage(order.orderId, (receiptId?.[1] ?? receiptId?.[2])!),
          );
          await start('return_to_supplier');
          const row = (number: string) =>
            page.locator('[data-task-row]').filter({ hasText: number });
          const quantity = (number: string) =>
            row(number).locator('input[name*="return_to_supplier_quantity@"]');
          await quantity('S-5').fill('1');
          await quantity('L-1').fill('5');
          await input('return_to_supplier_reason').fill('Dented');
          await reviewAndConfirm();
          assert.deepEqual(await w.stock(drill), {
            'S-1': '1',
            'S-3': '1',
            'S-4': '1',
          });
          assert.deepEqual(await w.stock(paint), { 'L-1': '11' });
        },
      );

      await w.count(
        f.location,
        async (lines) => new Map(lines.map((line) => [line.id, line.expected])),
      );

      await t.test(
        'LOT-SERIAL-2 clicks: where did this number go shows every movement, its document and its people',
        async () => {
          const item = new URL(f.app.baseUrl);
          item.searchParams.set('surface', `${ns}:surface.item_detail`);
          item.searchParams.set('record', paint);
          await page.goto(item.href);
          const moves = page.locator(
            '[data-known="northstar.numbers:source.moves"]',
          );
          // Nothing is asked and nothing is listed before somebody types one.
          assert.equal(await moves.locator('table').count(), 0);
          const look = async (number: string) => {
            await moves.getByRole('searchbox').fill(number);
            await moves.getByRole('button', { name: 'Look' }).click();
            await page.waitForLoadState('load');
          };
          await look('l-1');
          const rows = async () =>
            (await moves.locator('tbody tr').allInnerTexts()).map((row) =>
              row.split('\t').map((cell) => cell.trim()),
            );
          const lot = await rows();
          assert.deepEqual(
            lot.map((row) => [row[1], row[2]]),
            [
              ['Received from the supplier', '+20'],
              ['Shipped', '-7'],
              ['Shipment came back', '+3'],
              ['Sent back to the supplier', '-5'],
              ['Counted', '+0'],
            ],
            await said(),
          );
          assert.match(await said(), /On hand now: 11 at/u);
          assert.ok(lot[0]![6], 'the supplier is named');
          assert.ok(lot[1]![6], 'the customer is named');
          item.searchParams.set('record', drill);
          await page.goto(item.href);
          await look('S-1');
          assert.deepEqual(
            (await rows()).map((row) => [row[1], row[2]]),
            [
              ['Received from the supplier', '+1'],
              ['Shipped', '-1'],
              ['Shipment came back', '+1'],
              ['Counted', '+0'],
            ],
          );
          await moves.locator('tbody tr a').nth(1).click();
          assert.match(await said(), /order/iu);
          await page.goto(item.href);
          await look('S-99');
          assert.match(
            await said(),
            /No stock ever moved under S-99 for this item/u,
          );
        },
      );

      await t.test('LOT-SERIAL-2 clicks: the value agrees', async () => {
        const value = new URL(f.app.baseUrl);
        value.searchParams.set('surface', `${ns}:surface.inventory_value_list`);
        await page.goto(value.href);
        const text = await said();
        assert.match(text, /Drill/u);
        // Three drills at 40 and eleven of the lot at 3.
        assert.match(text, /120\.00/u, text.slice(0, 1500));
        assert.match(text, /33\.00/u, text.slice(0, 1500));
      });
    } finally {
      await browser.close();
    }
  });
});
