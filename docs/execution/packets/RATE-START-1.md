# RATE-START-1 — several time prices are priced as one stretch from the hand-over, so the cheapest rate is charged however late it goes out

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/RATE-START-1` from `packet/RATE-CARD-1` c5c473640 with `packet/BATCH-254` 165de04eb merged once. Money: Critical. No migration, permission, grant, Customize change kind, AI exception or dependency. One surface reader rung (147, provisional).

## What exists, what was missing, what is built
- Exists: a rule with several prices charges the cheapest combination inside each pricing month (or 4 weeks). Those count from the AGREED start.
- Missing: the owner's order, "if it goes out only for 3 weeks but monthly rate is cheaper then default to that". Three weeks collected 19 days late cost 1,400.00; 38 days from 25 February cost 1,700.00, on time.
- Built: `pricingWindow: 'serviceTerm'`, named and deferred by ADR-0083 and now amended there: ONE window for the whole time, from the first moment that is charged. The form and the drafter write it for every rule with several time prices; month by month stays a tick.

## Design
- **Where the start is taken.** `quote.ts`: the first charged instant of the bands (hand-over under actual time; agreed start under agreed or advance time). The window has a calendar of its own from there.
- **Parted from invoices.** Cycles, fees, terms and line identities stay on the agreed start (`BillingCalendar` of the service). A time line is one running total less what is billed, so no hour is billed twice or left out: the brief's STOP does not apply.
- **More time never costs less:** a cover of the longer time also covers the shorter one. The brief's second STOP does not apply.
- **A month** has the length from the date its charged day began to the same date of the next month.
- **Evidence.** The stored derivation already names the window's start and pins its prices there. Added: `calendar.pricing`, the day boundaries from that start, only for these plans. A replay without them is refused.
- **Drafts made before.** The window is part of the approved rule. A live rule keeps its window and its bytes; nothing is redrafted.
- **The search** (`continuousCover`) goes forward day by day, no deeper call for a longer hire. The step limit is unchanged.

## Claims
1. The examples, on PostgreSQL through the page's own Generate charges, once and weekly: an hour late then five weeks 2,000.00; three days late then 31 days 1,000.00; 19 days late then three weeks 1,000.00 (weekly: 200 + 400 + 400). 39 days from 20 February: 1,600.00.
2. One hour to 100 days, four price sets, five starts (leap February, month ends, both clock changes): the amount is that of an independent search in the test, the same for a hand-over 1 hour, 3, 10 and 19 days late, and never less for more time. Also to the minute around clock changes, and with pauses.
3. Bills every 7 days, 28 days, monthly and one bill end at the same total. A later return and a corrected hand-over bill the difference.
4. One-price rules, minimum charges, fees, invoice dates and rules already approved are unchanged; `rate-card` still passes with every old figure.
5. The form, preview, approver, drafter, price example, order page, Generate review and invoice line say which start was used ("counted from the hand-over on 4 May, 10:00") and that the first prices stay.

## Measured (four prices, 100,000 steps allowed; one search)
| Hire | Steps | Time |
|---|---|---|
| 1 year at 25/100/400/1,000 | up to 2,809 | 0.1 s |
| 2 years, same | up to 6,035 | 0.1 s |
| 2 years, the widest set tried (hour x 24 = day) | up to 32,620 | 0.5 s |

59 weekly bills worked out one after another, as a record page left unbilled for over a year does: 1.5 s.

## For the owner ("Owner may change")
1. **A long hire keeps its first prices to the end.** The other choice is the tick "Price each month on its own instead": a new price arrives at the next month, but the total can be higher.
2. A rule with ONE week price still has the month edge (five weeks at 400.00 cost 2,400.00). Not touched, as ordered.
3. Rules already live keep their months. To move one, publish a new rule.

## Limits, listed
- A hand-over before the agreed start is refused by the existing guard; its way out is to correct the start.
- A corrected hand-over moves the day the prices are read; a price that began in between then counts.
- Weekly billing of a late hand-over: the weeks before it say "Nothing new to charge", one press each, as before.
- When 22 hours cost less than a day and the hire crosses a clock change, a return within a few minutes could in theory cost one such hour too much. 10,080 tries to the minute found none.
- The pinned zone data has no autumn change for Edmonton from 2026, so these tests use Denver.

## Controls (`test/evidence/RATE-START-1.expected-red.json`; 8/8 red and restored in the sandbox)
`rs1-months-from-agreed-start`, `rs1-stretch-opens-at-agreed-start`, `rs1-one-price-moved-too`, `rs1-pieces-counted-anew`, `rs1-month-keeps-first-length`, `rs1-old-reader-admits`, `rs1-words-name-other-start`, `rs1-dearer-cover-wins`. Run again, 7/7: RATE-CARD-1's unit controls (`rc1-weeks-cut-at-month-edge` follows its moved line and kills one test more). `rc1-planned-called-billed` (PostgreSQL) was not run again.

## Gates
GATES_HERE

## Decisions
- The calculation version stays the one the plan's other keys need: the new value is itself refused by an older reader.
- `Fraction` compares without printing its digits: same limits, faster. Every billing test covers it.
- The harness of `rate-card.test.ts` moved to `test/helpers/rate-hires.ts`; that file now ticks month by month, so its figures still prove the old rules.
- Outside my topic, kept small: `staff-design-screen.ts` and `component-registry.ts` (one tick).

## Test it yourself
1. Customize, "Price rule for ...": "per hour", tick day, week and month. The preview says the whole time is priced as one stretch. Send, approve, wait for Live, enter 25, 100, 400, 1000.
2. Order from 4 May, hand over on 23 May, return three weeks later, Generate charges: 1,000.00, "counted from the hand-over on 23 May".
3. Or run it (5 minutes), after `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`: `node --import tsx --test test/postgres/rate-start.test.ts`.
