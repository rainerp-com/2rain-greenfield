// postgres-suite: postgres-242 (estimate 120 s)
/**
 * REPORT-TWO-1, clicked in a real browser: on record types made up for it an
 * owner opens a list in Customize, chooses what stands beside it, says how the
 * two meet, approves and activates; reads the figures, asks only for what
 * differs, opens a figure and downloads the file; changes the report, and takes
 * it off again. Hemp: 12 ours, 9 theirs. Nylon: 6 and 6.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium, expect, type Page } from '@playwright/test';

import { historyRelease } from '../helpers/change-history-fixture.js';
import { withHistoryWorld } from '../helpers/change-history-world.js';
import { COMPILE_WAIT } from '../helpers/owner-clicks.js';
import { list, TYPES } from '../helpers/two-sides-design.js';

const LIST = list('own_tally');
const publish = async (page: Page, button = 'Draft report') => {
  page.setDefaultTimeout(4 * COMPILE_WAIT);
  await page.getByRole('button', { name: button, exact: true }).click();
  const words = await page.locator('main').innerText();
  await page.getByRole('button', { name: 'Approve' }).click();
  await page.getByRole('button', { name: 'Activate now' }).click();
  await expect(page.locator('main')).toContainText('The change is live');
  page.setDefaultTimeout(20_000);
  return words;
};
const cells = (page: Page) =>
  page
    .locator('.grouped-report-table')
    .first()
    .locator('tbody tr, tfoot tr')
    .evaluateAll((rows) =>
      rows.map((row) =>
        [...row.querySelectorAll('td')].map((td) => td.innerText.trim()),
      ),
    );

test(
  'an owner sets two lists side by side by clicking',
  { timeout: 1_200_000 },
  async () => {
    await withHistoryWorld(
      async (w) => {
        const add = async (type: string, values: object, links: object = {}) =>
          (await w.add(`custom_${type}`, values, links)).recordId;
        for (const [rope, coils] of [
          ['Hemp', '12'],
          ['Nylon', '6'],
        ] as const) {
          const recordId = await add('rope', { name: rope });
          await add(
            'own_tally',
            { name: `T-${rope}`, quay: 'East', coils },
            { rope: recordId },
          );
          await add('loft_slip', {
            name: `S-${rope}`,
            what: rope,
            where: 'East',
            counted: rope === 'Hemp' ? '9' : '6',
          });
        }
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
          const customize = () =>
            page.goto(
              `${baseUrl}/?${new URLSearchParams({ customize: '', report: LIST }).toString()}`,
            );

          await customize();
          await page
            .locator('[data-report-sources]')
            .getByRole('link', { name: 'Own tally', exact: true })
            .first()
            .click();
          await page.getByText('Set another list beside it').click();
          await page
            .locator('[data-beside-offer]')
            .getByRole('link', { name: 'Loft slip', exact: true })
            .click();
          await page.getByLabel('Report name').fill('Ropes, ours and theirs');
          await pick('by0.column', 'Rope, the record');
          await field('by0.label').fill('Rope');
          await pick('figure0.column', 'Coils');
          await field('figure0.label').fill('We have');
          await field('ours').fill('Our tally');
          await field('theirs').fill('The loft');
          await pick('on0.column', 'What');
          await pick('pair0.column', 'Counted');
          await field('pair0.label').fill('They counted');

          // Two ways a record can be called: the form asks which.
          await page.getByRole('button', { name: 'Draft report' }).click();
          await expect(page.locator('main')).toContainText(
            'Say whether “Rope, the record” meets by its name or by its code',
          );
          await page.goBack();
          await pick('on0.by', 'by the name of the record');
          await field('pair0.ofTheirs').fill('Percent');
          const words = await publish(page);
          assert.match(words, /Beside it stands “The loft”/u);
          assert.match(words, /Rope, the record is What, by the name/u);

          await page.goto(`${baseUrl}/?surface=${encodeURIComponent(LIST)}`);
          await page
            .getByRole('link', { name: 'Ropes, ours and theirs' })
            .click();
          assert.deepEqual(await cells(page), [
            ['Hemp', '12 coil', '9 coil', '3 coil', '33.3%'],
            ['Nylon', '6 coil', '6 coil', '0 coil', '0.0%'],
            ['Total', '18 coil', '15 coil', '3 coil', '20.0%'],
          ]);
          const report = page.url();
          const [file] = await Promise.all([
            page.waitForEvent('download'),
            page.getByRole('link', { name: 'Export CSV' }).click(),
          ]);
          const csv = Buffer.concat(
            (await (await file.createReadStream()).toArray()) as Buffer[],
          ).toString();
          assert.match(csv, /"Row",[^\n]*"Hemp","12","coil","","9","coil"/u);
          assert.match(csv, /"Total",[^\n]*"Total","18","coil"/u);

          await page.getByRole('link', { name: '9 coil' }).click();
          await expect(page.locator('[data-report-opened]')).toContainText(
            'The loft: the rows behind They counted',
          );
          await page.getByRole('link', { name: 'S-Hemp' }).click();
          await expect(page.locator('main')).toContainText('S-Hemp');

          // Changed: only what differs, with bars; what was saved stands there.
          await customize();
          await page
            .getByRole('link', { name: 'Ropes, ours and theirs', exact: true })
            .first()
            .click();
          await expect(field('pair0.label')).toHaveValue('They counted');
          await field('differsMore').fill('0');
          await pick('chart', 'The difference');
          await publish(page);
          await page.goto(report);
          assert.deepEqual(await cells(page), [
            ['Hemp', '12 coil', '9 coil', '3 coil', '33.3%'],
            ['Total', '18 coil', '15 coil', '3 coil', '20.0%'],
          ]);
          await expect(page.locator('main')).toContainText(
            '1 row of 2 is shown',
          );
          await expect(page.locator('[data-report-chart="bars"]')).toHaveCount(
            1,
          );
          await page.getByLabel('Only what differs by more than').fill('all');
          await page.getByRole('button', { name: 'Show' }).click();
          assert.equal((await cells(page)).length, 3);

          // On a phone the page is no wider than the phone.
          await page.setViewportSize({ width: 390, height: 844 });
          assert.ok(
            await page.evaluate(
              () =>
                document.documentElement.scrollWidth <=
                document.documentElement.clientWidth,
            ),
            'the page is wider than the phone',
          );
          await page.setViewportSize({ width: 1200, height: 844 });

          await customize();
          await page
            .getByRole('link', { name: 'Ropes, ours and theirs', exact: true })
            .first()
            .click();
          await publish(page, 'Draft retirement');
          await page.goto(`${baseUrl}/?surface=${encodeURIComponent(LIST)}`);
          await expect(
            page.getByRole('link', { name: 'Ropes, ours and theirs' }),
          ).toHaveCount(0);
        } finally {
          await browser.close();
        }
      },
      historyRelease([...TYPES]),
    );
  },
);
