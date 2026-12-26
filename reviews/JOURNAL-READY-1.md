Verdict: REVISE
f8f8cfa7e2a7c839f880ef00eb0248d13deff7f5

# JOURNAL-READY-1: design read, with the code that is there

Read only; nothing was run. Base 774fe8f18. All names and amounts are invented. "0353" is `db/migrations/0353_journal_prepared.sql`.

The design is right: the same `make` and `ledger_repeat_take` as the press, two people asked anew for each month, the month taken once under one lock. Two points stop it.

## Blocking

### 1. A tick given today also makes months long past
Rent 2,000.00 on the 1st is set up from January, without the tick. Nobody presses for January to September; those journals were typed by hand. On 20 September Tess ticks "Prepare the draft by itself on its day". Next morning the run makes nine drafts, 18,000.00, dated 1 January to 1 September. Nothing on the page says so before or after the tick. Each month is then "made", so undoing it is nine drafts to archive, and any that is marked ready and posted counts a month twice.

- `ledger_repeat_take` asks only that the day has come (0353:233-234), never when the yes was given. `toPrepare` takes every `due` month (`packages/postgres-provider/src/repeating-journals.ts:413-432`).
- The tests hold this as wanted: `Quiet` is ticked now and `rent(-1)` is made; `Race` makes three older months, `Shut` two (`test/postgres/repeating-journals-run.test.ts`).
- The owner said yes to a draft prepared on its day. The catching up of old months was not asked and stands in no line of the record.

**Cure:** a yes counts from the month in which it is given. Keep that first month on the row of `ledger_journal_repeat_runs`, worked out by the database from the company's business day. `ledger_repeat_take` refuses a run an earlier month; `ledger_repeats` returns it and `toPrepare` leaves earlier months out. They stay under "Ready now" for a press, and the page says from which month the run prepares. Days the run missed after the yes are still caught up. "Rent on the 1st", ticked on the 5th of the same month, still works. One test (ticked in September: only September is made by the run, a press still makes January) and one control on the database's refusal.

### 2. In the database the run is held to its draft only while it carries out an item, and then only by key
ADR-0073:405-414 says the database "refuses every other write of the run, whatever the signed list says". It does not, in two ways. No product path does either today; but the owner's yes is for exactly this one act, and here the signed list holds two general create forms, not a Generate that works out its own figures.

- **a. While it lists.** A run also holds a lease as `occurrence:...` (0245:189-202). Both guards fire only for `item:%` (0255:147-149 and 160-162), and 0353 restates the functions but not the triggers. What is left is 0245:437-446: listed, right company, authority open. "Create a journal draft" is on the list. So under the listing lease the run can write a journal draft of 9,999.00 that nobody ticked, with no month taken and no item; the audit row is accepted. The tests try this only as an item.
- **b. After it took its month.** `standing_receipt_guard` (0353:264-272) compares the operation and the key, not the record. With the keys given out for Rent, the header can be another record than the one taken, and a line of 2,000.00 can be hung on Bob's own open draft "Bonus". Only `make` prevents it.

**Cure:** (a) for a schedule of kind `ledger.repeat`, the step guard also fires under an occurrence lease and refuses every accepted write there: new `WHEN` on the trigger, other kinds as before. (b) The header's receipt must name the draft that was taken (`mutation_result->>'recordId'` = `record_id` of the row), and each line must belong to that draft. If the parent of a line cannot be read at that place, check at commit that the draft taken has as many lines as keys were given out and that no other record got one. Amounts may stay with `make`; then ADR-0073 says so in one sentence. Tests: a create under the listing lease is refused; a line under a given key on another person's draft is refused. One control each (permissions).

## The questions, answered
- **Change, mark ready, post, void, archive:** refused. Not on the list; if listed, change and mark ready end in `standing.otherStep`; post and archive need a person's confirmation, which is never signed for a run. A void or a reversal is another operation and falls under the same guard; the tests do not try one.
- **Closed month, before the books start, account not active, sums that differ:** refused in `ledger_repeat_take`, under the lock on the books row, for the press too.
- **Another company:** `ledger_repeat_may` cuts to the authority's company, and the item must be of that company.
- **Never ticked, tick taken away, figures changed since:** `off` or `changed`, read under the lock the tick and the change also take.
- **Lost right:** the owner's through the authority, the ticking person's through `ledger_repeat_run_state`, both asked inside the write.
- **Twice:** the key (journal, month) and one lock; two runs, or a run and a press, give one draft. The later one is told.
- **Maker and approval:** nothing is lost. An approval bars whoever ASKS for it (`requested_by`, 0300:73-101), never who typed the draft. So if Bob asks, Tess may approve a draft she made by a press today, and the same after her tick. The robot cannot ask: marking ready is refused to it. The month's row names Tess, never the robot.
- **History:** the draft says "Prepared by the daily run for ... Set up by Tess". The list of changes says "Automatic"; the audit row names the robot, for the owner who signed.
- **Design rolled back to one without the part:** nothing is made; the ticks stay and count again when the part comes back. Point 1 then also needs the months between: they are after the yes and are caught up; say so in the record.
- **Real sign-in:** closed. The host refuses there, the pages are composed for LOCAL_DEMO only (`apps/api/src/composition-root.ts`), and no change kind is new. `ledger_repeat_prepare` is granted to the runtime login but no door reaches it there.

## Filed (one line each, no round)
- The form still says "A person makes the draft and posts it" directly above the tick.
- Tess keeps the right to create but her role now sees only her own journals: a press is withheld for her, the run goes on for her tick. Either ask the same or name it in the record as a limit.
- After a rollback the run says "may no longer read every journal"; the reason is that the design has no such part.
- "Change" opens with the box ticked when Tess had ticked it: Bob, saving another amount, becomes the one who asked. Right, but the form could say so.
- `ledger_repeat_take` does not ask whether the design has the part; only the code does (as in 0310).
- A schedule of another kind whose owner signs "create a journal draft" is as free as before this packet (0255); nothing sets one up.
- Record: name `NORTH_STAR_PREPARE_BILLS` as the switch that now also starts the journals in the demo.

## Join notes
- **Number:** BATCH-278 (bdddf5a87) has `0353_link_rests.sql`. This one takes the next free number; eight older controls (six BOOKS-MONTH-1, two DAILY-STEP) and its own name the file.
- **STAGE-BILLS-1** has `0348_stage_bills.sql` on an older base and restates `staff_member_closed_part` and `staff_part_waits` from 0347: they must start from the last texts (0352) or the rows of 277 are lost without a conflict. This packet restates neither.
- Functions restated here: `ledger_repeat_access`, `ledger_repeats`, `ledger_repeat_take`, `standing_step_guard`, `standing_receipt_guard`. Neither 278 nor STAGE-BILLS-1 restates one of them. A later text of 0310 or 0255 must start from this one.
- `issueRecordWriterChildView` now keeps a run's authority in every child write. STAGE-BILLS-1 puts more steps into such transactions: its test that nobody but a person presses the stage must run on the joined tree.
- Counters that clash without a conflict: `CLASSIFIED` 2421 here, 2418 in 278, 2361 in STAGE-BILLS-1; tables 364 here, 363 in 278; the schema snapshot, `ci.yml` and the shard number (postgres-599 is shared with two other files) are made anew.
- This branch starts at 774fe8f18; BATCH-277 is at 6d97a5271 by now.
