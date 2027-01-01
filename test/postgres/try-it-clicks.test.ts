// postgres-suite: postgres-703 (estimate 75 s)
/**
 * OUTSIDE-1-B1 by clicking: a person asks on a page of the company's own, with
 * our script and without any. The record types are made up; no code names them.
 */
import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { freeQuestionId } from '../../packages/canonical-model/src/booking-free-question.js';
import { COMPANY } from '../agent/agent-world.js';
import { clicksOn } from '../helpers/happened-world.js';
import { entity, roleReadsRelease } from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import {
  ASKS_PAGE,
  asksPage,
  OFFICE,
  SAID,
  TYPES,
  VORPAL,
  ZIBBET,
} from '../helpers/try-it-world.js';

let app: Awaited<ReturnType<typeof startComposedApplication>>;
let clicks: Awaited<ReturnType<typeof clicksOn>>;
before(async () => {
  const own = freeQuestionId(entity(ZIBBET));
  const other = freeQuestionId(entity(VORPAL));
  const release = roleReadsRelease(
    ...TYPES,
    asksPage({
      asks: [
        { question: own, title: 'Is a Zibbet free?', ...SAID, most: 1 },
        { question: other, ...SAID, most: 1 },
      ],
      parts: ['question 1', 'question 2'],
    }),
  );
  const w = await roleReadsWorldOf('try-it-clicks', release);
  await w.made(ZIBBET, { name: 'Amber' });
  await w.made(ZIBBET, { name: 'Birch' });
  await w.made(VORPAL, { name: 'Vorpal one' });
  await w.holdsOnly(w.ben, { key: OFFICE, may: () => true });
  app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: release,
  });
  clicks = await clicksOn(app.baseUrl);
  clicks.page.setDefaultTimeout(15_000);
  await clicks.page
    .context()
    .addCookies([
      { name: 'northstar-demo-actor', value: 'buyer', url: app.baseUrl },
    ]);
});
after(async () => {
  await clicks?.close();
  await app?.close();
});

const address = () =>
  `${app.baseUrl}/?${new URLSearchParams({ own: ASKS_PAGE, company: COMPANY }).toString()}`;

test('asked, answered beside what was asked, looked for, and asked again', async () => {
  const { page } = clicks;
  await page.goto(address());
  await page.locator('[data-own-ready]').waitFor();
  const part = page.locator('[data-own-try]').first();
  const other = page.locator('[data-own-try]').nth(1);
  const answers = part.locator('[data-try-answer]');
  // What the other question holds is not lost by asking this one.
  await other.getByLabel(/^From/u).fill('2027-07-12T09:00');
  await part.getByLabel(/^From/u).fill('2027-07-11T09:00');
  await part.getByLabel(/^Until/u).fill('2027-07-11T17:00');
  await part.getByLabel('Zibbets, line 1').selectOption({ label: 'Amber' });
  await part.getByRole('button', { name: 'Ask' }).click();
  await answers.first().waitFor();
  assert.match(
    await answers.first().innerText(),
    /^Yes, it is yours\s+Zibbets: Amber/u,
  );
  assert.equal(
    await other.getByLabel(/^From/u).inputValue(),
    '2027-07-12T09:00',
  );
  // A second line came with the answer; more than may be asked of one thing.
  await part.getByLabel('How many, line 1').fill('2');
  await part.getByLabel('Zibbets, line 2').selectOption({ label: 'Birch' });
  await part.getByRole('button', { name: 'Ask' }).click();
  await answers.nth(1).waitFor();
  assert.match(await answers.nth(0).innerText(), /^Ring the counter/u);
  assert.match(await answers.nth(1).innerText(), /^Yes, it is yours/u);
  await page.screenshot({
    fullPage: true,
  });
  // The address says it: a reload asks the same again.
  await page.reload();
  assert.equal(await answers.count(), 2);
  await part.getByRole('searchbox').fill('bir');
  await part.getByRole('button', { name: 'Search' }).click();
  await part.locator('[data-try-said]').waitFor({ state: 'detached' });
  const offered = await part
    .getByLabel('Zibbets, line 3')
    .locator('option')
    .allInnerTexts();
  assert.deepEqual(offered, ['Choose', 'Birch']);
  // What was chosen stays, whatever is looked for.
  assert.equal(
    await part
      .getByLabel('Zibbets, line 1')
      .locator('option:checked')
      .innerText(),
    'Amber',
  );
  // What is wrong is said at its box, and the keyboard finds the box.
  await part.getByLabel(/^Until/u).fill('2027-07-10T17:00');
  await part.getByRole('button', { name: 'Ask' }).click();
  const error = part.locator('[data-field-error]');
  await error.waitFor();
  assert.match(await error.innerText(), /“Until” comes after “From”\./u);
  assert.equal(
    await part.getByLabel(/^Until/u).getAttribute('aria-describedby'),
    await error.getAttribute('id'),
  );
});

test('it works without any script', async () => {
  const context = await clicks.page
    .context()
    .browser()!
    .newContext({ javaScriptEnabled: false });
  try {
    await context.addCookies([
      { name: 'northstar-demo-actor', value: 'buyer', url: app.baseUrl },
    ]);
    const page = await context.newPage();
    await page.goto(address());
    const part = page.locator('[data-own-try]').first();
    await part.getByLabel(/^From/u).fill('2027-07-11T09:00');
    await part.getByLabel(/^Until/u).fill('2027-07-11T17:00');
    await part.getByLabel('Zibbets, line 1').selectOption({ label: 'Birch' });
    await part.getByRole('button', { name: 'Ask' }).click();
    assert.match(
      await part.locator('[data-try-answer]').innerText(),
      /^Yes, it is yours\s+Zibbets: Birch/u,
    );
  } finally {
    await context.close();
  }
});
