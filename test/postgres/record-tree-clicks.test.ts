// postgres-suite: postgres-914 (estimate 120 s)
/**
 * RECORD-TREE-3, clicked in a real browser: a person opens a tree on the page
 * of a record, closes it, adds something below, moves a nook with all that is
 * in it to another kind of place, and opens the list of everything under one.
 * The types are a made-up shore's; no line of the program names one.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { clicksAt } from '../helpers/own-button-clicks.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { treePart } from '../helpers/record-tree-part.js';
import {
  entity,
  link,
  TREE,
  WHERE_IT_IS,
} from '../helpers/record-tree-types.js';
import { shoreWorld } from '../helpers/record-tree-world.js';
import { COMPANY } from '../agent/agent-world.js';

const N = 'northstar.app:';

test('a tree by clicking', { timeout: 600_000 }, async (t) => {
  await withEphemeralPostgres(
    'record-tree-clicks',
    async ({ connection, pool }) => {
      const w = await shoreWorld(connection, pool, 'record-tree-clicks', [
        WHERE_IT_IS,
        {
          kind: 'addRecordType',
          label: 'Chart',
          companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
          kind: 'addLink',
          entity: entity('chart'),
          target: entity('nook'),
          label: 'Shows',
        },
      ]);
      const c = await clicksAt(w.app.baseUrl).catch(async (error: unknown) => {
        await w.close();
        throw error;
      });
      try {
        await w.ship(
          treePart(await w.layouts(), 'custom_cabin', TREE, 'What is in it'),
        );
        const hut = await w.add('cabin', 'Hut');
        const barn = await w.add('cabin', 'Barn');
        const cellar = await w.add('nook', 'Cellar', { in_cabin: hut });
        const shelf = await w.add('nook', 'Shelf', { in_nook: cellar });
        await w.add('trinket', 'Bell', { in_nook: shelf });
        await w.add('chart', 'Map of the shelf', { shows: shelf });
        const { page } = c;
        const at = (local: string, recordId: string) =>
          `${w.app.baseUrl}/?${new URLSearchParams({
            surface: `${N}surface.custom_${local}_detail`,
            record: recordId,
            [`${N}parameter.custom_${local}_get_legal_entity_scope`]: COMPANY,
          }).toString()}`;
        const tree = page.locator('[data-known^="northstar.tree:source."]');
        const names = async () =>
          (
            await tree
              .locator('.known-tree__row > span:nth-child(2) a')
              .allInnerTexts()
          ).map((one) => one.trim());
        const turn = async (name: string) => {
          const was = page.url();
          await tree.getByRole('link', { name, exact: true }).click();
          await page.waitForURL((url) => url.href !== was);
        };
        const more = async (row: string, way: RegExp) => {
          const line = tree.locator('.known-tree__row').filter({
            has: page.getByRole('link', { name: row, exact: true }),
          });
          await line.locator('summary').first().click();
          await line.getByRole('link', { name: way }).click();
        };

        await t.test('placed on a page by clicking', async () => {
          await page.goto(`${w.app.baseUrl}/?customize`);
          const choose = page.locator('#customize-layout-page');
          await choose.evaluate((element) => {
            for (let up: Element | null = element; up; up = up.parentElement)
              if (up instanceof HTMLDetailsElement) up.open = true;
          });
          await choose.selectOption(`${N}surface.custom_nook_detail/detail`);
          await page.getByRole('button', { name: 'Choose page' }).click();
          const add = page.locator('[data-part-add] details', {
            has: page.locator('summary', { hasText: 'Where it is' }),
          });
          await add.locator('summary').first().click();
          // It is offered as a tree at once, and with what it can say.
          assert.equal(
            await add.locator('select[name="entry:0:show"]').inputValue(),
            'tree',
          );
          for (const press of ['Add to this page', 'Approve', 'Activate now']) {
            await (press === 'Add to this page' ? add : page)
              .getByRole('button', { name: press, exact: true })
              .first()
              .click({ timeout: 120_000 });
            await page.waitForLoadState('load', { timeout: 120_000 });
          }
          await page.goto(at('nook', cellar.recordId));
          await tree.waitFor();
          assert.deepEqual(await names(), ['Shelf']);
        });

        await t.test('opened and closed, a level at a time', async () => {
          await page.goto(at('cabin', hut.recordId));
          assert.deepEqual(await names(), ['Cellar']);
          await turn('Open Cellar');
          await turn('Open Shelf');
          assert.deepEqual(await names(), ['Cellar', 'Shelf', 'Bell']);
          assert.equal(
            await tree.getByRole('link', { name: 'Open Bell' }).count(),
            0,
            'nothing can stand in a trinket',
          );
          await turn('Close Cellar');
          assert.deepEqual(await names(), ['Cellar']);
          assert.match(await c.text(), /There may be others that you may not/u);
        });

        await t.test('something is added below', async () => {
          await turn('Open Cellar');
          await more('Shelf', /^Add below: Trinket/u);
          await page.getByLabel(/^Name/u).first().fill('Lamp');
          await page
            .locator('main')
            .getByRole('button', { name: /^(Save|Create|Add)/u })
            .first()
            .click();
          await page.waitForLoadState();
          await page.goto(at('nook', shelf.recordId));
          assert.deepEqual(await names(), ['Bell', 'Lamp']);
        });

        await t.test('a branch is moved with what is in it', async () => {
          await page.goto(at('cabin', hut.recordId));
          await turn('Open Cellar');
          await more('Shelf', /^Move/u);
          await page
            .locator('select[name="ask:link"]')
            .selectOption(link('nook_in_cabin'));
          const main = page.locator('main');
          const field = page.locator('select[name="ask:to"]');
          if (
            !(await field.locator(`option[value="${barn.recordId}"]`).count())
          )
            await main
              .getByRole('button', { name: /^(Search|Review)$/u })
              .first()
              .click();
          await field
            .locator(`option[value="${barn.recordId}"]`)
            .waitFor({ state: 'attached' });
          await field.selectOption(barn.recordId);
          const read = await c.reviewed();
          assert.match(read, /In nook\s+Cellar\s+empty/u);
          assert.match(read, /In cabin\s+empty\s+Barn/u);
          assert.match(
            read,
            /Whatever stands under it in “Where it is” goes with it\./u,
          );
          await main
            .getByRole('button', { name: /^(Yes|Change|Confirm)/u })
            .first()
            .click();
          await page.locator('[data-step-done]').first().waitFor();
          assert.deepEqual(await w.places('nook', shelf), [
            null,
            barn.recordId,
          ]);
          await page.goto(at('cabin', barn.recordId));
          await turn('Open Shelf');
          assert.deepEqual(await names(), ['Shelf', 'Bell', 'Lamp']);
        });

        await t.test('the lists of everything under it', async () => {
          await tree
            .getByRole('link', { name: 'Trinket', exact: true })
            .click();
          await page.waitForLoadState();
          const only = page.locator('[data-only-under]');
          assert.match(
            await only.innerText(),
            /Only what stands under Barn in “Where it is”\./u,
          );
          const rows = () => page.locator('[data-record-id]').count();
          assert.equal(await rows(), 2);
          await w.add('trinket', 'Elsewhere', { in_cabin: hut });
          await only.getByRole('link', { name: 'Show all' }).click();
          await page.waitForLoadState();
          assert.equal(await rows(), 3);
          // The charts of every nook in it, by the link they have.
          await page.goto(at('cabin', barn.recordId));
          await tree.getByRole('link', { name: 'Chart (Shows)' }).click();
          await page.waitForLoadState();
          assert.match(
            await only.innerText(),
            /Only what names Barn, or something under it/u,
          );
          assert.match(await c.text(), /Map of the shelf/u);
        });
      } finally {
        await c.close();
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
