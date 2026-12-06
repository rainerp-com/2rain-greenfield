FIX (small: two test gaps, one latent hardening, record wording). No silent harm found in production code. Nothing here needs a STOP.

Packet BOOKING-SLOT-UI-1, tip b14cc89d8 (origin/packet/BOOKING-SLOT-UI-1), base origin/main 79fdcdac3.
Method: read-only. git archive of tip and base, diffed and read. Nothing was run: no tests, no pnpm, no database. The two CI links in the record were not opened.

FIX LIST

1. S9 is enforced by a line no test reaches. [nit today: control gap, the code is right; production if the line regresses]
   apps/web/src/surface-composition.ts:3107-3111 is the only place that stops Confirm/Cancel when the unit's title cannot be shown.
   The control booking-review-needs-unit mutates bookingReview() (apps/web/src/booking-task.ts:371) and its test (test/unit/booking-slot-ui.test.ts:488) calls bookingReview() directly.
   Scenario: someone deletes or reorders the return at :3107. The review then renders without the unit line (:2842 only prints it when 'unit' is present) and Confirm goes through: a booking confirmed without its unit shown. Every test stays green; no test contains "data-booking-refusal".
   Fix: one Task-driver test (the taskDriver in test/postgres/booking-slot-ui.test.ts) where the person lacks the resource read: POST prepare for Confirm must answer data-booking-refusal and offer no confirm button. Point the S9 control at that test, or add a second control on :3107.

2. "A booking.slot/v1 patch replays to its bytes" is not proven by the test that carries the name. [nit: evidence gap on claim 3 / brief item 5; the code is right by reading]
   test/unit/booking-slot-ui.test.ts:293-336 asserts only that a v1 role has no Tasks and no _bookings query. It never compares the authored output with bytes from before this packet. The v1 patch in the test is also built by deleting keys from a v2 patch, not taken from a recorded BOOKING-SLOT-1 patch.
   By reading, the claim holds: packages/customization/src/booking-slot.ts:840 returns before any new code for a v1 role, the v1 schema and the 'booking.slot/v1' revision domain (:201-203) are unchanged, and nothing above :840 in applyBookingSlot changed.
   Fix: pin it. Either a golden digest of the authored package for a recorded v1 chain (generated on base 79fdcdac3), or soften the record to "replays with no Tasks and no bookings read; byte identity by inspection".

3. The reviewed booking and the booking acted on can come from different roles. [production, latent: not reachable through Customize today; matters under the "building blocks" ruling]
   surface-composition.ts:2900-2913 takes the review's role from actionBookingSlot() (booking-task.ts:64-66), which is the action's FIRST booking value, and conditions come before steps. The step binds bookingId/revision from its own value.slotId (:658). The compiler (packages/canonical-model/src/surface-composition.ts:527-548, :677-682, :1146) checks each value alone; it does not require the values of one Task to name one role, nor the role of the step's operation.
   Scenario: a hand-authored or later-member Task on a two-role page with a condition on role A and a step bound to role B. The review shows A's unit ("Excavator U-7 ...") and Confirm confirms B's booking.
   Customize writes one role per Task (booking-slot.ts:1034-1126), so no page built today can do this.
   Fix (either): take the review's role from the step's bookingId binding; or have the compiler refuse a Task whose booking values name more than one role or a role other than its first step's operation.

4. Slice 1 does not hold the owner's "never at quote" rule, and the record does not say so. [production behaviour against an owner ruling, deferred by design; does not block a pre-tenant merge; the orchestrator's call]
   Hold's only condition is "no live booking" (booking-slot.ts:1042). On an owner with a lifecycle, Hold, Confirm and Cancel are offered in every state, quote included, and the database does not refuse them. The design defers state limits to slice 3 (BOOKING-SLOT-UI.md §3.6, §5 row 3), and the design reads accepted that. The record's Owed line only says "state limits" in a list.
   Fix: one sentence under Owed: "Until slice 3, booking is offered in every state of the owner; a rental setup must not go to a tenant before limitBookingStates lands."

5. Record wording. [nit]
   a. The controls line reads "all eight ... (1 declared kill(s) failed as declared) and restored green (1 passing)". Eight entries and "1" do not read as the same thing. Not verifiable from here; restate the count or quote the run summary.
   b. "Test it yourself" step 4 says "one button". True without a lifecycle. With a lifecycle on the owner (the rental walkthrough in the design), the page has a progression, so the Tasks sit in the Record actions menu (surface-composition.ts:1683-1689, :1746-1748), not as buttons. Say so.
   c. The Decisions line on the Tasks change says "Customize-built page". The code (:1761-1764) applies to any page with a presentation and neither context nor progression. Today that reaches only Customize-built pages (see item (4) below); say "any page with neither".

WHAT I LOOKED FOR, AND WHAT I FOUND

(1) Silent harm
- Wrong unit, record, company or tenant: not found. platform.booking_owner_live (db/migrations/0128_booking_owner_live.sql:29-46) calls booking_usage_owner first (0059:1032-1062): active release and fence, principal set, the query must be the q2 owner-usage query of the pinned catalog, and both the owner read and the bookings permission are required for the record's company. Rows are then filtered by tenant, environment and owner_key. A record with no cursor row has a NULL owner_key and gets an empty list.
- SECURITY DEFINER, search_path, grants: sound. search_path = pg_catalog, pg_temp; timezone UTC; EXECUTE revoked from PUBLIC and granted to north_star_runtime only. The helper booking_live_resource is not definer, is revoked from PUBLIC (snapshot shows postgres only), and runs inside the definer function. Its join is the same one booking_usage_terms uses for an exact set (0126:482-492): principal, company, unrevoked membership, role and grant, on the binding's resourceReadPermission. No grant, no resourceId.
- Unit keys in the live row: the terms carry requestedTarget.key and assignedUnitKey with no grant join. These are the diary's random key (0050:13, gen_random_uuid), not the record id, and full mode already serves them under the same permission. They can link two bookings of one unit but do not name the unit. resourceId is the only identifying field and it is grant-gated.
- Live predicate equals the unique index booking_live_owner_slot (0088:116-117), so at most one row per role. The web side also refuses the whole read if two rows share a role (booking-task.ts:207-211).
- Confirm acts on the booking reviewed: the Task session keeps the page data read at open (surface-composition.ts:2609-2642), so bookingId and revision are the pinned ones; the database refuses a changed booking as booking.staleRevision (0126:218). The control for this drives the real Task and would turn red as declared.
- A hold confirmed after it ran out: not possible. Every command runs booking_expire on the unit's diary before it looks at the booking (0126:121-124); a due hold becomes cancelled with its revision moved (0053:344-355); a cancelled booking refuses with booking.closed (0126:215-217), which is checked before the revision, so the person gets the "ran out" sentence and not "changed". Not exercised end to end in this packet (the "ran out" sentence is unit-tested only, booking-slot-ui.test.ts:611-619); base tests cover the expiry itself.
- Time zone and DST: the zone shown and used by the Task is inventory_tenant_calendars.time_zone by tenant (0128:40), the same row the booking writer reads (0126:146 and earlier). The Task sends wall times, with an offset only where the person chose one for a repeated time (booking-task.ts:481-491, :519-530). A repeated time asks; a missing time is named; no zone means no entry. No silent shift found.
- Leak without the read: not found. An unreadable read throws for every booking value (booking-task.ts:289-290), conditions fail closed (surface-composition.ts:680-690), so no booking Task is offered and the page says why. The unit's title is read through the person's own resource get (booking-task.ts:239-276).
- Who holds the minted permission: only all-permission roles, by design (BOOKING-SLOT-UI.md §6 item 6). ownerBookingsRead mints the permission and the query and no grant (booking-slot.ts:1009-1017). This matches S4.
- Full mode and billing: unchanged. booking_owner_usage and booking_usage_terms are not redefined (0128 creates two new functions only; the snapshot diff adds only those two and their grants). The provider selects the live function only for an object with a "live" key, parsed strictly as {live: true}; everything else takes the old window parse (packages/postgres-provider/src/booking-owner-usage.ts:26-35).

(2) Claims in the record
- False: none found.
- Unproven as written: "replays to its bytes" (FIX 2). Odd count in the controls line (FIX 5a). "one button" (FIX 5b).
- Checked true: record head 299035f2c and tip b14cc89d8 differ by the record file only (git show --stat). No 0128 on base. Booking operations are tier o1 with Confirm and Cancel humanRequired (booking-slot.ts:810-816), so no booking Task can skip its review (taskCanApplyDirectly needs o0, surface-composition.ts:102-120). T3 is refused everywhere except a Task's conditions and step bindings (contextValue, canonical-model surface-composition.ts:549-567).

(3) Controls
- All eight "original" strings occur once in their files at the tip.
- booking-live-owner-check: the test calls the function directly as north_star_runtime after revoking the grant (test/postgres/booking-slot-ui.test.ts:95-127), so the gateway cannot hide the mutation. Good. It proves the permission half; the owner half (other company or tenant) rests on base tests of booking_usage_owner.
- booking-confirm-pinned-revision, booking-read-own-permission, booking-interval-no-silent-offset, booking-unreadable-is-unavailable, booking-placed-button-resolves, booking-busy-record-live-read: I read each test; each runs the mutated line and fails on the declared assertion.
- booking-review-needs-unit: turns red for its mutation, but does not guard the line that enforces S9 (FIX 1).
- Small gap in C5: the test calls availablePopups with the resolver itself (booking-slot-ui-tasks.test.ts:280-287). The three places surface-runtime passes the resolver (surface-runtime.ts:1366, 2662, 3253) are not covered. If one is dropped the button goes missing; it fails closed.

(4) Record-page Tasks change
- No action is shown that the person could not already open. The loose buttons come from recordTasksOf (surface-composition.ts:1660-1672): the action must pass applicable(), which needs the eligibility preview for every step (permission) and every declared condition. Opening a Task re-checks the same, plus the popup gate when one is placed (:2620-2637). That gate is unchanged.
- Reach: actions with no presentation, no dataset and no navigation on a page with a presentation and neither context nor progression. Customize writes exactly two kinds: the booking Tasks and Generate charges (apply/billing-binding.ts:529-552).
- First-party pages: bookkeeping, catalog, location, party, item stock, period lock, purchasing and sales declare a context or a progression near their composition (by grep, not line by line). The two with neither, item cost (domain/inventory/valuation.ts:131-177) and the packing document (domain/sales/workspace.ts:2437-2523), have no actions. So no first-party page changes.
- Nits: Generate charges now shows twice where the owner also placed its popup. applicable() has no archived check, so a loose Generate charges button may show on an archived record where the popup did not (availablePopups returns none for an archived record); the operation itself still decides. Booking buttons do not show on an archived record (booking-task.ts:201).

(5) Replay
- By reading, a booking.slot/v1 patch takes the unchanged path and returns before any new code. Not pinned by a byte comparison (FIX 2). The compiler adds a reader rung only when a composition has a booking value or an interval input, so packages without them are untouched.

(6) Drafter exception row
- Present, dated and named: packages/customization/src/ai-draft-kinds.ts:414-419, since 2026-12-06, owner "BOOKING-SLOT-UI slice 3", with the reason. Same form as the neighbouring bindRatePlan row. The owner is a slice, not a person, as in the other rows.

NITS (no fix required to merge)
- A lapsed hold that has not been swept still reads as "hold" in the live answer (0128:37 has no deadline test; the availability read at 0110:160 does exclude it). The page then offers Confirm and Cancel, not Hold. It is not a dead end: the sweep worker is wired in the API (apps/api/src/composition-root.ts:277), and the first refused press expires the hold outside the block whose refusal is returned (0126:124 runs before the inner block opened at :127; refusals are returned at :244, not raised), so the next page load offers Hold. That the refused call commits was read from the SQL, not run.
- bookingReview shows hours in the zone without naming it, falls back to UTC unlabelled when the calendar has no zone, and "held until HH:MM" drops the date (booking-task.ts:331-345, :378-382).
- The S9 sentence says "cannot be confirmed here" on Cancel too (booking-task.ts:373).
- A stale offset on a time that is no longer repeated gives "Which 03:30? It happens twice ..." although it does not (booking-task.ts:494-502).
- "ran out" compares the pinned deadline with the web server's clock (surface-composition.ts:3392), so a booking closed by someone else just before the deadline can read as "ran out".
- A shared resource (no company) gets no resourceId for a company-scoped member (0128:22), so that member can never confirm or cancel from the page. Same rule as exact sets; not checked whether a shared type can be bookable.
- Hold on a record that fails the endpoint check answers "Those times do not fit the business calendar", which is the wrong cause for an archived or foreign record.
