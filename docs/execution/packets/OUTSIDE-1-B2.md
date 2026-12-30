# OUTSIDE-1-B2 — "Try it" also answers what the time comes to

Status: BUILDING
CI tier: pull request
Branch `packet/OUTSIDE-1-B2` from `packet/OUTSIDE-1-B1` at `11e59466a6`. Design: `OUTSIDE-1-SITE.md`, section 16 (row B2); `OUTSIDE-1-PRICE.md`, sections 3 to 8 and row 4c.
**RULE ZERO.** Which blocks make this, and can a company build the same without us? B1's part "Try it" on the company's own page, with one more row of the list of questions. Yes, by hand and by talking. No page of ours, and no shipped code names a type.

## Before code
- **What exists and carries it:** the part `try`, its one door (`engine-questions.ts`) and the one list `engineQuestions`; `billingPlannedPrice`, which already prices a whole service by the calculation that bills it; `billing_quote_terms`, which finds the prices of a rule without "priced by" from the customer alone, so no record is needed and no migration; `ruleReads` for whose rights count.
- **New:** a question may answer an AMOUNT: a decimal, its currency, and notes and reasons that an engine names by their key alone; the sentences stand in the catalogue. `reviewService` is cut in two: reading the record, and working it out from what was read. The question brings its own first half and shares the second.
- **Files:** `cm/engine-sources.ts`, `cm/time-price-question.ts` (the row), `pp/billing-quote.ts` (the cut), `pp/time-price-question-read.ts` (the first half of what nobody saved), `pp/engine-questions.ts`, `web/try-it.ts`, the words of the form and of the approver.
- **Not built:** rules priced by item or group (B3), goods and one basket of both (B4), making a record of the answer (B5), a customer's own rhythm, meters, a box for down time, anything for people outside. Each of these rules answers "ask us" with its reason.
