# NEXT-STEP-1: a page says what comes next, and leads on to what a button made

Status: STOPPED, not ready to join
CI tier: pull request
Branch `packet/NEXT-STEP-1` from `packet/BATCH-307` 67912e75b1. No migration, table, login, right, package or new kind of change.

**FOR THE OWNER**
In Customize, "Looks and rules", each page of a record has a form "What comes next". For each stage you choose the button that the page marks as the next step, or that there is none. If the first cannot be pressed (done, hidden, not for this person), your second choice counts.
- **Any button of the record counts:** one that makes another record, one of an engine, and one over the ticked rows of its list. "Pay" on a bill opens the list's own review with this one bill ticked.
- **After a button that makes one record** the page shows the way to it. With "Go to what it made" you stand on it at once. If the press had something to tell you, such as a line it left out, you read that first.
- **Where you say nothing** the page guesses better: never "Close" or "Cancel" while something else can be done.
- **The ready-made trading company** says its own, as the step "What comes next on each page": orders are taken from stock and then billed, a bill offers "Pay", an invoice "Take payment", which drafts the customer's payment of what is open.
- **What opens in the real sign-in** (own commit; decided by the desk): whoever may change how a page is shown can say this too, once the installer named that kind. **The worst it could do:** the page marks an unhelpful button. Nobody gets a right, and every press is read and confirmed as before.
- **Try it:** Customize, Looks and rules, "Sales orders", "What comes next".

**RULE ZERO.** One general choice for every record type with stages; no code names a type, button or trade. Proven on rounds and their papers, types made up in the tests. The starters use the same choice, as data.

## Stopped on 1 January 2027, handed over
- **Done after the read (4c4437b44a), not read yet:** its shoulds; the starter's step finds the button that takes lines from stock by what it does (`starter-parts.ts`); a slip made and set ready in one press counts as made (`insertsWhatItReadsBack`).
- **Cured, 1 January 2027:** "Take payment" on an open invoice ended in "could not be completed safely" on Confirm, in both trades. The button asks for a stage, and the press looked for the stage field among ordinary moves alone; an open item has none, its engine moves it. `sourceStateFieldId` (`docgen-bill.ts`) now reads the engines' own moves too, for every type. It was no error of the database.
- **Tests:** `starter-complete-trading` and `starter-complete-trades` are red at that press (`invoiceAndCollect`); what follows it is not shown. Green: `next-step-clicks` 5, `staff-next-step` 1, the unit files touched, build and both type checks. Run a PostgreSQL file with `--import ./test/helpers/use-books-design.ts`.
- **Not done:** the controls were not run again, the difference is not read, no line on open-next-batch.

## How it works
- Widened, not new: `addPresentationRevision` holds `nextSteps` (stage, up to four buttons, none at all is "nothing comes next") and `goesTo` on a button. Same form, assistant, approver's words, upgrade and taking back. Surface reader 426 (provisional), only where one of the two is said; else the design and release keep their bytes (the shipped release compiles unchanged).
- `pageParts` names the stages, the buttons of its lists and which buttons can make a record; `madeTypeOf` says what a button that makes documents makes.
- What a press made is told by its own answer or its receipt (`made-by-press.ts`), for the person who pressed, and read under their own right before a way is shown. Several made, only changed, or not certain: no way is shown. A record another step reads back counts as made at revision 1, or where the list of what each engine act inserts says so (a slip is made and set ready in one press). An engine that says more than one sentence is stayed for.
- The guess (`likelyNext`): an engine's move out of this stage, then the nearest stage that can be left again. A move that only ends is marked only when it is alone.
- A ready-made step names a button by its label, or the one that takes lines from stock by what it does: its label carries the company's own word for its lines. Before, a company with another word was led past it to "Bill lines".
- In a set a page may say only its next steps, and only without a look of its own (`NextStepMember`).

## Tests
- Read: ACCEPT at 4c4437b44a, no musts. Shoulds 2 to 5 are cured after it, 7 in part (the choice has a control; a person without the right to a list's button has none); 1 and 6 stay.
- Unit: `next-step` 7; the guess in `surface-runtime-contract`; `page-look`, `starter-install`, `starter-complete`, `starter-complete-orders`.
- PostgreSQL, clicked in Chromium: `next-step-clicks` 5 (said, pressed from the list's button, stays, leads on, taken back), `staff-next-step` 1 (the real sign-in).
- Controls: `next-step-ending-marked`, `next-step-none-guessed`, `next-step-older-reader`, `next-step-choice-ignored`; `bs1-lock-page-only` points at its line again.
- NOT run here: the whole suites. Nobody clicked the starter's own "Pay" through to a booked payment; its design is drafted and compiled.

## Limits and decisions
- The starter's step is made of parts, and those are closed in the real sign-in's starter as before: there an owner chooses by hand. Buttons over ticked rows are closed there too.
- A customer's payment has no one-press engine, as a bill has. "Take payment" drafts it; a person issues it and uses it on the invoice. It stays marked while a draft waits, so two presses leave two drafts (should 1 of the read).
- An open purchase order of the starter says that nothing comes next, unless "Make the arrival" is there: no button of it receives goods.
- "Take order lines from stock" stays the next step after all is taken, since the button stays. A rule that greys it out lets the next one count.
- A page without a stepper has no next step. A list of several steps that makes records shows no way to them.
- `staff-review-kinds` has one red of the base: `addRecordType` and the field `one` (on the board).

## Test it yourself
1. Customize, "Looks and rules", choose a record page. 2. Under "What comes next" choose a button for a stage; draft, approve, activate. 3. Open such a record and press it. 4. Tick "Go to what it made" beside a button that makes a record, and press that. 5. Set the stage to "As the page works it out".
