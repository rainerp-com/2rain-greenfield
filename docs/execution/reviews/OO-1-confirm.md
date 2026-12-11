VERDICT: MERGE
Confirming review of origin/packet/OO-1 at 509d6919e (fix round db7ee8975, dcc87c3da, ed7e61743, 509d6919e), `git diff a21993fc0..509d6919e`, read by git show/archive. Nothing run (no PostgreSQL, no expected-red, no unit). M = db/migrations/0142_open_item_carry_in.sql, T = test/postgres/open-item-carry-in.test.ts, J = test/evidence/OO-1.expected-red.json.

FINDINGS AND RULING: ALL FIXED
1. Finding 1 (number below series start) fixed. M:571-580: the series guard now applies only from `start` upward; below it the number is carried; the hint prints the real next number. T:1311-1321 carries FN-000071 on a start-1000 series and refuses FN-001000 with "numberInSeriesRange: 1000"; control oo-1-below-series-start (J:241) turns `>= start` into `>= 1`, which makes 71 "taken" and fails exactly that carry.
2. Finding 2 (second carry-in) fixed. M:621-624 refuses `alreadyCarried` before the writer call at M:626; the indexes remain as backstop. T:940-949 asserts the name and an unchanged entry count; control oo-1-already-carried removes the raise, the writer then hits the unique index with a raw error, so the name assertion fails for the intended reason.
3. Finding 3 fixed. (a) company wall: T:1322-1408 on a company-owned Supplier fixture, other company's supplier and an archived one both refuse `counterpartyUnavailable`; control oo-1-counterparty-company swaps the conjunct for `$4::uuid IS NOT NULL` (parameter stays bound). (b) amendment 8: T:886-893, 950-976, control oo-1-adopted-void-tax on the executor's withdraw call. (c) control oo-1-adopt-confirmed on M:538. (d) alreadyPosted T:751, modeInvalid T:590/760, figuresInvalid T:592, linesRefused T:594; `scaleExceedsCurrency` filed as unreachable on this catalog (record, Filed), which matches M:602 and the first review's own observation.
4. Finding 4 (whitespace) fixed. M:565 trims before every comparison and before the series match; table CHECKs at M:40 and M:47 refuse untrimmed values; over-long number and bad source key are named (M:567-569). T:587-589.
5. Ruling 5 fixed. M:444-450: only a pre-seal void (entry kind `opening`) marks the row released; both unique indexes are partial on `released_at IS NULL` (M:60-63); the trigger M:70-76 allows that one set-once change and nothing else. T:799-808 re-enters INV-80 with the same source key after the void; T:1150-1158 proves a post-seal void releases nothing. Control oo-1-pre-seal-release (`IF false`) fails exactly the re-entry.
6. Finding 6 fixed. Unit test test/unit/open-item-carry-in.test.ts:584-641 and control oo-1-plannable-bridge; record now lists the bridge, the merged bases and head db7ee8975 (two later commits only declare extra kills, disclosed in the record).

NOTES FOR THE ORCHESTRATOR (none blocks the merge)
7. Writer order. Ledger function bodies 0142 replaces: `north_star_internal.ledger_write_entry` (last body 0103), `north_star_internal.open_item_post` (last body 0102), `north_star_internal.open_item_verify_post` (last body 0141); new: `platform.open_item_carry_in`, trigger function `open_item_carry_in_immutable`. The fix round itself edits only `open_item_post` (the release UPDATE) and `open_item_carry_in`. COLLISION AHEAD: origin/packet/FX-1 db/migrations/0143_ledger_home_amounts.sql also replaces `ledger_write_entry` and does not contain OO-1. Whichever lands second must rebuild its body on the other's, or OO-1's opening rules (dated exactly C, refused after the seal, control-account admission) vanish with no error. Four other branches also hold a 0142 file (FX-1, ME-2a, INT-1a, X5-DOCGEN-3): renumber at the train.
8. Ruling 4 said "compared case-exactly after trimming"; the lane kept case-folding and says so (record, Decisions line 1). This is the stricter choice (INV-71 and inv-71 cannot both carry) and I agree with it, but it departs from the ruling's wording: acknowledge it.
9. Ruling 5 said the release is "recorded as a change fact". What is recorded is `released_at` plus `release_grant_id` on the carry-in row (M:50-55, foreign key to the void's grant); no separate fact is written. Traceable and immutable, so acceptable; OO-2b/AIM-8 should surface it from there.
10. Behaviour change for OO-2b: an empty-string source key used to mean "none" and now refuses `sourceKeyInvalid` (M:568); the executor must send no key, not "".
11. Small, pre-tenant tolerable: `btrim` strips spaces only, so a trailing tab or non-breaking space still makes a "different" number (M:565, M:40); the record's own number cell keeps the untrimmed text while the carry-in row stores the trimmed one. Suggest folding into OO-2b's input cleaning.

NO NEW SILENT HARM FOUND
- No wider grant: table still revoked from the runtime role (M:68), new trigger function revoked from PUBLIC (M:77), only `open_item_carry_in` is executable by the runtime as before.
- Tenant and company: the release UPDATE and the already-carried check are keyed on tenant, environment, type and record (M:448-450, M:622-623); the source-key lookup stays per company (M:638-640).
- Amounts: no amount, side or date arithmetic changed in the fix round; a released number can only be reused by a new record, and the voided one is already mirrored out, so nothing double-counts.
- A voided record cannot itself be carried again (row keeps its primary key; state is void).

CONTROLS AND COUNTS
- J has 20 controls (record says 20); each `original` occurs exactly once in its target file; every kill names an existing test and message. `CLASSIFIED` 708 -> 713 matches the 5 new migration-targeted controls (the other 2 target TypeScript). T has 10 journeys (record: 10/10).
- The two widened controls (pre-seal-void also kills the adopted void; series-range also kills the payable journey) are consistent by reading: both new kills sit on the mutated path.

COULD NOT VERIFY
- That the suites and the 20 reds actually pass/fail as recorded (10/10, 13/13 inherited, unit 1562/1562): nothing was run; CI on the train is the gate.
- That the company-owned Supplier fixture really yields a company-scoped storage entity (so the mutated conjunct executes), and that with the tax control the void still succeeds so the declared message, not an earlier one, is the failure: both need the red run.
- The 30 inherited controls retargeted at 0142 and the snapshot's fresh-replay equality.

## Orchestrator ruling (2026-12-11)
MERGE on the Fable confirm read. Findings 1-6 are fixed.

Acknowledged: (8) the case-folded comparison is stricter and accepted; (9) recording the release on the row is accepted.

The integrator binds:
- (7) writer order: 0142 replaces ledger_write_entry, open_item_post and open_item_verify_post. Every packet that also replaces ledger_write_entry (ME-3a, REVERSE-1, FX-1, INV-BOOKS-RECEIVE, OO-1) re-copies main's latest body at landing and keeps all earlier changes. Renumber 0142 at landing.
- (10) OO-2b sends no source key rather than an empty one.
- (11) the integrator decides whether trimming should also strip tabs and non-breaking spaces; if not, it records why.

Landing is HELD until the owner agrees that a Fable confirm read is enough for Critical money packets.
