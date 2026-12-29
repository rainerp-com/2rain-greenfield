// postgres-suite: postgres-627 (estimate 200 s)
/**
 * RECORD-PARTS-1 in Chromium: on the page of a record type its company made,
 * an owner renames a part an engine fills, narrows it to three columns, puts
 * it above the record's own fields and takes another part off, by clicking in
 * Customize alone. The job page is read before and after: 5 hoses needed, none
 * here, 4 on order, so 1 is still to order at every step.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium, type Browser, type Locator } from '@playwright/test';

import { ownerClicks } from '../helpers/owner-clicks.js';
import {
  changed,
  JOB,
  ns,
  withOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ORDERED = 'northstar.supply:source.ordered_for';
const CHANGES = 'northstar.history:source.changes';

test(
  'RECORD-PARTS-1: by clicking: a part renamed, narrowed, moved and another taken off',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'record-parts-clicks',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          changed(withOrderingFor(), {
            kind: 'declareChangeHistory',
            entity: `${ns}entity.${JOB}`,
            show: true,
          }),
          undefined,
          'record-parts-clicks',
          connection,
          pool,
        );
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
          const page = await context.newPage();
          const o = ownerClicks(page, w.origin, w.origin);
          const hose = await w.item('HOSE');
          const job = await w.job('Job 21', [[hose, '5']]);
          await w.order('Order 77', [
            { item: hose, quantity: '4', for: job.lines[0]! },
          ]);
          const visit = () =>
            o.visit(
              `${w.origin}/?${new URLSearchParams({
                surface: `${ns}surface.${JOB}_detail`,
                record: job.recordId,
                [`${ns}parameter.${JOB}_get_legal_entity_scope`]: w.scope[2]!,
              }).toString()}`,
            );
          const part = (source: string) =>
            page.locator('[data-record-part]', {
              has: page.locator(`[data-known="${source}"]`),
            });
          const heads = async () =>
            part(ORDERED).locator('thead th').allTextContents();
          const STILL =
            /Line 1 · Sample HOSE: 1 EA still to order(?: at most; what is free in stock is not shown to you)?\./u;

          // Nobody arranged anything: the page as it always was.
          await visit();
          assert.equal(
            await part(ORDERED).locator('h2').textContent(),
            'Ordered for this record',
          );
          assert.deepEqual((await heads()).slice(0, 5), [
            'Line',
            'Order',
            'Ordered',
            'Expected on',
            'Received',
          ]);
          assert.match((await part(ORDERED).textContent())!, STILL);
          assert.equal(await part(CHANGES).count(), 1);

          const arrange = async () => {
            await page.goto(`${w.origin}/?customize`);
            const choose = page.locator('#customize-layout-page');
            await choose.evaluate((element) => {
              for (let up: Element | null = element; up; up = up.parentElement)
                if (up instanceof HTMLDetailsElement) up.open = true;
            });
            await choose.selectOption(`${ns}surface.${JOB}_detail/detail`);
            await page.getByRole('button', { name: 'Choose page' }).click();
            await page.waitForLoadState('load');
          };
          const editor = (title: string): Locator =>
            page.locator('[data-layout-part]', {
              has: page.locator('h2', { hasText: title }),
            });
          const live = async (button: Locator) => {
            await button.click({ timeout: 180_000 });
            await page.waitForLoadState('load');
            const read = await o.text();
            assert.doesNotMatch(read, /That did not work/u, read);
            await o.press('Approve', 180_000);
            await o.press('Activate now', 180_000);
            return read;
          };

          // Its own title, and the order first: three columns, one renamed.
          await arrange();
          const ordered = editor('Ordered for this record');
          await ordered.locator('summary').first().click();
          const column = (local: string) => `northstar.supply:column.${local}`;
          await ordered.locator('input[name="label"]').fill('Parts on the way');
          for (const off of ['expected', 'received', 'open'])
            await ordered
              .locator(`input[name="entry:0:column:${column(off)}"]`)
              .uncheck();
          await ordered
            .locator(`input[name="entry:0:at:${column('order')}"]`)
            .fill('1');
          await ordered
            .locator(`input[name="entry:0:at:${column('line')}"]`)
            .fill('2');
          await ordered
            .locator(`input[name="entry:0:label:${column('ordered')}"]`)
            .fill('How many');
          const read = await live(
            ordered.getByRole('button', { name: 'Save this part' }),
          );
          assert.match(
            read,
            /Parts on the way \(what the system knows: Ordered for this record as a table: Order, Line, How many\)/u,
          );
          await visit();
          assert.equal(
            await part(ORDERED).locator('h2').textContent(),
            'Parts on the way',
          );
          assert.deepEqual(await heads(), ['Order', 'Line', 'How many']);
          // What the engine says stands, whatever columns are shown.
          assert.match((await part(ORDERED).textContent())!, STILL);
          assert.equal(await part(CHANGES).count(), 1);

          // Changes comes off; nothing else moves.
          await arrange();
          await live(
            editor('Changes').getByRole('button', {
              name: 'Take off this page',
            }),
          );
          await visit();
          assert.equal(await part(CHANGES).count(), 0);
          assert.equal(await part(ORDERED).count(), 1);
          // It can be put back from what the system knows.
          await arrange();
          assert.equal(
            await page
              .locator('[data-part-add] summary', { hasText: 'Changes' })
              .count(),
            1,
          );
          assert.deepEqual(o.problems(), []);
        } finally {
          await browser?.close();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
