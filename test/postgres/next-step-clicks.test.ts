// postgres-suite: postgres-903 (estimate 240 s)
/**
 * NEXT-STEP-1 by clicking, in a real browser on the running application: a
 * company says what comes next at each stage of a round, a person presses it,
 * stands on the paper it made, and the company takes it back. Rounds and their
 * papers are types a company made; no runtime code knows them.
 */
import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  COMPANY,
  firstPageWorld,
  ROUND,
  type FirstPageWorld,
} from '../helpers/first-page-world.js';
import { surface } from '../helpers/first-page-fixture.js';
import { clicksOn } from '../helpers/happened-world.js';
import { ROUND_PAGE, YARD_WITH_PAPERS } from '../helpers/next-step-design.js';
import { roleReadsRelease } from '../helpers/role-reads-fixture.js';

const release = roleReadsRelease(...YARD_WITH_PAPERS);
let w: FirstPageWorld;
let app: Awaited<ReturnType<typeof startComposedApplication>>;
let clicks: Awaited<ReturnType<typeof clicksOn>>;
let round: string;
before(async () => {
  w = await firstPageWorld('next-step-clicks', release);
  round = await w.made(ROUND, { name: 'North round' });
  app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: release,
  });
  clicks = await clicksOn(app.baseUrl);
  clicks.page.setDefaultTimeout(20_000);
  await clicks.page
    .context()
    .addCookies([
      { name: 'northstar-demo-actor', value: 'manager', url: app.baseUrl },
    ]);
});
after(async () => {
  await clicks?.close();
  await app?.close();
});

const next = () => clicks.page.locator('.composition-progression-next');
const openRound = () =>
  clicks.page.goto(
    `${app.baseUrl}/?surface=${ROUND_PAGE}&record=${round}&northstar.app:parameter.${ROUND}_get_legal_entity_scope=${COMPANY}`,
  );
const shot = async (name: string) => {
  if (process.env.SHOTS)
    await clicks.page.screenshot({
      path: `${process.env.SHOTS}/${name}.png`,
      fullPage: true,
    });
};
/** Customize, "Looks and rules", the page of a round. */
const openLooks = async () => {
  const { page } = clicks;
  await page.goto(`${app.baseUrl}/?customize`);
  await page.locator('select[name="looks"]').selectOption(ROUND_PAGE);
  await page.getByRole('button', { name: 'Choose its looks' }).click();
  await page.getByRole('heading', { name: 'What comes next' }).waitFor();
};
const publish = async (says: readonly RegExp[]) => {
  const { page } = clicks;
  await page.waitForLoadState('load', { timeout: 180_000 });
  const read = await page.locator('main').innerText();
  for (const words of says) assert.match(read, words);
  for (const step of ['Approve', 'Activate now']) {
    await page
      .getByRole('button', { name: step, exact: true })
      .first()
      .click({ timeout: 180_000 });
    await page.waitForLoadState('load', { timeout: 180_000 });
  }
};
/** The stage that is stored, whatever page is open. */
const stageNow = async () => {
  const { rows } = await w.admin.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM platform.trust_business_change_documents WHERE record_id = $1`,
    [round],
  );
  return rows[0]!.n === '1' ? 'Loading' : 'moved on';
};
const stageOf = async () =>
  (
    await clicks.page.locator('.composition-business-status').innerText()
  ).trim();

test('a company says what comes next at each stage, and the approver reads it', async () => {
  const { page } = clicks;
  await openRound();
  assert.equal(await next().count(), 0, 'nothing was said, nothing is sure');
  await openLooks();
  const choose = (label: string, option: string) =>
    page
      .getByRole('combobox', { name: label, exact: true })
      .selectOption({ label: option });
  await choose(
    'Next step at Loading',
    'Send off (from its list, for this one)',
  );
  await choose('Else, at Loading, choice 2', 'Leave');
  await choose('Next step at On the road', 'Write the paper');
  await choose('Next step at Back', 'Nothing comes next');
  await shot('form');
  await page
    .locator('form[data-next-steps]')
    .getByRole('button', { name: 'Draft change' })
    .click();
  await publish([
    /the next step at Loading is Send off, else Leave, whichever a person may press first/u,
    /the next step at Back is none/u,
  ]);
});

test('the button of a list is pressed from the page of one record, which is ticked', async () => {
  const { page } = clicks;
  await openRound();
  await shot('loading');
  const link = next().getByRole('button', { name: 'Next action: Send off' });
  await link.click();
  await page.waitForLoadState('load');
  const read = await page.locator('main').innerText();
  assert.match(read, /North round/u);
  assert.equal(await stageNow(), 'Loading', 'it was only read');
  await shot('ticked');
  await page
    .getByRole('button', { name: /Send off/u })
    .last()
    .click();
  await page.waitForLoadState('load');
  await openRound();
  assert.equal(await stageOf(), 'On the road');
  await next().getByRole('button', { name: 'Next action: Write the paper' });
  await shot('on-the-road');
});

test('without the choice the person stays and finds the way to what was made', async () => {
  const { page } = clicks;
  await openRound();
  await next()
    .getByRole('button', { name: 'Next action: Write the paper' })
    .click();
  await page.getByRole('button', { name: 'Review Write the paper' }).click();
  await page
    .getByRole('button', { name: 'Confirm Write the paper', exact: true })
    .click();
  const way = page.locator('[data-task-made]');
  await way.waitFor();
  assert.equal(await way.innerText(), 'Open Round papers: North round');
  await shot('stays');
  await way.click();
  await page.waitForURL(/custom_round_papers_detail/u);
});

test('with it the person stands on the record the button made', async () => {
  const { page } = clicks;
  await openLooks();
  await page.getByLabel('Go to what it made, after Write the paper').check();
  await page
    .locator('form', { has: page.locator('input[name="look"][value="page"]') })
    .getByRole('button', { name: 'Draft change' })
    .click();
  await publish([
    /the button Write the paper leads to the record it made, where it made exactly one/u,
  ]);
  await openRound();
  await next()
    .getByRole('button', { name: 'Next action: Write the paper' })
    .click();
  await page.getByRole('button', { name: 'Review Write the paper' }).click();
  await page
    .getByRole('button', { name: 'Confirm Write the paper', exact: true })
    .click();
  await page.waitForURL(/custom_round_papers_detail/u);
  await page.getByRole('heading', { name: 'North round' }).first().waitFor();
  await shot('made');
});

test('nothing is marked where the company says so, and it is taken back on the live design', async () => {
  const { page } = clicks;
  await openRound();
  await page.locator('summary[aria-label="More record actions"]').click();
  await page.getByRole('button', { name: 'Return', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm Return' }).click();
  await page.waitForLoadState('load');
  await openRound();
  assert.equal(await stageOf(), 'Back');
  assert.equal(await next().count(), 0);
  await openLooks();
  for (const stage of ['Loading', 'On the road', 'Back'])
    await page
      .getByRole('combobox', { name: `Next step at ${stage}`, exact: true })
      .selectOption({ label: 'As the page works it out' });
  await page
    .getByRole('combobox', { name: 'Else, at Loading, choice 2', exact: true })
    .selectOption('');
  await page
    .locator('form[data-next-steps]')
    .getByRole('button', { name: 'Draft change' })
    .click();
  await publish([/the next step at Loading is as standard again/u]);
  await openLooks();
  assert.equal(
    await page
      .getByRole('combobox', { name: 'Next step at Back', exact: true })
      .inputValue(),
    '',
  );
  assert.ok(surface(`${ROUND}_list`));
});
