Verdict: ACCEPT
3942c58a180b17a12cb944e0b8cbbbd88121a3a8

Second read, of 4a2b619a4..3942c58a18, by reading; no test was run. B1 is cured. No blocking point.

## B1, door by door

- **The rule** (`0327_credit_line_accounts.sql:101-106`): a credited line whose bill line was booked on Fixed asset is refused, whatever its amount. The role is the one proven against the bill's entry, so a bill type with one single account is covered too.
- **Page, button, assistant:** each issues through the same facts (`open_item_post_saved_facts`, line 202), in the review and again in the post.
- **A credit approved earlier:** the post works the plan out again, so it is refused then, with nothing posted.
- **Part of the line, or together with other lines:** refused as a whole. A credit of the other lines goes through.
- **Registered, withdrawn or disposed at the same moment:** the refusal does not ask the register whether to refuse; it only reads the number for the sentence. So there is no race and no lock is needed, and registering later finds the full cost on the account.
- **Test and control:** both orders, a part, a mixed credit and the 30.00 that goes through. With the rule taken out, the first refusal is missing and the test fails with "a credit took a fixed asset off its account". That is the control's text.
- **What else changed:** the text of the guarantee, the snapshot, one control and its count, and the S2 h test of PROOF-2, renamed and moved out of "cannot be set up". Nothing in it is weaker.

## Filed (no round)

- **The number of the asset** is told to anybody who may issue the credit, also without the right to see the register (`0191:587` asks for one of two rights there). It is only a number: no name, cost or value, and the refused void already says that such an asset exists. The house rule for credits is to name only what the person may read. Cure: read the number only where `ledger_may` holds for `assets_depreciate` or `assets_configure`; otherwise say "It may be in the asset register: ask whoever keeps it."
- **A disposed asset** is named too, with "withdraw that asset first", which cannot be done (`0206:149`). The advice to void the bill then takes its cost off the account a second time, because the void's guard lets a disposed asset pass (`0212`, older gap: 1,200.00 bought, disposed, voided gives -1,200.00). Cure for the words: name only an asset that is not disposed, and for a disposed one point to a journal entry. The guard itself deserves its own small piece.
- **The record** does not mention B1 yet, and "Gates" and the status are open. Stock, months and jobs are answered in its point 4, the cost added to stock under "Filed".

The join list and the runs of the earlier read below still hold. Add the new control `cla-asset-line-refused` to those that name the migration's file, and add the changed count in `expected-red-live-target.test.ts` to what the join must work out again.

---

# Earlier read, of 31e059b01d (B1 answered above)

Earlier verdict: REVISE
31e059b01d1786ebf24d702c60918bff86f6e70c

Code review by reading, against base 610cd3762. No test was run. One blocking point; everything else asked about holds.

## Blocking

**B1. A credit line by line takes a fixed asset off its account while the asset register keeps it.**

Where:
- `db/migrations/0327_credit_line_accounts.sql:52-104` gives each credited line the role its bill line was booked on, also `fixed_asset`; lines 264-270 then allow exactly that role.
- `packages/customization/src/open-item-posting.ts:21` offers `fixed_asset` to the lines of a supplier's bill, so Customize alone can build this.
- The guard that protects a registered purchase, `fixed_asset_source_guard` (newest text `db/migrations/0212_intercompany_reversal_asset.sql:94-122`), returns at once unless the entry is a void, a mirror or a reversal. A credit's entry is `openItem.issue`, so it passes.

Figures, first order:
1. A supplier's bill has a line of 1,200.00 on Fixed asset. The machine is registered from that entry, cost 1,200.00.
2. A credit line by line of 1,200.00 books Dr payable, Cr fixed asset. The account is 0.00; the register still says 1,200.00 and goes on writing it down.
3. Disposal takes the whole registered cost off the account (`0191_fixed_asset_register.sql:550-551`): the account ends at -1,200.00.

A part does the same: a credit of 200.00 ends at -200.00.

Other order: credit first, register afterwards. `fixed_asset_entry_stands` (0212:70-89) looks for voids and mirrors only, so registration (`0206_fixed_asset_gateway.sql:212` on) still accepts the bill's line at its full 1,200.00, although the account holds 0.00.

Why this packet: a void of that bill is refused (`fixedAsset.sourceCapitalized`), and a typed supplier credit books on expense, other expense or price difference. Before this packet no credit reached an asset account.

Cure, the smallest: refuse in words a credited line that was booked on `fixed_asset`, as lines with months or a job are refused, in `open_item_credited_roles` after the comparison with the entry. That closes both orders and needs no lock. Suggested meaning: this line bought a fixed asset; correct it through the asset, not by a credit line. Other lines of the same bill stay creditable. If the lane wants to allow it, it must refuse while an asset of that entry is not withdrawn (a disposed one too, its cost has already left the account), under `fixed_asset_source_lock`, AND make registration take live credits into account. That is more than this packet needs.

Red test: a bill of 1,200.00 on Fixed asset and 30.00 on 6000. The credit of the asset line is refused, registered or not, with nothing posted; the credit of the 30.00 goes through. One control (money).

## Checked, no fault found

1. Money: limits per line, per invoice and for tax are the old ones. Parts, several credits, shares, void of the credit and a bill with a live credit hold, now for supplier bills too. Supplier tax: the last credit takes exactly the rest.
2. Entry and lines: the sums are compared per kind of account, so by themselves they would not see two equal lines swapped. Lines cannot change after issue (only drafts can be updated, archived or restored), so there is no way to swap them. A zero line cannot be credited. A line without an account, two accounts of one kind, a retired account, a changed kind: refused.
3. Shop and department come from the links the bill was issued with, checked against its entry, also after the kind was taken back.
4. Bills of an older release are read by that release; bills without an entry are refused in words.
5. Locks unchanged: customer, then both papers in record order; the plan is worked out again under them.
6. 0327: search_path pinned, no SECURITY DEFINER added, EXECUTE revoked, every read keyed by tenant, environment and company; it starts from the newest texts (0326 and 0297). `staff_member_closed_part` unchanged.
7. Existing customer credit drafts give the same patches; the supplier choice is new. Judged from the code, not by comparing compiled bytes.
9. The tests carry the figures of the brief, and the three new controls remove what they name. Missing: B1.

## Filed (no round)

- FREIGHT-COST: a credit after the bill's cost went into stock can take the cost account below zero. The lane filed it; the typed credit does it today.
- A bill whose lines named a job, the job link removed later: the credit is booked without the job (older gap).
- Two active accounts of one kind and none chosen for it: refused with `ledger.ambiguousRole`, although the entry names the account.
- The test "setting put back" removes the field from storage in SQL; it is not a real rollback through Customize. The marks tests do a real one.

## The join with CREDIT-FREES-1 (read at 3a288b393a)

- Both bring a migration 0327, and STOCK-SPEED-1 has one too: renumber this one, with every control that names the file.
- No SQL function is restated by both.
- Both change: `open-item-capability-executor.ts`, `component-registry.ts`, `surface-runtime.ts`, `schema.snapshot.json`, `ci.yml`, `posting-kernel-guarantees.md`, `PROOF-2-list.md`, `expected-red-live-target.test.ts`.
- Executor, keep both: the `direction` handed to `#post` and `#creditWarnings`, and `ofDirection` around the refusals; and from CREDIT-FREES-1 `#creditFrees`, its choice of sentence, `#creditDocuments` and `#creditTakesBack` in the void.
- **Customer only:** CREDIT-FREES-1 asks "Bill it again?" for every credit with `credits`. After the join that includes supplier credits, in customer words. Ask it only for `direction === 'receivable'`, with a test.
- `component-registry.ts`: keep the supplier branch and the words per line, and CREDIT-FREES-1's sentence for a line credited in full in the customer branch.
- `ledger_mark_copied`: this migration renames and wraps it. SHOP-RESULT-2 and STOCK-SPEED-1 restate it, so they must come before this one; a later full restatement would drop the wrapper.

Run at the join: credit-line-accounts, credit-line-accounts-taxed, result-marks-taken-back, result-marks-credit, credit-invoice-after, credit-invoice-lines, credit-frees*, supplier-credit*, fixed-assets, sales-tax-live, the repointed controls of the four older packets, the schema snapshot.
