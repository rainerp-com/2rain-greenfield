// postgres-suite: postgres-473 (estimate 170 s)
/**
 * CREDIT-LIMIT-2 clicked in a real browser: the owner opens Customize, says
 * where a project stops, reads what the approver reads and puts it live. On the
 * project's page a person reads the figures before the yes, is stopped over the
 * limit, and lets that one through with a reason. Projects are a test case only
 * (rule 17).
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY } from '../agent/agent-world.js';
import { NS } from '../helpers/billed-shares-fixture.js';
import { sharesWorld } from '../helpers/billed-shares-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { creditProjects, LINE } from '../helpers/credit-limit-projects.js';
import { DOCGEN_BILL } from '../helpers/docgen-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const f = DOCGEN_BILL.field;

test('the credit limit, by clicking', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'credit-clicks',
    async ({ connection: c, pool }) => {
      const app = await startComposedApplication({
        compiledApplication: installableRelease(creditProjects as never),
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        port: 0,
        tenantSlug: 'credit-clicks',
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
        const w = await sharesWorld(app.runtime, pool, String(c.database));
        const customer = await w.made('custom_client_create', {
          relations: {},
          values: { [f('client_name')]: 'Harbour', [LINE]: '5000' },
        });

        await t.test('the owner says where a project stops', async () => {
          await page.goto(`${app.baseUrl}/?customize`);
          const form = page
            .locator('form[data-customize-form="creditLimit"]')
            .first();
          await form
            .locator('select[name="operationId"]')
            .selectOption({ label: 'Agree (to Agreed)' });
          await form
            .locator('select[name="limit"]')
            .selectOption({ label: 'Credit line' });
          await form
            .locator('select[name="amount"]')
            .selectOption({ label: 'Agreed, added up over its Phases' });
          await form.getByLabel('Agreed', { exact: true }).check();
          await form
            .locator('select[name="letThrough"]')
            .selectOption({ label: 'Agree over the limit (to Agreed)' });
          await form
            .locator('select[name="reason"]')
            .selectOption({ label: 'Why' });
          await form
            .getByRole('button', { name: 'Add rule on an action' })
            .click();
          const review = await said();
          assert.match(
            review,
            /Agree on Project is refused when it would take the customer over the “Credit line” of the customer\..*0\.00 is nothing on credit\./u,
          );
          assert.match(review, /Who may do it is a right of its own/u);
          assert.match(review, /Customers with 0 as their credit limit: 0 /u);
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

        const open = (id: string) =>
          page.goto(
            `${app.baseUrl}/?surface=${NS}surface.custom_project_detail&record=${id}&${NS}parameter.custom_project_get_legal_entity_scope=${COMPANY}`,
          );
        const press = async (name: string) => {
          await page.locator('main details').evaluateAll((menus) => {
            for (const menu of menus) (menu as HTMLDetailsElement).open = true;
          });
          await page.getByRole('button', { name, exact: true }).first().click();
          await page.waitForLoadState('load');
          return said();
        };
        const confirm = async () => {
          await page
            .getByRole('button', { name: /^Confirm/u })
            .first()
            .click();
          await page.waitForLoadState('load');
          return said();
        };
        const stage = async (id: string) =>
          String(
            (await w.world.read('custom_project', id)).values[
              `${NS}derived_state_field.machine.custom_project`
            ],
          ).split('custom_project_')[1];

        const first = await w.project('Pier 1', [['Frame', '4200']], customer);
        const second = await w.project(
          'Pier 2',
          [['Frame', '800.01']],
          customer,
        );
        await t.test('within the limit the figures stand there', async () => {
          await open(first.id);
          assert.match(
            await press('Agree'),
            /Pier 1 is within the credit limit of Harbour\. .*Pier 1 CAD 4,200\.00: together CAD 4,200\.00\. The limit is CAD 5,000\.00\./u,
          );
          await confirm();
          assert.equal(await stage(first.id), 'agreed');
        });
        await t.test('over the limit it says so before the yes', async () => {
          await open(second.id);
          const over =
            /Pier 2 goes over the credit limit of Harbour\. Open invoices less payments and credits CAD 0\.00, agreed and not billed CAD 4,200\.00, Pier 2 CAD 800\.01: together CAD 5,000\.01\. The limit is CAD 5,000\.00, so CAD 0\.01 is over\./u;
          assert.match(await press('Agree'), over);
          assert.match(await confirm(), over);
          assert.equal(await stage(second.id), 'open');
        });
        await t.test('one is let through, with a reason', async () => {
          await open(second.id);
          assert.match(
            await press('Agree over the limit'),
            /so CAD 0\.01 is over\./u,
          );
          assert.match(await confirm(), /“Why” on Pier 2 is empty\./u);
          assert.equal(await stage(second.id), 'open');
          // The reason is typed on the project itself.
          await open(second.id);
          await page
            .getByRole('link', { name: 'Edit', exact: true })
            .first()
            .click();
          await page
            .getByLabel('Why', { exact: false })
            .first()
            .fill('One cent, agreed by phone');
          await page.getByRole('button', { name: /^Save/u }).first().click();
          await page.waitForLoadState('load');
          assert.match(await said(), /One cent, agreed by phone/u);
          await open(second.id);
          assert.match(
            await press('Agree over the limit'),
            /so CAD 0\.01 is over\./u,
          );
          await confirm();
          assert.equal(await stage(second.id), 'agreed');
        });
      } finally {
        await browser.close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
