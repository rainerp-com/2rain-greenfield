# REPORT-BUILDER-DESIGN · A report and saved-search builder for every record type, for people and the AI, designed

Status: DRAFT (design; design read owed)
CI tier: docs
Design only, no product code, no migration written · Critical paths touched: none · stops: none.
Base `origin/packet/TRAIN-3` `c3910fd2` (migration top 0140, reader rung top 108).
Design note: [`docs/design-notes/REPORT-BUILDER.md`](../../design-notes/REPORT-BUILDER.md).

## Summary

ADR-0089's bounded, authorized grouped reader is kept and extended: one body version `grouped-report/v4` (pivot column
axis, subtotals, detail rows as the saved search, range / present / contains / relative-date filters, chart and XLSX
outputs) and one new storage tier, **saved reports**: data in a platform table, owned by a person or shared with a
role, revalidated against the serving release on every run and always run as the viewer. One authorization function
serves released, saved, ad hoc (AI), card and scheduled runs. Schedules run once per recipient as that recipient. No
budget is raised (10 000 facts / 500 groups / 50 per page / 2 MiB / 2 s / 5 s).

## Claims

1. Every existing block the scope names is cited with file and line (note §1): report body, offers, reader policy,
   provider, index admission, authorization, field bindings, CSV and receipt, metric card, list views, saved filters,
   search key, rollups, zip writer, scheduler, inbox, assistant gap G-REPORT.
2. A v1-v3 report keeps its bytes and floor; v4 keys are optional (note §2.1).
3. A shared or scheduled definition confers no grant; a missing dependency withholds the whole report (note §2.2, §5).
4. The query limits are named and none is raised; a large report stays inside them by the index-range probe, the date
   range, cell-counted pivots, keyset rows and no cache (note §3).
5. Two migrations (saved reports; schedules), both Critical; two provisional reader rungs (note §4).
6. Ten permission-leak controls and six correctness controls, each one mutation and a named red test (note §5).

## Decisions (one line each)

- Saved reports are data, not releases (D1); released reports stay for app-wide reports, cards and statements.
- `#authorizeReport` becomes `authorizeReportBody` with two callers; the saved caller drops only the report's own query grant.
- Field permissions are derived for every offered field, not only fields of released reports (default grant: D3).
- The pivot column axis is one more group key; cells count toward 500 (D9).
- Rollups enter reports by re-rooting at the child grain, never as per-row on-read totals (D10).
- XLSX is written in-repo on `stored-zip.ts`; text cells are inline strings (D6).
- Calendar recurrence is shared with AI-EMPLOYEE S3b; whichever lands first builds it as a pure function.
- The AI gets only the viewer's offers; `erp_query` reaches reports through three registered query handles (D11).

## Slices (build packets, about one day each, one Opus lane)

RB-1 pivot body (—) · RB-2 Excel (—) · RB-3 saved reports, Critical, M1 (—) · RB-4 charts (RB-1) · RB-5 rows and drill
(RB-1) · RB-6 builder (RB-1, RB-3) · RB-7 AI (RB-3) · RB-8 filters (RB-1, RB-5) · RB-9 cards (RB-3) · RB-10 schedules,
Critical, M2 (RB-2, RB-3) · RB-11 rollup as report, ½ d (RB-5). Day 1: RB-1, RB-2, RB-3. Day 2: RB-4, RB-5, RB-6,
RB-7, RB-9. Day 3: RB-8, RB-10, RB-11.

## Owner questions (recommended answers in note §7)

D1 storage tier (saved data) · D2 share permission (`report_share`, owners and managers) · D3 default field grant
(roles that read the list) · D4 recipients (people in the app only) · D5 delivery (inbox; email with file once transport
exists) · D6 Excel (in-repo XLSX) · D7 AI alone (personal reports yes; share and schedule ask) · D8 budgets (unchanged)
· D9 pivot cap (cells) · D10 rollups (re-root) · D11 ad hoc AI reports (typed choices, as the viewer).

## Gates

Docs only: `scripts/check-records.sh`. No CI dispatched (owner instruction). Design read owed before RB-3 and RB-10.

## Test it yourself (after RB-1, RB-3, RB-6)

Reports → New → Invoices, group by Customer, columns Status, sum Amount, last 12 months → Save; share with Sales. As a
Sales user whose role cannot read Amount: "Not available to you". Grant it: same grid, only their branch's customers.
Export XLSX: numbers are numbers, one sheet per currency.

## Filed

- `check-record-ci-tier.mjs` matches only lower-case `-design.md`; upper-case `-DESIGN.md` records with `CI tier: docs`
  warn in build mode (as the routine required this line).
