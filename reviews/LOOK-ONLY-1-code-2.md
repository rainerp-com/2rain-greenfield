Verdict: ACCEPT
324ce51b27bc41003787d52de17e7978a1e5015f

Slice 2, difference from 8810a5e61b. Read with git only; nothing was run. No musts.

**From the migration to the record.** I compared every function of the snapshot at main b4d5630f7b with the one here. Six changed, each its last text plus the lines the record names: `staff_choice_grants`, `staff_part_waits`, `bank_source_not_matched`, `role_press_held` (both), `ledger_boundary_access`. No new function, login or table. Three rights, all three in the record's list; the list is complete.

**Can such a person do or see what is not ticked? I found no way.**
- Closing: the new right counts only for `books_close`, only in the company where the role is held, and is asked again in the database when it is written. Opening the books, setting up stock accounts and booking spread costs come through the same door and stay refused; there is a test and a control for it.
- Second ways. The assistant, a workflow, an import and the daily run have no press of this kind; the database refuses an AI employee and a robot besides. A direct request goes through the same questions. Rights are read live at the press, so a role taken away stops an open page. "Restrict an action for a role" also stops the box, in the program and in the database.
- Journals: the ready role ticks 11 acts, all on journals and their lines. A right that anything else asks too, a right given by name only and an "Approve ..." right are not in it. The right to post journals is also asked when an invoice is written off, but that needs the credit note's rights as well, which this role has not.
- Giving it to themselves or others: the role holds no right to design or give roles. A role with the box is written only by the owner, or by somebody who holds all of it.
- Other companies: closing and posting there are refused, by page, by gateway and by database. For a record of another company and for one that never was, the words are the same. The cure of should 1 (types all companies share) does not weaken that: every type that belongs to a company still goes the old way.
- People who are there already: nobody gains the close. A role with the right to close by name still cannot do it in one company, and the test holds that. The owner closes as before.
- A hole of slice 1, found and closed by the lane: "Opens the page of its own company", together with the bank right by name, let a role bring in a bank statement. A press is now read back only by its own box. Test and control are there.

**The four shoulds of slice 1:** all done. Tests and controls: none weakened. The comparison "nothing has changed" now covers every table but the one that writes down refusals. Two older controls follow the functions to 0408.

**RULE ZERO:** held. The second role is data and names an engine, no type. Closing goes by the operation that was there.

## Musts
None.

## Shoulds
1. **Journals that repeat are not said aloud.** Where a company added that part, the right to make a journal is also the right to set one up that repeats, and to have the daily run prepare its draft each month. It is never posted by itself, and stops when the person loses the right. "Make, change and post entries by hand" does not say it. Add one sentence to the record for the owner. The way is not new; every role that makes journals has it.
2. **The bookkeeper is walked through the acts, not through the addresses.** The walk of every address of the server and of all the assistant's plans is done as "Looks at the books" only. Do it once more as "Keeps the books", expecting only the journal pages to write; or say under "Not checked here" that it was not done.
3. **The sentence of the ready role when the box is closed.** Until the yes for closing, the form still says "closes a month" and only below that the box is left out. Harmless; the sentence could say "and closes a month where that is open".

## At the join
- `staff_choice_grants`: BATCH-291 (0411) writes it whole WITHOUT the three lines of this packet. Run after 0408 it silently takes away all three rights: the boxes would be ticked and give nothing. The last text must hold everybody's lines. The same for `staff_part_waits` (there a lost line would open a box without its yes) and `bank_source_not_matched` (BANK-LINES-1, BANK-MATCH-1, CURRENCY-1).
- `role_press_held` and `ledger_boundary_access` are written whole by no other branch I found. A branch that adds a box for a press must keep `closeMonth`.
- 0408, rung 290 and the count of classified controls are provisional.

## For the owner's yes: three rights, each off until a company ticks it, each with its own yes
1. **Reads the bank lists.** The person sees which lines of a statement and which entries of a bank account are not matched yet, in their own company. They match nothing.
2. **Opens the page of their own company.** Name, code and status; the statements there only for who may also read the posted books. It presses nothing.
3. **Closes the books of their own company** (new in this slice). Through any day that is over, so a month or a whole year in one press, after reading what is still missing. After that nobody posts into those days. They cannot open the books again; that stays with who may today.

What the ready role "Keeps the books" adds to reading, with rights that existed:
- Makes, changes, archives and posts journals by hand, on any account of the company, bank, tax and wages included; turns a posted journal back where the company has that button.
- Sets up journals that repeat, where the company added that part (should 1).
- The same person may post an entry and close the month over it. No second person is asked, unless the company puts an approval on posting; who approves is then somebody else.
- It touches no invoice, bill, payment, stock, item, contact, person, pay rate, account list or bank matching. An entry by hand can still change what an account shows for them.
- It sees all that "Looks at the books" sees: customers and suppliers of ALL own companies with phone, address and credit limit; files on records it may open; people a paper names, with every ordinary field on them. The form names those types, to untick.

## Not read
The regenerated pins (`company-rule-pins.json`) and `ready-roles.json` beyond the difference; the 25 or so older controls slice 1 had already moved; the code of the close itself (0152), except its door and its checks; the pages of the browser test. The results of tests and controls are the record's word.
