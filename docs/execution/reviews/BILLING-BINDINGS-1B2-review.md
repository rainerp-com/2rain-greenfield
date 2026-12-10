**Verdict: STOP (c).** The packet's own diff is sound, but composing it exposes a silent under-billing (and an over-billing twin) in the possession path that this Customize slice cannot fix. Everything below is a static trace of `2e2b5be6e` (trees extracted with `git archive`); I ran no tests.

## Production defects

**1. Possession before the order's "Starts at" is silently not billed (production, silent, outside the diff).**
- **Hold window is free input:** the Hold task's "When" is typed by the clerk (`packages/customization/src/booking-slot.ts:1278-1306`) and nothing ties it to the billed record's start/end roles.
- **Hand-over is checked against the booking only:** Start requires the instant inside the booking's own agreed interval (`db/migrations/0088_booking_class_reservation.sql:516`).
- **Billing anchors on the order field and clamps:** the anchor is the order's start role (`packages/postgres-provider/src/billing-quote.ts:261,356`) and every leg is clamped to it (`packages/domain/src/billing/quote.ts:62`).
- **Scenario:** order Starts at the 10th, Hold "When" 8th–15th, handed over the 8th, returned the 12th. Billed 2 days, out 4, no refusal.
- **Over-billing twin:** under `earlyReturn: agreedEnd`, committed time runs to the order's "Ends at", not the booking's end (`packages/domain/src/billing/service-use.ts:52`). Order ends the 20th, hold ended the 15th, returned the 12th: billed to the 20th, though the unit was only reserved to the 15th.
- **Why the tests miss it:** `rental()` always passes the same dates to both (`test/postgres/billing-binding-possession.test.ts:87-101`).
- **Why STOP:** this contradicts the ruling that billing reads real possession, and I found no guard that could live in a packet file. Design §9 makes a possession-path product defect STOP (c).

**2. A cancelled or expired hold followed by a re-hold blocks billing for that order permanently (production, loud, outside the diff).**
- **Cause:** the decoder emits one engagement per booking whatever its state (`packages/canonical-model/src/booking.ts:1000`; no state filter in `db/migrations/0062_booking_recovery.sql:211-214`). The live-slot unique index covers only hold/confirmed/inUse (`0088:116-117`).
- **Effect:** coverage throws unless exactly one engagement matches the slot (`service-use.ts:77-88`). It is a plain `Error`, so Generate fails with no named refusal (`packages/postgres-provider/src/billing-generate.ts:770-773`).
- **Scenario:** the hold times out or is cancelled, the clerk holds again, hands over, takes the return. Every Generate fails once a cycle is due, and the owner has no remedy.
- **Also affected:** return-then-rebook on the same order, although the preview promises "each hand-over … to its return".
- **Record gap:** `RENTAL-INVOICE-JOURNEY-1.md:22` records the second-booking refusal as by design; the 1B2 record does not carry it, and the slot member's own Cancel task and hold expiry now reach it.

**3. A Return back-dated into an already-issued cycle leaves the over-billed invoice standing (production, pre-existing, owed).**
- **Scenario:** unit still out when week 1 closes, 7 days issued; next day the Return is recorded one day back (within `maxBackdateDays`).
- **Effect:** the issued invoice keeps the extra day. The next Generate refuses `billing.negativeDifference` (`billing-generate.ts:511`, `packages/canonical-model/src/billing-charge-set.ts:261-271`) on every run, because credits are not built.
- **Record gap:** not in the record's Owed list.

## Verified clean

- **Claims 1, 2, 6:** the source is written as claimed. R7 uses the public provider's `subjectProblem`, the same check the compiler runs (`packages/compiler/src/billing.ts:201`). R6 and the preview text match the design.
- **1a replay:** a 1a member writes the same `arrearsSource` bytes and gets no new ID key.
- **Races 4-5:** every interleaving I could construct is covered.
  - Return between the two reviews: `sameFence` (`billing-generate.ts:493`).
  - Return after the reviews: the cursor is locked and compared after the header (`:604-624`).
  - Return after that lock: it waits for the commit, then Issue's fence refuses (`packages/postgres-provider/src/open-item-capability-executor.ts:1468`).
  - Non-draft outcomes take no fence but write nothing.
- **Other harms on your list:**
  - Scheduled slots, other slots or units, and another company's booking are refused.
  - A lone cancelled or no-show booking has no legs, so it bills nothing and Generate throws once a cycle falls due.
  - Two Generates draft once.
  - A recurring fee with zero coverage rates zero (`quote.ts:1076`).
  - Member-built slots are unit kind with quantity 1, so partial returns cannot occur.
- **Company filter:** the diff adds no SQL. Existing reads filter by stored company (`billing-generate.ts:153,598`; `db/migrations/0059_booking_fulfilment.sql:1052-1057`; `service-use.ts:69-74`).
- **Mechanical checks:**
  - `test:unit` order equals reachability-producers (106 files, both unchanged).
  - postgres-57 is 300 + 170 = 470 of 480 s.
  - No `CI tier: pending quick|full` line.
  - No literal UUIDs added.
- **Controls:** each of the three kills for its stated reason by reading, and none certifies a refusal it removed.

## Nits

- **Replay mapping:** `packages/customization/src/upgrade-replay.ts:388-391` omits the slot, so a retired slot maps to `INCOMPATIBLE_TYPE` on the billed type; design §5.1 says `RETIRED_TARGET`. There is no possession replay fixture (`test/unit/customization-upgrade.test.ts:990` is 1a only).
- **A5 coverage:** design §14 names post, void and re-Generate; the test stops at issue plus a second Generate, and the record does not list the gap.
- **Controls missing:** none for R6 (the compiler would still refuse a quantity field) or for dropping `earlyReturn` (a unit test would catch it).
- **Shard headroom:** 10 s on an unmeasured 170 s estimate.
- **Pool rule (pre-existing, not this diff):** Generate holds its transaction client while the quote and reviews draw from the pool (`billing-generate.ts:383,415,486`; `billing-quote.ts:618,663`). Possession adds one more nested acquisition per review.
- **Redundant check:** `packages/customization/src/apply/billing-binding.ts:502` re-tests the source kind already implied by `possession`.

## Decision for you

Defect 1 needs a ruling before merge. The options are to refuse a review whose leg starts before the anchor (loud, small Billing change), or to derive the Hold window from the billed record's start/end (Booking and Customize change). Defect 2 should be ruled with it; the smallest fix is to ignore cancelled bookings that have no use legs in the decoder.
