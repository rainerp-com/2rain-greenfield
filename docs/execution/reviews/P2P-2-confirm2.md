VERDICT: MERGE
Second confirming review of P2P-2 at origin/packet/P2P-2 ee8e0f122 (code head 64375fa6b), fix round 2 diffed against 66b29dca9.
Read-only, by reading; nothing was run. No required items. Paths below are on the branch.
ROUND-2 RULING ITEMS
1. Item 1 (reversal netting must not depend on the current release): FIXED, second option, said so in the record.
   db/migrations/0149_progress_chain.sql:101-107 now turns a cap's link IDs into measures; :111-118 sums every row of
   those measures on the line, whichever link or release posted it; :221-225 (cap and floor) and :336-338, :408,
   :419-421 (reader) use it. Receive 100, reverse 20, bill 80, then a release drops the reversal link: the -20 row is
   still a `received` row, so the cap stays 80 and a bill for 1 is refused; the reader withholds that line (:414-418).
   Test: test/postgres/progress-chain-release.test.ts:77-100. Control p2p2-release-drops-reversal-link (reduce rows
   counted only under the active release) reds exactly "a reversed unit became billable again".
   A cap-named link always resolves: the binder requires an active operation per declared link (progress.ts:279-291).
2. Item 2 (four uncovered protections): FIXED, each with a subtest and a control that reds at its first assertion.
   Header proof 0141:132-136 (progress-chain.test.ts:592-630); original lookup abs() :200 and reduces flag :201
   (:536-591, two controls); reader fence :319-321 and both runtime grants :323-325 (:631-662, three controls);
   per-posting-release grant arm :373 and :386-388 (release test :101-121, two controls). Header comment 0141:14-27
   and record Controls section name the same list, and now say p2p2-company is the shared 0114 helper.
3. Item 4 (cap edge): FIXED. progress.ts:342-374 refuses one measure's links on both sides, and a cap naming only
   some of a measure's consuming links. test/unit/progress-chain.test.ts "names every consuming link..." with
   controls p2p2-binder-one-side and p2p2-binder-every-consuming-link. Both shipped fixtures still satisfy the rule.
4. Items 3 and 5: FIXED. Record cites docs/execution/reviews/ paths; backfill is an integrator note; the F4 control
   is three (line type, parent relation, unit field), each with a variant differing in one property;
   p2p2-dispatch-reads-memo flips the memo row and proves the dispatch returns the flipped value.
ROUND-1 FINDINGS STAYED FIXED
5. F1-F6 unchanged in effect: every round-1 subtest name and assertion message is still present (57 -> 72 asserts
   across test + shared helper, none dropped in the move to test/helpers/progress-chain-suite.ts); the 17 round-1
   controls survive (one split into three). The gateway reader (progress-reader.ts:41-58) is unchanged and, given
   the new binder rule, reads exactly the types the SQL reader now requires.
NO NEW HARM FOUND
6. No wider grant: the reader's type set grew (every binding of the cap's measures), so it withholds more, never
   less. No new table, grant or definer function; progress_chain_measures is revoked from PUBLIC (:432-437).
   Company and tenant predicates untouched; arithmetic still numeric.
NOT BLOCKING
7. p2p2-header-proof removes two conditions at once (state match and same-transaction xmin, 0141:133); the test
   only exercises the state match. The xmin clause has no red of its own.
8. Header "Not controlled" (0141:25-27) is not the full list: on the chain path PROGRESS_QUANTITY_INVALID (:185),
   PROGRESS_LINES_REQUIRED (:156) and the source floor's unit/parent-coherence arm (:291) have no P2P-2 control
   either. Wording gap only.
9. p2p2-original-reduces: under the mutation the sign constraint still rejects the row (wrong error name only).
10. A return posted on its own measure stops being subtracted only if a later release rewrites the cap itself to
    drop it from reduceLinkIds (the binder refuses a cap naming a missing link). That is an authored formula change,
    not silent; nothing warns about live lines. For P2P-4/P2P-6 to keep in mind.
COUNTS CHECKED
- 31 manifest entries, every `original` occurs exactly once in its file; 5 binder + 26 SQL; CLASSIFIED 709 -> 719
  = 10 new migration-targeted; 22 subtests x 2 chains + 2 = 46; release 2 + 1 = 3; unit 5; validate 1929 + 14 =
  1943; shards 270 + 185 = 455 and 300 + 140 = 440 of 480; record head 64375fa6b = code head; changedPaths match.
COULD NOT VERIFY
- Nothing executed: 46/46, 3/3, 21/21, the 31 reds, check:schema (snapshot vs replay), test-reachability 20/20, timings.
- The header-proof test relies on a trigger firing between the state move and the progress guard; read, not run.

## Orchestrator ruling (2026-12-11)
MERGE on the Fable round-2 confirm. All round-2 items are fixed, and the round-1 findings stay fixed.
The integrator splits p2p2-header-proof into one control per condition, adds a red for the same-transaction xmin clause, completes the "Not controlled" list, and makes p2p2-original-reduces red on the stored row.
(10) BINDS P2P-4 or P2P-6, whichever first edits caps: a release that drops a return from reduceLinkIds while live lines exist is refused by name at activation.
