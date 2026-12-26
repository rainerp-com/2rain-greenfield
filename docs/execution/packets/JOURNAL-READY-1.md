# JOURNAL-READY-1 — A journal that repeats is prepared as a draft on its day

Status: BUILDING
CI tier: pending full
Branch `packet/JOURNAL-READY-1` from `packet/BATCH-277` 774fe8f18. Critical: permissions, books. Owner's yes, 26 December: "the daily run may prepare a repeating journal as a draft". Nothing wider. No question is open: no new role, permission, ledger role, account or tax rule.

## Exists and is reused
- BOOKS-MONTH-1: `repeatingJournals.make` and `ledger_repeat_take`: one row for each (journal, month) and its draft in one transaction. The press and the run go through the same function.
- DAILY-STEP and REPEAT-BILL-1: schedule, items, leases, the owner's signed standing authority, the demo-only host (`startPreparingBills`). One more kind of work, `ledger.repeat`, in the same host.

## New
- **The answer** "Prepare the draft by itself on its day": on "Repeat this journal", on "Change", and alone on the journal's own page. Off until ticked. One table, `ledger_journal_repeat_runs`: who said yes or no, when, to which version. A change of the figures without a new tick switches it off; a stop does not.
- **The run** (`repeating-journal-run.ts`): lists the ticked months whose day has come and that can be made. An item is one month; its record is the draft to be made.
- **Two yeses.** An owner signs for the daily run of the company, as for the bills. Whoever may make journal drafts ticks a journal. Each month asks both anew: the owner's rights through the authority, and the rights of the person who ticked.
- **The page** says what the run prepared and who set it up, on the list and on the draft; which month waits and why (closed, an account that is not active, sums that differ); and why the run stands still.

## Doors and functions (migration 0353)
| What | Change |
| --- | --- |
| `ledger_repeat_prepare` (new, runtime) | keeps the answer; a person with the rights of the draft only |
| `ledger_repeat_access` (0310) | a run is answered by its authority: the holder's live rights, the signed list, the one company |
| `ledger_repeat_take` (0310) | for everybody: accounts active, sums equal. For a run: its own item, the tick, the rights of who ticked |
| `ledger_repeats` (0310) | the answer, inactive accounts, how the run stands |
| `standing_step_guard`, `standing_receipt_guard` (0255) | an item of `ledger.repeat` writes the draft it took and that draft's lines, each under a key the database gave out; every other item as before |
| `ledger_journal_repeat_drafts` | the item, and the keys of its lines. The maker's column still refuses a robot: it names who ticked |
| `issueRecordWriterChildView` | a row of a run's own transaction keeps the run's authority; it lost it, so it could write nothing |

The robot can do nothing else: change, mark ready, post, void and archive are not on the signed list, and the guards refuse them if they were. Lock order: the run takes 0245's locks first, then the journal, the books, the rows (ADR-0094 point 9).

## Real sign-in
Closed as it is. This adds the kind `ledger.repeat` to the closed daily run, and one tick to pages that are composed for the local demo only. No change kind is added, so `staff_member_closed_part` keeps its text.

## Meets STAGE-BILLS-1
Only in `surface-runtime.ts`, on other pages. Neither touches the other's functions; both take the next migration number.
