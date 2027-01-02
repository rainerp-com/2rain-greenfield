/**
 * ROLE-SHARED-2: whether another company uses a shared record is asked of the
 * tables of the engines too, by name. A table made later that names a record
 * must be asked as well, or stand here with the reason why it need not.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/** Rows about a record of a company, or a paper of one: that record names the
 * contact itself, by a link or by its stored id, and is asked. Who was let in for
 * a customer (`outside_accesses`) hangs on the account of a contact of that
 * customer, and that is asked. */
const HANGS_ON_A_RECORD = `address_geocodes agent_trail agent_trail_ties bank_account_holders bank_line_papers bill_clearing_claims booking_owner_cursors booking_resources connection_acts
  contact_access_events contact_decisions contact_enrollments contact_grants cost_hours cost_plans cost_waits custody_events daily_items
  docgen_raised_records goods_beyond document_match_evaluations document_tax_assessments file_readings fixed_assets inventory_document_grants
  intercompany_bills inventory_movement_facts ledger_entries ledger_journal_repeat_drafts ledger_journal_repeats ledger_recognition_credits
  ledger_recognition_reductions ledger_recognition_runs line_fill_claims no_bill_yet_takes open_item_carry_ins open_item_issued_numbers open_item_old_numbers
  open_item_post_dispositions open_item_send_withdrawals open_item_sends open_item_settlements open_item_target_sources open_item_void_undos
  open_item_voids outside_accesses own_equipment_moves pay_links record_codes record_creation_occurrences record_holds record_move_approvals
  report_papers row_makes signature_obligations
  stock_clearing_entitlements stock_cost_additions stock_expired_taken stock_finishes supplier_credit_claims
  ready_before_answers time_entry_heads time_entry_revisions work_log_entries work_log_records`;
/** Files and the small copies of them, work in progress and the running of the
 * platform: no company's use. */
const NO_COMPANYS_USE = `bulk_job_records older_fill_rows capability_engine_grants communication_record confirmation_grants current_policy_permission_grants
  document_upload_staging document_versions erasing_holds file_import_changes file_import_records file_import_returns list_file_rows outside_feeds outside_pictures outside_takers personal_inbox staff_authentication_audit
  task_journal_dismissals task_journals workflow_condition_gaps workflow_condition_states workflow_date_registrations
  workflow_instances workflow_record_waits`;
/** Somebody who took part is linked to the record by the message's own link. */
const LINKED_BESIDE = 'communication_participants';

const NAMES_A_RECORD =
  /(contact|customer|party|counterparty|record|supplier|vendor|person|payer|owner|holder|subject|target|source|object|resource)(_party|_record)?_id$/u;

test('every table that names a record is asked, or says why not', () => {
  const { columns } = JSON.parse(
    readFileSync('db/schema.snapshot.json', 'utf8'),
  ) as {
    columns: { schema: string; relation: string; column_name: string }[];
  };
  const { routines } = JSON.parse(
    readFileSync('db/schema.snapshot.json', 'utf8'),
  ) as { routines: { name: string; definition: string }[] };
  const asks = routines.find(
    ({ name }) => name === 'shared_of_one_company',
  )!.definition;
  const known = new Set(
    [HANGS_ON_A_RECORD, NO_COMPANYS_USE, LINKED_BESIDE].join(' ').split(/\s+/u),
  );
  const naming = new Set(
    columns
      .filter(
        (one) =>
          one.schema === 'platform' && NAMES_A_RECORD.test(one.column_name),
      )
      .map((one) => one.relation),
  );
  assert.ok(naming.size > 50, 'the schema was not read');
  const asked = (table: string) =>
    new RegExp(`platform\\.${table}\\b`, 'u').test(asks);
  assert.deepEqual(
    [...naming].filter((table) => !asked(table) && !known.has(table)),
    [],
    'a table names a record and shared_of_one_company does not ask it',
  );
  // Nothing here that is gone, or that is asked after all.
  assert.deepEqual(
    [...known].filter((table) => !naming.has(table) || asked(table)),
    [],
  );
});
