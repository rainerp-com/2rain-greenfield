VERDICT: FIX
Confirming review of origin/packet/ME-2a @ b31a6994b (train-drop fix 51acc6a08, renumber 28626fd3d; diff from ef7e7fd1b). Read-only.
No leak found and the test fix itself is sound. FIX is for item 1: the record says nothing changes for single-company tenants,
and the drop shows the opposite. The remedy can be a ruling plus record wording; no code change is forced.
1. BLOCKING. Claim 5 is false for ordinary staff, and the fixture's new positive case is a membership the product cannot give them.
   docs/execution/packets/ME-2a.md:13 says an all-companies membership is "every single-company tenant's shape"; :41-42 say the
   fixture "lacked the all-companies membership ME-2a requires" and "no production change".
   db/migrations/0118_staff_company_memberships.sql:6-7 and :181-183: a business role given to staff always carries a company
   (the CHECK forbids a company-less staff assignment). The company-less writers are the owner bootstrap
   (apps/api/src/staff-identity.ts:395), the bare staff-member role (db/migrations/0045_staff_signin.sql:157-159, no business
   grants found) and the seeded runtime identity (packages/postgres-provider/src/composed-application-runtime.ts:1494).
   Example: a one-company tenant; warehouse worker Dana is assigned a role with location read in that company. Before ME-2a she
   reviews and posts a stock issue (packages/postgres-provider/src/document-stock-executor.ts:99-110 sent the stored company with
   the location read). After ME-2a the gateway drops that company (packages/runtime/src/semantic-query-gateway.ts:1404-1409) and
   she gets "Unavailable" on every stock document. test/postgres/document-stock-issue.test.ts:339-351 now asserts exactly this.
   It fails closed, so no data crosses a company. But it is a behaviour change for single-company tenants that amendment 1 said
   must not happen, and the record states the reverse.
   Fix: orchestrator rules whether ME-2a may land before ME-2b gives one-company staff the shared masters. If yes: reword claim 5
   and the train-drop section to say assigned staff lose stock-document review and post until ME-2b, and name the stock executor
   in the ME-2b line (:19). If no: ME-2a waits for ME-2b or carries a narrow, controlled path for the executor's own reads.
2. Drop cause: explained correctly and the test is green for a stated reason. Both refusals stayed identical; the red was the
   positive step. TRAIN-7's record agrees (docs/execution/packets/TRAIN-7.md:28-29: red on ME-2a's tip, green on its base).
3. Inaccessible vs absent: not weakened. test/postgres/document-stock-issue.test.ts:319-334 are unchanged; :343-357 add the same
   code, message and empty details for a stored-company-only reader on the real and on an absent location. No assertion removed;
   the only loosened line is the positive step (:359-366), which now needs the wider membership (item 1). No grant widened in
   production; the membership left company-less at the end of the subtest is fixture state only.
4. New control me2a-shared-location-stored-company (test/evidence/ME-2a.expected-red.json:343-360): target string occurs once
   (semantic-query-gateway.ts:1409); the mutation restores the pre-ME-2a operand path, so by reading it reds only this subtest, at
   :343, with the declared message (node's missing-rejection wording checked; the runner matches by pattern). Same mutation as
   me2a-unscoped-company-operand with a different test file: allowed; it could be a second kill on that entry.
5. Renumber and re-merge: clean. 0149/0150 are byte-identical to the reviewed 0141/0142. No TRAIN-7 migration (0141-0148)
   re-creates any of the six functions 0150 re-creates, nor the four definers company_may is compared with. ME-2a's net change
   over TRAIN-7 (817a998dc) equals the reviewed change file by file, except two comment words in semantic-query-gateway.ts:210-214
   and CLASSIFIED 827 -> 835 (same +8). TIME-CLOCK-1 control time-indicator-own-entries now targets 0150, the live body; string
   occurs once there. All 17 manifest targets occur exactly once.
6. The stock executor is the only caller found that sent a company to an unscoped gateway query (item and location reads).
   Custody, booking, line-stock-draft, billing-terms, work-log and company brand send one only for a scoped query. Sampled.
7. Record-only, non-blocking: ME-2a.md:9 and :18 still say 0141/0142 (now other packets' migrations; should be 0149/0150);
   :48 says 16 expected reds, the manifest has 17; the rollup Filed line asked for by the earlier ruling is still absent;
   head 51acc6a08 has no Packet trailer (recorded at :55).

COULD NOT VERIFY
- Nothing was run against PostgreSQL: document-stock-issue 10/10, the new control's red, and every other gate at ME-2a.md:44 are
  the record's word. The 16 older controls and the retargeted TIME-CLOCK-1 control were not re-measured on the TRAIN-7 base.
- The structural walk and the gateway unit test did not start in my private copy (borrowed node_modules, environment mismatch).
  The record's gates for 51acc6a08 do not name the structural walk, and TRAIN-7 added 12 packets it must name: CI must answer.
- Whether the staff-owner or staff-member roles carry business grants such as location read (item 1 assumes staff-member does
  not; no grant found in migrations or apps/api). Whether any other test fixture depends on the closed operand path: TRAIN-7's
  full run with ME-2a merged was not found; only this one red is recorded. Full CI has not run on this head.

## Orchestrator ruling (2026-12-11)
FIX, HOLD from every train. No leak, but a real product regression. The product gives staff only company-attached business roles (0118). Under ME-2a, an ordinary assigned staff member in a single-company tenant would get "Unavailable" on stock-document review and post. Claim 5 is false.
Ruling (owner accepts recommendations; reported to the owner):
- ME-2a lands only when the shared-location rule accepts the membership the product actually gives.
- A company-attached business role counts as membership of that company's locations, and of shared locations that company may use.
- A test proves an ordinary single-company staff member can review and post exactly as before ME-2a. A control reds that test.
- The inaccessible-versus-absent assertions stay as they are.
- The fixture's positive case must use a membership the product can give.
- Fix the record nits in (7): stale 0141/0142, 16 vs 17 reds, the rollup Filed line.
- No lane is launched now (usage line). The next orchestrator charters ME-2a-FIX-2.
