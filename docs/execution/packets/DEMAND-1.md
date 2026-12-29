# DEMAND-1 — What is likely to come, beside what is ordered: expected need in the one buying plan

Status: DESIGN (waits for one read; what does not depend on it is being built)
CI tier: pull request
Branch `packet/DEMAND-1` from `packet/BATCH-286` 95b47e2644, with `packet/BUY-ENOUGH-1` 0195f3f0f2. Critical by content: quantities on orders.
**GRANTS: none. Migration: none expected (0480 stays free).** Reader of the design 292, provisional. One new kind of change, `declareExpectedNeed`, and one new act, `keepExpected`: both closed (the kind stands on "waits for a review of its own").

**RULE ZERO.** Which blocks make this, and can a company build the same in Customize without us? A record type of the company's own for the numbers, any list of the company's own as history, one change that says which field is which, a list over an engine's source, a button over its ticked rows, and the lists "What to order" and "Plan for made parts" that exist. Yes. No type, field or trade is named in code; the tests run on made-up types.
**Why one new kind and not a wider "Orders from the buying list"**: the numbers are of any record type and any thing; only where the thing is an item do they feed the plan. That change also replaces all its choices when it is named again, and would lose these. Nothing else is new beside the plan: it gets one more source of `needs`.

## What a company sets up
1. A record type for expected numbers ("Kiln outlook" in the tests): a link to the thing, a day, a number. Optional: low, high, a reason, a last day, "made by" (text).
2. "Expected need" on that type: which field is which; **where the past is read** (any record type or its lines with a link to the same kind of thing, a number and a day, the day on the line or on its record; and the stages that do not count, such as drafts and cancelled ones); each **week** (from Monday) or **month**; how many ahead (weeks 1 to 52, months 1 to 12); and what the past stands for (below).
3. Customize then offers the list "What is likely to come" with the button "Keep as expected". By hand or through the assistant's draft kind. Taken off, the records stay and the plan is as it was.

## What a person reads and presses (slice 1)
**The list**: one row for each thing and week or month ahead: low, likely, high, why, and what counts in the plan now and whose number that is. It is worked out when it is opened and stored nowhere.
**Keep as expected**: ticked rows become records of the company's own type, after the ordinary review and one yes. "Made by" gets the name of the method. From then on they are ordinary records: read, changed, imported from a file, taken back like any other. **The plan reads only these records**, never an estimate nobody kept.
**A person's number**: a record typed, imported or changed by a person. It stands above a calculated one for the same thing and time. With a last day it counts in each week or month up to that day; without one, in its own only. The button never touches it: the row says "A person's number stands: 50 until 30 June. Reason: …" and has no box.

## How it is estimated (`expected-need.ts`, arithmetic only)
- The past is cut into whole weeks or months in the company's calendar; the running one is left out. A time with no row counts as none, from the first row of that thing on.
- **Held back**: the last third, 3 to 6 months or 3 to 13 weeks. The methods see only what lies before: the average of the last year (or of what there is), a straight line, the same time last year, and that with 5, 10, 15 or 20 % more or less. The one least wrong on average on the held-back part is taken; at a tie, the simpler one. Then it is worked out again over all of the past.
- The percentages are fixed steps, not worked out from the held-back months: no method has seen what it is judged by. Same time last year needs a whole year before the held-back part.
- **Low and high**: likely less and plus the largest miss on the held-back part, never below none.
- **Why**: "Same month last year and 5 % more. Tried on the last 6 months, which it had not seen: wrong by 1.2 a month. The average was wrong by 34.8, a straight line by …".
- **Too little history** (fewer than 6 weeks or months): said, no number, no box.

## How it counts in the plan (`made-plan.ts`, the one engine)
- **Expected or real, the larger, in each week or month.** What really came in that time, open or finished, is taken off the expected number; what is left of it, never below none, is one more need on the first day of that time (in the running one: now). Real orders keep their own days. An order without a day counts in the running one.
- **What "really came" is**: the rows of the past with a day in that time (so an order half delivered eats up its whole quantity, not only its open part), and open orders of other kinds. Lines of the record type the past is read from are never counted a second time as open orders.
- **What the past stands for**, chosen in words, because no code can know it: "What customers order": needs of made parts come on top. "Everything that goes out, also into made parts": then those needs eat up the expected number too.
- **Expected or past use, never both.** For each thing and day until goods can be here: if an expected number covers the day, that counts and past use does not; on the other days past use counts as today. The sum shows both lines and says which days.
- **How far ahead**: only what is needed by the first day goods ordered today can be here is proposed, as for past use: nobody is told to buy a year today. Without delivery days that is the running week or month, and it is said.
- **Through the parts lists**: what is missing is opened into its parts, on the day the making starts, as today. A part must also be ordered for what will be started later, so what is expected of a made thing is followed further ahead, by the longest chain of delivery days below it. That part is passed on to its parts and never proposed for the made thing itself.
- Spare, minimum, smallest order, packs, drafts and the one yes stay as they are. The likely number counts, not the high one.
- **Without the change nothing differs**: the same bytes, pages and drafts.

## By hand
| | week 1 | 2 | 3 | 4 |
|---|---|---|---|---|
| comes | | 10 | | |
| expected / ordered / counts | 10 / 0 / 10 | 10 / 14 / 14 | 10 / 0 / 10 | 10 / 0 / 10 |
| left of 25 | 15 | 11 | 1 | **9 short** |

Three weeks to arrive: week 4 is reached if it is ordered now: 9. Added up twice it would be 19; from orders alone nothing. Made from 3 lengths each, 20 on hand: 27 − 20 = 7 to buy.
Last year 40, 42, 60, 95, 120, 130, this year 44, 46, 63, 99, 125, 138: last year and 5 % more misses 7.15 in six months, 1.2 each. The average of 79.2 is that of all twelve months of last year (July to December add up to 463); it misses by 34.8.

## Refusals and answers, in words
- In Customize: a past without a link to the same kind of thing, a number and a day; one field used twice; a second record type that feeds the same plan; week changed to month (numbers that stand would mean something else: make another record type); something that must be filled in and nobody fills.
- At the button: "Too little history", "A person's number stands", "Kept already", "Something changed since you looked. Nothing was done."
- **Rights**: the list rests on every record of the past and of the numbers. Whoever may read only a part of either, or not a field that counts, gets neither the list nor the plan, and is told so; never a smaller number.

## Once only, two people, undo, companies
- One press has one key; the same form twice makes the records once and answers the same. Under a lock for each company and thing the numbers that stand are read again and compared: the second of two people is told that something changed.
- **Never overwritten**: a new calculated number does not change the old record. The newest counts, the review says "40 was kept, 44 takes its place", and the old one stays for "was it right". A calculated number that a person changed afterwards is a person's number. Two different numbers of persons for one time: the newest counts, and the row says there are two.
- Undo: archive the record, or give it a last day.
- A number, its past and its plan belong to one company. A second company sees and gets nothing.
- **When the design changes**: a field that is used cannot be taken away while the change stands, as for every declaration; kept records stay readable whatever happens to it.

## What is stored, and what it costs
Stored: the choices, on the list of the numbers' record type (`list.expected`), and the company's own records. No table, no clock, nothing by itself.
The past is added up by thing and time in one statement, so 200,000 rows come out as at most 2,000 × 156 sums. 10,000 records of history: far below a second. 2,000 things by 52 weeks will be measured, time and memory; the plan reads kept numbers only, not the past beyond the running time, so its page opens as before.

## Slices 2 and 3
**Was it right**: one row for each kept number whose time is over: expected, came, the difference, made by (the method, a person, the assistant), with views by thing, by time and by maker. The number that counted when that time began is judged, none kept afterwards. From the misses a spare amount is proposed (the largest shortfall over the delivery days); a person says yes, and it is written into the spare field.
**What-if**: a second record type ("Plan": a name) and a link to it on the numbers. A number with that link counts only in that plan, above the real ones; without it, only in the real one. So its changes are ordinary records, made by hand or drafted by the assistant. One list shows both side by side for each thing: what each would order, when and for how much. "Take it over" copies its numbers into the real plan as a person's, by one yes; "Throw away" archives the plan. It changes nothing else. Amounts use the prices "What to order" starts with, one sum for each currency.

## Which one counts when, for the reader to overrule
1. Days covered by an expected number leave past use out (not: the larger of the two).
2. The whole expected number of a time is wanted on its first day. Spread over its days would order later and can run short.
3. An expected number that real orders fell short of is gone when its time is over; it is not carried on.
4. A person who keeps an expected number of 0 says "none": past use does not count then either.

## Left out
Rental returns, hours, own methods of the assistant, anything on a clock (as ordered). Amounts of the past in another unit than the thing's own are converted only where the design knows the unit of those lines; else the number is taken in its own unit. Holidays, prices and promotions.
