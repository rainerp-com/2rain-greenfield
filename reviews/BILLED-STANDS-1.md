Verdict: REVISE
f134ce20346926ad2c0d2e6aca43546dffd51406

Full review of BILLED-STANDS-1 (Critical: money, moves of every record type), own diff 50bda0f31..f134ce203. By reading only: no suite was run. The pure functions `billedMove` and `restsOn` were called in a scratch copy with the designs named below; results marked (called). Files: BM = packages/canonical-model/src/billed-moves.ts, BS = packages/postgres-provider/src/billed-stands.ts.

The core is right: cancelling a job with a live bill, the yes to an unbilled rest, last-first voids, the locks. But the rule decides "belongs", "earlier" and "work is gone" from shapes that ordinary designs share, and so it stops ordinary business with refusals whose way out is to void a correct bill.

## Blocking

**1. A machine or a customer IS held by the bills of its old jobs.** BS `belonging` (about line 206) follows every `linkedHereIn` that refuses, also one with `whenNone: 'allow'`; `boundBy` leaves those out. The record says "A customer, a machine or a place is never held by the jobs that name it".
- Machines: Free (first), In repair. "Give back" waits until every Fix that links here is Closed, or there is none. This design stands in test/unit/record-facts.test.ts ("a machine that goes round") and is accepted by Customize. Fix 12 is closed, billed 150.00 and paid. "Give back" is `turnsBack` (called; also with Free marked success), Fix 12 "belongs" to the machine: refused, "issued bill B-000004 stands ... void it first, or credit it in full". The machine never returns to Free unless 150.00 rightly billed is taken back; every further repair adds a bill.
- Customer account: "Close account" waits until every job is closed. End marked Blocked: `cancels` (called), refused for every invoice ever issued to that customer. Unmarked: `closes` (called), it asks again for each old job that stopped at 40 %, and holds every job of that customer NOWAIT.
- Repair: follow a waited-for link only where at least one is needed (the filter `boundBy` has), beside `whileLinked`. Tests: a machine given back after a billed repair; an account closed with old invoices. Name in the record what a rule that needs at least one still does.

**2. "Earlier" and "last" are read from the shortest way and from marks that are optional.** BM `billedMove`, lines 73 to 100. The marks (`role`) are optional in Customize; the record says "Reopening finished work stays free".
- New, In work, Done; no marks; "Bill once it is Done" (a usual choice). 150.00 issued, the pump rattles, "Reopen" to In work: `turnsBack` (called), refused. Open/Done with no marks and a button without stages: the same. Open/Done with Done marked success and billed once Done: the same (called), because the first stage must also be a billing stage. The unit test "also where nobody marked the stage" marks Done.
- A shortcut: New, In work, Ready, Closed, and New to Closed directly; billed once Ready. 150.00 of 150.00 is issued in Ready; "Close" is `turnsBack` (called), because Closed is one step from the start and Ready two. A job billed in full cannot be closed without voiding its bill.
- New to On hold directly: Ready to On hold is `turnsBack` (called). A billed job cannot be paused.
- The other way round: New, In work, Closed and New to Closed: In work to Closed is null (called). 800.00 of 2,000.00 is billed, the job closes, nobody is asked for the 1,200.00 (MAKE 37 is open again).
- Repair: decide the order without the shortest way. An end (no action leads on from it, other than back) is never earlier, and a move into one that is not cancelled closes. Turning back is only to a stage that every way to the present one goes through; never out of finished work, where finished is the mark or a stage from which only ends or ways back lead; and for finished work do not ask whether the first stage bills. A table of unit cases with the five designs above, each with and without marks.

**3. "Every work order was cancelled" is said while one is finished.** BS `standing` (about line 517) counts a record as live only if it stands in a stage the rule WAITED for, not if it is simply not cancelled. The fixture's rule lists New, In progress and Finished, so no test sees it.
- "Start work" waits until its work orders are Released. WO-1 is cancelled (wrong drawing), WO-2 is Released, then Done. Section agreed at 8,000.00: `any` false, `cancelled` true. The bill button refuses, "every work order record it was started for is cancelled. Make a new one first", and Issue refuses the draft. 8,000.00 of finished work cannot be billed.
- Same cause in `refuseBilledMove`: WO-1 (Released) cannot be cancelled although WO-2 (Done) stands behind the bill. And if the ONLY work order is Done, `!waits.stateIds.includes(state)` skips it: it is cancelled with 3,200.00 billed on it (MAKE 38 again).
- Repair: live is "not cancelled by its own design, and not put away unfinished", in all three places; the waited-for stages decide only which link counts. Tests with a rule that lists one stage only.

**4. Cancel, then Issue: a cancelled job with an issued bill, where the button names no stages.** open-item-capability-executor.ts, about line 3549: Issue asks `workGone` only for a row with `hold`, and nothing asks whether the record is cancelled. A design that names no stages (every button from before the choice, and the default) stores no `hold` (docgen-bill.ts 2143, docgen-time.ts 1265).
- 50.00 on a draft, "Cancel" goes through (a draft holds nothing, rightly), then Issue goes through: 50.00 is owed on a cancelled job. The same for the race: Cancel commits first, Issue waits, then issues. The section of claim 4 the same: 3,200.00. The race test uses "Bill costs" with `billedIn`; the fixture's "Bill time", without stages, is not raced.
- Repair: at Issue ask for the source header of each live row (the fence names it; for time the source itself), not only for `hold`: cancelled by its design, or its work gone. Test the race and claim 4 once with a button without stages.

**5. A fixed-price job with parts can never be closed.** `partsBilled` (JOB-RIGHT-1, open in the real sign-in as part of "Rule on an action") lets a job close only when what its slips took is on an issued invoice; parts-out.ts line 108 counts the button that bills what was taken, and claim 6 now shuts that button beside an agreed price.
- A shop has fixed-price and hourly jobs in one type and the rule on Close. Job at 150.00 agreed, 3 seals (54.00) fitted. 150.00 is issued. Close: "CAD 54.00 is not billed". The parts button: "has an agreed price, nothing is billed beside it". A line of its own does not count as those parts. Cancel is refused as well (billed), and the billed agreed line cannot be removed. There is no way out, and the record does not name it under live work.
- Repair: `partsBilled` takes the parts of a record with an agreed price as covered (the same `agreedPriceOf`), as the close page already does with "not billed yet". Test both kinds of job in one design.

**6. Who may open invoices, but not supplier bills, cannot close work billed in part.** `restReads` uses `billListsOf` (BS about line 760), which is every list of EVERY type with lines: supplier bills and credit notes too, and all must be readable (page and write). The office reads customer invoices and not supplier bills: a job at 40 % answers "you may not see which. Ask someone". False, and nobody but the owner can close it.
- Repair: ask only for the type(s) of the bills that hold these shares, one readable list of each, as `invoiceNamed` does. Test: supplier bills hidden, invoices open, the 1,200.00 is shown.

## Smaller points
1. The way out "credit it in full" is not real for a credit that names no line (the record knows it). A person credits 50.00 in one amount, presses Cancel and reads the same advice; now the bill cannot be voided either before the credit is taken off. Say "credit each of its lines in full", and only where the application has credits by line.
2. The refusal for a last work order names void and credit, not the easy way the test itself uses: make the new work order first.
3. `noWorkIssue` does not say which record: with SECTIONS-ONE-BILL-1 there are several on one bill. Name it for who may read it.
4. "To bill the work itself instead, remove the agreed price" is impossible once a share is issued. And a draft of 54.00 made BEFORE the agreed price is still issued beside 150.00: the record lists only work already billed.
5. Two bills that each hold the later share of the other (section A first on bill 1, B first on bill 2) can neither be voided: name the credit as the other way.
6. Speed: `billedLines` reads by the prefix of a whole TYPE, three times for each type, so it works through every claim the company ever made of that type, with its credits, while the job and what belongs to it are held. Nothing is measured. Measure with 50,000 claims, or narrow the read to the record.
7. Claim 3 says "or linked elsewhere": no test and no control moves a work order to another section. Add both.
8. Name as still open: undoing a hand-over or another move an engine makes at a person's press (`assertRecordStateMove`, where the rule of BILLED-CHARGE-1 stands, is not asked); an UNFINISHED job with 50.00 issued that is archived (the record says "old finished"); a purchase order with a supplier's issued bill. A customer's answer by link is named, and stays a question for the orchestrator.
9. The live-work list lacks 1, 2, 5 and 6 above, and a first deposit or cancellation fee the shop keeps: Cancel asks that it be credited; say how the fee is kept (credit, then a bill by hand).

## Looked at and right
- Under a lock: the record FOR NO KEY UPDATE, what belongs to it NOWAIT, against Issue's FOR SHARE on line and header; "Try again" instead of a deadlock; the yes is compared again under the lock.
- Page, list, board, assistant, workflow, import and steps pass `prepareMutationOnClient`; `kept` is called at the press and at a linked step; only channel UI can carry the yes.
- Lines at 0.00, credits in part and in full by line, void bills with kept claims, credits of unused time and supplier lines hold nothing. Rent billed ahead and a hire ended early: no refusal by itself.
- Voids last first across several records, in the customer's turn. Without the right to bills no number and no amount is told; the history shows the reason only.
- No migration, SQL function, permission or option; company-rule pins unchanged. The fourteen controls each match their text once, and their tests carry the reason they name; I did not run them.

## For the join
- MONEY-ASKS-1: both change `#void` and what is `told` there; keep this check before the lines are released, and its kept lines on a void bill holding nothing.
- SECTIONS-ONE-BILL-1: both change docgen-bill.ts; `pressStop` must be asked for each section, and one refused section must not stop the others silently.
- TAKEN-LINE-1, LOOSE-ENDS-271: the same places in module-runtime-interpreter.ts, surface-runtime.ts, surface-composition.ts, docgen-time.ts.
