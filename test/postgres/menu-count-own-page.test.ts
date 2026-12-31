// postgres-suite: postgres-879 (estimate 110 s)
/**
 * MENU-COUNT-1 with PAGES-1 (BATCH-292): a page of the company's own stands in
 * the menu like any other entry, so it can say how many there are, to whoever
 * has it in their menu and to nobody else; and a press answered in place on such
 * a page brings the new number. The record types are made up.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { rememberCompany } from '../../apps/web/src/workspace-entry.js';
import {
  COMPANY,
  firstPageWorld,
  type FirstPageWorld,
} from '../helpers/first-page-world.js';
import { surface } from '../helpers/first-page-fixture.js';
import { clicksOn } from '../helpers/happened-world.js';
import { showCount } from '../helpers/menu-count-fixture.js';
import { field } from '../helpers/role-reads-fixture.js';
import { ownPageClicks } from '../helpers/own-page-clicks.js';
import {
  OFFICE,
  ownPageRelease,
  ROUND,
  YARD,
  yardPage,
} from '../helpers/own-page-world.js';

const ROUNDS = surface(`${ROUND}_list`);
let w: FirstPageWorld;
let app: Awaited<ReturnType<typeof startComposedApplication>>;
let clicks: Awaited<ReturnType<typeof clicksOn>>;
before(async () => {
  const release = ownPageRelease(
    yardPage,
    showCount(YARD, `card ${ROUNDS}`),
    showCount(ROUNDS, `card ${ROUNDS}`),
  );
  w = await firstPageWorld('menu-count-own-page', release);
  for (const name of ['North', 'South'])
    await w.made(ROUND, { name, leaves: '2026-12-12' });
  app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: release,
  });
  clicks = await clicksOn(app.baseUrl);
  clicks.page.setDefaultTimeout(15_000);
});
after(async () => {
  await clicks?.close();
  await app?.close();
});
const all = () => true;
/** The numbers as a page of this company asks them, or one of no company. */
const numbers = async (company: string | null = COMPANY) => {
  const response = await fetch(
    `${app.baseUrl}/?${new URLSearchParams({ menuCounts: '', ...(company && { company }) }).toString()}`,
    {
      headers: {
        cookie: 'northstar-demo-actor=buyer',
        'x-rain-menu-of': w.ben.principal,
      },
    },
  );
  const { counts } = (await response.json()) as {
    counts: Record<string, { text: string }>;
  };
  return Object.fromEntries(
    Object.entries(counts).map(([entry, { text }]) => [entry, text]),
  );
};

test('a page of the company’s own says its number to who has it in their menu, and to nobody else', async () => {
  await w.holdsOnly(w.ben, { key: OFFICE, may: all });
  assert.deepEqual(await numbers(), { [YARD]: '2', [ROUNDS]: '2' });
  // The same rights without a role of the page: the list keeps its number, and
  // nothing tells that there is a page.
  await w.holdsOnly(w.ben, { key: 'nobody', may: all });
  assert.deepEqual(
    await numbers(),
    { [ROUNDS]: '2' },
    'a page not in the menu',
  );
  // The page is theirs, what it counts is not.
  await w.holdsOnly(w.ben, {
    key: OFFICE,
    may: (id) => !id.includes(ROUND),
  });
  assert.deepEqual(await numbers(), {});
});

test('who changes company is told nothing of a page of the company before, on a page of no company either', async () => {
  const second = randomUUID();
  const made = await w.invokeAs(w.ana, 'legal_entity_create', {
    recordId: second,
    relations: {},
    values: {
      [field('legal_entity_name')]: 'Second company',
      [field('legal_entity_code')]: 'SECOND',
      [field('legal_entity_is_default')]: false,
      [field('legal_entity_status')]:
        'northstar.app:option.legal_entity_status_active',
    },
  });
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  await w.holdsOnly(
    w.ben,
    { key: OFFICE, may: all, in: COMPANY },
    { key: 'nobody', may: all, in: second },
  );
  // As another window of theirs does, which asks for no numbers itself.
  const worksIn = async (company: string) => {
    await app.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=buyer' } },
      (view) => Promise.resolve(rememberCompany(view, company)),
    );
    return numbers(null);
  };
  assert.ok(Object.hasOwn(await worksIn(COMPANY), YARD), 'no number at all');
  assert.ok(
    !Object.hasOwn(await worksIn(second), YARD),
    'the number of a page of the company before',
  );
});

test('COMPANY-2: with a second company the first page, and a list of a made-up type, open in the main one for who has chosen none', async () => {
  // Ana has opened no page of this program yet, and has two companies now.
  const opens = async (path: string) => {
    const { status, headers } = await fetch(app.baseUrl + path, {
      headers: { cookie: 'northstar-demo-actor=manager' },
      redirect: 'manual',
    });
    const to = new URL(headers.get('location') ?? '/', app.baseUrl);
    return {
      status,
      companies: [...to.searchParams.values()].filter((one) =>
        /^[0-9a-f-]{36}$/u.test(one),
      ),
    };
  };
  const inTheMainOne = { status: 303, companies: [COMPANY] };
  assert.deepEqual(await opens('/'), inTheMainOne);
  assert.deepEqual(
    await opens(`/?surface=northstar.app:surface.${ROUND}_list`),
    inTheMainOne,
  );
  const page = await fetch(app.baseUrl, {
    headers: { cookie: 'northstar-demo-actor=manager' },
  });
  assert.equal(page.status, 200);
  assert.doesNotMatch(await page.text(), /Legal entity required/u);
});

test('a press answered in place on such a page brings the new number', async () => {
  await w.holdsOnly(w.ben, { key: OFFICE, may: all });
  const on = ownPageClicks(app.baseUrl, clicks);
  const { page } = clicks;
  await on.signIn('buyer');
  await on.open(on.yard());
  const beside = (text: string) =>
    page
      .locator(`.sidebar a[data-nav-id="${YARD}"] [data-menu-count]`)
      .locator('[aria-hidden]', { hasText: text })
      .waitFor({ state: 'attached' });
  await beside('2');
  await page.evaluate(() => {
    document.documentElement.dataset.same = 'page';
  });
  await page.locator('a[data-own-open]', { hasText: /^New rounds$/u }).click();
  await on.beside().getByLabel('Name', { exact: false }).first().fill('East');
  await on.beside().getByRole('button', { name: 'Save' }).click();
  await on.row('East').waitFor();
  await beside('3');
  assert.equal(
    await page.evaluate(() => document.documentElement.dataset.same),
    'page',
    'the page was opened anew',
  );
});
