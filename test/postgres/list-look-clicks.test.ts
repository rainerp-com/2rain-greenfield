// postgres-suite: postgres-730 (estimate 90 s)
/**
 * LIST-LOOK-1 by looking: views as wide as their names on a page of the
 * company's own, a list with more columns than fit, and one button for one
 * act. The record type is made up; no code names it.
 */
import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  COMPANY,
  firstPageWorld,
  type FirstPageWorld,
} from '../helpers/first-page-world.js';
import { surface } from '../helpers/first-page-fixture.js';
import { clicksOn } from '../helpers/happened-world.js';
import {
  KILN,
  listLookRelease,
  LONG,
  THREE,
  VIEWS,
} from '../helpers/list-look-world.js';
import { ownPageClicks } from '../helpers/own-page-clicks.js';
import { OFFICE } from '../helpers/own-page-world.js';

let w: FirstPageWorld;
let app: Awaited<ReturnType<typeof startComposedApplication>>;
let clicks: Awaited<ReturnType<typeof clicksOn>>;
let on: ReturnType<typeof ownPageClicks>;
const three = `/?${new URLSearchParams({ own: THREE, company: COMPANY }).toString()}`;
const list = `/?${new URLSearchParams({ surface: surface(`${KILN}_list`) }).toString()}`;

before(async () => {
  const release = listLookRelease();
  w = await firstPageWorld('list-look-clicks', release);
  await w.made(KILN, {
    name: 'Load 1 of the long kiln',
    fired_on: '2026-12-01',
    glaze: 'Celadon over iron slip',
    shelf_plan: 'Three shelves, tall at the back',
    pieces: '42',
    highest_heat: '1280',
    hours_held: '3',
    opened_on: '2026-12-03',
    potter: 'Invented Person',
    clay_body: 'Stoneware, coarse',
    what_was_seen: 'Two small cracks near the door',
  });
  await w.holdsOnly(w.ben, { key: OFFICE, may: () => true });
  app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: release,
  });
  clicks = await clicksOn(app.baseUrl);
  clicks.page.setDefaultTimeout(15_000);
  on = ownPageClicks(app.baseUrl, clicks);
  await on.signIn('buyer');
});
after(async () => {
  await clicks?.close();
  await app?.close();
});

const tabs = () =>
  clicks.page.locator('.list-views').first().locator('a.list-view');
/** The place of every view, and whether its words fit in it. */
const drawn = () =>
  tabs().evaluateAll((all) =>
    all.map((one) => {
      const { left, right } = one.getBoundingClientRect();
      return {
        left: Math.round(left),
        right: Math.round(right),
        fits: one.scrollWidth <= one.clientWidth,
      };
    }),
  );
const sideways = () =>
  clicks.page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );

test('views are as wide as their names, on the list and on a page over several lists', async () => {
  const { page } = clicks;
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const widths: number[][] = [];
    for (const address of [three, list]) {
      await page.goto(app.baseUrl + address);
      const all = await drawn();
      assert.equal(all.length, VIEWS.length + 1);
      all.forEach((one, i) => {
        assert.ok(one.fits, `view ${String(i)} at ${String(width)} is cut`);
        if (i) assert.ok(one.left >= all[i - 1]!.right, 'two views overlap');
      });
      widths.push(all.map(({ left, right }) => right - left));
      assert.equal(await sideways(), 0, `the page itself scrolls: ${address}`);
    }
    widths[0]!.forEach((one, i) =>
      assert.ok(Math.abs(one - widths[1]![i]!) <= 2, 'the two ways differ'),
    );
  }
  // On a phone the view that is open stands in sight.
  await page.goto(app.baseUrl + list);
  const last = tabs().last();
  await page.goto(app.baseUrl + (await last.getAttribute('href'))!);
  const { left, right } = (await drawn()).at(-1)!;
  assert.ok(left >= 0 && right <= 390, 'the open view is out of sight');
});

test('a list wider than its card says so, and is turned by a key', async () => {
  const { page } = clicks;
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const address of [three, list]) {
    await page.goto(app.baseUrl + address);
    const table = page.locator('[data-declared-list]').first();
    const stage = table.locator('tbody .status-pill').first();
    const seen = () =>
      stage.evaluate((one) => {
        const box = one.closest('.data-table-wrap')!.getBoundingClientRect();
        const { left, right } = one.getBoundingClientRect();
        return left >= box.left && right <= box.right;
      });
    assert.equal(await seen(), false);
    const more = table.getByRole('button', { name: /More columns/u });
    await more.focus();
    for (let n = 0; n < 6 && !(await seen()); n += 1) {
      await page.keyboard.press('Enter');
      await page.waitForTimeout(100);
    }
    assert.ok(await seen(), 'the last column is not reached');
    await table.getByRole('button', { name: /First columns/u }).click();
    await more.waitFor();
  }
  // Another view is read into the page: its table has the button too.
  await page.goto(app.baseUrl + three);
  await page.locator('[data-own-ready]').waitFor();
  await tabs().filter({ hasText: LONG }).click();
  await tabs()
    .filter({ hasText: LONG })
    .and(page.locator('[aria-current]'))
    .waitFor();
  await page.getByRole('button', { name: /More columns/u }).waitFor();
  // What fits has no button, and a phone shows cards.
  assert.equal(await page.locator('[data-more-columns]:visible').count(), 1);
  await page.setViewportSize({ width: 390, height: 900 });
  await page
    .getByRole('button', { name: /More columns/u })
    .waitFor({ state: 'hidden' });
});

test('one button for one act, and it does not say many where it makes one', async () => {
  const { page } = clicks;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(app.baseUrl + three);
  const news = () =>
    page
      .locator('main a.primary-action')
      .evaluateAll((all) => all.map((one) => one.textContent));
  // The page's own button; the lists it says nothing of keep theirs.
  assert.deepEqual(await news(), [
    'New: Kiln loads',
    'New',
    'New',
    'New: Machines',
  ]);
  await page.goto(app.baseUrl + list);
  assert.deepEqual(await news(), ['New']);
});
