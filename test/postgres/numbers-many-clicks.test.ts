// postgres-suite: postgres-732 (estimate 260 s)
/**
 * NUMBERS-MANY-1, clicked in a real browser: a person opens a finish of five,
 * gives a first number and how many, sees the five, saves, reads what each
 * takes and says yes once. What is wrong with a list is named before that.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { COMPANY } from '../agent/agent-world.js';
import {
  FINISHED,
  finishSteps,
  finishDesign,
} from '../helpers/finish-world.js';
import { numbersManySteps } from '../helpers/numbers-many-world.js';
import { ns } from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'NUMBERS-MANY-1 clicks: a first number and how many',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'numbers-many-clicks',
      async ({ connection, pool }) => {
        const w = await numbersManySteps(
          await finishSteps(
            await partForRecordService(
              finishDesign(),
              undefined,
              'numbers-many-clicks',
              connection,
              pool,
            ),
            pool,
          ),
          pool,
        );
        const browser = await chromium.launch({
          ...(existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : {}),
        });
        try {
          const context = await browser.newContext();
          await context.addCookies([
            { name: 'northstar-demo-actor', value: 'manager', url: w.origin },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(60_000);
          const said = async () =>
            (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
          const press = async (name: string) => {
            for (const menu of await page
              .locator(
                'details.composition-record-actions:not([open]) > summary',
              )
              .all())
              await menu.click();
            await page
              .locator('main button, main a')
              .filter({
                visible: true,
                hasText: new RegExp(`^\\s*${name}\\s*$`, 'u'),
              })
              .first()
              .click()
              .catch(async () =>
                assert.fail(`no ${name}: ${(await said()).slice(0, 1500)}`),
              );
            await page.waitForLoadState('load', { timeout: 120_000 });
            return said();
          };
          const open = (id: string) =>
            page.goto(
              `${w.origin}/?surface=${encodeURIComponent(`${ns}surface.${FINISHED}_detail`)}&record=${id}&${encodeURIComponent(`${ns}parameter.${FINISHED}_get_legal_entity_scope`)}=${COMPANY}`,
            );

          const set = await w.item('SET');
          const frame = await w.followed('FRAME', 'unit');
          await w.shelf([[set, '20', '96.9']]);
          const job = await w.making('Job 1', frame, '10', [[set, '10']]);
          await w.take(job.recordId);
          const draft = async (quantity: string) => {
            const { recordId } = await w.world.create(
              FINISHED,
              { name: 'Finish', finished_at: w.instant() },
              { made_on: job.recordId },
            );
            await w.world.create(
              `${FINISHED}_lines`,
              { line_number: '1', quantity, unit: 'EA' },
              { parent: recordId, item: frame, stock_location: w.main },
            );
            return recordId;
          };
          const five = await draft('5');
          const series = async (first: string, count: string) => {
            const box = page.locator('[data-several-numbers]').first();
            if ((await box.getAttribute('open')) === null)
              await box.locator('summary').click();
            await page.getByLabel('Line 1 numbers, first number').fill(first);
            await page.getByLabel('Line 1 numbers, how many').fill(count);
            await page
              .getByRole('button', { name: 'List the numbers of line 1' })
              .click();
            await page.waitForLoadState('load');
            return said();
          };

          await t.test(
            'a wrong list is named, and nothing is saved',
            async () => {
              await open(five);
              await press('Edit');
              assert.match(
                await series('F-001', '4'),
                /add up to 4, and the quantity is 5\. Make them the same/u,
              );
              assert.match(
                await series('FRAME', '5'),
                /does not end in a digit/u,
              );
              assert.equal((await w.linesOf(FINISHED, five)).length, 1);
            },
          );

          await t.test(
            'five numbers are seen, and saved as lines',
            async () => {
              assert.match(
                await series('F-001', '4'),
                /add up to 4, and the quantity is 5/u,
              );
              // Only the number that was wrong is typed again.
              const again = page.getByLabel('Line 1 numbers, first number');
              assert.equal(await again.inputValue(), 'F-001');
              const listed = await series('F-001', '5');
              assert.match(
                listed,
                /5 numbers: F-001, F-002, F-003, F-004, F-005\. Look at them, then save/u,
              );
              assert.equal((await w.linesOf(FINISHED, five)).length, 1);
              await press('Save draft');
              assert.equal(
                (await w.linesOf(FINISHED, five)).length,
                5,
                await said(),
              );
            },
          );

          await t.test('one yes puts all five into stock', async () => {
            await open(five);
            await press('Mark ready');
            await press('Confirm Mark ready');
            await open(five);
            const read = await press('Put into stock');
            assert.match(read, /at CAD 484\.50\. That is CAD 96\.90 each\./u);
            for (const number of ['F-001', 'F-005'])
              assert.ok(read.includes(number), number);
            await press('Confirm Put into stock');
            assert.deepEqual(await w.held(frame), ['5', '484.50']);
          });

          await t.test('one that exists is named before the yes', async () => {
            const more = await draft('2');
            await open(more);
            await press('Edit');
            await page
              .locator('[data-several-numbers] summary')
              .first()
              .click();
            await page
              .getByLabel('Line 1 numbers', { exact: true })
              .fill('F-005\nF-006');
            await page
              .getByRole('button', { name: 'List the numbers of line 1' })
              .click();
            await page.waitForLoadState('load');
            assert.match(await said(), /Number F-005 is in stock already/u);
            assert.equal((await w.linesOf(FINISHED, more)).length, 1);
            assert.deepEqual(await w.held(frame), ['5', '484.50']);
          });
        } finally {
          await browser.close();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
