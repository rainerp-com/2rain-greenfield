VERDICT: MERGE

Read origin/packet/RB-3a 9afc70d75 (code tip 881988c0d) against 99cf354ad by git archive into
/tmp/claude-1000/rb3a-confirm-622133/tree. Nothing checked out, edited, committed or pushed; no pnpm.

Ruling items
1. FIXED - ruling 1, own grant required. packages/runtime/src/report-authorization.ts:112,117-121,159 and
   semantic-query-gateway.ts:722-728,746: the grant is a plain `string`, always in the required list; null, missing or
   empty throws ReportGrantMissingError. tsc is green, which proves the two @ts-expect-error lines
   (test/unit/report-authorization.test.ts:588-592). The first review's failing example now reds 7 tests.
2. FIXED - ruling 3, aging report. module-runtime-interpreter.ts:729 uses withReportReadSnapshot; underneath it is the
   same READ ONLY snapshot as before, so behaviour is unchanged (open-item-accounts 10/10 here). Record claims 6 and 8
   now name the aging exception.
3. FIXED - ruling 4. Four new unit cases (list grant, hidden-link epoch, link field, measure via); each reds under its
   own control and nothing else does.
4. FIXED WITH A WEAK HALF (note, not blocking) - ruling 5. test/unit/report-field-bindings.test.ts:182-310. The record
   names RB-3b as owing the D3 default grant. "A newly bound field goes only to list readers" is real and has a control.
   "An already-bound field keeps its exact role set" (:268) cannot fail: its "before" set is filtered out of the "after"
   set (:211) and staff sets never read the bindings. Probe: removing every field grant from the manager role
   (composed-application-runtime.ts:1228) left all 4 tests green. No harm today: the grant code was only moved, same
   filter. RB-3b, which changes who is granted what, should compare against a stored before-list, not a derived one.
5. FIXED - ruling 6. canonical-model/src/release-report-offers.ts:38-52: a throw becomes ReportOfferBuildError naming
   release and source, before anything is memoised. serving-gateways.ts:295-311,673-695 has no catch on the way out,
   so boot or the request fails with that name. Such a release still serves nothing until fixed.
6. HELD - ruling 2, merge condition, recorded in the packet. No v4 body or `columns` axis exists on this branch or on
   origin/main c42d0f106, so RB-3a is not the second to land yet.

Harms looked for in the fix
7. No path skips the authorization (one caller of authorizeReportBody; nothing new reads report data). No field shown
   without its permission: the dependency list only got stricter; sort and drill-down do not exist on this branch.
   No report can write: the database test reproduced (a write inside the snapshot fails, outside it commits).
8. Controls: 19 entries (8 + 11), each mutation matches exactly once. All 19 run by hand: every declared test reds with
   its declared message, no undeclared test reds, files restored byte-identical (rb3a-report-read-only on real
   PostgreSQL). No secret-shaped strings added.
9. Note - test/postgres/report-read-only.test.ts:170 checks that each read appears inside a snapshot call, not that no
   second read sits outside one in the same method. The database-level control still covers only the non-staff BEGIN
   (request-context.ts:719); the staff line :731 was first-review note 3(b), not in the ruling, unchanged.
10. Note - the listing path swallows any throw as "not listed" (semantic-query-gateway.ts:1040), so a missing grant
    there is refused silently, not by name. Fail closed; unreachable today because the type forbids it.

Gates reproduced: report-authorization 13/13, report-field-bindings 4/4, report-read-only 2/2, open-item-accounts 10/10,
tsc --noEmit green, 1931 expected-red entries, record-claim changedPaths match the diff. The record's one unit red
(record-import-task, tree not frozen while the record was uncommitted) is a plausible cause.

Could not verify
- Full CI (rides a train), test:unit 1558/1559, eslint, prettier, regen-shared, the schema-snapshot claim, the four
  other report PostgreSQL suites and the three re-pointed REPORTS-1 controls: not re-run.
- How the HTTP layer words a ReportOfferBuildError to the user or the log (traced to the gateway boundary only).
- My tree borrowed installed packages from sibling clones (same versions per package.json); CI is the real install.

## Orchestrator ruling (2026-12-11)
MERGE on the Fable confirm read.
The integrator makes the "already-bound field keeps its exact role set" assertion able to fail, and adds a control.
(9) The integrator adds a control for the staff BEGIN line.
(2) The merge condition with RB-1's v4 columns axis still binds whichever of RB-1 and RB-3a lands second.
(10) Noted: the listing path fails closed.
