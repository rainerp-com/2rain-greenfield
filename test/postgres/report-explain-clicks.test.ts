// postgres-suite: postgres-900 (estimate 120 s)
/**
 * EXPLAIN-1, clicked in a real browser: on record types made up for it an owner
 * makes a report of two months, ticks "Say what changed" and gives a limit; a
 * limit without its unit is refused in words. Then they read what a line is made
 * of, follow a cause to its page, and on a phone the page is no wider than it.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium, expect, type Page } from '@playwright/test';

import { historyRelease } from '../helpers/change-history-fixture.js';
import { withHistoryWorld } from '../helpers/change-history-world.js';
import { COMPILE_WAIT } from '../helpers/owner-clicks.js';
import { list, TYPES } from '../helpers/what-changed-design.js';

const LIST = list('pressing');
const publish = async (page: Page) => {
  page.setDefaultTimeout(4 * COMPILE_WAIT);
  await page.getByRole('button', { name: 'Draft report', exact: true }).click();
  const words = await page.locator('main').innerText();
  await page.getByRole('button', { name: 'Approve' }).click();
  await page.getByRole('button', { name: 'Activate now' }).click();
  await expect(page.locator('main')).toContainText('The change is live');
  page.setDefaultTimeout(20_000);
  return words;
};

test(
  'an owner asks what changed by clicking',
  { timeout: 1_200_000 },
  async () => {
    await withHistoryWorld(
      async (w) => {
        const add = async (type: string, values: object, links: object = {}) =>
          (await w.add(`custom_${type}`, values, links)).recordId;
        const orchards = new Map<string, string>();
        for (const name of ['Weir', 'Moss', 'Tarn', 'Fell'])
          orchards.set(name, await add('orchard', { name }));
        for (const [i, [day, litres, by]] of (
          [
            ['2027-05-04', '1100', 'Weir'],
            ['2027-06-04', '1750.5', 'Weir'],
            ['2027-06-07', '210.25', 'Moss'],
            ['2027-05-09', '60', 'Tarn'],
            ['2027-05-10', '40.01', 'Fell'],
          ] as const
        ).entries())
          await add(
            'pressing',
            { name: `P-${String(i)}`, cellar: 'North', day, litres },
            { orchard: orchards.get(by)! },
          );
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
          const field = (name: string) => page.locator(`[name="${name}"]`);
          const pick = (name: string, label: string) =>
            field(name).selectOption({ label });

          await page.goto(
            `${baseUrl}/?${new URLSearchParams({ customize: '', report: LIST }).toString()}`,
          );
          await page
            .locator('[data-report-sources]')
            .getByRole('link', { name: 'Pressing', exact: true })
            .first()
            .click();
          await page.getByLabel('Report name').fill('Pressed by cellar');
          await pick('by0.column', 'Cellar');
          await pick('figure0.column', 'Litres');
          await pick('day', 'Day');
          await pick('compare', 'The period before');
          await page.locator('[data-explain] > summary').click();
          await field('explain').check();
          // What it is taken apart by stands there already.
          await expect(field('cause0.column')).toHaveValue(
            /pressing_orchard$/u,
          );
          await field('limit0.more').fill('a lot');
          await page.getByRole('button', { name: 'Draft report' }).click();
          await expect(page.locator('main')).toContainText(
            'Give the limit for “Litres” as a number',
          );
          await page.goBack();
          // What was typed is still there; the browser folds the part again.
          if (!(await field('limit0.more').isVisible()))
            await page.locator('[data-explain] > summary').click();
          await field('limit0.more').fill('100');
          await field('limit0.percent').fill('10');
          await field('causesMost').fill('2');
          const words = await publish(page);
          assert.match(
            words,
            /Says what changed where “Litres” changed by more than 100 l and more than 10 percent\./u,
          );
          assert.match(words, /The 2 largest causes stand by name/u);

          await page.goto(`${baseUrl}/?surface=${encodeURIComponent(LIST)}`);
          await page
            .getByRole('link', { name: 'Pressed by cellar', exact: true })
            .click();
          await field('from').fill('2027-06-01');
          await field('through').fill('2027-06-30');
          await page.getByRole('button', { name: 'Show' }).click();
          const said = page.locator('[data-what-changed]');
          await expect(said).toContainText(
            'North, Litres: 760.74 l more, 63.4 %',
          );
          assert.deepEqual(await said.locator('li li').allInnerTexts(), [
            'Weir: 650.50 more (1,100.00 to 1,750.50)',
            'Moss: 210.25 more (0.00 to 210.25)',
            'The rest, 2 of them: 100.01 less',
          ]);
          await page.getByRole('link', { name: 'Over the limit' }).click();
          assert.match(page.url(), /#changed-0-0-0-l$/u);
          if (process.env.EXPLAIN_SHOT)
            await page.screenshot({
              path: `${process.env.EXPLAIN_SHOT}/changed.png`,
              fullPage: true,
            });
          await page.setViewportSize({ width: 390, height: 844 });
          assert.ok(
            await page.evaluate(
              () =>
                document.documentElement.scrollWidth <=
                document.documentElement.clientWidth,
            ),
            'the page is wider than the phone',
          );
          if (process.env.EXPLAIN_SHOT)
            await page.screenshot({
              path: `${process.env.EXPLAIN_SHOT}/changed-phone.png`,
              fullPage: true,
            });
          await page.setViewportSize({ width: 1200, height: 844 });
          await said.getByRole('link', { name: 'Weir' }).click();
          await expect(page.locator('main')).toContainText('Weir');
          await expect(page.locator('[data-what-changed]')).toHaveCount(0);
        } finally {
          await browser.close();
        }
      },
      historyRelease([...TYPES]),
    );
  },
);
