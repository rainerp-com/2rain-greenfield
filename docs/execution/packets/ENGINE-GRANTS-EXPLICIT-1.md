# ENGINE-GRANTS-EXPLICIT-1 — Admin's "all" carries no intercompany or bank authority

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50594610357
Branch `packet/ENGINE-GRANTS-EXPLICIT-1` from `claude/fix-245` at `b8c587ad3`. Tier: Critical (grants). Migration 0201 (provisional; integration renumbers). Stops: none.

## Today, gap, slice (≤ 20 lines)

- Today: `staff_selected_grants` (0197:244-286) leaves out of "all" every permission guarding an operation whose capability has `explicit_only` rows. Only stock setup was flagged (0193:240). The intercompany rows (0192:33-38) and the bank rows (0199:1238-1246), mirrored in `capability-engine-grants.ts`, were not.
- Gap: so the shipped Admin (`builder.ts:454`, `'all'`) and every "all" role received `bookkeeping_intercompany_post/reverse`, `bookkeeping_bank_deposit/reconcile/unreconcile`, and with them the engine grants `intercompany_post`, `bank_deposit`, `bank_reconcile` and `bank_unreconcile`. learn-guide and the page budget had been bent to copy those grants (9ce80f936 and earlier).
- Slice: a new migration 0201 flags the 11 rows (intercompany 3, bank 8), each family checked by row count. The mirror and the executors carry the flag (`explicitRoleOnly`). Recognition rows stay as they are (DEFERRED-REVENUE-1 ruling 8). 0192/0199 are not edited.
- Follow-ups (filed, not built): see "Not verified / follow-ups".

## Claims

1. A person holding exactly the published catalog's Admin row is refused each of the ten actions through the operation gateway, with no entry, intercompany transaction, deposit, reconciliation or event, grant, or SUCCEEDED invocation written. The test first checks that the Admin row equals the "all" selection and holds none of the 9 permissions.
2. A role naming `bookkeeping_intercompany_post` (plus company read) posts, one entry in each company, and is refused reverse and all eight bank steps. A role naming `bookkeeping_bank_reconcile` makes a statement and discards it. It gets past both permission checks on match, line post and complete (the ledger then refuses on the facts), and is refused deposit, deposit void, reopen and both intercompany actions.
3. The owner seat (`staff_owner_seat_sync`) holds all 9 permissions and posts intercompany and deposits.
4. A role published before 0201 loses nothing it named. For every array role in the design, each of the 5 permissions alone, all five, and each with company read, `staff_selected_grants` gives byte-identical grants with the 11 flags restored to false (rolled back). Before 0201, "all" carried all 9.
5. Local demo: the full role withholds every `explicitRoleOnly` permission through the flag. That replaces the two intercompany/bank regexes in `localDemoRoleBindings`: for the first-party release the set is identical, the same 5 app permissions, checked by script. The manager (the owner's stand-in) keeps intercompany/bank as before. It withholds only `localDemoOwnerWithheld` (stock setup, unchanged). `ledger-intercompany-gateway`'s "owner only" check passes unchanged.
6. learn-guide and page-budget are restored to their state before 4d1288ed5/4754e6419. learn-guide also asserts Admin's row has none of the 9. learn-tour's Admin guide count goes from 67/189 to 57/179, and the test asserts the ten tasks are absent (the same move OWNER-SEAT-1 made for stock).

## Every place that expands "all"

- `db/migrations/0197_booking_resource_plan.sql:244-286` `staff_selected_grants`: the rule. Fixed by data (0201).
- `0192_staff_owner_seat.sql:104` `staff_role_catalog`: goes through the rule. So do its readers: `0118:144` (assign), `0118:218` (sign-in role choices), `0118:289` (decision receipt) and `0195:135` (narrowing).
- `0192:124` `staff_owner_seat_sync`: names every permission, so it holds all ten (intended).
- `packages/customization/src/learn-guide.ts:205-252` `staffRoleGrants` (reviewer/role guide): uses `explicitOnlyPermissions` (`:226`). Fixed by the mirror.
- `customization-service.ts:486` (undelegable check, Builder/AI drafts) and `:2923` (composer holder-loss counts): read stored grants, no "all" expansion.
- `staff-role-selection.ts:284` and `apply/staff-role.ts:67`: refuse to edit an "all" role; the AI staff-role kind (`ai-draft-kinds.ts:545`) never offers "all".
- `composed-application-runtime.ts:1226-1266`: demo roles, see claim 5.
- Display only: `render.ts:2383`, `:2906` and `:3127` say "all permissions" in composer review text. That is accurate for billing; for a staff role's "all" it now omits explicit-only items (follow-up).
- `canonical-model/src/line-totals.ts:2646`: a header-read check treats "all" as holding every read. Explicit-only permissions are operation permissions, so there is no effect today.

## Gates (this lane, Node 22.23.5 in sandbox; repo pin 22.22.2 not installed)

- typecheck: 0 errors. eslint and prettier on touched files: clean. `regen-shared --check`: current.
- PostgreSQL, sandbox: engine-grants-explicit 6/6; staff-owner-seat-boundaries 2/2 (parity: table = factories = mirror); learn-guide 1/1; bank-reconciliation-product 6/6; stock-account-setup 2/2; page-budget 1/1; ledger-intercompany-gateway 7/7 (inside the control run); staff-published-assignment 3/3; resource-allocation 16/16; staff-owner-seat-journey 1/1; staff-stock-planning 2/2; ledger-intercompany 11/11; bank-reconciliation 21/21.
- Unit: learn-tour 8/8, learn-guide 9/9, report-field-bindings 4/4, staff-role-selection 10/10, resource-allocation 23/23, purchasing-definition 57/57. Architecture: test-reachability 23/23, expected-red-live-target 13/13, `expected-red validate` OK.
- Environmental failures, the same on base `b8c587ad3`: test-lock-observability and repository-hygiene matrix-lock cases (the sandbox runs as root).

## Controls (run red, restored)

- `intercompany-explicit-only`: 0201's intercompany UPDATE sets false, so "Admin received intercompany authority through "all"". 1 killed.
- `bank-explicit-only`: 0201's bank UPDATE sets false, so "Admin received bank authority through "all"". 1 killed.
- Re-pointed `intercompany-2-wider-grant` (its regex is gone) at the post executor's `explicitRoleOnly`. 1 killed. Both new controls are pinned unclassified (DO-block UPDATE) after a hand check that nothing later rewrites the rows.

## Test it yourself

1. Install the sandbox PostgreSQL (brief), then run `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/engine-grants-explicit.test.ts`. Expect 6 passing.
2. Open the local demo as the default person and open `/?guide=admin`. Admin's guide opens and lists no intercompany or bank Task. As the manager (owner), the company page still offers both.

## Not verified / follow-ups

- Someone assigned an "all" role under the old rule keeps stored grants. Narrowing (0195:133) touches only array roles. Pre-tenant (ADR-0066), so no such holder exists. If one ever did, the fix is a narrowing of "all" roles.
- Composer text "all permissions" (`render.ts:3127`) should say "except owner-only steps".
- The demo full role still holds Overbook: booking operations are not registered capabilities. This predates this packet, and resource-allocation relies on it.
- Full CI was not run (no dispatch). The repo-pin Node 22.22.2 was not used.

## Decisions

- The demo manager keeps intercompany/bank (owner stand-in; `ledger-intercompany-gateway` pins that). A new `localDemoOwnerWithheld` flag on stock setup keeps the manager's grants identical.
- Naming roles in the test also name company read, so the gateway can address the company record. That read is not one of the ten.
- Migration 0201 uses two checked UPDATEs, one per family, so each family has its own control.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ENGINE-GRANTS-EXPLICIT-1","base":"b8c587ad38a7f4c29eb18e35db430eeaa8298780","head":"093d9531cde2449a31513a20f523e5b656a0fb93","changedPaths":["db/migrations/0201_explicit_intercompany_bank_grants.sql","packages/canonical-model/src/capability-engine-grants.ts","packages/postgres-provider/src/capability-operation-executor-factory.ts","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/ledger-capability-executor.ts","test/architecture/expected-red-live-target.test.ts","test/evidence/ENGINE-GRANTS-EXPLICIT-1.expected-red.json","test/evidence/intercompany-2.expected-red.json","test/performance/page-budget.test.ts","test/postgres/engine-grants-explicit.test.ts","test/postgres/learn-guide.test.ts","test/unit/learn-tour.test.ts"],"symbols":[]}
```
