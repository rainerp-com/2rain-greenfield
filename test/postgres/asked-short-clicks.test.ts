// postgres-suite: postgres-886 (estimate 150 s)
/**
 * ASKED-SHORT-1, clicked in a real browser: the owner of a dance school turns it
 * on in Customize, says for whom and what it was worth, takes the list that is
 * ready, sees that a room is not free, does not press any further, and reads the
 * ask in that list, on a phone too.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium, expect, type Page } from '@playwright/test';

import {
  ASKED_LIST,
  EVENING,
  GROUP,
  HOLD,
  ROOM,
  SCHOOL_STEPS,
} from '../helpers/asked-short-world.js';
import { historyRelease, NS } from '../helpers/change-history-fixture.js';
import { withHistoryWorld } from '../helpers/change-history-world.js';
import { COMPILE_WAIT } from '../helpers/owner-clicks.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const goLive = async (page: Page) => {
  page.setDefaultTimeout(4 * COMPILE_WAIT);
  const words = await page.locator('main').innerText();
  await page.getByRole('button', { name: 'Approve' }).click();
  await page.getByRole('button', { name: 'Activate now' }).click();
  await expect(page.locator('main')).toContainText('The change is live');
  page.setDefaultTimeout(20_000);
  return words;
};

test(
  'a school turns it on by clicking, and reads what it could not give',
  { timeout: 1_200_000 },
  async () => {
    await withHistoryWorld(
      async (w) => {
        const room = (await w.add(ROOM, { name: 'Big room' })).recordId;
        const group = (await w.add(GROUP, { name: 'Monday group' })).recordId;
        const evening = async (name: string) =>
          (await w.add(EVENING, { name, fee: '80' }, { group })).recordId;
        const ours = await evening('Our own class');
        const theirs = await evening('Wedding dance');
        const browser = await chromium.launch(
          existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' },
        );
        try {
          const { baseUrl } = w.f.app;
          const context = await browser.newContext({
            viewport: { width: 1200, height: 844 },
          });
          await context.addCookies([
            { name: 'northstar-demo-actor', value: 'manager', url: baseUrl },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(20_000);

          // For whom and what it was worth stand there already: there is one each.
          await page.goto(`${baseUrl}/?customize`);
          const form = page
            .locator('form')
            .filter({ hasText: 'Changes on the page' });
          await form.getByLabel('On').selectOption({
            label: 'Evenings: keep what is asked for on it and not to be had',
          });
          await form.getByRole('button', { name: 'Continue' }).click();
          await expect(
            page.locator('[name="forWhom"] option:checked'),
          ).toHaveText('Groups');
          await expect(
            page.locator('[name="worth"] option:checked'),
          ).toHaveText('Fee');
          page.setDefaultTimeout(COMPILE_WAIT);
          await page.getByRole('button', { name: 'Draft change' }).click();
          await page.getByRole('button', { name: 'Approve' }).waitFor();
          const said = await goLive(page);
          assert.match(said, /and there is not enough, the ask is kept/u);
          assert.match(said, /nobody gets a right/u);

          // The list that is ready is taken over as it is.
          await page.goto(`${baseUrl}/?customize`);
          page.setDefaultTimeout(COMPILE_WAIT);
          await page
            .locator('[data-ready-lists]')
            .getByRole('button', { name: /Asked for and not to be had/u })
            .click();
          await page.getByRole('button', { name: 'Approve' }).waitFor();
          await goLive(page);

          const ask = async (id: string, press: boolean) => {
            await page.goto(
              `${baseUrl}/?${new URLSearchParams({
                surface: `${NS}:surface.${EVENING}_detail`,
                record: id,
                [`${NS}:parameter.${EVENING}_get_legal_entity_scope`]:
                  w.f.scope,
              }).toString()}`,
            );
            await page
              .locator(
                `[name="compositionAction"][value="${NS}:action.${HOLD}"]`,
              )
              .first()
              .locator('xpath=ancestor::form')
              .getByRole('button')
              .first()
              .click();
            const input = `${NS}:input.${HOLD}`;
            await page.locator(`[name="${input}_resource"]`).selectOption(room);
            await page
              .locator(`[name="${input}_when:start"]`)
              .fill('2099-05-05T19:00');
            await page
              .locator(`[name="${input}_when:end"]`)
              .fill('2099-05-05T21:00');
            await page
              .getByRole('button', { name: /Review|Continue/u })
              .first()
              .click();
            if (press)
              await page
                .getByRole('button', { name: /^Confirm/u })
                .first()
                .click();
            return page.locator('main').innerText();
          };
          await ask(ours, true);
          assert.match(
            await ask(theirs, false),
            /confirming this one will be refused/u,
          );
          await w.f.app.runtime.askedShort.settled();

          await page.setViewportSize({ width: 390, height: 844 });
          await page.goto(
            `${baseUrl}/?surface=${encodeURIComponent(ASKED_LIST)}`,
          );
          const main = page.locator('main');
          for (const text of ['Big room', 'Monday group', '80.00'])
            await expect(main).toContainText(text);
          assert.ok(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
            'the page is wider than a phone',
          );
        } finally {
          await browser.close();
        }
      },
      historyRelease(
        composeSteps(SCHOOL_STEPS).changes.map(({ patch }) => patch) as never,
      ),
    );
  },
);
