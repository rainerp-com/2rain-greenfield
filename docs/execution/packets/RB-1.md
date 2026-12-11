# RB-1 — a report lays one fixed field out as columns, with row, column and first-group totals, exact per currency

Status: BUILT (review owed; full CI rides a train)
CI tier: full (pending)
Design `docs/design-notes/REPORT-BUILDER.md` §2.1 and the design read (amendments 4, 5, 6, 20, 22; orchestrator ruling:
500 counts grid rows, over it "narrow", never a partial). Base `origin/packet/TRAIN-3` `5ea65f0f`. No migration. No
Critical path (`request-context.ts` is mutated by a control only). Reader rung `REPORT_PIVOT_SURFACE_READER` = 107
(surface family; provisional, renumbered at merge). Stops: none. Nothing posts: no ledger, stock or booking write (I0).

## Claims

1. Body `grouped-report/v4` (`schemas.ts`): optional `columns` (one axis: a choice or yes/no field, age bands, or
   calendar months of the report's date range) and `subtotals: 'firstDimension'`. Choices without them resolve to the
   v1/v2/v3 body they always did (`declared-report-v2.ts`; C6 byte identity unchanged).
2. Refused in words while authoring (`report-pivot-choices.ts`): an axis that is not a fixed set, a choice over 24
   options, months without that field's date range, an axis that is a row's field, more than four group keys,
   subtotals with fewer than two rows. A stored body is never refused for live option counts (rule 10).
3. Provider (`grouped-report-v2.ts`): the axis is one more group key; row totals, column totals, subtotals and their
   cells are extra GROUPING SETS, every one also grouped by the currency partition, so each figure (distinct counts and
   averages included) is the reader's own for its set and partitions never merge (amendments 4, 5). The "records
   without" count is carried at every level.
4. The 500 ceiling counts grid rows, never cells (ADR-0089 R6, amendment 6). Months without the range, more than 24
   months or more than 24 live options say "narrow" before any row is read; LIMIT is sized to rows x columns x
   partitions plus the levels above, and a result over it says "narrow", never a partial.
5. One finish (`finishPivot`) zero-fills and orders the levels for the provider and the reference (`evaluatePivotFacts`):
   rows fill only when every row dimension is finite (R8); columns fill for every grid row; absent/Restricted last.
6. Page (`declared-report.ts`, `report-pivot-page.ts`): cut by grid row, never mid-row; `groups` are the grid rows,
   each carrying its own row total (a pre-v4 renderer still shows rows with totals); the page carries the subtotals of
   its first groups, column totals and grand totals per currency; the result digest covers the whole grid.
7. CSV: Group, Row total, Subtotal, Column total and Total rows. Floors: the compiler raises the surface floor to the
   pivot rung for a v4 report; admission refuses a release that understates or falsely claims it.
8. Customize: a Columns select (finite fields only) and a Subtotals checkbox; revision `report-revision/v4`; the
   approval sentence names the axis and subtotals. The report page renders the grid with subtotal rows and totals.
9. I0: a report run reads only inside the request's READ ONLY snapshot; the pivot provider test runs inside one.

## What RB-3a must re-check when it rebases (it lands first; RB-1 then merges main)

- `semantic-query-gateway.ts` `#authorizeReport`: both v3-only checks read `linkGroupsBody(body)` (v3 or v4,
  `report-pivot.ts`); `otherPaths` adds `reportColumnAxes(body)`, so an axis reached through a link keeps that link
  required (never Restricted). Carry both into `authorizeReportBody`; extend its v4 control with the axis-via-link case.
- `module-runtime-interpreter.ts` company-master link predicate uses `linkGroupsBody`. The axis field is in
  `body.operands`, so `reportColumnPermission` covers it; RB-3a's derived field bindings must keep it.

## Decisions

- No `chart`/`xlsx` output kind or `shape` key here: each lands with its writer (RB-2, RB-4, RB-5). Month columns
  require the date range on the same field (at run, missing or over 24 months → "narrow"). v4 totals sort by partition.

## Controls (`test/evidence/RB-1.expected-red.json`; `check-expected-red.sh --run`: 6/6 red, restored)

- `rb1-row-total-own-grouping-set` → claim 3/6: runtime adds a row's cells → unit page test (distinct 2, not 1).
- `rb1-subtotal-currency-partition` → claim 3: subtotals grouped without the partition → provider pivot test.
- `rb1-ceiling-counts-grid-rows` → claim 4: ceiling counts cells → a pivot exactly at the ceiling refused.
- `rb1-pivot-company-scope` → company predicate dropped (bound `$n` kept referenced) → South's rows in North's cells.
- `rb1-v4-reader-floor` → claim 7: v4 floor set to the link-group rung → `report-admission` floor assertion.
- `rb1-i0-read-only-snapshot` → claim 9 (I0): snapshot opened READ WRITE → `read-snapshot` (writes fail; read_only on).
## Gates

Local: typecheck, eslint (changed files), `prettier --check .`, `test:unit` (see the next commit's line), PostgreSQL
via the sandbox recipe: `report-pivot-provider` (new, postgres-3, 1 s), `report-v2-provider`, `report-admission`,
`read-snapshot`, `link-grouped-views`. Compile of the fixture release with a v4 report: 2.01 s (1.95 s without) vs the
90 s limit. Performance budgets and the shard budget unchanged (reachability green). No full CI (rides a train).

## Test it yourself (under ten minutes)

`corepack pnpm dev`, sign in as manager, **Customize**:
1. Add record type **Job** (Customer: text; Status: choice Open, Done, Cancelled; Region: text). Add jobs: Ada (Open,
   Done) and Bo (Open, Open) in East, Cy (Cancelled) in West. **Reports → Add report** on Jobs: Group 1 Region, Group
   2 Customer, Columns **Status**, tick **Subtotals**, Count → Draft, approve, activate (the approval text names both).
2. Open the report: rows East·Ada (1, 1, 0, total 2), East·Bo (2, 0, 0, total 2), an "East subtotal" row (3, 1, 0, 4),
   West·Cy (0, 0, 1, 1) and its subtotal; the "All groups" row reads 3, 1, 1, total 5. Export CSV: "Row total",
   "Subtotal" and "Column total" rows carry the same figures.
3. Edit it: the Columns list offers only Status (fixed sets); no text field can be chosen.

## Filed

- v2 provider totals arrive in SQL order (no partition sort; the reference sorts); its tests pass today.
```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"RB-1","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"2e6215636dc35e1b38e2886a677812bca7e04841","changedPaths":["apps/web/src/component-registry.ts","apps/web/src/customize-report.ts","apps/web/src/customize-screen.ts","apps/web/src/report-pivot-view.ts","package.json","packages/canonical-model/src/declared-report-v2.ts","packages/canonical-model/src/grouped-aggregate-v2.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/report-pivot-choices.ts","packages/canonical-model/src/report-pivot.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/projections.ts","packages/customization/src/render.ts","packages/customization/src/report-revision.ts","packages/postgres-provider/src/grouped-report-v2.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/release-repository.ts","packages/runtime/src/declared-report.ts","packages/runtime/src/report-pivot-page.ts","packages/runtime/src/semantic-query-gateway.ts","test/architecture/repository-hygiene.test.ts","test/evidence/RB-1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/report-admission.test.ts","test/postgres/report-pivot-provider.test.ts","test/unit/report-pivot.test.ts"],"symbols":[{"path":"packages/canonical-model/src/report-pivot.ts","name":"REPORT_PIVOT_SURFACE_READER"},{"path":"packages/canonical-model/src/report-pivot.ts","name":"linkGroupsBody"},{"path":"packages/canonical-model/src/report-pivot.ts","name":"reportPivotOf"},{"path":"packages/canonical-model/src/report-pivot.ts","name":"rangeMonths"},{"path":"packages/canonical-model/src/report-pivot.ts","name":"pivotLevels"},{"path":"packages/canonical-model/src/report-pivot.ts","name":"finishPivot"},{"path":"packages/canonical-model/src/report-pivot.ts","name":"pivotGridRows"},{"path":"packages/canonical-model/src/report-pivot.ts","name":"evaluatePivotFacts"},{"path":"packages/canonical-model/src/report-pivot.ts","name":"reportColumnAxes"},{"path":"packages/canonical-model/src/report-pivot-choices.ts","name":"pivotChoicesProblem"},{"path":"packages/canonical-model/src/schemas.ts","name":"ReportBodyV4Schema"},{"path":"packages/canonical-model/src/grouped-aggregate-v2.ts","name":"accumulateReportFacts"},{"path":"packages/runtime/src/report-pivot-page.ts","name":"pivotLayout"},{"path":"packages/runtime/src/report-pivot-page.ts","name":"pivotPageSlice"},{"path":"packages/runtime/src/declared-report.ts","name":"displayColumnKey"},{"path":"apps/web/src/report-pivot-view.ts","name":"renderPivotTable"},{"path":"apps/web/src/customize-report.ts","name":"columnChoices"}]}
```
