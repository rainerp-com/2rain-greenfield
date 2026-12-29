// postgres-suite: postgres-551 (estimate 230 s)
/**
 * NUMBER-OWN-1 clicked in a real browser: the owner opens Customize, says that
 * Jobs number themselves, is told that a first number is taken, reads what the
 * approver reads, and puts it live. The old jobs keep their names until
 * somebody presses "Give numbers"; then the list and a visit call them by
 * their number.
 *
 * Jobs and visits are a test case only (rule 17).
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
  NUMBER_SETUP,
  VISITS,
} from '../helpers/own-numbering-fixture.js';
import { manyRows, tableOf } from '../helpers/many-rows.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const N = 'northstar.app:';

test('jobs number themselves, by clicking', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'own-numbering-clicks',
    async ({ connection: c, pool }) => {
      const app = await startComposedApplication({
        compiledApplication: installableRelease(
          composeSteps(NUMBER_SETUP).changes.map(({ patch }) => patch),
        ),
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        port: 0,
        tenantSlug: 'own-numbering-clicks',
      });
      const world = worldOver(app.runtime, String(c.database));
      const gate = (await world.create(JOBS, { title: 'Gate' })).recordId;
      await world.create(JOBS, { title: 'Fence', old_number: 'J-0007' });
      const visit = (
        await world.create(VISITS, { name: 'Monday' }, { job: gate })
      ).recordId;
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
        const open = (type: string, id: string) =>
          page.goto(
            `${app.baseUrl}/?surface=${N}surface.${type}_detail&record=${id}&${N}parameter.${type}_get_legal_entity_scope=${COMPANY}`,
          );
        /** The form of "Number by itself" on Jobs, opened and filled. */
        const draft = async (
          typed: Record<string, string>,
          chosen: Record<string, string>,
        ) => {
          await page.goto(`${app.baseUrl}/?customize`);
          const form = page.locator('form', {
            has: page.locator('input[name="changeKind"]'),
            hasText: 'Number by itself',
          });
          await form
            .locator('select[name="offer"]')
            .selectOption({ label: 'Jobs' });
          await form.getByRole('button', { name: 'Continue' }).click();
          for (const [name, value] of Object.entries(typed))
            await page.locator(`main input[name="${name}"]`).fill(value);
          for (const [name, label] of Object.entries(chosen))
            await page
              .locator(`main select[name="${name}"]`)
              .selectOption({ label });
          await page.getByRole('button', { name: 'Draft change' }).click();
          await page.waitForLoadState('load');
          return said();
        };

        await t.test(
          'a first number that is taken is refused in words',
          async () => {
            assert.match(
              await draft(
                { prefix: 'J', start: '0001' },
                { numberField: 'Old number' },
              ),
              /J-0007 is already in “Old number” \(archived records count too\).*Start at 0008 or higher/u,
            );
          },
        );

        await t.test(
          'the owner numbers Jobs and reads what happens',
          async () => {
            const review = await draft(
              { prefix: 'J', start: '0101', label: 'Job number' },
              {
                earlier: 'Get one by a press on their list, oldest first',
                name: 'Yes, on pages, in lists and in links',
              },
            );
            assert.match(
              review,
              /Jobs is numbered by itself in “Job number”: the next record gets J-0101, then J-0102\./u,
            );
            assert.match(review, /presses “Give numbers” on their list/u);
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

        await t.test('the old jobs get theirs by the press', async () => {
          await open(VISITS, visit);
          assert.match(await said(), /Gate/u);
          await page.goto(`${app.baseUrl}/?surface=${N}surface.${JOBS}_list`);
          await page.getByRole('button', { name: 'Give numbers (2)' }).click();
          await page.waitForLoadState('load');
          assert.match(
            await said(),
            /2 records of “Jobs”.*none J-0101 to J-0102/u,
          );
          await page.getByRole('button', { name: 'Give numbers' }).click();
          await page.waitForLoadState('load');
          assert.match(
            await said(),
            /2 records got their number: J-0101 to J-0102\. Every record has its number\./u,
          );
          await page.getByRole('link', { name: 'Back', exact: true }).click();
          await page.waitForLoadState('load');
          const row = page.locator('main tr', { hasText: 'Gate' });
          assert.equal(
            await row.getByRole('link', { name: 'J-0101' }).count(),
            1,
          );
          await open(VISITS, visit);
          const words = await said();
          assert.match(words, /J-0101/u);
          assert.doesNotMatch(words, /Gate/u);
        });

        await t.test(
          'after one press the page goes on by itself, until every record has its number',
          async () => {
            // Two hundred more from before: several parts of a few seconds.
            const jobs = await tableOf(pool, gate);
            const number = jobs.columns.find(
              (name) => jobs.row[name] === 'J-0101',
            )!;
            const title = jobs.columns.find(
              (name) => jobs.row[name] === 'Gate',
            )!;
            await manyRows(pool, jobs, 200, {
              [number]: 'NULL',
              [title]: `'Earlier ' || n`,
            });
            let sent = 0;
            page.on('request', (request) => {
              if (request.method() === 'POST') sent += 1;
            });
            await page.goto(`${app.baseUrl}/?surface=${N}surface.${JOBS}_list`);
            await page
              .getByRole('button', { name: 'Give numbers (200)' })
              .click();
            await page.waitForLoadState('load');
            assert.match(
              await said(),
              /none J-0103 to J-0302.*After your press the page goes on by itself/u,
            );
            await page.getByRole('button', { name: 'Give numbers' }).click();
            await page
              .getByText('Every record has its number.')
              .waitFor({ timeout: 120_000 });
            assert.match(
              await said(),
              /to J-0302\. Every record has its number/u,
            );
            const { rows } = await pool.query<{ given: number }>(
              `SELECT count(DISTINCT "${number}")::int AS given
                 FROM north_star_module."${jobs.name}"
                WHERE "${number}" LIKE 'J-%' AND archived_at IS NULL`,
            );
            assert.equal(rows[0]!.given, 202);
            t.diagnostic(`one press, ${String(sent)} parts`);
          },
        );

        await t.test('the page of a job is called by its number', async () => {
          await open(JOBS, gate);
          assert.match(
            await page.locator('main h1').first().innerText(),
            /J-0101/u,
          );
          // Found by either name.
          for (const words of ['J-0101', 'Gate']) {
            await page.goto(
              `${app.baseUrl}/?surface=${N}surface.${JOBS}_list&q=${words}`,
            );
            const found = await said();
            assert.match(found, /J-0101.*Gate/u, words);
            assert.doesNotMatch(found, /Fence/u, 'the search finds all');
          }
        });
      } finally {
        await browser.close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
