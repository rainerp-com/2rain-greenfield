# PICK-1 — Making a booking and correcting stock as choices

Status: BUILT; cure in progress. Full CI red; no queueing until full green.
CI tier: pull request
Critical: booking and stock writes, company separation, migrations 0562 and 0563.

## For the owner

A role can ask for when a booking starts and ends, or make it start right away,
last a fixed number of days/hours, be always one and become firm at once. Stock
correction can require nothing, a reason alone, or a reason and what happened.
A company which chose nothing new gets the same boxes and the same engine as
before. Both new choices remain closed in the real sign-in. No new business permission, table, login or posting authority is added.

**Rule Zero.** `MAKE_BOOKING` and `CORRECT_STOCK` declare which values are asked,
filled, refused and run through the shared `ActContract`/`heldBehaviors` block.
The page, the engine and setup check read those choices rather than names of a
record type, screen or trade. Booking tests use a made-up Watch and Lamp; stock
uses the general correction buttons from an item or another record type.

## Claims and gates

1. Booking: `booking-making.ts` completes only the chosen values. A role with no
   choice passes the old command through unchanged. A new length not selected by
   the role, an unexpected box or contradictory interval is refused. A fixed
   hourly length needs an instant, not a day alone or both now and an hour.
   Typed "now"/"length" cannot impersonate internal markers; live-gateway tests
   check zero booked rows. Explicit kind-now and chosen length remain valid.
2. Changing/taking a choice off affects only future bookings of that customer.
   Current holds keep their entered/agreed interval. Migration 0562 resolves
   fixed hours by elapsed time and days by the business calendar across DST.
   `booking-making-live` compares the neighboring customer and dates across DST.
3. All ways of making a booking share the booking engine, including the existing
   diary, approvals, availability, retry and state rules; incompatible choices
   for sets are refused whichever order they were added. Operation reader 429
   is declared in `OPERATION_READER_RUNGS`, with the older-reader test and its
   independent joined reader list explicitly pinning it.
4. Stock: `stock-correcting.ts` describes what each correction needs. In the
   third answer the reason is required; words are optional. Posting still owns
   quantities, costs, rights and closed days, and the general buttons use its
   same records. Migration 0563 reads the newest company part row, not another
   company's choice; earlier answers carry forward only through that company's
   setting. The owner may choose the new setting only after its own door opens.
5. `stock-correct-step.ts` asks again before posting, after waiting for a draft
   under the owner's lock; a changed demand refuses without posting. The tests
   check both companies, live setting history, unprivileged refusal and the
   precise waiting-press case.

## Controls and evidence

- `test/evidence/PICK-1.expected-red.json`: 14 inherited and 3 new controls:
  `pick-booking-hours-need-an-hour`, `pick-booking-wire-now-not-marker`,
  `pick-booking-wire-end-not-marker`. Stock under-lock and other-company
  controls require a real database.
- Handoff reads: stock 44fa9a4a00, booking 489d66b40d; follow-up 3403cf43d0.
  Not acceptance of the final joined SHA; another read found the marker alias.
- 53244871417 at 8714dbf331: reader 429 and pre-repack reachability red; schema
  snapshot 53244873439 green. Migrations remain 0562/0563 (0564 is billing).
- Full CI 53245430038 on 933348c46: own shards 193/506/641/772 and unit 5/6
  passed, including both stock cases in 164890672877; reader plus four other
  PostgreSQL cases failed. No full acceptance yet.
- Recovery locally on `dot/recovery-batch315`: reader 429 added to the
  independent test list; the named regression passed on Node 22.22.2. Recovered
  just the booking correction from 1cb1675bf6, not its billing migration/snapshot.
  Locally on bd0747d47a, the three focused unit files passed 38/38, the manifest
  validated 15/15 and the other-shape/hourly-start breaks each killed one test
  and restored it. Added the real-gateway regression and stock race cleanup;
  these and both stock controls need PostgreSQL. At 6a77922c8f, marker aliases:
  red-first 11 malformed inputs accepted; fixed, focused unit 5/5 passed,
  manifest 17/17 valid, two new wire-marker controls killed one test each and
  restored. Four other DB reds passed 53233116897; unchanged except shard
  headers, local repeat was interrupted by VM reset. Hosted CI still required.

## Test it yourself

In an isolated development app where you explicitly enable the choices, choose
fixed days for a booking, hold one around a clock change, then take the choice
back. Old dates stay; another customer's boxes never change. On stock, choose a
reason alone, correct a quantity and leave words empty. On a company which did
not choose it the old boxes are still required. Do not open the real sign-in.
