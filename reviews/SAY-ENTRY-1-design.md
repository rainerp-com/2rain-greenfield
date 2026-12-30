Verdict: REVISE
75b8865df3c86334616a269b3c56498331fe5011

Design read with git only: the design, its brief, BOOKS-PLAN, and the code it leans on (0154, 0294, 0310, 0402, `journal-turn-back.ts`, `repeating-journals.ts`, `step-engines.ts`, `spread.ts`, `session.ts`). The way is right: no second way to book, no new function or right, the engines stay. Six points are silent or wrong. Each is cured by the sentence given here; **a note to the lane is enough, no second design read**. The code read looks for each.

## Musts

**M1. An act of the catalogue does not say what the company's limits are told of it.** Section 1 says "same checks, limits"; section 2 says nothing. It is the hole of BOOKS-HANDS-1 again: an owner forbids the Post of journals, and the assistant turns one back, which is a Post. A yes on the card does not help where the limit says "never".
*Cure:* each act tells, from its catalogue entry, every type it writes and every operation it runs. Turning back: the journal and its lines, the journal's own Post as the step, "money, stock and postings", and the amount of the entry. Repeating: the journal and its lines, their two creates, "adding and changing". Asked at the plan and again right before it is done; the settings of an AI employee go by the same. *Tests:* "never" and "asks first" for each act, on the type and on the named step, in a kept chat and in one without. A control that leaves the type out.

**M2. The history would say that a person pressed.** `turnBackEngine` invokes as `UI`. Every other act of the assistant goes as `AGENT`, and the history of a record tells the two apart by that.
*Cure:* who acts is handed to the engine by whoever runs it; from the assistant it is `AGENT`. Same for what a repeat writes, as far as it goes through an operation; `ledger_repeat_put` keeps the person alone, so the chat's own record has to name the set-up. *Test:* the history of the journal turned back says the assistant did it for this person.

**M3. Two on one day: the words can pick the wrong one, or never be enough.** Any word of a memo tells them apart. "Take back the one from Tuesday" fits a memo "Transfer from savings" by "from", and that one stands on the card alone. And after the question, "the second one" fits neither, so it asks for ever.
*Cure:* without a question only the entry number, the amount, or the whole memo tells them apart. Else it asks, with number, day, words and amount of each. Once these were put to the person in this chat and they have written since, the assistant's reading of the answer is taken. The card then names the other one too: "Also on that day: journal entry 15, 'Rent office', 340.00. It stays." Another journal counts as "of that day" when it is dated that day or was posted that day. All of it is read only after the engine's `may`, so nobody learns of a journal they may not read.

**M4. Fixed code does not have to compute.** `divide` is offered, not required: the assistant can still split 850.00 itself into two ordinary steps, wrong but balanced, and nothing shows it. The brief says "fixed code computes".
*Cure,* the same as your ruling on accounts: on a journal every amount comes from the person's words, from a record of this plan, or from `divide`. One that comes from none is marked on the card by its line, "worked out by the assistant, not by the program"; an account that nobody named and no record gave is marked the same way. It is never booked without that card. *Test:* a split of 500.00 and 350.00 made by hand is marked, the one of `divide` is not.

**M5. "Spread 18,000 over 12 months" has two ways, and both together count the cost twice.** A bill whose line says "Cost from" and "Number of months" books its months by itself. The group over months writes twelve journals. The design does not say which sentence goes where.
*Cure:* one rule in the contract. There is a bill, or one is being made: only its two fields, never journals. The bill is issued already without months: the assistant says so and names what is left (one journal for each month, against the account the bill was booked on, after a yes that names both). No bill: the journals, and the account the 18,000.00 stands on now is part of the one question. A group over months that rests on a bill which has months of its own is refused. *Test:* both ways to the cent, and the refusal.

**M6. Not said whether it opens behind the real sign-in.** The turn-back button is there in a signed-in store, and so is the old assistant. With `act` it would get something new there, before the owner saw the list.
*Cure:* `act` and `each` are closed there until the owner's yes, held by a test and named in "For the owner".

## Rulings on what the design chooses
1. **Day of a turn-back without a day: the day of the journal.** Yes. A mistake leaves no trace in the month. The card says the day; the button keeps today as its start.
2. **A closed month: offer the first open day, book nothing until the person says it.** Yes, and the same sentence on the button. If that day is still to come (closed through today), the engine refuses it, so the sentence is then "It can be turned back from 1 December 2026 on".
3. **Turning back also where the company placed no button.** Yes: whoever may post a journal needs a way back, and the design has the act as soon as it has a journal that posts. **Repeating only where the company added it.** Yes.
4. **A closed list, `byAssistant` on two acts.** Yes. The walk of BOOKS-HANDS-1 has to say it: `turnBack` moves to "does", `repeat` is new there. The three numbers change to 14 / 15 / 47 of 76.
5. **A journal by hand always waits for a yes, also in a chat that goes on alone and for an AI employee.** Yes. It is the owner's second decision in BOOKS-PLAN and goes before "does at once what it is asked" for journals alone. Say so in "For the owner": it is stricter than today.
6. **The last month of a repeat is the one question.** Yes. "Until I stop it" is no answer the engine takes; the assistant says so and proposes twelve months.
7. **"Prepared by itself": no, unless said.** Yes.
8. **A second repeat of the same journal: the refusal stays.** Yes, with the way to its page.
9. **The cents: floor of the running total.** Yes, for shares too, in the order the person said them. 850.00 gives 510.00 and 340.00; 1,000.00 over three ends on 333.34. As 0294 books, so both ways agree. An amount below nothing is refused.
10. **All that is missing in one refusal.** Yes.
11. **An account that does not exist: the nearest are named.** Yes, never taken. Shown only to who may read the books.
12. **No new database read, no migration.** Yes.
13. **Journals dated ahead.** Allowed, as for a person: the ledger takes a later day. The twelve are made as drafts at once; the card of a Post lists each with its day and says which are still to come.

## Shoulds
1. **The Post of a journal stands in a plan of its own,** after the draft is there. Then the card is read from the draft a person can open, not from the steps. BOOKS-HANDS-1 does it so.
2. **The card binds the accounts by their ID** where it names them newly (a design without marks). A code that was given to another account between the card and the yes is refused.
3. **The weekday beside the day on the card** ("Tuesday, 24 November 2026"), so a wrong count is seen.
4. **Once, for a repeat:** there is no receipt of an operation behind it. The number of the set-up is made at the plan and kept; the engine answers the same number with the same version. Say that in place of "the receipt under the plan's key".
5. **A stop in the middle of a group:** what was made stays, as drafts, and the answer says which months are there and which are not. One sentence and one test.

## Your questions
- **A second way to book?** No. A group becomes ordinary steps on the same draft. Turning back is the exact opposite through the journal's own Post, once. A repeat makes drafts only.
- **Fixed code computes every amount?** Where `divide` is used, to the cent and by construction. It is not forced: M4.
- **The two musts of BOOKS-HANDS-1:** the account, yes in effect, as every journal is a card that names accounts; M4 marks the one the assistant picked. The limits, not for the acts: M1.
- **The right entry:** once by the ledger's own guard, another company's is not found, what a paper booked is refused with the way there. Two on a day: M3. Closed month: right, with ruling 2.
- **RULE ZERO:** holds. The two new parts go by any decimal field and any entry of the catalogue; the engines find the journal by its posting binding. `repeat` as an entry gives the button to people as well. No page is made.

## For the owner
Nothing in the database is new. New for people: a sentence is enough to divide, turn back or repeat; a journal by hand always asks, also from an AI that otherwise acts alone; both are closed behind the real sign-in until your yes.

## Not read
How 0363 prepares a repeat by itself, line by line; the page of the repeats beyond its set-up; whether each design without marks can show account names to every role. Nothing was run.
