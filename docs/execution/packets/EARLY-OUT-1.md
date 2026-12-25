# EARLY-OUT-1 — a unit picked up before the agreed start is billed without waiting for it to come back

Status: BUILT (joined by batch 259; full CI green there)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51330596446
Branch `packet/EARLY-OUT-1` from `packet/BATCH-256` with `packet/RATE-START-1` 48c013864, and since round 2 `packet/BATCH-258` 18f22d472 merged (its later tip, with UNIT-EXCHANGE-1, is for the join). Review round 3: ACCEPT at d7f9cfcad; since then only controls, 258's test repairs and this record. For batch 259. Money: Critical. No migration, permission, grant, Customize change kind, AI exception or dependency. Surface reader 165; shards 266 and 267 (273 to 275 in the lane).

## What exists, what was missing, what is built
- Exists: a rule on the actual time refuses every bill when the hand-over is before the agreed start ("Change its start to ...").
- Missing: a contracted record cannot be changed while the unit is out, so a long hire picked up an hour early was billed only once it was back.
- Built: one optional choice on the price rule, "When it goes out earlier than agreed", stored as `earlyHandOver` beside `earlyReturn` in the existing `bindRatePlan` member.

## Review round 2 (REVISE at 3b99c061b), answered
- **B1. A month never billed took the old price after a start moved to an earlier day.** A billed opening now counts only when it is less than a day away; a longer move is decided by the billed time a month holds. Red first with the review's figures: 8,100.00 is 6,600.00 and 11,100.00, under all three choices, each week and in one press; month by month 3,000.00 is 4,000.00; a return inside those days; a start typed a month late. Found beside it: the first month also took the old price through the moment of the start itself. It no longer does; a fee charged once at that moment keeps its price, and where the two differ the review refuses.
- **B2. A price that applies only from a day after the new start** stopped the hire. It is now read at the nearest moment it applies, so billed days keep it and billing goes on. The review that knows of no bill refused too (the page and the first look of Generate): when no price applies it now reads what is billed, and only then. A first month without a billed day and without a price is refused by name, with two ways out that work: put the start back, or publish a price from that day.
- **Words.** "Its start was moved", no longer "by a day or more"; two price lists are named by the day they apply from; from the hand-over it says "Put the hand-over or the start back".
- **Round 1** (895846d5e): every start a live line was counted from carries its prices; the sentence before the yes at Hold and Hand over; eo2 split, eo9 says what it proves.

## Design
- **The choice.** "Charge from the agreed start" (offered first: nothing is charged that was not agreed), "Charge from the hand-over" (the preview and the approver read that the customer pays for time before the agreed start), "Ask for the start to be changed first". The last is stored as nothing: it is what every rule already approved does, byte for byte.
- **One start, one place.** `serviceUseStart` (`service-use.ts`) puts the evidence's `anchor` on the agreed start or on the earlier hand-over before anything is counted. The 28-day clock, the pricing (one stretch, month by month, one price), fees, a minimum term, the days of a line, "charged so far" and Generate all read that one value.
- **A start that moves.** Each live line says, or its dates say, the start it was counted from. A pricing month on the new start takes the price of the billed time in it, or of the same month moved by hours; one never billed chooses its own. Days billed at two prices that meet in one month: refused in words, never guessed. All bills void, or only drafts: priced anew, as before.
- **What is stored.** From the hand-over: always `fence.startedAt`. Any other rule: `fence.agreedAt`, only once a start has moved. Where none moved nothing new is stored, with one exception: a first line dated after the start, because the unit went out a whole billing period late, names the start (amounts and identities are the same).
- **Back before the agreed start.** From the hand-over: the time out is billed, also before the agreed day has come. From the agreed start: refused in words, with the way to charge it, never a silent "nothing to charge".
- **Words.** "Out since 4 May, 08:00, charged from the agreed 09:00." comes first in the reason on the page, in the review and on the invoice line, for a rule with one price too. A long reason gives way to it.
- **A rule made again** under its own name with the other choice is refused while charges counted from the other start are live.

## Claims
1. PostgreSQL, through the page's own Generate charges, on records contracted by a stage of their own: out an hour early and still out after 28 days is billed 1,000.00 from 09:00 or from 08:00, as the rule says, and 2,800.00 under one daily price; a rule without the choice refuses with today's words and drafts nothing.
2. Back before the agreed start: 75.00 from the hand-over; refused from the agreed start, and the way out the sentence names bills 75.00.
3. Issued, voided and billed again: the same line. Corrected across the agreed start after an issued bill, both ways, with prices doubled since: the first bill stands and 56 days cost 2,000.00 at the first prices, in one press.
4. On PostgreSQL, two bills of 28 days with the start moved between them, dearer prices, then moved again and put back: nothing more, by an edited agreed start and by a corrected hand-over. A rule older than the choice, agreed start corrected by an hour: 2,100.00 and 1,000.00 stay (420.00 and 200.00 more before).
5. At random, pure: 420 hires (early, exact, late) add up to one bill of the whole hire; 320 corrected once; 600 with two or three moves, bills issued, credited, drafted, voided; 150 with a new price list each month and moves of hours (483). **New:** 400 hires moved by whole days, a price from any day between the bills: 1,948 bills are what a model that prices each day alone says, 148 are refused where it has no answer (putting the start back always works), and one press comes to the model's sum too.
6. 300 random histories with no moved start, with and without the carried prices: the same bytes, identities and amounts.
7. The form, preview, approver, assistant and staff worker carry the same choice. A form drawn before the choice still posts and keeps "ask".
8. An older program refuses a release that states the choice.
9. On PostgreSQL, reviewed while the unit is out: B1 6,600.00 billed each week; B2 4,200.00, then 6,900.00 after the start moved to before the price; the refusal by name.
10. Beside "as soon as the 28-day price is reached": out an hour early, 1,000.00, corrected to twelve hours late: 7,000.00 to day 200, on PostgreSQL and pure. 200 random hires, each corrected three times: every one equals one bill. Ten days later: "billed too much so far", 300.00, and later bills take it off; under another rule it is refused aloud (listed below).

## Limits, listed
- **Several units**: three units on one booking are proven on the pure engine only. The form books one named unit per record, so PostgreSQL has one unit per record.
- A record billed by two rules, one of them older: the older one still refuses all of it, by name.
- A recurring fee, charged from the hand-over: a corrected hand-over moves its periods, so issued fees must be voided first. It says so. The form makes no such fee.
- Meter readings taken before the agreed start stay pending when time is charged from it (the form makes no meters). The general Customize form for `bindRatePlan` offers neither this choice nor the early-return one; the signed-in price form and the assistant do.
- The booking itself still refuses a hand-over before the booked time, so an early one is booked from the earlier hour.
- **One billed day decides the price of its whole new month**, and after a move of more than a day even one billed hour: a month can cost 3,100.00 instead of 6,200.00 after the price doubled. In the customer's favour when prices rose. Listed for the owner, not changed.
- **A start moved days LATER, under a rule without the 28-day trigger, is refused aloud** ("already issued more than the record now owes") until those bills are voided or the start is put back, also when the whole time already costs more: 2,000.00 billed, 4,600.00 owed, refused. Older than this packet.
- **After such a move under the 28-day trigger no invoice line names the days between**: "day 0 to 28", then "day 31 to 59". The money is right (2,100.00 for 57 days).
- Lines billed before this packet whose start had already moved do not say it; their start is read from their dates.
- N3: "no time to charge" also stops a once-only fee of the same Generate. N4: back before the agreed start and asked before that hour: "not due yet". N5: the last bill still says "Out since". N7: a once-only rule shows the sentence about time. N9 (older): an hour/day/week set month by month across the spring clock change can end in "cover state limit exceeded", without a sentence. The sentence before the yes stands on the page only: the assistant's plan does not carry it.

## For the owner ("Owner may change")
1. "Charge from the agreed start" is offered first. A rule already live keeps asking for the start to be changed. To choose, roll it back and make it again: **it then has no prices until they are entered again, and every hire billed under the old one and still out, also one that went out on time, is refused at its next bill until those bills are voided. So change it when no billed hire is out.**
2. Back before the agreed start under that choice: refused with the reason, not billed at 0.00, so nobody misses that it was out.
3. A start moved by days after a price change: a pricing month that holds ONE billed day keeps that day's price for all of it (3,100.00 instead of 6,200.00). The alternative is to let a part below one day, or below some days, not count.

## Joined with BATCH-258
- **One billing truth** (`reviewArrearsCharges`): the start, the refusals, the service end, back before the start, the checkpoint (left alone under `orWhen`; no control can show it, because BILL-AT-CAP-1's `unbilledPeriod` finds the next period either way), the carried prices; only then BILL-AT-CAP-1's copy of the evidence, its review and "billed too much". One function words every refusal of the calculation, in all three places that ask it.
- **A line keeps** `pricedAt`, `reached`, `startedAt` or `agreedAt`, and `quantity`. `refuseStoppedCharge` stays first.
- **BOOKED-STAGES-1.** `hoursNotBillable` leaves out rules that made the choice from its `early` part only. `movedAcrossPrices`, `movedBeforePrices` and `returnedBeforeStart` name the action that makes a locked record editable; not where the way out is a void or the hand-over.
- Its `rate-remade-world.ts` replaces this branch's copy. `lineFence` needs `coverage` and `set`; `coverageEvidence` returns `billedFrom`. For DAILY-STEP: ask the review what is due, never the agreed start.

## Controls (`test/evidence/EARLY-OUT-1.expected-red.json`, 21)
`eo1-hour-before-start-charged`, `eo2-start-not-moved`, `eo2-refusals-left-out`, `eo3-old-rule-clamped`, `eo4-no-choice-becomes-a-choice`, `eo5-moved-months-priced-anew`, `eo6-old-reader-admits`, `eo7-approver-not-told`, `eo8-rule-remade-with-other-start`, `eo9-start-not-kept-with-line`, `eo10-line-silent`, `eo11-only-the-first-start-carried`, `eo12-agreed-start-edited-prices-anew`, `eo13-billed-period-loses-its-checkpoint`, `eo14-two-prices-guessed`, `eo15-early-hours-untold`. New: `eo16-new-month-at-old-price` (B1), `eo17-carried-price-not-applied-yet` (B2), `eo18-reached-line-without-its-start` (shows a refusal said aloud, "counted it from another start", not billing that stops in silence), `eo19-too-much-from-other-start`, `eo20-hours-said-not-billable`.
All 21 red and restored in the sandbox at b1640731f, whose code is this one's; `eo12` has a new text (the start is gathered elsewhere now). Red and restored after the join too: all 11 of RATE-START-1, all 21 of BILL-AT-CAP-1 and `bs1-hours-not-warned`.

## Gates (round 2, joined with BATCH-258; Node 22.22.2, sandbox PostgreSQL 16)
- PostgreSQL, 67 files, 350 passed, 0 failed: `early-out-earlier` 5 (new), `early-out-moves`, `early-out`, `booked-stages*`, `bill-at-cap*`, `ready-to-bill*`, `rate-*`, every `billing-*`, `charge-so-far*`, `generate-pool`, `pool-of-one`, `customer-price-form`, `time-billing*`, `rated-sources`, `builder-line-billing`, `rental-invoice-journey`, `staff-stored-charge`, `engine-role-binding`, `build-eval-rate-plans`, `narrow-screens-charges`, `booking-times`, `booking-slot-tracked`, `-ui-tasks`, `owner-clicks-rental`, `-rate-card`, `-bill-at-cap`, `-booked-stages`, `three-in-one-rental`, `-rates`, `-long-rates`, `-together`, `-money-in`. After they started, one comment moved and 258's test repairs came in.
- Unit 3,561 passed, 1 failed (below), compile-perf 5 (alone on the machine; it runs out of time beside other suites), walkthroughs 482, integration 475, compiler 237.
- **Two tests are red by the promised shard numbers alone**: `pack-postgres-shards` "the tree is packed" and architecture "numbered 1..N without a gap", because 273 to 275 leave a gap here. With 265 to 267 the first is green (tried, not committed); the join packs them.
- Architecture 402 passed, 7 failed: that one and the known six (real Docker, a user other than root).
- Typecheck, production build, app and demo release, eslint and prettier on touched files, `regen-shared --check`, `expected-red validate`: green.

## Not verified
Full CI and GitHub's 256 MB database (the three new files peak at 124 MB). Browser specs. Whether the live assistant follows the guidance (no model call). `check:language-coverage` and `check:reachability` need a whole CI run. Several units, meters and recurring fees with a moved start are proven on the pure engine only.

## Test it yourself
1. Customize, "Price rule for ...": per day, every 28 days, "When it goes out earlier than agreed": "Charge from the hand-over". Send, approve, enter 100.
2. Order from 09:00, Hold from 08:00: before the yes you read "The contract starts at 09:00. This time is charged from 08:00."
3. Bill 28 days and issue. Publish 200 with an earlier "Applies from". Change the order's start by an hour, twice: Generate charges says "Nothing new to charge".
4. Or run it (4 minutes), after `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`: `node --import tsx --test test/postgres/early-out-moves.test.ts`.
