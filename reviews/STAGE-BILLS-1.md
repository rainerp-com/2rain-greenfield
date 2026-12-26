Verdict: REVISE
b9d0f089a12d578387a8d3bb687e0b15aa3eab04

Design read, by reading alone; nothing was run. The shape is right: no second way to bill, ordinary steps, one yes, `marks` that the owner sets, no new role, permission, ledger role, account or tax rule. Eight points must be settled in the design; each cure is small. `P` is `packages/postgres-provider/src`.

## Blocking

**1. The agreed total stops standing after it is billed: 150.00, then 214.00 more.** The design covers "while a live line with an amount is marked". A line on an issued bill keeps only what the bill was made from (`billedFromIds`, `P/docgen-invoiced-guard.ts`); every other field stays free, so also the mark.
- Job 7: 150.00 is issued. Somebody sets the mark back to blank. The next press bills 214.00: 364.00, and nobody is told.
- An agreed total of 0.00 (goodwill) or one whose amount is still empty has no "amount": 214.00 is billed.
- Two lines marked as total, 150.00 and a later 180.00: both bill, 330.00.
- Cure: the mark of a line on an issued bill is held like its amount (add the field to `billedFromIds`). 0.00 covers as well and bills nothing; an empty amount bills nothing and says so. Two live totals are refused, both named.

**2. "Covered", "never" and "waits" must be one answer for every reader, not for some buttons.** The list of doors leaves out two readers and one case.
- `P/parts-out.ts` ("parts are billed") asks only `agreedPriceOf`, which knows shares alone. A job with a marked total of 150.00, issued, and 54.00 of covered parts can never be closed.
- `P/credit-exposure.ts` adds up all lines where the owner's limit is told to: the job counts 364.00 as agreed, and after the 150.00 is issued 214.00 stays "agreed, not billed" while the job is in that stage. With a limit of 300.00 the customer is stopped wrongly. A line marked "ours" counts too.
- `marks` stand on a button. Where "Bill lines" and "Bill taken parts" read one table and only one has marks, a filter of 32.00 marked "ours" is billed by the other.
- Generate is also pressed by the daily run (`standingAuthorityOf`): the total has to cover it there too.
- Cure: one function (what is this line: total, extra, never, waits, covered) asked by all buttons, Generate with its run, Issue, "Ready to bill", `parts-out.ts` and `credit-exposure.ts`. The marks hold for the table: Customize gives them to every button that bills it, or refuses.

**3. With some buttons the stage can no longer be pressed at all.** "One ordinary step for each bill button, each `goOn` when it finds nothing" does not hold today. `goOn` passes over three exact sentences only (`nothingLeft`, `packages/runtime/src/semantic-operation-gateway.ts`).
- A button that bills in shares refuses without a typed percent: "Say up to which percent each line is billed" (`P/docgen-bill.ts`). That is a refusal: "Completed" fails for every record of a type with such a button.
- A button that has a note to give says it before "Nothing new to bill on ...". The sentence then no longer matches. A hire on which only the freight of 60.00 waits, or whose hours are covered, is refused instead of passed over: exactly the new notes of this packet.
- Cure: "nothing to bill, and these notes" is an answer of its own, not a sentence that is compared; its notes stand in the review. A button in shares: the block either has a percent the owner sets (100 at this stage) or leaves the button out and says so to owner and approver.

**4. A waiting line that never comes.** "Until every unit the record booked is back", by the booking's own state.
- Three units booked, one cancelled before the start, two returned. A booking that is `cancelled`, `noShow` or `completed` (its hours ended, nobody handed it over) never becomes `returned`: the freight of 60.00 waits for ever.
- Nothing booked at all: "every" is true at once and the 60.00 goes onto the first bill.
- A line waits for a linked job; the record is closed first. No stage is pressed again, and "Ready to bill" looks only in the stages the owner named: 60.00 is billed never, silently.
- "Waits" and "extra on top" are options of one choice. Freight on top of an agreed 1,000.00 that must also wait is either covered (never billed) or billed too early.
- Cure: met when at least one unit was booked and none is still held, confirmed or out (lost and exchanged count as back). For a linked record: none linked, or only cancelled ones, is said and not guessed. "Ready to bill" shows a record as long as a line waits, with the reason, in whatever live stage; a move to an end names it before the yes. Waiting is a second fact beside total, extra and ordinary.

**5. The difference is counted from costs that anybody may still change.** "The price of the actual less the price of the expected", but the bill took the line's own amount.
- Expected 120.00, price 144.00, not billed yet. The cost comes in at 135.00 and somebody empties the price; it is filled again as 162.00 (MARKUP-1's own way). Billed 162.00 + 18.00 = 180.00; owed 162.00.
- The expected cost is empty: 144.00 + 162.00 = 306.00.
- 144.00 is issued and somebody corrects the expected cost to 135.00: the difference is 0.00 and 18.00 is billed never.
- Cure: a difference is made only where the line's own amount is the price of its expected cost, and the expected cost of a line on an issued bill is held like its amount (as in 1). Everything else (another price typed, no expected cost, the line credited whole) makes none and is said: "look at it by hand". The difference has the tax code, role and customer of its line and is covered, never or waiting with it.

**6. The customer and every reader of a bill are told the cost and the mark-up.** "cost 135.00 instead of 120.00, plus 20 %" is the text of a bill line. MARKUP-1 refuses a design in which a role sees a price made of a hidden cost and a percentage; here both stand on the invoice in clear text.
- Cure: the bill says "Outside work on Job 7: came in higher than expected". The costs and the percentage are told only in the review and on the record, to a person who may read both cost fields.

**7. Two circles of locks.** A list takes all its keys sorted by their text (`lockStepKeys`, `P/step-locks.ts`); a button takes them in its own order.
- The new key: a button takes `docgen.covers` before `docgen.bill`; a sorted list takes `bill` before `covers`. One person presses "Bill lines", another "Completed": each holds what the other wants.
- Clocked time, new as a step: its button takes `docgen.time`, then `docgen.draft` (`P/docgen-time.ts`); a sorted list takes `draft` before `time`. The same circle, also without any mark.
- Cure: one written order for lists and buttons: covers, then bill or time, then draft, then shares, then the coverage of Generate, then rows; the list by rank, not by text. Generate and the undo take the covers key first too (the undo in `keysOfTakeBack`). Issue takes no key after a row: it holds the draft, then reads; the press reads "is covered work issued?" again after it holds the drafts it empties.

**8. The deposit: which sections count, and a section billed in part.** 1,000.00 over 4,000.00 and 6,000.00 is 400.00 and 600.00: right.
- A third section of 10,000.00 is only offered, or was declined: 200.00, 300.00 and 500.00, and the 500.00 never comes off.
- The section of 6,000.00 is billed up to 90 % (540.00 of the deposit). A section of 2,000.00 is added: its share is now 500.00, less than used, and `nextShare` refuses the last 10 % ("depositOverused").
- Cure: only sections that are taken up count, by the rule `restOf` in `P/billed-stands.ts` has already. A section of which a part is billed keeps the deposit it was billed with; the others share the rest, the last one not billed yet takes the odd cents. What no section can take any more is said by amount.

## Build in
1. **Undo.** It counts what stands, not what was once issued: a bill issued and made void since does not stop it. A line of the press that somebody drafted anew, corrected or moved to another draft is named, never left behind in silence. A covered draft of 54.00 that the press took off is not put back: say that it is ready to bill again.
2. **One bill with the rent.** Lines join rent only where this very list generated it (`listCharges`). Rent of 270.00 that was drafted in the morning by hand or by the daily run stands alone, and the 60.00 makes a second bill. Look for that open draft too.
3. **What "covered" reaches.** Only this record. Hours billed on a linked work order of its own (54.00) come beside the 150.00. Customize and the approver's text have to say so.
4. The reason why a line waits names a linked record only to a person who may read it.
5. An automation that presses this action today will be refused from then on (`LINKED_STEP_CHANNELS` is the page alone). The change says so to the owner and the approver.

## Checked and right
- **Nothing is billed without a person's yes.** A list of steps runs from the page alone; an automation, a file and the assistant are refused, and an import that creates a record in the stage presses nothing. It has to be written down and tested, since nothing in the design says it.
- Pressed twice: the once-only rows hold. The difference needs its own key and what earlier differences billed, read under the button's key.
- A company without the block and without `marks`: no new key, no new step, the same declaration digest, so no draft goes stale. Keep it so for the locks of point 7: only the order changes.
- A mark changed while the line is on a draft moves the line's revision, and Issue refuses. A total added beside a drafted line moves nothing: the new check in Issue is needed.

## Tests owed, figures by hand
1. Total 150.00 beside 214.00 of lines, hours, parts and charges: 150.00 by each button, by the stage, by Generate and by the daily run; with an extra of 32.00: 182.00. Mark changed after Issue: refused. Total 0.00: 0.00. Two totals: refused. Credited whole and billed again: 150.00.
2. 54.00 of hours issued first, then the total: refused with the number; after the credit 150.00. The same with 270.00 of a 28-day rent.
3. Close, "Ready to bill" and the credit limit of 300.00 with the total: closed, 150.00, let through.
4. Difference: 18.00; then the cost at 140.00: 6.00 more; at 130.00: nothing, 12.00 to credit named; the price filled again: 162.00 in all; the expected cost empty: 144.00 in all. With a tax code: the tax of the line.
5. Hire: 270.00 + 60.00 on one bill, 330.00, also when the rent was drafted before; one unit of three cancelled; one lost; nothing booked; the linked job done after the record is closed.
6. Deposit 1,000.00: 400.00 and 600.00; the last section billed first; three sections of 3,333.33, 3,333.33 and 3,333.34: 333.33, 333.33, 333.34; a declined section; a section at 90 %; a section credited and billed again.
7. Two people: stage against stage, against "Bill lines", "Bill time", Generate, Issue and the undo, both orders, ten rounds: billed once, nobody ended by PostgreSQL.
8. Undo: draft gone; draft with a line of somebody else stays with that line; issued: refused by number; issued and void: goes back.
9. An automation is refused in words; an import makes no draft, and its record stands in "Ready to bill" with 150.00.
10. Two trades for each; company B reads and bills the same to the cent; a person without the right to one of the buttons is refused by its name and nothing happens.

## Filed
- An option added later to the marked choice counts as an ordinary line: the approver's text may name the options without a meaning.
- A record with a price in shares and a marked total: each stops the other. Refuse the pair in Customize.
