# ME-2a COMPANY-ACCESS-WALK — staff and the assistant are held to the companies they are allowed in

Status: BUILT (Critical review owed; full CI rides a train)
CI tier: full (pending)
Critical paths touched: `db/migrations/0141_company_may.sql` (functions only) · stops: none.
Base `origin/packet/TRAIN-3` `5ea65f0f`. Design: `origin/packet/MULTI-ENTITY-DESIGN` note §3.1, §5, §7 and design read amendments 1, 6, 7 (orchestrator ruling 2026-12-11).

## Claims
1. `north_star_internal.company_may(company, permission, resource)` is the one shared company-access predicate; it equals a hand-written oracle and `ledger_may`, `ledger_may_read`, `tax_granted` and `document_granted` for every named company over pa, pb, pab, pall and a revoked membership, role and grant; the NULL-company differences are pinned by name.
2. MR-1 / O1: over the generic record path (sales order, an entity-owned family), get, list, list search, search, resolve, eligibility preview and the assistant's `erp_query` and `erp_discover` return only rows of a company the principal holds; a B record id reads exactly as an unknown id and a B scope refuses exactly as an unknown company, byte for byte.
3. Fixed (the walk's one hit): current policy admits a company operand found anywhere in a query's arguments; for a query with no declared company scope that let a grant in company A read company B's master record. The gateway now refuses any company operand on an unscoped query, except the company master's own get (`legalEntityId` = `recordId`, the ledger report anchor). Reachable only by server code today (the assistant and the UI build their arguments).
4. Structural: every composed-runtime member, query-gateway public method, released query type, assistant tool, provider read model, entity-owned family and `membershipOnly` binding is named with the test and expected-red control that prove its company boundary; a new one fails `test/architecture/company-access-walk.test.ts` by name. Every query over an entity-owned family declares a company scope.
5. Single-company tenants: no behaviour change. The migration adds one function and re-creates none; the gateway change refuses only arguments no product caller sends (all PostgreSQL and unit suites that pass a company operand still pass); a principal unscoped (pall) reads exactly what it read before in every walk case.
6. Nothing moves stock or money; no unit or ledger invariant is owed.

## Decisions
- Amendment 6: no definer re-created or wrapped. Live predicates left as they are: `ledger_may`, `ledger_may_read`, `tax_granted`, `document_granted`, `address_company_access`, `card_may_operate`, `record_import_in_scope` and the 0050-0140 helpers the audit listed; ME-1a and ME-3a re-create ledger definers, so none is touched here.
- `membershipOnly` bindings (amendment 7 starting point): query and operation gateway boundaries (current-policy.ts) — the executor then decides with the company operand and issues the read scope per company (claim 2); tax catalog read/write (tax-catalog.ts) — tax codes are tenant-shared (ADR-0015); workflow-gateway.ts honours them and pins every other operand to the run's company.
- Surfaces already proved by earlier packets are mapped to their controls, not re-tested: aggregates (G13), rollups (ROLLUPS-S1), linked reads (G16), grouped reports and CSV export (REPORTS-1-s1), open-item detail and statements (X38), line fill (X29), attachments (DOCS-1), ledger reports (LEDGER-REPORTS-1), credit, workflow reads (WORKFLOW-1), calendar, booking availability, time entries, threads, addresses.
- Declared exception to invariant 1 (A sees "mirror pending/posted in Company B" for a document A addressed to B) belongs to ME-6 and is not built here.
- Saved views are not company data: their criteria re-run through the list gateway (claim 2).
- Both walk PostgreSQL files go to postgres-64 (270 s -> 380 s of 480 s); records file 44 s locally, estimate 100 s.

## Controls (`test/evidence/ME-2a.expected-red.json`, all reproduced locally: 4/4 red and restored)
- `me2a-company-may-scope` -> claim 1 (a scoped membership permitted in every company).
- `me2a-company-may-revoked-membership` -> claim 1 (revoked membership still permits).
- `me2a-record-read-company-predicate` -> claim 2, MR-1 (`(... = ANY($n) OR true)`, bound `$n` kept referenced): kills get, list, list search, search/resolve and assistant.
- `me2a-unscoped-company-operand` -> claim 3 (pa reads "Walk company B").
- Claim 4's map is checked against every named control's kills; claim 5 rides the unchanged suites.

## Gates
- typecheck, eslint (changed files), prettier (whole tree): green. `regen-shared`: hygiene and CLASSIFIED regenerated, nothing else stale.
- PostgreSQL (sandbox recipe): `company-access-walk` 5/5, `company-access-walk-records` 8/8 (44 s), `ledger-report-reads` 8/8 (the admitted anchor form), `current-policy` green.
- Schema snapshot regenerated locally: gains `company_may` (function + owner EXECUTE) only; a local collation swap of two `attest_booking_approval` overloads was not taken. Fresh-tenant replay snapshot unchanged.
- test:unit: 1458 tests; 21 first-run failures were all `git show <old SHA>` in a shallow clone, 208/208 green after unshallowing. rental-customize-discovery green, every compile step under the unchanged 90 s (no compiler or customization code changed, so discovery 48/49/50 are unaffected).
- Full CI: pending (rides a train). No PR opened.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/company-access-walk-records.test.ts` — 8 pass.
2. `node test/helpers/expected-red.mjs run --manifest test/evidence/ME-2a.expected-red.json` — 4 expected reds reproduced and restored.
3. `node --import tsx --test test/architecture/company-access-walk.test.ts` — 4 pass; add a method to `SemanticQueryGateway` and it fails by name.

## Filed (non-blocking, one line each)
- `platform.staff_record_link_state` (0125:106) checks no permission (tenant-shared target; called only for rows the gateway returned): give it a read check via `company_may`.
- `time_entries_for_record` / `work_log_for_record` (0133:398, 0134:304) trust the caller's permission id; derive it in SQL.
- `time_my_open_entries` (0133:372) keeps listing own entries after the company membership is revoked.
- `staff_review_choices` (0092) applies LIMIT 64 before the per-company filter (a weak volume signal across companies).
- Board, map, timeline and calendar pages lower through the same read predicate but have no dedicated walk case.
- Commit `adc2c111` (first) carries a wrong Claude-Session trailer; never rewritten (no force-push).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ME-2a","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"b6f75036f28c4953a0896684d32cfc4fedc89eed","changedPaths":["db/migrations/0141_company_may.sql","db/schema.snapshot.json","packages/runtime/src/semantic-query-gateway.ts","test/architecture/company-access-walk.test.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/ME-2a.expected-red.json","test/postgres/company-access-walk-records.test.ts","test/postgres/company-access-walk.test.ts"],"symbols":[{"path":"packages/runtime/src/semantic-query-gateway.ts","name":"unscopedCompanyOperandAdmitted"}]}
```
