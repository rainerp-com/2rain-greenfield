/**
 * TOTALS-RULE-1: what an act notes about limits on its way (which records it
 * holds, what was taken before, what it asks at its end) goes back with its
 * savepoint (`takenSavepoint` in `taken-limits.ts`). Going back by hand leaves
 * the notes standing while PostgreSQL gives up the locks, and two people at
 * once then take the last of a record. Every place that goes back by hand is
 * named here with the reason why no note can be made in between; a new one is
 * red until it uses the helper, or says why it need not.
 */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';

const PROVIDER = 'packages/postgres-provider/src/';

const READS = 'only reads in between, and no record is written';
const APPROVALS = 'only the approvals of a move are used up in between';
const OWN_ACTS =
  'around whole writes, outside any act: each write in it is an act of its own';
const JOBS = 'a job of the platform, which writes its own rows and no record';
/** Each savepoint gone back to by hand: how often, and why it may be. */
const BY_HAND: Readonly<Record<string, readonly [number, string]>> = {
  'booking-capability-executor.ts either_slot': [1, READS],
  'companies-together.ts goods': [1, READS],
  // COMPANY-2: the settings of stock that a company lacks, at a start or a switch.
  'composed-application-runtime.ts company_that_stands': [1, JOBS],
  'document-attachments.ts contact_notices': [1, READS],
  'document-stock-finish.ts stock_finish_read': [1, READS],
  'file-import-return.ts import_return_row': [1, OWN_ACTS],
  'file-text-place.ts files_not_read': [1, READS],
  'inventory-posting-service.ts inventory_posting_write': [
    1,
    'the lines of a posting, which no limit counts',
  ],
  'line-stock-hold.ts saved_line_hold': [
    1,
    'a hold of stock is written, no record',
  ],
  'linked-step-runner.ts linked_step_others': [1, READS],
  'linked-step-runner.ts linked_step_state': [1, READS],
  'linked-step-stock.ts linked_step_moved': [1, READS],
  'module-runtime-interpreter.ts archive_asked': [1, READS],
  'module-runtime-interpreter.ts board_page_read': [1, READS],
  'module-runtime-interpreter.ts calendar_page_read': [1, READS],
  'module-runtime-interpreter.ts linked_move_approval': [1, APPROVALS],
  'module-runtime-interpreter.ts own_move_approval': [1, APPROVALS],
  'module-runtime-interpreter.ts piece_bookings': [1, READS],
  'module-runtime-interpreter.ts work_plan_diary': [1, READS],
  'move-approval-service.ts approval_step_decided': [1, APPROVALS],
  'move-approval-service.ts earlier_steps': [1, APPROVALS],
  'move-approval.ts approval_steps': [1, APPROVALS],
  'odd-source-read.ts some_rules': [1, READS],
  // It asks, on the press's own connection, whether a list is empty; the second
  // names the start of such a statement, to let it through when time is up.
  'ready-before.ts SAVEPOINT': [1, READS],
  'ready-before.ts ready_list': [1, READS],
  'record-import-rehearsal.ts import_source_row': [1, OWN_ACTS],
  'record-merge-carry.ts stock_in_books': [1, READS],
  'record-merge.ts merge_guard': [1, READS],
  'record-merge.ts merge_names': [1, READS],
  'record-writer-transaction.ts record_writer_child': [1, OWN_ACTS],
  'record-writer-transaction.ts record_writer_kernel': [
    1,
    'a posting that fails ends the list it is a part of; one that had nothing to do wrote no record',
  ],
  'request-context.ts held_read': [1, READS],
  'schedules.ts schedule_advance': [1, JOBS],
  'source-explain-run.ts what_changed': [1, READS],
  'step-postings.ts step_booking': [1, READS],
  'workflow-consumer.ts condition_row': [2, JOBS],
  'workflow-consumer.ts date_firing': [2, JOBS],
  'workflow-consumer.ts date_registration': [2, JOBS],
  'workflow-papers.ts paper_file': [
    1,
    'a file is put on the record that was made just before; no limit counts files',
  ],
};

const sources = globSync('{packages,apps}/*/src/**/*.{ts,tsx}')
  .sort()
  .map((file) => [file.replace(PROVIDER, ''), readFileSync(file, 'utf8')]);

test('an act goes back to a savepoint with its notes, or says why it has none', () => {
  const found: Record<string, number> = {};
  for (const [file, source] of sources)
    for (const [, name] of source!.matchAll(
      /ROLLBACK\s+TO\s+(?:SAVEPOINT\s+)?(\$\{\w+\}|\w+)/gu,
    ))
      found[`${file!} ${name!}`] = (found[`${file!} ${name!}`] ?? 0) + 1;
  // The helper itself.
  assert.equal(found['taken-limits.ts ${name}'], 1);
  delete found['taken-limits.ts ${name}'];
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(found).sort(([a], [b]) => (a < b ? -1 : 1)),
    ),
    Object.fromEntries(
      Object.entries(BY_HAND).map(([at, [times]]) => [at, times]),
    ),
  );
});

test('the places where an act goes back and goes on use the helper', () => {
  assert.deepEqual(
    sources
      .flatMap(([file, source]) =>
        [
          ...source!.matchAll(
            /await (takenSavepoint|takenPart)\(\s*client,\s*'(\w+)'/gu,
          ),
        ].map(([, helper, name]) => `${file!} ${helper!} ${name!}`),
      )
      .sort(),
    [
      'file-import-jobs.ts takenSavepoint file_job_back',
      'file-import-jobs.ts takenSavepoint file_job_name',
      'linked-step-runner.ts takenPart linked_move_optional',
      'module-runtime-interpreter.ts takenSavepoint starting_values',
      'record-writer-transaction.ts takenSavepoint record_writer_request',
      'record-writer-transaction.ts takenSavepoint rehearsed_step',
    ],
  );
});
