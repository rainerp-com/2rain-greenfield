import type { Locator } from '@playwright/test';
import assert from 'node:assert/strict';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { launchStaffBrowser } from './staff-browser-sign-in.js';
import type { planningSession } from './staff-planning-session.js';

// Exercise the signed-in HTTP path. Chromium parses the server's form and
// serializes its successful controls, without running the page's scripts.
// The existing session transport performs both requests. No authority is added.
export async function enterStaffPayment(
  f: BrowserStaffFixture,
  visit: Awaited<ReturnType<typeof planningSession>>['visit'],
  type: string,
  values: Readonly<Record<string, string>>,
  supplier: string,
) {
  const ns = 'northstar.app:';
  const scope = ns + 'parameter.' + type + '_get_legal_entity_scope';
  const surface = ns + 'surface.' + type + '_form';
  const opened = await visit(
    '/?' + new URLSearchParams({ surface, [scope]: f.company }),
  );
  assert.equal(opened.status, 200, 'payment form unavailable');
  const browser = await launchStaffBrowser(f);
  try {
    const page = await browser.newPage({ javaScriptEnabled: false });
    page.setDefaultTimeout(10_000);
    await page.route('**/*', (route) => route.abort());
    await page.setContent(opened.html);
    const form = page.locator('form#surface-record-form[method="post"]');
    assert.equal(await form.count(), 1, 'expected one payment entry form');
    const action = await form.getAttribute('action');
    assert.ok(action && action.startsWith('/?'), 'missing payment form action');
    const query = new URLSearchParams(action.slice(2));
    assert.equal(query.get('surface'), surface);
    assert.equal(query.get(scope), f.company);
    for (const [key, value] of Object.entries(values)) {
      const control = form.locator(`[name="value:${ns}field.${type}_${key}"]`);
      assert.equal(await control.count(), 1, 'missing payment control ' + key);
      if (
        await control.evaluate(
          (element) => element instanceof HTMLSelectElement,
        )
      )
        await control.selectOption({ value });
      else await control.fill(value);
    }
    const picker = form.locator(
      `select[name="relation:${ns}relation.${type}_supplier"]`,
    );
    assert.equal(
      await picker.locator(`option[value="${supplier}"]`).count(),
      1,
      'the payment form did not offer the supplier',
    );
    await picker.selectOption(supplier);
    const inputs = await controls(form);
    for (const [key, expected] of Object.entries(values))
      assert.deepEqual(
        inputs.getAll('value:' + ns + 'field.' + type + '_' + key),
        [expected],
        'wrong submitted payment field ' + key,
      );
    assert.deepEqual(
      inputs.getAll('relation:' + ns + 'relation.' + type + '_supplier'),
      [supplier],
      'wrong submitted supplier',
    );
    assert.equal(
      inputs.get('operationId'),
      ns + 'operation.' + type + '_create',
    );
    assert.ok(
      inputs.get('_csrf') && inputs.get('idempotencyKey'),
      'missing payment form controls',
    );
    const id = inputs.get('recordId');
    assert.ok(id, 'missing new payment record id');
    const saved = await visit(action, inputs);
    assert.equal(saved.status, 200, 'payment entry refused');
    assert.ok(
      !saved.html.includes('data-diagnostic-code="OPERATION_'),
      'payment entry returned a diagnostic',
    );
    return id;
  } finally {
    await browser.close();
  }
}

async function controls(form: Locator) {
  return new URLSearchParams(
    await form.evaluate((element) => {
      if (!(element instanceof HTMLFormElement) || !element.checkValidity())
        throw new Error('the form inputs did not pass form validation');
      return Array.from(
        new FormData(element),
        ([key, value]): [string, string] => [key, String(value)],
      );
    }),
  );
}

// The signed-in transport submits the actual issue form. The separate
// confirmation waits until the caller has checked that review wrote nothing.
export async function checkStaffIssueReview(
  f: BrowserStaffFixture,
  visit: Awaited<ReturnType<typeof planningSession>>['visit'],
  type: string,
  record: string,
  revision: number,
  review: {
    readonly summary: string;
    readonly rows: readonly (readonly string[])[];
  },
) {
  const ns = 'northstar.app:';
  const scope = ns + 'parameter.' + type + '_get_legal_entity_scope';
  const surface = ns + 'surface.' + type + '_detail';
  const operation = ns + 'operation.' + type + '_action_issue';
  const opened = await visit(
    '/?' + new URLSearchParams({ surface, record, [scope]: f.company }),
  );
  assert.equal(opened.status, 200, type + ' detail unavailable');
  const browser = await launchStaffBrowser(f);
  try {
    const page = await browser.newPage({ javaScriptEnabled: false });
    await page.route('**/*', (route) => route.abort());
    page.setDefaultTimeout(10_000);
    await page.setContent(opened.html);
    const issue = page.locator('form[method="post"]').filter({
      has: page.locator(`input[name="operationId"][value="${operation}"]`),
    });
    assert.equal(await issue.count(), 1, type + ' issue control unavailable');
    assert.equal(
      await issue.locator('button[type="submit"]:enabled').count(),
      1,
    );
    const action = await issue.getAttribute('action');
    assert.ok(action && action.startsWith('/?'), 'missing issue action');
    const params = new URLSearchParams(action.slice(2));
    assert.equal(params.get('surface'), surface);
    assert.equal(params.get('record'), record);
    assert.equal(params.get(scope), f.company);
    const request = await controls(issue);
    assert.deepEqual(request.getAll('recordId'), [record]);
    assert.deepEqual(request.getAll('expectedRevision'), [String(revision)]);
    assert.deepEqual(request.getAll('operationId'), [operation]);
    assert.ok(request.get('_csrf') && request.get('idempotencyKey'));
    assert.ok(!request.has('confirmationGrant'));
    const offered = await visit(action, request);
    assert.equal(offered.status, 200, type + ' issue preview refused');
    await page.setContent(offered.html);
    const preview = page.locator('main[data-confirmation-step="preview"]');
    assert.equal(await preview.count(), 1);
    assert.equal(
      await preview.getByText(review.summary, { exact: true }).count(),
      1,
    );
    assert.deepEqual(
      await preview
        .locator('tbody tr')
        .evaluateAll((rows) =>
          rows.map((row) =>
            Array.from(row.querySelectorAll('td'), (cell) => cell.textContent),
          ),
        ),
      review.rows,
    );
    const form = preview.locator('form[method="post"]');
    assert.equal(await form.count(), 1);
    assert.equal(await form.getAttribute('action'), action);
    assert.equal(
      await form.locator('button[type="submit"]:enabled').count(),
      1,
    );
    const confirm = await controls(form);
    for (const name of ['operationId', 'recordId', 'idempotencyKey'])
      assert.ok(
        confirm.getAll(name).length === 1 &&
          confirm.get(name) === request.get(name),
        'changed confirmation ' + name,
      );
    assert.ok(
      confirm.get('_csrf') && confirm.get('confirmationGrant'),
      'missing confirmation controls',
    );
    return async () => {
      // The test proxy alternates two pilots. Return to the one that signed
      // this preview before posting its unmodified form.
      const other = await visit(action);
      assert.notEqual(other.instance, offered.instance);
      assert.equal(other.status, 200);
      const submit = async () => {
        const response = await visit(action, confirm);
        assert.equal(response.instance, offered.instance);
        assert.equal(response.status, 200, 'issue refused');
        assert.ok(
          response.html.includes(
            'role="status" data-operation-intent="command" data-trust-linked="true"',
          ),
          'no linked command receipt for this issue',
        );
        assert.ok(
          response.html.includes(
            `data-data-state="exact" data-record-id="${record}"`,
          ) ||
            response.html.includes(
              `class="record-technical" data-record-id="${record}"`,
            ),
          'the confirmed issue did not return the payment detail',
        );
        return response.status;
      };
      const status = await submit();
      return {
        requestKey: confirm.get('idempotencyKey')!,
        async retry() {
          const refused = await visit(action, confirm);
          assert.notEqual(refused.instance, offered.instance);
          assert.ok(
            refused.html.includes('OPERATION_CONFIRMATION_REQUIRED'),
            'a second pilot accepted the confirmation',
          );
          assert.equal(
            await submit(),
            status,
            'the signing pilot did not replay the issue',
          );
        },
      };
    };
  } finally {
    await browser.close();
  }
}
