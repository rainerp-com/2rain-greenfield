// postgres-suite: postgres-702 (estimate 120 s)
/**
 * SCAN-1 in Chromium, on record types a tea house made up: no scan is lost
 * without a word. A scan that opens a page keeps those after it, and that page
 * takes them in their order or names them. The camera says “Read” only when a
 * page of the tab took the code. The browser's reader is a stand-in here.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium, type Page } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { withButtons } from '../helpers/scan-buttons.js';
import { scannerTypes } from '../helpers/scanner-keys.js';

const N = 'northstar.app:';
const [KETTLES, WALKS] = ['custom_kettles', 'custom_walks'] as const;
const entity = (local: string) => `${N}entity.${local}`;
const type = (label: string) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
});
const DESIGN = withButtons(
  [
    type('Kettles'),
    type('Walks'),
    {
      kind: 'addLineTable',
      entity: entity(WALKS),
      label: 'Taken along',
      fields: [
        { label: 'Note', type: 'text' },
        { label: 'How many', type: 'decimal', scale: 0 },
      ],
    },
    {
      kind: 'addLink',
      entity: entity(`${WALKS}_lines`),
      target: entity(KETTLES),
      label: 'Kettle',
    },
    {
      kind: 'declareRecordCodes',
      entity: entity(KETTLES),
      codes: 'add',
      camera: 'on',
    },
  ] as unknown as CustomizationPatch[],
  [
    {
      page: `${N}surface.${WALKS}_detail`,
      act: 'countLine',
      label: 'Take a kettle along',
      scanned: 'what',
    },
    {
      page: `${N}surface.${KETTLES}_detail`,
      act: 'openCamera',
      label: 'Read a tag',
      everyPage: true,
    },
  ],
);

test(
  'no scan is lost without a word, by a scanner and by the camera',
  { timeout: 600_000 },
  async (t) => {
    await withEphemeralPostgres(
      'scan-kept-clicks',
      async ({ connection: c }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await startComposedApplication({
          compiledApplication: installableRelease(DESIGN),
          databaseUrl,
          port: 0,
          tenantSlug: 'scan-kept-clicks',
        });
        const world = worldOver(app.runtime, String(c.database), databaseUrl);
        const browser = await chromium.launch({
          args: [
            '--use-fake-device-for-media-stream',
            '--use-fake-ui-for-media-stream',
          ],
          ...(existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : {}),
        });
        try {
          const headers = { cookie: 'northstar-demo-actor=manager' };
          const made = async (of: string, name: string, code?: string) => {
            const recordId = randomUUID();
            const done = await world.invoke(`${of}_create`, {
              recordId,
              legalEntityId: COMPANY,
              values: { [`${N}field.${of}_name`]: name },
              relations: {},
            });
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            if (code)
              await app.runtime.entry.run({ headers }, (view) =>
                app.runtime.recordCodes.add(
                  view,
                  COMPANY,
                  { entityId: entity(of), recordId },
                  code,
                ),
              );
            return recordId;
          };
          const red = await made(KETTLES, 'Red kettle', 'KT-100');
          const blue = await made(KETTLES, 'Blue kettle', 'KT-200');
          await made(KETTLES, 'Green kettle', 'KT-300');
          const walk = await made(WALKS, 'Garden walk');

          const context = await browser.newContext();
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: app.baseUrl,
            },
          ]);
          const scan = (page: Page, code: string) => scannerTypes(page, code);
          const walkPage = `${app.baseUrl}/?surface=${N}surface.${WALKS}_detail&record=${walk}&${N}parameter.${WALKS}_get_legal_entity_scope=${COMPANY}`;
          const list = `${app.baseUrl}/?surface=${N}surface.${KETTLES}_list&${N}parameter.${KETTLES}_list_legal_entity_scope=${COMPANY}`;
          const opened = async (address: string) => {
            const page = await context.newPage();
            page.setDefaultTimeout(30_000);
            await page.goto(address);
            return page;
          };
          /** Each kettle on the lines of the open form, with how many. */
          const counted = (page: Page) =>
            page.locator('.draft-lines-panel').evaluate((panel) =>
              [...panel.querySelectorAll('[data-draft-line]')]
                .map((line) => {
                  const box = [...line.querySelectorAll('input')].find(
                    ({ name }) => name.endsWith('_how_many'),
                  );
                  const kettle = /(?:Red|Blue|Green) kettle/u.exec(
                    `${line.textContent} ${[...line.querySelectorAll('input')].map(({ value }) => value).join(' ')}`,
                  );
                  return `${kettle?.[0] ?? '?'} ${box?.value ?? '?'}`;
                })
                .sort(),
            );
          const until = async (
            page: Page,
            ok: (rows: readonly string[]) => boolean,
          ) => {
            let rows: string[] = [];
            for (let turn = 0; turn < 60; turn += 1) {
              rows = await counted(page).catch(() => rows);
              if (ok(rows)) break;
              await page.waitForTimeout(250);
            }
            return rows;
          };
          const said = (page: Page) => page.locator('[data-scan-said]');
          /** Holds back every answer whose address has this in it. */
          const hold = async (page: Page, part: string) => {
            let release = () => {};
            let seen = () => {};
            const free = new Promise<void>((resolve) => (release = resolve));
            const asked = new Promise<void>((resolve) => (seen = resolve));
            const which = (url: URL) => url.search.includes(part);
            await page.route(which, async (route) => {
              seen();
              await free;
              await route.continue().catch(() => undefined);
            });
            return {
              asked: Promise.race([
                asked,
                new Promise<never>((_resolve, reject) =>
                  setTimeout(
                    () => reject(new Error(`nothing asked for ${part}`)),
                    60_000,
                  ).unref(),
                ),
              ]),
              release: () => release(),
              end: () => page.unroute(which),
            };
          };

          await t.test(
            'scans made while the form opens are on it, in their order',
            async () => {
              const page = await opened(walkPage);
              const held = await hold(page, 'start=');
              await scan(page, 'KT-100');
              await held.asked;
              await scan(page, 'KT-200');
              await scan(page, 'KT-100');
              held.release();
              await page.waitForURL('**count=**');
              assert.deepEqual(
                await until(page, (rows) => rows.includes('Red kettle 2')),
                ['Blue kettle 1', 'Red kettle 2'],
              );
              // Loaded again, the page takes none of them a second time.
              await page.reload();
              await page.waitForTimeout(1500);
              assert.ok(
                !(await counted(page)).some((row) => row.startsWith('Blue')),
              );
              await page.close();
            },
          );

          await t.test(
            'three at once, with the first not looked up yet',
            async () => {
              const page = await opened(walkPage);
              const held = await hold(page, 'scanned=KT-100');
              await scan(page, 'KT-100');
              await held.asked;
              await scan(page, 'KT-200');
              await scan(page, 'KT-300');
              held.release();
              await page.waitForURL('**count=**');
              assert.deepEqual(await until(page, (rows) => rows.length === 3), [
                'Blue kettle 1',
                'Green kettle 1',
                'Red kettle 1',
              ]);
              await page.close();
            },
          );

          await t.test(
            'a page that has no place for it names it, and is not left',
            async () => {
              const page = await opened(list);
              const held = await hold(page, `record=${red}`);
              await scan(page, 'KT-100');
              await held.asked;
              await scan(page, 'KT-200');
              await scan(page, 'NO-SUCH');
              held.release();
              await page.waitForURL(`**record=${red}**`);
              await said(page).getByText('NO-SUCH').waitFor();
              const words = await said(page).innerText();
              assert.match(words, /Blue kettle was scanned while this page/u);
              const link = said(page).getByRole('link', { name: 'Open it' });
              assert.ok((await link.getAttribute('href'))!.includes(blue));
              assert.ok(page.url().includes(red));
              await said(page).getByRole('button', { name: 'Close' }).click();
              assert.equal(await said(page).isVisible(), false);
              await page.close();
            },
          );

          await t.test(
            'a person who leaves the page reads what was not taken',
            async () => {
              const page = await opened(walkPage);
              const held = await hold(page, 'scanned=');
              await scan(page, 'KT-100');
              await held.asked;
              await scan(page, 'KT-200');
              await page.goto(list);
              held.release();
              await said(page)
                .getByText('Not taken: “KT-100”, “KT-200”.')
                .waitFor();
              // What somebody else scanned in this tab is told to nobody.
              await page.evaluate(() => {
                sessionStorage.setItem(
                  'northstar-scans',
                  JSON.stringify({
                    person: 'somebody-else',
                    company: '',
                    scans: [{ text: 'KT-300', at: Date.now() }],
                  }),
                );
              });
              await page.reload();
              await page.waitForTimeout(500);
              assert.equal(await said(page).count(), 0);
              assert.equal(
                await page.evaluate(() =>
                  sessionStorage.getItem('northstar-scans'),
                ),
                null,
              );
              await page.close();
            },
          );

          await t.test(
            'a page that only waits for a yes says that it takes none',
            async () => {
              const page = await opened(
                `${app.baseUrl}/?surface=${N}surface.${KETTLES}_detail&record=${blue}&${N}parameter.${KETTLES}_get_legal_entity_scope=${COMPANY}`,
              );
              await page
                .locator('main details > summary')
                .evaluateAll((all) => {
                  for (const one of all)
                    (one.parentElement as HTMLDetailsElement).open = true;
                });
              await page
                .getByRole('button', { name: /^Archive/u })
                .first()
                .click();
              await page.waitForLoadState('load');
              assert.equal(
                await page.locator('template[data-scan-parts]').count(),
                0,
                await page.locator('body').innerText(),
              );
              const asks = page.url();
              await page.locator('button').first().focus();
              await scan(page, 'KT-100');
              await page
                .getByText('“KT-100” was not taken: this page takes no scan.')
                .waitFor();
              assert.equal(page.url(), asks);
              await page.close();
            },
          );

          await t.test(
            'the camera reads several, from the page of a record into its form',
            async () => {
              await context.addInitScript({
                // As text: a compiler may put helpers of its own into a function.
                content: `globalThis.held = [];
                globalThis.BarcodeDetector = class {
                  static getSupportedFormats() { return Promise.resolve(['qr_code']); }
                  detect(seen) { return Promise.resolve(seen.videoWidth ? globalThis.held.map((rawValue) => ({ rawValue })) : []); }
                };`,
              });
              const page = await opened(walkPage);
              const [reader] = await Promise.all([
                context.waitForEvent('page'),
                page.getByRole('link', { name: 'Read a tag' }).click(),
              ]);
              await reader.getByText('Hold a code before').waitFor();
              await reader.getByLabel('Several').check();
              const show = (code: string) =>
                reader.evaluate((one) => {
                  Object.assign(globalThis, { held: [one] });
                }, code);
              const status = reader.locator('[data-camera-said]');
              for (const code of ['KT-100', 'KT-200', 'KT-300']) {
                await show(code);
                await status.getByText(`Read: ${code}`).waitFor();
              }
              await page.waitForURL('**count=**');
              assert.deepEqual(await until(page, (rows) => rows.length === 3), [
                'Blue kettle 1',
                'Green kettle 1',
                'Red kettle 1',
              ]);
              // Nobody is there any more: then it is not read.
              await page.close();
              await show('KT-200');
              await reader
                .getByText('Not taken, scan again: KT-200')
                .waitFor({ timeout: 20_000 });
              assert.ok(
                !(await status.innerText()).startsWith('Read'),
                await status.innerText(),
              );
              await reader.close();
            },
          );
        } finally {
          await browser.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
