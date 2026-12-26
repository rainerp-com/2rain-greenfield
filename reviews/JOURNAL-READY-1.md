Verdict: ACCEPT
5241522d520235229c42bf0afd5466258e11f6bf

# JOURNAL-READY-1: the code review

Read only; nothing was run. The whole difference from 774fe8f18 was read, and f8f8cfa7e to 5241522d5 line by line. All names and amounts are invented. "0353" is `db/migrations/0353_journal_prepared.sql`.

**Before it is joined:** the record's "Gates" still says "Being filled in" and its status is BUILDING. This verdict is on the code; it does not stand in for those runs.

## The two points of the design read
1. **A tick makes no months long past: cured.** `ledger_repeat_prepare` keeps the month of the yes, worked out by the database from the company's business day; `ledger_repeat_take` refuses a run any earlier month (`ledger.repeatRunEarlier`) and `toPrepare` leaves them out. Rent 2,000.00 set up from six months ago and ticked today: this month by the run, an older one by a press. The test calls the database itself as the run; control `jr1-before-the-yes`.
2. **Held to its draft in the database: cured.** The step guard now fires for every accepted write of a run. For `ledger.repeat` it refuses all of them while the run lists (`standing.onlyLists`); other kinds are asked what they were asked before. The receipt of the header must name the record that was taken, and each line is looked up and must stand on it. ADR-0073 says that accounts, sides and amounts are not compared. A line hung on Bob's draft, another header and a write while listing are each tried and refused; controls `jr1-only-lists`, `jr1-line-on-other-draft`.

## What was asked
- **Only ever a draft.** Change, mark ready, post, archive, void and reverse are tried by the run, before and after it made its draft, with a strict and with a careless signed list: refused by policy, by the guard, or for want of a person's confirmation, which is never signed for a run.
- **Once for each month.** The row (journal, month) is never changed or deleted, so a draft that was archived, or posted and reversed, does not come back. Two workers and a press at one moment, and an answer lost after the commit, give one draft; the later one is told. Row, header and lines are one transaction: a crash leaves all or nothing. The archived and the reversed month follow from the table and are not tried for the run.
- **A person confirms.** The draft is made ready and posted as before. The month's row names whoever ticked it; its column refuses a robot.
- **Closed month.** Asked under the lock on the books row, for the run and for a press.
- **Two companies.** The item, the signed list and the owner's rights are all cut to the one company, also when the owner is at home in both; the other is not even read.
- **Who may say yes.** A person with the rights of the draft. A run and an AI employee are now refused first, by name.
- **Real sign-in.** Closed: the host refuses there and the pages are composed for LOCAL_DEMO only.
- **Lock order.** The run takes 0245's locks (policy epoch, the owner's account, authority, schedule, item), then the key of the journal, the books row, the header, the new lines. From the journal's key on that is the press's own order, and ADR-0094 point 9 holds: company, header, new lines, no existing line. The tick takes the journal's key alone. No opposite order was found.

## Filed (one line each, no round)
- "Set up by ... on" is the day of the database's clock, "from" the company's: a yes at 20:00 on 31 December in Vancouver reads "from December 2026" and "on 1 January 2027".
- Bob ticks again what Tess had ticked: the yes counts from Bob's month, and one she missed stays for a press. Named in the record.
- The limits of the design read stand in the record: a role narrowed to its own journals, and the words after a rollback.
- An empty line before the last `RETURN` of `ledger_repeat_take`.

## Join notes
- **Number.** 278 (5201e4258) now has 0353, 0354 and 0355. ROLE-PDF-1, SOLE-GIVER-1, ONE-SHOP-ROLE-1 and READ-LINK-90-1 each have a 0353 too. This one takes the next free number; 19 controls name the file (11 of its own, six `bm1-*`, two `daily-step-*`).
- **Restated here:** `ledger_repeat_access`, `ledger_repeats`, `ledger_repeat_take`, `standing_step_guard` with its trigger, `standing_receipt_guard`. None of 278, STAGE-BILLS-1 or the four other pieces of 280 restates one of them, so no text is lost by this piece in either direction. It does not touch `staff_member_closed_part`, `staff_part_waits`, `staff_choice_grants` or `contact_version_allowed`.
- **The others of 280, seen on the way:** `staff_part_waits` is restated by ROLE-PDF-1, ONE-SHOP-ROLE-1, READ-LINK-90-1 and STAGE-BILLS-1, `staff_choice_grants` by the first two: one last text of each.
- **STAGE-BILLS-1** (bf8a085d1): child writes of a run now keep the run's authority. Its test that nobody but a person presses the stage runs on the joined tree.
- **Counters made anew:** `CLASSIFIED` (2424 here, 2418 in 278, 2419 to 2423 in the others), tables (364 here, 363 elsewhere), the schema snapshot, `ci.yml`, the shards.
- 279 had no branch `packet/BATCH-279` at the time of reading: compare its functions with the list above.
