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
    const inputs = new URLSearchParams(
      await form.evaluate((element) => {
        if (!(element instanceof HTMLFormElement) || !element.checkValidity())
          throw new Error('the payment inputs did not pass form validation');
        return Array.from(
          new FormData(element),
          ([key, value]): [string, string] => [key, String(value)],
        );
      }),
    );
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
