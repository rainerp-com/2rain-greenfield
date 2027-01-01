/**
 * MERGE-RECORDS-1, round 4: a closed list. When a record is merged away,
 * whatever still points at it is asked, is history, or is a gap somebody chose
 * and wrote down. A new table, a new part of a design or a new kind of block
 * has no answer here, and this test (or the typecheck) fails until it has one:
 * a hold, an exchange, a due rule or a reading adds its line with its packet.
 */
import assert from 'node:assert/strict';
import { lastFunctionText } from '../helpers/last-function-text.js';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import type { DocumentGenerationDeclaration } from '../../packages/canonical-model/src/document-generation.js';
import { VersionedNormalizedApplicationPackageSchema } from '../../packages/canonical-model/src/schemas.js';
import type { LineStockBinding } from '../../packages/canonical-model/src/line-stock.js';
import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';

type Answers = Readonly<Record<string, readonly string[]>>;
const words = (names: string, schema = 'platform') =>
  names
    .trim()
    .split(/\s+/u)
    .map((name) => `${schema}.${name}`);

/** Read before a merge, or moved by it: by what. */
const ASKED: Answers = {
  'a class a unit is a member of, through the view `booking_class_members`':
    words('booking_class_member_rows'),
  'bookings of the record, of a unit it stands for and of finished records that name it: `require_record_archivable`':
    words(` booking_commitments booking_owner_cursors
    booking_resources`),
  'a customer sign-in and a live customer link: `require_record_archivable`':
    words(`
    contact_accounts contact_grants`),
  'who was let in for a customer: it ends in the commit that merges them away, `outside_access_lapsed`':
    words(`
    outside_accesses`),
  'a connected system that keeps the record: `require_record_archivable`':
    words(`
    connection_links`),
  'prices agreed for a customer: `require_record_archivable`': words(`
    billing_list_assignments`),
  "a colleague's sign-in: `require_record_archivable`": words(`
    staff_record_links`),
  'a running clock, and clocked time no issued invoice holds: `require_record_archivable`':
    words(`
    time_entry_heads`),
  'an asset still in the books: `require_record_archivable`': words(`
    fixed_assets`),
  'a proof that a customer is not charged a tax: `tax_proof_stands`': words(`
    tax_customer_proofs`),
  'a customer or supplier that stands for one of our own companies: `intercompany_party_stands`':
    words(`
    intercompany_parties`),
  'what an issued invoice line took up: `open_item_line_invoiced`, `require_record_archivable`':
    words(`
    open_item_supplied_lines`),
  "a supplier's credit still expected: `require_record_archivable`": words(`
    bill_clearing_claims stock_return_credit_uses stock_return_credits_due`),
  'what is expected of a supplier and was drafted for it, which counts for the one that stayed: `mergedParties`':
    words(`
    no_bill_yet_takes no_bill_yet_words`),
  'a record that has another one, or that another one has: `record_holds_among`, `require_record_archivable`':
    words(`
    record_holds`),
  'what a price rule charged and can still charge: `chargesSoFar`': words(`
    billing_charge_sets billing_service_coverage`),
  'stock and its cost, which moves with the part: `readMergeStock`': words(`
    inventory_cost_components inventory_movement_facts`),
  'goods that went to another own company: both documents are posted, and taking them back is refused in words once the part is merged away':
    words(`
    stock_company_moves`),
  'the expiry date of a lot, its switch and a yes to take it: an item followed by lot is never merged away, with nothing on hand either (`trackedItems`)':
    words(`
    stock_expired_taken stock_expired_yes stock_lot_dates stock_lot_rules
    part_rows`),
  'a hold on a lot, a number or a place: an item followed by number is never merged away (`trackedItems`), and a merge takes nothing out of a held place (`stock_hold_check`)':
    words(`
    stock_holds stock_hold_releases`),
  'a cost added to its goods later, whose cents go along with the stock: `readMergeCosts`':
    words(`
    stock_cost_shares`),
  'a cost of the record that waits on an account: `require_record_archivable`':
    words('cost_waits'),
  'goods used on it that the list of stock did not have, while nobody settled them: `require_record_archivable`':
    words('goods_beyond'),
  'the documents that say where a merged record leads: `readMergeDocuments`':
    words(`
    trust_business_change_documents`),
};

/** Keeps the name it had: why nothing is owed on it. */
const HISTORY: Answers = {
  'a number given at a return belongs to that return and the original line, not to the item being merged. Both papers keep their lines':
    words('stock_back_numbers'),
  'earlier versions of an entry, whose head is asked': words(
    'time_entry_revisions',
  ),
  'posted once and never changed; it keeps the name it had': words(`
    bill_clearing_settlements custody_events customer_statement_captures
    docgen_raised_records document_match_evaluations
    document_tax_assessments fixed_asset_depreciations fixed_asset_numbers
    fixed_asset_run_lines fixed_asset_wear_changes inventory_document_grants ledger_entries
    ledger_lines ledger_recognition_credits ledger_recognition_reductions
    open_item_carry_ins open_item_freed_lines open_item_issued_numbers
    open_item_line_accounts open_item_old_numbers
    open_item_post_dispositions open_item_send_withdrawals open_item_sends
    open_item_target_sources open_item_void_undos open_item_voids
    report_papers
    stock_clearing_entitlements
    stock_cost_additions stock_finish_sources stock_finishes
    supplier_credit_claims`),
  'which hours a cost took, and what became own equipment and came back: the cost that waits and the asset are asked':
    words('cost_hours own_equipment_moves'),
  'how goods that were not on the list were settled, which are asked themselves; and what a taken thing counts on the record it was taken for, which keeps the name it had':
    words('goods_beyond_settled goods_work_costs'),
  'the bill an invoice became; both are documents that are asked':
    words('intercompany_bills'),
  'what its parts were planned to cost, kept once when it was opened; it keeps the name it had':
    words('cost_plans'),
  'where a line stood from which day, and the cents of a later cost its parts took; the link of the line itself is asked, and both keep the names they had':
    words(`
    line_cost_places stock_cost_taken`),
  'what happened to a booking, a link, a clock or a record; nobody acts on it again':
    words(`
    booking_class_membership_changes booking_history booking_use_revisions
    connection_attempts connection_item_actions connection_items
    connection_reconciliations contact_access_events contact_decisions
    credit_limit_starts file_import_changes file_import_records
    file_import_returns file_imports
    ledger_journal_repeat_drafts ledger_journal_repeats
    ledger_journal_repeat_runs
    line_fill_claims linked_step_runs record_creation_occurrences
    record_import_jobs staff_authentication_audit task_journal_dismissals
    task_journals trust_action_invocations work_log_entries
    work_log_records`),
  'what was made from a row: its undo lets the row go also when the record is archived, as a merge leaves it':
    words('row_makes'),
  'that a rule was looked at before anybody agreed to it, word for word as it was then':
    words('row_rule_looks'),
  'the yes a person gave to a list of older papers, kept word for word; it ends within a day':
    words('open_item_adopt_yeses'),
  'the locks one posting took, read only inside its own transaction': words(
    `
    ledger_entry_plans`,
    'north_star_internal',
  ),
  'the words of a task that a chat of the AI or its person wrote; they keep the name it had':
    words(`
    agent_task_contents`),
  'files, messages and addresses stay with the record they are on': words(`
    address_geocodes communication_discussion_anchors
    communication_participants communication_record_links
    communication_threads document_blobs document_link_events document_upload_staging
    document_versions personal_inbox`),
  'what a step of the record waited for when it was taken, and why somebody went past it; nobody acts on it again and it keeps the name it had':
    words('ready_before_answers'),
  'what an app did to a record, once: it keeps the name it had, and Undo leaves a record that somebody worked on since, as a merge does':
    words('connection_acts'),
  'a ready-made set is filled in for a company, and names no record of any type':
    words('ready_set_passed ready_set_runs ready_set_stops ready_set_versions'),
  'a code stays on the record it was put on; scanning it opens that page, which says where a merged record leads':
    words('record_codes'),
  'how much a company keeps in files, a small copy of a stored picture and the words of a file; all hang on the bytes, which a merge does not touch':
    words(`file_room file_small_pictures file_text_reads file_texts`),
  'whether and when its words are due to go: a merged record keeps its row, its history and its own “Do not erase”, so it is listed and held like any other':
    words(`erasing_holds erasing_list`),
  'a small copy of a file for outside; the worker takes it away once its record is archived':
    words(`outside_pictures`),
  'an email of a document stays with it; one that still waits is stopped by name when its document or customer is merged away (`document_email_next`)':
    words(`
    document_email_events document_email_mailboxes document_email_queue
    document_email_signatures document_emails`),
  'its document is asked: while it is not finished it blocks': words(`
    pay_links progress_allocations signature_obligations
    signature_outcomes`),
  'which file was read into the record, or was handed in on it; the files stay with their records':
    words('file_readings file_starts'),
  'what a credit note took back of a bill line; both are documents that are asked':
    words(`
    open_item_credited_claims`),
  "bound to the record's revision, which the merge moves on": words(`
    confirmation_grants contact_enrollments`),
  'revenue of an issued invoice, posted by its own schedule; nobody owes it':
    words(`
    ledger_recognition_schedule`),
  'a posted run of the books; the bill it ended early is an issued document':
    words(`
    ledger_recognition_runs`),
};

/** Not asked, and listed as a gap in the packet record. */
const GAPS: Answers = {
  'a choice that was forgotten stands under a fingerprint of its values and does not go along: for the record that stays, an earlier choice may be proposed until somebody forgets it there':
    words(`
    choice_memory_forgotten`),
  'an approval that waits for the record itself is not asked; it is stale after the merge':
    words(`
    record_move_approvals`),
  'a workflow that waits for a date or a condition of the record is not asked':
    words(`
    workflow_condition_gaps workflow_condition_states
    workflow_date_registrations workflow_instances`),
  'what a workflow or an app asks about a merged record, or waits for: the merge archives it, so a yes is refused in words, a no is taken, and the wait looks at it as saved':
    words(`
    workflow_proposals workflow_record_waits`),
  'what a standing yes looked at is not asked: once its record is merged away the act is left to a person, whose yes is refused in words; one that was done is history':
    words(`
    standing_yes_asks`),
  'what an owner signed for one program may fix a value that names the merged record: an act on the record that stays then does not agree with it and is left to a person, until somebody signs again':
    words(`
    standing_yes_terms`),
  'a plan of a chat of the AI that waits for a yes is not asked: the merge archives the record, so its deed is refused in words after the yes; what was said keeps the name it had':
    words(`
    agent_run_contents`),
  'the proof of what the AI read and did: history of the record it was done on, which stays, archived, and can still be opened':
    words(`
    agent_trail agent_trail_contents agent_trail_ties`),
  'history: what was asked for and not to be had, for whom it was then; the record it names stays, archived, and can still be opened':
    words(`
    asked_short`),
  'work of an evening that waits for the record: switched off, nobody can list one. Before a first step is registered, an item of a merged record has to end in words':
    words(`
    daily_items`),
  'a job of many changes that still has the record to do: the merge changes it, so the job leaves it as it is and says why; what it did before is history':
    words(`
    bulk_job_records older_fill_rows`),
  'a record that stands in a file for another program is not asked: its row stays with the record the file was made with, and the record that is kept can stand in a file of its own':
    words(`
    list_file_rows`),
  'who may see the lines of an account: after the merge nobody does, until it is said of the record that stays':
    words(`
    bank_account_holders`),
  'which line a record proves: after the merge the line says that its paper is missing, and the record that stays is put on it':
    words(`
    bank_line_papers`),
  'pay rates of a person: dormant, because the sign-in that would use them is asked':
    words(`
    labour_rate_lines`),
};

/** Could hold a record and does not. */
const UNUSED: Answers = {
  'no code writes it': words(`
    custody_grants custody_positions`),
  'names a place in a pool by its number, a capacity or a class, never a business record that is owed something':
    words(`
    booking_class_assignments booking_pool_capacity`),
};

/** Releases, sign-in, rights, settings and counters: no business record. */
const NO_RECORD = [
  ...words(
    `
    analysis_operator_controls
    inventory_projection_discrepancies module_fold_function_ddl_witnesses
    module_storage_attempt_claims module_storage_backfill_checkpoints
    module_storage_catalog_receipts module_storage_element_applications
    erasing_columns erasing_tables
    module_storage_elements module_storage_generations
    module_storage_reference_counts module_storage_root_membership
    module_storage_tightening_debt schema_migrations
    semantic_aggregate_anchor_discrepancies semantic_aggregate_anchors
    semantic_aggregate_generations staff_change_admissions staff_role_narrowings
    staff_store_mode staff_workflow_decision_openings
    file_room_server workflow_start_limits`,
    'north_star_internal',
  ),
  ...words(
    `
    part_carried part_things
    mail_received mail_received_files mail_sign_ins mail_starts mail_stops
    mailbox_days mailbox_events mailbox_looks mailbox_readers mailboxes
    active_release_pointers address_installation_history
    address_installations address_quota agent_limits agent_messages
    agent_run_events agent_run_saves agent_runs
    agent_task_events agent_task_lists ai_employee_accounts
    ai_employee_decisions ai_employee_issuances ai_settings
    analysis_budget_counters analysis_leases analysis_reservations
    analysis_run_controls analysis_runs app_package_revisions bulk_jobs older_fill_runs
    assistant_chat_openings assistant_spending_calls assistant_spending_limits
    bank_deposit_items bank_deposits bank_imports bank_line_posts bank_lines
    bank_statement_accounts
    bank_outstanding_items bank_reconciliation_events
    bank_entry_totals bank_line_totals bank_match_proofs bank_match_sets
    outside_feeds outside_fetches outside_row_versions outside_rows
    outside_services outside_takers
    bank_reconciliation_matches bank_reconciliations bank_statement_lines
    billing_charge_lines billing_rate_tables booking_approval_grants
    booking_receipts boundary_lock_events business_calendar_changes business_calendar_versions
    business_calendars capability_engine_grants
    communication_participant_channels connection_act_days connection_calls
    connection_inbox connection_keys connection_program_rights
    connection_programs connection_refusals program_wishes
    connection_inbox_conflicts connection_mapping_confirmations
    connection_mappings connection_runs connection_secret_slots
    connections connections_history cost_ways consent_text_revisions
    contact_ceremonies contact_credentials contact_decision_challenges
    contact_realms contact_sessions contact_submissions
    contact_upload_stages pay_knocks pay_payments pay_payouts pay_payout_parts current_policy_epochs current_policy_memberships
    current_policy_permission_grants current_policy_roles
    currency_exchanges currency_month_ends currency_setups open_item_settlements
    custody_grant_uses customer_statement_lines customization_patches
    customization_upgrade_refusals customization_upgrades dated_factors
    discussion_notice_occurrences document_attachment_audit
    document_tax_component_totals document_tax_line_components
    document_tax_line_rules document_tax_lines document_tax_withdrawals
    document_tolerances
    environments fixed_asset_account_settings fixed_asset_runs
    fixed_asset_wear_choices wear_ways
    fresh_tenant_install_evidence
    fresh_tenant_intermediate_release_admissions
    immutable_release_write_guard inventory_legacy_grants
    inventory_legacy_posts inventory_posting_configurations
    inventory_tenant_calendars ledger_account_bindings
    ledger_account_map_receipts ledger_account_maps ledger_accounts
    ledger_approval_grants ledger_balances ledger_chart_starter_accounts
    ledger_companies ledger_core_roles ledger_currencies
    ledger_dimension_sets ledger_entry_counters
    ledger_hand_tax_lines ledger_intercompany_accounts ledger_intercompany_reversals
    ledger_intercompany_transactions ledger_origin_accounts
    ledger_recognition_postings ledger_scheduled_reversals list_files open_item_approval_grants
    outside_begun outside_doors outside_guests outside_notes outside_plans
    outside_sessions outside_sites
    erasing_counters erasing_nights erasing_notes erasing_outside erasing_rules
    erasing_settings erasing_told
    paper_openings pick_list_sources posting_rule_switches
    open_item_number_counters progress_chain_releases ready_before_boundaries
    receipt_key_events
    receipt_signing_keys record_creation_batches record_import_artifacts
    record_import_attempts record_import_decisions record_import_receipts
    record_move_approval_decisions record_template_assignments
    record_template_audit record_template_creations
    record_template_libraries record_template_reviews
    record_template_revisions record_templates record_writer_attempts
    release_activation_attempt_outcomes release_activation_attempts
    release_activation_authority_epochs release_activation_control_events
    release_activation_history release_activation_outbox
    release_activation_phase_receipts release_activation_preparations
    release_activation_reconciliation_alarms
    release_activation_reconciliation_starts
    release_activation_swap_receipts
    release_activation_verification_receipts
    release_activation_write_guard release_approvals
    release_approver_eligibility_events release_artifact_blobs
    release_executor_authority_events release_verification_evidence
    release_verification_results report_paper_sets saved_master_filters schedule_actions
    schedule_occurrences schedule_revisions schedules
    semantic_operation_receipts signature_challenges
    signature_receipt_seals staff_accounts staff_activation_give_ups
    staff_activation_settings staff_activation_waits staff_attempts
    staff_ceremonies staff_credentials staff_customize_review_requests
    staff_decision_kinds staff_decision_proofs staff_decision_receipts
    staff_housekeeping_jobs staff_invitations staff_login_transactions
    staff_relying_parties
    staff_sessions staff_worker_evidence_witness standing_authorities
    standing_robots standing_stops
    standing_yes_checked standing_yes_days standing_yes_sums stock_accounting_companies
    stock_accounting_obligations stock_accounting_outcomes
    stock_accounting_releases stock_books_claims
    stock_clearing_retirements stock_cost_claims stock_cost_of_sales_accounts
    stock_document_routes stock_tracking_switches task_journal_steps
    tax_catalog_codes tax_catalog_receipts tax_catalog_reviews
    tax_catalog_version_components tax_catalog_versions tax_components
    tax_jurisdictions tax_places tax_registrations tax_return_entries
    tax_returns tax_rules tax_starter_codes
    tax_starter_components tax_starter_rates tenant_fixture_records
    tenant_release_admissions tenant_release_artifact_links
    tenant_release_chunk_links tenant_release_projection_links
    tenant_releases tenants time_approvals time_approvals_back
    time_clock_people time_entry_words time_receipts
    transition_preparation_receipts trust_domain_events
    trust_immutable_write_guard trust_outbox webhook_event_sources
    webhook_subscriptions work_log_receipts workflow_activation_watermarks
    workflow_body_blobs workflow_deferred_starts workflow_definitions
    workflow_effect_outbox workflow_event_occurrences
    workflow_event_sources workflow_event_waits workflow_journal
    workflow_owners workflow_roles workflow_pending_approvals
    workflow_receipt_scan_positions
    workflow_record_dispositions workflow_record_start_skips
    workflow_retry_decisions workflow_runs workflow_timers
    workflow_verification_evidence workflow_waits`,
    'platform',
  ),
];

test('every table has an answer to what a merge does with it', () => {
  const snapshot = JSON.parse(
    readFileSync('db/schema.snapshot.json', 'utf8'),
  ) as {
    relations: {
      schema: string;
      relation: string;
      kind: string;
      is_partition: boolean;
    }[];
    columns: { schema: string; relation: string; column_name: string }[];
  };
  const tables = snapshot.relations
    .filter((r) => (r.kind === 'r' || r.kind === 'p') && !r.is_partition)
    .map((r) => `${r.schema}.${r.relation}`)
    .sort();
  const answered = [ASKED, HISTORY, GAPS, UNUSED]
    .flatMap((answers) => Object.values(answers).flat())
    .concat(NO_RECORD);
  assert.equal(new Set(answered).size, answered.length, 'answered twice');
  assert.deepEqual(answered.toSorted(), tables);
  // A table said to hold no record gains no column that names one.
  const names =
    /(?:^|_)(?:record|party|customer|counterparty|supplier|item|location|place|worker)_(?:id|key)$|^(?:record|party|customer|supplier|item)$/u;
  const gained = snapshot.columns
    .filter(
      (c) =>
        NO_RECORD.includes(`${c.schema}.${c.relation}`) &&
        names.test(c.column_name),
    )
    .map((c) => `${c.relation}.${c.column_name}`);
  assert.deepEqual(gained, [
    'module_storage_backfill_checkpoints.last_record_id',
  ]);
});

test('WORDS-PLAIN: whatever puts a record away asks for its running clock', () => {
  const asks = 'PERFORM north_star_internal.require_clocks_stopped(';
  // The archive and the merge ask in one function, before the line that only a
  // merge passes; the lines a bill lets go are asked by the bill.
  const archive = lastFunctionText(
    'north_star_internal.require_record_archivable',
  );
  assert.ok(
    archive.indexOf(asks) > 0 &&
      archive.indexOf(asks) < archive.indexOf('IS DISTINCT FROM record::text'),
  );
  const lines = lastFunctionText('platform.open_item_supply_lines');
  assert.ok(lines.indexOf(asks) > 0);
  assert.ok(lines.indexOf(asks) < lines.indexOf('SET released_at'));
});

test('what says it is asked is named where it is read', () => {
  // The live body: the last migration that states the function whole, with what
  // later ones changed in it.
  const sql = lastFunctionText('north_star_internal.require_record_archivable');
  for (const [by, tables] of Object.entries(ASKED))
    if (by.endsWith(': `require_record_archivable`'))
      for (const table of tables)
        assert.ok(
          sql.includes(table),
          `the merge's guard does not read ${table}`,
        );
});

/** The parts of a design: what a merge does with what each can point at. */
const DESIGN: Readonly<Record<string, string>> = {
  relations: 'asked: every link to the record, `openReferences`',
  fields: 'asked: every text wide enough for an id, `openReferences`',
  entities: 'asked: every record type of the release',
  stateMachines: 'asked: which stage is the last, `finishOf`',
  openItems: 'asked: finished only when nothing is owed, `finishOf`',
  openItemPostings: 'asked: held money and bills of receipts',
  orderedCosts:
    'asked: as the order and bill lines that link to it; worked out when read',
  openItemApplications: 'asked: as records that link to the documents',
  documentGenerations: 'asked: what a button still bills, `owedTerms`',
  billingPlans: 'asked: time that runs or is not billed, `unbilledTime`',
  timeClockRules: 'asked: the clock itself, `require_record_archivable`',
  customerLinks: 'asked: the links given out, `require_record_archivable`',
  operations: 'asked: which types can be archived and edited at all',
  storageMappings: 'asked: where the types are stored',
  progressLinks: 'asked: through the documents they join',
  progressMeasures: 'asked: through the documents they count',
  rollups: 'a figure of the record itself, which stays with it',
  derivedTotals: 'a figure of the record itself, which stays with it',
  costObjects: 'history: a cost stays on the record it was booked for',
  ledgerDimensions: 'history: a posted line keeps the record it names',
  documentMatches: 'asked: through the bill and the receipt they compare',
  cardCollections: 'asked: through the open invoice they collect',
  connectorBindings: 'asked: the record a system keeps',
  documentFields: 'files stay with the record they are on',
  documentCategories: 'files stay with the record they are on',
  documentEmails:
    'an email stays with its document; one that waits is stopped by name',
  documentTemplateRevisions: 'words of a document, no record',
  documentTemplatePointers: 'words of a document, no record',
  mapPlacements: 'an address stays with the record it is of',
  meterReadings:
    'asked: readings newer than those of the one that stays, `dueLeftBehind`',
  companyBudget:
    'rules: names the type of the budget rows; a row names an account by its code',
  changeHistories:
    'history: names a record type; the changes stay with the record they were made on',
  farDates: 'names a record type; no record of it',
  askedShort:
    'names a record type, a link and an amount of it; what was asked stays with whom it was asked for',
  rowRules:
    'names sources, types, fields and values a person typed; what was made is in row_makes',
  amountMatching: 'days, an amount and account numbers; no record',
  stockBack: 'names a record type; no record of it',
  fileImports:
    'names a record type; which file a record came from stays with that record',
  newBeside: 'names a record type and its fields; no record of it',
  recordCodes:
    'names a record type; a code stays with its record, whose page says where a merged one leads',
  recordCopies:
    'names a record type and what of it goes along; no record of it',
  recordTrees:
    'names links of record types; what stands in the one that goes links to it, live, and is asked as any other: it blocks',
  otherNames:
    'names a record type and its link; a name is a live record that links to the one that goes, and is asked as any other: it blocks',
  partnerCodes:
    'names a record type and its links; a code is a live record that links to the one that goes, and is asked as any other: it blocks',
  dueRules:
    'asked: finished follow-ups and first figures newer than those of the one that stays, `dueLeftBehind`',
  noBillYetRules:
    'rules: names record types; bills, words and entries of a merged supplier count for the one that stayed, `mergedParties`',
  oddRules:
    'names record types; what was said to be right stays with the entry it was said of',
  recordFollowers:
    'asked: a duplicate whose follower stands is not merged away, through the link and what the button made',
  workflows: 'gap: a workflow that waits for the record is not asked',
  ...Object.fromEntries(
    [
      'assertions',
      'calculatedDisplayFields',
      'canonicalizationProfileVersion',
      'capabilityRequirements',
      'catalogPricing',
      'companyLook',
      'changeHistories',
      'farDates',
      'askedShort',
      'stockBack',
      'fileImports',
      'recordCodes',
      'recordCopies',
      'partnerCodes',
      'otherNames',
      'recordTrees',
      'newBeside',
      'readyBefore',
      'createOnlyFields',
      'dateTimeFields',
      'derivedDecimals',
      'documentTaxes',
      'firstPages',
      'ownPages',
      'menuCounts',
      'ownMenu',
      'formulaRules',
      'hashAlgorithm',
      'impactAnalyses',
      'kind',
      'languageVersion',
      'lineFills',
      'logicBlocks',
      'logicalFields',
      'modules',
      'monthlyBooks',
      'normalizationProfileVersion',
      'operationRoleNarrowings',
      'ownCompanyBills',
      'outsideForms',
      'erasings',
      'outsidePages',
      'outsideViews',
      'package',
      'permissions',
      'placedThings',
      // PARTS-1: names boxes of the design, and no record.
      'partsAway',
      'placePlans',
      'postingRules',
      'quantityEntries',
      'queries',
      'readySets',
      'resolvedValues',
      'roleReads',
      'schemaVersion',
      'staffRoles',
      'stepDeadlines',
      'surfaces',
    ].map((name) => [name, 'rules, words and rights: names no record']),
  ),
};
test('every part of a design has an answer to what a merge does with it', () => {
  const parts = new Set(
    VersionedNormalizedApplicationPackageSchema.options.flatMap((option) =>
      Object.keys(option.shape),
    ),
  );
  assert.deepEqual([...parts].sort(), Object.keys(DESIGN).sort());
});

type Stock = NonNullable<StorageTargetPayloadV1['documentStock']>;
type Target = DocumentGenerationDeclaration['target'];
/** A new member of either leaves this table incomplete: the typecheck fails. */
const BLOCKS: Record<
  | Stock['operations'][number]['block']['effect']
  | `button ${Target['kind']}`
  | `bills ${Extract<Target, { kind: 'bill' }>['lines']['kind']}`,
  string
> = {
  issue: 'its goods can come back: they land on the part that stayed',
  return: 'lands on the part that stayed, `#carryOn`',
  receive: 'owes a bill until all that stayed is billed',
  sendBack: 'waits for a credit; refused on a part merged away',
  takeBack: 'owes a bill again; refused on a part merged away',
  transfer: 'moves a unit with its booking, which is asked',
  'button collect': 'what Collect would still bill',
  'button bill': 'what the button would still bill',
  'button create': 'makes a record that is asked like any other',
  'button credit': 'drafts a credit note, which is asked while it is open',
  'button correctedTime':
    'only drafts a credit note through its own create, as unusedTime does',
  'button moveLines':
    'moves lines between records of one type by their own edits; a merged record is archived, so it is no place for them',
  'button takeBack':
    'only calls records off by their own actions; a merged one was changed, so it is refused',
  'button unusedTime':
    'asked: the charge so far says what is billed ahead and not used, and its draft like any credit note',
  'bills relation': 'each line until an issued invoice holds it',
  'bills time': 'each entry until an issued invoice holds it',
  'bills taken': 'each slip line with goods out until an issued bill holds it',
};

/** PART-FOR-JOB-1: what "Lines take stock" keeps about a record, by the parts
 * of its host. A new part leaves this table incomplete: the typecheck fails. */
const TAKES: Record<keyof LineStockBinding['host'], string> = {
  entity: 'asked: the record that takes, until its last stage',
  lineEntity: 'asked: through the record of the line',
  lines: 'asked: the line goes with its record',
  item: 'asked: every link to the part, `openReferences`',
  quantity: 'a figure of the line itself',
  unit: 'a word of the line itself',
  location: 'asked: every link to the place, `openReferences`',
  takeIn: 'stages of the record, no record',
  reopenMoves: 'moves of the record, no record',
  beforeApproval: 'whether an approval comes first, no record',
  limitPerSlip: 'a figure of the design, no record',
  hold: 'asked: the reservation names the part and its record, while it is live',
  orderedOn:
    'asked: the "For" link of an order\'s line, until the order is closed',
  linesFollow: 'three answers of the design, no record',
  itemLater: 'an action and a text field of the line, no record',
  costPlan:
    'kept as planned then: it names the part of that day, as its issues do',
  costFor: 'asked: the link of the line to what its parts are for, like any',
  sets: 'asked: what a line names, and each part of it, are links like any',
};
test('every part of a take from stock has an answer', () => {
  assert.equal(new Set(Object.values(TAKES)).size, Object.keys(TAKES).length);
});

test('every kind of stock step and of button is thought of', () => {
  assert.equal(new Set(Object.values(BLOCKS)).size, Object.keys(BLOCKS).length);
});
