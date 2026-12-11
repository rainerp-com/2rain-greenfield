GO
(GO with 22 amendments. Wave 1 may start now from main. The two cutover packets are not one-day packets; see section 4.)

Read of origin/packet/ACCT-DOC-POSTING-DESIGN @ 0b4f6f3ff (2 docs files, 407 lines, no code) against origin/main @ aae9fe1a0.
Also read: X35 note @ d93e125cc, ADR-0093 headings and sections 2/3/6/8, the stop ruling and ACCOUNTING-STATUS-1 design read
@ 8e4da021c, the ACCT-STATEMENTS-1 / CROSS-RECORD-RULES-S1 / COMPILE-PERF-1 records, tonight's ACCT-BANK-1-S1, ACCT-TAX-RETURN-1,
FAB-GAPS-3 and SERVICE-DIST-GAPS reads, and three passages of the plan. Read-only; nothing run, nothing edited.

RULINGS THE NOTE HANDED TO THIS READ
- Declared documents, not a bridge: CONFIRMED. A bridge has no tax evidence to read and keeps two money engines.
- S2's one migration: the stock-bill guard (amendment 9). Supplier-reference uniqueness uses X13 as declared, or S2 stops.
- R4 batch writer: NOT in S1 (amendment 8). The counter sale stays two confirmations.

1. GENERIC BLOCKS AND REUSE: yes in design, four duplication risks
Cited files exist and say what the note says (about 30 checked):
- settlement-capability-executor.ts:55 "No ledger, no provider, no other currency"; actions at :60-61.
- 0103: one writer call per transaction (:36-38), closed books / before books start (:72-74), control roles only for
  openItem.issue/void (:102-107), payable inventory and cost-of-sales counters refused (plan, :220-222), empty claims view (:15-18).
- 0083: entry key (:123-125), dispositions with the three not-posted reasons (:127-144), binding requires humanRequired
  (:153-159), deferred check that a grant commits only with its disposition (:312-331).
- 0102: dispatcher (:573), grant bound to release/operation/record/principal (:443-447), company from the stored row under
  lock (:458-461), void dated greatest(today, original) (:539), assessment must match (:613-617).
- 0106:28 ledger_report_access; engines.manifest.json:80-89; erp-capabilities.ts:15-16,34-35; name-law policy :5-12;
  apply.ts:369 declareOpenItem; customization/open-item-posting.ts roles (receipt = cash or undeposited funds; payment = cash).
- A payment with no lines posts today in both directions (0093:172), so "core unchanged" holds for payments.
Wrong or stale in the note:
a. The writer is north_star_internal.ledger_write_entry, not platform.ledger_write_entry.
b. "X3 guarded moves is STOPPED, S1 builds the guards otherwise" is stale. Move guards are on main (migration 0087) and
   CROSS-RECORD-RULES-S1 adds guardMove. S1 must not build its own.
c. X35 lives only on an unmerged notes branch at an old base; its line and migration numbers are stale.
Duplication risks: order hold/credit-limit guard (also SERVICE-DIST-GAPS S10); order-to-invoice line generation (X5 refuses a
`bill` target on main, X5-DOCGEN-1 claim 1); the coverage count (ACCT-STATEMENTS-1 already counts `undeclared` inline);
a new "Purchases" role (none exists; `role.expense` does).

2. INVARIANTS: right as far as stated, six gaps
Inherited correctly and cited: one writer, one entry per document and reason, grant consumed once, void mirrors stored lines,
closed period refuses at writer, plan and void, company taken from the stored row.
Gaps (each needs a test and an expected-red):
- To the unit: X35's over-invoice race red was dropped. No red says an invoice cannot bill more than shipped or a bill more
  than received; "three-way match unchanged" has no control.
- Over-credit: nothing bounds two credits against the same original line.
- Void without a reversal: S0 buckets only the issue disposition.
- X26 supplier-total guard: "carried" with no red.
- S0 truncation and drill-down visibility: unstated.
- Stranded payment: an invoice issued before books start has no entry; after books start its payment posts, and the apply
  check refuses unequal ends (0083 `unpostedEnd`). Books start (0074:428) does nothing for open unposted items. Today's
  built-in payment always works, so this is a regression unless the opening rule exists.

3. MIGRATIONS AND EXISTING TENANTS: safe, with two conditions
No production tenant (ADR-0066); every cutover is a re-baseline and a demo reset; nothing is back-filled. S0 is a new read.
The S1 kernel change edits a deferred trigger and the void path that Customize-built types already use: it must be opt-in by
declaration and proven byte-identical for existing declared types (amendment 7). A first tenant before S2 lands is a STOP.

4. PARALLEL SPLIT: honest (all serial), but not day-sized
Pairs that touch the same files and must be serialised:
- S1 x S2: apps/web/release/app.authored.json and app.compiled.json, domain/app/builder.ts, app/seed.ts,
  catalog/definition.ts (tax_code), app/record-references.ts, app/capability-children.ts, commercial-amounts.ts,
  commercial-read-model.ts, first-party-names.baseline.json, release goldens, both schema snapshots.
- S0 x ACCT-STATEMENTS-1 x ACCT-TAX-RETURN-1 x close: bookkeeping/reports.ts, ledger-report-read-model.ts, the release JSON.
- CORE (new, amendment 6) x any lane that replaces open_item_* or ledger_write_entry (stock claims, bill claims).
- S1/S2 x any lane editing sales/definition.ts, purchasing/definition.ts or the release JSON: X5-DOCGEN bill slices,
  FAB-GAPS-3 billing slices, SERVICE-DIST-GAPS S10 (it cites receivables-capability-executor.ts:103-122, which S3 deletes),
  BILLING-RULES, ACCT-AP-AGING-1.
- S3 x every lane adding rows to engines.manifest.json or the name-law baseline.
- All four x TRAIN-3 (0138-0140), ACCT-STATEMENTS-1, ACCT-TAX-RETURN-1, ACCT-BANK-1-S1 (each took 0138): numbers only, renumber.
Size: S0 one day. S1 as "X35 slice 2 in full" is three days or more and breaks the two-day branch rule; with the kernel
migration and the legacy-figure capture carried out ahead it is about two days. S2 about two days. S3 half a day. A money
family cannot be cut in half (invoice on one engine, its payment on the other), so no further split is honest.

5. OWNER DECISIONS
- Q1 declared: sensible.
- Q2 never back-fill: sensible. But every real customer arrives with unpaid invoices and bills from its old system, so the
  opening-balances piece is needed before the first customer in any case, not only "if a tenant exists before S3".
  ACCOUNTANT: cut-over date and opening balances.
- Q3 round tax once per tax per document: sensible. ACCOUNTANT to confirm, and that printed line tax may differ by a cent.
- Q4 credits pick original lines or an explicit no-tax allowance: sensible. ACCOUNTANT (and LAWYER for what a credit note
  must show): which return period a credit note belongs to (the tax-return review found the same question), PST credit
  rules by province, and whether a no-tax allowance is allowed.
- Q5 stock bills as "Purchases" expense: workable for a company not using stock accounting. ACCOUNTANT: the payable plan
  refuses cost of sales for everyone, so purchases show under Expenses and gross profit equals revenue; no stock on the
  balance sheet without a year-end journal. A distributor that turned stock accounting on cannot issue any stock bill
  until the bill-claim piece exists. That piece has no packet; the owner must schedule it.
- Q6 payments into undeposited funds: sensible as the default. The core already lets a payment type allow cash or
  undeposited funds, so make "straight to bank" a choice now, not later (amendment 13). Someone must move undeposited
  money to the bank; today that is a manual journal.
- Q7 no statements before S3: move to "after S2" (amendment 10); it saves a step and loses no safety.
- Q8 counter sale needs two confirmations: acceptable for now; a visible slowdown at the counter.
- Not asked but owed: may the assistant confirm an issue? The kernel requires a person (0083:158). Keep it; if the owner
  wants an "assistant may confirm" setting with a Recommended preset of "person confirms", that is a kernel ruling.
- LAWYER/ACCOUNTANT: what a tax invoice must show (registration number, numbering kept on void). Not in this design.

6. CONTRADICTIONS
- Stop ruling item 2: ACCT-STATEMENTS-1's own "Test it yourself" shows the reports mounted. That lane must land unmounted.
- ACCT-STATEMENTS-1 D5 says the count "cannot be made generically"; S0 answers it. One count, not two (amendment 3).
- Design-read amendment 17 (assistant) is absent from all four slices (amendment 15).
- Compile budget: the first-party release is the base of every Customize sandbox compile, already 47-52 s and 88-109 s on
  CI against 90 s (COMPILE-PERF-1). S1 and S2 enlarge it (amendment 16).
- Records: packet record 59 lines, inside the 80 limit. Each build charter stays at 60 lines or fewer.
- No contradiction with ADR-0093 (section 2 asks for exactly this) or ADR-0066.
- The plan agrees: first-party and tenant packages pass through the same kernel (plan :692-694), accounting posting and
  ledger effects are platform-owned (:2235), and inventory cost must not quietly become accounting truth (:3577-3578),
  which is what the stock-bill guard protects.

AMENDMENTS (each build packet carries the ones that name it)
All packets
1. Bring X35 onto main as a docs file pinned at d93e125cc and cite this note first; where they differ this note wins. Fix
   the writer's schema name and the X3 status line.
ACCT-DOC-COVERAGE (S0)
2. Bucket a voided record by its openItem.void disposition too: "voided, no reversing entry" is counted. Red: a void that
   leaves the count at zero.
3. One count. Replace the inline `undeclared` count in ACCT-STATEMENTS-1 with this read in the mount round; statements, tax
   return and close all call it.
4. Totals under the Books read grant. Drill-down rows show a document's identity only to a reader who may read that type,
   as ledger_visible_source does (0106); otherwise the row is withheld and still counted. Run that check on listed rows only.
5. Past its limit the read answers "narrow"; it never returns a partial count. Red for a truncated count. State the
   currency rule (documents in another currency are counted under their own currency, never dropped).
ACCT-DOC-CORE (new packet: S1's migration, carried out ahead)
6. One migration, generic, proven on a tenant-named fixture in both directions, with no first-party name: issue-with-
   application (one confirmation, one grant per leg, one entry, neither end commits alone), zero-total void, and the
   stock-bill guard of amendment 9. Reds: one end commits alone; a replay makes a second entry or application; a zero-total
   void leaves its quantities claimed; a stock line posts to expense in an enrolled company.
7. Opt-in by declaration. Existing declared types keep byte-identical receipts and refusals; say in the record that the
   zero-total void now applies to every declared type. Older-reader refusal by name for the new contract.
8. No R4 batch writer and no second writer call per transaction. The batch writer changes the lock order (ADR-0093 section
   6) and gets its own design read.
9. Stock-bill guard lives in the posting plan: a line declared as stock-moving, in a company enrolled in stock accounting,
   refuses any expense counter by name. Customize-built bills get the same refusal.
ACCT-DOC-RECEIVABLES (S1) and ACCT-DOC-PAYABLES (S2)
10. S2 carries the structural check (every money action in the active release resolves to the core or activation refuses)
    and removes the last legacy money registration. Reports may mount after S2 and a zero S0 count on the shipped release.
11. To the unit. S1: two drafts race for the same shipped units; only the shipped quantity and one freight charge reach
    issued lines. S2: the mirror for received quantity. Both as expected-reds on the shipped release.
12. Credits: the sum of credits against an original line never exceeds its net and its tax, checked under the original's
    lock. Red: two credits of the same line both issue. The entry is dated on the credit's own document date.
13. Payment types declare both cash and undeposited funds as allowed counters (default undeposited for S1, mapped cash for
    S2). Two bank accounts with no mapping must refuse by name, never pick one.
14. No Sales-only or Purchasing-only code: line generation uses the X5 document-generation block (its `bill` target must
    be on main first, or the lane stops); the supplier-total check (X26) and order release/reopen use declared move guards;
    the hold and credit-limit check is one block shared with SERVICE-DIST-GAPS S10. Until that block lands, release and
    reopen stay on their current route with exposure read from the core's balances (red: an open issued invoice counts once).
15. Assistant: it may draft the document and prepare the review under a person's grants; confirmation stays with a person
    (kernel rule). Add every new operation to capability-children.ts. No hard-coded limit beyond the kernel's.
16. Measure the Customize sandbox compile (discovery subtests 48-50) before and after. The 90 s and 1 GB limits do not
    move; a red there is a stop. Register PostgreSQL files inside the shard time budget.
17. Name the inherited core controls re-run on the shipped release (closed period, apply bound, company wall, void
    mirror, replay). X35's predecessor/successor comparison of figures is required, using ACCT-DOC-BASELINE.
18. Before books start: seed and any real company set books start before the first document. Show "not posted: books not
    started" on the document. A payment against such an invoice after books start must give a plain refusal naming the
    opening-balances step, with a test.
19. "Purchases" is an account label on the existing role.expense. No new role ID (permanent, one-way) without the owner.
20. S2: supplier-reference uniqueness through X13 as declared (live issued only, case-folded). If X13 cannot express it,
    stop; do not add a second migration and do not drop the check. Red: void leaves the input-tax claim live (kept).
ACCT-DOC-RETIRE (S3)
21. Deletion only; the structural check is already in S2. Keep commercial-amounts.ts where valuation still uses it, and
    retarget or retire each displaced expected-red by name.
Orchestrator
22. Charter two packets now, both with their own design read: opening open items (ADR-0093 section 8; needed before the
    first customer) and the bill-claim issuer (needed before any stock-accounting company can bill).

BUILD ORDER
Wave 1 (start now, in parallel, each about one day; they land one at a time through the train for migration numbers):
  - ACCT-DOC-COVERAGE (S0): read, provider reader and reds, built from main, unmounted.
  - ACCT-DOC-CORE: the kernel migration on a fixture type.
  - ACCT-DOC-BASELINE (tests only): capture the legacy engine's figures for the 235.20 sale and 134.40 bill journeys.
  - Design only: opening open items; bill-claim issuer.
  Owner answers Q3, Q4 and Q5 during this wave.
Wave 2 (serial, about two days): ACCT-DOC-RECEIVABLES, after CORE, the X5 bill target and Q3/Q4.
Wave 3 (serial, about two days): ACCT-DOC-PAYABLES, after wave 2 and Q5.
Wave 4 (serial, in this order): mount statements, tax return and close on S0's count; then ACCT-DOC-RETIRE (after the shared
  hold/credit-limit guard has replaced the last route on the old engine).
Before the first customer: opening open items built; bill-claim issuer if that customer uses stock accounting.

FOR THE OWNER
The design is right: built-in invoices, bills, payments and credits become the same kind of document Customize makes and post through the one existing path, with no second money engine.
Building can start today on three one-day pieces; the two switch-overs (Sales, then Purchasing) take about two days each and cannot run side by side.
Three answers are needed from you this week, with your accountant: tax rounding per document, credit notes that must pick their original lines, and bills booked as "Purchases" expense.
Two pieces are missing from the plan and must be scheduled before a real customer: opening balances for invoices and bills brought from an old system, and bills for a business that uses stock accounting.

NOT VERIFIED: X31-PROGRESS-READER and X26 beyond their record heads; whether X5's `bill` target is built on any branch;
ADR-0093 body text beyond the cited sections; the plan beyond the three passages cited in section 6; whether X13 can
express "live issued only"; day estimates are judgement. Tax points are for the accountant, not rulings.

## Orchestrator ruling (2026-12-11)
GO. All 22 amendments adopted; each build packet carries the amendments that name it. Owner direction: progress first, start building as soon as a design is good; owner accepts recommendations, accountant to confirm tax points.
- Q1-Q2, Q6, Q8: as recommended. Q7: statements/tax return/close mount after S2 (amendment 10).
- Q3 (round tax once per tax per document), Q4 (credits pick original lines; no-tax allowance allowed), Q5 ("Purchases" = account label on role.expense): taken as Recommended now so wave 2/3 are not blocked; flagged for the owner's accountant, reversible before the first customer.
- Assistant confirming an issue: stays with a person (kernel rule, 0083:158). An "assistant may confirm" owner setting is a kernel ruling, noted as a future owner decision; not built now.
- Wave 1 launched now as Opus cloud lanes: ACCT-DOC-COVERAGE, ACCT-DOC-CORE, ACCT-DOC-BASELINE, OPENING-OPEN-ITEMS-DESIGN, BILL-CLAIM-DESIGN (amendment 22). Base origin/packet/TRAIN-3. Waves 2-4 serial as ordered.
