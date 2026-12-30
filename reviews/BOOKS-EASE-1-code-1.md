Verdict: REVISE
7abb20d37d9c8842d6cf77277ab03a80b4606044

Read: slices 1 and 2 of BOOKS-EASE-1, only what is this packet's own. Read with git only; nothing was run, so every "green" and "red" in the record is the lane's own word. The two new functions, the rights, the sums and the "a list is no proof" part are right. What is not right: some questions became a menu that can be empty with no way to type, and for two acts the review does not say what was picked. The branch has moved on to 9d957267b6 (slices 3 and 4, not read here); `books-act-asks.ts`, `company-act-step.ts` and `ask-choices.ts` are the same there, and the two tests of must 3 too, so the musts still hold.

## Musts

**1. A list that is cut short, or that this person may not see, leaves an empty menu and no way to type. Six acts of the books get stuck.**
`packages/postgres-provider/src/step-engines.ts:1280` (`untold`) turns a question into typed text only when the question itself names a source (`from`). Questions that are offered only by `books-act-asks.ts` stay a menu with nothing in it, or are closed. Before this packet all of them were typed. The record says "Who may not see a list types, as before, and the form says why": here that is not so.
- a. **Start to use a thing you bought** (`books-act-asks.ts:697-735`). It asks `ledger_report_page` for 50 lines of the whole books from their first day, oldest first. A company with some 25 entries or more never sees a thing it buys after that; with very busy books the answer is "narrow" and nothing is offered. The entry is a menu and the line is closed, so the act cannot be done. The test has a handful of entries and cannot see it. Cure: ask by the accounts of things you keep, newest first or page after page, and leave out what is in use already.
- b. **A thing is sold or gone**, taking one back and undoing a month for one thing (`books-act-asks.ts:716, 738, 755-759`). The list of things is kept, on purpose, from a person who may only dispose. That person now gets a required menu with nothing in it. Cure: typed, as before.
- c. **Finish a bank month** (`books-act-asks.ts:637-694`). When the list of open money is kept, too long or not on any page, the question is closed with "None that has to be named." Worse: after a first finished month, `bank_source_not_matched` leaves out the entries dated inside the finished time that were not carried on (a cheque dated in that month and booked later). Those are exactly the ones that must be named. The form says "None", gives no box, and that month can never be finished. The list also offers entries of after the last day of the statement and of another currency, which the ledger then refuses. Cure: a box to type stays always; "none" is said only where it is known; leave out later days and other currencies.
- d. **Book the wear of a month** (`books-act-asks.ts:736-754`). Only the last 24 months are offered, but the ledger books every month, oldest first. Things in use for longer than that cannot be begun. And the day of today comes from a function that asks for the right to the journals: who may book the wear but not read journals gets an empty, required menu. Cure: from the first month that is due; without a list, typed.
- e. **Add or change an account** (`books-act-asks.ts:414-424`). It reads at most 1,000 accounts. Of a later one the form says it is switched off, sends that in a closed question, and the ledger refuses, each time. The design read (must 2) asked for no such bound. Cure: the bound every list has (`MOST_CHOICES`), and "not found" is not "switched off".
- f. **Take a deposit back** (beyond the last 50): the hint says to type the number, but the box answers that nothing on the list has it. **Take back an amount between own companies** (beyond the last 200): the hint says there are more, and there is no way to them.

One cure for all: a question for which its engine offers nothing is typed, with a hint; an engine can say that its list is not whole, and then what is not found on it goes on as typed and the ledger judges it. Tests: each of these with a person who may not see the list, and with a list longer than its bound.

**2. For two acts that book money, the review before the yes does not say what was picked.**
`packages/postgres-provider/src/company-act-step.ts:430-445` shows the name, else what was sent. `namesNow` (`step-engines.ts:1623-1637`) knows only the lists a question names itself; what an engine offers has no name there.
- **Book a bank fee or interest**: the review says "Which line of the statement: 3", with no day, words or amount, and no other review adds them. A line number means another line on another account. Two statements are open; a person picks line 3 of bank A, changes the account to bank B and goes on: line 3 of bank B is booked as a fee, and nothing on the review shows it. The same when the statement was thrown away and another brought in between.
- **Take back an amount between own companies**: the review shows only a long technical ID.
The design read (should 6) says that a review writes the full name of what was picked. Cure: name every pick by the words of the offer, read again at the review and at the yes; put those words into what is agreed, so that a change asks for a new look; refuse a pick that is not among the offers of this account and company. Where the list is not whole, the ledger's own day, words and amount. Test with two open statements.

**3. Two tests that were not run will be red, and would cost a full run.** Both look for a name this packet changed, with a capital letter that is no longer there:
- `test/postgres/role-shared-parties.test.ts:764` looks for "Match statement lines"; the button is now "Say what each bank line is (match statement lines)".
- `test/postgres/supplier-credit.test.ts:80` looks for "Put account"; the sentence now says "Add or change an account (put account)".
Cure: take the name from the catalogue, as `role-shared-month.test.ts` does (`called(...)`), and run these two.

## Shoulds
- `books-act-asks.ts:221-240`: when it is not known whether papers are missing, the form says "Every paper up to that day is in the books." The ledger refuses, so nothing wrong is booked, but the sentence is not true. Say it is not known.
- Matching: the free box for entries that are not listed is closed when the extra list is offered (`books-act-asks.ts:533-539, 597`), but that list does not have older ones. Keep the box when a line has more candidates than are shown. Line 525 compares by amount and not by currency; the ledger refuses.
- `ledger_intercompany_steps` asks the right in the other company for every step before it sorts and stops at 200. With thousands of steps that is slow. Work out the allowed companies once.
- `accounts-source-read.ts:142-158`: a person without the right to amounts still gets an account once for each currency, with the currency in its ID. One row for each account there, so the list does not tell more than the record says.
- The list of accounts is read again for each question (three times for stock and for things you keep), and at the review and the yes. Once for a press and a company.
- The record says "Told to more people: in the forms". The source can also be put in lists and reports. Say so in the owner's sentence.
- Enter in a text box presses the first button, "Add up", which only draws the form again. Small.
- The controls do not cover: the right in THIS company for the steps, the bound for busy books, and what musts 1 and 2 are about.

## Checked and found right
1. **Both functions.** SECURITY DEFINER, only read, fixed search_path. Tenant and environment come from the trusted context; the company is given and judged inside, together with the live release. Taken from everybody, given to `north_star_runtime` alone. The first has no amounts. The second asks the posting right in both companies and leaves out steps that were taken back. Another company's or customer's rows do not come.
2. **A list is no proof.** What is sent goes to the same engine and ledger as before. An account of another company, a row that went away, or one with another amount is refused or asks for a new look; the amounts of ticked rows are part of the yes.
3. **Who sees what.** What an account holds needs the right to the statements; without it neither the menu, the hint, the review nor "Add up" says it. "Not started" is told apart from "you may not see it".
4. **Money.** Sums are exact and one for each currency. The ledger works out the total of a deposit again and refuses another total or two currencies. Closed through, the name now, in use now and the missing papers are read again at the review and at the yes, and the ledger checks them under its own lock: a stale one is refused and not booked.
5. **Two companies.** Steps are told only to who may post in both. The accounts of the other company are read there, with the rights there.
6. **Days.** The calendar box sends the same form of a day in every language. "Alone": only a value equal to what the form filled in itself falls away.
7. **Long lists.** Above 500 nothing is sent along and the server looks up; above 20,000 it is typed. No unbounded read (but see must 1 for bounds that are too small).
8. **Page.** No new script seen in the form; words from data are escaped.
9. **RULE ZERO.** The form, the choices and the button block name no account, bank or page. What knows the books belongs to the engine of the books. The unit test uses a made-up source, act and type.
10. **Controls.** The five were read; each breaks what it names and should be red for that reason. The other journeys not run press through the shared helper, which translates the old names (`books-act-names.json`), and look right; only the two of must 3 do not.
11. **Texts.** No names of people, other products or private projects found, and no weak spot described.
12. **Design read.** Must 1 (what a question rests on stays when its button is placed) is cured. Must 2 (accounts without amounts for busy books) is cured but for 1e above. The must on the style sheet is cured. The hand-made parts of the two merges are right.

## For the joiner
- **This SHA already holds unread work of slice 3** (`apps/web/src/field-picks.ts`, and parts of `surface-runtime.ts`, `component-registry.ts`, `document-editor.ts`, `engines-in-use.ts`). Slices 1 and 2 cannot land from it alone; slices 3 and 4 need their own read first.
- **Number.** 0408 is taken: main has 0408 to 0412, batch 290 goes to 0415 and batch 291 to 0419. After 291 this one is 0420 or later. Change the name in the record, the lists and the controls, and make the schema snapshot again.
- **0409 of main, part 8** (each login may run only the lock functions it needs, compared in `test/postgres/lock-rights.txt`): the two functions here take no such lock and need no line in it. Run that test and `outside-visitor.test.ts` once after the join; the visitor's login must not get either function.
- **No function is written over.** Batches 290 and 291 do not rewrite a function these two call. Batch 290 does write `ledger_apply_stock_setup` and `ledger_stock_setup_read` again, and adds the choice "Only the accounts, no stock action yet". The question "Stock action to enable" of this packet's form has to offer it, and its words about what cannot be undone have to stand in the review.
- **Conflicts by hand** (tried with git only). With main: only lists and fixtures. With 290: also `step-engines.ts`, `step-button.ts`, `workspace.ts`, `release-repository.ts`, `request-runtime-view-service.ts`, `ai-draft.ts`, `patch.ts`, `targets.ts`, `apply/shared.ts`. With 291: also `surface-runtime.ts` and `engine-source-list.ts`. Batch 291 already has BUTTON-FORMS-1 274ca0cd1a in it; neither has BOOKS-PARTS-1.
- Make by program and not by hand: the shipped design, `golden-renders.json`, `company-rule-pins.json`, `part-pairs.json`, the lists of suites. Look at texts of 290 and 291 that name an old button of the books.

## For the owner: the two new functions
- `ledger_account_list`: tells a person who may read the journals of a company the number, name and kind of its accounts and whether each is in use; it shows no amounts and changes nothing.
- `ledger_intercompany_steps`: tells a person who may book between two of your own companies, in both of them, which such amounts were booked and not taken back; it changes nothing.
