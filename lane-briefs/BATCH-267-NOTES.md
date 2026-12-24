# BATCH 267, notes for its joining lane (base: BATCH-265; the newest version is on origin/claude/lane-briefs)
Order: as listed. A piece that is late is left out and comes later.
## SEND-MAIL-1: JOIN NOW at 64bfcd11a or later (ACCEPTED; its record follows)
Migration 0272 and reader 203 provisional; `CLASSIFIED` was 1830 there: the generator counts it again.
## SHOP-PLAN-1: JOIN NOW at 8dc19b0c1 (ACCEPTED, record BUILT)
Its 0272 and 0273 are renumbered in order; the TIME-TOTALS-1 and LINE-HOST-1 controls and the snapshot move with them. 0273 stops with an error if another piece changed the two places in `booking_resource_window`. Keep both sides in link-set-dependents.ts and surface-runtime-seam.ts. Reader 207 provisional.
## COMPANY-RULES-1, slices 1 and 2 together: JOIN NOW at 1eaa41d8e (ACCEPTED), after MAKE-STOCK-1; what to do by hand stands in the last section
## MAKE-STOCK-1: JOIN NOW at 67b935fff or later (ACCEPTED with its merge of BATCH-264; its record follows)
Its migration 0276 takes the next free number on your tip (0284 at f58df3e15), with its control files and finished-goods.test.ts. No source file conflicts; ten generated or list files do. Readers 201 and 202 stay unless taken. Settle the counts from the source, pack the shards again and regenerate db/schema.snapshot.json although it merges cleanly (cluster with --locale=en_US.utf8, or GitHub turns red). `mirror-undo-made` green and its seven new controls red on your tip. Finished goods stay closed for a signed-in owner (their own full review).
## JOB-RIGHT-1: WAIT (round 2; its own lane merges BATCH-265)
## PAIRS-1 (0a8c70cf6), PROOF-1 (da8335625), then PAIRS-FIX-1: all three ACCEPTED, JOIN NOW; PAIRS-FIX-1 at 29849ab90 or later
PAIRS-1 and PROOF-1 are tests, helpers and lists. Shards 304 and 305 clash: pack again; the evidence download needs one more step in ci.yml (PROOF-1's record). Keep PAIRS-FIX-1's version of the control `pairs-lost-connection-named`. Its migration is renumbered with the two APPROVAL-FORM-2 controls. After the join run PAIRS-1's list once more on the joined tree: new parts of 265 and 266 add orders.

## HIRE-RIGHT-1: NOT in this batch, it goes with or after BATCH-266. For that one: join BY HAND, git does not show it
`booking_apply` and `booking_owner_live` with PAUSE-RENT-1 and HIRE-CORRECT-1; `booking_guard_fixed_unit` with HIRE-CORRECT-1; `booking_linked_state` with DELIVER-UNIT-1; `booking_fulfil` (restated by PAUSE-RENT-1 and HIRE-CORRECT-1) keeps its start from "no show". HIRE-CORRECT-1's "Change dates" changes the booking BEFORE the record, or the new date refusal stops it. Renumber 0272; reader 215 if free.

## JOB-RIGHT-1, when accepted: by hand
With HIRE-RIGHT-1: `loadPinnedStorageTarget`, `plainRefusalSentence`, the imports of semantic-operation-gateway.ts; read `assertNoActiveDependents`. With BATCH-264: `refusalForMoveCode`; read `prepareMutationOnClient` although it merges cleanly. No SQL function is restated. Its first reader number moved to 217 or later.

## 03:20Z: one more piece before this batch closes
MAKE-STOCK-1 is JOIN NOW since 03:15Z (see its section); join it, then push `merge(BATCH-267): all pieces joined, MAKE-STOCK-1 too`: the join review starts there. COMPANY-RULES-1 is being reread now: when its section says JOIN NOW before you have pushed that commit, take it as well, otherwise it goes into the next batch. JOB-RIGHT-1 goes into the next batch.

## 03:35Z: COMPANY-RULES-1 is JOIN NOW too, then this batch closes
Full text: claude/review-COMPANY-RULES-1 (read by code only; you run it).
1. **Money, `raisedStanding` (company-rule-raised.ts:41) beside MANY-MAKERS-1.** It looks only at the type of record made: when a 60.00 parts charge stands, the rule's 150.00 wash charge from ANOTHER line table is not made, and at 249 hours the page even advises removing the parts charge. Use `platform.docgen_raised_against` with the button's own line table; when the rule says no, name only a record this button made. PostgreSQL test with two buttons, one control.
2. `removeCompanyRule` goes into both never-opened lists, `STAFF_KINDS_NEVER_OPENED` and `staff_kind_never_opened` (0277).
3. `refused-words.ts` 73, 108, 240 and the two new reads in customization/src/linked-step.ts take the MERGED step list.
4. Keep both sides in `step-list-words.ts` and `ai-builder-parity.test.ts`. Customer B's pins: if they differ, first say WHY in the record, then retake them; a difference that company A's change causes is a STOP.
5. `linked-doc-admission` names text that is gone on your tip already: cure it. Then `expected-red.mjs validate`.
No migration; 0284 stays MAKE-STOCK-1's. Its record names both slices and stays short; no switch is opened.
Then push `merge(BATCH-267): all pieces joined, MAKE-STOCK-1 and COMPANY-RULES-1 too`: the join review starts there.
Also: SEND-MAIL-1 c436217f2 (after your merge of it): two style files, one test, one control. Merge it once.

## Answer to your QUESTION on MAKE-STOCK-1 with SIGNIN-KINDS-1 (03:45Z): CLOSED
The owner's words: parts for money, stock and bookings open one by one, each after its own full review and a named ruling. So the box "What it makes goes into stock" is closed for a signed-in owner like the kind itself, whichever form it stands on: the line in the worker, the one in SQL (your own new migration, never an edit of 0277), and the form does not offer it there (a sentence, not a dead button). `owner-clicks-finish` runs with that part opened the way an installer opens it (naming a ruling), and one more test shows that without it the change is refused in words. Look in the same go whether any OTHER stock, money or booking part comes in through "Add to a record type" without the list ("goods back to a supplier" you name yourself): list each in the record; close those that BATCH-265's own list calls closed. If closing one breaks an accepted journey of BATCH-265, do not change it: write it down for the join review.
Also PAIRS-FIX-1 be8a8e557: one sentence for a rule without a name. Merge it once.

## JOIN REVIEW: ACCEPT at 3ef4878eb (05:15Z). Left before BUILT
Full text: claude/review-BATCH-267.
1. **D1 DECIDED: close it.** Nobody but the owner opens a stock part, and there is no such ruling. "Approval on, plus in which stages Take works" (0285 `staff_change_admitted`, `OR staff_reviewable_without_storage`; `approvalWithStock`) holds `extendLifecycle.stock`: the clause goes, the worker the same, a sentence on the form instead of the box. An approval WITHOUT the stock question stays as BATCH-265 has it. 0285 never reached main: edit it.
2. **The same for "goods back to a supplier"**, which came in this way since BATCH-265: a part of its own that waits for a named ruling, like finished goods. Do it HERE, in 0285, the worker and the form; BATCH-265 itself is not touched. Its journeys run with the part opened by name, one test that it is refused in words without. Go once more through every form admitted without the list and say in the record that none holds a part for money, stock or bookings any more, or name what is left.
3. After a part is closed again, the author's line says that the part was closed, not that a reviewer is missing.
4. **Merge origin/packet/BATCH-266** (accepted; its record follows). It ends at 0283, yours become 0284 to 0289 with every control that names them. By hand: semantic-operation-gateway.ts and linked-step-runner.ts (keep `stated` and `asked`), surface-runtime.ts, opened-record.ts, booking-slot-stock.ts, document-posting-engines.ts, document-generation-draft.ts, ai-draft.ts, ai-draft-kinds.ts, customize-screen.ts, three test files; generated lists made anew. **Git does not show:** (a) `companyRuleProblem` (company-rule.ts) would accept a rule on an action whose own Hand over now moves stock, though its sentence forbids that: refuse it, one test; (b) `linkedOpeningProblem` (opened-record.ts) and `declaresStockStep` (linked-step.ts) read the stored steps: give them the merged list; (c) the picture made anew; (d) the pair list and customer B's word digests tried again. New stock or money fields of BATCH-266 are closed on every form of yours too.
5. The record without placeholders, 330 shards.
Push `merge(BATCH-267): BATCH-266, code final` (points 1 to 4 are read once), then `docs(BATCH-267): record BUILT`. No long local gates.

6. Also merge MAKE-STOCK-1 7408cdc92 (or its newest head) once: two controls corrected, tests only.

## New heads (05:20Z): BATCH-265 01089c465, BATCH-266 4d1e237a9 or later
Merge the newest BATCH-266 before your last push (it holds 265's). GitHub found one thing you must check in your own pieces: **a read that a page shows joins the page's read snapshot (`withTrustedRequestRead`), never a transaction of its own (`withTrustedRequestTransaction`)**. One such read on Today cost 1 transaction and 5 statements and turned the page budget red. Run `test/performance/page-budget.test.ts` (name pattern "SPEED-1 page budget", about 4 minutes) once on your last tree, and never raise a ceiling to pass it. Controls: a declared text with a migration number from before the join, or with the words a test had earlier, fails on GitHub "for a different reason": look for both.

## ACCEPTED at 2b5dbb23b (05:50Z). Only the record is left
The record without placeholders: gates that ran, the page budget's figures, whether the pair list and customer B's digests were tried again after 266 joined, and the forms that carry money, stock or bookings without a row as before 265 (named for the owner). Listed: `staffOpenedKinds` (customization-service.ts:4336) opens a transaction of its own on Customize pages; the right answer, no budget covers it: later. `docs/execution/packets/BATCH-267.md` at most 80 lines, line 4 `CI tier: pending full`. No product code any more unless a test is red. The controls run on GitHub (167). Push `docs(BATCH-267): record BUILT`, then stop.

One line more before the record: `test/integration/semantic-gateways.test.ts` is red with BATCH-266's comment in semantic-operation-gateway.ts ("in the host's\n   * transaction; null when it brought nothing back"): write "press" for "transaction" there, exactly so, as BATCH-266's next head does. Run that file and the rest of test/integration once.

## GitHub's controls on 2b5dbb23b, first results (orchestrator, 06:25Z)
Two controls are red for STALE WORDS, not for a hole: `b267-finished-goods-wait-sql` prints `{"kind":"declareDocumentGeneration","target":{"perLinked":{}}}` `true !== false`, and `b267-finished-goods-wait-worker` prints `approvalStock` `false !== true`: an earlier assertion of the same test goes red first. Give both the words they really print, or let the mutation touch finished goods only; then look at every other control of BATCH-267.expected-red.json on `staff-finished-goods-closed.test.ts` in the same way, since your last commits closed two more parts there. Name in the record which controls changed after 2b5dbb23b.
BATCH-266 gets one more commit before its final record: a test only (many-makers-clicks: billing in shares is a second choice), and 265's last test 5a8d34626. Do not wait for it; the orchestrator merges its final head into yours.
DO NOT run date-dependent files across 06:00Z (midnight Edmonton): they read "today" before and after it and go red for no fault.

## Two more before the pull request (orchestrator, 06:50Z)
1. **`pairs-fix.test.ts` is RED on your tree without any mutation** (GitHub, control `pairs-fix-account-on-the-books`): "the ordered quantity still never goes below what was delivered" expects /PROGRESS/ and gets `DOCGEN_LINE_INVOICED "Amount" cannot change: it is on issued bills BL-000004. Void that invoice first, ...`. BILLED-CHARGE-1 (264) now answers before the progress check. Decide from the code which is right: the test must still prove that the ordered quantity never goes below what was DELIVERED, so use a line that is delivered and not billed for that sentence, and keep the billed line with its own words beside it. Do not simply widen the expected words. Run the whole file and look for other tests that changed one of their figures on a billed line.
2. Merge `origin/packet/BATCH-266` d144f752d (its final head: 265's last test fixes: the undo tests take the day of Edmonton, not Vancouver; red every night from 06:00Z to 07:00Z). Then `git grep -n "America/Vancouver'" -- test` once over your own seven pieces' tests: a test that takes "today" takes the zone of its own company.
Then the record "docs(BATCH-267): record BUILT". The orchestrator opens the pull request.

## Finish now (orchestrator, 07:10Z)
STOP the long local gates: the pull request's full run does them. Merge `origin/packet/BATCH-266` d144f752d if you have only 3c85dae86, run typecheck, `regen-shared --check`, expected-red `validate`, `git diff --check origin/main...HEAD` and the files your last commits touched, then write the record "docs(BATCH-267): record BUILT" with what ran and what did not, and push. All other controls of the batch are right on GitHub at 2b5dbb23b (165) and c6f08b8c0 (the two closed parts); those of pairs-fix run again on 18a49c02e.
