// postgres-suite: postgres-702 (estimate 400 s)
/**
 * PAGES-1, done when: a company makes a page over a record type of its own by
 * talking, changes it three times, and a person of a role acts on five rows
 * without leaving it; then it is taken off by hand. Clicked in a real browser.
 */
import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  DRAFT_CUSTOMIZATION_TOOL,
} from '../../packages/customization/src/index.js';
import {
  firstPageWorld,
  type FirstPageWorld,
} from '../helpers/first-page-world.js';
import { clicksOn } from '../helpers/happened-world.js';
import { ownPageClicks } from '../helpers/own-page-clicks.js';
import {
  OFFICE,
  own,
  ownPageRelease,
  ROUND,
  YARD,
} from '../helpers/own-page-world.js';

let w: FirstPageWorld;
let app: Awaited<ReturnType<typeof startComposedApplication>>;
let clicks: Awaited<ReturnType<typeof clicksOn>>;
/** What the scripted model answers next. */
let answer: Record<string, unknown> | null = null;
before(async () => {
  const release = ownPageRelease();
  w = await firstPageWorld('own-pages-talk', release);
  for (let n = 1; n <= 7; n += 1)
    await w.made(ROUND, { name: `Round ${String(n)}`, leaves: '2026-12-12' });
  await w.made(ROUND, { name: 'Of the other' }, {}, w.ana, w.companyB);
  let turn = 0;
  app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: release,
    draftingProvider: () =>
      Promise.resolve({
        modelId: 'scripted',
        next: () => {
          turn += 1;
          return Promise.resolve({
            text: '',
            toolCalls: [
              turn % 2
                ? {
                    id: `c${String(turn)}`,
                    name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                    input: { kinds: ['declareFirstPage'] },
                  }
                : {
                    id: `c${String(turn)}`,
                    name: DRAFT_CUSTOMIZATION_TOOL,
                    input: answer,
                  },
            ],
          });
        },
      } as never),
  });
  await w.holdsOnly(w.ben, { key: OFFICE, may: () => true });
  clicks = await clicksOn(app.baseUrl);
  clicks.page.setDefaultTimeout(15_000);
  on = ownPageClicks(app.baseUrl, clicks);
});
after(async () => {
  await clicks?.close();
  await app?.close();
});

let on: ReturnType<typeof ownPageClicks>;
const publish = async (says: RegExp) => {
  const { page } = clicks;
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
const talk = async (
  words: string,
  member: Record<string, unknown>,
  says: RegExp,
) => {
  const { page } = clicks;
  await on.signIn('manager');
  answer = member;
  await page.goto(`${app.baseUrl}/?customize`);
  await page.locator('form[data-customize-form="ask"] textarea').fill(words);
  await page.getByRole('button', { name: 'Draft it' }).click();
  await publish(says);
  await on.signIn('buyer');
};
/** The parts a page can show, by the words the form has for them. */
const offered = async () => {
  const { page } = clicks;
  await on.signIn('manager');
  await page.goto(`${app.baseUrl}/?customize`);
  const form = page.locator('form', {
    has: page.locator('input[name="changeKind"][value="declareFirstPage"]'),
  });
  await form
    .locator('select[name="offer"]')
    .selectOption({ label: 'New page' });
  await form.getByRole('button', { name: 'Continue' }).click();
  await page.waitForLoadState('load');
  const options = await page
    .locator('select[name="parts:1"] option')
    .evaluateAll((all) =>
      all.map(
        (one) => [one.textContent, (one as HTMLOptionElement).value] as const,
      ),
    );
  return (label: string) => {
    const found = options.find(([text]) => text === label);
    assert.ok(found, `${label}: ${options.map(([text]) => text).join(' | ')}`);
    return found[1];
  };
};

test('own-page-by-talking: a page is made and changed three times, each seen by its role', async () => {
  const { page } = clicks;
  const part = await offered();
  const card = part('Number of records: Rounds');
  const inYard = part('Number of records: Rounds, In the yard');
  const list = part('List: Rounds');
  const second = part('List: Rounds, In the yard');
  const chart = part('Report: Rounds by stage');
  const fresh = part('Button: new rounds');
  await talk(
    'Give the office a page to work from: how many rounds there are, and the rounds',
    own({
      title: 'Yard',
      roles: [OFFICE],
      opensFirstFor: [OFFICE],
      parts: [card, list],
    }),
    /“Yard” is a page for “Office”\. It stands in the menu, above the groups\. It opens first for “Office”\. On it, in this order: 1\. Number of records: Rounds; 2\. List: Rounds\./u,
  );
  await on.open();
  assert.equal(await page.locator('main h1').innerText(), 'Yard');
  assert.equal(await on.count('Rounds'), 7);
  assert.equal(await on.lists().count(), 1);
  // One: more parts.
  await talk(
    'Add how many are still in the yard, the bars by stage and a button for a new round',
    own({ page: YARD, parts: [card, inYard, chart, list, fresh] }),
    /Before: “Yard” is a page for “Office”/u,
  );
  await on.open();
  assert.equal(await on.count('Rounds, In the yard'), 7);
  assert.equal(await page.locator('[data-chart-bar]').count(), 1);
  // Two: words, and another name.
  await talk(
    'Call it Yard today and say on top what comes first',
    own({
      page: YARD,
      title: 'Yard today',
      texts: ['# Today\nThe north gate shuts at five.'],
      parts: ['text 1', card, inYard, chart, list, fresh],
    }),
    /“Yard today” is a page for “Office”/u,
  );
  await on.open();
  assert.equal(await page.locator('main h1').innerText(), 'Yard today');
  assert.match(
    await on.ownPage().innerText(),
    /The north gate shuts at five\./u,
  );
  // Three: the same list a second time, by another view.
  await talk(
    'Put those still in the yard under it as a list of their own',
    own({
      page: YARD,
      parts: ['text 1', card, inYard, chart, list, second, fresh],
    }),
    /6\. List: Rounds, In the yard/u,
  );
  await on.open();
  assert.equal(await on.lists().count(), 2);
  assert.doesNotMatch(await on.ownPage().innerText(), /Of the other/u);
});

test('five rows are acted on without leaving the page; list, tiles and bars are right at once', async () => {
  const { page } = clicks;
  await page.setViewportSize({ width: 1500, height: 900 });
  // From somewhere else, so that Back has a place to go.
  await page.goto(`${app.baseUrl}/?recordApprovals`);
  const before = page.url();
  await page.locator('a[data-nav-id="northstar.app:page.custom_yard"]').click();
  await page.locator('[data-own-ready]').waitFor();
  const steps = await page.evaluate(() => history.length);
  const documents: string[] = [];
  page.on('request', (request) => {
    if (
      request.resourceType() === 'document' &&
      request.frame() === page.mainFrame()
    )
      documents.push(request.url());
  });
  // A tile filters the lists of the same list, and says so.
  await on.tile('Rounds, In the yard').click();
  await on.lists().first().locator('.own-narrowed').waitFor();
  assert.match(
    await on.lists().first().locator('.own-narrowed').innerText(),
    /In the yard/u,
  );
  await on.row('Round 6').locator('input[type=checkbox]').check();
  await page.evaluate(() => window.scrollTo(0, 260));
  for (const [name, day] of [
    ['Round 1', '2026-12-21'],
    ['Round 2', '2026-12-22'],
    ['Round 3', '2026-12-23'],
  ] as const) {
    await on.setTheDay(name, day);
    await on
      .row(name)
      .getByText(`Dec ${day.slice(-2)}, 2026`)
      .waitFor();
  }
  // What was ticked, filtered and scrolled to is as it was.
  assert.ok(
    await on.row('Round 6').locator('input[type=checkbox]').isChecked(),
  );
  assert.match(page.url(), /at\.list/u);
  assert.ok((await page.evaluate(() => window.scrollY)) > 100);
  await on.row('Round 6').locator('input[type=checkbox]').uncheck();
  // Two at once, by the bar under the ticked rows of this list alone: a tick in
  // the other list of the same record type stays there.
  await on.row('Round 4').locator('input[type=checkbox]').check();
  await on.row('Round 5').locator('input[type=checkbox]').check();
  await on.row('Round 7', 1).locator('input[type=checkbox]').check();
  await on.lists().first().getByRole('button', { name: 'Send off' }).click();
  await on
    .beside()
    .getByRole('button', { name: /^Confirm: Send off, 2 rows/u })
    .click();
  await on.beside().getByText('Done: 2 rows').waitFor();
  await on.row('Round 4').waitFor({ state: 'detached' });
  assert.equal(await on.count('Rounds, In the yard'), 5);
  assert.equal(await on.count('Rounds'), 7);
  assert.match(
    (await page.locator('.first-page-chart').innerText()).replace(/\s+/gu, ' '),
    /Loading 5 On the road 2/u,
  );
  assert.ok(
    await on.row('Round 7', 1).locator('input[type=checkbox]').isChecked(),
    'a tick of the other list was lost',
  );
  // And the other list sends its own.
  await on.lists().nth(1).getByRole('button', { name: 'Send off' }).click();
  await on.beside().getByText('Round 7').first().waitFor();
  assert.doesNotMatch(
    await on.beside().locator('main').innerText(),
    /Round [456]\b/u,
  );
  await page.locator('[data-own-close]').click();
  await on.panel().waitFor({ state: 'hidden' });
  // A bar.
  await page.getByRole('link', { name: 'On the road: 2' }).click();
  await on.row('Round 4').waitFor();
  assert.equal(await on.lists().first().locator('tbody tr').count(), 2);
  await on.lists().first().getByRole('link', { name: 'Show all' }).click();
  await on.row('Round 1').waitFor();
  assert.deepEqual(documents, [], 'the page was left');
  // back-leaves-in-one-press
  assert.equal(await page.evaluate(() => history.length), steps);
  await page.goBack();
  assert.equal(page.url(), before);
});

test('it is taken off by hand, and the role opens Today again', async () => {
  const { page } = clicks;
  await on.signIn('manager');
  await page.goto(`${app.baseUrl}/?customize`);
  const form = page.locator('form', {
    has: page.locator('input[name="changeKind"][value="declareFirstPage"]'),
  });
  await form
    .locator('select[name="offer"]')
    .selectOption({ label: '“Yard today”: change' });
  await form.getByRole('button', { name: 'Continue' }).click();
  await page.waitForLoadState('load');
  assert.equal(
    await page.locator('input[name="title"]').inputValue(),
    'Yard today',
  );
  assert.match(
    await page.locator('textarea[name="texts:1"]').inputValue(),
    /north gate/u,
  );
  await page.locator('textarea[name="texts:1"]').fill('');
  for (const select of await page.locator('select[name^="parts:"]').all())
    await select.selectOption('');
  await page.getByRole('button', { name: 'Draft change' }).click();
  await publish(/The page “Yard today” is taken off/u);
  await on.signIn('buyer');
  await page.goto(app.baseUrl + on.yard());
  assert.match(
    await page.locator('main').innerText(),
    /This page is not available/u,
  );
  await page.goto(app.baseUrl);
  assert.equal(await on.ownPage().count(), 0);
});
