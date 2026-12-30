Verdict: ACCEPT
bba6e9c0d3abf40ef48723145f43fd9fa3707ae2

Read: 7abb20d37d..bba6e9c0d3 with git only. Nothing was run, so every "green" and "red" in the record is the lane's own word. The accepted part of BOOKS-PARTS-1 (15749a4f5b) was left out, except what was changed by hand while merging it: one test file, `books-parts-older.test.ts`, where the version of BOOKS-PARTS-1 was kept whole. That is right.

## Musts

None.

## 1. The three musts of the first read

**Must 1, no question is an empty menu: cured, a to f.** The cure is general (`StepAsk.written`, `StepAsking.partly`, `step-engines.ts` `untold` and `foundByWords`): a question with no offer is typed, and that is said; a list that is only a part lets another answer through, and a number is then taken only as that very number.
- a. Things bought come from a function of their own, newest first, without those in use. Tested with 601 bought lines, and with a person who may not read the journals.
- b. Who may only dispose types the number. Tested.
- c. Finishing a bank month always has a box; "None that has to be named" is gone; later days and other currencies are left out. Tested with a cheque booked late into a finished month.
- d. The months start at the first one that is due. Without the list the month is typed. Tested 30 months back.
- e. The bound is that of every list, and "not found" is no longer "switched off". Tested with 1,050 accounts.
- f. An older deposit and an older step between companies are written. Tested with 60 and with 5,000 newer ones.
- Controls: `be-empty-menu`, `be-only-a-part`, `be-bought-things`. Each breaks what it names.

**Must 2, the review names what was picked: cured.** Every pick out of an engine's offer is named by its words as they are at that moment, and the yes is to those words (`company-act-step.ts`, `agreed.picked`). Tested with two open statements, with another file under the same line number, and with a line that is on neither. Control `be-picked-words`. One way without words is left; it books nothing (should 1).

**Must 3, two old names in tests.** `supplier-credit` is cured. About `role-shared-parties` I was wrong: it stands on the older design, whose button keeps its name.

**Shoulds of the first read: taken**, all of them.

## 2. Slices 3 to 5, and two cases by hand

They do what the record says. Fields of a record are found by what the design declares (the account and currency of what posts as a journal, the account of the budget), never by name; a stored value that is on no list stays as it is.

**Case 1, a bank fee.** Bank A has line 1 of -5.00, the till has line 1 of -7.00. A person picks line 1 of A and changes the account to the till. The review reads the till's own line: "Fee of the till, -7.00 CAD". The yes books 7.00 on Bank fees (debit) and 7.00 on the till (credit), on the day of that line. If the statement is thrown away and another has line 1 of -9.00, the words differ and the yes is refused. No wrong account, side, day or company.

**Case 2, a journal and the balances after it.** Rent 850.00: line 1 "6000 Rent", debit; line 2 "1010 Bank", credit. The pick sends only the number; side and amount stay the person's own. The bank after all the jobs: 5,000.00 - 650.00 - 850.00 - 75.00 - 12.50 = 3,412.50, as the test has it. Undeposited money 350.00, open invoices 650.00 - 350.00 = 300.00, rent 850.00, because the journal of three lines was taken back. The list shows amounts out of the trial balance, one for each currency; when that is too much to read it shows none and says so. It never shows a part of a sum.

**An entry and its line as two answers.** "12:3" is entry 12, line 3. "12" alone is line 1, and the review says "Its line there: 1" with the amount the ledger has for that line. "12:" is refused. So a missing line is never silent. Two things that only a request made by hand can send are in should 3.

**Posting without a yes:** none. Every act still goes through its review, its digest and its own confirmation.

## 3. What a person without the right sees

- Accounts: no list, no number, no name; the box is typed. With the right to the journals alone: no amounts and no currencies, one row for each account.
- A company's own question that is picked from a list: one sentence, the same whatever was sent. An empty list says "nothing on it that you may see", the same words whether it is empty or its rows are hidden. The engine never gets what was sent.
- Things bought and steps between companies: nothing is named; "or you may not see it" stands beside the box for everybody.

## 4. Functions, rights, snapshot

Three functions, as the record says: `ledger_account_list`, `ledger_intercompany_steps`, `ledger_bought_things`. All only read, have a fixed search path, take tenant and environment from the trusted context, ask the right inside, are taken from everybody and given to `north_star_runtime` alone. The schema snapshot has the same text. No new right, login or table.

## 5. The half that two tests do not have

Not important. Who may take back a deposit has the same right that shows the list of deposits, so there is nobody who may do it and may not see the list. The things in use come whole, so there is no longer list than is shown. The general rule under both is tested on the made-up engine.

## 6. RULE ZERO, tests, controls

Holds. The form, the pick, the box of a field and the part in Customize know no account, bank or page. A company gets the same at any text question of its own buttons, by hand or by the assistant's draft, out of an engine's list or its own; this is tested on a made-up type. The thirteen controls were read: each changes the line it names, and the test it names would fail for that reason.

## Shoulds

1. **An account with open statements in two currencies** (`books-act-asks.ts`, `statement()`; the act "Say what each bank line is" and "Book a bank fee or interest"). A person picks the bank account and USD and presses "Show what goes with it". The lines of USD come, the question for the currency is closed ("In USD.") and its answer is no longer in the form. The next press comes without a currency; the ledger answers that it does not know which statement is meant. For a fee the review even stands there first, with a bare line number. Nothing is booked, and "Look again" with the currency chosen once more gets through, but nobody guesses that. Cure: close the question only where the account has one open statement; where the person answered it, leave it open with that answer. Test with a CAD and a USD statement on one account, through the form as the browser sends it. This is the first one to do.
2. **A number typed into a field of a record can find an account by its name** (`field-picks.ts` `pickedValue`; also a list that is whole in a button's form). 1010 is switched off, and there is "6200 Rent of 1010 Main Street". Somebody types 1010, and 6200 is saved. A journal shows it before it posts; a budget row does not. Cure: what is only digits is looked up among the numbers alone.
3. `company-act-step.ts`, `splits`: "12:3" sent with another line number beside it takes the other one, while the words name line 3; "12:3:4" becomes 12:3. Neither can come from the form, and the ledger's own amount stands in the review. Refuse both.
4. In a document with lines, each line carries the whole menu of accounts, up to 500 (`field-picks.ts` `withFieldPicks`). Forty lines and 300 accounts are 12,000 choices on one page. Let the lines share one list, as the button's form does.
5. While no currency is chosen in should 1, the hint "Nothing is listed here for you" is wrong; say "Choose the currency first".
6. `books-act-asks.ts:803-840`, the months of wear: the list starts at the first month that is due among the things still in service, or 23 months back. A thing that was worn out longer ago has its last month on no list, and the list is not marked as a part, so that month cannot be chosen to take it back. Cure: `partly: ['month']`. Nothing wrong is booked.
7. `surface-runtime.ts`: the form of a record is drawn with the selected company or else that of the workspace, and saved with the first company in the address. Let one function answer for both, so that the accounts offered are always those of the company that is saved.
8. `ledger_bought_things` asks for each debit whether its entry still stands, before it sorts and takes the newest 500. With many thousands of bought lines that is slow; take the newest first, then ask.

## For the joiner

- **Batch 290 is on main** (412a72fd20). Main has migrations up to 0415, batch 291 up to 0419: this one is 0416 or 0420, by who lands first. Change it in the record, the lists and the controls, and make the snapshot again.
- **Reader number 294 is taken** on main (`OWN_PAGE_SURFACE_READER`). Main goes to 303, batch 291 to 308. `PICKED_ASK_SURFACE_READER` has to be above all of them, so 309 or later; also in `ask-from-list.test.ts:719` and in the record. If it kept 294, an older program would open a design it does not understand. BOOKS-PARTS-1's 293 (`FULL_PAGE_SURFACE_READER`) needs the same look.
- **"Only the accounts, no stock action yet"** (290) comes into this form by itself, because the form takes its choices and its notice from `stock-setup-review.ts`. Prove it with one test: the choice is in the menu, and the review says what cannot be undone.
- **Old button names in new texts of 290:** `stock-difference.ts:86-110` says "use Put account" four times. Take the name from the catalogue (`buttonNamed`, `whereButton`), as `supplier-credit-words.ts` does here.
- **BOOKS-PARTS-1 at 47254d6ee0** is three commits further than what is merged here and joins without a conflict. It changes the words for a list of outstanding items that changed; run `bank-reconciliation`, `bank-completion-review`, `books-parts-older` and `learn-tour` after it.
- **Conflicts by hand.** With main: `step-engines.ts`, `step-button.ts`, `ai-draft.ts`, `apply/shared.ts`, `change-kinds/index.ts`, `patch.ts`, `targets.ts`, `workspace.ts`, `release-repository.ts`, `request-runtime-view-service.ts`, and tests. With 291 also `surface-runtime.ts` and `engine-source-list.ts`: there keep `declared` and `said`, for without them the columns of a company's own list and the sentence "without amounts" are lost.
- Part 8 of 0409 (locks by login) needs no new line. Run `lock-rights` and `outside-visitor` once.
- Make by program: the shipped design, `golden-renders.json`, `company-rule-pins.json`, `part-pairs.json`, the lists of suites, the count in `expected-red-live-target`.

## For the owner: the three new functions

- `ledger_account_list`: tells a person who may read the journals of a company the number, name and kind of its accounts and whether each is in use. No amounts; it changes nothing.
- `ledger_intercompany_steps`: tells a person who may book between two of your own companies, in both of them, which such amounts were booked and not taken back. It changes nothing.
- `ledger_bought_things`: tells a person who may read the journals and may choose the things a company keeps what was bought and is not in use yet, with day, account and amount. It changes nothing.
