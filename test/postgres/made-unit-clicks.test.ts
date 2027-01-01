// postgres-suite: postgres-138 (estimate 230 s)
/**
 * MADE-UNIT-1, clicked in a real browser: an owner says on Customize that a
 * finished piece becomes a record of its own; a person reads it before the
 * yes, puts the piece into stock, and reads why the undo waits for a repair.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { COMPANY } from '../agent/agent-world.js';
import { FINISHED, finishSteps, UNDONE } from '../helpers/finish-world.js';
import {
  COPIES,
  REPAIR,
  unitsBase,
  unitsSteps,
} from '../helpers/made-unit-world.js';
import { ns } from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'MADE-UNIT-1 clicks: the choice, the finish and its undo',
  { timeout: 1_500_000 },
  async () => {
    await withEphemeralPostgres(
      'made-unit-clicks',
      async ({ connection, pool }) => {
        const w = await unitsSteps(
          await finishSteps(
            await partForRecordService(
              unitsBase(),
              undefined,
              'made-unit-clicks',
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
          // A press waits for its answer, and "Approve" has taken over 240 s on
          // GitHub's machine (starter-complete-clicks.ts). Not a promise of speed.
          page.setDefaultTimeout(480_000);
          const said = async () =>
            (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
          const press = async (name: string) => {
            // A command kept behind the page's menu: open the menu first.
            for (const menu of await page
              .locator(
                'details.composition-record-actions:not([open]) > summary',
              )
              .all())
              await menu.click();
            await page
              .locator('main button, main a')
              // The words on it; a screen reader may announce more.
              .filter({
                visible: true,
                hasText: new RegExp(`^\\s*${name}\\s*$`, 'u'),
              })
              .first()
              .click()
              .catch(async () =>
                assert.fail(`no ${name}: ${(await said()).slice(0, 1500)}`),
              );
            await page.waitForLoadState('load', { timeout: 180_000 });
            return said();
          };

          // Customize: number, item and place are chosen already.
          await page.goto(`${w.origin}/?customize`);
          const form = page
            .locator('form', {
              has: page.getByText(
                'Put into stock on Finished goods also opens Equipment',
                { exact: true },
              ),
            })
            .last();
          await form.evaluate((node) => {
            for (let at = node.parentElement; at; at = at.parentElement)
              if (at instanceof HTMLDetailsElement) at.open = true;
          });
          const fills = Object.entries(COPIES).map(
            ([to, from]) =>
              [form.locator(`select[name="copy:${to}"]`), from] as const,
          );
          for (const [select, from] of fills.slice(0, 3))
            assert.equal(await select.inputValue(), from);
          for (const [select, from] of fills.slice(3))
            await select.selectOption(from);
          await form
            .getByRole('button', { name: 'Review opening a record' })
            .click();
          await page.waitForLoadState('load', { timeout: 180_000 });
          assert.match(
            await said(),
            /also makes one Equipment record of the finished piece, linked to it/u,
          );
          await press('Approve');
          await press('Activate now');

          const cart = await w.byUnit('CART');
          const order = await w.job('Order', cart, '1');
          const finish = await w.piece(order, cart, 'SN-1');
          const open = (type: string, id: string) =>
            page.goto(
              `${w.origin}/?surface=${encodeURIComponent(`${ns}surface.${type}_detail`)}&record=${id}&${encodeURIComponent(`${ns}parameter.${type}_get_legal_entity_scope`)}=${COMPANY}`,
            );
          await open(FINISHED, finish);
          assert.match(
            await press('Put into stock'),
            /The same confirmation makes one Equipment record of this piece, with its number\./u,
          );
          await press('Confirm Put into stock');
          assert.deepEqual(await w.names(), ['SN-1']);

          const [unit] = await w.units();
          const { recordId: repair } = await w.world.create(
            REPAIR,
            { name: 'R-1' },
            { unit: unit!.id },
          );
          const undo = await w.undone(finish, '1');
          await open(UNDONE, undo);
          assert.match(
            await press('Take out of stock again'),
            /Equipment “SN-1” was made of this piece, and Repair “R-1” still names it\. Archive that one first; if it has to stay, the piece stays in stock too\. Nothing was changed\./u,
          );
          assert.deepEqual(await w.names(), ['SN-1']);

          await w.archive(REPAIR, repair);
          await open(UNDONE, undo);
          assert.match(
            await press('Take out of stock again'),
            /Equipment “SN-1” was made of this piece and is archived with it\./u,
          );
          await press('Confirm Take out of stock again');
          assert.deepEqual(await w.names(), []);
          assert.deepEqual(await w.held(cart), ['0', '0.00']);
        } finally {
          await browser.close();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
