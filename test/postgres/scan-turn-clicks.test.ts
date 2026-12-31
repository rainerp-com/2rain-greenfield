// postgres-suite: postgres-220 (estimate 60 s)
/**
 * AI-JOIN-1 (SCAN-TURN): one scan is one turn. A company's own button that a
 * scan starts opens its review at once; after the yes the browser's Back key, a
 * page loaded again and a second tab of the same turn find it done. The same
 * code scanned again is another turn, however fast. On a record type no line of
 * the program names, with and without scripts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { clicksOn } from '../helpers/happened-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { withButtons } from '../helpers/scan-buttons.js';
import { scannerTypes } from '../helpers/scanner-keys.js';

const N = 'northstar.app:';
const KETTLES = 'custom_kettles';
const ENTITY = `${N}entity.${KETTLES}`;
const DESIGN = withButtons(
  [
    {
      kind: 'addRecordType',
      label: 'Kettles',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    { kind: 'declareRecordCodes', entity: ENTITY, codes: 'addAndMake' },
  ] as unknown as CustomizationPatch[],
  [
    {
      page: `${N}surface.${KETTLES}_detail`,
      act: 'makeCode',
      label: 'Make a code',
      scannedAnywhere: true,
    },
  ],
);

test(
  'one scan is done once: Back, a reload and a second tab find it done, and the same code scanned again is another',
  { timeout: 300_000 },
  async () => {
    await withEphemeralPostgres(
      'scan-turn-clicks',
      async ({ connection: c }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await startComposedApplication({
          compiledApplication: installableRelease(DESIGN),
          databaseUrl,
          port: 0,
          tenantSlug: 'scan-turn-clicks',
        });
        const world = worldOver(app.runtime, String(c.database), databaseUrl);
        const { page, close } = await clicksOn(app.baseUrl);
        page.setDefaultTimeout(20_000);
        const asManager = {
          headers: { cookie: 'northstar-demo-actor=manager' },
        };
        const recordId = randomUUID();
        try {
          const made = await world.invoke(`${KETTLES}_create`, {
            recordId,
            legalEntityId: COMPANY,
            values: { [`${N}field.${KETTLES}_name`]: 'Blue kettle' },
            relations: {},
          });
          assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
          await app.runtime.entry.run(asManager, (view) =>
            app.runtime.recordCodes.add(
              view,
              COMPANY,
              { entityId: ENTITY, recordId },
              'KT-200',
            ),
          );
          const codes = async () =>
            (await app.runtime.entry.run(asManager, (view) =>
              app.runtime.recordCodes.codesOf(view, COMPANY, {
                entityId: ENTITY,
                recordId,
              }),
            ))!.codes.length;
          const scan = (code: string) => scannerTypes(page, code);
          const home = () =>
            page.goto(`${app.baseUrl}/?surface=${N}surface.${KETTLES}_list`);

          const yes = '[data-step-review] button';
          const done = '[data-link-anew]';
          const before = await codes();
          const press = async (on = page) => {
            await on.locator(yes).click();
            await on.locator('[data-step-done]').first().waitFor();
          };
          /** Back, or the same turn anywhere else: said to be done. */
          const isDone = async (on: typeof page, count: number) => {
            await on.locator(done).waitFor();
            assert.equal(await on.locator(yes).count(), 0);
            assert.equal(await codes(), count);
          };
          await home();
          await scan('KT-200');
          await page.waitForURL('**start=**');
          const turn = page.url();
          const tab = await page.context().newPage();
          await tab.goto(turn);
          await tab.locator(yes).waitFor();
          await press();
          assert.equal(await codes(), before + 1);
          // The second tab was read before that yes.
          await press(tab);
          await isDone(tab, before + 1);
          await tab.close();
          await page.goBack();
          await isDone(page, before + 1);
          await page.reload();
          await isDone(page, before + 1);
          // The same code twice more, one after the other: two more.
          for (const more of [2, 3]) {
            await home();
            const left = page.url();
            await scan('KT-200');
            await page.waitForURL(
              (url) => url.searchParams.has('start') && url.href !== left,
            );
            await press();
            assert.equal(await codes(), before + more);
          }
          await page.goBack();
          await isDone(page, before + 3);
          await page.locator(`${done} a`).click();
          await press();
          assert.equal(await codes(), before + 4);

          // Without scripts, as a tag or a QR code opens it.
          const bare = await page.context().browser()!.newContext({
            javaScriptEnabled: false,
          });
          try {
            await bare.addCookies(await page.context().cookies());
            const plain = await bare.newPage();
            for (const more of [5, 6]) {
              await plain.goto(`${app.baseUrl}/?code=KT-200`);
              assert.match(plain.url(), /start=/u);
              await press(plain);
              assert.equal(await codes(), before + more);
            }
            await plain.goBack();
            await isDone(plain, before + 6);
          } finally {
            await bare.close();
          }
        } catch (error) {
          throw new Error(
            `${page.url()}\n${await page.locator('body').innerText()}`,
            { cause: error },
          );
        } finally {
          await close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
