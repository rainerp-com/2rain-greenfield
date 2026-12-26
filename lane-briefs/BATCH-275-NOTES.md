# Notes for the join of batch 275 (the orchestrator adds to this file; read it again after each piece)

## Accepted: join now, in this order
1. SHOP-RESULT-1B at 4cd59cf47 (migration called 0326 there).
2. PROOF-3 at fed57069a (tests and records only; its four "wrong" rows stay as they are: batch 276 cures them).
3. RECORD-FOLLOWS-2 at eade228d1 (0327 there).
4. RHYTHM-CUSTOMER-1 at 073dd8026, BUILT (0327 there).
5. PRICE-DAYS-1: ACCEPTED at 560e15878 (review and delta: origin/claude/review-PRICE-DAYS-1), code final (reader 240 there, no migration): join that commit. Its lane did not run unit part 3 whole after the last cure: do.
6. STOCK-SPEED-1: ACCEPTED, BUILT at c7ae8942d (only tests and the record since the accepted 6974a2b84; review: origin/claude/review-STOCK-SPEED-1). Join that commit; migration 0327 there, shard tags provisional.
7. SHOP-RESULT-2: ACCEPTED at e91edda58, BUILT (review: origin/claude/review-SHOP-RESULT-2). It stands on 1B's base 4305e5548; its migration (0326 there) gets the next free number. It restates ledger_mark_copied and stock functions: STOCK-SPEED-1 restates ledger_mark_copied too, so whichever comes second starts from the other's text and keeps BOTH changes (the proof through taken_from, and each row finding the next by its key). Same for every other function both name: list them in the record. The 29 older controls its lane did not run go into the controls list.
8. MARKUP-1: take b5a101374 too (after the accepted commit only the manifest of two controls and a record line). ACCEPTED at dd2dc4ff5 (review: origin/claude/review-MARKUP-1). Its "Gates" are still from round 1: run the eight PostgreSQL and four unit files the review lists on the joined tree. This replaces any line below that calls it still at work.
9. SMALL-GAPS-275: code ACCEPTED at 21006a67c (review: origin/claude/review-SMALL-GAPS-275). Join its newest commit; only tests or the record may follow. If its record still says that wide gates run (billing neighbours, wide lists, the ready-list control), run those on the joined tree. This replaces any line below that calls it still at work.
10. CREDIT-FREES-1: code ACCEPTED at 45a17629f (review: origin/claude/review-CREDIT-FREES-1). Join its newest commit; only one control's manifest and the record may follow (the second kill of newer-rule-bills-the-days-twice goes). Migration 0327 there. This replaces any line below that calls it still at work. After it only PARTS-BY-SECTION-1 is open (three repairs, third session from 04:56 UTC).

## Still at work: join when this file says accepted
CREDIT-FREES-1 (0327), MARKUP-1, SMALL-GAPS-275 (0327), PARTS-BY-SECTION-1 (0327).

## Joined tests that are owed
- RHYTHM-CUSTOMER-1 with PRICE-DAYS-1: 930.00 a month, 11 June to 1 August: 1,550.00 in all for every rhythm (monthly, every 28 days, once at the end), each bill told in days.
- RHYTHM-CUSTOMER-1 with CREDIT-FREES-1 (when it is in): a bill credited whole and freed, then billed again under another rhythm: no day twice, none left out.
- RECORD-FOLLOWS-2 with SEVERAL-UNITS-1: two units of one order, each with its delivery and its collection in one list: four jobs, never five; one unit taken off: its two are called off.
- PROOF-3's long run on the joined tree; a row that a piece cures is put right in the record.
- PRICE-DAYS-1 with SEVERAL-UNITS-1 and the shop results: each day of July carries 930.00 / 31, whole month 930.00 per shop.

## Controls
List all new, changed and re-pointed ones by name; the orchestrator runs them on GitHub.

## Plan (docs/execution/current-plan.md)
The owner decided the trial on 25 December 2026: the version built from blocks wins. Say so where the hold and the trial stand (the lines "On hold until the trial reports" and "Trial, LOST-UNIT-1 built twice"): the hold has ended; LOST-UNIT-2 brings the winner onto today's code; PRICES-HOME-1 and COST-HOME-1 have started. Two or three lines, no private notes, no hidden example.

## Answer to the question about test machines (orchestrator, 26 December 04:40 UTC)
Yes: split the evidence downloads in ci.yml by one more digit, in this batch. Conditions: (1) only the download steps of the job "Executed-file reachability" change; no permission, trigger, condition, needs, secret, pinned action or attempt/SHA part of a pattern; (2) every evidence name of the run is matched by exactly one pattern, those with one and two digits and the nonnumeric ones too, and the test in test/architecture/test-reachability.test.ts proves "exactly once" and "at most 32" unchanged, not loosened; if it does not yet prove "exactly once", add that, red first with a missing and with a doubled pattern; (3) an own commit, named in the record, so the join review reads it alone; (4) no test files joined only to save machines. Each matrix stays under 250.
- SMALL-GAPS-275's own session ended with gates open; they are owed on the joined tree: the billing neighbours on PostgreSQL, the full unit, compiler, integration, agent and architecture lists, and its control on the "Ready to bill" list (red and restored).
- **PARTS-BY-SECTION-1: ACCEPT at `420382a07`: join it now, it is the last piece.** As its review says (origin/claude/review-PARTS-BY-SECTION-1): its migration after 0333, with `staff_member_closed_part` from 0332's text PLUS the `throughLines` row (its own 0325 text would open nine closed rows again); surface reader 245, also the bare 240 in `line-host.test.ts`; in `module-runtime-interpreter.ts` keep 275's number mode and work out `verifying` from it; keep `withCostFor` and `keepCostFor` wherever a line is created; suites from 615; controls naming 0325, 0327 or 0332 for the closed list name the new last file. Run first `parts-by-section-both` and its two new controls. New test on the joined tree: a later cost of 1.00 over two sections with two goods marks (0330 with its trigger). Its record gets the round (three points cured, 16 controls, later costs before 0327).
- Then the quick checks of OWNER-RULES-1225.md on the joined tree, all green; write "all pieces joined" with the SHA in the record and push: the join review starts from that. main will hold 273 and 274 from about 07:00Z (PR 375, `e581dd90f`: records only since your base): merge origin/main before the last checks if it is there.
- **Join review: ACCEPT at `a1630cc48`** (origin/claude/review-BATCH-275). Do with the last piece, without a new round: (1) two joined cases with hand figures: billed ahead, then freed by a credit, then another rhythm or an early return; and a calendar-month price freed, then billed in another rhythm: no day twice, none lost. (2) PRICE-DAYS-1's two wrong sentences to customers put right as its review says (the amounts are right). (3) `@@SH@@` and the status in the record; the 32-file limit is reached at shard 1,202. (4) Its list "before the pull request", with what MARKUP-1, SMALL-GAPS-275, PRICE-DAYS-1 (unit part 3) and PROOF-3 still owe, and both database pictures after PARTS-BY-SECTION-1; the 29 older SHOP-RESULT-2 controls I run on GitHub, name them in one list. The second read covers only what comes after `a1630cc48`.
