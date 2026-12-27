// postgres-suite: postgres-629 (estimate 300 s)
/**
 * SMART-LIST-1, clicked in a real browser: a boatyard makes a list of its own
 * over what an engine works out, names it, chooses its columns, says by a
 * condition what stands on it, and changes all of that again; then a view of its
 * own records that goes by a figure of the same engine. Nobody wrote a page for
 * boats, and nothing is done through a service in between.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY } from '../agent/agent-world.js';
import { DUE_NS as NS, dueRelease } from '../helpers/due-fixture.js';
import { plusDays } from '../helpers/due-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const HULL = 'custom_hull';
const yard = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Hull',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Afloat by', type: 'date' },
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: `${NS}:entity.${HULL}`,
      initial: 'On the slip',
      states: [{ label: 'On the slip' }, { label: 'Afloat' }],
      transitions: [{ label: 'Launch', from: 'On the slip', to: 'Afloat' }],
    },
  ],
};
const byItsDay = {
  kind: 'declareStepDeadline',
  entity: `${NS}:entity.${HULL}`,
  state: `${NS}:state.${HULL}_on_the_slip`,
  dayField: `${NS}:field.${HULL}_afloat_by`,
};

test('SMART-LIST-1 clicks', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'source-list-clicks',
    async ({ connection: c }) => {
      const app = await startComposedApplication({
        compiledApplication: dueRelease([yard, byItsDay]),
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        port: 0,
        tenantSlug: 'source-list-clicks',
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
        const today = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'America/Edmonton',
        }).format(new Date());
        const said = async () =>
          (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
        const form = () => page.locator('[data-customize-form="savedView"]');
        /** Opens the form of one list from Customize, as a person finds it. */
        const setUp = async (list: string) => {
          await page.goto(`${app.baseUrl}/?customize`);
          const picker = page.locator('[data-customize-form="saveListView"]');
          await picker.evaluate((element) => {
            for (let at: Element | null = element; at; at = at.parentElement)
              if (at instanceof HTMLDetailsElement) at.open = true;
          });
          await picker.locator('select').selectOption({ label: list });
          await picker.getByRole('button', { name: 'Set up view' }).click();
          await form().waitFor();
        };
        const columns = async (...wanted: readonly string[]) => {
          for (const box of await form()
            .locator('input[name^="view_hide_"]:not([disabled])')
            .all()) {
            const name = (await box.getAttribute('aria-label'))!.slice(5);
            await box.setChecked(!wanted.includes(name));
          }
          for (const [at, name] of wanted.entries())
            await form()
              .getByLabel(`Position of ${name}`, { exact: true })
              .fill(String(at + 1));
        };
        const condition = async (
          n: number,
          what: string,
          how: string,
          than: string,
        ) => {
          const part = (label: string) =>
            form().getByLabel(`Condition ${String(n)}: ${label}`, {
              exact: true,
            });
          await part('what').selectOption({ label: what });
          await part('how').selectOption({ label: how });
          await part('number, day or choice').fill(than);
        };
        /** Drafts what the form says, reads it as the approver does, approves. */
        const ship = async () => {
          await form().getByRole('button', { name: 'Draft view' }).click();
          await page.waitForLoadState('load', { timeout: 180_000 });
          const review = await said();
          for (const step of ['Approve', 'Activate now']) {
            const button = page
              .getByRole('button', { name: step, exact: true })
              .first();
            await button.waitFor().catch(async () => {
              assert.fail(`no ${step}: ${(await said()).slice(0, 1500)}`);
            });
            await button.click({ timeout: 180_000 });
            await page.waitForLoadState('load', { timeout: 180_000 });
          }
          return review;
        };
        const fromMenu = async (name: string) => {
          await page.goto(app.baseUrl);
          await page
            .getByRole('navigation', { name: 'Release navigation' })
            .getByRole('link', { name, exact: true })
            .first()
            .click();
          await page.waitForLoadState('load');
        };
        const rows = async () =>
          (await page.locator('tr[data-record-id]').allInnerTexts()).map(
            (row) => row.replace(/\s+/gu, ' ').trim(),
          );
        const heads = async () =>
          (await page.locator('main table thead th').allInnerTexts())
            .map((head) => head.trim())
            .filter(Boolean);

        await t.test('three hulls, each promised for a day', async () => {
          for (const [name, days] of [
            ['Blue Gull', -31],
            ['Old Tern', -1],
            ['Red Plover', 0],
          ] as const) {
            await page.goto(
              `${app.baseUrl}/?surface=${NS}:surface.${HULL}_form&${NS}:parameter.${HULL}_get_legal_entity_scope=${COMPANY}`,
            );
            await page
              .locator(`[name="value:${NS}:field.${HULL}_name"]`)
              .fill(name);
            await page
              .locator(`[name="value:${NS}:field.${HULL}_afloat_by"]`)
              .fill(plusDays(today, days));
            await page.locator('button[data-record-form-save]').click();
            await page.waitForLoadState('load');
          }
        });

        await t.test('a list of their own, by a condition', async () => {
          await setUp('New list: Due by a day');
          assert.match(
            await said(),
            /One row is: One record in a stage that must be done by a day\./u,
          );
          await form().getByLabel('Name of the list').fill('Hulls overdue');
          await form().getByLabel('View name').fill('A week or more');
          await columns('Record', 'Days late', 'Due');
          await form()
            .getByLabel('Sort by', { exact: true })
            .selectOption({ label: 'Days late' });
          await condition(1, 'Days late', 'more than', '6');
          const review = await ship();
          assert.match(review, /A new list, "Hulls overdue", in the menu/u);
          assert.match(review, /Days late is more than 6/u);
          await fromMenu('Hulls overdue');
          assert.deepEqual(await heads(), ['Record', 'Days late', 'Due']);
          const [only, ...others] = await rows();
          assert.match(only!, /^Blue Gull 31 /u);
          assert.deepEqual(others, []);
          await page.getByRole('link', { name: /Blue Gull/u }).click();
          await page.waitForLoadState('load');
          assert.match(await said(), /Blue Gull.*On the slip/u);
        });

        await t.test(
          'the company calls it something else and moves the line',
          async () => {
            await setUp('Hulls overdue');
            await page
              .getByRole('link', { name: 'Change the view A week or more' })
              .click();
            await form().waitFor();
            await form().getByLabel('Name of the list').fill('Behind');
            await form().getByLabel('View name').fill('Any day');
            await columns('Record', 'Due', 'Days late');
            await condition(1, 'Days late', 'more than', '0');
            await ship();
            await fromMenu('Behind');
            assert.deepEqual(await heads(), ['Record', 'Due', 'Days late']);
            assert.match(await said(), /Any day/u);
            assert.doesNotMatch(await said(), /overdue|A week or more/iu);
            assert.deepEqual(
              (await rows()).map((row) => row.split(' ')[0]).sort(),
              ['Blue', 'Old'],
            );
          },
        );

        await t.test('the same figure beside their own records', async () => {
          await setUp('Hull');
          await form().getByLabel('View name').fill('Not afloat in time');
          await columns('Name', 'Days late');
          await form()
            .getByLabel('Sort by', { exact: true })
            .selectOption({ label: 'Days late' });
          await form()
            .getByLabel('Order', { exact: true })
            .first()
            .selectOption({ label: 'Descending' });
          await condition(1, 'Days late', 'more than', '0');
          await ship();
          await page.goto(`${app.baseUrl}/?surface=${NS}:surface.${HULL}_list`);
          await page
            .getByRole('link', { name: /^Not afloat in time/u })
            .first()
            .click();
          await page.waitForLoadState('load');
          assert.deepEqual(
            (await rows()).map((row) =>
              row.replace(/ (?:Open|Launch).*$/u, ''),
            ),
            ['Blue Gull 31', 'Old Tern 1'],
          );
        });

        await t.test(
          'launched, a hull leaves both lists by itself',
          async () => {
            await page
              .getByRole('link', { name: /Blue Gull/u })
              .first()
              .click();
            await page.waitForLoadState('load');
            await page.getByRole('link', { name: 'Launch' }).first().click();
            await page.waitForLoadState('load');
            const confirm = page.getByRole('button', {
              name: /^(?:Confirm|Launch)/u,
            });
            await confirm.first().click();
            await page.waitForLoadState('load');
            await fromMenu('Behind');
            assert.deepEqual(
              (await rows()).map((row) => row.split(' ')[0]),
              ['Old'],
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
