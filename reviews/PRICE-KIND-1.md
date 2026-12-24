Verdict: REVISE
300d7c9ea8878fe88bbd1c608822d083ca5dd88d
Code review round 2: only the packet's own changes since 2a46457ee. By reading only; nothing was run, the amounts are worked out by hand from the code. Round 1 is in the history of this branch.

**All four blockers of round 1 are closed and the engine charges the right amounts. One narrow thing is left: a sentence on the prices page (P1). The engine need not change for it, so the joins can be prepared on this commit.**

## Round 1, replayed
| | Example | Now |
|---|---|---|
| B1 | large, week 1 issued 600.00, 500.00 drafted, then 450.00 agreed | 600 + (900 - 450) = **450.00** for week 2. `usablePins` keeps only pins opened before the end of issued time |
| B1 | the same for a rule priced per 4 weeks, or a price taken back | the draft's pin falls away; the last agreement is charged |
| B1 | Generate between Review and Confirm | the review is shown again. The old draft cannot be issued: `billing_agreed_stands` and `billing_publish` share one lock, always taken last |
| B2 | 90.00 a day, billed weekly, 50.00 from day 8 | 630 + (700 - 350) = 980: week 2 is **350.00** |
| B2 | 12 % fee waived after week 1 | 12 % of 330.00 = **39.60** and no more |
| B3 | small, 10 % off after week 1, 28 days | 330 + (756 - 297) = **789.00**; bills 330.00, 297.00, 162.00, 0.00 |
| B4 | 10 % from day 29, void, then 20 % for the whole record | second 28 days **672.00**; each agreement is listed with its days and taken back by itself |

- Higher price, then back: 330 + 200 + 180 + 0 = 710.00. The rest is never below zero.
- With no higher price the total is never more than without the change, also through several changes: each step takes the smaller of the two.
- Confirm says what it comes to, what is on invoices, the next bill, and the total without the change, by the same review Generate makes.
- Early 28-day billing reads the same amounts (`lastBelow`).
- A rule without `pricedBy` has no changes, no extra fence and the same calendar: unchanged.
- Small points 1 to 4 of round 1 are done; 1 has the remainder below.
- Controls: 23, each mutated text once at this head, every kill names an existing test; B1 to B4 each have at least one.

## Blocker
**P1. The page of a running hire says it is charged a price it is never billed.** `chosenAt` (`rate-prices.ts`) drops `frozenAt` for every day after the record opens, and `changesAfter` asks it for each later day. That is right for a rule priced period by period. Under one stretch (`serviceTerm`, the usual rule) no later period ever opens.
Example: small pump out on 1 May at 330.00 a week. On 5 May the kind's price becomes 350.00 from that day. Before the first bill "Show prices" reads: "For a period that starts on or after 2026-05-05, **this record is charged CAD ... 350.00 per week**". Every bill is at 330.00, rightly. Every hire that is out says so after an ordinary price rise, and so does the confirmation when its agreed price is taken back. At 2a46457ee a price published after the hand-over was not shown there, so this came in with this round.
Wanted: under `serviceTerm`, `changesAfter` tells of a record only the days on which an agreed price changes (`agreedChanges`), and says that prices published since are for others. A record that has not gone out may keep the present sentence only if its start can still move past that day. One test under a one-stretch rule, one control.

## With it, small
1. Once something is issued, the page's sentence leaves out a later agreement that still stands: bill 2 voided, 10 % from day 15 stands, billed through day 7: "The rest of this one stretch of time keeps it too". The list "Agreed now" beside it is right.
2. The record still holds `@@CONTROLS@@` and `@@GATES@@`; the ruling asks for real results.

## Join with REPEAT-BILL-1
- `unitThrough` rates every earlier end at `windowTerms(w.start)`, the prices before the change, and without `offered`. At day 21 it gives **840.00** where this packet gives **789.00**; its last stretch uses the new total, so the two would mix: (840 - 330) x old quantity + (789 - 840) x new quantity, a negative step.
- `unitThrough(c, active, end)` must take the changes before `end` and return `pricedInside(...).comes` for that window (gross and net), else the present way with `offered`. `mayAddUnits` calls it too.
- `parts` (for a percentage) are multiplied by `band.quantity` here. With stretches of different quantities each part must be split by stretch and multiplied by the quantity of that stretch, or the percentage is wrong while the time is right.
- Test: small, 1 unit, 10 % off after week 1, billed weekly: 330.00, 297.00, 162.00, 0.00. Then the same with 2 units throughout: 1,578.00, and with a percentage.
- An automatic issue must pass the same supplied-line fence, so that a draft at an old price never goes out.

## Join with PAUSE-RENT-1
- `cost()` in `pricedInside` remembers its answers by the END of the spans only. With a pause whose end lies after the review, the charged time and the most it can become end at the same moment and differ inside: the second question gets the answer of the first, and the 28-day price can be billed too early or too late. The key must hold all spans.
- A pause entered later inside billed time lowers "the time before" at both prices. Test: 10 % off after week 1, then two days in week 1 paused afterwards; and a pause across the day the price changes.
- Its `waits`, `ended` and `owedUnpaused` in `arrears.ts` must sit beside `timeSoFar` and `untilNow`; both must see the pauses, or Confirm names another next bill than Generate makes.
- Both packets have a migration 0272: the join renumbers, and the four functions restated here carry any later text.

## For round 3
Only P1 and the two small points, with the test and the control.
