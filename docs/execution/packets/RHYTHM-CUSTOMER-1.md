# RHYTHM-CUSTOMER-1 — How often it is billed follows the order, the customer, then the company

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51950247267
Branch `packet/RHYTHM-CUSTOMER-1` from `packet/BATCH-274` 2d55460ef. Slice 4 of SEVERAL-UNITS-1. Critical: money. No question for the owner: no new role, permission, account or tax rule. Migration 0329 (0327 in the lane), surface reader 240. Joined in BATCH-275, where 0329 also holds what RECORD-FOLLOWS-2 (0328) closed.
Trades: hire of machines or vehicles; storage, rooms and service agreements without a booking. No trade word stands in the code.

## What exists and is reused
- **The order of asking and its words** (CUSTOMER-TERMS-1): empty is no answer, two answers are refused by name, fields that are missing are made, the approver reads the order.
- **The calculation.** Time is one running total from the start, less what is billed; an invoice period only says WHEN. No new formula.
- **One review of one record** (`reviewService`) is asked by Generate, the preview, the page, the list, several units on one order and the daily run. The rhythm is put in there, once.
- **The history of a record**, as PRICE-KIND-1 freezes a kind. The change kind `bindRatePlan`; no new kind.

## What a person gets
1. **Customize**, on a price rule: "How often it is billed follows the record, then its customer, then this rule". Fields, made where missing: “Billed every so many days”, “Billed monthly, through this day” (31: the last day), “Billed when it is done”, and “Billed ahead” where the invoice has a credit note. One record gives one whole answer; two are refused by its name.
2. **Asked in this order:** the billed record; its order, when it is a line; the customer; the rule's own schedule.
3. **What a customer says counts as it stood when the hire was agreed**: when the booking that stands was FIRST confirmed; an exchange of the unit moves nothing. Without a booking: when the record was made. What the hire or its order says counts as it stands, for all of its time not billed yet.
4. **The company's own number of days, not ahead, is the company's own rule, whole**, also "as soon as the 28-day price is reached". Every other answer takes its place and can bill later; form and approver say so.
5. **Ahead:** asked and empty is not ahead; not asked, the rule's own terms stay. What was billed ahead and not used stays owed back after any change of rhythm, by the one button.
6. The page and the press say it: "Billed every 28 days, as the Customer says." Who may not read that field reads only how often.
7. Refused in words: a fee that repeats, a meter, a rule without time. Their amount hangs on the period.

## Exact figures on PostgreSQL (90.00 a day, 330.00 a week, 840.00 for 28 days; 1 June to 1 August, 2,010.00)
| Case | Bills and credits |
|---|---|
| Cedar 28 days / Birch by the month / Dune says nothing, one kind of hire | 840, 840, 330 / 1,020, 990 / 840 (from 17 June), 840, 330 |
| the customer changes on 31 May: agreed before / after | 840, 840, 330 / by the new answer |
| 28 days, typed on the hire on 10 July: monthly / when it is done | 840, 180, 990 / 840, 1,170 |
| monthly, then 28 days | 1,020, 660, 330 |
| billed early by the company on 17 June, then monthly | 840, 180, 990 |
| 28 days ahead, back after 10 days; also when "when it is done" was typed since | 840, credit 240 |
| the same typed on 5 June, while the bill is a draft | the draft goes; 600 |
| ahead, then monthly / then monthly ahead | 840, 180, 990 / 840, 180 at once, 990 on 1 July |
| 28 days, then on 10 July monthly ahead | 840, 1,170 at once |
| 3 days ahead, back on the second day, ahead or not any more | 270, credit 90 |
| agreement without a booking, customer changed after it was made / made later | 1,020, 990 / 840 on 29 June |
| two units, 90.00 a day: monthly on one draft; order 28 days, one unit 7 | 2,700 each; 2,520 and 4 x 630 |
Unit test: every pair of seven rhythms, changed on every fifth day, comes to one bill at the end.

## Which plan each question reads
Declared: identity, prices, digests, `otherFormLines`, the line's `reached` mark, whether time can be given back. As answered: only when time is due, and whether ahead. `withRhythm` keeps the declared terms beside the answered ones, `declaredPlan` gives them back.

## Design read: REVISE at 68398ba1b, its points
B1 (time billed ahead under a rule in arrears was not given back): `mayGiveTimeBack` asks the declared rule in all six places; its rows are in the table, except that an invoice for days to come cannot be issued before they pass (CREDIT-AHEAD-1), so those rows issue on 29 June and write the return down late. Rulings 1 to 5 and 7 built. Ruling 6 (two customers merged) needs nothing: a merge is refused while a record of the duplicate still runs, and nothing open is moved, so no running hire can change its customer that way (`merge-running-time`).

## Code review: ACCEPT at 5e62e9bdf
No blocking point. What batch 275 must watch stands in the review; reader 240 is also PRICE-DAYS-1's.
**For the owner, no answer needed:** (1) “Billed ahead” counts from the agreed start, billing afterwards from the hand-over: agreed 1 June, out 5 June, back 11 June is 600.00 ahead and 330.00 afterwards; form and approver say it. (2) A customer's own answer can bill later than each 28 days; form and approver say it.

## Doors and functions that changed
`billing.ts`, `billing-rhythm.ts` (rule), `-resolves.ts`, `billing-normalization.ts`, `occurrences.ts`, `postgres-provider/billing-rhythm.ts` (reads), `billing-quote.ts` (`reviewService`), `billing-generate.ts`, `charge-so-far.ts`, `unused-time-plan.ts`, `document-generation.ts`, `billing-pauses.ts`, `apply/billing-binding.ts`, both rule forms, `render.ts`, compiler `billing.ts`; SQL: new `billing_rhythm_said`, `billing_value_at`; `staff_member_closed_part`, `staff_part_waits` whole from 0325. No lock is added.
Closed in the real sign-in, in the worker and in SQL; no name opens it.

## Test it yourself
1. Customize, a price rule on your hires with day, week and 28-day prices: choose "How often it is billed follows the record, then its customer, then this rule". Read who is asked, approve, go live.
2. On customer Birch type 31 in “Billed monthly, through this day”; on Cedar 28 in “Billed every so many days”. Hire out one thing to each from 1 June, back on 1 August: 1,020.00 and 990.00; 840.00, 840.00 and 330.00.
3. Change Cedar to 31 while it is out: its bills stay. Type 31 on the hire itself: the next bill ends with the month, and nothing is billed twice.
4. Type both 28 and 31 on one hire: Generate names the record and what to take off.

## Controls (`test/evidence/RHYTHM-CUSTOMER-1.expected-red.json`, 7, each run red for its named reason and restored)
`rc-`: as-it-was-agreed, two-answers-refused, record-before-customer, short-month-ends, given-back-after-ahead, closed-in-sign-in, closed-in-sql. None for company separation: the read asks for the record's own company and a customer is shared.
Older ones: 15 name 0329 now, which holds the live text of the two functions restated (`su-closed-in-sql` run red again). `credit-ahead-older-reader`, `credit-ahead-no-button`, `su-closed-in-sign-in` follow the changed text, run red again. `rc1-week-after-month-price` was short of five tests that joined since, on the base too: it is measured on the test that states its claim now, run red. None deleted.

## Gates (sandbox: Node 22.22.2, PostgreSQL 16, 4 cores, 15 GB)
- PostgreSQL, own: `billing-rhythm` 9/0, `-ahead` 7/0, `-units` 4/0 (the daily run among them). Neighbours, 24 files, none red: several-units (4 files), credit-ahead (4), charge-so-far (2), bill-at-cap, prepared-bills, price-kind, rate-card, rate-start, billing-many-bindings, billing-binding-rollback, proof2-hire-rhythm, reached-percentages, early-out-moves, merge-running-time, hire-corrections-bills, ready-to-bill, staff-finished-goods-closed. After four of them (several-units, -due, credit-ahead-press, -periods) only the reason text of a percentage changed.
- `several-units-bills` and `-joined` were red on the base too between 00:00 and 06:00 UTC: they dated an invoice by UTC, not by the company's day; one word in each, now green.
- Unit, integration, compiler, architecture: the 214 files that name billing, customization or a reader, 3,410 passed; red only `repository-hygiene` 9 (it wants a user who is not root).
- Typecheck, eslint and prettier on what changed, boundaries, app release, language coverage, `regen-shared --check`, shards, `check-records`, `expected-red validate` (7,765): clean. The schema snapshot was made anew here; two entries sort the other way in this sandbox, so `check:schema` itself is for CI (compared without their order: the same).
- Customer B (`company-rule-pins.json`: `schema`, `words`): release, prompt and approver's text are the same bytes; only the texts of `bindRatePlan` and `addRatePlanVersion` grew.

## Not verified / gaps
- No page was clicked in a browser; full CI has not run. Here for want of a user who is not root: `repository-hygiene` 9.
- The company's own closing day (`schedule.closingDay`) is on the price rule's choices and in a rate plan, not on a form's screen yet.

## Filed
- "Agreed" of a record without a booking is the day it was made, not a stage the owner names; a person can type another answer on the record.
- A record is called by its type's label ("The Hires says ..."), as the days to pay do.
- 29 to 31 in “Billed monthly, through this day” end a shorter month with its last day.
- The refusal of two answers names the fields, never a value, also to who may not read them. After a change from ahead to the company's own rule one more press can be needed.
