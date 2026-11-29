# LEDGER-REPORTS-1 · S1 · Read the posted books

An accountant opens a trial balance on the company record and drills into the dated journal lines behind an account. Each currency ties independently.
X36, Critical for money and company isolation. Branch `packet/LEDGER-REPORTS-1-s1`. The original implementation is `a53f1f220`. The S1 fix-round executable tip is `e1d705369`, including the CI-generated schema at `8bb6abcd1`. Original evidence follows. [Files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307022559) · [Controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307026492) · [Snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46306726308).

**Rule 17.** A released record query can offer a bounded table over another authorized source, with civil-date, unit and owner filters and a signed continuation. Fabrication job accounts, rental and repair accounts, and distributor accounts use the same read unchanged. S1 specializes the accounting arithmetic and keeps currency partitions separate.

**Evidence**

CI tier: pending full

- The [first snapshot](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46304190581) failed at migration loading. Migration 0087 now uses the accepted SQL block layout.
- The [initial files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46304695514) and [second snapshot](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46305016492) failed on a missing runtime dependency. The canonical-model package now owns the response schema.
- At `8affff22d`, [files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46305713810) found the company page timing out after the gateway returned the correct balance. [Controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46305717875) were cancelled after two jobs reproduced this failure on restoration. [CI-9 snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46305721621) passed.
- At `982f35200`, [files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46306633134) passed the HTTP journey, both Semantic Queries, source-grant disclosure, both architecture files and both unit files. All seven [controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46306636572) passed.
- At `a53f1f220`, all five [files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307022559) passed, including the shared read-snapshot regressions. [CI-9 snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46306726308) passed. All seven [controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46307026492) reproduced their declared failures and passed after restoration.
- Both schema files were regenerated on CI. The migration snapshot changed. The fresh-tenant storage snapshot matched byte for byte. Local TypeScript, ESLint, Prettier, the touched unit tests and build-mode language coverage passed.
- The record checker found no S1 claim issue. Its build-mode report flags the pre-existing `LINE-ROWS-1` record at `5cfefe6` for a missing packet trailer.

**Design read applied**

- 6. The calendar owner resolves the company version at the start of the civil day, with tenant fallback. Its fiscal month determines YTD and prior earnings.
- 7. One read-only repeatable-read transaction holds the journal, related lock and source reads. The journal SQL itself uses one statement snapshot. The sealed ordering key includes the company entry counter, calendar, chart, scope, coverage, policy and release. A live grant and fence check precedes disclosure.
- 8. S1 reads all posted accounts by ID and class. The direction-based control-total reconciliation using `control_subledger_id` belongs to S4.
- 10. S1 extends main `f980c37c2` plus the reviewed note `88093fc0e`. It consumes the existing journal and includes no P-stack writer changes.
- 11. The SQL checks the company grant and active master, and protects source identifiers behind their own released read. A missing or foreign scope gives the same unavailable result.
- Posting coverage is unavailable. “Posted through” is deferred to S2. Books start, accounting close and inventory close have separate labels.
- Migration 0087 and query reader 10 both follow merged main `52cef7342` (merge `eb3299838`). Before the first tenant, exercise the preceding reader against this specimen and both report queries (rule 21c).

**S1 fix round**

- Finding 1 → `4c91d4063`. Ordinary income and expense openings start in the fiscal year of the From date. For EUR revenue on October 15 with an April fiscal year, opening is 0.00, period credits 5.00 and closing −5.00. `report-gl-fiscal-opening` removes that floor and must fail on this row.
- Finding 2 → `4c91d4063`. Fiscal detail includes only flow accounts, in both the totals and the journal lines.
- Finding 3 → `4c91d4063`. The column reads “Running balance (entry order)”.
- Finding 4 → `4c91d4063`. The related boundary uses its declared Record and field labels. The coverage note reads “Posting coverage unavailable”.
- Note 5 → S2, recorded in `c20b08228`. When adding “Posted through”, use the instant of the page’s held snapshot for “Read”. The S1 statement timestamp can be later than that snapshot.
- Note 6 → `eb3299838`. Main ends at 0086. Both renumber checks passed. Only the release hash changed in the regenerated SECTION-BLOCKS goldens.
- [Initial CI-9](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46310576098) refused the SQL block layout. `7de342c6e` corrected it. [Ledger files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46311950709) and [CI-9](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46311902959) passed. `8bb6abcd1` records the changed migration snapshot. The fresh-tenant snapshot matched.
- `370aa2a11` carries the published CONTROL-ROT-2 gate and its seven target corrections because merged main predates them. The [files run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46320409094) then identified three tax controls still pointing at 0072. `9e564acfc` takes their reviewed 0085 targets and the suite registration from `1976fbe92`. The gate passed on 335 classified targets and 15 named exceptions. The [suite check](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46320648921) found two S1 unit inventory omissions, corrected by `78b7a9e79` and `e1d705369`.

**Silent-harm controls**

The queries admit up to 10,000 candidate facts and joins, 500 groups, 50 displayed lines per page, 2 MiB, 2 seconds per statement and a 5-second request budget. An over-budget inquiry asks for a narrower filter.

Alongside the fiscal-opening control, `report-company-grant` removes the journal grant, `report-company-facts` mixes companies sharing account IDs, `report-civil-end` includes the next day, `report-side` swaps account debit and credit, `report-fiscal` forces January, `report-one-snapshot` admits the next statement snapshot and `report-withheld` replaces missing amounts with zero.

**Test it yourself**

1. Open a company with books started and a chart. Post a manual CAD journal dated October 15, debiting Cash 105.00 and crediting Revenue 105.00. Post another 7.00 on October 16. Use a year in the open period.
2. On that company’s record, open **Trial balance**, enter October 15 and run it. In a fresh book Cash has a 105.00 debit, Revenue has a 105.00 credit, and the CAD footer shows 105.00 / 105.00, difference 0.00, Balanced.
3. Open the Cash account name. The GL shows the 105.00 debit with its entry and line number. Change the dates to October 16 only. The Cash opening is 105.00, period debit 7.00, and closing balance 112.00.
4. A separate USD 9.00 debit and credit on October 15 produces its own 9.00 / 9.00 footer.

**Known bug classes — checklist: pass**

1. Company scope and source grants are checked on every page, with matching foreign and unknown responses.
2. The released read-model binding enables the feature. The registry supplies the query reader floor.
3. Accounting facts use stored civil days. A related saved date-time contributes its instant.
4. A missing required monetary operand withholds the table and its totals. An authorized open lock is distinct from an unreadable lock.
5. Migration 0087 adds SQL objects. Every existing expected-red target retains its definition.
6. Both new entry points read the journal. The posting kernel continues to own every write.
7. Existing refusal messages and order are unchanged. The grep for `query-budget-exceeded|Report deadline exceeded` under `test/` and `apps/web/test/` found no consumers.
8. Each mutation retains all bound SQL parameters.

```record-claim
{
  "schemaVersion":"northstar.record-claim/v1","packet":"LEDGER-REPORTS-1","base":"52cef7342d9c5ef1c5c6fbcc7ae8550939d7d6b4","head":"e1d7053692ade79cb4c9b8e4042ffcf787c3ce1b",
  "changedPaths":[
    "apps/web/release/app.authored.json","apps/web/release/app.compiled.json","apps/web/release/current-policy-bindings.json","apps/web/src/component-registry.ts",
    "apps/web/src/record-inquiries.ts","apps/web/src/surface-runtime.ts","db/migrations/0087_ledger_report_reads.sql","db/schema.snapshot.json",
    "package.json","packages/canonical-model/src/ledger-report.ts","packages/canonical-model/src/read-model-dependencies.ts","packages/canonical-model/src/reader-rungs.ts",
    "packages/compiler/src/compiler.ts","packages/domain/src/app/builder.ts","packages/domain/src/bookkeeping/reports.ts","packages/postgres-provider/src/capability-operation-executor-factory.ts",
    "packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/ledger-report-read-model.ts","packages/postgres-provider/src/release-repository.ts","packages/postgres-provider/src/request-context.ts",
    "packages/postgres-provider/src/request-runtime-view-service.ts","packages/postgres-provider/src/serving-gateways.ts","packages/runtime/src/declared-report.ts","packages/runtime/src/record-inquiry.ts",
    "test/architecture/engines.manifest.json","test/architecture/expected-red-live-target.test.ts","test/architecture/ledger-journal-core.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/LEDGER-REPORTS-1-s1.expected-red.json","test/postgres/ledger-report-reads.test.ts",
    "test/evidence/TAX-EVIDENCE-1-s1.expected-red.json","test/evidence/WORKFLOW-1.expected-red.json","test/evidence/WORKFLOW-3-s1.expected-red.json","test/evidence/pur-2b.expected-red.json","test/fixtures/section-blocks-s1/golden-renders.json","test/helpers/reachability-producers.ts","test/unit/ledger-report.test.ts"
  ],
  "symbols":[{"path":"packages/postgres-provider/src/ledger-report-read-model.ts","name":"reportReadRegistration"},{"path":"apps/web/src/record-inquiries.ts","name":"recordInquirySection"}]
}
```
