# LEDGER-REPORTS-1 · S1 · Read the posted books

An accountant opens a trial balance on the company record and drills into the dated journal lines behind an account. Each currency ties independently.
X36, Critical for money and company isolation. Branch `packet/LEDGER-REPORTS-1-s1`. The original implementation is `a53f1f220`. The first fix-round executable tip was `e1d705369`, including the CI-generated schema at `8bb6abcd1`. Original evidence follows. [Files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307022559) · [Controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307026492) · [Snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46306726308).

**Rule 17.** A released record query can offer a bounded table over another authorized source, with civil-date, unit and owner filters and a signed continuation. Fabrication job accounts, rental and repair accounts, and distributor accounts use the same read unchanged. S1 specializes the accounting arithmetic and keeps currency partitions separate.

**Evidence**

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46553011139
PR: #178 https://github.com/rainerp-com/2rain-greenfield/pull/178
Combined from #168. Ledger report reads use migration 0106 and inquiry query reader 14.
- Initial migration layout, package ownership and page-deadline corrections culminated in [green S1 files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307022559), [seven controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307026492) and [CI-9](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46306726308) at `a53f1f220`.
- [The full run on 81f17b598](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46323246239) failed. Round 2 addresses its packet failures.

**Design read applied**

- 6. The calendar owner resolves the company version at the start of the civil day, with tenant fallback. Its fiscal month determines YTD and prior earnings.
- 7. One read-only repeatable-read transaction holds the journal, related lock and source reads. The journal SQL itself uses one statement snapshot. The sealed ordering key includes the company entry counter, calendar, chart, scope, coverage, policy and release. A live grant and fence check precedes disclosure.
- 8. S1 reads all posted accounts by ID and class. The direction-based control-total reconciliation using `control_subledger_id` belongs to S4.
- 10. S1 extends main `f980c37c2` plus the reviewed note `88093fc0e`. It consumes the existing journal and includes no P-stack writer changes.
- 11. The SQL checks the company grant and active master, and protects source identifiers behind their own released read. A missing or foreign scope gives the same unavailable result.
- Posting coverage is unavailable. “Posted through” is deferred to S2. Books start, accounting close and inventory close have separate labels.
- The queue candidate merges main `0908f9908` and uses migration 0092 and query reader 13. Both [CI-9 snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46400889518) matched the committed files. Before the first tenant, exercise the preceding reader against this specimen and both report queries (rule 21c).

**S1 fix round**

- Finding 1 → `4c91d4063`. Ordinary income and expense openings start in the fiscal year of the From date. For EUR revenue on October 15 with an April fiscal year, opening is 0.00, period credits 5.00 and closing −5.00. `report-gl-fiscal-opening` removes that floor and must fail on this row.
- Finding 2 → `4c91d4063`. Fiscal detail includes only flow accounts, in both the totals and the journal lines.
- Finding 3 → `4c91d4063`. The column reads “Running balance (entry order)”.
- Finding 4 → `4c91d4063`. The related boundary uses its declared Record and field labels. The coverage note reads “Posting coverage unavailable”.
- Note 5 → S2, recorded in `c20b08228`. When adding “Posted through”, use the instant of the page’s held snapshot for “Read”. The S1 statement timestamp can be later than that snapshot.
- Note 6 → `eb3299838`. Main ends at 0086. Both renumber checks passed. Only the release hash changed in the regenerated SECTION-BLOCKS goldens.
- [Initial CI-9](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46310576098) refused the SQL block layout. `7de342c6e` corrected it. [Ledger files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46311950709) and [CI-9](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46311902959) passed. `8bb6abcd1` records the changed migration snapshot. The fresh-tenant snapshot matched.
- `370aa2a11` carries the published CONTROL-ROT-2 gate and its seven target corrections because merged main predates them. The [files run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46320409094) then identified three tax controls still pointing at 0072. `9e564acfc` takes their reviewed 0085 targets and the suite registration from `1976fbe92`. The gate passed on 335 classified targets and 15 named exceptions. The [suite check](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46320648921) found two S1 unit inventory omissions, corrected by `78b7a9e79` and `e1d705369`.

**S1 fix round 2**

- `d744ad9cf` resolves the GL opening on From and the trial balance on As of. With April changing to October and a March EUR 30.00 credit, May 1 opens at the April 30 trial balance of 0.00. `report-gl-opening-calendar` substitutes the Through calendar.
- `d744ad9cf` clips the first fiscal year to January 1, AD 1. The released prior-earnings drill opens its actual parameters and shows the March revenue credit. The report fixture also accepts both tested company IDs.
- `c9ea7dc8a` gives Books its report permission and capability and removes dependent queries from the pre-Books specimen. Booking and calendar, address, inspection, formula, Board, literal validation and calculated display keep their archived readers and exact floors. The navigation and ABI fixtures can again remove Inventory with its dependants.
- `c9ea7dc8a` moves inquiry markup into the closed registry, validates the optional drill without a transform, and budgets 50 s on shard 38 (47.8 s observed). It also fixes the SQL layout refused by [the first CI-9 run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46339449268).
- `9f5bc33d9` merges main `69247dba2`. Both renumber checks retain migration 0087 and query rung 10. The SECTION-BLOCKS generator resolved the golden conflict.
- `167dab664` records the migration snapshot from [CI-9](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46339733548). The fresh-tenant snapshot matched. The [merged-tip files run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46339970924) passed the ledger and renderer tests and identified the new classified control. Its pin moves from 335 to 336 in this commit.
- Migration 0087 creates functions and indexes. The tenant-count mismatch is an expected negative control. Main also reports the pre-existing LINE-ROWS-1 trailer diagnostic. [Main architecture log](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46325852440/job/141544457743).
- The three unit fixtures behind the [full-run failure](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46341561661) omit Books and its dependent declarations so each test still proves its own exact reader floor. The fiscal assertion checks the fixed October 15, 2026 As-of date and its October 1 fiscal start.
- Queue CI isolated Books from the filtered-aggregate and archived link-grouping reader fixtures so each still proves its own floor. [Focused CI](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46406331813).

**Silent-harm controls**

The queries admit up to 10,000 candidate facts and joins, 500 groups, 50 displayed lines per page, 2 MiB, 2 seconds per statement and a 5-second request budget. An over-budget inquiry asks for a narrower filter.

Alongside the fiscal-opening control, `report-company-grant` removes the journal grant, `report-company-facts` mixes companies sharing account IDs, `report-civil-end` includes the next day, `report-side` swaps account debit and credit, `report-fiscal` forces January, `report-one-snapshot` admits the next statement snapshot and `report-withheld` replaces missing amounts with zero.

**Test it yourself**

1. Open a company with books started and a chart. Post a manual CAD journal dated October 15, debiting Cash 105.00 and crediting Revenue 105.00. Post another 7.00 on October 16. Use a year in the open period.
2. On that company’s record, open **Trial balance**, enter October 15 and run it. In a fresh book Cash has a 105.00 debit, Revenue has a 105.00 credit, and the CAD footer shows 105.00 / 105.00, difference 0.00, Balanced.
3. Open the Cash account name. The GL shows the 105.00 debit with its entry and line number. Change the dates to October 16 only. The Cash opening is 105.00, period debit 7.00, and closing balance 112.00.
4. A separate USD 9.00 debit and credit on October 15 produces its own 9.00 / 9.00 footer.
5. In a book with an April fiscal start changing to October on October 1, post a March EUR 30.00 revenue credit. Run the October 15 EUR trial balance and open **Prior years’ earnings** to see the March line. Open ordinary revenue detail for May 1–October 15. Its opening is 0.00.

**Additional guarantees**

Company and source grants are checked per page. A missing monetary operand withholds the table and totals. Facts use stored civil days and related dates retain their instant. The posting kernel owns all writes. Mutations retain their SQL parameters.

```record-claim
{
  "schemaVersion":"northstar.record-claim/v1","packet":"LEDGER-REPORTS-1","base":"0908f99088a13ce11f72538c826d531e4b622cb5","head":"9dbf14e9ac4cbce55c62a9d9c0516084d3d30a3e",
  "changedPaths":[
    "apps/web/release/app.authored.json","apps/web/release/app.compiled.json","apps/web/release/current-policy-bindings.json","apps/web/src/component-registry.ts","apps/web/src/record-inquiries.ts","apps/web/src/surface-runtime.ts","db/migrations/0092_ledger_report_reads.sql",
    "db/schema.snapshot.json","package.json","packages/canonical-model/src/ledger-report.ts","packages/canonical-model/src/read-model-dependencies.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/compiler.ts","packages/domain/src/app/builder.ts",
    "packages/domain/src/bookkeeping/definition.ts","packages/domain/src/bookkeeping/reports.ts","packages/postgres-provider/src/capability-operation-executor-factory.ts","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/ledger-report-read-model.ts","packages/postgres-provider/src/release-repository.ts","packages/postgres-provider/src/request-context.ts",
    "packages/postgres-provider/src/request-runtime-view-service.ts","packages/postgres-provider/src/serving-gateways.ts","packages/runtime/src/declared-report.ts","packages/runtime/src/record-inquiry.ts","test/architecture/engines.manifest.json","test/architecture/expected-red-live-target.test.ts","test/architecture/ledger-journal-core.test.ts",
    "test/architecture/repository-hygiene.test.ts","test/evidence/LEDGER-REPORTS-1-s1.expected-red.json","test/fixtures/section-blocks-s1/golden-renders.json","test/helpers/application-before-stock-count-workflow.ts","test/helpers/filtered-aggregates-fixture.ts","test/helpers/line-totals-fixture.ts","test/helpers/reachability-producers.ts",
    "test/postgres/ledger-report-reads.test.ts","test/postgres/link-grouped-views.test.ts","test/unit/calculated-display.test.ts","test/unit/derived-chains.test.ts","test/unit/filtered-aggregates.test.ts","test/unit/ledger-report.test.ts","test/unit/line-totals.test.ts"
  ],
  "symbols":[{"path":"packages/postgres-provider/src/ledger-report-read-model.ts","name":"reportReadRegistration"},{"path":"apps/web/src/record-inquiries.ts","name":"recordInquirySection"}]
}
```
