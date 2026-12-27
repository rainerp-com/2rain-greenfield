// postgres-suite: postgres-675 (estimate 260 s)
/**
 * LINK-SET-LATER S3 clicked in a real browser: the owner says in Customize that
 * the customer of an order may be changed later, reads what the approver reads
 * and puts it live. On the page of an order that was there before, a person
 * searches for another customer, reads 102.00 to 108.00, and says yes. A
 * design rolled back takes the button away and leaves the order as it is.
 *
 * Orders are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  field,
  LINES,
  ORDERS,
  relation,
  SHOP_STEPS,
} from '../helpers/link-later-shop.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const N = 'northstar.app:';

test('the customer of an order, by clicking', { timeout: 900_000 }, (t) =>
  withEphemeralPostgres(
    'link-later-clicks',
    async ({ connection: c }) => {
      const options = {
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        tenantSlug: 'link-later-clicks',
      };
      const app = await startComposedApplication({
        ...options,
        compiledApplication: installableRelease(
          composeSteps(SHOP_STEPS).changes.map(({ patch }) => patch),
        ),
        port: 0,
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
        const maple = await make('party', {
          number: 'C-1',
          name: 'Maple Farm',
        });
        const oak = await make('party', { number: 'C-2', name: 'Oak Hill' });
        const bolt = await make('item', {
          sku: 'BOLT',
          name: 'Bolt',
          base_unit: 'EA',
          description: 'Bolt',
        });
        for (const [code, priority, unit_price, customers] of [
          ['A', '10', '9', [maple, oak]],
          ['B', '20', '8.5', [maple]],
        ] as const) {
          const list = await make('price_list', {
            code,
            name: `List ${code}`,
            currency: 'CAD',
            priority,
            status: `${N}option.price_list_status_active`,
          });
          await make(
            'price_list_entry',
            { item_id: bolt, minimum_quantity: '1', unit_price },
            { price_list: list },
          );
          for (const party_id of customers)
            await make(
              'price_list_assignment',
              { party_id },
              { price_list: list },
            );
        }
        const { recordId: order } = await world.create(
          ORDERS,
          { name: 'Order 1', currency: 'CAD', order_date: '2026-07-02' },
          { customer: maple },
        );
        const { recordId: line } = await world.create(
          LINES,
          { line_number: '1', quantity: '12' },
          { parent: order, item: bolt },
        );
        const amount = async () =>
          Number(
            (await world.read(LINES, line)).values[field(`${LINES}_amount`)],
          );
        assert.equal(await amount(), 102);

        const context = await browser.newContext();
        await context.addCookies([
          { name: 'northstar-demo-actor', value: 'manager', url: app.baseUrl },
        ]);
        const page = await context.newPage();
        page.setDefaultTimeout(30_000);
        const said = async () =>
          (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
        const orderPage = () =>
          page.goto(
            `${app.baseUrl}/?surface=${N}surface.${ORDERS}_detail&record=${order}&${N}parameter.${ORDERS}_get_legal_entity_scope=${COMPANY}`,
          );

        const button = () =>
          page.locator('form.step-button button', { hasText: 'Change a link' });
        const buttons = () => button().count();
        let pressed = '';
        const press = async () => {
          await page
            .locator('summary[aria-label="More record actions"]')
            .click();
          await page.locator('summary', { hasText: 'Custom actions' }).click();
          pressed = (await button().getAttribute('data-action-id'))!;
          await button().click();
        };

        await t.test(
          'Customize: the customer may be changed later',
          async () => {
            await orderPage();
            assert.equal(await buttons(), 0);
            await page.goto(`${app.baseUrl}/?customize`);
            const form = page.locator('form', {
              has: page.locator('input[name="changeKind"]'),
              hasText: 'May be changed later',
            });
            await form
              .locator('select[name="offer"]')
              .selectOption({ label: 'Orders' });
            await form.getByRole('button', { name: 'Continue' }).click();
            await page
              .locator(`input[name="links:${relation(`${ORDERS}_customer`)}"]`)
              .check();
            await page.locator('select[name="change"]').selectOption('yes');
            await page.getByRole('button', { name: 'Draft change' }).click();
            const words = await said();
            assert.match(
              words,
              /“Customer” of Orders may be changed on a saved record, on its own page/u,
            );
            assert.match(words, /It is refused, with the reason, once/u);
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
          },
        );

        await t.test('the order goes to Oak Hill', async () => {
          await orderPage();
          await press();
          assert.match(await said(), /Customer now ?Maple Farm/u);
          await page.locator('input[name="find:to"]').fill('Oak');
          await page.getByRole('button', { name: 'Search' }).click();
          const offered = page.locator('select[name="ask:to"]');
          assert.doesNotMatch(await offered.innerText(), /Maple/u);
          await offered.selectOption({ label: 'Oak Hill · C-2' });
          await page.getByRole('button', { name: 'Review' }).click();
          const words = await said();
          assert.match(words, /What changes/u);
          assert.match(words, /102\.00/u);
          assert.match(words, /108\.00/u);
          assert.equal(await amount(), 102, 'reading it wrote it');
          const form = await page
            .locator('form[data-step-review]')
            .evaluate(
              (one) =>
                Object.fromEntries(
                  new FormData(one as HTMLFormElement) as never,
                ) as Record<string, string>,
            );
          await page.getByRole('button', { name: 'Change a link' }).click();
          assert.match(
            await page.locator('[data-step-done]').innerText(),
            /Customer of Order 1 is Oak Hill/u,
          );
          assert.equal(await amount(), 108);
          // The same form again: it is done, and says so; another one finds
          // the link there already.
          const again = await context.request.post(page.url(), {
            form,
            headers: { origin: new URL(app.baseUrl).origin },
          });
          assert.match(await again.text(), /done already by this very form/u);
          const other = await context.request.post(page.url(), {
            form: {
              stepButton: form.stepButton!,
              stepStage: 'review',
              'ask:link': form['ask:link']!,
              'ask:to': oak,
            },
            headers: { origin: new URL(app.baseUrl).origin },
          });
          assert.match(await other.text(), /points there already/u);
          assert.equal(await amount(), 108);
        });

        await t.test(
          'rolled back: no button, and the order stays',
          async () => {
            const customize = await openCustomizeService(options);
            try {
              assert.equal(
                (await customize.service.rollback()).status,
                'rolledBack',
              );
            } finally {
              await customize.close();
            }
            await orderPage();
            assert.equal(await buttons(), 0);
            assert.match(await said(), /Oak Hill/u);
            assert.equal(await amount(), 108);
            const late = await context.request.post(page.url(), {
              form: { stepButton: pressed, stepStage: 'review' },
              headers: { origin: new URL(app.baseUrl).origin },
            });
            assert.equal(late.status(), 404);
          },
        );
      } finally {
        await browser.close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ),
);
