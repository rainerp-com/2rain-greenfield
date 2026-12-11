# MULTI-ENTITY-DESIGN · Several companies in one tenant, designed

Status: AMENDED (addendum 1 written; design read owed)
CI tier: docs
Design only, no product code, no migration · Critical paths touched: none · stops: none.
Base `origin/packet/TRAIN-3` (migration top 0140). Design note: [`docs/design-notes/MULTI-ENTITY.md`](../../design-notes/MULTI-ENTITY.md).

## Summary

ADR-0015 already made the company a structural dimension: several legal-entity records per tenant, company-keyed
ledger (chart, map, lock, numbering, balances), per-company tax registrations and calendars, company-scoped
memberships, `exactlyOne`/`nonEmptySet` read scopes. Missing: home currency, one shared company-access predicate with
a full-surface walk, dimensions beyond X21's cost object, an intercompany tag and mirror document, and a consolidation
read with eliminations and translation (rates from GL-CLOSE-FX, which was not pushed when this was written).

## Claims (for the build lanes)

- Only two existing tables gain a column: `ledger_companies.home_currency`, `ledger_lines.counterparty_company_id`
  (replacing the reserved `counterparty_party_id` check). No shared master becomes company-owned.
- Single-company tenants: backfill home currency; every existing digest and report is byte-identical (control MR-8).
- Departments, classes and locations reuse X21's dimension set (1-4 sorted members, one per kind).
- Eliminations are computed at read; the residual is always shown.

## Controls (silent-harm claims)

MR-1 to MR-9 in note section 7: cross-company read, partial consolidation, foreign tag, mirror drift, hidden IC
difference, missing rate as 1, shared-target leak into cost objects, single-company behaviour change, one-sided void.

## Slices (one day, one Opus lane each)

ME-1 company profile · ME-2 company access · ME-3 ledger dimensions · ME-4 dimension reports · ME-5 IC tag ·
ME-6 IC mirror · ME-7 consolidate · ME-8 consolidate FX. Dependencies and parallelism in note section 8.

## Decisions (owner; Recommended in note section 9)

- D1 build ME-1..4 now; ME-5..8 after ACCT-STATEMENTS-1 and the GL-CLOSE-FX rate slice. D2 home currency frozen after
  first entry. D3 mirror is a pending draft confirmed in B. D4 eliminations at read. D5 consolidate by account code
  and kind. D6 100 % owned only. D7 masters stay shared. D8 dimensions on income/expense only. D9 current-rate
  translation with CTA. D10 shared dimension values for department, class, location.

## Open

Design read owed (Critical: ledger writer, access predicate). Confirm GL-CLOSE-FX rate table shape before ME-8.
