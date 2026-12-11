VERDICT: MERGE
ME-3a confirming read (Fable 5.2). origin/packet/ME-3a @ bb7981546; fix round = 3c829a55b..bb7981546 (5 commits, no main merges). Read by git archive into scratch; nothing executed against PostgreSQL. No blocking item; items 7-11 are Low notes for the record.

FINDINGS FIXED (checked against the code, not the record)
1. Finding 1 (two kinds sharing one dimension ID) - fixed on both sides. packages/canonical-model/src/schemas.ts:3388-3392 refuses a duplicate dimension ID (authored and normalized v6 schema both use it); db/migrations/0145_ledger_dimensions.sql:61,74 keys the target read on (dimension ID, entity); the writer passes the member's own entity (:204) and the review passes the link's target entity (:402-403), the same value it puts in the member (:395-396). A mismatched pair now yields no SQL text, so it refuses (fails closed) instead of reading the other table. No other caller exists in SQL or TypeScript.
2. Finding 2 (void digest) - fixed. test/postgres/ledger-dimensions.test.ts:537-593 rebuilds the mirror's legs from the posted lines and the members the test itself posted, and compares the stored inputs_digest; :584-588 also kills the reviewer's own example (split returning nothing). Control me3a-void-digest drops only the "dimensions" half and reds at :592.
3. Finding 3 (missing controls/tests) - fixed: set order and role (test:689,722), wrong-entity member (:697), archived class and archived department (:755-813), digest covers a changed department (:878-942), forced deadlock race (:995-1101; first writer held by a test trigger until the second is seen blocked, so the overlap is certain).
4. Finding 4 (v3 binding with no catalog) - fixed. packages/canonical-model/src/document-posting.ts:369 refuses at compile. ledgerDimensions exists only in the v6 schema (schemas.ts:3859,4040), so an older-language release with a v3 binding is refused by the same line; the hole is closed.
5. Finding 5 (record) - fixed: before/after timings for steps 48/49/50, claims 4 and 5 reworded correctly, 5d recorded as a decision.

NO NEW SILENT HARM
6. The production change is three SQL lines plus two compile refusals; every one narrows what is admitted. No amount, side, balance, company, tenant or grant logic changed: db/migrations/0141 diff is :59-61, :74, :204, :402-403, :482 only. REVOKE at :482 names the new 5-argument signature, so the new function is not left open to PUBLIC. Snapshot carries the three changed definitions.
   REVERSE-1 hand-merge, exact list. Bodies changed by this fix round: north_star_internal.ledger_write_entry (one line, :204), north_star_internal.ledger_manual_plan (:402-403), north_star_internal.ledger_dimension_target_sql (new in 0141; signature now (jsonb,jsonb,uuid,text,text)). Replaced by 0141 but untouched in the fix: north_star_internal.ledger_document_binding, platform.ledger_read_cost_object_pl. Unchanged new helpers: ledger_dimension_member_valid, _set_valid, _list_valid, _join, _split.
   Warning for that merge: PL/pgSQL does not check calls when a function is created. A merged writer or plan body still carrying the old 4-argument call installs cleanly and fails only when a tagged line is reviewed or posted. Grep the merged text for both call sites.

CONTROLS (16 in test/evidence/ME-3a.expected-red.json; every original matches exactly once; all 42 controls in the repo aimed at 0141, including the 28 inherited, still match exactly once after the fix)
7. [Low] me3a-dimension-role: with the refusal removed, the cash line is still refused by the 0102 trigger ledger_dimension_role_guard (as ledger.costObjectRole). The control reds because the answer code changes, not because a cash line was admitted; the message "a cash line carried a dimension" (test:722) overstates. Correct red, loose wording.
8. [Low] me3a-kind-entity: same pattern. With the kind check loosened, the keyed target read still refuses (ledger.dimensionUnavailable instead of ledger.dimensionKind, test:697-698). Reds on the code change; the harm stays blocked by item 1.
9. [Low] me3a-void-members kills with the writer's thrown error (ledger.costObjectUnavailable at test:509), not an assertion; unchanged from the first round and the record now says so. me3a-set-order's kill text "unsorted" is also a substring of the message at test:741; the first failure is :689, so it is the intended one.
10. [Low] The namesake test (test:815-876) calls ledger_dimension_target_sql directly with a hand-built two-namesake catalog, in both orders; it does not go through the writer. Sufficient: the compiler can no longer produce such a catalog, and a wrong argument at :204 would red every tagged post.
    By reading, the other new controls red for their declared reason: me3a-namesake-kernel (one SQL text for both entities, one answer wrong), me3a-intern-order (line-order interning deadlocks under the forced overlap), me3a-preview-digest (post succeeds where previewChanged is required), me3a-archived-owned / -shared (archived row admitted), me3a-namesake-schema and me3a-v3-catalog (both mutated states compile, per the first review's two probes).

RECORD AND COUNTS
11. [Low] Counts that check out: 16 controls; 1928 evidence entries in total; CLASSIFIED 698 -> 707 = 9 new SQL-aimed controls (11 new, 2 aimed at TypeScript); PostgreSQL 11/11 = 10 subtests plus the parent. Record head db7528eed is the commit before the record commit, as usual.
    Unexplained: test:unit went from 1461 to 1545 tests although the fix adds no unit test block and merges nothing (it adds two assertions inside an existing test). Probably a different run scope; worth one line in the record. The kernel-note row again landed in its own commit (db7528eed), not the guarantee commit; recorded as a decision, no action.

COULD NOT VERIFY
- The PostgreSQL suite and the 14 SQL controls were not run: another container was up on this laptop (one-container rule) and the host was on battery. "11/11" and "16/16 MUTATION_RED" are plausible by reading only.
- The unit file and the two TypeScript controls were not run: the scratch tree cannot resolve workspace packages without linking into the live checkout (a different branch). Static, backed by the first review's probes.
- The 28 inherited controls were not re-run by the lane in the fix round; only their match counts were checked here.
- Discovery timings (94.5 s before, 88.3 s after), the 1544/1545 unit result and its "5/5 on a clean tree" explanation, typecheck/eslint/prettier, and the fresh-tenant snapshot replay. Full CI is still pending on the train and is the gate for all of these.

## Orchestrator ruling (2026-12-11)
MERGE on the Fable confirm read: findings 1-5 fixed.

BINDING FOR THE REVERSE-1 HAND-MERGE: ledger_dimension_target_sql now takes 5 arguments. A merged ledger_write_entry or ledger_manual_plan body that still makes the old 4-argument call installs cleanly but fails at review or post. So the integrator must:
- grep every merged body for the call;
- add a PostgreSQL test that posts through the merged writer with a dimension.

Items 7-9: the integrator tightens the three controls so they kill the intended assertion, not a changed answer code or a thrown error. Item 11: record one fully green unit run.

Landing is HELD until the owner agrees that a Fable confirm read is enough for Critical money packets (Mythos unavailable until Dec 15).
