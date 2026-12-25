// BATCH-249F (J3): a journal status without a refusal reason -- a row shape
// that does not carry it, or an undefined value -- is never read as refused.
// Read as refused, it would be offered for automatic dismissal and stop
// blocking a new Task while its step may still be running.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  renderTaskJournals,
  type TaskJournalNotice,
} from '../../apps/web/src/surface-composition.js';
import {
  journalStatus,
  type TaskJournalStatusRow,
} from '../../packages/postgres-provider/src/task-journal.js';

const row: TaskJournalStatusRow = {
  journal_id: '00000000-0000-4000-8000-000000000001',
  action_id: 'northstar.app:action.counter_sale_paid',
  task_label: 'Counter sale: take payment',
  starter_name: 'Starter',
  started_by_me: true,
  started_at: '2026-12-20T16:00:00Z',
  release_id: 'release',
  fence: '1',
  run_labels: ['mark', 'ship'],
  next_run: 1,
  run_count: 2,
  uncertain: true,
  started: true,
  running: false,
};

test('the status mapper reads a missing or non-text refused_reason as not refused', () => {
  assert.equal(journalStatus(row).refusedReason, null);
  assert.equal(
    journalStatus({
      ...row,
      refused_reason: undefined,
    } as unknown as TaskJournalStatusRow).refusedReason,
    null,
  );
  assert.equal(
    journalStatus({ ...row, refused_reason: null }).refusedReason,
    null,
  );
  assert.equal(
    journalStatus({ ...row, refused_reason: 'Refused.' }).refusedReason,
    'Refused.',
  );
});

const notice = (refusedReason: unknown): TaskJournalNotice =>
  ({
    journalId: row.journal_id,
    actionId: row.action_id,
    label: row.task_label,
    starterName: 'Starter',
    startedByMe: true,
    startedAt: new Date('2026-12-20T16:00:00Z'),
    moved: false,
    done: ['mark'],
    remaining: ['ship'],
    uncertain: true,
    started: true,
    running: false,
    ...(refusedReason === 'absent' ? {} : { refusedReason }),
  }) as TaskJournalNotice;

test('the record page treats a missing refusal reason as not refused', () => {
  for (const value of ['absent', undefined, null]) {
    const html = renderTaskJournals([notice(value)], '/x', false);
    assert.doesNotMatch(html, /data-task-journal-refused/u, String(value));
    assert.doesNotMatch(html, /was refused/u, String(value));
    assert.match(html, /may already be done/u, String(value));
  }
  const refused = renderTaskJournals([notice('Refused.')], '/x', false);
  assert.match(refused, /data-task-journal-refused/u);
  assert.match(refused, /was refused at ship: Refused\./u);
});
