Verdict: REVISE
68398ba1bc709116c43dab890c2081d0b21cee6b

Design read of `docs/execution/packets/RHYTHM-CUSTOMER-1.md`, with migration 0327, `billing-rhythm.ts`, `withRhythm` and `reviewService` on the branch. By reading only: nothing was run. One finding blocks. The rest are rulings: build them, no question goes back. Prices are 90.00 a day, 330.00 a week, 840.00 for 28 days.

## The core stands
- One reader in `reviewService`, the order and words of CUSTOMER-TERMS-1, off without `bindings.rhythm`. General: hire, storage, service contracts. No new right.
- The rhythm says only WHEN, and time is one running total. I worked the table out by hand: each row is 2,010.00, no day twice and none left out, also at the change on 10 July.
- A fee that repeats and a meter refused in words: accepted, their amount hangs on the period.
- No new lock: accepted. The reader only reads, and a draft is made again at the next press.

## Blocking

**B1. A customer billed ahead under a rule in arrears never gets unused time back.**
The rule bills each 28 days in arrears and has the field "Billed ahead" (your own test plan `followingPlan('days28', { ahead: true })`). Cedar says 28 days, ahead.
- 1 June: 840.00 is issued for 1 to 28 June.
- 11 June: it is back after 10 days, which cost 330.00 + 3 x 90.00 = 600.00. So 240.00 must go back.
What happens: the review rates with the answered plan and finds 240.00 too much. Everything around it asks the DECLARED plan with `hasBillingUnusedTimeCredit`, which is false for this rule:
- `billing-generate.ts` `givesBack`: Generate refuses ("more than the record now owes; that needs a credit") and does not count credits the button made;
- `unused-time-plan.ts`, twice (the choice of the rule, and the loop over the group): the button finds no price rule and drafts nothing;
- also `unusedTimeInvoices` in `document-generation.ts`, `charge-so-far.ts` (`priceForDates`), and the compiler's check that the rule has that button.
The design lists Generate and the charge so far as "(words)" and does not name the others. The brief asks for "whether it is billed ahead"; the table has no row for it.
Ruling:
- Whether time CAN be given back is asked of the declared rule, with your `mayGiveTimeBack`, in every place above. Do not switch them to the answered plan: a hire billed ahead and then changed to arrears would lose its 240.00 the same way.
- What was billed ahead stays owed back after any change of rhythm, until it is settled.
- Put these rows in the design, and test them on PostgreSQL through the real Generate, Issue and credit button:
| Case | Bills and credits |
|---|---|
| 28 days ahead, back after 10 days | 840.00, credit 240.00 |
| ahead, changed on 5 June to "when it is done", back after 10 days | 840.00, credit 240.00 |
| ahead, changed on 10 June to monthly in arrears, back 1 August | 840.00, 180.00 (29 and 30 June), 990.00 |
| ahead, changed on 10 June to monthly ahead, back 1 August | 840.00, 180.00 at once, 990.00 on 1 July |
| arrears, 840.00 issued on 29 June, changed on 10 July to monthly ahead, back 1 August | 840.00, then 1,170.00 at once, on one line or two |

## Rulings to build
1. **The company's "or as soon as the 28-day price is reached".** `withRhythm` replaces the whole schedule, so it is lost also for a customer who says the same 28 days: Cedar's 840.00 then comes on 29 June, not about 17 June. Ruling: an answer in days that equals the company's number, not ahead, IS the company's rule and keeps it. Amounts stay 840.00, 840.00, 330.00. Another number of days, a month, "when it is done" and "ahead" are the customer's own agreement and replace it. The form and the approver say in one sentence that such an answer can bill later than each 28 days. Test the date.
2. **Say which plan each question reads.** Declared: identity, prices, digest, `otherFormLines`, the line's `reached` mark, give-back. Answered: only when time is due, and whether ahead. If `otherFormLines` ever got the answered plan, a hire billed 840.00 on 17 June and then set to monthly would refuse for ever ("priced it another way") and 1,170.00 would never be billed. Your unit test goes around Generate, so add one through it: 840.00 (17 June), then monthly: 180.00, 990.00.
3. **No "Billed ahead" field on the form, but the rule bills ahead.** An answer "monthly" turns its time into arrears now, and nobody can say otherwise. Ruling: where that field is not asked, the answer keeps the company's timing. Where it is asked, empty means not ahead, and the form says so.
4. **"Agreed" is the FIRST confirmation of the booking that stands**, as your SQL does; the text says "last". An exchange of the unit moves nothing. Correct the sentence.
5. **No booking: the day the record was made.** Made on 1 May, customer changed on 20 May, work begins 1 June: the old answer counts. Accepted; the page says whose answer it is, and a person can type another on the record.
6. **Two customers merged.** Birch (monthly) merged into Cedar (28 days) changes Birch's running hires. No day is billed twice. Ruling: the merge review says that running hires follow the customer that stays; nothing is copied.
7. **Several units on one order, shares, prepared bills and the daily run:** one test that two units of one order, one with its own answer, give the right bills on one press. A draft made before a change is made again, not added to.

## Filed
- Migration 0327 is also taken by CREDIT-FREES-1; whoever joins second renumbers.
