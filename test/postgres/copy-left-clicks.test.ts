// postgres-suite: postgres-885 (estimate 90 s)
/**
 * COPY-LEFT-1 clicked in a real browser: an owner makes the button in Customize
 * with a figure that is worked out at the press, and a person presses it on a
 * record twice: eight of twenty are left, then nothing is. Made-up types.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import {
  CAME,
  CAME_SO_FAR,
  CRATE,
  field,
  id,
  relation,
  TYPES,
  WISH,
  WISHED,
} from '../helpers/copy-left-design.js';
import { COMPANY, withTeaHouse } from '../helpers/record-copy-world.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const LINES = `${relation(`${WISHED}_parent`)} ${relation(`${CAME}_parent`)}`;

test(
  'COPY-LEFT-1 clicks: made in Customize with a figure worked out at the press, pressed twice',
  { timeout: 600_000 },
  () =>
    withTeaHouse(
      'copy-left-clicks',
      async ({ app, world, make }) => {
        const wish = await make(WISH, { name: 'Spring' });
        const line = await make(
          WISHED,
          { line_number: '1', kite: 'Red', wanted: '20' },
          { parent: wish },
        );
        const crate = await make(CRATE, { name: 'First' }, { wish });
        await make(
          CAME,
          { line_number: '1', kite: 'Red', came: '12' },
          { parent: crate, of: line },
        );
        const came = async () =>
          (await world.list(id('query', `${CAME}_list`)))
            .map((row) => Number(row.values[field(`${CAME}_came`)]))
            .sort((a, b) => a - b);
        const browser = await chromium.launch({
          ...(existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : {}),
        });
        try {
          const context = await browser.newContext();
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: app.baseUrl,
            },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(30_000);
          const said = async () =>
            (await page.locator('main').innerText()).replace(/\s+/gu, ' ');

          await page.goto(`${app.baseUrl}/?customize`, { timeout: 120_000 });
          const form = page
            .locator('form', {
              has: page.getByText('A button on Wish creates a Crate', {
                exact: true,
              }),
            })
            .last();
          await form.evaluate((node) => {
            for (let at = node.parentElement; at; at = at.parentElement)
              if (at instanceof HTMLDetailsElement) at.open = true;
          });
          const choose = (name: string, label: string) =>
            form.locator(`select[name="${name}"]`).selectOption({ label });
          await form.locator('input[name="label"]').fill('Next crate');
          await choose(`copy ${field(`${CRATE}_name`)}`, 'from Name');
          await form.locator('select[name="lines"]').selectOption(LINES);
          await choose(`line ${LINES} ${field(`${CAME}_kite`)}`, 'from Kite');
          await choose(`short ${LINES} needed`, 'Wanted');
          await choose(`short ${LINES} have`, 'Came so far');
          await choose(`short ${LINES} into`, 'Came');
          await choose('repeat', 'Every press creates another');
          await form
            .getByRole('button', { name: 'Review button' })
            .click({ timeout: 120_000 });
          await page.waitForLoadState('load');
          assert.match(
            await said(),
            /“Came so far” is worked out at the moment of the press/u,
          );
          for (const step of ['Approve', 'Activate now'] as const) {
            await page
              .getByRole('button', { name: step, exact: true })
              .first()
              .click({ timeout: 120_000 });
            await page.waitForLoadState('load', { timeout: 180_000 });
          }

          const press = async () => {
            await page.goto(
              `${app.baseUrl}/?${new URLSearchParams({
                surface: id('surface', `${WISH}_detail`),
                record: wish,
                [id('parameter', `${WISH}_get_legal_entity_scope`)]: COMPANY,
              }).toString()}`,
            );
            const start = page
              .locator(
                `button[data-action-id$="action.${WISH}_crate_generate"]`,
              )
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
            for (const one of ['prepare', 'confirm'])
              if (await stage(one).isVisible()) {
                await stage(one).click();
                await page.waitForLoadState('load');
              }
            return said();
          };
          const first = await press();
          assert.deepEqual(await came(), [8, 12], first);
          const second = await press();
          // The rest went once: what is counted is asked before the words.
          assert.deepEqual(await came(), [8, 12], second);
          assert.match(second, /nothing is left/iu);
        } finally {
          await browser.close();
        }
      },
      composeSteps(
        [...TYPES, CAME_SO_FAR].map((step, at) => ({
          name: `step ${String(at + 1)}`,
          draft: () => step,
        })) as never,
      ),
    ),
);
