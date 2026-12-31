-- OUTSIDE-1, piece E1 (docs/design-notes/OUTSIDE-1-ERASING.md): a rule that says
-- how long the words and files of a record are kept, its yes, and the list in
-- which every record stands before its day.
--
-- NOTHING IS ERASED BY ANYTHING HERE. No function of this migration takes a value,
-- a file or a row away from a record, its history or a copy of it; no login is
-- made; the protection of the history stands as it did. A yes given under it is
-- for the list alone.
-- And no rule can be written down or signed without the installer's word
-- `eraseRules` (0277).

-- 1. The list of tables and columns, only read. Two questions of every table: does
-- a row that names a record hold it, and which columns may carry its words.
CREATE TABLE north_star_internal.erasing_tables (
  schema_name text NOT NULL, table_name text NOT NULL,
  -- A record that such a row names is held: by what, in words. Null: it is not.
  holds text,
  -- While such a row waits, the whole record waits (erasing_waits asks it).
  waits boolean NOT NULL,
  -- Why the columns that carry no words of a record carry none.
  why text NOT NULL CHECK (why <> ''),
  PRIMARY KEY (schema_name, table_name)
);
CREATE TABLE north_star_internal.erasing_columns (
  schema_name text NOT NULL, table_name text NOT NULL, column_name text NOT NULL,
  -- goes: with the record. whole: the row holds words of several records and goes
  -- whole, by days of its own. held: a fact of the books rests on it.
  answer text NOT NULL CHECK (answer IN ('goes','whole','held','none')),
  PRIMARY KEY (schema_name, table_name, column_name),
  FOREIGN KEY (schema_name, table_name) REFERENCES north_star_internal.erasing_tables
);
REVOKE ALL ON north_star_internal.erasing_tables, north_star_internal.erasing_columns FROM PUBLIC;

-- A migration that makes a table answers for it with this one line. No login runs it.
CREATE FUNCTION north_star_internal.erasing_answer(named text, holds text, waits boolean, why text,
  goes text, whole text, held text, wordless text) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO north_star_internal.erasing_tables
    SELECT CASE WHEN named LIKE '%.%' THEN split_part(named, '.', 1) ELSE 'platform' END,
      CASE WHEN named LIKE '%.%' THEN split_part(named, '.', 2) ELSE named END, holds, waits, why;
  INSERT INTO north_star_internal.erasing_columns
    SELECT CASE WHEN named LIKE '%.%' THEN split_part(named, '.', 1) ELSE 'platform' END,
        CASE WHEN named LIKE '%.%' THEN split_part(named, '.', 2) ELSE named END, c, a.answer
      FROM (VALUES ('goes', goes), ('whole', whole), ('held', held), ('none', wordless)) a(answer, names),
        regexp_split_to_table(a.names, ' ') c WHERE c <> ''
$$;

SELECT north_star_internal.erasing_answer(x.named, x.holds, x.waits, x.why, x.goes, x.whole, x.held, x.wordless) FROM (VALUES
  ('north_star_internal.analysis_operator_controls', NULL, false, 'that a report ran: by whom, how long and how large', '', '', '', 'scope'),
  ('north_star_internal.inventory_projection_discrepancies', 'a stock movement', false, 'what stands beside a stock movement', '', '', 'recomputed_row stored_row subject_identity', 'projection_entity_id'),
  ('north_star_internal.ledger_entry_plans', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', 'sequences', ''),
  ('north_star_internal.module_fold_function_ddl_witnesses', NULL, false, 'a design, a release or how it is stored', '', '', '', 'function_definition function_identity'),
  ('north_star_internal.module_storage_attempt_claims', NULL, false, 'a design, a release or how it is stored', '', '', '', 'claim_state'),
  ('north_star_internal.module_storage_backfill_checkpoints', NULL, false, 'a design, a release or how it is stored', '', '', '', 'element_id'),
  ('north_star_internal.module_storage_catalog_receipts', NULL, false, 'a design, a release or how it is stored', '', '', '', 'catalog_digest prepared_subset_digest receipt_state receipt_version remaining_plan_digest source_manifest_root target_manifest_root'),
  ('north_star_internal.module_storage_element_applications', NULL, false, 'a design, a release or how it is stored', '', '', '', 'application_digest application_state detail_code element_id'),
  ('north_star_internal.module_storage_elements', NULL, false, 'a design, a release or how it is stored', '', '', '', 'element_id element_kind physical_object_name shape_fingerprint'),
  ('north_star_internal.module_storage_generations', NULL, false, 'a design, a release or how it is stored', '', '', '', 'ancient_root_disposition prepared_subset_digest remaining_plan_digest source_manifest_root state target_artifact_root target_manifest_root tenant_lifecycle transition_artifact_root transition_plan_digest'),
  ('north_star_internal.module_storage_reference_counts', NULL, false, 'a design, a release or how it is stored', '', '', '', 'element_id'),
  ('north_star_internal.module_storage_root_membership', NULL, false, 'a design, a release or how it is stored', '', '', '', 'element_id provenance_artifact_root release_root'),
  ('north_star_internal.module_storage_tightening_debt', NULL, false, 'a design, a release or how it is stored', '', '', '', 'blocking_root_ids debt_id element_id owner_id prerequisites'),
  ('north_star_internal.schema_migrations', NULL, false, 'a design, a release or how it is stored', '', '', '', 'checksum name'),
  ('north_star_internal.semantic_aggregate_anchor_discrepancies', NULL, false, 'the accounts and figures of the books', '', '', '', 'cache_key cached_balance_value expected_anchor_digest recomputed_balance_value stored_anchor_digest'),
  ('north_star_internal.semantic_aggregate_anchors', NULL, false, 'the accounts and figures of the books', '', '', '', 'anchor_digest balance_value base_unit_id cache_key filter_plan_digest parameter_values query_id release_content_hash result_kind selection_id temporal_horizons'),
  ('north_star_internal.semantic_aggregate_generations', NULL, false, 'a setting of the company or of the installation', '', '', '', ''),
  ('north_star_internal.staff_change_admissions', NULL, false, 'who may do what, and how they sign in', '', '', '', 'change_kind ruling'),
  ('north_star_internal.staff_role_narrowings', NULL, false, 'who may do what, and how they sign in', '', '', '', 'removed role_key'),
  ('north_star_internal.staff_store_mode', NULL, false, 'who may do what, and how they sign in', '', '', '', 'mode'),
  ('north_star_internal.staff_workflow_decision_openings', NULL, false, 'who may do what, and how they sign in', '', '', '', 'ruling'),
  ('north_star_internal.workflow_start_limits', NULL, false, 'a setting of the company or of the installation', '', '', '', ''),
  ('active_release_pointers', NULL, false, 'a design, a release or how it is stored', '', '', '', ''),
  ('address_geocodes', NULL, false, 'it says who and when, and what kind; where it lies goes with the record', 'latitude longitude precision source_digest', '', '', 'entity_id field_id reason release_root state'),
  ('address_installation_history', NULL, false, 'a setting of the company or of the installation', '', '', '', 'change'),
  ('address_installations', NULL, false, 'a setting of the company or of the installation', '', '', '', 'account provider'),
  ('address_quota', NULL, false, 'a setting of the company or of the installation', '', '', '', 'period'),
  ('ai_employee_accounts', NULL, false, 'who may do what, and how they sign in', '', '', '', 'display_name status'),
  ('ai_employee_decisions', NULL, false, 'who may do what, and how they sign in', '', '', '', 'decision_kind terms'),
  ('ai_employee_issuances', NULL, false, 'who may do what, and how they sign in', '', '', '', ''),
  ('ai_settings', NULL, false, 'a setting of the company or of the installation', '', '', '', 'settings'),
  ('analysis_budget_counters', NULL, false, 'that a report ran: by whom, how long and how large', '', '', '', 'subject utc_day'),
  ('analysis_leases', NULL, false, 'that a report ran: by whom, how long and how large', '', '', '', 'host'),
  ('analysis_reservations', NULL, false, 'that a report ran: by whom, how long and how large', '', '', '', 'disposition utc_day'),
  ('analysis_run_controls', NULL, false, 'that a report ran: by whom, how long and how large', '', '', '', ''),
  ('analysis_runs', NULL, false, 'that a report ran: by whom, how long and how large', '', '', '', 'host image receipt status'),
  ('app_package_revisions', NULL, false, 'a design, a release or how it is stored', '', '', '', 'canonicalization_profile_version content_hash desired_state hash_algorithm language_version normalization_profile_version provenance schema_version'),
  ('assistant_chat_openings', NULL, false, 'a setting of the company or of the installation', '', '', '', 'agreed_by_role agreed_on ruling'),
  ('assistant_spending_calls', NULL, false, 'a setting of the company or of the installation', '', '', '', 'model_id month purpose'),
  ('assistant_spending_limits', NULL, false, 'a setting of the company or of the installation', '', '', '', 'ruling'),
  ('bank_deposit_items', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', '', ''),
  ('bank_deposits', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', 'void_reason', 'currency_code state'),
  ('bank_line_posts', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', '', ''),
  ('bank_outstanding_items', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', '', ''),
  ('bank_reconciliation_events', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', 'detail reason', 'action'),
  ('bank_reconciliation_matches', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', '', ''),
  ('bank_reconciliations', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', 'period_end period_start statement_digest', 'currency_code state'),
  ('bank_statement_lines', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', 'description statement_date', ''),
  ('bill_clearing_claims', 'a bill', false, 'what stands beside a bill', '', '', 'inputs_digest taken_from', 'entity_id reason_code'),
  ('bill_clearing_settlements', 'a bill', false, 'what stands beside a bill', '', '', '', 'currency_code quantity'),
  ('billing_charge_lines', 'a bill', false, 'what stands beside a bill', '', '', 'covers fence occurrence tax_classification', 'component_id currency'),
  ('billing_charge_sets', 'a bill', false, 'what stands beside a bill', '', '', 'plan_digest quote_digest supplements', 'plan_id plan_version service_entity'),
  ('billing_list_assignments', 'a bill', false, 'what stands beside a bill', '', '', 'body content_digest plan_digest', 'customer_id list_id revision_id'),
  ('billing_rate_tables', NULL, false, 'a setting of the company or of the installation', '', '', '', 'body content_digest plan_digest selector version_id'),
  ('billing_service_coverage', 'a bill', false, 'what stands beside a bill', '', '', 'pins_customer term_pins', 'plan_id service_entity'),
  ('booking_approval_grants', NULL, false, 'it says who and when, and what kind; the other words are named', 'input', '', '', 'channel grant_mode operation_id'),
  ('booking_class_assignments', NULL, false, 'it says who and when, and what kind; the other words are named', 'reason', '', '', 'change'),
  ('booking_class_member_rows', NULL, false, 'which records belong together; no value of one', '', '', '', 'class_kind unit_kind'),
  ('booking_class_membership_changes', NULL, false, 'it says who and when, and what kind; the other words are named', 'reason', '', '', 'change'),
  ('booking_commitments', NULL, true, 'it says who and when, and what kind; the other words are named', 'binding calendar entered_interval import_source_key', '', '', 'agreed_interval fulfilment_mode group_kind kind occupied_interval out_quantity quantity slot_id state unit'),
  ('booking_history', NULL, false, 'it says who and when, and what kind; the other words are named', 'after_fact before_fact reason', '', '', 'operation'),
  ('booking_owner_cursors', NULL, true, 'which records belong together; no value of one', '', '', '', 'entity_id'),
  ('booking_pool_capacity', NULL, false, 'which records belong together; no value of one', '', '', '', 'kind quantity'),
  ('booking_receipts', NULL, false, 'it says who and when, and what kind; the other words are named', 'input result', '', '', 'operation_id'),
  ('booking_resources', NULL, true, 'which records belong together; no value of one', '', '', '', 'class_member_entity entity_id kind unit'),
  ('booking_use_revisions', NULL, false, 'it says who and when, and what kind; the other words are named', 'reason', '', '', 'evidence_kind quantity unit'),
  ('boundary_lock_events', NULL, false, 'a setting of the company or of the installation', '', '', '', 'action boundary exceptions_digest exceptions new_through owner_engine prior_through reason span'),
  ('business_calendar_versions', NULL, false, 'a setting of the company or of the installation', '', '', '', 'time_zone'),
  ('business_calendars', NULL, false, 'a setting of the company or of the installation', '', '', '', ''),
  ('capability_engine_grants', NULL, false, 'who may do what, and how they sign in', '', '', '', 'binding capability_id permission_id resource_id'),
  ('communication_discussion_anchors', NULL, false, 'which records belong together; no value of one', '', '', '', 'primary_entity requirements'),
  ('communication_participant_channels', NULL, false, 'which records belong together; no value of one', '', '', '', 'channel'),
  ('communication_participants', NULL, false, 'which records belong together; no value of one', '', '', '', 'entity_id participant_kind'),
  ('communication_record_links', NULL, false, 'which records belong together; no value of one', '', '', '', 'entity_id'),
  ('communication_threads', NULL, false, 'which records belong together; no value of one', '', '', '', 'audience linked_records primary_entity'),
  ('confirmation_grants', NULL, false, 'the digest of a random key, or of a release', 'input_digest reviewed_input', '', '', 'operation_id release_content_hash session_digest target_record_id token_digest'),
  ('connection_attempts', NULL, false, 'which records belong together; no value of one', '', '', '', 'adapter_digest code outcome'),
  ('connection_inbox', NULL, false, 'it says who and when, and what kind; the other words are named', '', 'body_digest body', '', 'endpoint key_version provider_event_id'),
  ('connection_inbox_conflicts', NULL, false, 'it says who and when, and what kind; the other words are named', '', 'body_digest', '', ''),
  ('connection_item_actions', NULL, false, 'it says who and when, and what kind; the other words are named', 'reason', '', '', 'action'),
  ('connection_items', NULL, false, 'it says who and when, and what kind; the other words are named', 'external_id idempotency_key override source_digest source_ref', '', '', 'direction object_kind reason_code revision_rank state'),
  ('connection_links', NULL, false, 'it says who and when, and what kind; the other words are named', 'external_id source_digest', '', '', 'entity_id object_kind revision_rank'),
  ('connection_mapping_confirmations', NULL, false, 'a setting of the company or of the installation', '', '', '', 'object_kind target_entity_id'),
  ('connection_mappings', NULL, false, 'a setting of the company or of the installation', '', '', '', 'object_kind release_root rules target_entity_id target_field_ids'),
  ('connection_reconciliations', NULL, false, 'which records belong together; no value of one', '', '', '', 'currency kind source_ref'),
  ('connection_runs', NULL, false, 'it says who and when, and what kind; the other words are named', '', 'cursor', '', 'cutover_date purpose status'),
  ('connection_secret_slots', NULL, false, 'a setting of the company or of the installation', '', '', '', 'aad ciphertext kek_id nonce slot'),
  ('connections', NULL, false, 'a setting of the company or of the installation', '', '', '', 'account_ref connector_id status takes_payments_in'),
  ('connections_history', NULL, false, 'a setting of the company or of the installation', '', '', '', 'status'),
  ('consent_text_revisions', NULL, false, 'a setting of the company or of the installation', '', '', '', 'body canonical_bytes consent_digest consent_id locale title'),
  ('contact_access_events', NULL, false, 'who may do what, and how they sign in', '', '', '', 'definition_id entity_id event_type'),
  ('contact_accounts', NULL, false, 'who may do what, and how they sign in', '', '', '', 'contact_type user_handle'),
  ('contact_ceremonies', NULL, false, 'who may do what, and how they sign in', '', '', '', 'assertion_signature authenticator_data browser_digest challenge client_data_json credential_id enrollment_digest purpose'),
  ('contact_credentials', NULL, false, 'who may do what, and how they sign in', '', '', '', 'credential_id public_key'),
  ('contact_decision_challenges', NULL, false, 'the digest of a file: nothing can be guessed from it without the file (ADR-0078)', '', '', '', 'answer digest handle_digest proof_digest'),
  ('contact_decisions', 'a signature or a customer’s answer', false, 'it says who and when, and what kind; the other words are named', 'input_digest request_digest', '', 'digest', 'definition_id entity_id from_state operation_id outcome to_state'),
  ('contact_enrollments', NULL, false, 'who may do what, and how they sign in', '', '', '', 'definition_id token_digest'),
  ('contact_grants', NULL, true, 'the digest of a file: nothing can be guessed from it without the file (ADR-0078)', '', '', '', 'audience definition_id digest entity_id key_id'),
  ('contact_realms', NULL, false, 'who may do what, and how they sign in', '', '', '', 'origin rp_id'),
  ('contact_sessions', NULL, false, 'who may do what, and how they sign in', '', '', '', 'credential_id handle_digest'),
  ('contact_submissions', NULL, false, 'which records belong together; no value of one', '', '', '', 'category_id'),
  ('contact_upload_stages', NULL, false, 'which records belong together; no value of one', '', '', '', 'category_id'),
  ('cost_hours', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', 'hours rates', 'entity_id line_id'),
  ('cost_plans', NULL, false, 'what a record should cost, in items and amounts; nothing is booked by it', '', '', '', 'entity_id lines state_id'),
  ('cost_waits', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', 'accounting_date members', 'currency_code entity_id line_id role_id'),
  ('cost_ways', NULL, false, 'a setting of the company or of the installation', '', '', '', 'entity_id from_day lines'),
  ('credit_limit_starts', NULL, false, 'a setting of the company or of the installation', '', '', '', 'entity_id limit_field_id'),
  ('current_policy_epochs', NULL, false, 'who may do what, and how they sign in', '', '', '', ''),
  ('current_policy_memberships', NULL, false, 'who may do what, and how they sign in', '', '', '', ''),
  ('current_policy_permission_grants', NULL, false, 'who may do what, and how they sign in', '', '', '', 'permission_id resource_id'),
  ('current_policy_roles', NULL, false, 'who may do what, and how they sign in', '', '', '', 'role_key'),
  ('custody_events', 'a stock movement', false, 'what stands beside a stock movement', '', '', 'effective_at reason', 'action line_type source_type'),
  ('custody_grant_uses', NULL, false, 'who may do what, and how they sign in', '', '', '', ''),
  ('custody_grants', NULL, false, 'it says who and when, and what kind; the other words are named', 'effect input_digest', '', '', 'channel operation_id policy_version'),
  ('custody_positions', 'a stock movement', false, 'who has goods of ours, and which; the movements name this row', '', '', '', 'count_unit direction kind_type party_type position_type'),
  ('customer_statement_captures', 'a bill', false, 'what stands beside a bill', '', '', 'brand business_date digest header template', 'currency party_type'),
  ('customer_statement_lines', 'a bill', false, 'what stands beside a bill', '', '', 'line', ''),
  ('customization_patches', NULL, false, 'a design, a release or how it is stored', '', '', '', 'base_package_id base_package_version base_release_root channel compiler_acknowledgement display_label language_version normalization_profile_version patch_kind patch_version payload_digest payload'),
  ('customization_upgrade_refusals', NULL, false, 'a design, a release or how it is stored', '', '', '', 'base_root diagnostic'),
  ('customization_upgrades', NULL, false, 'a design, a release or how it is stored', '', '', '', 'compiler_acknowledgement payload_digest payload'),
  ('daily_items', NULL, true, 'it says who and when, and what kind; the other words are named', 'because reason request result', '', '', 'occurrence_key state step stop_on_expiry'),
  ('dated_factors', NULL, false, 'a setting of the company or of the installation', '', '', '', 'factor factor_date from_unit source source_ref to_unit unit_kind'),
  ('discussion_notice_occurrences', NULL, false, 'which records belong together; no value of one', '', '', '', ''),
  ('docgen_raised_records', NULL, true, 'which records belong together; no value of one', '', '', '', 'operation_id source_entity_id source_table target_entity_id'),
  ('document_attachment_audit', NULL, false, 'which records belong together; no value of one', '', '', '', 'operation_id'),
  ('document_blobs', NULL, false, 'the digest of a file: nothing can be guessed from it without the file (ADR-0078)', 'bytes', '', '', 'content_type digest owner_scope'),
  ('document_email_events', NULL, false, 'words a mail service gave back about a message, from a closed list of our own', '', '', '', 'reason reference said_by_name state'),
  ('document_email_queue', NULL, true, 'which records belong together; no value of one', '', '', '', ''),
  ('document_email_signatures', NULL, false, 'which records belong together; no value of one', '', '', '', ''),
  ('document_emails', NULL, true, 'the digest of a file: nothing can be guessed from it without the file (ADR-0078)', 'file_name subject to_address words', '', '', 'approved_by_name approved_on counterparty_entity_id digest entity_id operation_id owed purpose sender to_field_id'),
  ('document_link_events', NULL, false, 'it says who and when, and what kind; the other words are named', 'reason', '', '', ''),
  ('document_match_evaluations', 'a bill', false, 'what stands beside a bill', '', '', 'document_held lines variance_digest', 'currency entity_id match_id outcome setting_id'),
  ('document_tax_assessments', 'a tax figure', false, 'what stands beside a tax figure', '', '', 'tax_point', 'currency_code direction document_entity_id effect grand_total subtotal tax_point_source tax_total'),
  ('document_tax_component_totals', 'a tax figure', false, 'what stands beside a tax figure', '', '', '', 'component_id computed_tax exempt_base jurisdiction_id recoverable tax taxable_base unrounded'),
  ('document_tax_line_components', 'a tax figure', false, 'what stands beside a tax figure', '', '', 'exemption_reason', 'component_id exemption_scope non_recoverable rate_percent recoverable_percent unrounded'),
  ('document_tax_line_rules', 'a tax figure', false, 'what stands beside a tax figure', '', '', 'kind line_number place reason rule_from', 'rule_code'),
  ('document_tax_lines', 'a tax figure', false, 'what stands beside a tax figure', '', '', '', 'base'),
  ('document_tax_withdrawals', 'a tax figure', false, 'what stands beside a tax figure', '', '', '', ''),
  ('document_tolerances', NULL, false, 'a setting of the company or of the installation', '', '', '', 'absolute_currency over_receipt_percent preset price_percent setting_id'),
  ('document_upload_staging', NULL, false, 'the digest of a file: nothing can be guessed from it without the file (ADR-0078)', 'bytes file_name generated_source', '', '', 'category_id content_type digest entity_id field_id owner_scope scan_digest scan_policy stage_kind'),
  ('document_versions', NULL, true, 'the digest of a file: nothing can be guessed from it without the file (ADR-0078)', 'file_name generated_source', '', '', 'category_id digest entity_id field_id owner_scope retention_class scan_policy_version'),
  ('environments', NULL, false, 'a setting of the company or of the installation', '', '', '', 'slug'),
  ('file_import_changes', NULL, false, 'it says who and when, and what kind; the other words are named', 'before_values', '', '', 'entity_id'),
  ('file_import_records', NULL, false, 'which records belong together; no value of one', '', '', '', 'entity_id'),
  ('file_import_returns', NULL, false, 'which records belong together; no value of one', '', '', '', 'entity_id'),
  ('file_imports', NULL, false, 'it says who and when, and what kind; the other words are named', 'file_name', 'file_sha256', '', 'entity_id page_id step_id undo_id'),
  ('fixed_asset_account_settings', NULL, false, 'a setting of the company or of the installation', '', '', '', ''),
  ('fixed_asset_depreciations', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', 'period_end', 'currency_code'),
  ('fixed_asset_numbers', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', 'description', ''),
  ('fixed_asset_run_lines', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', '', ''),
  ('fixed_asset_runs', NULL, false, 'the accounts and figures of the books', '', '', '', 'confirmed_digest month'),
  ('fixed_assets', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', 'disposed_on in_service rate', 'currency_code entity_id method'),
  ('fresh_tenant_install_evidence', NULL, false, 'a design, a release or how it is stored', '', '', '', 'evidence_digest evidence_document evidence_version serving_release_root'),
  ('fresh_tenant_intermediate_release_admissions', NULL, false, 'a design, a release or how it is stored', '', '', '', 'evidence_digest evidence_version release_root source_release_root'),
  ('immutable_release_write_guard', NULL, false, 'a design, a release or how it is stored', '', '', '', 'attempted_relation'),
  ('intercompany_bills', 'a bill', false, 'what stands beside a bill', '', '', '', 'bill_entity_id invoice_entity_id'),
  ('intercompany_parties', 'a bill', false, 'what stands beside a bill', '', '', '', 'party_entity_id side'),
  ('inventory_cost_components', 'a stock movement', false, 'what stands beside a stock movement', '', '', 'covered_quantity_delta unit_cost value_delta', 'currency minor_delta'),
  ('inventory_document_grants', NULL, false, 'it says who and when, and what kind; the other words are named', 'line_digest reviewed', '', '', 'book_plan channel operation_id source_entity_id'),
  ('inventory_legacy_grants', NULL, false, 'it says who and when, and what kind; the other words are named', 'reviewed', '', '', 'channel operation_id'),
  ('inventory_legacy_posts', 'a stock movement', false, 'what stands beside a stock movement', '', '', 'moved', 'action_id'),
  ('inventory_movement_facts', 'a stock movement', false, 'what stands beside a stock movement', '', '', 'basis_digest business_day coverage_reason effect unvalued_quantity_delta', 'base_unit_id cost_object_entity_id disposition operation_id quantity_delta source_entity_id source_line_entity_id'),
  ('inventory_posting_configurations', NULL, false, 'a setting of the company or of the installation', '', '', '', 'adjustment_approval_threshold adjustment_reason_requirement contract_release_root correction_approval_threshold correction_reason_requirement count_approval_threshold count_reason_requirement negative_stock rebaseline_approval_threshold rebaseline_reason_requirement transfer_approval_threshold transfer_reason_requirement'),
  ('inventory_tenant_calendars', NULL, false, 'a setting of the company or of the installation', '', '', '', 'time_zone'),
  ('labour_rate_lines', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', 'effective_from matches', 'block_id currency entity_id rate worker_entity_id'),
  ('ledger_account_bindings', NULL, false, 'the accounts and figures of the books', '', '', '', 'currency_code qualifier role_id'),
  ('ledger_account_map_receipts', NULL, false, 'the accounts and figures of the books', '', '', '', 'currency_code qualifier role_id'),
  ('ledger_account_maps', NULL, false, 'the accounts and figures of the books', '', '', '', ''),
  ('ledger_accounts', NULL, false, 'the accounts and figures of the books', '', '', '', 'account_code kind_role_id label takes_currency'),
  ('ledger_approval_grants', NULL, false, 'it says who and when, and what kind; the other words are named', 'input', '', '', 'capability_id channel grant_mode operation_id'),
  ('ledger_balances', NULL, false, 'the accounts and figures of the books', '', '', '', 'accounting_month currency_code'),
  ('ledger_chart_starter_accounts', NULL, false, 'the accounts and figures of the books', '', '', '', 'account_code default_label jurisdiction kind_role_id starter_id'),
  ('ledger_companies', NULL, false, 'the accounts and figures of the books', '', '', '', 'books_start closed_through home_currency home_currency_from'),
  ('ledger_core_roles', NULL, false, 'the accounts and figures of the books', '', '', '', 'control_subledger_id month_end normal_balance role_class role_id'),
  ('ledger_currencies', NULL, false, 'the accounts and figures of the books', '', '', '', 'currency_code'),
  ('ledger_dimension_sets', 'a booking in the books', false, 'the records that lines of the books are booked on; the lines name this row', '', '', '', 'members'),
  ('ledger_entries', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', 'accounting_date inputs_digest rate rate_day rate_from recognized_through', 'currency_code entry_kind reason_code rule_id source_type_id'),
  ('ledger_entry_counters', NULL, false, 'the accounts and figures of the books', '', '', '', ''),
  ('ledger_hand_tax_lines', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', '', 'component_id tax_use'),
  ('ledger_intercompany_accounts', NULL, false, 'the accounts and figures of the books', '', '', '', ''),
  ('ledger_intercompany_reversals', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', '', 'currency_code'),
  ('ledger_intercompany_transactions', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', 'request_digest', 'currency_code'),
  ('ledger_journal_repeat_drafts', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', 'line_parent line_step line_table month', ''),
  ('ledger_journal_repeat_runs', NULL, false, 'the accounts and figures of the books', '', '', '', 'from_month'),
  ('ledger_journal_repeats', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', 'from_month journal until_month', ''),
  ('ledger_lines', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', 'qualifier', 'currency_code role_id side'),
  ('ledger_origin_accounts', NULL, false, 'the accounts and figures of the books', '', '', '', ''),
  ('ledger_recognition_credits', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', 'credit_date', 'credit_entity_id currency_code invoice_entity_id'),
  ('ledger_recognition_postings', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', '', ''),
  ('ledger_recognition_reductions', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', '', ''),
  ('ledger_recognition_runs', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', 'confirmed_digest run_date', 'action currency_code'),
  ('ledger_recognition_schedule', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', 'accounting_date marks period_month', 'currency_code entity_id role_id'),
  ('ledger_scheduled_reversals', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', 'held_reason last_error reverse_on', 'currency_code state'),
  ('line_cost_places', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', 'day', 'line_entity_id part_entity_id'),
  ('line_fill_claims', NULL, false, 'it says who and when, and what kind; the other words are named', 'source_digest', '', '', 'fill_id line_entity target_entity'),
  ('linked_step_runs', NULL, false, 'which records belong together; no value of one', '', '', '', 'a_operation outcome step_id'),
  ('open_item_approval_grants', NULL, false, 'it says who and when, and what kind; the other words are named', 'input', '', '', 'capability_id channel grant_mode operation_id'),
  ('open_item_carry_ins', 'a bill', false, 'what stands beside a bill', '', '', 'document_date due_date legacy_folded legacy_number', 'currency_code entity_id mode source_key'),
  ('open_item_credited_claims', 'a bill', false, 'what stands beside a bill', '', '', '', 'quantity'),
  ('open_item_freed_lines', 'a bill', false, 'what stands beside a bill', '', '', 'recorded_by_name recorded_on', ''),
  ('open_item_issued_numbers', 'a bill', false, 'what stands beside a bill', '', '', 'number', 'sequence_id'),
  ('open_item_line_accounts', 'a bill', false, 'what stands beside a bill', '', '', '', ''),
  ('open_item_number_counters', NULL, false, 'the accounts and figures of the books', '', '', '', 'sequence_id'),
  ('open_item_post_dispositions', 'a bill', false, 'what stands beside a bill', '', '', '', 'currency_code entity_id not_posted reason_code'),
  ('open_item_send_withdrawals', 'a bill', false, 'what stands beside a bill', '', '', 'reason recorded_by_name recorded_on', 'entity_id'),
  ('open_item_sends', 'a bill', false, 'what stands beside a bill', '', '', 'recorded_by_name recorded_on sent_on sent_to', 'entity_id way'),
  ('open_item_supplied_lines', 'a bill', false, 'what stands beside a bill', '', '', 'declaration_digest earned_through header_fence hold sources supplier use_fences', 'currency quantity share_from share_percent supply_key'),
  ('open_item_target_sources', 'a bill', false, 'what stands beside a bill', '', '', 'allocation_hash counterparty state', 'applied balance currency_code entity_id ledger_amount total'),
  ('open_item_void_undos', 'a bill', false, 'what stands beside a bill', '', '', 'reason recorded_by_name recorded_on', 'entity_id'),
  ('open_item_voids', 'a bill', false, 'what stands beside a bill', '', '', 'reason recorded_by_name recorded_on', 'entity_id'),
  ('outside_accesses', NULL, false, 'who may do what, and how they sign in', '', '', '', 'customer_type end_reason'),
  ('outside_doors', NULL, false, 'what a design shows outside; no value of a record', '', '', '', 'audience needs signed state stop_reason struck'),
  ('outside_notes', NULL, false, 'what a design shows outside; no value of a record', '', '', '', 'note'),
  ('outside_pictures', NULL, false, 'the digest of a file: nothing can be guessed from it without the file (ADR-0078)', 'copy', '', '', 'field_id original why'),
  ('outside_plans', NULL, false, 'what a design shows outside; no value of a record', '', '', '', 'asks company left_out look pages reads shown'),
  ('outside_sessions', NULL, false, 'who may do what, and how they sign in', '', '', '', 'credential_id key_digest'),
  ('own_equipment_moves', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', 'own_number terms unit', 'currency_code entity_id kind'),
  ('paper_openings', NULL, false, 'who may do what, and how they sign in', '', '', '', ''),
  ('personal_inbox', NULL, false, 'which records belong together; no value of one', '', '', '', 'channel occurrence_key reasons subject_kind template'),
  ('pick_list_sources', NULL, false, 'a setting of the company or of the installation', '', '', '', 'day_field entity_id stages unit_places'),
  ('progress_allocations', 'a bill', false, 'what stands beside a bill', '', '', '', 'link_id measure_id quantity unit_id'),
  ('progress_chain_releases', NULL, false, 'which records belong together; no value of one', '', '', '', 'counted'),
  ('receipt_key_events', NULL, false, 'a setting of the company or of the installation', '', '', '', 'event_kind kid operator reason'),
  ('receipt_signing_keys', NULL, false, 'a setting of the company or of the installation', '', '', '', 'alg kid predecessor_kid revocation_reason rotation_statement spki'),
  ('record_codes', NULL, false, 'the number of the thing itself', '', '', '', 'code_key code_text entity_id tracking_number'),
  ('record_creation_batches', NULL, false, 'which records belong together; no value of one', '', '', '', 'action_id'),
  ('record_creation_occurrences', NULL, false, 'which records belong together; no value of one', '', '', '', 'action_id fact_id from_state kind record_type to_state'),
  ('record_holds', NULL, true, 'which records belong together; no value of one', '', '', '', 'held_entity holder_entity let_go_by relation_id source taken_by'),
  ('record_import_artifacts', NULL, false, 'it says who and when, and what kind; the other words are named', '', 'artifact_sha256 original_bytes', '', 'scanner_policy'),
  ('record_import_attempts', NULL, false, 'it says who and when, and what kind; the other words are named', 'findings mapping review_terms', '', '', 'mode outcome'),
  ('record_import_decisions', NULL, false, 'it says who and when, and what kind; the other words are named', 'terms', '', '', ''),
  ('record_import_jobs', NULL, false, 'it says who and when, and what kind; the other words are named', '', 'artifact_sha256 mapping', '', 'declaration_id release_root'),
  ('record_import_receipts', NULL, false, 'it says who and when, and what kind; the other words are named', 'row_links terms', 'artifact_sha256 mapping_hash', '', 'declaration_id mode'),
  ('record_move_approval_decisions', NULL, false, 'it says who and when, and what kind; the other words are named', 'decision_reason departures', '', '', 'approver_role_key decided_as decision'),
  ('record_move_approvals', NULL, true, 'it says who and when, and what kind; the other words are named', 'arguments_digest decision_reason image_digest staged_input target_digest', '', '', 'approval_kind approver_role_key decided_as decided_under_role_key decider_permission_id decider_resource_id operation_id record_type status target_type transition_id'),
  ('record_template_assignments', NULL, false, 'a form filled in beforehand by the company for its own use; it names no record', '', '', '', 'context_key form_id'),
  ('record_template_audit', NULL, false, 'a form filled in beforehand by the company for its own use; it names no record', '', '', '', 'action details'),
  ('record_template_creations', NULL, false, 'it says who and when, and what kind; the other words are named', 'input_digest member_rows selection', '', '', 'form_id operation_id'),
  ('record_template_libraries', NULL, false, 'a form filled in beforehand by the company for its own use; it names no record', '', '', '', ''),
  ('record_template_reviews', NULL, false, 'a form filled in beforehand by the company for its own use; it names no record', '', '', '', 'content digest form_id'),
  ('record_template_revisions', NULL, false, 'a form filled in beforehand by the company for its own use; it names no record', '', '', '', ''),
  ('record_templates', NULL, false, 'a form filled in beforehand by the company for its own use; it names no record', '', '', '', 'form_id'),
  ('record_writer_attempts', NULL, false, 'who may do what, and how they sign in', '', '', '', 'mode'),
  ('release_activation_attempt_outcomes', NULL, false, 'a design, a release or how it is stored', '', '', '', 'outcome_code outcome_digest outcome_version pointer_outcome verification_outcome workflow_disposition workflow_status'),
  ('release_activation_attempts', NULL, false, 'a design, a release or how it is stored', '', '', '', 'attempt_contract_version attempt_state execution_principal_kind'),
  ('release_activation_authority_epochs', NULL, false, 'a design, a release or how it is stored', '', '', '', ''),
  ('release_activation_control_events', NULL, false, 'a design, a release or how it is stored', '', '', '', 'control_policy_contract_version'),
  ('release_activation_history', NULL, false, 'a design, a release or how it is stored', '', '', '', 'compatibility_policy_version execution_principal_kind history_version pointer_outcome transition_plan_digest verification_outcome workflow_disposition workflow_status'),
  ('release_activation_outbox', NULL, false, 'a design, a release or how it is stored', '', '', '', 'deduplication_key envelope_version event_code event_schema_version payload_digest'),
  ('release_activation_phase_receipts', NULL, false, 'a design, a release or how it is stored', '', '', '', 'phase_code receipt_digest receipt_version'),
  ('release_activation_preparations', NULL, false, 'a design, a release or how it is stored', '', '', '', 'canonical_diff_digest capability_support_digest capability_support_result capability_support_version compiler_attestation_digest compiler_output_protocol_version compiler_semantic_profile_version compiler_version diff_binding_kind diff_binding_version preparation_version release_diff_algorithm_version release_diff_version rendered_diff_evidence_digest renderer_version reviewed_diff source_manifest_root target_manifest_root transition_plan_digest verification_evidence_digest verification_evidence_version view_schema_version'),
  ('release_activation_reconciliation_alarms', NULL, false, 'a design, a release or how it is stored', '', '', '', 'alarm_version reason_code'),
  ('release_activation_reconciliation_starts', NULL, false, 'a design, a release or how it is stored', '', '', '', 'start_receipt_version'),
  ('release_activation_swap_receipts', NULL, false, 'a design, a release or how it is stored', '', '', '', 'swap_receipt_version'),
  ('release_activation_verification_receipts', NULL, false, 'a design, a release or how it is stored', '', '', '', 'retry_of_status status verification_version'),
  ('release_activation_write_guard', NULL, false, 'a design, a release or how it is stored', '', '', '', 'attempted_relation'),
  ('release_approvals', NULL, false, 'a design, a release or how it is stored', '', '', '', 'approval_contract_version approved_changes authority_policy_contract_version canonical_diff_digest capability_support_digest capability_support_version compatibility_policy_version compiler_attestation_digest compiler_output_protocol_version compiler_semantic_profile_version compiler_version diff_binding_kind diff_binding_version expiry_policy_version release_diff_algorithm_version release_diff_version rendered_diff_evidence_digest renderer_version source_manifest_root staff_own_approval target_manifest_root transition_plan_digest verification_evidence_digest verification_evidence_version view_schema_version workflow_definition_bindings'),
  ('release_approver_eligibility_events', NULL, false, 'a design, a release or how it is stored', '', '', '', 'authority_policy_contract_version'),
  ('release_artifact_blobs', NULL, false, 'a design, a release or how it is stored', '', '', '', 'artifact_kind canonical_bytes content_hash domain_tag media_type'),
  ('release_executor_authority_events', NULL, false, 'a design, a release or how it is stored', '', '', '', 'authority_policy_contract_version'),
  ('release_verification_evidence', NULL, false, 'a design, a release or how it is stored', '', '', '', 'artifact_closure_digest evidence_version execution_scope impact_analysis_derivation provider_run_id provider release_root result_set_digest skipped_scenario_ids verification_plan_artifact_root verification_plan_digest verification_plan_semantic_digest'),
  ('release_verification_results', NULL, false, 'a design, a release or how it is stored', '', '', '', 'negative_probe_digest positive_probe_digest provider_run_id provider result_version scenario_fingerprint scenario_id'),
  ('saved_master_filters', NULL, false, 'a name and conditions somebody typed into a search of their own; the page of the rule says that they stay', '', '', '', 'authored_release_content_hash criteria_canonical_json language_version lifecycle name normalization_profile_version position_profile_version query_id'),
  ('schedule_actions', NULL, false, 'when something is done again: what, for which list and when, by IDs', '', 'previous_outcome', '', 'action occurrence_key previous_state'),
  ('schedule_occurrences', NULL, false, 'when something is done again: what, for which list and when, by IDs', '', 'list_progress outcome', '', 'occurrence_key skip_reason state stop_on_expiry'),
  ('schedule_revisions', NULL, false, 'when something is done again: what, for which list and when, by IDs', '', '', '', 'payload recurrence'),
  ('schedules', NULL, false, 'when something is done again: what, for which list and when, by IDs', '', '', '', 'catch_up kind next_key payload recurrence state suspended_code suspended_reason'),
  ('semantic_operation_receipts', NULL, false, 'it says who and when, and what kind; the other words are named', 'input_digest mutation_result', '', '', 'action_id release_content_hash'),
  ('signature_challenges', NULL, false, 'who may do what, and how they sign in', '', '', '', 'capture_digest challenge_digest consent_digest digest handle_digest intent outcome'),
  ('signature_obligations', 'a signature or a customer’s answer', false, 'what stands beside a signature or a customer’s answer', '', '', 'consent_digest digest', 'definition_id entity_id field_id status'),
  ('signature_outcomes', 'a signature or a customer’s answer', false, 'what stands beside a signature or a customer’s answer', '', '', 'assertion_signature authenticator_data capacity_label capture_digest capture client_data_json consent_digest digest display_name intent on_behalf_of owner_scope reason receipt_sha256 receipt request_digest role_label', 'contact_type credential_id credential_public_key kind role_id'),
  ('signature_receipt_seals', 'a signature or a customer’s answer', false, 'what stands beside a signature or a customer’s answer', '', '', 'kid signature', ''),
  ('staff_accounts', NULL, false, 'who may do what, and how they sign in', '', '', '', 'display_name recovery_contact status user_handle'),
  ('staff_activation_give_ups', NULL, false, 'who may do what, and how they sign in', '', '', '', 'reason'),
  ('staff_activation_settings', NULL, false, 'who may do what, and how they sign in', '', '', '', 'upgrades'),
  ('staff_activation_waits', NULL, false, 'who may do what, and how they sign in', '', '', '', 'reason'),
  ('staff_attempts', NULL, false, 'who may do what, and how they sign in', '', '', '', 'bucket'),
  ('staff_authentication_audit', NULL, false, 'who may do what, and how they sign in', '', '', '', 'assurance event_type method reason'),
  ('staff_ceremonies', NULL, false, 'who may do what, and how they sign in', 'intent', '', '', 'application_binding browser_digest challenge invitation kind'),
  ('staff_credentials', NULL, false, 'who may do what, and how they sign in', '', '', '', 'credential_id method public_key transports'),
  ('staff_customize_review_requests', NULL, false, 'who may do what, and how they sign in', '', '', '', 'refusal_code refusal_detail status'),
  ('staff_decision_kinds', NULL, false, 'who may do what, and how they sign in', '', '', '', 'company_mode kind label outcomes'),
  ('staff_decision_proofs', NULL, false, 'who may do what, and how they sign in', 'decision_digest terms', '', '', 'actor_type assurance decision_kind method outcome session_generation'),
  ('staff_decision_receipts', NULL, false, 'who may do what, and how they sign in', '', '', '', 'refusal_reason refusal'),
  ('staff_housekeeping_jobs', NULL, false, 'who may do what, and how they sign in', '', '', '', 'job ruling_date'),
  ('staff_invitations', NULL, false, 'who may do what, and how they sign in', '', '', '', 'kind token_digest'),
  ('staff_login_transactions', NULL, false, 'who may do what, and how they sign in', '', '', '', 'binding prior_application_digest'),
  ('staff_record_links', NULL, false, 'who may do what, and how they sign in', '', '', '', 'entity_id'),
  ('staff_relying_parties', NULL, false, 'who may do what, and how they sign in', '', '', '', 'application_origin identity_origin rp_id'),
  ('staff_sessions', NULL, false, 'who may do what, and how they sign in', '', '', '', 'application_digest assurance browser_binding handoff_digest identity_digest method'),
  ('staff_worker_evidence_witness', NULL, false, 'who may do what, and how they sign in', '', '', '', 'result_set_digest'),
  ('standing_authorities', NULL, false, 'who may do what, and how they sign in', '', '', '', 'allowed state stop_reason'),
  ('standing_robots', NULL, false, 'who may do what, and how they sign in', '', '', '', ''),
  ('stock_accounting_companies', NULL, false, 'a setting of the company or of the installation', '', '', '', ''),
  ('stock_accounting_obligations', 'a stock movement', false, 'what stands beside a stock movement', '', '', 'marks moved', ''),
  ('stock_accounting_outcomes', 'a stock movement', false, 'what stands beside a stock movement', '', '', '', 'currency_code disposition hold_reason'),
  ('stock_accounting_releases', 'a stock movement', false, 'what stands beside a stock movement', '', '', '', 'currency_code'),
  ('stock_books_claims', 'a stock movement', false, 'what stands beside a stock movement', '', '', 'inputs_digest', ''),
  ('stock_clearing_entitlements', 'a stock movement', false, 'what stands beside a stock movement', '', '', '', 'base_unit_id currency_code quantity source_entity_id'),
  ('stock_clearing_retirements', 'a stock movement', false, 'what stands beside a stock movement', '', '', '', 'currency_code'),
  ('stock_company_moves', 'a stock movement', false, 'what stands beside a stock movement', '', '', 'lines request_digest', 'currency_code'),
  ('stock_cost_additions', 'a stock movement', false, 'what stands beside a stock movement', '', '', 'accounting_date gone split', 'currency_code operation_id source_entity_id'),
  ('stock_cost_claims', 'a stock movement', false, 'what stands beside a stock movement', '', '', 'inputs_digest taken_from', ''),
  ('stock_cost_of_sales_accounts', NULL, false, 'a setting of the company or of the installation', '', '', '', ''),
  ('stock_cost_shares', 'a stock movement', false, 'what stands beside a stock movement', '', '', '', ''),
  ('stock_cost_taken', 'a stock movement', false, 'what stands beside a stock movement', '', '', '', ''),
  ('stock_document_routes', NULL, false, 'a setting of the company or of the installation', '', '', '', 'operation_id'),
  ('stock_expired_taken', 'a stock movement', false, 'what stands beside a stock movement', '', '', 'business_day', 'quantity source_id source_type'),
  ('stock_expired_yes', 'a stock movement', false, 'what stands beside a stock movement', '', '', 'expires_on lot reason', 'quantity'),
  ('stock_finish_sources', 'a stock movement', false, 'what stands beside a stock movement', '', '', 'members origin_members', 'line_id origin_role_id role_id'),
  ('stock_finishes', 'a stock movement', false, 'what stands beside a stock movement', '', '', '', 'order_entity_id planned quantity'),
  ('stock_lot_dates', 'a stock movement', false, 'what stands beside a stock movement', '', '', 'expires_on lot reason', ''),
  ('stock_lot_rules', NULL, false, 'a setting of the company or of the installation', '', '', '', ''),
  ('stock_part_switches', NULL, false, 'a setting of the company or of the installation', '', '', '', 'part'),
  ('stock_return_credit_uses', 'a stock movement', false, 'what stands beside a stock movement', '', '', '', 'currency_code kind quantity'),
  ('stock_return_credits_due', 'a stock movement', false, 'what stands beside a stock movement', '', '', '', 'currency_code quantity source_line_entity_id'),
  ('stock_tracking_switches', NULL, false, 'a setting of the company or of the installation', '', '', '', 'confirmation'),
  ('supplier_credit_claims', 'a bill', false, 'what stands beside a bill', '', '', 'inputs_digest', 'entity_id reason_code'),
  ('task_journal_dismissals', NULL, false, 'it says who and when, and what kind; the other words are named', 'steps_done steps_never steps_unknown task_label', '', '', 'action_id dismisser_name record_id starter_name'),
  ('task_journal_steps', NULL, false, 'the digest of a random key', 'input produced', '', '', 'token_digest'),
  ('task_journals', NULL, true, 'the digest of a random key', 'frame run_labels task_label', '', '', 'action_id record_id refused_reason release_id starter_name surface_id token_digest'),
  ('tax_catalog_codes', NULL, false, 'rates and places of a tax', '', '', '', 'code label'),
  ('tax_catalog_receipts', NULL, false, 'rates and places of a tax', '', '', '', 'action details digest'),
  ('tax_catalog_reviews', NULL, false, 'rates and places of a tax', '', '', '', 'action digest proposal seen'),
  ('tax_catalog_version_components', NULL, false, 'rates and places of a tax', '', '', '', 'component_id rate_percent recoverable_percent'),
  ('tax_catalog_versions', NULL, false, 'rates and places of a tax', '', '', '', 'effective_from'),
  ('tax_components', NULL, false, 'rates and places of a tax', '', '', '', 'component_id jurisdiction_id label'),
  ('tax_customer_proofs', 'a tax figure', false, 'rates and places of a tax', '', '', 'effective_from effective_to proof', 'component_id customer_entity_id'),
  ('tax_jurisdictions', NULL, false, 'rates and places of a tax', '', '', '', 'country_code jurisdiction_id label subdivision_code'),
  ('tax_places', NULL, false, 'rates and places of a tax', '', '', '', 'jurisdiction_id label'),
  ('tax_registrations', NULL, false, 'a setting of the company or of the installation', '', '', '', 'effective_from effective_to jurisdiction_id registration_number'),
  ('tax_rules', NULL, false, 'rates and places of a tax', '', '', '', 'effective_from jurisdiction_id kind_key kind'),
  ('tax_starter_codes', NULL, false, 'rates and places of a tax', '', '', '', 'code jurisdiction_id label'),
  ('tax_starter_components', NULL, false, 'rates and places of a tax', '', '', '', 'component_id jurisdiction_id label'),
  ('tax_starter_rates', NULL, false, 'rates and places of a tax', '', '', '', 'code component_id effective_from rate_percent recoverable_percent statute verification'),
  ('tenant_fixture_records', NULL, false, 'a setting of the company or of the installation', '', '', '', 'label'),
  ('tenant_release_admissions', NULL, false, 'a design, a release or how it is stored', '', '', '', ''),
  ('tenant_release_artifact_links', NULL, false, 'a design, a release or how it is stored', '', '', '', 'artifact_kind content_hash'),
  ('tenant_release_chunk_links', NULL, false, 'a design, a release or how it is stored', '', '', '', 'artifact_kind chunk_hash chunk_id projection_instance_id'),
  ('tenant_release_projection_links', NULL, false, 'a design, a release or how it is stored', '', '', '', 'artifact_kind projection_family_id projection_instance_id projection_manifest_hash'),
  ('tenant_releases', NULL, false, 'a design, a release or how it is stored', '', '', '', 'compiler_attestation_digest compiler_semantic_profile_version compiler_version content_hash output_protocol_version release_manifest_kind'),
  ('tenants', NULL, false, 'a setting of the company or of the installation', '', '', '', 'slug'),
  ('time_approvals', NULL, false, 'which records belong together; no value of one', '', '', '', 'block_id entity_id from_day to_day'),
  ('time_approvals_back', NULL, false, 'it says who and when, and what kind; the other words are named', 'reason', '', '', ''),
  ('time_clock_people', NULL, false, 'who may do what, and how they sign in', '', '', '', ''),
  ('time_entry_heads', NULL, true, 'which records belong together; no value of one', '', '', '', 'block_id entity_id state'),
  ('time_entry_revisions', NULL, false, 'it says who and when, and what kind; the other words are named', 'note reason', '', '', 'block_id break_rule breaks cause end_source entity_id start_source state work_day worker_entity_id'),
  ('time_entry_words', NULL, false, 'it says who and when, and what kind; the other words are named', 'value', '', '', 'about'),
  ('time_receipts', NULL, false, 'it says who and when, and what kind; the other words are named', 'input result', '', '', 'operation_id'),
  ('transition_preparation_receipts', NULL, false, 'a design, a release or how it is stored', '', '', '', 'compatibility_policy_verdict compatibility_policy_version compiler_facts_digest compiler_facts_version compiler_static_compatibility compiler_transition_class executor_applied_state executor_data_state executor_evidence_digest executor_evidence_version executor_schema_state prepared_subset_digest receipt_version recovery_mode remaining_plan_digest source_manifest_root storage_domain_id target_manifest_root transition_scope'),
  ('trust_action_invocations', NULL, false, 'it says who and when, and what kind; the other words are named', 'metadata policy_inputs', '', '', 'action_id channel delegated_to_principal_kind delegating_principal_kind execution_principal_kind failure_code invocation_version outcome policy_decision policy_evaluator_version policy_evidence_version policy_version release_content_hash subject_principal_kind'),
  ('trust_business_change_documents', NULL, false, 'it says who and when, and what kind; the other words are named', 'changes', '', '', 'action_id delegated_to_principal_kind delegating_principal_kind document_version execution_principal_kind invocation_outcome record_id record_type release_content_hash subject_principal_kind'),
  ('trust_domain_events', NULL, false, 'it says who and when, and what kind; the other words are named', 'payload', '', '', 'action_id domain_event_version event_schema_version event_type invocation_outcome release_content_hash'),
  ('trust_immutable_write_guard', NULL, false, 'a design, a release or how it is stored', '', '', '', 'attempted_relation'),
  ('trust_outbox', NULL, false, 'which records belong together; no value of one', '', '', '', 'action_id deduplication_key event_schema_version event_type invocation_outcome outbox_version release_content_hash'),
  ('webhook_event_sources', NULL, false, 'which records belong together; no value of one', '', '', '', 'resolved'),
  ('webhook_subscriptions', NULL, false, 'a setting of the company or of the installation', '', '', '', 'entity_id events secret_slot status url'),
  ('work_log_entries', NULL, false, 'it says who and when, and what kind; the other words are named', 'body', '', '', 'author_name block_id category_id category_label channel entity_id kind recorded_zone worker_entity_id'),
  ('work_log_receipts', NULL, false, 'it says who and when, and what kind; the other words are named', 'input_digest result', '', '', 'operation_id'),
  ('work_log_records', NULL, false, 'which records belong together; no value of one', '', '', '', 'block_id'),
  ('workflow_activation_watermarks', NULL, false, 'a design, a release or how it is stored', '', '', '', 'approver_grants definition_bindings release_root verification_status'),
  ('workflow_body_blobs', NULL, false, 'a design, a release or how it is stored', '', '', '', 'body_digest bundle'),
  ('workflow_condition_gaps', NULL, false, 'that a workflow ran, by IDs', '', '', '', 'reason record_type workflow_id'),
  ('workflow_condition_states', NULL, false, 'it says who and when, and what kind; the other words are named', 'cursor_operands', '', '', 'condition_digest reason record_type status workflow_id'),
  ('workflow_date_registrations', NULL, true, 'it says who and when, and what kind; the other words are named', 'anchor', '', '', 'boundary_rule cause_workflow_id field_id reason record_type schedule_digest source status time_zone tzdb_version workflow_id'),
  ('workflow_deferred_starts', NULL, false, 'that a workflow ran, by IDs', '', '', '', 'disposition operator_action workflow_id'),
  ('workflow_definitions', NULL, false, 'a design, a release or how it is stored', '', '', '', 'body_digest clock condition drawn engine_build event_type executable executable_digest fact_id field_id from_state grants host_version mail record_type schedule sdk_digest sdk_version to_state workflow_id'),
  ('workflow_effect_outbox', NULL, false, 'that a workflow ran, by IDs', '', '', '', ''),
  ('workflow_event_occurrences', NULL, false, 'that a workflow ran, by IDs', '', '', '', 'disposition'),
  ('workflow_event_sources', NULL, false, 'that a workflow ran, by IDs', '', '', '', 'event_type'),
  ('workflow_event_waits', NULL, false, 'it says who and when, and what kind; the other words are named', 'correlation visible_baseline', '', '', 'event_type'),
  ('workflow_instances', NULL, true, 'that a workflow ran, by IDs', '', '', '', 'once_of record_type schedule_day workflow_id'),
  ('workflow_journal', NULL, false, 'it says who and when, and what kind; the other words are named', 'canonical_bytes', '', '', 'kind'),
  ('workflow_pending_approvals', NULL, false, 'it says who and when, and what kind; the other words are named', 'plan_digest plan', '', '', 'status'),
  ('workflow_proposals', NULL, true, 'it says who and when, and what kind; the other words are named', 'answer app_input app_says app_seen ask_body note plan plan_digest taken_seen', '', '', 'act asked_by contract_digest made_type reason record_type status workflow_id'),
  ('workflow_receipt_scan_positions', NULL, false, 'that a workflow ran, by IDs', '', '', '', ''),
  ('workflow_record_dispositions', NULL, false, 'that a workflow ran, by IDs', '', '', '', 'disposition'),
  ('workflow_record_start_skips', NULL, false, 'that a workflow ran, by IDs', '', '', '', 'reason workflow_id'),
  ('workflow_record_waits', NULL, true, 'that a workflow ran, by IDs', '', '', '', 'record_type'),
  ('workflow_retry_decisions', NULL, false, 'that a workflow ran, by IDs', '', '', '', ''),
  ('workflow_runs', NULL, true, 'it says who and when, and what kind; the other words are named', 'reason', '', '', 'release_root status workflow_id'),
  ('workflow_timers', NULL, false, 'that a workflow ran, by IDs', '', '', '', ''),
  ('workflow_verification_evidence', NULL, false, 'a design, a release or how it is stored', '', '', '', 'binding_digest result_bytes unattended_operations verified_release_root workflow_id'),
  ('workflow_waits', NULL, false, 'that a workflow ran, by IDs', '', '', '', 'due_day')
) x(named, holds, waits, why, goes, whole, held, wordless);
-- The tables that came while this waited to land, answered where they were joined (BATCH-303). What a chat with an
-- AI, a job over many records or an app's call holds, it holds of several records: it goes whole.
SELECT north_star_internal.erasing_answer(x.named, x.holds, x.waits, x.why, x.goes, x.whole, x.held, x.wordless) FROM (VALUES
  ('north_star_internal.file_room_server', NULL, false, 'a setting of the company or of the installation', '', '', '', 'most_by'),
  ('agent_limits', NULL, false, 'who may do what, and how they sign in', '', '', '', 'above_amount above_currency goes_by how kinds record_type_ids step_ids step_ids_then'),
  ('agent_messages', NULL, false, 'which records belong together; no value of one', '', '', '', ''),
  ('agent_run_contents', NULL, false, 'it says who and when, and what kind; the other words are named', '', 'body', '', 'what'),
  ('agent_run_events', NULL, false, 'it says who and when, and what kind; the other words are named', '', 'data', '', 'kind'),
  ('agent_run_saves', NULL, false, 'it says who and when, and what kind; the other words are named', '', 'state', '', ''),
  ('agent_runs', NULL, false, 'it says who and when, and what kind; the other words are named', '', 'standing', '', 'status'),
  ('agent_task_contents', NULL, false, 'it says who and when, and what kind; the other words are named', '', 'body', '', 'task_id what'),
  ('agent_task_events', NULL, false, 'it says who and when, and what kind; the other words are named', '', 'data', '', 'kind'),
  ('agent_task_lists', NULL, false, 'which records belong together; no value of one', '', '', '', ''),
  ('agent_trail', NULL, false, 'it says who and when, and what kind; the other words are named', '', 'under', '', 'kind operation_id record_type_id'),
  ('agent_trail_contents', NULL, false, 'it says who and when, and what kind; the other words are named', '', 'body', '', ''),
  ('agent_trail_ties', NULL, false, 'which records belong together; no value of one', '', '', '', 'action_id'),
  ('bank_account_holders', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', 'from_day', 'entity_id relation_id'),
  ('bank_entry_totals', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', '', ''),
  ('bank_imports', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', 'back_reason closing_day file_name file_sha256 first_day last_day', 'currency_code state way'),
  ('bank_line_papers', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', '', 'entity_id'),
  ('bank_line_totals', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', '', ''),
  ('bank_lines', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', 'bank_number day gone_reason words', 'currency_code'),
  ('bank_match_proofs', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', 'proof', ''),
  ('bank_match_sets', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', '', 'currency_code'),
  ('bank_statement_accounts', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', '', 'layout'),
  ('bulk_job_records', NULL, true, 'it says who and when, and what kind; the other words are named', 'after before label seen why', '', '', 'state stays'),
  ('bulk_jobs', NULL, true, 'it says who and when, and what kind; the other words are named', '', 'deed description', '', 'contract state why'),
  ('business_calendar_changes', NULL, false, 'a setting of the company or of the installation', '', '', '', 'first_day'),
  ('choice_memory_forgotten', NULL, false, 'it says who and when, and what kind; the other words are named', 'choice_print same_print', '', '', 'entity_id field_id'),
  ('connection_act_days', NULL, false, 'which records belong together; no value of one', '', '', '', 'day'),
  ('connection_acts', NULL, false, 'it says who and when, and what kind; the other words are named', 'after before line', '', '', 'call_hash operation record_type stands'),
  ('connection_calls', NULL, false, 'it says who and when, and what kind; the other words are named', '', 'request_hash', '', 'handle_hash pass_hash'),
  ('connection_keys', NULL, false, 'the digest of a random key', '', '', '', 'key_hash'),
  ('connection_program_rights', NULL, false, 'who may do what, and how they sign in', '', '', '', 'fields grants label role_key'),
  ('connection_programs', NULL, false, 'a setting of the company or of the installation', '', '', '', 'data_goes made_by name'),
  ('connection_refusals', NULL, false, 'which records belong together; no value of one', '', '', '', 'code last_asked'),
  ('file_room', NULL, false, 'a setting of the company or of the installation', '', '', '', 'most_by'),
  ('file_small_pictures', NULL, false, 'the digest of a file: nothing can be guessed from it without the file (ADR-0078)', 'copy', '', '', 'digest owner_scope why'),
  ('file_text_reads', NULL, false, 'the digest of a file: nothing can be guessed from it without the file (ADR-0078)', '', '', '', 'digest owner_scope unseen_pages why'),
  ('file_texts', NULL, false, 'the digest of a file: nothing can be guessed from it without the file (ADR-0078)', 'heading said sheet words', '', '', 'digest owner_scope'),
  ('fixed_asset_wear_changes', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', 'rate', 'way_id'),
  ('fixed_asset_wear_choices', NULL, false, 'a setting of the company or of the installation', '', '', '', 'rate way_id'),
  ('list_file_rows', NULL, false, 'which records belong together; no value of one', '', '', '', 'entity_id'),
  ('list_files', NULL, false, 'it says who and when, and what kind; the other words are named', '', 'file_sha256 sums taken_back_reason', '', 'entity_id file_day view_id view_label'),
  ('no_bill_yet_takes', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', 'amount month month_end', 'currency_code open_from part rule_id thing'),
  ('no_bill_yet_words', NULL, false, 'it says who and when, and what kind; the other words are named', '', 'words', '', 'kind rule_id thing'),
  ('outside_begun', NULL, false, 'it says who and when, and what kind; the other words are named', '', 'lines', '', ''),
  ('outside_feeds', NULL, false, 'a setting of the company or of the installation', '', '', '', 'account_there balance_lacks balance_start bookmark broken_detail broken_why connector_id currency_code first_day label source_id'),
  ('outside_fetches', NULL, false, 'a setting of the company or of the installation', '', '', '', 'balance bookmark_first from_day state whole_first whole_last why'),
  ('outside_guests', NULL, false, 'the digest of a random key', '', '', '', 'key_digest'),
  ('outside_row_versions', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', 'bank_number day number quantity unit words', 'state'),
  ('outside_rows', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', 'bank_number day number quantity unit words', 'stand state why'),
  ('outside_services', NULL, false, 'a setting of the company or of the installation', '', '', '', 'brings connector_id key_ends label'),
  ('outside_sites', NULL, false, 'a setting of the company or of the installation', '', '', '', 'host language'),
  ('outside_takers', NULL, false, 'a design, a release or how it is stored', '', '', '', 'brings hold_function permission_id read_function ready_function resource_id show_function source_id take_function'),
  ('ready_before_answers', NULL, false, 'it says who and when, and what kind; the other words are named', 'reason seen', '', '', 'check_key check_label entity_id operation_id press_label through_day'),
  ('ready_before_boundaries', NULL, false, 'a design, a release or how it is stored', '', '', '', 'boundary capability_id owner_engine'),
  ('row_makes', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', 'proof row_key', 'record_type_id rule rule_id source_id thing'),
  ('row_rule_looks', NULL, false, 'a setting of the company or of the installation', '', '', '', 'rule'),
  ('stock_hold_releases', 'a stock movement', false, 'what stands beside a stock movement', '', '', 'reason', ''),
  ('stock_holds', 'a stock movement', false, 'what stands beside a stock movement', '', '', 'lot reason', ''),
  ('wear_ways', NULL, false, 'a design, a release or how it is stored', '', '', '', 'arithmetic label way_id'),
  ('workflow_owners', NULL, false, 'who may do what, and how they sign in', '', '', '', 'workflow_id'),
  -- And those of batch 301.
  ('currency_exchanges', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', 'memo moved_on undo_reason undone_on', 'from_currency paper_entity to_currency'),
  ('currency_month_ends', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', 'booked turned_back worked_day', 'currency_code'),
  ('currency_setups', NULL, false, 'a setting of the company or of the installation', '', '', '', 'currencies'),
  ('document_email_mailboxes', NULL, false, 'a setting of the company or of the installation', '', '', '', 'answers_to from_address line_id sender_name signature'),
  ('file_readings', NULL, false, 'it says who and when, and what kind; the other words are named', 'answer file_name marks question reason', '', '', 'content_type digest outcome record_type waits workflow_id'),
  ('file_starts', NULL, false, 'that a workflow ran, by IDs', '', '', '', 'became workflow_id'),
  ('mail_received', NULL, false, 'it says who and when, and what kind; the other words are named', '', 'check_by digest from_address from_name start_digest subject words', '', 'notes sender_check'),
  ('mail_received_files', NULL, false, 'it says who and when, and what kind; the other words are named', '', 'bytes file_name', '', 'content_type why'),
  ('mail_sign_ins', NULL, false, 'who may do what, and how they sign in', '', '', '', 'code nonce outcome state_digest verifier words'),
  ('mail_starts', NULL, false, 'that a workflow ran, by IDs', '', '', '', 'became workflow_id'),
  ('mail_stops', NULL, false, 'who may not be written to; it has to outlast the record it began with, and goes whole by days of its own', '', 'address lift_note note', '', 'lifted_by_name stopped_by_name why'),
  ('mailbox_days', NULL, false, 'a setting of the company or of the installation', '', '', '', 'day'),
  ('mailbox_events', NULL, false, 'a setting of the company or of the installation', '', '', '', 'reason what'),
  ('mailbox_looks', NULL, false, 'a setting of the company or of the installation', '', '', '', 'day reason'),
  ('mailbox_readers', NULL, false, 'who may do what, and how they sign in', '', '', '', ''),
  ('mailboxes', NULL, false, 'a setting of the company or of the installation', '', '', '', 'address answers_to checked_by host paused sender sender_name signature user_name'),
  ('open_item_settlements', 'a bill', false, 'what stands beside a bill', '', '', 'undone_on', 'application_entity currency_code source_entity target_entity'),
  ('pay_knocks', NULL, false, 'a setting of the company or of the installation', '', '', '', 'payouts_trouble'),
  ('pay_links', 'the bank or a payment', true, 'what stands beside the bank or a payment', '', '', 'page paper reference', 'at_service currency end_why entity_id state ticket_does trouble'),
  ('pay_payments', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', 'about differs reference returns said_currency taken_back', 'at_service booked_entity currency state trouble'),
  ('pay_payout_parts', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', 'of_payment reference', 'at_service kind'),
  ('pay_payouts', 'the bank or a payment', false, 'what stands beside the bank or a payment', '', '', 'digest reference', 'at_service currency differs state trouble'),
  ('ready_set_passed', NULL, false, 'a setting of the company or of the installation', '', '', '', 'set_id'),
  ('ready_set_runs', NULL, false, 'a setting of the company or of the installation', '', '', '', 'set_id'),
  ('ready_set_stops', NULL, false, 'a setting of the company or of the installation', '', '', '', 'said step_key'),
  ('ready_set_versions', NULL, false, 'a setting of the company or of the installation', '', '', '', 'answers digest needs plan state'),
  ('report_paper_sets', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', 'counts digest facts look rests', 'lists record_type report_id series'),
  ('report_papers', 'a booking in the books', false, 'what stands beside a booking in the books', '', '', 'content figures figures_digest title words_digest', 'record_type report_id series'),
  ('tax_return_entries', 'a tax figure', false, 'what stands beside a tax figure', '', '', '', 'jurisdiction_id'),
  ('tax_returns', 'a tax figure', false, 'what stands beside a tax figure', '', '', 'boxes entry_day form rows_digest since through', 'currency_code form_id form_label jurisdiction_id office owed_box')
) x(named, holds, waits, why, goes, whole, held, wordless);

-- A column that can hold no words: an ID, a whole number, a yes or no, a moment. A
-- number with digits behind the point can be a place on the map, so each is named
-- above. A kind of value that is not named here needs an answer, also one
-- PostgreSQL learns later.
CREATE FUNCTION north_star_internal.erasing_wordless(kind regtype) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT kind = ANY ('{uuid,uuid[],timestamptz,bigint,integer,smallint,boolean,xid8,name,interval,time}'::regtype[])
$$;

-- What has no answer: a table, or a column, of our own schemas. And an answer for
-- what is not there any more, for a wrong name must not pass for an answer.
CREATE FUNCTION north_star_internal.erasing_unanswered() RETURNS SETOF text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH places AS (
    SELECT n.nspname::text AS s, c.relname::text AS t, c.oid FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE c.relkind IN ('r','p','f','m') AND NOT c.relispartition AND n.nspname NOT IN ('north_star_module','information_schema')
       AND n.nspname !~ '^pg_'
  ), parts AS (
    SELECT p.s, p.t, a.attname::text AS c, a.atttypid AS kind FROM places p JOIN pg_attribute a ON a.attrelid = p.oid
     WHERE a.attnum > 0 AND NOT a.attisdropped)
  SELECT p.s || '.' || p.t FROM places p WHERE NOT EXISTS (SELECT FROM north_star_internal.erasing_tables x
      WHERE (x.schema_name, x.table_name) = (p.s, p.t))
  UNION ALL SELECT p.s || '.' || p.t || '.' || p.c FROM parts p WHERE NOT north_star_internal.erasing_wordless(p.kind)
      AND NOT EXISTS (SELECT FROM north_star_internal.erasing_columns x WHERE (x.schema_name, x.table_name, x.column_name) = (p.s, p.t, p.c))
  UNION ALL SELECT x.schema_name || '.' || x.table_name || ' is not there' FROM north_star_internal.erasing_tables x
    WHERE NOT EXISTS (SELECT FROM places p WHERE (p.s, p.t) = (x.schema_name, x.table_name))
  UNION ALL SELECT x.schema_name || '.' || x.table_name || '.' || x.column_name || ' is not there' FROM north_star_internal.erasing_columns x
    WHERE NOT EXISTS (SELECT FROM parts p WHERE (p.s, p.t, p.c) = (x.schema_name, x.table_name, x.column_name))
  ORDER BY 1
$$;
SELECT north_star_internal.erasing_answer('north_star_internal.erasing_tables', NULL, false, 'which tables and columns may hold words; values never', '', '', '', 'schema_name table_name holds why');
SELECT north_star_internal.erasing_answer('north_star_internal.erasing_columns', NULL, false, 'which tables and columns may hold words; values never', '', '', '', 'schema_name table_name column_name answer');

-- 2. What the installation says before any rule can be signed: how long a backup
-- keeps a copy, and where the sealed copy stands. Written by the installer's own
-- login (`staff erasing-settings`); no other login writes it.
CREATE TABLE platform.erasing_settings (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  backup_days integer NOT NULL CHECK (backup_days BETWEEN 0 AND 3650),
  copy_place text NOT NULL CHECK (copy_place = btrim(copy_place) AND copy_place <> ''),
  set_at timestamptz NOT NULL DEFAULT clock_timestamp(), set_by name NOT NULL DEFAULT session_user,
  PRIMARY KEY (tenant_id, environment_id),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id)
);

-- 3. What one release that went live says of the rules, written by the worker that
-- notes releases, with where each type is stored. `gone`: what an earlier live
-- design had and this one has not; what was typed there is still kept.
CREATE TABLE platform.erasing_notes (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, fence bigint NOT NULL, release_id uuid NOT NULL,
  note jsonb NOT NULL CHECK (jsonb_typeof(note->'types') = 'object' AND jsonb_typeof(note->'rules') = 'object'),
  gone jsonb NOT NULL CHECK (jsonb_typeof(gone) = 'array'),
  stored jsonb NOT NULL CHECK (jsonb_typeof(stored) = 'object'),
  noted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, fence),
  FOREIGN KEY (tenant_id, environment_id, release_id) REFERENCES platform.tenant_releases (tenant_id, environment_id, release_id)
);

-- 4. A rule somebody drafted, and its yeses. `signed` is all of it that was read;
-- `holds_now` is what holds of it under the release that is live, never more.
CREATE TABLE platform.erasing_rules (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, rule_id uuid NOT NULL DEFAULT gen_random_uuid(),
  design_rule text NOT NULL,
  -- Where it is signed; and for which companies, or for the records all share.
  company_id uuid NOT NULL, companies uuid[] NOT NULL, shared boolean NOT NULL,
  signed jsonb NOT NULL CHECK (jsonb_typeof(signed->'rule') = 'object' AND jsonb_typeof(signed->'gone') = 'array'),
  holds_now jsonb,
  -- A design that says more than was signed: that waits for a new yes.
  waits boolean NOT NULL DEFAULT false,
  at_yes integer NOT NULL CHECK (at_yes >= 0),
  release_id uuid NOT NULL, fence bigint NOT NULL, restore_generation uuid NOT NULL,
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','half','live','stopped','ended')),
  drafted_by uuid NOT NULL, drafted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  first_by uuid, first_proof uuid REFERENCES platform.staff_decision_proofs, first_at timestamptz,
  second_by uuid, second_proof uuid REFERENCES platform.staff_decision_proofs, live_at timestamptz,
  -- An owner who signed alone: who lost the right to approve in the last 30 days.
  departures jsonb,
  -- Every record in its list stands its seven days from here at the earliest.
  counted_from timestamptz,
  stopped_at timestamptz, stopped_by uuid,
  stop_reason text CHECK (stop_reason IN ('person','many','read','design','restored','replaced')),
  stop_said text,
  PRIMARY KEY (tenant_id, environment_id, rule_id),
  FOREIGN KEY (tenant_id, environment_id, drafted_by) REFERENCES platform.staff_accounts,
  CHECK (shared = (companies = '{}')), CHECK (cardinality(companies) <= 64),
  CHECK (second_by IS DISTINCT FROM first_by OR first_by IS NULL),
  CHECK ((state IN ('draft')) <= (first_by IS NULL)), CHECK ((state = 'half') <= (first_proof IS NOT NULL AND second_by IS NULL)),
  CHECK ((state = 'live') <= (first_proof IS NOT NULL AND live_at IS NOT NULL AND holds_now IS NOT NULL)),
  CHECK ((stopped_at IS NULL) = (state IN ('draft','half','live')))
);
CREATE INDEX erasing_rules_live ON platform.erasing_rules (tenant_id, environment_id) WHERE state = 'live';

-- 5. "Do not erase": one record, or a whole type. It never goes away; it ends.
CREATE TABLE platform.erasing_holds (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, hold_id uuid NOT NULL DEFAULT gen_random_uuid(),
  entity_id text NOT NULL, record_id uuid,
  -- The company it was pressed in; null: by an owner, for a type or a shared record.
  company_id uuid,
  reason text NOT NULL CHECK (reason = btrim(reason) AND char_length(reason) BETWEEN 1 AND 500),
  -- Null: taken over from the copy kept outside.
  held_by uuid, held_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  off_at timestamptz, off_by uuid, off_reason text CHECK (off_reason = btrim(off_reason) AND char_length(off_reason) BETWEEN 1 AND 500),
  PRIMARY KEY (tenant_id, environment_id, hold_id),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id),
  CHECK ((off_at IS NULL) = (off_reason IS NULL))
);
CREATE INDEX erasing_holds_on ON platform.erasing_holds (tenant_id, environment_id, record_id) WHERE off_at IS NULL;

-- 6. The list in which everything stands before its day. `kind`: a record; or, by
-- a rule for whole files (piece E3), a file or a message, which is no record.
CREATE TABLE platform.erasing_list (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, rule_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('record','file','message')), item_id uuid NOT NULL,
  entity_id text CHECK ((kind = 'record') = (entity_id IS NOT NULL)),
  company_id uuid,
  due_at timestamptz NOT NULL,
  -- What made it due and its revision, as the last night saw them.
  mark text NOT NULL, revision bigint NOT NULL,
  -- Nights that ran, on different days, since it stands here without a break.
  began_at timestamptz NOT NULL, nights integer NOT NULL DEFAULT 0 CHECK (nights >= 0), last_day date,
  -- Why all of it waits; and what rests on its values, which then stay.
  waits text, rests text,
  -- Of a record all companies share: each company's own reason, by its ID, so that
  -- nobody reads what is so in another one. Under '': no company could be named.
  waits_of jsonb, rests_of jsonb,
  -- The day it would go. Nothing goes: this version has no function that erases.
  ready_on date,
  PRIMARY KEY (tenant_id, environment_id, rule_id, kind, item_id),
  FOREIGN KEY (tenant_id, environment_id, rule_id) REFERENCES platform.erasing_rules
);
CREATE INDEX erasing_list_item ON platform.erasing_list (tenant_id, environment_id, item_id);
CREATE INDEX erasing_list_next ON platform.erasing_list (tenant_id, environment_id, due_at, item_id);

-- 7. The nights, one a day at most. `clock`: it began before the last one or more
-- than two days after, so it did nothing and an owner looks first.
CREATE TABLE platform.erasing_nights (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, night_on date NOT NULL,
  ran_at timestamptz NOT NULL, written_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  outcome text NOT NULL CHECK (outcome IN ('ran','clock','unanswered')),
  came_in integer NOT NULL DEFAULT 0, said text,
  looked_at timestamptz, looked_by uuid,
  PRIMARY KEY (tenant_id, environment_id, night_on),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id)
);

-- 8. What the owner and everybody who may press "Do not erase" are told.
CREATE TABLE platform.erasing_told (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, told_no bigint GENERATED ALWAYS AS IDENTITY,
  told_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  what text NOT NULL CHECK (what IN ('confirm','live','changed','stopped','many','clock','unanswered')),
  rule_id uuid, number integer, said text,
  PRIMARY KEY (tenant_id, environment_id, told_no)
);

-- 9. The lines of the sealed copy that stands outside the database: numbers, IDs
-- and moments, never a word somebody typed. A line is kept there when its number
-- is not above `kept_no`.
CREATE TABLE platform.erasing_outside (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, line_no bigint NOT NULL CHECK (line_no > 0),
  what text NOT NULL CHECK (what IN ('hold','holdOff','rule','stop')),
  line jsonb NOT NULL CHECK (jsonb_typeof(line) = 'object'), said_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, line_no)
);
CREATE TABLE platform.erasing_counters (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, last_no bigint NOT NULL, kept_no bigint NOT NULL DEFAULT 0 CHECK (kept_no <= last_no),
  PRIMARY KEY (tenant_id, environment_id),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id)
);

DO $$ DECLARE one text; BEGIN
  FOREACH one IN ARRAY '{erasing_settings,erasing_notes,erasing_rules,erasing_holds,erasing_list,erasing_nights,erasing_told,erasing_outside,erasing_counters}'::text[] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', one);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', one);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC', one);
    IF one NOT IN ('erasing_list') THEN
      EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON platform.%I FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.schedule_no_delete()', one || '_no_truncate', one); END IF;
    IF one IN ('erasing_notes','erasing_told','erasing_outside') THEN
      EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON platform.%I FOR EACH ROW EXECUTE FUNCTION north_star_internal.schedule_no_delete()', one || '_fixed', one); END IF; END LOOP; END $$;
SELECT north_star_internal.erasing_answer('erasing_settings', NULL, false, 'a setting of the installation', '', '', '', 'copy_place');
SELECT north_star_internal.erasing_answer('erasing_notes', NULL, false, 'what a design says; no value of a record', '', '', '', 'note gone stored');
SELECT north_star_internal.erasing_answer('erasing_rules', NULL, false, 'a rule and who signed it; no value of a record', '', '', '', 'design_rule signed holds_now state departures stop_reason stop_said');
SELECT north_star_internal.erasing_answer('erasing_holds', NULL, false, 'which record is held', 'reason off_reason', '', '', 'entity_id');
SELECT north_star_internal.erasing_answer('erasing_list', NULL, false, 'which record is due and why it waits, in words of our own; a day that made it due is worked out again each night', 'mark', '', '', 'kind entity_id last_day waits rests waits_of rests_of ready_on');
SELECT north_star_internal.erasing_answer('erasing_nights', NULL, false, 'when a night ran and how many came in', '', '', '', 'night_on outcome said');
SELECT north_star_internal.erasing_answer('erasing_told', NULL, false, 'which rule, and how many', '', '', '', 'what said');
SELECT north_star_internal.erasing_answer('erasing_outside', NULL, false, 'numbers, IDs and moments, never a word somebody typed', '', '', '', 'what line');
SELECT north_star_internal.erasing_answer('erasing_counters', NULL, false, 'two numbers', '', '', '', '');

CREATE FUNCTION north_star_internal.erasing_word(t uuid, e uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce('eraseRules' = ANY(north_star_internal.staff_open_change_kinds(t, e)), false)
$$;

-- A rule only moves forward, and only on yeses that were used: a draft by the
-- first, and by a second person where somebody else can approve. What was signed
-- never changes, and what stopped never lives again: it is drafted and signed anew.
CREATE FUNCTION north_star_internal.erasing_rule_only_forward() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE yes uuid; whose uuid; moving constant text[] := '{state,holds_now,waits,first_by,first_proof,first_at,second_by,second_proof,live_at,departures,counted_from,stopped_at,stopped_by,stop_reason,stop_said}'; BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'draft' THEN RAISE EXCEPTION 'erasing.proofRequired'; END IF;
    RETURN NEW; END IF;
  IF TG_OP <> 'UPDATE' OR to_jsonb(NEW) - moving IS DISTINCT FROM to_jsonb(OLD) - moving
    OR (OLD.state, NEW.state) NOT IN (('draft','half'), ('draft','live'), ('draft','ended'), ('half','live'), ('half','ended'), ('half','stopped'),
      ('live','live'), ('live','stopped'), ('live','ended'))
    OR ((NEW.first_by, NEW.first_proof) IS DISTINCT FROM (OLD.first_by, OLD.first_proof) AND OLD.state <> 'draft')
    OR ((NEW.second_by, NEW.second_proof, NEW.live_at, NEW.departures) IS DISTINCT FROM (OLD.second_by, OLD.second_proof, OLD.live_at, OLD.departures) AND OLD.state = 'live')
    THEN RAISE EXCEPTION 'erasing.onlyForward'; END IF;
  IF OLD.state IN ('draft','half') AND NEW.state IN ('half','live') THEN
    SELECT CASE OLD.state WHEN 'draft' THEN NEW.first_proof ELSE NEW.second_proof END, CASE OLD.state WHEN 'draft' THEN NEW.first_by ELSE NEW.second_by END INTO yes, whose;
    IF NOT EXISTS (SELECT FROM platform.staff_decision_proofs p JOIN platform.staff_decision_receipts d USING (tenant_id, environment_id, proof_id)
        WHERE (p.tenant_id, p.environment_id, p.company_id, p.proof_id, p.principal_id, p.decision_kind, p.target_ids)
          = (NEW.tenant_id, NEW.environment_id, NEW.company_id, yes, whose, 'eraseByRule', ARRAY[NEW.rule_id]) AND d.refusal IS NULL)
      THEN RAISE EXCEPTION 'erasing.proofRequired'; END IF;
    -- Alone only where nobody else can approve, asked again here.
    IF (OLD.state, NEW.state) = ('draft','live') AND north_star_internal.erasing_others(NEW.tenant_id, NEW.environment_id, NEW.first_by) > 0 THEN
      RAISE EXCEPTION 'erasing.secondRequired'; END IF; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER erasing_rule_only_forward BEFORE INSERT OR UPDATE OR DELETE ON platform.erasing_rules
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.erasing_rule_only_forward();
CREATE FUNCTION north_star_internal.erasing_hold_only_ends() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP <> 'UPDATE' OR OLD.off_at IS NOT NULL OR to_jsonb(NEW) - '{off_at,off_by,off_reason}'::text[] IS DISTINCT FROM to_jsonb(OLD) - '{off_at,off_by,off_reason}'::text[]
    THEN RAISE EXCEPTION 'erasing.onlyForward'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER erasing_hold_only_ends BEFORE UPDATE OR DELETE ON platform.erasing_holds
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.erasing_hold_only_ends();

-- Everybody else who can approve, as decisions of a sole owner count them (0222,
-- 0236): people whose account is active or being recovered, on the owner's seat or
-- with the right to approve designs. Never an AI employee or a robot.
CREATE FUNCTION north_star_internal.erasing_approvers(t uuid, e uuid, p uuid) RETURNS SETOF uuid
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT r.principal_id FROM north_star_internal.staff_design_approver_rows(t, e, p, NULL) r
    WHERE NOT north_star_internal.is_not_a_person(t, e, r.principal_id)
  UNION
  SELECT s.principal_id FROM platform.staff_accounts s
    JOIN platform.current_policy_memberships m USING (tenant_id, environment_id, principal_id)
    JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
   WHERE (s.tenant_id, s.environment_id, r.role_key) = (t, e, 'staff-owner') AND s.principal_id IS DISTINCT FROM p
     AND m.legal_entity_id IS NULL AND m.revoked_at IS NULL AND r.revoked_at IS NULL
     AND (s.status = 'active' OR (s.status = 'pending' AND (
       EXISTS (SELECT FROM platform.staff_invitations i WHERE (i.tenant_id, i.environment_id, i.principal_id) = (t, e, s.principal_id)
         AND i.kind = 'recover' AND i.retired_at IS NULL)
       OR EXISTS (SELECT FROM platform.staff_credentials c WHERE (c.tenant_id, c.environment_id, c.principal_id) = (t, e, s.principal_id)))))
     AND NOT north_star_internal.is_not_a_person(t, e, s.principal_id)
$$;
CREATE FUNCTION north_star_internal.erasing_others(t uuid, e uuid, p uuid) RETURNS integer
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ SELECT count(*)::integer FROM north_star_internal.erasing_approvers(t, e, p) $$;

CREATE FUNCTION north_star_internal.erasing_tell(t uuid, e uuid, of_what text, rule uuid, how_many integer, words text) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO platform.erasing_told (tenant_id, environment_id, what, rule_id, number, said) VALUES (t, e, of_what, rule, how_many, words)
$$;
-- The next line for the copy outside, in the commit of what it says.
CREATE FUNCTION north_star_internal.erasing_say_outside(t uuid, e uuid, of_what text, of_line jsonb) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
  WITH next AS (INSERT INTO platform.erasing_counters AS c (tenant_id, environment_id, last_no) VALUES (t, e, 1)
    ON CONFLICT (tenant_id, environment_id) DO UPDATE SET last_no = c.last_no + 1 RETURNING last_no)
  INSERT INTO platform.erasing_outside (tenant_id, environment_id, line_no, what, line) SELECT t, e, n.last_no, of_what, of_line FROM next n
$$;

-- A rule that does not hold has no list. It says when a day is due and holds no
-- value of a record; the next yes makes it anew.
CREATE FUNCTION north_star_internal.erasing_unlist(t uuid, e uuid, rule uuid) RETURNS void
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  DELETE FROM platform.erasing_list l WHERE (l.tenant_id, l.environment_id, l.rule_id) = (t, e, rule)
$$;
-- A live or half signed rule stops, for a reason; to start again it is signed anew.
CREATE FUNCTION north_star_internal.erasing_stop(t uuid, e uuid, rule uuid, why text, words text, by uuid, at timestamptz) RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  UPDATE platform.erasing_rules r SET state = 'stopped', stopped_at = at, stopped_by = by, stop_reason = why, stop_said = words
    WHERE (r.tenant_id, r.environment_id, r.rule_id) = (t, e, rule) AND r.state IN ('live','half');
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM north_star_internal.erasing_unlist(t, e, rule);
  PERFORM north_star_internal.erasing_say_outside(t, e, 'stop', jsonb_build_object('rule', rule, 'why', why, 'at', at));
  PERFORM north_star_internal.erasing_tell(t, e, 'stopped', rule, NULL, why);
  RETURN true; END $$;

-- 10. The note of a release.
CREATE FUNCTION north_star_internal.erasing_storage(t uuid, e uuid, of_release uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb
    FROM platform.tenant_release_projection_links projection
    JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
    JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash AND blob.artifact_kind = 'projectionChunk'
   WHERE (projection.tenant_id, projection.environment_id, projection.release_id) = (t, e, of_release)
     AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'
$$;
-- By type: its table, the columns the night asks for, and every column name the
-- storage of that type speaks of, so that one nobody answers for is seen.
CREATE FUNCTION north_star_internal.erasing_stored(storage jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_object_agg(x->>'entityId', jsonb_build_object('table', x->'physicalTableName', 'id', x #> '{recordIdentity,column}',
      'company', x #> '{legalEntity,column}', 'revision', x #> '{optimisticRevision,column}',
      'columns', (SELECT coalesce(jsonb_object_agg(c->>'canonicalFieldId', c->'physicalName'), '{}') FROM jsonb_array_elements(x->'columns') c
        WHERE c->>'canonicalFieldId' IS NOT NULL)
        || (SELECT coalesce(jsonb_object_agg(s->>'fieldId', s->'physicalName'), '{}') FROM jsonb_array_elements(coalesce(x->'derivedStateFields', '[]')) s
          WHERE s->>'fieldId' IS NOT NULL),
      'links', (SELECT coalesce(jsonb_object_agg(r->>'relationId', r #> '{relationColumn,physicalName}'), '{}') FROM jsonb_array_elements(storage->'relations') r
        WHERE r->>'sourceEntityId' = x->>'entityId'),
      'known', (SELECT coalesce(jsonb_agg(DISTINCT w), '[]') FROM (SELECT v #>> '{}' AS w FROM jsonb_path_query(x, 'strict $.** ? (@.type() == "string")') v
          UNION SELECT r #>> '{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r WHERE r->>'sourceEntityId' = x->>'entityId') n
        WHERE w ~ '^[a-z][a-z0-9_]{0,62}$'))), '{}')
    FROM jsonb_array_elements(storage->'entities') x WHERE x->>'storageClass' = 'dedicatedTable'
$$;
CREATE FUNCTION platform.erasing_note_due(t uuid, e uuid) RETURNS TABLE (release_id uuid, fence bigint, design uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.activated_release_id, s.fence, r.app_package_revision_id
    FROM platform.release_activation_swap_receipts s
    JOIN platform.release_activation_verification_receipts v USING (tenant_id, environment_id, activation_attempt_id, pointer_id, activated_release_id, fence)
    JOIN platform.tenant_releases r ON (r.tenant_id, r.environment_id, r.release_id) = (s.tenant_id, s.environment_id, s.activated_release_id)
   WHERE (s.tenant_id, s.environment_id) = (t, e) AND v.status = 'SWAPPED_VERIFIED'
     AND (t, e) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
     AND north_star_internal.erasing_word(t, e)
     AND s.fence > coalesce((SELECT max(n.fence) FROM platform.erasing_notes n WHERE (n.tenant_id, n.environment_id) = (t, e)),
       (SELECT p.fence - 1 FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id) = (t, e)))
   ORDER BY s.fence LIMIT 1
$$;

-- What holds of a signed rule under a design, never more than was signed: fewer
-- fields, more days and fewer stages at once; anything wider waits. `stop`: why it
-- cannot go on.
CREATE FUNCTION north_star_internal.erasing_narrowed(signed jsonb, today jsonb, digests jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH parts AS (SELECT k, signed #> ARRAY['parts', k] AS was, today #> ARRAY['parts', k] AS now FROM jsonb_object_keys(signed->'parts') k),
  same AS (SELECT k, was || CASE WHEN was ? 'noProof' AND NOT now ? 'noProof' THEN '{"noProof":null}' ELSE '{}' END::jsonb AS part FROM parts WHERE now IS NOT NULL),
  stages AS (SELECT CASE WHEN jsonb_typeof(signed->'stages') = 'array' AND jsonb_typeof(today->'stages') = 'array'
        THEN (SELECT coalesce(jsonb_agg(x ORDER BY n), '[]') FROM jsonb_array_elements(signed->'stages') WITH ORDINALITY y(x, n) WHERE today->'stages' @> jsonb_build_array(x))
      WHEN jsonb_typeof(signed->'stages') = 'array' THEN signed->'stages' ELSE today->'stages' END AS s),
  -- Only what the signed rule says too: a rule that did not change comes out letter
  -- for letter as it was signed, and its seven days go on.
  made AS (SELECT signed || jsonb_build_object('parts', (SELECT coalesce(jsonb_object_agg(k, jsonb_strip_nulls(part)), '{}') FROM same),
      'days', greatest((signed->>'days')::integer, (today->>'days')::integer))
      || CASE WHEN signed ? 'atLeast' OR today ? 'atLeast' THEN jsonb_build_object('atLeast', greatest(coalesce((signed->>'atLeast')::integer, 0), coalesce((today->>'atLeast')::integer, 0))) ELSE '{}' END
      || (SELECT CASE WHEN s IS NULL THEN '{}' ELSE jsonb_build_object('stages', s) END FROM stages) AS rule)
  SELECT CASE
    WHEN today IS NULL THEN jsonb_build_object('stop', 'design', 'said', 'the rule is no longer in the design')
    WHEN today->>'readBy' IS NOT NULL THEN jsonb_build_object('stop', 'read', 'said', today->>'readBy')
    WHEN (today->'entityId', today->'after') IS DISTINCT FROM (signed->'entityId', signed->'after') THEN jsonb_build_object('stop', 'design', 'said', 'what the days count from has changed')
    WHEN signed->>'stateField' IS DISTINCT FROM today->>'stateField' THEN jsonb_build_object('stop', 'design', 'said', CASE WHEN today ? 'stateField' THEN 'it has other stages now' ELSE 'it has no stages any more' END)
    WHEN EXISTS (SELECT FROM parts WHERE was ? 'digest' AND was->>'digest' IS DISTINCT FROM digests->>(was->>'fieldId'))
      OR signed->>'dueDigest' IS DISTINCT FROM today->>'dueDigest'
      THEN jsonb_build_object('stop', 'design', 'said', coalesce((SELECT string_agg(was->>'label', ', ' ORDER BY k) FROM parts
        WHERE was ? 'digest' AND was->>'digest' IS DISTINCT FROM digests->>(was->>'fieldId')), 'what the days count from') || ' changed in the design')
    WHEN NOT EXISTS (SELECT FROM same) OR (SELECT s FROM stages) = '[]' THEN jsonb_build_object('stop', 'design', 'said', 'nothing of what was signed is left in the rule')
    ELSE (SELECT jsonb_build_object('rule', rule, 'waits', EXISTS (SELECT FROM jsonb_object_keys(today->'parts') k WHERE NOT signed->'parts' ? k)
        OR EXISTS (SELECT FROM parts WHERE now ? 'noProof' AND NOT was ? 'noProof')
        OR (today->>'days')::integer < (signed->>'days')::integer OR coalesce((today->>'atLeast')::integer, 0) < coalesce((signed->>'atLeast')::integer, 0)
        -- A type without stages names none: that is no wider rule.
        OR coalesce(jsonb_typeof(signed->'stages') = 'array' AND NOT coalesce(signed->'stages' @> (today->'stages'), false), false)) FROM made) END
$$;

-- What a signed rule comes to under the note of the live release; its seven days
-- begin anew when that changes. The caller holds the pointer.
CREATE FUNCTION north_star_internal.erasing_rule_checked(r platform.erasing_rules, n platform.erasing_notes, at timestamptz) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE made jsonb := north_star_internal.erasing_narrowed(r.signed->'rule', n.note #> ARRAY['rules', r.design_rule], n.note->'digests'); BEGIN
  -- A field that came back into the design is no longer one that is gone.
  IF made ? 'rule' AND EXISTS (SELECT FROM jsonb_array_elements(r.signed->'gone') g WHERE NOT n.gone @> jsonb_build_array(jsonb_build_object('entityId', g->'entityId', 'fieldId', g->'fieldId'))) THEN
    made := jsonb_build_object('stop', 'design', 'said', 'a field that was gone is in the design again'); END IF;
  IF made ? 'stop' THEN PERFORM north_star_internal.erasing_stop(r.tenant_id, r.environment_id, r.rule_id, made->>'stop', made->>'said', NULL, at);
  ELSIF r.state = 'live' AND (r.holds_now, r.waits) IS DISTINCT FROM (made->'rule', (made->>'waits')::boolean) THEN
    UPDATE platform.erasing_rules x SET holds_now = made->'rule', waits = (made->>'waits')::boolean,
        counted_from = CASE WHEN x.holds_now IS DISTINCT FROM made->'rule' THEN at ELSE x.counted_from END
      WHERE (x.tenant_id, x.environment_id, x.rule_id) = (r.tenant_id, r.environment_id, r.rule_id);
    IF r.holds_now IS DISTINCT FROM made->'rule' THEN
      UPDATE platform.erasing_list l SET nights = 0, began_at = at, ready_on = NULL WHERE (l.tenant_id, l.environment_id, l.rule_id) = (r.tenant_id, r.environment_id, r.rule_id);
      PERFORM north_star_internal.erasing_tell(r.tenant_id, r.environment_id, 'changed', r.rule_id, NULL, NULL);
      PERFORM north_star_internal.erasing_say_outside(r.tenant_id, r.environment_id, 'rule', jsonb_build_object('rule', r.rule_id, 'change', 'narrower', 'at', at)); END IF; END IF; END $$;

-- `left_behind`: each field or type an earlier live design had, with the design
-- that had it last. Where it is stored is read from that design's own storage.
CREATE FUNCTION platform.erasing_note_write(t uuid, e uuid, of_fence bigint, noted jsonb, left_behind jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE due record; n platform.erasing_notes; r platform.erasing_rules; kept jsonb; old jsonb; old_design uuid; found_gone jsonb := '[]'; BEGIN
  PERFORM 1 FROM platform.current_policy_epochs x WHERE (x.tenant_id, x.environment_id) = (t, e) FOR SHARE;
  PERFORM 1 FROM platform.active_release_pointers x WHERE (x.tenant_id, x.environment_id) = (t, e) FOR SHARE;
  SELECT * INTO due FROM platform.erasing_note_due(t, e);
  IF due.fence IS DISTINCT FROM of_fence OR of_fence IS NULL THEN RAISE EXCEPTION 'erasing.noteNotDue'; END IF;
  kept := north_star_internal.erasing_stored(north_star_internal.erasing_storage(t, e, due.release_id));
  FOR old_design IN SELECT DISTINCT (g->>'design')::uuid FROM jsonb_array_elements(left_behind) g LOOP
    SELECT north_star_internal.erasing_stored(north_star_internal.erasing_storage(t, e, x.release_id)) INTO old FROM platform.tenant_releases x
      WHERE (x.tenant_id, x.environment_id, x.app_package_revision_id) = (t, e, old_design) ORDER BY x.release_id LIMIT 1;
    IF old IS NULL THEN RAISE EXCEPTION 'erasing.designUnread'; END IF;
    SELECT found_gone || coalesce(jsonb_agg((g - 'design') || jsonb_build_object('column', old #> ARRAY[g->>'entityId', 'columns', g->>'fieldId'],
        'typeGone', NOT kept ? (g->>'entityId'), 'at', (old->(g->>'entityId')) - '{columns,links,known}'::text[]) ORDER BY g->>'entityId', g->>'fieldId'), '[]')
      INTO found_gone FROM jsonb_array_elements(left_behind) g
     WHERE (g->>'design')::uuid = old_design AND (g->>'kind' = 'files' OR old #> ARRAY[g->>'entityId', 'columns', g->>'fieldId'] IS NOT NULL); END LOOP;
  -- Every column a design that was live ever named is known: those of the note
  -- before, or, for the first note, of all that were live until now.
  FOR old IN SELECT x.stored FROM (SELECT o.stored FROM platform.erasing_notes o WHERE (o.tenant_id, o.environment_id) = (t, e) ORDER BY o.fence DESC LIMIT 1) x
    UNION ALL SELECT north_star_internal.erasing_stored(north_star_internal.erasing_storage(t, e, l.release_id)) FROM (SELECT DISTINCT s.activated_release_id AS release_id
        FROM platform.release_activation_swap_receipts s JOIN platform.release_activation_verification_receipts v USING (tenant_id, environment_id, activation_attempt_id, pointer_id, activated_release_id, fence)
       WHERE (s.tenant_id, s.environment_id) = (t, e) AND v.status = 'SWAPPED_VERIFIED' AND s.fence < of_fence
         AND NOT EXISTS (SELECT FROM platform.erasing_notes o WHERE (o.tenant_id, o.environment_id) = (t, e))) l LOOP
    SELECT coalesce(jsonb_object_agg(k.key, CASE WHEN NOT kept ? k.key THEN k.value || '{"gone":true}' ELSE jsonb_set(kept->k.key, '{known}',
        (SELECT jsonb_agg(DISTINCT w) FROM (SELECT jsonb_array_elements(kept #> ARRAY[k.key, 'known']) UNION SELECT jsonb_array_elements(k.value->'known')) u(w)))
          -- A link that left the design is still stored: its lines are found by it.
          || jsonb_build_object('links', (k.value->'links') || (kept #> ARRAY[k.key, 'links'])) END), '{}') || (
        SELECT coalesce(jsonb_object_agg(k2.key, k2.value), '{}') FROM jsonb_each(kept) k2 WHERE NOT old ? k2.key)
      INTO kept FROM jsonb_each(old) k; END LOOP;
  INSERT INTO platform.erasing_notes (tenant_id, environment_id, fence, release_id, note, gone, stored)
    VALUES (t, e, of_fence, due.release_id, noted, found_gone, kept) RETURNING * INTO n;
  -- Each note in its turn, so that a rule changed and changed back is seen.
  FOR r IN SELECT * FROM platform.erasing_rules x WHERE (x.tenant_id, x.environment_id) = (t, e) AND x.state IN ('live','half') ORDER BY x.rule_id FOR UPDATE LOOP
    PERFORM north_star_internal.erasing_rule_checked(r, n, clock_timestamp()); END LOOP; END $$;

-- The note of the release that is live now; none: it is not checked yet.
CREATE FUNCTION north_star_internal.erasing_note(t uuid, e uuid) RETURNS platform.erasing_notes
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT x FROM platform.erasing_notes x JOIN platform.active_release_pointers p USING (tenant_id, environment_id, release_id, fence)
    WHERE (x.tenant_id, x.environment_id) = (t, e)
$$;

-- The tables of the record types, column by column: what this tenant filled and no
-- design of it that was live ever had.
CREATE FUNCTION north_star_internal.erasing_unanswered_types(t uuid, e uuid, stored jsonb) RETURNS SETOF text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE one record; found_one boolean; BEGIN
  FOR one IN
    WITH known AS (SELECT v->>'table' AS t, k FROM jsonb_each(stored) x(key, v), jsonb_array_elements_text(v->'known') k),
    named AS (SELECT DISTINCT k.k AS t FROM known k),
    places AS (SELECT c.oid, c.relname::text AS t FROM pg_class c WHERE c.relnamespace = 'north_star_module'::regnamespace AND c.relkind IN ('r','p') AND NOT c.relispartition
      AND EXISTS (SELECT FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped)
      AND EXISTS (SELECT FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'environment_id' AND NOT a.attisdropped))
    SELECT p.t AS place, NULL::text AS part FROM places p WHERE NOT EXISTS (SELECT FROM named n WHERE n.t = p.t)
    UNION ALL
    SELECT p.t, a.attname::text FROM places p JOIN pg_attribute a ON a.attrelid = p.oid
     WHERE EXISTS (SELECT FROM known k WHERE k.t = p.t) AND a.attnum > 0 AND NOT a.attisdropped AND NOT north_star_internal.erasing_wordless(a.atttypid)
       AND NOT EXISTS (SELECT FROM known k WHERE (k.t, k.k) = (p.t, a.attname::text))
     ORDER BY 1, 2 LOOP
    EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I x WHERE (x.tenant_id, x.environment_id) = ($1, $2) %s)', one.place,
      CASE WHEN one.part IS NOT NULL THEN format('AND x.%I IS NOT NULL', one.part) END) INTO found_one USING t, e;
    IF found_one THEN RETURN NEXT one.place || coalesce('.' || one.part, ''); END IF; END LOOP; END $$;

-- The rule as the night asks it: for its own type, and for each type that is in no
-- design any more and was chosen with it. Of such a type only the history is left to
-- say when: the same days, from the day a record was made, in whatever stage.
CREATE FUNCTION north_star_internal.erasing_asked(rule jsonb, gone jsonb) RETURNS SETOF jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT rule UNION ALL SELECT DISTINCT (rule - '{stateField,stages,lines,dueDigest}'::text[]) || jsonb_build_object('entityId', g->'entityId', 'after', '{"kind":"made"}'::jsonb)
    FROM jsonb_array_elements(gone) g WHERE g->>'typeGone' = 'true'
$$;

-- 11. When each record of a rule falls due. Said by its history alone: made, last
-- changed, the last time it reached a stage; or by a date on it. No history: never.
-- A least time counts from the last change, and wins.
CREATE FUNCTION north_star_internal.erasing_due(t uuid, e uuid, rule jsonb, at_place jsonb, of_companies uuid[], until timestamptz)
RETURNS TABLE (item uuid, company uuid, due timestamptz, seen bigint, marked text)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE kind text := rule #>> '{after,kind}'; state_column text := at_place #>> ARRAY['columns', rule->>'stateField'];
  date_column text := at_place #>> ARRAY['columns', rule #>> '{after,fieldId}']; BEGIN
  IF at_place IS NULL OR at_place->>'table' IS NULL OR (rule->>'stateField' IS NOT NULL AND state_column IS NULL) OR (kind = 'date' AND date_column IS NULL)
    OR (kind = 'stage') <> (rule #>> '{after,stateId}' IS NOT NULL) OR kind NOT IN ('made','changed','stage','date') OR (rule->>'days')::integer < 1
    -- Stages are named, or "every" is said, for a type that has them.
    OR (rule->>'stateField' IS NOT NULL) <> (coalesce(jsonb_typeof(rule->'stages'), 'null') <> 'null') THEN RAISE EXCEPTION 'erasing.ruleUnreadable'; END IF;
  -- Shared records are never found by a rule for companies, nor the other way.
  IF (at_place->>'company' IS NULL) <> (of_companies = '{}') THEN RAISE EXCEPTION 'erasing.companies'; END IF;
  RETURN QUERY EXECUTE format($q$
    WITH told AS (SELECT d.record_id, min(d.recorded_at) AS made, max(d.recorded_at) AS changed, max(d.recorded_at) FILTER (WHERE d.changes @> $6) AS reached
      FROM platform.trust_business_change_documents d WHERE (d.tenant_id, d.environment_id, d.record_type) = ($1, $2, $3) GROUP BY d.record_id),
    found AS (SELECT x.%1$I AS item, %2$s AS company, x.%3$I::bigint AS seen, %4$s AS state, greatest(%5$s + make_interval(days => $4), CASE WHEN $5 > 0 THEN told.changed + make_interval(days => $5) END) AS due
      FROM north_star_module.%6$I x JOIN told ON told.record_id = x.%1$I::text WHERE (x.tenant_id, x.environment_id) = ($1, $2) %7$s %8$s)
    SELECT f.item, f.company, f.due, f.seen, concat_ws(' ', to_char(f.due AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS.US'), f.state) FROM found f WHERE f.due <= $7$q$,
    at_place->>'id', CASE WHEN at_place->>'company' IS NULL THEN 'NULL::uuid' ELSE format('x.%I', at_place->>'company') END, at_place->>'revision',
    CASE WHEN state_column IS NULL THEN 'NULL::text' ELSE format('x.%I::text', state_column) END,
    CASE kind WHEN 'made' THEN 'told.made' WHEN 'changed' THEN 'told.changed' WHEN 'stage' THEN 'told.reached'
      -- The whole day named passes first, wherever on earth it ends.
      ELSE format('(x.%I::date + 1)::timestamp AT TIME ZONE ''Etc/GMT+12''', date_column) END,
    at_place->>'table', CASE WHEN of_companies <> '{}' THEN format('AND x.%I = ANY ($8)', at_place->>'company') END,
    CASE WHEN jsonb_typeof(rule->'stages') = 'array' THEN format('AND x.%I::text = ANY ($9)', state_column) END)
    USING t, e, rule->>'entityId', (rule->>'days')::integer, coalesce((rule->>'atLeast')::integer, 0),
      jsonb_build_array(jsonb_build_object('fieldId', rule->'stateField', 'newState', jsonb_build_object('value', rule #> '{after,stateId}'))),
      until, of_companies, CASE WHEN jsonb_typeof(rule->'stages') = 'array' THEN ARRAY(SELECT jsonb_array_elements_text(rule->'stages')) END; END $$;

-- The lines that are asked for what holds a record and what it waits for: those of
-- the design that is live, of a type that is gone those of the last design that had
-- it, and with them all that a rule which holds was signed with. What goes stays
-- what was signed.
CREATE FUNCTION north_star_internal.erasing_lines(t uuid, e uuid, n platform.erasing_notes, entity text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH today AS (SELECT o.note #> ARRAY['types', entity, 'lines'] AS lines FROM platform.erasing_notes o
      WHERE (o.tenant_id, o.environment_id) = (t, e) AND o.fence <= n.fence AND o.note->'types' ? entity ORDER BY o.fence DESC LIMIT 1),
  -- The nearest first, in each.
  named AS (SELECT l, 0 AS after, NULL::uuid AS rule, x.n FROM today, jsonb_array_elements(today.lines) WITH ORDINALITY x(l, n)
    UNION ALL SELECT l, 1, r.rule_id, x.n FROM platform.erasing_rules r, jsonb_array_elements(coalesce(r.signed #> '{rule,lines}', '[]')) WITH ORDINALITY x(l, n)
      WHERE (r.tenant_id, r.environment_id, r.state) = (t, e, 'live') AND r.signed #>> '{rule,entityId}' = entity),
  once AS (SELECT DISTINCT ON (l->>'entityId', l->>'relationId') * FROM named ORDER BY l->>'entityId', l->>'relationId', after, rule, n)
  SELECT jsonb_build_object('lines', coalesce(jsonb_agg(l ORDER BY after, rule, n), '[]')) FROM once
$$;
-- A line of another record, as the last design that had it says.
CREATE FUNCTION north_star_internal.erasing_is_line(t uuid, e uuid, entity text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT EXISTS (SELECT FROM jsonb_each(o.note->'types') x, jsonb_array_elements(x.value->'lines') l WHERE l->>'entityId' = entity)
    FROM platform.erasing_notes o WHERE (o.tenant_id, o.environment_id) = (t, e) AND o.note->'types' ? entity ORDER BY o.fence DESC LIMIT 1), false)
$$;

-- The records with their lines: whatever rests on a line rests on its record.
CREATE FUNCTION north_star_internal.erasing_members(t uuid, e uuid, rule jsonb, stored jsonb, items uuid[]) RETURNS TABLE (member uuid, item uuid)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE l jsonb; above uuid[]; tops uuid[]; got uuid[]; roots uuid[]; found_of text[]; found uuid[]; found_top uuid[]; BEGIN
  RETURN QUERY SELECT i, i FROM unnest(items) i;
  -- The nearest first, so a line of a line finds the lines above it here.
  FOR l IN SELECT jsonb_array_elements(coalesce(rule->'lines', '[]')) LOOP
    IF stored #> ARRAY[l->>'entityId', 'links', l->>'relationId'] IS NULL THEN RAISE EXCEPTION 'erasing.ruleUnreadable'; END IF;
    IF EXISTS (SELECT FROM jsonb_array_elements(rule->'lines') u WHERE u->>'entityId' = l->>'of') THEN
      SELECT array_agg(f.one), array_agg(f.top) INTO above, tops FROM unnest(found_of, found, found_top) f(of_type, one, top) WHERE f.of_type = l->>'of';
    ELSE above := items; tops := items; END IF;
    EXECUTE format('SELECT array_agg(x.%I), array_agg(p.top) FROM north_star_module.%I x JOIN unnest($3, $4) p(one, top) ON x.%I = p.one WHERE (x.tenant_id, x.environment_id) = ($1, $2)',
      stored #>> ARRAY[l->>'entityId', 'id'], stored #>> ARRAY[l->>'entityId', 'table'], stored #>> ARRAY[l->>'entityId', 'links', l->>'relationId']) INTO got, roots USING t, e, above, tops;
    found_of := found_of || array_fill(l->>'entityId', ARRAY[coalesce(cardinality(got), 0)]); found := found || got; found_top := found_top || roots;
    RETURN QUERY SELECT f.one, f.top FROM unnest(got, roots) f(one, top); END LOOP; END $$;

-- What a row of the list of section 1 rests on: every ID in it is asked, in columns
-- of IDs, in words that can be one, and inside what it keeps as a document. So a
-- table is asked whole, and a new column of it from the day it is there. `company`:
-- the one whose row it is; null where the row names none.
CREATE FUNCTION north_star_internal.erasing_rests(t uuid, e uuid, members uuid[], items uuid[]) RETURNS TABLE (item uuid, why text, company uuid)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE one record; any_row boolean; BEGIN
  FOR one IN SELECT x.schema_name AS s, x.table_name AS n, x.holds, bool_or(a.attname = 'environment_id') AS by_environment,
      -- A row between two companies is the business of both.
      coalesce('unnest(ARRAY[' || string_agg(format('x.%I', a.attname), ',' ORDER BY a.attname) FILTER (WHERE a.atttypid = 'uuid'::regtype AND a.attname ~ '^(legal_entity|company|(from|to|buying|selling)_company)_id$') || '])', 'NULL::uuid') AS companies,
      string_agg(CASE WHEN a.attname IN ('tenant_id','environment_id') THEN NULL
        WHEN a.atttypid = 'uuid'::regtype THEN format('SELECT x.%1$I AS id, %%2$s AS company FROM %2$I.%3$I x WHERE %%1$s', a.attname, x.schema_name, x.table_name)
        WHEN a.atttypid = 'uuid[]'::regtype THEN format('SELECT i.id, %%2$s FROM %2$I.%3$I x, unnest(x.%1$I) i(id) WHERE %%1$s', a.attname, x.schema_name, x.table_name)
        WHEN a.atttypid = 'jsonb'::regtype THEN format('SELECT CASE WHEN pg_input_is_valid(v #>> ''{}'', ''uuid'') THEN (v #>> ''{}'')::uuid END, %%2$s FROM %2$I.%3$I x, jsonb_path_query(x.%1$I, ''strict $.** ? (@.type() == "string")'') v WHERE %%1$s', a.attname, x.schema_name, x.table_name)
        WHEN a.atttypid = 'text'::regtype THEN format('SELECT CASE WHEN length(x.%1$I) = 36 AND pg_input_is_valid(x.%1$I, ''uuid'') THEN x.%1$I::uuid END, %%2$s FROM %2$I.%3$I x WHERE length(x.%1$I) = 36 AND %%1$s', a.attname, x.schema_name, x.table_name) END, ' UNION ALL ') AS asks
      FROM north_star_internal.erasing_tables x JOIN pg_attribute a ON a.attrelid = format('%I.%I', x.schema_name, x.table_name)::regclass AND a.attnum > 0 AND NOT a.attisdropped
     WHERE x.holds IS NOT NULL GROUP BY x.schema_name, x.table_name, x.holds ORDER BY x.schema_name, x.table_name LOOP
    CONTINUE WHEN one.asks IS NULL;
    EXECUTE format('SELECT EXISTS (SELECT FROM %I.%I x WHERE x.tenant_id = $1 %s)', one.s, one.n, CASE WHEN one.by_environment THEN 'AND x.environment_id = $2' END) INTO any_row USING t, e;
    CONTINUE WHEN NOT any_row;
    RETURN QUERY EXECUTE 'SELECT DISTINCT m.item, $5, held.company FROM unnest($3, $4) m(member, item) JOIN (' ||
      format(one.asks, 'x.tenant_id = $1' || CASE WHEN one.by_environment THEN ' AND x.environment_id = $2' ELSE '' END, one.companies) || ') held(id, company) ON held.id = m.member' USING t, e, members, items, one.holds; END LOOP;
  -- What a bill or a booking was made from rests on it as well, and so does what a
  -- paper made here told somebody.
  RETURN QUERY SELECT DISTINCT m.item, 'a bill', r.legal_entity_id FROM unnest(members, items) m(member, item) JOIN platform.docgen_raised_records r ON m.member IN (r.source_record_id, r.source_line_id)
    WHERE (r.tenant_id, r.environment_id) = (t, e) AND (EXISTS (SELECT FROM platform.ledger_entries l WHERE (l.tenant_id, l.environment_id, l.record_id) = (t, e, r.target_record_id))
      OR EXISTS (SELECT FROM platform.open_item_issued_numbers n WHERE (n.tenant_id, n.environment_id, n.record_id) = (t, e, r.target_record_id)));
  RETURN QUERY SELECT DISTINCT m.item, 'a paper made here that went out', g.company_id FROM unnest(members, items) m(member, item) JOIN platform.document_versions v ON v.record_id = m.member
      JOIN LATERAL (SELECT x.company_id FROM platform.document_emails x WHERE (x.tenant_id, x.environment_id, x.version_id) = (t, e, v.version_id)
        UNION SELECT x.company_id FROM platform.contact_grants x WHERE (x.tenant_id, x.environment_id, x.version_id) = (t, e, v.version_id)) g ON true
    WHERE (v.tenant_id, v.environment_id) = (t, e) AND v.generated_source IS NOT NULL; END $$;
-- The same, one row for each record: why its values stay, and each company's own reason.
CREATE FUNCTION north_star_internal.erasing_rests_said(t uuid, e uuid, members uuid[], items uuid[]) RETURNS TABLE (item uuid, why text, why_of jsonb)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT y.item, min(y.why), jsonb_object_agg(y.whose, y.why) FROM (SELECT x.item, coalesce(x.company::text, '') AS whose, min(x.why) AS why
    FROM north_star_internal.erasing_rests(t, e, members, items) x GROUP BY 1, 2) y GROUP BY y.item
$$;

-- What makes all of a record wait, and in which company. Each table that says
-- `waits` is asked here.
CREATE FUNCTION north_star_internal.erasing_waits(t uuid, e uuid, members uuid[], items uuid[]) RETURNS TABLE (item uuid, why text, why_of jsonb)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH waiting(record, why, company) AS (
    SELECT unnest(ARRAY[a.record_id, a.target_id]), 'an approval waits', a.legal_entity_id FROM platform.record_move_approvals a WHERE (a.tenant_id, a.environment_id) = (t, e) AND a.status IN ('PENDING','APPROVED')
        -- One that was taken back keeps its status and waits for nobody.
        AND a.withdrawn_at IS NULL
    UNION ALL SELECT i.trigger_record_id, 'a workflow runs', i.legal_entity_id FROM platform.workflow_instances i JOIN platform.workflow_runs r USING (tenant_id, environment_id, instance_id)
      WHERE (i.tenant_id, i.environment_id) = (t, e) AND r.status NOT IN ('COMPLETED','CANCELLED')
    UNION ALL SELECT w.record_id, 'a workflow waits for it', i.legal_entity_id FROM platform.workflow_record_waits w JOIN platform.workflow_runs r USING (tenant_id, environment_id, run_id)
        LEFT JOIN platform.workflow_instances i ON (i.tenant_id, i.environment_id, i.instance_id) = (r.tenant_id, r.environment_id, r.instance_id)
      WHERE (w.tenant_id, w.environment_id) = (t, e) AND r.status NOT IN ('COMPLETED','CANCELLED')
    UNION ALL SELECT p.record_id, 'a question waits for an answer', p.company_id FROM platform.workflow_proposals p WHERE (p.tenant_id, p.environment_id, p.status) = (t, e, 'open')
    UNION ALL SELECT d.record_id, 'a workflow waits for a day of it', d.company_id FROM platform.workflow_date_registrations d WHERE (d.tenant_id, d.environment_id, d.status) = (t, e, 'armed')
    UNION ALL SELECT d.record_id, 'work of the day waits', d.company_id FROM platform.daily_items d WHERE (d.tenant_id, d.environment_id) = (t, e) AND d.state IN ('waiting','claimed')
    UNION ALL SELECT g.record_id, 'a customer’s link is open', g.company_id FROM platform.contact_grants g
      WHERE (g.tenant_id, g.environment_id) = (t, e) AND g.revoked_at IS NULL AND greatest(g.expires_at, g.answers_until) > clock_timestamp()
    UNION ALL SELECT m.record_id, 'an email waits', m.company_id FROM platform.document_email_queue q JOIN platform.document_emails m USING (tenant_id, environment_id, message_id) WHERE (q.tenant_id, q.environment_id) = (t, e)
    UNION ALL SELECT o.record_id, 'a booking or hire runs', o.company_id FROM platform.booking_commitments b JOIN platform.booking_owner_cursors o USING (tenant_id, environment_id, owner_key)
      WHERE (b.tenant_id, b.environment_id) = (t, e) AND b.state IN ('hold','confirmed','inUse')
    -- What is booked waits in the company that booked it.
    UNION ALL SELECT o.record_id, 'a booking or hire runs', coalesce(c.company_id, o.company_id) FROM platform.booking_commitments b JOIN platform.booking_resources o ON (o.tenant_id, o.environment_id) = (t, e)
        AND o.resource_key IN (b.resource_key, b.requested_resource_key, b.assigned_unit_key)
        LEFT JOIN platform.booking_owner_cursors c ON (c.tenant_id, c.environment_id, c.owner_key) = (b.tenant_id, b.environment_id, b.owner_key)
      WHERE (b.tenant_id, b.environment_id) = (t, e) AND b.state IN ('hold','confirmed','inUse')
    UNION ALL SELECT unnest(ARRAY[h.holder_id, h.held_id]), 'another record has it', h.company_id FROM platform.record_holds h WHERE (h.tenant_id, h.environment_id) = (t, e) AND h.let_go_at IS NULL
    UNION ALL SELECT CASE WHEN pg_input_is_valid(j.record_id, 'uuid') THEN j.record_id::uuid END, 'a task is under way', NULL FROM platform.task_journals j WHERE (j.tenant_id, j.environment_id) = (t, e)
    -- A customer can still pay by it.
    UNION ALL SELECT unnest(ARRAY[l.record_id, l.party_id]), 'a customer’s link is open', l.company_id FROM platform.pay_links l WHERE (l.tenant_id, l.environment_id) = (t, e) AND l.state IN ('waiting','open')
    -- A job over many records has begun and not come to this one; a paused one can go on.
    UNION ALL SELECT o.record_id, 'a task is under way', j.company_id FROM platform.bulk_job_records o JOIN platform.bulk_jobs j USING (tenant_id, environment_id, job_id)
      WHERE (o.tenant_id, o.environment_id) = (t, e) AND j.state IN ('running','paused') AND o.state IN ('open','alone','begun')
    UNION ALL SELECT h.record_id, 'a clock runs', h.company_id FROM platform.time_entry_heads h WHERE (h.tenant_id, h.environment_id, h.state) = (t, e, 'open'))
  SELECT y.item, min(y.why), jsonb_object_agg(y.whose, y.why) FROM (SELECT m.item, coalesce(w.company::text, '') AS whose, min(w.why) AS why
    FROM unnest(members, items) m(member, item) JOIN waiting w ON w.record = m.member GROUP BY 1, 2) y GROUP BY y.item
$$;
-- What one person is told of it. Of a record that one company owns: all, for they
-- may read it. Of a record all companies share: what is so in a company of theirs,
-- and of another one only that it is so.
CREATE FUNCTION north_star_internal.erasing_reason(owner boolean, company uuid, why text, why_of jsonb) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN why IS NULL OR owner OR company IS NOT NULL THEN why
    ELSE coalesce((SELECT min(x.value) FROM jsonb_each_text(why_of) x WHERE x.key <> '' AND north_star_internal.schedule_member(x.key::uuid)),
      CASE WHEN EXISTS (SELECT FROM jsonb_object_keys(why_of) k WHERE k <> '') THEN 'held by another company' ELSE 'an owner can say why' END) END
$$;

-- "Do not erase", on the record or on its type.
CREATE FUNCTION north_star_internal.erasing_on_hold(t uuid, e uuid, entity text, record uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.erasing_holds h WHERE (h.tenant_id, h.environment_id) = (t, e) AND h.off_at IS NULL
    AND (h.record_id = record OR (h.record_id IS NULL AND h.entity_id = entity)))
$$;

-- Why one file stays, or null. Asked over every link to its version, and of every
-- record such a link stands on. `ticked`: by the signed rule no proof for the books.
CREATE FUNCTION north_star_internal.erasing_file_held(t uuid, e uuid, version uuid, ticked boolean) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE v platform.document_versions; said text; n platform.erasing_notes := north_star_internal.erasing_note(t, e); members uuid[]; items uuid[]; BEGIN
  FOR v IN SELECT * FROM platform.document_versions x WHERE (x.tenant_id, x.environment_id, x.version_id) = (t, e, version) ORDER BY x.link_id LOOP
    SELECT array_agg(m.member), array_agg(m.item) INTO members, items FROM north_star_internal.erasing_members(t, e, north_star_internal.erasing_lines(t, e, n, v.entity_id), n.stored, ARRAY[v.record_id]) m;
    said := CASE WHEN north_star_internal.erasing_on_hold(t, e, v.entity_id, v.record_id) THEN 'Do not erase'
      WHEN EXISTS (SELECT FROM platform.signature_obligations o WHERE (o.tenant_id, o.environment_id, o.version_id) = (t, e, version))
        OR EXISTS (SELECT FROM platform.signature_outcomes o WHERE (o.tenant_id, o.environment_id, o.version_id) = (t, e, version)) THEN 'a signature was asked for or given on it'
      WHEN EXISTS (SELECT FROM platform.contact_decisions d WHERE (d.tenant_id, d.environment_id, d.version_id) = (t, e, version)) THEN 'a customer answered on it'
      ELSE (SELECT w.why FROM north_star_internal.erasing_waits(t, e, members, items) w LIMIT 1) END;
    said := coalesce(said, CASE WHEN v.generated_source IS NOT NULL OR ticked IS NOT TRUE THEN coalesce(platform.document_link_held(v),
      (SELECT min(r.why) FROM north_star_internal.erasing_rests(t, e, members, items) r)) END);
    IF said IS NOT NULL THEN RETURN said; END IF; END LOOP;
  RETURN CASE WHEN v.version_id IS NULL THEN 'nobody can say what it is' END; END $$;

-- The one question, for a person who may read the record: why this value, or a file
-- of this record, stays, or null. A table or column nobody answered for holds
-- everything.
CREATE FUNCTION platform.erasing_held(entity text, record uuid, of_file uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); p uuid := north_star_internal.address_principal(); n platform.erasing_notes;
  at_place record; owner boolean; members uuid[]; items uuid[]; said text; BEGIN
  IF NOT north_star_internal.erasing_word(t, e) THEN RAISE EXCEPTION 'erasing.notOpenedHere'; END IF;
  n := north_star_internal.erasing_note(t, e);
  SELECT * INTO at_place FROM north_star_internal.erasing_place(t, e, n, entity, record);
  IF n.fence IS NULL OR NOT at_place.there OR NOT north_star_internal.erasing_reads(t, e, p, n, entity, at_place.company) THEN RAISE EXCEPTION 'erasing.unavailable'; END IF;
  owner := north_star_internal.standing_is_owner(t, e, p);
  IF of_file IS NOT NULL AND NOT EXISTS (SELECT FROM platform.document_versions v WHERE (v.tenant_id, v.environment_id, v.version_id, v.entity_id, v.record_id) = (t, e, of_file, entity, record)) THEN RAISE EXCEPTION 'erasing.unavailable'; END IF;
  IF EXISTS (SELECT FROM north_star_internal.erasing_unanswered()) OR EXISTS (SELECT FROM north_star_internal.erasing_unanswered_types(t, e, n.stored)) THEN RETURN 'a table nobody has looked at yet'; END IF;
  IF of_file IS NOT NULL THEN
    said := north_star_internal.erasing_file_held(t, e, of_file, EXISTS (SELECT FROM platform.erasing_rules x, platform.document_versions v
      WHERE (x.tenant_id, x.environment_id, x.state) = (t, e, 'live') AND (v.tenant_id, v.environment_id, v.version_id) = (t, e, of_file)
        AND x.holds_now->>'entityId' = v.entity_id AND x.holds_now #>> ARRAY['parts', 'files ' || v.field_id, 'noProof'] = 'true'
        AND (x.shared AND v.owner_scope = 'shared' OR v.owner_scope = ANY (x.companies::text[]))));
    -- In which company that is so, a file does not say.
    RETURN north_star_internal.erasing_reason(owner, at_place.company, said, '{}'); END IF;
  IF north_star_internal.erasing_on_hold(t, e, entity, record) THEN
    RETURN CASE WHEN owner OR at_place.company IS NOT NULL OR EXISTS (SELECT FROM platform.erasing_holds h WHERE (h.tenant_id, h.environment_id) = (t, e) AND h.off_at IS NULL
      AND (h.record_id = record OR h.record_id IS NULL AND h.entity_id = entity) AND (h.company_id IS NULL OR north_star_internal.schedule_member(h.company_id))) THEN 'Do not erase' ELSE 'held by another company' END; END IF;
  SELECT array_agg(m.member), array_agg(m.item) INTO members, items FROM north_star_internal.erasing_members(t, e, north_star_internal.erasing_lines(t, e, n, entity), n.stored, ARRAY[record]) m;
  SELECT north_star_internal.erasing_reason(owner, at_place.company, w.why, w.why_of) INTO said FROM north_star_internal.erasing_waits(t, e, members, items) w;
  RETURN coalesce(said, (SELECT north_star_internal.erasing_reason(owner, at_place.company, x.why, x.why_of) FROM north_star_internal.erasing_rests_said(t, e, members, items) x)); END $$;

-- 12. Who may do what. An owner; and whoever holds the right "Do not erase", which
-- no role has until a company ticks it, for records of a type they may read.
CREATE FUNCTION north_star_internal.erasing_reads(t uuid, e uuid, p uuid, n platform.erasing_notes, entity text, c uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  -- No role can read a type that is in no design any more: an owner speaks for it.
  SELECT CASE WHEN n.stored #> ARRAY[entity, 'gone'] IS NOT NULL THEN north_star_internal.standing_is_owner(t, e, p)
    ELSE n.note #> ARRAY['types', entity, 'read'] IS NOT NULL AND EXISTS (SELECT FROM platform.staff_accounts s WHERE (s.tenant_id, s.environment_id, s.principal_id, s.status) = (t, e, p, 'active'))
    AND EXISTS (SELECT FROM north_star_internal.standing_live_grants(t, e, p, c, n.note #>> ARRAY['types', entity, 'read', '0'], n.note #>> ARRAY['types', entity, 'read', '1'])) END
$$;
CREATE FUNCTION north_star_internal.erasing_place(t uuid, e uuid, n platform.erasing_notes, entity text, record uuid, OUT there boolean, OUT company uuid) RETURNS record
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE at_place jsonb := n.stored->entity; BEGIN
  there := false;
  IF at_place->>'table' IS NULL OR record IS NULL THEN RETURN; END IF;
  EXECUTE format('SELECT true, %s FROM north_star_module.%I x WHERE (x.tenant_id, x.environment_id, x.%I) = ($1, $2, $3)',
    CASE WHEN at_place->>'company' IS NULL THEN 'NULL::uuid' ELSE format('x.%I', at_place->>'company') END, at_place->>'table', at_place->>'id') INTO there, company USING t, e, record;
  there := coalesce(there, false); END $$;
CREATE FUNCTION north_star_internal.erasing_may_read(t uuid, e uuid, p uuid, n platform.erasing_notes, entity text, record uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT x.there AND north_star_internal.erasing_reads(t, e, p, n, entity, x.company) FROM north_star_internal.erasing_place(t, e, n, entity, record) x
$$;
CREATE FUNCTION north_star_internal.erasing_may_hold(t uuid, e uuid, p uuid, c uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.standing_is_owner(t, e, p) OR (NOT north_star_internal.is_not_a_person(t, e, p)
    AND EXISTS (SELECT FROM platform.staff_accounts s WHERE (s.tenant_id, s.environment_id, s.principal_id, s.status) = (t, e, p, 'active'))
    AND EXISTS (SELECT FROM north_star_internal.standing_live_grants(t, e, p, c, 'northstar.erasing:permission.hold', 'northstar.erasing:resource.records')))
$$;

-- "Do not erase", with the commit it is pressed in. The record stands its seven
-- days anew when it is taken off.
CREATE FUNCTION north_star_internal.erasing_anew(t uuid, e uuid, entity text, record uuid, at timestamptz, why text) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
  UPDATE platform.erasing_list l SET nights = 0, began_at = at, ready_on = NULL, waits = why, waits_of = NULL
    WHERE (l.tenant_id, l.environment_id, l.kind, l.entity_id) = (t, e, 'record', entity) AND (record IS NULL OR l.item_id = record)
$$;
CREATE FUNCTION platform.erasing_hold(entity text, record uuid, why text) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); p uuid := north_star_internal.address_principal();
  n platform.erasing_notes; at_place record; h platform.erasing_holds; pressed_in uuid; BEGIN
  PERFORM 1 FROM platform.current_policy_epochs x WHERE (x.tenant_id, x.environment_id) = (t, e) FOR SHARE;
  IF NOT north_star_internal.erasing_word(t, e) THEN RAISE EXCEPTION 'erasing.notOpenedHere'; END IF;
  n := north_star_internal.erasing_note(t, e);
  IF n.fence IS NULL THEN RAISE EXCEPTION 'erasing.notChecked'; END IF;
  IF nullif(btrim(why), '') IS NULL OR char_length(btrim(why)) > 500 THEN RAISE EXCEPTION 'erasing.sayWhy'; END IF;
  -- A line goes with its record and stands in no list of its own.
  IF north_star_internal.erasing_is_line(t, e, entity) THEN RAISE EXCEPTION 'erasing.holdTheRecord'; END IF;
  IF record IS NULL THEN
    IF NOT north_star_internal.standing_is_owner(t, e, p) THEN RAISE EXCEPTION 'erasing.ownerOnly'; END IF;
    IF NOT n.stored ? entity THEN RAISE EXCEPTION 'erasing.unavailable'; END IF;
  ELSE
    SELECT * INTO at_place FROM north_star_internal.erasing_place(t, e, n, entity, record);
    IF NOT at_place.there OR NOT north_star_internal.erasing_reads(t, e, p, n, entity, at_place.company) THEN RAISE EXCEPTION 'erasing.unavailable'; END IF;
    IF NOT north_star_internal.erasing_may_hold(t, e, p, at_place.company) THEN RAISE EXCEPTION 'erasing.mayNotHold'; END IF;
    -- A shared record: where the person may hold, so that they and nobody of another company reads the reason.
    pressed_in := coalesce(at_place.company, (SELECT g.legal_entity_id FROM north_star_internal.standing_live_grants(t, e, p, NULL,
      'northstar.erasing:permission.hold', 'northstar.erasing:resource.records') g ORDER BY g.legal_entity_id NULLS FIRST LIMIT 1)); END IF;
  INSERT INTO platform.erasing_holds (tenant_id, environment_id, entity_id, record_id, company_id, reason, held_by) VALUES (t, e, entity, record, pressed_in, btrim(why), p) RETURNING * INTO h;
  PERFORM north_star_internal.erasing_say_outside(t, e, 'hold', jsonb_build_object('hold', h.hold_id, 'entity', entity, 'record', record, 'company', h.company_id, 'at', h.held_at));
  PERFORM north_star_internal.erasing_anew(t, e, entity, record, h.held_at, 'Do not erase');
  RETURN h.hold_id; END $$;
CREATE FUNCTION platform.erasing_hold_off(hold uuid, why text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); p uuid := north_star_internal.address_principal();
  h platform.erasing_holds; n platform.erasing_notes; at timestamptz; BEGIN
  PERFORM 1 FROM platform.current_policy_epochs x WHERE (x.tenant_id, x.environment_id) = (t, e) FOR SHARE;
  IF nullif(btrim(why), '') IS NULL OR char_length(btrim(why)) > 500 THEN RAISE EXCEPTION 'erasing.sayWhy'; END IF;
  SELECT * INTO h FROM platform.erasing_holds x WHERE (x.tenant_id, x.environment_id, x.hold_id) = (t, e, hold) AND x.off_at IS NULL FOR UPDATE;
  n := north_star_internal.erasing_note(t, e);
  IF h.hold_id IS NULL OR n.fence IS NULL THEN RAISE EXCEPTION 'erasing.unavailable'; END IF;
  -- A type, or a record held by an owner for all companies, is the owner's.
  IF NOT north_star_internal.standing_is_owner(t, e, p) AND (h.record_id IS NULL OR h.company_id IS NULL OR NOT north_star_internal.erasing_may_hold(t, e, p, h.company_id)
    OR NOT north_star_internal.erasing_may_read(t, e, p, n, h.entity_id, h.record_id)) THEN RAISE EXCEPTION 'erasing.mayNotHold'; END IF;
  UPDATE platform.erasing_holds x SET off_at = clock_timestamp(), off_by = p, off_reason = btrim(why) WHERE (x.tenant_id, x.environment_id, x.hold_id) = (t, e, hold) RETURNING off_at INTO at;
  PERFORM north_star_internal.erasing_say_outside(t, e, 'holdOff', jsonb_build_object('hold', hold, 'at', at));
  PERFORM north_star_internal.erasing_anew(t, e, h.entity_id, h.record_id, at, CASE WHEN h.record_id IS NOT NULL AND north_star_internal.erasing_on_hold(t, e, h.entity_id, h.record_id) THEN 'Do not erase' END); END $$;

-- 13. One night, at a moment that only the database gives: this one is for nobody.
CREATE FUNCTION north_star_internal.erasing_night_at(t uuid, e uuid, at timestamptz) RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE n platform.erasing_notes; r platform.erasing_rules; last platform.erasing_nights; since timestamptz; today date := (at AT TIME ZONE 'UTC')::date;
  missing text; generation uuid; v jsonb; members uuid[]; items uuid[]; came integer := 0; fresh integer; ready integer; usual numeric; came_was integer; BEGIN
  -- Tried and never waited for: two workers run one night.
  IF NOT pg_try_advisory_xact_lock(hashtextextended('northstar.erasing:' || t || ':' || e, 0)) THEN RETURN 'busy'; END IF;
  IF NOT north_star_internal.erasing_word(t, e) THEN RETURN 'closed'; END IF;
  SELECT x.restore_generation INTO generation FROM platform.contact_realms x WHERE (x.tenant_id, x.environment_id) = (t, e);
  FOR r IN SELECT * FROM platform.erasing_rules x WHERE (x.tenant_id, x.environment_id) = (t, e) AND x.state IN ('live','half') AND x.restore_generation IS DISTINCT FROM generation ORDER BY x.rule_id LOOP
    PERFORM north_star_internal.erasing_stop(t, e, r.rule_id, 'restored', 'a backup was put back', NULL, at); END LOOP;
  SELECT min(x.live_at) INTO since FROM platform.erasing_rules x WHERE (x.tenant_id, x.environment_id, x.state) = (t, e, 'live');
  IF since IS NULL THEN RETURN 'nothing'; END IF;
  SELECT * INTO last FROM platform.erasing_nights x WHERE (x.tenant_id, x.environment_id) = (t, e) ORDER BY x.written_at DESC, x.night_on DESC LIMIT 1;
  IF last.outcome = 'clock' AND last.looked_at IS NULL THEN RETURN 'waits'; END IF;
  IF EXISTS (SELECT FROM platform.erasing_nights x WHERE (x.tenant_id, x.environment_id, x.night_on) = (t, e, today) AND x.outcome <> 'unanswered') THEN RETURN 'already'; END IF;
  -- The second brake: the clock went back, or it is more than two days since.
  since := greatest(since, coalesce(last.looked_at, last.ran_at));
  IF at < since OR at > since + interval '2 days' THEN
    INSERT INTO platform.erasing_nights (tenant_id, environment_id, night_on, ran_at, outcome) VALUES (t, e, today, at, 'clock')
      ON CONFLICT (tenant_id, environment_id, night_on) DO UPDATE SET ran_at = excluded.ran_at, written_at = clock_timestamp(), outcome = 'clock', looked_at = NULL, looked_by = NULL;
    PERFORM north_star_internal.erasing_tell(t, e, 'clock', NULL, NULL, NULL);
    RETURN 'clock'; END IF;
  n := north_star_internal.erasing_note(t, e);
  IF n.fence IS NULL THEN RETURN 'checking'; END IF;
  -- Before the first record: the list against the database, and the types of the
  -- company column by column.
  SELECT string_agg(x, ', ') INTO missing FROM (SELECT x FROM north_star_internal.erasing_unanswered() x UNION ALL SELECT x FROM north_star_internal.erasing_unanswered_types(t, e, n.stored) x LIMIT 5) y;
  IF missing IS NOT NULL THEN
    IF NOT EXISTS (SELECT FROM platform.erasing_nights x WHERE (x.tenant_id, x.environment_id, x.night_on) = (t, e, today)) THEN PERFORM north_star_internal.erasing_tell(t, e, 'unanswered', NULL, NULL, missing); END IF;
    INSERT INTO platform.erasing_nights (tenant_id, environment_id, night_on, ran_at, outcome, said) VALUES (t, e, today, at, 'unanswered', missing)
      ON CONFLICT (tenant_id, environment_id, night_on) DO UPDATE SET ran_at = excluded.ran_at, written_at = clock_timestamp(), said = excluded.said;
    RETURN 'unanswered'; END IF;
  FOR r IN SELECT * FROM platform.erasing_rules x WHERE (x.tenant_id, x.environment_id, x.state) = (t, e, 'live') ORDER BY x.rule_id FOR UPDATE LOOP came_was := came; BEGIN
    -- What is due within fourteen days, as it stands now, beside what stood here.
    FOR v IN SELECT north_star_internal.erasing_asked(r.holds_now, r.signed->'gone') LOOP
    WITH found AS MATERIALIZED (SELECT * FROM north_star_internal.erasing_due(t, e, v, n.stored->(v->>'entityId'), r.companies, at + interval '14 days')),
    left_it AS (DELETE FROM platform.erasing_list l WHERE (l.tenant_id, l.environment_id, l.rule_id, l.kind, l.entity_id) = (t, e, r.rule_id, 'record', v->>'entityId') AND NOT EXISTS (SELECT FROM found f WHERE f.item = l.item_id) RETURNING 1),
    seen AS (SELECT f.*, l.item_id IS NULL AS is_new, l.began_at AS began_was,
        -- Anew when what makes it due is not what it was, when the history says that it
        -- was touched since, also there and back, or when the history does not know why
        -- the record changed.
        l.item_id IS NULL OR l.began_at < r.counted_from OR l.marked_was IS DISTINCT FROM f.marked OR (l.seen_was <> f.seen AND (
          SELECT count(*) <> f.seen - l.seen_was OR coalesce(bool_or(d.changes @> jsonb_build_array(jsonb_build_object('fieldId', v->'stateField')) AND v ? 'stateField'
              OR d.changes @> jsonb_build_array(jsonb_build_object('fieldId', v #> '{after,fieldId}')) AND v->'after' ? 'fieldId'), false)
            FROM platform.trust_business_change_documents d WHERE (d.tenant_id, d.environment_id, d.record_type, d.record_id) = (t, e, v->>'entityId', f.item::text)
              AND d.revision > l.seen_was AND d.revision <= f.seen)) AS anew
      FROM found f LEFT JOIN LATERAL (SELECT x.item_id, x.began_at, x.mark AS marked_was, x.revision AS seen_was FROM platform.erasing_list x
        WHERE (x.tenant_id, x.environment_id, x.rule_id, x.kind, x.item_id) = (t, e, r.rule_id, 'record', f.item)) l ON true),
    put AS (INSERT INTO platform.erasing_list AS l (tenant_id, environment_id, rule_id, kind, item_id, entity_id, company_id, due_at, mark, revision, began_at)
      SELECT t, e, r.rule_id, 'record', s.item, v->>'entityId', s.company, s.due, s.marked, s.seen, CASE WHEN s.anew THEN at ELSE s.began_was END FROM seen s
      ON CONFLICT (tenant_id, environment_id, rule_id, kind, item_id) DO UPDATE SET due_at = excluded.due_at, mark = excluded.mark, revision = excluded.revision,
        -- Only a row that begins anew carries the moment of this night.
        began_at = CASE WHEN excluded.began_at = at THEN at ELSE l.began_at END, nights = CASE WHEN excluded.began_at = at THEN 0 ELSE l.nights END,
        ready_on = CASE WHEN excluded.began_at = at THEN NULL ELSE l.ready_on END RETURNING 1)
    SELECT count(*) FILTER (WHERE s.is_new) INTO fresh FROM seen s;
    came := came + fresh;
    SELECT array_agg(m.member), array_agg(m.item) INTO members, items FROM north_star_internal.erasing_members(t, e, north_star_internal.erasing_lines(t, e, n, v->>'entityId'), n.stored,
      ARRAY(SELECT l.item_id FROM platform.erasing_list l WHERE (l.tenant_id, l.environment_id, l.rule_id, l.kind, l.entity_id) = (t, e, r.rule_id, 'record', v->>'entityId'))) m;
    WITH held AS (SELECT * FROM north_star_internal.erasing_rests_said(t, e, members, items)),
    waiting AS (SELECT w.item, w.why, w.why_of FROM north_star_internal.erasing_waits(t, e, members, items) w),
    now AS (SELECT l.ctid AS place, CASE WHEN north_star_internal.erasing_on_hold(t, e, l.entity_id, l.item_id) THEN 'Do not erase' ELSE w.why END AS waits, h.why AS rests,
        CASE WHEN l.company_id IS NULL THEN w.why_of END AS waits_of, CASE WHEN l.company_id IS NULL THEN h.why_of END AS rests_of
      FROM platform.erasing_list l LEFT JOIN held h ON h.item = l.item_id LEFT JOIN waiting w ON w.item = l.item_id
      WHERE (l.tenant_id, l.environment_id, l.rule_id, l.kind, l.entity_id) = (t, e, r.rule_id, 'record', v->>'entityId'))
    UPDATE platform.erasing_list l SET waits = x.waits, rests = x.rests, waits_of = x.waits_of, rests_of = x.rests_of, last_day = today,
        nights = CASE WHEN x.waits IS NOT NULL THEN 0 WHEN l.last_day IS NOT DISTINCT FROM today THEN l.nights ELSE l.nights + 1 END,
        began_at = CASE WHEN x.waits IS NOT NULL THEN at ELSE l.began_at END, ready_on = CASE WHEN x.waits IS NULL THEN l.ready_on END
      -- By its place: a row that somebody else changed meanwhile is left as that says.
      FROM now x WHERE l.ctid = x.place; END LOOP;
    -- It would go in the night after its seventh, seven whole days after it came in,
    -- and only when something of it may go. Here that is only written beside it.
    SELECT count(*) INTO ready FROM platform.erasing_list l WHERE (l.tenant_id, l.environment_id, l.rule_id) = (t, e, r.rule_id) AND north_star_internal.erasing_ready(l, r, at);
    -- The first brake: more than was said at the yes and a fifth, never less than 20.
    IF ready > greatest(20, ceil(r.at_yes * 1.2)) THEN
      PERFORM north_star_internal.erasing_stop(t, e, r.rule_id, 'many', ready || ' records in one night, and ' || r.at_yes || ' were said at the yes', NULL, at);
    ELSE
      UPDATE platform.erasing_list l SET ready_on = today WHERE (l.tenant_id, l.environment_id, l.rule_id) = (t, e, r.rule_id) AND north_star_internal.erasing_ready(l, r, at); END IF;
    -- A rule that names what is not stored any more stops alone and is told; what
    -- this night did of it is taken back, and the other rules run on.
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM NOT IN ('erasing.ruleUnreadable', 'erasing.companies') THEN RAISE; END IF;
      came := came_was;
      PERFORM north_star_internal.erasing_stop(t, e, r.rule_id, 'design', 'it names something that is not stored that way any more', NULL, at); END; END LOOP;
  SELECT coalesce(avg(x.came_in), 0) INTO usual FROM (SELECT x.came_in FROM platform.erasing_nights x WHERE (x.tenant_id, x.environment_id, x.outcome) = (t, e, 'ran') ORDER BY x.written_at DESC LIMIT 30) x;
  IF came >= 20 AND came > 3 * usual THEN PERFORM north_star_internal.erasing_tell(t, e, 'many', NULL, came, NULL); END IF;
  INSERT INTO platform.erasing_nights (tenant_id, environment_id, night_on, ran_at, outcome, came_in) VALUES (t, e, today, at, 'ran', came)
    ON CONFLICT (tenant_id, environment_id, night_on) DO UPDATE SET ran_at = excluded.ran_at, written_at = clock_timestamp(), outcome = 'ran', came_in = excluded.came_in, said = NULL;
  RETURN 'ran'; END $$;
CREATE FUNCTION north_star_internal.erasing_ready(l platform.erasing_list, r platform.erasing_rules, at timestamptz) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT l.ready_on IS NULL AND l.waits IS NULL AND l.nights > 7 AND at >= l.began_at + interval '7 days' AND l.due_at <= at
    AND (l.rests IS NULL OR EXISTS (SELECT FROM jsonb_each(r.holds_now->'parts') p WHERE p.value->>'noProof' = 'true'))
$$;

-- Worker: the night of each tenant, at the database's own clock. It names nobody and
-- hands nothing over but how each night went.
CREATE FUNCTION platform.erasing_night() RETURNS TABLE (tenant uuid, environment uuid, went text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '1s' AS $$ BEGIN
  FOR tenant, environment IN SELECT DISTINCT r.tenant_id, r.environment_id FROM platform.erasing_rules r WHERE r.state IN ('live','half') ORDER BY 1, 2 LOOP BEGIN
      went := north_star_internal.erasing_night_at(tenant, environment, clock_timestamp());
    EXCEPTION WHEN OTHERS THEN went := 'failed ' || SQLSTATE; END;
    RETURN NEXT; END LOOP; END $$;
-- An owner looked at the brake of the clock: every record stands its days anew.
CREATE FUNCTION platform.erasing_look() RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); p uuid := north_star_internal.address_principal(); at timestamptz := clock_timestamp(); BEGIN
  PERFORM 1 FROM platform.current_policy_epochs x WHERE (x.tenant_id, x.environment_id) = (t, e) FOR SHARE;
  IF NOT north_star_internal.standing_is_owner(t, e, p) THEN RAISE EXCEPTION 'erasing.ownerOnly'; END IF;
  UPDATE platform.erasing_nights x SET looked_at = at, looked_by = p WHERE (x.tenant_id, x.environment_id, x.outcome) = (t, e, 'clock') AND x.looked_at IS NULL;
  IF NOT FOUND THEN RETURN; END IF;
  UPDATE platform.erasing_list l SET nights = 0, last_day = NULL, began_at = at, ready_on = NULL WHERE (l.tenant_id, l.environment_id) = (t, e); END $$;

-- 14. The draft. An owner names a rule of the design, for which companies (none:
-- the records all share), and which fields that are in no design any more go with
-- it. All of it, with how many are due, is written down for the yes.
CREATE FUNCTION north_star_internal.erasing_filled(t uuid, e uuid, g jsonb, of_companies uuid[]) RETURNS bigint
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE many bigint; BEGIN
  IF (g #>> '{at,company}' IS NULL) <> (of_companies = '{}') THEN RETURN NULL; END IF;
  IF g->>'kind' = 'files' THEN
    SELECT count(DISTINCT v.record_id) INTO many FROM platform.document_versions v WHERE (v.tenant_id, v.environment_id, v.entity_id, v.field_id) = (t, e, g->>'entityId', g->>'fieldId')
      AND v.owner_scope = ANY (CASE WHEN of_companies = '{}' THEN '{shared}' ELSE of_companies::text[] END);
    RETURN many; END IF;
  EXECUTE format('SELECT count(*) FROM north_star_module.%I x WHERE (x.tenant_id, x.environment_id) = ($1, $2) AND x.%I IS NOT NULL %s', g #>> '{at,table}', g->>'column',
    CASE WHEN of_companies <> '{}' THEN format('AND x.%I = ANY ($3)', g #>> '{at,company}') END) INTO many USING t, e, of_companies;
  RETURN many; END $$;
-- The fields left behind that a rule may name: of its own type and its lines, and
-- of a type that is gone whole. Only those that still hold something.
CREATE FUNCTION north_star_internal.erasing_left_behind(t uuid, e uuid, n platform.erasing_notes, rule jsonb, of_companies uuid[]) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_agg(x.g || jsonb_build_object('filled', x.filled) ORDER BY x.g->>'typeGone', x.g->>'type', x.g->>'label', x.g->>'fieldId'), '[]')
    FROM (SELECT g, north_star_internal.erasing_filled(t, e, g, of_companies) AS filled FROM jsonb_array_elements(n.gone) g
      WHERE g->>'typeGone' = 'true' OR g->>'entityId' = rule->>'entityId' OR rule->'lines' @> jsonb_build_array(jsonb_build_object('entityId', g->'entityId'))) x
   WHERE x.filled > 0
$$;
CREATE FUNCTION platform.erasing_rule_prepare(of_rule text, of_companies uuid[], old_fields text[]) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); p uuid := north_star_internal.address_principal();
  n platform.erasing_notes; s platform.erasing_settings; rule jsonb; generation uuid; c uuid; behind jsonb; chosen jsonb; kept jsonb; v jsonb; due integer := 0; soon integer := 0; one integer; two integer; made uuid; BEGIN
  PERFORM 1 FROM platform.current_policy_epochs x WHERE (x.tenant_id, x.environment_id) = (t, e) FOR SHARE;
  IF NOT north_star_internal.standing_is_owner(t, e, p) THEN RAISE EXCEPTION 'erasing.ownerOnly'; END IF;
  IF NOT north_star_internal.erasing_word(t, e) THEN RAISE EXCEPTION 'erasing.notOpenedHere'; END IF;
  SELECT * INTO s FROM platform.erasing_settings x WHERE (x.tenant_id, x.environment_id) = (t, e);
  IF s.tenant_id IS NULL THEN RAISE EXCEPTION 'erasing.noBackupDays'; END IF;
  SELECT r.restore_generation INTO generation FROM platform.contact_realms r WHERE (r.tenant_id, r.environment_id) = (t, e);
  IF generation IS NULL THEN RAISE EXCEPTION 'erasing.noRestoreNumber'; END IF;
  n := north_star_internal.erasing_note(t, e);
  IF n.fence IS NULL THEN RAISE EXCEPTION 'erasing.notChecked'; END IF;
  rule := n.note #> ARRAY['rules', of_rule];
  IF rule IS NULL THEN RAISE EXCEPTION 'erasing.unavailable'; END IF;
  IF rule->>'readBy' IS NOT NULL THEN RAISE EXCEPTION 'erasing.read'; END IF;
  of_companies := ARRAY(SELECT DISTINCT x FROM unnest(coalesce(of_companies, '{}')) x WHERE x IS NOT NULL ORDER BY x);
  IF (n.stored #>> ARRAY[rule->>'entityId', 'company'] IS NULL) <> (of_companies = '{}') THEN RAISE EXCEPTION 'erasing.companies'; END IF;
  FOREACH c IN ARRAY of_companies LOOP
    IF NOT north_star_internal.outside_company_live(north_star_internal.outside_company(platform.document_storage(t, e)), t, e, c, false) THEN RAISE EXCEPTION 'erasing.companies'; END IF; END LOOP;
  -- A shared record belongs to all: the seat of an owner is over every company.
  behind := north_star_internal.erasing_left_behind(t, e, n, rule, of_companies);
  SELECT coalesce(jsonb_agg(g) FILTER (WHERE (g->>'entityId') || ' ' || (g->>'fieldId') = ANY (coalesce(old_fields, '{}'))), '[]'),
      coalesce(jsonb_agg(g) FILTER (WHERE ((g->>'entityId') || ' ' || (g->>'fieldId') = ANY (coalesce(old_fields, '{}'))) IS NOT TRUE), '[]') INTO chosen, kept FROM jsonb_array_elements(behind) g;
  IF jsonb_array_length(chosen) <> cardinality(ARRAY(SELECT DISTINCT unnest(coalesce(old_fields, '{}')))) THEN RAISE EXCEPTION 'erasing.unavailable'; END IF;
  FOR v IN SELECT north_star_internal.erasing_asked(rule, chosen) LOOP
    SELECT count(*) FILTER (WHERE d.due <= clock_timestamp()), count(*) INTO one, two
      FROM north_star_internal.erasing_due(t, e, v, n.stored->(v->>'entityId'), of_companies, clock_timestamp() + interval '30 days') d;
    due := due + one; soon := soon + two - one; END LOOP;
  UPDATE platform.erasing_rules x SET state = 'ended', stopped_at = clock_timestamp(), stopped_by = p, stop_reason = 'replaced'
    WHERE (x.tenant_id, x.environment_id, x.design_rule, x.drafted_by, x.state) = (t, e, of_rule, p, 'draft');
  INSERT INTO platform.erasing_rules (tenant_id, environment_id, design_rule, company_id, companies, shared, signed, at_yes, release_id, fence, restore_generation, drafted_by)
    VALUES (t, e, of_rule, coalesce(of_companies[1], (SELECT x.company FROM north_star_internal.erasing_any_company(t, e) x)), of_companies, of_companies = '{}',
      jsonb_build_object('rule', rule, 'gone', chosen, 'left', kept, 'due', due, 'soon', soon, 'backupDays', s.backup_days), due, n.release_id, n.fence, generation, p) RETURNING rule_id INTO made;
  RETURN made; END $$;
-- A yes is given at a company. For records all companies share it is the first one
-- that is not archived; it says nothing about whose records they are.
CREATE FUNCTION north_star_internal.erasing_any_company(t uuid, e uuid) RETURNS TABLE (company uuid)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE kept jsonb := north_star_internal.outside_company(platform.document_storage(t, e)); BEGIN
  RETURN QUERY EXECUTE format('SELECT x.record_id FROM north_star_module.%I x WHERE (x.tenant_id, x.environment_id) = ($1, $2) AND x.archived_at IS NULL AND x.%I::text = $3 ORDER BY x.record_id LIMIT 1',
    kept->>'table', kept->>'status') USING t, e, kept->>'live'; END $$;

-- What companies are called, for who signs: that may be a person who cannot open the
-- page of the rule.
CREATE FUNCTION north_star_internal.erasing_company_names(t uuid, e uuid, ids uuid[]) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE master jsonb; named text; BEGIN
  SELECT x INTO STRICT master FROM jsonb_array_elements(platform.document_storage(t, e)->'entities') x WHERE x ? 'legalEntityMaster';
  EXECUTE format('SELECT string_agg(coalesce(nullif(btrim(x.%I), ''''), ''a company without a name''), '', '' ORDER BY x.%1$I, x.record_id) FROM north_star_module.%2$I x WHERE (x.tenant_id, x.environment_id) = ($1, $2) AND x.record_id = ANY ($3)',
    master #>> '{legalEntityMaster,fieldColumns,name}', master->>'physicalTableName') INTO named USING t, e, ids;
  RETURN named; END $$;

-- 15. The yes (0092): an owner first; and where somebody else can approve, that
-- other person with a passkey of their own, before anything holds.
CREATE FUNCTION north_star_internal.erasing_decision_authority(t uuid, e uuid, p uuid, company uuid, kind text, answer text, ids uuid[]) RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE r platform.erasing_rules; BEGIN
  PERFORM 1 FROM platform.current_policy_epochs x WHERE (x.tenant_id, x.environment_id) = (t, e) FOR SHARE;
  SELECT * INTO r FROM platform.erasing_rules x WHERE (x.tenant_id, x.environment_id, x.rule_id) = (t, e, ids[1]);
  IF north_star_internal.is_not_a_person(t, e, p) OR r.rule_id IS NULL THEN RETURN false; END IF;
  RETURN CASE WHEN r.state = 'half' OR p IS NOT DISTINCT FROM r.second_by THEN p IS DISTINCT FROM r.first_by AND p IN (SELECT north_star_internal.erasing_approvers(t, e, r.first_by))
    ELSE north_star_internal.standing_is_owner(t, e, p) END; END $$;
CREATE FUNCTION north_star_internal.erasing_decision_terms(t uuid, e uuid, p uuid, company uuid, kind text, answer text, target uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE r platform.erasing_rules; n platform.erasing_notes; rule jsonb; others integer; BEGIN
  SELECT * INTO r FROM platform.erasing_rules x WHERE (x.tenant_id, x.environment_id, x.company_id, x.rule_id) = (t, e, company, target)
    AND (x.state = 'draft' AND x.drafted_by = p OR x.state = 'half' AND x.first_by <> p) FOR UPDATE;
  n := north_star_internal.erasing_note(t, e); rule := r.signed->'rule';
  -- What was written down is what stands in the design now, letter for letter.
  IF r.rule_id IS NULL OR n.fence IS NULL OR n.note #> ARRAY['rules', r.design_rule] IS DISTINCT FROM rule OR rule->>'readBy' IS NOT NULL
    OR NOT north_star_internal.erasing_word(t, e) OR NOT EXISTS (SELECT FROM platform.erasing_settings s WHERE (s.tenant_id, s.environment_id, s.backup_days) = (t, e, (r.signed->>'backupDays')::integer))
    OR NOT EXISTS (SELECT FROM platform.contact_realms g WHERE (g.tenant_id, g.environment_id, g.restore_generation) = (t, e, r.restore_generation))
    OR EXISTS (SELECT FROM north_star_internal.erasing_unanswered()) THEN RETURN NULL; END IF;
  others := CASE r.state WHEN 'draft' THEN north_star_internal.erasing_others(t, e, p) END;
  RETURN jsonb_build_object('label', 'Say how long “' || (rule->>'type') || '” is kept',
    'whatThisYesDoes', 'It is for the list alone. Nothing is erased by it: this version cannot erase, and the one that can asks for a new yes',
    'words', coalesce((SELECT string_agg(x->>'label', ', ' ORDER BY k) FROM jsonb_each(rule->'parts') q(k, x) WHERE x->>'kind' <> 'files'), 'none'),
    'files', coalesce((SELECT string_agg((x->>'label') || CASE WHEN x->>'noProof' = 'true' THEN ' (not a proof for the books: also after a bill was issued)' ELSE ' (stays for good once a bill was issued)' END, ', ' ORDER BY k)
      FROM jsonb_each(rule->'parts') q(k, x) WHERE x->>'kind' = 'files'), 'none'),
    'fieldsNoLongerInTheDesign', coalesce((SELECT string_agg((g->>'type') || ': ' || (g->>'label') || ' (still filled on ' || (g->>'filled') || ')', ', ' ORDER BY g->>'type', g->>'label', g->>'fieldId')
      FROM jsonb_array_elements(r.signed->'gone') g), 'none'),
    'thoseThatStay', coalesce((SELECT string_agg((g->>'type') || ': ' || (g->>'label'), ', ' ORDER BY g->>'type', g->>'label', g->>'fieldId') FROM jsonb_array_elements(r.signed->'left') g), 'none'),
    'when', (rule->>'days') || ' days after ' || (rule #>> '{after,label}'),
    'atLeast', CASE WHEN coalesce((rule->>'atLeast')::integer, 0) > 0 THEN (rule->>'atLeast') || ' days after the last change, whatever the rest says' ELSE 'no least time' END,
    'stages', CASE jsonb_typeof(rule->'stages') WHEN 'array' THEN rule->>'stagesSaid' WHEN 'string' THEN 'in every stage' ELSE 'it has no stages' END,
    'whose', CASE WHEN r.shared THEN 'the records all companies share' ELSE north_star_internal.erasing_company_names(t, e, r.companies) END,
    'dueWhenDrafted', r.signed->'due', 'dueInTheNext30Days', r.signed->'soon',
    'backups', 'keep a copy for ' || (r.signed->>'backupDays') || ' days',
    'cannotBeUndone', 'What is erased one day cannot be brought back',
    'secondPerson', CASE WHEN r.state = 'half' THEN 'this is the second yes; the first was given by ' || (SELECT a.display_name FROM platform.staff_accounts a WHERE (a.tenant_id, a.environment_id, a.principal_id) = (t, e, r.first_by))
      WHEN others > 0 THEN 'somebody else can approve, so it stays a draft until one of them confirms it' ELSE 'nobody else can approve, so this yes stands alone' END,
    'companies', to_jsonb(r.companies), 'rule', encode(sha256(convert_to((r.signed)::text, 'UTF8')), 'hex')); END $$;
CREATE FUNCTION north_star_internal.erasing_decision_consume(proof platform.staff_decision_proofs, facts jsonb) RETURNS text
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := proof.tenant_id; e uuid := proof.environment_id; r platform.erasing_rules; o platform.erasing_rules; at timestamptz := clock_timestamp(); alone boolean; BEGIN
  SELECT * INTO STRICT r FROM platform.erasing_rules x WHERE (x.tenant_id, x.environment_id, x.rule_id) = (t, e, proof.target_ids[1]) FOR UPDATE;
  alone := r.state = 'draft' AND north_star_internal.erasing_others(t, e, proof.principal_id) = 0;
  IF r.state = 'draft' AND NOT alone THEN
    UPDATE platform.erasing_rules x SET state = 'half', first_by = proof.principal_id, first_proof = proof.proof_id, first_at = at WHERE (x.tenant_id, x.environment_id, x.rule_id) = (t, e, r.rule_id);
    PERFORM north_star_internal.erasing_tell(t, e, 'confirm', r.rule_id, NULL, NULL);
    RETURN 'complete'; END IF;
  -- One rule of the design holds once for a company: the older one ends.
  FOR o IN SELECT * FROM platform.erasing_rules x WHERE (x.tenant_id, x.environment_id, x.design_rule) = (t, e, r.design_rule) AND x.state IN ('live','half') AND x.rule_id <> r.rule_id
      AND (x.shared AND r.shared OR x.companies && r.companies) ORDER BY x.rule_id FOR UPDATE LOOP
    UPDATE platform.erasing_rules x SET state = 'ended', stopped_at = at, stopped_by = proof.principal_id, stop_reason = 'replaced' WHERE (x.tenant_id, x.environment_id, x.rule_id) = (t, e, o.rule_id);
    PERFORM north_star_internal.erasing_unlist(t, e, o.rule_id);
    PERFORM north_star_internal.erasing_say_outside(t, e, 'stop', jsonb_build_object('rule', o.rule_id, 'why', 'replaced', 'at', at)); END LOOP;
  IF alone THEN
    UPDATE platform.erasing_rules x SET state = 'live', first_by = proof.principal_id, first_proof = proof.proof_id, first_at = at, live_at = at, counted_from = at, holds_now = r.signed->'rule',
      departures = coalesce(north_star_internal.staff_approver_departures(t, e, proof.principal_id), '[]') WHERE (x.tenant_id, x.environment_id, x.rule_id) = (t, e, r.rule_id);
  ELSE
    UPDATE platform.erasing_rules x SET state = 'live', second_by = proof.principal_id, second_proof = proof.proof_id, live_at = at, counted_from = at, holds_now = r.signed->'rule'
      WHERE (x.tenant_id, x.environment_id, x.rule_id) = (t, e, r.rule_id); END IF;
  PERFORM north_star_internal.erasing_say_outside(t, e, 'rule', jsonb_build_object('rule', r.rule_id, 'design', r.design_rule, 'companies', to_jsonb(r.companies), 'signed', facts #> '{targets,0,rule}', 'at', at));
  PERFORM north_star_internal.erasing_tell(t, e, 'live', r.rule_id, r.at_yes, NULL);
  RETURN 'complete'; END $$;
CREATE FUNCTION north_star_internal.erasing_decision_choices(t uuid, e uuid) RETURNS TABLE (id uuid, company uuid, created_at timestamptz)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT r.rule_id, r.company_id, coalesce(r.first_at, r.drafted_at) FROM platform.erasing_rules r WHERE (r.tenant_id, r.environment_id) = (t, e)
      AND (r.state = 'draft' AND r.drafted_at > clock_timestamp() - interval '1 hour' OR r.state = 'half' AND r.first_at > clock_timestamp() - interval '14 days')
      AND north_star_internal.erasing_word(t, e) ORDER BY 3 DESC, 1 LIMIT 64
$$;
INSERT INTO platform.staff_decision_kinds (kind, outcomes, company_mode, max_targets, authority_function, label, display_order, terms_reader, consume_function, choices_reader)
  VALUES ('eraseByRule', '{sign}', 'required', 1, 'erasing_decision_authority', 'Say how long records are kept', 96, 'erasing_decision_terms', 'erasing_decision_consume', 'erasing_decision_choices');
CREATE FUNCTION platform.erasing_offered(t uuid, e uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ SELECT north_star_internal.erasing_word(t, e) $$;

-- Any owner stops a rule at once, with one press and no passkey.
CREATE FUNCTION platform.erasing_rule_stop(rule uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); p uuid := north_star_internal.address_principal(); BEGIN
  PERFORM 1 FROM platform.current_policy_epochs x WHERE (x.tenant_id, x.environment_id) = (t, e) FOR SHARE;
  IF NOT north_star_internal.standing_is_owner(t, e, p) THEN RAISE EXCEPTION 'erasing.ownerOnly'; END IF;
  RETURN north_star_internal.erasing_stop(t, e, rule, 'person', NULL, p, clock_timestamp()); END $$;

-- One "Do not erase" as it is shown to who may press it.
CREATE FUNCTION north_star_internal.erasing_hold_shown(h platform.erasing_holds) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('hold', h.hold_id, 'type', h.record_id IS NULL, 'reason', h.reason, 'at', h.held_at,
    'by', (SELECT a.display_name FROM platform.staff_accounts a WHERE (a.tenant_id, a.environment_id, a.principal_id) = (h.tenant_id, h.environment_id, h.held_by)),
    'keptOutside', coalesce((SELECT o.line_no <= k.kept_no FROM platform.erasing_outside o JOIN platform.erasing_counters k USING (tenant_id, environment_id)
      WHERE (o.tenant_id, o.environment_id, o.what, o.line->>'hold') = (h.tenant_id, h.environment_id, 'hold', h.hold_id::text) ORDER BY o.line_no DESC LIMIT 1), false))
$$;
-- 16. What a person reads. An owner everything of the rule; who may press "Do not
-- erase" the list of the types and companies they may read. No name and no value of
-- a record goes out here: the page asks for each by the ordinary read.
CREATE FUNCTION platform.erasing_shown(of_rule text) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH who AS (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e, north_star_internal.address_principal() AS p),
  name AS (SELECT s.principal_id, s.display_name FROM who JOIN platform.staff_accounts s ON (s.tenant_id, s.environment_id) = (t, e))
  SELECT CASE WHEN north_star_internal.erasing_word(t, e) AND north_star_internal.standing_is_owner(t, e, p) THEN jsonb_build_object(
    'checked', (north_star_internal.erasing_note(t, e)).fence IS NOT NULL,
    'readBy', (north_star_internal.erasing_note(t, e)).note #>> ARRAY['rules', of_rule, 'readBy'],
    'shared', (north_star_internal.erasing_note(t, e)).stored #>> ARRAY[(north_star_internal.erasing_note(t, e)).note #>> ARRAY['rules', of_rule, 'entityId'], 'company'] IS NULL,
    'settings', (SELECT jsonb_build_object('backupDays', s.backup_days) FROM platform.erasing_settings s WHERE (s.tenant_id, s.environment_id) = (t, e)),
    'clock', (SELECT jsonb_build_object('ranAt', x.ran_at) FROM platform.erasing_nights x WHERE (x.tenant_id, x.environment_id, x.outcome) = (t, e, 'clock') AND x.looked_at IS NULL ORDER BY x.written_at DESC LIMIT 1),
    'lastNight', (SELECT jsonb_build_object('on', x.night_on, 'outcome', x.outcome, 'said', x.said) FROM platform.erasing_nights x WHERE (x.tenant_id, x.environment_id) = (t, e) ORDER BY x.written_at DESC, x.night_on DESC LIMIT 1),
    -- What holds the whole type, also when no rule for it holds.
    'holds', coalesce((SELECT jsonb_agg(north_star_internal.erasing_hold_shown(h) ORDER BY h.held_at) FROM platform.erasing_holds h WHERE (h.tenant_id, h.environment_id) = (t, e) AND h.off_at IS NULL
      AND h.record_id IS NULL AND h.entity_id = (north_star_internal.erasing_note(t, e)).note #>> ARRAY['rules', of_rule, 'entityId']), '[]'),
    'rules', coalesce((SELECT jsonb_agg(jsonb_build_object('id', r.rule_id, 'state', r.state, 'companies', r.companies, 'shared', r.shared, 'signed', r.signed, 'waits', r.waits, 'atYes', r.at_yes,
        'holdsNow', r.holds_now, 'draftedBy', (SELECT display_name FROM name WHERE principal_id = r.drafted_by), 'draftedAt', r.drafted_at, 'mine', r.drafted_by = p,
        'firstBy', (SELECT display_name FROM name WHERE principal_id = r.first_by), 'secondBy', (SELECT display_name FROM name WHERE principal_id = r.second_by), 'liveAt', r.live_at,
        'alone', r.departures IS NOT NULL, 'departures', r.departures, 'stoppedAt', r.stopped_at, 'stopReason', r.stop_reason, 'stopSaid', r.stop_said,
        'stoppedBy', (SELECT display_name FROM name WHERE principal_id = r.stopped_by),
        'listed', (SELECT count(*) FROM platform.erasing_list l WHERE (l.tenant_id, l.environment_id, l.rule_id) = (t, e, r.rule_id)),
        'ready', (SELECT count(*) FROM platform.erasing_list l WHERE (l.tenant_id, l.environment_id, l.rule_id) = (t, e, r.rule_id) AND l.ready_on IS NOT NULL)) ORDER BY r.drafted_at DESC, r.rule_id)
      FROM (SELECT * FROM platform.erasing_rules r WHERE (r.tenant_id, r.environment_id, r.design_rule) = (t, e, of_rule) AND r.state <> 'ended' ORDER BY r.drafted_at DESC, r.rule_id LIMIT 20) r), '[]')) END FROM who
$$;
-- The preview of one draft or live rule: which records are due, the soonest first,
-- why each is held, and the fields left behind. For an owner alone.
CREATE FUNCTION platform.erasing_preview(of_rule text, of_companies uuid[]) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); p uuid := north_star_internal.address_principal();
  n platform.erasing_notes := north_star_internal.erasing_note(t, e); rule jsonb; ids uuid[]; dues timestamptz[]; firms uuid[]; members uuid[]; items uuid[]; now_due bigint; soon bigint; at timestamptz := clock_timestamp(); BEGIN
  IF NOT north_star_internal.erasing_word(t, e) THEN RAISE EXCEPTION 'erasing.notOpenedHere'; END IF;
  IF NOT north_star_internal.standing_is_owner(t, e, p) THEN RAISE EXCEPTION 'erasing.ownerOnly'; END IF;
  IF n.fence IS NULL THEN RAISE EXCEPTION 'erasing.notChecked'; END IF;
  rule := n.note #> ARRAY['rules', of_rule];
  IF rule IS NULL THEN RAISE EXCEPTION 'erasing.unavailable'; END IF;
  IF (n.stored #>> ARRAY[rule->>'entityId', 'company'] IS NULL) <> (coalesce(of_companies, '{}') = '{}') THEN RAISE EXCEPTION 'erasing.companies'; END IF;
  of_companies := coalesce(of_companies, '{}');
  WITH d AS MATERIALIZED (SELECT * FROM north_star_internal.erasing_due(t, e, rule, n.stored->(rule->>'entityId'), of_companies, at + interval '30 days')),
  -- A hundred, of which the page shows the first twenty this person may read.
  first AS (SELECT * FROM d ORDER BY d.due, d.item LIMIT 100)
  SELECT (SELECT count(*) FROM d WHERE d.due <= at), (SELECT count(*) FROM d WHERE d.due > at), array_agg(f.item ORDER BY f.due, f.item), array_agg(f.due ORDER BY f.due, f.item), array_agg(f.company ORDER BY f.due, f.item)
    INTO now_due, soon, ids, dues, firms FROM first f;
  SELECT array_agg(m.member), array_agg(m.item) INTO members, items FROM north_star_internal.erasing_members(t, e, north_star_internal.erasing_lines(t, e, n, rule->>'entityId'), n.stored, coalesce(ids, '{}')) m;
  RETURN jsonb_build_object('due', now_due, 'soon', soon, 'left', north_star_internal.erasing_left_behind(t, e, n, rule, of_companies),
    'unanswered', (SELECT coalesce(jsonb_agg(x), '[]') FROM (SELECT x FROM north_star_internal.erasing_unanswered() x UNION ALL SELECT x FROM north_star_internal.erasing_unanswered_types(t, e, n.stored) x LIMIT 5) y),
    'wholeFiles', EXISTS (SELECT FROM platform.record_import_artifacts a WHERE a.tenant_id = t) OR EXISTS (SELECT FROM platform.connection_inbox a WHERE a.tenant_id = t),
    'records', coalesce((SELECT jsonb_agg(jsonb_build_object('record', i.id, 'company', i.firm, 'due', i.due,
        'waits', CASE WHEN north_star_internal.erasing_on_hold(t, e, rule->>'entityId', i.id) THEN 'Do not erase' ELSE w.why END, 'rests', h.why) ORDER BY i.n)
      FROM unnest(ids, dues, firms) WITH ORDINALITY i(id, due, firm, n)
      LEFT JOIN north_star_internal.erasing_rests_said(t, e, members, items) h ON h.item = i.id
      LEFT JOIN north_star_internal.erasing_waits(t, e, members, items) w ON w.item = i.id), '[]')); END $$;
-- "Goes in the next 14 days", for who may press "Do not erase" or owns the company:
-- of the companies and types this person may read, and of one rule of the design or all; all of
-- them, or so many after the first `skip`.
CREATE FUNCTION platform.erasing_listed(c uuid, of_rule text, skip integer, most integer) RETURNS TABLE (item uuid, kind text, entity text, company uuid, rule uuid, design_rule text, due_at timestamptz, nights integer,
  ready_on date, waits text, rests text, hold uuid, why text, outside boolean, may_hold boolean)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH who AS (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e, north_star_internal.address_principal() AS p),
  note AS MATERIALIZED (SELECT who.*, north_star_internal.erasing_note(t, e) AS n, north_star_internal.standing_is_owner(t, e, p) AS owner FROM who WHERE north_star_internal.erasing_word(t, e)),
  types AS MATERIALIZED (SELECT w.t, w.e, w.p, w.owner, x.entity_id, x.company_id, north_star_internal.erasing_may_hold(w.t, w.e, w.p, x.company_id) AS may
    FROM note w JOIN LATERAL (SELECT DISTINCT l.entity_id, l.company_id FROM platform.erasing_list l WHERE (l.tenant_id, l.environment_id, l.kind) = (w.t, w.e, 'record')
      AND (l.company_id = c OR l.company_id IS NULL OR c IS NULL)) x ON north_star_internal.erasing_reads(w.t, w.e, w.p, w.n, x.entity_id, x.company_id)),
  rows AS (SELECT l.*, y.may, y.owner FROM types y JOIN platform.erasing_list l ON (l.tenant_id, l.environment_id, l.kind, l.entity_id) = (y.t, y.e, 'record', y.entity_id) AND l.company_id IS NOT DISTINCT FROM y.company_id
    WHERE (y.may OR y.owner) AND (of_rule IS NULL OR l.rule_id IN (SELECT r.rule_id FROM platform.erasing_rules r WHERE (r.tenant_id, r.environment_id, r.design_rule) = (y.t, y.e, of_rule))) ORDER BY l.due_at, l.item_id, l.rule_id LIMIT most OFFSET coalesce(skip, 0))
  SELECT l.item_id, l.kind, l.entity_id, l.company_id, l.rule_id, r.design_rule, l.due_at, l.nights, l.ready_on,
      CASE WHEN h.hold_id IS NULL THEN north_star_internal.erasing_reason(l.owner, l.company_id, l.waits, l.waits_of) WHEN h.mine THEN l.waits ELSE 'held by another company' END,
      -- What holds a whole type is taken off by an owner alone.
      north_star_internal.erasing_reason(l.owner, l.company_id, l.rests, l.rests_of), CASE WHEN h.mine AND (l.owner OR h.record_id IS NOT NULL) THEN h.hold_id END, CASE WHEN h.mine THEN h.reason END, h.kept, l.may
    FROM rows l
    JOIN platform.erasing_rules r ON (r.tenant_id, r.environment_id, r.rule_id) = (l.tenant_id, l.environment_id, l.rule_id)
    LEFT JOIN LATERAL (SELECT o.hold_id, o.record_id, o.reason, o.company_id IS NULL OR l.owner OR north_star_internal.schedule_member(o.company_id) AS mine,
        (SELECT o2.line_no <= k.kept_no FROM platform.erasing_outside o2 JOIN platform.erasing_counters k USING (tenant_id, environment_id)
          WHERE (o2.tenant_id, o2.environment_id, o2.what, o2.line->>'hold') = (l.tenant_id, l.environment_id, 'hold', o.hold_id::text) ORDER BY o2.line_no DESC LIMIT 1) AS kept
      FROM platform.erasing_holds o WHERE (o.tenant_id, o.environment_id) = (l.tenant_id, l.environment_id) AND o.off_at IS NULL AND (o.record_id = l.item_id OR o.record_id IS NULL AND o.entity_id = l.entity_id)
      ORDER BY 4 DESC, o.record_id NULLS LAST, o.held_at LIMIT 1) h ON true
   ORDER BY l.due_at, l.item_id, l.rule_id
$$;
-- The same rows for the same person, for the login that reads the lists of a page:
-- it reaches this schema and not `platform`.
CREATE FUNCTION north_star_internal.erasing_due_rows(c uuid) RETURNS TABLE (item uuid, entity text, rule uuid, design_rule text, due_at timestamptz, nights integer,
  ready_on date, waits text, rests text, why text, may_hold boolean)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT l.item, l.entity, l.rule, l.design_rule, l.due_at, l.nights, l.ready_on, l.waits, l.rests, l.why, l.may_hold FROM platform.erasing_listed(c, NULL, NULL, NULL) l WHERE l.kind = 'record'
$$;
-- One record: its holds, and whether this person may press. For the page of the
-- press. Why it was pressed is told to who may press, and to an owner.
CREATE FUNCTION platform.erasing_of_record(entity text, record uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); p uuid := north_star_internal.address_principal();
  n platform.erasing_notes := north_star_internal.erasing_note(t, e); at_place record; owner boolean; may boolean; line boolean; BEGIN
  IF NOT north_star_internal.erasing_word(t, e) OR n.fence IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO at_place FROM north_star_internal.erasing_place(t, e, n, entity, record);
  IF NOT at_place.there OR NOT north_star_internal.erasing_reads(t, e, p, n, entity, at_place.company) THEN RETURN NULL; END IF;
  owner := north_star_internal.standing_is_owner(t, e, p); may := north_star_internal.erasing_may_hold(t, e, p, at_place.company); line := north_star_internal.erasing_is_line(t, e, entity);
  RETURN jsonb_build_object('owner', owner, 'mayHold', may AND NOT line, 'line', line, 'gone', n.stored #> ARRAY[entity, 'gone'] IS NOT NULL, 'holds', coalesce((SELECT jsonb_agg(CASE
      WHEN h.company_id IS NOT NULL AND NOT owner AND NOT north_star_internal.schedule_member(h.company_id) THEN jsonb_build_object('reason', 'held by another company')
      WHEN NOT may THEN jsonb_build_object('reason', '“Do not erase” was pressed') ELSE north_star_internal.erasing_hold_shown(h) END ORDER BY h.held_at) FROM platform.erasing_holds h
    WHERE (h.tenant_id, h.environment_id) = (t, e) AND h.off_at IS NULL AND (h.record_id = record OR h.record_id IS NULL AND h.entity_id = entity)), '[]')); END $$;
-- Whether somebody who is no owner hears of a rule: who may press "Do not erase" and
-- read its type, both in one of its companies.
CREATE FUNCTION north_star_internal.erasing_hears(t uuid, e uuid, p uuid, n platform.erasing_notes, r platform.erasing_rules) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM unnest(CASE WHEN r.shared THEN ARRAY[NULL::uuid] ELSE r.companies END) c
    WHERE north_star_internal.erasing_may_hold(t, e, p, c) AND north_star_internal.erasing_reads(t, e, p, n, r.signed #>> '{rule,entityId}', c))
$$;
-- What stands on every page of an owner; and what an owner, and who may press "Do
-- not erase" somewhere, is told of the last fourteen days. A number counts records
-- of every company of a rule, and a place is a name of the database: both are for
-- owners.
CREATE FUNCTION platform.erasing_news() RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH who AS (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e, north_star_internal.address_principal() AS p),
  asks AS MATERIALIZED (SELECT who.*, north_star_internal.standing_is_owner(t, e, p) AS owner, north_star_internal.erasing_note(t, e) AS n FROM who)
  SELECT CASE WHEN north_star_internal.erasing_word(t, e) AND north_star_internal.erasing_may_hold(t, e, p, NULL) THEN jsonb_build_object(
    'owner', owner,
    'brakes', CASE WHEN owner THEN (SELECT coalesce(jsonb_agg(b), '[]') FROM (
        SELECT jsonb_build_object('what', 'clock', 'at', x.ran_at) AS b FROM platform.erasing_nights x WHERE (x.tenant_id, x.environment_id, x.outcome) = (t, e, 'clock') AND x.looked_at IS NULL
        UNION ALL SELECT jsonb_build_object('what', 'many', 'rule', r.design_rule, 'type', r.signed #>> '{rule,type}', 'said', r.stop_said) FROM platform.erasing_rules r
          WHERE (r.tenant_id, r.environment_id, r.state, r.stop_reason) = (t, e, 'stopped', 'many') AND NOT EXISTS (SELECT FROM platform.erasing_rules o
            WHERE (o.tenant_id, o.environment_id, o.design_rule) = (t, e, r.design_rule) AND o.drafted_at > r.drafted_at AND o.state <> 'draft')) y) ELSE '[]' END,
    'told', (SELECT coalesce(jsonb_agg(jsonb_build_object('at', x.told_at, 'what', x.what, 'number', CASE WHEN owner THEN x.number END, 'said', CASE WHEN owner THEN x.said END, 'type', x.type, 'rule', x.design_rule) ORDER BY x.told_no DESC), '[]')
      FROM (SELECT x.*, r.signed #>> '{rule,type}' AS type, r.design_rule FROM platform.erasing_told x LEFT JOIN platform.erasing_rules r ON (r.tenant_id, r.environment_id, r.rule_id) = (t, e, x.rule_id)
        WHERE (x.tenant_id, x.environment_id) = (t, e) AND x.told_at > clock_timestamp() - interval '14 days'
          AND (owner OR x.rule_id IS NULL OR north_star_internal.erasing_hears(t, e, p, n, r)) ORDER BY x.told_no DESC LIMIT 20) x)) END FROM asks
$$;

-- 17. The sealed copy. The worker carries each line out once, in order, and says
-- how far it came. When what stands outside is not what is written here, a backup
-- was put back: every rule stops.
CREATE FUNCTION platform.erasing_outside_due() RETURNS TABLE (tenant uuid, environment uuid, place text, kept bigint, lines jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT c.tenant_id, c.environment_id, s.copy_place, c.kept_no, (SELECT coalesce(jsonb_agg(jsonb_build_object('no', o.line_no, 'what', o.what, 'line', o.line, 'saidAt', o.said_at) ORDER BY o.line_no), '[]')
      FROM (SELECT * FROM platform.erasing_outside o WHERE (o.tenant_id, o.environment_id) = (c.tenant_id, c.environment_id) AND o.line_no > c.kept_no ORDER BY o.line_no LIMIT 500) o)
    FROM platform.erasing_counters c JOIN platform.erasing_settings s USING (tenant_id, environment_id)
   WHERE north_star_internal.erasing_word(c.tenant_id, c.environment_id) AND (c.kept_no < c.last_no OR EXISTS (SELECT FROM platform.erasing_rules r WHERE (r.tenant_id, r.environment_id) = (c.tenant_id, c.environment_id) AND r.state IN ('live','half'))) ORDER BY 1, 2
$$;
CREATE FUNCTION platform.erasing_outside_kept(t uuid, e uuid, upto bigint) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  UPDATE platform.erasing_counters c SET kept_no = upto WHERE (c.tenant_id, c.environment_id) = (t, e) AND upto > c.kept_no AND upto <= c.last_no
$$;
CREATE FUNCTION platform.erasing_outside_differs(t uuid, e uuid) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE r uuid; many integer := 0; at timestamptz := clock_timestamp(); BEGIN
  -- Nothing is written for the copy here: its numbers are the ones in doubt.
  FOR r IN SELECT x.rule_id FROM platform.erasing_rules x WHERE (x.tenant_id, x.environment_id) = (t, e) AND x.state IN ('live','half') ORDER BY x.rule_id FOR UPDATE LOOP
    UPDATE platform.erasing_rules x SET state = 'stopped', stopped_at = at, stop_reason = 'restored', stop_said = 'the copy kept outside says more than this database' WHERE (x.tenant_id, x.environment_id, x.rule_id) = (t, e, r);
    PERFORM north_star_internal.erasing_unlist(t, e, r);
    PERFORM north_star_internal.erasing_tell(t, e, 'stopped', r, NULL, 'restored');
    many := many + 1; END LOOP;
  RETURN many; END $$;
-- After a backup was put back: the installer hands over the lines of the copy, on
-- its own login (`staff erasing-take-over`); no other login may run this. Holds and
-- stops later than the backup are taken over, and every rule stands still.
CREATE FUNCTION north_star_internal.erasing_take_over(t uuid, e uuid, lines jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE known bigint; top bigint; l jsonb; r uuid; held integer := 0; off integer := 0; stopped integer := 0; at timestamptz := clock_timestamp(); BEGIN
  INSERT INTO platform.erasing_counters (tenant_id, environment_id, last_no) VALUES (t, e, 0) ON CONFLICT DO NOTHING;
  SELECT c.kept_no INTO known FROM platform.erasing_counters c WHERE (c.tenant_id, c.environment_id) = (t, e) FOR UPDATE;
  SELECT max((x->>'no')::bigint) INTO top FROM jsonb_array_elements(lines) x;
  -- The copy lacks a line this backup knows: that is one question for the owner.
  IF coalesce(top, 0) < known THEN RAISE EXCEPTION 'erasing.copyOlder'; END IF;
  IF EXISTS (SELECT FROM platform.erasing_outside o JOIN jsonb_array_elements(lines) x ON (x->>'no')::bigint = o.line_no
      WHERE (o.tenant_id, o.environment_id) = (t, e) AND o.line_no <= known AND (o.what, o.line) IS DISTINCT FROM (x->>'what', x->'line')) THEN RAISE EXCEPTION 'erasing.copyOther'; END IF;
  -- What this database wrote and never carried out counts in it already.
  FOR l IN SELECT x FROM jsonb_array_elements(lines) x WHERE (x->>'no')::bigint > known ORDER BY (x->>'no')::bigint LOOP
    IF l->>'what' = 'hold' THEN
      INSERT INTO platform.erasing_holds (tenant_id, environment_id, hold_id, entity_id, record_id, company_id, reason, held_at)
        VALUES (t, e, (l #>> '{line,hold}')::uuid, l #>> '{line,entity}', (l #>> '{line,record}')::uuid, (l #>> '{line,company}')::uuid, 'Taken over from the copy kept outside; the reason was not kept there', (l #>> '{line,at}')::timestamptz)
        ON CONFLICT DO NOTHING;
      IF FOUND THEN held := held + 1; END IF;
    ELSIF l->>'what' = 'holdOff' THEN
      UPDATE platform.erasing_holds h SET off_at = (l #>> '{line,at}')::timestamptz, off_reason = 'Taken off before the backup was put back' WHERE (h.tenant_id, h.environment_id, h.hold_id) = (t, e, (l #>> '{line,hold}')::uuid) AND h.off_at IS NULL;
      IF FOUND THEN off := off + 1; END IF; END IF; END LOOP;
  FOR r IN SELECT x.rule_id FROM platform.erasing_rules x WHERE (x.tenant_id, x.environment_id) = (t, e) AND x.state IN ('live','half') ORDER BY x.rule_id FOR UPDATE LOOP
    UPDATE platform.erasing_rules x SET state = 'stopped', stopped_at = at, stop_reason = 'restored', stop_said = 'a backup was put back' WHERE (x.tenant_id, x.environment_id, x.rule_id) = (t, e, r);
    PERFORM north_star_internal.erasing_unlist(t, e, r); stopped := stopped + 1; END LOOP;
  -- Both go on after whichever of them came further. A line this database said
  -- since, under a number the copy gave away already, is said once more.
  UPDATE platform.erasing_counters c SET last_no = greatest(c.last_no, top), kept_no = greatest(c.kept_no, top) WHERE (c.tenant_id, c.environment_id) = (t, e);
  FOR l IN SELECT jsonb_build_object('what', o.what, 'line', o.line) FROM platform.erasing_outside o WHERE (o.tenant_id, o.environment_id) = (t, e) AND o.line_no > known AND o.line_no <= top ORDER BY o.line_no LOOP
    PERFORM north_star_internal.erasing_say_outside(t, e, l->>'what', l->'line'); END LOOP;
  RETURN jsonb_build_object('held', held, 'off', off, 'stopped', stopped, 'upTo', coalesce(top, 0)); END $$;

-- 18. The tick "May press “Do not erase”" of a role: it brings this one right, and
-- waits for the same word as the rules. Each text is the last one with that one
-- line more; anything else stops here.
DO $$ DECLARE one record; said text; BEGIN
  FOR one IN SELECT * FROM (VALUES
      ('north_star_internal', 'staff_choice_grants', $a$FROM ticks WHERE t ? 'ownResult'$a$,
        $b$FROM ticks WHERE t ? 'ownResult'
    UNION SELECT 'northstar.erasing:permission.hold','northstar.erasing:resource.records' FROM ticks WHERE t ? 'holdErasing'$b$),
      ('north_star_internal', 'staff_part_waits', $a$('roleChoices',jsonb_path_exists(change,'$.role.choices')),$a$,
        $b$('roleChoices',jsonb_path_exists(change,'$.role.choices')),
      ('eraseRules',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "holdErasing")')),$b$)) AS t(space, routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p
      WHERE p.pronamespace = one.space::regnamespace AND p.proname = one.routine));
    IF length(said) - length(replace(said, one.was, '')) IS DISTINCT FROM length(one.was) THEN
      RAISE EXCEPTION 'OUTSIDE-1: % is not the text this change was written for', one.routine; END IF;
    EXECUTE replace(said, one.was, one.becomes); END LOOP; END $$;

-- LAST: no function of this migration is for anybody who is not named here.
DO $$ DECLARE fn regprocedure; BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace IN ('platform'::regnamespace, 'north_star_internal'::regnamespace)
      AND p.proname LIKE 'erasing\_%' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn); END LOOP; END $$;
GRANT EXECUTE ON FUNCTION platform.erasing_rule_prepare(text, uuid[], text[]), platform.erasing_rule_stop(uuid), platform.erasing_look(), platform.erasing_shown(text), platform.erasing_preview(text, uuid[]),
  platform.erasing_listed(uuid, text, integer, integer), platform.erasing_of_record(text, uuid), platform.erasing_hold(text, uuid, text), platform.erasing_hold_off(uuid, text), platform.erasing_held(text, uuid, uuid),
  platform.erasing_news() TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.erasing_due_rows(uuid) TO north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.erasing_note_due(uuid, uuid), platform.erasing_note_write(uuid, uuid, bigint, jsonb, jsonb) TO north_star_activation_verifier;
GRANT EXECUTE ON FUNCTION platform.erasing_offered(uuid, uuid) TO north_star_identity;
GRANT EXECUTE ON FUNCTION platform.erasing_night(), platform.erasing_outside_due(), platform.erasing_outside_kept(uuid, uuid, bigint), platform.erasing_outside_differs(uuid, uuid) TO north_star_workflow_worker;

-- No program writes a new table but through its functions (0469). It stands behind the last migration that makes one.
SELECT north_star_internal.program_guard_tables();
