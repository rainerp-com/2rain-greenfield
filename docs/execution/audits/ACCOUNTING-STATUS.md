# ACCOUNTING-STATUS · What the books can do on main, and what to build next

Audit of `origin/main` at `aae9fe1a` (2026-12-10). Docs only. Packet: [ACCOUNTING-STATUS-1](../packets/ACCOUNTING-STATUS-1.md).
Plan audited: [ACCOUNTING-1](../packets/ACCOUNTING-1.md) "Slice plan" and "Dependency packets".
Every claim cites a file and line on `origin/main` and, where one exists, the ledger row
(`docs/execution/ledger.md:<line>`). "No row" means the work is merged but its ledger row was never written.

## For the owner, in plain words

**What accounting can do today** (for a company that builds its invoices, receipts, credit
notes and supplier bills in Customize):

- Start the books on a date, set up a Canadian chart of accounts (BC, SK, MB PST included),
  add or change accounts, and map each kind of posting to an account.
- Post a manual journal or an opening-balance journal after review; an unbalanced one is refused.
- Issue an invoice, receipt, credit note or supplier bill and the journal entry is written in the
  same step, with GST and PST split to their own accounts and recoverable input tax kept apart.
  Voiding reverses it. You see the entry before you confirm.
- Run a trial balance and drill into the general-ledger lines behind any account.
- See what each customer owes, how overdue it is (aging bands), and issue a customer statement.
- See profit and loss per job, unit or truck when the manual journal is tagged with it.
- Keep several companies apart in one account, and keep CAD, USD and EUR amounts apart.

**What it cannot do yet:** a company-wide profit and loss or balance sheet; a GST/HST/PST return
summary; closing or reopening a month from the screen; supplier (AP) aging; anything with a bank
statement (import, matching, reconciliation); deferred revenue; customer deposits as a liability;
refund postings; QuickBooks Online; currency conversion. The built-in Sales invoices and payments
and the built-in Purchasing bills (the distributor loop) do **not** post to the books at all.
Payroll is out of scope.

**What comes next, in the order a small business needs it:** (1) profit and loss and balance
sheet, (2) GST/HST/PST return summary, (3) month close and reopen, (4) supplier aging and payment
totals, (5) bank statement import, matching and reconciliation. Details in the last section.

## Slice map (ACCOUNTING-1 "Slice plan")

| Slice | State | Proof on main | Ledger row | Missing |
| --- | --- | --- | --- | --- |
| 1a-i Journal core | **Done** | `db/migrations/0071_ledger_journal_core.sql:114` (entries), `:163` (lines), `:193` (balances), `:312` (`ledger_write_entry`) | `ledger.md:357` | — |
| 1a-ii Books by hand | **Done** | `0074_ledger_books_by_hand.sql:428` books start, `:475` account put, `:548` chart setup; manual and opening journal via `0079_ledger_document_post.sql:144` and `packages/domain/src/bookkeeping/draft.ts:388-389,524` | `:367`, `:380` | — |
| 1a-iii Account map | **Done** (under G12-S2) | `0093_open_item_taxed_posting.sql:2` maps, `:8` bindings, `:49` `ledger_apply_map_put`, `:224` `ledger.unmappedRole` names the role | No row (G12-S2) | A list of all unmapped roles (only the refusal names one) |
| 1a-iv Trial balance and GL detail | **Done** (under LEDGER-REPORTS-1 s1) | `packages/domain/src/bookkeeping/reports.ts:18-20` (`bookkeeping_trial_balance`, `bookkeeping_gl_detail`); `0106_ledger_report_reads.sql:62` `ledger_report_page`; `packages/postgres-provider/src/ledger-report-read-model.ts:108,372` | No row | — |
| 1b-0 Source-version reader | **Not started** | no `createSourceVersionTrigger` in `packages/` or `db/` | — | Whole slice (only needed for edit-driven re-posting) |
| 1b Built-in documents post | **Partly** | Declared open items post at issue and void: `0083_ledger_open_item_post.sql:165`, taxed `0093_open_item_taxed_posting.sql:270`, payable `0094_open_item_payable_posting.sql:232`; disposition per issue `0083:127` | `:392` (G12-S1); G12-S2/S3 no row | First-party Sales and Purchasing do not post: `packages/postgres-provider/src/receivables-capability-executor.ts:22,134` is a settlement executor with no ledger call (same for `payables-capability-executor.ts`); no hold catalog, held queue or Unposted worklist screen |
| 1c Custom types post | **Partly** | Customize member `declareOpenItemPosting` (`packages/customization/src/apply/open-item-posting.ts:20`), issue review `0096_open_item_issue_review.sql:3` | No row (G12-S4, PR #166) | `addPostingRule`/`endPostingRule`/`addAccountRole`, re-post on edit and reclass are absent (0 hits); a non-open-item type (expense claim on Approved) cannot post |
| 2 Statements and close | **Partly** | AR aging `packages/canonical-model/src/open-item-detail.ts:205-234,263`; customer statement `0124_customer_statement_editions.sql:181`; job P&L `0102_ledger_cost_objects.sql:669`; closed books refused `0103_ledger_stock_gates.sql:73` | No rows (X38-S1 #182, X38-S2 #192, X21-S1) | Company P&L, balance sheet, close/reopen operation, AP aging, tax summary, vendor payment totals |
| 3 QBO connector on fakes | **Not started** | no `quickbooks`/`qbo` in code | — | Whole slice and CONNECT-OUTBOUND-1 |
| 4 Any shape of custom type | **Partly** | any type declares an open item (OPEN-ITEM-1-s3); per-line cost object `0102_ledger_cost_objects.sql:11` (dimension sets) | `:406`; X21 no row | Line legs on non-open-item types, role-reference fields, clinic/field-service proofs |
| 5 Billing cases | **Partly** | billing lines carry posting role and tax code (BILLING-SUPPLY-SEAM); billing-generated note posts (G12-S2 record, CAD 244.02 case); credit notes post (`0083`) | `:400`, `:391` | Deferral and recognition (`entry_kind 'recognition'` reserved only, `0071:122`), deposits as liability, refund posting |
| 6 Bank | **Not started** | no bank statement table or reader; only role `bank_fees` in `0071` | — | Whole slice |

## Dependency map (ACCOUNTING-1 "Dependency packets" and gated-on list)

| Dependency | State | Proof | Ledger row |
| --- | --- | --- | --- |
| COMPANY-CALENDAR-1 | **Done** | `0073_business_calendar.sql:23` calendars, `:210` `ledger_business_day` | `:363`, `:365` |
| TAX-EVIDENCE-1 | **Done** (three packets) | catalog `0072_tax_catalog.sql:97-147` incl. registrations `:129`, Canadian starter `:52-62`; document tax `0081_document_tax.sql:19-86` (component totals `:71`); input-tax evidence `0085_document_tax_evidence.sql:60` | `:361`, `:390` (TAX-2), `:401` |
| OPEN-ITEM-1 | **Done** s1-s3 | `0076_open_items.sql:17-178`; void/unapply; Customize member | `:372`, `:376`, `:406` |
| TAX-DETERMINATION-1 | **Partly** | tax on declared documents (`packages/canonical-model/src/document-tax-schema.ts:40` `documentTaxes`) | `:390` | Tax on an arbitrary tenant money field outside a document |
| CONNECT-OUTBOUND-1 | **Not started** | CONNECT-1 covers address, maps and the thread writer only | `:300`, `:313`, `:323` | OAuth refresh, vault, outbound runtime, QBO ADR |
| CUSTOMIZE-6 s1, s2 | **Done** | money and decimal kinds on types and lines | `:351`, `:356` | — |
| REPORTS-1 s2 | **Done** | v2 reports | `:355` | — |
| Receivables v2 | **Partly** | billing drafts onto a declared receivable type | `:391`, `:400` | First-party receivables still not open items (X35 cutover, named owed in `X38-STATEMENTS-S1.md`) |
| B3 customer balance | **Done** (X38-S1) | `open-item-detail.ts:23,70` population; account List and drill-down | No row (PR #182) | — |
| BILLING slice 3 | **Done** | 3a-i, 3a-ii, 3a-ii-b, 3a-ii-c, 3b | `:366`, `:371`, `:375`, `:378`, `:391` | — |

**Record discrepancies found.** (1) Eight merged packets have no ledger row: G12-S2-TAXED-POST,
G12-S3-PAYABLES, G12-S4-POSTING-MEMBER, LEDGER-REPORTS-1-s1, X21-S1-COST-OBJECT, X22-S1A-GATES,
X22-S1B-RAILS, X38-STATEMENTS-S1/S2. (2) The routine prompt says OPEN-ITEM-1-s2 is open; it is
integrated (`ledger.md:376`) and no open PR carries it. (3) `PAYABLES.md` still says "draft PR #11,
no merge", but `packages/postgres-provider/src/payables-capability-executor.ts` and
`test/postgres/payables.test.ts` are on main.

## The capability checklist (small Canadian business)

| Capability | State | Evidence and gap |
| --- | --- | --- |
| Trial balance | **Works** | `reports.ts:18-20`; `0106:62`; prior years' income and expense roll to "Prior years' earnings" `0106:142`; test `test/postgres/ledger-report-reads.test.ts` |
| GL detail | **Works** | same query, `detail` mode with running balance and source drill-down (`0106:62-125`) |
| P&L | **Partly** | per cost object only (`0102:669`, `ledger-cost-object-read.ts:5`); no company P&L by period |
| Balance sheet | **Not started** | no balance-sheet query; the TB rows carry role class (`0106:142`) so it is a read over existing data |
| Month close / reopen | **Partly** | storage: `ledger_set_closed_through` `0071:273` and every writer refuses (`0103:73,214`), TB shows `closedThrough` (`0106` meta); **no operation, Task or reopen path calls it** (only caller is the grant list `0071:474`) |
| AR aging | **Works** (declared types) | `open-item-detail.ts:205-234` bands, `:263` `accountAgingReport`; `test/postgres/open-item-accounts.test.ts`; current aging only, no as-of history |
| AP aging | **Partly** | reader is direction-generic (`open-item-schema.ts:20`, `open-item-detail.ts:70`) but no payable population is declared or tested (0 "payable" hits in the accounts test and fixture) |
| GST/HST/PST return summary | **Partly** | tax stored per component (`0081:71`) and posted to tax accounts (G12-S2/S3); no period summary by registration, no return lines |
| Bank import + matching + reconciliation | **Not started** | nothing in code |
| Deposits | **Partly** | an unapplied receipt credits receivable (G12-S1, `ledger.md:392`); `role.customer_deposits` exists (`0071`) but no flow posts it |
| Refunds | **Partly** | application shape covers "a refund against a credit" (`packages/canonical-model/src/open-item.ts:30`); no refund document posting is declared or tested |
| Credit notes | **Works** (declared types) | credit posts and voids `0083:165`, taxed `0093:270`, supplier credit `0094:232` |
| Deferral / recognition | **Not started** | `entry_kind` value reserved (`0071:122`); G12-S3 record: "advance billing awaits deferral" |
| Payroll | **Out of scope** | not in ACCOUNTING-1; TIME-CLOCK-1 records hours only |
| QBO connector | **Not started** | no code; blocked on CONNECT-OUTBOUND-1 |
| Multi-company | **Works** | every ledger table keyed by company (`0071:76-193`), per-company map (`0093:38`), per-company entry numbers |
| Multi-currency | **Partly, by ruling** | CAD/EUR/USD (`0071:28-29`); each currency ties on its own; no conversion, revaluation or home-currency total (owner, 2026-11-24) |
| First-party Sales / Purchasing posting | **Not started** | `receivables-capability-executor.ts:134`, `payables-capability-executor.ts`: settlement only, no journal |

## Next slices, in the order a small business owner needs them

Journal writers run one after the other (AGENTS §3). Slices 1, 2 and 4 only read the books and
run in parallel with each other; slice 3 moves the period lock and runs alone; slice 5's
matching runs in parallel, its posting step after slice 3. Migration numbers are renumbered at
merge (build mode). All are Critical (money).

### 1 · ACCT-STATEMENTS-1 · Profit and loss and balance sheet

- **Owner gets:** "How did we do this month / year?" and "What do we own and owe today?" per
  company and currency, with drill-down into the GL detail they already have.
- **Size:** M. **Critical:** yes (money read, company isolation). **Migration:** one (a read
  function beside `ledger_report_page`, or a `basis`/`shape` parameter on it). **Rung:** query reader.
- **Depends on:** 1a-iv (done), REPORTS-1 s2 (done). **Parallel-safe** (no journal write).
- **Brief:** add `bookkeeping_profit_loss` and `bookkeeping_balance_sheet` next to the two
  queries in `packages/domain/src/bookkeeping/reports.ts:18`. P&L = income and expense classes
  over `[from, to]` from `ledger_balances` months plus edge-day lines (reuse the edge logic in
  `0106:62-125`). Balance sheet = asset, liability, equity as of a date, with current-year
  earnings as one computed equity row and prior years from `0106:142`. Subtotals by role class;
  one table per currency; metadata (closedThrough, booksStart, entry counter) shown as on the TB.
  Reds: remove the company predicate; drop a class from the earnings row (BS must still balance
  to zero, asserted). Test it yourself: post CAD 105 revenue by manual journal; P&L shows 105
  income; BS shows cash 105 and current earnings 105.

### 2 · ACCT-TAX-RETURN-1 · GST/HST/PST return summary

- **Owner gets:** the numbers for the GST/HST return (collected, input tax credits, net owing)
  and each PST return (BC, SK, MB) for a chosen period, with the documents behind each figure.
- **Size:** M. **Critical:** yes (tax). **Migration:** one (read function). **Parallel-safe.**
- **Depends on:** TAX-EVIDENCE-1, TAX-2, G12-TAX-EVIDENCE (done); G12-S2/S3 posting (done).
- **Brief:** read `document_tax_component_totals` (`0081:71`) and the frozen non-recoverable
  amounts (`0085`) for issued, unvoided documents whose tax point falls in the period, grouped
  by registration (`0072:129`) and component; net of credits and withdrawals (`0081:86`).
  Show beside it the tax-account balances from the ledger for the same period and flag any
  difference (unposted or manual entries). No filing, no return-line codes beyond a label map.
  Reds: a voided invoice counted; a component of another company's registration counted.

### 3 · ACCT-CLOSE-1 · Close and reopen a month

- **Owner gets:** "Close November" on the company page, so nothing can be posted into it; a
  reopen with a reason when a correction is needed. The trial balance already shows the date.
- **Size:** S-M. **Critical:** yes (period lock). **Migration:** one (`ledger_apply_close` /
  `ledger_apply_reopen` definers on the books-start pattern, `0074:428`). **Serial** with every
  journal-writing lane (it takes the company row FOR UPDATE that each writer reads FOR SHARE).
- **Depends on:** 1a-ii (done). Best after slice 1 so the owner reviews P&L before closing.
- **Brief:** copy books start's gate (grant consume, access, policy, revision, receipt) into two
  confirmation-class operations on `legal_entity_detail` that call `ledger_set_closed_through`
  (`0071:273`). Close refuses a date before books start or before the current close; reopen
  moves the date back with a typed reason, stored in the change document. Show the count of
  unposted dispositions (`0083:127`) in the review. Reds: an entry dated on the closed day is
  refused (`0103:73`); a reopen without the grant is refused.

### 4 · ACCT-AP-AGING-1 · Supplier aging and payment totals

- **Owner gets:** what is owed to each supplier, how overdue, and what was paid to each supplier
  in a period (the vendor payment totals the plan lists, useful for T4A review).
- **Size:** S. **Critical:** yes (money read). **Migration:** none expected. **Parallel-safe.**
- **Depends on:** X38-S1 (done), G12-S3 (done).
- **Brief:** declare a payable `openItemAccount` population (direction `payable`,
  `open-item-schema.ts:20`) over the declared bill, supplier credit and supplier payment types;
  extend `open-item-account-fixture.ts` with a payable side; add a payments-in-period report
  over applications. Reds: a receivable item appears in the payable population; credit sign.

### 5 · ACCT-BANK-1 · Bank statement import, matching and reconciliation

- **Owner gets:** upload the bank's CSV or OFX, see each line matched to a receipt, supplier
  payment or journal, add the bank fees and interest that are missing, and a reconciliation
  report that ties the statement balance to the cash account.
- **Size:** L (two slices: s1 import and match, read-only; s2 adjustments and the report).
  **Critical:** yes. **Migration:** yes (statement, line and match tables, RLS). **Serial** for
  s2 only (adjustments post through the existing manual journal path); s1 is parallel-safe.
- **Depends on:** slice 3 (a reconciled month should be closable); ACCOUNTING-1 slice 2 entry.
- **Brief:** s1: per-company bank account bound to a cash-class ledger account; import keeps the
  raw file (FILES-STAGING-1) and dedupes lines by date, amount and bank reference; suggest
  matches against posted cash lines by amount and date window; a person confirms each match.
  s2: unmatched lines become staged journal drafts (`draft.ts:524`) with `bank_fees` or
  `other_income`; reconciliation report = statement closing balance vs ledger cash as of date,
  with outstanding items listed. Reds: a line matched twice; another company's entry offered.

### Not in the next five, and why

- **First-party Sales/Purchasing posting (1b remainder):** the built-in invoice, payment and bill
  write no journal. If the first tenant runs the distributor loop on the built-in documents, this
  moves ahead of slice 5 (L, serial, migration; needs the X35 cutover to open items or a
  `documentPosting` binding on the first-party capabilities). This is a design fork for the
  orchestrator (AGENTS §3 STOP d).
- **Deferral, deposits, refunds (slice 5 remainder):** needed by rentals and subscriptions; after
  the statements and close exist. **QBO (slice 3):** blocked on CONNECT-OUTBOUND-1. **Currency
  conversion:** excluded by owner ruling. **Payroll:** out of scope.
