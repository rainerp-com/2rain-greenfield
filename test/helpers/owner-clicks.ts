import type {
  CDPSession,
  Locator,
  Page,
  Request,
  Response,
} from '@playwright/test';
import assert from 'node:assert/strict';

/**
 * OWNER-JOURNEYS-4. The owner's own signed-in browser page, clicked the way
 * a person clicks: scripts and styles on, real navigation over HTTPS to the
 * running staff ERP, the session cookie the sign-in set, every control found
 * by the text a person reads (a sidebar entry, a button, a field label, an
 * offered option). Nothing here builds a request, sets a header, reads a
 * hidden id from the page or evaluates a string in it (the page's CSP
 * forbids that, and a test-made console error would hide a real one).
 *
 * `watch` fails the journey on any console error, page error, failed or
 * blocked resource, any answer with an error status (the page itself
 * included: no step of these journeys is answered by a refusal page), or a
 * request to another origin. While watching, the page keeps its own log of
 * every request it sends to the ERP (`takeRequests`, browser cache off so each
 * one reaches the server); the journey compares it one for one with the ERP
 * listener's log (`onErpRequest`, `assertBrowserOnly`).
 *
 * OWNER-JOURNEYS-4 (ruling 8b): a click that loads a page waits for that
 * page's own load, counted (navigation requests the page starts against the
 * load events it fires), never for "the next load event", which could be the
 * late load of a page a script started earlier (the editor repeats a choice
 * as a whole-page submit when the server asks for it). Each step first waits
 * until the page is settled: every started page load has loaded and no
 * script request is in flight. The last steps are kept (`trace`) so a failed
 * journey prints where it was.
 */
export type OwnerClicks = ReturnType<typeof ownerClicks>;

/** How long any one step may take (OWNER-JOURNEYS-4's limit). */
export const STEP_WAIT = 20_000;
/**
 * BATCH-250B (review R5): the one step measured to need more than STEP_WAIT
 * is Save draft on Customize (it compiles and stores the design: 8.1-25.0 s
 * on the lane's machine, every other step at most 11.2 s); only it passes
 * this limit.
 */
export const COMPILE_WAIT = 60_000;

export interface ShownPreview {
  readonly title: string;
  readonly summary: string;
  readonly columns: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

const escaped = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
/**
 * SMALL-CURES-1: a line as a choice calls it: its number, its item, its own
 * words, and where two read alike the record it belongs to. A person knows it
 * by its words; exactly one line that is offered has them.
 */
export const lineOf = (words: string) =>
  new RegExp('^Line \\d+ · (?:.* · )?' + escaped(words) + '(?: · .*)?$', 'u');
/** LINE-HOST-1: "Open line" alone in its cell. */
const ONLY_WAY_IN = 'a.line-open:only-child';
const exactly = (value: string) =>
  new RegExp('^\\s*' + escaped(value) + '\\s*$', 'u');
// A field label may carry the required asterisk after its text.
const text = (value: string | null | undefined) =>
  (value ?? '').replace(/\s+/gu, ' ').trim();

export function ownerClicks(
  page: Page,
  origin: string,
  /**
   * OWNER-JOURNEYS-5: the identity service's origin (Decisions), which the
   * owner's page may also open; its requests are not ERP requests.
   */
  identityOrigin?: string,
) {
  const problems: string[] = [];
  const main = page.locator('main').first();
  let watching = false;
  let devtools: CDPSession | undefined;
  const started = Date.now();
  const steps: string[] = [];
  const sent: string[] = [];
  // Page loads started and finished, and script requests in flight; these
  // listeners stay for the life of the page so no event is missed.
  let navigations = 0;
  let loads = 0;
  let scripted = 0;
  // Page loads the page itself asked for (a link, a form, a script's
  // submit), counted when it asks (CDP Page.frameRequestedNavigation),
  // before any request is on the network, plus those the driver starts by
  // address. A load the page has asked for and not finished is pending.
  let requested = 0;
  let addressed = 0;
  let step = 'before the first step';
  const pending = () => Math.max(requested + addressed, navigations);
  const inflight = new Set<Request>();
  page.on('request', (request) => {
    if (
      request.isNavigationRequest() &&
      request.frame() === page.mainFrame() &&
      !request.redirectedFrom()
    )
      navigations++;
    if (['fetch', 'xhr'].includes(request.resourceType())) {
      inflight.add(request);
      scripted++;
    }
  });
  page.on('requestfinished', (request) => inflight.delete(request));
  page.on('requestfailed', (request) => inflight.delete(request));
  page.on('load', () => loads++);
  const note = (what: string) => {
    if (!what.startsWith(' ')) step = what;
    steps.push(
      ((Date.now() - started) / 1000).toFixed(1) +
        's ' +
        what +
        ' (loads ' +
        String(loads) +
        '/' +
        String(pending()) +
        ', ' +
        page.url() +
        ')',
    );
    if (steps.length > 40) steps.shift();
  };
  // BATCH-250B (OWNER-JOURNEYS-5 review R5): every step waits at most
  // STEP_WAIT, as in OWNER-JOURNEYS-4; only Save draft on Customize passes
  // COMPILE_WAIT. The slowest steps are kept (`slowest`).
  const until = async (
    done: () => boolean | Promise<boolean>,
    what: string,
    limit = STEP_WAIT,
  ) => {
    for (const deadline = Date.now() + limit; !(await done());) {
      assert.ok(
        Date.now() < deadline,
        what + ' within ' + String(limit / 1000) + ' s',
      );
      await page.waitForTimeout(50);
    }
  };
  /** Every page load started has loaded; no script request is in flight. */
  const settled = (limit = STEP_WAIT) =>
    until(
      () => loads >= pending() && inflight.size === 0,
      'the page did not settle',
      limit,
    );
  const timed: { step: string; ms: number }[] = [];

  const onConsole = (message: { type(): string; text(): string }) => {
    if (message.type() === 'error')
      problems.push('console error: ' + message.text());
  };
  const onPageError = (error: Error) =>
    problems.push('page error: ' + error.message);
  // BATCH-250B (OWNER-JOURNEYS-4 addendum 11): during a fast pick only, a
  // search the editor drops because a newer one replaced it is expected.
  let fastStep = false;
  const aborted: string[] = [];
  // So is the request list's own background fetch of the Customize page
  // (a GET asking for text/html) when the owner leaves the page meanwhile:
  // the navigation cuts it, and nobody sees it (BATCH-250B).
  const listRefresh = (request: Request) =>
    request.method() === 'GET' && request.headers()['accept'] === 'text/html';
  // SIGN-HOSTED-PROOF-1: a generated file's own answer, read by its status
  // only (`generate`), which the browser drops with the page.
  const unread = new Set<Request>();
  const onFailed = (request: Request) => {
    if (unread.has(request)) return;
    if (
      request.failure()?.errorText === 'net::ERR_ABORTED' &&
      ['fetch', 'xhr'].includes(request.resourceType()) &&
      (fastStep || listRefresh(request))
    ) {
      const url = new URL(request.url());
      aborted.push(request.method() + ' ' + url.pathname + url.search);
      return;
    }
    problems.push(
      'blocked or failed: ' +
        request.method() +
        ' ' +
        request.resourceType() +
        ' ' +
        request.url() +
        ' ' +
        String(request.failure()?.errorText) +
        ' (during: ' +
        step +
        ')',
    );
  };
  const onRequest = (request: Request) => {
    const url = new URL(request.url());
    if (url.protocol === 'data:') return;
    if (url.origin === identityOrigin) return;
    if (url.origin !== origin)
      problems.push('request to another origin: ' + request.url());
    else sent.push(request.method() + ' ' + url.pathname + url.search);
  };
  const onResponse = (response: Response) => {
    // OWNER-JOURNEYS-4 (review M4, ruling 7): no exemption for the page
    // itself; a refusal page (4xx) or a server error fails the journey.
    if (response.status() >= 400)
      problems.push(
        'answered ' +
          String(response.status()) +
          ' (' +
          response.request().resourceType() +
          '): ' +
          response.url(),
      );
  };

  /**
   * The page load a click starts (form posts, links): a new navigation
   * request after the click, and its load (counted, ruling 8b).
   */
  const navigation = async (run: () => Promise<unknown>, limit = STEP_WAIT) => {
    await settled();
    const before = pending();
    const began = Date.now();
    await run();
    await until(
      () => pending() > before,
      'the click started no page load',
      limit,
    );
    await settled(limit);
    timed.push({ step, ms: Date.now() - began });
    note('  shows ' + (await heading()));
  };

  /** One visible, enabled control: a person cannot press anything else. */
  const one = async (found: Locator, what: string) => {
    assert.equal(
      await found.count(),
      1,
      'expected one ' + what + ' on ' + (await heading()),
    );
    assert.ok(await found.isVisible(), what + ' is hidden');
    assert.ok(await found.isEnabled(), what + ' is disabled');
    return found;
  };

  const heading = async () =>
    text(await page.locator('h1').first().textContent());

  /**
   * The control a person finds by `label`: its aria-label or <label for>,
   * else the <label> around it whose own words (without the control's
   * options and the required asterisk) are exactly `label`.
   */
  const fieldOf = async (label: string, within: Locator) => {
    for (const name of [label, label + ' *']) {
      const named = within.getByLabel(name, { exact: true });
      if ((await named.count()) === 1) return named;
    }
    const labels = within.locator('label');
    const shown = await labels.evaluateAll((all) =>
      all.map((element) => {
        const own = element.cloneNode(true) as HTMLElement;
        for (const inner of Array.from(
          own.querySelectorAll(
            'select, input, textarea, button, datalist, [aria-hidden="true"]',
          ),
        ))
          inner.remove();
        return (own.textContent ?? '')
          .replace(/\s+/gu, ' ')
          .replace(/\s*\*\s*$/u, '')
          .trim();
      }),
    );
    const matches = shown.flatMap((words, index) =>
      words === label ? [index] : [],
    );
    assert.equal(
      matches.length,
      1,
      'expected one label "' +
        label +
        '"; the page shows ' +
        JSON.stringify(shown),
    );
    return labels
      .nth(matches[0]!)
      .locator('input:not([type=hidden]), select, textarea');
  };

  /**
   * After a pick in a link field: the box shows the chosen name, is not busy
   * and the page is settled, twice in a row with no page load or script
   * request started between.
   */
  const keepChosen = async (label: string, option: string | RegExp) => {
    const chosen = main.getByRole('combobox', { name: label, exact: true });
    // A choice that moves priced lines is answered by the whole page
    // instead (the script repeats it as the ordinary submit). The box
    // shows the chosen name only once the choice is applied (the typed
    // words until then), so wait until it shows it, is not busy, and the
    // page is settled, twice in a row with no page load or script request
    // started between. The editor may keep its result list open while the
    // box has focus; the next step moves the focus on, as a person does.
    // (No key is pressed here: Escape would stop a page that is loading.)
    let steady = -1;
    for (let wait = 0; ; wait++) {
      const box = await chosen
        .evaluate((element) => ({
          value: (element as HTMLInputElement).value,
          expanded: element.getAttribute('aria-expanded'),
          busy: Boolean(element.closest('[aria-busy="true"]')),
          readOnly: (element as HTMLInputElement).readOnly,
        }))
        .catch(() => undefined);
      const landed =
        box !== undefined &&
        (typeof option === 'string'
          ? box.value === option
          : option.test(box.value)) &&
        !box.busy &&
        loads >= pending() &&
        inflight.size === 0;
      if (landed && steady === pending() + scripted) break;
      steady = landed ? pending() + scripted : -1;
      assert.ok(
        wait < 50,
        'the editor did not keep ' +
          option +
          ' for ' +
          label +
          ': ' +
          JSON.stringify({
            box,
            loads,
            pending: pending(),
            inflight: [...inflight].map((request) => request.url()),
          }),
      );
      await page.waitForTimeout(200);
    }
  };

  const api = {
    /** Start failing on console errors, failed resources, other origins. */
    async watch() {
      if (watching) return;
      watching = true;
      // The browser's own record of every response, including the ones a
      // page script started; a console "Failed to load resource" names no
      // address, this does.
      // Opened once for the page; it reports only while watching.
      if (!devtools) {
        devtools = await page.context().newCDPSession(page);
        await devtools.send('Network.enable');
        await devtools.send('Page.enable');
        const main = (await devtools.send('Page.getFrameTree')).frameTree.frame
          .id;
        devtools.on('Page.frameRequestedNavigation', (event) => {
          if (event.frameId === main) requested++;
        });
        // Every request the page makes reaches the ERP, so the two logs
        // (the page's and the listener's) can be compared one for one.
        await devtools.send('Network.setCacheDisabled', {
          cacheDisabled: true,
        });
        devtools.on('Network.responseReceived', (event) => {
          if (watching && event.response.status >= 400)
            problems.push(
              'answered ' +
                String(event.response.status) +
                ' (' +
                event.type +
                '): ' +
                event.response.url,
            );
        });
      }
      // Loads the page started by address while not watched (the identity
      // pages of the invitation) were never asked for by the page: count
      // them as addressed, so a load the page asks for now shows at once.
      await settled();
      addressed = navigations - requested;
      page.on('console', onConsole);
      page.on('pageerror', onPageError);
      page.on('requestfailed', onFailed);
      page.on('request', onRequest);
      page.on('response', onResponse);
    },
    /** Everything the browser reported so far; empty for a clean journey. */
    assertClean(where: string) {
      assert.deepEqual(problems, [], 'the browser reported problems ' + where);
    },
    problems: () => [...problems],
    /**
     * BOOKING-EDGES-1: a step that must be refused with a sentence. What the
     * browser reports of it is taken out only when every report is that 422,
     * and there has to be one.
     */
    async refused(run: () => Promise<void>) {
      const before = problems.length;
      await run();
      const reports = problems.splice(before);
      assert.ok(reports.length > 0, 'the step was not refused');
      for (const report of reports)
        assert.match(
          report,
          /^answered 422 |^console error: Failed to load resource: the server responded with a status of 422 /u,
        );
    },
    /** The ERP requests the page sent since the last call, as method + path. */
    takeRequests() {
      return sent.splice(0);
    },
    /** The `count` slowest page loads of the journey, step and seconds. */
    slowest(count = 8) {
      return [...timed]
        .sort((a, b) => b.ms - a.ms)
        .slice(0, count)
        .map((one) => (one.ms / 1000).toFixed(1) + 's ' + one.step);
    },
    /** The titles of every request line on Customize, as shown. */
    async requestTitles() {
      await settled();
      return (
        await main.locator('[data-review-request] > strong').allInnerTexts()
      ).map(text);
    },
    /** The last steps, with seconds, page loads and address, for a failure. */
    trace() {
      return [...steps, 'now at ' + page.url()];
    },
    stop() {
      page.off('console', onConsole);
      page.off('pageerror', onPageError);
      page.off('requestfailed', onFailed);
      page.off('request', onRequest);
      page.off('response', onResponse);
      watching = false;
    },
    async heading() {
      await settled();
      return heading();
    },
    /** The visible text of the page's main region. */
    async text() {
      await settled();
      return text(await main.innerText());
    },
    /** OWNER-COUNT-1: the words on every button a person can press. */
    async buttons() {
      await settled();
      return (
        await main.locator('button').filter({ visible: true }).allInnerTexts()
      ).map(text);
    },
    /** The record the address bar names (what a person can copy). */
    record() {
      const id = new URL(page.url()).searchParams.get('record');
      assert.ok(id, 'the page names no record: ' + page.url());
      return id;
    },

    /** The signed-in home page, as typed into the address bar. */
    async home() {
      note('home');
      await navigation(() => {
        addressed++;
        return page.goto(origin + '/');
      });
    },

    /**
     * OWNER-REPAIR-1: an address a person was handed (as an invitation link
     * is handed over), typed into the address bar of this page.
     */
    async visit(address: string) {
      note('visit ' + address);
      assert.equal(new URL(address).origin, origin, 'not this ERP: ' + address);
      await navigation(() => {
        addressed++;
        return page.goto(address);
      });
    },

    /** OWNER-REPAIR-1: the account menu's link named `name`. */
    async account(name: string) {
      note('account menu ' + name);
      await settled();
      await page.getByLabel('Account and diagnostics', { exact: true }).click();
      const link = await one(
        page.getByRole('link', { name, exact: true }),
        'account menu entry ' + name,
      );
      await navigation(() => link.click());
    },

    /** SOURCES-MORE-1: the one request that waits for this person, opened on
     * its record; the company has no list over the approvals. */
    async openWaiting() {
      await api.account('Record approvals');
      note('open what waits');
      await settled();
      const link = await one(
        main.locator('[data-waits] a'),
        'request that waits',
      );
      await navigation(() => link.click());
    },

    /** The yes to it, in the form of the request: the record can have an action
     * of the same name. */
    async approveWaiting(reason: string) {
      const form = main.locator('form[data-record-approval-decide]');
      await api.fill('Reason', reason, form);
      note('approve what waits');
      const yes = await one(
        form.getByRole('button', { name: 'Approve', exact: true }),
        'Approve in the form of the request',
      );
      await navigation(() => yes.click());
    },

    /** OWNER-REPAIR-1: whether the main region has a button or link `name`. */
    async offers(name: string) {
      await settled();
      if (
        name === 'New' &&
        (await main
          .locator('a[data-list-create]:visible')
          .filter({ hasText: /^New(?:[: ]|$)/u })
          .count())
      )
        return true;
      return (
        (await main
          .locator('button, a')
          .filter({ hasText: exactly(name) })
          .count()) > 0
      );
    },

    /** The address of this page, as a person copies it. */
    address: () => page.url(),

    /** OWNER-JOURNEYS-5: open the same page again (the browser's reload). */
    async reload() {
      note('reload');
      await navigation(() => page.reload());
    },

    /**
     * A sidebar entry by its visible name. A collapsed group that holds it
     * is opened first by clicking the group's heading, as a person does.
     */
    /**
     * `local`: STARTER-INSTALL-1, where a built-in list has the same name
     * (it stays in the menu): the part of the link that is the list's own.
     */
    async sidebar(name: string, local?: string) {
      note('sidebar ' + name);
      await settled();
      const sidebar = page.getByRole('navigation', {
        name: 'Release navigation',
      });
      const own = local ? 'a[href*="' + local + '"]' : 'a';
      const entry = sidebar.locator(own).filter({
        hasText: new RegExp('^\\s*' + escaped(name) + '\\s*›?\\s*$', 'u'),
      });
      assert.equal(await entry.count(), 1, 'the sidebar has no ' + name);
      // `has` is matched inside each group, so it is not rooted at the nav.
      const groups = sidebar.locator('details').filter({
        has: page.locator(own).filter({
          hasText: new RegExp('^\\s*' + escaped(name) + '\\s*›?\\s*$', 'u'),
        }),
      });
      for (let i = 0; i < (await groups.count()); i++) {
        const group = groups.nth(i);
        if (
          !(await group.evaluate(
            (element) => (element as HTMLDetailsElement).open,
          ))
        )
          await group.locator('summary').first().click();
      }
      const link = await one(
        local ? entry : sidebar.getByRole('link', { name, exact: true }),
        'sidebar entry ' + name,
      );
      await navigation(() => link.click());
    },

    /** OWNER-JOURNEYS-5: whether the sidebar shows an entry named `name`. */
    async hasSidebarEntry(name: string) {
      await settled();
      return (
        (await page
          .getByRole('navigation', { name: 'Release navigation' })
          .locator('a')
          .filter({
            hasText: new RegExp('^\\s*' + escaped(name) + '\\s*›?\\s*$', 'u'),
          })
          .count()) > 0
      );
    },

    /**
     * Press the one button or link in the main region named `name`; the page
     * it loads must settle within `limit` (STEP_WAIT; COMPILE_WAIT only for
     * Save draft on Customize).
     */
    async press(name: string, limit = STEP_WAIT) {
      note('press ' + name);
      await settled();
      // APP-QUALITY-1: a step of a record stands over its page. It is checked
      // by itself once its boxes are filled, and the record stands where it
      // was when the step is done: nothing is left to press then.
      const over = main.locator('dialog[data-composition-task]:visible');
      const inPlace =
        (await page.locator('body[data-task-stages-enhanced]').count()) > 0;
      if (
        inPlace &&
        name === 'Back' &&
        (await over.count()) === 0 &&
        (await main.locator('[data-task-result]').count()) > 0
      )
        return;
      // A step that is not gone on with is left by its own Cancel.
      if (inPlace && name === 'Back' && (await over.count()) === 1) {
        const cancel = over
          .locator('a')
          .filter({ visible: true, hasText: /^\s*Cancel\s*$/u });
        if ((await cancel.count()) === 1) {
          await navigation(() => cancel.click({ timeout: limit }), limit);
          return;
        }
      }
      if (
        inPlace &&
        name.startsWith('Review ') &&
        (await over.locator('form[data-task-live-review]').count()) > 0
      ) {
        await page.waitForTimeout(500);
        await settled();
        if (
          await over
            .locator('[data-task-inline-review] [data-task-prepared]')
            .isVisible()
        )
          return;
      }
      // By the text a person reads on it (an aria-label such as "Next
      // action: Open" may add to what a screen reader announces).
      const create = main.locator('a[data-list-create]:visible');
      const namedCreate = name === 'New' && (await create.count()) === 1;
      const named = namedCreate
        ? create
        : main.locator('button, a').filter({ hasText: exactly(name) });
      // A command kept behind the page's "More" menu: open the menu first.
      if ((await named.count()) === 1 && !(await named.isVisible())) {
        const menus = main.locator('details').filter({
          has: page.locator('button, a').filter({ hasText: exactly(name) }),
        });
        for (let i = 0; i < (await menus.count()); i++) {
          const menu = menus.nth(i);
          if (
            !(await menu.evaluate(
              (element) => (element as HTMLDetailsElement).open,
            ))
          )
            await menu.locator('summary').first().click();
        }
      }
      // What stands over the page is what a person can press.
      const place = inPlace && (await over.count()) === 1 ? over : main;
      const control = await one(
        namedCreate && place === main
          ? create.filter({ hasText: /^New(?:[: ]|$)/u })
          : place
              .locator('button, a')
              .filter({ visible: true, hasText: exactly(name) }),
        '"' + name + '"',
      );
      if (
        inPlace &&
        (await control.evaluate((element) => {
          const form = element.closest('form');
          return (
            element instanceof HTMLButtonElement &&
            form?.method === 'post' &&
            (element.name === 'compositionAction' ||
              form.querySelector('[name="compositionAction"]') !== null)
          );
        }))
      ) {
        await api.inDialog(name);
        return;
      }
      await navigation(() => control.click({ timeout: limit }), limit);
    },

    /**
     * OWNER-PURCHASE-2: press `name` where the ERP must answer with a refusal
     * page; what that page says. Only this one page's own 422 (and the
     * browser's console line about it) is taken off the list of problems:
     * any other status, or no refusal at all, still fails.
     */
    /** MONEY-ASKS-1: Void, and the answer to what it asks; what stands then
     * is the review with "Confirm Void". */
    async pressVoid(
      reason: string,
      /** Asked only where its lines would become due again. */
      again: 'bill' | 'notBilled' = 'bill',
    ) {
      await api.press('Void');
      const asked = text(await main.innerText());
      await api.fill('Why is it voided?', reason);
      if (await main.locator('input[name="voidAgain"]').count())
        await api.tick(
          again === 'bill' ? 'Bill it again' : 'Do not bill it again',
        );
      await api.press('Continue');
      return asked;
    },

    async pressRefused(
      name: string,
      /** False: another person may have been first, or not. */
      surely = true,
    ) {
      const before = problems.length;
      await api.press(name);
      await settled();
      const refused = problems.splice(before);
      // Reported by the page and by its DevTools session, each in its words.
      const own = (line: string) =>
        /^answered 422 \(document\): /iu.test(line) &&
        line.endsWith('): ' + page.url());
      assert.ok(!surely || refused.some(own), name + ' was not refused');
      assert.deepEqual(
        refused.filter(
          (line) =>
            !own(line) &&
            !/^console error: Failed to load resource: .* 422 /u.test(line),
        ),
        [],
        'the browser reported more than the refusal of ' + name,
      );
      return text(await main.innerText());
    },

    /**
     * OWNER-REPAIR-1: a task that opens in a window over the page (a record
     * page's own button, such as Add role): press it, fill the window's
     * fields by their labels, press `submit` in the window, and wait until
     * the window is gone and the page says "<name>: done". The page's
     * script answers in place, so no page load is waited for.
     */
    async taskWindow(
      name: string,
      values: Readonly<Record<string, string>>,
      submit = name,
    ) {
      note('task window ' + name);
      await settled();
      const opener = await one(
        main
          .locator('button, a')
          .filter({ visible: true, hasText: exactly(name) }),
        '"' + name + '"',
      );
      await opener.click();
      const open = page.locator('dialog[open]');
      await until(
        async () => (await open.count()) === 1 && inflight.size === 0,
        'the window of ' + name + ' did not open',
      );
      for (const [label, value] of Object.entries(values))
        await api.fill(label, value, open);
      await (
        await one(
          open
            .locator('button')
            .filter({ visible: true, hasText: exactly(submit) }),
          '"' + submit + '" in the window of ' + name,
        )
      ).click();
      await until(
        async () =>
          (await open.count()) === 0 &&
          inflight.size === 0 &&
          loads >= pending() &&
          text(await main.innerText()).includes(name + ': done'),
        name + ' did not finish',
      );
      note('  shows ' + (await heading()));
      return text(await main.innerText());
    },

    /**
     * OWNER-COUNT-1: a task that opens, or answers, in a dialog over the same
     * page (no page load): press it, wait for the server's answer, and return
     * what the page then says (a refusal stays in the dialog; a finished task
     * closes it and says so on the page). A dialog that opens fetches its
     * review by itself; `next` is the button it ends with, waited for as a
     * person does.
     */
    async inDialog(name: string, next?: string) {
      note('in dialog ' + name);
      await settled();
      const dialog = main.locator('dialog[data-composition-task]');
      const inside = (await dialog.count()) > 0 && (await dialog.isVisible());
      const named = (button: string, within: Locator) =>
        within
          .locator('button, a')
          .filter({ visible: true, hasText: exactly(button) });
      const control = await one(
        named(name, inside ? dialog : main),
        '"' + name + '"',
      );
      const before = scripted;
      const began = Date.now();
      await control.click({ timeout: STEP_WAIT });
      await until(() => scripted > before, name + ' asked the server nothing');
      if (inside)
        await until(
          async () => (await control.count()) === 0,
          name + ' was not answered',
        );
      if (next)
        await until(
          async () => (await named(next, dialog).count()) === 1,
          name + ' did not offer ' + next,
        );
      await settled();
      timed.push({ step, ms: Date.now() - began });
      return text(await main.innerText());
    },

    /** OWNER-COUNT-1: take the one line off a document being entered. */
    async removeOnlyLine() {
      note('remove line');
      await settled();
      const remove = await one(
        main.locator('button').filter({ visible: true, hasText: exactly('×') }),
        'line to remove',
      );
      await remove.click();
      await remove.waitFor({ state: 'detached', timeout: STEP_WAIT });
      await settled();
    },

    /**
     * OWNER-JOURNEYS-5: the form a person recognises by its submit button
     * (`button`), to find a field among several forms with the same labels.
     */
    form(button: string): Locator {
      return main.locator('form').filter({
        has: page.locator('button').filter({ hasText: exactly(button) }),
      });
    },

    /** BUILDER-EXISTING-1: the hidden control naming what a form is for. */
    valued(name: string, value: string): Locator {
      return page.locator(`input[name="${name}"][value="${value}"]`);
    },

    /** OWNER-JOURNEYS-5: open the folded section whose heading is `summary`. */
    async reveal(summary: string, within: Locator = main) {
      note('reveal ' + summary);
      await settled();
      const heading = await one(
        within.locator('summary').filter({ hasText: exactly(summary) }),
        'section "' + summary + '"',
      );
      if (
        !(await heading.evaluate(
          (element) => (element.parentElement as HTMLDetailsElement).open,
        ))
      )
        await heading.click();
    },

    /** OWNER-JOURNEYS-5: tick the box a person finds by its label. */
    async tick(label: string, within: Locator = main) {
      note('tick ' + label);
      await settled();
      const box = await one(
        within
          .locator('label')
          .filter({ hasText: exactly(label) })
          .locator('input[type=checkbox], input[type=radio]')
          // The box of a row of a table is called by the words of its row.
          .or(within.getByRole('checkbox', { name: label, exact: true })),
        'box "' + label + '"',
      );
      await box.check();
    },

    /**
     * OWNER-JOURNEYS-5 (review round, rulings 4-6): the newest of the
     * author's request lines on Customize named `title`, as a person reads
     * it, or undefined while there is none. Read as shown: the list changes
     * by itself, nothing is reloaded.
     */
    async requestLine(title: string) {
      await settled();
      const line = main
        .locator('[data-review-request]')
        .filter({
          has: page.locator('strong').filter({ hasText: exactly(title) }),
        })
        .first();
      return (await line.count()) > 0
        ? text(await line.innerText())
        : undefined;
    },

    /** OWNER-JOURNEYS-5: the link `name` on the request line named `title`. */
    async followRequestLine(title: string, name: string) {
      note('follow ' + name + ' on ' + title);
      await settled();
      const line = main
        .locator('[data-review-request]')
        .filter({
          has: page.locator('strong').filter({ hasText: exactly(title) }),
        })
        .first();
      const link = await one(
        line.locator('a').filter({ hasText: exactly(name) }),
        'link "' + name + '" on the request line ' + title,
      );
      await navigation(() => link.click());
    },

    /**
     * SIGN-HOSTED-PROOF-1: press Generate PDF in the open Files section and
     * wait until the page says the file is attached. The page never reads
     * the body of that one answer, so the browser keeps the request open
     * until the page goes; once it was answered 201 it is not waited for.
     */
    async generate() {
      note('generate PDF');
      await settled();
      const button = await one(
        main.getByRole('button', { name: 'Generate PDF', exact: true }),
        '"Generate PDF"',
      );
      const [answer] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response.request().method() === 'POST' &&
            new URL(response.url()).searchParams.get('mode') === 'generate',
          { timeout: STEP_WAIT },
        ),
        button.click(),
      ]);
      assert.equal(answer.status(), 201, 'the PDF was not generated');
      unread.add(answer.request());
      inflight.delete(answer.request());
      await main
        .locator('[data-documents-status]')
        .filter({ hasText: 'PDF attached.' })
        .waitFor({ timeout: STEP_WAIT });
      await settled();
    },

    /** The link on a list or page whose visible text is `name`. */
    async open(name: string) {
      note('open ' + name);
      await settled();
      const link = await one(
        main.locator('a').filter({ hasText: exactly(name) }),
        'link "' + name + '"',
      );
      await navigation(() => link.click());
    },

    /**
     * The list row a person recognises by what it shows (each of `cells`),
     * opened by its record link (the row's first link).
     */
    async openRow(...cells: readonly string[]) {
      note('open row ' + cells.join(', '));
      await settled();
      let rows = main.locator('tbody tr');
      for (const cell of cells) rows = rows.filter({ hasText: cell });
      const row = await one(rows, 'list row showing ' + cells.join(', '));
      const link = await one(row.getByRole('link').first(), 'record link');
      await navigation(() => link.click());
    },

    /**
     * Type into (or choose from) the field a person finds by its label: a
     * wrapping <label>, an aria-label, or a label whose first line is the
     * text. A select takes the option whose visible text is `value`.
     */
    /** Whether a question of a button is not asked, for its answer is known. */
    async isKnown(label: string): Promise<boolean> {
      await settled();
      const page = main.locator('form[data-step-ask]');
      return (
        (await page.count()) === 1 &&
        (await page.getByLabel(label, { exact: false }).count()) === 0 &&
        (await page.locator('legend', { hasText: label }).count()) === 0
      );
    },

    async fill(label: string, value: string, within: Locator = main) {
      note('fill ' + label);
      await settled();
      const found = await fieldOf(label, within);
      // A long form keeps some of its boxes under "More details".
      const folded = found.locator(
        'xpath=ancestor::details[contains(@class,"draft-more")][not(@open)]',
      );
      if ((await folded.count()) === 1)
        await folded.locator('summary').first().click();
      const field = await one(found, 'field "' + label + '"');
      assert.ok(await field.isEditable(), label + ' is read-only');
      if (
        await field.evaluate((element) => element instanceof HTMLSelectElement)
      ) {
        const offered = (await field.locator('option').allInnerTexts()).map(
          text,
        );
        // An account is known by its number, whatever stands beside it.
        // A line of an entry by what stands at its end.
        const numbered = offered.filter(
          (one) => one.startsWith(value + ' ') || one.endsWith(', ' + value),
        );
        const meant =
          !offered.includes(value) && numbered.length === 1
            ? numbered[0]!
            : value;
        assert.ok(
          offered.includes(meant),
          label + ' offers no "' + value + '": ' + JSON.stringify(offered),
        );
        await field.selectOption({ label: meant });
      } else {
        // A long closed list is a box with the browser's own suggestion
        // list, which Playwright cannot click. Picking the suggestion whose
        // words are `value` puts that suggestion's value in the box; so does
        // this (the suggestion is found by its words, nothing else). A box
        // whose suggestions are plain words takes the words as typed.
        const list = await field.getAttribute('list');
        const suggestion = list
          ? page
              .locator('datalist[id="' + list + '"] option')
              .filter({ hasText: exactly(value) })
          : undefined;
        await field.fill(
          suggestion && (await suggestion.count()) === 1
            ? ((await suggestion.getAttribute('value')) ?? value)
            : value,
        );
      }
    },

    /**
     * A link field of the document editor: type a few words into the search
     * box a person finds by its label, wait for the offered records and
     * click the one named `option`. The editor keeps the chosen name.
     */
    async choose(
      label: string,
      search: string,
      /** Its name, or `lineOf` its words. */
      option: string | RegExp,
      /** What the list offers when it adds a detail to the name (a code). */
      shownAs: string | RegExp = option,
    ) {
      note('choose ' + label + ': ' + String(option));
      // The box shows the typed words until a choice is applied, so the
      // chosen name below can only be read once the choice has landed.
      assert.notEqual(
        search,
        option,
        'search with fewer words than ' + String(option),
      );
      await settled();
      const box = await one(
        main.getByRole('combobox', { name: label, exact: true }),
        'search box "' + label + '"',
      );
      // The editor answers each search of the box and drops (aborts) a
      // search a newer one replaces. A person clicks into the box, sees the
      // first list, types, and waits for the list to answer what was typed
      // before picking; so does this, so no search is ever cut short (an
      // aborted request fails the journey, ruling 8b).
      const answered = () =>
        box.evaluate((element) => {
          const field = element.closest('[data-reference-field]');
          return {
            seq: Number(
              field
                ?.querySelector('[data-reference-lookup]')
                ?.getAttribute('data-reference-seq') ?? 0,
            ),
            busy: field?.getAttribute('aria-busy') === 'true',
          };
        });
      const idle = async (after: number) => {
        let steady = -1;
        await until(
          async () => {
            const now = await answered();
            const quiet =
              now.seq > after &&
              !now.busy &&
              inflight.size === 0 &&
              loads >= pending();
            const done = quiet && steady === scripted;
            steady = quiet ? scripted : -1;
            if (!done) await page.waitForTimeout(150);
            return done;
          },
          'the search box "' + label + '" did not answer',
        );
      };
      await box.click();
      await idle(-1);
      const shown = (await answered()).seq;
      await box.fill(search);
      await idle(shown);
      // Only the open result list of this box is visible.
      const offered = page.getByRole('option', { name: shownAs, exact: true });
      await offered.waitFor({ state: 'visible', timeout: 10_000 });
      // The editor's script records the choice in place (no page load).
      await (await one(offered, 'offered ' + String(option))).click();
      await keepChosen(label, option);
      await settled();
    },

    /**
     * BATCH-250B (OWNER-JOURNEYS-4 addendum 11): a link field picked as a
     * fast person picks it: click into the box, type at once (before the
     * first list answers) and click the offered record as soon as it shows,
     * without waiting for the typed search to answer. The editor holds such
     * a click until the newer answer and takes it only if that answer still
     * offers the same record; the box must then show exactly `option`. A
     * search dropped because a newer one replaced it is allowed in this step
     * only (`aborted`).
     */
    async chooseFast(label: string, search: string, option: string | RegExp) {
      note('choose fast ' + label + ': ' + String(option));
      assert.notEqual(
        search,
        option,
        'search with fewer words than ' + String(option),
      );
      await settled();
      const box = await one(
        main.getByRole('combobox', { name: label, exact: true }),
        'search box "' + label + '"',
      );
      fastStep = true;
      try {
        await box.click();
        await box.fill(search);
        const offered = page.getByRole('option', { name: option, exact: true });
        await offered.first().waitFor({ state: 'visible', timeout: 10_000 });
        if (typeof option !== 'string') await one(offered, 'offered line');
        await offered.first().click();
        await keepChosen(label, option);
        await settled();
      } finally {
        fastStep = false;
      }
    },
    /**
     * Searches the editor dropped during a fast pick, and the request list's
     * background fetches a navigation cut (method + path).
     */
    aborted() {
      return [...aborted];
    },

    /**
     * What a task's review page shows before it is confirmed: each input's
     * label and the value the server resolved for it (codes with names).
     */
    async reviewed() {
      await settled();
      const shown: Record<string, string> = {};
      const terms = main.locator('dl dt');
      for (let i = 0; i < (await terms.count()); i++) {
        const term = terms.nth(i);
        shown[text(await term.textContent())] = text(
          await term.locator('xpath=following-sibling::dd[1]').textContent(),
        );
      }
      return shown;
    },

    /** The confirmation page a command answered with, as a person reads it. */
    async preview(): Promise<ShownPreview> {
      await settled();
      const step = page.locator('main[data-confirmation-step="preview"]');
      assert.equal(
        await step.count(),
        1,
        'the page shows no preview to confirm',
      );
      const paragraphs = (
        await step
          .locator('p:not([role="alert"]):not(.eyebrow)')
          .allInnerTexts()
      ).map(text);
      const rows: string[][] = [];
      const body = step.locator('tbody tr');
      for (let r = 0; r < (await body.count()); r++)
        rows.push((await body.nth(r).locator('td').allInnerTexts()).map(text));
      return {
        title: text(await step.locator('h1').textContent()),
        summary:
          paragraphs.find((p) => p !== 'Check the details, then confirm.') ??
          '',
        columns: (await step.locator('thead th').allInnerTexts()).map(text),
        rows,
      };
    },

    /**
     * BATCH-250B: every table in the main region, each with its caption,
     * headings and rows, as a person reads them.
     */
    async tables() {
      await settled();
      const found = main.locator('table');
      const all: {
        caption: string;
        columns: string[];
        rows: string[][];
      }[] = [];
      for (let t = 0; t < (await found.count()); t++) {
        const table = found.nth(t);
        const rows: string[][] = [];
        const body = table.locator('tbody tr');
        for (let r = 0; r < (await body.count()); r++)
          rows.push(
            // LINE-HOST-1: the cell that holds only the way to a line is a
            // control, not a figure; `open('Open line')` presses it.
            (
              await body
                .nth(r)
                .locator('td, th')
                .filter({ hasNot: page.locator(ONLY_WAY_IN) })
                .allInnerTexts()
            ).map(text),
          );
        all.push({
          caption: text(
            (await table.locator('caption').count())
              ? await table.locator('caption').first().textContent()
              : '',
          ),
          columns: (await table.locator('thead th').allInnerTexts()).map(text),
          rows,
        });
      }
      return all;
    },

    /**
     * The headings and rows of a table in the main region: the one in the
     * section headed `heading` when given, else the first.
     */
    async table(heading?: string) {
      await settled();
      const table = (
        heading
          ? main
              .locator('section')
              .filter({
                has: page.getByRole('heading', { name: heading, exact: true }),
              })
              .last()
              .locator('table')
          : main.locator('table')
      ).first();
      const rows: string[][] = [];
      const body = table.locator('tbody tr');
      for (let r = 0; r < (await body.count()); r++)
        rows.push(
          (
            await body
              .nth(r)
              .locator('td, th')
              .filter({ hasNot: page.locator(ONLY_WAY_IN) })
              .allInnerTexts()
          ).map(text),
        );
      return {
        columns: (await table.locator('thead th').allInnerTexts()).map(text),
        rows,
      };
    },
  };
  return api;
}
