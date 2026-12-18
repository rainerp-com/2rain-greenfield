import assert from 'node:assert/strict';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import {
  ACCOUNT_PUT_ACTION,
  assertBooksTaskDone,
  staffBooksForm,
} from './staff-books-form.js';
import { provisionStaffBookkeeper } from './staff-books-start.js';
import { staffBillingCommands } from './staff-issued-invoice.js';
import { checkStaffPostingReview } from './staff-payment-form.js';
import type { planningSession } from './staff-planning-session.js';

// FROM-BLANK-JOURNEYS-1. Reads used only to observe what the signed-in
// steps stored. Nothing here writes; every write goes through a signed-in
// request or a debt in from-blank-debts.ts.
const ns = 'northstar.app:';

/** The company's ledger net (debit minus credit, minor units) by role. */
export async function netByRole(f: BrowserStaffFixture) {
  const { rows } = await f.pool.query<{ role: string; net: string }>(
    `SELECT replace(l.role_id,'northstar.ledger:role.','') AS role,
       sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
     FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
     WHERE (x.tenant_id,x.environment_id,x.company_id)=($1,$2,$3)
     GROUP BY l.role_id ORDER BY l.role_id`,
    [f.realm.tenantId, f.realm.environmentId, f.company],
  );
  return Object.fromEntries(rows.map((row) => [row.role, row.net]));
}

/** One stored document header of a published open item type. */
export async function documentOf(
  f: BrowserStaffFixture,
  type: string,
  id: string,
) {
  const column = (name: string) =>
    physicalNameFor('column', ns + 'field.' + type + '_' + name);
  const { rows } = await f.pool.query<{
    revision: number;
    number: string | null;
    state: string;
    balance: string;
  }>(
    `SELECT revision::int, ${column('number')} AS number,
       ${physicalNameFor('column', ns + 'derived_state_field.machine.' + type)} AS state,
       trim_scale(${column('balance')})::text AS balance
     FROM north_star_module.${physicalNameFor('table', ns + 'entity.' + type)}
     WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND record_id=$4`,
    [f.realm.tenantId, f.realm.environmentId, f.company, id],
  );
  assert.equal(rows.length, 1, 'expected one ' + type + ' ' + id);
  const row = rows[0]!;
  return { ...row, state: row.state.replace(ns + 'state.' + type + '_', '') };
}

export function today() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone,
  }).format(new Date());
}

/**
 * Issue a saved draft through its signed-in detail page: the owner submits
 * the issue control, reads the preview and confirms the unchanged form. The
 * expected preview is read from the gateway (debt serviceSendsOwnerCommand).
 */
export async function issueThroughForm(
  f: BrowserStaffFixture,
  session: Awaited<ReturnType<typeof planningSession>>,
  type: string,
  id: string,
) {
  const { entry, operationGateway } = await staffBillingCommands(
    f,
    session.handle,
  );
  const { review } = await entry.run({}, (view) =>
    operationGateway.prepareIssueConfirmation(
      view,
      ns + 'operation.' + type + '_action_issue',
      id,
      f.company,
    ),
  );
  const draft = await documentOf(f, type, id);
  assert.equal(draft.state, 'draft');
  const confirm = await checkStaffPostingReview(
    f,
    session.visit,
    type,
    id,
    draft.revision,
    review,
  );
  await confirm();
  const issued = await documentOf(f, type, id);
  assert.equal(issued.state, 'open', type + ' was not issued');
  assert.ok(issued.number, type + ' has no number');
  return { ...issued, number: issued.number };
}

/**
 * The starter chart has two cash accounts. The owner marks one inactive on
 * the company page ("Put account") so payments post to the other; the books
 * permission is still a temporary operator grant.
 */
export async function ownerRetiresAccount(
  f: BrowserStaffFixture,
  session: Awaited<ReturnType<typeof planningSession>>,
  account: { code: string; kind: string; label: string },
) {
  const setup = await provisionStaffBookkeeper(
    f.pool,
    f.realm,
    session.actor.principalId,
    f.company,
    f.debts,
  );
  try {
    const sent = await staffBooksForm(f, session.handle).run(
      f.company,
      ACCOUNT_PUT_ACTION,
      {
        ...account,
        active: 'no',
        prior_label: account.label,
        prior_active: 'yes',
      },
    );
    assertBooksTaskDone(sent.confirmed.html, ACCOUNT_PUT_ACTION);
  } finally {
    await setup.revoke();
  }
  const { rows } = await f.pool.query(
    `SELECT active FROM platform.ledger_accounts
      WHERE (tenant_id,environment_id,company_id,account_code)=($1,$2,$3,$4)`,
    [f.realm.tenantId, f.realm.environmentId, f.company, account.code],
  );
  assert.deepEqual(rows, [{ active: false }], 'the account is still active');
}

/** Seconds spent in each journey phase. Diagnostics only, never a gate. */
export function phaseClock() {
  let last = performance.now();
  const seconds: Record<string, number> = {};
  return {
    mark(phase: string) {
      const now = performance.now();
      seconds[phase] = Math.round((now - last) / 1000);
      last = now;
    },
    seconds,
  };
}
