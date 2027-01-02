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
   hourly length needs an instant, not a day alone or both now and an hour;
   the new live-gateway regression also checks there are zero booked rows.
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

- `test/evidence/PICK-1.expected-red.json`: 14 inherited controls, plus
  `pick-booking-hours-need-an-hour` for the recovered fixed-hour refusal. Each
  names a deliberate break and the tests it must kill; stock under-lock and
  other-company controls require a real database.
- Prior handoff reports stock accepted at 44fa9a4a00 and booking at 489d66b40d;
  the later fix round 3403cf43d0 closes the last notes. These are prior reads,
  not acceptance of the final joined SHA. The latest delta needs a fresh read.
- At 8714dbf331, evidence run 53244871417 was red for the missing reader 429 and
  packing/reachability before the Batch 315 repack; schema snapshot generation
  succeeded on 53244873439. Migrations remain 0562/0563 (0564 is separate billing).
- Full CI 53245430038 on 933348c46: own PostgreSQL shards 193, 506, 641, 772 and
  unit core 5/6 passed. The exact cross-company and waiting-press stock cases
  were green in job 164890672877. The full run was not green: reader plus four
  other PostgreSQL cases failed; there is no full acceptance yet.
- Recovery locally on `dot/recovery-batch315`: reader 429 added to the
  independent test list; the named regression passed on Node 22.22.2. Recovered
  just the booking correction from 1cb1675bf6, not its billing migration/snapshot.
  Locally on bd0747d47a, the three focused unit files passed 38/38, the manifest
  validated 15/15 and the other-shape/hourly-start breaks each killed one test
  and restored it. Added the real-gateway regression and stock race cleanup;
  these and both stock controls need PostgreSQL. Four other DB reds passed the
  prior accepted run 53233116897 and are unchanged except shard headers; repeat
  each once. No local DB run yet; hosted CI still required.

## Test it yourself

In an isolated development app where you explicitly enable the choices, choose
fixed days for a booking, hold one around a clock change, then take the choice
back. Old dates stay; another customer's boxes never change. On stock, choose a
reason alone, correct a quantity and leave words empty. On a company which did
not choose it the old boxes are still required. Do not open the real sign-in.
