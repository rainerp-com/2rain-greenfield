/**
 * CURRENCY-1: every SQL function that reads what is posted, and what it does
 * where a company has entries in more than one currency. A function that is
 * not here fails until somebody says it: that is where two currencies would be
 * added up by the next report. What each of them answers over a company with
 * three currencies is in test/postgres/currency-readers.test.ts.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const READS = /\bledger_(?:lines|balances|told_(?:lines|entries|balances))\b/u;

type Way =
  /** Adds up at home, or in the one currency it is asked for. */
  | 'atHome'
  /** One figure for each currency, or the one currency it is asked for. */
  | 'apart'
  /** Reads single entries, which are in one currency each, or no amount at all. */
  | 'oneEntry'
  /** Meets entries in the currency of the books only: the writer refuses the kinds of
   * account it reads in any other (`currency_line_allowed`, `currency_may_enter`), or, of
   * `ledger_together_goods`, `ledger_companies_together` refused books with another one before. */
  | 'homeOnly';

const READERS: Readonly<Record<Way, string>> = {
  atHome: `
    currency_entry_checked currency_exchange_whole currency_month_end_due
    currency_source_month_ends currency_source_papers ledger_close_findings
    ledger_costs_of
    ledger_file_accounts ledger_file_lines ledger_own_result_lines
    ledger_read_consolidated_trial_balance ledger_read_cost_object_pl ledger_record_pl
    ledger_report_page ledger_result_entries ledger_result_page ledger_source_balances
    ledger_source_lines ledger_statement_page ledger_told_balances
    ledger_told_lines ledger_write_entry`,
  apart: `
    bank_apply_deposit bank_apply_deposit_void bank_apply_match bank_deposit_candidates
    bank_deposit_review bank_figures bank_lines_review bank_match_make
    bank_match_review bank_source_statements bank_open_lines bank_reconciliation_review
    bank_resolve bank_source_not_matched cost_ways_read currency_apply_account
    currency_setup_read intercompany_bill_facts ledger_cash_papers ledger_cash_parts
    ledger_account_open ledger_cash_rows ledger_cash_settled ledger_cash_steps ledger_own_money ledger_read_balances
    ledger_adopts_complete ledger_read_lines ledger_stock_setup_read ledger_holds ledger_stood ledger_opening_left
    ledger_start_held ledger_start_rests stock_finish_lines line_cost_read tax_report_page
    pay_payout_lines pay_source_payouts
    bank_counts_twice bank_paper_part bank_row_hold bank_rows_open no_bill_yet_read
    open_item_ties open_item_typed
    tax_return_currencies tax_return_plan tax_return_review tax_rows_of`,
  oneEntry: `
    bank_difference_planned bank_entry_left bank_match_parts bank_match_undo bank_match_whole bank_shown
    bank_totals_follow currency_paper open_item_post_alone
    bank_reverse_post currency_apply_exchange_void ledger_account_taxes ledger_cash_sound
    ledger_companies_together ledger_entry_balanced ledger_hand_tax_line_agrees
    ledger_intercompany_reverse ledger_mark_copied_before_credits ledger_mark_derived ledger_own_result_entries ledger_plan_mirrors
    ledger_recognition_issue_complete ledger_recognition_review ledger_recognition_run_complete
    ledger_reversal_plan ledger_reversal_review ledger_reversals_overdue ledger_turn_back_plan
    ledger_turn_back_review open_item_credited_roles open_item_mark_credited
    open_item_marked_facts open_item_post open_item_post_base_plan open_item_post_credit_plan
    open_item_target_hold open_item_verify_target posting_rule_entry_text posting_rule_step posting_rule_worth_read
    shared_of_one_company ledger_account_used ledger_bought_things ledger_history_paired
    ledger_opening_back_plan open_item_adopt_count pay_booked_right tax_entries_before
    bank_entry_counts bank_source_papers no_bill_yet_entry`,
  homeOnly: `
    bill_claim_complete bill_clearing_line_links_v1 bill_price_book bill_void_complete bill_void_exact fixed_asset_register
    fixed_asset_review match_posted_source own_equipment_book own_equipment_booked
    ledger_together_goods
    stock_book_difference stock_book_document_v7 stock_books_reconcile
    stock_books_reconcile_additions stock_books_reconcile_movements stock_books_return_part
    stock_books_write stock_company_move_plan stock_cost_sources stock_cost_taken_keep
    stock_cost_undo stock_difference_preview stock_enrol_company stock_finish_company_move
    stock_finish_plan stock_finish_plan_of_parts stock_finish_unbook stock_opening_preview
    supplier_credit_complete supplier_credit_void`,
};

/** The newest text of each function the migrations leave standing. */
const live = (() => {
  const found = new Map<string, string>();
  for (const name of readdirSync('db/migrations').sort())
    for (const [, made, , body, dropped, was, now] of readFileSync(
      `db/migrations/${name}`,
      'utf8',
    ).matchAll(
      /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+([a-z0-9_.]+)\s*\(.*?\bAS\s+(\$[a-z0-9_]*\$)(.*?)\2|DROP\s+FUNCTION\s+(?:IF\s+EXISTS\s+)?([a-z0-9_.]+)|ALTER\s+FUNCTION\s+([a-z0-9_.]+)\s*\([^)]*\)\s*RENAME\s+TO\s+([a-z0-9_]+)/gsu,
    ))
      if (dropped) found.delete(dropped);
      else if (was) {
        found.set(`${was.split('.')[0]!}.${now!}`, found.get(was) ?? '');
        found.delete(was);
      } else found.set(made!, body!);
  return found;
})();
const reading = [...live]
  .filter(([, body]) => READS.test(body))
  .map(([name, body]) => [name.split('.').at(-1)!, body] as const);
const listed = (way: Way) => READERS[way].trim().split(/\s+/u);

test('every function that reads the books says what it does with another currency', () => {
  const said = (Object.keys(READERS) as Way[]).flatMap(listed);
  assert.equal(new Set(said).size, said.length, 'a function is listed twice');
  assert.deepEqual(
    [...new Set(reading.map(([name]) => name))].sort(),
    [...said].sort(),
    'a function that reads the books is new or gone: say in READERS whether it adds up at home, keeps currencies apart, reads single entries, or meets home entries only',
  );
});

test('what adds up asks which currency', () => {
  const without = (way: Way, asked: RegExp) =>
    reading
      .filter(([name, body]) => listed(way).includes(name) && !asked.test(body))
      .map(([name]) => name);
  assert.deepEqual(
    without('atHome', /ledger_told_|\bhome_(?:amount|debit|credit)/u),
    [],
  );
  assert.deepEqual(without('apart', /\bcurrency(?:_code)?\b/u), []);
});

test('a reading that keeps off nested loops is not compiled anew for every call', () => {
  // Where a loop cannot be avoided PostgreSQL then prices the statement so high
  // that it compiles it (JIT): 0.7 s for each call of a sum that takes 0.02 s.
  const { routines } = JSON.parse(
    readFileSync('db/schema.snapshot.json', 'utf8'),
  ) as {
    routines: readonly {
      readonly name: string;
      readonly configuration: readonly string[] | null;
    }[];
  };
  const slow = routines.filter(
    ({ configuration: set }) =>
      set?.includes('enable_nestloop=off') && !set.includes('jit=off'),
  );
  assert.deepEqual(
    slow.map(({ name }) => name),
    [],
    'say SET jit = off beside SET enable_nestloop = off',
  );
});
