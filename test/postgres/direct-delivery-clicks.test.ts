// postgres-suite: postgres-566 (estimate 240 s)
/**
 * DROP-SHIP-1 in Chromium, for a business that bills what was taken, 120.00
 * each: an order for 2 at 80.00 is made for delivery from the customer's own
 * order, with the address on it; one of two is received, which delivers it;
 * the customer is billed for that one; and the delivery that nobody has
 * billed yet is taken back from the arrival's own page.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium, type Browser } from '@playwright/test';

import { ownerClicks } from '../helpers/owner-clicks.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  DIRECT,
  directChange,
  SITE,
  withBilledLines,
} from '../helpers/direct-delivery-designs.js';
import { directSteps } from '../helpers/direct-delivery-world.js';
import {
  ARRIVAL,
  JOB,
  ns,
  ORDER,
  SENT,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';

test(
  'DROP-SHIP-1: ordered for the customer, delivered, billed and taken back by clicking',
  { timeout: 900_000 },
  async () => {
    const base = withBilledLines();
    await withEphemeralPostgres(
      'direct-delivery-clicks',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          base,
          directChange(base),
          'direct-delivery-clicks',
          connection,
          pool,
        );
        const d = directSteps(w, pool);
        let browser: Browser | undefined;
        try {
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
          const o = ownerClicks(await context.newPage(), w.origin, w.origin);
          const page = (type: string, recordId: string) =>
            `${w.origin}/?${new URLSearchParams({
              surface: `${ns}surface.${type}_detail`,
              record: recordId,
              [`${ns}parameter.${type}_get_legal_entity_scope`]: w.scope[2]!,
            }).toString()}`;

          const item = await w.item('CRATE');
          const { recordId: job } = await w.world.create(
            JOB,
            { name: 'Order 21', currency: 'CAD' },
            { customer: w.customer, location: w.main },
          );
          await d.change(JOB, job, { [SITE]: '12 Sample Road, Gate 3' });
          const { recordId: line } = await w.world.create(
            `${JOB}_lines`,
            {
              line_number: '1',
              description: 'Crate',
              needed: '2',
              price: '120',
              charge: '240',
            },
            { parent: job, product: item },
          );
          await d.change(`${JOB}_lines`, line, { [DIRECT]: true });
          await w.move(JOB, job, 'open');

          await o.visit(page(JOB, job));
          assert.match(
            await o.text(),
            /2 EA still to order; the supplier delivers it to the customer\./u,
          );
          await o.press('Order for delivery to the customer');
          assert.match(
            await o.text(),
            /1 line is filled in for Order 21: what the supplier delivers straight to the customer.*The address was filled in from the record/u,
          );
          await o.fill('Name', 'PO-21');
          await o.fill('Currency', 'CAD');
          await o.choose('Supplier', 'Supplier', 'Supplier A');
          await o.fill('Line 1 unit rate', '80');
          await o.fill('Line 1 amount', '160');
          await o.press('Save draft');
          assert.equal(await o.heading(), 'PO-21');
          const text = await o.text();
          assert.match(text, /12 Sample Road, Gate 3/u, 'the address is lost');
          assert.match(
            text,
            /for Order 21, line 1\. The supplier delivers it straight to the customer; nothing is put in stock\./u,
          );
          const {
            rows: [made],
          } = await pool.query<{ order: string; line: string }>(
            `SELECT ol.${w.table(`${ns}entity.${ORDER}_lines`).link(`${ns}relation.${ORDER}_lines_parent`)}::text AS order,
                    ol.record_id::text AS line
               FROM ${w.table(`${ns}entity.${ORDER}_lines`).name} ol
              WHERE ol.archived_at IS NULL`,
          );
          await w.move(ORDER, made!.order, 'open');

          const truck = await w.arrival('Slip 7', made!.order, [
            { item, quantity: '1', origin: made!.line, cost: '80' },
          ]);
          await o.visit(page(ARRIVAL, truck));
          await o.press('Receive stock');
          assert.match(
            await o.text(),
            /The supplier delivers these goods straight to the customer for Order 21\..*nothing is in stock before or after/u,
          );
          assert.deepEqual(await d.moved(item), [], 'reading it moved stock');
          await o.press('Confirm Receive stock');
          assert.deepEqual(
            (await d.moved(item)).map((m) => m.delta),
            ['1', '-1'],
          );

          // One of two is delivered: exactly one is billed.
          await o.visit(page(JOB, job));
          const after = await o.text();
          assert.match(
            after,
            /the supplier delivers it straight to the customer\. It counts as taken when that is received/u,
          );
          await o.press('Bill what was taken');
          await o.press('Review Bill what was taken');
          await o.press('Confirm Bill what was taken');

          const bills = async () =>
            (
              await w.world.list(`${ns}query.custom_customer_bill_lines_list`)
            ).map(
              (row) =>
                row.values[`${ns}field.custom_customer_bill_lines_amount`],
            );
          assert.deepEqual((await bills()).map(Number), [120]);

          // Nothing is issued yet: the whole act is taken back.
          await o.visit(page(ARRIVAL, truck));
          await o.press('Send goods back');
          await o.press('Review Send goods back');
          await o.press('Confirm Send goods back');
          const back = (await w.world.list(`${ns}query.${SENT}_list`))[0]!
            .recordId;
          await w.move(SENT, back, 'mark_ready');
          await o.visit(page(SENT, back));
          await o.press('Send goods back');
          assert.match(await o.text(), /This takes the whole delivery back/u);
          await o.press('Confirm Send goods back');
          assert.deepEqual(
            (await d.moved(item)).map((m) => m.delta),
            ['1', '-1', '1', '-1'],
          );
          await o.visit(page(JOB, job));
          assert.match(await o.text(), /the supplier delivers 2 EA straight/u);
        } finally {
          await browser?.close();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
