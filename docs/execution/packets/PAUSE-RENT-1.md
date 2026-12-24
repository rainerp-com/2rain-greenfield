# PAUSE-RENT-1 — time a unit was down, or was no longer wanted, is not charged

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/PAUSE-RENT-1` from `packet/BATCH-263` 088454c48, with `packet/FEE-28-1` 25cdc30fa merged. Code final: 18611cec2, which only moves a helper after 6cc1a1d93 (round 1 accepted at cf70dc058, round 2 is the small fix that review asked for). Critical: money, bookings. Released from the hold by the owner on 2026-12-23 for exactly this gap.
Used by at least two trades: equipment hire (a machine that stopped, one that is fetched later) and vehicle or trailer leasing (off the road, handed in at a yard); serviced rooms the same way. No trade word is in the code.

## The cause, measured before any code
A rule that bills hand-over to return already left out the pauses of a booking: 7 days at 30.00 with 2 down gave 150.00 through the engine's own `pause`. Nobody could record one, nothing said why the amount was lower, and it could not be entered after the return or with its end. Only rules on the agreed dates get `pauses: []`, by design. So **no price code was added**; the review gained the search for the bill that gives late down time back.

## What is built
1. **Down time**, a choice on a booking role (`addBookingSlotTasks`, `downTime`): "is down" (since, until if known, why), "works again", "take off down time".
2. **The charge stops before the return** (`chargeStop`), a choice of its own: "Stop the charge" now or on a day to come, "Charge … again". The unit stays out, booked and with the customer until Return; what waits for Return waits.
3. The page, the review, the charge so far and the invoice line say "2 days not charged: unit down (…)" or "charge stopped (…)", from the facts the bill was worked out on.
4. **After a bill** nothing issued changes. While the hire goes on the next bills are smaller and nobody is asked to credit; when it is over the exact credit is named. A credit beside down time that is taken off again is named with the amount to bill by hand.
5. The exchange offers "works again" for the unit that leaves; Return's review says how many days are not charged. Return takes off a planned stop that has not begun.
6. Both are in Customize and in the assistant's draft, from one catalog; the approver reads the form's own sentence.

## Refused, in words
- Either choice beside a rule on the agreed dates or in advance: such a rule never reads the use, so the page would say "not charged" for charged time.
- A stop beside a rule that charges to the agreed end or a minimum term.
- Generate, where hours are read from a meter and a reading is missing at the start or end of a pause: only the missing ones are asked for, before anything else is said, also for down time entered after a bill.
- Down time that meets other down time. The charge starting again at a moment that had already passed when an issued invoice was issued.

## Code review round 1 (REVISE at 64ac96ee4): what changed
- **B1.** An invoice settles the time that had passed when it was issued, not the days to come that it names. Billed on day 17, stopped day 18, kept from day 20, back day 40: 1,700.00 and 12 %, nothing by hand. Red before the fix (`booking.stopInvoiced`).
- Found with it: a period whose time costs nothing more read "Nothing new to charge" although later days were due; it is passed now, only where a pause stands; round 2: also when the next one is still running and its price is reached (day 46, one press). The invoice after an early one says "2 days not charged", so the gap between the two is explained.
- **B2.** The missing readings are asked for before the unmatched charge ("change its start back") is raised.
- Too much for use in a period that is over is named as a credit, also while the hire goes on; that credit no longer brings "bill by hand". A planned stop taken back says which minutes stay uncharged if it begins before the yes.

## Rights
None made or widened (the reader agreed). Entries run under the role's Hand over. An entry later than a hand-over may be entered, and the undo, need the role's existing correction right; its approver now reads that it changes what is charged. The undo counts its 31 days from when the down time began, and the page says so.

## Amounts by hand (30.00 a day unless said)
| Case | Worked out | Amount |
|---|---|---|
| 7 days, 2 down / 6 hours down / twice 12 h down | 5 / 7 started / 6 days | 150 / 210 / 180 |
| 14 days weekly, days 5 to 8 down | 5, then 11 less 5 | 150, 180 |
| 37 days monthly, days 26 to 34 down | 26, then 29 less 26 | 780, 90 |
| 56 days every 28, days 26 to 30 down | 26, then 52 less 26 | 780, 780 |
| two that overlap (1 to 3, 2 to 5) / the whole hire | 3 / 0 days | 90 / nothing |
| 100/400 a day/week, 9 days, 2 down | 1 week | 400 |
| 28-day price early, 2 down | reached two days later | 1,000 |
| week 1 issued at 210, then 2 days entered; goes on / over | 12 x 30 less 210 / 5 x 30 less 210 | 150 / credit 60 |
| with 12 % and 2 %, 28 days early, 2 down | the 16th charged day | 1,000 + 120 + 20, once |
| the same, entered after the bill, over on day 19 | 14 charged days | credit 228 |
| stopped day 10, back day 13 / planned day 11, back day 20 | 10 / 11 days | 300 / 330 |
| planned day 12, back day 9 / used on again after 2 days | 9 / 8 days | 270 / 240 |
| clicked: 12 days, 2 down, 3 stopped | 7 days | 210 |
| 28 days billed on day 17, stopped 18 to 20, back day 40 | 28 and 10 days | 1,000 + 700, and 12 % |
| the same: on again at once / from day 30 / also stopped 22 to 25 | 40 / 28 / 35 days | 1,800 / 1,000 / 1,400 |
| 40 hours a week free, 10.00 each over: week 1 at 80 h, then 2 days down in it | 75 h less 40 | 350 of 400: credit 50 |

## Gates (sandbox PostgreSQL 16 in en_US.UTF-8, Node 22.22.2, the machine's Chromium)
- On the final code: `charge-stop-early` 9/0, `pause-rent-percentages` 3/0, `pause-rent-clicks` 5/0 (by clicking; it timed out once beside four other runs and passed alone). Unit files of this packet and of the billing rules: 145/0. `pause-rent-readings` 3/0 and `charge-stop` 8/0 again after the last move. Clean: typecheck, eslint and prettier on touched files, `regen-shared --check`, `expected-red validate` (6,294), the schema snapshot written again, `check:app-release` (the shipped app is byte for byte the same).
- On 1cb8d4074, before round 2 (which only touches a paused use under the early rule): `charge-stop` 8/0, `pause-rent` 1/0, `pause-rent-safe` 6/0, `pause-rent-credit` 4/0, `pause-rent-exchange` 3/0, `pause-rent-page` 6/0, `pause-rent-readings` 3/0.
- The neighbours, 94 PostgreSQL files (bookings, exchange, stock of units, returned units, every way of billing, five clicked by an owner): 91 green, 539 tests. 71 of them on 1cb8d4074, 23 on 98d46c49d. Four fell to lack of memory beside other runs (three killed, one timed out) and passed alone.
- The other three are red without this packet too (run on `packet/FEE-28-1` 25cdc30fa) and cured on BATCH-263 since: `returned-unit-exchange` (its corrected test is 2/0 on this code), `returned-unit-check` and `returned-unit-repair` (both 1/0 on this code joined with BATCH-263 0e71c4137).
- All 43 architecture files. They found two faults of this branch, both cured: general code imported a calculation helper (`module-press-law`, now 75/0; the helper moved unchanged beside its refusal), and one evidence download held 33 files (`test-reachability`, cured by merging FEE-28-1 25cdc30fa). Red only here, as in every lane, for want of a real docker or a user other than root: `dependency-boundaries` 17 to 19, `repository-hygiene` 9, `test-lock-observability` 8 and 20.
- Byte for byte: five designs without the choice (the shipped app, a booked record, and one with each kind of price rule) give the same release digests on FEE-28-1 and here; two stored quote digests too, held by a test.
- Not run here: the full CI and the whole unit suite.

## Controls: all 20 run red for their named reason and restored
`pr1-advance-time-not-seen`, `-dated-rule-not-seen`, `-stop-beside-agreed-end`, `-older-runtime-reads-it`, `-correction-lost-between-bills`, `-meter-hours-dropped`, `-settled-named-twice`, `-pause-still-charged`, `-late-entry-without-right`, `-exchange-leaves-it-open`, `-credit-counted-nowhere`, `-wait-refused`, `-return-refused-by-plan`, `-go-on-inside-a-bill`, `-undo-reaches-a-stop`; new: `-early-bill-blocks`, `-costless-period-hides-the-next`, `-second-early-bill-hidden`, `-late-readings-asked-last`, `-ended-hours-left-to-the-next-bill`. The 20 older controls that were re-pointed (18 to 0272, `bc15-too-much-unsaid`, `unit-stock-other-role`) also run red and restored.

## For the join
- Migration 0272 is the next free number here (the brief said 0278): renumber it with the 18 older controls that name it. It restates `booking_fulfil` (0088), `booking_apply` and `booking_owner_live` (0254) whole, and swaps one check constraint so that only a stop may start later than it is recorded.
- Reader rung 195. `test/unit/line-host.test.ts` lists it. CREDIT-AHEAD-1 merges next: three small conflicts; how is in the review of round 2, as for HIRE-CORRECT-1 and REPEAT-BILL-1.

## Not built, and what the owner may change
- The signed-in design page (Builder) has no box for either choice yet; Customize and the assistant have.
- Fixed recurring fees are not lowered by down time. A stop that began and was ended at a wrong time has no undo button.
- "Bill 60.00 by hand" stays on the page after it was billed: no bill counts a credit or a line by hand.
- An exchange does not end down time unless "works again" is ticked. Late entry reaches 31 days.

## Test it yourself
1. Customize, "Down time of …" and "Stop the charge before the return: …" on a record that books something handed over and returned: Review, Approve, Activate now.
2. Book and hand over a unit. Press "… is down", give an earlier time and a reason, and read the sentence before the yes. The page says how long is not charged.
3. "… works again". Then "Stop the charge for …" with a day next week: the page says it stops as planned. "Charge … again" takes it back.
4. Stop it now, return the unit later, press Generate charges: the days between are left out, and the invoice line says why.
