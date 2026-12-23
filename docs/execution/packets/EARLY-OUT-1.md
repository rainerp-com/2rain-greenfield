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
