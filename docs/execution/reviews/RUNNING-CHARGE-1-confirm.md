VERDICT: MERGE (board the train; landing still waits on the train's green run, and I expect the new speed test for the 50-row "on rent" page to fail there, see note A)
All four ruled items are done as ruled; no limit or budget was raised, and the fix round changed no money code (two help sentences only).
The new controls are real: mixing up customers' prices, removing the database's own permission check, or removing its 50-customer cap would each turn a named test red.
I found no new path that can show or charge a wrong amount.
Expect the 50-row "on rent" page to miss 3 s in CI (2.1-2.7 s on the developer machine; CI ran the earlier case about 3.9x slower): decide before boarding whether to test it on CI first.

Read: origin/packet/RUNNING-CHARGE-1 at 5a11a9152 (confirmed as the remote head by ls-remote); the review read 7fd68ccb9. Since then: review doc 05a9d71fe, merge of packet/TRAIN-2 1140a5e37, fix 774594fde, design note c32c39eec, record 5a11a9152.
How: read-only, nothing executed (no pnpm, no database). Every "reproduced red" and every timing is the record's, not re-measured.

THE FOUR ITEMS

1. Controls inside option A: DONE.
 (a) Customer-specific price: Elm gets a customer rate table (daily 40) and Hazel has Elm's dates on the base price (30). The test asserts 4 distinct amounts and Elm != Hazel, so the override is proven to apply, not just published.
 (b) Expected-red `running-charge-terms-key` is in option A code (readQuoteTermsPage, billing-quote.ts:546). The original string occurs exactly once in the file. It is a TypeScript edit, so no SQL bound parameter is involved. Why it kills: 4 rows at concurrency 4 park and load as one 4-key batch (page-batch.ts), so the rotation is never the identity and Elm gets another customer's terms, without its own table. Its cell then differs from its single quote whether those terms price or throw. The fix also moved the status assertion after the comparison, so the red is the declared message ("the page must show the single quote's charge") in both cases.
 (c) Direct calls as north_star_runtime: with the grant, Elm's customer table is only in Elm's row and Dogwood's row has none; 51 customers -> BILLING_TERMS_PAGE_INVALID; quote grant revoked -> 42501. The same call succeeds under the same role just before, so each refusal can only come from the function's own RAISE lines (0138: grant check, then the cap). Deleting either line makes assert.rejects fail.
 The two earlier controls: `running-charge-row-company` original is still unique after the TRAIN-2 merge (module-runtime-interpreter.ts:13794; the look-alike at 13814 is a different string) and still removes parameter() with its placeholder, so no bound $n is left unreferenced. `running-charge-quote-grant` unchanged.

2. Possession 50-row case: DONE, not a STOP, and honestly reported.
 - Real possession plan ({ possession, runningCharge }), 50 rentals held, started and returned through Booking; every cell asserted to be exactly 60.00 CAD (2 days x 30); row 0 compared with its single quote.
 - Budget: the first (cold) of three reads must be < 3_000, the same number as the existing case, which is untouched.
 - The record gives the profile (1 snapshot, 53 own transactions; ~23 ms a row in booking_owner_usage, one fence transaction a row), says the fence batching was tried and reverted, and says a ruling is owed if CI misses. Claims 3 and 7 are scoped to what was measured, and "no lock" is qualified.
 - "1 snapshot open" against the first review's "up to 50 snapshots": the count is consistent with the code as read. runOutside does end the snapshot (request-context.ts:471-479), but the arrears read (billing-quote.ts:417) comes after the batched terms read (:315). All 50 rows resume together, so their snapshot reads are queued before the first fence ends the snapshot, and nothing reopens it. This rests on the queue running in order, which I did not trace; if a read did reopen one, the policy-epoch check still applies (first review).

3. CI: as ruled. The record states the option A head has no CI and that line 4 is still the failed pre-option-A run. Line 4 must be replaced by the train's green run with both 50-row lines.

4. Wording: DONE. Claim 3, Test it yourself 2 and 4, the Customize help text, the release preview sentence (and its unit test) and design note section 6 all say: charge to date before tax, including amounts already drafted; equal to a Generate draft only for a row not yet billed. Searched for leftovers in the record, customize-screen.ts, authoring-rules.ts, ai-draft.ts, ai-draft-kinds.ts, targets.ts, apply/list-view.ts, surface-runtime.ts and list-declaration.ts: no string still says or implies the column equals what Generate drafts. The drafter's instruction says "what a rate plan has charged so far", which agrees with the new wording.

LIMITS AND BUDGETS
None raised. Cap 50, concurrency 4 and both 3 s assertions are unchanged; the SQL caps (50 customers, 257 tables, 129 assignments) are unchanged; 0138 itself is not edited in the fix round. Test timeouts are the file's existing 1_800_000.

WRONG AMOUNT
No new path. The fix round's only product change is two wording strings (customize-screen.ts, render.ts). The TRAIN-2 merge's combined diff has hunks only in CI and test plumbing (ci.yml, package.json, run-matrix.sh, two architecture tests, the billing fixture, reachability-producers.ts), each keeping both sides; none under apps/, db/ or packages/. A conflict resolved by taking one side whole would not show there. Code that TRAIN-2 brought in was not reviewed here; it is the train's.

NOTES (none blocks boarding)

A. The possession case will probably be red in CI. Local 2122-2708 ms against 3000 ms; the earlier case was 915-959 ms local and 3695 ms in CI. The record says this itself. A red shard costs a train (UI-POLISH-1 was dropped from TRAIN-2 by revert). Cheaper: run shard 96 on CI hardware before boarding, or rule now on the page form of booking_owner_usage. Do not raise the budget.

B. The pushed tip was not the tested tree. The branch carries two migrations numbered 0138 (billing_quote_terms_page and TRAIN-2's signature_slot_consent); the gates ran with a local-only renumber to 0140. Surface rung 107 is provisional in the same way, and TRAIN-2 moved rungs. The integrator must renumber both and regenerate the schema snapshot, then run the file once on that tree.

C. The two SQL mutations (drop the customer correlation; drop RAISE insufficient_privilege) were run by hand and are not in the expected-red manifest, because the migration path changes at integration. The test that catches them stays in the suite. Add the two manifest entries once the number is final.

D. A possession page takes one fence transaction and its lock per due row, up to 50 per page view. Existing quote behaviour, now reachable 50 at a time from a list. Money-safe (per the first review), but it is the speed problem in A and a contention question for the Booking owner.

E. Small: the direct-call subtest depends on the previous subtest having run (it asserts so); only the quote grant is revoked, not the evidence grant or the company read scope (the ruling asked for one). The list itself shows only the header "Running charge (before tax)", with no hint on the column; the explanation is in Customize and the release preview, which is what the ruling asked for.

NOT CHECKED
Nothing was run. That billing_has_grant sees a revoke committed by another connection inside the test's open transaction is inferred from READ COMMITTED and from the record's green run, not traced. Whether a rate table with a customer selector prices or throws for a different customer was not traced; the control is red either way. The order of queued snapshot reads (item 2) was not traced. Untouched code was not re-read.

## Orchestrator ruling (2026-12-11)
MERGE: boards TRAIN-5. Integrator: renumber the duplicate 0138 migration and surface rung, re-run the gates on the real tree, add the two SQL expected-red entries (note C) once the number is final. Note A: run the 50-row on-rent speed case on CI hardware before boarding; if it is red, the fix is a faster page, never a raised limit.
