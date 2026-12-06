# X17-DISPATCH-S2 critical review (Mythos, 2026-12-06)

```
VERDICT: FIX
X17-DISPATCH-S2 silent-harm read, origin/packet/X17-DISPATCH-S2 at f788012f5 against ec5e1a62b. Read only, nothing
run locally. In the code as written no path was found that shows a viewer another worker's jobs, another company's
jobs, a held booking or withheld hours. FIX is for a guard wrongly called redundant and now untested (1), a
continuation that can silently skip work (2), and untested compiler refusals (3). All three are small.

1. DEFECT (e) - docs/execution/packets/X17-DISPATCH-S2.md:30 and db/migrations/0127_booking_worker_jobs.sql:85.
   "Redundant guard" is not true. A company-owned job's ID is unique only inside its company
   (packages/compiler/src/storage.ts:783-785; owner cursors 0050:35; 0110:7 says so), and create takes the caller's
   recordId (test/helpers/my-jobs-journey.ts:172). The List joins on the job ID alone
   (packages/postgres-provider/src/module-runtime-interpreter.ts:8795-8796). Scenario: Bea is booked in company B on
   job X; company A has a different job with the same ID X. Without `o.company_id = working_company`, A's List
   keeps A's job X and shows it under My jobs with B's hours. The List's company scope does not stop this; the SQL
   equality is the only guard. The mutation survived only because the fixture uses random IDs.
   Fix: in my-jobs.test.ts give the SOUTH job the ID of an A job Bea is not booked on, assert that A job is absent,
   restore control x17-s2-company, and correct record line 30.
2. DEFECT (c) - module-runtime-interpreter.ts:8774-8785 and packages/runtime/src/list-behavior/cursor.ts:137-168.
   The continuation is bound to the link, not to the day read or the company. With no `day` in the URL the request
   carries no date (apps/web/src/list-declaration.ts:154, :690) and the provider reads "today"
   (runtime/src/calendar-window.ts:25). Scenario: a worker opens My jobs at 23:58 and presses Next at 00:01; the
   page continues at the old offset over the new day, so the first jobs of that day are never shown and nothing
   says the list restarted. Same for an old `after` carried into another company. Own rows only, but missed work.
   Fix: add window.date and membership.company to the digest at :8777-8783 (one line), with a test for each. Then
   reword the restart notice (apps/web/src/component-registry.ts bookedDayNotice; surface-runtime.ts:1932-1942
   shows it for any refused cursor): "Your sign-in link changed" becomes "The list changed, so it starts again."
3. DEFECT (f) - packages/canonical-model/src/surface-list.ts:400-466 and
   packages/postgres-provider/src/release-repository.ts:836-857. Record claim 1 lists four compiler refusals (wrong
   owner, worker type not the link target, slot not a unit person position, derived or viewer-operand condition)
   and a reader floor. No test in the diff asserts any of them; test/unit/viewer-filters.test.ts covers request
   parsing and the cursor only. Fix: one unit case per refusal plus MEMBERSHIP_VIEW_READER_MISMATCH.
   Two cases compile and are refused only at read time (fail closed): a tenant-shared List (interpreter
   :8743-8751) and a window whose detail read is on another type (semantic-query-gateway.ts:2584-2600).
4. NOTE (a,d) - 0127:36-95. booking_worker_jobs does not check the caller's membership of working_company, the job
   read or the detail grant itself (0110:89-98 does); it trusts the company and permit_detail from the gateway
   (packages/runtime/src/semantic-query-gateway.ts:2601-2636). Safe today: EXECUTE goes to north_star_module_runtime
   only and the one call site is membershipPlan. A direct call returns only the caller's own diary, but in any
   company and with hours. Say so in the function comment, or compute the detail grant in SQL as 0110 does.
5. NOTE (a) - each listed path, read in code. Request members are queryId, slots and date only
   (list-behavior/index.ts:1067-1091); a worker key is refused (tested, my-jobs.test.ts:171). The diary is the
   session principal's live link, typed by entity and record (0127:67-70, :81). Held and cancelled bookings are
   excluded (:83). Detail denied: rows kept, hours NULL (:90-93). Job read denied: List refused (gateway
   :2625-2631). Deactivated or unlinked: no rows, linked=false (:18, :65-66). The link target must be
   tenant-shared (compiler/src/storage.ts:1680-1700), so `company_id IS NULL` (:82) loses nothing. Board, Calendar
   and the agent catalog drop the view (surface-presentation-schema.ts:113-120; compiler/src/projections.ts:2849).
6. NOTE (b) - one row per job is grouped in SQL (0127:89-95) and joined before WHERE, count, ORDER and LIMIT
   (interpreter :10056-10069, :10118). Tab counts, sums, export and parent scope are refused with membership
   (list-behavior/index.ts:555-565). Two positions on one job, the repeated hour, the overnight end and 25 h / 23 h
   days are asserted (my-jobs.test.ts:126-160, :187, :243-246). Ceilings raise, never truncate (0127:53, :88).
7. NOTE (c) - unlink/relink is refused at interpreter :8787 and, for a cursor with no binding, at
   list-behavior/index.ts:615; the match rechecks the link id in the same snapshot (0127:69). The premise holds:
   link_id is an identity column (0123:4), rows cannot be rewritten (0125:8-17) and a relink inserts a new row
   (0125:51). The cursor checksum is unkeyed (cursor.ts:44-50), so a client can forge the binding; that only moves
   an offset over their own rows. Not bound to the release; a stale release or fence raises (0127:47-49).
8. NOTE (d) - 0127: both functions are STABLE, SECURITY DEFINER, search_path pg_catalog, pg_temp, PUBLIC revoked,
   module role only (db/schema.snapshot.json:94049-94079 agrees). No FOR UPDATE/SHARE in either, in
   staff_record_target_read (0125:62-81) or in business_calendar_read (0073:276-294); the served page is
   REPEATABLE READ READ ONLY (postgres-provider/src/request-context.ts:719). NULL tenant, environment or
   principal: no account row so unlinked (:18), and the jobs function raises (:47-49).
9. NOTE (e,f,g) - run 47606273799 at 673a0e97b: all four controls "killed with the declared reason ... restored
   green" (notice line read for each); each message belongs to one assertion (my-jobs.test.ts:114, :124, :293,
   :344). Five businesses: test/postgres/dispatch-day.test.ts:107-135. Platform code carries no business name.
   Run 47606271488: success at 673a0e97b, 82 jobs, none failed; the tip adds only the packet record.

NOT VERIFIED
- Finding 1 end to end: I did not run a create of one job ID in a second company. The keys and the create path
  allow it, but 0050:220 reads a company-owned row by ID alone, so Hold may assume IDs never repeat. If a
  platform-wide check forbids the repeat, 1 drops to a NOTE and the record should cite that check.
- No PostgreSQL run here: locks, snapshot behaviour, the scenarios in 1 and 2, the deactivated-account path and a
  party that lost its worker role were read, not run.
- That north_star.principal_id is session-verified on every path reaching a list read (carried from X6 W1).
```

Orchestrator ruling: fix DEFECTS 1-3 as the read says; NOTE 4: compute nothing new in SQL, add the function comment stating the trust boundary (gateway supplies company and permit_detail; module role only). If finding 1's scenario proves impossible because a platform check forbids a repeated job ID across companies, cite that check, keep the restored control anyway if it can be made to go red, else record why.
