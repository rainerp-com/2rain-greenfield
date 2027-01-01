/**
 * BOOKS-START-1: every column of the books that holds words or JSON and could so
 * name an account without a key, with why it does not. A new column of the books
 * makes `ready-set-back` red until it stands here, or until
 * `platform.ledger_account_used` asks it as it asks the two that do. (What a design
 * says of an account stands in no column: matching with the bank is asked there too.)
 */
const LISTED: Readonly<Record<string, string>> = {
  'the account itself, or a row of the program that is of no company':
    'ledger_accounts.account_code ledger_accounts.kind_role_id ledger_accounts.label ledger_chart_starter_accounts.account_code ledger_chart_starter_accounts.default_label ledger_chart_starter_accounts.jurisdiction ledger_chart_starter_accounts.kind_role_id ledger_chart_starter_accounts.starter_id ledger_core_roles.control_subledger_id ledger_core_roles.normal_balance ledger_core_roles.role_class ledger_core_roles.role_id ledger_currencies.currency_code',
  'named, and asked by `ledger_account_used`':
    'cost_ways.lines ledger_journal_repeats.journal',
  'a kind of account (role), never one account':
    'cost_waits.role_id ledger_account_bindings.role_id ledger_account_map_receipts.role_id ledger_lines.role_id ledger_recognition_schedule.role_id stock_finish_sources.origin_role_id stock_finish_sources.role_id',
  'the ID of a type, operation, line, series or other record':
    'bank_account_holders.entity_id bank_account_holders.relation_id bank_line_papers.entity_id choice_memory_forgotten.entity_id choice_memory_forgotten.field_id cost_hours.entity_id cost_hours.line_id cost_plans.entity_id cost_plans.state_id cost_waits.entity_id cost_waits.line_id cost_ways.entity_id currency_exchanges.paper_entity fixed_asset_wear_changes.way_id fixed_asset_wear_choices.way_id fixed_assets.entity_id ledger_approval_grants.capability_id ledger_approval_grants.operation_id ledger_entries.rule_id ledger_entries.source_type_id ledger_hand_tax_lines.component_id ledger_journal_repeat_drafts.line_parent ledger_journal_repeat_drafts.line_step ledger_journal_repeat_drafts.line_table ledger_recognition_credits.credit_entity_id ledger_recognition_credits.invoice_entity_id ledger_recognition_schedule.entity_id open_item_adopt_yeses.operation_id open_item_approval_grants.capability_id open_item_approval_grants.operation_id open_item_carry_ins.entity_id open_item_carry_ins.source_key open_item_issued_numbers.sequence_id open_item_number_counters.sequence_id open_item_old_numbers.entity_id open_item_old_numbers.source_key open_item_post_dispositions.entity_id open_item_send_withdrawals.entity_id open_item_sends.entity_id open_item_settlements.application_entity open_item_settlements.source_entity open_item_settlements.target_entity open_item_supplied_lines.supplier open_item_supplied_lines.supply_key open_item_target_sources.counterparty open_item_target_sources.entity_id open_item_void_undos.entity_id open_item_voids.entity_id own_equipment_moves.entity_id own_equipment_moves.unit stock_clearing_entitlements.base_unit_id stock_clearing_entitlements.source_entity_id stock_cost_additions.operation_id stock_cost_additions.source_entity_id stock_document_routes.operation_id stock_expired_taken.source_id stock_expired_taken.source_type stock_finish_sources.line_id stock_finishes.order_entity_id stock_return_credits_due.source_line_entity_id wear_ways.way_id',
  'a currency':
    'bank_deposits.currency_code bank_imports.currency_code bank_lines.currency_code bank_match_sets.currency_code bank_reconciliations.currency_code cost_waits.currency_code currency_exchanges.from_currency currency_exchanges.to_currency currency_month_ends.currency_code currency_setups.currencies fixed_asset_depreciations.currency_code fixed_assets.currency_code ledger_account_bindings.currency_code ledger_account_map_receipts.currency_code ledger_accounts.takes_currency ledger_balances.currency_code ledger_companies.home_currency ledger_entries.currency_code ledger_intercompany_reversals.currency_code ledger_intercompany_transactions.currency_code ledger_lines.currency_code ledger_recognition_credits.currency_code ledger_recognition_runs.currency_code ledger_recognition_schedule.currency_code ledger_scheduled_reversals.currency_code open_item_carry_ins.currency_code open_item_old_numbers.currency_code open_item_post_dispositions.currency_code open_item_settlements.currency_code open_item_supplied_lines.currency open_item_target_sources.currency_code own_equipment_moves.currency_code stock_accounting_outcomes.currency_code stock_accounting_releases.currency_code stock_clearing_entitlements.currency_code stock_clearing_retirements.currency_code stock_company_moves.currency_code stock_cost_additions.currency_code stock_return_credit_uses.currency_code stock_return_credits_due.currency_code',
  'one word out of a fixed list':
    'bank_deposits.state bank_imports.state bank_imports.way bank_reconciliation_events.action bank_reconciliations.state fixed_assets.method ledger_account_bindings.qualifier ledger_account_map_receipts.qualifier ledger_approval_grants.channel ledger_approval_grants.grant_mode ledger_companies.home_currency_from ledger_core_roles.month_end ledger_entries.entry_kind ledger_entries.rate_from ledger_entries.reason_code ledger_hand_tax_lines.tax_use ledger_lines.qualifier ledger_lines.side ledger_recognition_runs.action ledger_scheduled_reversals.held_reason ledger_scheduled_reversals.state open_item_adopt_yeses.channel open_item_approval_grants.channel open_item_approval_grants.grant_mode open_item_carry_ins.mode open_item_post_dispositions.reason_code open_item_sends.way open_item_target_sources.state own_equipment_moves.kind stock_accounting_outcomes.disposition stock_accounting_outcomes.hold_reason stock_cost_additions.split stock_part_switches.part stock_return_credit_uses.kind stock_tracking_switches.confirmation wear_ways.arithmetic',
  'a digest':
    'bank_imports.file_sha256 bank_reconciliations.statement_digest choice_memory_forgotten.choice_print choice_memory_forgotten.same_print fixed_asset_runs.confirmed_digest ledger_entries.inputs_digest ledger_intercompany_transactions.request_digest ledger_recognition_runs.confirmed_digest open_item_supplied_lines.declaration_digest stock_books_claims.inputs_digest stock_company_moves.request_digest stock_cost_claims.inputs_digest',
  'words, a name, a number or a month for a person':
    'bank_deposits.void_reason bank_imports.back_reason bank_imports.file_name bank_lines.bank_number bank_lines.gone_reason bank_lines.words bank_reconciliation_events.reason bank_statement_lines.description currency_exchanges.memo currency_exchanges.undo_reason fixed_asset_numbers.description fixed_asset_runs.month ledger_scheduled_reversals.last_error open_item_carry_ins.legacy_folded open_item_carry_ins.legacy_number open_item_freed_lines.recorded_by_name open_item_issued_numbers.number open_item_old_numbers.legacy_folded open_item_old_numbers.legacy_number open_item_post_dispositions.not_posted open_item_send_withdrawals.reason open_item_send_withdrawals.recorded_by_name open_item_sends.recorded_by_name open_item_sends.sent_to open_item_void_undos.reason open_item_void_undos.recorded_by_name open_item_voids.reason open_item_voids.recorded_by_name own_equipment_moves.own_number stock_expired_yes.lot stock_expired_yes.reason stock_hold_releases.reason stock_holds.lot stock_holds.reason stock_lot_dates.lot stock_lot_dates.reason wear_ways.label',
  'marks of a posting: jobs, shops and the like':
    'cost_waits.members ledger_dimension_sets.members ledger_recognition_schedule.marks stock_accounting_obligations.marks stock_finish_sources.members stock_finish_sources.origin_members',
  'the words of one yes, used up in the moment it is given':
    'ledger_approval_grants.input open_item_approval_grants.input',
  'named in a yes to older papers, which ends at once when the books would take another account':
    'open_item_adopt_yeses.accounts',
  'the papers a yes was given to': 'open_item_adopt_yeses.groups',
  'goods, hours or records something was made of':
    'cost_hours.hours cost_hours.rates cost_plans.lines open_item_supplied_lines.header_fence open_item_supplied_lines.hold open_item_supplied_lines.sources open_item_supplied_lines.use_fences own_equipment_moves.terms stock_accounting_obligations.moved stock_company_moves.lines stock_cost_additions.gone stock_cost_claims.taken_from',
  'keys of lines, movements or entries':
    'bank_match_proofs.payments ledger_journal_repeat_drafts.line_keys open_item_credited_claims.beside open_item_freed_lines.beside open_item_freed_lines.credits stock_accounting_outcomes.movement_ids',
  'what was found on a line of the bank and shown before a yes, kept as it was':
    'bank_match_proofs.proof',
  'how the file of an account with statements is read; its own key names the account':
    'bank_statement_accounts.layout',
  'accounts an entry of the same act stands on already':
    'currency_month_ends.booked currency_month_ends.turned_back',
  'the history of a statement, whose own key names its account':
    'bank_reconciliation_events.detail',
};
export const BOOKS_WORDS_LISTED: readonly string[] = Object.values(LISTED)
  .flatMap((columns) => columns.split(' '))
  .sort((a, b) => (a < b ? -1 : 1));
