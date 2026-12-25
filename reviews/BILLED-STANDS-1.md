Verdict: ACCEPT
d9720b50858b8306325480d8e59479b7f5f6deab

# Round 5
The difference 6a698a30b..d9720b508, by reading; no suite was run. The blocking point of round 4 is done. Nothing blocking is left; two sentences for the record are named below and ride the joined batch.

## The blocking point of round 4: DONE
billed-stands.ts, `restOf`, the filter `open`: a line of a belonging record of which nothing is billed counts only where the stage is not cancelled, not marked Blocked, and is named by a button of the agreed price (`at?.includes(state)`) or marked Success. In PROOF-2's section, whose button names In work and Done:
- North 8,000.00 and South 2,000.00 billed in full, Extra 700.00 in Declined (Blocked, with "Ask again"): not counted. Nothing is asked and the project closes.
- Extra in Waiting (neither named nor Success): not counted.
- Extra in Approved (Success), nothing billed: "CAD 700.00 of Whole Extra" is asked for.
The new test in billed-stands.test.ts goes through all three with these amounts, and the last press closes the project.

## RULE J
- No design gains a refusal: the new filter only takes away from the old one, line by line. The record's own lines, the lines billed in part, `isFinished` for the moves and the locks are untouched.
- Refusals lost against round 4: only of belonging records in a stage the design says nothing about (no mark, not named by the button; also where the button names no stages), and in a Blocked one. Before this packet none of them was refused either, so live work loses nothing.

## Words: DONE
"stays billed" and "stay billed" (billed-moves.ts, `stays`), with both tests; no "stays owed" is left in these sentences. The record names 150.00 and 32.00: asked on the page, refused on a board, by a step and by an automation; and which stages of a belonging record count.

## Tests and controls
Nothing is weaker: the two changed expectations follow the new words only. All 675 controls on the files this packet touches match exactly once, the new one too; its message and its test's name stand once in the test.

## Left, words only
1. The record: a section in an unmarked stage that the button does not name, for example "Finished" without the mark Success, with 2,000.00 of which nothing is billed, beside another section that is billed. The project closes and this amount is neither asked for nor told. Right not to refuse it (RULE J); say it under "Not held, listed", with the cure: mark the stage Success or name it in the button.
2. The record: two buttons that bill the same line in shares from two amount fields were not checked (round 4); such a line might be named twice.

## For the join of batch 271
As in round 4. MAKE 37 of PROOF-2 (`closedWhenBilled`) should now go through, by reading; run it at the joined tip.

# Round 4
Round 4 was read at 6a698a30b1e403734ddabddff9541f8d8f698534 (REVISE).
The difference 27aa63844..6a698a30b, by reading; no suite was run. The stage rules were called as pure functions in a scratch copy. 6a698a30b is 551d24dac plus one commit to the controls. The open point of round 3 is done for the record that is moved, and done wrongly for what belongs to it: one new blocking point, with a small repair.

## The open point of round 3
An agreed line of which nothing is billed is named, with its amount (billed-stands.ts, `restOf`): DONE for the lines of the record itself.
- 8,000.00 at 40 % leaves 4,800.00, beside 2,000.00 at nothing: two lines, 6,800.00.
- 150.00 billed in full beside 32.00 at nothing: 32.00.
- A line at 0.00 is left out (`> 0`).
- 800.00 of 2,000.00 billed and 200.00 of it credited: 1,200.00. Right: a credit gives no share back.
- Nothing billed at all: only told, and it closes. Also when the only bill is credited in full.
- A list whose lines are costs: never named, `agreedLines` takes only what a button bills in shares.
- A line billed whole before it was billed in shares: left out, by `open_item_billed_whole` (the runtime may call it; it reads one company).

## Blocking
**1. An extra that the customer declined is asked for as "not billed yet".** billed-stands.ts, `restOf`, the filter `open`: a line of a record that BELONGS to the moved one counts when its stage is not cancelled and `isFinished(book, state)`. `isFinished` is not "taken up": without a mark it is true for every stage after which only a way back comes, and it does not look at the mark Blocked. `isCancelled` does not help: a Blocked stage with a way back is not called off.
- PROOF-2's own section: "Declined" is marked Blocked and has "Ask again" back to Waiting. Calculated with the code of this SHA: cancelled false, finished true, so it counts.
- PROOF-2's own row "37 a job closes when everything is billed or dropped" (`closedWhenBilled`): North 8,000.00 and South 2,000.00 billed in full, Extra 700.00 approved, then dropped. The project comes to 10,000.00, all of it billed. Close now refuses with "Not billed yet: CAD 700.00 of Extra (0 % is billed)". By reading, that test turns red at this SHA; at round 3 the press went through.
- On the page the person must write why 700.00 "will never be billed", though nobody owes it, and it is kept in the history as an amount given up. A board, a step, the assistant and an automation are refused. The design says plainly, with its mark, that the extra was not taken up: this is against RULE J, and against the comment above the function ("an offer that nobody took up is owed by nobody").
- The same for an end "Declined" without a mark and without a way out: finished true. There the design says nothing, so nothing may be asked.
- Also `!at` in the same filter: a button that names no stages makes a belonging record count in EVERY stage that is not cancelled, a waiting offer and "Declined" with a way back too.
- Repair, in that filter only: a line of a belonging record counts where its stage is not cancelled, not marked Blocked, and is either NAMED by a button of the agreed price (`at?.includes(state)`) or marked Success (`book.means(state, 'success')`). `isFinished` stays as it is for the moves. Approved, Done and Billed of PROOF-2 still count, Waiting and Declined do not.
- Tests: the three amounts above, closing with no question; the same with 700.00 left Approved in a design that lets the project close: 700.00 is named. One control that takes the test for the stage away. No test at this SHA has a belonging record at nothing, which is why the suites are green. Run PROOF-2's file on `claude/wip-BILLED-STANDS-1-proof2` with this tip merged in; it was last merged before round 3.

## Smaller points of round 3
1. parts-out.ts, `line.share` alone: DONE. 150.00 credited in full closes; an ordinary void is still refused. Test.
2. The approver's sentence: DONE ("stays, but can no longer be issued"). Test.
3. Cancel with a bill on records that only link to it: DONE, told and not refused, three bills and "N more" at most, under the reader's own rights. Test with the loaner.
4. Automations are not told: DONE, claim 7 of the record.

## Small, not blocking
1. billed-moves.ts, `stays`: "and stays owed" is also said of a bill that is paid, for example an old paid repair of a machine that is retired. "and stays billed" is true for both.
2. The record, "Work that is live today and can now be stopped", does not name the new case: a job with one agreed line billed and another at nothing (150.00 and 32.00) is now asked at Close, and refused on a board, by a step and by an automation. Before, it closed.

## Tests and controls
Nothing is weaker. The changed unit expectation (`closes` is told too) follows the new rule. All 674 controls on the files this packet touches match exactly once. The one new control and the three changed ones name texts that stand in the tests.

## New faults looked for and not found
Another company, wider rights (a list of the lines and of the bills must be open), locks, removed lines and records, the yes for figures that changed since: right. Not checked: two buttons that bill the same line in shares from two different amount fields; if a design may have that, such a line would be named twice.

## For the join of batch 271
- No migration and no reader here, so nothing to renumber beside 0313 and 231.
- Shared with SECTIONS-ONE-BILL-1: docgen-bill.ts, module-runtime-interpreter.ts, supplied-line-words.ts, runtime/src/bill-stages.ts and the `proof2-*` helpers. Ask `pressStop` for each section; name a refused section and bill the others.
- Its `cancelledStagesOf` and migration 0308 use the narrower "cancelled" (`isCancelledEnd`), this packet the wider `isCalledOff` (also a stage that only cancelling actions lead to, with a way back). Decide on one, or say in the record where they differ.
- Shared with DROP-SHIP-1: module-runtime-interpreter.ts, record-changes-read.ts, semantic-operation-gateway.ts. With SMALL-GAPS-271: surface-composition.ts, surface-runtime.ts, module-runtime-interpreter.ts, record-changes-read.ts.
- In open-item-capability-executor.ts the batch adds the opening bill (`carryIn`) beside `#void` and Issue: keep both checks of this packet, and the check in Void before the lines are released.
- Run PROOF-2's MAKE and REPAIR files at the joined tip: MAKE 37 is the one that shows the blocking point.

# Round 3
Round 3 was read at 27aa6384477aaf2b8a52197c3d44a34ca882bd9c (REVISE).
The difference 4b2981428..27aa63847, by reading; no suite was run. 27aa63847 is 0b0429140 plus the record. The points of round 2 are done. One thing is blocking. It is not new in this round: I missed it in rounds 1 and 2.

## The open points of round 2
1. "Parts are billed" beside an agreed price: DONE (parts-out.ts, line 150 on). 150.00 agreed, 54.00 of parts: nothing issued, refused; 60.00 on a draft, refused; 60.00 issued, the parts are covered and Close asks for 90.00; that bill void, refused again; 150.00 issued, closes. The review page says the same words before the press. Test and control.
2. What is let go is said: DONE (`toldMove`, `toldBefore`, asked in `previewMoveWarnings`). 800.00 of 2,000.00: "Not billed yet: CAD 1,200.00 of South (40 % is billed)". Back to a quote: "Issued bill B-... stands on this record ... and stays owed". The page, the board, the assistant and an approver read it, a linked step's record too; nothing is refused. Without the right to bills there is neither number nor amount. The approver of the design reads which mark decides.
3. `billStagesOf` means the same as the button: DONE; the approver, the forms and the customer merge follow it.
4. A draft from before the agreed price: DONE. Its button stays until its lines are off, and bills nothing new; clicked.
5. 50,000 claims: DONE, 110 to 143 ms against 127 to 193 ms with few.

## Blocking
**1. An agreed price of which NOTHING is billed is not in "Not billed yet", neither asked nor told.** billed-stands.ts, `restOf` (line 449), starts from the shares that were issued. An agreed line without one does not exist for it. So the question names too little, and the amount kept in the history is too low.
- Repair of the lane's own fixture: agreed 150.00, billed in full; an extra of 32.00 added as "a line of its own beside that price", which is the way the refusal itself advises. Nobody presses the button for it. Close: `restOf` is empty, nothing is asked. Closed has "Open again", so the ordinary warning (`moveBillStopWarning` speaks only at a dead end) is silent too. 32.00 is lost without a word.
- One job with North 8,000.00 at 40 % and South 2,000.00 at nothing: the page says "Not billed yet: CAD 4,800.00 of North". 6,800.00 is not billed. The person says yes to the wrong figure, and it is kept.
- PROOF-2's section: Done, "All billed", nothing issued at all of 2,000.00. It becomes Billed in silence, because "Bill again" leads back. At 40 % the same press asks.
- With the repair of point 1 above: the first line of 150.00 issued covers the parts, and a second agreed line of 2,000.00 is not named at Close.
- Repair: give `restOf` also the live agreed lines above zero of the same records (`agreedLines`) that have no issued share, as "0 % is billed". Where something of the record or of what belongs to it is billed, they are part of the same question and of `seen`. Where nothing at all is billed, only tell it (as in `toldBefore`), so that no automation or board that closes unbilled work today is refused. A line at 0.00 is not named. Tests: 150.00 and 32.00; 8,000.00 and 2,000.00 says 6,800.00 in two lines; a section with nothing billed is told of and goes. One control.

## Smaller points
1. parts-out.ts, line 162, `line.share && line.stands`: a bill of 150.00 that is credited in full as goodwill, or void with "not billed again" (MONEY-ASKS-1), does not stand. Close is refused with "Press “Bill agreed price” and issue the invoice first", but a credit gives no share back (EVERY-LINKED-1, claim 9) and a kept claim neither, so that button bills nothing. Round 2 asked for "issued and stands"; that was too strict. An issued share that keeps its claim is enough: `line.share` alone. After an ordinary void the claim is released, and the test for a void bill stays as it is. Do it together with the blocking point; add the credited case.
2. customization/bill-stage-words.ts, line 169, tells the approver "A draft made before stays". It stays, but it can no longer be issued. Say so.
3. A project whose rule is content without a section is cancelled while a section has 3,200.00 issued: rightly not refused, but nothing is said. Name it in the record, or say it on the page.
4. The record: automations and steps nobody watches read none of these sentences.

## New faults looked for and not found
No second bill and no issued paper changed; undo by void, credit and reopening as before; the locks of the writes are untouched and the new reads hold nothing; one company only; no wider right; no new refusal by a guess.

## Tests and controls
No test was made weaker. 23 own controls; all 390 controls on the files touched in this round match their text exactly once. `bst-machine-held-by-old-bills` was re-pointed to "retire", the only one of the three actions that turns red without the filter now. New: `bst-agreed-price-only-typed`, `bst-let-go-in-silence`.

# Round 2
Round 2 was read at 4b298142803baf6d1de36e003f20ac168022fdf8 (REVISE).

The difference f134ce203..4b2981428, by reading; no suite was run. `billedMove` was called again in a scratch copy (called). The six blocking points of round 1 are repaired where they were found, and no new refusal is wrong. Two things are left: one of the repairs lets unbilled work go against the owner's own rule, and what the packet now lets through passes in silence. Both repairs are small.

## The six points
1. Machine and customer: gone. Only a link of which the rule needs at least one, or `whileLinked`; the customer of the bills never. Lend, give back and retire tested after a billed 150.00.
2. Order of stages: gone. The five designs, with and without marks, in a unit table; called again with others (a hire back from Returned to Out, a pause at the first stage): free. What is still held is plain: unfinished work, to a stage every way goes through.
3. Live work: gone in all three places; 8,000.00 with a rule that lists one stage; the only finished one is held.
4. Draft, Cancel, Issue: gone, also for clocked time and without stages; the state is read FOR SHARE before the work is asked for, both races tested. Credit notes store neither fence nor hold, so a credit for a cancelled job is still issued. Cancel warns of the draft.
5. Fixed price with parts: closes. See blocking 1.
6. Rights: one list of each kind of bill that holds the shares. Tested with 1,200.00.

## Blocking
**1. "Parts are billed" is switched off as soon as an agreed price is typed, also when nothing at all is billed.** parts-out.ts, `covered` (about line 134), asks only whether a line with an agreed amount above zero exists.
- An owner's rule: "Close waits until its parts are billed". Order at 150.00 agreed, parts of 54.00 shipped, nothing billed. Before this packet Close was refused with 54.00. Now it is accepted: no share exists, so `restOf` finds nothing to ask (it starts from issued shares), and the parts count as covered. 150.00 is never billed, against a rule the company wrote. The ordinary warning before Confirm speaks only where no action leads back from Closed, and never on a board, by the assistant, a step or a workflow.
- The new test issues the 150.00 first, so it does not see it.
- Repair: covered only when a share of the agreed price is issued and stands (then the rest is asked for by claim 2). Else the condition stays unmet and says "bill the agreed price first" with that button, not the parts' button. Test: 150.00 agreed and nothing billed is refused; 40 % asks; 100 % closes; and the same after the only bill is voided.

**2. What is now let through is told to nobody.** RULE J says a guess refuses nothing. It does not say that a known amount passes without a word, and `restAsked` answers `none` before it looks (billed-stands.ts, `billedMove(own, move) !== 'closes'`).
- Part, Work, Closed, with "Open again", no marks (called: null). 800.00 of 2,000.00 is billed, Close: no question. `moveBillStopWarning` says nothing either: it speaks only when `billStop(to)` is a dead end, and "Open again" makes it none. MAKE 37 is back for every design without a success mark.
- Quote, Agreed, Closed, with "Back to quote", no "in progress" mark (called: null, also with Closed marked success): 3,200.00 is issued, the job is a quote again, and nothing is said (MAKE 39).
- Repair, no refusal and no question: on the review page before the yes, beside the other warnings, the same figures as one sentence, "Not billed yet: CAD 1,200.00 of South (40 % is billed)" for any move into a stage where the agreed price is not billed, and "Issued bill B-000004 stands on this record" for a move to the first stage; "You can still confirm", under the same rights. The approver who reads the stages should also be told that the marks "in progress" and "success" decide this. A test for each with the amount.

## Smaller points
1. `billStop` now counts a stage that only cancelling actions lead to as cancelled, also with a way back; `billStagesOf` (canonical-model/bill-stages.ts, line 93) still asks `isCancelledEnd`. The approver, the billing forms and a customer merge (record-merge-owed.ts, line 191) therefore call a stage billed in which the button bills nothing. Use `isCalledOff` in both, and name in the record that a button without stages stops billing there (a cancellation fee in "Cancelled" with "Bring back").
2. Work on a draft from before the agreed price: the record says "pressing the button takes the draft's lines off", but beside an agreed price that button is not on the page. A draft of 54.00 is issued beside 150.00. Leave the button there while it has lines on a draft, or say that they are removed by hand.
3. The read by the record's own lines and the index on `sources` is right, but the 50,000 claims asked for are not measured; write the figure.
4. An unfinished job archived with 50.00 issued, engine moves, and a purchase order with a supplier's bill are named now; so is rent on a cancelled order.
5. All nine smaller points of round 1 are otherwise done: words of the ways out, the record's name at Issue, relinking with test and control, credit advised only where it exists.

## Controls
All 21 match their text exactly once; the re-pointed ones of BILL-LINES-STAGE-1 and INVOICE-WORDS-1 too. Add one for blocking 1.

## For the join
As in round 1. Also: `held`, `beside` and the withdrawal in docgen-bill.ts meet SECTIONS-ONE-BILL-1; Cancel's warning about drafts and Issue's new refusal meet LOOSE-ENDS-271 (docgen-time.ts).

# Round 1 (at f134ce20346926ad2c0d2e6aca43546dffd51406, REVISE)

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
