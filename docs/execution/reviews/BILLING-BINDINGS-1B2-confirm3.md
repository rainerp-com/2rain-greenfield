**MERGE.** No production defects in round 3. This is a static read of `376d8983f..39a63d824` (packet commits only; the TIME-CLOCK-1 main merge was left out), with CI checked through `gh`; nothing was run locally.

## D1: trusted read

- **Works without "See bookings":** the executor now calls `north_star_internal.booking_possession_state` (`db/migrations/0134_booking_possession_state.sql`) from `booking-capability-executor.ts:272`. It needs only the owner read, which `booking_apply` needs anyway.
- **Scope:** one released booking operation, that owner record, its slot and the record's own company. It returns one word (`none`, `out`, `returned`, `replay`).
- **Test:** with the bookings read revoked, an assistant's first Hold succeeds, a second while out gets `booking.possessionOutNow`, and a second after return gets `booking.possessionAlreadyRecorded`.
- **Cross-company:** none. Permission is checked in the record's own company, and a missing record, another company's record and a missing permission all raise the same `booking.endpointUnavailable`.
- **One new narrow disclosure (not blocking, your call):** on a kit Hold, the executor reads each member before `booking_apply_kit` has checked it.
  - **Where:** `booking-capability-executor.ts:232-247` accepts any catalog booking operation and any `recordId` as a member; the member-list and member-Hold checks come later (`0126:273,305`).
  - **What leaks:** a caller who may run some kit Hold, and who holds the owner read on another record in that record's company, learns out / returned / none for a possession-billed role there, without that role's Hold or "See bookings".
  - **Bound:** one word, same tenant, hand-built kit releases only, and only on records the caller can already read.
- **Read snapshots:** the function takes no locks and has no isolation guard, the same shape as the existing `booking_usage_owner`, so it is safe when a page read snapshot is open.

## D2: kit members

- Each member is matched to its plan by its own operation's owner type and record (`:237-244`), and the SQL resolves the member's own operation.
- The owner-read requirement per member matches `booking_apply_kit` (`0126:306`), so no kit that held before is newly refused for permissions.
- Test: a kit from a Job with a member on a returned agreement is refused by name.

## D3: replays

- **Receipt replay:** answered before the use check (`0134`, after the permission step, as in `booking_apply`). A reused key with different input still ends in `booking.requestKeyConflict`, so skipping the check cannot create a booking.
- **Source-key replay:** same owner, slot and key as `0126:134-136`; a mismatch still ends in `booking.sourceConflict`.
- **Sentences:** still out gives "This {order}'s {role} is out now…"; returned keeps "…already had its {role} out and returned…". Both are in `apps/web/src/booking-task.ts`.
- **Tests:** the original Hold replays to its booking while out and after return; an import retried under its source key with a fresh request key returns its prior result.

## R1–R4

- **R1:** the SQL "has use" test matches the billing one (latest revision of each fact, kind `use`, not voided, same owner and slot), and it drops round 2's 512-booking cap.
- **R3:** the quote now looks up the issued start itself (`billing-quote.ts:416-438`) through `billing_coverage_state`, with the same four-part key Generate uses. That function has no permission check, lock or isolation guard, so it cannot fail for a quote reader. Generate's re-wrap was removed, and both its reviews still pass the issued start.
- **R2, R4:** no round 3 commit touches the code these rest on.

## Mechanics

- **CI:** run 48211270269 succeeded on `417a74c7c`; head `39a63d824` changes only the record.
- **Controls:** run 48211274762 succeeded on `417a74c7c`. By reading, the four new controls and the two re-pointed ones fail the assertions they name. I did not confirm the exact permission id the D1 control builds; the green run shows it is not a no-op.
- **Record:** the "Fix round 3" table matches the code, and the tier line reads `CI tier: full <url>` with no pending line.
