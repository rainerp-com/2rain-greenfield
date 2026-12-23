// postgres-suite: postgres-303 (estimate 200 s)
/**
 * MANY-MAKERS-1 clicked in a real browser: an owner adds a second billing
 * button, a second button that makes a request, and one that makes a job for
 * each phase, all on the Customize page; presses each on the record's page;
 * then takes the changes back and makes them again. Every line is billed once
 * and every request and job is made once, on whichever release.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  bill,
  linkedTypes,
  manyMakersDesign,
  PRESS,
  raiseRequest,
} from '../helpers/many-makers-fixture.js';
import { arranged, designed } from '../helpers/many-makers-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app:';

test('MANY-MAKERS-1 clicks', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'many-makers-clicks',
    async ({ connection: c, pool }) => {
      const authored = designed([
        ...manyMakersDesign().slice(0, 3),
        bill('Bill hours', 'hours', 'work'),
        raiseRequest('Request help', 'hours', 'work'),
        { kind: 'changeSet', patches: linkedTypes() },
      ]);
      const options = {
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        tenantSlug: 'many-makers-clicks',
      };
      const app = await startComposedApplication({
        ...options,
        compiledApplication: rentalApplication(
          authored as never,
          customPermissionBindings(authored),
        ),
        port: 0,
      });
      const opened = await openCustomizeService(options);
      const browser = await chromium.launch({
        ...(existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
      });
      try {
        const w = await arranged(app.runtime, pool, String(c.database));
        const context = await browser.newContext();
        await context.addCookies([
          { name: 'northstar-demo-actor', value: 'manager', url: app.baseUrl },
        ]);
        const page = await context.newPage();
        page.setDefaultTimeout(20_000);
        const said = async () =>
          (await page.locator('main').innerText()).replace(/\s+/gu, ' ');

        /** Fills one form of the Customize page and puts it live. */
        const change = async (
          title: string,
          button: string,
          fill: (form: ReturnType<typeof page.locator>) => Promise<void>,
        ) => {
          await page.goto(`${app.baseUrl}/?customize`);
          const form = page
            .locator('form', {
              has: page.getByText(title, { exact: true }),
            })
            .last();
          await form.evaluate((node) => {
            for (let at = node.parentElement; at; at = at.parentElement)
              if (at instanceof HTMLDetailsElement) at.open = true;
          });
          await fill(form);
          await form.getByRole('button', { name: button }).click();
          await page.waitForLoadState('load');
          const review = await said();
          for (const step of ['Approve', 'Activate now'] as const) {
            const next = page
              .getByRole('button', { name: step, exact: true })
              .first();
            await next.waitFor().catch(async () => {
              assert.fail(`no ${step}: ${(await said()).slice(0, 1500)}`);
            });
            await next.click({ timeout: 120_000 });
            await page.waitForLoadState('load', { timeout: 180_000 });
          }
          return review;
        };
        /** Presses a button on a record's own page; what its review said. */
        const press = async (local: string, id: string, action: string) => {
          await page.goto(
            `${app.baseUrl}/?surface=${encodeURIComponent(`${NS}surface.custom_${local}_detail`)}&record=${id}&${encodeURIComponent(`${NS}parameter.custom_${local}_get_legal_entity_scope`)}=${COMPANY}`,
          );
          const start = page
            .locator(`button[data-action-id$="action.${action}"]`)
            .first();
          await start.waitFor({ state: 'attached' });
          if (!(await start.isVisible()))
            await page
              .locator('details.composition-record-actions > summary')
              .click();
          await start.click();
          await page.waitForLoadState('load');
          const stage = (value: string) =>
            page.locator(`button[name="taskStage"][value="${value}"]`).last();
          await stage('prepare').click();
          await stage('confirm').waitFor();
          const review = await said();
          await stage('confirm').click();
          await stage('confirm').waitFor({ state: 'detached' });
          return { review, result: await said() };
        };

        const billCosts = () =>
          change('Bill lines on an invoice', 'Preview change', async (form) => {
            const choice = form.locator('select[name="billMapping"]');
            const labels = await choice.locator('option').allInnerTexts();
            assert.ok(!labels.some((one) => /Hours \/ Amount/u.test(one)));
            const costs = labels.filter((one) =>
              one.startsWith('Work order → Invoice · Costs / Amount'),
            );
            assert.equal(costs.length, 1, labels.join('\n'));
            await choice.selectOption({ label: costs[0]! });
            await form.locator('input[name="label"]').fill('Bill costs');
          });
        const requestGoods = () =>
          change(
            'A button on Work order creates a Supply request',
            'Review button',
            async (form) => {
              assert.match(
                await form.innerText(),
                /“Request help” is there already\. This second button copies lines of its own/u,
              );
              await form.locator('input[name="label"]').fill('Request goods');
              await form
                .locator('select[name="lines"]')
                .selectOption({ label: 'each Costs line as a Lines line' });
              const lines = `${NS}relation.custom_work_order_costs_parent ${NS}relation.custom_supply_request_lines_parent`;
              await form
                .locator(
                  `select[name="line ${lines} ${NS}field.custom_supply_request_lines_what"]`,
                )
                .selectOption({ label: 'from What' });
            },
          );

        await t.test('a second billing button', async () => {
          await billCosts();
          const order = await w.order('A', [['3', '90']], ['40', '15.5']);
          await press('work_order', order.id, PRESS.hours);
          await press('work_order', order.id, PRESS.costs);
          assert.deepEqual(await w.shown('A'), [
            [
              'draft',
              ['A cost 1', '40.00'],
              ['A cost 2', '15.50'],
              ['A work 1', '270.00'],
            ],
          ]);
        });

        const kept = await w.order('B', [['3', '90']], ['40', '15.5']);
        const lines = async () =>
          (await w.requests(kept.id)).map((one) => one.lines);
        await t.test('a second button that makes a request', async () => {
          await requestGoods();
          await press('work_order', kept.id, PRESS.requestCosts);
          assert.deepEqual(await lines(), [['B cost 1', 'B cost 2']]);
        });

        await t.test('a job for each phase, by name first', async () => {
          const review = await change(
            'A button on Project creates a Job for each Phase',
            'Review button',
            async (form) => {
              await form.locator('input[name="label"]').fill('Make jobs');
              await form
                .locator(`select[name="copy ${NS}field.custom_job_name"]`)
                .selectOption({ label: 'from Name of the Phase' });
              await form.getByLabel('Approved', { exact: true }).check();
            },
          );
          assert.match(
            review,
            /for each “?Phase”? that names it through “?Project”?, is “?Approved”? and has none yet/u,
          );
          const { id, phases } = await w.project('Hall', ['Roof', 'Floor']);
          const shown = await press(
            'project',
            id,
            'custom_project_job_generate',
          );
          assert.match(
            shown.review,
            /Confirm makes 2 records, one for each linked record below.*Made for Floor Roof/u,
          );
          assert.match(shown.result, /Made 2, one for each linked record\./u);
          assert.deepEqual(
            (await w.jobs(phases)).map(({ name }) => name),
            ['Floor', 'Roof'],
          );
        });

        await t.test(
          'taken back and made again, nothing is made twice',
          async () => {
            for (const one of ['jobs', 'request'])
              assert.equal(
                (await opened.service.rollback()).status,
                'rolledBack',
                one,
              );
            // The first button alone is live: it answers for its own lines.
            await w.pressed('requestHours', kept.id);
            assert.equal((await lines()).length, 2);
            assert.match(
              await w.refusal(w.pressed('requestHours', kept.id)),
              /this record already raised one/u,
            );
            await requestGoods();
            for (const button of ['requestHours', 'requestCosts'] as const)
              assert.match(
                await w.refusal(w.pressed(button, kept.id)),
                /this record already raised one/u,
              );
            assert.equal((await lines()).length, 2);
            for (const button of ['hours', 'costs'] as const)
              await w.pressed(button, kept.id);
            // Back to one billing button: the draft keeps what it holds.
            for (const one of ['request', 'costs'])
              assert.equal(
                (await opened.service.rollback()).status,
                'rolledBack',
                one,
              );
            assert.match(
              await w.refusal(w.pressed('hours', kept.id)),
              /Nothing new to bill/u,
            );
            await billCosts();
            for (const button of ['hours', 'costs'] as const)
              assert.match(
                await w.refusal(w.pressed(button, kept.id)),
                /Nothing new to bill/u,
              );
            assert.deepEqual(await w.shown('B'), [
              [
                'draft',
                ['B cost 1', '40.00'],
                ['B cost 2', '15.50'],
                ['B work 1', '270.00'],
              ],
            ]);
          },
        );
      } finally {
        await browser.close();
        await opened.close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
