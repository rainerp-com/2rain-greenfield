// postgres-suite: postgres-427 (estimate 161 s)
/**
 * FIRST-PAGE-1 by clicking, in a real browser on the running application: the
 * company makes a page and a day in Customize, a technician meets their page
 * on a phone, and nobody meets what is not theirs to see.
 */
import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  MACHINE,
  PART,
  firstPageWorld,
  firstPageRelease,
  JOB,
  OFFICE,
  TECHNICIAN,
  technicianMay,
  type FirstPageWorld,
} from '../helpers/first-page-world.js';
import { clicksOn } from '../helpers/happened-world.js';

let w: FirstPageWorld;
let app: Awaited<ReturnType<typeof startComposedApplication>>;
let clicks: Awaited<ReturnType<typeof clicksOn>>;
before(async () => {
  w = await firstPageWorld('first-page-clicks');
  await w.made(MACHINE, { name: 'Loader' });
  const job = (name: string, promised: string, technician: string) =>
    w.made(JOB, { name, value: '1', promised }, { technician });
  await job('Pump of Ben', '2026-12-07', w.ben.worker);
  await job('Gate of Ben', '2026-12-10', w.ben.worker);
  await job('Fence of Ana', '2026-12-01', w.ana.worker);
  await w.round('North round', '2026-12-07');
  app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: firstPageRelease(),
  });
  clicks = await clicksOn(app.baseUrl);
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
const html = async (path = '/') => {
  const response = await clicks.page
    .context()
    .request.get(app.baseUrl + path, { maxRedirects: 0 });
  return {
    status: response.status(),
    text: await response.text(),
    to: response.headers().location,
  };
};
/** Where `/` leads whoever has no page: Today, with its company. */
const TODAY_IN_ITS_COMPANY =
  /^\/\?northstar\.app%3Aparameter\.on_hand_legal_entity_id=/u;
const part = (key: string) =>
  clicks.page.locator(`[data-first-page-part="${key}"]`);

test('a technician meets their page on a phone: their jobs, what is late, a new job', async () => {
  const { o, page } = clicks;
  await w.holdsOnly(w.ben, { key: TECHNICIAN, may: technicianMay });
  await signIn('buyer');
  await page.setViewportSize({ width: 390, height: 844 });
  await o.visit(app.baseUrl);
  assert.equal(await page.locator('main h1').innerText(), 'Technician');
  assert.equal(await page.locator('[data-first-page-choice]').count(), 0);
  // Two of the three jobs are this person's; one of them is late.
  assert.match(await part(PART.jobs).innerText(), /Jobs\s+2/u);
  assert.match(
    await part(PART.late).innerText(),
    /Late, Late\s+1\s+Not everything is shown to you/u,
  );
  assert.match(await part(PART.jobsList).innerText(), /Pump of Ben/u);
  // Each value has its name beside it, though the heads are not on a phone.
  assert.match(
    await part(PART.jobsList)
      .locator('td', { hasText: 'Open' })
      .first()
      .evaluate((cell) => getComputedStyle(cell, '::before').content),
    /Status/u,
  );
  const sent = await page.content();
  assert.doesNotMatch(sent, /Fence of Ana|North round/u);
  // Nothing on the page is wider than the phone.
  assert.ok(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
    'the page scrolls sideways',
  );
  assert.deepEqual(
    await page
      .locator('main [data-first-page-part]')
      .evaluateAll((all) =>
        all.map((one) => one.getAttribute('data-first-page-part')),
      ),
    [PART.late, PART.jobs, PART.jobsList, PART.newJob],
  );
  await part(PART.late).click();
  await page.waitForLoadState('load');
  const listed = async () =>
    (await page.locator('main table tbody').innerText()).replace(/\s+/gu, ' ');
  assert.match(await listed(), /Pump of Ben.*Dec 7, 2026.*\b3\b/u);
  assert.doesNotMatch(await listed(), /Gate of Ben/u);
  // Something else can be late too, and it is not said what.
  assert.equal(await page.locator('[data-list-partly]').count(), 1);
  await page.getByRole('link', { name: /^Due today/u }).click();
  await page.waitForLoadState('load');
  assert.match(await listed(), /Gate of Ben.*Dec 10, 2026/u);
  assert.doesNotMatch(await listed(), /Pump of Ben/u);
  assert.doesNotMatch(await page.content(), /Fence of Ana|North round/u);
  assert.ok(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
    'Late scrolls sideways',
  );
  await page
    .getByRole('link', { name: /Gate of Ben/u })
    .first()
    .click();
  await page.waitForLoadState('load');
  assert.match(await o.text(), /Gate of Ben/u);
  await o.visit(app.baseUrl);
  await part(PART.newJob).click();
  await page.waitForLoadState('load');
  await o.fill('Name', 'Made from the first page');
  await o.fill('Value', '5');
  await page.setViewportSize({ width: 1280, height: 900 });
});

test('a right taken away takes its part off the page, not even its name is left', async () => {
  const { o, page } = clicks;
  await signIn('buyer');
  await w.holdsOnly(w.ben, { key: TECHNICIAN, may: technicianMay });
  await o.visit(`${app.baseUrl}/?home=${TECHNICIAN}&company=${COMPANY}`);
  assert.equal(await part(PART.jobs).count(), 1);
  await w.holdsOnly(w.ben, {
    key: TECHNICIAN,
    may: (id) => technicianMay(id) && !/custom_jobs/u.test(id),
  });
  // Every part of the page was about jobs: Today opens, as without a page.
  const { to, text } = await html();
  assert.doesNotMatch(text, /data-first-page/u);
  assert.match(to ?? '', TODAY_IN_ITS_COMPANY);
  await w.holdsOnly(w.ben, {
    key: TECHNICIAN,
    may: (id) => technicianMay(id) && !/custom_jobs_create/u.test(id),
  });
  await o.visit(app.baseUrl);
  assert.equal(await part(PART.jobs).count(), 1);
  assert.equal(
    await part(PART.newJob).count(),
    0,
    'a button is shown to whoever may not press it',
  );
  assert.doesNotMatch(
    await page.locator('main').innerHTML(),
    /New: Jobs|New jobs/u,
  );
});

test('two roles: both pages are named, one press changes, and the last one opens again', async () => {
  const { o, page } = clicks;
  const all = () => true;
  await w.holdsOnly(
    w.ben,
    { key: TECHNICIAN, may: technicianMay },
    { key: OFFICE, may: all },
  );
  await o.visit(`${app.baseUrl}/?home=${OFFICE}`);
  assert.equal(await page.locator('main h1').innerText(), 'Office');
  const choice = page.locator('[data-first-page-choice]');
  assert.deepEqual(await choice.locator('a').allInnerTexts(), [
    'Office',
    'Technician',
  ]);
  assert.match(await part(PART.roundsList).innerText(), /North round/u);
  assert.match(await part(PART.machines).innerText(), /Machines\s+1/u);
  // SCREENS-UPGRADE-1: a report with a chart is drawn there, under its name.
  const drawn = page.locator('section[data-first-page-part^="report "]');
  assert.match(await drawn.locator('h2').innerText(), /^Rounds by day$/u);
  assert.ok((await drawn.locator('[data-chart-bar]').count()) > 0);
  // The report opens in the page's company.
  await page.getByRole('link', { name: 'Rounds by day' }).first().click();
  await page.waitForLoadState('load');
  assert.match(await o.text(), /Rounds by day/u);
  assert.doesNotMatch(await o.text(), /not available/u);
  await o.visit(app.baseUrl);
  await choice.getByRole('link', { name: 'Technician' }).click();
  await page.waitForLoadState('load');
  assert.equal(await page.locator('main h1').innerText(), 'Technician');
  await o.visit(app.baseUrl);
  assert.equal(await page.locator('main h1').innerText(), 'Technician');
  // A page of a role they do not have is not opened by its address.
  await w.holdsOnly(w.ben, {
    key: OFFICE,
    may: (id) => !/custom_rounds/u.test(id),
  });
  await o.visit(`${app.baseUrl}/?home=${TECHNICIAN}`);
  assert.equal(await page.locator('main h1').innerText(), 'Office');
  assert.deepEqual(
    await page
      .locator('main [data-first-page-part]')
      .evaluateAll((shown) =>
        shown.map((one) => one.getAttribute('data-first-page-part')),
      ),
    [PART.machines, PART.late],
  );
  assert.doesNotMatch(
    await page.locator('main').innerHTML(),
    /Rounds|custom_rounds/u,
  );
});

test('who has no page opens Today exactly as before', async () => {
  await signIn('manager');
  // With two companies Today asks which one, until one was chosen.
  const today = `/?surface=${NS}:surface.inventory_today`;
  assert.equal((await html()).status, (await html(today)).status);
  assert.doesNotMatch((await html()).text, /data-first-page/u);
  const chosen = `${today}&${NS}:parameter.on_hand_legal_entity_id=${COMPANY}`;
  assert.equal((await html(chosen)).status, 200);
  const first = await html();
  assert.equal(first.status, 303);
  assert.match(first.to ?? '', TODAY_IN_ITS_COMPANY);
  const page = await html(first.to);
  assert.equal(page.status, 200);
  assert.match(page.text, /<title>Today · /u);
  assert.doesNotMatch(page.text, /data-first-page/u);
  // A company that is not theirs is refused, a role that is not named ignored.
  await signIn('buyer');
  assert.equal(
    (await html('/?home=office&company=00000000-0000-4000-8000-000000000000'))
      .status,
    422,
  );
});

test('the company says by when, and makes a page, in Customize', async () => {
  const { o, page } = clicks;
  await signIn('manager');
  const open = async (legend: string, on: string | RegExp) => {
    await page.goto(`${app.baseUrl}/?customize`);
    const form = page.locator('form', {
      has: page.locator('input[name="changeKind"]'),
      hasText: legend,
    });
    const label = (await form.locator('option').allInnerTexts()).find((text) =>
      typeof on === 'string' ? text === on : on.test(text),
    );
    assert.ok(label, `${legend} does not offer ${String(on)}`);
    await form.locator('select[name="offer"]').selectOption({ label });
    await form.getByRole('button', { name: 'Continue' }).click();
    await page.waitForLoadState('load');
  };
  const publish = async (says: RegExp) => {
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
  // Three working days instead of two.
  await open('When a stage is late', /^Rounds \(now: /u);
  await page.locator('select[name="state"]').selectOption({ label: 'Loading' });
  await page.locator('input[name="days"]').fill('3');
  for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'])
    await page.getByLabel(day, { exact: true }).check();
  await publish(
    /Loading: 3 working days after it began \(Monday, Tuesday, Wednesday, Thursday, Friday\)\. Before: Loading: 2 working days/u,
  );
  // The office's page now starts with what is late; the form shows it as it is.
  await open(
    'A page of your own, or the first of a role',
    'Office (has a page now)',
  );
  const place = (n: number) =>
    page.locator(`select[name="parts:${String(n)}"]`);
  assert.equal(await place(1).inputValue(), PART.newRound);
  await place(1).selectOption(PART.late);
  await place(2).selectOption(PART.roundsList);
  await place(3).selectOption('');
  await place(4).selectOption('');
  await place(5).selectOption('');
  await publish(
    /Who has the role “Office” first meets this page, in this order: 1\. Number of records: Late, Late; 2\. List: Rounds\./u,
  );
  await w.holdsOnly(w.ben, { key: OFFICE, may: () => true });
  await signIn('buyer');
  await o.visit(app.baseUrl);
  assert.deepEqual(
    await page
      .locator('main [data-first-page-part]')
      .evaluateAll((all) =>
        all.map((one) => one.getAttribute('data-first-page-part')),
      ),
    [PART.late, PART.roundsList],
  );
  // Monday 7 and three working days: Thursday 10, so it is due today.
  await part(PART.late).click();
  await page.waitForLoadState('load');
  await page.getByRole('link', { name: /^Due today/u }).click();
  await page.waitForLoadState('load');
  assert.match(
    (await page.locator('main table tbody').innerText()).replace(/\s+/gu, ' '),
    /North round.*Dec 10, 2026/u,
  );
});
