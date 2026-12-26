import type { Locator } from '@playwright/test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { launchStaffBrowser } from './staff-browser-sign-in.js';
import type { planningSession } from './staff-planning-session.js';

/**
 * TASKS-SURVIVE-1: a confirmation drawn by another pilot (or before a
 * restart) is answered "This review has expired" with Review again; it
 * writes nothing (was OPERATION_CONFIRMATION_REQUIRED).
 */
export const EXPIRED_REVIEW = 'data-diagnostic-code="OPERATION_REVIEW_EXPIRED"';

// Exercise the signed-in HTTP path. Chromium parses the server's form and
// serializes its successful controls, without running the page's scripts.
// The existing session transport performs both requests. No authority is added.
export async function enterStaffPayment(
  f: BrowserStaffFixture,
  visit: Awaited<ReturnType<typeof planningSession>>['visit'],
  type: string,
  values: Readonly<Record<string, string>>,
  party: { relation: string; recordId: string },
) {
  const started = performance.now();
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
    const relation =
      'relation:' + ns + 'relation.' + type + '_' + party.relation;
    const picker = form.locator(`select[name="${relation}"]`);
    assert.equal(
      await picker.locator(`option[value="${party.recordId}"]`).count(),
      1,
      'the payment form did not offer the selected party',
    );
    await picker.selectOption(party.recordId);
    const inputs = await controls(form);
    for (const [key, expected] of Object.entries(values))
      assert.deepEqual(
        inputs.getAll('value:' + ns + 'field.' + type + '_' + key),
        [expected],
        'wrong submitted payment field ' + key,
      );
    assert.deepEqual(
      inputs.getAll(relation),
      [party.recordId],
      'wrong submitted party',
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
    console.log(
      JSON.stringify({
        partyRelation: party.relation,
        paymentFormThroughSaveMs: Math.round(performance.now() - started),
      }),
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

// The signed-in transport submits the actual issue or void form. The separate
// confirmation waits until the caller has checked that review wrote nothing.
export async function checkStaffPostingReview(
  f: BrowserStaffFixture,
  visit: Awaited<ReturnType<typeof planningSession>>['visit'],
  type: string,
  record: string,
  revision: number,
  review:
    | 'void'
    | {
        readonly summary: string;
        readonly rows: readonly (readonly string[])[];
      }
    // OWNER-JOURNEYS-3: the preview as the page shows it, checked by the
    // caller against its own expected amounts (no service preview).
    | ((shown: {
        readonly summary: string;
        readonly rows: readonly (readonly string[])[];
      }) => void),
) {
  const ns = 'northstar.app:';
  const scope = ns + 'parameter.' + type + '_get_legal_entity_scope';
  const surface = ns + 'surface.' + type + '_detail';
  const command = review === 'void' ? 'void' : 'issue';
  const operation = ns + 'operation.' + type + '_action_' + command;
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
    const control = page.locator('form[method="post"]').filter({
      has: page.locator(`input[name="operationId"][value="${operation}"]`),
    });
    assert.equal(
      await control.count(),
      1,
      type + ' ' + command + ' control unavailable',
    );
    assert.equal(
      await control.locator('button[type="submit"]:enabled').count(),
      1,
    );
    const action = await control.getAttribute('action');
    assert.ok(
      action && action.startsWith('/?'),
      'missing ' + command + ' action',
    );
    const params = new URLSearchParams(action.slice(2));
    assert.equal(params.get('surface'), surface);
    assert.equal(params.get('record'), record);
    assert.equal(params.get(scope), f.company);
    const request = await controls(control);
    assert.deepEqual(request.getAll('recordId'), [record]);
    assert.deepEqual(request.getAll('expectedRevision'), [String(revision)]);
    assert.deepEqual(request.getAll('operationId'), [operation]);
    assert.ok(request.get('_csrf') && request.get('idempotencyKey'));
    assert.ok(!request.has('confirmationGrant'));
    let offered = await visit(action, request);
    assert.equal(
      offered.status,
      200,
      type + ' ' + command + ' preview refused',
    );
    if (review === 'void') {
      // MONEY-ASKS-1: a void asks why before it is reviewed.
      await page.setContent(offered.html);
      const question = page.locator('main[data-void-question] form');
      assert.equal(await question.count(), 1);
      assert.equal(
        await page.locator('input[name="confirmationGrant"]').count(),
        0,
      );
      await question
        .locator('input[name="voidReason"]')
        .fill('Entered by mistake');
      // Asked only where its lines would become due again.
      const again = question.locator('input[name="voidAgain"][value="bill"]');
      if (await again.count()) await again.check();
      offered = await visit(action, await controls(question));
      assert.equal(offered.status, 200, type + ' void answer refused');
    } else {
      // CREDIT-FREES-1: a credit of all of a billed line asks whether it is
      // billed again. These cases leave it billed, as before the question.
      await page.setContent(offered.html);
      const question = page.locator('main[data-void-question] form');
      if (await question.count()) {
        assert.equal(
          await page.locator('input[name="confirmationGrant"]').count(),
          0,
        );
        await question.locator('input[value="notBilled"]').check();
        offered = await visit(action, await controls(question));
        assert.equal(offered.status, 200, type + ' answer refused');
      }
    }
    await page.setContent(offered.html);
    const preview = page.locator('main[data-confirmation-step="preview"]');
    assert.equal(await preview.count(), 1);
    if (typeof review === 'function') {
      const paragraphs = (
        await preview
          .locator('p:not([role="alert"]):not(.eyebrow)')
          .allTextContents()
      ).filter((text) => text !== 'Check the details, then confirm.');
      review({
        summary: paragraphs[0] ?? '',
        rows: await preview
          .locator('tbody tr')
          .evaluateAll((rows) =>
            rows.map((row) =>
              Array.from(
                row.querySelectorAll('td'),
                (cell) => cell.textContent ?? '',
              ),
            ),
          ),
      });
    } else if (review !== 'void') {
      assert.equal(
        await preview.getByText(review.summary, { exact: true }).count(),
        1,
      );
      assert.deepEqual(
        await preview
          .locator('tbody tr')
          .evaluateAll((rows) =>
            rows.map((row) =>
              Array.from(
                row.querySelectorAll('td'),
                (cell) => cell.textContent,
              ),
            ),
          ),
        review.rows,
      );
    }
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
    if (review === 'void') {
      assert.deepEqual(confirm.getAll('expectedRevision'), [String(revision)]);
      // An ordinary void binds the revision carried by the form. Change only
      // that control and submit on the signing pilot before the real request.
      const altered = new URLSearchParams(confirm);
      altered.set('expectedRevision', String(revision - 1));
      assert.notEqual((await visit(action)).instance, offered.instance);
      const refused = await visit(action, altered);
      assert.equal(refused.instance, offered.instance);
      assert.equal(refused.status, 422);
      assert.match(
        refused.html,
        /data-diagnostic-code="OPERATION_CONFIRMATION_STALE"/u,
      );
    }
    return async () => {
      // The test proxy alternates two pilots. Return to the one that signed
      // this preview before posting its unmodified form.
      const other = await visit(action);
      assert.notEqual(other.instance, offered.instance);
      assert.equal(other.status, 200);
      const submit = async () => {
        const response = await visit(action, confirm);
        assert.equal(response.instance, offered.instance);
        assert.equal(response.status, 200, command + ' refused');
        assert.ok(
          response.html.includes(
            'role="status" data-operation-intent="command" data-trust-linked="true"',
          ),
          'no linked command receipt for ' + command,
        );
        assert.ok(
          response.html.includes(
            `data-data-state="exact" data-record-id="${record}"`,
          ) ||
            response.html.includes(
              `class="record-technical" data-record-id="${record}"`,
            ),
          'the confirmed ' + command + ' did not return the payment detail',
        );
        return response.status;
      };
      const status = await submit();
      return {
        requestKey: confirm.get('idempotencyKey')!,
        async retry() {
          if (review === 'void') {
            const other = await visit(action);
            assert.notEqual(other.instance, offered.instance);
            assert.equal(other.status, 200);
          } else {
            const refused = await visit(action, confirm);
            assert.notEqual(refused.instance, offered.instance);
            // TASKS-SURVIVE-1: another pilot answers that the review
            // expired (Review again), and writes nothing.
            assert.ok(
              refused.html.includes(EXPIRED_REVIEW),
              'a second pilot accepted the confirmation',
            );
          }
          assert.equal(
            await submit(),
            status,
            'the signing pilot did not replay the ' + command,
          );
        },
      };
    };
  } finally {
    await browser.close();
  }
}

// Match the approval consumed by this form, then verify a retry keeps
// the same invocation. Callers compare the document and its ledger as well.
export async function retryStaffIssue(
  session: Awaited<ReturnType<typeof planningSession>>,
  operation: string,
  submitted: { requestKey: string; retry(): Promise<void> },
) {
  const { pool, tenantId, environmentId } = session;
  const approval = async () =>
    (
      await pool.query(
        `SELECT grant_id, invocation_id, consumed_xact::text AS consumed
     FROM platform.open_item_approval_grants
     WHERE tenant_id=$1 AND environment_id=$2 AND operation_id=$3 AND request_key=$4
     AND principal_id=$5`,
        [
          tenantId,
          environmentId,
          operation,
          submitted.requestKey,
          session.actor.principalId,
        ],
      )
    ).rows;
  const accepted = await approval();
  assert.equal(accepted.length, 1);
  assert.ok(accepted[0]!.invocation_id && accepted[0]!.consumed);
  await submitted.retry();
  assert.deepEqual(
    await approval(),
    accepted,
    'retry changed the accepted approval',
  );
}

// Use the same published void flow for outgoing payments and customer refunds.
// Defer confirmation so each caller can verify its own balances before posting.
export async function checkStaffVoidReview(
  f: BrowserStaffFixture,
  session: Awaited<ReturnType<typeof planningSession>>,
  type: string,
  record: string,
  revision: number,
) {
  const confirm = await checkStaffPostingReview(
    f,
    session.visit,
    type,
    record,
    revision,
    'void',
  );
  const { pool, tenantId, environmentId } = session;
  return async () => {
    const voided = await confirm();
    const receipts = async () =>
      (
        await pool.query(
          `SELECT invocation_id::text FROM platform.semantic_operation_receipts
       WHERE tenant_id=$1 AND environment_id=$2 AND action_id=$3 AND idempotency_key=$4
         AND mutation_result->>'recordId'=$5`,
          [
            tenantId,
            environmentId,
            'northstar.app:operation.' + type + '_action_void',
            voided.requestKey,
            record,
          ],
        )
      ).rows;
    const firstReceipt = await receipts();
    assert.equal(firstReceipt.length, 1, 'missing accepted void receipt');
    assert.ok(firstReceipt[0]!.invocation_id);

    return {
      async retry() {
        await voided.retry();
        assert.deepEqual(
          await receipts(),
          firstReceipt,
          'retry changed the accepted void receipt',
        );
      },
    };
  };
}

// Follow the actual offer. A saved link must stop working after settlement.
export async function checkOpenBalances(
  f: BrowserStaffFixture,
  visit: Awaited<ReturnType<typeof planningSession>>['visit'],
  type: string,
  record: string,
  paymentNumber: string,
  allocation: string,
  targetType: string,
  target: string,
  number: string,
  amount: string,
  matching?: {
    balance: string;
    otherPartyDocument: string;
    overPayment: string;
  },
  /** Applications the payment shows after this one (the same document may repeat). */
  appliedLines = 1,
) {
  const ns = 'northstar.app:';
  const scope = ns + 'parameter.' + type + '_get_legal_entity_scope';
  const path =
    '/?' +
    new URLSearchParams({
      surface: ns + 'surface.' + type + '_detail',
      record,
      [scope]: f.company,
    });
  const opened = await visit(path);
  assert.equal(opened.status, 200);
  const links = [
    ...opened.html.matchAll(/<a href="([^"]+)">Show open balances<\/a>/gu),
  ];
  assert.equal(links.length, 1, 'missing open balances link on ' + type);
  const href = links[0]![1]!.replaceAll('&amp;', '&');
  assert.equal(href, path + '&openBalances=1');
  const shown = await visit(href);
  assert.equal(shown.status, 200);
  const browser = await launchStaffBrowser(f);
  try {
    const page = await browser.newPage({ javaScriptEnabled: false });
    await page.route('**/*', (route) => route.abort());
    page.setDefaultTimeout(10000);
    await page.setContent(shown.html);
    const form = page
      .getByRole('region', { name: 'Open balances' })
      .locator('form[method="post"]');
    assert.equal(await form.count(), 1);
    assert.equal(await form.getAttribute('action'), href);
    const choice = form.getByRole('combobox', { name: 'Document' });
    const options = choice.locator('option:not([value=""])');
    assert.equal(await options.count(), 1);
    assert.equal(await options.getAttribute('value'), target);
    const reference = await options.innerText();
    const due = matching?.balance ?? amount;
    assert.ok(
      reference.includes(number + ' · CAD '),
      'wrong document for ' + type,
    );
    assert.ok(
      reference.endsWith(' · CAD ' + due) ||
        reference.endsWith(' · CAD ' + due + '.00'),
      'wrong balance for ' + type,
    );
    await choice.selectOption(target);
    await form.getByLabel('Amount to apply (CAD)').fill(amount);
    assert.equal(
      await form.getByRole('button', { name: 'Review payment' }).count(),
      1,
    );
    const review = await controls(form);
    assert.ok(review.get('_csrf'));
    const applyId = ns + 'operation.' + allocation + '_create';
    assert.deepEqual(review.getAll('operationId'), [applyId]);
    assert.equal(review.get('paymentAction'), 'review');
    assert.equal(review.get('balanceTarget'), target);
    assert.equal(review.get('balanceAmount'), amount);
    assert.ok(!review.has('confirmationGrant'));
    const refuse = async (
      fields: URLSearchParams,
      change: string,
      value: string,
      reason: string,
    ) => {
      const altered = new URLSearchParams(fields);
      altered.set(change, value);
      const result = await visit(href, altered);
      assert.equal(result.status, 422, change + ' was not refused');
      assert.ok(
        result.html.includes('data-diagnostic-code="' + reason + '"'),
        change + ' refusal',
      );
      return result.instance;
    };
    // A published apply ID is usable only on its bound payment surface.
    const other =
      '/?' +
      new URLSearchParams({
        surface: ns + 'surface.' + targetType + '_detail',
        record: target,
        [ns + 'parameter.' + targetType + '_get_legal_entity_scope']: f.company,
      });
    const document = await visit(other);
    assert.equal(document.status, 200);
    assert.ok(document.html.includes(number));
    const unbound = await visit(other, review);
    assert.equal(unbound.status, 422);
    assert.ok(
      unbound.html.includes('data-diagnostic-code="OPERATION_UNSUPPORTED"'),
    );
    const bare = new URLSearchParams(review);
    bare.delete('paymentAction');
    assert.ok(
      (await visit(href, bare)).html.includes(
        'data-diagnostic-code="OPERATION_UNSUPPORTED"',
      ),
    );
    await refuse(
      review,
      'operationId',
      ns + 'operation.' + type + '_action_issue',
      'OPERATION_UNSUPPORTED',
    );
    await refuse(review, 'balanceAmount', '999', 'OPERATION_INPUT_INVALID');
    await refuse(review, 'balanceTarget', record, 'OPERATION_INPUT_INVALID');
    if (matching) {
      await refuse(
        review,
        'balanceTarget',
        matching.otherPartyDocument,
        'OPERATION_INPUT_INVALID',
      );
      await refuse(
        review,
        'balanceAmount',
        matching.overPayment,
        'OPERATION_INPUT_INVALID',
      );
    }
    const preview = await visit(href, review);
    assert.equal(preview.status, 200, 'could not review the payment');
    await page.setContent(preview.html);
    const card = page.locator('main[data-confirmation-step="preview"]');
    assert.equal(await card.count(), 1);
    assert.equal(
      await card
        .getByText(
          'Apply CAD ' +
            amount +
            ' from ' +
            paymentNumber +
            ' to ' +
            // The name may state an amount itself; the balance comes last.
            reference.slice(0, reference.lastIndexOf(' · CAD ')) +
            '?',
          { exact: true },
        )
        .count(),
      1,
    );
    if (matching) {
      const values = await card.locator('table tbody td').allTextContents();
      assert.deepEqual(values, [
        'CAD ' + amount,
        'CAD ' + due,
        'CAD ' + amount,
      ]);
    }
    const confirm = card.locator('form[method="post"]');
    assert.equal(await confirm.getAttribute('action'), href);
    assert.equal(
      await confirm
        .getByRole('button', { name: 'Confirm payment application' })
        .count(),
      1,
    );
    const accepted = await controls(confirm);
    assert.equal(accepted.get('balanceTarget'), target);
    assert.equal(accepted.get('balanceAmount'), amount);
    assert.deepEqual(accepted.getAll('operationId'), [applyId]);
    assert.equal(accepted.get('paymentAction'), 'apply');
    const applicationId = accepted.get('applicationId');
    assert.ok(
      applicationId &&
        accepted.get('_csrf') &&
        accepted.get('confirmationGrant'),
    );
    const onSigner = async () => {
      const other = await visit(href);
      assert.equal(other.status, 200);
      assert.notEqual(other.instance, preview.instance);
      return other;
    };
    for (const [key, value] of [
      ['balanceAmount', '1'],
      ['balanceTarget', record],
      ['applicationId', record],
    ] as const) {
      await onSigner();
      assert.equal(
        await refuse(accepted, key, value, 'OPERATION_CONFIRMATION_STALE'),
        preview.instance,
      );
    }
    const submit = async () => {
      const result = await visit(href, accepted);
      assert.equal(result.instance, preview.instance);
      assert.equal(result.status, 303, 'application was not accepted');
    };
    return {
      applicationId,
      async confirm() {
        await onSigner();
        await submit();
        return {
          requestKey: applicationId,
          async retry() {
            const settled = await onSigner();
            assert.ok(
              settled.html.includes(
                'data-surface-id="' + ns + 'surface.' + type + '_detail"',
              ),
            );
            assert.ok(settled.html.includes(paymentNumber));
            assert.doesNotMatch(
              settled.html,
              /aria-label="Open balances"|Show open balances/u,
            );
            const details = [
              ...settled.html.matchAll(
                /<a href="([^"]+)">Show applied amounts<\/a>/gu,
              ),
            ];
            assert.equal(details.length, 1);
            const link = details[0]![1]!.replaceAll('&amp;', '&');
            assert.equal(link, path + '&openBalances=applied');
            const applied = await visit(link);
            assert.equal(applied.status, 200);
            const section = applied.html.match(
              /<section aria-label="Applied amounts">([\s\S]*?)<\/section>/u,
            )?.[1];
            assert.ok(section, 'missing applied amounts for ' + type);
            assert.ok(section.includes('<td>' + number + '</td>'));
            assert.ok(
              section.includes('<td>CAD ' + amount + '</td>') ||
                section.includes('<td>CAD ' + amount + '.00</td>'),
            );
            assert.equal(section.match(/<tr><td>/gu)?.length, appliedLines);
            await onSigner();
            await submit();
          },
        };
      },
    };
  } finally {
    await browser.close();
  }
}

// Both signed-in journeys use the same published payment page and separate
// confirmation. The database read is for assertions only.
export function paymentReleasePage(
  f: BrowserStaffFixture,
  session: Awaited<ReturnType<typeof planningSession>>,
  paymentType: string,
  paymentId: string,
  allocation: string,
  shown: 'applied' | 'held' = 'applied',
) {
  const ns = 'northstar.app:';
  const applyId = ns + 'operation.' + allocation + '_create';
  const unapplyId = ns + 'operation.' + allocation + '_archive';
  const paymentPage =
    '/?' +
    new URLSearchParams({
      surface: ns + 'surface.' + paymentType + '_detail',
      record: paymentId,
      [ns + 'parameter.' + paymentType + '_get_legal_entity_scope']: f.company,
    });
  const appliedPage = paymentPage + '&openBalances=' + shown;
  const unescape = (value: string) =>
    value.replaceAll('&quot;', '"').replaceAll('&amp;', '&');
  const forms = (html: string) =>
    [
      ...html.matchAll(
        /<form method="post" action="([^"]+)">([\s\S]*?)<\/form>/gu,
      ),
    ].map(([, action, body]) => ({
      action: unescape(action!),
      fields: new URLSearchParams(
        [
          ...body!.matchAll(
            /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
          ),
        ].map(([, name, value]) => [unescape(name!), unescape(value!)]),
      ),
    }));
  const diagnostic = (html: string) =>
    html.match(/data-diagnostic-code="([^"]+)"/u)?.[1];
  const approvals = async () =>
    (
      await f.pool.query(
        `SELECT grant_id, request_key, invocation_id, consumed_xact::text AS consumed
             FROM platform.open_item_approval_grants
            WHERE tenant_id=$1 AND environment_id=$2 AND operation_id=$3
              AND principal_id=$4`,
        [
          f.realm.tenantId,
          f.realm.environmentId,
          unapplyId,
          session.actor.principalId,
        ],
      )
    ).rows;

  const sendOn = (instance: string) => {
    // Each listener signs with its own key; send every confirmation to the
    // listener that issued it.
    const onSigner = async () => {
      for (let tries = 0; tries < 2; tries++)
        if ((await session.visit(paymentPage)).instance !== instance) return;
      assert.fail('the session did not alternate between both listeners');
    };
    const send = async (fields: URLSearchParams) => {
      await onSigner();
      const result = await session.visit(appliedPage, fields);
      assert.equal(result.instance, instance);
      return result;
    };

    return send;
  };
  return {
    applyId,
    paymentPage,
    appliedPage,
    forms,
    diagnostic,
    releaseApprovals: approvals,
    sendOn,
  };
}

/**
 * SIGNED-SETTLEMENT-COMPLETE-1: release one shown application from the
 * payment's applied amounts through the same review and confirmation as
 * every other journey. `unchanged` runs after each refusal and the review;
 * the caller checks the released state after `confirm` and `replay`.
 */
export async function releaseOnStaffPaymentPage(
  f: BrowserStaffFixture,
  session: Awaited<ReturnType<typeof planningSession>>,
  paymentType: string,
  paymentId: string,
  allocation: string,
  expected: {
    readonly applicationId: string;
    readonly revision: number;
    readonly summary: RegExp;
    readonly unchanged: () => Promise<void>;
    /** DEPOSIT-HOLD-1: money held for a record has its own list. */
    readonly held?: true;
  },
) {
  const page = paymentReleasePage(
    f,
    session,
    paymentType,
    paymentId,
    allocation,
    expected.held ? 'held' : 'applied',
  );
  const { appliedPage, forms, diagnostic, releaseApprovals, sendOn } = page;
  const { applicationId, revision, unchanged } = expected;
  assert.deepEqual(await releaseApprovals(), []);
  const shown = await session.visit(appliedPage);
  assert.equal(shown.status, 200);
  const section = shown.html.match(
    expected.held
      ? /<section aria-label="Held amounts">([\s\S]*?)<\/section>/u
      : /<section aria-label="Applied amounts">([\s\S]*?)<\/section>/u,
  )?.[1];
  assert.ok(section, 'missing applied amounts on ' + paymentType);
  const offered = forms(section).filter(
    (form) => form.fields.get('applicationId') === applicationId,
  );
  assert.equal(offered.length, 1, 'no release offered for the application');
  const release = offered[0]!;
  assert.equal(release.action, appliedPage);
  assert.deepEqual(
    [...release.fields.entries()].filter(([name]) => name !== '_csrf'),
    [
      ['operationId', page.applyId],
      ['paymentAction', 'unapplyReview'],
      ['expectedRevision', String(revision)],
      ['applicationId', applicationId],
    ],
  );
  const stale = new URLSearchParams(release.fields);
  stale.set('expectedRevision', String(revision - 1));
  const refused = await session.visit(appliedPage, stale);
  assert.equal(refused.status, 422);
  assert.equal(diagnostic(refused.html), 'OPERATION_CONFIRMATION_STALE');
  await unchanged();
  const reviewed = await session.visit(appliedPage, release.fields);
  assert.equal(reviewed.status, 200, 'could not review the release');
  assert.match(
    reviewed.html,
    expected.summary,
    'the release review did not name the amount and documents',
  );
  await unchanged();
  const [confirm, ...extra] = forms(reviewed.html);
  assert.ok(confirm && !extra.length);
  assert.equal(confirm.fields.get('paymentAction'), 'unapply');
  assert.equal(confirm.fields.get('applicationId'), applicationId);
  assert.ok(confirm.fields.get('confirmationGrant'));
  assert.deepEqual(await releaseApprovals(), [], 'review recorded approval');
  const send = sendOn(reviewed.instance);
  const tampered = new URLSearchParams(confirm.fields);
  tampered.set('applicationId', randomUUID());
  const forged = await send(tampered);
  assert.equal(forged.status, 422);
  assert.equal(diagnostic(forged.html), 'OPERATION_CONFIRMATION_STALE');
  await unchanged();
  // The other listener cannot verify this confirmation.
  const elsewhere = await session.visit(appliedPage, confirm.fields);
  assert.notEqual(elsewhere.instance, reviewed.instance);
  assert.notEqual(elsewhere.status, 303, 'another server accepted a release');
  await unchanged();
  const accepted = await send(confirm.fields);
  assert.equal(accepted.status, 303, 'the release was not accepted');
  const consumed = await releaseApprovals();
  assert.equal(consumed.length, 1, 'expected one consumed release approval');
  assert.equal(consumed[0]!.request_key, consumed[0]!.grant_id);
  assert.ok(consumed[0]!.invocation_id && consumed[0]!.consumed);
  return {
    requestKey: String(consumed[0]!.request_key),
    async replay() {
      const again = await send(confirm.fields);
      assert.equal(again.status, 303, 'the release replay was refused');
      assert.deepEqual(
        await releaseApprovals(),
        consumed,
        'the replay changed the approval',
      );
      const review = await session.visit(appliedPage, release.fields);
      assert.equal(review.status, 422);
      assert.equal(diagnostic(review.html), 'OPERATION_CONFIRMATION_STALE');
    },
  };
}

/**
 * SIGNED-SETTLEMENT-COMPLETE-1: issue a target document (a refund) paid from
 * one chosen credit on its signed-in detail page: choose the credit, review,
 * confirm on the signing server. `retry` shows the other server refuses the
 * same confirmation and the signing server returns the accepted result.
 * The review summary is the caller's to check; nothing is written before
 * confirmation (the caller checks with `unchanged`).
 */
export async function issueOnStaffTargetPage(
  f: BrowserStaffFixture,
  session: Awaited<ReturnType<typeof planningSession>>,
  type: string,
  draft: { readonly id: string; readonly revision: number },
  source: string,
  expected: {
    readonly summary: string;
    readonly unchanged: () => Promise<void>;
  },
) {
  const { visit, handle } = session;
  const ns = 'northstar.app:';
  const operationId = ns + 'operation.' + type + '_action_issue';
  const detail =
    '/?' +
    new URLSearchParams({
      surface: ns + 'surface.' + type + '_detail',
      record: draft.id,
      [ns + 'parameter.' + type + '_get_legal_entity_scope']: f.company,
    });
  const post = (fields: Record<string, string>) =>
    visit(
      detail,
      new URLSearchParams({
        _csrf: csrf(handle),
        operationId,
        recordId: draft.id,
        expectedRevision: String(draft.revision),
        ...fields,
      }),
    );
  const hidden = (html: string, name: string) =>
    new RegExp(`name="${name}" value="([^"]+)"`, 'u').exec(html)?.[1];
  const key = randomUUID();
  const choice = await post({ idempotencyKey: key });
  assert.equal(choice.status, 200, 'no credit choice for ' + type);
  assert.ok(choice.html.includes('data-confirmation-step="choose-source"'));
  assert.ok(
    choice.html.includes(`name="targetIssueSource" value="${source}"`),
    'the chosen credit was not offered',
  );
  assert.ok(!choice.html.includes('confirmationGrant'));
  await expected.unchanged();
  const reviewed = await post({
    idempotencyKey: key,
    targetIssueSource: source,
  });
  assert.equal(reviewed.status, 200, 'could not review ' + type);
  assert.ok(reviewed.html.includes('data-confirmation-step="preview"'));
  assert.ok(
    reviewed.html.includes(expected.summary),
    'the review did not name the credit and its balances',
  );
  assert.equal(hidden(reviewed.html, 'targetIssueSource'), source);
  const confirmationGrant = hidden(reviewed.html, 'confirmationGrant');
  const idempotencyKey = hidden(reviewed.html, 'idempotencyKey');
  assert.ok(confirmationGrant && idempotencyKey === key);
  await expected.unchanged();
  const confirm = () =>
    post({ confirmationGrant, idempotencyKey, targetIssueSource: source });
  const between = await visit(detail);
  assert.notEqual(between.instance, reviewed.instance);
  const confirmed = await confirm();
  assert.equal(confirmed.instance, reviewed.instance);
  assert.ok(
    confirmed.status >= 200 && confirmed.status < 400,
    type + ' confirmation refused',
  );
  assert.doesNotMatch(confirmed.html, /data-diagnostic-code="OPERATION_/u);
  return {
    requestKey: key,
    async retry() {
      const other = await confirm();
      assert.notEqual(other.instance, reviewed.instance);
      assert.ok(
        other.html.includes(EXPIRED_REVIEW),
        'another server accepted the confirmation',
      );
      const again = await confirm();
      assert.equal(again.instance, reviewed.instance);
      assert.equal(again.status, confirmed.status, 'the retry was refused');
    },
  };
}
