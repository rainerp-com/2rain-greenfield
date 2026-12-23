# CREDIT-AHEAD-1 — Money back for time billed ahead and not used

Status: IN PROGRESS (code final at 6b9b5839c; controls and the last suites are running)
CI tier: pending full
Branch `packet/CREDIT-AHEAD-1` from `packet/BATCH-263` 088454c48, with `packet/FEE-28-1` 6d0303049 (code final) merged. Critical: money. No migration, table, grant, ledger account, tax rule or AI exception. Surface reader **200**. Released from the hold by the owner on 2026-12-23, for exactly this gap.
Used by at least two trades: equipment or vehicle hire billed 28 days ahead; storage, rooms or desks billed a month ahead. No trade word is in the code.

## What works today, and what waits for the owner
**An invoice for time billed ahead can be issued only once that time has passed** (`test/postgres/credit-ahead-issue.test.ts`: 1,120.00 for 28 days is refused on day 1 and for a date inside them, and goes through afterwards). So today, as ruled "build for (c)":
- **Back after 10 days and entered at once:** the invoice is still a draft. The page says "still a draft, so nothing is credited. Generate charges makes it CAD 784.00 instead of 1120.00", and that is what happens. No credit note is needed or offered.
- **The return is entered after the 28 days,** or corrected then: the invoice is issued, and the button drafts 300.00 + 36.00.
- **The owner's example as written** (issued on day 1, back on day 10, credit) works only after answer **(a)**: such an invoice counts as income on the day it is made. (b), income spread over the days, needs line credits on such invoices first. The question is with the owner; nothing was chosen.

## Claims
1. **The rule.** `earlyEnd: prorateAndRefund` is admitted on a time price billed ahead. While a unit is out nothing changes. Once every unit is back the time costs what the plan's own cheapest combination says, from the agreed start, less pauses, with its minimum. A percentage follows. The agreed end ends only time that is billed by the agreed dates.
2. **The button.** "Draft a credit for time not used", on the billed record: one draft credit note per invoice, each line naming the invoice line it takes back, made through the credit type's own create. The amount is the answer of the review Generate runs; there is no second formula. A person reads it and issues it.
3. **Never more than was billed, never twice:** a second press, two people at once, a retry after Issue, a draft that is open (named), one that was removed (drafted anew). The database's own key refuses a second live draft beside the first.
4. **A draft whose dates changed since is never issued.** Its lines are supplied lines (0082) with the record's revision and the use cursor; Issue compares them.
5. **Does a credit count as billed?** This button's own does not: back later than said, Generate bills the difference; earlier, the button credits the rest. Any other credit lowers what is given back and is never billed again; the review says the amount. A credit note without lines that was used on the invoice stops the draft and is named.
6. **The rule and the button go live only together,** in one change, from the form and from the assistant alike. Without a credit note for the invoice's lines the choice is not offered.
7. **Refused, in words:** a fee that gives back; beside "charge until the agreed end"; a quantity changed since the bill; a hire billed under "keeps the paid period" when the rule changes under it; another company's invoice; an invoice type with sales tax (the existing refusal; no tax rule was decided).
8. **An app without it is what it was.** Release digests before (088454c48) and after, equal: the shipped app 97d1d907…, several prices with a credit note d210a5ca…, the paid period kept ad07de8d…. The old code refuses the new design by name.

## Amounts by hand, all on PostgreSQL (day 100.00, week 400.00, 28 days 1,000.00, waiver 12 %; billed 1,000.00 + 120.00)
| Case | The time costs | Given back |
|---|---|---|
| back after 10 days | 700.00 + 84.00 | 300.00 + 36.00; the invoice then owes 784.00 |
| back after 27 days | 1,000.00 + 120.00 | nothing |
| minimum 14 days, back after 10 | 800.00 + 96.00 | 200.00 + 24.00 |
| 1,000.00 paid before | 700.00 + 84.00 | 336.00: 120.00 off the invoice, 216.00 stays the customer's |
| 100.00 credited by hand on the rent line before | 700.00 + 84.00 | 200.00 + 36.00 |
| two records of one customer, one back early | 700.00 and 1,000.00 | 336.00, on the first one's invoice only |
| credited, then corrected to day 12 | 800.00 + 96.00 | nothing; Generate bills 100.00 + 12.00 |
| credited, then corrected to day 5 | 400.00 + 48.00 | 300.00 + 36.00 more |
Unit only: handed over on day 5, back on day 10 (700.00: the days before stay charged); 4 of 10 days paused (400.00); 20 of 40 days paused in the first period (1,000.00, nothing back).

## Review of the design (38461380f, REVISE): every point
The question: tested first, above. 1 typed credits: used on the invoice stops the draft; the others are named before the yes. 2 the end: only when every unit is back. 3 a late hand-over: stays charged. 4 refused. 5 the sentence holds the amount. 6 the earned day is the day of the press. 7 net cents go into the allocations and the days of a line. 8 kept refused, with a test. `consume_once`: used all the same, because only such rows can be read back by record; its key ends in a number that rises with each issued credit, so a later one is not blocked (tested: day 10, then day 5).

## Decisions
- A second credit is drafted only after the first draft is issued or removed; nothing rewrites a draft.
- A person who wants another amount than the draft's makes a credit by hand: a changed amount is refused at Issue.
- `raisedCreate` got `afterReceipt`: supplied lines ask for the receipt first. No other button uses it.
- `committedIntervalId` moved to the canonical model, so generic code imports no domain module.

## Controls (`test/evidence/CREDIT-AHEAD-1.expected-red.json`, 15)
Running on the final code.

## Gates (sandbox PostgreSQL 16, Node 22.22.2)
Running on the final code.

## Not verified, and join notes
- Hosted CI; a real browser (Customize and the pages were posted over HTTP, scripts off); a real model; the one-press Issue of such a credit on its page (issue and use were confirmed as the two operations it joins).
- **PAUSE-RENT-1** was not code final and is not merged. By hand it conflicts in `billing.ts`, `ai-draft.ts`, `billing-generate.ts`, `rate-hires.ts` and derived lists. It refuses its buttons beside time billed ahead; lifting that for this rule needs the reader's rows (10 days, 3 down: 400.00 + 48.00; stopped on day 10, back on day 13: 300.00 + 36.00 back) and no second period after a stop. The calculation already takes pauses off once the time has ended.
- "Invoiced from this record" finds these credit lines too: it leaves them out, and is withheld from a person who may read invoices but not credit notes. A later time billed inside a credited period prints the dates of the next period when one opened.
- One unit of two on one record back early is refused: nothing stored says since when. Two records are right.

## Test it yourself
1. Customize: add a rate plan with a day, a week and a 28-day price and a percentage; "New credit note" for its invoice with "The invoice's own account, line by line"; then "Bill … by a rate plan", "In advance; after an early end, time that was not used is given back". Read both sentences and approve.
2. Hand a unit over, Generate charges, and issue the invoice once the 28 days have passed. Return the unit, with the return corrected to day 10.
3. Press "Draft a credit for time not used": 300.00 and 36.00. Press again: the open draft is named. Issue it: the invoice owes 784.00.
