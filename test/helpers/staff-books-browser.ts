import assert from 'node:assert/strict';
import type { Browser, Page, Response } from '@playwright/test';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { staffDocumentGateway } from './staff-document-stock.js';
import { ownerPageFor } from './staff-browser-sign-in.js';

const NS = 'northstar.app:';
export async function signedInOwner(browser: Browser, f: BrowserStaffFixture) {
  const { context, page } = await ownerPageFor(browser, f);
  const session = (await context.cookies(f.realm.erpOrigin)).find(
    (c) => c.name === '__Host-erp-session',
  );
  assert.ok(session, 'the owner has no signed-in ERP session');
  const { entry } = await staffDocumentGateway(f, session.value);
  const principal = await entry.run({}, (view) =>
    Promise.resolve(view.principalId),
  );
  return { context, page, principal };
}

/**
 * Runs one task of the released company record page
 * (packages/domain/src/bookkeeping/workspace.ts) as a person does: open the
 * page, press the task's button, type into its labelled fields, review, and
 * confirm. `values` maps each field's visible label to what is typed.
 * Resolves with the shown outcome: 'done', or the diagnostic code shown.
 * Neither page HTML nor typed values are reported.
 */
export async function browserBooksTask(
  page: Page,
  f: BrowserStaffFixture,
  company: string,
  action:
    | 'bookkeeping_books_start_set'
    | 'bookkeeping_account_put'
    | 'bookkeeping_chart_setup',
  values: Readonly<Record<string, string>>,
) {
  const instances: string[] = [];
  const record = (res: Response) => {
    const dest = new URL(res.url());
    if (
      dest.origin === f.realm.erpOrigin &&
      dest.pathname === '/' &&
      res.request().method() === 'POST'
    )
      instances.push(res.headers()['x-test-instance'] ?? 'unknown');
  };
  page.on('response', record);
  try {
    const url = new URL('/', f.realm.erpOrigin);
    url.searchParams.set('surface', NS + 'surface.legal_entity_detail');
    url.searchParams.set('record', company);
    await page.goto(url.href);
    await page
      .locator(`[data-surface-id="${NS}surface.legal_entity_detail"]`)
      .waitFor();
    await page
      .locator(`button[data-action-id="${NS}action.${action}"]`)
      .click();
    const entry = page.locator('form:has(input[name="taskToken"])').filter({
      has: page.locator('button[name="taskStage"][value="prepare"]'),
    });
    await entry.waitFor();
    for (const [label, value] of Object.entries(values))
      await entry.getByLabel(label, { exact: true }).fill(value);
    await entry.locator('button[name="taskStage"][value="prepare"]').click();
    // Review: the confirm button of the prepared task.
    const confirm = page.locator(
      'form:has(input[name="preparedId"]) button[name="taskStage"][value="confirm"]',
    );
    const failure = page.locator('[role="alert"][data-diagnostic-code]');
    await confirm.or(failure).first().waitFor();
    if (!(await confirm.count()))
      return (
        (await failure.first().getAttribute('data-diagnostic-code')) ??
        'prepare refused'
      );
    await confirm.click();
    const result = page.locator('section[data-task-result][role="status"]');
    const refusal = failure;
    await result.or(refusal).first().waitFor();
    if (await result.count()) return 'done';
    return (await refusal.first().getAttribute('data-diagnostic-code')) ?? '';
  } finally {
    page.off('response', record);
    console.log('Books task', action, 'POST instances', instances.join(','));
  }
}
