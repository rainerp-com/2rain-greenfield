# ME-2a COMPANY-ACCESS-WALK — staff and the assistant are held to the companies they are allowed in

Status: AMENDED (train-drop fix done; full CI rides a train)
CI tier: pending full
Critical paths touched: `db/migrations/0149_company_may.sql` (functions only), `db/migrations/0150_company_walk_fixes.sql` (functions re-created, no table) · stops: none.
Base `origin/packet/TRAIN-3` `5ea65f0f`; train-drop fix over `origin/packet/TRAIN-7` `817a998d` (merged, TRAIN-7's revert reverted, 0145/0146 -> 0149/0150). Design: note §3.1, §5, §7; design read amendments 1, 6, 7; review `docs/execution/reviews/ME-2a-review.md` (FIX) and its orchestrator ruling 2026-12-11.

## Claims
1. `north_star_internal.company_may(company, permission, resource)` is the one shared company-access predicate; it equals a hand-written oracle and four definers only — `ledger_may`, `ledger_may_read`, `tax_granted`, `document_granted` — for every named company over pa, pb, pab, pall and a revoked membership, role and grant; NULL-company differences are pinned by name. No other definer is compared (0141's comment says so).
2. MR-1 / O1: over the generic record path — sales order (an entity-owned family) and one company-owned type added by Customize — get, list, list search, search, resolve, eligibility preview and the assistant's `erp_query`/`erp_discover` return only rows of a company the principal holds; a joined company-owned value (a relation label) is read in the read scope only; a B record id reads as an unknown id and a B scope refuses as an unknown company, byte for byte.
3. Fixed: current policy read a company operand anywhere in a query's arguments, so for an unscoped query a grant in company A read company B's master record. The gateway now decides an unscoped query without any company operand (every key form, any depth) except the company master's own get (`legalEntityId` = `recordId`): pa is denied and the denial recorded; pall reads exactly as before. The company master is refused as a grouped report source by name.
4. Structural: every composed-runtime member, query-gateway public method, released query type, assistant tool, provider read model, `membershipOnly` binding and walk hit is named. Each proved surface names its controls and the test cases that state its company boundary; every control must kill one of those cases. Not proved, named `open:` and owned by ME-2b: `invokeAggregate` and the `aggregate` type, approval reads (`recordApprovals`), `erp_plan`, `erp_verify`, and the commercial, fulfillment, inventory-count, inventory-valuation, receiving and account-link read models. Every query over an entity-owned family in the released catalog declares a company scope.
5. Single-company tenants: no behaviour change on the changed path — pall (an unscoped membership, every single-company tenant's shape) reads the company master with no operand, the anchor form and a crossed operand exactly as before (control `me2a-operand-through-policy`). 0142 changes review-choice bounds to per company (one company: the same 64) and withholds an open entry's company only without a live membership.
6. Fixed walk hits (finding 5): review choices are bounded per company and filtered by live membership before the bound, so B's volume never moves A's choices; the person's own open entries (kept listed for clock-out, TIME-CLOCK A1) name a company only under a live membership there.
7. Nothing moves stock or money; no unit or ledger invariant is owed.

## Decisions
- Amendment 6 is overridden for finding 5 by the ruling: 0142 re-creates `staff_review_choices`, `staff_decision_candidates` and three choices readers (bounds moved from reader to per-company candidates) and `time_my_open_entries`.
- ME-2b owns (not company-boundary defects, each needs a permission design): `staff_record_link_state` checks no permission; `time_entries_for_record` / `work_log_for_record` trust the caller's permission id (the company is checked in SQL). ME-2b also owns every `open:` surface in claim 4 and the orchestrator's note that a one-company member cannot open shared masters through `invoke`.
- The join case moves a site to company B with triggers off (the same-company foreign key forbids it): the read is the subject.
- `membershipOnly` bindings unchanged: query/operation gateway boundaries (current-policy.ts), tax catalog (tenant-shared, ADR-0015), workflow-gateway.ts.
- ME-6 owns the declared invariant-1 exception (mirror pending/posted in Company B). Saved views re-run through the list gateway.
- postgres-64: records file estimate 100 -> 170 s (88 s locally, Customize activation added); shard 270 + 170 + 10 = 450 of 480 s. No limit changed.

## Controls (`test/evidence/ME-2a.expected-red.json`: 17 entries; 16 run 2026-12-11 on `754981c0`, 16/16 red and restored; the 17th see Train-drop fix)
- `me2a-company-may-scope`, `-revoked-membership`, `-revoked-role`, `-revoked-grant` -> claim 1 (finding 7).
- `me2a-record-read-company-predicate` (`OR true`, bound `$n` kept) -> claim 2, 6 kills incl. the Customize type; `me2a-record-join-company-predicate` (join conjunction, bound `$n` kept) -> claim 2 join (finding 6).
- `me2a-unscoped-company-operand` -> claim 3 (pa reads B); `me2a-operand-through-policy` -> claims 3, 5 (refusal before the decision: no denial recorded; pall's reads change).
- `me2a-anchor-get-only`, `me2a-anchor-company-master-only`, `me2a-operand-strip-nested` -> claim 3 unit table (finding 7); `me2a-report-source-company-master` -> claim 3 report guard (finding 3; the call site is unreachable through the released catalog, so the guard function is the subject).
- `me2a-review-choices-bound-per-company`, `-membership-first`, `me2a-choices-reader-unbounded`, `me2a-own-open-entry-company` -> claim 6.

## Gates
- typecheck, eslint (changed files), prettier (whole tree): green. `regen-shared`: hygiene, reachability producers, CLASSIFIED regenerated.
- PostgreSQL (sandbox recipe): `company-access-walk` 6/6, `company-access-walk-records` 11/11 (88 s), `time-clock` + `current-policy` + `ledger-report-reads` 33/33 (shard budget: see Decisions).
- Schema snapshot regenerated locally: the six re-created functions only; the local `attest_booking_approval` collation swap again not taken. Fresh-tenant replay snapshot unchanged.
- test:unit: 1461 tests; 22 first-run failures — 21 `git show <old SHA>` in a shallow clone, 1 `record-import-task` expected-red tree-frozen check tripped by this record being edited mid-run — 213/213 green on rerun after unshallowing with a clean tree.
- rental-customize-discovery 52/52 under the unchanged 90 s: step 48 20.9 s, 49 22.4 s, 50 44.6 s (this head; before-timings not measured — no compiler or customization code changed).
- Full CI: pending (rides a train). No PR opened.

## Train-drop fix (2026-12-11)
- TRAIN-7 dropped ME-2a: `document-stock-issue` "an inaccessible location is indistinguishable from an absent one" red. Cause, measured: both refusals stayed identical (code, message, `details: {}`); the red was the fixture's positive step, which granted `location_read` only in the stored company and relied on the stock executor's `legalEntityId` operand on the unscoped location query — the operand path claim 3 closes. Not a leak; the fixture lacked the all-companies membership ME-2a requires for a shared master (the review's orchestrator note: one-company access to shared masters is ME-2b's).
- Fix (fixture only, no production change): a stored-company-only reader is now asserted refused identically for the real and for an absent location; an all-companies membership (`legal_entity_id` NULL) reads it. The "indistinguishable" assertions are unchanged.
- Control `me2a-shared-location-stored-company` (operand path re-opened) run on pushed `51acc6a0`: red, 1 killed ("a stored-company-only reader opened the shared location"), restored.
- Gates on `51acc6a0`: typecheck, eslint (changed files), prettier (whole tree) green; `regen-shared --check` current; test:unit 1832/1832 (unshallowed clone); PostgreSQL: `document-stock-issue` 10/10, `company-access-walk` 6/6, `-records` 11/11 (89 s), `time-clock` 24/24, `current-policy` 1/1, `ledger-report-reads` 8/8; `check:schema` 150/150 PASS under C collation (en_US shows only the known `attest_booking_approval` order swap, not taken); fresh-tenant replay snapshot unchanged from TRAIN-7. Full CI: rides a train; no PR.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/company-access-walk-records.test.ts` — 11 pass.
2. `node test/helpers/expected-red.mjs run --manifest test/evidence/ME-2a.expected-red.json` — 16 expected reds reproduced and restored.
3. `node --import tsx --test test/architecture/company-access-walk.test.ts` — 4 pass; add a method to `SemanticQueryGateway` and it fails by name.

## Filed (non-blocking, one line each)
- Board, map, timeline and calendar pages lower through the same read predicate but have no dedicated walk case.
- The declares-a-scope check reads the released catalog only; a Customize type is covered by the walk case, not the check.
- Commit `adc2c111` (first) carries a wrong Claude-Session trailer; never rewritten (no force-push).
- Train-drop head `51acc6a0` carries no `Packet: ME-2a` trailer (check-records reports RECORD_CLAIM_RANGE_UNOWNED, report-only in build mode); never rewritten.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ME-2a","base":"817a998dc42143eebd709e5e78ba1d12f778139a","head":"51acc6a082f165f2e64c96ff6f460aea328896c6","changedPaths":["db/migrations/0149_company_may.sql","db/migrations/0150_company_walk_fixes.sql","db/schema.snapshot.json","docs/execution/packets/ME-2a.md","docs/execution/reviews/ME-2a-confirm.md","docs/execution/reviews/ME-2a-review.md","package.json","packages/runtime/src/semantic-query-gateway.ts","test/architecture/company-access-walk.test.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/ME-2a.expected-red.json","test/evidence/TIME-CLOCK-1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/company-access-walk-records.test.ts","test/postgres/company-access-walk.test.ts","test/postgres/document-stock-issue.test.ts","test/postgres/time-clock.test.ts","test/unit/company-access-walk-gateway.test.ts"],"symbols":[{"path":"packages/runtime/src/semantic-query-gateway.ts","name":"unscopedCompanyOperandAdmitted"},{"path":"packages/runtime/src/semantic-query-gateway.ts","name":"withoutCompanyOperands"},{"path":"packages/runtime/src/semantic-query-gateway.ts","name":"reportSourceAdmitted"}]}
```
