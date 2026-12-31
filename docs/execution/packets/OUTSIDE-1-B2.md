# OUTSIDE-1-B2 — "Try it" also answers what the time comes to

Status: BUILDING
CI tier: pull request
Branch `packet/OUTSIDE-1-B2` from `packet/OUTSIDE-1-B1` at `11e59466a6`. Design: `OUTSIDE-1-SITE.md`, section 16 (row B2); `OUTSIDE-1-PRICE.md`, sections 3 to 8 and row 4c.
**RULE ZERO.** Which blocks make this, and can a company build the same without us? B1's part "Try it" on the company's own page, with one more row in the list of questions. Yes, by hand and by talking. No page of ours, and no shipped code names a type.

## FOR THE OWNER
- **No new function in the database, table, login, role, right, grant, setting or migration.** The schema picture is untouched.
- **What a person can do with it, once it is opened:** staff type from, until, how many and, if they like, a customer, and read for each line what the time comes to: "CAD 1,000.00 before tax", with a total. It is worked out by the very calculation that bills it. Nothing is saved, held or booked.
- **Where it cannot be told** the page says the company's own words ("Ask us") and one sentence why. It never says 0.00 for "no price", and then there is no total.
- **What stays closed:** all of it, by B1's word `asks` of "A page of your own", alone and in a set. **Whoever opens that word one day opens prices with it:** a word of its own for prices needs a migration, and this row has none. Nothing opens for people outside.

## What carries it, and what is new
- **`reviewService` is cut in two** (`billing-quote.ts`): `readService` reads the saved record, `workedOut` finds the prices, makes the evidence and calls the calculation. A bill, a planned price and this answer all go through `workedOut`; the question only brings its own first half (`billingUnsavedPrice`, `time-price-question-read.ts`). There is no second calculation and no second maker of evidence.
- **A question may answer an amount** (`engine-sources.ts`, `amount`). An engine gives a decimal and a currency; a reason or a note it names by a key alone, and the sentence is the catalogue's. The one door (`engine-questions.ts`) lets nothing else out, and adds the total itself: only where every line has an amount, in one currency.
- **One question for each type that a rule bills by time** (`time-price-question.ts`). It rests on every right of the rules (`ruleReads`) and on reading the type; who lacks one does not meet it. A customer who may not be read is answered like one who is not there, without a reason.
- **Reused, not made again:** the database read of prices by customer alone (`billing_quote_terms_page`), the page reader that asks it once for all lines, B1's part, form and page.

## Decisions, one line each
- Refused with a reason: priced by item or group; a rhythm the record or customer may set; any meter; two currencies; rules of one type that go by other customers or dates; a rule whose clock is not the company's; more than five years; a number no such record could hold.
- More than one is told only where every rule of the type counts how many. By use a bill counts what is handed over, so there it is told for one.
- Two alike lines are two amounts, each rounded, then added: B1's putting together of lines is for "is it free" alone.
- What the record above, or the lines below, are charged for is named as not in it. Fees and least amounts are in it and said, without their names or figures.
- The boxes "Said for yes" and "Said for no" are not used by a price; their labels say so.
