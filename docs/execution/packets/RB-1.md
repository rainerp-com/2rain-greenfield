# RB-1 — a report lays one fixed field out as columns, with row, column and first-group totals, exact per currency

Status: AMENDED (fix round done; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48889496391
Design `docs/design-notes/REPORT-BUILDER.md` on `origin/packet/REPORT-BUILDER-DESIGN` (`d27c1534`) §2.1 and its read
(amendments 4, 5, 6, 20, 22; ruling: 500 counts grid rows, over it "narrow"). Base `origin/packet/TRAIN-3` `5ea65f0f`. No
migration, no Critical path. Reader rung `REPORT_PIVOT_SURFACE_READER` = 107 (provisional, renumbered at merge). Stops:
none. Nothing posts (I0). Fix round: `docs/execution/reviews/RB-1-review.md` findings 1-7, all fixed.
**Train-drop fix (TRAIN-5 round 1):** `origin/main` merged; `renderPivotTable` moved verbatim into `component-registry.ts`, its only
caller (no SURF001_RUNTIME_BYPASS); `decisions/RB-1.json` reviews the 8 new `report.body.columns*`/`subtotals*` kinds (unobserved).

## Claims

1. Body `grouped-report/v4` (`schemas.ts`): optional `columns` (a choice or yes/no field, age bands, or calendar months
   of the report's date range) and `subtotals: 'firstDimension'`. Without them choices resolve to v1/v2/v3 (C6 bytes).
2. Refused in words while authoring (`report-pivot-choices.ts`): a non-finite axis, a choice over 24 options, months
   without that field's range, an axis that is a row's field, over four group keys, subtotals under two rows.
3. Provider (`grouped-report-v2.ts`): the axis is one more group key; row totals, column totals, subtotals and their
   cells are extra GROUPING SETS, each also grouped by the currency partition (amendments 4, 5).
4. The 500 ceiling counts grid rows, never cells (amendment 6). Months without the range, over 24 months or over 24
   live options say "narrow" before the candidate probe (tested: no statement reads the table); LIMIT is sized to
   rows x columns x partitions plus the levels above, and a result over it says "narrow", never a partial.
5. One finish (`finishPivot`) for provider and reference: rows fill when every row dimension is finite; every observed
   grid row is column-filled (a blank choice row renders, tested); columns in declared order, then extras,
   Restricted, absence (tested with Open, Done, Cancelled). Rows keep v2's order.
6. Page: cut by grid row; `groups` are grid rows carrying their row totals; subtotals, column and grand totals per
   currency; the digest covers the whole grid.
7. CSV: Group, Row total, Subtotal, Column total and Total rows. Floors: a v4 report raises the surface floor to the
   pivot rung; admission refuses a release that understates it or claims it without a v4 report (both tested).
8. Customize: Columns (finite fields only), Subtotals; revision `report-revision/v4`; approval text names both.
9. I0: `executeGrouped` refuses a snapshot whose `transaction_read_only` is not on; a staff snapshot is sealed.
10. v4 link groups (`link-grouped-views`): a hidden truck is Restricted; an axis through the truck link keeps it
    required (unavailable when hidden); a company-master link group never resolves another company's row.

## Decisions

- No `chart`/`xlsx` kind or `shape` key (RB-2, RB-4, RB-5). Month columns need the range on the same field.
- `link-grouped-views` uses a fixture variant that declares a List on Companies (test only): the shipped app offers no
  company-master link to reports, so line 900 is otherwise unreachable. It runs the Map page and browser check first.
- RB-3a, rebasing: carry `linkGroupsBody` and `reportColumnAxes` into `authorizeReportBody`; controls below cover both.

## Controls (`test/evidence/RB-1.expected-red.json`; `expected-red.mjs run`: 10/10 red, restored)

- `rb1-row-total-own-grouping-set` → claim 3/6: runtime adds a row's cells → unit page test.
- `rb1-subtotal-currency-partition` → claim 3: subtotals without the partition → provider pivot test.
- `rb1-ceiling-counts-grid-rows` → claim 4: ceiling counts cells → a pivot exactly at the ceiling refused.
- `rb1-pivot-company-scope` → company predicate dropped (bound `$n` kept referenced) → South's rows in North's cells.
- `rb1-v4-reader-floor` / `rb1-v4-reader-floor-overstated` → claim 7, both directions → `report-admission`.
- `rb1-v4-company-master-link` → claim 10: interpreter predicate v3-only → other company's master row reaches a group.
- `rb1-v4-axis-keeps-link-required` → claim 10: gateway drops `reportColumnAxes` → an axis via a hidden link served.
- `rb1-i0-report-read-only` → claim 9: request snapshot opened READ WRITE → a composed report run is refused.
- `rb1-i0-staff-snapshot-sealed` → claim 9: staff `SET TRANSACTION READ ONLY` removed → `staff-signin` reds.

## Gates

Train-drop fix: typecheck, eslint, prettier, `regen-shared`, preflight coverage green; `test:unit` 1551/1551; seam+grammar 36/36;
PostgreSQL report-pivot-provider 1/1, report-v2-provider 1/1, report-admission 1/1, staff-signin 10/10, link-grouped-views 2/2.
Local at `234f75b1`: typecheck, `eslint .`, `prettier --check .`, `test:unit` 1551/1551 (pivot unit 9/9),
`regen-shared` nothing to regenerate; PostgreSQL via the sandbox recipe: `report-pivot-provider` 1/1,
`report-v2-provider` 1/1, `report-admission` 1/1, `read-snapshot` 3/3, `staff-signin` 10/10, `link-grouped-views` 2/2
(153 s, estimate 175 s unchanged). rental-customize-discovery 52/52 under the unchanged 90 s limit. No full CI.

## Test it yourself (under ten minutes)

`corepack pnpm dev`, sign in as manager, **Customize**:
1. Add record type **Job** (Customer: text; Status: choice Open, Done, Cancelled; Region: text; Paid: yes/no). Jobs:
   Ada (Open, Done) and Bo (Open, Open) in East, Cy (Cancelled) and Di (no status, paid) in West. **Reports → Add report** on
   Jobs: Group 1 Region, Group 2 Customer, Columns **Status**, **Subtotals**, Count → Draft, approve, activate.
2. Open it: columns Open, Done, Cancelled, Unspecified; East·Ada (1, 1, 0, 0 = 2), East·Bo (2, 0, 0, 0 = 2), East
   subtotal (3, 1, 0, 0 = 4), West·Cy (0, 0, 1, 0), West·Di (0, 0, 0, 1). CSV carries the same rows.
3. Add a report Group 1 Status, Columns Paid: it opens, with Di as a blank Status row (Columns offer fixed sets only).

## Filed

- v2 provider totals arrive in SQL order (no partition sort; the reference sorts); its tests pass today.
- Gateway: a column decision on a tenant-wide company-list link target carries no company, so a company-scoped
  member sees it Restricted (v3 too; unreachable while Companies declares no List).
```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"RB-1","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"234f75b16a9a7435930a1bfbcac5366e036999d8","changedPaths":["apps/web/src/component-registry.ts","apps/web/src/customize-report.ts","apps/web/src/customize-screen.ts","test/fixtures/g2/language-conformance/decisions/RB-1.json","package.json","packages/canonical-model/src/declared-report-v2.ts","packages/canonical-model/src/grouped-aggregate-v2.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/report-pivot-choices.ts","packages/canonical-model/src/report-pivot.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/projections.ts","packages/customization/src/render.ts","packages/customization/src/report-revision.ts","packages/postgres-provider/src/grouped-report-v2.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/release-repository.ts","packages/runtime/src/declared-report.ts","packages/runtime/src/report-pivot-page.ts","packages/runtime/src/semantic-query-gateway.ts","test/architecture/repository-hygiene.test.ts","test/evidence/RB-1.expected-red.json","test/helpers/application-before-stock-count-workflow.ts","test/helpers/reachability-producers.ts","test/postgres/link-grouped-views.test.ts","test/postgres/report-admission.test.ts","test/postgres/report-pivot-provider.test.ts","test/postgres/staff-signin.test.ts","test/unit/report-pivot.test.ts"],"symbols":[{"path":"packages/canonical-model/src/report-pivot.ts","name":"REPORT_PIVOT_SURFACE_READER"},{"path":"packages/canonical-model/src/report-pivot.ts","name":"linkGroupsBody"},{"path":"packages/canonical-model/src/report-pivot.ts","name":"reportPivotOf"},{"path":"packages/canonical-model/src/report-pivot.ts","name":"rangeMonths"},{"path":"packages/canonical-model/src/report-pivot.ts","name":"pivotLevels"},{"path":"packages/canonical-model/src/report-pivot.ts","name":"finishPivot"},{"path":"packages/canonical-model/src/report-pivot.ts","name":"pivotGridRows"},{"path":"packages/canonical-model/src/report-pivot.ts","name":"evaluatePivotFacts"},{"path":"packages/canonical-model/src/report-pivot.ts","name":"reportColumnAxes"},{"path":"packages/canonical-model/src/report-pivot-choices.ts","name":"pivotChoicesProblem"},{"path":"packages/canonical-model/src/schemas.ts","name":"ReportBodyV4Schema"},{"path":"packages/canonical-model/src/grouped-aggregate-v2.ts","name":"accumulateReportFacts"},{"path":"packages/runtime/src/report-pivot-page.ts","name":"pivotLayout"},{"path":"packages/runtime/src/report-pivot-page.ts","name":"pivotPageSlice"},{"path":"packages/runtime/src/declared-report.ts","name":"displayColumnKey"},{"path":"apps/web/src/component-registry.ts","name":"renderPivotTable"},{"path":"apps/web/src/customize-report.ts","name":"columnChoices"}]}
```
