**FIX.** Three production defects remain, one contingent production risk needs an answer from you, and the rest is nits. Nothing was run: this is a static read of `ef0260c2e` against `8d12c1caa`, plus `gh run view` on the two cited runs.

## Production defects

**1. Two rentals on one record leave it unbillable forever, and the escape loses money silently (production; D2 as ruled, but it fails your "stuck" rule).**
- **Reachable from the page:** the Hold task shows when the slot's live state is null (`packages/customization/src/booking-slot.ts:1283`), and live means hold/confirmed/inUse only (`db/migrations/0129_booking_owner_live.sql:37`). After a Return, Hold is offered again on the same record.
- **No remedy:** `billing.oneBookingPerRecord` (`packages/domain/src/billing/service-use.ts:72-82`) says "Bill the later rental on a record of its own", but the second hand-over cannot be undone. A returned booking accepts only `correctActuals` (`db/migrations/0126_booking_exact_sets.sql:215`), and the member-built role has no such task.
- **Scenario:** out the 1st–3rd, returned, held again, out the 8th–10th. Every Generate refuses and neither rental can ever be billed.
- **Silent escape:** moving Starts at to the 8th drops the first booking from the read (see defect 2), so the second bills alone and the first is never billed, with no refusal.
- **Fix location:** by your rule the check belongs at Hold: refuse a second hold on a role that already has a booking with use.

**2. Possession wholly before Starts at is never read, so the D1 refusal cannot see it (production).**
- **Cause:** use is read through the window `[anchor, asOf)` (`packages/postgres-provider/src/billing-quote.ts:626`), passed unwidened to the SQL. A booking whose agreed interval, occupied interval and legs all end before the anchor is not returned (`db/migrations/0062_booking_recovery.sql:211-214`).
- **Single booking (loud, unnamed):** Starts at the 10th, held and out the 5th–8th. No refusal by name; once a cycle falls due it throws the plain "one identifiable actual engagement" error, with no sentence pointing at Starts at.
- **With a later booking (silent under-billing):** the later one bills and the earlier possession is dropped without a word.
- **Fix:** read use from before the anchor, so `serviceUseRefusal` sees these legs.

**3. The way out is proven only back to the anchor a cycle was issued under (production, minor; untested static trace).**
- **What is proven:** no cycle issued, Starts at moved to the hand-over, 120.00; and a week issued, Starts at moved later then back to the original, 90.00 beside 210.00 (`test/postgres/billing-binding-possession.test.ts:429-495`).
- **What is not:** the sentence always says "change its start to the hand-over". If the hand-over was after the original start, that is a different anchor from the issued one.
- **Trace:** time lines are keyed by booking and should re-rate correctly (`packages/domain/src/billing/quote.ts:693`). Recurring fee lines are keyed by cycle start (`quote.ts:839,885`), so a possession plan with a fee would throw the unnamed "Prior allocation has no matching occurrence" (`quote.ts:1046`) until the person finds the original start themselves.
- **Stuck states for D1:** I found none on member-built roles; the hand-over cannot move after the fact there. Hand-built releases with `correctActuals` can pull a hand-over before the anchor after an issue; that path is unproven.

## Needs your answer: time-zone data (contingent production risk)

Both new refusals compare instants exactly (`service-use.ts:86,100`), but the record's wall times become instants in Node (`packages/canonical-model/src/date-time-field.ts:261`) and the Hold's "When" in PostgreSQL.

- **Evidence of skew:** the record says Node (2026e) and the pinned image differ by an hour for America/Edmonton this winter (line 41). The tests work around it: `civilAt` in the possession file and PostgreSQL wall time in the journey fixture.
- **Effect if production has the same skew:** every `agreedEnd` rental typed with the same end in both places is refused, with a sentence naming two times an hour apart. In the other direction, every hand-over at the start is refused.
- **Question:** do the deployed Node `process.versions.tz` and the PostgreSQL image's zone data agree for tenant zones? If not, this blocks.

## Rulings

- **D1:** met for a leg overlapping the start.
  - Reproduced red first (`96132e55b`, by its commit message; I did not read its diff).
  - One shared call site (`packages/domain/src/billing/arrears.ts:187`), evidence built fresh per review, so the quote and Generate return the same `code: sentence`.
  - The sentence names both dates; the clamp is untouched; a hold starting before the record with a hand-over on or after the start passes.
- **D1 twin:** met as ruled. The SQL does emit the booking's end (`0126:477`).
  - **Wider than the harm:** it also fires while the unit is still out and on late returns, where the two ends cannot change the amount.
  - **Open-ended booking:** the sentence says "give the booking the same end", which the page has no task for (nit, if an open-ended tracked hold is possible).
- **D2:** the leg filter is correctly placed; `billing-quote.ts:639` is the only decoder consumer. The preview text is fixed. The two-bookings refusal is defect 1.
- **D3:** listed as Owed.
- **Journey fixture:** a test fix that follows the ruling, but the old scenario is real: a hold typed shorter than the hire under `agreedEnd`. It is now refused, and after the return the booking's end cannot change, so the only remedy bills to the booking's end, not the hire's.

## Other checks

- **Ordinary rentals:** hand-over at or after the start passes, including microsecond truncation. A pick-up minutes before a timed start is refused with times and a working remedy.
- **Cross-company:** no new SQL. The refusal runs before the owner and company comparison in coverage, which matters only if the read could return another company's booking; it cannot.
- **Replay:** the new optional `agreedEnd` is not in the coverage output, so digests and fences keep their bytes.

## Mechanics

- **Line 4:** run 48154738081 succeeded on `ea1a0bc9d`. Controls run 48154742543 also succeeded on it. `ef0260c2e` is record-only.
- **Controls:** each of the seven new ones kills for its stated reason, by reading.
- **`test:unit` order:** differs from the base only by main's `unit-down` file, matched in reachability-producers.
- **Markers:** no `CI tier: pending` line; no literal UUIDs in the changed tests.
- **Shard 64 (nit):** estimates pass (200 + 200 of 480), but the record's own measurement is 491 s. Shard 65 is reserved for this packet and unused.
- **Record wording (nit):** claim 6 and "Test it yourself" step 3 still say "each hand-over".
