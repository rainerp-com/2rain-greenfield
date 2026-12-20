import type { Browser, Locator, Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { launchStaffBrowser } from './staff-browser-sign-in.js';
import type { transport } from './staff-preview-client.js';

/**
 * OWNER-JOURNEYS-3. The signed-in person's own pages of the deployed staff
 * ERP, driven the way a person does: reach a record type from the sidebar,
 * open "New" on its list, fill the server's form (a record form or the
 * document editor with its lines), press the buttons the record page offers
 * (a step, a stock command, a Task) and confirm the preview that page shows.
 *
 * Chromium parses each page the server sent, with scripts disabled, and
 * serializes the pressed form exactly as a browser would (its submitter
 * included); the session transport sends it over HTTPS. Nothing here builds
 * an operation request, holds a gateway or reads a preview from a service.
 *
 * The test listener alternates two ERP pilots on each `/` request. A Task or
 * a confirmation is held by the pilot that issued it, as behind a sticky load
 * balancer, so every request here lands on the pilot the driver started on.
 */
export type StaffPages = Awaited<ReturnType<typeof staffPages>>;

/** What the preview page showed before anything was written. */
export interface PagePreview {
  readonly title: string;
  readonly summary: string;
  readonly columns: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

const ns = 'northstar.app:';

export async function staffPages(
  f: BrowserStaffFixture,
  visit: ReturnType<typeof transport>,
) {
  let browser: Browser | undefined;
  let page: Page | undefined;
  const tab = async () => {
    if (page) return page;
    browser = await launchStaffBrowser(f);
    page = await browser.newPage({ javaScriptEnabled: false });
    page.setDefaultTimeout(10_000);
    await page.route('**/*', (route) => route.abort());
    return page;
  };
  let pilot: string | undefined;
  // Each `/` request goes to the other pilot than the one before it.
  const aim = async () => {
    if (pilot === undefined) return;
    for (let i = 0; i < 3; i++) {
      const burn = await visit('/');
      if (burn.instance !== pilot) return;
    }
    assert.fail('could not return to the signed-in pilot');
  };
  const send = async (path: string, form?: URLSearchParams) => {
    await aim();
    const response = await visit(path, form);
    pilot ??= response.instance;
    assert.equal(response.instance, pilot, 'request left the pilot');
    return response;
  };
  let here = '';
  let html = '';
  let shown = 0;
  const show = async (path: string, body: string) => {
    here = path;
    html = body;
    // Diagnostics only: keep every page shown when asked to.
    if (process.env.STAFF_PAGES_DUMP)
      writeFileSync(
        `${process.env.STAFF_PAGES_DUMP}/${String(++shown).padStart(3, '0')}.html`,
        `<!-- ${path} -->\n${body}`,
      );
    await (await tab()).setContent(body);
  };
  const failure = (what: string, status: number, body: string) =>
    what +
    ' (' +
    String(status) +
    '): ' +
    body
      .replace(/<(script|style)[\s\S]*?<\/\1>/gu, ' ')
      .replace(/<[^>]+>/gu, ' ')
      .replace(/\s+/gu, ' ')
      .slice(0, 600);
  const open = async (path: string, what = path) => {
    let response = await send(path);
    for (let hop = 0; response.status === 303 && hop < 3; hop++) {
      assert.ok(response.location, 'redirect without a location');
      path = response.location;
      response = await send(path);
    }
    assert.equal(
      response.status,
      200,
      failure('could not open ' + what, response.status, response.html),
    );
    await show(path, response.html);
    return response.html;
  };
  /** Press a form's submitter the way a browser does, and show the answer. */
  const press = async (
    form: Locator,
    submitter: Locator | undefined,
    what: string,
    options: { validate?: boolean; expect?: number } = {},
  ) => {
    const action = (await form.getAttribute('action')) ?? here;
    assert.ok(action.startsWith('/'), 'form posts off the ERP: ' + action);
    // OWNER-JOURNEYS-4: a person cannot press a hidden or disabled button.
    if (submitter) {
      assert.ok(await submitter.isVisible(), what + ': the button is hidden');
      assert.ok(await submitter.isEnabled(), what + ': the button is disabled');
    }
    const fields = new URLSearchParams(
      await form.evaluate(
        (element, args) => {
          const [validate, submitterIndex] = args;
          if (!(element instanceof HTMLFormElement))
            throw new Error('not a form');
          if (validate && !element.checkValidity())
            throw new Error('the form inputs did not pass form validation');
          const buttons = Array.from(element.elements).filter(
            (e): e is HTMLButtonElement => e instanceof HTMLButtonElement,
          );
          const submitter =
            submitterIndex >= 0 ? buttons[submitterIndex] : undefined;
          return Array.from(
            new FormData(element, submitter ?? null),
            ([key, value]): [string, string] => [key, String(value)],
          );
        },
        [
          options.validate ?? false,
          submitter
            ? await submitter.evaluate((button) => {
                const owner = (button as HTMLButtonElement).form;
                return owner
                  ? Array.from(owner.elements)
                      .filter((e) => e instanceof HTMLButtonElement)
                      .indexOf(button as HTMLButtonElement)
                  : -1;
              })
            : -1,
        ] as const,
      ),
    );
    const response = await send(action, fields);
    const expected = options.expect ?? 200;
    assert.equal(
      response.status,
      expected,
      failure(what + ' refused', response.status, response.html),
    );
    if (response.status === 200) await show(action, response.html);
    return { response, fields, action };
  };
  const text = (value: string | null | undefined) =>
    (value ?? '').replace(/\s+/gu, ' ').trim();
  const escaped = (value: string) =>
    value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  /** The visible text of the page's main region, as a person reads it. */
  const mainText = async () =>
    text(await (await tab()).locator('main').first().innerText());

  /** Follow a link on the page by its visible text (sidebar, New, Open). */
  const follow = async (label: string | RegExp, within = 'body') => {
    const p = await tab();
    const links = p.locator(within + ' a[href]').filter({
      hasText: typeof label === 'string' ? label : label,
    });
    const hrefs = [
      ...new Set(
        await links.evaluateAll(
          (all, wanted) =>
            all
              .filter((a) =>
                typeof wanted === 'string'
                  ? (a.textContent ?? '').replace(/[›\d\s]+$/u, '').trim() ===
                    wanted
                  : true,
              )
              .map((a) => a.getAttribute('href') ?? ''),
          typeof label === 'string' ? label : null,
        ),
      ),
    ];
    assert.equal(
      hrefs.length,
      1,
      'expected one link "' + String(label) + '" on ' + here,
    );
    return open(hrefs[0]!, String(label));
  };

  /** From the signed-in home page, the record type's list in the sidebar. */
  const list = async (label: string) => {
    await open('/', 'the signed-in home page');
    return follow(label, 'nav');
  };

  /** The record page of one record, reached from its list. */
  const record = async (listLabel: string, recordId: string) => {
    await list(listLabel);
    const p = await tab();
    const href = await p
      .locator(`a[href*="record=${recordId}"]`)
      .first()
      .getAttribute('href');
    assert.ok(href, 'the ' + listLabel + ' list does not link ' + recordId);
    return open(href, listLabel + ' record');
  };

  /** New on a list: the ordinary record form, filled and saved. */
  const createRecord = async (
    listLabel: string,
    values: Readonly<Record<string, string>>,
  ) => {
    await list(listLabel);
    await follow('New', 'main');
    const p = await tab();
    const form = p.locator('form#surface-record-form[method="post"]');
    assert.equal(await form.count(), 1, 'expected one ' + listLabel + ' form');
    for (const [id, value] of Object.entries(values)) {
      const control = form.locator(`[name="value:${ns}field.${id}"]`);
      assert.equal(await control.count(), 1, 'missing control ' + id);
      if (await control.evaluate((e) => e instanceof HTMLSelectElement))
        await control.selectOption({ value });
      else await control.fill(value);
    }
    const recordId = await form
      .locator('input[name="recordId"]')
      .getAttribute('value');
    assert.ok(recordId);
    const save = p.locator(
      'button[type="submit"][form="surface-record-form"], form#surface-record-form button[type="submit"]',
    );
    const { response } = await press(
      form,
      (await save.count()) ? save.first() : undefined,
      listLabel + ' save',
      { validate: true },
    );
    assert.ok(
      !response.html.includes('data-diagnostic-code="OPERATION_'),
      failure(listLabel + ' save returned a diagnostic', 200, response.html),
    );
    return recordId;
  };

  /**
   * New on a list that opens the document editor: header values and links,
   * then each line ("Add line" for every line after the first). A link is
   * chosen the way a person does: type a few words, press Search, pick the
   * offered record. Returns the saved header's record id.
   */
  const enterDocument = async (
    listLabel: string,
    entity: string,
    header: {
      values: Readonly<Record<string, string>>;
      links: Readonly<Record<string, { search: string; id: string }>>;
    },
    lines: readonly {
      values: Readonly<Record<string, string>>;
      links: Readonly<Record<string, { search: string; id: string }>>;
    }[],
  ) => {
    await list(listLabel);
    await follow('New', 'main');
    const p = await tab();
    const form = () => p.locator('form#draft-editor-form');
    const keys = async (suffix: string) =>
      (
        await p
          .locator(`[name^="draft:"][name$=":${ns}${suffix}"]`)
          .evaluateAll((all) => all.map((e) => e.getAttribute('name')!))
      ).map((name) => name.slice('draft:'.length));
    const button = (value: string) =>
      p.locator(`button[name="draftAction"][value="${value}"]`);
    const fill = async (key: string, value: string) => {
      const control = p.locator(`[name="draft:${key}"]`);
      assert.equal(await control.count(), 1, 'missing editor control ' + key);
      if (await control.evaluate((e) => e instanceof HTMLSelectElement))
        await control.selectOption({ value });
      else await control.fill(value);
    };
    const choose = async (
      key: string,
      link: { search: string; id: string },
    ) => {
      await p.locator(`[name="draftSearch:${key}"]`).fill(link.search);
      await press(form(), button('search:' + key), 'search ' + link.search);
      const pick = button('select:' + key + ':' + link.id);
      assert.equal(
        await pick.count(),
        1,
        'the editor did not offer ' + link.search + ' for ' + key,
      );
      await press(form(), pick, 'choose ' + link.search);
      assert.equal(
        await p.locator(`[name="draft:${key}"]`).getAttribute('value'),
        link.id,
        'the editor lost the choice of ' + link.search,
      );
    };
    const headerKey = async (suffix: string) => {
      const found = await keys(suffix);
      assert.equal(found.length, 1, 'missing header control ' + suffix);
      return found[0]!;
    };
    const record = (await headerKey('field.' + entity + '_name')).split(
      ':',
    )[0]!;
    // Values first (they ride every round trip), then each link.
    const typeAll = async (
      at: (suffix: string) => Promise<string>,
      part: (typeof lines)[number],
      prefix: string,
    ) => {
      for (const [name, value] of Object.entries(part.values))
        await fill(await at('field.' + prefix + name), value);
    };
    const linkAll = async (
      at: (suffix: string) => Promise<string>,
      part: (typeof lines)[number],
      prefix: string,
    ) => {
      for (const [name, link] of Object.entries(part.links))
        await choose(await at('relation.' + prefix + name), link);
    };
    const lineKey = (index: number) => async (suffix: string) => {
      const found = await keys(suffix);
      assert.ok(found.length > index, 'missing line control ' + suffix);
      return found[index]!;
    };
    for (let index = 0; index < lines.length; index++) {
      if (index > 0) await press(form(), button('add'), 'Add line');
      await typeAll(headerKey, header, entity + '_');
      for (let earlier = 0; earlier <= index; earlier++)
        await typeAll(lineKey(earlier), lines[earlier]!, entity + '_lines_');
    }
    await linkAll(headerKey, header, entity + '_');
    for (let index = 0; index < lines.length; index++)
      await linkAll(lineKey(index), lines[index]!, entity + '_lines_');
    // Links are chosen; type the values once more over the last answer.
    await typeAll(headerKey, header, entity + '_');
    for (let index = 0; index < lines.length; index++)
      await typeAll(lineKey(index), lines[index]!, entity + '_lines_');
    const { response } = await press(form(), button('save'), 'save draft', {
      validate: true,
      expect: 303,
    });
    assert.ok(response.location, 'the saved document has no page');
    return record;
  };

  /**
   * OWNER-JOURNEYS-4: the one button in the page's main region whose visible
   * text is `label`, and the form it submits. `id`, when given, is the
   * operation or Task that form names, checked after the button is found by
   * its label (a page that renamed or relabelled it fails here).
   */
  const control = async (label: string, id?: string) => {
    const p = await tab();
    const buttons = p
      .locator('main button')
      .filter({ hasText: new RegExp('^\\s*' + escaped(label) + '\\s*$', 'u') });
    assert.equal(
      await buttons.count(),
      1,
      'the page offers no single "' + label + '" button on ' + here,
    );
    const button = buttons.first();
    // A command kept behind the page's "More" menu: open the menu first,
    // as a person does (a native <details>, no script needed).
    if (!(await button.isVisible())) {
      const menus = p.locator('main details').filter({
        has: p.locator('button').filter({
          hasText: new RegExp('^\\s*' + escaped(label) + '\\s*$', 'u'),
        }),
      });
      for (let i = 0; i < (await menus.count()); i++)
        if (
          !(await menus
            .nth(i)
            .evaluate((element) => (element as HTMLDetailsElement).open))
        )
          await menus.nth(i).locator('summary').first().click();
    }
    const owner = await button.evaluate((b) => {
      const form = (b as HTMLButtonElement).form;
      return form ? Array.from(document.forms).indexOf(form) : -1;
    });
    assert.ok(owner >= 0, '"' + label + '" submits no form');
    const form = p.locator('form').nth(owner);
    if (id) {
      const named = await form
        .locator('input[name="operationId"], input[name="compositionAction"]')
        .evaluateAll((all) => all.map((e) => (e as HTMLInputElement).value));
      assert.ok(
        named.includes(id),
        '"' + label + '" does not run ' + id + ' (' + named.join(', ') + ')',
      );
    }
    return { form, button };
  };

  /** The column headings and rows of the preview table a person reads. */
  const readPreview = async (step: Locator): Promise<PagePreview> => {
    const paragraphs = (
      await step
        .locator('p:not([role="alert"]):not(.eyebrow)')
        .allTextContents()
    ).map(text);
    return {
      title: text(await step.locator('h1').textContent()),
      summary:
        paragraphs.find((p) => p !== 'Check the details, then confirm.') ?? '',
      columns: (await step.locator('thead th').allTextContents()).map(text),
      rows: await step
        .locator('tbody tr')
        .evaluateAll((rows) =>
          rows.map((row) =>
            Array.from(row.querySelectorAll('td'), (cell) =>
              (cell.textContent ?? '').replace(/\s+/gu, ' ').trim(),
            ),
          ),
        ),
    };
  };

  /**
   * Press a step or command button on the current record page, found by its
   * visible label. A command that needs confirmation answers with its
   * preview page: the preview (headings and rows) is read from that page,
   * and `confirm` presses that page's own Confirm button.
   */
  const command = async (label: string, operationId?: string) => {
    const { form, button } = await control(label, operationId);
    const what = operationId?.split('.').pop() ?? label;
    const { response } = await press(form, button, what);
    const p = await tab();
    const step = p.locator('main[data-confirmation-step="preview"]');
    if (!(await step.count())) {
      assertReceipt(response.html, what);
      const none = () => Promise.reject(new Error(what + ' showed no preview'));
      return {
        preview: undefined,
        confirm: none,
        retry: none,
        html: response.html,
      };
    }
    const preview = await readPreview(step);
    const confirmForm = step.locator('form[method="post"]');
    assert.equal(await confirmForm.count(), 1, 'the preview has no confirm');
    const confirmHtml = response.html;
    let sent: URLSearchParams | undefined;
    const confirm = async () => {
      await show(here, confirmHtml);
      const p2 = await tab();
      const again = p2.locator(
        'main[data-confirmation-step="preview"] form[method="post"]',
      );
      const answer = await press(
        again,
        again.locator('button[type="submit"]'),
        'confirm ' + what,
      );
      assert.ok(answer.fields.get('confirmationGrant'), 'no confirmation');
      sent = answer.fields;
      assertReceipt(answer.response.html, what);
      return answer.response.html;
    };
    /** The same confirmed form sent again, as a browser retry does. */
    const retry = async () => {
      assert.ok(sent, 'nothing was confirmed yet');
      const action = here;
      const response = await send(action, sent);
      assert.equal(
        response.status,
        200,
        failure('retry refused', response.status, response.html),
      );
      assertReceipt(response.html, what);
      return response.html;
    };
    return { preview, confirm, retry, html: response.html } as const;
  };

  /** A workflow step: press it and, when the page asks, confirm it. */
  const step = async (label: string, operationId?: string) => {
    const pressed = await command(label, operationId);
    if (!pressed.preview) return pressed.html;
    // OWNER-JOURNEYS-4: the confirmation page names the step it confirms.
    assert.equal(pressed.preview.title, 'Confirm ' + label);
    return pressed.confirm();
  };

  /**
   * Press a Task on the current record page by its visible label and walk
   * its own pages: "Review <label>", then "Confirm <label>". OWNER-JOURNEYS-4
   * (review M3): each page's text is returned in order so the caller reads
   * what the review page says before it is confirmed; a page that offers
   * neither button (a refusal) ends the walk.
   */
  const task = async (label: string, actionId?: string) => {
    const { form, button } = await control(label, actionId);
    await press(form, button, 'start ' + label);
    const steps: string[] = [html];
    const shown: string[] = [await mainText()];
    for (const stage of ['Review ' + label, 'Confirm ' + label]) {
      const p = await tab();
      const next = p.locator('main button').filter({
        hasText: new RegExp('^\\s*' + escaped(stage) + '\\s*$', 'u'),
      });
      if (!(await next.count())) break;
      const found = await control(stage, actionId);
      await press(found.form, found.button, stage);
      steps.push(html);
      shown.push(await mainText());
    }
    return { steps, shown };
  };

  /**
   * Edit on the current record page: change the named fields on the form it
   * opens (the record form, or the document editor of a draft) and save.
   */
  const edit = async (values: Readonly<Record<string, string>>) => {
    await follow('Edit', 'main');
    const p = await tab();
    const record = p.locator('form#surface-record-form[method="post"]');
    if (await record.count()) {
      for (const [id, value] of Object.entries(values))
        await p.locator(`[name="value:${ns}field.${id}"]`).fill(value);
      const save = p.locator(
        'button[type="submit"][form="surface-record-form"], form#surface-record-form button[type="submit"]',
      );
      await press(record, save.first(), 'save', { validate: true });
      return;
    }
    const editor = p.locator('form#draft-editor-form');
    assert.equal(await editor.count(), 1, 'Edit opened no form on ' + here);
    for (const [id, value] of Object.entries(values)) {
      const control = p.locator(`[name^="draft:"][name$=":${ns}field.${id}"]`);
      assert.equal(await control.count(), 1, 'missing editor control ' + id);
      await control.fill(value);
    }
    await press(
      editor,
      p.locator('button[name="draftAction"][value="save"]'),
      'save draft',
      { validate: true, expect: 303 },
    );
  };

  const assertReceipt = (body: string, operationId: string) => {
    assert.ok(
      !/data-diagnostic-code="OPERATION_/u.test(body),
      failure(operationId + ' returned a diagnostic', 200, body),
    );
  };

  /**
   * OWNER-JOURNEYS-4 (review B2): the product on the Items list's New form,
   * the same values the older assembled post sends.
   */
  const createItem = () =>
    createRecord('Items', {
      item_sku: 'PART-AX19',
      item_name: 'Seal kit',
      item_base_unit: 'EA',
      item_inventory_policy: ns + 'option.item_inventory_policy_stocked',
    });

  return {
    createItem,
    open,
    follow,
    list,
    record,
    createRecord,
    enterDocument,
    command,
    step,
    task,
    edit,
    mainText,
    html: () => html,
    here: () => here,
    async close() {
      await browser?.close();
    },
  };
}

/**
 * OWNER-JOURNEYS-4. The headings a person reads above each stock preview
 * value: asserted so that a quantity, a cost or a value cannot move under
 * another heading unnoticed.
 */
export const RECEIVE_PREVIEW_COLUMNS = Object.freeze([
  'Item',
  'Location',
  'Quantity',
  'Base unit',
  'Cost object',
  'Unit cost',
  'Coverage',
  'Frozen value',
  'Uncovered quantity',
]);
export const TAKE_PREVIEW_COLUMNS = Object.freeze(
  RECEIVE_PREVIEW_COLUMNS.filter((column) => column !== 'Unit cost'),
);

export function assertColumns(
  shown: readonly string[],
  expected: readonly string[],
) {
  assert.deepEqual(
    shown,
    expected,
    'the preview headings changed: a value could be read under the wrong heading',
  );
}

/** A record as a preview cell may show it: its name, or (today) its id. */
export interface ShownRecord {
  readonly id: string;
  readonly name: string;
}

/**
 * OWNER-JOURNEYS-4, the one place that reads a record cell. The stock
 * preview shows record ids today (filed); lane UI-GAPS-1 shows names
 * instead. A cell passes when it shows the record's name, or its id where
 * the page shows no name; any other record fails.
 */
export function assertShownRows(
  rows: readonly (readonly string[])[],
  expected: readonly (readonly (string | ShownRecord)[])[],
  message: string,
) {
  assert.deepEqual(
    rows.map((row, r) =>
      row.map((cell, c) => {
        const want = expected[r]?.[c];
        return typeof want === 'object' &&
          (cell === want.name || cell === want.id)
          ? want
          : cell;
      }),
    ),
    expected,
    message,
  );
}
