# Read of SLICE 2 of STANDING-YES-1 at c7946f4967: the database half

ACCEPT WITH MUSTS. Commit read: c7946f4967 (slice 2, against tree c900c4842a). Reading only; nothing was run.

I found no way for a program, the loop, or two workers to do more than was signed, to do it twice, to do it in another company, or to do it after a confirmed stop. The two musts are a protection that no test reaches, and a signing text that the pages' login can make up.

## MUSTS

**1. The guards on what an act may write are proven by no test.**
Place: `test/postgres/standing-yes-walls.test.ts`, about lines 205 to 224; the guard is `db/migrations/0490_standing_yes.sql`, 337 to 357.
- The test's INSERT into the receipts reads `FROM platform.workflow_proposals` under the pages' login. That login has no SELECT there; the only grant on the table is some columns for the worker (0394, line 78). So the statement ends in "permission denied" before any trigger runs. The assertion accepts `/standing\.otherRequest|permission denied/u`, so it stays green with the guard removed.
- The comment promises "another record", but none is tried.
- Reached by no test in this lineage: the 0490 branches `otherStep`, `otherRequest`, `otherRecord` and `otherField`, and also `notCounted`, `otherFigure` and `otherWords`. The older hits for the first names belong to DAILY-STEP and repeating journals. Only `afterTheCount` is really provoked (`standing-yes-kept.test.ts`, about line 92).
- None of the seven controls on this act (nine in the file) touches `standing_ask_guard`, `standing_yes_kept`, the stop, or the lease.
- Example: an owner signs "fill in Note, 50 a day". Somebody later breaks the field check at 354 to 356, and an act that writes Note also writes a fee of 340.00. Every test and control stays green. The test "any other one waits" is stopped earlier, by `sent<@y.fields` in `take`.
- Smallest cure:
  - Use fixed values in the INSERT (read the row as superuser first) and accept only the guard's own words.
  - Add another operation, another record, another field, and an act done but not counted.
  - Add one control on `standing_ask_guard` and one on `standing_yes_kept`.

**2. The words an owner signs come unchecked from the pages' login.**
Place: 0490, lines 428 to 474 (`standing_yes_prepare`), 64 (only the shape of `words` is asked), 495 to 498 (`standing_yes_terms_of`) and 563 (going on after a stop).
- The label, "program", "mayDo", "fillsInOnly", "whatThatOpens", "leavesAlone", "counted" and "reasonGiven" are all built from `terms.words`. They are never compared with the design.
- Example: whoever holds the pages' login calls `standing_yes_prepare` in an owner's name. The act is "Agree", 200.00 each and 10,000.00 a day; the words are program "Reminders", act "Add a note". The owner reads "Let 'Reminders' do this by itself: Add a note" and signs that agreements are made up to 10,000.00 a day.
- The limits and currency shown are the real ones. The true act stands only as an id inside the raw "signedText".
- Design section 6 says that the page server "cannot sign, widen". The signature exists for exactly this case.
- Smallest cure: let the database take the labels of act, type and fields from the design it already reads there, and the program's name from the workflow or `connection_programs`; or refuse where they differ.
- This touches the other reader's half (pages and words). The missing question is in the database.

## SHOULDS
- **A robot can say "no".** The exchange in `workflow_answerable` (0490, about 653) also opens `workflow_decline_proposal` (0394, line 227), which asks the same question. With a lease, the pages' login can end a proposal as declined for good: no person sees it and the run goes on. `standing_yes_kept` looks only at "done". Cure: refuse whoever is not a person there.
- **Lock order.** `standing_yes_take` reads the "do not touch" field FOR SHARE (692) before it takes run and proposal (695). A person pressing the same proposal locks the other way round, so a deadlock can fall on the person. Ask that field after the take.
- **The count is not the last lock.** `commitConfirmedSteps` asks the totals rules after its work returns (`takenInOneAct`, then `askAct`), so parent records are locked while the counter of the day is held. No limit is passed; a refusal undoes all. But two acts can deadlock, and the design says the counter comes last. Call `askWholeAct()` before `checkAllConstraintsBut` (`standing-yes.ts`, 222), as `record-with-lines.ts` does.
- **"Cannot do 5,000.00 and count 5.00" is stronger than what the database holds.**
  - The guards on receipts and documents hang on the setting `north_star.standing_work`, which the pages' login can blank between two rows.
  - A plain UPDATE of the record after the early constraint check is not seen.
  - That login can write any module row today anyway, so nothing is gained. Say so in section 6, or hang the document guard on the row's executor.
- **Pairs without fields.** For a move, and wherever no field was signed, the pair carries no `fields`, so `otherField` never looks. For a made record the document guard accepts any record of that type except the proposal's own; only the record on the receipt is asked for its link.
- **`standing_yes_crosses`** is asked when preparing and signing, not at `take`. Two owners signing at the same moment can both go live, one filling in the field that the other counts by. Ask it in `take`, or lock the company's stop row when signing.
- **Control `sy1-nothing-without-a-signature`** goes red because the claim looks at an unsigned yes ("1 !== 0"). The act itself would still be refused by `standing_open`. Its claim says more than it shows.
- **After a stop.** A proposal leased at the moment of the stop is written down as "waits" by the real loop (`answerWaiting`) and stays a person's after going on. The signed text says that what waited is done as well. The test uses `runOut` and never writes that reason.
- **`standing_go_on_terms`** shows the stop only to the minute (562). An unused signature for one stop would also fit a second stop in the same minute. Show seconds or more.

## Checked and found right
1. **Counter.**
   - The figure is read from the record, and the day is that of the transaction's start.
   - One row lock under READ COMMITTED puts two acts one after the other.
   - Number and sum hang on company, program, act and type, so signing anew resets nothing.
   - Another currency is refused, or summed apart under its own yes with the number going on.
   - An error after the count undoes everything, and a count without an act is refused.
   - A changed time zone can at most begin another date.
2. **Lease.**
   - Program and person meet on run and proposal under lock.
   - A second claim only moves the token, and the lease is asked again at each audit row and at the count.
   - If the process dies, the lease runs out, is taken three times at most, and then goes to a person.
   - Tenant, environment, company, program, act and type are all joined.
3. **Stop and end.** Both wait for an act under way and are asked in the database. An act that begins after a confirmed stop sees it. Owner and company are asked in the function, and going on needs a consumed signature.
4. **Logins.** All new functions are revoked from PUBLIC and have a fixed search_path; the tables have row security and no grants. The worker has claim, waits and identity, but no take.
5. **Exchanges.** Each stops unless its text is there exactly once, and `preparesMore` stays. The two list functions replaced whole keep their old rights, limits and order.
6. **Holder, program, act.** Seat, right and account are asked under lock at the act. Program digest, act line, contract and the closed list are asked in `take`, under the release pointer.
7. **Ordinary people.** The guards stand behind WHEN clauses, an answered proposal costs one small look, and history pages ask one more query. Without any yes the loop does one look at an index.
8. **The other controls on this act** (currency, one lock, only grows, never, signed program, holder) go red for their own reason, as far as reading shows.

## Not checked
- No test, control, type check or database was run, so lock waits, deadlocks and the reds are concluded from the text.
- No test lets a stop or an end meet an act that is already under way, or tries a process dying between lease and commit. I hold both right from the locks alone.
- What may be signed (`standing_yes_never`, the contract), the pages and the wording: only where they touch the database half.
