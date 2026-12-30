Verdict: REVISE
d27c82fc0bd877da3a272eb493e761dffc2157c6

Read with git only: the design against 0154, 0278, 0310, 0363, 0402, 0406, 0407, 0412, the journal's Post, the draft's own create and the shared catalogues. Nothing was run. RULE ZERO holds: types, fields, parties and accounts come from the company's design, no name stands in code. The shape is right: one source, three acts, the ordinary journal, no new writer.

**No second read is needed.** Write the five cures below into the design in a sentence or two each and go on building. Slice 1 can start now. The code read checks them.

## Musts
1. **A cost whose bill stays away for more than one month disappears again, and later lands in the wrong month.** Our entry turns back on the first day after its month. The design offers only what was "finished in the month" or did not come "this month", so nothing puts it back.
   - Work of 1,140.00 finished in December, bill in March: December 1,140.00, **January -1,140.00**, March 1,140.00.
   - A paper over three months of 100.00 each, dated February: December 100.00, January -100.00 + 100.00 = **0.00**, February -100.00 + 300.00 = **200.00**.
   - The monthly bill of 410.00 missing in December and in January: January shows **0.00**.

   **Cure, one principle for all three bases:** what is offered for a month is *what is owed at its last day: everything done or expected up to then, less what stands in the books by that day.* An earlier thing that is still open is a row of its own again ("December's, still not here on 31 January, 410.00"), with its own draft of 31 January that turns back on 1 February. A take is therefore kept by thing, its own month, AND the month-end it was drafted for. "Stopped after 2 missing" stops new months only. A thing already carried ends by its paper or by a person's word ("it will not come"), never silently: else its cost falls out of the books while it is still owed. Test all three figures above; January must show 0.00, 100.00 and 410.00.

2. **The Post is refused when it is right, and the row goes when it is still needed.** December is open, the draft of 410.00 is made, the bill of 432.00 comes dated 8 January. By the design that bill answers December, so the Post is refused: December carries 0.00 and January 432.00. In the same way "the paper is here as a draft: the row goes" loses December if that paper is dated January, and a bill of 8 January for December's finished work takes that work off December's list.
   **Cure:** by the principle of must 1, only a paper that stands, or as a draft would stand, **in the month of our entry or before** takes the row away or refuses the Post. A later one does not: the entry goes through, December 410.00, January 22.00. The row may say that the paper has come and of how much, so that a person can take the exact figure. A paper that is only a draft never lowers an amount; it says "here, not posted".

3. **The refusal tells what a person may not see.** "The bill of 432.00 is here" goes to whoever presses Post. The right to post a journal is not the right to read bills.
   **Cure:** the paper, its party and amount are named only to a person who may read every list the row rests on. Everybody else reads: "Something this entry rests on has changed or cannot be checked by you. Somebody who may read it has to look at 'Expected and not here' first." The same words whether a paper came or the person may simply not read the lists, so that the refusal itself says nothing. The same holds for a second presser who is given the first one's draft, and for "Both are in this month".

4. **"Repeats" over the books counts things other parts already book.** "Posted lines by party and account" takes in the payable and the bank line of the same bill, so one missing bill gives several rows. It takes in a journal that repeats (0310), wear, and costs or income spread over months: each of these has its own list of what is due, and would be drafted a second time here. It also takes in the price difference on a bill for goods.
   **Cure:** over the books, "Repeats" reads only lines **on income and expense accounts, of papers that name a party**. Out are: manual journals (those of a repeat too), entries that other engines write, everything taken back with what takes it back, and every line of a paper that clears goods received. Income and costs without a party are left to "Journals that repeat". Test: a repeating rent journal not yet posted and a bill for goods give no row.

5. **Hours of the whole month would stand twice beside wages already paid.** 160 hours at 30.00 give 4,800.00. If the first half was paid and posted on the 15th as a journal, 2,400.00 is there twice. No link ties hours to it, and "Look first" can only say all or nothing.
   **Cure:** hours are offered only from the day after "paid up to". That day is either the last day of a record type the company names for it, or a day a person says, kept with the name. Without it there is a row that asks for the day, and no Draft. Hours go into the last slice; the first two do not wait for them. (Hours put into made goods by 0406 are no double: they are taken off the wage account there.)

## The three questions
1. **Refuse or warn at the Post? Refuse, but not as a new hook and not in the ledger's SQL.** The Post already has a place "checked inside the write transaction, before the apply" (`LedgerAction.review` in `ledger-capability-executor.ts`), and that executor is the only caller of the ledger's Post. Fill it for the document post: one look-up by the journal's ID; without a take it ends there and nothing else is read. Conditions:
   - It is skipped when the same operation posts a reversal or turns an entry back. Otherwise it could stop our own way back, and the next month could not be closed.
   - An error in it stops only journals that have a take. Test that a company without the part posts with the same calls plus this one look-up.
   - It is no lock against a bill posted in the same second. "Both are in this month" catches that afterwards; say so in the record. Do not take the company lock in the Post.
   - There is always a way out: archive the draft, or say "it is something else".
2. **The second, opposite entry is right; leave the ledger alone.** Checked: 0402 refuses an earlier day for an entry that named its own. December 410.00 + 432.00 - 410.00 = 432.00; 1 January -410.00 + 410.00 = 0.00; the account of costs owed ends at 0.00.
3. **Leave the entry for income out of this piece.** A missing invoice to a customer is one the company itself has to make: booking income on an average is the wrong answer to it. The row stands, opens, and can be dismissed; no Draft, so no account to choose. It can come later, for finished work only.

## Rulings on what is open
- **Whose month is a paper?** One assignment, in one place, for "missing" and for the average alike. Without it a late bill spoils the average: four months of 410.00, one empty and one that holds two bills (852.00) give 498.40 over five months in place of 415.33 over six. So: a stated period first; else, a month that has more papers than usual after one without any gives its first to the empty month, drafted or not; else the design's rule for a drafted month. The row names the paper taken for each month, and **a person can say "this one is for ..."**, kept with the name. That also settles a bill in two parts, where the second part would hide January's own.
- **A part of a monthly bill** cannot be known: a paper came, so the row goes. Say this under "left out". For "Done", take off **quantity where both sides have one**, else the amount: 7 hours are left, 665.00, even if the 5 were billed at another price.
- **A credit** from the same party and account lowers the month it stands in; alone it is no "came".
- **The average** divides by the months that came and says so in the row. Good. Show the lowest and highest month beside it.
- **Tax:** right for "Repeats", because the posted cost line holds only tax that cannot be claimed back. For "Paper's period" use the posted cost lines too, never the paper's total; a paper not posted yet has no Draft. "Done" is a price without tax, and the row says so.
- **Another currency:** drafted and turned back in the currency of the papers, so the difference stays in it. Right as designed. "From which amount on" is asked per currency.
- **The account on the other side:** the kind "costs owed" also holds the account for goods received without a bill (0104, 0146), and the ledger refuses every journal on it. Leave out the accounts in `ledger_origin_accounts` before one is proposed, or the Draft can never be posted.
- **Before the month has ended** the row may stand once the usual day has passed, but without the press. A part month is left out anyway, and it saves most of the "Both" cases.
- **What stands, not what was pressed.** Whether a thing is settled follows from our entries as they are posted (entry less its opposite), not from the existence of a take. If the paper is cancelled after the opposite entry, December holds 0.00 and the thing must be free again. A cancelled paper brings its row back as long as the month is open.
- **Changed by hand:** the draft is an ordinary journal. If its day left the month or "Reverse on" was taken off, the check at the Post says it and asks to set it right or archive it: without its way back the cost stands twice when the bill comes. Another amount is the person's right; the row shows the posted one.
- **Archived and brought back:** the second draft needs an ID of its own, so count the takes into it. Only the newest take of a thing may be posted.
- **At once, stopped, twice:** 0310's way (the take and the draft in one transaction, one lock) is right. "Not expected" and "What is regular" take the same lock. Ticked rows go each by itself, with a result for each.
- **Nobody present:** nothing is posted without a person. The way back is posted by the worker, or by a person's press where no worker runs (0278), on the yes given at the Post. Until then January holds both, and it cannot be closed. The row says "waits to be turned back" while that is open.
- **0414** is right here: 0413 is the last one and the loader refuses a gap.

## Smaller than designed
Go: the entry for income, the press before the month's end, hours without "paid up to". Stay: both tables and all three bases, which the order asks for. Slices: 1. Repeats with the carry-over of must 1 and all of "twice"; 2. Done by link, and the paper's period; 3. hours.

## Shoulds
- "Refused in words" lacks one case: the company has "Journals that repeat" set up for the same account. Say it in "why" beside the row.
- "Too many is a refusal": say in it what the person can narrow.
- Add controls for must 1 (carried on), must 2 (a later paper does not stop the Post) and must 3 (the refusal names nothing).

## The owner's list
Complete as far as designed: two tables closed to every login, three functions for the pages' login, no new login, role or right. Add before anything lands:
- The question at the Post ("was this draft made for something missing?"). If it is a function of its own, it is a fourth. It answers for one journal with yes or no and the month, no party and no amount.
- The guards that act by themselves: nobody changes or removes a word or a take, and a robot never stands in them as the person (as in 0310).
- That `expected_read` hands the pages' login IDs, months, amounts and reasons of the whole company, and the page then withholds what the person may not see. Better: it gives a row's words only for the bases that were asked for.
- For the owner to hear: income that is missing is shown, not booked; and every company's Post makes one more look-up, which finds nothing where the part was not added.
