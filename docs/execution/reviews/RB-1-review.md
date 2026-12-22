VERDICT: FIX

Basis: everything below is by reading the extracted trees; nothing was executed (running node was not permitted in this session), so the six controls are judged by tracing which assertion each mutation fails, and the gates are unverified.

1. **`packages/canonical-model/src/report-pivot.ts:210-216` (throws at `packages/runtime/src/report-pivot-page.ts:56`) — a pivot whose row groupings are all choices crashes when any record has no value in one.**
   - **Wrong:** when every row dimension is finite, `fill` builds tuples only from the declared members and never adds observed row keys. A choice's members exclude `null` and Restricted, so that grid row is never column-filled, and `pivotLayout` throws "Incomplete report pivot". This makes claim 5 ("columns fill for every grid row") false.
   - **Example:** Group 1 = Status (choice: open, done), Columns = Paid (yes/no), facts `(open, true)` and `(null, true)`. Row totals contain `[null]`, cells contain `[null,'true']` but not `[null,'false']`, so the report page errors instead of rendering. The same happens for `subtotalCells` and for a Restricted key on a choice reached through a link.
   - **Why tests miss it:** provider and reference share `finishPivot`, and no page test has a finite row dimension with an absent key.
   - **Fix:** when `withColumn`, always union the observed row tuples into `tuples`, adding the member product only when `rowFinite`. Add a `reportPage` unit test with a choice row dimension and one fact whose choice is `null`.

2. **`packages/postgres-provider/src/module-runtime-interpreter.ts:900` and `packages/runtime/src/semantic-query-gateway.ts:747-772` — the v4 permission and company-boundary lines have no test and no control.**
   - **Wrong:** no test runs a v4 body with a link through the gateway or `executeGrouped`. The provider test has `links: []`; the admission test only compiles and stages. The record hands only the gateway control to RB-3a, and nothing covers the company-master predicate.
   - **Example:** revert line 900 to `version === 'grouped-report/v3'`. A v4 pivot grouped by a company-master link then resolves other companies' master rows, and every test the record cites stays green. Likewise, deleting `...reportColumnAxes(body)` at gateway:750 reds nothing.
   - **Fix:** add a v4 case to `test/postgres/link-grouped-views.test.ts` (hidden target is Restricted; an axis through a link keeps that link required; other company's master row is absent). Add one expected-red entry mutating line 900.

3. **`packages/postgres-provider/src/grouped-report-v2.ts:377` — claim 4's "before any row is read" is false for two of its three cases.**
   - **Wrong:** only the missing-range return (:187) precedes the probe. The over-24 check runs after the candidate probe at :204-208.
   - **Example:** month columns with range 2025-01-01 to 2027-01-02 (25 months) run the 10,001-row probe first, then return "narrow". The test comment "nothing is read" is not asserted.
   - **Fix:** move the `declaredColumns` computation and its ceiling check above the probe, or reword the claim.

4. **`packages/canonical-model/src/report-pivot.ts:182` — columns are sorted by option id, not in declared order.**
   - **Wrong:** `compareKeys` compares choice ids as strings, while the `ReportPivot.columnKeys` comment says "declared members, in order". Fixtures use open/paid/void, already alphabetical, so no test can tell.
   - **Example:** options declared `open, done, cancelled` come out as `cancelled, done, open`. If Customize mints ids from labels (I could not confirm), the record's "Test it yourself" row "East·Ada (1, 1, 0)" would read 0, 1, 1.
   - **Fix:** order declared members by their index in `declaredColumns`, then observed extras, then Restricted and absent. Use a non-alphabetical option fixture.

5. **`test/evidence/RB-1.expected-red.json:96-112` — the I0 control does not exercise a report path.**
   - **Wrong:** it mutates the non-staff `BEGIN` at `request-context.ts:719` and reds a pre-existing SPEED-1 test. A signed-in staff session takes the other branch and is sealed by `SET TRANSACTION READ ONLY` at :730-731.
   - **Example:** delete lines 730-731. A manager's report run is no longer read-only and this control stays green. The provider test opens its own READ ONLY transaction by hand, so it proves nothing about the interpreter.
   - **Fix:** point the control at an assertion made inside `executeGrouped` for a staff context (`transaction_read_only = on`), or mutate :731.

6. **`packages/postgres-provider/src/release-repository.ts:976-984` and `test/postgres/report-admission.test.ts:171-176` — half of claim 7 is untested.**
   - **Wrong:** only the understated floor (106) is tested, and it shares the code `REPORT_ANALYSIS_READER_MISMATCH` with two other checks. The "falsely claims" direction has no test, and the control mutates the compiler, not admission.
   - **Example:** change `surfaceFloor === REPORT_PIVOT_SURFACE_READER` to `false`; nothing reds.
   - **Fix:** add a release with no v4 report and floor 107 that must be refused, and assert on the message or a distinct code.

7. **`docs/execution/packets/RB-1.md:59` and `:5` — the record's unit gate and design reference do not hold up.**
   - **Wrong:** "`test:unit` (see the next commit's line)" points at nothing, since the record is the last commit, so no unit result is stated. `docs/design-notes/REPORT-BUILDER.md` is not on this branch or its base; it exists only on `origin/packet/REPORT-BUILDER-DESIGN`.
   - **Fix:** state the unit result with its count, and reference the design branch and commit.

No money-arithmetic finding: sums are `numeric(38,scale)::text` in SQL and BigInt in the reference, averages are half-even from each level's own sum and count, every grouping set includes the currency partition, and nothing in the runtime or web layer adds cells. No out-of-scope change found; leaving out chart/xlsx/shape is disclosed.

**For the owner**
- Hold the merge: a pivot grouped by a choice field (for example Status by Paid) fails to open as soon as one record has that field blank; the fix is small.
- The money figures themselves look exact and never mix currencies, but two safety checks (other companies' data, read-only runs) are not actually proven by this packet's tests.

## Orchestrator ruling (2026-12-11)
FIX: findings 1-7 adopted (1 is a crash on blank choice values; 2 is untested permission and company-boundary lines: both blocking). The fix lane runs every control and records that each reds.
