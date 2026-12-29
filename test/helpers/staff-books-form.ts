import { booksActDone, booksAnswers, booksButton } from './books-act-press.js';
import assert from 'node:assert/strict';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { transport } from './staff-preview-client.js';

const NS = 'northstar.app:';
export const BOOKS_START_ACTION = NS + 'action.bookkeeping_books_start_set';
export const ACCOUNT_PUT_ACTION = NS + 'action.bookkeeping_account_put';

type Page = Awaited<ReturnType<ReturnType<typeof transport>>>;

/** The one rendered form in `html` that contains `marker`. */
function formWith(html: string, marker: string): string {
  const forms = [...html.matchAll(/<form\b[^>]*>.*?<\/form>/gsu)]
    .map((match) => match[0])
    .filter((form) => form.includes(marker));
  assert.equal(forms.length, 1, 'expected one rendered form with ' + marker);
  return forms[0]!;
}

const decoded = (value: string) =>
  value
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');

/** Every named input of a rendered form with its rendered value. */
function fieldsOf(form: string): URLSearchParams {
  const fields = new URLSearchParams();
  for (const input of form.matchAll(/<input\b[^>]*>/gu)) {
    const name = /\bname="([^"]+)"/u.exec(input[0])?.[1];
    if (name === undefined) continue;
    fields.set(
      decoded(name),
      decoded(/\bvalue="([^"]*)"/u.exec(input[0])?.[1] ?? ''),
    );
  }
  return fields;
}

const csrfOf = (html: string) =>
  decoded(/name="_csrf" value="([^"]*)"/u.exec(html)?.[1] ?? '');
/** The Task's inputs by their full local names. */
const prefixed = (
  actionId: string,
  values: Readonly<Record<string, string>>,
) => {
  const local =
    actionId === BOOKS_START_ACTION
      ? 'books_start'
      : actionId.slice((NS + 'action.bookkeeping_').length);
  return Object.fromEntries(
    Object.entries(values).map(([name, value]) => [`${local}_${name}`, value]),
  );
};

/** The named submit button of a rendered form whose value is `value`. */
function pressed(form: string, name: string, value: string) {
  assert.ok(
    form.includes(`name="${name}" value="${value}"`),
    'the rendered form has no ' + name + '=' + value + ' button',
  );
  return [name, value] as const;
}

// The shared script names data-task-result even on a refusal page.
export const booksTaskCompleted = (html: string) =>
  booksActDone(html) ||
  /<section\b[^>]*\sdata-task-result\srole="status"/u.test(html);

export function assertBooksTaskDone(html: string, action: string) {
  const code = /data-diagnostic-code="([A-Z_]+)"/u.exec(html)?.[1];
  assert.ok(
    booksTaskCompleted(html),
    action + ' did not complete (' + (code ?? 'no diagnostic code') + ')',
  );
  assert.ok(
    !/data-diagnostic-code="OPERATION_/u.test(html),
    action + ' reported an operation refusal',
  );
  // A button's form shows no receipt: sent again, it says it was done.
  if (booksActDone(html)) return 'done';
  // Restrict the receipt to this task's support details. The trust data
  // is compared on retry and must never be included in failure messages.
  const receipt =
    /<details class="composition-task-support"><summary>Status and recovery receipt<\/summary>(?:(?!<\/details>).)*?<pre>([^<]+)<\/pre>/su.exec(
      html,
    )?.[1];
  assert.ok(receipt, action + ' did not show a recovery receipt');
  return receipt;
}

/**
 * BUILDER-STAFF-BOOKS-FORM-1. The released company record page
 * (`legal_entity_detail`, packages/domain/src/bookkeeping/workspace.ts)
 * driven as a signed-in staff person would through the same pilot server:
 * open the page, press the task's rendered button, fill the rendered inputs,
 * review, and confirm. Every POST is built from the form the server rendered
 * (its `_csrf`, `taskToken`, `compositionAction` and `preparedId`); only the
 * typed values are the test's. The pilot server issues its own confirmation
 * at the confirm step; this helper issues none.
 *
 * The test server alternates its two pilot instances on every page request.
 * One page in between sends each step to the instance that served the
 * previous one, and every step asserts that it did.
 */
export function staffBooksForm(f: BrowserStaffFixture, handle: string) {
  const visit = transport(f, handle);
  const page = (company: string) =>
    '/?' +
    new URLSearchParams({
      surface: NS + 'surface.legal_entity_detail',
      record: company,
    });
  const between = async (company: string, after: Page) => {
    const other = await visit(page(company));
    assert.equal(other.status, 200, 'the company page did not load');
    assert.notEqual(
      other.instance,
      after.instance,
      'the test server did not alternate its instances',
    );
  };
  const onSame = async (
    company: string,
    after: Page,
    form: URLSearchParams,
  ) => {
    await between(company, after);
    const next = await visit(page(company), form);
    assert.equal(
      next.instance,
      after.instance,
      'a task step reached another instance',
    );
    return next;
  };

  /**
   * Runs `actionId` on `company`'s page with `values` typed into its
   * rendered inputs (keyed by the input's local name, as declared in the
   * workspace). Returns the confirmed page and the exact confirm form, so a
   * caller can send it again.
   */
  const run = async (
    company: string,
    actionId: string,
    values: Readonly<Record<string, string>>,
  ) => {
    const opened = await visit(page(company));
    assert.equal(opened.status, 200, 'the company record page did not load');
    assert.ok(
      /data-surface-id="northstar\.app:surface\.legal_entity_detail"/u.test(
        opened.html,
      ),
      'not the released company record page',
    );
    if (!opened.html.includes(`name="compositionAction" value="${actionId}"`)) {
      const button = booksButton(actionId);
      assert.ok(opened.html.includes(button), 'no button of ' + actionId);
      const asks = booksAnswers(actionId, company, prefixed(actionId, values));
      const ask = await visit(
        page(company),
        new URLSearchParams({
          _csrf: csrfOf(opened.html),
          stepButton: button,
        }),
      );
      assert.equal(ask.status, 200, 'the form did not open');
      const typed = fieldsOf(formWith(ask.html, 'data-step-ask'));
      for (const [id, value] of Object.entries(asks))
        typed.set('ask:' + id, value);
      typed.set('stepStage', 'review');
      const review = await onSame(company, ask, typed);
      const confirm = fieldsOf(formWith(review.html, 'data-step-review'));
      const confirmed = await onSame(company, review, confirm);
      return { confirmed, confirm, entry: ask.html, review: review.html };
    }
    const start = formWith(
      opened.html,
      `name="compositionAction" value="${actionId}"`,
    );
    assert.ok(
      start.includes(`data-action-id="${actionId}"`),
      'the page does not offer ' + actionId,
    );
    const entry = await visit(page(company), fieldsOf(start));
    assert.equal(entry.status, 200, 'the task did not open');
    const local =
      actionId === BOOKS_START_ACTION
        ? 'bookkeeping_books_start'
        : actionId.slice((NS + 'action.').length);
    const inputs = formWith(entry.html, 'name="taskToken"');
    const typed = fieldsOf(inputs);
    for (const [name, value] of Object.entries(values)) {
      const inputId = NS + 'input.' + local + '_' + name;
      assert.ok(
        inputs.includes(`name="${inputId}"`),
        'the task does not render the input ' + inputId,
      );
      typed.set(inputId, value);
    }
    typed.set(...pressed(inputs, 'taskStage', 'prepare'));
    const review = await onSame(company, entry, typed);
    assert.equal(review.status, 200, 'the task review did not render');
    const confirmForm = formWith(review.html, 'name="preparedId"');
    const confirm = fieldsOf(confirmForm);
    confirm.set(...pressed(confirmForm, 'taskStage', 'confirm'));
    const confirmed = await onSame(company, review, confirm);
    return { confirmed, confirm, entry: entry.html, review: review.html };
  };

  /** Sends the same confirm form again, to the instance that served it. */
  const resend = (company: string, after: Page, confirm: URLSearchParams) =>
    onSame(company, after, confirm);

  return { run, resend };
}
