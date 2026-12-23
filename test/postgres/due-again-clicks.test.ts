// postgres-suite: postgres-237 (estimate 200 s)
/**
 * SERVICE-DUE-1 clicked in a real browser, from Customize to the last page: a
 * person says which numbers are readings of a meter and when a plan line is
 * due again, approves and activates each, reads what is due, creates the job
 * with one press, finishes it with its day and reading, and reads that it is
 * no longer due. Nothing is done through a service in between; the record
 * types and the button that creates a job stand from the start.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  DUE,
  DUE_NS,
  createJob,
  dueRelease,
  dueTypes,
} from '../helpers/due-fixture.js';
import { plusDays } from '../helpers/due-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const field = (type: string, name: string) =>
  `[name$="${DUE_NS}:field.custom_${type}_${name}"]`;

test('SERVICE-DUE-1 clicks', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'due-clicks',
    async ({ connection: c, pool }) => {
      const app = await startComposedApplication({
        compiledApplication: dueRelease([
          { kind: 'changeSet', patches: dueTypes() },
          createJob(),
        ]),
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        port: 0,
        tenantSlug: 'due-clicks',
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

        /** Opens one form from the Customize page, fills it, puts it live. */
        const change = async (
          title: string,
          on: string,
          fill: () => Promise<void>,
        ) => {
          await page.goto(`${app.baseUrl}/?customize`);
          const form = page.locator('form', {
            has: page.locator('legend', {
              hasText: new RegExp(`^${title}$`, 'u'),
            }),
          });
          await form
            .locator('select[name="offer"]')
            .selectOption({ label: on });
          await form.getByRole('button', { name: 'Continue' }).click();
          await fill();
          await page.getByRole('button', { name: 'Draft change' }).click();
          const review = await said();
          for (const step of ['Approve', 'Activate'] as const) {
            const button = page
              .getByRole('button', { name: step, exact: true })
              .first();
            await button.waitFor().catch(async () => {
              assert.fail(`no ${step}: ${(await said()).slice(0, 1500)}`);
            });
            await button.click({ timeout: 120_000 });
            await page.waitForLoadState('load', { timeout: 180_000 });
          }
          return review;
        };
        const choose = (name: string, label: string) =>
          page.locator(`select[name="${name}"]`).selectOption({ label });

        await t.test('the readings, then what is due again', async () => {
          for (const [type, day] of [
            ['Job', 'Done on'],
            ['Reading', 'Read on'],
          ] as const)
            await change('A reading of a meter', type, async () => {
              await page.locator('input[name="meter"]').fill('Hours');
              await choose('link', 'Machine');
              await choose('readingField', 'Hours');
              await choose('dayField', day);
              await choose('reasonField', 'Reason');
              await choose('newMeterField', 'New meter');
            });
          await change('Due again', 'Plan, done by a Job', async () => {
            await page.locator('input[name="label"]').fill('Service');
            await choose('about', 'Machine');
            await choose('everyField', 'Months');
            await choose('unit', 'Months');
            await page.locator('input[name="soonDays"]').fill('14');
            await choose('meter', 'Hours');
            await choose('useField', 'Every hours');
            await page.locator('input[name="useSoon"]').fill('25');
            await page.getByLabel('Done', { exact: true }).check();
            await choose('doneDay', 'Done on');
            await choose('startDay', 'Last done');
            await choose('startReading', 'Last hours');
          });
        });

        const open = async (type: string, query = '') => {
          await page.goto(
            `${app.baseUrl}/?surface=${DUE_NS}:surface.custom_${type}${query}&${DUE_NS}:parameter.custom_${type}_list_legal_entity_scope=${COMPANY}`,
          );
        };
        /** Adds one record on the type's own form. */
        const add = async (
          type: string,
          values: Record<string, string>,
          machine?: string,
        ) => {
          await open(type, '_form');
          for (const [name, value] of Object.entries(values))
            await page.locator(field(type, name)).first().fill(value);
          if (machine) {
            const pick = page.locator(
              `[name$="${DUE_NS}:relation.custom_${type}_machine"]`,
            );
            await pick.first().selectOption({ label: machine });
          }
          await page
            .getByRole('button', { name: /^(Create|Save|Add)/u })
            .first()
            .click();
          await page.waitForLoadState('load');
        };

        await t.test('a machine, a plan line and its readings', async () => {
          await add('machine', { name: 'Press 7' });
          await add(
            'reading',
            {
              name: 'First',
              read_on: plusDays(today, -30),
              hours: '100',
            },
            'Press 7',
          );
          await add(
            'reading',
            {
              name: 'Now',
              read_on: plusDays(today, -1),
              hours: '360',
            },
            'Press 7',
          );
          await add(
            'plan',
            {
              name: 'Oil',
              every_hours: '250',
              months: '6',
              last_done: plusDays(today, -30),
              last_hours: '100',
            },
            'Press 7',
          );
          // A lower one is refused on the page, in words.
          await add(
            'reading',
            {
              name: 'Slip',
              read_on: today,
              hours: '306',
            },
            'Press 7',
          );
          assert.match(await said(), /360 on .*Say why in Reason/u);
        });

        await t.test('from the Due page to a finished job', async () => {
          await page.goto(app.baseUrl);
          await page.locator('.shell-account > summary').click();
          await page.getByRole('link', { name: 'Due', exact: true }).click();
          // 360 - 100 = 260 of 250.
          assert.match(
            await said(),
            /Service Oil · Press 7 Overdue .*at 350 Hours, 10 over/u,
          );
          await page.getByRole('link', { name: 'Oil' }).click();
          await page
            .getByRole('button', { name: 'Create job' })
            .first()
            .click();
          await page.waitForLoadState('load');
          const confirm = page.locator(
            'button[name="taskStage"][value="confirm"]',
          );
          if (await confirm.count()) await confirm.first().click();
          await page.goto(`${app.baseUrl}/?due&company=${COMPANY}`);
          const row = page.locator('tr[data-due]');
          await row.locator('td').last().getByRole('link').click();
          // The job knows its plan and machine; the person adds day and hours.
          await page.getByRole('link', { name: /^Edit/u }).first().click();
          await page.locator(field('job', 'done_on')).first().fill(today);
          await page.locator(field('job', 'hours')).first().fill('365');
          await page.getByRole('button', { name: /^Save/u }).first().click();
          await page.waitForLoadState('load');
          for (const move of ['Start', 'Finish']) {
            await page
              .getByRole('button', { name: move, exact: true })
              .first()
              .click();
            await page.waitForLoadState('load');
            const sure = page.getByRole('button', { name: /^Confirm/u });
            if (await sure.count()) {
              await sure.first().click();
              await page.waitForLoadState('load');
            }
          }
          await page.goto(`${app.baseUrl}/?due&company=${COMPANY}&show=all`);
          assert.match(
            await said(),
            new RegExp(`Not due yet .*at 615 Hours, 250 left.*${today}`, 'u'),
          );
        });
        assert.equal(DUE.service, 'Service');
        await pool.query('SELECT 1');
      } finally {
        await browser.close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
