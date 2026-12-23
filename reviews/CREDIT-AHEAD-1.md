Verdict: REVISE
b3163accd9ffb983fdd6f3c635e36d48b61e07ea

**Design verdict: STOP, one question for the owner.** (Line 1 can only say ACCEPT or REVISE; no code was reviewed for landing.)

Design read, by reading only, against origin/packet/BATCH-263 (088454c48). The plan is good and uses the right existing parts (0241 line credits, supplied lines, RETURN-CREDIT-1's button). **One question has to be answered first.** Until then build only what does not depend on it: the rule, the review without the floor, the refusals.

## The question: the old reason is only half gone
A credit can now name invoice lines. But **an invoice for time billed ahead cannot be issued before that time has passed.** Generate stores `earnedPeriodEnd` = the end of the 28 days (only a reached price is earned earlier), and `open_item_post` refuses `openItemPost.unearnedSuppliedLine` (0102; the approver's text says it too: "An invoice posts only once every charge on it is earned"). ADR-0083 says "Time billed in advance is unchanged", ADR-0093 that such periods "await the deferral slice".
So with the main example: on day 1 the 1,120.00 is a draft that cannot be issued before day 28. Back on day 10, the draft is stale and Generate drafts 700.00 + 84.00. There is nothing to credit. The button can only work when the return is entered late, after day 28.
The two ways around it are closed: a line credit needs an invoice that posts to one plain account, and refuses one whose income is spread over time.
For the owner, through the orchestrator:
- **(a)** an invoice for time ahead counts as income on the day it is made, as an early 28-day invoice does today. Then this packet does what was asked. My recommendation; it changes when income is counted, so it is not ours to choose.
- **(b)** the income is held back and spread; then line credits on such invoices have to be built first: a packet of its own.
- **(c)** nothing changes; then this packet only serves returns entered late, and its record must say so.
I found no test that issues a posted invoice for time ahead. Write that one first; it settles this in minutes.

## Changes, silent wrong money first
1. **Money back twice, by hand and by this.** Only credits that name the invoice's lines are subtracted. A typed credit note of 336.00 already used on the invoice names no line: the button drafts 336.00 again, and the database allows it (672 is under 1,120). Name every typed credit of the customer before the yes, as RETURN-CREDIT-1 does (its claim 9), and do not draft while one is USED on this invoice until the person says it was for something else.
2. **"Or the agreed end has passed" is wrong for a rule billed by use.** Agreed days 1 to 28 at 100.00 a day, handed over on day 5, still out on day 29: the floor goes, 24 days are owed, 400.00 is offered back while the unit is out. For use, "ended" is only: every leg is back. The agreed end counts only for a rule that bills the agreed dates.
3. **The start is not an early end.** Without the floor, days 1 to 4 of that hire are given back too, at any return. The rule speaks of the end. Keep the time from the agreed start to the hand-over charged, or have the owner decide it; say which.
4. **Refuse it beside "charged to the agreed end"** (`earlyReturn.bill: agreedEnd`): the time to the agreed end is held, so the promise would never give anything.
5. **After a hand credit the two directions disagree.** 100.00 by hand and 200.00 by the button, then the return is corrected to day 12: owed 800.00, received 700.00, and Generate bills nothing. Your rule, but the sentence must hold the amount: "100.00 credited by hand is not billed again; bill it by hand if it was for this time."
6. **The credit's own lines need an earned day.** They are supplied lines, and Issue refuses one without it. Use the day of the press, as `docgen-bill.ts` does, never the end of the unused period.
7. **Net amounts everywhere.** When this button's credit counts as not billed, the same net cents must go into the allocations, `runningCover` ("exact" fails otherwise and the line covers every day) and the words ("... is billed already").
8. **A rule changed while a hire runs (your question): no.** That hire was invoiced under "keeps the paid period". Changing it also changes the plan's digest, and its pinned prices are no longer found. Keep that refusal and prove it.

## Is it given back twice in another way?
- **Second press, two people:** the draft key of 0082 allows one unissued line per key, and frees it at Issue. So "300 + 36, later 300 + 36 more" works. Do not use `consume_once`: it would block the second one for ever.
- **Two units:** each record names its own line of the shared invoice: right. Two on one record, one back early: the review refuses it; the sentence must say to credit by hand.
- **Corrected end:** both rows of your table are right. A draft made before the correction is refused at Issue by its cursor.
- **Tax:** the original line's tax is not touched; a taxed invoice type is refused in the existing words. No new tax rule. Right.
- **Right to press:** the credit note's own create right, as RETURN-CREDIT-1. I read it as no new right.

## Amounts worked out by hand (100/400/1,000; 12 %; 28 days ahead)
| Case | Owed | Back |
|---|---|---|
| back after 10 days | 700.00 + 84.00 | 300.00 + 36.00 |
| back on day 33, two periods billed (2,000 + 240) | 1,400.00 + 168.00 | 600.00 + 72.00, second invoice only |
| back after 44 days, two periods billed | 1,000 + 1,000 | nothing |
| **Pause:** back after 10 days, 3 of them down | 7 days: 400.00 + 48.00 | 600.00 + 72.00, once |
| **Stop** on day 10, back on day 13 | 10 days: 700.00 + 84.00 | 300.00 + 36.00, at the return |
Your table is right as well (minimum 14 days: 800.00; part paid: 120.00 off, 216.00 stays).

## Together with the others
- **Pause and stop:** PAUSE-RENT-1 refuses its buttons beside any time billed ahead, because the floor hides a pause. Joined last, this packet may lift that for its own rule only, with the two rows above as tests. A period that would open after the stop must then not be billed: stopped on day 26, back on day 30, no second 1,120.00.
- **Percentage fee:** it follows its base, the cents by the running total. Both must be on one income account, or 0241 refuses the credit; FEE-28-1 does that by default. Early 28-day billing refuses time ahead, so the two never meet in one rule.
- **Order: FEE-28-1, PAUSE-RENT-1, this one last.** It alone edits `quote.ts` (the floor) and the "too much" part of `reviewChargeBinding`; all three touch `billing-generate.ts`. PAUSE-RENT-1's changes 1 and 2 are about the same question, "does a credit count as billed": let this packet own that one answer.
