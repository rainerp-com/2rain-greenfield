# BOOKS-EASE-1: nobody types a code

Status: SLICES 1 AND 2 FINAL, 3 AND 4 IN WORK
CI tier: pull request
Branch `packet/BOOKS-EASE-1` from BOOKS-PARTS-1 5745cb5c6 (its slices 1 and 3 accepted), with BUTTON-FORMS-1 274ca0cd1a merged in: its form is the one that is widened.

**For the owner's list, new.** Migration `0408_books_ease.sql` (number provisional): two functions that only read, for the login `north_star_runtime`. No table, role, login or right is new; no function of the ledger changes.
- `platform.ledger_account_list`: number, name, kind and in use of the accounts of one company. It asks inside whether the person may read the journals of that company.
- `platform.ledger_intercompany_steps`: the steps between this company and another own one that were not taken back. It asks inside whether the person may post such a step in both companies.
- **Told to more people:** in the forms, who may read the journals of a company sees number, name and kind of its accounts. What an account holds only with the right to the statements, as before.

**RULE ZERO, the test.** Blocks: the button block with its one form (`ask-fields.ts`), the source catalogue (`engine-sources.ts`), a record's own form. All widened, none new. A company builds the same: any button of the catalogue, also its own on its own type, asks this way. No block names an account, a bank or a page. **The page's script does nothing new (ADR-0036).**

## What is built
1. **A question names its list** (`StepAsk.from`): the source by its ID, the column that is the answer, those it is shown by, the money ticked rows add up by, the rows it takes. The button's one way in reads that source for the company of the form through the reader every list uses. An engine's own offer goes first. What is sent is checked by the engine as before: a choice is no proof.
2. **The box.** At most 5 choices: a menu (`MENU_MOST`, one number with a record's form). More: letters of number or name, with the browser's own list under them. The server finds the one that is meant; several come back as a menu; none is said beside the box. Above 500 (`MOST_SENT`) no list is sent along and the server alone looks the letters up.
3. **Ticked rows** are a table with "Add up"; the review says how many and how much, one sum for each currency. The yes is to these rows with these amounts.
4. **Days** by the calendar, a sensible one set; a review writes "Dec 29, 2026". The box follows the language of the browser: no company has a way of its own to write days here.
5. **Source "Accounts of the books"** (`accounts-source.ts`), also for lists and reports: it does not hang on the statements, nor on how much is posted. Too much to add up now: names without amounts, and it is said. "The books have not started" is said apart from "you may not see it".
6. **The books ask only what they do not know** (`books-act-asks.ts`): closed through now, the name an account has now, missing papers by name, the total of a deposit, the version of the starter. Plain words first, the bookkeeping word in brackets. `books-acts.ts` is one table.

## Limits, asked and refused
- A list is read when the form opens, at the review and at the yes; of two people the ledger decides, as before.
- Who may not see a list types, as before, and the form says why. The assistant's tools are not touched.
- A bank line names up to five entries of its amount; the others are found or typed ("An entry that is not listed"). Only one line and one entry that fit each other alone are ticked beforehand.
- A pasted bank file stays text until BANK-LINES-1 brings files.

## Found on the way and cured
- One release with the bank alone failed its own check: a question's list now keeps what it rests on, an engine's extra offer does not.
- Two things bought in one entry read alike: their line stands beside them. One "taken back" was sent with the day the form had filled in, and refused: such a day falls away (`alone`).

## Gates of slices 1 and 2
After a later small change only what it touches ran again.
- **PostgreSQL, all green, run by hand as the suite starts them:** books-ease-acts 10, books-parts, -wall, -beside, -three, -older, bank-reconciliation 30, money-to-bank, fixed-assets-product 19, asset-void-guard, ledger-intercompany-gateway, prepaid-costs 16, role-shared-month 11, closed-words, staff-books-start, staff-housekeeping, starter-install, tasks-books 22, tasks-books-people.
- **Clicked in Chromium, all green:** step-buttons-, button-forms-, sales-tax-, small-cures-, move-in-, supplier-credit-design-, supplier-credit-note-clicks; owner-clicks-bank-receipt, -count-books, -prepaid-costs, -deposit, -distribution; three-in-one-money-in, -out; forty-again-month, -ten.
- **Not run:** about 30 more journeys that press only the same first acts of the books (first day, starter, account, stock accounts) through the same helper.
- **Controls:** 5 in `test/evidence/BOOKS-EASE-1.expected-red.json`, all red and restored: kept amounts, the list of accounts, steps of another company, the company of the form, the amounts of ticked rows. REPEAT-BILL-1's control follows a sum that moved to `amount-totals.ts`: red and restored.
- **Types, lint, regen-shared:** clean. **Architecture:** green but two tests that call the real `docker ps` (repository-hygiene 10, dependency-boundaries 17), which this machine does not have.
- `golden-renders.json` again: only the name of the style sheet differs.

## Next
1. Slice 3: a field of a record is picked (`EngineSourceDeclaration.fills`, `field-picks.ts`), also the currency of a journal; the fifteen jobs by clicking.
2. Slice 4: "picked from a list" for a text question of a company's own button, by hand and by the assistant's draft.
