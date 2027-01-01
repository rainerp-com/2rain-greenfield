// postgres-suite: postgres-698 (estimate 150 s)
/**
 * SCAN-1 slice 4 in Chromium, on a record type a tea house made up. The camera
 * opens in a window of its own, the only answer of the server that may use it.
 * The code it reads does what a handheld scanner's does. The browser's reader is
 * a stand-in and its camera is the test one of Chromium: no real phone is seen.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { withButtons } from '../helpers/scan-buttons.js';

const N = 'northstar.app:';
const KETTLES = 'custom_kettles';
const ENTITY = `${N}entity.${KETTLES}`;
const type = (label: string) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
});
const design = (camera: boolean) => {
  const plain = [
    type('Kettles'),
    {
      kind: 'declareRecordCodes',
      entity: ENTITY,
      codes: 'addAndMake',
      ...(camera && { camera: 'on' }),
    },
  ] as unknown as CustomizationPatch[];
  return camera
    ? withButtons(plain, [
        {
          page: `${N}surface.${KETTLES}_detail`,
          act: 'openCamera',
          label: 'Read a tag',
          everyPage: true,
        },
      ])
    : plain;
};
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };

for (const camera of [true, false])
  test(
    camera
      ? 'a kettle is found with the camera, in a window that can do nothing else'
      : 'a company that did not turn the camera on has none',
    { timeout: 600_000 },
    async () => {
      const name = `scan-camera-${camera ? 'on' : 'off'}`;
      await withEphemeralPostgres(
        name,
        async ({ connection: c }) => {
          const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
          const app = await startComposedApplication({
            compiledApplication: installableRelease(design(camera)),
            databaseUrl,
            port: 0,
            tenantSlug: name,
          });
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
            const world = worldOver(
              app.runtime,
              String(c.database),
              databaseUrl,
            );
            const recordId = randomUUID();
            const done = await world.invoke(`${KETTLES}_create`, {
              recordId,
              legalEntityId: COMPANY,
              values: { [`${N}field.${KETTLES}_name`]: 'Red kettle' },
              relations: {},
            });
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            await app.runtime.entry.run(MANAGER, (view) =>
              app.runtime.recordCodes.add(
                view,
                COMPANY,
                { entityId: ENTITY, recordId },
                'KT-100',
              ),
            );
            const list = `${app.baseUrl}/?surface=${N}surface.${KETTLES}_list`;
            const asked = (address: string) => fetch(address, MANAGER);
            const window = await asked(`${app.baseUrl}/scan-camera`);
            const other = await asked(list);
            // Every other page says that it uses no camera.
            assert.equal(other.headers.get('permissions-policy'), 'camera=()');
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
            await page.goto(list);
            if (!camera) {
              assert.equal(window.status, 404);
              assert.equal(
                window.headers.get('permissions-policy'),
                'camera=()',
              );
              assert.equal(
                await page.locator('[data-opens-window]').count(),
                0,
              );
              return;
            }
            assert.equal(window.status, 200);
            assert.equal(
              window.headers.get('permissions-policy'),
              'camera=(self), microphone=(), geolocation=()',
            );
            const policy = window.headers.get('content-security-policy')!;
            for (const none of [
              "default-src 'none'",
              "connect-src 'none'",
              "img-src 'none'",
              "form-action 'none'",
              "frame-ancestors 'none'",
            ])
              assert.ok(policy.includes(none), policy);
            assert.match(policy, /script-src 'sha256-[^' ]+';/u);
            assert.ok(
              !other.headers
                .get('content-security-policy')!
                .includes(/'sha256-[^']+'/u.exec(policy)![0]),
              'the script of the camera runs on another page too',
            );
            // An ordinary page is refused the camera by the browser itself.
            assert.equal(
              await page.evaluate(() =>
                navigator.mediaDevices.getUserMedia({ video: true }).then(
                  () => 'opened',
                  (error: Error) => error.name,
                ),
              ),
              'NotAllowedError',
            );

            const open = async () => {
              const [opened] = await Promise.all([
                context.waitForEvent('page'),
                page.getByRole('link', { name: 'Read a tag' }).click(),
              ]);
              return opened;
            };
            // A phone whose browser reads no codes is told so.
            await context.addInitScript(() => {
              Reflect.deleteProperty(globalThis, 'BarcodeDetector');
            });
            const without = await open();
            await without
              .getByText('This browser cannot read codes with the camera.')
              .waitFor();
            await without.close();

            await context.addInitScript({
              // As text: a compiler may put helpers of its own into a function.
              content: `globalThis.BarcodeDetector = class {
                static getSupportedFormats() { return Promise.resolve(['qr_code']); }
                detect(seen) { return Promise.resolve(seen.videoWidth ? [{ rawValue: 'KT-100' }] : []); }
              };`,
            });
            const sent: string[] = [];
            context.on('request', (one) => {
              if (one.frame().page() !== page)
                sent.push(`${one.method()} ${new URL(one.url()).pathname}`);
            });
            const reader = await open();
            await page.waitForURL(`**record=${recordId}**`);
            assert.match(await page.locator('main').innerText(), /Red kettle/u);
            if (!reader.isClosed()) await reader.waitForEvent('close');
            assert.ok(sent.includes('GET /scan-camera'), sent.join());
            // Its own page, sheet and letters: no picture and no code went out.
            assert.deepEqual(
              sent.filter(
                (one) =>
                  one !== 'GET /scan-camera' &&
                  !/^GET \S+\.(?:css|woff2)$/u.test(one),
              ),
              [],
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
