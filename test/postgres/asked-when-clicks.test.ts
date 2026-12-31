// postgres-suite: postgres-1081 (estimate 150 s)
/**
 * OUTSIDE-1-A1 clicked in a real browser: the owner opens Customize, asks a
 * note on "Send", only when a line names a dear Gadget and it is hired, reads
 * what the approver reads and puts it live. On the pages of two Zibbets one
 * press goes through and the other is told what is missing. Made-up types.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { parseCustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import {
  field,
  LINES,
  option,
  relation,
  ZIBBET,
  ZIBBET_DESIGN,
} from '../helpers/asked-when-design.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test('asked only when, by clicking', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'asked-clicks',
    async ({ connection: c }) => {
      const app = await startComposedApplication({
        compiledApplication: installableRelease(
          ZIBBET_DESIGN.map((patch) => {
            const read = parseCustomizationPatch(patch);
            assert.ok(read.status === 'parsed', JSON.stringify(read));
            return read.patch;
          }),
        ),
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        port: 0,
        tenantSlug: 'asked-clicks',
      });
      const browser = await chromium.launch({
        ...(existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
      });
      try {
        const context = await browser.newContext();
        await context.addCookies([
          { name: 'northstar-demo-actor', value: 'manager', url: app.baseUrl },
        ]);
        const page = await context.newPage();
        page.setDefaultTimeout(20_000);
        const said = async () =>
          (await page.locator('body').innerText()).replace(/\s+/gu, ' ');
        const world = worldOver(app.runtime, String(c.database));
        const gadget = await world.create('custom_gadget', {
          name: 'Crane',
          worth: '60000',
        });
        /** One that names the dear Gadget, hired or sold. */
        const zibbet = async (name: string, way: 'hired' | 'sold') => {
          const made = await world.create('custom_zibbet', { name });
          await world.create(
            'custom_zibbet_lines',
            {
              line_number: '1',
              amount: '10',
              way: option(`custom_zibbet_lines_way_${way}`),
            },
            { parent: made.recordId, gadget: gadget.recordId },
          );
          return made.recordId;
        };
        const sold = await zibbet('Sold one', 'sold');
        const hired = await zibbet('Hired one', 'hired');

        await t.test('the owner says when a note is asked', async () => {
          await page.goto(`${app.baseUrl}/?customize`);
          const form = page
            .locator('form')
            .filter({
              has: page.locator(`input[name="entityId"][value="${ZIBBET}"]`),
            })
            .filter({
              has: page.locator(
                `input[value="${field('custom_zibbet_note')}"]`,
              ),
            })
            .first();
          await form
            .locator('select[name="operationId"]')
            .selectOption({ label: 'Send (to Sent)' });
          await form
            .locator('select[name="askedOf"]')
            .selectOption({ index: 1 });
          await form
            .getByRole('button', { name: 'Add rule on an action' })
            .click();
          assert.match(
            await said(),
            /Of which records is it asked\?.*“Send” of Zibbet/u,
          );
          const rows = page.locator('form[data-customize-form="askedOf"]');
          const pick = (row: number, part: string, value: string) =>
            rows
              .locator(`select[name="asked_test_${String(row)}_${part}"]`)
              .selectOption(value);
          const type = (row: number, value: string) =>
            rows
              .locator(`input[name="asked_test_${String(row)}_a"]`)
              .fill(value);
          await pick(
            1,
            'of',
            `${LINES}/${relation('custom_zibbet_lines_gadget')} ${field('custom_gadget_worth')}`,
          );
          await pick(1, 'is', 'moreThan');
          await type(1, '50000.00');
          await pick(1, 'currency', 'CAD');
          await pick(2, 'of', `${LINES}/${field('custom_zibbet_lines_way')}`);
          await pick(2, 'is', 'is');
          await type(2, 'Hired');
          await rows
            .getByRole('button', { name: 'Add rule on an action' })
            .click();
          const review = await said();
          assert.match(
            review,
            /Send on Zibbet is refused while “Note” on the record is empty\..*It is asked only when on at least one line of “Zibbet lines” \(?Gadget: Worth is more than CAD 50000 and Way is Hired\)?\. Where that cannot be told, it is asked\./u,
          );
          assert.match(
            review,
            /Of the last 2 Zibbet that changed last, it would be asked of 1 as they are now\./u,
          );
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
        });

        const send = async (id: string) => {
          await page.goto(
            `${app.baseUrl}/?surface=${NS}:surface.custom_zibbet_detail&record=${id}&${NS}:parameter.custom_zibbet_get_legal_entity_scope=${COMPANY}`,
          );
          await page.locator('main details').evaluateAll((menus) => {
            for (const menu of menus) (menu as HTMLDetailsElement).open = true;
          });
          const press = page.getByRole('button', { name: 'Send', exact: true });
          await press
            .first()
            .waitFor()
            .catch(async () => {
              assert.fail(`no Send: ${(await said()).slice(0, 1500)}`);
            });
          await press.first().click();
          await page.waitForLoadState('load');
          // The review before the yes, where the page has one.
          const yes = page.getByRole('button', { name: /^Confirm/u });
          if (await yes.count()) {
            await yes.first().click();
            await page.waitForLoadState('load');
          }
          return said();
        };
        await t.test(
          'two presses, one of them asked for the note',
          async () => {
            assert.match(await send(hired), /“Note” on Hired one is empty/u);
            const done = await send(sold);
            assert.doesNotMatch(done, /“Note” on Sold one is empty/u);
            const { values } = await world.read('custom_zibbet', sold);
            assert.ok(
              Object.values(values).includes(`${NS}:state.custom_zibbet_sent`),
              done.slice(0, 1500),
            );
          },
        );
      } finally {
        await browser.close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
