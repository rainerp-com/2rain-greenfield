"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * ROLE-SHARED-2: whether another company uses a shared record is asked of the
 * tables of the engines too, by name. A table made later that names a record
 * must be asked as well, or stand here with the reason why it need not.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
/** Rows about a record of a company, or a paper of one: that record names the
 * contact itself, by a link or by its stored id, and is asked. */
const HANGS_ON_A_RECORD = `address_geocodes bill_clearing_claims booking_owner_cursors booking_resources
  contact_access_events contact_decisions contact_enrollments contact_grants cost_hours cost_plans cost_waits custody_events daily_items
  docgen_raised_records document_match_evaluations document_tax_assessments fixed_assets inventory_document_grants
  intercompany_bills inventory_movement_facts ledger_entries ledger_journal_repeat_drafts ledger_journal_repeats ledger_recognition_credits
  ledger_recognition_reductions ledger_recognition_runs line_fill_claims open_item_carry_ins open_item_issued_numbers
  open_item_post_dispositions open_item_send_withdrawals open_item_sends open_item_target_sources open_item_void_undos
  open_item_voids own_equipment_moves record_codes record_creation_occurrences record_holds record_move_approvals signature_obligations
  stock_clearing_entitlements stock_cost_additions stock_expired_taken stock_finishes supplier_credit_claims
  time_entry_heads time_entry_revisions work_log_entries work_log_records`;
/** Files, work in progress and the running of the platform: no company's use. */
const NO_COMPANYS_USE = `bulk_job_records capability_engine_grants communication_record confirmation_grants current_policy_permission_grants
  document_upload_staging document_versions file_import_changes file_import_records file_import_returns personal_inbox staff_authentication_audit
  task_journal_dismissals task_journals workflow_condition_gaps workflow_condition_states workflow_date_registrations
  workflow_instances workflow_record_waits`;
/** Somebody who took part is linked to the record by the message's own link. */
const LINKED_BESIDE = 'communication_participants';
const NAMES_A_RECORD = /(contact|customer|party|counterparty|record|supplier|vendor|person|payer|owner|holder|subject|target|source|object|resource)(_party|_record)?_id$/u;
(0, node_test_1.default)('every table that names a record is asked, or says why not', () => {
    const { columns } = JSON.parse((0, node_fs_1.readFileSync)('db/schema.snapshot.json', 'utf8'));
    const { routines } = JSON.parse((0, node_fs_1.readFileSync)('db/schema.snapshot.json', 'utf8'));
    const asks = routines.find(({ name }) => name === 'shared_of_one_company').definition;
    const known = new Set([HANGS_ON_A_RECORD, NO_COMPANYS_USE, LINKED_BESIDE].join(' ').split(/\s+/u));
    const naming = new Set(columns
        .filter((one) => one.schema === 'platform' && NAMES_A_RECORD.test(one.column_name))
        .map((one) => one.relation));
    strict_1.default.ok(naming.size > 50, 'the schema was not read');
    const asked = (table) => new RegExp(`platform\\.${table}\\b`, 'u').test(asks);
    strict_1.default.deepEqual([...naming].filter((table) => !asked(table) && !known.has(table)), [], 'a table names a record and shared_of_one_company does not ask it');
    // Nothing here that is gone, or that is asked after all.
    strict_1.default.deepEqual([...known].filter((table) => !naming.has(table) || asked(table)), []);
});
