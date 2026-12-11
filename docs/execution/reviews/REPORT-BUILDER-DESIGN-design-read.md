GO
(with amendments; RB-10 Schedules is HELD for a short re-design, everything else may start)

REPORT-BUILDER-DESIGN design read · origin/packet/REPORT-BUILDER-DESIGN d27c15341 · base TRAIN-3 c3910fd2
Read-only. Read: packet record, docs/design-notes/REPORT-BUILDER.md, AGENTS.md, ADR-0089, plan §9.2.5/§10.2,
ROLLUPS.md, and the records of ACCOUNTING-STATUS-1, ACCT-DOC-POSTING, AI-EMPLOYEE, INTEGRATIONS, MULTI-ENTITY,
GL-CLOSE-FX, INV-VALUATION (plus the AI-EMPLOYEE and INTEGRATIONS notes where they overlap).

WHAT I CHECKED IN CODE (opened at d27c15341)
- runtime/declared-report.ts:69-76  REPORT_READER_POLICY 10 000 / 500 / 50 / 2 MiB / 2 s / 5 s. As cited.
- runtime/semantic-query-gateway.ts:710-864  #authorizeReport: list read, report query, approved measures, every
  column's reportColumnPermission, links, export. As cited. NOTE: Restricted-link handling is keyed on
  `body.version === 'grouped-report/v3'` (:744, :765).
- postgres-provider/serving-gateways.ts:1048-1052  field bindings derived only from released report operands. As cited.
- postgres-provider/grouped-report-v2.ts  company-leading probe to cap+1 before joins; link policy hooks; GROUPING
  SETS totals; LIMIT groups+1+partitions. As cited.
- postgres-provider/stored-zip.ts:14  NAME = /^[A-Za-z0-9._-]{1,64}$/ — shared by the SIGNATURE RECEIPT bundle
  reader and writer.
- db/migrations/0012_saved_master_filters.sql  owner-only RLS, no delete, pinned release. As cited.
- canonical-model/declared-report.ts baseReportOffer  offers only fields that are reportable, selected by the list
  query and classified internal/public. Confidential fields are never offered.
- ADR-0089 :37, :43, :49, :55, R3, R6, R8, R9, N1, N3. As cited, except R6 (below).
Exist in the tree but not opened: customization/apply/*.ts, apps/web/*, workflow-schedule.ts, workflow-worker.ts,
0066, AI-COVERAGE.md. AI-EMPLOYEE.md is NOT on this base (lives on packet/AI-EMPLOYEE-DESIGN, not merged).
I could not find the "90 s compile" limit in any doc I read; see amendment 20.

ANSWERS
(1) Generic blocks / reuse: YES. One body version on the same reader, one auth function with two callers, saved
    tier modelled on 0012, no one-off screen, usable from Customize and by the AI. Three duplications to remove:
    a second XLSX writer (INTEGRATIONS D13 picks a different one), a third recurrence/scheduler (AI-EMPLOYEE S3b,
    GL-CLOSE-FX RECUR-1, RB-10), and "switch reports on" has no block of its own (amendment 9).
(2) Invariants: this design posts nothing (no ledger, stock or booking write; no lock is touched) — say so as I0.
    Permission invariants are good (10 leak controls). Money-exactness is under-covered: amendments 1-5, 13, 16.
(3) Migrations: M1 and M2 are new tables only; no change for an existing tenant. The one default-behaviour change
    is D3 (new field permissions granted by default) — safe in shape because offers already exclude confidential
    and non-reportable fields, but it needs its own test (amendment 8). Pre-tenant anyway (ADR-0066).
(4) Parallel split: NOT as written. Same-file pairs that must be serialised:
    - RB-1 / RB-3: semantic-query-gateway.ts :710-864 (both rewrite the same function; the v3 checks at :744/:765).
    - RB-1 / RB-2: schemas.ts output kinds, runtime/declared-report.ts (ReportResult, CSV), gateway :799-803
      export check, module-runtime-interpreter.ts :960-1036.
    - RB-2 / RB-3: the export + receipt path in gateway and interpreter.
    - RB-5 / RB-8: grouped-report-v2.ts predicates, schemas.ts filters (already ordered; keep).
    - RB-1 / RB-5 / RB-8 / RB-9: reader rungs (renumbered at merge; they ride the train one at a time).
    - RB-6 / RB-8 and RB-6 / RB-9: the builder form and the Today pin entry points in apps/web.
    - RB-3 / RB-9: M1 (pins table).  RB-3 / RB-10: migrations (serial by number).
    - Outside this design: gateway and interpreter are hot files for MULTI-ENTITY ME-2 and INTEGRATIONS INT-4.
    Size: RB-1 is about 1.5 days, RB-3 about 2 days (split below), RB-10 more than a day. The rest are one day.
(5) Owner decisions: D1, D2, D3, D6, D8, D10, D11 sensible. D9 contradicts ADR-0089 R6 (amendment 6). D4, D5, D7
    are restrictions and must be owner settings with a Recommended preset, not fixed rules (amendment 18).
    Lawyer: D5 once email exists (a file with customer or staff data leaving to a mailbox) and scheduled reports
    over staff fields. Accountant: nothing here changes the books; only confirm the wording of amendment 17.
(6) Contradictions:
    - ADR-0089 R6 "the cap counts rows, not cells" vs D9 "count cells".
    - ADR-0089 slice 4 "run released reports" vs D1/D11 (saved and unsaved runs): needs an ADR amendment line.
    - INTEGRATIONS D13 (one spreadsheet library, also used to write XLSX) vs D6 (in-repo writer).
    - AI-EMPLOYEE (routines, calendarRecurrence, unattended runs under live authority) and GL-CLOSE-FX RECUR-1
      vs RB-10's own schedule table, claim loop and "run as the recipient" with no signed-in session.
    - ACCT-DOC-POSTING Q7 (no statement mounted before S3): an ad hoc invoice report must not read as a statement.
    - Budgets: none raised. Compile: saved reports do not compile; only released v4 bodies do.

AMENDMENTS (each build packet carries its own)
 1. RB-2: the proposed name rule `[A-Za-z0-9._/-]` cannot write an XLSX: `[Content_Types].xml` and `_rels/.rels`
    need `[`, `]` and `_`. Do NOT widen the shared NAME in stored-zip.ts — it guards the signature receipt bundle.
    Give writeStoredZip a per-caller name rule; receipt bundle rule unchanged. Control: a bundle with a `/` entry
    is still refused by readReceiptBundle.
 2. RB-2: an XLSX number is a double. Write a numeric cell only when the decimal string round-trips exactly
    (15 significant digits or fewer); otherwise an inline string. Control: 17-digit sum written as a number → red.
    O5 compares decimal strings, not parsed floats.
 3. RB-2: one XLSX writer in the repo. Put it in a neutral module; INT-4 export reuses it (owner line 3).
 4. RB-1: subtotals and pivot row/column totals come from the provider as extra GROUPING SETS (as totals do now)
    and are added to the reference evaluator. Never add group cells in the runtime: distinct counts and averages
    would be wrong (ADR-0089 :31). Control: sum group distinct counts → red.
 5. RB-1: currency partitions never merge in a subtotal, pivot total, chart or card. Control: merge CAD and USD in
    a subtotal → red. The "N records without <measure>" figure is carried into pivot and XLSX.
 6. RB-1: follow ADR-0089 R6 — 500 counts ROWS; columns are bounded by 24 and by the 10 000 facts and 2 MiB.
    (Counting cells caps "customer by month" at about 41 customers.) Page and cursor by grid row, never mid-row.
    C2 becomes: 501 rows → Narrow the filter. Provider LIMIT sized to rows × columns × partitions + 1.
 7. RB-3a (new, first to merge, no migration, about half a day): split #authorizeReport into authorizeReportBody
    with no behaviour change; move the v3-only checks (:744, :765) to "v3 or later"; L1, L2, L10 on the released
    path. RB-1 and RB-3b then merge main. Control: a v4 body with a group-only hidden link is Restricted, not open.
 8. RB-3a: D3 test — on a fixture release with one released report, the set of roles that can read each
    already-bound field is identical before and after; a newly bound field is granted only to list readers.
    Memoise release-wide offers by release content hash (carries no grant); filter per viewer afterwards.
 9. RB-3b: say which index a saved report uses. Today the date-range index belongs to a released report's plan
    (ADR-0089 B2), so a saved report on Invoices has none. Build "Reports on/off for this record type" as a
    Customize block that plans the company index and one date index, with no dummy report. Until it exists the
    saved tier works only where a released report already made the index; the builder must say so in words.
10. RB-3b: revalidate the stored body against the release-wide offers first ("needs updating"), then authorise as
    the viewer ("Not available to you"). Resolving against the viewer's offers gives the wrong sentence and an
    Edit link to a non-owner. Test both orders.
11. RB-3b: a shared report the viewer cannot run is omitted from the report list (ADR-0089 :37), not listed by
    name. Control: list without the check → hidden report's title appears. The stored body never reaches a browser.
12. RB-3b: cursor and export receipt bind saved report ID, revision and body digest; an unsaved (AI) run binds the
    body digest. Control: edit the report between pages → page 2 refuses with refresh.
13. RB-3b / RB-7: land one ADR-0089 amendment record for the saved tier, the unsaved AI run and amendment 6
    (AGENTS: a conflict with an accepted ADR is stated, not improvised).
14. RB-5: build drill-through from the cell's own group-key expressions (same SQL as the grouping), not from user
    filter kinds — otherwise it depends on RB-8's `absent` and has no filter for an age band. No drill on a
    Restricted cell. State the limit in words: a list over 10 000 records with no date range refuses as a saved
    search; offer "Open as list".
15. RB-8: `contains` names its fields in the stored body; each is a permission dependency (L2 applies). Control:
    contains over a hidden field's search segment → red. A `range` on money applies within one currency partition.
16. RB-9: the card reads the full report total through the same reader. Controls: card computed from page 1 only →
    red; a card that hits Narrow or Not available shows that state, never 0 (R9). Pin UI belongs to RB-9, not RB-6.
17. RB-6: the builder offers no ledger or Books source and never titles a result as a statement, P&L or balance
    sheet; statements stay released first-party reports (ACCT-STATEMENTS-1, ACCT-DOC-POSTING Q7).
18. RB-6 / RB-7 / RB-10: D4 (outside recipients), D5 (attach file or link only) and D7 (AI asks before sharing or
    scheduling) are owner settings with the design's choice as the Recommended preset. Always on: run as the
    viewer, tenant and company isolation, receipt before bytes, no budget raise.
19. RB-11: only totals over module records re-root; time-entry and stock-slip sources refuse in words. O3 covers
    a nested total (two hops), `where`, `window`, an archived child and the other company's child.
20. RB-1: record the measured compile time of the fixture release with a v4 report against the 90 s limit in the
    packet record; v1-v3 byte identity (C6) stays.
21. RB-10 (HELD): re-design as one action on the shared routine/recurrence block. Open points: one
    calendarRecurrence pure function shared with AI-EMPLOYEE S3b and GL RECUR-1; how a run is authorised as a
    recipient with no session (trust path, Critical); whether the inbox can carry a file; scheduler is off outside
    the local demo. A second design read is owed before it starts.
22. All: add I0 "no report, export, card, schedule or AI read writes a ledger, stock or booking row" with one
    control (the report paths hold a read-only transaction; a write attempt fails).

CORRECTED BUILD ORDER
Wave 1 (start now, parallel): RB-3a auth split + field permissions (merge first) · RB-2a XLSX writer only (pure,
        no wiring) · RB-1 pivot body (rebases on RB-3a).
Wave 2 (after RB-1 and RB-3a): RB-3b saved reports, M1, Critical · RB-4 charts · RB-5 rows and drill ·
        RB-2b XLSX export wiring and receipt format (after RB-1; merge before RB-3b touches the export path).
Wave 3 (after RB-3b and RB-5): RB-6 builder · RB-7 AI · RB-9 cards and pins · RB-8 filters (backend in parallel;
        its builder controls merge after RB-6).
Wave 4: RB-11 rollup as report (after RB-5, RB-6).
Held:   RB-10 schedules (amendment 21).
Rung packets (RB-1, RB-5, RB-8, RB-9) and migration packets (RB-3b) merge one at a time on the train.
About 12 lane-days; 4 calendar days with three to four lanes.

FOR THE OWNER
1. Build can start today on pivots, Excel and the permission groundwork; saved reports, charts and saved searches follow tomorrow.
2. Scheduled reports wait a day or two: they must share one scheduler with the AI's routines and recurring journals, not become a third one.
3. Two choices are yours: a pivot is limited to 500 rows (my advice) rather than 500 cells, and one Excel writer serves both reports and imports.
4. Nothing here touches the books, stock or bookings; before emailed reports go live, ask your lawyer about sending customer or staff data to mailboxes.

## Orchestrator ruling (2026-12-11)
GO with all amendments. Owner choices taken as recommended: a pivot is limited to 500 rows; one Excel writer serves reports and imports (AI-IMPORT and INTEGRATIONS reuse RB-2a). RB-10 schedules HELD per amendment 21: a short design lane (SCHEDULER-SHARED-DESIGN) designs one shared scheduler for scheduled reports, AI routines and recurring journals; lawyer to confirm emailing customer/staff data before emailed reports go live. Wave 1 launched now from origin/packet/TRAIN-3: RB-3a, RB-2a, RB-1.
