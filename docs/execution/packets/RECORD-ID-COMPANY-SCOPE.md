# RECORD-ID-COMPANY-SCOPE — a company-owned record ID names one record per tenant

Status: STOPPED — option (a) contradicts a tested contract: IDs repeat across companies of one tenant (AGENTS.md §3 STOP d). Critical · cloud lane from main 034651109 · source: X17-DISPATCH-S2 confirm note 3 · migration 0127 provisional (orchestrator renumbers) · no PR · do not merge.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47620626059

## Design

Company-owned tables key on (tenant, environment, company, record) (`packages/compiler/src/storage.ts:783-785`). A create takes a caller-chosen ID. Booking reads look a record up by ID alone. The live definitions are below. Each finds whichever twin comes first, or raises when a STRICT read sees two.
- Owner revision, STRICT: `booking_apply` 0126:110, `booking_apply_kit` 0126:383, `booking_apply_class` 0090:742 and `booking_record_set` 0088:1038. A twin raises or refuses every write on both jobs.
- `booking_endpoint` 0050:220/227 (company and parent read) and `booking_endpoint_tree` 0053:182: not STRICT, first row wins.
- Endpoint locks `booking_lock_endpoints` and `booking_lock_resource_endpoints` (0056:33, 0059:321/551) lock both twins.
- `booking_register_resource` 0059:560 reads the diary by (entity, record) with no company. The class company check is skipped for a tenant-shared owner (0090:721-723), so a class can bind the other company's unit.
- Booking platform state carries no company either: `booking_owner_cursors` is read by (entity, record) (0126:121), as are `booking_resources`. Also by ID alone: `booking_eligible` 0091:49/59, `booking_eval_block` 0090:26 and `booking_resource_window` 0110:107.
- Listed, not fixed (outside Booking, same root): `communication_check_records`/`communication_related` (0063:103/234), `template_content` (0069:168), `require_record_archivable(entity, record)` (0059:599, the archive guard; it has no company) and `ledger_company_live`/`tax_company_live` (0074:372, 0072:212). The last two read the company master, which is keyed by ID anyway.

Choice: (a). Refuse at create an ID already used for that table by another company of the tenant. (b) would add a company to every read above and to the owner-cursor and diary identities, which is a large surface across ten functions and two tables, and it leaves 0063, 0069 and the archive guard open. (a) closes them all with one check.
- Create paths: every governed create of a company-owned record already calls `north_star_internal.record_creations`. That covers the interpreter create, stock count, settlement, open items, inventory companions and 0117 hosted cards, and the fail-closed census `test/architecture/record-creation-writers.test.ts` enforces it. That one function now claims (tenant, environment, table, ID) in `platform.record_id_claims` and refuses an ID another company holds there.
- Import and replay create no records outside those writers. Seeds, projections, period-lock rows and custody rows take no caller-chosen ID, so they make no claim.
- Existing duplicates (pre-tenant, ADR-0066): the migration refuses with "record ID … is stored in more than one company of tenant … re-baseline or remove the twin". Otherwise it backfills claims for every stored company-owned row. The claim's primary key serializes two companies racing for one ID: under READ COMMITTED the loser is refused, under REPEATABLE READ it fails serialization.
- The refusal is SQLSTATE 23505, which the interpreter reports as `MODULE_UNIQUE_VIOLATION`. That changes which IDs a company may choose: see Why stopped.

## Why stopped
Full CI at adc95b446 failed in 5 PostgreSQL shards (24, 43, 50, 51, 52). Every failure is the new `MODULE_UNIQUE_VIOLATION` on a governed create that repeats another company's ID on purpose. These tests pin same-ID-across-companies as supported behaviour:
- `dispatch-window.test.ts:520` "equal resource IDs in two companies have independent diaries and block status" (Booking itself, X20).
- `x30-approval-validation.test.ts` (6) and `x30-approval-block.test.ts` (3), e.g. "an approved move validates its own company date when record IDs match", "a replayed edit is not disclosed across a reused ID" and "matching header and line IDs keep company images … separate".
- `staff-company-memberships.test.ts` "each company decides its own order when purchase order IDs collide", and `customer-link-views.test.ts` "one named contact reads one published version".

So company-scoped IDs are a deliberate, multi-packet contract (X20, X30, staff decisions, customer links), not an accident. Turning them tenant-unique is a product decision. Choices for the owner or orchestrator:
- (a) Keep this branch's rule: IDs are tenant-unique per type. Rewrite those tests to expect refusal and plant twins directly. Imports from per-company systems would then fail on colliding IDs.
- (b) Keep company-scoped IDs. Make every Booking ID-only read and the owner-cursor and diary identities company-aware. X20 already keys diaries per company (`booking_register_resource` conflicts on company_id). The surface is larger, and 0063, 0069 and the archive guard need the same treatment.

## Claims (as built on this branch; valid only under ruling (a))

1. A job ID stored in one company cannot be created in another company of the tenant (23505). The job's diary keeps moving: hold, cancel, hold.
2. A unit ID another company holds cannot be created. Adding the unit to a tenant-shared class binds only company1's unit.
3. The migration refuses a stored twin and claims every stored row (90 of 90). A fresh ID, the owner's own ID and another tenant's still claim.

## Decisions
- Claims are keyed by physical table, not record type. The table is 1:1 with the type and is what the ID-only reads scan.
- The test installs the Booking fixture before 0127 with the compiler's company key, so the migration meets stored rows. A planted twin first shows the harm is real (`booking.endpointUnavailable`).
- `workflow-consumer.test.ts` "Review with the same ID": the governed create is now asserted refused. The ambiguity defense stays covered by a twin inserted directly.
- The new file joins postgres-52 (45 s estimate). `record-id-stored-twin` is a one-shot DO check, pinned unclassified. CLASSIFIED 575 → 577.

## Controls
- `record-id-claim-job` (drops the other-company predicate) → kills "a job ID another company holds was created" (claim 1).
- `record-id-claim-unit` (drops the refusal) → kills "a unit ID another company holds was created" (claim 2).
- `record-id-stored-twin` (drops the migration's twin refusal) → kills "a stored twin passed the migration" (claim 3).

## Gates
- Code tip adc95b446. Full CI red: https://github.com/rainerp-com/2rain-greenfield/actions/runs/47620626059 (shards 24, 43, 50, 51, 52 plus reachability and the gate; causes above).
- [Files run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47620624357) at adc95b446: record-id-company-scope, workflow-consumer and workflow-record-created-occurrences all green.
- [Controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47616943999) at 3b2dcc5ad (the migration and new test are unchanged since): all three killed with the declared reason and restored green.
- [Snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/47616945883) at 3b2dcc5ad: db/schema.snapshot.json and the fresh-tenant replay snapshot are both IDENTICAL to the committed files.
- Local: tsc, eslint, prettier and unit (1008/0) pass. Expected-red validate OK. Preflight's lock-observability step fails only because the sandbox runs as root (as noted on X17-S3). Its records step needed this record.

## Owed
- X17-DISPATCH-S2 `test/postgres/my-jobs.test.ts:102-106` creates a company A job with a company B job's ID. Whichever of the two lands second must expect that create to be refused (23505) and plant the twin directly, as workflow-consumer now does.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "RECORD-ID-COMPANY-SCOPE",
  "base": "034651109402458fb37822325948256ceb9a3916",
  "head": "adc95b446a21183e4f2f1bebd7ba89c97dba0973",
  "changedPaths": [
    "db/migrations/0127_record_id_company_scope.sql",
    "db/schema.snapshot.json",
    "docs/execution/packets/RECORD-ID-COMPANY-SCOPE.md",
    "test/architecture/expected-red-live-target.test.ts",
    "test/architecture/tenant-completeness.manifest.json",
    "test/evidence/RECORD-ID-COMPANY-SCOPE.expected-red.json",
    "test/postgres/record-id-company-scope.test.ts",
    "test/postgres/workflow-consumer.test.ts"
  ],
  "symbols": []
}
```
