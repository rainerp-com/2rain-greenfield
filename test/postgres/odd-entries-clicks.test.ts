// postgres-suite: postgres-831 (estimate 120 s)
/**
 * EXPLAIN-1 in Chromium: a wine house, whose types no line of the program names,
 * says by clicking alone which casks are worth a look, adds the ready list in
 * one press, reads why a cask stands there, and says that it is right. Before
 * that nothing of it is on any page.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium, type Locator } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  cask,
  CASK,
  CASK_TYPES,
  GROWER_LINK,
  made,
} from '../helpers/odd-entries-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'a wine house says by clicking which casks are worth a look',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'odd-entries-clicks',
      async ({ connection: c }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await startComposedApplication({
          compiledApplication: installableRelease([
            ...CASK_TYPES,
            GROWER_LINK,
          ] as unknown as CustomizationPatch[]),
          databaseUrl,
          port: 0,
          tenantSlug: 'odd-entries-clicks',
        });
        const world = worldOver(app.runtime, String(c.database), databaseUrl);
        const browser = await chromium.launch({
          ...(existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : {}),
        });
        try {
          const day = new Date(Date.now() - 5 * 86_400_000)
            .toISOString()
            .slice(0, 10);
          for (const name of ['First cask', 'Second cask'])
            await made({ world } as never, COMPANY, CASK, {
              [cask('name')]: name,
              [cask('cellar')]: `northstar.app:option.custom_cask_cellar_upper`,
              [cask('filled_on')]: day,
              [cask('litres')]: '64.5',
            });
          const context = await browser.newContext();
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: app.baseUrl,
            },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(20_000);
          const loaded = () =>
            page.waitForLoadState('load', { timeout: 180_000 });
          const said = async () =>
            (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
          const publish = async (press: Locator) => {
            await press.click({ timeout: 180_000 });
            await loaded();
            const review = await said();
            for (const step of ['Approve', 'Activate now'] as const) {
              const button = page
                .getByRole('button', { name: step, exact: true })
                .first();
              await button.waitFor().catch(async () => {
                assert.fail(`no ${step}: ${(await said()).slice(0, 1500)}`);
              });
              await button.click({ timeout: 180_000 });
              await loaded();
            }
            return review;
          };
          const unfold = (of: Locator) =>
            of.evaluate((element) => {
              for (let up: Element | null = element; up; up = up.parentElement)
                if (up instanceof HTMLDetailsElement) up.open = true;
            });

          await t.test('nothing of it is there before', async () => {
            await page.goto(`${app.baseUrl}/`);
            assert.doesNotMatch(
              await page.locator('body').innerText(),
              /Odd entries|Worth a look/u,
            );
          });

          await t.test('the rule, on the form', async () => {
            await page.goto(`${app.baseUrl}/?customize`);
            const form = page.locator('form', {
              has: page.locator('input[value="declareOddRule"]'),
            });
            await unfold(form);
            await form
              .locator('select[name="offer"]')
              .selectOption({ label: 'Cask' });
            await form.getByRole('button', { name: 'Continue' }).click();
            await loaded();
            await page.getByLabel(/^Its name/u).fill('Filled twice');
            const choose = (label: RegExp, option: string) =>
              page.getByLabel(label).selectOption({ label: option });
            await choose(/^A row is worth a look/u, 'the same twice');
            await choose(/^The amount or quantity/u, 'Litres');
            await choose(/^The day of a row/u, 'Filled on');
            await page
              .getByRole('group', { name: /^The same twice: alike/u })
              .getByLabel('Cellar', { exact: true })
              .check();
            await page.getByLabel(/^The same twice: at most/u).fill('0');
            await choose(
              /^Where “It is right”/u,
              'Checked entry, its mark in “Mark”',
            );
            await choose(/^and the reason in/u, 'Checked entry: Reason');
            const review = await publish(
              page.getByRole('button', { name: 'Draft change' }),
            );
            assert.match(
              review,
              /Worth a look, “Filled twice”: a row of “Cask” when others have the same “Cellar” and the same “Litres”, on the same day/u,
            );
            assert.match(review, /changes, posts and refuses nothing/u);
          });

          await t.test('its list, in one press', async () => {
            await page.goto(`${app.baseUrl}/?customize`);
            const add = page.getByRole('button', { name: /“Odd entries”/u });
            await unfold(add.first());
            const review = await publish(add.first());
            assert.match(review, /Worth a look/u);
            assert.match(review, /It is right/u);
          });

          await t.test('read, and said to be right', async () => {
            await page.goto(`${app.baseUrl}/`);
            await page
              .locator('a', { hasText: 'Odd entries' })
              .first()
              .evaluate((link: HTMLAnchorElement) => link.click());
            await loaded();
            const before = await said();
            assert.match(
              before,
              /(?:First|Second) cask/u,
              before.slice(0, 1500),
            );
            assert.match(before, /Cellar: Upper/u);
            assert.match(before, /2 are alike/u);
            await page.locator('main details').evaluateAll((all) => {
              for (const one of all) (one as HTMLDetailsElement).open = true;
            });
            const button = page
              .locator('main')
              .getByRole('button', { name: 'It is right' })
              .or(
                page.locator('main').getByRole('link', { name: 'It is right' }),
              )
              .first();
            await button.click();
            await loaded();
            await page.getByLabel(/^Why it is right/u).fill('Two of a kind');
            await page
              .locator('main')
              .getByRole('button', { name: 'Review' })
              .first()
              .click();
            await loaded();
            assert.match(await said(), /written down with your name/u);
            await page
              .locator('main')
              .getByRole('button', { name: 'It is right' })
              .first()
              .click();
            await loaded();
            assert.match(await said(), /this entry is right/u);
            await page.goto(`${app.baseUrl}/`);
            await page
              .locator('a', { hasText: 'Odd entries' })
              .first()
              .evaluate((link: HTMLAnchorElement) => link.click());
            await loaded();
            assert.doesNotMatch(await said(), /(?:First|Second) cask/u);
            await page
              .locator('main')
              .getByRole('link', { name: /^Said to be right/u })
              .first()
              .click();
            await loaded();
            const right = await said();
            assert.match(right, /(?:First|Second) cask/u);
            assert.match(right, /Two of a kind/u);
          });
        } finally {
          await browser.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
