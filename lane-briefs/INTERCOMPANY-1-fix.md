FIX LANE INTERCOMPANY-1. Continue branch packet/INTERCOMPANY-1 from its current tip (git fetch origin; git switch packet/INTERCOMPANY-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/L20.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
NOTE: this packet was ACCEPTED at 01f594db9 (engine only) and is being merged as-is. Do NOT change branch packet/INTERCOMPANY-1. Work on a NEW branch packet/INTERCOMPANY-2 cut from origin/packet/INTERCOMPANY-1 (own record, same rules; line 3 status as usual, no 'review fixes done') and make the engine reachable safely: audit rows for post, reverse and designate; a confirmation step; the engine liveness check (archived company, release, policy epoch) on post AND on the consolidated read; the unmatched-difference report per direction so offsetting mismatches never net to zero (ruling: 'matched' is per direction); a separate permission in the role catalog granted to no role by default beyond the owner, requiring authority in both companies; Customize and AI setup through draft-preview-independent-approval with a screen form; a PostgreSQL test of the whole path on owner-built records with controls.

===== REVIEW =====
VERDICT: ACCEPT 01f594db9a7a231afb6c8d40d404c1cea107a2a2

Reviewed: origin/packet/INTERCOMPANY-1 at 01f594db9a7a231afb6c8d40d404c1cea107a2a2, diff from merge-base 3071170a5 (expected base). Read-only review; no test was run. Line numbers are in `db/migrations/0184_ledger_intercompany.sql` at that SHA.

You (the fix lane) have not seen this review. No silent defect of medium or higher severity was found. ACCEPT covers the ENGINE SLICE ONLY: the three write functions are granted to no role, so nothing in the product can post an intercompany step yet. The items under "Before anything is granted" are conditions on INTERCOMPANY-2, not on this merge.

## What was checked and holds

- Both sides or neither: `ledger_intercompany_write_pair` (line 156-171) makes two writer calls in one transaction; any refusal in either company aborts the whole. Both entry IDs are NOT NULL with foreign keys on the step and the reversal rows.
- The one-writer-call marker is cleared only between the two calls, only after proving two different companies in ascending order; after the second call the marker is set again, so a third entry in the transaction still refuses. The function is not SECURITY DEFINER and is granted to no one.
- Permission in BOTH companies for post (line 199) and for reverse (line 245-246), through the ledger's one predicate `ledger_may` (AI-employee intersection included). No principal refuses.
- Replay: one row per request key; a concurrent duplicate loses on the unique key and rolls back both of its entries. One reversal per step by primary key and by the journal's operation key (receipt, ordinal 2).
- Consolidated read: refuses as a whole if any selected company is unreadable (line 282); every query is keyed on the trusted tenant and environment; eliminations apply only when BOTH companies of a designation are selected; the difference per pair is the sum of what the eliminations removed, so debit and credit totals agree and a one-sided amount shows as its own line. One-sided designation, a stray manual journal on a designated account and three companies all show a difference line. One case does not: see L7.
- GRANT/REVOKE/definer lines exactly: tables revoked from PUBLIC, RLS enabled and forced, no policies; all eight routines revoked from PUBLIC; only `platform.ledger_read_consolidated_trial_balance(uuid[],text,date)` is granted, to `north_star_runtime`; the four definers set `search_path = pg_catalog, pg_temp`. No defect.
- No existing test, control or limit weakened. The kernel-guarantees row added matches the code.

## Low (fix when you next touch the file)

- L1 line 275-282: the consolidated read checks only journal read per company. The sibling report reads (`platform.ledger_report_access`, 0106) also require a live (not archived) company, the pinned active release fence and the current policy epoch. This read is already granted to the runtime, so "the gateway wrapper will check liveness" (record, Decisions) does not cover it. Not a new exposure (the same person can already read each company with `ledger_read_balances`), but align it with the report reads in INTERCOMPANY-3.
- L2 line 212 comment "A designated account moves only through this step and its reversal" is false: a designated account is an ordinary other-current-asset/liability account and a manual journal can post to it. The report then shows the difference, which is the intended behaviour; correct the comment and claim 1's wording.
- L3 line 242-244 comment: `FOR SHARE` does not serialize two reversals (two sharers both proceed). Once-only actually comes from the journal operation key and the reversal primary key; the loser's transaction rolls back whole. Correct the comment; behaviour is safe.
- L4 reversal day is free: a step can be reversed on a day before it was posted. Refuse a reversal day earlier than the original entries' accounting date, or list it as a ruling.
- L5 no control covers the reverse-side permission check (line 245-246); `intercompany-one-company-member-posts` mutates only the post. Add one.
- L7 line 308-311: the difference is netted per PAIR across both directions. Example: A due-from 150 debit, A due-to 70 credit, B due-to 100 credit, B due-from 20 debit. The four sum to zero, so no difference line appears although neither direction matches (A says B owes it 150, B says it owes 100; A says it owes 70, B says it is owed 20). The net positions agree, so no money is hidden in total, but ruling R4 should tell the owner "matched means the net between the two companies", or the read should emit one difference per direction (A due-from vs B due-to, and B due-from vs A due-to).
- L8 line 322: tables are revoked `FROM PUBLIC` only; siblings (0154) also revoke from `north_star_runtime`. No default privileges exist in `db/migrations` and forced RLS with no policy denies anyway; add the runtime revoke for uniformity.
- L6 the consolidated balance is cumulative from the start of the books for income and expense accounts too (no fiscal-year reset). Say so in the record so nobody reads it as a period income statement.

## Before anything is granted (conditions on INTERCOMPANY-2, announce-themselves today)

- Not reachable: post, reverse and designate are granted to no role; `intercompany_post` is in no role catalog; the test calls the internal functions directly on the admin connection with the principal set. The brief's "one confirmed step by a person" and "use the atomic Task block" are not delivered here.
- No audit row and no real operation receipt: the entries carry the step ID as `operation_receipt_id`, which is not a gateway receipt; who posted lives only on `ledger_intercompany_transactions.principal_id`. The gateway operation must write the trust-plane audit row and consume a confirmation grant (preview, then confirm with expected values), as the manual journal does.
- Company liveness (archived legal entity) is not checked by post, reverse or designate (`ledger_company_live`); the existing manual and document posts check it in the engine. Put the check in the engine function, not only in a wrapper.
- Not generic yet: no Customize change kind for the designation, no drafter path, no owner-built document action. SQL-only engine.
- `intercompany.post` entries are kind `manual`. Make sure INTERCOMPANY-2 never lets the manual-journal scheduled-reversal path (REVERSE-1) take one side of a step alone; today only `ledger_manual_post` writes obligations, so it cannot happen.
- Designations are immutable with no retire path (INTERCOMPANY-5); a deactivated designated account blocks every later step and its reversal with `ledger.accountInactive`.
- `db/schema.snapshot.json` was regenerated locally and reorders the `platform.attest_booking_approval` overload entries (8 lines removed, re-added elsewhere; count unchanged). CI's snapshot check may red on ordering; regenerate on the CI collation.
- Migration number 0184 collides with FIXED-ASSETS-1's 0184; `CLASSIFIED` 1229 -> 1233 and `expectedTableCount` also collide; renumber at integration.

No reader-rung number is claimed. Migration number claimed: 0184.

## Controls

All four are genuine: each removes the protection it names and the named test reds for that reason (`intercompany-one-side-posts` swallows the second company's refusal; `-elimination-hides-difference` zeroes the difference line; `-one-company-member-posts` drops the second company's permission check; `-consolidation-unreadable-company` drops the per-company read check). Gap: reverse-side permission (L5).

## Framing note

The framing asks "can this silently harm"; because the write side is granted to no one, most harms are structurally unreachable today, which makes ACCEPT easy. That is the packet's choice of slice, not proof the finished feature is safe: the list above is what the next packet must satisfy.
