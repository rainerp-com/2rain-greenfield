Verdict: REVISE
b23eeb485fc0e0ac7021d3796ab2aaaa810a36ff

Design read, from git only. Nothing was run. The plan is right and general; two things under it do not hold. Both are in how the list of accounts is read. Mend the text and go on; no second design read is needed, the code read checks it.

## The points you asked

- **One general form? Yes.** A question names its list in the catalogue (`StepAsk.from`), the button's one way in reads it, and BUTTON-FORMS-1's `ask-fields.ts` draws it. No block names an account, a bank or a page. The proof is on a made-up type, act and source.
- **A second form beside BUTTON-FORMS-1? No.** That one is widened. The record's own form gets the same box, not a copy.
- **RULE ZERO: holds.**
- **Only what the person may read, and asked again? Yes as written:** the reader every list uses, for the company of the form, and again at the review and the yes; the engine then checks the value as today. Must 1 is where that reader says no to somebody who may.
- **The fifteen jobs without a code or number? Not shown yet.** The table covers the acts of the books, and `fills` covers the journal, the repeating journal and the budget row. See should 1.
- **Does it rest on the open CSS must? Yes.** `ledger-styles.ts` line 481 is still broken here: `form[data-step-ask]` stands inside the selector list of `.form-fields input, .form-fields select, ...`, so those boxes get the layout of a form and lose their own. Every box of this design stands in `.form-fields`. Take the cure from BOOKS-PARTS-1 before the first picture or click test of slice 1.

## Musts

**1. A company that placed only the bank gets no list of accounts.**
Every source of the books rests on the income statement (`booksSources`: `statementOf`, then `wholeLists([statement])`). A company that placed the Bank part and not the Books has no such statement in its release (BOOKS-PARTS-1 retires it), so the reader refuses everybody, the owner too. `unplacedThings` keeps what a source rests on only where a page or report of the DESIGN names that source; a question's `from` stands in the catalogue, so nothing keeps it.
Cure:
- The source "Accounts of the books" does not hang on the statement. Its rows rest on the ledger's own right to read journals (a source can already be `judged` by its engine). Only the balance column asks the right to the statements.
- That right is asked in a way that still works when the statement is not placed. If you choose not to, the form says there are no balances here.
- What the questions of a placed button read counts as needed by what is placed, and is kept.
- Test: the bank alone on a company's own type (the world of `books-parts-wall`). The account box shows the list, a person without the right gets the sentence, and the pages of the books are still answered as not there.

**2. The list of accounts disappears as a company's books grow, and "in use" can be read nowhere.**
`ledger_report_page` answers "narrow", with no rows, when its work passes 10,000, not only above 500 accounts. It counts one row per account and month since the start, plus the lines and entries of the running month. So 150 accounts used every month for six years, or one month with some thousands of lines, is enough. Then every form of the books goes back to typed codes, in a busy company in the middle of a month. The design names only the 500.
It also reads one currency at a time, and it does not say whether an account is in use. "Put account" has to send that (`expectedActive`), and the design no longer asks it. I found no function that tells the program all accounts with number, name, kind and in use.
Cure:
- Read the names apart from the balances. A small read-only function gives every account of one company: id, number, name, kind, in use; same gate as `ledger_account_kinds` (`ledger_report_access`). It has no bound that depends on the entries.
- "No functions, no migrations" in the design becomes "one", with its line on the owner's list.
- When the balances are too much to read, the list stands without amounts and says so.
- An account that is switched off is not offered for something new, and is offered in "Account" to switch it on again.
- "The books have not started" is said apart from "you may not read the accounts".
- Test: a company past the bound still gets its list.

## Rulings on what the design leaves open

1. **Number, name and kind of accounts told to who may read journals: yes.** The ledger already lets that person read them. Balances only with the right to the statements. It goes on the owner's list as one sentence.
2. **Days: yes as written.** No company has a way of its own to write days in this program, so the box follows the browser and the review writes "Dec 29, 2026". Do not build a setting for it here.
3. **A pasted bank file: yes, until BANK-LINES-1.** It is the content of the file, not a number from another screen. The job counts as done by pasting; write that beside it.
4. **More than 500 accounts, no list: no, once the names are read apart.** Above what a page can carry, the box stays and the server looks up the letters (should 3).
5. **At most 12 as a menu: yes.** The record form changes over at 5. Use one number for both, whichever you keep.
6. **The browser's own list, no script: yes** (ADR-0036; the record form does it already).
7. **The assistant's tools untouched: yes,** as the brief says.
8. **Order of the slices: yes.** Must 1, must 2 and the CSS belong in slice 1.

## Shoulds

1. **One line for each of the fifteen jobs before slice 2:** which button or form, what is typed today, what is asked after. Not named today: pay three bills, take back an entry, a deposit on two invoices, move money (its currency is still a text), an opening bill. Better found now than by the click test in slice 4.
2. **Reversing a step between own companies asks for the step's ID, and I found no function that lists those steps** (`ledger_intercompany_transactions`). "Steps from lists" needs one more small read function, on the owner's list, or this act keeps its typed ID and the record says so. It is not one of the fifteen jobs.
3. **Say how many choices are sent for ANY list.** A company's own list can have thousands of rows. Name one number; above it nothing is sent along and the server looks up the letters.
4. **Matching bank lines:** `bank_match_review` gives at most five entries for a line, and the count. Eight tenants who each pay 1,200.00 give eight, so the right one may not be in the menu. Say there are more, and keep the typed way or a next five. Set an entry beforehand only where one line and one entry fit each other alone, never one entry on two lines.
5. **A question picked from a list the presser may not read:** for a company's own button, refuse in words and take nothing typed. The sentence is the same whether the value exists or not. For our own acts it stays typed, as the design says.
6. **Taking "the only one that has the letters":** an exact number goes first ("100" is account 100, also when 1000 exists), and the review always writes the full number and name of what was taken.
7. **In a step between two companies** the partner's accounts are read for the partner company, with the person's rights there.
8. **What is stored in Customize (7)** needs its reader number, and the list and column it names count as used, so taking them off is told by name.

## For the owner's list

- New read-only function: the accounts of one company (number, name, kind, in use), only for who may read its journals. It changes nothing.
- If should 2 is built: a second one, the steps between own companies, for who may post them.
- Told to more people: in the forms, who may read the journals sees number, name and kind of the accounts. Balances stay with who may read the statements.
- No new right, login or table.
