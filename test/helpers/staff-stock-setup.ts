import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import { stockActions } from '../../packages/postgres-provider/src/stock-setup-review.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { assertBooksTaskDone, staffBooksForm } from './staff-books-form.js';
import { grantStockSetupForTest } from './stock-setup-fixture.js';

export const STOCK_SETUP_ACTION =
  'northstar.app:action.bookkeeping_stock_setup';

/** The plain name the task offers for a released stock action. */
export async function stockActionName(
  pool: Pool,
  realm: { tenantId: string; environmentId: string },
  operationId: string,
) {
  const { rows } = await pool.query<{ release: string; operation: unknown }>(
    `SELECT p.release_id::text AS release, op AS operation
       FROM platform.active_release_pointers p
       JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
       JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
       JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
         AND blob.artifact_kind = 'projectionChunk'
      CROSS JOIN jsonb_array_elements(convert_from(blob.canonical_bytes, 'UTF8')::jsonb->'operations') op
      WHERE (p.tenant_id, p.environment_id) = ($1,$2)
        AND projection.projection_family_id = 'northstar.compiler:projection-family.operation-catalog'`,
    [realm.tenantId, realm.environmentId],
  );
  assert.ok(rows.length > 0, 'no released operation catalog');
  const app = (
    await pool.query<{
      app: { entities?: { entityId: string; label: string }[] };
    }>('SELECT platform.document_app($1,$2,$3) AS app', [
      realm.tenantId,
      realm.environmentId,
      rows[0]!.release,
    ])
  ).rows[0]!.app;
  const actions = stockActions(
    rows[0]!.release,
    rows.map((r) => r.operation),
    Object.fromEntries(
      (app.entities ?? []).map((entity) => [entity.entityId, entity.label]),
    ),
  );
  const action = actions.find((a) => a.operationId === operationId);
  assert.ok(action, operationId + ' is not offered as a stock action');
  assert.equal(
    actions.filter((a) => a.label === action.label).length,
    1,
    'two stock actions share the name ' + action.label,
  );
  return action.label;
}

/** The values the review step resolved and showed, in input order. */
const reviewedValues = (html: string) =>
  [...html.matchAll(/<dd data-task-reviewed>([^<]*)<\/dd>/gu)].map((m) =>
    m[1]!.replaceAll('&amp;', '&').replaceAll('&#39;', "'"),
  );

/**
 * STOCK-ACCOUNT-SETUP-1: the signed-in owner picks one released stock action
 * by the plain name the task offers, names the stock accounts by code on the
 * company record page's "Set up stock accounting" task, sees each account's
 * code, name and kind on the review step, confirms, then sends the same
 * confirm form again and receives the same receipt. The owner's
 * `stock_setup` grant comes from the clearly named test fixture until the
 * owner-seat packet supplies it.
 */
export async function staffStockSetup(
  f: BrowserStaffFixture,
  handle: string,
  principal: string,
) {
  await grantStockSetupForTest(f.pool, f.realm, principal, f.company);
  const form = staffBooksForm(f, handle);
  return async (choice: {
    readonly operation: string;
    readonly inventory: string;
    readonly clearing: string;
    readonly cost?: string;
  }) => {
    const name = await stockActionName(f.pool, f.realm, choice.operation);
    const sent = await form.run(f.company, STOCK_SETUP_ACTION, {
      operation: name,
      inventory: choice.inventory,
      clearing: choice.clearing,
      cost: choice.cost ?? '',
      permanent: 'yes',
    });
    assert.ok(
      /<datalist id="[^"]+" data-task-offered>/u.test(sent.entry) &&
        sent.entry.includes(`<option value="${name}">`),
      'the task did not offer the stock action ' + name + ' by name',
    );
    assert.ok(
      !sent.entry.includes('its identifier'),
      'the task asked for an operation identifier',
    );
    const shown = reviewedValues(sent.review);
    assert.equal(shown[0], name, 'the review did not show the action name');
    for (const [code, kind] of [
      [choice.inventory, 'Inventory asset'],
      [choice.clearing, 'Goods received not billed'],
    ] as const)
      assert.ok(
        shown.some(
          (s) => s.startsWith(code + ' · ') && s.includes(' · ' + kind),
        ),
        `the review did not show ${kind} account ${code} by code, name and kind: ${shown.join(' | ')}`,
      );
    if (choice.cost)
      assert.ok(
        shown.some(
          (s) =>
            s.startsWith(choice.cost + ' · ') && s.includes(' · Cost of sales'),
        ),
        'the review did not show the cost of sales account',
      );
    const receipt = assertBooksTaskDone(
      sent.confirmed.html,
      STOCK_SETUP_ACTION,
    );
    const again = await form.resend(f.company, sent.confirmed, sent.confirm);
    assert.ok(
      assertBooksTaskDone(again.html, 'retry of stock setup') === receipt,
      'the stock setup retry returned another receipt',
    );
  };
}
