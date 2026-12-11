GO
With amendments 1-30. Startable now: CLOSE-1, RECUR-1, BUDGET-1 (record half), REVERSE-1 when the kernel slot is
free. Everything FX, the rate table included, waits for the owner's D1 signature. Three packets are re-cut.

Read of origin/packet/GL-CLOSE-FX-DESIGN @ 43255970e (base origin/packet/TRAIN-3 @ c3910fd26; origin/main @ aae9fe1a0).
Read-only: nothing edited, no pnpm, no checkout, no subagents. Sibling designs read from the local remote refs as they stood:
ACCOUNTING-STATUS-1 design read + ruling (8e4da021c), ACCT-DOC-POSTING (0b4f6f3ff), REVREC-ASSETS (6e750e0b3),
MULTI-ENTITY (721e1b052), INV-VALUATION (2dd62ca90), BILLING-RULES (70ff36d14). ACCT-STATEMENTS-1 0138 read for the `unit` seam.
Searched by keyword only (writer, lock, recurrence, budget, currency, rate): BOM-PLANNING, SERVICE-DIST-GAPS, FAB-GAPS-3,
LEARN-1, FILL-FROM-FILE-1 (one hit: SERVICE-DIST-GAPS S17), AI-EMPLOYEE (settings). Existing-block notes searched:
X5-DOCGEN, X30-APPROVAL-BLOCK, X39-UNITS, ROLLUPS, LINKED-STEP.
Not read: ACCT-BANK-1-S1 and ACCT-TAX-RETURN-1 code; whether X5-DOCGEN-1 and X30 are on main; scripts/check-records.sh not run.

------------------------------------------------------------------
Q1. GENERIC BLOCKS AND REUSE
------------------------------------------------------------------
Citations checked on the branch, all say what the note says:
0071:12-21 lock order · :23-29 CAD/EUR/USD minor unit 2 · :33-71 roles (no exchange role) · :76-85 closed_through ·
:122 six entry kinds, `recognition` reserved · :163-185 lines, amount > 0 · :218-230 deferred balance trigger ·
:273-280 setter, no checks · 0103:21 writer, :36-38 R4 tripwire, :40-50 mirror only for kind `posting`, :73 closedBooks ·
0074:156 books-start setter, :428 ledger_apply_books_start · 0102:361 ledger_apply_document_post, :669 cost-object P&L ·
0106:142 "Prior years' earnings" computed · draft.ts (Draft/Ready/Posted, Post is humanRequired) · definition.ts:96-129 ·
gateway :814, :1345 humanRequired · 0097 date registrations (one-shot per record field, not a recurrence) ·
ACCT-STATEMENTS-1 0138:20 `unit` parameter, :83-88 priorEarnings/currentEarnings.
Loose: `0015:169-196` is the provisioning trigger for the stock lock, not the lock or its commands; the stock
Close/Reopen Tasks (period-lock-workspace.ts) take an instant and carry no reason or audit row, so "Boundary lock with
reason: stock closed through (already)" is not true today.

Verdict on genericity: the eight blocks are named generically in section 3 but built Books-only in section 4. Every table is
`ledger_*`, every file is `bookkeeping/*`, and the "other users" are hypothetical.
- Generic as designed: dual-unit amount, boundary lock (books), plan vs actual (budget is a declared entity).
- NOT generic as designed: repeating draft (template lines are JSON in a ledger table, so it cannot repeat a bill or an
  invoice and gets no list/import/Customize); readiness checklist (lives in bookkeeping/close-checklist.ts);
  dated rate table (ledger_exchange_rates); scheduled counter-entry.
- DUPLICATES another design: ACCRUE-1's `ledger_spread_schedules` (prepaid/deferred, kind `recognition`) is the same
  thing as REVREC-ASSETS' schedule engine (SCHED-SPREAD-1/SCHED-CORE-1, `ledger_schedules`, same floor/remainder rule,
  same reserved kind). FX-1's `ledger_companies.home_currency` is also MULTI-ENTITY ME-1's column, with a different
  shape (NOT NULL DEFAULT 'CAD' vs nullable-until-books-start) and a different refusal name. RECUR-1 is the same
  block as SERVICE-DIST-GAPS S17 "Repeat and due" (`recurrence_occurrences`, a workflow plus a raise step).
- BvA read model and home-unit statements as bespoke Books reads contradict ACCOUNTING-STATUS amendment 4 (ruled).
Existing blocks the note does not reuse:
- X5-DOCGEN `create` (make a record from a record, once-only generation key, through the target's create operation):
  the copy step RECUR-1 needs.
- X30 approval block (`requireApproval` on any record's state move): budget approve should be this, not its own.
- AI-EMPLOYEE `platform.ai_settings` (versioned, owner-edited, Recommended preset): the place for the AI limits. It
  is a design, not built.
- No fit, checked: X39-UNITS factors are undated exact ratios chosen at entry (a dated rate table is new; keep X39's
  rule that a missing factor is never 1). ROLLUPS totals linked records, not ledger balances (no fit for BvA).
- Coverage: the only count today is `undeclared` dispositions inside ACCT-STATEMENTS-1 (0138:45-51, not landed); the
  full "issued with no journal entry" read is ACCT-DOC-POSTING S0 `ledger_posting_coverage`, not built. CLOSE-1's
  coverage check has nothing to call yet.

------------------------------------------------------------------
Q2. INVARIANTS, TESTS, EXPECTED-RED
------------------------------------------------------------------
Stock: the design touches no stock quantity or valuation; "to the unit" is not at risk. Inventory is correctly not revalued.
Right: I1-I13 are the right core; one writer kept; reversal copies stored home amounts, never re-converts.
Gaps (each is silent harm on money):
a. R4 breaks on "a payment issue that clears a foreign item": payment entry + exchange entry in one transaction is two
   writer calls. The note says R4 holds; it does not as written.
b. Partial settlement has no cent rule (which share of the item's carried home value is released).
c. I9 "at most one reversal per original" is held only by a side table; the open-item void path can mirror the same
   original. Reversal of an entry on a control account would break AR/AP = subledger.
d. Auto-reversal (D9) is a new unattended route into the writer. REVREC-ASSETS states that every ledger write today
   consumes a human-confirmed 15-minute grant (`ledger_consume_grant`, 0074:321) and there is no automation
   principal; I confirmed the function exists, not every caller. The authority for the later post is not specified.
e. Revaluation after Reopen: unique (company, as_of, currency) forbids the corrective run; I11 is checked only at run
   read-back, so a late entry in a reopened month leaves a wrong revaluation unnoticed.
f. Rate table: "a correction is a new row" contradicts unique (scope, from, to, rate_date, source); "latest on or
   before" has no age limit (a dead feed converts at a months-old rate without a word).
g. Rate freeze "manual draft at Ready" is not "when posted"; a rate corrected between Ready and Post is ambiguous.
h. The home-only rounding line needs an account from the map and that account in the ascending lock set (lock 4/5).
i. New kinds (`exchange`, `revaluation`, `reversal`) have no place in `ledger_entries_kind_shape`, the two unique
   keys or `inputs_digest`; rate and home amounts are not in the digest.
j. Home-unit AR/AP tie-out is undefined while a revaluation is outstanding (account-total revaluation vs item values).
k. Tax accounts on a foreign document, `currency_clearing` and deposits/prepayments: revalue or not is unstated or doubtful.
l. The EXISTING open-item void mirror (0103:42-43) rebuilds lines from `amount` only. Once FX-1 makes the writer
   compute home amounts, a void of a foreign invoice would be converted at the void's rate, not the original's.
   The note's "never today's rate" rule is written only for REVERSE-1.
Controls: 9 expected-red for 13 invariants. Missing reds: double reversal, double revaluation, double realised entry
on a retried settlement, an automatic route posting into a closed date (I6), setter reachable outside Close/Reopen (I7),
home-only line on a manual entry (I5), stale revaluation after reopen (I11), rate correction changing a frozen entry,
void mirror at today's rate.

------------------------------------------------------------------
Q3. MIGRATION SAFETY
------------------------------------------------------------------
There is no production tenant (ADR-0066, AGENTS 26-29): re-baseline is the ruled route, so NOT NULL additions are fine.
CLOSE-1, RECUR-1, REVERSE-1, BUDGET-1: no behaviour change until a person uses them.
FX-1 changes behaviour by default and must not: (1) DEFAULT 'CAD' silently makes a EUR-only company a CAD company;
(2) a company that posts USD today without a rate would start refusing `ledger.rateMissing`; (3) digests of
home-currency entries must stay byte-identical. See amendments 9-10.
FX-2 `ledger_accounts.currency_code` NULL = any currency: safe. Setting a bank's cash account to the bank's currency
is NOT safe as an automatic step: an account already holding another currency would start refusing (amendment 15).

------------------------------------------------------------------
Q4. IS THE SPLIT PARALLEL; ONE DAY EACH
------------------------------------------------------------------
Not as drawn. "No shared file except one import line" is wrong; the note also ignores the other designs.
Must be serialised (same files):
- `ledger_write_entry` (posting kernel): FX-1, REVERSE-1, FX-3, FX-4 — and outside this design REVREC SCHED-CORE-1,
  MULTI-ENTITY ME-3, INV-VALUATION P4/P5/P9/P7/P11/P6, ACCT-DOC-POSTING S1 (R4 batch writer). One global chain.
- Books mount (definition.ts, index.ts, workspace.ts, builder.ts, released app JSON, engines.manifest,
  capability-children.ts, first-party-names baseline): ALL ten packets, plus ACCT-STATEMENTS-1 and ACCT-TAX-RETURN-1.
  Ruled already (ACCOUNTING-STATUS amendments 11, 16): build in parallel, LAND one after the other.
- draft.ts + ledger-document-posting.ts + ledger_apply_document_post: REVERSE-1, FX-3 (and FX-1 if it shows the rate).
- ledger-report-read-model.ts / statements function: FX-1, FX-4, BUDGET-1, ACCT-STATEMENTS-1.
- ledger_companies.home_currency + books-start definer: FX-1 vs ME-1.
- ledger_core_roles + starter chart version: FX-1 vs REVREC ASSET-REGISTER-1 (starter v3) vs INV-VALUATION P2.
- open_item_post / plan: FX-3 vs ACCT-DOC S1/S2 vs REVREC DEFREV-1/PREPAID-1.
- Tax return read: FX-3 vs ACCT-TAX-RETURN-1. Account-put definer + bank cash account: FX-2 vs ACCT-BANK-1.
- Close definer / check registry: CLOSE-1 then CLOSE-2 (already serial). Worker registration: RECUR-1, REVERSE-1, SCHED-RUN-1.
- Schedules: ACCRUE-1 vs SCHED-CORE-1 (duplicate; removed below). Recurrence: RECUR-1 vs SERVICE-DIST-GAPS S17.
Size: FX-1 is two to three days (split 12). FX-3 is two days (split 16). CLOSE-1 is a long day; it fits if the
fiscal-year table is dropped (amendment 4). The rest are about one day.

------------------------------------------------------------------
Q5. OWNER DECISIONS
------------------------------------------------------------------
Sensible as Recommended: D1 (yes, before the first tenant; the owner must sign, one-way door on money), D3, D5, D8,
D10, D11, D12.
Change: D2 — a daily human confirm of an official feed is friction NetSuite does not have and is an AI restriction;
make it an owner setting: Recommended "accept the official Bank of Canada feed automatically, hold any day that
moves more than a set percent or is missing, a person confirms held and hand-typed rates". D9 — keep A as Recommended
but expose option C (a template posts without a fresh confirm) as an owner setting per template, off by default.
Budget approval by AI: owner setting, not hard-coded.
Needs the owner's ACCOUNTANT: D2/tax (is the Bank of Canada daily rate on the tax-point date the rate CRA wants for
GST/HST on foreign invoices; the note cites ETA s.159 unverified) · D4 (are customer deposits, supplier prepayments,
tax payable/recoverable revalued; advances for goods are normally not monetary) · D6 (revalue-and-reverse and how
unrealised gains are treated for income tax) · D7 (no posted closing entry at year end: acceptable to the external
accountant and for the T2) · D3 (where gain/loss shows on the P&L).
Needs a LAWYER: none.

------------------------------------------------------------------
Q6. CONTRADICTIONS
------------------------------------------------------------------
- ADR-0093 + owner ruling 2026-11-24 + plan line 272 (multi-currency excluded): conversion contradicts them; the note
  says so and stops for D1. Correct handling.
- ACCOUNTING-STATUS amendment 11/16: CLOSE-1 "depends on none, W1" ignores that it lands after ACCT-STATEMENTS-1 and
  ACCT-TAX-RETURN-1 on the Books mount chain. Amendment 4 (general report form) and 17 (AI limits are owner settings
  with a Recommended preset; operations into capability-children.ts) are not carried.
- ACCT-DOC-POSTING: S1 builds the R4 batch writer; GL says "R4 holds, one entry per transaction" for realised gain.
  S0 owns the coverage read CLOSE-1 needs.
- REVREC-ASSETS: duplicate schedule engine (above). MULTI-ENTITY: duplicate home currency (above); ME-8 needs the
  rate row to be pinnable (row id) and assumes GL owns rates — compatible once amendment 13 is applied.
- SERVICE-DIST-GAPS S17: duplicate recurrence block (above).
- INV-VALUATION uses "revaluation" for stock cost; the FX entry kind must not share the word.
- Rounding: half-even for conversion is a new rule beside ADR-0093's floor for spreads and INV's half-up for cost;
  not a contradiction, but D1's ADR amendment must state it.
- BOM-PLANNING, FAB-GAPS-3, LEARN-1, FILL-FROM-FILE-1: no overlap found by keyword.
- 90 s compile and budgets: the note measures nothing. Books gains entities, operations and surfaces in at least six
  packets; the PostgreSQL shard time budget (AGENTS 107) is not mentioned.

------------------------------------------------------------------
AMENDMENTS (each build packet carries the ones that name it)
------------------------------------------------------------------
All packets
1. Land order is serial on the Books mount chain even when built in parallel: state the files you touch from the
   Q4 list and rebase on the packet that landed before you. Any packet that edits `ledger_write_entry`, the balance
   trigger or `open_item_post` takes the one posting-kernel slot shared with REVREC, MULTI-ENTITY, INV-VALUATION and
   ACCT-DOC-POSTING; the orchestrator orders that chain.
2. Record compile time before and after and stay under the 90 s limit and the structural limits; put new PostgreSQL
   tests in a shard with room. If either fails, stop in the record; do not raise a limit in the lane.
3. AI: every new operation goes into capability-children.ts; every new read is available to the assistant under the
   same grant as a person. Hard-coded: only Close, Reopen and Post need a person. Every other limit on the assistant
   (rate acceptance, budget approval, template auto-post) is an owner setting with a Recommended preset, stored in
   AI-EMPLOYEE's `ai_settings` once that exists. Until it does, ship the Recommended value as the fixed behaviour and
   file one line; do not build a second settings table.

CLOSE-1
4. Drop `ledger_fiscal_years`. A fiscal year is closed when closed_through >= its last day; "Close year" is a close
   event whose date is the year end. No stored state that can drift.
5. Lands after ACCT-STATEMENTS-1 and ACCT-TAX-RETURN-1. Carries ACCOUNTING-STATUS amendments 5, 9, 10 as ruled.
   The coverage check calls ACCT-DOC-POSTING S0 `ledger_posting_coverage`; CLOSE-1 lands after S0, or the
   orchestrator moves S0's read into CLOSE-1. Do not write a second coverage count. Until a coverage read exists
   close refuses (unknown is never acknowledgeable).
   Revoke the raw setter from everything except the two definers and add the red: a third caller is refused. Bound
   the time the company row is held FOR UPDATE (checks that scan lines run on the snapshot, with a row cap that
   refuses rather than waits).
6. The audit table and the close/reopen command shape are the block: key it by (owner engine, boundary) so the stock
   lock can adopt reason + audit later without a second table. Do not merge the locks (ruled).

CLOSE-2
7. Build the checklist as the generic readiness block: checks registered against a command's operation ID, no
   `ledger_` in the table or file names, Books as first user. REVREC's `ledger_schedule_due` and FX-4's check
   register through it. Add the check "revaluation current" (I11 recomputed) and "exchange obligations pending".
   The acknowledgement of the exception set is its own digest-bound confirm, not the X30 approval block (X30 binds
   record state moves; close is a company command).

RECUR-1
8. Build "repeat this record": (entity, template record, recurrence, occurrence date) -> a copy created through
   X5-DOCGEN's `create` path if it is on main (else the target's ordinary create operation), unique (template,
   occurrence date) in one generic occurrence table. That table is the one SERVICE-DIST-GAPS S17 names; S17 reuses
   it and the orchestrator records RECUR-1 as its owner. The Books journal template is a declared record, not JSON
   lines in a ledger table. State the day rule (29-31 clamp to the month's last day) and that a paused or ended
   template produces nothing. No ledger write, so it is outside the kernel slot. Worker registration is shared with
   REVERSE-1 and SCHED-RUN-1: land in order.

FX-1 (re-cut, see 12)
9. Home currency: one column, one owner. If MULTI-ENTITY ME-1 lands first, consume its column and its refusal name
   and add nothing; otherwise build ME-1's shape (nullable until books start, set explicitly at books start, frozen
   after the first entry). No silent DEFAULT 'CAD'. Backfill: the single currency of existing entries; a company with
   entries in two currencies stops and is listed.
10. No behaviour change for a single-currency company: rate 1, home = amount, no new prompt, and the `inputs_digest`
    of a home-currency entry stays byte-identical (red test). For foreign entries rate, rate source and home amounts
    enter the digest. Place the new kinds in `ledger_entries_kind_shape` and name their unique key.
11. Rounding line: resolve the `rounding_difference` account from the map before lock 5 and include it in the
    ascending account lock; unmapped refuses by name. Name the FX kind `fxRevaluation`. Starter-chart and role
    additions are serialised with REVREC ASSET-REGISTER-1 and INV-VALUATION P2.
12. Split: FX-RATES (generic dated factor table, lookup, Bank of Canada fixture, TS oracle; converts nothing, but
    ADR-0093 says "no rate", so it also waits for D1 unless the owner releases it alone) · FX-1 (columns, trigger
    I2-I5, writer, balances; needs D1; kernel slot) · FX-READ (home unit on trial balance and GL detail through the
    existing `unit` seam; no bespoke read).
13. Rate table (FX-RATES): corrections need a revision in the key (the note's unique key forbids them); a frozen
    entry never changes (red); lookup refuses a rate older than a set number of days (`ledger.rateStale`, owner
    setting, Recommended 5) unless hand-typed; expose the row ID so MULTI-ENTITY ME-8 can pin it; a missing rate is
    never 1.
14. Every mirror path copies the original's home amounts and rate, starting with the existing open-item void mirror
    (0103:42-43). FX-1 owns this for every mirror path on main when it lands, with the red "void of a 1.35 invoice
    when the table says 1.40 changes CAD". If REVERSE-1 lands after FX-1, REVERSE-1 carries the same rule and red
    for its own path.

REVERSE-1
15. Originals limited to manual, accrual and fxRevaluation entries with no control-account line; refuse the rest by
    name. Store `reverses_entry_id` on the entry with a unique partial index so "once" lives in the journal. The
    obligation row is written in the original's transaction as rows, not a second entry. State the authority: the
    original's attested grant digest covers reverseOn and the mirror; the worker definer posts only from that row.
    Refuse a reverseOn on or before closed_through at the original's post. Reds: two worker runs post one reversal;
    a reversal due in a closed date is held, not posted; a forged or missing obligation posts nothing.

FX-2
16. Default: owner setting per amendment 3 (Recommended auto-accept with a movement band and hold). Account currency
    is added through the existing account-put operation, serialised with ACCT-BANK-1. Restricting an account (bank
    cash accounts included) is a person-confirmed operation, never a migration step; it refuses and lists any
    account that already holds lines in another currency. The monetary/non-monetary role list is data confirmed by
    the accountant (D4) before FX-4, with tax roles and `currency_clearing` stated explicitly.

FX-3 (re-cut)
17. Split: FX-3a manual journal in a foreign currency (rate frozen in the Post transaction; the rate shown at Ready is
    checked at Post and a change refuses `ledger.previewChanged`) · FX-3b open items.
18. FX-3b realised gain/loss: when the settlement posts an entry, the gain/loss is a line of THAT entry (no second
    entry). A later apply with no entry of its own posts one `exchange` entry in the apply's transaction. If a case
    still needs two entries, stop unless ACCT-DOC S1's batch writer has landed. Partial settlement uses the ruled
    cumulative form (ADR-0093 section 4): released through application k = floor(carried home x cumulative applied /
    item total); each release is the difference; the last takes the remainder (property test + red). This is a
    cent rule: it goes into D1's ADR text for the owner to sign, not into the lane's notes. Settlement in a
    different currency from the item refuses. A retried settlement posts one exchange entry (red).
19. Tax: store each tax component's home amount at issue beside the assessment; the return sums those and ties to
    the ledger home balance. Lands after ACCT-TAX-RETURN-1 and after ACCT-DOC S1/S2 on `open_item_post`.

ACCRUE-1 (re-cut)
20. Remove the spread schedule entirely; REVREC SCHED-SPREAD-1/SCHED-CORE-1 own it. ACCRUE-1 is only accrual
    proposals: Ready reversing drafts with evidence. Depends on REVERSE-1 only.

BUDGET-1
21. Not dependent on FX-1: read "actual" through one function that returns the company's single currency today and
    home amounts after FX-1. Plan vs actual is a general report variant on the record-inquiry block (ACCOUNTING-STATUS
    amendment 4) or stop for a ruling; that form is built by ACCT-STATEMENTS-1, so the read waits for it to land.
    A budget amount finer than the minor unit refuses. Approve uses the X30 approval block if it is on main.
    Startable now: the budget record, lines, revise-by-copy, import and the AI draft.

FX-4
22. Run key gains a revision: after a Reopen, a re-run posts only the difference and its own reversal. I11 is
    recomputed by the close check, not only at run time. Reds: double run posts once; a late entry in a reopened
    month makes the check fail until re-run.
23. Home AR/AP tie-out: defined as subledger item home values + outstanding revaluation of that account; aging shows
    the revaluation as its own row. Home statements go through the statements `unit` seam only.

Controls owed beyond the note's nine (each packet names its own):
24. CLOSE-1 / REVERSE-1 / FX-4: an automatic route posts into a closed date.
25. REVERSE-1: double reversal.
26. FX-4: double revaluation; stale revaluation after reopen.
27. FX-3b: double realised entry; partial-settlement cent.
28. FX-1: home-only line accepted on a manual entry; frozen entry changed by a rate correction; home-currency
    digest changed.
29. FX-RATES: a stale or missing rate converts.
30. RECUR-1: a paused template still generates.

------------------------------------------------------------------
CORRECTED BUILD ORDER
------------------------------------------------------------------
Wave 1 (start now, parallel build; land in this order on the Books chain, after ACCT-STATEMENTS-1 and
ACCT-TAX-RETURN-1): CLOSE-1 (lands after ACCT-DOC S0 too) · RECUR-1 · BUDGET-1 (record half; its read after the
general report form lands) · REVERSE-1 (as soon as the kernel slot is free; it needs no FX).
Wave 2: CLOSE-2 (after CLOSE-1) · ACCRUE-1 (after REVERSE-1) · and, once D1 is signed: FX-RATES · FX-1 (kernel
slot, never together with REVERSE-1; after ME-1 if ME-1 is building).
Wave 3: FX-READ (after FX-1) · FX-2 (after FX-1, FX-RATES) · FX-3a (after FX-1, REVERSE-1; kernel slot if it
touches the writer).
Wave 4: FX-3b (after FX-2, FX-3a, ACCT-DOC S1/S2, ACCT-TAX-RETURN-1; kernel slot; accountant's D4/tax answer in hand).
Wave 5: FX-4 (after FX-3b, CLOSE-2, FX-READ; kernel slot).
Thirteen packets, about thirteen lane-days. Non-FX work (CLOSE-1, CLOSE-2, RECUR-1, BUDGET-1, REVERSE-1, ACCRUE-1)
is about three calendar days of building; its landing is paced by ACCT-STATEMENTS-1, ACCT-TAX-RETURN-1 and
ACCT-DOC S0. Kernel-slot packets: REVERSE-1 plus four FX (FX-1, FX-3a, FX-3b, FX-4), in a chain shared with four
other designs: plan six to eight calendar days for FX after D1, not four to five.
If D1 is refused: every FX packet drops; MULTI-ENTITY ME-8 then has no rate table and must say so.

------------------------------------------------------------------
FOR THE OWNER
------------------------------------------------------------------
Month close, recurring journals, reversing journals and budgets can start building today; none of them changes how existing books behave, and close cannot be switched on until the "documents missing from the books" count exists.
Anything to do with exchange rates or converting foreign currency into Canadian dollars needs your signature first (it overturns your 24 November "currencies stay separate" ruling); say yes before the first customer or it becomes a rewrite.
Ask your accountant four things before the foreign-invoice work: which rate CRA wants for GST/HST on foreign invoices, whether deposits and prepayments are revalued at month end, how unrealised gains are taxed, and whether a year end without a posted closing entry is acceptable.
Three pieces were designed twice tonight (spreading prepaid/deferred amounts, the company's home currency, and "repeat this record"); each is now built once, and the foreign-currency work will take about a week after your signature, not four days, because it shares one posting core with four other designs.

## Orchestrator ruling (2026-12-11)
GO with amendments 1-30. Wave 1 launched now from origin/packet/TRAIN-3: CLOSE-1, BUDGET-1 (record half), REVERSE-1 (kernel slot: lands in the global writer queue the orchestrator sets after the cross-design reconciliation). RECUR-1 waits for the SCHEDULER-SHARED-DESIGN read so "repeat this record" and the recurrence function are built once. Every FX packet (FX-RATES, FX-1..FX-4, FX-READ) is HELD for the owner's D1 signature (it reverses the owner's 2026-11-24 "currencies stay separate" ruling); the owner is asked now. Accountant questions (CRA rate for GST/HST on foreign invoices, revaluing deposits, tax on unrealised gains, year end without a closing entry) recorded for the owner's accountant.

## Owner decision addendum (2026-12-11)
Owner reply 2026-12-11 ~03:03Z, verbatim: "Yes, all as recommended" (answering: "Do you approve converting foreign-currency amounts into Canadian dollars, and the other four calls?").
D1 SIGNED: exchange rates and conversion of foreign-currency amounts into the home currency (CAD) are approved; this reverses the owner's 2026-11-24 'currencies stay separate' ruling (ADR amendment owed by a docs lane before any FX merge). FX packets are no longer held for D1; they follow the waves' other dependencies (FX-1 still waits for REVERSE-1, ME-1 home currency and ME-3a in the writer slot). Company home currency is a valid ME-1a build now.
