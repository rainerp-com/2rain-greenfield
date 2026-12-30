Verdict: ACCEPT
7c42a63440dae385a184d6a7437e5e56b10bfc11

Read: 55e74965cb..7c42a63440, by git only. I ran no test; that the tests and controls ran is the record's word.

## Musts
None.

## M1, cured in code
1. **The preview gives what the reader gives.** `outsideAnswerOf` turns a date with a time into its moment alone, and a text offered as a choice stays as it is kept. The words of a price proposal, of a form's choice and of the local time are gone from it. Compared with `0412` for each kind of field: text, choice, yes or no, whole number, decimal, amount, quantity, date, time, date-time.
2. **The midnight rule is gone.** A `dateTime` always says its time and "UTC"; only `date` is a day alone.
3. **The price proposal is kept off** by the billing rules (`bindings.termsFieldId` of `billingPlans`), never by name: for a record, a line and a link. Form, assistant, apply and compiler ask the same list, so a view that already shows it is refused, in words. The test shows that the rule alone decides: without the rules the same field is offered.
4. **The conditions for C1 stand in the record**, under a heading of their own.

**My example was wrong in one point.** A company's own date with a time cannot be in a view today; the design is refused before (`CANON_DATE_TIME_CONSUMER_UNSUPPORTED`). I missed that. The defect was real for built-in date-times, for the text offered as a choice and for the price proposal. The lane says so openly, and a unit test holds the refusal and the answer.

## Tests and controls
- The database test compares the preview with `outside_record` and also states the words themselves ("Dec 11, 2026, 12:00 AM UTC", "Dec 10, 2026, 12:00 AM UTC", "DAMAGE"). So a wrong wording in the shared part turns it red, which the comparison alone could not.
- The four quotes of the controls each stand exactly once. The midnight and unit controls fail at the very answer they name. The unknown choice still has its own.
- No test was weakened. Where a sentence moved to the band, the test asks for it in the band and that the page does not have it.

## The five shoulds of the first read
All done. (1) An amount whose currency the page is not given is left out, and the band says that people outside may read it. (2, 3) A value left out keeps its place, so nothing moves under a wrong heading or becomes the name. (4) The sentences for staff stand in the band. (5) The unit has a control.

## Nothing else
No migration, right, login, address or kind opened. Outside the preview only the list of fields kept off and its three refusal sentences changed. RULE ZERO holds.

## Conditions that OUTSIDE-1-C1 takes over
From the record:
1. The reader gives the zone or the local time of a date-time, and says which date-times are only a day. Until then the site shows UTC. Before that no view may show a company's own date-time.
2. The reader says which chosen value it left out (label and kind, without a value). Today it leaves out the whole entry, so the site would call a record by its second value, and move the second of two equal labels to the first.

I add, for the record names the facts but not as conditions:
3. A text that a form offers as a choice: the reader gives its words, or such a field is not offered. Today a stranger would read the code, such as "DAMAGE".
4. Before a real site opens: a field that ever held a price rule's proposal stays kept off after the rule is taken off, and so does a field it was copied into. Otherwise the stored text goes out with prices and the IDs of a customer and a price list. The way former costs are followed can carry it.

## Shoulds (none holds it up)
- In a table where the first value of every row is left out, that column goes, and with it the only link to the lines. Keep the column when a value in it has a link.
- One `outside_record` ran into two seconds once in five runs, cause unknown. If it comes back on GitHub, look for the cause before running it again.
- "Show outside" still offers a company's own date with a time and refuses it on saving. Do not offer it until condition 1 is met.

## New for the owner
Nothing.

## Not read
The CI runs, the rest of batch 289, and tests that did not change. I did not see a page drawn.
