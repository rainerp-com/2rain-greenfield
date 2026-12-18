# JOB-PROFITABILITY-1 — A record's own page shows its revenue, cost by account group, margin and postings

Status: Built (merged at ed2d866c7); integrated batch-242 verification in progress.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50264877820
Branch `packet/JOB-PROFITABILITY-1` from `claude/batch-240` at `3071170a5`. Critical paths: one new migration (`db/migrations/0184_ledger_record_profitability.sql`, next free number; read-only function body, no table, grant or permission change).
Merge: only after owner approves the rulings below

## What exists, what is missing, what this slice builds (≤ 20 lines)

- Exists: an owner marks a record type as a cost object in Customize (`packages/customization/src/apply/ledger-cost-object.ts`, change kind `declareJournalCostObject`); journal lines then store an append-only link to one record (`platform.ledger_dimension_sets`, migrations 0102/0145/0155), validated as a live readable record in the entry company, income and expense lines only, copied by reversals.
- Exists: declared ledger dimension kinds (ME-3a, `packages/canonical-model/src/ledger-dimension.ts`) in the compiler and writer, but with no Customize change kind.
- Exists: a company report by cost object (`platform.ledger_read_cost_object_pl`) that withholds itself unless every income and expense account ties to `ledger_balances`, and a monthly income/expense table on the record's own page (`ledger_record_pl`, `apps/web/src/component-registry.ts`).
- Exists: trial balance and general-ledger detail as owner-declarable report queries (`packages/domain/src/bookkeeping/reports.ts`, `ledger-report-read-model.ts`).
- Missing: revenue and cost by account group, margin and drill-down to postings per record; links from bills, invoices, stock issues and time entries; Customize for declared kinds; income statement and balance sheet with comparison and dimension filter.
- Built: the record page's profitability (claims below), widening the existing record read. No new change kind and nothing for AI to draft: the record type is declared through the existing `declareJournalCostObject`, which the drafter already shares with Customize.

## Claims

1. A cost-object record's released get returns, per currency, revenue, cost and margin; revenue and cost by account group (the account's kind role) and account; and its posted lines in entry order (first 200, with a flag when more exist).
2. The figures are recomputed from the record's own posted lines and must equal its rows in the company report, which must tie to `ledger_balances`; otherwise the whole breakdown is withheld.
3. Only lines of the record's own company whose stored link names exactly this record are read; another company's lines never count.
4. A posted line and its stored link cannot be updated or deleted; a reversal carries the original link, so the record nets out and both postings stay visible.
5. Visibility is unchanged: company journal read, active release, the released get, the record's company-scoped read.

## Controls (`test/evidence/JOB-PROFITABILITY-1.expected-red.json`, run red in lane)

`jp1-line-keeps-link` (a posted line loses its link), `jp1-reversal-keeps-link` (a reversal loses it), `jp1-report-ties` (the record total differs from the ledger), `jp1-company` (another company's postings included), `jp1-link-immutable` (a link changed after posting). All killed by `test/postgres/ledger-record-profitability.test.ts`.

## Rulings for the owner

1. Margin is revenue minus cost in each currency separately; recommended. Rejected: converting currencies into one margin (needs an exchange-rate ruling).
2. Only revenue and expense accounts count toward a record; recommended (the posting engine already refuses links on balance-sheet lines). Rejected: also showing balance-sheet amounts such as work in progress on the record.
3. Discounts given and other contra-revenue reduce revenue rather than adding to cost; recommended (follows each account's kind). Rejected: showing them as a cost.
4. If anything does not tie, or any linked record in the company is unreadable to the viewer or archived, the record shows "Breakdown unavailable" instead of partial figures; recommended (unchanged rule from the company report). Rejected: showing partial figures with a warning.
5. Reversals appear as their own posting and net the record; recommended. Rejected: hiding reversed pairs.
6. The postings list stops at 200 lines with a note; totals always include every line; recommended. Rejected: paging inside the record page now.

## Follow-up packets (one line each)

- JOB-PROFITABILITY-2: carry the record link from bill and invoice lines (open-item posting, migrations 0179-0183 owners) into the journal.
- JOB-PROFITABILITY-3: carry it from stock issues (cost of sales) and time entries with a cost rate.
- JOB-PROFITABILITY-4: Customize and AI drafting for declared dimension kinds (widen `declareJournalCostObject`), and the same breakdown per declared kind.
- JOB-PROFITABILITY-5: a company-wide profitability report by record with date filter and drill-down, as an owner-editable report query.
- FIN-STATEMENTS-1: income statement and balance sheet by period, prior-period comparison and record filter, as new outputs of the journal inquiry read model.

## Gates (lane)

Typecheck 0 errors; eslint and prettier clean on touched files; `regen-shared --check` current; `test/postgres/ledger-record-profitability.test.ts` 5/5 (suite postgres-112 since the batch-242 merge, where 102 ran over budget; 38 was over budget); `test/postgres/ledger-cost-objects.test.ts` 8/8; `test/unit/record-profitability-web.test.ts` 2/2; expected-red 5/5 reproduced and restored; `test-reachability`, `repository-hygiene`, `expected-red-live-target` 48/49 (the one failure, the matrix-lock wait, fails the same on the base). `db/schema.snapshot.json`: only this function's line taken from a local regeneration (local collation reorders two unrelated overloads); the fresh-tenant replay snapshot regenerated unchanged.

The balance tie is checked twice (0102's company check, then 0184's comparison), so no single mutation can turn the tampered-balance assertion red; it is asserted directly, and `jp1-report-ties` covers the comparison through a lost record filter.

## Test it yourself

With PostgreSQL available (`scripts/dev/fake-docker.sh` on PATH as `docker`):

```
node --import tsx --test test/postgres/ledger-record-profitability.test.ts
node test/helpers/expected-red.mjs run --manifest test/evidence/JOB-PROFITABILITY-1.expected-red.json
```

In plain terms: in Customize, mark a record type (for example a project) as the cost object of the manual journal. Post journals whose revenue and cost lines name one project. Open that project: the "Profit and loss" panel shows the margin, revenue and cost by account group, and every posting behind them. Reverse a journal and the project's figures net out while both postings stay listed.

## Decisions

- Widened the existing record read instead of adding a report or change kind (brief principle: widen, do not add).
- Account group is the account's kind role; there is no other grouping in the chart today.

## Review

Review: ACCEPT (read-only). Only one of the three brief parts is built: margin covers manual journals only, and there are no comparative statements. Control `jp1-report-ties` tests the record filter, not the reconciliation. Follow-up JOB-PROFITABILITY-2 is in work. Migration 0184.
