// postgres-suite: postgres-660 (estimate 240 s)
/**
 * PRICE-LIST-ANY-1 clicked in a real browser: on orders that are there, live
 * and with a saved line, the owner says in Customize that a line starts from
 * the price lists and that its amount is quantity times price, reads what the
 * approver reads and puts both live. On the pages 12 pieces are 108.00 and
 * the saved line keeps its amount.
 *
 * Orders are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  field,
  LINES,
  ORDERS,
  PRICE_SETUP,
  relation,
} from '../helpers/line-prices-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const N = 'northstar.app:';

test('prices and amounts of an order, by clicking', { timeout: 900_000 }, (t) =>
  withEphemeralPostgres(
    'line-prices-clicks',
    async ({ connection: c }) => {
      const app = await startComposedApplication({
        compiledApplication: installableRelease(
          composeSteps(PRICE_SETUP).changes.map(({ patch }) => patch),
        ),
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        port: 0,
        tenantSlug: 'line-prices-clicks',
      });
      const browser = await chromium.launch({
        ...(existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
      });
      try {
        const world = worldOver(app.runtime, String(c.database));
        const make = async (
          type: string,
          values: Record<string, string>,
          relations: Record<string, string> = {},
        ) => {
          const recordId = randomUUID();
          const done = await world.invoke(`${type}_create`, {
            recordId,
            values: Object.fromEntries(
              Object.entries(values).map(([key, value]) => [
                `${N}field.${type}_${key}`,
                value,
              ]),
            ),
            relations: Object.fromEntries(
              Object.entries(relations).map(([key, id]) => [
                `${N}relation.${type}_${key}`,
                id,
              ]),
            ),
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          return recordId;
        };
        const customer = await make('party', { number: 'C-1', name: 'Plain' });
        const bolt = await make('item', {
          sku: 'BOLT',
          name: 'Bolt',
          base_unit: 'EA',
          description: 'Bolt',
        });
        const list = await make('price_list', {
          code: 'A',
          name: 'List A',
          currency: 'CAD',
          priority: '10',
          status: `${N}option.price_list_status_active`,
        });
        for (const [minimum_quantity, unit_price] of [
          ['1', '10'],
          ['10', '9'],
        ] as const)
          await make(
            'price_list_entry',
            { item_id: bolt, minimum_quantity, unit_price },
            { price_list: list },
          );
        await make(
          'price_list_assignment',
          { party_id: customer },
          { price_list: list },
        );
        const { recordId: order } = await world.create(
          ORDERS,
          { name: 'Order 1', currency: 'CAD', order_date: '2026-07-02' },
          { customer },
        );
        const line = async (number: string, values: Record<string, string>) =>
          (
            await world.create(
              LINES,
              { line_number: number, quantity: '12', ...values },
              { parent: order, item: bolt },
            )
          ).recordId;
        const old = await line('1', { price: '7', amount: '85' });

        const context = await browser.newContext();
        await context.addCookies([
          { name: 'northstar-demo-actor', value: 'manager', url: app.baseUrl },
        ]);
        const page = await context.newPage();
        page.setDefaultTimeout(30_000);
        const said = async () =>
          (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
        const live = async () => {
          for (const step of ['Approve', 'Activate now'] as const) {
            const button = page
              .getByRole('button', { name: step, exact: true })
              .first();
            await button.waitFor().catch(async () => {
              assert.fail(`no ${step}: ${(await said()).slice(0, 1500)}`);
            });
            await button.click({ timeout: 120_000 });
            await page.waitForLoadState('load', { timeout: 180_000 });
          }
        };

        await t.test('the price starts from the price lists', async () => {
          await page.goto(`${app.baseUrl}/?customize`);
          const form = page.locator('form', {
            has: page.locator('input[name="changeKind"]'),
            hasText: 'What a field starts as',
          });
          const offers = form.locator('select[name="offer"]');
          await offers.selectOption({ label: 'Price of Lines of Orders' });
          await form.getByRole('button', { name: 'Continue' }).click();
          await page
            .locator('select[name="from"]')
            .selectOption(`priceLists ${relation(`${LINES}_item`)}`);
          await page
            .locator('select[name="quantityField"]')
            .selectOption({ label: 'Quantity' });
          await page
            .locator('select[name="whose"]')
            .selectOption(relation(`${ORDERS}_customer`));
          await page
            .locator('select[name="day"]')
            .selectOption(field(`${ORDERS}_order_date`));
          await page.getByRole('button', { name: 'Draft change' }).click();
          const words = await said();
          assert.match(
            words,
            /starts as the closest price in the price lists/u,
          );
          assert.match(words, /Saved records keep the price they have/u);
          assert.match(words, /Nothing is converted/u);
          assert.match(words, /Fixes “Currency” on Orders/u);
          await live();
        });

        await t.test('the amount is quantity times price', async () => {
          await page.goto(`${app.baseUrl}/?customize`);
          const picker = page.locator(
            'form[data-customize-form="formulaPicker"]',
          );
          await picker
            .locator('select')
            .first()
            .selectOption(`${N}entity.${LINES}`);
          await picker.getByRole('button').first().click();
          await page
            .locator('select[name="fieldId"]')
            .selectOption(field(`${LINES}_amount`));
          await page
            .locator('textarea[name="formula"]')
            .fill('[Quantity] * [Price]');
          await page.locator('input[name="saved"]').check();
          await page.getByRole('button', { name: 'Draft formula' }).click();
          assert.match(
            await said(),
            /Saved records keep the “Amount” they have until something it is made of is changed/u,
          );
          await live();
        });

        await t.test('12 pieces are 108.00; the saved line stays', async () => {
          const fresh = await line('2', {});
          await page.goto(
            `${app.baseUrl}/?surface=${N}surface.${ORDERS}_detail&record=${order}&${N}parameter.${ORDERS}_get_legal_entity_scope=${COMPANY}`,
          );
          const words = await said();
          assert.match(words, /108\.00/u);
          assert.match(words, /85\.00/u);
          assert.match(words, /Price list “List A”, from 10/u);
          const amount = async (id: string) =>
            Number(
              (await world.read(LINES, id)).values[field(`${LINES}_amount`)],
            );
          assert.equal(await amount(fresh), 108);
          assert.equal(await amount(old), 85);
          // The line's own form: 8 pieces, and the price is asked again.
          await page.goto(
            `${app.baseUrl}/?surface=${N}surface.${LINES}_form&record=${fresh}&${N}parameter.${LINES}_get_legal_entity_scope=${COMPANY}`,
          );
          assert.match(await said(), /For another quantity it is asked again/u);
          await page
            .getByLabel(/^Quantity/u)
            .first()
            .fill('8');
          await page.getByRole('button', { name: /^Save/u }).first().click();
          await page.waitForLoadState('load');
          assert.equal(await amount(fresh), 80);
        });
      } finally {
        await browser.close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ),
);
