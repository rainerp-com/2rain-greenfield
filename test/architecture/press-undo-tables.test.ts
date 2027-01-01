/**
 * START-UNDO-1: "nothing has happened with it" is only true while every table
 * that can say otherwise is asked. Each table of the platform that names a
 * record has its answer here; a new one without an answer fails, so that it is
 * asked in `platform.press_touched` or left out for a reason.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

/** A record or a line of one, whatever the column is called; a company or a
 * type alone is none. */
const NAMES_A_RECORD =
  /(?:^|_)(?:record|record_id|line_id|holder_id|held_id|source_id|parent_id|subject_id|sources|target_id)$/u;

const AMOUNTS =
  'a document of amounts, whose Void is no plain action: no press that makes one can be undone';
const POSTED = 'follows a posting or a movement, which is asked';
const AUTOMATION = 'an automation; what it did leaves its own change';
/** Left out, each with its reason. */
const NOT_ASKED: Readonly<Record<string, string>> = {
  agent_trail:
    'the proof of what the assistant did; the change it left is asked',
  agent_trail_ties: 'which change a proof is of, and that change is asked',
  address_geocodes: 'where an address is on the map, worked out by itself',
  bank_account_holders:
    'who may see the lines of an account: where the record is removed nobody does, until it is said of another one',
  bank_line_papers:
    'which line a record proves: a removed record proves none, and its line says that its paper is missing',
  bank_lines:
    'a line that a bank wrote: its key is its own, and names no record',
  bank_statement_lines: 'which of those lines a reconciliation holds',
  bill_clearing_claims: POSTED,
  bill_clearing_settlements: POSTED,
  billing_charge_lines: 'the lines of a charge set, which is asked',
  bulk_job_records:
    'what a change to many records did to each; the change it left on the record is asked',
  older_fill_rows:
    'an expiring selection by revision. A completed edit has its own ordinary change, which is asked',
  communication_admission: 'the setting of a thread, which is asked',
  communication_participants: 'who takes part in a thread, which is asked',
  communication_record: 'a type of the thread table, which is asked',
  outside_feeds:
    'a connection to an outside service; what it fills is a source, and no record',
  outside_takers: 'which source takes rows from outside, and no record',
  confirmation_grants:
    'a yes that was offered; what it did leaves its own change',
  connection_acts:
    'what an app of the company did by itself; the change itself is asked',
  contact_access_events: 'comes with a customer link, which is asked',
  custody_positions:
    'who holds goods, a party of the program itself; its events are asked',
  daily_items: 'a day’s work list; what it did leaves its own change',
  discussion_notice_source: 'comes with a message, which is asked',
  document_email_mailboxes:
    'from which mailbox an email goes, written with the email, which is asked',
  document_match_evaluations: AMOUNTS,
  document_tax_assessments: AMOUNTS,
  document_tax_line_components: AMOUNTS,
  document_tax_line_rules: AMOUNTS,
  document_tax_lines: AMOUNTS,
  document_upload_staging:
    'a file nobody attached yet; an attached one is asked',
  no_bill_yet_takes:
    'which draft was made for something missing; the draft itself is a journal, and is asked',
  erasing_holds:
    'a note that nothing of the record may be erased; it stays on it, also on one that was removed',
  file_import_changes:
    'what stood on a record before a row replaced it; the change itself is asked',
  file_import_records:
    'which file a record came from; what happened with it since is asked',
  file_import_returns: 'an archive, which leaves its own change',
  file_readings:
    'which paper a record was made from; what happened with it since is asked',
  intercompany_bills: AMOUNTS,
  intercompany_parties:
    'which of the own companies a customer or supplier is; a record that was removed stands for none any more',
  inventory_document_grants: 'a yes to a posting; the movement is asked',
  labour_rate_lines: 'the pay of a worker, not of a record that is made',
  ledger_journal_repeat_drafts: POSTED,
  ledger_journal_repeats: POSTED,
  ledger_recognition_credits: POSTED,
  ledger_recognition_reductions: POSTED,
  ledger_recognition_runs: POSTED,
  ledger_recognition_schedule: POSTED,
  line_cost_places:
    'to which section a line’s parts count, written with the line; its changes, its movements and the records it names are asked',
  linked_step_runs:
    'a step leaves its own change or move on the record it acts on',
  list_file_rows:
    'which file for another program it stood in: that file is as it was, and whoever voids the record is told of it',
  open_item_carry_ins: AMOUNTS,
  open_item_credited_claims: AMOUNTS,
  open_item_freed_lines: AMOUNTS,
  open_item_issued_numbers: AMOUNTS,
  open_item_line_accounts: AMOUNTS,
  open_item_old_numbers: AMOUNTS,
  bank_line_totals:
    'what is matched of a line of the bank; such a line is no record',
  bank_reconciliation_matches:
    'names an entry of the books, and a matched one refuses its undo itself (bank.entryMatched)',
  row_makes:
    'what was made from a row: the record leaves its own change, and once it is taken back the make lets its row go',
  open_item_post_dispositions: AMOUNTS,
  open_item_send_withdrawals: AMOUNTS,
  open_item_sends: AMOUNTS,
  open_item_settlements: AMOUNTS,
  open_item_target_sources: AMOUNTS,
  open_item_void_undos: AMOUNTS,
  open_item_voids: AMOUNTS,
  outside_pictures: 'a small copy of a file, made by itself; the file is asked',
  pay_links:
    'where a paper can be paid online: asked for only on a paper that stands in the books, whose undo its posting answers',
  pay_payments: POSTED,
  personal_inbox: 'a notice to a person about something that is asked',
  ready_before_answers:
    'what a press waited for, kept for good with the change it made, which is asked',
  record_codes:
    'the name of a record on a label: it stays on it, also on one that was removed, until a person takes it off',
  record_template_creations:
    'the lines a template brought are lines of the record, which are asked',
  report_papers:
    'every word of a paper is kept with it; when its record goes, the next papers say that nothing is reported any more',
  staff_authentication_audit: 'signing in, not a record',
  staff_record_links: 'the sign-in of a worker, a record of the program itself',
  stock_back_numbers:
    'the number a return was given while it is prepared: the return itself is asked, and without it nobody reads the number',
  stock_clearing_entitlements: POSTED,
  stock_expired_taken: POSTED,
  stock_finishes: POSTED,
  stock_finish_sources: POSTED,
  cost_waits:
    'its record is not put away while something waits (`require_record_archivable`)',
  goods_beyond:
    'its record is not put away while goods used on it stand open (`require_record_archivable`)',
  cost_hours: 'the clocked time is asked',
  own_equipment_moves: POSTED,
  stock_return_credit_uses: POSTED,
  stock_return_credits_due: POSTED,
  supplier_credit_claims: AMOUNTS,
  task_journal_dismissals:
    'a task somebody left unfinished: nothing is done yet',
  task_journals: 'a task somebody left unfinished: nothing is done yet',
  time_entry_revisions: 'the versions of a clock entry, which is asked',
  work_log_records: 'the counter of the work log, which is asked',
  workflow_condition_gaps: AUTOMATION,
  workflow_condition_states: AUTOMATION,
  workflow_date_registrations: AUTOMATION,
  workflow_instances: AUTOMATION,
  workflow_proposals:
    'an act an automation asks a person for: nothing is done yet, a yes leaves its own change, and of a record taken back it is refused',
  workflow_record_waits: 'what an automation looks at while it waits',
};

const lastText = (): string => {
  const files = readdirSync('db/migrations')
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => readFileSync(`db/migrations/${name}`, 'utf8'))
    .filter((sql) => /FUNCTION platform\.press_touched\(/u.test(sql));
  const sql = files.at(-1)!;
  const from = sql.search(/FUNCTION platform\.press_touched\(/u);
  return sql.slice(from, sql.indexOf('END $$;', from));
};

test('every table that names a record is asked what stands on one, or says why not', () => {
  const { columns } = JSON.parse(
    readFileSync('db/schema.snapshot.json', 'utf8'),
  ) as {
    readonly columns: readonly {
      readonly schema: string;
      readonly relation: string;
      readonly column_name: string;
    }[];
  };
  const tables = new Set(
    columns
      .filter(
        ({ schema, column_name }) =>
          schema === 'platform' && NAMES_A_RECORD.test(column_name),
      )
      .map(({ relation }) => relation),
  );
  const asked = new Set(
    [...lastText().matchAll(/platform\.([a-z_]+)/gu)].map((m) => m[1]!),
  );
  assert.deepEqual(
    [...tables].filter((name) => !asked.has(name) && !(name in NOT_ASKED)),
    [],
    'say in press_touched or in NOT_ASKED what a record there means for an undo',
  );
  assert.deepEqual(
    Object.keys(NOT_ASKED).filter(
      (name) => !tables.has(name) || asked.has(name),
    ),
    [],
    'an answer for a table that is asked, or is gone',
  );
});
