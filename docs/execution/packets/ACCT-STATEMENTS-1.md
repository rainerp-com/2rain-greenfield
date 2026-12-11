# ACCT-STATEMENTS-1 — a company's profit and loss for any period and its balance sheet as at any date, to the cent

Status: AMENDED (built; full CI rides an integration train; Critical review owed)
CI tier: full (pending)

Tier Critical (money read, company isolation; `db/migrations/0138_ledger_statements.sql`, provisional number, renumbered at integration). Base `origin/main` `aae9fe1a0`; branch `packet/ACCT-STATEMENTS-1`; no PR. Brief: `docs/execution/audits/ACCOUNTING-STATUS.md` §1 on `packet/ACCOUNTING-STATUS-1`. Built alongside ACCT-TAX-RETURN-1, ACCT-AP-AGING-1 and ACCT-BANK-1-S1; this lane only added entries to the shared files. **Stop taken (partial, amendment 5):** see Decisions D5.

## Claims
1. **Profit and loss** (`bookkeeping_profit_loss`) for [From, Through] per company and currency: Revenue, Cost of sales, **Gross profit**, Expenses, Other income, Other expenses, **Net income**, to the cent (integer minor units). From defaults to the fiscal-year start. It can show a comparative period.
2. **Balance sheet** (`bookkeeping_balance_sheet`) as of a date: Assets, Liabilities, Equity, with computed **Prior years' earnings** (before the fiscal start) and **Current-year earnings** rows, then Total liabilities and equity and a **Balance check** per currency. It can show a comparative date. Assets = liabilities + equity is proven per currency on PostgreSQL.
3. **Period arithmetic:** whole months are read from `ledger_balances` only when they lie strictly inside the period. The leading and trailing partial months are read from journal lines. A 12-month P&L over more than 10,000 journal lines still answers.
4. **Access:** a statement shows only to a principal holding the bookkeeping report permission (its journal-read engine grant on that company, checked by `ledger_report_access`). A foreign, unknown or unpermitted company gets the same NULL. It never reads across companies or tenants.
5. **Coverage line:** "Posted through <held transaction start>" plus the count of issues in the period whose type declares no posting (`undeclared` dispositions), per currency.
6. **General report variant:** the record-inquiry table row gains an optional `kind: subtotal | computed`, rendered bold on the company page. Each account row drills into the existing GL detail.

## Decisions
- D1 (am. 1) A new `platform.ledger_statement_page` sits beside `ledger_report_page`, whose signature and `basis` are untouched. It reuses `ledger_report_access`, `calendar_for_civil_day` and `ledger_fiscal_start`, with the same company predicates, one statement snapshot and the 10,000-fact, 500-group and 2 MiB limits. The TS reader keeps the same held-snapshot check and live access re-check. A comparative's second call must match the first call's entry counter.
- D2 (am. 2) Whole months strictly inside [From, Through]; raw lines for both edges (statement-leading-edge red; trailing-edge and 10,000-line tests).
- D3 (am. 3) Sections follow the account's kind role, not just its class (the role list is pinned in 0071). A row the layout cannot place, such as income or expense on the balance sheet, withholds the whole statement (unit red). Nothing is dropped silently.
- D4 (am. 4) Both statements are two more inquiries on the **existing record-inquiry block**: the same binding `journal_inquiry_v1`, capability, permission and company anchor. The generic part is the row `kind` (subtotal or computed) any read model can emit. The accounting layout lives in the ledger reader, as the TB's does. Orchestrator: if you read am. 4 as requiring a tenant-declarable subtotal grammar, that is a follow-up. It is not a stop here.
- D5 (am. 5, **STOP, partial**) The "posted through" line is built, and so is the count of issued documents whose type declares no posting (`undeclared`). Issued money documents that record no disposition at all (today the built-in Sales and Purchasing documents) **cannot be counted generically**: no released declaration marks an operation as "issues a money document". The page says so in a line ("Not counted: documents whose type records no posting outcome"). **Orchestrator ruling owed:** add a generic issue marker to settlement capabilities, or rule am. 18 (posting for those documents) first.
- D6 (am. 16) The statements land before ACCT-TAX-RETURN-1 per the ruling. Shared files got entries only: `reports.ts` (map entries), `ledger-report-read-model.ts` (a 6-line dispatch), the row-`kind` schema field and its render, and the architecture count going from 2 to 4.
- D7 (am. 17) The reads go to the assistant under the same grant (`agent` projection, as the TB). This slice adds no operation, so `capability-children.ts` is unchanged.
- D8 Amendments 6–15 and 18 do not touch this slice.
- D9 `scripts/regen-shared.mjs` does not exist on main. The PostgreSQL file registers by its first-line tag (`postgres-72`, est. 60 s). The unit cases went into the already-registered `test/unit/ledger-report.test.ts`.
- D10 Pre-tenant (ADR-0066): read-only functions, no storage transition.

## Slices
- S1 Profit and loss and balance sheet, with comparatives, coverage and drill-down → Test it yourself below.

## Controls (`test/evidence/ACCT-STATEMENTS-1.expected-red.json`, all 5 reproduced red and restored locally)
- `statement-permission` → claim 4 (access check removed: a foreign company and a principal with no permission read figures).
- `statement-company-facts` → claim 4 (month predicate loses the company: other company's figures mix; 4 kills).
- `statement-earnings-class` → claim 2 (expense left out of the earnings fold: assets ≠ liabilities + equity).
- `statement-leading-edge` → claim 3 (mid-month From reads the whole month).
- `statement-unposted` → claim 5 (an undeclared issue leaves the count at zero).

## Gates (local, sandbox PostgreSQL 16)
- `test/postgres/ledger-statements.test.ts` 7/7; expected-red `run` 5/5 reproduced and restored; `test/architecture/ledger-journal-core.test.ts` 4/4; `test/unit/ledger-report.test.ts` 5/5; `test/integration/surface-data-binding.test.ts` 157/157 after the golden regen. Typecheck, eslint and prettier are clean, and `check:app-release` and `check:demo-release` are green.
- `test:unit`: 1310 pass / 23 fail before the re-pins. 4 were this packet's and are fixed: two booking.slot fixture digests and one X9 release root, re-pinned after proving that removing the two new queries reproduces the recorded digests exactly, plus one unfrozen-tree artefact. The other 19 fail identically on untouched `origin/main` in this sandbox (heap and worker environment). They are not this packet's.
- `db/schema.snapshot.json` regenerated locally (138 migrations). The fresh-tenant replay snapshot is unchanged. Release, authored app and SECTION-BLOCKS goldens are regenerated; in the goldens only the release hash moved.
- Full CI: not dispatched (rides the integration train); Critical read owed (migration). check-records (build mode, report-only) warns that line 4 is not `CI tier: pending full`; line 4 keeps the wording the lane brief prescribed.

## Test it yourself
1. Open your company's page. Under **Reports** you now see **Profit and loss** and **Balance sheet** beside Trial balance.
2. Post a manual journal for this month: debit Cash 105.00, credit Sales 105.00. Post a second one: debit Materials (cost of sales) 40.00, credit Cash 40.00.
3. Open **Profit and loss** with this month's first and last day. Sales 105.00, Total revenue 105.00, Materials 40.00, **Gross profit 65.00**, **Net income 65.00**.
4. Open **Balance sheet** as of today. Cash 65.00 and **Current-year earnings 65.00**. The Balance check reads 65.00 / 65.00, difference 0.00, **Balanced**.
5. Click **Sales** in the profit and loss. The general ledger opens on that account with the 105.00 line.
6. Put last month in **Compare from / Compare through**. A Comparative column appears.
7. As a user without the books report permission, or on a second company, the reports do not appear.

## Filed
- Am. 5 remainder (documents with no disposition) → orchestrator ruling (D5).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ACCT-STATEMENTS-1","base":"aae9fe1a0a0672ab15b5ce8ef6e9083a921346d9","head":"e3aa8818cbce95cb8719ddfd3ef34ee1454a0c43","changedPaths":["apps/web/release/app.authored.json","apps/web/release/app.compiled.json","apps/web/src/component-registry.ts","db/migrations/0138_ledger_statements.sql","db/schema.snapshot.json","packages/canonical-model/src/read-model-dependencies.ts","packages/domain/src/bookkeeping/reports.ts","packages/postgres-provider/src/ledger-report-read-model.ts","packages/postgres-provider/src/ledger-statement-read-model.ts","test/architecture/ledger-journal-core.test.ts","test/evidence/ACCT-STATEMENTS-1.expected-red.json","test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json","test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json","test/fixtures/section-blocks-s1/golden-renders.json","test/postgres/ledger-statements.test.ts","test/unit/inventory-definition.test.ts","test/unit/ledger-report.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/ledger-statement-read-model.ts","name":"statementReadModel"},{"path":"packages/postgres-provider/src/ledger-statement-read-model.ts","name":"statementTables"},{"path":"packages/domain/src/bookkeeping/reports.ts","name":"journalInquiryQueries"}]}
```
