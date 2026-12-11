VERDICT: FIX (4 numbered fixes, section A; 7 smaller items for the same round, section B)

FOR THE OWNER (plain words)
The GST and PST arithmetic is right to the cent for the cases tested, and the permission and company walls hold; I found no way to read another company or tenant.
Two dating rules are wrong and can put tax in the wrong return: a credit note lands in the ORIGINAL invoice's period (it rewrites a return already filed), and a void can be lost entirely when the invoice's tax date is later than the void.
The ledger check shows a difference when a tax date and a document date fall in different periods, but it cannot tell that harmless timing from a real error, so one can hide the other.
Nothing is mounted for people yet, so no business is affected today; fix the four items in the follow-up round already ordered, before this joins a train.

Read of origin/packet/ACCT-TAX-RETURN-1 @ 9c5ef39a9 against merge base aae9fe1a0. Read-only. NOTHING WAS RUN: every statement below, including the expected-red results, is traced by hand from the SQL and the tests. Tax-law statements (Excise Tax Act s. 232(3), GST34 line meanings) are from my own knowledge; web lookup was not available in this session, so the owner's accountant should confirm fix 1 before it is built.

------------------------------------------------------------------
A. FIXES (blocking)
------------------------------------------------------------------
1. Credit notes are counted in the original invoice's period. (0138:67-69)
   An issue event is dated on tax_point for every document. A credit-side document MUST declare its tax point, and the person enters the ORIGINAL's tax point (0081:150-153; TAX-2-design-read.md:69-70, E11; customization/src/apply/document-tax.ts:62-65). So a credit note issued in December for an October invoice lowers October's lines 101/103 (or raises a buyer's October ITC add-back) after October was read or filed. This is the same harm amendment 8 removed for voids. The ledger posts the same credit note on its document date (0102:514, :655), which is the period the Excise Tax Act uses (s. 232(3): the supplier deducts in the period the note is issued).
   The test cannot see it: its credit note carries tax_point_source 'documentDate' on its own day (test:201, :311-320), a state the real issue path never writes for a credit.
   Fix: date a credit-effect issue on its issue entry's accounting date (the document date); with no entry, use the company business day of the assessment instant (assessed_at, 0081:34), never the tax point, and count it in coverage. Red: a December credit note with a declared October tax point leaves October unchanged.

2. A void is lost when the void entry's day is before the tax point. (0138:54, :65, :72-74)
   `assessed` keeps only tax_point <= to_day, and a posted withdrawal is dated on the bare void_day. The void entry is dated greatest(today, document date) (0102:539). Nothing bounds a declared tax point in either layer: the SQL only checks it matches the assessment (0102:618), and the executor passes the field value through (open-item-capability-executor.ts:1023). Example: invoice dated 30 Oct, declared tax point 5 Nov, voided 31 Oct. October read: excluded (tax point after to_day). November read: the issue counts, the withdrawal (31 Oct) is out of range. The tax of a voided invoice stays reported for good, and nothing flags it except a November tie-out difference.
   Only the no-entry fallback clamps to the tax point (greatest(...)); the posted branch does not.
   Fix: withdrawal day = greatest(tax_point, void_day). Red for exactly this case.

3. A timing difference and a real error look the same in the tie-out. (0138:119-139, :185-191)
   The record's Decisions say a tax point in another period "shows as a tie-out difference, by design". It does, as one net number per component. For an issue event `day` equals `taxPoint` and the entry's accounting date is never returned, so the reader cannot explain the difference, and a timing difference can cancel a real error to 0.00. No test has a tax point different from the document date, so this behaviour is claimed, not shown. Claim 4 ("with every document posted the difference is 0.00") contradicts the Decisions line.
   Fix: return each document's entry accounting date, and split each tie-out row into "timing" (documents whose entry date is outside the period, and entries in the period whose document counts elsewhere) and "unexplained"; `taxReturnTies` is clean only when unexplained is zero. Correct claim 4. Test: an invoice with a declared tax point in the next month. (Fix 1 removes the credit-note share of these differences.)

4. The 20,000 cap counts the company's whole history, not the period. (0138:53-55)
   `candidates` counts every assessment with tax_point <= to_day. A business past 20,000 taxed documents in its lifetime gets "narrow" for the current period forever, and a narrower period does not help. Fail-closed, not silent, but the report stops working for a busy shop within a couple of years. Fix: bound by what the period needs (tax points in the period, plus withdrawals that can land in it). Test at the edge.

------------------------------------------------------------------
B. SMALLER ITEMS (same round; not blocking on their own)
------------------------------------------------------------------
5. The issue/void joins (0138:60-63) omit entry_kind='posting'. The unique index that guarantees one row (0083:123-125) is partial on that kind. Add the predicate so a second row can never double a document.
6. `sources` runs the dynamic visibility check for every event (up to 20,000) though only 500 are listed (0138:150-157, :192). Limit it to the listed rows.
7. Tests owed for branches that exist but are never exercised: withdrawal with no reversing entry and `withdrawalsWithoutEntry`; a visible (not withheld) source identity; exempt base; non-recoverable GST; the federal bucket fallback for a document with no federal component (0138:87-89); MB RST; a second currency; "narrow"; `documentsOmitted`.
8. "Test it yourself" step 2 shows an unregistered SK sale collecting 3.00. The engine refuses output tax without a registration (0081:226-228), so that row cannot exist through the product. Real unregistered rows are input tax and zero-tax documents; test those instead.
9. If the catalog allows a back-dated registration (not checked), a federal part assessed with no registration falls in no GST row afterwards: the document's bucket becomes the new registration (0138:84-89) while its part stays NULL. The non-recoverable figure and the taxable and exempt base are lost; lines 103/106 and the tie-out are unaffected. Bucket by the part's own registration first.
10. The reader returns null for both a refusal and "narrow" (ledger-tax-return-read.ts:109-112), so a caller cannot tell the person to narrow the period. Zero figures print as "0" while others print "0.00" (PST paid, lines 104/107); pick one.
11. Missing controls (the four present are sound): credit sign (0138:68), the recoverable split (0138:78, :97-102), and the ledger-side company predicate (0138:129, :147). The two-company setup would catch the last one; it is just not declared.

------------------------------------------------------------------
C. THE SEVEN QUESTIONS
------------------------------------------------------------------
(1) GST lines and PST summary: RIGHT for the tested cases, with the two dating defects above.
- Recomputed by hand: line 101 = 100 - 20 + 50 + 10 = 140.00; 103 = 5.00 - 1.00 + 2.50 + 0.50 = 7.00; 106 = 10.00; 109 = -3.00; BC taxable 80.00, collected 5.60, paid 14.00; SK 50.00 / 3.00. All match.
- 105 = 103 + 104, 108 = 106 + 107, 109 = 105 - 108: correct. 104 and 107 are fixed at 0 and labelled so.
- Line 106 is the recoverable share only; non-recoverable GST is shown apart; recoverable is 0 when the company is unregistered (0081:211). PST "paid" is the non-recoverable share. Correct.
- Credit notes are netted into 101/103 rather than put on an adjustment line; net tax is the same.
- Nothing is rounded in the reader; the one rounding is the evidence's.
- Limits to state on the eventual screen: rows are per currency and not converted (a GST34 is filed in Canadian dollars); the PST rows have no "total sales" figure and "exempt" covers only lines marked exempt for that component; no PST commission.

(2) Tie-out: PARTLY. It proves that what was posted to the tax lines equals the evidence, per component and currency, for the period. It does not prove line 101 (no revenue tie), bases, or PST paid on purchases (that sits in expense). It is a period net, so offsetting errors cancel. The tax-point difference is visible only as an unexplained number: fix 3.

(3) Self-assessed PST as null: ACCEPTABLE for this slice. It is null, not 0; the schema pins it (z.null()); the gap is filed. Condition for mounting: the screen says "not recorded", never 0 or blank, and "paid on purchases" (PST paid to suppliers, not a return line) must not be read as self-assessed tax.

(4) Voids: CORRECT in the tested path, DEFECTIVE at the edge. A posted void counts on its reversing entry's date; the writer dates that entry today or later and refuses a closed period (0102:539-540, 0103:73), so a void cannot reach a closed period. Defects: fix 2 (lost void) and fix 1 (credit notes do change earlier periods). The control does not separate "reversing entry date" from "withdrawal instant" (both are 2 December in the test), and the no-entry fallback is untested.

(5) Permission and isolation: PASS.
- Journal read on the company, pinned release and fence, policy epoch and live company through ledger_report_access (0106:28-37), then the report permission through ledger_may on the same company (0138:42-48). Both use a membership that is unscoped or scoped to this company.
- The permission ID is found by the read-model binding, and the resource by the legalEntityMaster marker; no name is used. Two different permissions on that binding refuse.
- Every table read is keyed by trusted tenant and environment, and by company where the table has one. Registration and withdrawal rows are reached only through this company's evidence.
- SECURITY DEFINER with search_path pinned to pg_catalog, pg_temp; EXECUTE revoked from PUBLIC and granted to north_star_runtime only; the snapshot adds exactly that function and its two grants. No existing function is changed.
- Notes: the resource is assumed to be the company master rather than read from the permission's own declaration (fails closed); the binding lookup does not filter on active lifecycle; there is no cross-tenant test and no test of a reader whose report permission is scoped to a different company. All hold by construction.

(6) Controls: REAL. Traced each one:
- tax-return-permission: the journal-only reader gets a page; fails "journal read alone opened the tax return".
- tax-return-company: the second company's 1000.00 invoice adds a GST row (fails the lines test), makes GST evidence 57.00 against ledger 7.00 (fails the tie-out), and makes coverage 2 (fails the unposted test). Three kills as declared.
- tax-return-gl-tie: October ledger becomes 9.00 against 7.00; December becomes +0.50 against -0.50; the unposted difference is no longer 1.50. Three kills as declared.
- tax-return-void-period: the withdrawal moves to 25 October, changing October; the unposted difference becomes 1.00. Two kills as declared.
Each `original` string occurs once in the migration. Bound parameters stay referenced in all four: control 1 keeps report_permission and master in the NULL checks; control 2 keeps `company` through `company IS NOT NULL`; control 3 touches no parameter; control 4 leaves the fallback still reading `company` and `withdrawn_at`. Gaps are missing controls (item 11), not weak ones.

(7) Claimed but not shown:
- Claim 4 as worded (see fix 3). Claim 9 holds only for posted voids with tax point on or before the void.
- Claim 5: `withdrawalsWithoutEntry` is never exercised. Claim 6: the visible-identity branch is never exercised, and "every" event is capped at 500 with no paging. Claim 8 "tenants": by construction only. Claim 2: MB RST untested.
- Gates: the 6 passing tests and the expected-red run are local claims with no CI evidence; I did not reproduce them.
- The record's claim block names head d491c282f; two docs-only commits follow it.
- Registration files: repository-hygiene.test.ts and reachability-producers.ts each gain one line, the new unit test's path in an existing list of unit tests (no allowlist or exemption). package.json changes one script line; I did not read that line in full, so it is NOT reviewed.

Coverage place (the STOP is not re-ruled): the reader leaves a clean slot. `coverage` is its own object beside `meta.readInstant` and `meta.entryCounter`, so the shared count can be added as one more key. Two things to do when it arrives: the zod object drops unknown keys silently, so the schema must add the key; and `taxReturnTies` must include it, or a return with unposted built-in documents will still read as clean.

## Orchestrator ruling (2026-12-11)

FIX: apply A1-A4 and B5-B11 in one fix round now. Fix 1: a credit note counts in the period it is issued (Excise Tax Act s. 232(3) as the reviewer reads it); flagged for the owner's accountant to confirm before any business files from it. Fix 3: the tie-out separates explained timing (tax point vs document date, listed per document) from an unexplained difference, which must show on its own. The mount on the statements report form and the shared coverage count stay in the later follow-up round (stop ruling). Confirm read (Mythos) after the fix round; then a train.
