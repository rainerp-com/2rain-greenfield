# PRICE-DAYS-1: a share of a price counts started days, and a monthly price goes by the calendar

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51950247267
Branch `packet/PRICE-DAYS-1` from `2d55460ef` (batch 274). Money: Critical by content. The owner decided both on 25 December 2026. No migration, right, account or setting. One surface reader rung, provisional 240. Joined in BATCH-275 at `560e15878`, surface reader 241 there.
Design read at `d4669c20a`: REVISE, one point (a machine's use beside a monthly price); cured as it proposed (a), its filed points 1 to 4 with it. Code review ACCEPT at `57ba35287`; its filed points 1, 2, 3, 9, 10 (the page's opening) and 11 are cured after it.

## Claims
1. Week 350.00, 28 days 980.00: 3 days 350.00 (the least amount), 9 days and 8 days 12 hours 450.00, 30 days 1,080.00. A day is a started 24 hours from the first charged moment by the local clock; one of 23 or 25 hours is one day.
2. 930.00 a month, 11 June to 1 August: June 620.00, July 930.00, together 1,550.00. A whole month costs its price, in February too; 5 to 14 July 300.00; over New Year 450.00 and 300.00.
3. Once at the end, by month and every 28 days come to the same, also after a late hand-over, an exchange and a corrected return. The line is rounded once, half up.
4. Each day of July carries 930.00 / 31, and the days add up to the bill.
5. A rule approved before replays by bytes and to the cent. A rule made again the new way never gives an issued bill a difference: it is refused in words.
6. The record, the review and the invoice line say "June 11 to 30: 20 of 30 days of 930.00 = 620.00". A voided February billed again says February, and a long price charged whole is told as a whole one ("27 days: 4-week rate 980.00").
7. A machine's use counts in the month whose rent holds that day: 200 hours included, 108 used until 1 July: 0.00.

## Design
- `partialBy: 'startedDays'` on a time price (`cover.ts`): the charged time is rounded up to whole days before any price is chosen, so 8 days 12 hours cost what 9 days cost under every way of adding up. Beside an hour price the time stays in hours and only the share is rounded up.
- `pricingWindow: 'calendarMonth'`, for a month price alone (`occurrences.ts`, `daysOf` in `quote.ts`): a day belongs to the month in which it begins and is counted from each unit's own first charged moment, so a late hand-over counts no day twice. The first month takes the prices of the start, every other those of its first midnight: a corrected start moves none of them.
- **Meters.** Use and an allowance per window or per billed period have the same edges as the rent's days, over midnight. The last day of June is settled when it has ended, so its extra hours come with the next bill. **Least amount** for each window: for each calendar month, also one only touched; the approver reads that.
- **Several prices:** unchanged. "Month" there runs from the day it begins to the same date of the next month, inside the cheapest combination, counted from the hand-over. The calendar month is only for a month price on its own.
- **Old rules:** neither value present is the old way, with the same bytes and digest. `newShareProblem` asks only the plan a change now being saved brings in; a recorded change compiles as before. `fence.startedDays` marks a drafted line.
- **Refused in words:** the share in weeks or months of their own; a share of a day, and of an hour beside a share by started days; the calendar month beside a shorter price or with a least time; a share with "as soon as the 28-day price is reached", as today.
- `billing-generate.ts`: only the mark on a line (`lineFence`), the words of a line (`chargeReasons`) and one sentence of a refusal (`formUnknown`).

## Decisions
- A day is 24 hours from the hand-over in the calendar month too, not each date touched: out 11 June 09:00, back 1 August 09:00 is 51 days, 1,550.00.
- A new version of the week rule needs one stretch (`serviceTerm`): in weeks or months of their own a late hand-over would count a day at each edge twice.
- A stop over the end of a month is counted in each of the two months, so it can come to one started day more than the same stop inside one.
- A share of an HOUR alone stays possible, 2.5 hours at 40.00 = 100.00 (orchestrator, 26 December): the owner spoke of a share of a longer price.
- Units with a meter reading each cannot share one record under the calendar month: refused, as several units with readings are today.

## For the owner
1. No form offers the share of a week; the assistant or a rate plan written out makes it. The form has no least amount either, so your first example would need two more fields there, not one.
2. That example adds whole periods from the longest down without a ceiling: 27 days cost 1,350.00 and 28 days 980.00, as before. The cheapest combination with the same share costs 980.00 from day 20 on.
3. A begun month can no longer be charged whole under a month price alone.

## Controls (`test/evidence/PRICE-DAYS-1.expected-red.json`)
`pd1-share-by-time-used` (1), `pd1-month-by-its-own-days` (2), `pd1-days-from-the-agreed-start` (3), `pd1-old-rule-by-days` and `pd1-other-form-billed-anew` (5), `pd1-hours-cut-at-midnight` (7). Repaired, their code moved: `rs1-months-from-agreed-start`, `bc20-reached-form-billed-on`, `fee28-percentage-on-invoiced-time`, `rc1-weeks-cut-at-month-edge`, `rc1-planned-called-billed`.

## Gates
Run on 26 December in the cloud sandbox (Node 22.24.0, root). After `728be27cc` only the staff review's list of fields and this record changed.
- Types, lint, formatting of the changed files, `regen-shared --check`, boundaries, demo and app release: green.
- Unit: 1,091, 1,299, 1,170, 1,649 and 1,388 passed in parts 1 to 5, walkthroughs 511, compile timing 5. Integration 480, compiler 238, agent 110, web contracts 91, architecture 451.
- Failed in those runs, cured here: `staff-review-kinds` did not know `partialBy` and `calendarMonth`. They are on its list of open fields now, as `partial` and `serviceTerm` are; seen green alone (part 3 was not run whole again).
- Failed by the sandbox, green alone with Node 22.22.2: `determinism` 1, `zone-data-entries` 3. `language-conformance-ledger` was killed for lack of memory; alone 24 passed.
- Red at the base `2d55460ef` too, green on main `96d3ec037`: `new-change-kind` (dry run), web contracts (renderer, one issued view), `test-lock-observability` (container-bearing entry point; matrix downgrade).
- For the orchestrator, they need a user who is not root: `test-lock-observability`, "the matrix refuses to run when it cannot record its lease" and "the wrapper refuses when it cannot record its own lease".
- PostgreSQL at `728be27cc`, 11 files, all green: https://github.com/rainerp-com/2rain-greenfield/actions/runs/51883635213 (the ten the review names, and `rate-card`).
- Controls: the six new and four repaired ones red and restored here; `rc1-planned-called-billed` in https://github.com/rainerp-com/2rain-greenfield/actions/runs/51883637530.

## Test it yourself (10 minutes)
1. Customize, "Price rule for ...": "The price is" per month, billed every calendar month. The preview says 620.00 for June and 930.00 for July. Send, approve, wait for Live, enter 930.
2. A record from 11 June to 1 August: press Generate charges until nothing is new. Two lines, 620.00 and 930.00, each with its days.
3. Or `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu` and `node --import tsx --test test/unit/price-days.test.ts test/postgres/price-days.test.ts`.

## Filed
- Meter readings beside a calendar month, with an allowance per window or billed period, need a reading at the turn of the month at the clock time of the hand-over; until it is there the hours are shown as pending, not lost.
- Units added on the first of a month at another hour than the days begin are refused under a share of a week by started days, as under a price per day; under the calendar month they are taken.
- A draft of a month rule saved before this change and approved after it is not asked for the new values, or must be drafted again. No customer has one.
- "Billing as soon as the price is reached" still says a share moves "with every minute"; it now moves with every day. The refusal stands.
- A set of prices by week share is fixed on the day the time begins; new prices from the next month on do not go with it.
