# STANDING-YES-1 slice 3, the cured difference: goods, bills and words

Verdict: ACCEPT
781ba27d0337f3dcfc2236396095f8db0b6c145a

Read: the difference 1cff157c74..781ba27d03 without the CI file; the snapshot only for the whole text of installed functions. By reading only: no test, type check or database was run.

**Musts: none.** All four musts of my first read are cured where they arose, and so are its shoulds.

## Shoulds (none holds the slice up)

**S1. "A return does" is promised where the design has no return.** `0499_standing_yes_stock.sql:63` and `program-app-did.ts:193-194`.
- A return to the supplier is a part of the design that a company may not have. The judge test itself signs an arrival on a design that is not given it.
- Example: a program receives 5 EA on "Truck Seven" by mistake. The owner presses Undo and reads "a return does it, on the page of Truck Seven". There is no such button.
- For goods that came in, "does not bring goods back" also points the wrong way.
- Cure: say "Undo does not reverse this. Where your design has a return for it, that does; otherwise correct the stock." Or look in the design for an act whose `receiveOperation`, `sendBackOperation` or `issueOperation` names this one, and say it only then.

**S2. A yes that ends at the update goes quiet.** `0499:440`.
- Before the update, a live yes whose act is gone stands in the list as needing attention, with "the act is not there any more".
- After it, the yes is `ended` with the reason `right`. `standing_yes_list` gives an ended yes no reason and no mark. `right` elsewhere means that somebody lost a right, which is not what happened.
- Its wishes stay open for a person, so nothing is lost or done wrongly.
- Cure: one line for the owner in the record of the update, or a reason of its own.

**S3. What a slip says of itself is stored without who may read it.** `line-stock-draft.ts:1817` stores bare `notes`. `readablePressNotes` lets notes without `noteReads` through as they are, and history now shows them.
- Example: "Line 3: 5 of it were used already…" is told to whoever reads the slip, also when they may not read the lines of the job.
- The change stands on the slip, not on the job, so only readers of slips meet it. The leak is narrow.
- Cure: store them with `storedPressNotes`, about the line type.
- Beside it: `holdNotice` ("was discarded; the parts stay held") is told to a person after the press, but not in the history of a program's act.

**S4. No goods yet, no unit to choose.** `standing-yes-engines.ts:371`. Where no item exists, the list is empty and the answer is still "Choose a unit from the list." That is safe, but a dead end. Cure: "There are no goods yet; add an item first."

## The six points

**1. Warnings: holds.** I followed the callers of the goods review.
- With nobody looking: the standing yes and a job over many (in its preview and again at its turn) stop on `warnings`.
- A row that makes a record does not review goods at all. Its only reviewed act is a journal. What it does look at stops a rule that runs alone.
- With a person: the record page, prepared wishes, ticked rows and the assistant show the words once. None asks twice.
- Both halves of a delivery straight to the customer carry their warnings together. A program cannot do such a press: the guard allows one act, so it waits for a person.
- Moves with steps drop the separate list but keep the words in the text the person reads. Such moves are closed to jobs over many and to a standing yes.
- Webhook deliveries and outside apps only make wishes. I found no path by which they post goods without this check.

**2. Harmless lists: hold.**
- `earned`, `fenceFieldIds`, `holdStateIds`, `approvedStateIds`, `takeOperationId`, `rate`, `rounding`, `detail`, `copy`, `words`, `marks` and `draftNameFieldId` read, word a line, or limit when a draft may be issued. None books, sends or places a hold.
- `difference` and `workedOut` can draft further lines. A line of a bill that the transaction made and that is not among the act's own supplied lines is refused, so none passes uncounted. A draft line that is replaced counts in full again: too much, never too little.
- `deposit` does nothing today: it is used only with `share` (`docgen-bill.ts:1405`), and `share` is closed. Taking it off the list until somebody needs it would be cleaner.
- `lock` keeps the billed lines of the source from being changed, as after a person's press.

**3. Units: hold.**
- The list comes from the base unit of the items, the same column the older cost plan reads. The database compares it with the unit written on each movement and names both on a refusal.
- No guess is made: with no item or no such column, nothing can be signed.
- The list covers all companies of the business, and only an owner sees it.

**4. The end of 0499: holds.** I traced every state.
- Written down, live and suspended may all go to ended, and the checks on `stopped_at`, `stopped_by` and `stop_reason` allow it. An ended yes is skipped, which matters, because the trigger would refuse it.
- 0498 could store only yeses counted by nothing or by a field. So type and field are never empty where the new check asks for them, also when the design has no such act.
- The key of the day's sums is unchanged and the sums are not touched: nothing is counted twice or lost.
- A wish in hand at the update is done under the same count.
- For the acts of slice 2 the signed contract comes out the same.
- `standing-yes-update` proves the live cases, 85.00 then 15.00 giving number 2 and 100.00. Written down, suspended and already ended are proven by reading only.

**5. Words: true, apart from S1.**
- "Today only", "before tax", "only the quantity is counted", and "may be held at once" (only for goods that come in) match what the code does.
- Amounts, quantities, limits and the sum of the day are told only to who reads the whole list of that line type and from whom the field is not withheld. Everyone else gets the sentence without figures.
- The day of the goods and the day of the count now use the same company calendar.

**6. Tests and controls: they are what they say.**
- `standing-yes-stock-back` compares the rows of stock and books with those of a person's own press, for an arrival, goods back and goods in again.
- Each of the three warnings has its own check, and a person then goes on with the same document.
- The four new controls each remove the thing they name, and their expected words come from the result, not from the setting-up. The moved control of WAITING-STOCK-1 still removes the same sentence.
- Not tested: S1's design without a return.

## For the owner's list
- **A job over many changes for everybody, not only for programs.** Documents of goods with one of the three warnings are now left out, with the words, and are done one by one on their own page. This is right, and it is new.
- **At the update,** a yes whose act the design no longer has ends for good. It does not come back if the act does; somebody signs again.
- **A delivery straight to the customer** always waits for a person, also under a yes for arrivals.

## Not followed to the end
- The database login of a live update: I took it to see every row, as earlier migrations that fill in older rows do.
- The two click tests.
- The general speed of the update with very many yeses.
