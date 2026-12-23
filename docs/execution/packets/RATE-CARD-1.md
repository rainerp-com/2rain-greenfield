# RATE-CARD-1 — hourly, daily, weekly and monthly prices in one rule; the cheapest is charged and the bill says why

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51199509367
Branch `packet/RATE-CARD-1` from `packet/BATCH-253` 3fe4ec9f6 with `claude/older-controls-254` merged. Money: Critical. No migration, permission, grant, Customize change kind, AI exception or dependency. One surface reader rung (149, provisional).

## What exists, what was missing, what is built
- Exists: the engine takes several rates in one time component and charges the cheapest combination (`cover.ts`, `bestCover`). Its arithmetic is unchanged.
- Missing: `draftPriceRule` and the forms carried one rate per rule; nothing said which rate made an amount.
- Built: (1) "Price rule for ..." takes more time prices beside the first, by ticks; (2) the price form takes them all, publishes one revision and lists each; (3) the review, the invoice line and the record name the rates used and why; (4) exact figures on PostgreSQL and a clicked journey.

## Review round 1 (REVISE d4175e954): what changed
- **B1.** Several prices without a month price now write `pricingWindow: 'fourWeek'` (ADR-0083; no engine change; one-price rules keep their bytes). My own search over 1 to 120 days finds nothing cheaper for day/week, day/week/4 weeks and hour/day/week/4 weeks. With a month price the form, the preview, the drafter text and the approver say the same sentence: each month is priced on its own. The owner's four prices: largest difference 0.00 from 4 May, 1 April and 10 November; 200.00 from 20 February (39 or 40 days cost 1,800.00 against 1,600.00) and 100.00 from 20 October (76 days). All five prices: at most 300.00 more; 56 days cost 1,900.00.
- **One word differs from the ruling, proven by a test:** months count from the **agreed start**, not the hand-over (the engine's anchor). All sentences say "agreed start". See "For the owner", 1.
- **B2.** "Took over" is said only when the earlier bills are the engine's own price of the time before, without that rate. 9, 10 and 30 days no longer say it; 21 days does.
- **B3.** The record page says "will be on the bills before this one" for bills that are only worked out; "billed already" is only for stored lines.
- Small: day and month defined on form and preview; the preview names the text field that takes the reason; "at new prices" when the rate changed in mid-hire; "1 earlier month"; the customer form says the whole set must be typed. Not done: a note when all prices are 0.00.

## For the owner (nothing changed)
1. **Handed over later than agreed, the cheapest combination can be missed.** Agreed from 1 April, handed over on the 20th, out exactly three weeks: 1,500.00, not 1,000.00, because the month ends on 1 May as agreed (11 days 800.00, 10 days 700.00). The same can happen with 4-week windows. A way out should be to correct the agreed start before billing; not run. Counting from the hand-over is an engine ruling on time.
2. A rule with ONE week price has the month edge too: five weeks at 400.00 cost 2,400.00. It must replay, so it stays until the owner decides.

## Claims
1. A rule with several time prices is one plan with one slot for each. It states no combination, which is the engine's cheapest. A rule with one price keeps the bytes it had. The staff worker rebuilds the rule whole; the AI drafter drafts the same bytes.
2. Every price is typed, checked, stored and shown together. A missing one is refused by name ("Enter the price per week"). A price that can never be the one charged (a week above seven days, a day above a week) is a warning on the review, worked out by the engine, never a refusal.
3. The reason is the engine's own: the quote hands over its winning blocks (`timeWindows`, outside its digest), and "cheaper than" is the same cover run without the longest rate used. Only a rule of several plain rates has it: a rule with one rate, a cap, a minimum or a discount keeps its quote's bytes. A bill that falls says so: "3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00. The monthly rate took over: 800.00 is billed already, so this bill is 200.00 instead of 400.00."
4. The reason is written on the invoice line when it is drafted, in the first plain text field of its lines ("Item" on an invoice made by these forms), and stays after issue. The record page explains the part not billed yet.
5. Different prices: one customer's own set of four is proved through PostgreSQL (three weeks 700.00; another customer still 1,000.00). Price lists use the same table and form; not run with several rates.

## Exact figures (25 / 100 / 400 / 1000; `rate-card` on PostgreSQL)
| Time out | Billed |
|---|---|
| 6 hours, same day | 100.00 (day) |
| 5 days | 400.00 (week) |
| 3 weeks, billed at the end | 1,000.00 (month) |
| 3 weeks, billed every 7 days | 400.00, 400.00, 200.00 |
| 38 days from 4 May | 1,400.00 (month of 31 days, then a week) |
| Agreed 3 weeks, back after 2 days | 200.00 |
| Agreed 2 days, back after 9 | 600.00 |
| 3 weeks, 2 units on one record (agreed time) | 2,000.00 |
| Back after 9 / 10 days, billed every 7 days | 400.00, then 200.00 / 300.00 |
| Day 100, week 400: 35 days at the end | 2,000.00 (was 2,300.00) |
| Day, week, 4 weeks 900: 30 / 56 days, every 28 days | 900.00 + 200.00 / 900.00 + 900.00 (56 days was 2,100.00) |
| 3 weeks, handed over 19 days after the agreed start | 1,500.00 |

**38 days is 1,400.00 only when the first month has 31 days.** From 1 April it is 1,500.00: 30 days, then 8 (a week and a day). A pricing month runs from the agreed start to the same date of the next month.

## What an owner might expect, and what is there
- Exists in the engine, not in this form: other combinations (`combination`: ladder, prorate), a minimum charge or time, a cap, a discount, meter hours with an allowance (`meter`), a quantity (`roles.quantity`). A plan with those terms is not explained by these words.
- Missing in the engine: an 8-hour or half-day "day" (a day ends at the same clock time on the next day, so 23 or 25 hours when the clocks change), weekend or season rates, days that do not count, a grace period on a late return, a month that starts on the 1st for pricing.
- Missing: a price by item or class. A price table is for everyone, one customer or one list (`BillingRateTableSchema`), nothing else; a new selector is a money ruling and a migration.
- Two booked units on one record: the booking engine allows one hand-over per record (`booking.possessionAlreadyRecorded`), so several units need the agreed time and a quantity, bound in Customize by the existing `bindRatePlan`, not by this form.
- Once everything is billed the record page shows no reason; the invoice line does. A rule bound earlier, or with one price, writes no reason.

## Join notes
- **THREE-IN-ONE-1** merges this tip once: the record page now says "will be on the bills before this one", and rules say "agreed start". Reader 149 (BATCH-255).
- **BILLING-FOLLOWUPS-1** (c00840d14): its guard is not touched. Merged in a scratch tree, with its migration renumbered 0231: types clean, `rate-card` 11/11 and `billing-price-kind-replaced` 3/3. One conflict by hand, `charge-so-far.ts` `untilNothingIsDue`: keep its typed `drafting` and this packet's `reasons`. The rest is generated (`ci.yml`, `package.json`, `run-matrix.sh`, the producers list).
- `wordsFieldId` is part of the plan's pricing identity on purpose: 0084 strips only `drafts.lines`, and stripping more needs a migration. The field is chosen with the rule, before any price exists.

## Controls (`test/evidence/RATE-CARD-1.expected-red.json`; 8/8 red and restored in the sandbox)
`rc1-longer-rate-not-used`, `rc1-week-after-month-price`, `rc1-reason-names-other-rate`, `rc1-price-of-set-replaced`, `rc1-price-of-set-hidden`; new: `rc1-weeks-cut-at-month-edge` (B1), `rc1-took-over-said-again` (B2), `rc1-planned-called-billed` (B3, PostgreSQL). Also run again, 6/6, because their files moved: RENTAL-FORMS-1's `rf1-price-unit-shown`, `rf1-price-cents-shown`, `rf1-fee-per-unit-said`, `rf1-other-terms-hidden`, `rf1-unbuilt-change-admitted`, `rf1-existing-invoice-change-admitted`.

## Gates (this round, 0 failed unless said)
- PostgreSQL: `rate-card` 17/17 cases (120 MB; again on the final code), `owner-clicks-rate-card` 1/1 and `owner-clicks-rental` 1/1 (clicked), `rate-price-form` 9, `customer-price-form` 15, `charge-so-far` 8, `-possession` 6, `-periods` 3, `-at-end` 3, `billing-drafts` 8, `billing-binding-possession` 16, `billing-many-bindings` 12, `build-eval-rate-plans` 6. Some of these started before the last small move of one line in `quote.ts` (same result); both rate-card files and the 18 unit cases ran after it.
- Typecheck; eslint and prettier on touched files; boundaries; `regen-shared --check`; `expected-red validate` (5088 entries); integration 472; unit 3485 (one case needs a committed tree and was run again after the commit); compiler 248 (two time budgets need an idle machine: run again alone, 7/7).
- Architecture 398 pass, 6 fail: three container guards, the matrix lock, two lease cases, the same six as before this round. They need real Docker. From round 0, not run again: `billing-binding-button`, `-interval`, `-rollback`, `billing-terms-compiler`, `rental-invoice-journey`, `booking-times`, `staff-field-preview`.

## Not verified
Full CI. A price list with several rates. Several rates billed every month (the form offers it; the end, every 7 and every 28 days were run). A late hand-over that crosses a clock change.

## Decisions
- `pricing-window-words.ts` holds the shared sentences alone, so the form, the approver and the drafter cannot differ.
- A reason is at most 240 characters (the text field's own limit); a long charge sums its earlier months first.
- Outside my topic, kept small: `bindings.drafts.wordsFieldId` and its member field, the ticks in `clickFormDesign`.

## Test it yourself
1. Customize, "Price rule for ...": choose "per hour" and tick the day, week and month. The preview explains three weeks. Save, send, approve, wait for Live.
2. Open a record, "Show prices", type 25, 100, 400, 1000 and a day, Review. Try 800 for the week: a warning. Confirm the right ones.
3. Hand over and return with stated times six hours apart, then Generate charges: 100.00 and why. Open the draft invoice: the line says the same.
4. Or run it (about 3 and 4 minutes), after `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`: `node --import tsx --test test/postgres/rate-card.test.ts`, then `test/postgres/owner-clicks-rate-card.test.ts`.
