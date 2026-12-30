# BOOKS-EASE-1: nobody types a code

Status: DESIGN
CI tier: pull request
Branch `packet/BOOKS-EASE-1` from BOOKS-PARTS-1 ab3b3c09ef, with BUTTON-FORMS-1 274ca0cd1a merged in (its form is the one that is widened).

**RULE ZERO, the test.** Blocks: the button block with its one form (`ask-fields.ts`), the source catalogue (`engine-sources.ts`), a record's own form. All widened, none new. A company builds the same: any button of the catalogue, also its own on its own type, asks this way, and it says in Customize that a question is picked from a list. No block names an account, a bank or a page.
**New rights, logins, SQL functions, migrations: none. No function of the ledger changes, no new behaviour of the page's script (ADR-0036).**
**One thing is told to more people:** number, name and kind of the accounts, in the form, to whoever the ledger itself lets read its journals (closing a month and reading the statements bring that). A balance only with the right to the statements, as today. Who has neither types, as today, and the form says why there is no list.

## What is there
| | There | Missing |
|---|---|---|
| Choice | `choice`, `record` with its search, `company`; engine offers them | an engine's LIST as the choices; typing letters; amounts beside a name |
| Day | the browser's own calendar | the books ask some days as text; a review writes 2026-12-29 |
| Ticked rows | `several` (BOOKS-PARTS-1), one box under the other | columns, count and sum |
| Record form | links, choices, days | a text that is really a number out of an engine's list (account code) |

## What is built
1. **A question names its list.** `StepAsk.from = { source, answer, says, amount?, only? }`: the source by its ID, the column that is the answer, the columns it is shown by, the column that is added up, and the rows it takes (kinds of account). The button's one way in (`step-engines.ts`) reads that source for the company of the form through the reader every list uses: same rights, same snapshot, kept columns left out. Not the engine, not the page. An engine's own offer still goes first.
2. **The box.** At most 12 choices: a menu. More: a box one types in, a few letters of number or name, with the browser's own list under it (as long choices of a record form have today: no script, works by mouse, keys and screen reader). What was typed is read by the server: the whole words or the only one that has the letters is taken; several: they come back as a menu of those; none: said beside the box. What is sent is checked by the engine as today: a choice is no proof.
3. **Ticked rows** are a table with a box in each row, "Add up" (the server answers), and the review always says how many and how much, one sum for each currency, never one over two.
4. **Days.** Every day is asked by the calendar and starts with a day that makes sense. The review writes days as every page does ("Dec 29, 2026"). *No company has a way of its own to write days in this program; the box follows the language of the browser.*
5. **New source "Accounts of the books"**: number, name, kind, group, currency, balance today; also the accounts that hold nothing. Lists and reports have it at once. It reads `ledger_report_page` and `ledger_account_kinds`, which ask the right themselves. More than 500 accounts: no list, and it is said.
6. **A field of a record is filled out of a source.** An engine says in the source which fields hold its answer (`fills`), found by what the design declares (the account of what posts as a journal, the account of the budget), never by name. The record's form then draws the same box and reads it the same way. So journals, repeating journals and budget rows have it, and a type a company made to post does too.
7. **In Customize**: at "Its own words" of a button, a text question may be "picked from a list": any source or list of the company, and the column. Only what is on it is then taken, asked again at the yes. By hand and in the assistant's draft of a button; taken off the same way.

## The books
What the server can know is not asked any more; the review shows it and the yes holds to it: books closed through now, the name an account has now, the digest of missing papers (asked as "Go on without these 3 papers?", with the papers named), the total of a deposit, the version of the starter. `books-acts.ts` stays one table.
| Act | Asks now |
|---|---|
| Closing, year, reopen | a day; the end of the last month, or of the year, stands there |
| Account | new or one of the list, kind from a list in words, name, in use |
| Accounts to start with (chart) | country or province from a list |
| Money to the bank (deposit) | day, account, ticked payments |
| Statement | account, currency from a list, days, balances, the file as text |
| Match | each line of the statement with its entries as a menu; what is sure stands there |
| Fee or interest | the line and the account from lists |
| Finish, open again, throw away | the account from those with a statement; older items ticked |
| Assets, months, own companies | assets, bought lines, accounts, months, partners and steps from lists |
Labels: plain words first, the bookkeeping word after it in brackets.

## Limits, asked and refused
- A list is read when the form opens and again at the review and the yes; two people: the ledger decides, as today. Taken off, a source is gone and the question is typed again.
- The assistant's tools are not touched: it names an account as today.
- A pasted file stays text until BANK-LINES-1 brings files. No file box here.
- `fills` never makes a wrong value right: a stored number that is on no list is shown as it is.

## Tests
- Made-up type, made-up act, made-up source: choice, day, ticks, letters, a second company, a person without the right, in Customize and by a draft (`ask-from-list`, PostgreSQL and unit).
- **Done when:** the fifteen jobs by clicking in Chromium (`books-ease-jobs`), clicks and typed values counted before and after, table in this record. By keys alone for one of each kind of box.
- Controls (rights): a kept balance, another company's account, a pick that is not on the list.

## Slices
1. The general half (1 to 5) with its made-up proof. 2. The acts of the books. 3. Fields of records (6). 4. Customize (7) and the fifteen jobs.

## PAUSED on 30 December 2026, on the owner's order: for whoever takes over
- **Differs from the design above:** two new read-only SQL functions with EXECUTE to `north_star_runtime`, `ledger_account_list` and `ledger_intercompany_steps` (`0408_books_ease.sql`, number provisional). Owner's list. Longest menu is 5 (`MENU_MOST`), choices sent at most 500 (`MOST_SENT`). The accounts source is `accounts-source.ts`.
- **Built, slices 1 and 2:** green when last run: books-ease-acts 7, money-to-bank, fixed-assets-product, ledger-intercompany-gateway, closed-words, prepaid-costs, staff-housekeeping, staff-books-start, books-parts, books-parts-beside, bank-reconciliation 30, role-shared-month, step-buttons-clicks, button-forms-clicks, sales-tax-clicks 14. All of these ran before the last merge.
- **Merged since:** BOOKS-PARTS-1 5745cb5c6 (slices 1 and 3 accepted). Both type projects ran on the merge: `postgres` clean, `rest` had one error, in that lane's `placed-things.test.ts`; cured with `String(domainTag)`, `rest` not run again. Five unit files passed (125 tests); no PostgreSQL test finished on the merge.
- **Written, not tested, slice 3:** `apps/web/src/field-picks.ts`, used by the record form (`surface-runtime.ts`, `component-registry.ts`) and the form with lines (`document-editor.ts`). Only the journal's account menu was seen working. No test of its own; the currency of a journal is still typed.
- **Red, not run again:** books-parts-wall and books-ease-acts (a release with the bank alone failed its check; cured in `placed-things.ts`: only `from` sources are kept, `offersFrom` not). owner-clicks-count-books and owner-clicks-bank-receipt (the helper compared 2000-01-01 with "Jan 1, 2000"; `owner-clicks-journey.ts` is changed, the second was red again on "Books start" in its last run, on a tree that was being edited). starter-install (the tree changed under it).
- **Next, 1:** run those five and books-parts-three, books-parts-older; write `golden-renders.json` again (`SECTION_BLOCKS_GOLDEN_WRITE=1`, it is the BOOKS-PARTS-1 copy); then the tests that use `owner-clicks-journey.ts` or `books-act-press.ts`.
- **Next, 2, tests the review asks for:** the bank alone on a made-up type with its account box; a company past the ledger's bound gets its list without amounts; an account switched off is not offered for something new; books not started is said apart from no right. Then `CODE FINAL BOOKS-EASE-1 SLICE 1`.
- **Next, 3:** one line here for each of the fifteen jobs; `books-ease-jobs.test.ts` with clicks and typed values before and after, and one box of each kind by keys; money between two accounts with its currency chosen; a pasted bank file counts as done until BANK-LINES-1.
- **Next, 4, slice 4, not begun:** "picked from a list" for a company's own button in Customize, by hand and by draft, with its reader number, named when taken off; a presser who may not read the list is refused in words that do not tell whether the value exists.
- **Next, 5:** `BOOKS-EASE-1.expected-red.json` (a kept balance, another company's account, a pick that is not on the list), regen-shared and expected-red checks, eslint, this record as final.
- **Found:** a list over the bank source with Bank alone probably fails the release check in BOOKS-PARTS-1 (it rests on the journals' list); not tried.
