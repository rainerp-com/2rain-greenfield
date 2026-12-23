# CREDIT-AHEAD-1 — Money back for time billed ahead and not used

Status: STOP (an invoice for time billed ahead cannot be issued before that time has passed, so there is nothing to credit after an early return; the owner has to choose when such an invoice counts as income)
CI tier: pending full
Branch `packet/CREDIT-AHEAD-1` from `packet/BATCH-263` 088454c48. Critical: money. Released from the hold by the owner on 2026-12-23, for exactly this gap.
Used by at least two trades: equipment or vehicle hire billed 28 days ahead, and storage, rooms or desks billed a month ahead. No trade word is in the code.

## STOP: one question for the owner
The reader (b3163accd) asked for a test first. It is `test/postgres/credit-ahead-issue.test.ts`, green on PostgreSQL: 28 days are billed ahead on day 1 as a draft of 1,120.00. Issue is refused on day 1 and for a date in the 28 days ("not earned yet"), and goes through once the 28 days have passed. So after a return on day 10, entered on day 10, the invoice is still a draft: Generate drafts it anew at 784.00 and there is nothing to credit. Money back is needed only where a return is entered after day 28.
**When does an invoice for time billed ahead count as income?**
- **(a)** On the day it is made, as an early 28-day invoice does today. Then it can be issued on day 1 and this packet does what was asked. The reader recommends this. It moves income to an earlier day.
- **(b)** Held back and spread over the 28 days. Then credits on such invoices have to be built first: a packet of its own, because a line credit refuses income over months today.
- **(c)** Nothing changes. Then this packet serves only returns entered late, and says so.
Nothing was chosen here. What is built below holds under (a) and (c).

## Why it was refused, and why the reason is gone
`billing.ts` refuses `earlyEnd: prorateAndRefund` with "requires customer credit balances". Since then a credit note can name an invoice and each of its lines (0241, CREDIT-PART-1): never more than was billed, the same accounts, applied to what the invoice still owes, the rest kept as the customer's credit. RETURN-CREDIT-1 drafts such a note from a button. Neither knows billed time: RETURN-CREDIT-1 counts goods, and Generate stops with "it has already issued more than the record now owes; that needs a credit". No other branch builds it (searched).

## What is built
1. **The rule.** `prorateAndRefund` is admitted on a **time** price billed ahead. While the unit is out nothing changes: an opened period is billed whole. Once it is back (or the agreed end has passed) the opened period is no longer a floor: the time costs what the plan's own cheapest combination, minimum and discount say. A percentage follows its base.
2. **The button.** A second kind of the existing credit button, `target.kind: unusedTime`: "Draft a credit for time not used", on the billed record. It asks the SAME review Generate asks, so there is no second formula. One draft credit note per invoice concerned, made through the credit type's own create, each line naming the invoice line it takes back, the newest first, never above what is left of it. A person reads and issues it.
3. **A draft that no longer holds cannot be issued.** Its lines are stored as supplied lines (0082) with the record's revision and the use cursor they were worked out from. Issue compares them already and refuses. The supplied key also lets the database refuse a second live draft for the same line.
4. **The date corrected later.** For such a rule, what an issued credit OF THIS BUTTON took off a line counts as not billed. Back later than said: Generate bills the difference. Earlier: the button credits the rest. A credit typed by hand lowers what is given back and is never billed again, because nobody said what it was for; the page says so.
5. **Generate** no longer stops for such a record: it bills what else is due and names the button and the amount.

## Not changed
No migration, table, grant, permission of a new kind, ledger account or tax rule. The button copies the credit note's own create right, as RETURN-CREDIT-1 does; reading the invoice and its amounts is asked as well. An invoice type with sales tax cannot have a line credit today, so the button is refused there in the existing words. Surface reader **200** for a release with the rule or the button; a release with neither keeps its bytes (digests before and after, in a test).

## Refused, in words
- The rule without the button on its record, or the button without such a rule: money would be promised that nobody can give, or offered that nobody promised.
- `prorateAndRefund` on a fixed fee: a fee has no cheapest price to go back to; by days or not at all is a choice nobody made.
- Before the end has passed; when the quantity is not the one that was billed (two on one record, one back early, is not "one from the start"); while a draft credit for the same line is open; for a customer other than the invoiced one.

## Amounts by hand (day 100.00, week 400.00, 28 days 1,000.00, waiver 12 %; 28 days billed ahead: 1,000.00 + 120.00)
| Case | The time costs | Credit |
|---|---|---|
| back after 10 days | 400 + 3 x 100 = 700.00, 84.00 | 300.00 + 36.00 |
| minimum 14 days, back after 10 | 800.00, 96.00 | 200.00 + 24.00 |
| back after 27 days | 1,000.00 | none |
| 1,000.00 of 1,120.00 paid | 700.00, 84.00 | 336.00: 120.00 off the invoice, 216.00 stays the customer's |
| 100.00 of the rent credited by hand before | 700.00, 84.00 | 200.00 + 36.00 |
| two records, one unit each, one back after 10 | 700.00 and 1,000.00 | 336.00 on the first only |
| credited, then the return corrected to day 12 | 800.00, 96.00 | none; Generate bills 100.00 + 12.00 |
| credited, then corrected to day 5 | 400.00, 48.00 | 300.00 + 36.00 more |

## Harms, each with a control
More than was billed; the same time credited twice (a second press, two people at once, after a hand credit); a draft issued after the date moved; the rest not billed after a later date; another company's record or invoice; an opened period lowered while the unit is still out; an older release that reads the rule.

## Reader, please look at
- The right: a button that copies the credit note's create right. I read this as no new right, because RETURN-CREDIT-1 did the same.
- Whether a rule changed from "keeps the paid period" while a hire runs may give money back for that hire. Proposed: yes, and the approver's text says so.
