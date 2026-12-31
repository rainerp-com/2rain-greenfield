// postgres-suite: postgres-456 (estimate 41 s)
/**
 * OUTSIDE-1, the public site in a real browser, without script: a visitor comes
 * to a test's address, looks round, opens one record with its lines and picture
 * and goes on, on a wide screen and on a phone; and keeps things in a basket that
 * is there when they come back, and forgets it. Host and words are made up.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import {
  chromium,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { photo } from '../helpers/made-pictures.js';
import {
  CHARGE,
  CURRENCY,
  makeLineTables,
  OF_JOB,
} from '../helpers/outside-lines-world.js';
import {
  addressOf,
  FIND,
  siteShop,
  startedSite,
} from '../helpers/outside-site-world.js';
import { MACHINE, NAME, SITE, SIZE } from '../helpers/outside-visitor-world.js';
import { guestUrl, guestWorld } from '../helpers/outside-guest-world.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const { design } = siteShop;
/** All before the pictures, on the wire (section 14 of the design). */
const PAGE_WEIGHT = 150 * 1024;

test('a visitor looks round the site without script, on a wide screen and on a phone', async () => {
  await withEphemeralPostgres(
    'outside-site-browser',
    async ({ pool, connection }) => {
      const client = await pool.connect();
      try {
        const all = await loadMigrations('db/migrations');
        const at = all.findIndex(({ name }) =>
          name.endsWith('_outside_visitor.sql'),
        );
        await runMigrations(client, all.slice(0, at));
        await makeLineTables(client, siteShop);
        await runMigrations(client, all);
      } finally {
        client.release();
      }
      const w = await guestWorld(pool, connection);
      try {
        await w.open();
        const machine = await w.add(MACHINE, {
          [NAME]: 'Digger',
          [SITE]: true,
        });
        for (let n = 10; n < 40; n += 1)
          await w.machine({
            [NAME]: `Saw ${String(n)}`,
            [SIZE]: `northstar.app:option.custom_machines_size_${n % 2 ? 'large' : 'small'}`,
          });
        for (const name of ['Fence', 'Roof of the long hall by the harbour']) {
          const job = await w.job({
            [OF_JOB]: machine,
            [CURRENCY]: 'CAD',
            'northstar.app:field.custom_jobs_name': name,
          });
          await w.task(job, 'Dig', { [CHARGE]: '9.9' });
          await w.put('job', job, photo(80, 60));
        }
        await w.make();
        const site = await startedSite(connection, w.number);
        const { hostname, host } = new URL(site.origin);
        const shop = await startedSite(connection, w.number, {
          settings: { SITE_GUEST_DATABASE_URL: guestUrl(connection) },
        });
        const browser = await chromium.launch({
          ...(existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : {}),
          args: [
            '--no-proxy-server',
            `--host-resolver-rules=MAP ${hostname} 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`,
            `--ignore-certificate-errors-spki-list=${site.spki},${shop.spki}`,
          ],
        });
        try {
          for (const [size, viewport] of Object.entries({
            wide: { width: 1280, height: 800 },
            phone: { width: 360, height: 740 },
          })) {
            const context = await browser.newContext({
              viewport,
              javaScriptEnabled: false,
            });
            const page = await context.newPage();
            const troubles: string[] = [];
            const elsewhere: string[] = [];
            page.on('console', (said) => troubles.push(said.text()));
            page.on('request', (one) => {
              const to = new URL(one.url());
              if (to.protocol !== 'data:' && to.host !== host)
                elsewhere.push(one.url());
            });
            const weights: Promise<readonly [string, number]>[] = [];
            page.on('requestfinished', (one) =>
              weights.push(
                one
                  .sizes()
                  .then(
                    (s) =>
                      [
                        one.resourceType(),
                        s.responseBodySize + s.responseHeadersSize,
                      ] as const,
                  ),
              ),
            );
            const seen = async (name: string) => {
              await page.waitForLoadState('networkidle');
              await fits(page, `${size}, ${name}`);
              const to = process.env.OUTSIDE_SITE_PICTURES;
              if (to)
                await page.screenshot({
                  path: join(to, `${size}-${name}.png`),
                  fullPage: true,
                });
            };
            await page.goto(site.origin);
            assert.equal(
              await page.locator('h1').innerText(),
              'Machines for a day',
            );
            await seen('first');
            const heavy = (await Promise.all(weights))
              .filter(([kind]) => kind !== 'image')
              .reduce((sum, [, bytes]) => sum + bytes, 0);
            assert.ok(heavy > 0 && heavy < PAGE_WEIGHT, `${size}: ${heavy}`);

            await page.goto(`${site.origin}/what-we-do`);
            await seen('work');
            assert.ok(await loaded(page, 2), `${size}: the pictures`);
            // By the keyboard alone to a record, with its lines.
            await page.getByRole('link', { name: 'Fence' }).first().focus();
            await page.keyboard.press('Enter');
            await page.waitForURL('**/r/**');
            assert.equal(await page.locator('h1').innerText(), 'Fence');
            assert.match(
              await page.locator('[data-outside-part="lines"]').innerText(),
              /Dig[\s\S]*9\.90 CAD/u,
            );
            await seen('record');
            assert.ok(await loaded(page, 1), `${size}: the picture alone`);
            await page.goBack();
            await page.getByRole('link', { name: 'Our machines' }).click();
            assert.equal(
              await page.locator('h1').innerText(),
              'Machines for a day',
            );
            // More, a choice and a word, by the form of the page alone.
            await page.goto(`${site.origin}/${addressOf(design, FIND)}`);
            const cards = page.locator('.outside-cards h3');
            assert.equal(await cards.count(), 24);
            await seen('find');
            await page.getByRole('link', { name: 'Show more' }).click();
            assert.deepEqual(await cards.allInnerTexts(), [
              ...Array.from({ length: 7 }, (_, n) => `Saw ${String(n + 33)}`),
            ]);
            await page.getByLabel('Size').selectOption('Large');
            await page.getByLabel('Search').fill('saw 1');
            await page.keyboard.press('Enter');
            await page.waitForURL('**/*find=saw+1*');
            assert.deepEqual(
              await cards.allInnerTexts(),
              [11, 13, 15, 17, 19, 21, 31].map((n) => `Saw ${String(n)}`),
            );
            assert.equal(await page.getByLabel('Search').inputValue(), 'saw 1');
            assert.equal(await page.getByLabel('Size').inputValue(), 'Large');
            await seen('found');
            await page.getByLabel('Search').fill('nothing like it');
            await page.getByRole('button', { name: 'Show' }).click();
            await page.getByText('Nothing fits.').waitFor();
            assert.deepEqual([elsewhere, troubles], [[], []], size);
            // What the server says is wrong is no trouble of the page.
            await page.goto(`${site.origin}/not-this-one`);
            assert.equal(
              await page.locator('h1').innerText(),
              'This page is not here.',
            );
            await seen('not-here');
            assert.deepEqual(await context.cookies(), []);
            await context.close();
            await keepsAndForgets(browser, shop.origin, size, viewport);
          }
        } finally {
          await browser.close();
          await site.stop();
          await shop.stop();
        }
        await w.close(w.ana);
      } finally {
        await w.end();
      }
    },
  );
});

/** Somebody keeps a machine and a job, closes the browser, finds both the next
 * day, changes and takes out, and empties it: by the pages alone. */
async function keepsAndForgets(
  browser: Browser,
  origin: string,
  size: string,
  viewport: { width: number; height: number },
) {
  const open = async (
    storageState?: Awaited<ReturnType<BrowserContext['storageState']>>,
  ) => {
    const context = await browser.newContext({
      viewport,
      javaScriptEnabled: false,
      ...(storageState && { storageState }),
    });
    const page = await context.newPage();
    return { context, page };
  };
  const seen = async (page: Page, name: string) => {
    await page.waitForLoadState('networkidle');
    await fits(page, `${size}, ${name}`);
    const to = process.env.OUTSIDE_SITE_PICTURES;
    if (to)
      await page.screenshot({
        path: join(to, `${size}-${name}.png`),
        fullPage: true,
      });
  };
  const first = await open();
  const { page } = first;
  const names = (of: Page) =>
    of.locator('[data-outside-part="basket"] h3').allInnerTexts();
  await page.goto(`${origin}/${addressOf(design, FIND)}`);
  await seen(page, 'offered');
  // By the keyboard alone.
  await page.getByRole('button', { name: 'Keep: Saw 11' }).focus();
  await page.keyboard.press('Enter');
  await page.waitForURL('**/b/');
  assert.deepEqual(await names(page), ['Saw 11']);
  // From the page of one record.
  await page.goto(`${origin}/${addressOf(design, 'When it is due')}`);
  await page.getByRole('link', { name: 'Fence' }).click();
  await page.waitForURL('**/r/**');
  await seen(page, 'record-offered');
  await page.getByRole('button', { name: 'Keep: Fence' }).click();
  await page.waitForURL('**/b/');
  assert.deepEqual(await names(page), ['Saw 11', 'Fence']);
  const number = (of: Page) => of.getByLabel('How many').first();
  await number(page).fill('3');
  await page.getByRole('button', { name: 'Change: Saw 11' }).click();
  assert.equal(await number(page).inputValue(), '3');
  await seen(page, 'basket');
  const [cookie] = await first.context.cookies();
  assert.ok(cookie!.httpOnly && cookie!.secure);
  assert.equal(cookie!.sameSite, 'Lax');
  const days = (cookie!.expires - Date.now() / 1_000) / 86_400;
  assert.ok(days > 29.9 && days <= 30.1, String(days));
  const kept = await first.context.storageState();
  await first.context.close();

  const later = await open(kept);
  await later.page.goto(origin);
  await later.page.getByRole('link', { name: 'Basket' }).click();
  assert.deepEqual(await names(later.page), ['Saw 11', 'Fence']);
  assert.equal(await number(later.page).inputValue(), '3');
  await later.page.getByRole('button', { name: 'Take out: Saw 11' }).click();
  assert.deepEqual(await names(later.page), ['Fence']);
  await later.page.getByRole('button', { name: 'Empty and forget me' }).click();
  await later.page.getByText('we have forgotten it').waitFor();
  await seen(later.page, 'forgotten');
  assert.deepEqual(await later.context.cookies(), []);
  await later.context.close();
  // Whoever still has the old key finds nothing by it.
  const last = await open(kept);
  await last.page.goto(`${origin}/b/`);
  assert.deepEqual(await names(last.page), []);
  await last.page.getByText('Your basket is empty.').waitFor();
  await seen(last.page, 'empty');
  await last.context.close();
}

/** Nothing stands beyond the edge of the screen, and all that is pressed is
 * large enough for a finger. (Playwright's own script runs also where the page
 * may run none.) */
async function fits(page: Page, what: string) {
  const { wider, small } = await page.evaluate(() => ({
    wider: document.documentElement.scrollWidth - window.innerWidth,
    small: [
      ...document.querySelectorAll('a,button,select,input:not([type=hidden])'),
    ]
      .filter((one) => {
        const { width, height } = one.getBoundingClientRect();
        return width < 44 || Math.round(height) < 44;
      })
      .map((one) => one.textContent),
  }));
  assert.ok(wider <= 0, `${what}: ${String(wider)} points too wide`);
  assert.deepEqual(small, [], what);
}
/** So many pictures of the page are drawn, once they are scrolled to. */
async function loaded(page: Page, many: number): Promise<boolean> {
  const pictures = page.locator('img');
  const count = await pictures.count();
  for (let n = 0; n < count; n += 1)
    await pictures.nth(n).scrollIntoViewIfNeeded();
  await page.waitForLoadState('networkidle');
  const drawn = await pictures.evaluateAll(
    (all) =>
      all.filter((one) => (one as HTMLImageElement).naturalWidth > 0).length,
  );
  return count >= many && drawn === count;
}
