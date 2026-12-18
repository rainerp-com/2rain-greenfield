FIX LANE FIXED-ASSETS-1. Continue branch packet/FIXED-ASSETS-1 from its current tip (git fetch origin; git switch packet/FIXED-ASSETS-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/L21.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS (owner delegated; record under 'Rulings for the owner' as taken, replacing your rulings 1 and 6): (1) accumulated depreciation is its own account role (contra-asset), distinct from asset cost, so a depreciation or disposal line can never be registered as a new asset's cost; (2) disposal proceeds may go only to a cash/bank, receivable or clearing account, never to the asset's own cost or accumulated-depreciation account, and a disposal journal never carries two lines on one account; (3) a capitalized cost must still stand: a voided or reversed source line cannot be registered, and voiding the source of a registered asset is refused until the asset is retired (or retires it in the same transaction with a reversing entry); say which you built. ALSO FINISH the capability: callers, audit rows, permissions in a role catalog (separate permission, granted to no role by default beyond the owner), and a Customize path with screen form and AI drafter entry so any owner-built record can be made a depreciable asset through draft-preview-independent-approval.

===== REVIEW =====
VERDICT: REVISE e629e656c685f6ef3134b123aaf9b6ff4a03cece

Reviewed: origin/packet/FIXED-ASSETS-1 at e629e656c685f6ef3134b123aaf9b6ff4a03cece, diff from merge-base 3071170a5 (expected base). Read-only review; no test was run. All line numbers are in `db/migrations/0184_fixed_asset_register.sql` at that SHA unless another file is named.

You (the fix lane) have not seen this review. Fix the two silent defects, add a control for each, keep everything else as is.

## Silent defects (must fix)

### S1 (medium) — disposal can leave a balance on the asset's own accounts
Where: `fixed_asset_dispose`, line 455 (`fixed_asset_account(company, proceeds_account, NULL, ARRAY['asset'])`).
The proceeds account is accepted when it is any active, non-control, non-stock account of class `asset`. The asset's own cost account and its accumulated-depreciation account are both `role.fixed_asset`, which is class `asset`, so both pass. Verified: neither the writer nor `platform.ledger_lines` (0071: primary key is entry + line number only) refuses two lines on one account.
Failing scenario: machine cost 1,200.00, accumulated 200.00, sold for 900.00, the person picks account 1500 Equipment (the asset account) as "where the money went". Entry: Cr 1500 1,200.00, Dr 1590 200.00, Dr 1500 900.00, Dr loss 100.00. Balanced, accepted, asset marked disposed, and 900.00 stays on the equipment account for an asset that no longer exists. Same with the accumulated account (1590 ends 900.00 in debit). This is exactly the brief's named harm "disposal leaving a balance on the asset", and the existing control `fa-disposal-clears` does not cover it.
Fix expected: refuse (`fixedAsset.accountRefused` or `fixedAsset.invalidDisposal`) when `proceeds_account` equals `a.asset_account_id` or `a.accumulated_account_id`. Whether proceeds may go to ANOTHER fixed-asset account (a trade-in) is an owner ruling: add it to "Rulings for the owner", do not decide it. Add a PostgreSQL test and an expected-red control that removes this refusal and reds with the missing-rejection message.

### S2 (medium) — the "already posted cost line" is not checked to be a real, still-standing cost
Where: `fixed_asset_register`, lines 267-274.
(a) The "source entry was reversed" check (line 272) looks only at `ledger_entries.reverses_entry_id`. The writer sets that column only for kind `reversal` (the scheduled reversal of a manual entry, `0155_open_item_carry_in.sql` writer body: `reverses := original_entry` only inside `IF kind = 'reversal'`). A voided bill is mirrored with kind `posting` / reason `openItem.void`, where `reverses_entry_id` is NULL. Scenario: a 1,000.00 equipment bill is posted and then voided; the person registers the asset on the bill's debit line; the register accepts it at cost 1,000.00 and depreciation posts 1,000.00 of expense for a cost that is not on the books. Nothing reports it.
(b) Any debit line on a `role.fixed_asset` account qualifies, and accumulated-depreciation accounts are the same role (owner ruling 1). So the Dr-accumulated line of this block's own depreciation reversal (line 399-404) or of a disposal entry (line 450-452) can be registered as the "cost" of a new asset. Scenario: reverse May depreciation of 333.34, then register a new asset on the Dr-accumulated line of that reversal entry (line 2: the mirror keeps the original's line order, so line 1 is the Cr expense): a 333.34 asset appears from nothing and depreciates.
(c) Not blocked after registration either: the record itself lists "a void of the capitalized bill must retire the asset (not blocked today)" as a follow-up. That is a silent wrong amount, not a follow-up, for a Critical money packet.
Fix expected: at registration refuse a source entry that has any mirror (find the mirror the way the open-item void records it, not only `reverses_entry_id`; if there is no general "this entry was mirrored" link in the journal, STOP and say so rather than guess), refuse a source entry whose `rule_id` is one of the three `fixed_asset_*` rules, and refuse a source account that is the accumulated account of any registered asset (and an accumulated account that is the cost account of any registered asset, or that already carries registered cost lines). For (c), either make the void/reversal of a capitalized entry refuse while an undisposed asset points at it, or make depreciation and disposal re-check the source line under the asset lock and refuse (`fixedAsset.costLineRefused`). Add tests and one expected-red control per refusal.

## Low (list, fix if cheap)

- L1 line 483: `fixed_asset_read` reports `netBookValue = cost - accumulated` for a disposed asset (e.g. 1,000.00 for a machine already sold). Report 0 or omit it when `disposedOn` is set.
- L2 line 434: a disposal replay compares only date and proceeds. A retry with a different proceeds account or a different `expectedGain` returns `replayed: true` instead of refusing. Store and compare the proceeds account, or refuse.
- L3 no upper bound on the month: a person with `assets_depreciate` can post every remaining month today, dated in the future (the writer has no future-date limit). Rule it (refuse months after the current business month) or list it as a ruling for the owner.
- L4 `in_service` is free text from the person and may be earlier than the cost entry's accounting date, so depreciation can be dated before the purchase was booked. Refuse `in_service` before the source entry's date or list as a ruling.
- L5 `entity_id`/`record_id` are never checked to be a live owner-built record of this company (any UUID is accepted). Record says FIXED-ASSETS-3; until then the "any owner-built record" claim is unproven and the journal carries a `source_type_id`/`record_id` nobody validated.
- L6 a zero-amount period writes its row without going through the writer, so it is accepted in a closed month. Harmless to money; say so in the record or check `closed_through`.

## Announce-themselves issues (one line each)

- No caller: nothing in the product constructs `PostgresFixedAssetService`; no gateway operation, no screen. The three permission IDs are in no role catalog, so no published role can grant them; the test inserts grants directly into `current_policy_permission_grants`.
- No audit row: postings carry only `posted_by`/`registered_by` columns; the trust plane writes nothing (record admits it, FIXED-ASSETS-2). Must land before any role can hold the permissions.
- Not generic in the sense the brief asked: no Customize change kind, no scripted AI drafter path, no draft/preview/independent-approval. The SQL is record-agnostic, but an owner cannot declare a depreciable record. Record lists it as FIXED-ASSETS-3; the brief asked for it in this slice. Say plainly in the record that the brief's "expose through Customize and the drafter" is NOT met.
- An asset whose in-service month is before the company's books start can never depreciate (period 1 refuses `ledger.beforeBooksStart` and periods must post in order). No way to carry in existing assets with opening accumulated depreciation. List as a follow-up.
- A depreciation in a month that was later closed cannot be reversed until reopen (ruling 4, announced by `ledger.closedBooks`).
- Disposal cannot be undone (no reversing disposal). The brief asked reversibility for the run only; list as a follow-up.
- Registering a second asset on the same record or cost line surfaces a raw unique-violation, not a named refusal.
- Migration number 0184 collides with INTERCOMPANY-1's 0184; renumber at integration. `CLASSIFIED` 1229 -> 1235 and `expectedTableCount` 281 -> 283 also collide with other packets.
- GRANT/REVOKE/definer lines checked exactly: all six `platform.*` functions are SECURITY DEFINER with `search_path = pg_catalog, pg_temp`, revoked from PUBLIC, EXECUTE to `north_star_runtime` only; tables revoked from PUBLIC and runtime, RLS enabled and forced, no policies (same pattern as 0154). Helpers are not definer and not granted. No defect found here.

## Controls that are not genuine

- `fa-cost-line-company`: the mutation does not remove the protection. With it applied the cross-company line is still refused (by the account lookup, and the composite foreign key would refuse after that); the test only reds because the error name changes from `costLineRefused` to `accountRefused`. It certifies nothing about crossing a company boundary. Replace with a mutation that, alone, lets a cross-company registration succeed, or state the layered protections and control each.
- `fa-disposal-clears`: the mutation ADDS reversed amounts to the sum; it does not remove a protection. It shows the test notices a wrong accumulated figure, not that a balance cannot be left on the asset (see S1, which it misses). Keep it if you like, but add the S1 control.
- `fa-never-below-residual`: genuine as a red, but note the second kill expects `fixedAsset.belowResidual`, i.e. the guard at line 354 still fires under the mutation. The guard itself (line 354-355) has no control: deleting it alone stays green. Acceptable; say so.
- `fa-period-once`, `fa-total-exact`, `fa-explicit-permission`: genuine.

## Not read / kernel doc

- `docs/architecture/posting-kernel-guarantees.md` gets no row from this packet although it adds three posting rules that use kind `posting` with new rule IDs and reuse `source_header_revision`/`source_line_set_version` as generation/period. Add a row (INTERCOMPANY-1 did). The doc's row "every posting writes trust rows (audit, change, outbox, semantic receipt)" is about inventory postings; these postings write none.
- `packages/canonical-model/src/fixed-asset-depreciation.ts` and its unit test were NOT read; the SQL arithmetic was checked by hand (5/10, 15/10, 1000/3) and totals are exact.
- No reader-rung number is claimed. Migration number claimed: 0184.

## Framing note

The review framing did not steer the verdict: both silent defects are in the brief's own list (balance left on the asset; cost counted that is not there).
