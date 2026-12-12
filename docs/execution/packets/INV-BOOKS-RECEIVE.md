# INV-BOOKS-RECEIVE — a confirmed goods receipt books its actual cost to inventory and GRNI, to the cent

Status: AMENDED (fix round done; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48844789712
INV-VALUATION P3 = X22 lane 1, as amended (design read amendments 2, 12, 13, 14; orchestrator ruling 2026-12-11) and BILL-CLAIM amendment 3.
Tier Critical (money; `db/migrations/**`; `inventory-posting-service.ts`). Base `origin/packet/TRAIN-3` `5ea65f0f`.
Migration **0141** (renumbered at integration). PG shard **64**. No new operation, query or reader rung. Stops: none.
Fix round: `docs/execution/reviews/INV-BOOKS-RECEIVE-review.md` findings 1-6 and the orchestrator ruling there.

**For a shop owner:** in a company that keeps stock in the books, posting a goods receipt also writes its journal in
the same step: Dr Inventory, Cr Goods received not invoiced, at the receipt's actual cost. A closed ledger day keeps the
stock and holds the journal until it is released; a receipt with no cost, or whose cost changed after you confirmed it, is refused.

## Claims
1. Enrolled receipt facts are `complete`; one cost component per movement: exact rationals, minor units rounded once per document and currency, half up, residual cents by largest remainder then line id.
2. Open ledger day: one balanced entry (one Dr asset / Cr designated clearing pair per movement) through ONE `ledger_write_entry` call, authorised by a claim whose digest comes from the same `ledger_entry_digest` the writer uses.
3. All-zero value: outcome `zeroValue`, no journal lines, no claim, no entitlement.
4. Unknown cost, unknown currency or mixed currencies refuse before anything commits (X22 A12, amendment 12).
5. Closed ledger day or inactive designated account: stock commits, outcome `held` (`ledgerClosed`/`missingMap`), zero writer calls.
6. `stock_release_hold` books a held receipt once from its stored facts, on an open instant no earlier than the receipt's own business day; a second release refuses.
7. A full reversal negates stored components and mirrors the stored entry line for line; a partial compensation refuses; reversing an unreleased hold refuses.
8. GRNI entitlements (BILL-CLAIM 4.1 shape): one per booked receipt movement with amount, quantity, item, unit, source, clearing account and clearing line; a full mirror writes one `stock_clearing_retirements` row per entitlement when it is decided, booked or held. Live entitlements equal the clearing balance once mirrors are booked.
9. `stock_books_reconcile(company)`: facts vs every inventory-asset line, held amounts, live entitlements vs GRNI; names the first booked movement whose entitlement amount, asset line or clearing line (account, amount, side) is not its stored component; one company only.
10. Enrolment requires `negativeStock: reject`, and an enrolled company cannot change it (D9, amendment 14).
11. A retried or competing receipt writes one entry and one outcome (kernel replay; test 1).
12. A manual journal still cannot touch the designated accounts.
13. (finding 1) Each valued line's attested cost status, unit cost and currency are re-read from the stored receipt line inside the posting; any difference refuses `stockAccounting.costChanged`, so a confirmation re-used after a failed post cannot book a superseded cost.
14. `stockAccounting.costOrder`: a receipt dated before a later valued movement of the same item refuses.
15. (amendment 3) A receipt reversal locks the original entitlements FOR UPDATE in ascending movement id after identifying the source entry and before closed-through; release of a held mirror does the same before the writer.

## Kernel functions touched (amendment 2 and BILL-CLAIM amendment 4; ledger-writer queue with ACCT-DOC-CORE, REVERSE-1, ME-3a)
- Replaced: `ledger_write_entry` (TRAIN-7 re-cut from ME-3a's 0145 body; only change: its digest is `ledger_entry_digest`, which also normalises ME-3a's dimensions), `stock_finish_legacy`, `stock_check_fresh`, `stock_movement_complete` (0104), the facts and outcomes CHECKs, the VIEW `ledger_claimed_origins` (one arm per issuer; BILL-CLAIM appends `UNION ALL`). `open_item_post_plan` NOT replaced.
- New: `ledger_entry_digest`, `stock_books_receive`, `stock_books_write`, `stock_rational_of`, `stock_release_hold`, `stock_books_reconcile`, `stock_negative_policy`; tables `stock_accounting_releases`, `stock_clearing_entitlements`, `stock_clearing_retirements`, `stock_books_claims`.
- Writer behaviour unchanged: golden test (subtest "the writer digest is the 0103 digest byte for byte") recomputes 0103's inline digest over every stock entry and a manual entry with a substituted role. Manifests re-run because they target the writer: ACCOUNTING-1-s1a-i, ACCOUNTING-1-s1a-ii, G12-DOCUMENT-POST-s1, X21-S1-COST-OBJECT, X22-S1A-GATES (26 entries retargeted to 0141), plus X22-S1B-RAILS.
- TS: `#post` (the attested image carries the line cost columns), `STOCK_BOOKS_REFUSALS` (+ costChanged, notHeld, releaseBeforeReceipt, negativePolicy).

## Decisions (one line each)
- Finding 1 fixed in SQL by re-reading the stored line (ruling option b); the image names the cost columns and the `known` option, the table comes from the storage projection.
- A held mirror retires its entitlements at once (reviewer item d's open question): no bill can claim goods already reversed; GRNI catches up at release, visible as the held amount.
- `reversal_entry_id` is NULL for a mirror that was held; its release row names the entry (tables stay append-only).
- `ledger_claimed_origins` stays one SELECT with the issuer comment; the test proves a second arm appends with `CREATE OR REPLACE VIEW ... UNION ALL` keeping names and types. No control: a wrong shape refuses loudly at migration.
- Bridge: `ledger-journal-core.test.ts` checks the manual role before the digest (one block moved) so ledger-role-from-account reds on its declared assertion.
- Redundant writer REVOKE not repeated in 0141 (CREATE OR REPLACE keeps 0103's ACL; repeating it superseded ledger-internal-execute).
- Holds and release stay in P3; release is setup-authority SQL; the released operation, worklist and hold count are owed to P6A.
- Schema snapshot regenerated on a C-collation cluster (en_US reorders overloads; the diff is 0141 objects only).

## Controls (`test/evidence/INV-BOOKS-RECEIVE.expected-red.json`, 22)
Kept: `books-one-rounding` · `books-closed-ledger-hold` · `books-partial-reversal` · `books-mirror-cents` · `books-reconcile-company` · `books-negative-policy`.
Retargeted: `books-unknown-cost` (refusal by name; finding 3) · `books-reconcile-names-cent` (whole per-movement check; the asset-only mutation survived the new entitlement check).
New: `books-reused-confirmation-cost` (1) · `books-mixed-currency` (3) · `books-zero-value` · `books-missing-map` · `books-held-reversal` · `books-rounding-line-order` · `books-cost-order` (2) · `books-entitlement-amount` (claim 8) · `books-reconcile-entitlement-amount` · `books-reconcile-clearing-account` (4) · `books-release-before-receipt` (6) · `books-entitlement-lock` · `books-retire-at-once` · `books-digest-normalisation` (amendment 3).
Claim 11 has no own red (kernel replay controls cover it).
Replays (sandbox recipe): INV-BOOKS-RECEIVE 22/22 at `af3af9b5`; writer-targeted 26/26; X22-S1B-RAILS + X22-S1A-GATES rest 16/16.

## Gates
- Local: typecheck, eslint, prettier clean; `regen-shared --check` clean; expected-red validate 1934/151 manifests; live-target gate 13/13.
- `test:unit` (one clean run on the final head): 1542/1542 at `e3a4af60` (executable tree = `af3af9b5`; unshallowed clone, frozen tree).
- `rental-customize-discovery`: 52/52, slowest step 46.3 s, walkthrough 98 s total (limit 90 s unchanged).
- PostgreSQL (sandbox recipe): `stock-books-receive` 22/22; `stock-accounting-rails` 18/18; `migrations` 10/10 (C collation); `tenant-completeness` 8/8 (245 tables).
- Full CI: not run (rides a train).

## Test it yourself
1. With the sandbox recipe: `node --import tsx --test test/postgres/stock-books-receive.test.ts` (~1 min): 10 @ 8.00 + 3 @ 0.3333 posts 81.00; a re-sent confirmation after a cost edit is refused; a closed day holds and releases; a full reversal puts both accounts back.
2. `SELECT * FROM north_star_internal.stock_books_reconcile('<company>')`: difference 0, first_movement null, entitlements = GRNI.

## Filed
- P6A: released hold operation + grant, hold worklist, hold count in ACCT-DOC-COVERAGE; a held receipt is invisible in the app until then.
- P12: reconcile as a declared query with `inventory.cost.read`; receipt review screen showing the journal.
- BILL-CLAIM BC-1b: D10 trigger on `stock_clearing_retirements`; the source-line columns are ready for its admission.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"INV-BOOKS-RECEIVE","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"af3af9b5f8a5eb30e869ec29f2f0b57862d2a6e5","changedPaths":["db/migrations/0146_stock_books_receive.sql","db/schema.snapshot.json","docs/architecture/posting-kernel-guarantees.md","docs/execution/packets/INV-BOOKS-RECEIVE.md","docs/execution/reviews/INV-BOOKS-RECEIVE-review.md","packages/postgres-provider/src/inventory-posting-service.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/ACCOUNTING-1-s1a-i.expected-red.json","test/evidence/ACCOUNTING-1-s1a-ii.expected-red.json","test/evidence/G12-DOCUMENT-POST-s1.expected-red.json","test/evidence/INV-BOOKS-RECEIVE.expected-red.json","test/evidence/X21-S1-COST-OBJECT.expected-red.json","test/evidence/X22-S1A-GATES.expected-red.json","test/evidence/X22-S1B-RAILS.expected-red.json","test/helpers/stock-books-fixture.ts","test/postgres/ledger-journal-core.test.ts","test/postgres/stock-accounting-rails.test.ts","test/postgres/stock-books-receive.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/inventory-posting-service.ts","name":"STOCK_BOOKS_REFUSALS"},{"path":"packages/postgres-provider/src/inventory-posting-service.ts","name":"translateInventoryPostingError"},{"path":"test/helpers/stock-books-fixture.ts","name":"stockReceipts"}]}
```
