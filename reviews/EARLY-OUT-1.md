Verdict: ACCEPT
d7f9cfcadaa80f7c8089ea7d8c250116e52b0c12

Round 3. Read: the packet's own commits after 3b99c061b (677414913, f45f2cc20, 8218ff7f6, d7f9cfcad), what the two merges of BATCH-258 (321d7260f, a5bd962c8) changed by hand, and the joined code against 258 as a whole. The pure functions of this SHA were run with node in a folder of my own; no pnpm, no database. The branch moved while I read: 1866141b0, 68d934088, a62b8f0fb change only controls and bring 258's test repairs. No packet code changed; I read them.
No silent money, booking or permission defect of medium or higher severity was found.

## Round 2's defects
- **B1 (a month never billed took the old price): cured at the cause.** `nearestPin` counts an opening only when it is less than a day away. The cause had a second door, which the lane found itself: the moment of the start carried its price into the first month. That is closed too; a fee charged once there keeps its price, and where the two differ it refuses. All of round 2's hires come right (6,600.00 and 11,100.00), and billed each period, in one press and without carried prices they give one sum.
- **B2 (a price that applies only from a day after the new start stopped the hire): cured.** `withinValidity` reads a carried list at the nearest moment it applies. At its own opening it changes nothing: a list was chosen there because it applied there. The first review, which knows of no bill, reads what is billed only when no price is found. What still has no price is refused by name, and both ways out it names work in the lane's test.
- **The limit** (one billed day decides its whole month) is written as it is, for the owner.

## Money, with a model of my own
Blocks of hours, days, weeks and 28 days searched for the least cost, no engine code in the truth. Starts moved up to 25 days earlier or later, up to four times, by minutes to days; bills in between, issued, left as drafts or voided.
- **One stretch** (each 7 days, 28 days, month, and "as soon as the 28-day price is reached"), prices constant and changing: about 700 hires run to their return. Every one that was billed ended at the least cost of the whole hire, or said exactly how much too much is billed. The differences I looked into were my model's (a voided bill's price, the November clock change).
- **Period by period and one daily price** (28-day periods and calendar months), new price lists between the bills: about 2,100 presses, each equal to the model that prices each period by itself; about 300 refusals for two prices in one period, all justified, none missing. Two sums differed: in one hire the model and the engine put the end of a bill on another day; in the other, a day that cost nothing because the long price was already reached does not count as billed. Both agree with the rule as written.
- **Beside BILL-AT-CAP-1**: an hour early, 1,000.00, corrected to twelve hours late: 7,000.00 on day 200. Earlier, later, twice, back again, across billed periods: billing never stopped, and nothing issued was above the least cost without being said (one draft from before a correction is N6).
- **Days**: moved only to earlier, each moment stands on one line. Moved later, one corrected line says it covers all days of the total. That is BILLING-FOLLOWUPS-1's own rule, and the sum is right.
- **An issued line** never changed in those runs; only drafts are withdrawn (`liveCoverage`).

## The join with 258
- `reviewArrearsCharges` has the order round 2 asked for: start, refusals, service end, back before the start, checkpoint, carried prices, and only then `structuredClone(evidence)`. One function (`wordsFor`) words the refusals in all three places.
- The fence keeps `startedAt` or `agreedAt`, `reached`, `pricedAt` and `quantity`. `refuseStoppedCharge` stays first; `readsOnHeldConnection` and `together` are kept.
- `hoursNotBillable` leaves out rules with the choice from its early part only. The three codes are in `EDITS_RECORD`; a void or a hand-over as way out does not send the person to an edit.
- No older test was weakened in the merge. RATE-START-1's sentence is asked for in full again.

## Not blocking
- N1. **The checkpoint guard has no control, because nothing turns red without it.** I took `!hasBillingPriceReached(plan)` away: all four tests of `early-out-cap` stay green, and 95 random hires still ended at the right sum. `unbilledPeriod` (BILL-AT-CAP-1) is what keeps billing going. Keep the guard. `eo18` is honest about the line it breaks, but it shows a refusal said aloud ("counted it from another start"), not billing that silently stops; its claim should say so. The 7,000.00 case itself is a real PostgreSQL test.
- N2. Under other rules, a start moved later by days is refused aloud ("negative difference") until those bills are voided or the start is put back, also when the whole time already costs more than is billed (2,000.00 billed, 4,600.00 owed, refused after the return). Loud, and older than this packet. The record says only "under another rule it is refused"; list it with this example. Between two periods such a hire says nothing yet (1,800.00 billed, 1,600.00 of time so far); the next bills take it off.
- N3. After a start moved three days later under the 28-day price, the first invoice reads "day 0 to 28" and the next "day 31 to 59". The money is right (2,100.00 for 57 days), but no line names days 28 to 31. A sentence on that line would help the customer.
- N4. `movedAcrossPrices` for the fee case says "days that were billed at different prices", which is not true there (a fee and a month never billed). The form makes no such rule.
- N5. Comment in `booking-billing-hours.ts`: `earlyChargeNotice` does not exist; it is `earlyHoursNotice`.
- N6. `Hire.press` in the test helper returns when nothing is due and leaves an outdated draft; Generate withdraws it. `credit` in the cap test is never counted.

## Controls
- All 21 texts occur once; so do those of RATE-START-1, BILL-AT-CAP-1, BOOKED-STAGES-1 and COST-MANY-1.
- Run here: eo13, eo14, eo16 (4 of its 12 tests), eo17, eo19: each red, with the text it names. eo18 and eo20 need PostgreSQL: read only.

## Must be written before BUILT
- Status STOP and `@@CONTROLS@@`: the result of all 21 controls at the final head, eo12 with its new text.
- Gates of round 2: PostgreSQL (`early-out`, `early-out-moves`, `early-out-earlier`, `rate-start*`, `rate-rule-remade`, `booked-stages*`, `bill-at-cap*`, `charge-so-far*`, every `billing-*`), unit, integration, compiler, architecture, typecheck, production build. The numbers there now are round 1's, from before the join.
- "The joins above were read, not run" contradicts claim 10; "the two new files" are three.

## Join notes for BATCH-259 (tried in memory against its tip 9d1c2889b)
- Merges cleanly with 258's tip. With 259 six files conflict: `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts` (regenerate), and two by hand:
  - `staff-design-screen.ts`: keep all three exceptions, `TICKS`, `EXCHANGE` (bookedRecord) and `EARLY_START_CONTROL` (priceRule). If the last is lost, every price rule from the form is refused.
  - `test/helpers/rate-hires.ts`: keep this packet's `book(booked, late)` and 259's `tool(name)`, which `exchange` needs; `late` stays in every clock step.
- **Numbers**: reader 165 is alone (162 and 171 around it, 163 and 164 promised elsewhere); no migration, so 0254 and 0255 stay; shards 273 to 275 are free there. Two matrices of 134 and 133 jobs, under 256 each. `eo6` names 165: change both if it moves.
- **UNIT-EXCHANGE-1**: write one test. A unit out an hour early, billed, exchanged, then its FIRST hand-over corrected: the start is the earliest leg, so an exchange must not move it. The exchange step shows no early sentence, which is right.
- **DAILY-STEP** (off): ask the review what is due, never the agreed start.
- **COST-HIDDEN-1**: the early sentence names times only; nothing to withhold.
- **Later pieces**: BILL-LINES-STAGE-1, INVOICE-WORDS-1 and RETURN-CREDIT-1 also write the fence and the reason: keep `startedAt` or `agreedAt`, `reached`, and the reason's `lead` first.
- After the join run all `eo`, `rs1`, BILL-AT-CAP-1's controls and `bs1-hours-not-warned`.

## Not verified
Every PostgreSQL file, eo18, eo20 and the other controls that need a database; clicked pages, typecheck, build, full CI; the join with 259 beyond text and numbers; time across the clock changes, several units, meters and recurring fees with moved starts (the lane's tests or round 2 only).
