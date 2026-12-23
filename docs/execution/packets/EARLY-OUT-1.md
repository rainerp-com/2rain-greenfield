# EARLY-OUT-1 — a unit picked up before the agreed start is billed without waiting for it to come back

Status: STOP (review round 2 says REVISE at 3b99c061b; it is being fixed on this branch)
CI tier: pending full
Branch `packet/EARLY-OUT-1` from `packet/BATCH-256` 38bb5b898 (its final tip, merged in review round 1) with `packet/RATE-START-1` 48c013864 merged. Money: Critical. No migration, permission, grant, Customize change kind, AI exception or dependency. One surface reader rung (154, provisional).

## What exists, what was missing, what is built
- Exists: a rule on the actual time refuses every bill when the hand-over is before the agreed start ("Change its start to ...").
- Missing: a contracted record cannot be changed while the unit is out, so a long hire picked up an hour early was billed only once it was back.
- Built: one optional choice on the price rule, "When it goes out earlier than agreed", stored as `earlyHandOver` beside `earlyReturn` in the existing `bindRatePlan` member.

## Review round 1 (REVISE at 895846d5e), answered
- **B1. Billed time was priced again when the start moved a second time**, and under any rule when the AGREED start was edited after dearer prices were published (AGREED-START-PRICES-1, folded in). Now the prices of EVERY start a live line was counted from are carried (`movedTermPins`, one function; one stretch keeps its own `pricedAt` besides). Red first with the review's sequences: 8,100.00 for 5,600.00 before, nothing more now.
- **B2. Before the yes** at Hold and Hand over (and Change hours, once a page offers it): "The contract starts at 09:00. This time is charged from 08:00.", or "... It is charged from then: the time before is not charged." No amount, so it is the same for everybody. A one-press action stops at the review when it has this to say.
- **eo2** is split in two; **eo9** says what it proves (a refusal); new: eo11 second move, eo12 agreed start, eo13 checkpoint, eo14 two prices, eo15 the sentence.
- Notes. Done: N1 (owner's note), N2 (`voidingWords`, "another start"), N6 (the approver reads that a minimum term and a start fee count from the hand-over too), N8 (B1). Listed below: N3, N4, N5, N7, N9.

## Design
- **The choice.** "Charge from the agreed start" (offered first: nothing is charged that was not agreed), "Charge from the hand-over" (the preview and the approver read that the customer pays for time before the agreed start), "Ask for the start to be changed first". The last is stored as nothing: it is what every rule already approved does, byte for byte.
- **One start, one place.** `serviceUseStart` (`service-use.ts`) puts the evidence's `anchor` on the agreed start or on the earlier hand-over before anything is counted. The 28-day clock, the pricing (one stretch, month by month, one price), fees, a minimum term, the days of a line, "charged so far" and Generate all read that one value.
- **A start that moves.** Each live line says, or its dates say, the start it was counted from. A pricing month on the new start takes the price of the billed time in it; one never priced before chooses its own. Moved by less than a day, only the bounds shift. Moved by a day or more so that days billed at two prices meet in one pricing month: refused in words, never guessed. All bills void, or only drafts: priced anew, as before.
- **What is stored.** From the hand-over: always `fence.startedAt`. Any other rule: `fence.agreedAt`, only once a start has moved. Where none moved nothing new is stored, with one exception: a first line dated after the start, because the unit went out a whole billing period late, names the start (amounts and identities are the same).
- **Back before the agreed start.** From the hand-over: the time out is billed, also before the agreed day has come. From the agreed start: refused in words, with the way to charge it, never a silent "nothing to charge".
- **Words.** "Out since 4 May, 08:00, charged from the agreed 09:00." comes first in the reason on the page, in the review and on the invoice line, for a rule with one price too. A long reason gives way to it.
- **A rule made again** under its own name with the other choice is refused while charges counted from the other start are live.

## Claims
1. PostgreSQL, through the page's own Generate charges, on records contracted by a stage of their own: out an hour early and still out after 28 days is billed 1,000.00 from 09:00 or from 08:00, as the rule says, and 2,800.00 under one daily price; a rule without the choice refuses with today's words and drafts nothing.
2. Back before the agreed start: 75.00 from the hand-over; refused from the agreed start, and the way out the sentence names bills 75.00.
3. Issued, voided and billed again: the same line. Corrected across the agreed start after an issued bill, both ways, with prices doubled since: the first bill stands and 56 days cost 2,000.00 at the first prices, in one press.
4. On PostgreSQL, two bills of 28 days with the start moved between them, dearer prices, then moved again and put back: nothing more, by an edited agreed start and by a corrected hand-over. A rule older than the choice, agreed start corrected by an hour: 2,100.00 and 1,000.00 stay (420.00 and 200.00 more before).
5. At random, pure: 420 hires (early, exact, late) add up to one bill of the whole hire. 320 corrected once. 600 with two or three moves of minutes to ten days, bills issued, credited, drafted, voided one or all: billed time ends exactly at its first prices, or a credit is asked for. 150 with a new price list each month (483 moves): every month keeps the price it was first billed at, by the test's own model.
6. 300 random histories with no moved start, with and without the carried prices: the same bytes, identities and amounts.
7. The form, preview, approver, assistant and staff worker carry the same choice. A form drawn before the choice still posts and keeps "ask".
8. An older program refuses a release that states the choice.

## Limits, listed
- **Several units**: three units on one booking are proven on the pure engine only. The form books one named unit per record, so PostgreSQL has one unit per record.
- **"Cannot be edited while out"** is BOOKED-STAGES-1's lock and not on this base. Here the record has a stage "Contracted" that limits its bookings.
- A record billed by two rules, one of them older: the older one still refuses all of it, by name.
- A recurring fee, charged from the hand-over: a corrected hand-over moves its periods, so issued fees must be voided first. It says so. The form makes no such fee.
- Meter readings taken before the agreed start stay pending when time is charged from it. The form makes no meters.
- The general Customize form for `bindRatePlan` offers neither this choice nor the early-return one; the signed-in price form and the assistant do.
- The booking itself still refuses a hand-over before the booked time, so an early one is booked from the earlier hour.
- A start moved by a day or more can keep the old price for the whole pricing month that holds billed days, also for its days not billed yet.
- Lines billed before this packet whose start had already moved do not say it; their start is read from their dates.
- N3: "no time to charge" also stops a once-only fee of the same Generate. N4: back before the agreed start and asked before that hour: "not due yet". N5: the last bill still says "Out since". N7: a once-only rule shows the sentence about time. N9 (older): an hour/day/week set month by month across the spring clock change can end in "cover state limit exceeded", without a sentence.
- The sentence of B2 stands on the page only: the assistant's plan does not carry it.

## For the owner ("Owner may change")
1. "Charge from the agreed start" is offered first. A rule already live keeps asking for the start to be changed. To choose, roll it back and make it again: **it then has no prices until they are entered again, and every hire billed under the old one and still out, also one that went out on time, is refused at its next bill until those bills are voided. So change it when no billed hire is out.**
2. Back before the agreed start under that choice: refused with the reason, not billed at 0.00, so nobody misses that it was out.
3. A start moved by days after a price change: a pricing month that holds billed days keeps their price.

## Join notes
- **BILL-AT-CAP-1** (a9f2c57a6): `startService` runs before `reachedPeriod`. With `orWhen` set, `movedPeriodStart` must leave the checkpoint where it is (never before the start), or nothing is ever billed again after a correction: test and control (review: 6,800.00 on days 58 to 200). Set `options.owed` in its early return too. `timeChargeWords`: `lead`, then its `early`, both also when nothing else fits. Keep the `handOver` branch in BOTH catches of its `rate`.
- **BOOKED-STAGES-1** (3c44f35f0): ORDER, instead of the earlier "must skip". `hoursNotBillable` finds `early` only for plans WITHOUT `earlyHandOver`; for the others `earlyHoursNotice` (`booking-early-charge.ts`) stands at the same places of the Task review. Run `early-out-moves` and its `booked-stages-billing`; controls eo15 and bs1-hours-not-warned. `billing.returnedBeforeStart` goes into `EDITS_RECORD`, with charges issued `ELSEWHERE`; `billing.movedAcrossPrices` too. "Not billed until the unit is back" goes only for rules that made the choice.
- **BATCH-257 and later**: reader 154 is taken there; take 157 or later, once, and correct "54 !== 154" in eo6. Shards 254 and 255 are provisional. `lineFence` now needs `coverage` and `set`; `mergedPins` lets the review's own pins win. `coverageEvidence` returns `billedFrom`, not `startedAt`.
- **RATE-START-1**: its rung is 153 and its shards 252, 253 and 255 here; its rollback world is `billing-remade-world.ts`, because BATCH-256 has another `billing-rollback-world.ts`.
- **DAILY-STEP**: ask the review what is due, never the agreed start.

## Controls (`test/evidence/EARLY-OUT-1.expected-red.json`; all 16 and the re-pointed one red and restored in the sandbox)
`eo1-hour-before-start-charged`, `eo2-start-not-moved`, `eo2-refusals-left-out`, `eo3-old-rule-clamped`, `eo4-no-choice-becomes-a-choice`, `eo5-moved-months-priced-anew`, `eo6-old-reader-admits`, `eo7-approver-not-told`, `eo8-rule-remade-with-other-start`, `eo9-start-not-kept-with-line`, `eo10-line-silent`, `eo11-only-the-first-start-carried`, `eo12-agreed-start-edited-prices-anew`, `eo13-billed-period-loses-its-checkpoint`, `eo14-two-prices-guessed`, `eo15-early-hours-untold`. Re-pointed: `rs1-other-form-billed-anew`; without its check a moved start is now refused too (the carried price list is not the new rule's), so its claim says that.

## Gates (round 1)
- PostgreSQL (Node 22.22.2, sandbox PostgreSQL 16), 48 files, 257 passed, 0 failed: `early-out-moves` 8 (new), `early-out` 8, `rate-start` 8, `-corrections` 10, `rate-rule-remade` 9, `rate-card` 18, `rate-price-form` 9, `customer-price-form` 15, all 22 `billing-*` 107, the four `charge-so-far*` 20, `booking-times` 5, `booking-slot-tracked` 2, `-ui-tasks` 4, `rental-invoice-journey` 5, `engine-role-binding` 5, `build-eval-rate-plans` 6, `staff-stored-charge` 2, `time-billing` 10, `narrow-screens-charges` 1, `owner-clicks-rental` 1, `three-in-one-rental`, `-together`, `-rates`, `-long-rates` 1 each (the last two failed first on RATE-START-1's new sentence; they now read it as BATCH-258 does).
- Unit 3,431 (three core shards) and compile-perf 5; integration 475, compiler 236; 0 failed. Architecture 403 passed, 6 failed: the known six. The walkthrough shard did not run (it waited for the architecture lock).
- Typecheck, production build, eslint and prettier on touched files, boundaries, app release, `regen-shared --check`, `expected-red validate` (5,408): green.
- Before it, by the build lane at 895846d5e: 31 PostgreSQL files 201 passed, unit 3,808, integration 475, compiler 243, 0 failed; architecture 403 passed and the six that also fail on `packet/BATCH-256` in a sandbox (real Docker, a user other than root).

## Not verified
Full CI and GitHub's 256 MB database (the two new files peak at 122 MB). Whether the live assistant follows the guidance (no model call). `check:language-coverage` and `check:reachability` need a whole CI run. The joins above were read, not run.

## Test it yourself
1. Customize, "Price rule for ...": per day, every 28 days, "When it goes out earlier than agreed": "Charge from the hand-over". Send, approve, enter 100.
2. Order from 09:00, Hold from 08:00: before the yes you read "The contract starts at 09:00. This time is charged from 08:00."
3. Bill 28 days and issue. Publish 200 with an earlier "Applies from". Change the order's start by an hour, twice: Generate charges says "Nothing new to charge".
4. Or run it (4 minutes), after `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`: `node --import tsx --test test/postgres/early-out-moves.test.ts`.
