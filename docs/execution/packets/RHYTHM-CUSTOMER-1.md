# RHYTHM-CUSTOMER-1 — How often it is billed follows the order, the customer, then the company

Status: BUILDING
CI tier: pending full
Branch `packet/RHYTHM-CUSTOMER-1` from `packet/BATCH-274` 2d55460ef. Slice 4 of SEVERAL-UNITS-1. Critical: money. No question for the owner: no new role, permission, account or tax rule. Migration 0327 and operation/surface reader 240 are provisional.

## What exists and is reused
- **The order of asking and its words** (CUSTOMER-TERMS-1): the record, else the one it belongs to, else the customer, else the company; empty is no answer, two answers are refused by name; fields that are missing are made, the approver reads the order.
- **The calculation.** Time is one running total from the start, less what is billed; an invoice period only says WHEN. So another rhythm on a running hire cannot bill a day twice or leave one out. It gets no new formula.
- **One review of one record** (`reviewService`) is asked by Generate, the preview, the page, the list, several units on one order and the daily run. The rhythm is put in there, once.
- **The history of a record** (`trust_business_change_documents`), as PRICE-KIND-1 freezes a kind.
- The change kind `bindRatePlan` carries the choice, on both forms that write it. No new kind.

## What is new
1. `bindings.rhythm` on a price rule: the fields asked, on the billed record, on its order when it is a line, on the customer. The rule's own schedule is the company's answer. Fields: “Billed every so many days”, “Billed monthly, through this day” (31: the last day), “Billed when it is done”, and “Billed ahead” where the rule gives back time that was not used. One record gives one whole answer.
2. `calendarMonth.closingDay`: a month that ends with another day than its last.
3. **What a customer says counts as it stood when the hire was agreed**: when its booking was last confirmed; without a booking, when the record was made. Before that, as it stands now. What the hire or its order says counts as it stands, for all of its time not billed yet.
4. Only for prices of time, percentages of them and fees charged once. A fee that repeats and a meter have periods of their own that carry the amount: refused in words.
5. Prices do not depend on the rhythm: every answer uses the one set of prices of the rule.

## The change on a running hire, worked out (90.00 a day, 330.00 a week, 840.00 for 28 days; 1 June to 1 August, 61 days, 2,010.00)
| Agreed, and typed on the hire on 10 July | Bills |
|---|---|
| Cedar, each 28 days, no change | 840.00, 840.00, 330.00 |
| Birch, monthly through the last day, no change | 1,020.00, 990.00 |
| 28 days, then monthly | 840.00 (28 June) + 180.00 (29 and 30 June) + 990.00 |
| monthly, then 28 days | 1,020.00 (June) + 660.00 (to 26 July) + 330.00 |
| 28 days, then when it is done | 840.00 + 1,170.00 |
| through the 15th | 750.00 + 930.00 + 330.00 |
Each 2,010.00. The customer changed on 10 July and the hire not: the first two rows stay.

## Doors and functions that change
`billing.ts` (schema, readers), new `billing-rhythm.ts` (the rule, pure) and `postgres-provider/billing-rhythm.ts` (the reads), `billing-normalization.ts` (the digest leaves the applied answer out), `occurrences.ts` (closing day), `billing-quote.ts` (`reviewService`), `billing-generate.ts` and `charge-so-far.ts` (words), `apply/billing-binding.ts`, both rule forms, `render.ts`, compiler `billing.ts`; SQL: `staff_member_closed_part`, `staff_part_waits`, from 0325.
Closed in the real sign-in, in the worker and in SQL; no name opens it. No lock is added.
