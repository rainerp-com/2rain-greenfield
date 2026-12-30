Verdict: REVISE
c9369cb254e8d2105c671dd6183d615308c9afb5

Design read, from git only. Nothing was run. The shape is right: one ready-made set as data, one yes, the acts that are there with their own rights. Three musts, all about companies that are not empty, and about taking it back. Mend the text and go on when the code may start; no second design read, the code read checks them.

## The points you asked

- **Does the one yes go only by Customize and existing tasks, with their guards and rights? Yes.** The design change is an ordinary release. Each step is an act that exists, with its own right, review and single-use grant. New are the runner that hands on the person's yes, "Confirm proposed taxes" (it goes through `tax_review` and `tax_confirm`), and the first day that may move. All three are named for the owner.
- **No tax charged before it is confirmed? Yes.** I checked it in the code: a line with a code that is not in the catalogue is refused (`tax.codeUnavailable`), a line without a code too, and a company without a tax number as well (`tax.companyNotRegistered`). Rates are only rows with page and day. Gaps in shoulds 2 and 3.
- **Opening balances once? Not yet,** must 1.
- **The undo of the whole? Not yet,** must 2.
- **Who is offered it, who never sees it?** The rule is right, but the design says two different things about rights, must 3.
- **Talk and clicks fill the same proposal? Yes.** One tool writes the same answers, the same review comes back, and only a person can say yes.
- **RULE ZERO: holds.** The proof is a made-up set, and a company can make its own. One sentence is missing, should 1.

## Musts

**1. An amount can be counted twice, or be missing.**
- *Typed and in the file.* The form asks what the bank holds, who owes us, and for the old books. A shop types bank 5,000.00 and then gives a file that has it too. The design does not say which counts. BOOKS-IN-1 refuses a second Opening of a currency, so the start would stop after the yes.
  Cure: with a file, every amount comes from the file. What was typed is only compared, and a difference is shown before the yes.
- *Typed balances have no whole list.* Step 3 of BOOKS-IN-1 takes a whole old list that balances. Bank and card alone do not, and it also compares receivable and payable with the papers.
  Cure: say what is handed over without a file: the typed accounts, the sums of the papers and stock of this same proposal, and the rest on "Opening balance equity" as a row the person sees. BOOKS-IN-1 must accept that form; write it into both designs.
- *Invoices already issued here.* The offer also goes to a company that has invoiced in the program for months without books. Those papers are marked `booksNotStarted` and stand in no book. If the person types who owes them, the customer owes 1,200.00 twice in the program. If not, the books miss it, and a payment on that invoice is refused (`openItemPost.carryInRequired`).
  Cure: the proposal lists the papers already issued here. Those dated before the first day that are still open come in as themselves: `open_item_carry_in` has the mode `adopt` for this, which I found used by no page. Those dated on or after the first day are named with their sum, and the first day is chosen so that there are none, or they are voided and issued anew before the start. Until that is built, the set is not offered to a company that has issued papers, and says why.
- Test: a company with one open invoice, a typed bank balance and a file that holds both.

**2. After "Take back the start" the company can no longer issue an invoice.**
The first day stays set and the accounts go out of use. From the first day on, every issue wants an account and is refused without one (`ledger.unmappedRole`). Before the start, the same company could issue without books. So trying it and taking it back leaves it worse off than before.
Cure:
- The first day and the accounts go together. The undo takes the first day off again (0438 lets it be empty when the test under ruling 2 holds), and then the accounts go out of use.
- Once the stock accounts are chosen, the first day has to stay: stock actions are refused without one, and the choice is for good. Then all accounts of the start stay in use too, and only stock count, papers and balances are taken back. Say so before the first yes.
- An entry of the company can come between two steps of the undo. Each step asks again, under the lock of the company's row. If one came in, the undo stops, says which, and offers to put back what it had already taken back, by the same steps.
- It takes out only what the start made and nobody changed since: an account renamed or used elsewhere, a part with own buttons, a customer with a new paper stay, by name. Customers and suppliers made by the start are missing under "What stays".
- Test: a company that issued without books, starts, takes back, and issues again.

**3. Who may read and fill in the set is said in two ways.**
It is offered "to who may set up the books". `ready_set_read` answers only who holds EVERY right the acts need. And "whoever may not do one of the steps is told before it, with the name of the right". Somebody with only the first right is offered a page that then answers nothing.
Cure: two answers from the one function. With every right: all of it. With only the right to set up books: no answers and no amounts, only the rights that are missing and that somebody began. The offer goes to both, with that sentence for the second. The one yes of a person who lacks a right is refused before step 1. Put this in the owner's table, because it decides who sees what a company owes.

## The three questions, as rulings

**1. Is "stop and show both figures" enough? Yes,** no second yes in the middle, if:
- the whole of what each step will post is worked out before the yes, by account, side and amount, and stands in the digest;
- the engine's own review must match that to the cent, with nothing extra; a new line, account or warning also stops it;
- after a stop the person can change that step and say yes to what is left, or take it all back.
This also settles BOOKS-IN-1's "each file keeps its own yes": inside this set the one yes covers the file, because its rows and sums were read and shown before it.

**2. Moving the first day after an undo: yes, here, with its own control.** "An opening one and its opposite" is too loose as a test. Ask instead, under the lock of the company's row: every entry is of the opening kind; for every single DAY each account and currency comes to 0.00 (else old months would show figures again after the move); nothing is closed; no bank statement is started. Then the day may be moved or taken off.

**3. With opening stock taken back, may the first day move? No,** refuse it, as you advise. The count and its opposite stand at the last moment of the old day, and the average cost starts from there. Refuse it as soon as any stock movement exists. If only the accounts were chosen and nothing moved, it may move, but not be taken off (must 2).

**Also: moving on by a second person: yes, with one condition.** Kim said yes, Lee presses "Go on". The writes then go by Lee's name and rights, so Lee reads the whole and gives the yes to what is left.

## Shoulds

1. **How Today knows.** "The company has no first day" is something only the books know. Let the set say, as data, when it is offered (a condition on what a source tells), so that a company's own set can be offered the same way and Today names no set. Write it before slice 1.
2. **The tax number has no step.** The form asks for it, and without it an invoice is refused also after the rates are confirmed. Let "Confirm proposed taxes" also enter the number with its first day, by its own right.
3. **A tax code already confirmed for another own company, at another rate** than proposed: show it in the proposal, before the yes, and never replace it. And when the tax question is left open, say "Your invoices carry no tax until you answer this"; open is not "no".
4. **Turning tax on for an invoice type that is already in use** stops its open drafts until the rates are confirmed. Say how many, before the yes.
5. **First day not later than tomorrow** when there are opening amounts: they stand on the day before, and opening stock is refused on a day that has not come (`stockOpening.notReached`). Check it before the yes.
6. **When the company's financial year begins** is not asked, and statements and "Close year" rest on it. I found no act that sets it. Show "Your year begins in January" in the proposal, and say whom to ask if that is wrong.
7. **Which acts a company's own set may hold.** Most acts in the catalogue say why they are no step of a workflow ("a person reads it first"). An act should say itself that it may stand in a set and how it is taken back; without that it may not. Start with the acts of the books.
8. **Who typed it.** Mark in the review which answers the assistant filled in.
9. **0072's four rows are laws, not pages.** The share claimed back is a treatment, not only a rate: it needs its own page and day, or it is left empty.

## For the owner's list

- Four new functions as in the design; for `ready_set_read` add who sees only which rights are missing.
- The runner of a set may hand the books a person's one yes for several steps, only while a person who holds each right is pressing.
- The first day of the books may be moved or taken off again while nothing but openings and their exact opposites stands there, each day at 0.00, and never once stock has moved.
- If papers issued before the books are brought in: that they enter the books at what is still open.
- Taking back leaves: entries with their opposites, the empty invoice type, customers and suppliers, confirmed rates, and the stock accounts with everything that has to stay with them.

Not read: BANK-LINES-1's code for cards, AI-JOIN-1, and FIRST-STOCK-1's code again.
