import type { Locator, Page, Request, Response } from '@playwright/test';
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
 * blocked resource, an error status on anything but the page itself, or a
 * request to another origin. The ERP listener separately sees every request
 * (`onErpRequest`); the journey asserts each came from this browser.
 */
export type OwnerClicks = ReturnType<typeof ownerClicks>;

export interface ShownPreview {
  readonly title: string;
  readonly summary: string;
  readonly columns: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

const escaped = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
const exactly = (value: string) =>
  new RegExp('^\\s*' + escaped(value) + '\\s*$', 'u');
// A field label may carry the required asterisk after its text.
const text = (value: string | null | undefined) =>
  (value ?? '').replace(/\s+/gu, ' ').trim();

export function ownerClicks(page: Page, origin: string) {
  const problems: string[] = [];
  const main = page.locator('main').first();
  let watching = false;

  const onConsole = (message: { type(): string; text(): string }) => {
    if (message.type() === 'error')
      problems.push('console error: ' + message.text());
  };
  const onPageError = (error: Error) =>
    problems.push('page error: ' + error.message);
  const onFailed = (request: Request) =>
    problems.push(
      'blocked or failed: ' +
        request.url() +
        ' ' +
        String(request.failure()?.errorText),
    );
  const onRequest = (request: Request) => {
    if (new URL(request.url()).origin !== origin)
      problems.push('request to another origin: ' + request.url());
  };
  const onResponse = (response: Response) => {
    // A refused form answers with its page (422); a resource never may.
    if (
      response.status() >= 400 &&
      response.request().resourceType() !== 'document'
    )
      problems.push(
        'resource answered ' +
          String(response.status()) +
          ': ' +
          response.url(),
      );
  };

  /** Wait for the full page load a click starts (form posts, links). */
  const navigation = async (run: () => Promise<unknown>) => {
    const loaded = page.waitForEvent('load', { timeout: 20_000 });
    await run();
    await loaded;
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
    const matches = await labels.evaluateAll(
      (all, wanted) =>
        all.flatMap((element, index) => {
          const own = element.cloneNode(true) as HTMLElement;
          for (const inner of Array.from(
            own.querySelectorAll(
              'select, input, textarea, button, [aria-hidden="true"]',
            ),
          ))
            inner.remove();
          const words = (own.textContent ?? '')
            .replace(/\s+/gu, ' ')
            .replace(/\s*\*\s*$/u, '')
            .trim();
          return words === wanted ? [index] : [];
        }),
      label,
    );
    assert.equal(matches.length, 1, 'expected one label "' + label + '"');
    return labels
      .nth(matches[0]!)
      .locator('input:not([type=hidden]), select, textarea');
  };

  const api = {
    /** Start failing on console errors, failed resources, other origins. */
    async watch() {
      if (watching) return;
      watching = true;
      // The browser's own record of every response, including the ones a
      // page script started; a console "Failed to load resource" names no
      // address, this does.
      const devtools = await page.context().newCDPSession(page);
      await devtools.send('Network.enable');
      devtools.on('Network.responseReceived', (event) => {
        if (event.response.status >= 400 && event.type !== 'Document')
          problems.push(
            'resource answered ' +
              String(event.response.status) +
              ' (' +
              event.type +
              '): ' +
              event.response.url,
          );
      });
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
    stop() {
      page.off('console', onConsole);
      page.off('pageerror', onPageError);
      page.off('requestfailed', onFailed);
      page.off('request', onRequest);
      page.off('response', onResponse);
      watching = false;
    },
    heading,
    /** The visible text of the page's main region. */
    async text() {
      return text(await main.innerText());
    },
    /** The record the address bar names (what a person can copy). */
    record() {
      const id = new URL(page.url()).searchParams.get('record');
      assert.ok(id, 'the page names no record: ' + page.url());
      return id;
    },

    /** The signed-in home page, as typed into the address bar. */
    async home() {
      await navigation(() => page.goto(origin + '/'));
    },

    /**
     * A sidebar entry by its visible name. A collapsed group that holds it
     * is opened first by clicking the group's heading, as a person does.
     */
    async sidebar(name: string) {
      const sidebar = page.getByRole('navigation', {
        name: 'Release navigation',
      });
      const entry = sidebar.locator('a').filter({
        hasText: new RegExp('^\\s*' + escaped(name) + '\\s*›?\\s*$', 'u'),
      });
      assert.equal(await entry.count(), 1, 'the sidebar has no ' + name);
      // `has` is matched inside each group, so it is not rooted at the nav.
      const groups = sidebar.locator('details').filter({
        has: page.locator('a').filter({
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
        sidebar.getByRole('link', { name, exact: true }),
        'sidebar entry ' + name,
      );
      await navigation(() => link.click());
    },

    /** Press the one button or link in the main region named `name`. */
    async press(name: string) {
      // By the text a person reads on it (an aria-label such as "Next
      // action: Open" may add to what a screen reader announces).
      const named = main
        .locator('button, a')
        .filter({ hasText: exactly(name) });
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
      const control = await one(
        main
          .locator('button, a')
          .filter({ visible: true, hasText: exactly(name) }),
        '"' + name + '"',
      );
      await navigation(() => control.click());
    },

    /** The link on a list or page whose visible text is `name`. */
    async open(name: string) {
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
    async fill(label: string, value: string, within: Locator = main) {
      const field = await one(
        await fieldOf(label, within),
        'field "' + label + '"',
      );
      assert.ok(await field.isEditable(), label + ' is read-only');
      if (
        await field.evaluate((element) => element instanceof HTMLSelectElement)
      )
        await field.selectOption({ label: value });
      else await field.fill(value);
    },

    /**
     * A link field of the document editor: type a few words into the search
     * box a person finds by its label, wait for the offered records and
     * click the one named `option`. The editor keeps the chosen name.
     */
    async choose(label: string, search: string, option: string) {
      const box = await one(
        main.getByRole('combobox', { name: label, exact: true }),
        'search box "' + label + '"',
      );
      await box.fill(search);
      // Only the open result list of this box is visible.
      const offered = page.getByRole('option', { name: option, exact: true });
      await offered.waitFor({ state: 'visible', timeout: 10_000 });
      // The editor's script records the choice in place (no page load).
      await (await one(offered, 'offered ' + option)).click();
      const chosen = main.getByRole('combobox', { name: label, exact: true });
      // A choice that moves priced lines is answered by the whole page
      // instead (the script repeats it as the ordinary submit).
      for (let wait = 0; ; wait++) {
        const kept = await chosen
          .evaluate(
            (box) =>
              (box as HTMLInputElement).value +
              '|' +
              box.getAttribute('aria-expanded'),
          )
          .catch(() => '');
        if (kept === option + '|false') break;
        assert.ok(
          wait < 100,
          'the editor did not keep ' + option + ' for ' + label,
        );
        await page.waitForTimeout(100);
      }
    },

    /**
     * What a task's review page shows before it is confirmed: each input's
     * label and the value the server resolved for it (codes with names).
     */
    async reviewed() {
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
     * The headings and rows of a table in the main region: the one in the
     * section headed `heading` when given, else the first.
     */
    async table(heading?: string) {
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
          (await body.nth(r).locator('td, th').allInnerTexts()).map(text),
        );
      return {
        columns: (await table.locator('thead th').allInnerTexts()).map(text),
        rows,
      };
    },
  };
  return api;
}
