# ACCT-DOC-POSTING-DESIGN — built-in Sales and Purchasing documents post through the one open-item path, with tax evidence

Status: DRAFT (design; design read owed)
CI tier: docs
Design only, no product code, no migration, no tests · Critical paths touched: none · stops: none taken (five named, note §8).
Base `origin/main` `aae9fe1a0`. Note: `docs/design-notes/ACCT-DOC-POSTING.md`. Charter: stop ruling item 4,
`reviews/ACCT-TAX-RETURN-1-stop-ruling.md` on `origin/packet/ACCOUNTING-STATUS-1` `8e4da021c`. Adopts and completes
the unmerged X35 design (`origin/notes/X35-FIRST-PARTY-OPEN-ITEMS` `d93e125cc`).

## Summary
The built-in invoice, customer payment, customer credit, bill, vendor payment and vendor credit become declared open
items with declared document tax and a posting rule, run by the open-item core. They reach `open_item_post` →
`ledger_write_entry` unchanged: no second writer and no bridge. The settlement engine ("No ledger",
`P/settlement-capability-executor.ts:55`) is deleted after both families cut over. A shared Books read counts issued
documents with no journal entry generically, from the released `openItems` declarations by canonical ID.

## Claims
1. The built-in documents gain no new journal writer. Every entry comes from `open_item_post` through `ledger_write_entry` (note §2, §7).
2. Built-in tax evidence cannot be derived from stored built-in documents (combined percent, no code on lines). It is assessed from catalog codes at issue. It is never back-filled or split (§1.1, §5).
3. Void, dispositions, company/tenant walls, idempotency and period locks are the core's, cited on main (§1.2, §7).
4. The coverage count is generic: its population is every `openItems` declaration in the active release. It names no first-party entity (§4).
5. Before S3 the count cannot see built-in documents. No statement or return is mounted before S3 (§4, Q7).
6. Existing rows: none migrated. Pre-tenant re-baseline. A tenant existing before S3 is a STOP that needs an opening open-items slice (§5).

## Decisions
- Declared documents over a declaration bridge: the bridge keeps two money engines, has no tax evidence and makes the count non-generic (note §2).
- X35 is adopted as the cutover mechanics. This note re-grounds it on main and adds the count, the existing-tenant path, the before/after and reds.
- The count buckets are posted, no disposition, undeclared, books not started and zero total. Zero total is shown but not counted missing (§4).
- v1 bills post to a declared expense ("Purchases") role. Stock-enrolled companies keep stock bills as drafts until a bill-claim issuer exists (Q5).
- The counter sale takes two confirmations until the R4 batch writer exists, because the writer allows one call per transaction (`0103:36-38`) (Q8).

## Slices
- S0 ACCT-DOC-COVERAGE: shared count, one migration (a Books read), after ACCT-STATEMENTS-1 (note §6 S0).
- S1 ACCT-DOC-RECEIVABLES: Sales cutover, one migration (issue-with-application, zero-total void) (§6 S1).
- S2 ACCT-DOC-PAYABLES: Purchasing cutover, one migration (live reference or stock-bill guard) (§6 S2).
- S3 ACCT-DOC-RETIRE: delete the settlement engine plus the structural coverage check, no migration (§6 S3).
All Critical, serial with each other and with every posting-kernel or Books-module lane.

## Controls (named for the build; silent-harm only)
- S0: issued record with no disposition counts zero; company B counted in A; post-window void rewrites the window; zero total counted missing.
- S1: X35 sale reds (discount, per-line GST rounding, PST via GST binding, wrong invoice applied, cross-company review, legacy route); a payment issued without its application; a replay creating a second entry.
- S2: X35 purchase reds (landed charges); recoverable GST in cost; stock-enrolled bill issued as expense; reference case-collision; void leaves the input-tax claim live.
- S3: a restored legacy registration passes activation; S0 is not zero after both journeys on a fresh release.

## Gates
`scripts/check-records.sh` (docs-only commit). Design read owed before any build (stop ruling item 4).

## Owner questions (recommended answer)
- Q1 Declared or bridge: declared.
- Q2 Back-fill or start date: never back-fill. First tenant only after S3. Otherwise books start is the visible cut-off, with an opening open-items slice first.
- Q3 Rounding: per component per document on new documents. Issued documents are never recomputed.
- Q4 Credits: select the original lines, or an explicit exempt allowance.
- Q5 Stock bills: expense (periodic) in v1. Stock-enrolled companies wait for claims.
- Q6 Cash: payments in go to undeposited funds. Payments out come from one mapped bank account per company and currency.
- Q7 Statements before S3: no.
- Q8 Counter sale: two confirmations until the batch writer lands.

## Test it yourself
Read note §0 and §9 (the owner's before/after); each slice's own "Test it yourself" is in note §6.
