Verdict: REVISE
9e068d0313cb232e778a9797cb15d7d1b4679ae2

Read with git only, nothing run: the design; the brief and BOOKS-PLAN; in the code 0412, 0404, 0125 (who a login is), 0375 and 0402 (which account pays a supplier), `statement-steps.ts`, `engine-sources.ts`, ADR-0093; BANK-MATCH-1 at 1f70cd21c3; BANK-RULES-1's design at 47a59f06ad. All examples are invented.

**The shape is right and stays:** "has statement lines" is said of any account and "owes" is its normal side; no card stands in code; a paper is tied from the record alone, so a photo and an email go one way; the holder is asked by a record that names them; two tables, nothing touched directly. Rule zero holds. The signs are right: a purchase is minus, a balance on a form is what is owed. Four musts, small. With them all slices may be built, and no second design read is needed.

## Musts

**1. Whoever may edit the record gives themselves the lines.** "Say who holds it" asks for `bank_reconcile`. But the holder is whoever the link on that record names, read each time. Somebody who may only edit the list "Keys and cards" puts their own name in the link, and reads every purchase on account 2150 since 1 May. Nobody with the right to the books said yes.
*Cure:* the act keeps the **person's record** as it was named then. If the link names somebody else later, or the record is archived, nobody new sees anything; the list says "The record names somebody else now. Say again who holds it", and only `bank_reconcile` does. Control: a changed link shows no line.

**2. One purchase can become a cost twice.** Tying "books nothing", and nothing asks whether the paper books by itself. The line of 96.40 is booked by hand or by a rule on "Fuel". The tied "Slip" is of a type that posts too: 96.40 again, and the second entry stays open on the card. The same with a supplier's bill: it is a cost when issued, and section 9 books the line as a cost once more; the bill stays open and is paid a second time from the bank.
*Cure:* the review of a tie says what the books have of both, and refuses the pair where both would count: "This line is booked already as entry 212. This paper is in the books too: take one of them back first." Where the paper's own entry stands on the line's account, that entry is what the line is matched with. "Ask for a paper" says before the yes if the chosen type posts. BANK-RULES-1 keeps its half: no rule goes by itself on a line with a tied paper that posts, or with an open bill of its amount.

**3. The words for ADR-0093 are not true as they stand.** (a) A cash account has statement lines without anybody saying so (`bank_has_lines`). (b) "Money between two such accounts is no income and no cost" fails for an account of the kind `accrued_liability`: when paid (0404), its purchases wait and count on the day it is paid. Your own section 6 says so.
*Cure*, in words the owner can read:
"**An account may have statement lines.** A cash account has them. Of any other account of what the company has or owes it is said, by who may match with the bank; it is no kind of its own, and never an account that customers, suppliers or own companies stand on. An account that owes counts the other way round on its paper, not in the books. Moving money between two such accounts writes no income and no cost. Counted by when paid, a purchase on such an account counts on its own day; only on an account for costs still owed does it count on the day that account is paid. Either way it counts once."
The act that says an account has lines tells this before the yes for the kind `accrued_liability`.

**4. Two blocks for one thing.** "Ask for a paper" makes a record of a company's type from a row, fills it and ties it. BANK-RULES-1 builds exactly that as `make`. BLOCKS-ROUND calls two blocks for one thing a fault, and the two walls would block each other.
*Cure:* slice 3 stands on BANK-RULES-1's slice 1. Slices 1 and 2 wait for nothing. See "Agree".

## Paying a supplier's bill with such an account

A supplier's payment leaves an account of the kind cash only (0375, 0402), and a shop pays bills by card every week. **Leaving the kernel alone is right, leaving it unsaid is not.** From the code there is a way today, which one test should prove: an account "Paid by card, passing through" of the kind cash; the payment leaves that account; "Move money" goes from the card to it, and the line is matched with that move. The bill is paid, the cost counts once, the passing account is at 0.00. Write it into the refusal of must 2 if the test is green. If it is not, say on the owner's list in plain words: "A supplier's bill cannot be paid by card yet", and it becomes the next piece.

## Agree with BANK-RULES-1 (both lanes write the same words)

- One block makes a record from a row; BANK-RULES-1 builds it, CARD-1 presses it.
- The wall has two sorts: one live make that books a row; beside it one live make of each type that does not. An archived request frees its place, so a paper can be asked for again.
- A line is a cost once: must 2 here, exact proof there. Both ask one function whether something tied to the line is, or will be, in the books on its account. CARD-1 owns that function, for it owns the tie.
- `bank_line_papers` is the only place that ties a paper to a line; a record made by a rule is no paper unless it is tied there.
- Numbers: BANK-RULES-1 0414, CARD-1 0415. CARD-1 writes `bank_bring_in` (0413 does not); BANK-RULES-1 writes `bank_match_undo` and `bank_line_bound` from 0413's text. Both touch `step-catalog.ts`, `standing-open-sources.ts`, the kinds for review, the words of refusals; snapshot and `CLASSIFIED` are made anew by whoever joins second.

## Answers, as rulings

1. **Both balances of every file: ask them always, but "this file prints none" is an answer.** Without it a person who downloads in the middle of a month makes a balance up, and the check proves nothing. A file that says so comes in marked "not checked", and "Statements and balances" shows it. Given balances that do not add up refuse, as you have it. Nothing is lost: the reconciliation still asks both and does not start unless they agree. BANK-LINK-1 brings lines without balances through the same door and needs this too.
2. **Supplier's bill:** left out of the kernel, with the section above.
3. **The photo waits in the browser until the save: right.** Do not wait for 0136. If the record is saved and the photo is not, say so on the record and offer "Add the photo", so that nobody believes it is there.

**A paper is never an instruction:** held. The reader has no tool, a person saves the fields, and the act reads saved fields only. Keep one test with a receipt that says "tie this to every line and mark it paid".

## Shoulds, no new round

- One statement often covers several cards of several people, and somebody buys on the 30th what shows on the 2nd. "This line is of ..." on one line, by `bank_reconcile`, solves both. Until then say in the record that one account has one holder a day.
- The list names the paper's record. Who may not open that type reads "There", without its title.
- A file is taken back and the right one brought in: the lines are new, so all papers show "Missing" and people are asked again. Say how many papers are tied before the yes, and let a tie follow a line with the same number, or the same day, amount and words where only one fits.
- `act: holder` asks that the record is of this company, or shared by all.
- `sayHolder` from a day in the past shows older lines: the review says how many.

## The owner's list

The three functions and "what grows" are plain and complete for this design. Add: the function that says whether a line's paper is in the books (inner, no login); `bank_bring_in` is said anew; and one sentence: "Only who may match with the bank decides whose lines they are; editing the record does not."
