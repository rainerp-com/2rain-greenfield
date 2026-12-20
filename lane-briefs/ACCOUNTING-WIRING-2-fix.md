FIX LANE ACCOUNTING-WIRING-2. Continue branch packet/ACCOUNTING-WIRING-2 from its current tip (git fetch origin; git switch packet/ACCOUNTING-WIRING-2; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/ACCOUNTING-WIRING-2.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS (final):
 A. The record's STOP is ruled: intercompany and fixed-asset account choice stays the confirmed company-page Task; no account data in published designs. Say so in the record and set the status line to BUILT.
 B. M2 is in scope and is the main work of this round. (i) A deposit and its return on the SAME statement can both be matched and the month completes. (ii) A deposit may be voided after its month was reconciled (a cheque that bounces in April after March is closed): March stays completed and unchanged, no reopen, no change to any posted entry; the void is an open line for the statement in which the bank shows the return. Prove both to the cent, in both orders, plus void then reopen of March.
 C. Complete does not require every page to be opened, but the confirmation says in words how many items it covers and how many were not shown on the page. All pages of one review must come from one state: a page read after something changed says so instead of mixing.
 D. Fix M1 and M3 (merge conditions) and every low: the bank.reviewChanged message says the review changed and to review again; no Confirm when the review says it cannot complete yet; candidates cut at 5 say so; a person with intercompany rights in one company cannot learn whether another company's code or account exists (check the permission before existence, same wording for both); the intercompany control must prove the harm; one release lineage entry, not two (rebuild from the base).
 The migration is still unmerged and will NOT be in batch 246, so keep amending 0200 in place (integration renumbers it). Lane FIXED-ASSETS-WIRING-1 is based on your earlier tip: keep shared helpers' signatures.
REPOSITORY is https://github.com/arpabove/arp; dispatch no workflow.

===== REVIEW =====
VERDICT: ACCEPT b6a15e2061f6f39b8506f84dd993e224dfb26251

Reviewed: origin/packet/ACCOUNTING-WIRING-2 at b6a15e206 (the expected tip), diff base c04526bd8, read-only in /home/rvham/2rain-fix242 (git fetch, git show/diff only).
Nothing was executed by me: no test, no control, no pnpm. Every statement below is from reading SQL and code. The lane's green counts and red runs are its own and were not reproduced.

Why ACCEPT: I found no silent production defect of medium or higher. A month cannot complete on anything other than the reconciliation, revision and exact item list of the review whose Confirm button was pressed; amounts stay right to the cent in every void/reopen/discard order I traced.

MERGE CONDITIONS (test-only, no production change, no second review round needed): M1 and M3 below must be fixed in the integration commit before this merges. AGENTS.md section 5 keeps "a gate observes the fact it asserts, never a proxy" as a rule that does not relax; M1 is a proxy today. M2 is a fail-closed gap and is a follow-up.

To the fix lane: you have not seen this review. Items are ordered by how much they matter.

## Medium

M1. Control `bank-complete-unconfirmed-items` no longer certifies its claim (red for the wrong reason).
   - Where: test/evidence/ACCOUNTING-WIRING-1.expected-red.json (first entry); test/postgres/bank-reconciliation.test.ts ~1747-1773 (the `stale` and `wrongTotal` calls); db/migrations/0200_bank_completion_review.sql:177-184.
   - Scenario: the mutation turns `RAISE EXCEPTION 'bank.outstandingChanged'` into a NOTICE. The `stale` call sends count 1 / total -1.00 and NO `expectedReview` (`base` is only id + revision). With the mutation the body falls to the next check, `jsonb_typeof(args->'expectedReview') IS DISTINCT FROM 'string'`, and refuses `bank.outstandingConfirmationRequired`. No month completes. The test still goes red, but only because the regex `/bank\.outstandingChanged: 2:-150/` does not match; the failure text "a month completed with outstanding items the person did not confirm" is then untrue. The lane noticed this on the page (it moved the page kill to the new control) but kept the SQL kill, and the record reports it as "OK".
   - Smallest fix: add `expectedReview: await reviewToken(client, id)` to the `stale` and `wrongTotal` requests. Unmutated they are still refused `outstandingChanged` (that check runs before the token check); mutated, the month really completes with a wrong confirmed count, which is the harm the control names. Re-run that one control red.
   - Note: with the token in place the count/total check protects only a person's typed count or total; that is what the control should say.

M2. A deposit and its return on the same statement cannot be reconciled; the month cannot complete. Fails closed, by name.
   - Where: db/migrations/0200_bank_completion_review.sql:41-58 (`bank_entry_netted_as_of`) and :290-296 (`bank_apply_match`); db/migrations/0199_bank_reconciliation.sql:558 (`bank.depositReconciled`).
   - Scenario: a deposit in transit at 31 March clears 1 April and bounces 4 April; the owner voids it dated 4 April. As of 30 April the pair nets, so both April statement lines (+ and -) are refused `bank.depositVoided` and April can never complete. Matching the deposit first does not help: the void is then refused `bank.depositReconciled`. Dating the void in May leaves the bank's return line with no journal line. This is the harm 1(d) set out to fix, one statement over.
   - Workaround (not verified by me): post two wash entries on the bank account, or record the return as a manual entry instead of voiding.
   - Smallest fix (follow-up, needs a design read because it changes when a void or a match is allowed): let a netted pair be matched when the statement carries both lines (with the new "matched pair does not net" rule the figures stay right), or let a matched deposit be voided when the void is dated after that reconciliation's period end.

M3. The new read `platform.bank_match_review` has no test or control of its permission check (record claim 5 is unproven).
   - Where: 0200:340-341; test/postgres/bank-reconciliation.test.ts:1979 is its only SQL call, as the reconciler. The completion read has both (the depositor reads NULL; control `bank-completion-review-read-check`).
   - On the text the check is right (same `bank_may_read` line, NULL without it). But it is a new SECURITY DEFINER read granted to the runtime that lists statement lines and journal lines; a later edit could drop the check with every test green.
   - Smallest fix: one assertion that the depositor reads NULL from `bank_match_review`, and one control (`IF false AND NOT north_star_internal.bank_may_read(company, released, pinned_fence,\n      'northstar.ledger:permission.bank_reconcile')` style) killing it.

## Low

L0. Claim 4 holds only when the void is recorded before the March match; the natural order needs an unwind. 0199:558.
   - March is matched or completed first, the cheque is returned in April: the void is refused `bank.depositReconciled`. It is possible, but only by reopening March (the separate un-reconcile permission; after discarding April if April was started), undoing the match, voiding dated April, matching again (1d now allows that) and completing again. The new test voids first, then starts March. The record should say so; the M2 follow-up's second option removes the unwind.

L1. Pages are separate reads; nothing ties page 1's list to page 2's. packages/postgres-provider/src/bank-completion-review.ts:382-447.
   - Scenario: 55 items. The person reads page 1. A colleague posts a cheque dated early in the month (56 items; it sorts onto page 1 and pushes old item 50 to page 2). The person opens page 2, sees "56 outstanding items (page 2 of 2, items 51 to 56)", confirms. The token bound is the page-2 read, so the ledger completes: the month stores an item that was on no page the person saw. Same class as the earlier review's L1 (stored set true, amounts right), now only above 50 items.
   - Smallest fix: carry the last review reference through "Edit inputs" (prefill the reference input with the bound value) and, in `review`, refuse when a carried reference differs from the fresh one: "The items changed since the page you saw. Start again from page 1."

L2. The person is not told that Confirm covers pages they did not open. bank-completion-review.ts:125 and :436.
   - Page 1 of 2 says "55 outstanding items (page 1 of 2, items 1 to 50; Edit inputs and type page 2 for the next)" and "Revision N of this reconciliation with the 55 items listed" while listing 50. Confirm on page 1 completes all 55.
   - Smallest fix: when there is more than one page add "Confirming completes the month with all 55 items, including the pages you have not opened." (Whether to require every page is an owner ruling, below.)

L3. After `bank.reviewChanged` at Confirm the page does not say "this changed, review again". apps/web/src/surface-composition.ts:4183 (untouched by this packet).
   - No mapping exists for `bank.reviewChanged` (or `bank.outstandingChanged`) in apps/web; the Task shows the generic operation message and "Retry same request", which can only be refused again. The brief's 1(a) asked for that sentence; the SQL has the code, the person does not get the words. The page test asserts only the database state. This was an announce-themselves item in the ACCOUNTING-WIRING-1 review and is unchanged.
   - `ledger.previewChanged` on the intercompany post Task most likely gets the same generic screen (the mapping in apps/web/src/surface-runtime.ts:4260 sits under the open-item branch); not traced.
   - Smallest fix: for these codes return the Task to the review step with "This changed since you reviewed it. Review again."

L4. The token does not cover the difference or the books' balance. 0200:89-93, bank-completion-review.ts:440-446.
   - Not a hole when the review showed difference 0: opening is fixed (statement rows are frozen), cleared is fixed by the revision (every match, post, discard and reopen bumps it), outstanding is fixed by the digest, so a zero difference at apply proves the same book balance. The gap: the review still offers Confirm when it says "not yet completable: difference 5.00". If a colleague then posts an older, unlisted line that brings the difference to zero, that Confirm completes a month the screen called not completable.
   - Smallest fix: do not offer Confirm (return `refused` with the same words) when difference <> 0 or unmatched lines > 0.

L5. One-company person: account-code existence oracle on the partner company, now shown on the page. db/migrations/0189_ledger_intercompany_gateway.sql ~253-268 and 280-290 (unchanged here); packages/postgres-provider/src/intercompany-review.ts:46-55.
   - `ledger_intercompany_review` resolves the partner's account code (`ledger_intercompany_step`) before it checks `ledger_may_intercompany(s.to_company)`. A person who may post only in company A types partner B and account code X: "…(ledger.intercompanyAccountUnknown)" when B has no such code, "you need the intercompany permission in both companies" when it has. The same order tells a real partner company code from an unknown one (unknown partner: `ledger.unavailable` at once; real partner with a made-up account: `intercompanyAccountUnknown`). Same order in `ledger_apply_intercompany_post`. Same tenant, codes only, and it needs intercompany_post in A; no line, balance or designation of B is shown (the plan and rows come after the permission check).
   - Smallest fix (follow-up, needs a migration): check the partner permission before resolving the partner's account, in both functions.

L6. Control `intercompany-binding-own-company-account` proves a refusal name, not the harm. test/evidence/ACCOUNTING-WIRING-2.expected-red.json (last entry); 0189 ~96-103.
   - With the resolver mutated to return the partner's account, the engine's own guard (`ledger_intercompany_designate`: the account must be an active account of `company` with the right kind) still refuses, `ledger.intercompanyAccountKind`. The kill is red because the regex wants `intercompanyAccountUnknown`; the test's second assertion (no row bound) would stay green. The claim text hedges ("or offers to the next guard"), so it is honest, but it is not the "cannot be bound" control the brief asked for.
   - Smallest fix: target the engine guard instead (mutate the `a.company_id` predicate in `ledger_intercompany_designate` and call it with the partner's account ID), or keep this one and rename its claim to "refused at the first of two guards".

L7. Match candidates are cut at 5 with no notice. 0200:378; bank-completion-review.ts:216-234. Eight cheques of 100.00: five are listed, nothing says three more exist. Fix: return the candidate count and add "and N more with this amount".

L8. The compiled release gained two lineage entries (one per commit: 42306c97e and 26d4671da), not one. apps/web/release/app.compiled/index.json. File names equal their SHA-256 and the earlier entries are intact, so they are regenerated, not hand-edited. Fix at integration: rebuild once from the base so the packet adds one entry.

## What was asked, point by point

1. Completion binds what was seen: yes on SQL and on the page. The page keeps the reviewed inputs server-side under a `preparedId`; Confirm must carry that id, so the bound reference is the one of the screen shown (surface-composition.ts:3823-3870). `bank_apply_complete` recomputes the token under the reconciliation's row lock (0200:167-184). New deposit, void dated in the period, new cheque, match/unmatch, line post, discard and restart, reopen, another user, another page: each changes the item digest, the revision or the reconciliation id and is refused. Exceptions: L1 (across pages) and L4 (difference not bound).
2. Paging: one read, one total order (date, entry number, line), sliced; nothing skipped or repeated within a read; count, total and token cover every page; a page past the last is refused. Confirm without opening page 2 is possible and not stated (L2).
3. Voided deposit: void recorded first, March then April: both complete, to the cent, no posted entry touched (traced: March cleared +D; April opening includes D, void matched -D or carried as an item of -D; difference 0 both ways). Void dated inside the statement period: match refused `bank.depositVoided`, both entries leave the open lines, books net to zero. Void backdated into a completed month where the deposit was matched: refused `bank.depositReconciled`; where the deposit was an outstanding item: admitted, the next month is right to the cent, the completed month's stored list is then stale (the known BANK-CLOSE-CHECK gap, not new). Reopen of March after April completed: refused; discard of a completed month: refused; discard April then reopen March then unmatch: figures stay consistent in each order I walked. Entry matched twice: refused in the body and by `bank_matches_entry_once`. Gaps: M2, L0.
4. Unknown or other-company numbers: entry numbers resolve only inside the company; a number only another company has reads exactly like one nobody has (`bank.entryUnknown: N:L`, `bank.outstandingRefused: N:L`) on match, review and complete. A raw entry ID of another company gives `bank.entryUnavailable` / echoes only what was typed. No leak found on the bank side. Intercompany: L5.
5. Intercompany review: the code bound is the digest of both companies, currency, date and all four lines; the rows shown are built from the same plan; the post re-plans and refuses `ledger.previewChanged`. A typed code that differs is refused before Confirm. One-company person: refused at review and at post (ruling 5 intact); see L5. Amounts are shown in minor units ("debit 700" for 7.00), labelled as such; plain but awkward.
6. Migration 0200: `bank_apply_match` differs from 0199 only by the `bank_known_entries` call, the `deposit_state := NULL` reset and the as-of condition; `bank_outstanding` only by the null-entry refusal; `bank_apply_complete` only by the key, the known-entries call and the token check. All definer functions keep `SET search_path = pg_catalog, pg_temp`; all eleven routines are revoked from PUBLIC; two GRANTs to north_star_runtime (the two review reads; the header comment still says "One GRANT"). Every read is scoped by trusted tenant, environment and company. No function, table or row touched by OWNER-SEAT-3 (0200/0201 staff functions), ENGINE-GRANTS-EXPLICIT-1 (grant rows) or COST-OBJECT-SOURCES-1 (stock and P&L functions) is touched here: renumbering only. ENGINE-GRANTS-EXPLICIT-1 keeps the bank and intercompany permissions on the local-demo manager, so the new page tests' actor still holds them; its own test accepts any `bank.` refusal on match and complete, so 1c's new names do not break it. Integration notes: both packets edit composed-application-runtime.ts and ledger-capability-executor.ts (regions not compared) and both bump `CLASSIFIED` in expected-red-live-target.test.ts (a certain textual conflict; recount).
7. Controls: `bank-complete-review-bound`, `bank-review-every-page`, `bank-voided-deposit-on-statement-matched`, `bank-matched-pair-does-not-net` are genuine on the text; the three retargets to 0200 are correct (0200 replaces the match body) and no other 0199-targeted entry sits inside a body 0200 replaces (checked all 19). Not genuine: M1, L6; missing: M3. M1 is alone: every other direct `complete` call in the bank tests carries the reference or expects a refusal that comes before it, and the other kills on completing tests name the outcome ("...: admitted"). TRAIN-10 and DEFERRED-REVENUE-1 also target 0199, both in `ledger_grant_immutable`, which 0200 does not replace. The old unit test "then counts the rest" was replaced by the paging test, which is the brief's change, not a weakening.

## Follow-ups

1. BANK-RETURNED-DEPOSIT: M2 and L0, with a design read.
2. Page words for `bank.reviewChanged` / `bank.outstandingChanged` and return to review (L3); carry the reference across pages (L1).
3. Intercompany: partner permission before partner account lookup (L5).
4. Match review cost: `bank_open_lines` is a non-inlined function called once per statement line, and it calls `bank_entry_netted_as_of` once per journal line of the account since the beginning; cost grows with statement lines times account history. Measure on a year of data before a first customer. Not measured by me.
5. A deposit and its return on one statement, and BANK-CLOSE-CHECK, stay open.

## Not checked

- Nothing run: no PostgreSQL file, no control red, no typecheck. The byte content of the two compiled release files (only that names match hashes and the index lists them).
- That the page reaches the ledger with a stale review after other Tasks were opened (the lane's red run of the page kill says it does).
- The exact words the generic refusal shows in L3; the M2 workarounds.
- Whether the two files ENGINE-GRANTS-EXPLICIT-1 also edits merge cleanly.
- The schema snapshot beyond the new functions' definitions and grants.
- Playwright, full CI, fresh-tenant replay (the record says so too).

## Owner rulings

1. Intercompany accounts stay a confirmed company-page Task; no release-to-ledger link (already ruled; not treated as a defect).
2. Should Complete require every page to have been opened, or is "every item reachable, the count stated" enough? The packet built the second (L2 adds the sentence either way).
3. R2 (the review reference is a visible, optional text input the review fills) and R3 (a candidate's "reference" is the document type or reason, not a document number): both acceptable as built.
4. M2 / L0: may a deposit be voided after its month was reconciled, when the void is dated in a later month, and may a deposit and its return on one statement both be matched? Recommended yes to both.
