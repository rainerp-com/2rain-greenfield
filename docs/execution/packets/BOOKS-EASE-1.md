# BOOKS-EASE-1: nobody types a code

Status: BUILT
CI tier: pull request
Branch `packet/BOOKS-EASE-1` from BOOKS-PARTS-1 5745cb5c6 (its slices 1 and 3 accepted), with BUTTON-FORMS-1 274ca0cd1a merged in: its form is the one that is widened.

**For the owner's list, new.** Migration `0434_books_ease.sql` (number provisional): three functions that only read, for the login `north_star_runtime`. No table, role, login or right is new; no function of the ledger changes.
- `platform.ledger_account_list`: number, name, kind and in use of the accounts of one company. It asks inside whether the person may read the journals of that company.
- `platform.ledger_intercompany_steps`: the steps between this company and another own one that were not taken back. It asks inside whether the person may post such a step in both companies.
- `platform.ledger_bought_things`: what was bought on an account of things you keep and is not in use yet: day, account, amount, entry; the newest 500, and only as many are looked at as it takes. It asks inside for the right to read the journals and the right to choose such things.
- **Told to more people:** in the forms, and in any report a company makes of it, who may read the journals of a company sees number, name and kind of its accounts. What an account holds only with the right to the statements, as before.

**RULE ZERO, the test.** Blocks: the button block with its one form (`ask-fields.ts`), the source catalogue (`engine-sources.ts`), a record's own form. All widened, none new. A company builds the same: any button of the catalogue, also its own on its own type, asks this way, and it says in Customize that a text is picked from a list, one of an engine or one of its own. No block names an account, a bank or a page. **The page's script does nothing new (ADR-0036).**

## What is built
1. **A question names its list** (`StepAsk.from`): the source by its ID, the column that is the answer, those it is shown by, the money ticked rows add up by, the rows it takes. The button's one way in reads that source for the company of the form through the reader every list uses. An engine's own offer goes first. What is sent is checked by the engine as before: a choice is no proof.
2. **The box.** At most 5 choices: a menu (`MENU_MOST`, one number with a record's form). More: letters of number or name, with the browser's own list under them. The server finds the one that is meant; several come back as a menu; none is said beside the box. Above 500 (`MOST_SENT`) no list is sent along and the server alone looks the letters up.
3. **Ticked rows** are a table with "Add up"; the review says how many and how much, one sum for each currency. The yes is to these rows with these amounts.
4. **Days** by the calendar, a sensible one set; a review writes "Dec 29, 2026". The box follows the language of the browser: no company has a way of its own to write days here.
5. **No question is an empty menu** (`StepAsk.written`, `StepAsking.partly`). Where a list has nothing for this person the answer is typed, and that is said; where an engine says its list is only a part, what is not on it goes on as written and the ledger judges it. A number is then taken only as that number.
6. **The review names what was picked** by the words of the list as it is at that moment, and the yes is to those words: another line under the same number asks for a new look, one that is gone is refused.
7. **Sources "Accounts of the books" and "Currencies of the books"** (`accounts-source.ts`), also for reports: they do not hang on the statements, nor on how much is posted. Too much to add up now: names without amounts, and it is said. "The books have not started" is said apart from "you may not see it".
8. **The books ask only what they do not know** (`books-act-asks.ts`): closed through now, the name an account has now, missing papers by name, the total of a deposit, the version of the starter. Plain words first, the bookkeeping word in brackets.
9. **A field of a record is picked** (`EngineSourceDeclaration.fills`, `field-picks.ts`): the account and the currency of what posts as a journal, the account of the budget; found by what the design declares, never by name, so also on a type a company made. A stored value that is on no list is shown as it is and can be saved again; another one cannot come in its place.
10. **In Customize**, at a text question of a button: "Picked from a list": the list and column that is the answer, and one that stands beside it. By hand, by the assistant's draft (`pick`), taken off by emptying it. **Only what is on that list for this person is taken**, asked again at the yes. Who may not see it gets one same sentence whatever was sent, and the engine gets nothing. A change that takes the list or column away names the button to whoever approves. Reader number 294 (`PICKED_ASK_SURFACE_READER`, provisional). In the real sign-in it stays closed with every button of an engine (`STAFF_PARTS_CLOSED`, `kind=engineAction`).

## The fifteen jobs, clicked in Chromium (`books-ease-jobs`), from the page where each begins
Typed before → now, and of these copied from another screen (codes, numbers, a day written as text, a version) before → now. Before is counted from the questions of the old forms (`books-act-names.json`).
| Job, by which button or form | Clicks | Typed | Copied |
|---|---|---|---|
| Book rent: a journal of two lines | 16 | 6 → 3 | 3 → 0 |
| Pay three bills: tick them, "Pay the ticked bills" | 8 | 0 → 0 | 0 → 0 |
| Take back an entry: the button on the journal | 4 | 0 → 0 | 0 → 0 |
| Close a month | 4 | 2 → 0 | 2 → 0 |
| Open it again: a reason is typed | 4 | 3 → 1 | 2 → 0 |
| A deposit on two invoices: the payment's own page | 21 | 4 → 4 | 0 → 0 |
| Book a bank fee: line and account from lists | 8 | 3 → 0 | 3 → 0 |
| Move money between two accounts, currency from a list | 8 | 1 → 1 | 0 → 0 |
| Bring in a bank file: two balances, the file pasted (counts as done until BANK-LINES-1) | 6 | 7 → 3 | 4 → 0 |
| Finish a reconciliation, match included, by the keys alone | 37 keys | 3 → 0 | 3 → 0 |
| A journal of three lines | 19 | 8 → 4 | 4 → 0 |
| A repeating journal: "Repeat this journal" | 4 | 0 → 0 | 0 → 0 |
| An opening bill, three rows of the old system | 6 | 12 → 12 | 0 → 0 |
| A budget row, by the keys alone | 9 | 3 → 3 | 1 → 0 |
| Set up the accounts: first day, province | 12 | 4 → 0 | 3 → 0 |

## Limits, asked and refused
- A list is read when the form opens, at the review and at the yes; of two people the ledger decides, as before.
- Who may not see a list of ours types, as before, and the form says why. Only a company's own pick has nothing to type in its place: an empty or kept list of theirs is said, and the question stays closed.
- In a document with lines each line still carries the whole menu of accounts (should 4 of the second read, left). The one list of the button’s form sends words, which the server turns into the account; the line editor has no such step, and would need one at each of its ways to save.
- Not all stands on a list: the newest 500 things bought, 5,000 steps between companies, 50 deposits. The rest is written. The assistant's tools are not touched. A bank line names up to five entries of its amount; the others are found or typed. Only one line and one entry that fit each other alone are ticked beforehand. In Customize the answer is a column with a text. A list over 20,000 rows is none to pick from, and it is said.
- "Move money" of a design that exists keeps its text for the currency, with the three currencies under it: another kind of question would put its buttons to rest.

## Found on the way and cured
- One release with the bank alone failed its own check: a question's list now keeps what it rests on, an engine's extra offer does not. Two things bought in one entry read alike: their line stands beside them. One "taken back" was sent with the day the form had filled in, and refused: such a day falls away (`alone`). "Move money" on a company's own page asked which company. The reader of lists did not hand a company's own list its columns (`engine-source-list.ts`).

## The read of slices 1 and 2 (REVISE at 7abb20d37d), cured
- Musts 1 (a to f) and 2: each in `books-ease-written`, with a person who may not see the list and with what stands on none of it. Two have one half only: an older deposit and the things that go. More than 500 rows to tick: `ask-from-list`. Must 3: `supplier-credit` takes the name from the catalogue. All shoulds taken.

## The last round, after the ACCEPT at bba6e9c0d3
- **1 and 5.** An account with open statements in two currencies: the currency stays asked with its answer; until then the lists say “Choose the currency first” and there is no review. Tested with CAD and USD on one account, sending back what the form holds (`sentBy`), for a bank fee and for matching.
- **2.** Only digits are looked up among the numbers alone (`pickedByWords`, `pickedOne`), in every place that looks a pick up: the form of a button, the field of a record, Customize. A number that only begins like the typed one is offered by name, never taken. A list that has no number at all is searched by its words, as before. Tested on the made-up list and on a budget row; control `be-only-a-number`.
- **3.** “12:3” with another line beside it, “12:3:4” and “12:” are refused in words. **6.** The months of wear are marked as a part: an older one is written, such as 2024-03. Tested by taking back a month that is older than the list. **7.** `companyOfForm` answers for the form that is drawn and for the save: the one company of the address. For a record of no company, or an address with two, nothing is offered and the text is typed.
- **8.** Measured with 20,000 bought lines, five times each, the query alone. With 20,000 newer entries of other kinds: 7.6 to 10.2 s before, 0.20 to 0.23 s now. With nothing newer: 0.22 to 0.33 s before, 0.23 to 0.26 s now, the same list both times. On tables PostgreSQL has no statistics of yet both take about 3.7 s.
- Run again after it, all green: both types, lint, format; the four files of our own (Gates); on PostgreSQL and in Chromium the 26 other files whose books, buttons or picks the lines touch, among them `bank-reconciliation` 30, `tasks-books` 22, `fixed-assets-product` 19, `forty-again-month`, `small-cures-clicks` 8, `books-parts*`, `books-gaps-*`, `source-rights-everywhere` 2; 6 unit files of the buttons; the surface and general-blocks tests; `scripts/preflight.mjs`, 18 of 19 as before (the two tests under Gates); the controls `be-only-a-number`, `be-bought-things`, `be-empty-menu`, `be-only-a-part`. A file run by hand is started with `--import ./test/helpers/use-books-design.ts`, as the suite does: without it `forty-again-month` and `small-cures-clicks` find no button.

## For the joiner
- 0408 is taken: after batch 291 this is 0420 or later. Change it in the record, the lists and the controls, and make the snapshot again. Run `lock-rights` and `outside-visitor` once: the visitor's login gets none of the three functions.
- Batch 290 adds "Only the accounts, no stock action yet": "Stock action to enable" of this form has to offer it, and the review has to say what cannot be undone. Give fields of the login's own page (`staff-kind-fields.json`) one more look.
- Make by program: the shipped design, `golden-renders.json`, `company-rule-pins.json`, the lists of suites.

## Gates
Run in the cloud machine (PostgreSQL 16, Node 22.22.2), each file apart; the count is of tests, all green unless said.
- **Types** (both), lint, format: clean. `scripts/preflight.mjs`: 18 of 19 steps; the other is `test-lock-observability`, below.
- **Own:** `ask-from-list` 19, `books-ease-acts` 11, `books-ease-written` 10, `books-ease-jobs` 21 (Chromium).
- **PostgreSQL and Chromium that the lines touch, 58 files with our own:** among them `bank-reconciliation` 30, `tasks-books` 22, `fixed-assets-product` 19, `forty-again-month` and `-ten`, `supplier-credit` 14, `role-shared-parties` 14, `role-shared-month` 11, `button-forms-clicks` 14, `step-buttons-clicks` 8, `source-lists` 12, `source-rights-everywhere` 2 (each right taken away in turn, both new sources in it), `books-parts-*`, `three-in-one-money-in` and `-out`, `owner-clicks-deposit` and `-bank-receipt`.
- **Unit, compiler, integration, assistant, architecture: all 775 files once.** What it found is cured: a list that says why it is empty twice, an entry and its line sent apart, a part's line that went away with its neighbour, five lists of names. The run began before those cures; each file it found was run again after them.
- **Not green here, for this machine alone:** `dependency-boundaries` 17 to 19 and `repository-hygiene` 10 need a real `docker ps`; `test-lock-observability` 8 and 20 need a login that is not root. This packet does not touch what they test.
- **Fourteen controls** (`BOOKS-EASE-1.expected-red.json`), each red for its reason and green again. New: the right in this company and in the other for a step, what was bought, the empty menu, a list that is only a part, the words of what was picked, busy books.
- Not run: anything on GitHub; the other PostgreSQL files, which the joiner's full run has.
