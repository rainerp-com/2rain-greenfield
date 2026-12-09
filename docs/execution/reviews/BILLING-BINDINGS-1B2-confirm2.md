**FIX** (narrow). Three production defects remain, all in the new Hold-time check (R1); R2 and R4 hold, R3 has wording nits only, and I found no silent under- or over-billing. This is a static read of `20aaac3e6` against `984d4582c`, packet files only; nothing was run locally, and CI was checked with `gh`.

## Production defects

**1. Hold now needs the bookings-read permission and fails unnamed without it (production; contingent on role setup).**
- **Where:** `packages/postgres-provider/src/booking-capability-executor.ts:259` reads the plan's usage query through the caller's gateway with no catch.
- **Why it bites:** that query carries its own permission ("See X bookings", `packages/customization/src/booking-slot.ts:1103-1112`), which SQL requires to differ from the owner read (`db/migrations/0059_booking_fulfilment.sql:1051,1054`).
- **Scenario:** an API integration, workflow or assistant with Hold and owner read, but not "See bookings", holds on a possession-billed role. Before, it held. Now `SemanticQueryPolicyDeniedError` is thrown out of `execute`, on the first hold too.
- **Doors affected:** API, workflow and assistant. The page's Hold already shows on the live booking value from the same query (`booking-slot.ts:1283`), so page users hold the permission. I did not check whether Customize grants it beside Hold.
- **Contrast:** the read-back in the same file catches this error (line 476); the new read does not.

**2. A kit hold whose member belongs to another record type skips the check (production, minor; hand-built kit releases).**
- **Where:** `booking-capability-executor.ts:251` compares the plan's usage query with the kit operation's `ownerEntity`, not the member's.
- **Why it bites:** a plain kit lets each member have its own owner type and record (`db/migrations/0126_booking_exact_sets.sql:277,296-311`); only exact sets force one owner (`0126:316-318`).
- **Scenario:** a kit held from a Job includes a member on a Rental order's possession-billed role that was already out and returned. The plan is skipped, the hold is accepted, and the order is back in round 1's stuck state with only the backstop to name it.
- **What is covered:** exact sets, and kits whose members share the kit's owner type (the member field names match the loop).

**3. A replay of the original request is refused once the booking has use (production, minor).**
- **Where:** the check runs at `booking-capability-executor.ts:390`, before `booking_apply`'s receipt replay (`0126:101-105`) and the `recordExisting` source-key replay (`0126:134-140`). The gateway has no replay layer of its own.
- **Before hand-over:** the replay passes (no use legs), so the ordinary retry of a Hold is fine.
- **After hand-over:** the original Hold replayed is refused, while the unit is still out as well as after its return; the record says only "after returned". The sentence says "out and returned" either way.
- **Imports (hand-built releases):** `recordExisting` with actuals, retried after a timeout with the same key, now gets `booking.possessionAlreadyRecorded` instead of the prior receipt, so the importer reports a failure for a row that was applied.

## What holds

- **R1 doors:** the only other `booking_apply` caller is `linked-step-runner.ts:547`, which hands over only (line 543). The creating commands are hold (plain, kit, exact set) and `recordExisting`. The has-use test is the shared `engagementsWithUse`.
- **R1 ordinary cases:** a re-hold after cancel, expiry or no-show passes (no legs). Another role on the same record passes (slot filter). A slot with no possession plan triggers no read at all.
- **R1 race:** a concurrent import and hold, or two concurrent imports, can both pass the read; the backstop then refuses by name. Acceptable.
- **R2:** the SQL scopes by the record's owner key, and only the time horizon widened, so no other record, slot or company is read.
  - **Cost:** the function already loaded the record's whole booking history (`0062:206`), so it is about the same.
  - **Amounts:** unchanged for normal rentals; a booking in the window already returned all its legs, and the cursor and fence do not depend on the window.
- **R3:** the issued start reaches the quote read and both reviews. Unmatched allocations are refused as `billing.issuedChargesUnmatched`, and the recurring fee test covers the hand-over start, the issued start and the no-issued-start case.
  - **Other plans:** they keep the generic sentence, because the quote read carries no allocations and their reviews pass no issued start.
- **R4:** I walked every ordering of return, booking end and record end.
  - **No fire:** while the unit is out, or when the return is at or after both ends.
  - **Refused:** a return between the ends, with "Change this record's end to X"; the remedy then passes.
- **Zone test:** exact comparison, no tolerance, on five fixed dates for the test zone, with CI pinned to Node 22.22.2. It is a tripwire for tests only; whether production Node and PostgreSQL agree is still unanswered.
- **Stuck states:** none beyond defect 2.

## Mechanics

- **Line 4:** run 48175312690 succeeded on `300fa4ea0`; controls run 48175318462 succeeded on the same commit. `20aaac3e6` changes the record only.
- **Controls:** the six new ones kill for their stated reasons, by reading.
- **Shards:** the shard 65 and shard 64 jobs each took about 4 minutes; estimates are 320 s and 270 s of 480 s.
- **`test:unit`:** unchanged from main `77e1b2dcb`; only `test`, `test:postgres` and the new `test:postgres:65` differ.
- **Markers:** no `CI tier: pending` line; no literal UUIDs in the changed tests.

## Nits

- **Record:** the header still says "no new shard (postgres-57)", and the Controls heading says 3 where there are 16.
- **Executor comment:** "only through this executor" omits the linked-step runner.
- **R3 wording (possession plans):**
  - Generate always names the start for unmatched charges, even if something else changed.
  - It names the day only, so a timed start put back at another time is refused again with the same sentence.
  - I did not trace whether a voided first cycle makes the named start a later cycle's.
- **Quote vs Generate:** the quote names the hand-over while Generate names the issued start.
- **"Void those charges":** this remedy is not exercised (already listed as Owed).
- **R4:**
  - A minimum term later than both ends still triggers the refusal, though the amount is the same.
  - With an open-ended booking the remedy names a day and needs a second pass with times.
- **R2 limit:** the use read is now capped at 512 bookings over the record's whole life, not per window.

The full write-up is saved at `/tmp/claude-1000/-tmp-claude-1000-mythos-work/77af6762-b637-4ab4-8540-d5dcd7225e1f/scratchpad/BILLING-BINDINGS-1B2-confirm-round2.md`.
