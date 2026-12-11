# REPORT-BUILDER · One report and saved-search builder for every record type, for people and for the AI

Design (cloud lane, 2026-12-11). Base `origin/packet/TRAIN-3` `c3910fd2` (migration top `0140`, reader rung top 108).
Design only: no product code, no migration written. Packet record:
[`../execution/packets/REPORT-BUILDER-DESIGN.md`](../execution/packets/REPORT-BUILDER-DESIGN.md). A design read is owed.

**Owner direction (2026-12-11, binding).** NetSuite level for small and mid businesses within about a week; building
blocks, not features; AI capability first. A person never sees data their role cannot open. Extend the existing report,
metric card, list view, filtered-aggregate and rollup blocks; replace none. No budget is raised.

**The answer in one paragraph.** ADR-0089 already gives us a bounded, authorized grouped reader over any record or line
type, with to-one links, calendar and age dimensions, exact currency-partitioned measures, keyset pages, audited CSV and
a drafter. What is missing is (1) a way for an ordinary person (or the AI acting as them) to build and keep a report
**without a Customize release**, (2) pivot, charts, detail rows and richer filters, (3) Excel, (4) report-backed cards,
and (5) schedules. The design adds **one body version** (`grouped-report/v4`) read by the **same provider reader**, and
**one storage tier**: a *saved report* is data in a platform table (like `0012_saved_master_filters`), owned by a person
or shared with a role, revalidated against the live release on every run and **always run as the viewer**. A shared or
scheduled report shares the *definition*, never a grant. Released reports (`addReportRevision`) keep their role as the
reviewed, app-wide tier that statements, cards and first-party pages bind to.

## 1. What exists today (`c3910fd2`)

| Block | What it does now | Where |
| --- | --- | --- |
| Report body v1/v2/v3 | One source (generated collection, record or line grain), ≤ 4 dimensions (direct, calendar day/week/month, age bands, link-to-record), ≤ 16 filters (`equals`, `membership`, `dateRange`), ≤ 8 measures (count, sum, min, max, average, distinctCount, distinctTargets, approved measure ref), ≤ 2 to-one hops and ≤ 4 links, outputs `table` + `csv` only | `packages/canonical-model/src/schemas.ts:2302-2532` |
| Offers | Which lists are reportable, with which fields and links; a read-model query is refused as a source | `packages/canonical-model/src/declared-report.ts:125-175`, `declared-report-v2.ts:66-150` |
| Resolve and check | Choices → body; fan-out refused; finite zero fill over 500 groups refused at authoring | `declared-report-v2.ts:228-410` (`:384-386`) |
| Reader policy | 10 000 facts, 500 groups, 50 per page, 2 MiB, 2 s statement, 5 s request deadline (ADR-0089 R3: policy, not release bytes) | `packages/runtime/src/declared-report.ts:69-76`; ADR-0089 `:43`, `:107-109` |
| Provider | Company-leading candidate range probed to cap + 1 **before** joins, grouping or distinct work; joins by scoped unique key, same company, archive excluded, each link under its own issued row policy (`FALSE` when the plan is missing); group `LIMIT groups+1+partitions` | `packages/postgres-provider/src/grouped-report-v2.ts:140-200`, `:338`; dispatch `module-runtime-interpreter.ts:866-923` |
| Index admission | A report needs the `reportAccess` index (tenant, environment, company, then date or record ID); execution never issues DDL | `packages/compiler/src/declared-reports.ts:36-54`; ADR-0089 `:45-47`, `:91-97` |
| Authorization | One function: list read, report query, every operand's `reportColumnPermission`, every link's read (a group-only link may be **Restricted** instead), approved measures, export grant; live policy epoch per page | `packages/runtime/src/semantic-query-gateway.ts:710-866` |
| Field permissions | `custom_report_field_*` bindings are derived only for fields that a **released** report uses | `packages/postgres-provider/src/serving-gateways.ts:1033-1052`, `declared-report.ts:347-356` |
| Output | Page with totals, result digest, sealed cursor; CSV neutralises formula text, records a receipt through the trust path before bytes leave | `runtime/src/declared-report.ts:110-131`, `:175-240`; `module-runtime-interpreter.ts:960-1036` |
| Reference evaluator | Pure fact evaluator the provider is compared against | `canonical-model/src/grouped-aggregate-v2.ts:302` |
| Authoring | `addReportRevision` / `addMeasureRevision` Customize members; web form; drafter kinds with guidance | `customization/src/apply/report.ts:11-57`, `report-revision.ts:45-292`, `apps/web/src/customize-report.ts:64-281`, `ai-draft-kinds.ts:77-83`, `:304-312` |
| Metric card | Today card = count or declared sum of a direct list (optionally a saved view), ≤ 8, release member | `customization/src/apply/metric-card.ts:15-81`; render `apps/web/src/surface-launcher.ts:78-136` |
| List views | Release-level saved views, ≤ 8 per list, filters only choice / status / "mine" | `customization/src/apply/list-view.ts:236-345`, `:281`; `docs/design-notes/LIST-FILTERS.md` §2 |
| Per-person saved filters | `platform.saved_master_filters`: owner principal, query ID, canonical criteria ≤ 4000 B, pinned authored release + hash, `active`/`revoked`, no delete, RLS | `db/migrations/0012_saved_master_filters.sql`; `postgres-provider/src/saved-filter-executor.ts` |
| Search | One stored `nsm_search_key` per record type, segmented by field; measured filter, no index | `docs/design-notes/LIST-SEARCH.md` §3.2-3.3 |
| Totals on a record | G13/ROLLUPS on-read totals over records linking here (`where`, `window`, nested one level), **get only, never a list** | `docs/design-notes/ROLLUPS.md` §2; `module-runtime-interpreter.ts:11853-11928` |
| Zip writer | Deterministic stored ZIP; entry names refuse `/` | `postgres-provider/src/stored-zip.ts:13-14` |
| Scheduling | `resolveScheduleInstant` (field-relative); scheduler off unless `NORTH_STAR_WORKFLOW_SCHEDULER=on`; calendar recurrence is AI-EMPLOYEE S3b (not on main) | `canonical-model/src/workflow-schedule.ts:244`; `postgres-provider/src/workflow-worker.ts:172-176`; AI-EMPLOYEE §4 |
| Delivery | Personal inbox (staff discussions) exists; **no email transport** (CONNECT-1/COMMS-1 owed) | `db/migrations/0066_personal_inbox.sql`, `runtime/src/discussion-inbox.ts:3`; `X38-STATEMENTS.md:51-52` |
| Assistant | `erp_query` cannot read a report (gap G-REPORT) | `docs/execution/audits/AI-COVERAGE.md:229-232`, `:590` |

## 2. The blocks, extended (rule 17)

(a) **One general form:** a bounded, authorized fact set at one grain, reached through declared to-one links, filtered,
grouped on rows and at most one finite column axis, measured exactly per currency, presented as table, pivot, chart,
rows, card, CSV or XLSX — defined either in a release or as saved data, and always run as the viewer.
(b) **Used unchanged by:** a rental desk ("units out by branch × month"), a fabricator ("material cost by project ×
phase state", re-rooted from the ROLLUPS total), a distributor ("open AR by customer × age band", the REPORTS-1 aging).
(c) **Narrower on purpose:** one grain, to-one paths only (≤ 2 hops), one column axis over a finite set, one working
company per run (ADR-0089 N1), as-of = the captured business date (R6), no multi-source union (R6 slice 3, later), no
cross-request cache (N3), no model-composed SQL or undeclared join (plan §9.2.5).

### 2.1 Body `grouped-report/v4` (released and saved alike)

Optional keys only; a v1-v3 body resolves to its own bytes and floor (as slice 2 did for v1).

| Key | Shape | Bound (compile-time grammar) |
| --- | --- | --- |
| `columns` | one dimension laid out as columns: choice, lifecycle state, boolean, age band, or calendar month **only with a required date range ≤ 24 months** | 1 axis; ≤ 24 columns; counts toward the 4 group keys |
| `subtotals` | `'firstDimension'` — recomputed in the runtime from the complete bounded result (sums exact; averages from sum and count, R8) | — |
| `shape` | `'grouped'` (default) or `'rows'`: detail rows, the **saved search** | rows: ≤ 24 columns of source or via-fields, keyset sort on ≤ 3 sortable columns + record ID |
| filters | adds `range` (number, money, date; inclusive from, exclusive until), `present` / `absent`, `contains` (over the record type's `nsm_search_key` segments of readable fields, LIST-SEARCH §3.3), `relativeDate` presets (today, this/last week, month, quarter, year, last N days ≤ 400) resolved against the captured business date | still ≤ 16 filters |
| outputs | adds `xlsx`, `chart` (`bar` / `line` / `stackedBar`; x = first dimension, series = column axis or ≤ 4 measures) | ≤ 5 outputs, table always present |

The column axis is **just one more group key** to the provider: the SQL grouping is unchanged; the runtime lays the
grouped rows out as a grid. Finite columns zero-fill (R8). Charts and pivots read the same complete bounded result as
the table, CSV and XLSX (ADR-0089 `:49`), so they always agree.

### 2.2 The saved-report tier (new storage, same reader)

- **What it is.** A row in `platform.saved_reports` holding a v2-v4 body, a name, an owner, an optional role share and
  the pinned authored release (exactly the 0012 pattern). No release, no approval, no compile: saving takes one write.
- **Run.** The runtime re-derives the viewer's offers from the **serving** release, re-resolves the stored choices to a
  body and compares it to the stored body digest. Any difference (a field retired, a link removed, a list's read grant
  or scope changed) → **"This report needs updating"** with an Edit link; never a silently dropped column (rule 10).
- **Index.** A saved report on a source without a ready `reportAccess` index is refused with "Reports aren't switched on
  for Inspections yet. An owner can turn them on in Customize." Turning them on is the existing release path (a
  company-owned type created by Customize already carries the index declaration, ADR-0089 B2).
- **Authorization.** `#authorizeReport` is split into `authorizeReportBody(view, body, binding, company, exporting)`
  and two thin callers (released, saved). The saved caller drops only the released report's own query permission;
  every other permission is identical (list read, every operand's field permission including filter-, sort-, label-,
  bucket- and pin-only fields, every link, approved measures, export). One function, two callers: a control kills
  each divergence (§5).
- **Field permissions for any offered field.** `serving-gateways.ts:1048-1052` derives `custom_report_field_*` for every
  field of every **offered** source, not only fields a released report uses. Default grants: owner decision D3.
- **Sharing.** `share_role_id` makes the definition listable by members of that role (RLS on live memberships). Each
  member runs it as themselves. A member missing any dependency sees the generic **"Not available to you"** with no
  name of the missing field, no pinned value and no column header (ADR-0089 `:37`).
- **Pinned values.** A pinned `equals` on a link stores the target record ID. It is shown only as the label the viewer
  can read through the target's own list; unreadable → the whole report is withheld, never the ID.

### 2.3 Builder (in-app, not Customize)

Reuses the Customize report form's choice functions (`customize-report.ts:64-198`) over the **viewer's** offers.
Steps: record type → add fields from links ("Customer › Region") → filters → group rows → optional columns (pivot) →
measures → totals/subtotals → chart → save as mine / share with a role / pin to Today / schedule. Every change runs a
live preview through the saved path. **Re-rooting:** choosing a measure over records that link *to* the current type
("Customers → sum of Invoice amount") re-roots the report at the Invoice grain with Customer as a link dimension,
said in plain words ("This report counts invoices, grouped by customer"). A to-many path is never joined (fan-out).
Drill-through on any cell opens the same body in `rows` shape with the cell's keys added as filters.

### 2.4 Rollups, metric cards and list views (reuse, not replacement)

- **Rollup → report.** `rollupAsReport(total)` turns a G13/ROLLUPS total (sum over records linking here, `where`,
  `window`, one nested level) into a v4 body re-rooted at the child grain: same filter, same window, link dimension to
  the parent. The record page's total gains "Open as report". A report never evaluates an on-read total per row
  (10 000 correlated subqueries would break the 2 s statement budget); refused in words (§4).
- **Report-backed card.** `addMetricCard` gains an optional `report` binding (released report ID + measure + partition),
  per ADR-0089 `:55`; a person may also pin a saved report measure to their own Today (≤ 8 personal pins). The
  existing direct-list card is untouched.
- **List views** stay the admin tabs. A saved report in `rows` shape is the person's saved search; "Open as list"
  is offered only when every filter is one the list's own view grammar accepts.

### 2.5 Excel

XLSX from the same complete bounded result as CSV: one sheet per currency partition plus a "Report" sheet naming
company, filters, horizon, read instant and coverage. Cells are typed (number with the operand scale, currency format
per partition, ISO date); **every text cell is an inline string**, so text can never become a formula. Written by
`stored-zip.ts` with entry names widened to `[A-Za-z0-9._/-]` (no dependency, same bytes for the same inputs). The 2
MiB byte budget applies to the zip. The export grant and the receipt are unchanged; the receipt adds `format`.

### 2.6 Schedules

`platform.report_schedules`: a saved or released report, parameter preset (relative dates), recurrence (weekday set,
local time, optional month day, the company calendar's zone; shared with AI-EMPLOYEE S3b's `calendarRecurrence`, or
built here first as a pure function that S3b reuses), recipients (people or a role, ≤ 25 resolved people), format
(inline, CSV, XLSX). **Each occurrence runs once per recipient as that recipient**, under the recipient's live grants,
company and the occurrence's captured business date; a recipient missing a grant gets "This scheduled report is not
available to you" and the schedule's owner a notice. One occurrence per (schedule, due instant), claimed once.
Delivery: the personal inbox now; email to the recipient's sign-in address when the email transport lands
(CONNECT-1/COMMS-1); each issued file has its own export receipt. Runs are serialized per tenant on the worker, each
inside the ordinary 5 s deadline.

### 2.7 AI first

- **From a sentence.** A new drafter kind `draftSavedReport` gets only the **viewer's** offers (sources, fields, links,
  approved measures the viewer may read, filtered before the prompt is built) and returns typed v4 choices; the server
  resolves, runs a preview as the viewer and writes the plain-words description itself (the model's text is never the
  description). "Sales by customer by month this year as a chart" → body, preview, Save.
- **Asking.** `erp_query` reaches reports with no sixth tool: released reports by their `reportQueryId`, saved reports
  through one runtime query `northstar.runtime:query.saved_report` (argument `savedReportId`), and an **unsaved** report
  through `northstar.runtime:query.report_choices` (argument: typed choices). All three go through
  `authorizeReportBody`. Answers show basis, company, window, currencies and a link to the same view (ADR-0089 `:55`).
  Closes G-REPORT.
- **Acting.** The AI may save a personal report for the asking person without a confirm (no grant, reversible);
  sharing with a role or scheduling asks (D7). An AI employee (AI-EMPLOYEE S1) runs reports as its own principal.
- **Large analysis** stays ADR-0091's workspace (AI-EMPLOYEE §12.1); a "tell me" aggregate prefers a report.

## 3. Performance: the limits, and how a large report stays inside them

No number moves. Limits are ADR-0089 R3 reader policy: **10 000 candidate facts, 500 groups (including currency
partitions and, new, column cells), 50 groups or rows per page, 2 MiB serialized output (table, CSV, XLSX, chart
data), 2 s per statement, 5 s per request.** Grammar: 4 group keys (column axis included), 24 columns, 8 measures,
16 filters, 2 hops / 4 links, 24 detail columns, 5 outputs.

1. **Probe first.** Candidates are counted on the company-leading `reportAccess` range (tenant, environment, company,
   date) to cap + 1 before joins, grouping or distinct work (`grouped-report-v2.ts:166-178`). Over → **Narrow the
   filter**, identical whether the excess rows are readable or hidden.
2. **The date range is the lever.** The builder offers "last 12 months" as the default range on any source with a date
   field and pre-checks the probe while the person edits; an over-cap preview names the fix ("Pick a shorter period").
3. **Pivot counts cells.** Each (row keys, column key, currency) group counts toward 500, stricter than R6's row count.
4. **Rows shape** pages 50 at a time by keyset; the export is the complete result ≤ 10 000 facts and ≤ 2 MiB, else
   Narrow the filter. Contains-search is a measured filter on the stored key after the probe (LIST-SEARCH §3.7).
5. **No cache.** Every page recomputes the bounded result in a fresh snapshot and compares the digest (N3).
6. **Cards.** At most 4 report-backed cards are computed per Today request inside its one 5 s deadline; others show
   "Open" (R9). **Schedules** run serially per tenant, each in its own 5 s deadline, ≤ 25 recipients per occurrence.
7. **AI** runs count like any other request; the drafter preview is one run.
8. **Named gap, not a raise.** History beyond 10 000 facts per period (several years of lines) needs stored summary
   tables; reopen trigger: a tenant whose monthly report refuses at the cap. Not built here.

## 4. Data model and migrations

**M1 `saved_reports` (Critical: `db/migrations/**`, RLS, grants).** `platform.saved_report_heads` (tenant, environment,
saved_report_id, owner_principal_id, share_role_id null, lifecycle `active`/`revoked`, current_revision) and
`platform.saved_report_revisions` (append-only: revision, name ≤ 120, body_canonical_json ≤ 16 KiB `IS JSON OBJECT`,
body_digest, authored_release_id + content hash FK as in 0012, actor, created_at). No delete (0012's rule). Forced RLS:
select when trusted principal = owner, or `share_role_id` is in the principal's live `current_policy_memberships`;
write only as owner, and setting `share_role_id` only through a definer function that checks the share permission and
the owner's membership of that role. Personal Today pins: `platform.saved_report_pins` (owner, report ref, measure,
partition, order ≤ 8). Definer search path `pg_catalog, pg_temp`.

**M2 `report_schedules` (Critical).** `platform.report_schedules` (owner, report ref, preset, recurrence, recipients,
format, lifecycle, dependency digest as AI-EMPLOYEE §4), `platform.report_schedule_occurrences` (schedule, due instant,
unique; claimed_at; per-recipient outcome `delivered` / `withheld` / `refused` and export receipt ID).

**Rungs.** One surface reader rung for v4 released bodies (provisional `REPORT_BUILDER_READER`; renumbered at merge),
one for report-backed metric cards. Saved reports are not release bytes and need no rung; a binary meeting a stored
body version it does not know answers "This report needs updating". Pre-tenant (ADR-0066): any refused storage change
is a re-baseline.

**Refusals (plain words; all refuse before any row is read):**

| Case | Sentence |
| --- | --- |
| Source without a ready report index | "Reports aren't switched on for Inspections yet. An owner can turn them on in Customize." |
| To-many path | "A customer has many invoices. Start the report from Invoices and group by Customer." |
| On-read total as an operand | "Totals shown on the record page can't be used in a report yet. Report on the linked records instead." (offers the re-rooted body) |
| Column axis not finite, or > 24 columns | "Columns need a fixed set, such as a choice, a status or up to 24 months." |
| Month columns without a date range | "Choose a date range of up to 24 months to show months as columns." |
| Stacked bar over mixed currencies or units | "These amounts are in different currencies; showing one chart per currency." (not a refusal: separate panels) |
| Line chart on an unordered dimension | "A line chart needs dates or bands along the bottom. Use a bar chart." |
| Any missing grant for the viewer | "Not available to you." (generic, nothing named) |
| Stored body no longer resolves | "This report needs updating: a field or link it uses has changed." |
| Over any budget | "Narrow the filter." (no partial rows, totals or file) |
| Share without the share permission | "You can keep this report for yourself. Sharing with a role needs permission." |
| Schedule to an address that is not a person in the app | "Schedules go to people who sign in here." (D4) |
| Export without the export grant | "Your role can view this report but not download it." |

## 5. Invariants, and how tests prove them

**Invariants.** I1 every report run, page, drill, card, chart, export, schedule delivery and AI read is authorized as
the viewer through `authorizeReportBody`, live, per request. I2 a missing dependency withholds the whole report (or
yields a **Restricted** group for a group-only link), never a partial or an ID. I3 row policy, company scope and
archive apply to the grain and to every link inside the provider before grouping. I4 table, pivot, chart, CSV, XLSX,
card and AI answer agree for the same viewer, parameters and horizon. I5 no budget is raised; over budget yields
Narrow the filter with no bytes. I6 a shared or scheduled definition confers no grant. I7 no bytes leave without a
committed receipt. I8 a stored body that no longer resolves is refused, not trimmed.

**Oracles.** O1 provider cells = `evaluateReportFacts` over the fixture facts, extended to column axis, subtotals and
rows (`test/postgres/report-builder-provider.test.ts`). O2 **permission oracle**: the run as viewer V equals the
reference evaluator over the facts V's issued row predicate admits, with V's hidden fields withheld; two companies,
two roles, one narrowed row policy, one hidden field, one hidden link target. O3 **rollup agreement**: a project's
record-page total (ROLLUPS) equals the re-rooted report's group for that project in the same fixture. O4 a direct-list
metric card's count equals the report count with the same filters. O5 CSV cells = XLSX cells (parsed back) = page cells
= chart data table, same result digest. O6 a schedule's delivered bytes equal an on-demand run by the same recipient
with the same preset and injected business date.

**Expected-red controls** (`test/evidence/REPORT-BUILDER-*.expected-red.json`, one change each; leaks first):

| Id | Claim | Mutation → the named test must go red |
| --- | --- | --- |
| L1 | A saved report checks every operand's field permission | saved caller skips `reportColumnPermission` → role-shared viewer without "Margin" sees its column |
| L2 | A filter-only field is a dependency | drop filter operands from the permission list → viewer infers hidden "Salary > 100k" via count |
| L3 | Row policy applies to saved and ad hoc runs | omit `request.filterPlans` in the saved path → narrowed viewer sees another branch's rows |
| L4 | A hidden link target is Restricted | treat a missing link plan as no predicate (not `FALSE`) → hidden site's label appears |
| L5 | Company scope holds in pivots | drop the company predicate → South sentinel in North's pivot cell |
| L6 | Role share is membership-checked in the database | RLS select policy without the membership join → non-member lists title and body |
| L7 | A schedule runs as each recipient | run the occurrence as the schedule owner → recipient without the grant gets the file |
| L8 | The AI sees only the viewer's offers | build the drafter prompt from all offers → prompt bytes contain the hidden field's label |
| L9 | A pinned link value never leaks | render the stored ID when the target is unreadable → ID or label appears |
| L10 | Grants are live per page | carry the first page's authorization in the cursor → page 2 served after revocation |
| C1 | XLSX text is never a formula | write `=`-leading text as a formula cell → parsed cell type is formula |
| C2 | Pivot counts cells | count rows only → 501 cells served instead of Narrow the filter |
| C3 | No bytes without a receipt | skip the XLSX receipt append → bytes issued with no receipt |
| C4 | A drill equals its cell | drop a group-key filter from the drill → more rows than the cell's count |
| C5 | A changed release refuses a saved body | skip the digest comparison → retired field silently dropped |
| C6 | Older releases keep their bytes | raise the v4 floor unconditionally → omit-feature digest test fails |

Plain tests (no control): every refusal sentence; v1-v3 bodies byte-identical; re-root wording; chart panels per
currency; script-off data table; relative-date resolution across a DST change with an injected clock; scheduler
claim-once under two workers; drafter evals (R01-R06 plus ten sentence cases, capped live run per rule 12).

## 6. Build packets (each about one day for one Opus lane)

| Packet | What | Size | Critical / migration / rung | Depends on |
| --- | --- | --- | --- | --- |
| **RB-1 Pivot body** | v4 schema (columns, subtotals, chart and xlsx output kinds, shape key reserved), resolve and checks, reference evaluator, provider column key, runtime grid and subtotals, released-report rung, Customize form fields | 1 d | no / no / 1 rung | — |
| **RB-2 Excel** | stored-zip names widened, XLSX writer, receipt `format`, C1, C3, O5 (CSV = XLSX) | 1 d | no / no / no | — |
| **RB-3 Saved reports** | M1, `authorizeReportBody` split, derived field bindings for all offered fields, saved run and revalidation, share function, L1-L3, L6, L9, L10, C5, O2 | 1 d+ | **yes** / M1 / no | — |
| **RB-4 Charts** | bar, line, stacked bar as server SVG with data table; currency panels | 1 d | no / no / no | RB-1 |
| **RB-5 Rows and drill** | `rows` shape (saved search), keyset rows, drill-through, "Open as list", C4 | 1 d | no / no / rung if released | RB-1 |
| **RB-6 Builder** | in-app builder over viewer offers, re-rooting, live preview, save/share/pin entry points | 1 d | no / no / no | RB-1, RB-3 |
| **RB-7 AI** | `draftSavedReport`, `erp_query` report, saved-report and choices queries, L8, evals; closes G-REPORT | 1 d | no / no / no | RB-3 (RB-1 vocabulary) |
| **RB-8 Filters** | `range`, `present`/`absent`, `contains` (search key), `relativeDate` | 1 d | no / no / rung | RB-1, RB-5 |
| **RB-9 Cards** | report-backed `addMetricCard`, personal pins, 4-per-request budget, O4 | 1 d | no / pins in M1 / 1 rung | RB-3 |
| **RB-10 Schedules** | M2, recurrence (shared with AI-EMPLOYEE S3b), per-recipient runs, inbox delivery, email when transport exists, L7, O6 | 1 d+ | **yes** / M2 / no | RB-2, RB-3 |
| **RB-11 Rollup as report** | `rollupAsReport`, "Open as report" on record totals, O3 | ½ d | no / no / no | RB-5 |

**Parallelism (by dependency; AGENTS §3).** Day 1: RB-1, RB-2, RB-3 in parallel (only RB-3 holds a migration; RB-1 and
RB-3 both touch `semantic-query-gateway.ts`, merge RB-1 first and merge `main` into RB-3). Day 2: RB-4, RB-5, RB-6,
RB-7, RB-9. Day 3: RB-8, RB-10, RB-11. Eleven lane-days, three to four calendar days with five lanes. RB-3 and RB-10
are Critical (their merges are logged `unread`; the trunk read is owed past 400 Critical lines).

**Test it yourself (after RB-1, RB-3, RB-6; under ten minutes).** Sign in as a manager. Reports → New → Invoices →
group by Customer, columns = Status, sum Amount, last 12 months → Save as mine. Share with "Sales". Sign in as a Sales
user whose role cannot read Amount: the report says "Not available to you". Grant it back: same grid as the manager,
minus customers outside their branch. Export XLSX: numbers are numbers, CAD and USD on separate sheets.

## 7. Owner decisions (each with a Recommended choice)

| # | Decision | Recommended |
| --- | --- | --- |
| D1 | Where personal and shared reports live | **Saved data in `platform.saved_reports`, run as the viewer**; releases stay for app-wide reports, cards and statements. |
| D2 | Who may share a report with a role | **A `report_share` permission**, granted by default to owner and manager roles; others keep reports to themselves. |
| D3 | Default grant for the new per-field report permissions | **Granted to every role that can read the source list**, revocable per field per role in Customize; a field hidden today on a released report stays hidden. |
| D4 | Schedule recipients | **People who sign in here only**, each run as themselves; outside addresses stay off (an owner setting later, per AI-EMPLOYEE §5.1). |
| D5 | How a schedule delivers | **Inbox always; email with the file attached once the email transport exists**, owner setting to send a link only. |
| D6 | Excel | **XLSX with typed cells, written in-repo** (no library); CSV kept. |
| D7 | What the AI may do alone | **Build, preview and save personal reports without asking**; ask before sharing with a role or scheduling. |
| D8 | Budgets for big histories | **Keep 10 000 / 500 / 50 / 2 MiB / 2 s / 5 s**; default "last 12 months"; summary tables only on the reopen trigger. |
| D9 | Pivot cap | **Count cells (row × column × currency) toward 500.** |
| D10 | Rollups in reports | **Re-root at the child grain**; no per-row on-read totals. |
| D11 | Ad hoc AI reports through `erp_query` | **Yes, typed choices over declared links, as the viewer**; never SQL, never an undeclared join. |

## 8. Gaps named, not built

Multi-source union (customer accounts across invoices and receipts, ADR-0089 R6 slice 3); consolidated multi-company
(N1); as-of other than the business date (R6); formula columns in a report (use a derived value on the record type,
FAB-GAPS-2 divide); to-many summary columns on a row (re-root instead); stored summary tables (§3.8); email transport
(CONNECT-1/COMMS-1).
