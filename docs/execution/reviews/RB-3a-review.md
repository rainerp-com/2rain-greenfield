VERDICT: FIX

Reviewed origin/packet/RB-3a d192e1888 (code tip 004c3fe46) against base 5ea65f0fd (TRAIN-3), read by git archive into
/tmp/claude-1000/rb3a-review-25322/tree. Nothing checked out, committed or pushed; no pnpm (node called directly).

What blocks: findings 1, 3(c) (wording only) and the first two cases of 4. They are tests, controls and two record
sentences; no production code in the released path is wrong. Finding 2 is a merge condition for RB-1 / RB-3b.
Findings 5 and 6 are notes.

What I ran (scratch tree, node 22, own node_modules links):
- test/unit/report-authorization.test.ts 7/7, test/unit/report-field-bindings.test.ts 2/2, test/postgres/report-read-only.test.ts 1/1.
- All 8 RB-3a expected-red entries applied by hand (exactly one match each): all 8 red on the named test with the
  declared message, then restored byte-identical. The 3 re-pointed REPORTS-1 originals each occur exactly once in
  report-authorization.ts (their PostgreSQL reference runs were not re-run).
- 7 probe mutations of my own against the unit file (findings 1 and 4).
- First-party app: release bindings go 258 -> 401 (143 new report-field bindings, all unique; the policy gateway accepts them).

The three harms, as shipped:
- A path that skips the authorization: none found. Every caller of report data in apps/ and packages/ goes
  invokeGrouped / previewReport -> #authorizeReport -> authorizeReportBody (apps/web/src/surface-runtime.ts:1056,1065,1612).
  A compiled release registers a report only under `groupedReports` (packages/compiler/src/projections.ts:766-770), never
  under `queries`, so invoke / invokeAggregate cannot resolve its ID (claim 6 holds for real releases, not only the fixture).
  The one other report served by invokeGrouped is the aging read model, authorized by authorizeOpenItemDetail (finding 3c).
- A field shown without its permission: none found. The resolvers put every dimension, filter and measure field (and a
  stored currency code) into operands, so the new field union equals the old column list for compiled releases (no
  released-report behaviour change). A request can name only a declared filter of the body whose field is a registered
  column (packages/runtime/src/declared-report.ts:361-380); the request carries no sort field, and no drill-down exists
  on this branch (RB-5), so neither can reach a field outside the checked set.
- A report that writes: not possible through the grouped read (READ ONLY snapshot, reproduced); the export receipt is
  the only write, through the trust path.
Grant writers for the new permissions: the local-demo provisioning (composed-application-runtime.ts:1478) gives its two
full roles every binding, and those roles already read every list; staff role versions receive exactly the pairs their
assignment names (db/migrations/0118_staff_company_memberships.sql:175), nothing derived from bindings.
Money arithmetic: not applicable (no amounts computed in this diff). Secret-shaped literals added: none.

FINDINGS

1. [MUST FIX: test + control] packages/runtime/src/semantic-query-gateway.ts:722-728 (and report-authorization.ts:142)
   — the released report's own grant is now an optional argument and nothing tests it. Claim 1 says the released caller
   passes its report's query grant; the design (§2.2) says "one function, two callers: a control kills each divergence".
   Failing example: change `registration.report.queryId` to `null` at :727. All 7 RB-3a unit tests stay green; no entry
   in any expected-red manifest points at this line; and no test under test/ denies or revokes a report's own grant
   (the PostgreSQL tests revoke only the export grant, a field grant and a bound measure's grant:
   test/postgres/report-company-reader-invoice-report.test.ts:581,588, test/helpers/report-analysis-case.ts:798).
   Under that one-word change, a manager whose grant on one released report was revoked, but who keeps the list and
   field grants, would be served the report and its file. The shipped code is correct.
   Fix: add a unit test "a viewer without the report's own grant gets no page, listing or file" (deny REPORT in
   ScriptedPolicy) and an expected-red entry replacing the argument with null. Consider making the gateway refuse
   `queryPermission: null` when `report.queryId` is a released registration in the pinned view, so a later caller
   cannot skip a released report's grant by choosing the saved entry.

2. [MERGE CONDITION for RB-1 and RB-3b; not a defect in this diff] packages/runtime/src/report-authorization.ts:54-74
   and :111-119 — the field list and the "link supplies something else" list know only v1-v3 body keys, while
   `restrictedLinksSupported` (:32-35) opens the Restricted path to every later version. v4 does not parse on this
   branch. RB-1 (origin/packet/RB-1 d6add7802, schemas.ts:2460,2522-2526) adds `body.columns`, a pivot column axis with
   its own fieldId and optional via; neither function reads it.
   What goes wrong once RB-1 is merged: axis `{fieldId: Region, via:[Site]}` plus a Site link dimension — `otherPaths`
   misses the axis, so the Site link is treated as group-only instead of required. Once RB-3b adds stored bodies: a v4
   body with `columns: {kind:'direct', fieldId: Salary}` whose operand list omits Salary needs no Salary permission,
   unless RB-3b's digest revalidation catches it first (the exact "stored body is data" case this file's header names).
   RB-1 also rewrote the same lines at their old place (gateway :747,:769 with `linkGroupsBody`) and carries the provider
   half (module-runtime-interpreter.ts:899 is still `=== 'grouped-report/v3'` here; RB-1 makes it `linkGroupsBody`), so
   the merge has a conflict whose easy resolution drops one side, and two predicates for "v3 or later".
   Owner: whoever merges RB-1 onto RB-3a routes the axis through reportBodyFields and otherPaths, keeps one shared
   "link groups" predicate, and adds a v4-axis case to report-authorization.test.ts. Cheap hardening available here:
   collect fields from every body key that carries a `fieldId` instead of three named keys.

3. packages/postgres-provider/src/report-read-snapshot.ts:18-32, test/postgres/report-read-only.test.ts:60-91,
   test/evidence/RB-3a.expected-red.json:141-159 — I0 is proven for the helper, not for the report paths, and for one
   of two branches. The READ ONLY snapshot existed on the base; this packet named the call.
   (a) [note] Nothing I can see ties executeGrouped to the helper: the I0 test calls the helper directly, so swapping
       `withReportReadSnapshot` at module-runtime-interpreter.ts:832 for a writable transaction would not red it
       (by reading; I did not run that mutation against the PostgreSQL report suites).
   (b) [note] Real sign-ins take the staff branch (request-context.ts:717-718 begins writable, :730-731 seals it); the
       control mutates only the non-staff line :719. Deleting :731 is caught, if at all, by
       test/postgres/staff-signin.test.ts:129, not by this packet's control.
   (c) [MUST FIX: record wording] Claim 8 "every report fact read runs in withReportReadSnapshot" is not literally
       true: the aging report served by invokeGrouped reads through executeOpenItemDetail with plain `withReadSnapshot`
       (module-runtime-interpreter.ts:727); it is read-only too. Claim 6 "reachable only through authorizeReportBody":
       the aging report is authorized by authorizeOpenItemDetail (semantic-query-gateway.ts:1023-1033,1067-1087),
       which has its own list and field checks. Both sentences should name the exception.
   Fix for (a)/(b): one architecture assertion that executeGrouped and executeOpenItemDetail read only inside the
   read-only snapshot and that readGroupedSnapshot* have no other caller; run the I0 test once with a staff session.

4. packages/runtime/src/semantic-query-gateway.ts:822-858 and report-authorization.ts:141 — checks inside the one
   authorization that no RB-3a test and no manifest control kills (probe mutations; all 7 unit tests stayed green):
   - [MUST FIX: test + control] :856 the hidden-link loop's epoch comparison removed. Claim 3 says a decision answered
     at another epoch is withheld; with the line gone, a link target allowed at a stale epoch is joined.
   - [MUST FIX: test + control] :826 the link dimension's own field permission dropped from the hidden-link check. A
     viewer who may read Sites but not "Site name" would get Site names as groups.
   - [note] report-authorization.ts:141 the source list's read grant dropped.
   - [note] report-authorization.ts:115-117 a measure's via dropped from `otherPaths`.
   These lines pre-date the packet (moved, not written here) and the PostgreSQL REPORTS-1 suites may catch some; I did
   not run those. This file is now the single authority for every later caller, so the first two deserve unit cases
   (deny reportColumnPermission(SITE_NAME) with the link readable -> plans [null]; link ALLOW at epoch-2 -> unavailable).

5. [note] test/unit/report-field-bindings.test.ts:106-150 — amendment 8 asked for a role test ("the set of roles that
   can read each already-bound field is identical before and after; a newly bound field is granted only to list
   readers"). The test compares bindings, and takes the "offered" set from the function under test. It holds today
   because of who writes grants (above). D3's default ("granted to every role that can read the source list") is not
   built: any role other than the two demo roles holds none of the 143 new permissions, which fails closed. The record
   should name the packet that owes the D3 default grant. Filed already and still odd: reportColumnPermission of a
   lifecycle field returns the field ID itself (two `derived_state_field.machine.*` IDs are now permission and resource).

6. [note] packages/postgres-provider/src/serving-gateways.ts:1064-1069,
   packages/canonical-model/src/release-report-offers.ts:20-45 — authoring-time offer code (strict zod parses in
   baseReportOffer / reportOfferV2) now runs while the policy gateway of every v6 release is built. If an offer ever
   throws, no request of that release can be authorized, and release verification does not build these bindings
   (release-verification-service.ts:448 uses the application permissions only). I found no input that throws today
   (field and operand bounds agree). The memo is keyed by a caller-supplied string and returns shared, shallow-frozen
   offers. Option: catch per source (no binding for that source, which fails closed) or build the bindings during
   verification.

Gates: the record's unit and expected-red numbers reproduce. Full CI and the three re-pointed REPORTS-1 PostgreSQL
controls are as the record states them (not re-run here).

For the owner
Reports that exist today are still protected correctly: I could not get a report, its listing or its file past a missing permission, and a report cannot write.
What is missing is proof, not protection — three permission checks have no test that would notice if they were removed, and the pivot column field coming from RB-1 must be added to the permission list when that work merges; about an hour of fixes.

## Orchestrator ruling (2026-12-11)
FIX. The shipped behaviour is correct; this round adds the missing proof.
(1) Make the released report's own grant a REQUIRED argument, not an optional one, so passing nothing is a type error. Add a test and a control: passing null or omitting the grant reds.
(3) Correct claims 6 and 8 to include the aging report (authorizeOpenItemDetail). Extend the I0 control to it.
(4) Add tests and controls for the hidden-link epoch check and the link dimension field permission. Add the list grant and measure-via controls as well.
(5) The record names RB-3b as owing the D3 default grant, and the D3 test compares role sets as amendment 8 asks.
(6) A throw while building a release's offer is refused by name and never blocks the release silently. Add a test.
(2) MERGE CONDITION: whichever of RB-1 and RB-3a lands second adds RB-1's v4 columns axis field and its via to report-authorization's permission list, with a test.
Reviewer: Fable 5.2 (Critical: permissions).
