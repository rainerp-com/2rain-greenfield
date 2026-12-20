import assert from 'node:assert/strict';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import {
  ACCOUNT_PUT_ACTION,
  assertBooksTaskDone,
  staffBooksForm,
} from './staff-books-form.js';
import { assertSeatedBookkeeper } from './staff-books-start.js';
import { checkStaffPostingReview } from './staff-payment-form.js';
import type { planningSession } from './staff-planning-session.js';
import type { StaffPages } from './staff-record-pages.js';

// FROM-BLANK-JOURNEYS-1. Reads used only to observe what the signed-in
// steps stored. Nothing here writes; every write goes through a signed-in
// page (staff-record-pages.ts) or a debt in from-blank-debts.ts.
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

/** The workflow state of one stored record of a published type. */
export async function stateOf(
  f: BrowserStaffFixture,
  type: string,
  id: string,
) {
  const { rows } = await f.pool.query<{ state: string }>(
    `SELECT ${physicalNameFor('column', ns + 'derived_state_field.machine.' + type)} AS state
     FROM north_star_module.${physicalNameFor('table', ns + 'entity.' + type)}
     WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND record_id=$4`,
    [f.realm.tenantId, f.realm.environmentId, f.company, id],
  );
  assert.equal(rows.length, 1, 'expected one ' + type + ' ' + id);
  return rows[0]!.state.replace(ns + 'state.' + type + '_', '');
}

export function today() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone,
  }).format(new Date());
}

/** What an issue preview page showed, as `checkStaffPostingReview` read it. */
export type ShownPreview = {
  readonly summary: string;
  readonly rows: readonly (readonly string[])[];
};

/**
 * Issue a saved draft through its signed-in record page: the owner reaches
 * it from its list, presses Issue, reads the preview on that page and
 * confirms the unchanged form. OWNER-JOURNEYS-3: the preview is read from
 * the page only; `expected` checks it against the journey's own amounts.
 */
export async function issueThroughForm(
  f: BrowserStaffFixture,
  session: Awaited<ReturnType<typeof planningSession>>,
  pages: StaffPages,
  listLabel: string,
  type: string,
  id: string,
  expected: (shown: ShownPreview) => void,
) {
  const draft = await documentOf(f, type, id);
  assert.equal(draft.state, 'draft');
  await pages.record(listLabel, id);
  let shown: ShownPreview | undefined;
  const confirm = await checkStaffPostingReview(
    f,
    session.visit,
    type,
    id,
    draft.revision,
    (preview) => {
      shown = preview;
      expected(preview);
    },
  );
  assert.ok(shown, 'the issue preview was not read');
  assert.equal(
    (await documentOf(f, type, id)).state,
    'draft',
    'the preview issued ' + type,
  );
  await confirm();
  const issued = await documentOf(f, type, id);
  assert.equal(issued.state, 'open', type + ' was not issued');
  assert.ok(issued.number, type + ' has no number');
  return { ...issued, number: issued.number, preview: shown };
}

/**
 * The starter chart has two cash accounts. The owner marks one inactive on
 * the company page ("Put account") so payments post to the other, under the
 * install seat's books configuration.
 */
export async function ownerRetiresAccount(
  f: BrowserStaffFixture,
  session: Awaited<ReturnType<typeof planningSession>>,
  account: { code: string; kind: string; label: string },
) {
  // OWNER-SEAT-1: the install seat holds books configuration.
  await assertSeatedBookkeeper(
    f.pool,
    f.realm,
    session.actor.principalId,
    f.company,
  );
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

/** The live lines of one header (a read, for the ids later links name). */
export async function linesOf(
  f: BrowserStaffFixture,
  type: string,
  parent: string,
) {
  const link = physicalNameFor(
    'column',
    ns + 'relation.' + type + '_lines_parent/target-record-id',
  );
  const { rows } = await f.pool.query<{ id: string }>(
    `SELECT record_id AS id
       FROM north_star_module.${physicalNameFor('table', ns + 'entity.' + type + '_lines')}
      WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3
        AND archived_at IS NULL AND ${link}=$4
      ORDER BY record_id`,
    [f.realm.tenantId, f.realm.environmentId, f.company, parent],
  );
  return rows.map((row) => row.id);
}

/** The prior UTC day at noon: inside the Edmonton posting window. */
export function yesterdayNoon() {
  const day = new Date();
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10) + 'T12:00';
}
