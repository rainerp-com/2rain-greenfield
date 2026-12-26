# JOURNAL-READY-1 — A journal that repeats is prepared as a draft on its day

Status: BUILDING (code final; the read of the difference is open)
CI tier: pending full
Branch `packet/JOURNAL-READY-1` from `packet/BATCH-277` 774fe8f18. Critical: permissions, books. Owner's yes, 26 December: "the daily run may prepare a repeating journal as a draft". Nothing wider. No question is open: no new role, permission, ledger role, account or tax rule.

## What a person gets
- **A tick**, "Prepare the draft by itself on its day": on "Repeat this journal", on "Change", and alone on the journal's own page. Off until ticked. It counts from the month it is given in; a month before that stays under "Ready now" for a press, and the page says from which month the run prepares. Days the run missed after the yes are caught up.
- **On its day the draft stands there**, the very one the press makes. It says "Prepared by the daily run for January 2027. Set up by Tom Example". A person marks it ready and posts it.
- **What waits, and why:** a closed month, an account that is not active, sums that differ. And why the run stands still: no owner's permission, an owner stopped it, whoever ticked it may not make drafts here any more.

## The figures the tests hold
| Rent 2,000.00 on the 1st | Result |
| --- | --- |
| Ticked; the run once, twice; two workers and a press at one moment; an answer lost after the commit | one draft for each month |
| Never ticked | nothing |
| Set up from six months ago, ticked today | this month by the run; an older one by a press |
| Closed month; account 6100 not active; 2,000.01 against 2,000.00 | nothing made, by the run or a press; named on the page; put right, it is made |
| The tick taken away; or 2,000.00 becomes 2,200.00 and nobody ticks again | nothing; "it was changed since somebody asked for that" |
| Whoever ticked it loses the right, before the list or between list and draft | nothing, said by name; somebody else ticks: made |
| A run for one company, its owner at home in both | nothing in the other, not even read |
| The run changes, marks ready, posts, archives, voids, reverses; writes a journal of its own; hangs a line on Bob's draft; writes while it lists | refused, also when the signed list names it |

## How
- **Reused:** `repeatingJournals.make` and `ledger_repeat_take` (BOOKS-MONTH-1), the daily run with its schedule, items, leases and the owner's signed authority (DAILY-STEP, REPEAT-BILL-1). One more kind of work, `ledger.repeat`, in `repeating-journal-run.ts`. One item is one month; its record is the draft to be made.
- **Two yeses, asked anew for each draft:** the owner who signed the authority of the company's run, and whoever ticked the journal.
- **Migration 0353.** One table, `ledger_journal_repeat_runs` (who said yes or no, when, to which version, from which month). `ledger_repeat_prepare` is new. Stated again: `ledger_repeat_access`, `ledger_repeat_take`, `ledger_repeats` (0310), `standing_step_guard`, `standing_receipt_guard` (0255), and the trigger of the first guard, which now also fires while a run lists.
- **Held to the draft by the database:** the header under the item's key and as the record that was taken; each line under a key given out with the month and on that record. The month's row names who ticked; its column still refuses a robot.
- `issueRecordWriterChildView` keeps a run's authority for the rows of its own transaction; it lost it, so a run could write no second row. ADR-0073 has one paragraph.
- A press is refused too, before it makes anything, when an account is not active or the sums differ.

## Real sign-in
Closed as it is. This adds the kind `ledger.repeat` to the closed daily run, and the tick to pages composed for the local demo only. No change kind is new, so `staff_member_closed_part` keeps its text. In the demo `NORTH_STAR_PREPARE_BILLS=on` now starts the journals beside the bills. An owner's signature has no page there, as for the bills: only a test gives it, so in the demo the tick says that no owner has given the run their permission yet.

## Review
Design read of f8f8cfa7e (`origin/claude/review-JOURNAL-READY-1`): REVISE, two points, both done as ruled: a yes counts from its own month; the run writes nothing while it lists, and its header and lines only on the draft it took. Voids and reversals are tried. The form says who asks when it is saved with the tick.

## Controls (`test/evidence/JOURNAL-READY-1.expected-red.json`)
11, each red for its reason and green again: `jr1-tick-taken-away`, `jr1-other-figures`, `jr1-right-lost`, `jr1-only-this-draft`, `jr1-nothing-without-a-month`, `jr1-other-company`, `jr1-account-not-active`, `jr1-sums-differ`, `jr1-before-the-yes`, `jr1-only-lists`, `jr1-line-on-other-draft`. Eight older ones point at 0353 and were run red and restored: six `bm1-*` (month-made-before, closed-month-made, month-before-its-day, figures-nobody-read, other-company-journal, repeat-without-right), `daily-step-own-step`, `daily-step-one-lease-one-request`. None deleted.

## Gates (Node 22.22.2, PostgreSQL 16 in the sandbox)
Being filled in: the last unit files are still running.

## Not verified
Full CI, Docker, the production image, a real sign-in, and the time the run takes for a journal of 100 lines.

## Decisions and limits, one line each
- A yes that is given again on a change counts from that month: a month missed before it stays for a press.
- While the design is rolled back to one without the part nothing is made; when it comes back, the months between are after the yes and are caught up.
- A stop leaves the tick as it is: it takes months away and changes no figure.
- A right that comes back to whoever ticked it counts again; an owner's permission that ended does not (ADR-0073).
- What the lines say is not compared by the database: `make` writes them from what `ledger_repeat_take` gave it.

## Filed
- Whoever ticked it and now sees only their own journals is refused a press, while the run goes on for their tick.
- After a rollback the run's own words say "may no longer read every journal"; the design has no such part.

## For the join
0353 is also a number of BATCH-278: take the next free one; the 11 controls and the eight older ones name the file. **STAGE-BILLS-1** meets this only in `surface-runtime.ts`, on other pages, and in the child requests of a run's transaction: its test that nobody but a person presses the stage must run on the joined tree. Make the snapshot, shards and counters anew.

## Test it yourself
1. Local demo, Customize, "Monthly books": add "Journals that repeat". Approve, publish.
2. Open a journal of two lines, 2,000.00 each, "Repeat this journal", from this month, tick "Prepare the draft by itself on its day", save. The page says from which month and who asked.
3. "Change or stop": take the tick away and give it again. `test/postgres/repeating-journals-run.test.ts` shows the run itself.
```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "JOURNAL-READY-1", "base": "774fe8f18a90cbc396de35dffc98977f2940fbd1", "head": "f6e84e134cb5788ec09c0efff3b14667a137834c", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/component-registry.ts", "apps/web/src/monthly-books.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0353_journal_prepared.sql", "db/schema.snapshot.json", "docs/decisions/ADR-0073-workflow-isolate-and-authority.md", "docs/execution/packets/JOURNAL-READY-1.md", "packages/canonical-model/src/monthly-books.ts", "packages/postgres-provider/src/daily-items.ts", "packages/postgres-provider/src/prepared-bills.ts", "packages/postgres-provider/src/repeating-journal-run.ts", "packages/postgres-provider/src/repeating-journals.ts", "packages/runtime/src/daily-work.ts", "packages/runtime/src/request-runtime-view.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/tenant-completeness.manifest.json", "test/evidence/BOOKS-MONTH-1.expected-red.json", "test/evidence/DAILY-STEP.expected-red.json", "test/evidence/JOURNAL-READY-1.expected-red.json", "test/evidence/REPEAT-BILL-1.expected-red.json", "test/helpers/repeating-journal-run.ts", "test/postgres/repeating-journals-run.test.ts", "test/postgres/standing-authority.test.ts", "test/unit/calendar-recurrence.test.ts", "test/unit/daily-work.test.ts", "test/unit/learn-tour.test.ts", "test/unit/merge-points-at.test.ts", "test/unit/monthly-books.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/repeating-journal-run.ts", "name": "repeatingJournalsWork"}, {"path": "packages/postgres-provider/src/repeating-journal-run.ts", "name": "setUpRepeatingJournals"}, {"path": "packages/postgres-provider/src/repeating-journals.ts", "name": "repeatDraftId"}, {"path": "packages/postgres-provider/src/daily-items.ts", "name": "setUpDailyRun"}, {"path": "packages/canonical-model/src/monthly-books.ts", "name": "repeatTrouble"}]}
```
