# EARLY-OUT-1 — a unit picked up before the agreed start is billed without waiting for it to come back

Status: STOP (work in progress: gates are still running)
CI tier: pending full
Branch `packet/EARLY-OUT-1` from `packet/BATCH-256` 696149f3f with `packet/RATE-START-1` merged. Money: Critical. No migration, permission, grant, Customize change kind, AI exception or dependency. One surface reader rung (154, provisional).

## What exists, what was missing, what is built
- Exists: a rule on the actual time refuses every bill when the hand-over is before the agreed start ("Change its start to ...").
- Missing: a contracted record cannot be changed while the unit is out, so a long hire picked up an hour early was billed only once it was back.
- Built: one optional choice on the price rule, "When it goes out earlier than agreed", stored as `earlyHandOver` beside `earlyReturn` in the existing `bindRatePlan` member.

## Design
- **The choice.** "Charge from the agreed start" (offered first: nothing is charged that was not agreed), "Charge from the hand-over" (the preview and the approver read that the customer pays for time before the agreed start), "Ask for the start to be changed first". The last is stored as nothing: it is what every rule already approved does, byte for byte.
- **One start, one place.** `serviceUseStart` (`service-use.ts`) puts the evidence's `anchor` on the agreed start or on the earlier hand-over before anything is counted. The 28-day clock, the pricing (one stretch, month by month, one price), fees, a minimum term, the days of a line, "charged so far" and Generate all read that one value.
- **Corrections.** Charged from the agreed start, a hand-over before it moves nothing. Charged from the hand-over, the start itself can move: each line keeps the start it was counted from (`fence.startedAt`, in the JSON it already stores). The next review moves the billed periods and their pinned prices to the nearest period of the new start, so billed time keeps its price and one press still bills the next period.
- **Back before the agreed start.** From the hand-over: the time out is billed, also before the agreed day has come. From the agreed start: refused in words, with the way to charge it, never a silent "nothing to charge".
- **Words.** "Out since 4 May, 08:00, charged from the agreed 09:00." comes first in the reason on the page, in the review and on the invoice line, for a rule with one price too. A long reason gives way to it.
- **A rule made again** under its own name with the other choice is refused while charges counted from the other start are live.

## Claims
1. PostgreSQL, through the page's own Generate charges, on records contracted by a stage of their own: out an hour early and still out after 28 days is billed 1,000.00 from 09:00 or from 08:00, as the rule says, and 2,800.00 under one daily price; a rule without the choice refuses with today's words and drafts nothing.
2. Back before the agreed start: 75.00 from the hand-over; refused from the agreed start, and the way out the sentence names bills 75.00.
3. Issued, voided and billed again: the same line. Corrected across the agreed start after an issued bill, both ways, with prices doubled since: the first bill stands and 56 days cost 2,000.00 at the first prices, in one press.
4. At random: 420 hires (229 early, 78 exact, 113 late) under seven price sets, three billing rhythms and both clock changes. The bills add up to one bill of the whole hire and, priced as one stretch, to the least cost found by a search of the test's own; no moment is on two lines. 320 hires billed, prices doubled, then corrected across the agreed start: 316 end at the first prices, 4 are refused as "needs a credit".
5. The form, preview, approver, assistant and staff worker carry the same choice. A form drawn before the choice still posts and keeps "ask".
6. An older program refuses a release that states the choice.

## Limits, listed
- **Several units**: three units on one booking are proven on the pure engine only. The form books one named unit per record, so PostgreSQL has one unit per record.
- **"Cannot be edited while out"** is BOOKED-STAGES-1's lock and not on this base. Here the record has a stage "Contracted" that limits its bookings.
- A record billed by two rules, one of them older: the older one still refuses all of it, by name.
- A recurring fee, charged from the hand-over: a corrected hand-over moves its periods, so issued fees must be voided first. It says so. The form makes no such fee.
- Meter readings taken before the agreed start stay pending when time is charged from it. The form makes no meters.
- The general Customize form for `bindRatePlan` offers neither this choice nor the early-return one; the signed-in price form and the assistant do.
- The booking itself still refuses a hand-over before the booked time, so an early one is booked from the earlier hour.

## For the owner ("Owner may change")
1. "Charge from the agreed start" is offered first. A rule already live keeps asking for the start to be changed: roll it back and make it again to choose.
2. Back before the agreed start under that choice: refused with the reason, not billed at 0.00, so nobody misses that it was out.

## Join notes
- **BILL-AT-CAP-1** (796f490a4, tried, not pushed): `startService` runs before `reachedPeriod`. In `timeChargeWords` both packets say something first: this one's `lead`, then its `early`, and both when nothing else fits. Keep the `handOver` branch of the catch in its `rate`. Keep both keys in the reader list. Run `early-out*` and its corrected test for all three choices.
- **BOOKED-STAGES-1** (feeb15226): `hoursNotBillable` must skip `early` for a plan whose source has `earlyHandOver`, or Hold warns of hours that are billed. Add `billing.returnedBeforeStart` to `EDITS_RECORD`; `issuedChargesUnmatched(..., handOver)` says to void, so it takes its `ELSEWHERE` fact. Its form and three-in-one designs get the new control. Its line "not billed until the unit is back" then goes.
