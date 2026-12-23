Verdict: REVISE
839681055a33d3d3c1533a1bb94ff403aaf0a7a5

DESIGN READ, not the code review. In the words of the question: **GO WITH CHANGES** (line 1 uses the only other word the publishing script accepts). Keep building.
Read only, against packet/BATCH-263 088454c48; nothing was run. `P/` = packages/postgres-provider/src, `M/` = db/migrations/.
The shape is right: the existing Generate and its coverage lock, one run on a signed standing yes, no second formula, Issue never by the run, the real sign-in shut. A period billed twice is held by the lock. The risks left are a period NEVER prepared (1 to 3) and an old month billed again at a new figure (4).

## Changes, in order of weight
**1. State what makes a record due (`because`); the request key is made from it (M/0255).** A finished item's receipt answers every later item with the same key. If the key names only the period:
- January's draft is prepared, then the price or the end changes; the renewal has the same key, the old receipt says "done", and the stale draft stays until Issue refuses it;
- a "nothing due" receipt silences the record the same way;
- after a void and "Bill this again" the voided invoice's receipt answers "done".
Answer: the key holds the record, the rule, the first unbilled period, AND what the draft was worked out from (record revision, use cursor, rule version, a count of drafts and voids). A test for each of the three.

**2. The run must not mark its own draft as touched by a person.** "Touched" means today: the header's revision is not 1 (`P/billing-page-facts.ts`). If a renewal writes a new date on the standing draft, the header moves to 2 and the record is left out for good "because a person changed it".
Answer: decide "touched" by WHO wrote (the audit row: a run or a person), or renew by removing the run's own draft and making a new one. The second also must not trip the "removed draft" hold. Test: two renewals in a row, then the next period.

**3. One draft for each period is NOT what the existing Generate does.** Pressed on the record it drafts one period and puts it on the standing draft of that customer (`reusableDraft`); pressed on "Ready to bill" it puts all periods on ONE invoice. The run is a third way. Say so in the design, and keep the first two byte for byte.
Also decide what happens when a PERSON's draft for January stands, untouched. "A person's draft is left" can be read as "February is not prepared". It must be: February gets its own draft; only a draft a person CHANGED holds the record, and then the list names it.
When January's draft is renewed, February's stands on it (time is a running total): both are renewed in the same transaction or neither.

**4. "Price or end changed: each draft is worked out anew" hides two rules of the engine. Put numbers in the record and the test.**
- *Price list.* The live prices of a running agreement are pinned (`termPins`). A new list from 1 April does not change April for somebody who started in January. If that is meant, the form and the list must say it; the brief asks for "price changed between two drafts".
- *Quantity.* The evidence is one stretch from the start with today's quantity (`P/billing-quote.ts`, `bands`), less what is billed. January and February issued at 250.00 for one; the quantity becomes 2 in March: March is worked out as 6 x 250.00 less 500.00 = 1,000.00, not 500.00. Two issued months are billed again at the new figure.
Answer: for a fixed amount for each period an issued period is closed; a change counts from the first period not issued, or the run stops with "the quantity changed after two months were invoiced". Never silently. Test 250.00 a month January to June with price, quantity and end changed after March, all six amounts written out.

**5. `billing_has_grant` for a run is wider than "Generate".** The function gets a permission and a record type, not an operation, and it also opens `billing_publish` (M/0068): entering prices. The signed list names operations.
Answer: `billing_publish` refuses a run by name, before the rights are asked, with its own control; the other callers (terms, page of charges, page facts) are listed in the record as read only. Otherwise no wider: holder's live rights, the one company, the signed list. Agreed.

**6. The exception in ADR-0073** is worded correctly (one operation, no approving person recorded). It needs the dated amendment in the ADR itself and one control for each refusal by the same run in the DATABASE: Issue, a price, a stock move, a booking approval. Never let the host sign a confirmation for the run.

**7. `prepared` must leave BOTH identities.** M/0084 and `billingPricingPlan` (billing-normalization.ts) each take out only `drafts.lines`. Miss one and either every published price is refused or a running agreement counts as "another version of the rule" and is never billed. Test: a price published and a period issued BEFORE the change is added, the next period prepared after it, and the same after it is taken off and after a rollback.

**8. The date on the draft.** It is the day of preparing, but a person may issue ten days later, or after that month was closed. The review shows the date and lets the person change it; a closed month is refused in words for that one invoice. A date a person changed is a change by a person (see 2).

**9. Issue several.** Each invoice is its own transaction and its own entry: say so (a second entry in one transaction is refused, LEDGER-ENTRIES-1). Oldest period first for a record; when it is refused, its later ones are not issued in the same press. The result page gives the total really issued for each currency, beside the total that was reviewed. The same press twice issues each once.

## Overlap with the other lanes
- **PAUSE-RENT-1** refuses its down time beside a rule that bills the agreed dates, and such a rule beside down time. The fixed amount bills the agreed dates, so one record type cannot have both. Say it in the form, and test the refusal at the join. A pause moves the use cursor, not the record's revision: "after the record changed" must include it (see 1).
- **FEE-28-1** puts the percentages on the same draft and changes the same form file (`booked-record-draft.ts`). The due reader must take the charge so far as it is, with its fees; a test with 1,000.00, 120.00 and 20.00 prepared once.
- **The 28 days:** a price reached at 14:00 is prepared by the next run. Say the hour, and that a morning run prepares it a day later; the owner's rule is "as soon as".

## Smaller
- "250.00 on the 1st from January to June" becomes drafts on 1 February to 1 July: the first page of the form must say it. The start on the 31st: name the days of the short months.
- "A started period is charged whole" also when the agreement is stopped on its second day: the review of the stop says the amount.
- The list shows customer and amount only to somebody who may read them; the count does not give away more.
- Number: the migration stream must be contiguous (`migrations.ts:248`); take the next free one in the lane, not 0290.
- "Status: STOP" reads as a question to the owner. It is none; change the word.

## For the owner, rightly asked and not decided
Billing at the START of a period (how the income is spread). And, before this is ever switched on in the real company: may drafts be made with nobody pressing, and at what hour.
