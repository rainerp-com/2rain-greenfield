// postgres-suite: postgres-154 (estimate 246 s)
/**
 * MENU-COUNT-1 by clicking, in a real browser on the running application: a
 * company puts a number beside an entry of its menu, changes it and takes it
 * off in Customize, and it keeps itself fresh while somebody looks.
 */
import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  COMPANY,
  firstPageRelease,
  firstPageWorld,
  JOB,
  MACHINE,
  OFFICE,
  type FirstPageWorld,
} from '../helpers/first-page-world.js';
import { clicksOn } from '../helpers/happened-world.js';
import { JOBS, MACHINES } from '../helpers/menu-count-fixture.js';

let w: FirstPageWorld;
let app: Awaited<ReturnType<typeof startComposedApplication>>;
let clicks: Awaited<ReturnType<typeof clicksOn>>;
const asked: number[] = [];
let marked = 0;
const here = `/?surface=${MACHINES}&northstar.app:parameter.${MACHINE}_list_legal_entity_scope=${COMPANY}`;
before(async () => {
  w = await firstPageWorld('menu-count-clicks');
  await w.made(MACHINE, { name: 'Loader' });
  for (const name of ['Pump', 'Gate', 'Fence'])
    await w.made(JOB, { name, value: '1' });
  app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: firstPageRelease(),
  });
  clicks = await clicksOn(app.baseUrl);
  clicks.page.on('request', (request) => {
    if (!request.url().includes('menuCounts')) return;
    asked.push(1);
    // Asked by the clock, it is no sign that somebody is there: the sign-in
    // takes a GET without this mark for no activity, and ends when it is due.
    if (request.method() !== 'GET' || 'x-rain-fragment' in request.headers())
      marked += 1;
  });
});
after(async () => {
  await clicks?.close();
  await app?.close();
});
const signIn = (actor: 'manager' | 'buyer') =>
  clicks.page
    .context()
    .addCookies([
      { name: 'northstar-demo-actor', value: actor, url: app.baseUrl },
    ]);
const beside = (entry: string) =>
  clicks.page.locator(`.sidebar a[data-nav-id="${entry}"] [data-menu-count]`);
/** What stands beside the entry, once it does. */
const said = async (entry: string, text: string) => {
  const number = beside(entry).locator('[aria-hidden]', { hasText: text });
  await number.waitFor({ state: 'attached', timeout: 15_000 });
  assert.equal(await number.textContent(), text);
};
const setNumber = async (
  entry: RegExp,
  fields: Record<string, { label: string } | ''>,
  says: RegExp,
) => {
  const { page } = clicks;
  await signIn('manager');
  await page.goto(`${app.baseUrl}/?customize`);
  const form = page.locator('form', {
    has: page.locator('input[name="changeKind"][value="declareMenuCount"]'),
  });
  assert.match(await form.innerText(), /Show how many in the menu/u);
  const label = (await form.locator('option').allInnerTexts()).find((text) =>
    entry.test(text),
  );
  assert.ok(label, String(entry));
  await form.locator('select[name="offer"]').selectOption({ label });
  await form.getByRole('button', { name: 'Continue' }).click();
  await page.waitForLoadState('load');
  for (const [name, choice] of Object.entries(fields))
    await page.locator(`select[name="${name}"]`).selectOption(choice);
  await page.getByRole('button', { name: 'Draft change' }).click();
  await page.waitForLoadState('load', { timeout: 180_000 });
  assert.match(await page.locator('body').innerText(), says);
  for (const step of ['Approve', 'Activate now']) {
    await page
      .getByRole('button', { name: step, exact: true })
      .first()
      .click({ timeout: 180_000 });
    await page.waitForLoadState('load', { timeout: 180_000 });
  }
};

test('a company puts a number beside an entry, and a person meets it after the page', async () => {
  const { page } = clicks;
  await w.holdsOnly(w.ben, { key: OFFICE, may: () => true });
  await setNumber(
    /^Machines$/u,
    { counts: { label: 'Jobs' } },
    /The menu shows beside “Machines” how many are in Jobs; when there are none it shows nothing\. Each person sees the number of what they may open themselves/u,
  );
  await signIn('buyer');
  await page.goto(app.baseUrl + here);
  await said(MACHINES, '3');
  const link = page.locator(`.sidebar a[data-nav-id="${MACHINES}"]`);
  assert.match(await link.innerText(), /Machines/u);
  assert.equal(await beside(MACHINES).getAttribute('title'), '3');
  assert.equal(await page.locator('[data-menu-count]').count(), 1);
  // The next page has it at once, and asks nobody.
  const before = asked.length;
  await page.goto(app.baseUrl + here);
  await said(MACHINES, '3');
  assert.equal(asked.length, before, 'a number a moment old was asked again');
});

test('it is asked again each minute while the page is in view, never behind it', async () => {
  const { page } = clicks;
  await page.clock.install();
  await page.goto(app.baseUrl + here);
  await said(MACHINES, '3');
  const from = asked.length;
  await w.made(JOB, { name: 'Shed', value: '1' });
  // As text: a function of this file would name helpers the page has not.
  const hide = (hidden: boolean) =>
    page.evaluate(
      `Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${String(hidden)} });
       document.dispatchEvent(new Event('visibilitychange'));`,
    );
  await hide(true);
  await page.clock.fastForward(300_000);
  assert.equal(asked.length, from, 'it asked behind the page');
  // What was asked is remembered for twenty seconds of the server's own time.
  const forgotten = () => new Promise((done) => setTimeout(done, 20_500));
  await forgotten();
  await hide(false);
  await said(MACHINES, '4');
  const back = asked.length;
  assert.equal(back, from + 1);
  await w.made(JOB, { name: 'Roof', value: '1' });
  await forgotten();
  await page.clock.fastForward(61_000);
  await said(MACHINES, '5');
  assert.equal(asked.length, back + 1);
  assert.equal(marked, 0, 'it keeps a sign-in open that nobody uses');
  // An answer that does not come takes the old number away.
  await page.route('**/*menuCounts*', (route) => route.abort());
  await page.clock.fastForward(61_000);
  await beside(MACHINES).waitFor({ state: 'detached', timeout: 15_000 });
  await page.unroute('**/*menuCounts*');
  await page.clock.fastForward(61_000);
  await said(MACHINES, '5');
  // Somebody else signs in, in another window: their numbers, which would be
  // the same here, do not come to this page; its own come back with Ben.
  await signIn('manager');
  await page.clock.fastForward(61_000);
  await beside(MACHINES).waitFor({ state: 'detached', timeout: 15_000 });
  await signIn('buyer');
  await page.clock.fastForward(61_000);
  await said(MACHINES, '5');
});

test('after the own press the number is the new one', async () => {
  const { o, page } = clicks;
  await page.goto(app.baseUrl + here);
  await said(MACHINES, '5');
  await page.goto(
    `${app.baseUrl}/?surface=northstar.app:surface.${JOB}_form&northstar.app:parameter.${JOB}_get_legal_entity_scope=${COMPANY}`,
  );
  await o.fill('Name', 'Made by Ben');
  await o.fill('Value', '5');
  await o.fill('Line 1 what', 'Dig');
  await o.fill('Line 1 hours', '1');
  await page
    .getByRole('button', { name: /^(?:Create|Save)/u })
    .first()
    .click();
  await page.waitForLoadState('load');
  await said(MACHINES, '6');
});

test('after an act of the assistant the number is the new one at once', async () => {
  const { page } = clicks;
  await page.goto(app.baseUrl + here);
  await said(MACHINES, '6');
  // The assistant works beside the page, so no press of this browser says so.
  await w.made(JOB, { name: 'Made by the assistant', value: '1' });
  const from = asked.length;
  // What the talk tells the page when an answer names a change.
  await page.evaluate(() =>
    document.dispatchEvent(new Event('northstar-changed')),
  );
  await said(MACHINES, '7');
  assert.equal(asked.length, from + 1);
});

test('the company changes it, and takes it off', async () => {
  const { page } = clicks;
  await setNumber(
    /^Machines \(has a number now\)$/u,
    { counts: { label: 'Rounds' }, zero: { label: 'Show 0' } },
    /beside “Machines” how many are in Rounds, also when there are none \(0\)/u,
  );
  await signIn('buyer');
  await page.goto(app.baseUrl + here);
  await said(MACHINES, '0');
  await setNumber(
    /^Machines \(has a number now\)$/u,
    { counts: '', zero: '' },
    /The menu no longer shows a number beside “Machines”/u,
  );
  await signIn('buyer');
  await page.goto(app.baseUrl + here);
  assert.equal(await page.locator('nav[data-menu-counts]').count(), 0);
  assert.equal(await page.locator('[data-menu-count]').count(), 0);
  assert.ok(await page.locator(`[data-nav-id="${JOBS}"]`).count());
});
