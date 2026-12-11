VERDICT: BUILD WITH AMENDMENTS (18 numbered amendments, section 4)

FOR THE OWNER (plain words)
The audit's picture of the books is true: trial balance and ledger detail work; company profit-and-loss, balance sheet, tax summary, month close, supplier aging and bank are not built; the built-in Sales and Purchasing screens write nothing to the books.
One claim is too generous: "what customers owe, with aging" is built and tested, but no business can switch it on from Customize today. The supplier-aging slice must fix that with one block for both customers and suppliers.
The five next steps are the right ones in the right order, all correctly marked Critical. The claim that steps 1 and 2 can be built side by side is not supported; plan them one after the other.
Before any report ships, each must say how many issued documents are missing from the books, or it will quietly show wrong totals.

Read of origin/packet/ACCOUNTING-STATUS-1 @ 35dc0da20 against origin/main @ aae9fe1a0 (the audit's stated base; main has not moved). The packet commit touches two docs files only (207 lines). Read-only; nothing edited, no pnpm, no checkout.

------------------------------------------------------------------
1. IS THE DONE / PARTLY / NOT-STARTED MAP TRUE ON MAIN?
------------------------------------------------------------------
Focus rows:
- Trial balance and GL detail: TRUE. reports.ts:18-20 declares both queries; 0106:62 is ledger_report_page; 0106:142 rolls prior-year income and expense into "Prior years' earnings"; the provider calls it at ledger-report-read-model.ts:372.
- Company P&L and balance sheet absent: TRUE. No profit/loss or balance-sheet query, function or surface in packages, apps or db. Only the per-cost-object P&L exists (0102:669).
- Built-in Sales/Purchasing do not post: TRUE. receivables-, payables- and the shared settlement-capability-executor.ts contain no ledger call; each header says "No ledger" (receivables :12, payables :16, settlement :55).
- Month close: TRUE for the books. ledger_set_closed_through (0071:273) has no caller except the grant list (0071:474). INCOMPLETE: the audit does not mention that Inventory already ships a per-company period lock with "Close period through" and "Reopen to" Tasks (packages/domain/src/inventory/period-lock-workspace.ts:1-11; test/postgres/period-lock-commands.test.ts). Slice 3 must build on that fact.
- AR aging "Works (declared types)": OVERSTATED. The engine, reader and tests are real (open-item-detail.ts:205-234, :263). But `openItemAccount`, the declaration that turns the balances page on, appears only in canonical-model, compiler, web, serving and test/helpers/open-item-account-fixture.ts. It has zero hits in packages/customization, packages/domain, apps/api and apps/web/release. No shipped app page and no Customize member declares it. The same holds for customer statements (0124), which hang off that page. Correct state: "engine done, reachable only from a test fixture".
- AP aging "Partly": true, with the same reachability gap.
- GST/PST summary, bank, QBO, source-version reader, posting rules (addPostingRule etc.): absent, as stated.

Other rows spot-checked and correct: 1a-i, 1a-ii, 1a-iii, tax catalog, document tax, open-item posting (untaxed, taxed, payable), issue review, cost objects, calendar.

------------------------------------------------------------------
2. CITATIONS CHECKED (over 50 file:line citations; none points at the wrong line)
------------------------------------------------------------------
Correct:
0071:28-29, :76, :114, :122, :163, :193, :273, :312, :474
0072:52-62, :97, :129, :147
0073:23, :210
0074:428, :475, :548
0079:144
0081:19, :71, :86
0083:127, :165
0085:60
0093:2, :8, :38, :49, :224, :270
0094:232
0096:3
0102:11, :669
0103:73, :214
0106:62, :142
0124:181
reports.ts:18-20
draft.ts:388-389, :524
ledger-report-read-model.ts:108, :372
open-item-detail.ts:23, :70, :205-234, :263
open-item-schema.ts:20
receivables-capability-executor.ts:22, :134
ledger.md rows 357, 361, 363, 367, 372, 376, 380, 390, 391, 392, 400, 401, 406

Wrong or misleading (statements, not line numbers):
a. "AR aging: Works" and "Customer statement" as usable today: see section 1.
b. "Month close: no operation, Task or reopen path" omits the existing Inventory period-lock Tasks.
c. Slice 1 offers "a basis/shape parameter on" ledger_report_page. That function already has a `basis` parameter with values ordinary, fiscal and earnings (declared at 0106:64, checked a few lines past :80). The option as written collides with it.
d. Slice 3 "Serial ... (it takes the company row FOR UPDATE that each writer reads FOR SHARE)" gives a runtime-lock reason for a lane-ordering rule. The conclusion (run alone) is acceptable; the reason is wrong (AGENTS section 3 orders lanes by mount chain and posting kernel).
e. Slice 5 calls s1 "read-only". It creates tables and stores confirmed matches. It writes no journal, which is the true claim.

Not verified: open-item.ts:30, document-tax-schema.ts:40, customization/apply/open-item-posting.ts:20, ledger.md rows 300, 313, 323, 351, 355, 356, 365, 366, 371, 375 and 378, the "No row" ledger claims for the eight packets, the PAYABLES.md discrepancy, and whether scripts/check-records.sh passes on the packet (not run).

------------------------------------------------------------------
3. EACH SLICE: BUILDABLE AS WRITTEN?
------------------------------------------------------------------
Order (statements, tax summary, close, supplier aging, bank): right for a small Canadian business. All five Critical: right. One migration per slice: stated for 1-3, "none" for 4, and vague for 5 ("yes") which must become one per sub-slice.

Slice 1, P&L and balance sheet: buildable after amendments 1-5. Size M is right. Grounded in real code. Gaps: collides with the existing `basis` parameter; the period arithmetic is under-specified; subtotals "by role class" cannot show gross profit because cost of sales and bank fees are both class "expense" (0071:67-70); no coverage line; diverges from the plan's "general report variants" without saying so.

Slice 2, tax return summary: buildable after amendments 6-8. Size M is right. The data exists: direction and effect (0081:25-26), tax point (0081:28), per-component tax, recoverable share, taxable and exempt base (0081:71-76), withdrawals (0081:86). "Parallel-safe" with slice 1 is unsupported (amendment 16).

Slice 3, close and reopen: buildable after amendments 9-11. Size S-M is right. The books-start pattern it copies is real (0074:428). The raw setter validates nothing (0071:273-280), so every check lives in the new definers.

Slice 4, supplier aging: NOT buildable as written to any owner-visible result. "Extend open-item-account-fixture.ts" ships a test, not a page. Re-scope per amendments 12-14; size becomes M and it stays migration-free. The reader is direction-generic and "side" is relative to the counterparty (open-item-schema.ts:20-22), so no engine change is expected.

Slice 5, bank: buildable after amendments 15 and 17. L in two sub-slices is right. s1 is parallel-safe with respect to the journal. The dependency "slice 3" is weak: reconciliation is used before a close, but s1 does not need close to exist. s2 only stages manual-journal drafts through the existing path (draft.ts:524), so it does not enter the posting kernel; "serial" is harmless caution.

Not in the five (built-in Sales/Purchasing posting): correctly raised as a design fork for the orchestrator. It needs a ruling earlier than the audit implies (amendment 18).

------------------------------------------------------------------
4. AMENDMENTS A LANE MUST APPLY BEFORE BUILDING
------------------------------------------------------------------
Slice 1 (P&L and balance sheet)
1. Do not change ledger_report_page's signature or its `basis` values. Add one new read function beside it that reuses ledger_report_access (0106:28) and carries the same control classes as LEDGER-REPORTS-1 (company grant, company facts, civil end, side, fiscal, one snapshot, withheld).
2. State the period arithmetic: whole months from ledger_balances strictly inside [from, to], raw lines only for the leading and trailing partial months. Today's function has a trailing edge only. Add a red for a mid-month From date, and a test that a 12-month P&L over more than 10,000 lines still answers instead of returning "narrow".
3. Subtotal by role, not only class: revenue, other income, cost of sales, gross profit, expenses, other expense, net. The balance sheet keeps "Prior years' earnings" plus one computed current-year row, and asserts assets = liabilities + equity per currency.
4. Building block: the plan (ACCOUNTING-1.md:80) says statements land as two general report variants (read-model source; subtotal and computed rows). Build that general form on the existing record-inquiry block, or stop for an orchestrator ruling. Two bespoke queries with a rule-17 line that only names accounting is not acceptable under "one generic block every business can use".
5. Coverage line on both statements, and on slices 2 and 3: "Posted through" (deferred from LEDGER-REPORTS-1 S1, note 5) and a count of issued documents in the period with no journal entry. Count dispositions marked `undeclared` (0083:137) AND issued money documents that write no disposition at all, which today means the built-in Sales and Purchasing documents. Resolve those from the released declarations by canonical ID; the Books read and its migration must not name Sales, Purchasing or any first-party entity (ACCOUNTING-1.md:103 and the name-law guard, :47). If the count cannot be made generically, that is a stop for the orchestrator, not a reason to drop the line. Without it a statement silently understates. Red: an issued document with no entry in the period leaves the count at zero.

Slice 2 (tax summary)
6. Name it "GST and PST return summary". The starter has GST, BC PST, SK PST and MB RST only (0072:52-61); HST appears only when a tenant adds the code. Keep return-line labels as a label map, no filing.
7. registration_id is nullable (0081:76). Show an "unregistered" bucket per jurisdiction; never drop those rows. Show taxable base and exempt base beside the tax, and recoverable and non-recoverable input tax separately (PST is not recoverable).
8. Fix the void rule so a filed period cannot change later. "Issued, unvoided" evaluated today rewrites a past period when a document is voided afterwards. Report a withdrawal in the same period as its reversing journal entry, and prove it with a red: a void in December does not change an October summary already read. I did not trace how the void entry is dated (the plan takes its day from the issue facts, 0103:200); the lane reads that first and aligns the summary to it. withdrawn_at (0081:89) is a timestamp, so it becomes a date only through the company business-day resolver. Keep the ledger tie-out and its difference flag as written.

Slice 3 (close and reopen)
9. State how the books close relates to the existing Inventory period lock, which already has Close and Reopen Tasks per company. Minimum: same wording and Task shape, both dates shown side by side on the company page, distinct labels ("Books closed through", "Stock closed through"). Merging the two locks is a product-visible fork: stop for the orchestrator (AGENTS section 3 STOP d) rather than decide in the lane.
10. The new definers must carry every check, since the setter has none: expectedPrior compare (as books start does), refuse a date before books start, refuse a future date, close only moves forward, reopen only moves back and needs a typed reason. Reopen gets its own permission, separate from close. Both are humanRequired confirmation operations. One red per check.
11. Drop the "serial because FOR UPDATE" reason. Record instead: it adds operations to the Books module and a migration, so it runs after slices 1 and 2 on the mount chain. It does not edit ledger_write_entry and must not.

Slice 4 (supplier aging)
12. Re-scope to one Customize member that declares an account-balances page for either direction (customers or suppliers), plus its AI draft kind, so any business turns on balances, aging and statements for its own declared types. This is the building-block rule and it also makes the existing customer aging reachable. Update the audit's AR aging and statement rows to "engine done, not reachable from Customize".
13. Make the page labels follow the direction. Today they are customer-worded: "Open charges", "Unapplied credit", "Net owed" (open-item-detail.ts:268-270). Keep the reds listed (a receivable in the payable population; credit sign).
14. Supplier payment totals: sum issued, unvoided payment documents by payment date, per supplier and currency. Do not sum applications: an unapplied prepayment is still a payment, and an application date is not a payment date. First check whether the existing grouped report over the declared payment type already gives this; if so, ship no new code for it.

Slice 5 (bank)
15. s1 amendments:
   a. Reuse the existing import and file staging (0107 record_import_jobs, 0136 files staging) instead of a new uploader. CSV first; OFX is over-built for the first slice.
   b. Do not dedupe by date, amount and reference. Two real same-day same-amount lines would be dropped silently. Identify a line by file digest plus line position, detect overlapping statements, and show suspected duplicates to a person.
   c. Matching must be many-to-one with exact sum equality. Receipts may post to undeposited funds (customization/open-item-posting.ts:19), so one deposit covers several receipts, and card settlements arrive net of fees.
   d. A match is a person-confirmed record; a matched ledger line cannot be matched twice; voiding a matched document breaks the match visibly.
   e. One migration for s1, at most one for s2. Add a finalized reconciliation record (statement, closing balance, who confirmed, when) so "reconciled" is a stored fact.

Cross-cutting
16. Parallel claims. "Slices 1, 2 and 4 run in parallel" is unsupported for 1 and 2. "No journal write" only clears the posting kernel. Slice 1 mounts queries in the Books module and will touch builder.ts, the reader-rung registry, the released app JSON and engines.manifest (see LEDGER-REPORTS-1 changedPaths). The slice 2 brief does not say where it mounts; its ledger tie-out implies Books. AGENTS section 3: two verticals that mount the same module run one after the other. So: slice 2 names its module; if it is Books, the order is 1, then 2, then 3. Slice 4 and slice 5 s1 are parallel-safe with those and with each other.
17. In-app AI. No brief mentions it. Each slice must state: the new reads are available to the assistant under the same grant as a person; every new operation is added to packages/domain/src/app/capability-children.ts so the planner can plan it; close, reopen, match confirmation and adjustment posting stay humanRequired (the AI proposes, a person saves). Any limit on the assistant (for example "may propose but not confirm bank matches") is an owner setting with a Recommended preset, not hard-coded. I found no such preset mechanism under the names searched; the lane must locate the real one or report it missing.
18. Built-in Sales/Purchasing posting: get the orchestrator's ruling before slice 2 ships, not "before slice 5". A tax summary and P&L over books that omit every built-in invoice and bill is the largest silent-harm risk in this plan; amendment 5 makes it visible, the ruling decides whether to close it.

Gates: no amendment weakens a gate. Each slice keeps Critical tier, one discriminating red per silent-harm claim, and a "Test it yourself" under ten minutes.

## Orchestrator ruling (2026-12-11)

BUILD WITH AMENDMENTS 1-18. Every accounting slice lane applies the amendments that touch its slice before its
final commit and lists them in its record.
- Statements and tax return were started in parallel (owner: everything parallel). They LAND serially:
  ACCT-STATEMENTS-1 first; ACCT-TAX-RETURN-1 adopts the generic report form statements builds (amendment 4) in a
  follow-up round before its review if it built its own, and lands after statements in the train.
- Amendment 4: statements build the general report variants on the existing record-inquiry block; no bespoke
  accounting-only queries. If that is not possible, STOP in the record for an orchestrator ruling.
- Amendment 5 (coverage line: "Posted through" + issued documents with no journal entry, resolved generically)
  is required on statements, tax return and close. If it cannot be done generically, STOP in the record.
- AP aging builds ONE aging block for customers and suppliers, reachable from Customize (closes the AR gap too).
- Amendment 9: merging the books lock with the Inventory period lock is a product fork; slice 3 keeps them
  separate with matching wording ("Books closed through" / "Stock closed through") unless the owner rules otherwise.
