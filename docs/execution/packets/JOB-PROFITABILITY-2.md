# JOB-PROFITABILITY-2 — Invoice and bill lines name their job; statements beside the prior period; each job's figures stand alone

Status: Built (merged at 72faee385); integrated batch-244 verified at 4754e6419
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50340332397
Branch `packet/JOB-PROFITABILITY-2` from `origin/packet/JOB-PROFITABILITY-1` at `ed2d866c7` (accepted, merging as-is). Critical paths: migrations 0186-0188 (0185-0187 on its base, renumbered at the batch-244 merge after intercompany's 0185), reader rung 130 (127 on its base, renumbered at the batch-244 merge). No table, permission or role; one EXECUTE grant on the new read `platform.ledger_statement_page` to `north_star_runtime`, the same role and gate (`ledger_report_access`) as `ledger_report_page`.
Merge: only after owner approves the rulings below

## What exists, what was missing, what this slice builds (≤ 20 lines)
- Existed (JP1 review): only manual and owner-built journal lines carried a record link (X21/ME-3a); "Margin" on a job was journals only and the screen did not say so; one archived or unreadable job blanked every job's panel (the page leaned on the company report, 0102 `ledger_read_cost_object_pl`); the reconciliation compared two sums of the same rows (L1); no income statement or balance sheet.
- Built 1: an owner-built invoice or bill posting rule may name its lines' link to a cost-object record type (`counterRole.costObjectLink`; Customize `declareOpenItemPosting.costObjectLink`, one schema shared by the builder form and the drafter). At posting each revenue or expense counter line stores its line's record (0188); a void mirrors it; a record on a balance-sheet counter is refused.
- Built 2: a job's panel reads only its own lines and checks them itself: complete (no line naming it sits outside income/expense) and tied (each account it touches equals `ledger_balances` month by month) (0186). It says what the margin covers.
- Built 3: income statement and balance sheet, each beside the period before, as two outputs of the journal inquiry read model (`incomeStatement`, `balanceSheet`), declared as two more bookkeeping report queries; the income statement takes a record filter (0187, `ledger-statement-read.ts`).
- Left as follow-ups (below): stock issues and time entries carrying the link, declared kinds (ME-3a) in reports, company-wide report "show the rest", paging and a date filter on the job panel.

## Claims
1. An invoice or bill line that links to a cost-object record posts its revenue or expense to a journal line that stores that record; lines are split per record, each part is that record's own lines, and the parts sum to the role's amount or the posting refuses. Unlinked rules post exactly as before (both wrappers return the old answer).
2. A line naming a record on a counter outside income and expense is refused (`openItemPost.costObjectRole`), never posted without its record; an archived or other-company record is refused by the writer (`ledger.costObjectUnavailable`).
3. The person confirms the records: the posting digest is recomputed over the split legs and the issue review shows each leg's record.
4. A job's figures are its own posted lines only, in its own company; they show only when complete and tied to `ledger_balances`; another job's archive or visibility never blanks them.
5. The income statement and balance sheet read one company's posted lines; the balance sheet carries earnings not yet closed and reports whether it balances; the record filter counts only that record's lines and hides the statement for any record the viewer may not read.

## Review items → what changed
- Part 1 missing (link from document lines at posting) → built for owner-built invoices and bills (0188, canonical `costObjectLink`, rung 130, Customize, drafter, review column). Stock issues and time entries: follow-up.
- Part 3 missing (comparative IS/BS) → built (0187, read model outputs, two bookkeeping queries).
- L1 / `jp1-report-ties` not genuine → JP1's claim renamed to "only this record's own lines are read" and retargeted to 0186; the tie now has two genuine controls of its own (`jp2-record-complete` with the forged balance-sheet line L1 asked for, `jp2-record-ties`).
- Ruling 4 (one archived job blanks all) → the panel no longer calls the company report (`jp2-own-record`).
- Missing ruling "Margin from journals only" → the panel says so (`sources`; `profitabilityCoverage`), ruling 8.
- L2 → field-wise containment (`members @> [member]`) everywhere in 0186. L4 → one materialized CTE. L5 → `ledger_lines.amount` is `bigint`; kept. L3 → the statements run under `ledger_report_access` (fence, epoch, live company); the record panel keeps 0102's gate (the released get pins fence and epoch before it runs, `semantic-query-gateway`); unchanged.
- `jp1-link-immutable` expected → now "Missing expected rejection: …" (node's text, not the validator's). `jp1-company` → retargeted to 0186's company predicate.

## Controls (`test/evidence/JOB-PROFITABILITY-2.expected-red.json`, run red in lane)
`jp2-record-complete`, `jp2-record-ties`, `jp2-own-record` (profitability test); `jp2-document-line-keeps-link`, `jp2-document-leg-keeps-link` (invoice test); `jp2-statement-company`, `jp2-statement-record`, `jp2-statement-earnings` (statements test). JP1's five re-run red against the live 0186 text.

## Rulings for the owner
1-6. JP1's rulings 1, 2, 3, 5, 6 unchanged.
4 (changed). A job's panel needs only that job to be readable and live; others are irrelevant. Recommended. Rejected: JP1's "any unreadable or archived job in the company blanks every panel". The company-wide report keeps its rule until a follow-up shows the rest with a count of hidden records.
7. A record filter applies to the income statement only; a balance sheet cannot be split by job because links sit on revenue and expense lines only. Recommended. Rejected: a per-job balance sheet (needs links on balance-sheet lines, which ruling 2 forbids).
8. The job panel always says what its margin counts ("manual journals only", or "journals and invoice or bill lines"); stock issued and time recorded are never in it yet. Recommended. Rejected: showing "Margin" without saying so.
9. An invoice or bill line that names a job but is booked to a balance-sheet account (for example deferred revenue, or stock received against a receipt) refuses the whole document. Recommended (nothing is posted without its job). Rejected: posting it without the job.
10. The comparison period is the same number of days immediately before; the balance sheet compares with the day before "From". Recommended. Rejected: the same period one year earlier (a later option).

## Follow-up packets (one line each)
- JOB-PROFITABILITY-3: carry the link from stock issues (cost of sales) and time entries with a cost rate.
- JOB-PROFITABILITY-4: declared dimension kinds (ME-3a) in Customize, the panel and the income statement filter.
- JOB-PROFITABILITY-5: company report shows the rest and says how many records are hidden; panel date filter and paged postings linking to each entry.
- FIN-STATEMENTS-2: same period last year, monthly columns, statement totals from `ledger_balances` for whole months.

## Gates (lane)
Typecheck 0 errors; eslint and prettier clean on touched files; `regen-shared --check` current. PostgreSQL: `open-item-line-cost-object` 4/4, `ledger-statements` 4/4, `ledger-record-profitability` 7/7, `ledger-cost-objects` 8/8, `ledger-report-reads` 8/8, `open-item-posting` 9/9. Unit/architecture: `open-item-line-cost-object` 3/3 and six touched files 86/86 (incl. `ledger-journal-core` 4/4); `expected-red-live-target` 13/13; `test-reachability` 23/23; `repository-hygiene` 12/13 (the matrix-lock wait fails the same on the base, per JP1). Expected-red: JP2 8/8 and JP1 5/5 red, restored green. `db/schema.snapshot.json` regenerated locally (two unrelated overloads kept in the committed order: local collation); fresh-tenant replay snapshot regenerated unchanged. Not verified: full CI; other open-item suites (taxed, payable, bill-claim) not rerun (wrappers return the old answer when no link is declared).

## Test it yourself
```
node --import tsx --test test/postgres/open-item-line-cost-object.test.ts test/postgres/ledger-statements.test.ts test/postgres/ledger-record-profitability.test.ts
node test/helpers/expected-red.mjs run --manifest test/evidence/JOB-PROFITABILITY-2.expected-red.json
```

In plain terms: mark Project as a cost object; add a Project link to your invoice lines; in Customize, set the invoice's posting and choose "Record each line against: Project". Issue an invoice whose lines name two projects: each project's page now counts its own lines and says it includes invoice lines; void it and both net to zero. On the company page open "Income statement" (this period beside the one before, optionally one project) or "Balance sheet" (now beside the day before "From", with a Balanced check).

## Decisions
- Wrapped the existing facts and plan functions (rename + new body), so no earlier control's target moves; statements scan posted lines (exact; whole-month sums are FIN-STATEMENTS-2).

## Integration (batch 244)
Batch-244 integrator: Critical: migrations 0186-0188. The rulings above still gate merge.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "JOB-PROFITABILITY-2",
"base": "ed2d866c7f72a3529c6a8c7a17e762cbcf432f1e", "head": "25a35b842b8474199246ba943b94ff607fb6b8a9",
"changedPaths": [
"apps/web/release/app.authored.json", "apps/web/release/app.compiled.json", "apps/web/src/component-registry.ts", "apps/web/src/customize-screen.ts",
"db/migrations/0186_ledger_record_profitability_own.sql", "db/migrations/0187_ledger_statements.sql", "db/migrations/0188_open_item_line_cost_object.sql", "db/schema.snapshot.json",
"package.json", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/open-item-schema.ts", "packages/canonical-model/src/open-item.ts",
"packages/canonical-model/src/reader-rungs.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/apply/open-item-posting.ts",
"packages/customization/src/open-item-posting.ts", "packages/customization/src/targets.ts", "packages/domain/src/bookkeeping/reports.ts", "packages/postgres-provider/src/ledger-report-read-model.ts",
"packages/postgres-provider/src/ledger-statement-read.ts", "packages/postgres-provider/src/open-item-capability-executor.ts", "packages/runtime/src/semantic-query-gateway.ts", "test/architecture/expected-red-live-target.test.ts",
"test/architecture/ledger-journal-core.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/JOB-PROFITABILITY-1.expected-red.json", "test/evidence/JOB-PROFITABILITY-2.expected-red.json",
"test/helpers/reachability-producers.ts", "test/postgres/ledger-record-profitability.test.ts", "test/postgres/ledger-statements.test.ts", "test/postgres/open-item-line-cost-object.test.ts",
"test/unit/open-item-line-cost-object.test.ts"],
"symbols": [{"path": "packages/postgres-provider/src/ledger-statement-read.ts", "name": "statementTables"}, {"path": "packages/canonical-model/src/open-item.ts", "name": "LINE_COST_OBJECT_OPERATION_READER"},
{"path": "packages/customization/src/open-item-posting.ts", "name": "postingCostObjectLinks"}, {"path": "apps/web/src/component-registry.ts", "name": "profitabilityCoverage"}]}
```
