# DATES-CREDIT-2 — What Generate says of a corrected booking, at the prices of the charge it is about to make

Status: BUILDING
CI tier: pull request
Branch `packet/DATES-CREDIT-2`, on `packet/DATES-CREDIT-1` 177168e14a (main not merged). Money, Critical. RULE ZERO: an engine's own sentence; no page, list or record type is made or named.

## What Generate said and billed (900.00 for 28 days billed, a draft of 900.00 waits, 800.00 agreed since)
| Case | Said before | Says now | Billed, before and now |
|---|---|---|---|
| 40.00 of the 900.00 credited, the return put right | costs 1,800.00, next 900.00, 40.00 by hand | 1,700.00, 800.00, 40.00 by hand | 800.00 |
| the hand-over was really on the 29th day, 100.00 of credit drafted | nothing | 100.00 too much, and the drafted credit | nothing; the old draft comes off |
| the same, nothing drafted | nothing | 100.00 too much: give a credit for 100.00 | nothing; it comes off |
| the same, the credit issued | **bill 100.00 by hand** | nothing: nobody owes anything | nothing; it comes off |
| another record of the same customer | nothing | nothing | 900.00 on an invoice of its own |
| three lines of one record: such a one, one that owes 900.00, one not handed over | the third is left out; nothing of the first | the same, and the first by name: 100.00 too much, a credit is drafted | 900.00 for the second, by hand and in the day's run |
| two such lines, one credit drafted for both | nothing | each by name | nothing |

- **Not named before:** with the credit issued while the old draft waits, Generate asked a person to bill 100.00 that nobody owed. That is gone.
- Each case was first a test of today's behaviour, green on the unchanged program (f3540880e2); then only the expected sentences were changed, never what is billed.

## The change
- `afterCorrections` asks `billingPlannedPrice` as the form does: since, again and the current cursor. One function, eight lines.
- `eachOnce`: a credit drafted for two lines or two rules of a record is one paper. Before, such a record stood **twice** in the day's list (measured on the unchanged program).
- Generate's review tells who may not read the invoices no amount and no number: "More is billed than the time costs so far. Ask somebody who may see the amounts to look at it.", which the press already said to such a person; and one new sentence for what is to be billed by hand.
  Without it that person would have been told more than today on such a record. On older cases they are now told less than before.

## How a record is left out
- Records of one customer are not joined on one invoice by Generate; only the lines of one record are. So "the others" are its other lines.
- A line billed too much stops nothing: Generate names it with its reason beside the bill of the others ("Unit 1, M-11: CAD 900.00 is invoiced ... That is CAD 100.00 too much ... A credit for CAD 100.00 is drafted, not issued yet."). That is the program's own way for such a line today.
- It does not begin with "Left out:". Those words are for a line that is not reviewed at all, and such a line may still have a next charge (800.00 in the first case), which leaving it out would hold back.

## The day's list ("Not prepared")
- The record stands once, with the same sentence and "Open the drafted credit", and goes when the credit is issued. It is marked as done by a person, not as an error.
- On a day on which the run bills other lines of the record, the record is not in the list, as today; its page says it, and the next day the list does.
- "Ready to bill" shows it under what is billed too much, and, as before, says of the old draft that it is not owed: two sentences, two things to do.

## What else follows from it
- Joining two records (merge) is refused where the one that goes was billed too much. Such a record is now refused at once; before, only after its old draft was off. No bill, and the reason is right.
- Who may read the invoices but not the credits is told the sentence without a link or number of the credit, as on every other record today.
