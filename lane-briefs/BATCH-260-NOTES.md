# BATCH-260 and BATCH-261, binding notes for both integrators
Numbers: every migration and reader above batch 259's highest; readers merge SILENTLY on equal numbers, and a runtime accepts every rung up to its highest.
**Batch 260 (money, stock, totals), base packet/BATCH-259:** TOTALS-KEPT-1, ONE-DOOR-1, BILL-LINES-STAGE-1, RETURN-CREDIT-1 with BILL-TAKEN-1, INVOICE-WORDS-1 (after it), FREIGHT-COST-1, SERVICE-DUE-1, PART-FOR-JOB-1.
**Batch 261 (who has what, rules, steps), base batch 260:** BOOKING-EDGES-1, GREEN-TAG-1 (after it), FACTS-1 (after that), READ-RIGHT-1, TOTALS-SHOWN-1, STEPS-1.
Each joins only with a JOIN NOW line here.

## TOTALS-KEPT-1 41dcffd8d: ACCEPT (round 1). JOIN NOW (first of 260)
- No migration, no reader. Conflicts only in shared lists; with FACTS-1 also `three-in-one.ts`; with GREEN-TAG-1 and BOOKING-EDGES-1 `compiler.ts` and `module-runtime-interpreter.ts` by hand.
- `capability-inserts.ts` rows that must survive: RETURN-CREDIT-1's `credit: 'generatedTarget'` (else its button blocks every total); FREIGHT-COST-1's two new `none` rows TOGETHER with this packet's narrowed ledger rows (its branch still has the old `unknown` ones).
- ONE-DOOR-1 keeps refreshing stored totals after its shared write. A later packet that moves a stage (EXCHANGE-STAGE-1) declares the move, or a total by stage is silently wrong.
- Add at the join: a test that edits a line of the document being posted (two connections); a merge where the duplicate is a line under a stored total.

## ONE-DOOR-1 d391197d1 (code accepted at ee1b3d1c7, round 1): JOIN NOW, second of 260
- No migration; reader 173 becomes one above 259's highest (a runtime accepts every rung up to its highest).
- Batch 259, HAPPENED-1 and BILL-LINES-STAGE-1: only shared lists and imports conflict.
- When BOOKING-EDGES-1 joins: its step can leave the linked record where it is, or run a different move into the same stage, while the approval binds only the compiled step. On an action that needs an approval those outcomes are REFUSED in words (ruling: refuse; telling and binding them is a later packet). Who keeps the unit goes into `approvalLinkedSteps` AND `approvalStepsReadable`. Its sentence "both are done, or neither" must stay true.
- FACTS-1 and GREEN-TAG-1: a large hand merge around `previewLinkedSteps`: keep their write transaction and warnings, and this packet's `withOwnApproval`; in `surface-runtime.ts` both the warning and the step's text.

## BOOKING-EDGES-1 with MERGE-RECORDS-1 (in 259): `require_record_archivable` must ask `record_holds` in both its places, for the held record AND the holder, only holds that still count; its reason goes at the END of the ranked list; any restatement starts from the merge's body, never from 0088.

## BILL-LINES-STAGE-1 beside RETURN-CREDIT-1 with BILL-TAKEN-1: what merges silently wrong (review on origin/claude/review-BILL-LINES-STAGE-1)
`covered.add(lineId)` must be `unitId`; `sources()` in `unbilled-lines-read.ts` must not take a taken button for clocked time; `billedNow` asks what came back; the ticked stages reach the taken button. After ONE-DOOR-1: run "Cancel and Bill lines at the same moment" again.

## SERVICE-DUE-1 (when its JOIN NOW line comes), rulings for the join
- **With MERGE-RECORDS-1 (in 259), silent today:** finished follow-ups and closed returns stay on the duplicate, so the kept machine loses their hours and reads "not due yet". A merge is REFUSED in words when the duplicate has readings, or finished follow-ups of a due rule, that would not come along; name the rule and the way out (do the service first, or keep the other one). Its lines in `merge-points-at`, with a test: 100 on the kept, 500 on the duplicate.
- **With HAPPENED-1 and GREEN-TAG-1:** a follow-up made by itself asks the same wait as the button, in the same transaction: while one is open no second one is made, and the run says "already open: <record>", as a skip, not a failure. Test it.
- With GREEN-TAG-1: a lower reading in a check opened by a Return refuses the whole Return, in words: one test on one connection.
- After the join list ALL reader numbers once and look for two alike.

## PART-FOR-JOB-1 (when its JOIN NOW line comes), from its review
- `customization-service.ts`: keep both refusal codes and ALL rollback questions, part returns with their `entering` argument included. One side only drops a protection.
- BOOKED-NUMBER-1 (in 259): `booked-stock-read.ts` keeps `places` and `placesOf` on its rebuilt function; `reservation_stock_keep` still allows a hold in the transaction the goods came in with, and a hold that is lowered.
- MERGE-RECORDS-1 (in 259): its closed list gains `lineStock.host.orderedOn` and the "For" link; a live hold or an open order line for the duplicate blocks the merge in words or follows it.
- FREIGHT-COST-1: one test that the record gets its share once.

## INVOICE-WORDS-1 (when its JOIN NOW line comes), from its review
- Surface readers: batch 259's highest is 172, so 169 (and 166 to 168 of RETURN-CREDIT-1 if it comes here) take rungs ABOVE it; its copy of BILL-TAKEN-1's migration is the one of RETURN-CREDIT-1, once.
- `billing-generate.ts`: keep `replacedCharge` AND `chargesFromHandOver`; `surface-composition.ts`: `cautions` AND `earlyNotice`.
- With BILL-LINES-STAGE-1: edited, removed and header reasons speak first at `openItem.lineSourceChanged`; the stage's words are added.
- With MERGE-RECORDS-1: one test of a merge against a press on two connections (the press locks old invoice lines before the customer).
- With ONE-DOOR-1 and TOTALS-KEPT-1: a refresh of stored totals never raises a line's revision without a change document, else corrected words are refused at Issue.

## BOOKING-EDGES-1's review, for those who join after it
- GREEN-TAG-1: its opening links go into `holdLinks` AND into the SQL function `record_hold_answered`, else a customer's answer on an opened record ends its hold without a word; its queued step needs `keeps: true`.
- ONE-DOOR-1: the approval binds what `stepDoes` answers (the list of stages also decides who has the unit), not only the word `keeps`.
- STEPS-1: an owner's answer names the step.
- FACTS-1: take the hold files from BOOKING-EDGES-1 and carry its `waitsHere` lines over.

## BILL-LINES-STAGE-1 b0b75501c: ACCEPT (round 3). JOIN NOW, third of 260
- No migration, no reader. Its record's join notes are complete for RETURN-CREDIT-1 with BILL-TAKEN-1; `unbilled-lines-read.ts` never conflicts, so work its points (`$taken`, the quantity still out, `suppliedClaims`) from the list when those join.
- **INVOICE-WORDS-1, two points git does not show:** (a) in `surface-runtime.ts` this packet's branch on `openItem.lineSourceChanged` returns first and `stoppedSources` now always answers: show `error.sentence` first, then only this packet's words about stage and cancellation; (b) `#suppliedFence` gives `{ kind: 'source' }` also for a stage: give the stage its own kind, worded by `billStop` or `stageRoute`, in `session.ts` too, or it says "Use Bill lines again" where that is untrue.
- Two small words to put right at the join: a collected draft with one record cancelled and one only closed names the MOVE (Reopen) before "Collect"; a cancelled record whose only line was taken off is not told to "issue this draft" (it would be empty): bill by hand.
- After ONE-DOOR-1: "Cancel and Bill lines at the same moment" again.

## From batch 259's join review: DO THIS ONE REPAIR in 260 (small, money)
**A cancelled contract that was billed too much merges away silently.** 2,400.00 issued, the unit comes back early so only 1,000.00 is due, then "Cancel contract": the merge says nothing is owed, while the same hire in Closed blocks with "has to be credited". In `leftOpen` (`charge-so-far.ts`): when a stopped record has an issued charge that was not released, ask again with `anyStage: true` and pass on its `overBilled` as a credit still to give. A billing limit that the program cannot read stays "unknown" and blocks. Red first; one control; the ordinary cancelled contract with nothing issued still merges.
Also look at: a fixed amount inside the same price rule hidden when a unit comes back before the agreed start (reviews/BATCH-259.md, small point 4); if it is real, say it, do not hide it.

## SERVICE-DUE-1 brings itself onto packet/BATCH-260 (its lane runs round 4)
Do not join it before its JOIN NOW line. When it comes it already contains your tip of that moment. Every OPERATION rung joined after it stands above its own; if RETURN-CREDIT-1, INVOICE-WORDS-1, FREIGHT-COST-1 or PART-FOR-JOB-1 joins first, its rung moves up instead.

## For batch 261, from READ-RIGHT-1's review
`booking-task.ts` `name()` in BOOKING-EDGES-1, GREEN-TAG-1 and FACTS-1 takes the first plain get, on a rental order the bookings query: after READ-RIGHT-1 use `pinnedRecordReadQuery`. New callers of `recordReadState` drop `readBackQueryId`. `approval-linked-step.ts` with STEPS-1: keep both `undeclared` and `whenRefused`.

## RETURN-CREDIT-1 with BILL-TAKEN-1 brings itself onto packet/BATCH-260 (its lane runs round 3)
Do not join it before its JOIN NOW line. READERS, a correction: ONE-DOOR-1's 173 is an OPERATION rung (not surface). From now on whoever joins 260 takes numbers above the highest of ANY family on your tip, in the order of joining; SERVICE-DUE-1, RETURN-CREDIT-1, INVOICE-WORDS-1, FREIGHT-COST-1 and PART-FOR-JOB-1 all have promised numbers below that. Write the final list into your record.

## PART-FOR-JOB-1 1a85efae5 (code), or its branch's tip when only its record moved: ACCEPT (round 3). JOIN NOW, fourth of 260
Review: reviews/PART-FOR-JOB-1.md on origin/claude/review-PART-FOR-JOB-1. Join it now; do not wait for the others.
- **Silent:** its migration `0255_arrival_holds_rollback.sql` lands beside 259's `0255_daily_items.sql` without a conflict: it takes the next free number above 0259 (0260 when it is first), with its two rollback controls, comments, tests, snapshot and record. Its reader 164 (operation) moves above the highest of ANY family on your tip (173 today).
- Shards 268 and 269 are taken on your tip: pack with the script.
- **Three small repairs at the join, each with a test:** (a) the check "this cost would land a second time" runs only for what a SUPPLIER bills: not for customer invoices and customer credits, and a supplier credit that undoes a double cost is allowed; (b) its words also offer "or take the order line off"; a freight line that names the job and the job's own order line is told what to do; (c) a part sent back lowers the job's hold only by what the free stock cannot serve (need 3, 2 taken, 3 arrive: 1 held, 2 free; 1 goes back: still 1 held). If (c) is not simple, list it.
- **Tests to add:** a booked item where 3 arrive for the job and 1 goes back; the merge of a part with a live hold or an open order line, and its lines in `merge-points-at.test.ts`; free stock taken by another job before a held part goes back; the half of the cost check that stands under the lock.
- FREIGHT-COST-1, when it comes: a freight bill line that links the arrival's line and names the job is refused today: decide it by one rule, the job gets its share once, with one test.
- A person who may not read supplier returns loses the whole "ordered for" panel: say what is not shown, and show the rest.

## For batch 261, from FACTS-1's second review
BOOKING-EDGES-1 asks `unitNow` (the unit after an exchange) inside `linkedIn` in `move-conditions.ts`; in FACTS-1 that code lives in `record-facts.ts`: "the door only" loses it silently. `mutualWaits` of BOOKING-EDGES-1 is a list with `older`: the ring joins it as `older: false`, in the before AND the after list of `apply.ts`. Its reader stands above BOOKING-EDGES-1's and GREEN-TAG-1's, below STEPS-1's. `block-pairs.ts`: rule and link is no longer "not their stage".

## FREIGHT-COST-1 brings itself onto packet/BATCH-260 (its lane runs round 3)
Do not join it before its JOIN NOW line. Its migration must stand after 0258_merged_stock and stay the last that restates stock functions; whoever restates one of those later keeps the added cents.

## For 261, from BOOKING-EDGES-1's seventh review
The join notes stand in reviews/BOOKING-EDGES-1.md on origin/claude/review-BOOKING-EDGES-1 ("Join notes for BATCH-261"). In short: ONE-DOOR-1 binds what `stepDoes` answers AND which unit is meant; GREEN-TAG-1's opening links go into `holdLinks` and `record_hold_link`, with a test that compares the two; FACTS-1 calls `unitNow` with `taking` false; STEPS-1: `typeOf`, `saySteps` and `#exchangeStage` go through ALL steps, a cancel with several steps lets go once; READ-RIGHT-1 changes `name()` and `readHolds`.

## Second integrator lane of 260 (from 11:50Z)
The first lane went idle with ac019821d pushed and its last gates not written down (@@GATES@@, @@RUN@@, @@LATER259@@). You go on from that tip: (1) merge origin/packet/BATCH-259 a5ee243ea (record BUILT, two small test repairs); (2) join PART-FOR-JOB-1 (JOIN NOW above, with its three small repairs); (3) join whatever has a JOIN NOW line by then; TOTALS-SHOWN-1 may come into 260 too, it already contains ac019821d and its reader 187 stands above all: what joins after it goes above 187; (4) run the gates again on the final code and fill in the record. What the first lane may still push is only its record; merge it.

## TOTALS-SHOWN-1 ce4839ec1: ACCEPT (round 2). JOIN NOW, fifth of 260 (right after PART-FOR-JOB-1); no longer for 261
It already contains ac019821d. Join notes: end of reviews/TOTALS-SHOWN-1.md on origin/claude/review-TOTALS-SHOWN-1.
- **Reader: do NOT keep 187.** Give `SHOWN_TOTAL_SURFACE_READER` the next number above the highest of ANY family on your tip, so that what comes later is not pushed above 187 for nothing. Its tests and controls that name 187 move with it. Every later piece still takes numbers above your tip's highest; `renumber-rungs.mjs` works one family at a time, so check each by hand.
- Shard 270 is also claimed by PART-FOR-JOB-1 and SERVICE-DUE-1.
- SERVICE-DUE-1 later, at `renderDeclaredList`: keep `totalled.*` AND its `dueListLink(context)`; the refusal asks `charged.refusal` first, then `totalled.missing`.
- FREIGHT-COST-1 later: run a total over an item's cost again for a person without the cost right.
- Measure once: a list of 25 jobs that are cost objects with a total (each row also reads stock facts, profit and loss and labour cost that the list does not use). If it is slow, read only what the list shows.

## For 261, from STEPS-1's first review (reviews/STEPS-1.md on origin/claude/review-STEPS-1, "Join notes")
Silent ones: `doneByOwnStep` ignores a step with `whenRefused: 'goOn'` (else a visit completes though its job never started); BOOKING-EDGES-1 `record-holds.ts:101` finds a step by its ID, not its link; the ring check reads ALL linked moves (FACTS-1's version, with `keeps` carried over); an action with a list AND an opened record (GREEN-TAG-1) runs in one host transaction or is refused at design time; BILL-TAKEN-1's kind `taken` must not become a bill step by itself without a test ("make the slip, then bill what was taken"); BILL-LINES-STAGE-1's default (a cancelled record is not billed) is read by the design check too. Equal reader numbers merge without a conflict: FACTS-1 and RETURN-CREDIT-1 both hold 174.

## GENERAL RULE for 260 and 261
Read "GENERAL RULE" in ROUND-254.md. At the join of each piece ask: does it make a compile check stricter about something that could be live before it? Then its refusal must apply to the saved change only. Name in your record each piece you looked at.
## READ-RIGHT-1 goes into 260, not 261, when its JOIN NOW line comes. FREIGHT-COST-1's `stock_cost_reads`: "may read" accepts any granted plain get; it must ask the query that the type's create reads back (else the bookings right shows names and figures of a booked type).

## For 261, from FACTS-1's third review (reviews/FACTS-1.md on origin/claude/review-FACTS-1, join notes)
BOOKING-EDGES-1 round 8 removed `holdSteps` and `mutualWaitProblem`: the hold data for FACTS-1's walk is rewritten with `keeps`; an EMPTY stand-in compiles and accepts dead designs, so a test must feed it a real hold. Moves marked `retired` are not given to the walk. `mutualWaits` compares by sentence: keep `older: false`; walk each design once per save. `readQueryId` and `name()` use the type's pinned read. Order of rungs in 261: BOOKING-EDGES-1, GREEN-TAG-1, FACTS-1, STEPS-1, each above everything on the tip. Migration numbers of all of them move: 0257 to 0261 are taken on 259 and 260.

## NEW SPLIT (2026-12-23 13:05Z). It replaces every older sentence here about which batch a piece joins
- **260 is CLOSED at five pieces:** TOTALS-KEPT-1, ONE-DOOR-1, BILL-LINES-STAGE-1, PART-FOR-JOB-1, TOTALS-SHOWN-1. Its join review: ACCEPT at b98c2059f, holds for 6fb46e93d.
- **261** (base packet/BATCH-260): READ-RIGHT-1, SERVICE-DUE-1, RETURN-CREDIT-1 (with BILL-TAKEN-1), INVOICE-WORDS-1, FREIGHT-COST-1, each with its JOIN NOW line. Where a note above says "joins 260" for one of these, read 261.
- **262** (base packet/BATCH-261): BOOKING-EDGES-1, GREEN-TAG-1, FACTS-1, STEPS-1. Where a note above says "for 261" about one of these four, read 262.
### For 260's lane: finish it (review: reviews/BATCH-260.md on origin/claude/review-BATCH-260)
1. Merge origin/packet/BATCH-259 dd48d652d (records only, final).
2. Its note 1, the one code change: a cancelled contract that was billed too much and CREDITED since must not say for ever that a credit is owed (`billing-generate.ts` ~939: ask `creditedOnLines` for ordinary price rules too). Test before and after the credit, by hand figures (2,800.00 invoiced, 1,000.00 due, 1,800.00 credited), one control. Push it alone as `fix(BATCH-260): a credit already given is not owed again`.
3. Its note 3: an approved Close with a linked step and arrived goods lets go of the hold once, and not at all when the step is refused: one test.
4. Notes 2 and 4 are listed as follow-ups. The record as the review's "What the record must say".
5. The last gates on the final code, with every PostgreSQL file of PART-FOR-JOB-1 and TOTALS-SHOWN-1, and the measured list of 25 cost objects with a total. Then `docs(BATCH-260): record BUILT`, and end. Join nothing more.

## SERVICE-DUE-1 4254e4f36: ACCEPT (round 5). JOIN NOW, first of 261
Join notes: end of reviews/SERVICE-DUE-1.md on origin/claude/review-SERVICE-DUE-1. Its operation reader 179 stays (nothing between 176 and 178 is on your tip then). What joins after it: RETURN-CREDIT-1's three rungs become 180 to 182, INVOICE-WORDS-1 183, FREIGHT-COST-1 the next free one; look at each by hand. Its small point, do it at the join if it is only a condition: a merge of two machines is refused although the kept machine's later service already covers what the duplicate has; judge each plan line by itself (test: Oil done at 510 on the kept, an old return at 500 on the duplicate, Belt untouched). If it is more than that, list it.
**For 262, silent:** GREEN-TAG-1's record that a move opens by itself must ask "already open" as an automation does, with a test; STEPS-1 keeps the button's wait in `docgen-capability-executor.ts`; BOOKING-EDGES-1 keeps the `due` reason in the merge files.

## READ-RIGHT-1 a7ec7c18e, or its branch's tip when only its record moved: ACCEPT (round 3). JOIN NOW, second of 261
No migration, no reader. Join notes: end of reviews/READ-RIGHT-1.md on origin/claude/review-READ-RIGHT-1. After the join run `recorded-approver`, `stored-release-reads` (on the NEW commit: accept only root changes, none is expected), `approver-reads` and SERVICE-DUE-1's `due-again-joins`. In its record: the control `read-right-named-approver` tests the check on the change being saved; "Waiting for <name>" can name a person who cannot approve (older, a follow-up: PRINT-WAITING-NAME-1). FREIGHT-COST-1's `stock_cost_reads` belongs in its list of SQL places when that piece joins.
**For 262:** a named approver of a STEPS-1 list must read each linked type of the list (both read checks already go through every linked move).

## FREIGHT-COST-1 c691d39ed, or its branch's tip when only its record, tests' gates or controls moved: ACCEPT (round 4). JOIN NOW, third of 261
It does NOT wait for RETURN-CREDIT-1 (this replaces "stands last"): its migration becomes the next free one, **0261**, and its operation reader **180** (above SERVICE-DUE-1's 179). RETURN-CREDIT-1, when it is accepted, takes 0262 and 181 to 183, INVOICE-WORDS-1 184. Neither clash shows as a git conflict: look at each by hand.
Join notes: end of reviews/FREIGHT-COST-1.md on origin/claude/review-FREIGHT-COST-1 (places that hold the numbers; shard 275 overfull, pack again; 329 tables, CLASSIFIED counted anew; the snapshot made anew although it merges clean; keep both sides of the change-kind lists). Do at the join: the sentence "Or take Job 1 off this line and ... add the cost to stock" begins with "For freight or another extra cost:" (followed on a line that bills the goods themselves it would put them into stock twice), with its test; the four stale places of its record. Its `stock_cost_reads` goes into READ-RIGHT-1's list of SQL places. Then run its books files, `three-in-one`, `part-for-record`, `supplier-credit` and `document-stock-back-cost` on the joined tree.
When these three are joined and RETURN-CREDIT-1 has no JOIN NOW line yet, run the long gates on them; read these notes again before you record BUILT.

## For 261's lane, a control that depends on chance: `ue1-back-before-out` (UNIT-EXCHANGE-1)
On GitHub it survived once on main and was red in the next run of the same commit; on batch 259 it survived too. Both halves of an exchange carry one effective and one recorded moment, so `compareInventoryMovementOrderEntries` breaks the tie by random ids: with the halves swapped, the stock is negative in between only about half the time. The PRODUCT is right (the unit going out is posted and checked first, alone). Make the TEST certain, change no product code: in `test/postgres/unit-exchange.test.ts` "a unit that is not in stock at its place is not handed out, also when the first one comes back to that very place" does the same with 10 fresh pairs in a loop, each refused with nothing moved (so the swapped order is met at least once in all but 1 run of 1,000). Run the control three times. Look whether another control of that packet or of BOOKED-NUMBER-1 rests on the order of two movements of one moment, and treat it alike.

## FACTS-1 1e5429a17, or its branch's tip when only its record, gates or controls moved: ACCEPT (round 4). For **262**, after BOOKING-EDGES-1 and GREEN-TAG-1
Join notes: end of reviews/FACTS-1.md on origin/claude/review-FACTS-1, rounds 3 and 4. The hold data for the walk is written anew from BOOKING-EDGES-1's `stepDoes`, `stepOutcome`, `takesAnew`, with `keeps`; moves marked `retired` are left out; an empty stand-in compiles and accepts dead designs: a test feeds it a real hold. `mutualWaits` joins with `older: false` in both lists.
**From the day this is live the walk may only be loosened** (it judges recorded changes too, at every compile). So whatever new kind of wait BOOKING-EDGES-1, GREEN-TAG-1 or STEPS-1 brings must be in the walk in 262 itself; later ones are asked only of the change being saved.

## STEPS-1: ACCEPT at 86de5b79c (round 2); its small points come as `review round 2 done`. For **262**, joins LAST, its reader above every family
Join notes: end of reviews/STEPS-1.md on origin/claude/review-STEPS-1. SILENT ones, each needs a test in 262:
- `doneByOwnStep` in `move-condition.ts` (all three siblings) counts only steps without `whenRefused: 'goOn'`; else a visit completes with a job that never started.
- BOOKING-EDGES-1's `stepOf` finds `keeps` by the link only: with a hand-over and a move on one link the unit is let go. Find it by the step's id.
- `record-hold.ts`: FACTS-1's version (reads all moves), with `keeps` carried over.
- `stepListProblem`: a step that may leave the unit in another stage gives no `leadsTo`.
- "Cancel, then bill" (BILL-LINES-STAGE-1) can never work and is accepted: the refusal goes in WITH 262, later it would be a stricter check.
**Ruled:** an action that opens a record by itself (GREEN-TAG-1) and holds a list of steps runs as ONE host transaction; the opened record's first move takes no savepoint of its own that would keep a deferred check from speaking. If that is not small at the join, the design is refused in words by the form and the compiler, in 262 itself, and listed as a follow-up.

## RETURN-CREDIT-1 (with BILL-TAKEN-1) 2d18ed5a1 or its branch's tip: ACCEPT (round 6). JOIN NOW, fourth of 261
Migration becomes **0262**, readers **181** (a credit's quantity), **182**, **183**: they live only in `open-item.ts` and `document-generation.ts` (two places); git shows no clash, look by hand. Join notes: reviews/RETURN-CREDIT-1.md rounds 5 and 6 on origin/claude/review-RETURN-CREDIT-1. READ-RIGHT-1's shared rule for the read of a booked type at `docgen-credit.ts:76`, `docgen-taken.ts:199` and in `readableRecordTypes`, if its lane did not do it. FREIGHT-COST-1: keep `reviewed.table` in `surface-composition.ts`, both sides of `plain-refusals.ts` and of the imports of `open-item-capability-executor.ts`.
One sentence to add at the join, with a test read on the page: goods that come back LATER on another bill than the reduced one get a way out. CB-1 3 for 15.00, CB-2 2 for 10.00, CN-1 12.00 on CB-1 as a price reduction; 1 of CB-1 back and credited as told; later 2 of CB-2 back: beside "10.00 of CN-1 is taken off" it says "If CN-1 was only a price reduction, credit the 2 on CB-2 by quantity." Two reductions on two bills: the same sentence. Followed, it ends at 25.00.
INVOICE-WORDS-1 comes fifth (its finishing lane runs; it takes this commit, 184 is its reader): wait for its JOIN NOW line only as long as your long gates run anyway.

## INVOICE-WORDS-1 1bbe2e1d0 or its branch's tip: ACCEPT (code of 24c500730, since then only the reader number and tests). JOIN NOW, fifth and last of 261, right after RETURN-CREDIT-1
It contains RETURN-CREDIT-1 2d18ed5a1, BILL-TAKEN-1 and batch 260. Its reader is **184** already; RETURN-CREDIT-1's numbers in it are the lane's own: at the join they are 0262 and 181 to 183, as you gave them. Join notes: section 7 of reviews/INVOICE-WORDS-1.md on origin/claude/review-INVOICE-WORDS-1 and "The join" in its record. FREIGHT-COST-1 and SERVICE-DUE-1 were not in its base: look at every write that raises a billed line's revision WITHOUT a change document (freight spread over lines, refreshed totals): it makes Issue refuse corrected words. Its lane (round 4) still closes gates and the record: take its last commit when it says `review round 4 done`, only the record and tests can differ.
## Batch 260's red tests, corrected on packet/BATCH-260 19e9d2733: merge it
`part-for-record-approved` (your 9a7032d77 is the same text), `owner-clicks-add-boxes` (the Add form still offers ordering for the lines), `owner-clicks-part-for-record` (two movements of one moment have no order), and the kills of `ordered-again-what-is-coming` and `batch-260-cancelled-overbilled-hidden`. If a piece of 261 adds one more choice to the Add form, `owner-clicks-add-boxes` counts it: name it there.
When all five are joined: push at once as `merge(BATCH-261): all five pieces joined`, BEFORE the long gates: the join review starts on that commit.

## For 262, from BOOKING-EDGES-1's eighth review (join notes at the end of reviews/BOOKING-EDGES-1.md on origin/claude/review-BOOKING-EDGES-1)
- Its migrations become the next free numbers (0263 and 0264 if 261 ends at 0262), 31 controls move with them; GREEN-TAG-1 and FACTS-1 carry OLDER copies of the first one (0237, 0255): drop them.
- **Silent and wrong:** ONE-DOOR-1's `approvalLinkedSteps` reads the signed link: after an exchange the approver sees loader 1 and the approved End moves loader 2. It uses `unitNow` and names what `stepDoes` answers; a test through an exchange.
- `fulfillment-lifecycle.ts` gets `holdsNothing` (writers' census). STEPS-1: `record_hold_takes`, `stagePutBy`, `stepOf`, `typeOf` read ALL steps. GREEN-TAG-1 opens its record about `unitNow`. FACTS-1 asks `unitNow` with `taking` false.
- Its word "recorded" (round 9) also covers FACTS-1's walk and STEPS-1's list refusals in 262: they are asked of the change being saved only, so they need not be frozen the day they go live. Then their records say so instead of "may only be loosened".

## BOOKING-EDGES-1 adc670d0f, or its branch's tip when only its record, tests or controls moved: ACCEPT (round 9). JOIN NOW, first of 262
Migrations 0263 and 0264. Join notes: rounds 8 and 9 in reviews/BOOKING-EDGES-1.md on origin/claude/review-BOOKING-EDGES-1. From round 9:
- **`apply.ts` merges with 261 WITHOUT a conflict and leaves a lock-out:** BILL-TAKEN-1's `unnamedTakenTotal` is asked of recorded changes too. Put `!recorded &&` in front of it here, with a test through the service (saved, live, then an unrelated change saved on top).
- **FACTS-1 a300525d5 carries the OLD text in `apply.ts`** (asks `mutualWaitProblem` and `openedStagesProblem` of recorded changes) and conflicts there and in `record-hold.ts`: take the text of BOOKING-EDGES-1 and GREEN-TAG-1; FACTS-1's side would bring the lock-out back.
- Every new question about a change being saved stands behind `!recorded` or compares with the live release after the compile (READ-RIGHT-1's way). A refusal in the compiler always hits recorded changes.
- `recorded` is the LAST positional parameter of `applyCustomizationPatches` and `#compile`: a boolean another branch adds before it shifts it without a type error.
- The stored roots are the same under 261 and HAS-NOW-1: if they turn red, find the cause, do not write the file anew.
- Shards 270 and 271 clash with files of 260 and 261 (near 980 s): give the three `booking-edges-recorded-*` files and `booking-edges-exchange-return` numbers of their own; the script packs, look at the sums.
GREEN-TAG-1 (56a293e74) is being reviewed: its JOIN NOW line follows; then FACTS-1 a300525d5 and STEPS-1 f3ceabec9 (both accepted, STEPS-1's last round is being read).

## STEPS-1 f3ceabec9: ACCEPT (last round read). JOIN NOW for 262, but LAST: after GREEN-TAG-1 and FACTS-1 are in
Round 3 on top of reviews/STEPS-1.md (origin/claude/review-STEPS-1). New for the join:
- BOOKING-EDGES-1's `runLinkedMove` still passes the reviewed revision: keep STEPS-1's `b.revision` with the ONE comparison at the start. Controls `linked-changed-record` and `step-edges-changed-by-another` must both be red after the join.
- After an exchange the review stores the NEW unit as `targetRecordId`: the same one is locked, compared and moved.
- `stepListProblem` runs in the compiler, so "recorded" does not reach it by itself: ask it of the change being saved only (as FACTS-1's walk), or keep "may only be loosened" in the record and say why.
- One test where the other person's change is saved WHILE the press waits for the lock (E10 saves it before).
- List in its record: a linked move that needs its own approval, after a step that raised that record's revision, offers a yes and then says "needs approval".

## STEPS-2, traps (from the review of STEPS-1; binding for STEPS-2's lane)
1. `stepRevision` recognises only `{recordId, expectedRevision}`: with a reviewed total added, a repeated press says "unavailable" about a bill that WAS issued, and the person issues again. Fix it first; red first: the same request twice after a lost answer.
2. The stock engine commits by itself (`inventory-posting-service.ts` ~1917-1937): use its `joined` way in, else stock is gone though the list is refused.
3. The slip is read on another connection (`inventory-posting-capability-executor.ts` ~260, 882, 922): read on the held one.
4. Lock order: all stock identities in one plan before the action's request key; Issue's customer key and number in `lockStepKeys`.
5. The rehearsal of Issue leaves an approval row (`approvalPool` is another connection): solve it as 0260 did for bookings, or say so plainly.
6. A review holds stock, the customer's key and the number series up to 15 s: measure Issue by hand beside open reviews; if it hurts, review without the number.
7. The stock engine sets `lock_timeout` 15 s for the rest of the transaction: set it back after the step.
8. Bind the figures: total, tax, due date, accounts, period for a bill; part, place, quantity, number for stock.
9. "Bill, then issue it" names a record the list itself makes: no link, no reviewed revision, another ID in the rehearsal. Pass it on inside the list, by step.
10. "Set a field, then hand over / return / an approved move" meets STEPS-1's two rare refusals: cure them or refuse those orders in words when saved. "Today" is fixed at the review, in the company's day.
11. No savepoint around a posting step: it is never "only when it can".
12. Issue with a deposit or credit applied at once already refuses inside a list: keep it, and say it in the design and the review.
13. Mail, files, events only through outbox rows of the same transaction.
14. Each posting step under its own request, or two postings of one action share one event.

## LOCK ORDER, correction for everybody (ADR-0094, point 9)
The global order is: an EXISTING LINE first, then its HEADER. docs/design-notes/BLOCK-GAPS.md ("header before line", section 3 cause 7 and section 8 question 11) and an older text of HAS-NOW-1's brief say it the wrong way round. Do not change any code to "header first". 262's lane corrects the two sentences of the note.

## For 262 and later, from HAS-NOW-1's first review
GREEN-TAG-1 and FACTS-1 each bring `record_open_clocks`: one function in 262, not two. HAS-NOW-1 joins after 262; its migration comes after `record_holds` and `opened_record_holds`; then `clocksStopped` and FACTS-1's clock ask `hasNow`. STEPS-1: `giveBackAction` must read ALL steps of an action.

## BATCH 261, join review: ACCEPT at 9c91538cc (reviews/BATCH-261.md on origin/claude/review-BATCH-261). For 261's lane, to finish
1. Merge packet/BATCH-260 22f2e7c9f (Chrome for two clicked tests).
2. Four older controls now also stop a test another piece added; add it to `kills` and run each once: `taken-credit-frees-its-quantity` and `return-credit-draft-that-cannot-be-issued` (both: INVOICE-WORDS-1 "words on a line taken off because its goods came back are quoted once, as gone"; give its `refused.drafted` check a message), `cos1-issue-keeps-record` (FREIGHT-COST-1 "a later cost of the goods taken counts on the record they were taken for", 6.00 instead of 21.00), `bc9-list-writes-over-a-person` (INVOICE-WORDS-1 "corrected words are no change of a draft"). Look the same way at old tests that gained an assertion.
3. The record: the two ways a price reduction still ends too low; SERVICE-DUE-1's merge of two machines refused though the kept one's later service covers it; no test yet asks the SQL and the TypeScript "who may read" rule the same question.
4. READ-RIGHT-1's list of spelled places gets `supplied-line-words.ts:356`. Stale words: INVOICE-WORDS-1.md:69, BILL-TAKEN-1.md:43.
5. One extra run: a list total over an item's cost, for a person without the cost right, now that freight is in that cost.
Push points 1, 2 and 4 ALONE at once as `fix(BATCH-261): join review done, code final`: the pull request opens on it. Then gates and `docs(BATCH-261): record BUILT`.

## GREEN-TAG-1 1bfcaa456: JOIN NOW, second of 262, though one defect is open
Its one defect (which unit after an exchange with a cancelled booking) is cured in one place on its own branch (GREEN-TAG-1 ROUND 4): merge the branch again when it says `review round 4 code done`, before you push "all four pieces joined". Then FACTS-1, then STEPS-1: both have their JOIN NOW with this line. Silent notes (all in reviews/GREEN-TAG-1.md on origin/claude/review-GREEN-TAG-1):
1. STEPS-1: an action with a list AND an opened record: whichever is asked first, the other is dropped WITHOUT A WORD. Run them together in one host transaction, or refuse such a design in words (of the change being saved).
2. "Already open" of SERVICE-DUE-1: the open job takes the unit over when the check lets it go, unless somebody else has it; a test here, since both are only here together.
3. Migrations 0260 to 0262 exist on 261 under other names, git shows nothing; this packet's come after BOOKING-EDGES-1's two.
4. Reader 184 is used here and on 261; FACTS-1 carries 183 to 185 for the same blocks: ONE set, above 184.
5. STEPS-1, several steps over one link: `passedLinks`, `stepOf`, `stagePutBy`, `giveBackAction` read only the first step; the LAST one over the link decides.
6. FACTS-1 carries older copies of `booking_move_open` (0255, 0256): drop both; one `record_open_clocks`.
7. Shards 266 to 276 are used on both sides; the snapshot again.

## 262: BOOKING-EDGES-1 has finished at e471bc070
After c817b71f5 only tests, shards, its record and `test/fixtures/stored-reads/older-designs.json` (533 lines) changed: merge it once more. GREEN-TAG-1's round 4 is code complete at 7724d9f0e, in review: merge it now.

## 262: GREEN-TAG-1 ACCEPTED at 7724d9f0e (reviews/GREEN-TAG-1.md on origin/claude/review-GREEN-TAG-1). Merge it, then build this HERE
1. **The "already open" take-over is missing in 262 today, silently.** A repair is already open for Loader 1; somebody presses "Not usable" on the check. The review says the repair will have the loader; the check lets go and the repair gets nothing, so "Back in service" by hand frees a broken loader. Build ruling 2 with its tests, red first: the open record takes the unit over when the step or the finished check lets it go, unless somebody else has it (then the page says who). Two traps: (a) if the opening record is NOT finished and has no step on the unit, it keeps the unit: skip the take-over, or the SQL refuses the whole step; (b) if the open record already has the unit by its own step, write no second hold.
2. FACTS-1's readers 183 to 185 and its old copies 0255 and 0256 go when it joins.
3. STEPS-1: a list AND an opened record on one action (none dropped without a word); three functions read only the first step over a link, the last decides. NEW: the unit is decided before the whole list; if a step IN the list exchanges or takes another unit, the answer must follow it: decide it just before the step that lets go, and test a list with an exchange in it.
4. The owner sentence "Nobody has the unit" after a Return is untrue if the rental still has it by its own step: say "The check does not have it until ...".
"All four pieces joined" means these are built too.

## BATCH 262, join review: REVISE at 4b62de237 (reviews/BATCH-262.md on origin/claude/review-BATCH-262). For 262's lane, each red first
1. **HIGH: a step that leaves the linked record where it is can never be confirmed.** `linked-step-runner.ts:1215` compares `entryOfOutcome(reviewed.expect)?.family` with the step's family, but STEPS-1's catalogue does not know BOOKING-EDGES-1's outcomes `stillHeld`, `letGo`, `goesOn`: every such press is refused as "changed; check and confirm again", for ever (Loader 1 in repair for two jobs: Job 1 can never finish). Take the family from the reviewed step (`isReviewedLinkedMove` move, `isReviewedLinkedAction` action, else booking), compare with `stepFamily(step)`. A unit test over EVERY value of `expect`, a control, and all booking-edges PostgreSQL files (holds, stages, own, check, customer, exchange-return).
2. **MEDIUM: two records that wait for each other for ever are accepted** when the step on the unit is not the list's first move (`record-hold.ts:230` and `:414`, `steps[0]`). `pairProblem` looks through `move.steps` for the step over that link, with its own `keeps`; a step that may stay undone promises nothing. Refuse only in the change being saved (`recorded`). Unit test with the unit step second, a control.
3. **MEDIUM: the take-over misses the opener whose own step puts the unit in the stage that stops bookings** (`opened-records.ts:351-356`, `aheadOfOpening`, the 'opened' branch of 0266): the finished inspection keeps the loader, Job 7 gets nothing and nobody is told. Treat it like a new job unless a third record has the unit; if the open job already has it, only the opener lets go; 0266 accepts a hold the opener took in the same transaction. One PostgreSQL test, a control. If it is not small: say BEFORE the press who has the unit, and list the rest as TAKE-OVER-2.
4. Small: a cancelling action whose only step has nothing to do with bookings keeps the unit though the page says it lets go (`linked-step-runner.ts:1531`): cure it here, lists make it common. The order of the "already open" key and the unit's row differs between step and button: one order. Look for every other place where one piece's list of words or outcomes does not know another piece's.
5. The 16 kills on titles built from a parameter: run those controls once. Then the record, GREEN-TAG-1's Status.
Push 1 to 4 ALONE first as `fix(BATCH-262): join review done, code final`; then gates and `docs(BATCH-262): record BUILT`.

## BATCH 262: ACCEPTED at 813d56cfa (reviews/BATCH-262.md on origin/claude/review-BATCH-262). For its lane: two small cures, then finish
1. **A cancelling list refused as "changed" while another record has the unit.** `runLinkedMove` lets go of everything at the list's FIRST move. "Write off" on Job 1 closes the order, then moves Loader 1 from In repair to Waiting for parts, both stop bookings; Job 2 has the loader too: the review says it stays, the press is refused until Job 2 lets go. Each step lets go over its own link; the rest is let go once after the last move. Red test first: the unit step second, a second job on the unit. One control.
2. `WORDED` in `packages/runtime/src/opened-record-run.ts:229` lacks `MODULE_METER_READING_REFUSED`: a Return that opens a check with a lower reading is refused whole, and the page does not say that the Return was not recorded. Add it with the test the binding note asked for. Then compare by a test, not by eye: every refusal code that carries a sentence is in `WORDED`, `refusalForMoveCode` and the page's list.
3. List for later: TAKE-OVER-2 (a finished opener lets go when a third record has the unit).
4. Finish BATCH-262.md: gates, red results, shards, what is not verified, 261's commit 37cbea706 (merge it: only shard lists changed). After any new PostgreSQL file: `scripts/pack-postgres-shards.mjs`, then `scripts/regen-shared.mjs`.
Push 1 and 2 ALONE first as `fix(BATCH-262): two small cures, code final`; the pull request opens on it. Then `docs(BATCH-262): record BUILT`.

## BATCH 261: two older controls to correct (run 51383232355 at 1d16fd43a; tests and evidence only, no program code). Push them TOGETHER with your record, not before: every push restarts the full run
1. **`late-cost-none-left-behind` SURVIVED.** `stock_cost_outcome_guard` (0261:614-624) is no longer what refuses "an arrival is not void when only a cost would stay behind": since FREIGHT-COST-1 round 3 `stock_books_receive_whole` (0261:931, `voidLeavesCost`) refuses it first, and `late-cost-void-counts-cost` covers that. The guard is the last line for every OTHER way goods leave. Find a posting that only the guard refuses (a way out that passes neither 0261:931 nor 0261:1076) and point the control at a test of it, asserting `returnLeavesCost`. If no page reaches it, test the guard directly on PostgreSQL (the outcome row inserted as the engine does, inside a transaction that is undone). Do not delete the guard or the control, and do not widen the expected text until it matches.
2. **`books-held-reversal`** also stops "a full reversal mirrors the stored entry penny for penny" (stock-books-receive.test.ts). First find out why: if the held receipt reversed by the mutation leaves something behind for the later test, make the tests independent (as you did in stock-issue-cost-object); if it is a true consequence, declare the kill with its full title and the message it gives.
3. The rest of that run (about 129 controls) is still going: before your last push look at it again and correct what else is red.
4. **Full run 51403446669 is red on shard 219, a real test:** `price-difference-account.test.ts` expects `open_item_post_plan` and `supplier_credit_complete` as the only functions that name `purchase_price_variance`; 0262 renamed the first to `open_item_post_credit_plan` behind its new wrapper. Read and confirmed: the same function, no wider use (the owner approved this account ONLY for returns of goods already billed). Expect `open_item_post_credit_plan` there, by its exact name; the list stays exactly two, never a pattern. Check that no control names the old one in an expected text, and look for other tests that list functions by name and meet 0261 or 0262.
5. **Full run 51403446669 has ended (320 passed): two more red files, and one gap in the PROGRAM.**
   a. **Shard 252, `standing-authority.test.ts`, "a robot is refused in every column that records a person or their yes":** `stock_cost_additions.principal_id` (0261) is not guarded. Adding or taking out a cost posts a journal under a person's name, so it IS a person's act: put `standing_never_a_person` on that column in 0261 itself, the way 0245 does (not merged yet, so no new migration), and the snapshot. Do NOT add it to the test's list of exceptions. One control: without the trigger that test is red. Look at 0262's new tables with the same eye.
   b. **Shard 215, `owner-clicks-merge-customer.test.ts`:** a draft now gets a name (INVOICE-WORDS-1), so the picker says `Customer A · CAD 35.00 on <day> · INV-000001 · CAD 35.00`. Correct the test as 9d0ebffee did for the other journeys, and search every other caller of `applyTo` and every picker text that expects a bare number.
   c. The control `books-retire-at-once` (run 51383232355) "failed for a different reason than the one declared": read its log and correct the declaration or the test, never by a wider text.
   d. The reachability job and the gate fell with these; look at reachability again on your next run.
ORDER: code and tests of points 1 to 5 in ONE push, `fix(BATCH-261): the red of the full run cured, code final`; then the record.

## BATCH 262: GREEN-TAG-1 has finished at 3d7da4140
Since f5dab30ea only its record, the shard lists and test files changed, no program code. Merge it before your record, and pack the shards again. Then look at 261's fifth point (the robot guard on every column that records a person): does any table of 0263 to 0268 need the same?

## BATCH 261, point 6 (goes with points 1 to 5)
The control `invoice-words-corrected-is-not-touched` (run 51383232355) also "failed for a different reason than the one declared", in "INVOICE-WORDS-1: another quantity and the next period in one press: the list quotes the words that went". It may belong to the same change of titles and texts as `bc9-list-writes-over-a-person`. Read the log, correct the declaration to the message the mutation really gives, or the test if the message is a crash. About 56 controls of that run are still waiting: look once more before your push.

## BATCH 262: safety checks, run 51417965134 at 0d17e0e20 (205 controls), and PR 362's full run
1. `batch-262-stays-of-no-family` is red for the right reason, but its text is out of date since your last cure: the test now asks a booking step first. Expect exactly `“stillHeld”, promised of a move step, on a booking step`.
2. The full run of PR 362 is red in three files that 261 is curing (`price-difference-account`, `standing-authority`, `owner-clicks-merge-customer`): do not cure them twice, merge 261's `code final`.
Collect: do NOT push for one control. Wait until both runs have ended, correct all of it with 261's merge and your record in ONE push (every push restarts the full run).

## BATCH 261, for your record's push (193a7c301 read by the orchestrator: right)
One more of run 51383232355: `return-credit-left-asked-of-the-wrong-bill` also stops "a reduction on each bill, and the other goods later" (return-credit-one-draft.test.ts). Read why; if it is a true consequence, declare it with its full title and message. Your five corrected controls run at 193a7c301. Push the record only after PR 361's full run at 193a7c301 has ended, so that it is not thrown away.

## BATCH 262, the full run 51418089796 at 0d17e0e20 (read by the orchestrator). Cure all in your ONE push, after merging 261's 193a7c301
1. **A real fault, small.** `invoke` (semantic-operation-gateway.ts:2909, from GREEN-TAG-1) reads the pinned catalogue BEFORE the ordinary door. A malformed catalogue is then refused before the operation boundary permission is asked and without the attempt being recorded (`semantic-gateways.test.ts`, 19 red, "0 !== 1"). `#actionListOf` already does it right: catch, and let the ordinary door refuse it after its policy. Do the same for `opens`, read once for both. Never change that test. One control: without the catch the test is red.
2. `g16-linked-reads-s2.test.ts` (shard 122): the compiler's rule is RIGHT, do not weaken it. The helper `linkedReadsWithApprovedChanges` deletes the edit's precondition to build a shape Customize cannot make. Say in the test that the compiler refuses that shape with its sentence, and keep "every live line is re-derived in the same commit" proven through a shape that compiles (an edit of the header in its first stage). If an approved change of a header with lines is reachable by an owner in any other way, prove it there and tell me.
3. `PRESS013_DOMAIN_IMPORT`: billing-generate.ts and charge-so-far.ts import MOST_PERIODS from packages/domain/src/billing/reached-periods. Convert the code (one home that generic code may read, or through the seam those files already use), never raise the baseline.
4. `UNIT_PART_DUPLICATE`: approved-linked-step.test.ts is in unit parts 1 and 3, record-move-after.test.ts in 1 and 2: once each, in the producer order.
5. Shards 215 and 219 are 261's, cured in 193a7c301.
6. Controls (run 51417965134): four stopped by the right test with another message than declared. Read each; if it is the true consequence, declare the real words: `batch-262-due-key-after-rows` ("could not obtain lock on row in relation", without the generated table name), `batch-262-stays-of-no-family` ("“stillHeld”, promised of a move step, on a booking step"), `batch-262-approved-step-leaves-it` (stops earlier, "+ true - undefined": give that assertion words of its own), `batch-262-approver-reads-signed-unit` ("the yes for the first loader covers the second").
