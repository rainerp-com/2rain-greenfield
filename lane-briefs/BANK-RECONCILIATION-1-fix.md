FIX LANE BANK-RECONCILIATION-1. Continue branch packet/BANK-RECONCILIATION-1 from its current tip (git fetch origin; git switch packet/BANK-RECONCILIATION-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/L18.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS (owner delegated; record as taken, replacing your rulings 2, 3 and 7): (7) a statement must add up (opening + lines = closing) to be completed, and an unfinished statement can always be discarded with an audit row so the account is never locked out; (3) voiding a receipt that has been deposited is refused until the deposit is reversed: build the guard now; (2) the wording and the code must agree on which dates are accepted: any date in an open period. 'Zero difference' must compare the statement closing balance with the ledger balance of the bank account at the statement date. Build posting a fee or interest from an unmatched line through the posting kernel. ALSO FINISH the capability so the product can reach it: executor entry and released operation, a page, a separate permission in the role catalog (granted to no role by default beyond the owner), the AI-employee approval pin (migration 0157's rule) extended to the new capabilities, a Customize path with screen form and AI drafter entry through draft-preview-independent-approval, and a PostgreSQL test whose transactions COMMIT.

===== REVIEW =====
VERDICT: REVISE 271f7776a928931ebb4d45c81a0239b6a6ba6c7c

Reviewed: origin/packet/BANK-RECONCILIATION-1 at 271f7776a928931ebb4d45c81a0239b6a6ba6c7c, merge-base 3071170a5acda7a1bd0b53bcec4081c6be1a32cc (as expected). Read-only review; nothing was run. Brief: lane-briefs/L18.md.
You (the fix lane) have not seen this review. Everything below is an instruction to you. File = db/migrations/0184_bank_reconciliation.sql unless stated.

## What this packet is today (say this in the record, plainly)

It is a SQL library only. Nothing in the product can reach it:
- No caller: no entry in packages/postgres-provider/src/ledger-capability-executor.ts, no row in packages/canonical-model/src/capability-inserts.ts, no operation in packages/domain/src/bookkeeping/definition.ts, no page. `parseBankStatementCsv` is imported only by tests.
- No permission in any role catalog: `bank_deposit`, `bank_reconcile`, `bank_unreconcile` exist only as string literals in the migration and in the test, which inserts them straight into `platform.current_policy_permission_grants`.
- No Customize change kind and no AI drafter entry. So the brief's GENERIC requirement ("usable by any owner-built record through Customize and draftable by AI through the same path") is not met; the record files it as BANK-RECONCILIATION-2/-3.
- No committed path was ever exercised: every test flow runs in a transaction that is rolled back (test/postgres/bank-reconciliation.test.ts header comment and `flow`), so the deferred commit-time triggers (`ledger_approval_grants_receipt`, `ledger_entries_balanced`) never fire in any test. Add at least one flow that commits a deposit, a void and a completed reconciliation (disable only the trust-receipt trigger, as DEFERRED-REVENUE-1 does, and say so).

## Silent defects (fix before this can be made reachable)

1. MEDIUM — a deposited receipt can still be voided; books end wrong with no refusal.
   Lines 277-300 (eligibility read once, at deposit time) and 345-347 (the only later guard is "deposit matched"). Nothing stops the open-item void of a receipt whose line is `live` in `bank_deposit_items`.
   Scenario: receipts 10.00 + 25.00 deposited (Dr bank 35.00 / Cr undeposited 35.00). The 10.00 receipt is then voided through the normal receipt void: Dr receivable 10.00 / Cr undeposited 10.00. Undeposited funds is now -10.00 forever, the bank account still shows 35.00, the deposit stays `posted` with a voided receipt inside it, and no step refuses or reports it. The record lists this as ruling 3 + follow-up BANK-RECEIPT-VOID-GUARD; a follow-up does not make it non-silent.
   Fix (inside this migration, no edit to the open-item engine): a trigger on `platform.ledger_entries` insert with `reason_code = 'openItem.void'` that refuses (`bank.receiptDeposited`) when any line of an entry of the same (company, source_type_id, record_id) is live in `bank_deposit_items`; the deposit must take a lock that this trigger also takes so the two cannot race. Add a test (void refused while deposited, admitted after the deposit is voided) and an expected-red control that removes the trigger.

2. MEDIUM — a statement that does not add up can never be completed and can never be removed; the bank account is locked out of reconciliation for good.
   Lines 497 (a match requires the exact signed amount), 552-555 (complete requires every line matched and difference 0), 94-95 (one open reconciliation per account and currency), and there is no discard operation (actions are only statement/match/complete/reopen, line 143). Because every line must be matched one-to-one at its exact amount, `cleared` always equals the statement total when all lines are matched, so `difference` is fixed at import: closing - opening - sum(lines). Ruling 7 ("an imported statement need not add up; any gap shows as the difference") therefore creates a reconciliation that can never complete, and `bank_reconciliations_one_open` then refuses every later statement for that account.
   Scenario: owner types closing balance 3476 instead of 3475, or the CSV misses one line. Everything matches; complete says `bank.differenceNotZero: 1` forever; no new statement can be started.
   Fix: refuse at import when closing - opening <> sum(lines) (`bank.statementDoesNotAddUp: <gap>`), AND add an explicit, permissioned, audited "discard open reconciliation" step (new event action, releases its matches, frees the one-open slot). Change ruling 7 accordingly.

3. LOW — the "zero difference" check never reads the books. With exact one-to-one matching it is statement arithmetic only (see 2). Completion proves that every statement line was tied to a ledger line; it does not prove the ledger's bank balance agrees with the statement (unmatched ledger lines are simply ignored, and no outstanding-items figure is produced). Say this in the record and in the review card wording; do not call the result "reconciled to the books" until a book-balance/outstanding figure exists (follow-up BANK-CLOSE-CHECK).

4. LOW — deposit void racing a match. Line 345 reads "no live match on the deposit's entry" without a lock shared with `bank_apply_match` (which locks only the reconciliation row, line 446). Two concurrent transactions can commit a void and a match of the same deposit line; a later completion then contains a voided deposit. Take `FOR SHARE`/`FOR UPDATE` on the same row in both (e.g. match locks the `bank_deposits` row of the entry when one exists).

5. LOW — dates are unchecked. `date` of a deposit may precede its receipts (line 310) and a void `date` may precede the deposit (line 352); undeposited funds goes negative in between. Refuse a deposit dated before its latest receipt and a void dated before its deposit. Ruling 2 says "dated the day you void it" but the code takes any caller-supplied day.

6. LOW — the person who voids a deposit is not stored on the row (only `void_invocation_id`, line 43/355); `principal_id` stays the depositor. Add `void_principal_id` or an event row; deposits have no event table at all, unlike reconciliations.

7. LOW/to confirm — AI-employee approvals. `north_star_internal.ledger_grant_immutable` (db/migrations/0157_ledger_delegation.sql) pins the consuming AI issuance only for `ledger_books_close` / `ledger_books_reopen`. The six bank capabilities follow the same company-target pattern but are not in that list, so an AI-employee grant is consumed unpinned and the commit-time receipt check does not compare the delegation. Before these are registered in the executor, add them to the pin (or refuse AI principals) with a test.

## Announces-itself issues (one line each)

- Brief item not built: "unmatched statement lines can create a posting through an existing owner-visible document (bank fee, interest)". The packet posts nothing from a reconciliation; the owner must post a manual journal elsewhere and come back (follow-up BANK-FEE-PREFILL). State it as not built, not as a claim (claim 9).
- A statement with zero lines is refused (line 399), so a month with no activity cannot be reconciled; a gap is allowed instead.
- Statement lines cannot be added or corrected after import (append-only), which is why defect 2 needs the discard step.
- Starting a second statement while one is open fails with the raw unique-index error `bank_reconciliations_one_open` (test line ~975), not a named refusal.
- A void is refused with `ledger.accountInactive` if the bank or undeposited account was retired after the deposit (the writer only restores retired accounts for mirror entries; this void is a fresh `manual` entry, line 351).
- Reused `depositId`/`reconciliationId` fail with a raw primary-key error.
- `bank_reconciliation_review` shows bank-account journal lines to a holder of `bank_reconcile` who may not hold `journal_read`; state this in ruling 10.
- The deposit entry is kind `manual` with reason `bank.deposit`; check how the manual-journal list and "reverse" surface render it before it becomes reachable.
- Migration number 0184 is also claimed by DEFERRED-REVENUE-1; both bump `CLASSIFIED` (1229 -> 1235 here) and `expectedTableCount` (281 -> 287 here). Renumbered at integration. No reader rung claimed.
- `db/schema.snapshot.json` was hand-restored in two places ("collation order"); regenerate at integration rather than trust it.
- New tables use ENABLE + FORCE row level security with no policy and `REVOKE ALL ... FROM PUBLIC` only (lines 186-190); other ledger tables also revoke from `north_star_runtime` explicitly (0154 line 88). Add `north_star_runtime` to the REVOKE for parity.

## GRANT / REVOKE / SECURITY DEFINER / search_path (checked line by line)

- Every function sets `search_path = pg_catalog, pg_temp`. SECURITY DEFINER only on the six `platform.bank_apply_*` and the two reads; helpers and trigger functions are invoker.
- Lines 669-689 revoke all 18 routines from PUBLIC; lines 690-697 grant EXECUTE on the six applies and two reads to `north_star_runtime` only. No grant to any role in a role catalog, no new role. Correct as far as it goes.
- No existing function is replaced; the writer `ledger_write_entry` is called, not edited.

## Controls

All six are genuine (each removes the protection it names and the kill test asserts the harm is admitted): bank-deposit-once, bank-match-entry-once (both by raw insert against the index, which is the right way to test the backstop), bank-complete-difference, bank-match-company, bank-reopen-permission, bank-completed-locked. Evidence was run on c91e69a5; the only later commits (3aeef1718, 271f7776a) touch the classified count and the record, not the migration or test, so it still applies.
Missing: a control for defect 1 (receipt void while deposited), one for the deposit permission (`bank_deposit` replaced by nothing), and one for "deposit void refused while matched".

## Rulings for the owner that look wrong

- Ruling 7 (statement need not add up): wrong as built, see defect 2.
- Ruling 3 (refuse voiding a deposited receipt, later): the choice is right, deferring it is not, see defect 1.
- Ruling 2 wording does not match the code (any date accepted), see defect 5.
- Ruling 4/6 should say in plain words that completion does not compare with the books' bank balance, see defect 3.

## On the review framing

The "silent harm" framing steers away from the two things that matter most here: nothing can reach the engine, and one ruling creates a permanent dead end. Both are reported above although neither is a silent wrong posting.
