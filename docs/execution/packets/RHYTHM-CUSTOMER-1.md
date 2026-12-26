# RHYTHM-CUSTOMER-1 — How often it is billed follows the order, the customer, then the company

Status: BUILDING
CI tier: pending full
Branch `packet/RHYTHM-CUSTOMER-1` from `packet/BATCH-274` 2d55460ef. Slice 4 of SEVERAL-UNITS-1. Critical: money. No question for the owner: no new role, permission, account or tax rule. Migration 0327 (CREDIT-FREES-1 takes it too) and surface reader 240 are provisional.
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

## Doors and functions that changed
`billing.ts`, `billing-rhythm.ts` (rule), `-resolves.ts`, `billing-normalization.ts`, `occurrences.ts`, `postgres-provider/billing-rhythm.ts` (reads), `billing-quote.ts` (`reviewService`), `billing-generate.ts`, `charge-so-far.ts`, `unused-time-plan.ts`, `document-generation.ts`, `billing-pauses.ts`, `apply/billing-binding.ts`, both rule forms, `render.ts`, compiler `billing.ts`; SQL: new `billing_rhythm_said`, `billing_value_at`; `staff_member_closed_part`, `staff_part_waits` whole from 0325. No lock is added.
Closed in the real sign-in, in the worker and in SQL; no name opens it.
