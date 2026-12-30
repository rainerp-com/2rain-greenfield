# BOOKS-EASE-1: nobody types a code

Status: BUILT
CI tier: pull request
Branch `packet/BOOKS-EASE-1` from BOOKS-PARTS-1 5745cb5c6 (its slices 1 and 3 accepted), with BUTTON-FORMS-1 274ca0cd1a merged in: its form is the one that is widened.

**For the owner's list, new.** Migration `0408_books_ease.sql` (number provisional): two functions that only read, for the login `north_star_runtime`. No table, role, login or right is new; no function of the ledger changes.
- `platform.ledger_account_list`: number, name, kind and in use of the accounts of one company. It asks inside whether the person may read the journals of that company.
- `platform.ledger_intercompany_steps`: the steps between this company and another own one that were not taken back. It asks inside whether the person may post such a step in both companies.
- **Told to more people:** in the forms, who may read the journals of a company sees number, name and kind of its accounts. What an account holds only with the right to the statements, as before.

**RULE ZERO, the test.** Blocks: the button block with its one form (`ask-fields.ts`), the source catalogue (`engine-sources.ts`), a record's own form. All widened, none new. A company builds the same: any button of the catalogue, also its own on its own type, asks this way, and it says in Customize that a text is picked from a list, one of an engine or one of its own. No block names an account, a bank or a page. **The page's script does nothing new (ADR-0036).**

## What is built
1. **A question names its list** (`StepAsk.from`): the source by its ID, the column that is the answer, those it is shown by, the money ticked rows add up by, the rows it takes. The button's one way in reads that source for the company of the form through the reader every list uses. An engine's own offer goes first. What is sent is checked by the engine as before: a choice is no proof.
2. **The box.** At most 5 choices: a menu (`MENU_MOST`, one number with a record's form). More: letters of number or name, with the browser's own list under them. The server finds the one that is meant; several come back as a menu; none is said beside the box. Above 500 (`MOST_SENT`) no list is sent along and the server alone looks the letters up.
3. **Ticked rows** are a table with "Add up"; the review says how many and how much, one sum for each currency. The yes is to these rows with these amounts.
4. **Days** by the calendar, a sensible one set; a review writes "Dec 29, 2026". The box follows the language of the browser: no company has a way of its own to write days here.
5. **Sources "Accounts of the books" and "Currencies of the books"** (`accounts-source.ts`), also for lists and reports: they do not hang on the statements, nor on how much is posted. Too much to add up now: names without amounts, and it is said. "The books have not started" is said apart from "you may not see it".
6. **The books ask only what they do not know** (`books-act-asks.ts`): closed through now, the name an account has now, missing papers by name, the total of a deposit, the version of the starter. Plain words first, the bookkeeping word in brackets.
7. **A field of a record is picked** (`EngineSourceDeclaration.fills`, `field-picks.ts`): the account and the currency of what posts as a journal, the account of the budget; found by what the design declares, never by name, so also on a type a company made. A stored value that is on no list is shown as it is.
8. **In Customize**, at a text question of a button: "Picked from a list": the list and column that is the answer, and one that stands beside it. By hand, by the assistant's draft (`pick`), taken off by emptying it. **Only what is on that list for this person is taken**, asked again at the yes. Who may not see it gets one same sentence whatever was sent, and the engine gets nothing. A change that takes the list or column away names the button to whoever approves. Reader number 294 (`PICKED_ASK_SURFACE_READER`, provisional). In the real sign-in it stays closed with every button of an engine (`STAFF_PARTS_CLOSED`, `kind=engineAction`).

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
- Who may not see a list of ours types, as before, and the form says why. The assistant's tools are not touched.
- A bank line names up to five entries of its amount; the others are found or typed. Only one line and one entry that fit each other alone are ticked beforehand.
- In Customize the answer is a column with a text. A list over 20,000 rows is none to pick from, and it is said.
- "Move money" of a design that exists keeps its text for the currency, with the three currencies under it: another kind of question would put its buttons to rest.

## Found on the way and cured
- One release with the bank alone failed its own check: a question's list now keeps what it rests on, an engine's extra offer does not.
- Two things bought in one entry read alike: their line stands beside them. One "taken back" was sent with the day the form had filled in, and refused: such a day falls away (`alone`).
- "Move money" on a company's own page asked which company. The reader of lists did not hand a company's own list its columns (`engine-source-list.ts`).
- A test for kept amounts was empty after a busier test before it: its control found that.

## Gates
@GATES@
