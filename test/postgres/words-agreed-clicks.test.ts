// postgres-suite: postgres-209 (estimate 125 s)
/**
 * OUTSIDE-1-A4 clicked in a real browser: the owner writes the words of an
 * action in Customize and puts them live; on the page of a record nobody goes on
 * without ticking the empty box; what was agreed to stands in the changes of the
 * record. Words that change while the last page is open are shown again, and
 * nothing is agreed to. Many ticked rows at once agree to nothing. Made-up types.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

import { chromium, type Page } from '@playwright/test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  applyCustomizationPatches,
  customizationTargets,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import {
  defaultBoardChoices,
  draftBoardRevision,
} from '../../packages/customization/src/board-revision.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { asks, ZIBBET, ZIBBET_DESIGN } from '../helpers/asked-when-design.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { tickedButton } from '../helpers/ticked-buttons.js';

const TERMS = 'You bring the Zibbet back clean, dry and on the day agreed.';
const LATER = 'You bring the Zibbet back clean, dry and before noon.';

const parsed = (patch: unknown) => {
  const read = parseCustomizationPatch(patch);
  assert.ok(read.status === 'parsed', JSON.stringify(read));
  return read.patch;
};
const DESIGN = [
  ...ZIBBET_DESIGN,
  {
    kind: 'extendLifecycle',
    entity: ZIBBET,
    states: [],
    transitions: [{ label: 'Take back', from: 'Sent', to: 'Draft' }],
  },
  { kind: 'declareChangeHistory', entity: ZIBBET, show: true },
].map(parsed);
/** A button that sends the ticked rows of the list, and a board. */
const withButton = () => {
  const made = applyCustomizationPatches(
    JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
    DESIGN,
  );
  assert.ok(made.status === 'applied', JSON.stringify(made));
  const offer = customizationTargets(
    normalizeApplicationPackage(made.authored as never) as never,
  ).boards?.find((one) => one.frame.entityId === ZIBBET);
  assert.ok(offer, 'no board is offered');
  const board = draftBoardRevision(
    offer,
    'Zibbet board',
    defaultBoardChoices(offer),
  );
  const button = parsed(
    tickedButton(made.authored as Record<string, unknown>, {
      list: `${NS}:surface.custom_zibbet_list`,
      label: 'Send them',
      action: `${NS}:operation.custom_zibbet_action_send`,
      together: 'each',
    }),
  );
  return { board, more: [button, parsed(board)] };
};

test('words agreed to, by clicking', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'words-clicks',
    async ({ connection: c }) => {
      const { board, more } = withButton();
      const options = {
        compiledApplication: installableRelease([...DESIGN, ...more]),
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        tenantSlug: 'words-clicks',
      };
      const app = await startComposedApplication({ ...options, port: 0 });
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
        const said = async (of: Page = page) =>
          (await of.locator('body').innerText()).replace(/\s+/gu, ' ');
        const world = worldOver(app.runtime, String(c.database));
        const zibbet = async (name: string) =>
          (await world.create('custom_zibbet', { name })).recordId;

        await t.test('the owner writes the words', async () => {
          await page.goto(`${app.baseUrl}/?customize`);
          const form = page
            .locator('form')
            .filter({
              has: page.locator(`input[name="entityId"][value="${ZIBBET}"]`),
            })
            .filter({ has: page.locator('textarea[name="wordsText"]') })
            .first();
          await form
            .locator('select[name="operationId"]')
            .selectOption({ label: 'Send (to Sent)' });
          await form.locator('input[name="wordsTitle"]').fill('Terms');
          await form.locator('textarea[name="wordsText"]').fill(TERMS);
          await form
            .getByRole('button', { name: 'Add rule on an action' })
            .click();
          assert.match(
            await said(),
            /Send on Zibbet is refused until a person has agreed to these words for that record\. “Terms” \(version 1, en-CA\): “You bring the Zibbet back clean/u,
          );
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
        });

        const open = (id: string) =>
          page.goto(
            `${app.baseUrl}/?surface=${NS}:surface.custom_zibbet_detail&record=${id}&${NS}:parameter.custom_zibbet_get_legal_entity_scope=${COMPANY}`,
          );
        const send = async (id: string) => {
          await open(id);
          await page.locator('main details').evaluateAll((menus) => {
            for (const menu of menus) (menu as HTMLDetailsElement).open = true;
          });
          await page
            .getByRole('button', { name: 'Send', exact: true })
            .first()
            .click();
          await page.waitForLoadState('load');
        };
        const box = () => page.getByRole('checkbox', { name: /I agree to/u });
        const goOn = async (button: string | RegExp) => {
          await page.getByRole('button', { name: button }).first().click();
          await page.waitForLoadState('load');
        };
        const sent = async (id: string) =>
          Object.values(
            (await world.read('custom_zibbet', id)).values,
          ).includes(`${NS}:state.custom_zibbet_sent`);

        await t.test(
          'the box is empty, and without it nobody goes on',
          async () => {
            const one = await zibbet('One');
            await send(one);
            assert.match(await said(), new RegExp(TERMS, 'u'));
            assert.equal(
              await box().isChecked(),
              false,
              'OUTSIDE-1-A4 ticked beforehand',
            );
            await goOn('Go on');
            assert.match(await said(), new RegExp(TERMS, 'u'), 'still there');
            await box().check();
            await goOn('Go on');
            assert.match(await said(), /Confirm Send/u);
            await goOn(/^Confirm/u);
            assert.ok(await sent(one), (await said()).slice(0, 1500));
            await open(one);
            assert.match(
              (await page.content()).replace(/\s+/gu, ' '),
              /Agreed to “Terms” \(version 1, en-CA\): You bring the Zibbet back clean, dry and on the day agreed\. \(check number [0-9a-f]{64}\)/u,
            );
          },
        );

        await t.test(
          'a card is not moved on a board: it says where, with the way there',
          async () => {
            const card = await zibbet('On a board');
            await page.goto(
              `${app.baseUrl}/?surface=${board.surfaceId}&${NS}:parameter.custom_zibbet_list_legal_entity_scope=${COMPANY}`,
            );
            await page
              .getByRole('button', { name: 'Move card: On a board' })
              .click();
            await page.waitForLoadState('load');
            await page
              .getByRole('combobox', { name: /Destination and action/u })
              .selectOption({ label: 'Sent · Send' });
            await goOn('Review move');
            const now = await said();
            assert.match(
              now,
              /Send asks a person to agree to “Terms” first\. That is not done on a board: open the page of On a board and press Send there\. Nothing was agreed to and nothing was changed\./u,
              `OUTSIDE-1-A4 a board asks for a yes it cannot keep: ${now.slice(0, 900)}`,
            );
            assert.equal(await box().count(), 0);
            assert.equal(
              await page.getByRole('button', { name: /^Confirm/u }).count(),
              0,
            );
            assert.doesNotMatch(now, /are kept with the record/u);
            assert.ok(!(await sent(card)));
            await page
              .getByRole('link', { name: 'Open On a board', exact: true })
              .click();
            await page.waitForLoadState('load');
            assert.match(page.url(), new RegExp(`record=${card}`, 'u'));
            await send(card);
            await box().check();
            await goOn('Go on');
            await goOn(/^Confirm/u);
            assert.ok(await sent(card), (await said()).slice(0, 1500));
            // Agreed to once, it moves on the board as any other card.
            await world.invoke('custom_zibbet_action_take_back', {
              recordId: card,
              expectedRevision: (await world.read('custom_zibbet', card))
                .revision,
            });
            await page.goto(
              `${app.baseUrl}/?surface=${board.surfaceId}&${NS}:parameter.custom_zibbet_list_legal_entity_scope=${COMPANY}`,
            );
            await page
              .getByRole('button', { name: 'Move card: On a board' })
              .click();
            await page.waitForLoadState('load');
            await page
              .getByRole('combobox', { name: /Destination and action/u })
              .selectOption({ label: 'Sent · Send' });
            await goOn('Review move');
            await goOn(/^Confirm/u);
            assert.ok(await sent(card), (await said()).slice(0, 1500));
          },
        );

        await t.test('many rows at once agree to nothing', async () => {
          const ids = [await zibbet('Many a'), await zibbet('Many b')];
          await page.goto(
            `${app.baseUrl}/?surface=${NS}:surface.custom_zibbet_list&${NS}:parameter.custom_zibbet_list_legal_entity_scope=${COMPANY}`,
          );
          for (const name of ['Many a', 'Many b'])
            await page
              .getByRole('checkbox', { name: new RegExp(` ${name}$`, 'u') })
              .check();
          await goOn('Send them');
          const left = await said();
          assert.match(left, /Left out Many [ab]: /u);
          for (const name of ['Many a', 'Many b'])
            assert.match(
              left,
              new RegExp(`Nobody has agreed to “Terms” for ${name} yet`, 'u'),
            );
          for (const id of ids) assert.ok(!(await sent(id)));
        });

        await t.test(
          'words that change before the last press are shown again',
          async () => {
            const two = await zibbet('Two');
            await send(two);
            await box().check();
            await goOn('Go on');
            assert.match(await said(), /Confirm Send/u);
            const { service, close } = await openCustomizeService(options);
            try {
              const drafted = await service.draft(
                asks({
                  kind: 'wordsAgreed',
                  title: 'Terms',
                  text: LATER,
                }) as never,
                'visualBuilder',
              );
              assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
              await service.approve(drafted.patchId);
              await service.activate(drafted.patchId);
            } finally {
              await close();
            }
            await goOn(/^Confirm/u);
            // The design changed, so the review is read again first.
            if (!(await box().count())) await goOn(/.*/u);
            assert.ok(
              !(await sent(two)),
              'OUTSIDE-1-A4 the older words were taken for the new ones',
            );
            const now = await said();
            assert.match(now, new RegExp(LATER, 'u'), now.slice(0, 1500));
            assert.match(now, /The words were changed since you read them/u);
            assert.equal(await box().isChecked(), false);
            await box().check();
            await goOn('Go on');
            await goOn(/^Confirm/u);
            assert.ok(await sent(two), (await said()).slice(0, 1500));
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
