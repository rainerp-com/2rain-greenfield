// postgres-suite: postgres-817 (estimate 290 s)
/**
 * PAGES-1 by clicking: what is asked before it is lost, whose answer counts,
 * what happens when a reading fails, and the page on a phone and by keyboard.
 * The record types are made up; no code names them.
 */
import assert from 'node:assert/strict';
import test, { after, afterEach, before } from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { renderScanAnswer } from '../../apps/web/src/surface-launcher.js';
import { scriptedModel } from '../../packages/operations-agent/src/index.js';
import {
  firstPageWorld,
  type FirstPageWorld,
} from '../helpers/first-page-world.js';
import { clicksOn } from '../helpers/happened-world.js';
import { ownPageClicks } from '../helpers/own-page-clicks.js';
import {
  OFFICE,
  ownPageRelease,
  ROUND,
  twoLists,
} from '../helpers/own-page-world.js';

let w: FirstPageWorld;
let app: Awaited<ReturnType<typeof startComposedApplication>>;
let clicks: Awaited<ReturnType<typeof clicksOn>>;
before(async () => {
  const release = ownPageRelease(twoLists);
  w = await firstPageWorld('own-pages-clicks', release);
  for (let n = 1; n <= 7; n += 1)
    await w.made(ROUND, { name: `Round ${String(n)}`, leaves: '2026-12-12' });
  app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: release,
    assistantModel: () =>
      Promise.resolve(
        scriptedModel(
          [1, 2].map(() => (conversation) => {
            asked = conversation;
            return { text: 'Good day.' };
          }),
        ),
      ),
  });
  await w.holdsOnly(w.ben, { key: OFFICE, may: () => true });
  clicks = await clicksOn(app.baseUrl);
  clicks.page.setDefaultTimeout(15_000);
  on = ownPageClicks(app.baseUrl, clicks);
  await on.signIn('buyer');
});
after(async () => {
  await clicks?.close();
  await app?.close();
});
// No test leaves its network to the next.
afterEach(() => clicks.page.unrouteAll({ behavior: 'ignoreErrors' }));
let on: ReturnType<typeof ownPageClicks>;
/** What the scripted assistant was given last. */
let asked: unknown;

test('back-leaves-in-one-press, also after steps inside the panel', async () => {
  const { page } = clicks;
  await page.goto(`${app.baseUrl}/?recordApprovals`);
  const before = page.url();
  await on.open(on.yard());
  await on.row('Round 1').locator('a.record-link').click();
  await on.beside().getByRole('heading', { name: 'Round 1' }).first().waitFor();
  await on.beside().getByRole('link', { name: 'Edit', exact: true }).click();
  await on.beside().getByRole('button', { name: 'Save' }).waitFor();
  await on.beside().getByRole('link', { name: 'Cancel' }).click();
  await on
    .beside()
    .getByRole('button', { name: 'Save' })
    .waitFor({ state: 'detached' });
  await page.goBack();
  assert.equal(page.url(), before);
});

test('a sent link opens the page with its record, in the page’s own company', async () => {
  const { page } = clicks;
  await on.open(on.yard());
  await on.row('Round 1').locator('a.record-link').click();
  await on.beside().getByRole('heading', { name: 'Round 1' }).first().waitFor();
  const link = page.url();
  assert.match(link, /show=/u);
  await page.goto('about:blank');
  await page.goto(link);
  await page.locator('[data-own-ready]').waitFor();
  await on.beside().getByRole('heading', { name: 'Round 1' }).first().waitFor();
  // To somebody without a role of the page it gives nothing.
  await on.signIn('manager');
  await page.goto(link);
  assert.match(await page.locator('main').innerText(), /Page not found/u);
  assert.equal(await page.locator('iframe').count(), 0);
  await on.signIn('buyer');
});

test('by keyboard: a row, its question, Esc in turn, and back to the button', async () => {
  const { page } = clicks;
  await on.open(on.yard());
  const button = on
    .row('Round 1')
    .getByRole('button', { name: /^Set the day/u });
  await button.focus();
  await page.keyboard.press('Enter');
  const dialog = on.beside().locator('dialog[open]');
  await dialog.locator('input:visible').first().waitFor();
  // The question first, then the panel.
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' }).catch(() => undefined);
  assert.equal(await on.beside().locator('dialog[open]').count(), 0);
  assert.ok(await on.panel().isVisible());
  await page.keyboard.press('Escape');
  await on.panel().waitFor({ state: 'hidden' });
  assert.match(
    (await page.evaluate(() =>
      document.activeElement?.getAttribute('aria-label'),
    )) ?? '',
    /^Set the day, Round 1$/u,
  );
  // What the panel and the page are called is said.
  assert.equal(
    await on.panel().getAttribute('aria-label'),
    'What is open beside the page',
  );
  assert.equal(await page.locator('[data-own-status][role=status]').count(), 1);
});

test('what is typed is asked about before it goes: Close, another row, a form’s Esc', async () => {
  const { page } = clicks;
  await on.open(on.yard());
  await on.row('Round 2').getByRole('link', { name: /^Edit/u }).click();
  const name = on.beside().getByLabel('Name', { exact: false }).first();
  await name.fill('Round 2 half');
  const ask = page.locator('dialog.own-ask');
  await page.locator('[data-own-close]').click();
  assert.match(await ask.innerText(), /Discard what you typed\?/u);
  await ask.getByRole('button', { name: 'Keep it' }).click();
  assert.equal(await name.inputValue(), 'Round 2 half');
  await on.row('Round 3').locator('a.record-link').click();
  await ask.getByRole('button', { name: 'Keep it' }).click();
  assert.equal(await name.inputValue(), 'Round 2 half');
  await on.row('Round 3').locator('a.record-link').click();
  await ask.getByRole('button', { name: 'Discard' }).click();
  await on.beside().getByRole('heading', { name: 'Round 3' }).first().waitFor();
  await page.locator('[data-own-close]').click();
  await on.panel().waitFor({ state: 'hidden' });
  assert.equal(await on.row('Round 2').count(), 1);
});

test('a scan on the page takes nobody away from what is typed beside it', async () => {
  const { page } = clicks;
  await on.open(on.yard());
  await on.row('Round 2').getByRole('link', { name: /^Edit/u }).click();
  const name = on.beside().getByLabel('Name', { exact: false }).first();
  await name.fill('Round 2 half');
  const there = page.url();
  const record = on.row('Round 3').locator('a.record-link');
  const href = (await record.getAttribute('href'))!;
  // The one code of a record whose page the scan would open.
  await page.route(/[?&]scanned=/u, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: renderScanAnswer(
        [{ entityId: ROUND, recordId: ROUND, href, label: 'Round 3' }],
        false,
      ),
    }),
  );
  // The page around the panel has the focus; the scanner types there.
  await page.locator('#own-page-title').focus();
  await page.keyboard.type('R-0003');
  await page.keyboard.press('Enter');
  const said = page.locator('[data-scan-said]');
  await said.getByText('Round 3 has no place on this form.').waitFor();
  assert.equal(page.url(), there);
  assert.equal(await name.inputValue(), 'Round 2 half');
});

test('new-record-from-the-page, and a value typed in a row', async () => {
  const { page } = clicks;
  await on.open(on.yard());
  await page.locator('a[data-own-open]', { hasText: /^New rounds$/u }).click();
  await on.beside().getByRole('heading', { name: /^New/u }).first().waitFor();
  await on
    .beside()
    .getByLabel('Name', { exact: false })
    .first()
    .fill('Round 8');
  await on.beside().getByRole('button', { name: 'Save' }).click();
  await on.row('Round 8').waitFor();
  assert.equal(await on.count('Rounds'), 8);
  await page.locator('[data-own-close]').click();
  await on.panel().waitFor({ state: 'hidden' });
  await on.lists().first().getByRole('link', { name: 'Edit rows' }).click();
  await on.row('Round 8').waitFor();
  await on
    .lists()
    .first()
    .locator('tr', { hasText: 'Round 8' })
    .getByRole('link', { name: /^Edit Leaves/u })
    .click();
  const typed = on.lists().first().locator('tr[data-row-typing]');
  await typed.locator('input[type=date]').fill('2026-12-30');
  // A tile would take the row away: it is asked about.
  await on.tile('Rounds, In the yard').click();
  await page
    .locator('dialog.own-ask')
    .getByRole('button', { name: 'Keep it' })
    .click();
  assert.equal(
    await typed.locator('input[type=date]').inputValue(),
    '2026-12-30',
  );
  await typed.getByRole('button', { name: /^Save/u }).click();
  await on.lists().first().getByText('Dec 30, 2026').waitFor();
  // The list came back to the page and not into the panel, and no address says
  // that rows are typed in.
  assert.ok(await on.panel().isHidden());
  assert.doesNotMatch(page.url(), /typing/u);
  await on.lists().first().getByRole('link', { name: 'Done editing' }).click();
  await on.lists().first().getByRole('link', { name: 'Edit rows' }).waitFor();
});

test('two quick presses: the first one’s answer is not lost without a question', async () => {
  const { page } = clicks;
  await on.open(on.yard());
  let go: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (go = resolve));
  let sent = 0;
  await on
    .row('Round 1')
    .getByRole('button', { name: /^Set the day/u })
    .click();
  const dialog = on.beside().locator('dialog[open]');
  await dialog.locator('input:visible').first().fill('2026-12-28');
  await page.waitForTimeout(900);
  await page.route(/custom_rounds_detail/u, async (route) => {
    if (route.request().method() === 'POST') {
      sent += 1;
      if (sent === 1) await held;
    }
    await route.continue();
  });
  await dialog.getByRole('button', { name: 'Set the day' }).click();
  await on
    .row('Round 2')
    .getByRole('button', { name: /^Set the day/u })
    .click();
  const ask = page.locator('dialog.own-ask');
  assert.match(await ask.innerText(), /The last press is not finished/u);
  await ask.getByRole('button', { name: 'Wait' }).click();
  go();
  await on.row('Round 1').getByText('Dec 28, 2026').waitFor();
  assert.equal(sent, 1);
  await page.unroute(/custom_rounds_detail/u);
  // Now the other row goes on without a question.
  await on
    .row('Round 2')
    .getByRole('button', { name: /^Set the day/u })
    .click();
  await on
    .beside()
    .locator('dialog[open]')
    .getByText('Round 2')
    .first()
    .waitFor();
  await page.keyboard.press('Escape');
});

/** Answers to the next presses on the list, made up here: a page in the frame
 * with these words, or a file. */
const answersNext = async (
  record: string,
  bodies: readonly { readonly html?: string; readonly file?: string }[],
  sentTo = /custom_rounds_list/u,
) => {
  let at = 0;
  await clicks.page.route(sentTo, async (route) => {
    const next = bodies[at];
    if (route.request().method() !== 'POST' || !next) return route.continue();
    at += 1;
    if (next.file)
      return route.fulfill({
        status: 200,
        headers: {
          'content-type': 'text/csv',
          'content-disposition': 'attachment; filename="rounds.csv"',
        },
        body: next.file,
      });
    const real = await route.fetch({
      url: record,
      method: 'GET',
      postData: '',
      headers: {
        cookie: 'northstar-demo-actor=buyer',
        'sec-fetch-dest': 'iframe',
        'sec-fetch-site': 'same-origin',
      },
    });
    return route.fulfill({
      response: real,
      body: (await real.text()).replace(
        /(<main[^>]*>).*(<\/main>)/su,
        (_, open: string, close: string) => open + next.html! + close,
      ),
    });
  });
};
const readingsOf = () => {
  const marks: string[] = [];
  clicks.page.on('request', (request) => {
    if (request.resourceType() === 'fetch' && request.url().includes('own='))
      marks.push(request.headers()['x-rain-fragment'] ?? 'none');
  });
  return marks;
};

test('a press that goes on in parts is read again once, at its end', async () => {
  const { page } = clicks;
  await on.open(on.yard());
  const record = new URL(
    (await on.row('Round 1').locator('a.record-link').getAttribute('href'))!,
    app.baseUrl,
  ).href;
  const again = `<p>Working</p><form method="post" action="/?surface=${encodeURIComponent('northstar.app:surface.custom_rounds_list')}" data-step-go-on><button>Go on</button></form>`;
  await answersNext(record, [
    { html: again },
    { html: again },
    { html: '<h1>All of it is done</h1>' },
  ]);
  const readings = readingsOf();
  await on.row('Round 1').locator('input[type=checkbox]').check();
  await on.lists().first().getByRole('button', { name: 'Send off' }).click();
  await on.beside().getByText('Working').waitFor();
  assert.deepEqual(readings, [], 'it was read while the press went on');
  // Another press meanwhile is asked about.
  await on
    .row('Round 2')
    .getByRole('button', { name: /^Set the day/u })
    .click();
  const ask = page.locator('dialog.own-ask');
  assert.match(await ask.innerText(), /The last press is not finished/u);
  await ask.getByRole('button', { name: 'Wait' }).click();
  await on.beside().getByText('All of it is done').waitFor();
  await page.waitForTimeout(600);
  assert.deepEqual(readings, ['none']);
  await page.unroute(/custom_rounds_list/u);
});

test('a file: the page is read again after a pause, and nobody is blocked', async () => {
  const { page } = clicks;
  await on.open(on.yard());
  const readings = readingsOf();
  await answersNext('', [{ file: 'Name\r\nRound 1' }]);
  await on.row('Round 1').locator('input[type=checkbox]').check();
  const saved = page.waitForEvent('download');
  await on.lists().first().getByRole('button', { name: 'Send off' }).click();
  await saved;
  await page.waitForTimeout(3600);
  // A file never says that it arrived: the page is read again all the same, and
  // the next press is a question and no lock.
  assert.deepEqual(readings, ['none']);
  assert.ok(await on.panel().isHidden());
  await on.lists().first().getByRole('button', { name: 'Send off' }).click();
  await page
    .locator('dialog.own-ask')
    .getByRole('button', { name: 'Go on anyway' })
    .click();
  await on
    .beside()
    .getByRole('button', { name: /^Confirm: Send off/u })
    .waitFor();
  await page.unroute(/custom_rounds_list/u);
});

test('newest-reading-wins, and filters-keep-the-session', async () => {
  const { page } = clicks;
  await on.open(on.yard());
  const marks: (string | undefined)[] = [];
  let first = true;
  await page.route(/own=/u, async (route) => {
    if (route.request().resourceType() !== 'fetch') return route.continue();
    marks.push(route.request().headers()['x-rain-fragment']);
    if (first) {
      first = false;
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    return route.continue().catch(() => undefined);
  });
  const search = on.lists().first().locator('input[name=q]');
  await search.fill('Round 1');
  await search.press('Enter');
  await search.fill('Round 2');
  await search.press('Enter');
  await on.lists().first().getByText('1 matching record').waitFor();
  await page.waitForTimeout(1800);
  assert.equal(await on.row('Round 2').count(), 1);
  assert.equal(await on.row('Round 1').count(), 0);
  // What a person pressed counts as work; the reading after a press does not.
  assert.deepEqual(marks, ['task', 'task']);
  await on.setTheDay('Round 2', '2026-12-27');
  await on.row('Round 2').getByText('Dec 27, 2026').waitFor();
  assert.ok(marks.length > 2);
  assert.ok(marks.slice(2).every((mark) => mark === undefined));
  await page.unroute(/own=/u);
});

/** Presses "Set the day" of a row, with an answer that is held back. */
const pressHeld = async (name: string, day: string) => {
  const { page } = clicks;
  let go: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (go = resolve));
  await on.setTheDay(name, day, async () => {
    // The question may still be working out what it says.
    await page.waitForTimeout(900);
    await page.route(/custom_rounds_detail/u, async (route) => {
      if (route.request().method() === 'POST') await held;
      await route.continue().catch(() => undefined);
    });
  });
  return async () => {
    go();
    await Promise.resolve();
  };
};

test('a filter pressed while a press is answered is kept', async () => {
  const { page } = clicks;
  await on.open(on.yard());
  const go = await pressHeld('Round 2', '2026-12-25');
  let slow = true;
  await page.route(/own=/u, async (route) => {
    if (route.request().resourceType() !== 'fetch') return route.continue();
    if (slow) {
      slow = false;
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }
    return route.continue().catch(() => undefined);
  });
  const search = on.lists().first().locator('input[name=q]');
  await search.fill('Round 2');
  await search.press('Enter');
  // The answer comes first, and the page is read again for it.
  await go();
  await on.row('Round 2').getByText('Dec 25, 2026').waitFor();
  assert.equal(await on.row('Round 1').count(), 0, 'the filter was lost');
  await page.waitForTimeout(2800);
  assert.equal(await on.row('Round 1').count(), 0);
  assert.equal(await on.lists().first().locator('tbody tr').count(), 1);
  assert.match(decodeURIComponent(page.url()), /q=Round/u);
  await page.unroute(/custom_rounds_detail/u);
  await page.unroute(/own=/u);
});

test('an answer that is lost on the way: look whether it was done', async () => {
  const { page } = clicks;
  await on.open(on.yard());
  await page.route(/custom_rounds_list/u, (route) =>
    route.request().method() === 'POST' ? route.abort() : route.continue(),
  );
  const readings = readingsOf();
  await on.row('Round 4').locator('input[type=checkbox]').check();
  await on.lists().first().getByRole('button', { name: 'Send off' }).click();
  await on
    .panel()
    .getByText(
      'The answer to the last press did not arrive. Look whether it was done.',
    )
    .waitFor();
  assert.deepEqual(readings, ['none']);
  assert.equal(await on.row('Round 4').count(), 1);
  // One that is answered in place says so itself, beside what was typed.
  let before = 0;
  await on.setTheDay('Round 4', '2026-12-24', async () => {
    await page.waitForTimeout(900);
    before = readings.length;
    await page.route(/custom_rounds_detail/u, (route) =>
      route.request().method() === 'POST' ? route.abort() : route.continue(),
    );
  });
  await on.beside().locator('[data-task-transport-error]:visible').waitFor();
  await page.waitForTimeout(600);
  assert.equal(readings.length, before + 1);
});

test('a step that asks once more keeps what was typed from being lost unasked', async () => {
  const { page } = clicks;
  await on.open(on.yard());
  const record = new URL(
    (await on.row('Round 5').locator('a.record-link').getAttribute('href'))!,
    app.baseUrl,
  ).href;
  await on.row('Round 5').getByRole('link', { name: /^Edit/u }).click();
  const name = on.beside().getByLabel('Name', { exact: false }).first();
  await name.fill('Round 5 half');
  const sentTo = /custom_rounds_/u;
  await answersNext(
    record,
    [
      {
        html: '<section data-confirmation-step="once"><h1>Confirm the save</h1><form method="post"><button>Confirm</button></form></section>',
      },
    ],
    sentTo,
  );
  await on.beside().getByRole('button', { name: 'Save' }).click();
  await on
    .beside()
    .getByRole('heading', { name: 'Confirm the save' })
    .waitFor();
  await page.locator('[data-own-close]').click();
  const ask = page.locator('dialog.own-ask');
  assert.match(await ask.innerText(), /Discard what you typed\?/u);
  await ask.getByRole('button', { name: 'Discard' }).click();
  await on.panel().waitFor({ state: 'hidden' });
  await page.unroute(sentTo);
  // The same where the step is answered in place.
  await on.setTheDay('Round 5', '2026-12-22', async () => {
    await page.waitForTimeout(900);
    await page.route(/custom_rounds_detail/u, (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({
            headers: {
              'content-type': 'text/html; charset=utf-8',
              'x-rain-fragment': 'fragment',
            },
            body: '<!doctype html><section id="record-task-region"><section data-task-prepared><h2>Look at it once more</h2></section></section>',
          })
        : route.continue(),
    );
  });
  await on.beside().getByText('Look at it once more').waitFor();
  await page.waitForTimeout(300);
  await page.locator('[data-own-close]').click();
  assert.match(await ask.innerText(), /Discard what you typed\?/u);
  await ask.getByRole('button', { name: 'Discard' }).click();
  await on.panel().waitFor({ state: 'hidden' });
});

test('one-part-failed-the-rest-stands: it keeps what it showed, with a line of its own', async () => {
  const { page } = clicks;
  await on.open(on.yard());
  await page.route(/own=/u, async (route) => {
    if (route.request().resourceType() !== 'fetch') return route.continue();
    const real = await route.fetch();
    const html = (await real.text()).replace(
      /<section (?=data-own-place="[^"]+"[^>]*data-own-list)/u,
      '<section data-own-failed ',
    );
    return route.fulfill({ response: real, body: html });
  });
  await on.setTheDay('Round 3', '2026-12-26');
  await on.lists().first().locator('[data-own-stale]').waitFor();
  assert.match(
    await on.lists().first().locator('[data-own-stale]').innerText(),
    /could not be read again just now\. It shows what was read before/u,
  );
  assert.equal(await on.row('Round 3').count(), 1);
  await on.row('Round 3', 1).getByText('Dec 26, 2026').waitFor();
  await page.unroute(/own=/u);
});

test('signed out, or refused: the panel says so and the press is not repeated', async () => {
  const { page } = clicks;
  await on.open(on.yard());
  // The address of the page names the record beside it too.
  const record = (url: URL) =>
    url.searchParams.get('surface')?.endsWith('custom_rounds_detail') === true;
  const whole = (url: URL) => url.searchParams.has('own');
  const refuse = (match: (url: URL) => boolean) =>
    page.route(match, (route) =>
      route.fulfill({
        status: 403,
        headers: {
          'content-security-policy':
            "default-src 'none'; frame-ancestors 'none'",
        },
        body: '',
      }),
    );
  await refuse(record);
  await on.row('Round 1').locator('a.record-link').click();
  await on.panel().getByText('This cannot be shown here.').waitFor();
  assert.match(
    (await on
      .panel()
      .locator('[data-own-panel-status] a')
      .getAttribute('href')) ?? '',
    /custom_rounds_detail/u,
  );
  await refuse(whole);
  await on
    .row('Round 1')
    .getByRole('button', { name: /^Set the day/u })
    .click();
  await on
    .panel()
    .getByText(
      'You are signed out. Sign in, then look whether the last press was done.',
    )
    .waitFor();
  // The page itself still shows what it had.
  assert.equal(await on.row('Round 1').count(), 1);
  await page.unroute(record);
  await page.unroute(whole);
});

test('a link out of the record opens the whole window, and a list of the page shuts the panel', async () => {
  const { page } = clicks;
  await on.open(on.yard());
  await on.row('Round 1').locator('a.record-link').click();
  await on.beside().getByRole('heading', { name: 'Round 1' }).first().waitFor();
  await on
    .beside()
    .locator('a', { hasText: /^Rounds$/u })
    .first()
    .click();
  await on.panel().waitFor({ state: 'hidden' });
  assert.match(page.url(), /own=/u);
  assert.doesNotMatch(page.url(), /show=/u);
});

test('Display is remembered for each list, and for the list’s own page', async () => {
  const { page } = clicks;
  await on.open(on.yard());
  const display = on.lists().first().locator('details[data-list-display]');
  await display.locator('summary').click();
  await display.getByLabel('Show Leaves').uncheck();
  await display.getByRole('button', { name: 'Show', exact: true }).click();
  const head = (at: number) =>
    on.lists().nth(at).locator('thead').getByText('Leaves', { exact: false });
  await head(0).waitFor({ state: 'detached' });
  await on.open(on.yard());
  await head(0).waitFor({ state: 'detached' });
  assert.match(page.url(), /at\.list/u);
  assert.doesNotMatch(page.url(), /[?&]column=/u);
  await display.locator('summary').click();
  await display.locator('[data-list-display-reset]').click();
  await head(0).waitFor();
});

test('chat-change-shows-on-the-page', async () => {
  const { page } = clicks;
  await on.open(on.yard());
  const id = await w.made(ROUND, { name: 'From the chat' });
  assert.equal(await on.row('From the chat').count(), 0);
  await page.evaluate(() =>
    document.dispatchEvent(new Event('northstar-assistant-did')),
  );
  await on.row('From the chat').waitFor();
  await w.act(w.ana, ROUND, 'archive', id);
});

test('the assistant and the record take turns at that side, and a long address loses no conversation', async () => {
  const { page } = clicks;
  await on.open(on.yard());
  await on.row('Round 1').locator('a.record-link').click();
  await on.beside().getByRole('heading', { name: 'Round 1' }).first().waitFor();
  const chat = page.locator('[data-assistant-panel]');
  await page.locator('[data-assistant-toggle]').click();
  await chat.waitFor();
  assert.ok(await on.panel().isHidden());
  await page.getByRole('button', { name: 'Show what was open' }).click();
  await on.panel().waitFor();
  assert.ok(await chat.isHidden());
  // The record is as it was left.
  await on.beside().getByRole('heading', { name: 'Round 1' }).first().waitFor();
  await page.locator('[data-assistant-toggle]').click();
  await chat.locator('textarea').fill('Is anything late?');
  await chat.getByRole('button', { name: 'Send' }).click();
  await chat.getByText('Good day.').waitFor();
  assert.match(JSON.stringify(asked), /Is anything late/u);
  // An address longer than the assistant takes.
  for (const list of [0, 1]) {
    const box = on.lists().nth(list).locator('input[type=search]');
    await box.fill('%&/ '.repeat(59));
    await box.press('Enter');
    await on.lists().nth(list).locator('.own-narrowed').waitFor();
  }
  assert.ok(page.url().length > 2000, String(page.url().length));
  await page.reload();
  await page.locator('[data-own-ready]').waitFor();
  await chat.getByText('Good day.').waitFor();
  await page.waitForTimeout(700);
  assert.equal(await chat.getByText('Good day.').count(), 1);
  await chat.locator('textarea').fill('And now?');
  await chat.getByRole('button', { name: 'Send' }).click();
  await chat.getByText('Good day.').nth(1).waitFor();
  assert.match(JSON.stringify(asked), /Is anything late.*And now/su);
  await chat.getByRole('button', { name: 'Close the assistant' }).click();
});

test('on a phone the panel is the whole screen, and Back shuts it', async () => {
  const { page } = clicks;
  await page.setViewportSize({ width: 390, height: 844 });
  await on.open(on.yard());
  const fits = () =>
    page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    );
  assert.ok(await fits(), 'the page scrolls sideways');
  await on.row('Round 1').locator('a.record-link').click();
  await on.beside().getByRole('heading', { name: 'Round 1' }).first().waitFor();
  const box = await on.panel().boundingBox();
  assert.deepEqual([box?.x, box?.y, box?.width, box?.height], [0, 0, 390, 844]);
  await page.goBack();
  await on.panel().waitFor({ state: 'hidden' });
  assert.match(page.url(), /own=/u);
  assert.equal(await on.row('Round 1').count(), 1);
  await on.row('Round 1').locator('a.record-link').click();
  await on.beside().getByRole('heading', { name: 'Round 1' }).first().waitFor();
  await page.getByRole('button', { name: 'Back to the page' }).click();
  await on.panel().waitFor({ state: 'hidden' });
  // Back while a press has no answer yet: the page is read again a little
  // later, whatever became of that press.
  const go = await pressHeld('Round 1', '2026-12-23');
  await page.goBack();
  await on.panel().waitFor({ state: 'hidden' });
  const late = await w.made(ROUND, { name: 'Done meanwhile' });
  assert.equal(await on.row('Done meanwhile').count(), 0);
  await on.row('Done meanwhile').waitFor();
  assert.ok(await on.panel().isHidden());
  await go();
  await page.unroute(/custom_rounds_detail/u);
  await w.act(w.ana, ROUND, 'archive', late);
  await page.setViewportSize({ width: 1280, height: 900 });
});
