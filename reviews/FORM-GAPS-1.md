Verdict: ACCEPT
c967b408d137c5e21e9f1b24116879ea067761a4

Round 2. Read: only the packet's own changes after eda05f2fc (d999466c2; c967b408d is an empty marker), against round 1 and the ruling. No test or control was run. The new wording functions import nothing, so I ran a copy of them alone on the examples; the amounts are worked by hand from cover.ts.

## B1 is closed at the cause
The text is split and chosen from the plan itself (`calendarMonthWords`), for the approver and the preview; the assistant's instructions give each sentence with its condition.
- a) Part months pro rata, 1,000.00 a month, 1 January to 16 March: 2,483.87. Reads: the cut, "costs its share of that price". No "charged whole". Same for partial, partialTime and the prorate combination.
- b) Month price in four weeks, 1 to 31 January, day 100.00: 1,200.00. Reads: the cut, "covers at most those 4 weeks here, not a calendar month". Eval case B01 with its cap reads the same.
- c) Price reached, from 5 January: due on 14 January at 1,000.00. Reads: billed when the period ends "or earlier, as soon as its price is reached". No sentence says that every bill ends on the first.
- The form's own plan still reads the cut, the whole month and the total.
- "Together ... what one bill at the end would charge" is said only for the cheapest combination in arrears, where more time never costs less. True.
The three tests carry the amounts. Controls fg-calendar-month-cost and fg-calendar-month-early remove the conditions they name.

## Small points of round 1
1. Closed. `showsText` decides in code, not by the database locale: a letter, digit, sign or symbol that is drawn. Zero-width, non-breaking space and fillers are refused; other scripts and emoji pass. Tested through page, board, request and assistant, with control fg-reason-invisible.
2. Closed. Form, approver and assistant say that the text can be changed or emptied afterwards where the record can still be edited.
3. Open: the record is unchanged (see the join notes).
4. Unchanged, harmless.
5. Mostly closed: the approver now reads the combination and `partial`.
All 10 mutated texts stand exactly once at the head.

## Not blocking, one line to fix
N1. pricing-window-words.ts `combinationWords`: under a ladder with a partial rule on its shortest price, the tail lists the longer prices as "charged whole". A ladder never charges a partly used longer period. Day 100.00 pro rata, month 1,000.00, 1 January to 3 February 12:00 bills 1,000.00 + 2.5 x 100.00 = 1,250.00; "A period only partly used: month charged whole" reads as 2,000.00. The sentence before it says the right thing ("whole periods of the longest price first, then of the shorter ones"), and before this round the same plan read "Best price ... wholeStarted", which was further off. So it is no step back and does not hold the packet, but it applies to every schedule, not only the calendar month. Fix: under a ladder, list only the shortest price; add the case to the ladder test.
N2. A plan added in one change and bound in advance in a later one: the first approval reads "charges the time up to then"; the later one says "bills in advance". Rare.

## Join notes
- The record still describes round 0: its head (24f29b958), one text for all plans, "blanks are no text", 7 controls (now 10), and not that the required reason is new engine code. The ruling asked for this; it must be written before the join closes.
- The approver's text changed for EVERY time price plan with a ladder, a prorate combination or `partial`, whatever its schedule. A test or snapshot that pins "Best price across" for such a plan would turn red; I found none in test/ by search. Release bytes are not touched.
- Needs the full run: given-text (302), owner-clicks-calendar-month, rate-card, given-text unit, and controls fg-reason-required and fg-reason-blank, whose mutated text changed.
- As before: rung 202 and shards 302 and 303 provisional; the hand edit in ci.yml; line-host.test.ts pins the rungs.

## Not verified
Any test, control, browser journey or digest at this head.
