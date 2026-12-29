// postgres-suite: postgres-513 (estimate 220 s)
/**
 * SHOP-STOCK-1, clicked in a real browser: the owner adds the pick list and
 * the expiry dates, types a date, reads the list for a day, opens the page to
 * print, takes with the record's own button from the lots it starts with, and
 * says yes to an expired lot before it leaves.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium } from '@playwright/test';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  choosePicks,
  managerIsOwner,
  openDailyStock,
  pickListUrl,
  PICKS,
  sheetRows,
} from '../helpers/daily-stock-world.js';
import { lineStockMember } from '../helpers/line-stock-fixture.js';
import {
  NS,
  prepareLineStockWorld,
  TAKE,
} from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  lotsReport,
  sourceReportUrl,
  STOCK_LIST,
} from '../helpers/source-report-designs.js';
import { itemPage, lotButtons } from '../helpers/lot-press.js';
import { switchStockTracking } from '../helpers/stock-tracking-owner.js';
import { comesIn, itemsOf, refused } from '../helpers/tracked-documents.js';

const LOTS = lotsReport();

test('SHOP-STOCK-1 clicks', { timeout: 600_000 }, async (t) => {
  await withEphemeralPostgres(
    'owner-clicks-shop-stock',
    async ({ connection, pool }) => {
      const w = await prepareLineStockWorld(connection, pool, 'shop-clicks', {
        lineStock: false,
        // One change: each that goes live by itself takes more than a minute.
        before: [
          {
            kind: 'changeSet',
            patches: [
              LOTS,
              PICKS,
              ...lotButtons().patches,
              {
                kind: 'addField',
                entity: `${NS}entity.custom_repair_order`,
                field: { label: 'Needed by', type: 'date' },
              },
              lineStockMember({ noun: 'parts' }),
            ],
          },
        ],
      });
      const browser = await chromium.launch({
        ...(existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
      });
      try {
        const scope = {
          tenantId: w.app.runtime.identity.tenantId,
          environmentId: w.app.runtime.identity.environmentId,
        };
        const owner = await managerIsOwner(w, pool, scope);
        await switchStockTracking(pool, scope, owner, COMPANY);
        await openDailyStock(pool, scope, ['lotExpiry', 'pickList']);
        await w.reloadPlan();
        const flour = await itemsOf(w)('batch', 'FLOUR');
        await comesIn(w.world, flour, w.van, [
          ['Y', '8'],
          ['X', '5'],
        ]);
        const order = async (name: string, qty: string) => {
          const made = await w.order(name, [
            { description: 'Flour', qty, item: flour },
          ]);
          w.succeeded(
            await w.world.invoke('custom_repair_order_update', {
              recordId: made.recordId,
              expectedRevision: (
                await w.world.read('custom_repair_order', made.recordId)
              ).revision,
              patch: {
                [`${NS}field.custom_repair_order_needed_by`]: '2027-05-04',
              },
            } as Record<string, ImmutableJsonValue>),
          );
          return made;
        };
        const first = await order('Order 1', '7');
        await order('Order 2', '9');
        const context = await browser.newContext();
        await context.addCookies([
          {
            name: 'northstar-demo-actor',
            value: 'manager',
            url: w.app.baseUrl,
          },
        ]);
        const page = await context.newPage();
        page.setDefaultTimeout(15_000);
        const said = async () =>
          (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
        const press = (name: string | RegExp) =>
          page.getByRole('button', { name }).first().click();
        /** A button on the page of the item: its two menus are opened first. */
        const onItem = async (name: string) => {
          await page.goto(`${w.app.baseUrl}${itemPage(flour)}`);
          await page.locator('main').evaluate((main) => {
            for (const one of main.querySelectorAll('details')) one.open = true;
          });
          await page.locator('main').getByRole('button', { name }).click();
        };
        const yes = async (reads = /What happens/u) => {
          await press('Review');
          await page.locator('[data-step-review]').waitFor();
          assert.match(await said(), reads);
          await page.locator('[data-step-review] button').click();
          await page.locator('[data-step-done]').waitFor();
        };
        const field = (name: string) => page.locator(`[name="ask:${name}"]`);

        await t.test('dates are typed on the item’s own page', async () => {
          await page.goto(
            `${w.app.baseUrl}/?${new URLSearchParams({ surface: `${NS}surface.item_detail`, record: flour }).toString()}`,
          );
          await page
            .getByRole('link', { name: 'Expiry dates of its lots' })
            .click();
          await press('Turn on for this item');
          for (const [name, day] of [
            ['X', '2034-01-31'],
            ['Y', '2034-03-31'],
          ] as const) {
            await onItem('Date of a lot');
            await field('lot').selectOption({ value: name });
            await field('expires').fill(day);
            await yes(new RegExp(`no day ${day}`, 'u'));
          }
        });

        await t.test(
          'the owner says what counts; the list of a day is read',
          async () => {
            assert.equal(
              (
                await choosePicks(
                  w.app.baseUrl,
                  `${NS}entity.custom_repair_order`,
                  {
                    stages: [`${NS}state.custom_repair_order_open`],
                    by: `${NS}field.custom_repair_order_needed_by`,
                  },
                )
              ).status,
              303,
            );
            await page.goto(pickListUrl(w.app.baseUrl));
            await page.getByLabel('From').fill('2027-05-04');
            await page.getByLabel('Through').fill('2027-05-04');
            await press('Show');
            await page.locator('tr[data-report-line="sum"]').waitFor();
            const [row] = sheetRows(await page.content());
            assert.deepEqual(row!.slice(2), [
              `16 ${w.baseUnit}`,
              '13',
              '3',
              'Order 1 takes 7 (5 of X, expires 2034-01-31, 2 of Y, expires 2034-03-31); Order 2 takes 6 of 9 (6 of Y, expires 2034-03-31)',
            ]);
          },
        );

        await t.test(
          'the record’s own button takes the lots it starts with',
          async () => {
            await page
              .getByRole('link', { name: 'Order 1', exact: true })
              .click();
            await page
              .locator('details.composition-record-actions > summary')
              .click();
            await page
              .locator(`button[data-action-id="${NS}action.${TAKE}"]`)
              .first()
              .click();
            const box = (lot: string) =>
              page.locator(
                `[name="take-quantity.${first.lineIds[0]!}~${lot}"]`,
              );
            await box('X').waitFor();
            assert.equal(await box('X').inputValue(), '5');
            assert.equal(await box('Y').inputValue(), '2');
            await page
              .locator('button[name="taskStage"][value="prepare"]')
              .last()
              .click();
            const confirm = page.locator(
              'button[name="taskStage"][value="confirm"]',
            );
            await confirm.waitFor();
            await confirm.click();
            await confirm.waitFor({ state: 'detached', timeout: 60_000 });
            assert.equal((await w.slips(first.recordId)).length, 1);
          },
        );

        await t.test(
          'an expired lot leaves only after a yes with a reason',
          async () => {
            const { rows } = await pool.query<{ day: string }>(
              `SELECT (north_star_internal.inventory_business_period($1,clock_timestamp())-1)::text AS day`,
              [scope.tenantId],
            );
            const yesterday = rows[0]!.day;
            // From the list to the item, and from the item to its lots.
            await page.goto(
              sourceReportUrl(w.app.baseUrl, LOTS, STOCK_LIST, COMPANY),
            );
            await page.getByLabel('Within days').fill('3650');
            await press('Show');
            await page.getByRole('link', { name: 'FLOUR' }).first().click();
            await page
              .getByRole('link', { name: 'Expiry dates of its lots' })
              .click();
            const lots = page.url();
            await onItem('Date of a lot');
            await field('lot').selectOption({ value: 'X' });
            await field('expires').fill(yesterday);
            await field('reason').fill('Read wrong on the box');
            await yes();
            const [slip] = await w.slips(first.recordId);
            const post = async () => w.post(await w.review(slip!.id));
            assert.match(await refused(post()), /INVENTORY_LOT_EXPIRED/u);
            await onItem('Take an expired lot');
            await field('lot').selectOption({ value: 'X' });
            await field('quantity').fill('5');
            await field('reason').fill('Smelled and tested');
            await yes();
            assert.equal((await post()).outcome, 'succeeded');
            await page.goto(lots);
            assert.match(
              await said(),
              /Kim Specimen .* Smelled and tested 5 on \d{4}/u,
            );
          },
        );
        await t.test(
          'LOT-EXPIRY-1: Post of a count asks the day of a lot it finds, in the dialog',
          async () => {
            const option = (one: string) => `${NS}option.stock_count_${one}`;
            const count = await w.world.create('stock_count', {
              state: option('state_draft'),
              kind: option('kind_initial'),
              counted_at: new Date().toISOString(),
              location_id: w.van,
              count_type: option('count_type_opening'),
              counting_mode: option('counting_mode_open'),
              reason_code: 'FOUND',
              reason_narrative: 'Behind the shelf',
            });
            await w.world.create(
              'stock_count_line',
              {
                line_number: '1',
                item_id: flour,
                unit_id: 'EA',
                expected_quantity: '0',
                counted_quantity: '0',
                variance_quantity: '0',
                physical_quantity: '3',
                tracking_number: 'Q',
              },
              { session: count.recordId },
            );
            for (const [index, step] of ['start', 'review'].entries())
              w.succeeded(
                await w.world.invoke(`stock_count_${step}`, {
                  recordId: count.recordId,
                  expectedRevision: index + 1,
                }),
              );
            await page.goto(
              `${w.app.baseUrl}/?${new URLSearchParams({
                surface: `${NS}surface.stock_count_detail`,
                record: count.recordId,
                [`${NS}parameter.stock_count_get_legal_entity_scope`]: COMPANY,
              }).toString()}`,
            );
            const more = page.locator(
              'details.composition-record-actions > summary',
            );
            const post = page
              .locator(`button[data-action-id="${NS}action.count_post"]`)
              .first();
            if (!(await post.isVisible())) await more.click();
            await post.click();
            const day = page.locator('input[data-arriving-lot="Q"]');
            const confirm = page.locator(
              'button[name="taskStage"][value="confirm"]',
            );
            const prepare = page.locator(
              'button[name="taskStage"][value="prepare"]',
            );
            await day.or(prepare.last()).first().waitFor();
            if (!(await day.isVisible())) await prepare.last().click();
            await day.fill('2034-06-30');
            await confirm.click();
            await confirm.waitFor({ state: 'detached', timeout: 60_000 });
            const { rows } = await pool.query<{ day: string }>(
              "SELECT expires_on::text AS day FROM platform.stock_lot_dates WHERE lot='Q'",
            );
            assert.deepEqual(rows, [{ day: '2034-06-30' }]);
            // Which lots end soon is a report; the reader asks for other days.
            await page.goto(
              sourceReportUrl(w.app.baseUrl, LOTS, STOCK_LIST, COMPANY),
            );
            await page.getByLabel('Within days').fill('3650');
            await press('Show');
            const row = page.locator('tr[data-report-line]', {
              hasText: '2034-06-30',
            });
            assert.match(
              (await row.innerText()).replace(/\s+/gu, ' '),
              /2034-06-30 Good FLOUR.*? Q .*?3 EA/u,
            );
          },
        );
      } finally {
        await browser.close();
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
