# BILL-ISSUE-APPROVED-1 — boundary: a matched stock bill cannot reach approval

Status: blocked on a migration (shared SQL contract). No product code changed.
Regression: `test/postgres/staff-receipt-payable.test.ts`, block "BILL-ISSUE-APPROVED-1 boundary".

## Where the real path stops

The staff issue of the matched split bill (CAD 8 + CAD 12 against one CAD 20 receipt) goes
`OpenItemCapabilityExecutor.prepareIssueReview` (open-item-capability-executor.ts:1231)
→ `platform.open_item_issue_posting_review` (0096) → `open_item_post_preview`
→ `north_star_internal.open_item_post_plan` (0153:201). The plan raises
`openItemPost.stockLineExpense: northstar.ledger:role.expense` (0153:235) because a receipt-linked
line in an enrolled company may not take an expense counter, and the plan has no other leg for it.
The executor turns that into the 422 "Bill remains a draft" page (executor:1431). No review,
so no confirmation grant, so `open_item_consume_grant`, `#issue` and `#post` never run.
The regression pins this: exact refusal, zero approval grants for the bill, zero settlements,
one ledger entry (the receipt), no claim, no disposition.

The executor cannot connect the route alone:

1. The plan (SQL) must produce the clearing debit; the executor only reads it.
2. `ledger_write_entry` refuses any line on a designated account without a matching row in
   `north_star_internal.ledger_claimed_origins` (0155:240). That view has only the stock arm
   (0146:105); 0174 comments that BILL-CLAIM appends the bill arm. It is not appended.
3. `bill_clearing_claims` and `bill_stage_issue_splits` are revoked from the runtime roles; the
   executor's transaction cannot insert the claim. The claim must be written by the SQL issuer.
4. `bill_draft_splits` (0177:35) requires the draft state at the reviewed revision, but
   `open_item_post` runs after `#issue` moved the record to open at revision + 1.

## Bridge request (one migration, in transaction order)

All inside the executor's existing trusted transaction, after the confirmed grant is consumed.

1. **Review (0153 `open_item_post_plan`, replaced).** For a payable `openItem.issue/v2` rule that
   declares `counterRole.stockLines`, when every stock line has a receipt link and
   `reviewReceiptIssue`'s exact, unheld, untaxed conditions hold, emit legs
   `D <entitlement clearing account> = Σ exact shares` and `C <payable> = total` (one debit per
   clearing account, account taken from the entitlement, never the current map). Any other stock
   line keeps `stockLineExpense`. The leg set enters `postingDigest`, so the confirmation binds it.
2. **Stage before issue.** Add one SQL issuer step, called by `#post`'s caller before `#issue`
   (executor:808), at the draft revision the grant names: verify the grant is consumed in this
   transaction for this record and operation, insert `bill_clearing_claims`
   (`openItem.issue`, the grant id, the release), and call `bill_stage_issue_splits`
   with the plan recomputed from the locked draft (0179). Staged count = review line count.
   This is the only executor change: one call between consumption and `#issue`.
3. **Digest.** The claim's `inputs_digest` must equal
   `ledger_entry_digest(company,'posting',currency,day,legs,provenance)` (0146) of the entry
   `open_item_post` will write (0102:655). Either compute it in the step above from the same
   plan and provenance (`grantId`, `postingDigest`, header revision = draft revision + 1), or
   move the claim insert into `open_item_post` immediately before `ledger_write_entry` and keep
   only staging before `#issue`. The second is simpler and keeps one digest derivation.
4. **Admission.** Append `UNION ALL SELECT tenant_id,environment_id,company_id,release_id,
   claimed_xact,original_entry_id,inputs_digest FROM platform.bill_clearing_claims` to
   `ledger_claimed_origins`, and check in `bill_claim_posted` (0174) that the claim's
   settlements sum to the entry's clearing debit.
5. **Journal and disposition.** `open_item_post` writes the entry and the disposition as today.
   The deferred `bill_claim_posted` then finds disposition, grant, entry and origin in one xact.
6. **Reconcile.** `bill_clearing_reconcile` (0180) must then show the clearing account at
   0 for the billed receipt with `billed_minor = -2000` and no unmatched rows.

Owned files for the bridge: one new migration; the single call in
`open-item-capability-executor.ts` (`#issue` path, issue/v2 with stockLines only);
`test/postgres/staff-receipt-payable.test.ts` (flip the regression to the approved issue:
journal D clearing 2000 / C payable 2000, two settlements 800/1200, payable open 20.00,
replay of the same idempotency key returns the stored result without a second entry).
Normal (non-stock) issue semantics are unchanged by every step above.

## Facts the bridge must keep

- One `ledger_write_entry` per transaction (R4); the claim, stage and entry share the xact.
- A void still needs BC-2 (`openItem.void` claim negating the stored splits); out of scope here.
- Price or tax variance stays refused (`RECEIPT_ISSUE_EXACT_REQUIRED`) until D3 is ruled.

## BILL-CLAIM-ISSUE-EXACT-1 checkpoint (2026-12-16)

Status: **0181 in progress, no design stop.** Not pushed: the migration, executor change
and test are local only until the focused suite is green (no incomplete privileged path).

Shape (static gate clean: `analyse()` from `expected-red-live-target.test.ts` reports
0 superseded controls with 0181 applied):
- Move, not replace: `open_item_post_facts`, `open_item_post_plan` and the v2
  `platform.open_item_post` body are renamed (`ALTER FUNCTION … RENAME/SET SCHEMA`) and
  wrapped, so every existing control's body still runs. The runtime keeps exactly the one
  `platform.open_item_post(uuid,uuid,text,uuid)` grant; the moved body has none.
- Facts add `billClaims` only for a full-quantity, exact-share, unretired, untaxed,
  all-stock-line payable in an enrolled company; anything else plans and refuses as before.
- Plan: claims (receipt, line, quantity, share, stored account, open balance) are inside
  the confirmed `postingDigest`; legs are D stored clearing account(s), C payable.
- Post wrapper: locks the entitlements, rebuilds claims, inserts the claim with
  `ledger_entry_digest` of the confirmed body's provenance, calls the one writer via the
  moved body, then stores the settlements. Void of a claimed bill raises
  `billClaim.voidUnavailable`. Deferred `bill_claim_complete`: per account the entry net
  equals settled cents, and each touched receipt ends exactly fully billed.
- View arm for `bill_clearing_claims` added to `ledger_claimed_origins`.

Focused run evidence so far (`staff-receipt-payable`): preserved controls on a partial
(ineligible) bill, the swapped bill and review of the split bill as D 20.00 accrued
liability / C 20.00 payable with both claims all pass. The confirmed issue currently
returns `OPERATION_UNAVAILABLE`; diagnosing next.

Deviation to rule on: the lock, claim and staging run inside the post call, after `#issue`
in the same transaction, not before it: no runtime-reachable entry point exists between
grant consumption and issue without a new grant.

Known knock-on outside this lane's files: `test/postgres/staff-stored-charge.test.ts`
("a configured payable cannot expense a linked receipt…", ~line 353) uses an exact full
bill and asserts `stockLineExpense`; with 0181 it plans the clearing instead and needs
its assertion updated by the file's owner.

## BILL-CLAIM-ISSUE-EXACT-1: fixes for the Astra BLOCK on eb20e7994 (2026-12-16)

1. **Supplier and order match on the live route.** `bill_issue_exact_terms` reads the
   active release's installed definition, and only when the caller's binding and storage
   are that release's. It takes from that definition the published `receiptComparison`
   (the supplier relation on the order), the receipt line's one matched progress link
   (origin order line, item references and units), and the bill line's one reference to
   the order line. `bill_issue_exact_review` then checks each line against the saved
   records:
   - the receipt line has exactly one live origin;
   - the order's supplier is the bill's supplier;
   - the bill line names that order line;
   - the item matches on the receipt line and the order line;
   - the unit matches on the bill, receipt and order lines.

   Anything missing, ambiguous or mismatched returns no claims, so the ACCT-DOC-CORE
   stock expense refusal applies unchanged. The post wrapper share-locks the compared
   rows (bill lines, order lines, orders, receipt lines), then the receipts, then
   rebuilds the claims. The claims carry supplier, order, order line, receipt line and
   unit, so a change after approval no longer matches the confirmed digest.
   - **Narrow residue:** the bill line's unit column is found by the published charge
     column name (`chargeColumns.unit`), as `editable-charge.ts` does. No declaration
     names it. The next safe change is to declare the unit field beside `quantityFieldId`
     in `stockLines`.
   - **Price:** exactness is to the receipt's own cost (`deliveryCostElseOrder`), so the
     order's unit price is not compared.
2. **Claims stay internal.** The plan returned to the runtime shows ledger legs only.
   The claims are in the `postingDigest` input but not in its output. The post settles
   from its own locked facts.
3. **Controls.**
   - An owner-only review returns the first guard that refuses. The test asserts the
     guard per bill after chart setup:
     - partial quantity: the 2-unit bill at 8, and a 2-unit bill at the full 20;
     - line share: the swapped bill;
     - supplier: another supplier's bill.
   - The digest mutant changes only the digest input.
   - A new mutant puts the claims back into the returned plan.
4. **Rollback.** A test-only `AFTER INSERT` statement trigger on the settlements raises
   inside the live confirmed issue and is dropped afterwards. Nothing is left behind:
   the grant is unconsumed, the bill is still a draft at revision 1, and there are no
   settlements, journal, claim or disposition. The success that follows uses a fresh
   confirmation.
5. **Void: not proved live.** The released void's staff confirmation is refused before
   execution (OPERATION_CONFIRMATION_STALE) and mints no open-item approval grant. So
   `billClaim.voidUnavailable` in `platform.open_item_post` cannot be reached without
   fabricating a grant, which this lane does not do. The test pins that no void grant
   exists and that the books do not move.

Knock-on: `staff-stored-charge.test.ts` `wrongBill` (supplier B on supplier A's receipt)
is now refused with `billClaim.supplierMismatch` in the internal review, and with the
stock expense refusal at the route.
