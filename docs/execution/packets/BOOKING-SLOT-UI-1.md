# BOOKING-SLOT-UI-1 — Hold, Confirm and Cancel a unit from the record page

Status: INTEGRATED
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47729308253

Tier Critical (migration `0128`, a minted read permission). Design `docs/design-notes/BOOKING-SLOT-UI.md` (amended 3: §3.2.2, §8 round 3, §9 record the orchestrator's option-A ruling). Slice 1 only. Base `origin/main` `79fdcdac3`; nothing newer on main at the final check. Stops taken: none (the narrowed STOP did not arise: `<own>_bookings` keeps one definition, `booking_owner_usage` is untouched). Reader rungs: 89 (composition floor), 90 (bookings-read floor).

## Claims

1. Live answer: migration `0128` adds `platform.booking_owner_live(release, fence, query_id, record_id)`, the same `booking_usage_owner` check and `booking_usage_terms` as full mode, answering `booking.ownerLive/v1` (`asOf, ownerRef, ownerScope, zone, bookings[]`): the owner's live bookings (the `booking_live_owner_slot` predicate), each the plain terms plus `resourceId` (under the person's resource read grant) and `deadline`; no cursor, no history, no `operation`. Selected only by `usage: {live: true}` (strict branch in `booking-owner-usage.ts`).
2. Full mode unchanged: `booking_owner_usage`, `booking_usage_terms` and `booking.ownerUsage/v1` keep their source and shape; a missing, empty or zero-length window refuses as before; `{live: true, from}` and `{live: false}` refuse.
3. Customize (`booking.slot/v2`): a role records its Task IDs and the owner's `<own>_bookings`; the first role mints the read (own permission "See {Owner} bookings", distinct from the owner read), a later one checks it by the NOTE 2 list. A Customize-built owner page gets Hold, Confirm, Cancel (§3.1 table); a first-party owner gets none. A recorded `booking.slot/v1` chain replays to the digest generated on base `79fdcdac3` (fixture `test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json`); `addBookingSlotTasks` (`booking.slotTasks/v1`) adds exactly the missing Tasks.
4. Task block, generic: T1 interval input (wall times in the business calendar, zone named, a repeated time asks "Which 02:30?", never guessed); T3 booking values read once per page from the live answer, unavailable (never null) when unreadable, with a sentence per cause; T6 plain sentences, marked ones return to "1 · Enter details" with the hours kept under new request keys; other refusals keep "Retry same request".
5. Confirm and Cancel review the booking pinned at open ("Excavator U-7 · … · held until 10:15") and refuse to render without the unit's title; "the hold ran out" is decided from the pinned deadline, no history read; `booking.endpointUnavailable` has its own Confirm/Cancel sentence.
6. A placed button's booking condition is resolved by the page's resolver (C5). A busy record (600 past bookings; 4,100 history rows) still offers Confirm and Cancel (C9).

## Decisions

- `booking_usage_terms` is not replaced: the live function completes the terms itself, so full mode stays byte-identical (ruling) — the note's "0133 replaces the terms function" plan is superseded.
- The live answer carries `zone` (the tenant calendar), needed for T1 and the review; recorded in note §3.2.2.
- Booking sentences live in `apps/web/src/booking-task.ts` (`BOOKING_REFUSALS`, `returnsToEntry` marks), not `message-catalog.ts`: ADR-0048 forbids interpolated catalog sentences.
- Any page with a presentation and neither context nor progression now shows its record Tasks as buttons (before: only through a placed popup). This also shows BILLING-BINDINGS-1A's Generate charges Task on its page; the popup still works.
- `addBookingSlotTasks` drafter: dated exception (`DRAFTER_EXCEPTIONS`, slice 3, with the role targets).
- T3 admitted only in a record Task's conditions and step bindings; compiler requires an active slot of the page's type and exactly one bookings read on it.
- PostgreSQL: `booking-slot-ui.test.ts` in shard 58 (260 s; 460/480), `booking-slot-ui-tasks.test.ts` in new shard 59 (290 s; first run 279 s).

## Controls

`test/evidence/BOOKING-SLOT-UI-1.expected-red.json` (10, two added in fix round 1; 8 original): `booking-live-owner-check` (ruling: drop the owner/permission refusal in `booking_owner_live` → live shape test red), `booking-confirm-pinned-revision` (S3), `booking-read-own-permission` (S4), `booking-interval-no-silent-offset` (S6), `booking-review-needs-unit` (S9), `booking-unreadable-is-unavailable` (S10), `booking-placed-button-resolves` (C5), `booking-busy-record-live-read` (C9). Regression only: windowed read byte-identical, C7, A1, A4, A7, A10, lifecycle both orders. CLASSIFIED 589 → 590.
Expected-red controls on CI: https://github.com/rainerp-com/2rain-greenfield/actions/runs/47686059490 (evidence.yml, head `299035f2c`): each of the eight at 299035f2c1b0 killed with the declared reason and restored green (the run's per-control line: "1 declared kill(s) failed as declared ... restored green (1 passing)" is one test per control, not a count of controls).

## Gates

- Full CI on `54ebf950f` (final code; the record commit changes docs only): the run above, green. Earlier, on `299035f2c`: https://github.com/rainerp-com/2rain-greenfield/actions/runs/47686057381, green. First full (`ffed50afb`) red on CLASSIFIED (fixed) and one customization-fields browser timeout (purchase_order; passes locally in 4.7 min, green on every other recent run).
- Local: tsc, eslint, prettier, `check-expected-red.sh` validate; unit 1131 (the one dirty-tree artifact aside); architecture 362/368 before fixes, then the three fixed suites green (the three lease/lock tests fail as root here, as recorded by other cloud lanes); both PostgreSQL files and `booking-slot-customize` green with Docker; schema snapshot regenerated on the pinned image (fresh-tenant replay unchanged); `booking-live-owner-check` reproduced locally.
- Record gate: `scripts/check-records.sh` (named here after the confirming review; the record-claim head is the record commit carrying the `Packet:` trailer, as BILLING-BINDINGS-1A did).
- Screenshots (whole page, 1280 and 390): `docs/execution/screenshots/BOOKING-SLOT-UI-1/` — before Hold, Hold review, after Hold, busy record offering Cancel.

## Test it yourself

1. `corepack pnpm dev`, open Customize.
2. Make two record types: "Equipment" (Name, Status) and "Rental order" (Name, Customer), both belonging to one company. Approve and Activate.
3. Ask the drafter: "Each rental order books one equipment unit." The change says it adds Hold, Confirm and Cancel Equipment and a new permission "See Rental order bookings". Approve and Activate.
4. Add an Equipment "Excavator U-7". Open a Rental order: one button, "Hold Equipment" (with a lifecycle on the owner the page has a progression, so the Tasks sit in the Record actions menu, not as buttons).
5. Press it. Enter Start and End (the line under them names the business calendar's zone), choose Excavator U-7, Review, Confirm. The page now shows "Confirm Equipment" and "Cancel Equipment".
6. Press Confirm Equipment: the review shows "Excavator U-7 · start – end · held until …". Confirm. Then Cancel Equipment (a reason is optional); Hold Equipment comes back.
7. On a second order, hold U-7 for overlapping hours: "Excavator U-7 was taken for part of these hours …", back on the first step with your hours kept.
8. Automated: `node --import tsx --test test/unit/booking-slot-ui.test.ts`; with Docker the two `test/postgres/booking-slot-ui*.test.ts` files.

## Owed

- Until slice 3, booking is offered in every state of the owner; a rental setup must not go to a tenant before limitBookingStates lands.
- Slices 2-4 (T2, T4, Book, T5, state limits, assistant); check-3 N1 and N3 to slice 3.
- `addBookingSlotTasks` drafter targets (slice 3). BOOKING-SLOT.md `usageQueryId` default to `<own>_bookings` (owed on its branch).
- A Critical read is owed (migration, a new read permission); renumbered to `0129`, shards 59 and 60 at integration.

## Fix round 1 (review `reviews/BOOKING-SLOT-UI-1-review.md`, FIX small; code `54ebf950f`)

| Item | Answer |
| --- | --- |
| 1 S9 line unreached | Task-driver test `a person who cannot read the unit gets a refusal at Confirm and no confirm button` (shard 59 file; the person's unit read is revoked after the hold): prepare answers `data-booking-refusal`, no `preparedId`/confirm button. New control `booking-review-refusal-reaches-the-page` mutates `surface-composition.ts` `if (!error && reviewedBooking && 'refusal' in reviewedBooking)` to `false &&`; killed with the declared reason, restored: https://github.com/rainerp-com/2rain-greenfield/actions/runs/47692524451 |
| 2 v1 replay | Golden digest generated on base `79fdcdac3` from its own `draftBookingSlot` chain (fixture above); test `a booking.slot/v1 chain recorded on base 79fdcdac3 replays to the digest generated there` is green on the tip. Claim stands unsoftened. |
| 3 one role per Task | Compiler refuses a Task whose booking values name more than one role or not its first step's operation role ("a Task reads the bookings of one role, the role its first step books"); unit test with both shapes; control `booking-task-reads-one-role` killed and restored (same run). |
| 4 never at quote | Owed sentence recorded verbatim (Owed). |
| 5a/b/c wording | Controls line restated; step 4 names the Record actions menu; Decisions line says "any page with a presentation and neither context nor progression". |
| 5 C5 call sites | Placed-button test now also renders the page through `renderSurfaceRuntimeWithData` (call site `surface-runtime.ts:1359`: shown with no booking, gone once held). Not covered: the fragment-after-Task site (`:2655`) needs a Task submit that renders inline; fails closed, owed. |

Migration `0128` unchanged. Shard 59 estimate 290 to 310 s (one new world); shard 58 file untouched.

## Integration with main

Merged origin/main (`5b16fb51a`) into the packet branch, no behaviour change (code `849ce2c99`).

- Conflicts resolved as the union: `package.json` (`test:unit` order equals the reachability producer order: main's list plus `booking-slot-ui`), `expected-red-live-target` `CLASSIFIED` 599 (main 598 + this packet's 1), reachability producers and the shard-comment line.
- Migration renumbered: `0128_booking_owner_live.sql` is now `0129_booking_owner_live.sql` (main took `0128_customer_link_uploads`). It creates only `booking_live_resource` and `booking_owner_live` and uses nothing 0128 changed (contact upload tables), so no semantic conflict. References updated in tests, expected-red manifest, design note, review and this record. Schema snapshots checked by the evidence workflow (mode=snapshots, run 47721697398): `db/schema.snapshot.json` and the fresh-tenant replay snapshot are IDENTICAL to the committed files, so none were regenerated.
- Shards (budget 480 s): `booking-slot-ui` (260 s) moved to postgres-59 (with link-later 120 s) = 380 s; `booking-slot-ui-tasks` (310 s) alone in new postgres-60 = 310 s; postgres-58 is main's 440 s. Wired in ci.yml matrix and step, package.json script and both chains, run-matrix.sh, reachability producer, hygiene and lock-observability pins.
- Reader rungs 89 and 90 do not collide with main (highest used there is 86); nothing re-pointed.
- Local gates: tsc, eslint, prettier, unit 1148/1148, expected-red, hygiene, reachability and shard budget green; three lock-lease tests and the ephemeral-PostgreSQL tests fail only in this sandbox (root user, no local PostgreSQL). Full CI on code `849ce2c99` is green (CI tier line).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BOOKING-SLOT-UI-1","base":"5b16fb51a86521fb5547ecbe9d96999c45b70b38","head":"849ce2c9904e5c611378c3cd34ab3b39fc909b80","changedPaths":[".github/workflows/ci.yml","apps/web/src/booking-task.ts","apps/web/src/component-registry.ts","apps/web/src/customize-screen.ts","apps/web/src/surface-composition.ts","apps/web/src/surface-runtime.ts","db/migrations/0129_booking_owner_live.sql","db/schema.snapshot.json","docs/design-notes/BOOKING-SLOT-UI.md","docs/design-notes/LIST-FILTERS.md","docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md","docs/execution/packets/BOOKING-SLOT-UI-1.md","docs/execution/packets/BOOKING-SLOT-UI-DESIGN.md","docs/execution/packets/LIST-FILTERS-1.md","docs/execution/packets/LIST-FILTERS-DESIGN.md","docs/execution/reviews/BOOKING-SLOT-UI-1-confirm.md","docs/execution/reviews/BOOKING-SLOT-UI-1-review.md","docs/execution/reviews/BOOKING-SLOT-UI-design-check3.md","docs/execution/reviews/BOOKING-SLOT-UI-design-confirm.md","docs/execution/reviews/BOOKING-SLOT-UI-design-read.md","docs/execution/reviews/LIST-FILTERS-1-review.md","docs/execution/reviews/LIST-FILTERS-design-read.md","docs/execution/screenshots/BOOKING-SLOT-UI-1/1-before-hold-1280.png","docs/execution/screenshots/BOOKING-SLOT-UI-1/1-before-hold-390.png","docs/execution/screenshots/BOOKING-SLOT-UI-1/2-hold-review-1280.png","docs/execution/screenshots/BOOKING-SLOT-UI-1/2-hold-review-390.png","docs/execution/screenshots/BOOKING-SLOT-UI-1/3-after-hold-1280.png","docs/execution/screenshots/BOOKING-SLOT-UI-1/3-after-hold-390.png","docs/execution/screenshots/BOOKING-SLOT-UI-1/4-busy-record-cancel-1280.png","docs/execution/screenshots/BOOKING-SLOT-UI-1/4-busy-record-cancel-390.png","package.json","packages/canonical-model/src/booking-binding-schema.ts","packages/canonical-model/src/constants.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/canonical-model/src/surface-composition.ts","packages/canonical-model/src/surface-list.ts","packages/compiler/src/projections.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply.ts","packages/customization/src/apply/booking-slot.ts","packages/customization/src/apply/list-view.ts","packages/customization/src/authoring-rules.ts","packages/customization/src/booking-slot.ts","packages/customization/src/index.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/customization/src/upgrade-diagnostics.ts","packages/customization/src/upgrade-replay.ts","packages/postgres-provider/src/booking-owner-usage.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/release-repository.ts","packages/runtime/src/list-behavior/index.ts","packages/runtime/src/popup-actions.ts","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/architecture/test-reachability.test.ts","test/evidence/BOOKING-SLOT-UI-1.expected-red.json","test/evidence/LIST-FILTERS-1.expected-red.json","test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json","test/fixtures/g2/language-conformance/decisions/BOOKING-SLOT-UI-1.json","test/helpers/booking-slot-ui-world.ts","test/helpers/reachability-producers.ts","test/postgres/booking-slot-ui-tasks.test.ts","test/postgres/booking-slot-ui.test.ts","test/postgres/viewer-filters.test.ts","test/unit/booking-slot-ui.test.ts","test/unit/customization-booking-slot.test.ts","test/unit/customization-upgrade.test.ts","test/unit/customization.test.ts","test/unit/rental-customize-discovery.test.ts","test/unit/viewer-filters.test.ts"],"symbols":[{"path":"packages/customization/src/booking-slot.ts","name":"applyBookingSlotTasks"},{"path":"apps/web/src/booking-task.ts","name":"loadLiveBookings"},{"path":"packages/postgres-provider/src/booking-owner-usage.ts","name":"bookingOwnerUsageReadModel"}]}
```
