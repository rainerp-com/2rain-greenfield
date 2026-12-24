// postgres-suite: postgres-335 (estimate 200 s)
/**
 * JOB-RIGHT-1 clicked in a real browser: the owner opens Customize, says that
 * what was agreed stays and that a kind of work can end, reads what the
 * approver reads, and puts each live. On the pages an agreed section is not
 * archived and says why; a kind of work ends, its old line keeps the name, and
 * the list people choose from no longer has it.
 *
 * Jobs and sections are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  JOBS,
  KEPT_SETUP,
  KINDS,
  SECTIONS,
} from '../helpers/kept-records-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const N = 'northstar.app:';

test('what was agreed stays, by clicking', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'kept-clicks',
    async ({ connection: c }) => {
      const app = await startComposedApplication({
        compiledApplication: installableRelease(
          composeSteps(KEPT_SETUP).changes.map(({ patch }) => patch),
        ),
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        port: 0,
        tenantSlug: 'kept-clicks',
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
          (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
        /** One form of Customize: opened, ticked, approved and put live. */
        const change = async (
          title: string,
          on: string,
          ticks: readonly string[],
        ) => {
          await page.goto(`${app.baseUrl}/?customize`);
          const form = page.locator('form', {
            has: page.locator('input[name="changeKind"]'),
            hasText: title,
          });
          await form
            .locator('select[name="offer"]')
            .selectOption({ label: on });
          await form.getByRole('button', { name: 'Continue' }).click();
          for (const tick of ticks)
            await page.getByLabel(tick, { exact: true }).check();
          await page.getByRole('button', { name: 'Draft change' }).click();
          const review = await said();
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
          return review;
        };
        await t.test('the owner says what was agreed stays', async () => {
          assert.match(
            await change('What was agreed stays', 'Sections, by their Jobs', [
              'Agreed',
              'Closed',
              'Included',
            ]),
            /While the linked Jobs is Agreed or Closed, a Sections record that is Included stays as it is: .* “Include” and “Leave out” are refused then too\. No other Sections record can be made or linked there\./u,
          );
        });
        await t.test('and that a kind of work can end', async () => {
          assert.match(
            await change(
              'No longer offered, old records keep it',
              'Kinds of work',
              ['Tasks, Sections (kind)'],
            ),
            /A Kinds of work record can be archived while Tasks still name it/u,
          );
        });

        const world = worldOver(app.runtime, String(c.database));
        const make = async (
          type: string,
          values: Record<string, string>,
          links: Record<string, string> = {},
        ) => (await world.create(type, values, links)).recordId;
        const press = async (type: string, id: string, action: string) =>
          world.invoke(`${type}_action_${action}`, {
            recordId: id,
            expectedRevision: (await world.read(type, id)).revision,
          });
        const open = (type: string, id: string) =>
          page.goto(
            `${app.baseUrl}/?surface=${N}surface.${type}_detail&record=${id}&${N}parameter.${type}_get_legal_entity_scope=${COMPANY}`,
          );
        /** Archive and its confirmation, as the page offers them. */
        const archive = async () => {
          // The page keeps it behind its "More" menu.
          await page.locator('main details').evaluateAll((menus) => {
            for (const menu of menus) (menu as HTMLDetailsElement).open = true;
          });
          await page
            .locator('main')
            .getByRole('button', { name: 'Archive', exact: true })
            .first()
            .click();
          const confirm = page.getByRole('button', { name: /^Confirm/u });
          if (await confirm.count()) await confirm.first().click();
          await page.waitForLoadState('load');
          return said();
        };
        const job = await make(JOBS, { name: 'Gate' });
        const north = await make(
          SECTIONS,
          { name: 'North', amount: '10000' },
          { job },
        );
        const bench = await make(KINDS, { name: 'Bench' });
        await make(KINDS, { name: 'Site' });
        const other = await make(SECTIONS, { name: 'Other', amount: '1' });
        await make(
          `${SECTIONS}_lines`,
          { line_number: '1', task: 'Weld' },
          { parent: other, kind: bench },
        );
        await press(SECTIONS, north, 'include');
        await press(JOBS, job, 'agree');

        await t.test(
          'an agreed section is not archived, in words',
          async () => {
            await open(SECTIONS, north);
            assert.match(
              await archive(),
              /This Sections record is Included\. While its Jobs is Agreed or Closed it stays as it was agreed, with its lines\. Nothing was changed\. To change it, first use “Back to quote” on the Jobs\./u,
            );
            const { values } = await world.read(JOBS, job);
            const price = Object.keys(values).find((one) =>
              one.endsWith('_price'),
            )!;
            assert.equal(Number(values[price]).toFixed(2), '10000.00');
          },
        );
        await t.test(
          'a kind of work ends and its old line keeps it',
          async () => {
            await open(KINDS, bench);
            assert.doesNotMatch(await archive(), /unavailable|not possible/iu);
            await open(SECTIONS, other);
            assert.match(await said(), /Weld.*Bench/u);
            await page.goto(
              `${app.baseUrl}/?surface=${N}surface.${KINDS}_list`,
            );
            const offered = await said();
            assert.match(offered, /Site/u);
            assert.doesNotMatch(offered, /Bench/u);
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
