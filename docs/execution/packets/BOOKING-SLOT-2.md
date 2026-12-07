# BOOKING-SLOT-2 — hand a unit over, take it back, change its hours, block it

Status: INTEGRATED
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47766565947

Tier Critical (booking writes, a minted permission). Base `origin/main` `6fdb944ee` (was `e33ba4ef1`); branch `packet/BOOKING-SLOT-2`, no PR. Design `docs/design-notes/BOOKING-SLOT.md` §3.2-3.3, §4, §10 (C3, C14, C16, slice-2 rows); reviews `BOOKING-SLOT-design-read.md`, `-design-confirm.md`. No migration, no new rung, one new shard, postgres-64 (`booking-slot-tracked`, estimate 200 s; postgres-60 stays at 310 s of 480). Stops: none.

## Claims
1. `declareBookingSlot` now records `booking.slot/v3`: `fulfilment` scheduled or tracked, `maxBackdateDays` 0-31, and Change hours (`changeInterval`) on every new role. v1/v2 roles replay to their own bytes and revisions (existing replay tests green).
2. A tracked role adds Hand over (`start`) and Return on `booking.fulfilment/v1`, under the owner's edit permission, naming the owner's steward permission `<own>_booking_steward`. The first tracked role mints it as a `transition` on the owner; later tracked roles check it by meaning and mint nothing (C3 slice 2).
3. Every operation except Hold needs a person's confirmation (`humanRequired`), each hand-over and return included (owner ruling).
4. A late hand-over or return is bounded: every operation carries the role's days, and the engine refuses anything earlier (`booking.effectiveTimeOutsideBound`) or later than now without a reason (`booking.backdateReasonRequired`) (P).
5. Billing from possession: a tracked role passes `serviceUseProvider(BOOKING_USAGE_BINDING).subjectProblem`, a scheduled one is `booking.trackedSlotRequired` (U). After Start and Return, the owner's `<own>_bookings` read decodes to one `actual` engagement for the slot, with one leg from hand-over to return (P).
6. Record page: Hand over shows only when the booking is confirmed, Return only when handed over, and Cancel hides while the unit is out. Unit fulfilment commands are never bare page buttons (P, control).
7. A block can be put on a member-built resource. A second role does not copy it, and it stays retirable (C14). Audit S12b is now accepted (test D and the gaps table).
8. Party as a resource mints `custom_booking_<hex>` IDs bound by `customPermissionBindings`, and compiles (C16).
9. Class bridge: a class declared on a type a role books by named record is refused with "{X} is booked by named record; …" and the operation ID. Upgrade replay reads the ID at the end of that sentence.
10. Three new refusal sentences under `CUSTOMIZE_BOOKING_SLOT_CONFLICT`: `stewardMismatch`, `stewardTaken`, `stewardChanged`. Preview and web refusal sentences cover hand-over and return.

## Decisions
- Slot retirement is not in this slice: no member retires a role, so no block anchor can be dropped. C5, C6 and C9 are owed (below).
- Every drafted role is v3. The A1 oracle now also expects Change hours, written as the golden's Confirm with only its verb, ID and label changed. Three slice-1 test helpers rebuild a v1 patch without `changeInterval`. Booking-op counts 3→4, 9→12.
- On the page, Start and Return happen at the moment they are pressed, with an optional note. Recording an earlier time goes through the operation's `effectiveAt` (assistant or API) for now.
- The steward's `maxCorrectionAgeDays` defaults to 31. Nothing uses it until correctActuals lands.
- Audit S06: Equipment Status is now required, because a block only offers required choice fields.
- Bridge edits: `surface-contract.ts` also skips unit `booking.fulfilment/v1`. BOOKING-SLOT-1's control `booking-slot-no-bare-unit-buttons` is re-pointed at the widened text (same mutation).
- Hard rules held: no new DB lookups or transactions; no record-ID lookup added.

## Controls (`test/evidence/BOOKING-SLOT-2.expected-red.json`, 11)
On CI (evidence.yml, head `72b69c79d`): https://github.com/rainerp-com/2rain-greenfield/actions/runs/47743535543. Every control job was green, i.e. killed as declared and restored, plus the re-pointed slice-1 control: `booking-slot-steward-transition` (C3), `booking-slot-block-not-copied` (C14), `booking-slot-party-stem` (C16), `booking-slot-backdate-carried`, `booking-slot-person-confirms-handover`, `booking-slot-steward-required`, `booking-slot-steward-taken`, `booking-slot-steward-changed`, `booking-slot-class-bridge`, `booking-slot-no-bare-handover` (P). The nine unit controls were also reproduced locally. CLASSIFIED did not change (`expected-red-live-target` green).

## Gates
- Full CI on `72b69c79d` (final code; only this record follows): the run on line 4, green.
- Files (evidence.yml): https://github.com/rainerp-com/2rain-greenfield/actions/runs/47743532735, green for P `booking-slot-tracked`, P `booking-slot-customize`, U `booking-slot-tracked`, `customization-booking-slot` and `rental-customize-discovery`.
- Local: tsc, eslint, prettier clean; full unit suite 1167/1167. Architecture: `expected-red-live-target`, `test-reachability` and `repository-hygiene` green, except the lock-deadline test, which fails here because the sandbox runs as root, as other cloud lanes have recorded. `check-expected-red.sh` validates. No PostgreSQL locally (no Docker), so P ran on CI. Schema snapshots unchanged (no migration).

## Test it yourself
1. `node --import tsx --test test/unit/booking-slot-tracked.test.ts` (9 tests, about 1 min).
2. `corepack pnpm dev`, open Customize. Make "Equipment" (Name, Status Ready/Down, required) and "Rental order" (Name), both belonging to one company. Approve and Activate.
3. Ask: "Each rental order books one equipment unit; we record when it goes out and comes back, up to one day late." The preview says it adds Hold, Confirm, Cancel, Change hours, Hand over and Return; that a person confirms each hand-over and return; and that it can be recorded up to 1 day late. Approve and Activate.
4. Open an order: Hold Equipment, then Confirm. While the booked hours are running, Hand over Equipment appears. Press it and confirm; the page now offers only Return Equipment. Return it.
5. Ask: "A unit marked Down cannot be booked." Activate, set a unit to Down; holding it says it is marked unavailable.
6. Automated with Docker: `node --import tsx --test test/postgres/booking-slot-tracked.test.ts`.

## Fix round 1
Code SHA `be3e976a1`. Full CI (line 4) green; controls https://github.com/rainerp-com/2rain-greenfield/actions/runs/47752448944 green (11 incl. `booking-slot-zero-day-wording`). Commits `393223c84` (all items) and `be3e976a1` (control names its failure reason).
1. Preview for a 0-day role now says it can be recorded later the same day with a reason (`render.ts`); unit test and the control kill the old sentence; PostgreSQL 0-day test: same-day earlier with reason accepted, previous day `booking.effectiveTimeOutsideBound`, no reason `booking.backdateReasonRequired`. SQL unchanged.
2. Nit a: `test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json` (v2 patch rebuilt from the v1 fixture chain with Tasks and read, then frozen) and a replay test pinning its revision and authored digest.
3. Nit d: PostgreSQL test runs Change hours on a handed-over booking. Observed on CI: accepted, state stays `inUse`, but agreed and occupied hours move wholesale (start 16:00 to 17:00 UTC) while the unit is out; the actual use legs are unchanged. Engine not touched; see Owed.
4. Nit f: review refusal names the operation (handed over, returned, cancelled, changed).
5. Nit e: a scheduled role with `maxBackdateDays` above 0 is refused at authoring; unit test.
6. Nit h: shard 60 comment fixed.
7. Shard: `booking-slot-tracked` moved to `postgres-64` (ci.yml, package.json, run-matrix, hygiene, lock list, producers; reserved 62-63 in the gap rule).
8. Nit g and c: Owed below.

## Integration with main (after #211)
Merged `origin/main` and the #211 head `971f0d319` (X5-DOCGEN-1) into the packet; #211 then landed, and `origin/main` (`6fdb944ee`) was merged again with no tree change. No behaviour change. Conflicts, resolved as the union of both sides:
- `ci.yml` matrix and steps, `run-matrix.sh`, `package.json` `test` and `test:postgres` chains, the hygiene and lock-observability lists, reachability producers: shards 60 (main), 61 (X5 docgen-raise) and 64 (this packet) all present, in numeric order.
- `package.json` `test:unit`: both sides' new files, in the producer order (`booking-slot-tracked`, `booking-slot-ui`, `docgen-customize`).
- `RESERVED_POSTGRES_SHARDS` is now `postgres-55`, `postgres-62`, `postgres-63` (61 is X5, 64 is this packet); the gap-rule comment names them.
- Code files (`projections.ts`, `surface-composition.ts`, `booking-task.ts`, customization): git merged both sides' logic without conflict; nothing hand-edited.
Gates: typecheck, eslint, prettier, `test:unit` 1181 locally (the one red was the tree-frozen import control, green once committed). Full CI on `00bc88e9b` (same tree as the merge head): https://github.com/rainerp-com/2rain-greenfield/actions/runs/47766565947, green. An earlier run timed out at the 25-minute quality cap and its re-run mixed attempt evidence; the fresh dispatch is clean.

## Owed
- BLOCKS the Change hours page Task: guard moving the START of a handed-over booking (moving it later shows a false free gap in the diary; a second hand-over is refused `booking.capacityTaken`; no money effect); extending the end of a running rental must stay allowed; the Change hours test must then pin the outcome.
- Design drift: operation ID is `_change_interval`; a class member type that is also a named-unit resource is untested; the assistant route for an earlier time is untested.
- Killing tests for the steward-changed resource and active checks (only the action check is killed).
- Slot retirement with the anchor-retire refusal (C5), Cancel/Return kept after retirement and replay (C6), and no reuse of a retired role ID (C9).
- A page field for recording a hand-over or return at an earlier time (wall time in the business calendar, like T1).
- A Change hours Task on the page.
- `addBookingSlotTasks` for a v3 role on a page built before the role.
- Steward recovery (correctActuals, swap) as its own member.
- BILLING-BINDINGS 1b can now bind `bookingPossession` to a tracked role.
- A Critical read is owed when the range passes 400 lines (booking-slot.ts +315).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BOOKING-SLOT-2","base":"6fdb944ee9d4c64c78d4340fbee138269fd13612","head":"6e5de927fd6b4ff9486c9f7d867d7eeb0e076b89","changedPaths":[".github/workflows/ci.yml","apps/web/src/booking-task.ts","apps/web/src/surface-composition.ts","apps/web/src/surface-contract.ts","docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md","package.json","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/booking-class.ts","packages/customization/src/booking-slot.ts","packages/customization/src/render.ts","packages/customization/src/upgrade-replay.ts","scripts/run-matrix.sh","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/architecture/test-reachability.test.ts","test/evidence/BOOKING-SLOT-1.expected-red.json","test/evidence/BOOKING-SLOT-2.expected-red.json","test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json","test/helpers/reachability-producers.ts","test/postgres/booking-slot-tracked.test.ts","test/unit/booking-slot-tracked.test.ts","test/unit/booking-slot-ui.test.ts","test/unit/customization-booking-slot.test.ts","test/unit/customization-upgrade.test.ts","test/unit/rental-customize-discovery.test.ts"],"symbols":[{"path":"packages/customization/src/booking-slot.ts","name":"bookingSlotIdsV3"},{"path":"packages/customization/src/booking-slot.ts","name":"stewardPermissionId"},{"path":"packages/customization/src/booking-slot.ts","name":"bookingTaskIdsV3"},{"path":"packages/customization/src/booking-slot.ts","name":"stewardPermission"},{"path":"apps/web/src/booking-task.ts","name":"bookingVerbWords"}]}
```
