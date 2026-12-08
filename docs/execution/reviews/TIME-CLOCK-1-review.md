**FIX** — two numbered production items, both small and neither a silent hours harm; everything else is evidence or nit. Read-only: nothing was edited, run or checked out. I did not read the Customize apply/upgrade-replay code, the two unit test files, or the design note beyond §5.1, §6.3 and the confirm read.

## Production defects

1. **"See … time" alone reads the whole record.** `packages/customization/src/time-clock.ts:463-479` mints `<own>_time_entries` as a copy of the record's get, with all its selections, under the new permission only. The query gateway authorizes just that permission (`packages/runtime/src/semantic-query-gateway.ts:1305-1308`; dependent permissions are checked only for the progress read model, `:1509-1524`). `time_entries_for_record` likewise checks only the passed permission (`db/migrations/0132_time_entries.sql:399`).
   - Scenario: an owner grants a payroll role "See Repair order time" but not Repair order read. That role calls the query and gets every selected Repair order field for its company.
   - Fix: also require the binding's `recordReadPermission` (in the read model or in SQL), or strip the copied selections. No test grants `_time_entries` without `_read`.

2. **Receipt replay answers before the policy and permission steps, unlike `booking_apply`.** Booking's order in `0126_booking_exact_sets.sql` is key lock (:69), policy epoch and version (:80-81), permissions (:82-84), then receipt lookup (:101). `time_apply` does key lock (`0132:262`), receipt lookup (`:263-267`), then policy (`:281`) and permissions (`:283-286`).
   - Scenario: Ana's clock-in permission is revoked; a same-key retry sent straight to `platform.time_apply` still returns her earlier result under a stale policy version.
   - Impact is low: it returns only the caller's own prior result and writes nothing, and the gateway has already checked on the Task path. It is still a departure from your ruling; move the lookup after the checks on the non-own path, or rule that it stays.

## Harms you asked about: none found

- **Client time:** closed key list per command (`0132:248-258`); the executor passes arguments through and SQL refuses. Start and end are `time_now()` truncated to seconds, clamped to never precede the person's last end or the entry's start.
- **Double clock-in race:** one `FOR UPDATE` row per person before the open-entry checks, under enforced read committed (`0132:214, 292-301`). C2 uses two records and two connections.
- **Wrong or foreign entry closed:** the head is re-read under the person's lock and checked for principal, block, entity, record (Task path), open state and revision (`0132:317-324`). Not-found and not-yours give the same answer.
- **Company the person cannot see:** clock-in takes the company from the record row under `FOR SHARE` and checks both the operation and record-read permissions there (`0132:273-286`). `time_holds` matches `booking_require_permission` predicate for predicate.
- **Own clock-out as a bypass:** no. The entry must be the caller's own, the operation is picked in SQL from the pinned catalog by the entry's block, the only writes are the close revision, the head update, a ≤200-character note and the trust rows, and the reply holds entry fields plus the caller's display name. Release, fence, actor envelope, human-only, policy epoch and the platform boundary permission are all still asked. There is no change to `authorizeOperation`.
- **Double tap:** the Task path replays the first receipt (C10, two connections). The indicator form sends no key, so a second tap finds the entry closed and says "already clocked out"; one write.
- **Edit versus revise:** update, delete and truncate on revisions and receipts raise; heads and people cannot be deleted.
- **Viewer value:** read per render from the trusted principal; task sessions are keyed by principal (`apps/web/src/surface-composition.ts:2410-2417`).
- **Rungs:** 103 and 104 are registered in the rung tables, so the reader maximum moves with them; the unit test asserts both compiled floors.
- **Pooled connections:** `withTrustedRequestTransaction` leaves any held read snapshot first; the indicator read runs after the page's snapshot ends.
- **Mechanical:**
  - Migration 0132 is contiguous: main is still the base `4588d4711`, ending at 0130.
  - Shard 69 is wired in `ci.yml`, `run-matrix.sh`, `package.json`, the producers and three architecture tests.
  - `test:unit` order equals the producers list (108 files).
  - No "CI tier: pending" line.
  - Test UUIDs are `randomUUID()` or `00000000-0000-4000-8000-00000000000N`.

## Evidence defects (not production)

- **C4 and C14 are outside the manifest.** They are the only controls for the company boundary on the Time read and for the indicator showing only one's own entries. They were certified once by committed probes (`f909da850`, `28e83f375`) and nothing re-checks them. The record says the runner did not kill them when selected alone and also failed A1 over the whole file; the probe diffs do not explain that, and I have no cause to offer.
- **C4 calls the SQL function directly**, not the serving path.
- **"CI tier: full" points at a red run.** Quality was cancelled at its time limit, gitleaks is red on another packet's history, and the gate is red as a result. The record says so and owes a re-run.
- **The 19 manifest controls check out.** Every anchor is present verbatim in the tip and unique where it must be, and each mutation flips the asserted message. A4 is honoured: C7 and C24 assert the codes, C2 uses two records, C26 a two-company actor, C23 a release stripped past the compiler, C20 the serving runtime.
- **C11's first mutation dies on the table CHECK**, not on a negative duration reaching a row; acceptable.

## Nits

- `0132:58-59` and `surface-composition.ts` `timeClockValue`: "open here" keys on `record_id` without the entity. Clients choose record IDs, so a Repair order and a Delivery can share one. Harmless under `refuse`; fix before `allow`.
- `packages/postgres-provider/src/time-clock.ts:317`: takes `company[0]` from an array scope, so a two-company API caller can get an empty list for a record in the second company. The web passes one company.
- `0132:227-231`: if a block's clock-out operation is ever retired, an open clock cannot be closed and the person cannot clock in anywhere until slice 2. Visible, not silent.
- A person with no membership at all fails the boundary permission and cannot stop their clock.
- `surface-composition.ts` `withTimeClockIndicator`: a crafted `?timeClockOutcome=clockedOut` link shows "X clocked out." with nothing done.
- `apps/web/src/app-server.ts:717-727`: the redirect goes to `/`, dropping the page the person was on.
- `0132:323`: an `entryRevision` above the integer range raises an uncaught error (500) instead of a refusal.
- Record pages read the viewer's clock twice (T7 and the indicator), so "one read per page load" is not true there.
- Every GET on a release with a time block parses the whole storage payload in `time_my_open_entries`.
- A rules-only release (the Customize form allows one) raises no floor, where `accountLinkTarget` has a model floor. I did not check how an older reader treats it; it is harmless without a block.
- `time_my_open_entries` and `time_entries_for_record` join calendar versions without the tenant; the key is `(calendar_id, version)`, so no rows double.
- `titleOf` shows the record's first plain-text value, which may not be its name.

## What the renumber must touch

- **Migration:** the file name `db/migrations/0132_time_entries.sql`, the `file` field of all 19 manifest entries, and the record's text. The schema snapshot holds no migration number.
- **Counts:** `CLASSIFIED = 629` in `expected-red-live-target.test.ts` and `expectedTableCount: 237` in the tenant-completeness manifest; both must be recomputed against whatever else lands.
- **Rungs:** the two constants in `packages/canonical-model/src/time-clock.ts:33,39`, the "rung 103" comment in `document-posting-engines.ts:71`, and the record. Tests use the constants.
- **Shard 69, if it moves:**
  - `ci.yml`: the comment, the matrix entry and the step.
  - `run-matrix.sh`.
  - `package.json`: `test`, `test:postgres` and `test:postgres:69`.
  - `reachability-producers.ts`.
  - `repository-hygiene.test.ts`.
  - `test-lock-observability.test.ts`.
  - `test-reachability.test.ts`: the comment and the reserved set.
  - The `// postgres-suite: postgres-69` header in `test/postgres/time-clock.test.ts`.
