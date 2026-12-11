VERDICT: MERGE
Confirming review of origin/packet/ME-2a @ ab7d6c00e (fix commit 754981c02; diff from 7a6f59741). Read-only. No product-code defect found.
Condition: full CI has not run (docs/execution/packets/ME-2a.md:38); it must be green on the train. Items 4 and 8 are record-only gaps.
FINDINGS AND RULING ITEMS
1. Finding 1 (claim 4 over-claimed): fixed by narrowing, as ruled. test/architecture/company-access-walk.test.ts:259-334 marks totals,
   approval reads, erp_plan, erp_verify and six read models "open", owner ME-2b; previewEligibility moved to policyScope; :548-575
   each control must now kill a named company case. Item 8 is the one piece dropped without a line.
2. Finding 2 (migration comment): fixed. db/migrations/0141_company_may.sql:8-15 names the four compared definers and says no
   other was compared. Comment-only change; 0141 is not on main, so no applied checksum moves.
3. Finding 3 (report path): fixed as ruled, one gap. packages/runtime/src/semantic-query-gateway.ts:216-226 refuses the company
   master as a report source; :825 calls it. The control mutates the function only: deleting the call at :825 reds nothing (the
   record says so; the site is unreachable through the released catalog). One source-level assertion in ME-2b would close it.
4. Ruling item 4 (amendment 1): PARTLY MET. The all-companies case and control exist (test/postgres/company-access-walk-records.test.ts:492-523,
   me2a-operand-through-policy). Discovery timings are for this head only (record :37); before-timings were not measured though the
   ruling asked for them. Orchestrator accepts, or has steps 48/49/50 timed on the base. No compiler or Customize code changed.
5. Finding 5 (walk hits): two fixed, three functions moved to ME-2b with a tracking line, inside the ruling.
   db/migrations/0142_company_walk_fixes.sql:33 bounds review choices per company; :43-47 drops choices in a company the reviewer
   holds no live membership in before the list's 64; :72-75 withholds an open entry's company after the person left. Each re-created
   body compared with its latest earlier one (0092:63-68,248-266; 0117:362-369; 0133:372-389): only the bounds, the membership
   filter and the company CASE differ. Card authority needs the same membership (0117:148-155); retry authority not read to the end.
6. Finding 6 (join, custom type): fixed. Tests at company-access-walk-records.test.ts:526 and :536; the label join runs through
   packages/postgres-provider/src/module-runtime-interpreter.ts:11056 into the mutated conjunction at :13925; bound parameter kept.
7. Finding 7 (gateway check): fixed. semantic-query-gateway.ts:1404-1421 strips a refused operand and lets policy decide; the test
   (:446-461) counts one new recorded denial; :1546 narrowing gets the same arguments. With no operand, policy needs an
   all-companies membership (packages/postgres-provider/src/current-policy.ts:355-360) or, for the company list, returns only held
   companies (:336-352). Unit table covers arrays, all key forms, two operands, letter case. Revoked role and grant have controls.
8. Rollup reads were dropped from the structural map with no line. The first review named them unproved; the fix deleted the `rollup`
   surface instead of marking it open, and neither claim 4 nor Filed mentions it. Rollup lines, figures and progress use the same join
   conjunction (interpreter :9229-9334 and more call sites) but only the label site is exercised. Add one open/Filed line; no code change.
NEW HARM CHECK
9. None found. The keys the gateway strips equal the keys policy reads (current-policy.ts:681-685). The web sends a company only to
   queries that declare a scope (apps/web/src/surface-runtime.ts:3909-3923); no released unscoped query declares a company-shaped
   parameter (187 queries, 45 unscoped, 0). Nothing posts, computes money, moves stock, crosses a tenant or widens a grant.
NOTES (non-blocking, ME-2b)
10. The grouped report path still decides other unscoped sources (customers, items) with the report's company as operand
    (semantic-query-gateway.ts:828-833): a person in company A only can group shared masters by report while `invoke` denies the
    same list. Shared data, no wall crossed; the same open question the first review left for ME-2b.
11. time_my_open_entries still returns the entity and record id of the person's own entry in the company they left (0142:70-71);
    A1 keeps it listed and claim 6 words it correctly. Choices readers are now unbounded (0142:13-33). Stale word "(workflowReads)" at company-access-walk.test.ts:348.
CONTROLS AND COUNTS
- 16 manifest entries; every `original` matches once; every expected message is in its test (five come from the `surface()` template,
  company-access-walk-records.test.ts:397-420). CLASSIFIED 695 -> 701 matches six new migration entries; snapshot diff is the six
  re-created functions; tip commit changes the record only; postgres-64 sums to 450 of 480 s.
- Ran on a private copy with node directly: unit file 3/3, structural file 4/4; the four unit-level controls each red exactly their
  declared case with the declared message; green after restore.
COULD NOT VERIFY
- No PostgreSQL run: the 12 database controls and 6/6, 11/11, 33/33, 88 s are the record's word. Not run by the lane either: the
  staff-decision and hosted-card suites that exercise the 0142 functions, and customer-credit. Full CI must answer.
- test:unit totals, typecheck, eslint, prettier, discovery timings: not rerun. Whether Customize can give the company master a list declaration (item 3's call site): not established.

## Orchestrator ruling (2026-12-11)
MERGE on the Fable confirm read. Condition: the train's full CI must be green. Record-only follow-ups for the integrator: add the Filed line for the rollup reads dropped from the structural map, and list the discovery before-timings as not measured. ME-2b inherits notes 10 and 11 (grouped reports deciding unscoped sources; open entries in a company the person left; unbounded choice readers). Landing is HELD until the owner agrees that a Fable confirm read is enough for Critical packets (Mythos unavailable until Dec 15).
