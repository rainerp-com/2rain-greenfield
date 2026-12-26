Verdict: REVISE
0ac57814338cbd09f0567e23f8519c76ef08814b

# ONE-SHOP-ROLE-1: design read, with the code that is there

Read only; nothing was run. Base 774fe8f18. All names and amounts are invented. "0353" is `db/migrations/0353_own_result.sql`.

The way chosen is right and stays: one tick, one new right asked in the database at every question, the shop names its person, a page of its own whose answer never holds anything else. Two points stop it. Both cures are small; no second design round is needed, the code review checks them.

## Rulings needed before code final

### 1. The entries tell what each person is paid
The wages of May are booked in one journal: North 2,400.00 (Ana) and 2,100.00 (Bo) on "Wages", South 1,900.00. Ben runs North. His page says "Wages 4,500.00", and one press shows two rows, 2,400.00 and 2,100.00. The brief says he never sees pay accounts. The design says the opposite ("Wages and other costs booked for it are [shown], also when only one person works there", `packages/customization/src/role-choice-words.ts:186`), and the record still says "No question is open".

- `ledger_own_result_entries` gives one row for each line (0353:145, 149, 155-163).
- The program cannot know a wage account: there is no such account kind, and guessing is not allowed. Leaving the sum out would make the result wrong, and a total beside it would tell it anyway.

**Cure:** one row for each entry on that account, the person's lines added up (here 4,500.00), no `place` in the answer or in the address of the next page. The sum of wages marked for the shop stays in its result: it is a cost of the shop, and the question put to the owner said that a shop with one employee shows that wage. The top of the record says so as a difference from the brief, for the orchestrator to confirm. The words of the tick say: wages booked in one journal are shown as one sum; booked one journal for each person, each is seen. One test with the amounts above and one control (permissions).

### 2. The new right opens with somebody else's yes
The real sign-in waits only for `roleChoices` (record, line 32). One day that name is opened so that a clerk may see items. From that moment "own result" can be ticked as well, and nobody was asked about it. Today "Result by..." is closed too (`packages/postgres-provider/src/staff-review-kinds.ts:58`), so the tick would show nothing; but the day that kind is opened for the report of 1B, the link to the person comes along with it.

- `staff_part_waits` (0352:1785) and `partsHeld` (`staff-review-kinds.ts:380`) know one name for all ticks; the form and the save ask the same one (`staff-role-draft.ts:349-350, 374, 408`).
- ROLE-PDF-1 has a name of its own for its tick (`rolePapers`), also where `roleChoices` is open.

**Cure:** a name of its own, `ownResult`, which waits also when `roleChoices` and "Result by..." are open. It stands for the tick (`$.role.choices[*] ? (@ == "ownResult")`) and for `person` in a `declareResultMark`, alone or in a set. In SQL `staff_part_waits` stated again from 0352 with all its rows; in TypeScript `STAFF_PARTS_OPENABLE`, `partsHeld`, the words in `apps/api/src/staff-open-kinds.ts`, the form and the save. One test (`roleChoices` open, this one closed: not offered, refused at save and by the database) and one control.

### 3. Owed at code final: the doors, each at its own door
The record says "tested one by one" (line 31). The test asks `previewEligibility` for each query and four SQL reports (`test/postgres/own-result.test.ts:258-275`). A page that asks the database by itself is not covered. A first-page card that went past the gateway would show the company's 5,828.00 and this test would stay green.

With Ben's session, over the real pages: the company page, income statement with and without "By Shop", balance sheet, cash flow, bank, open accounts, tax report, the download of a list, search, one report, the first page, one question to Ask. Each is refused or empty, and no foreign amount or name stands in the answer or in the refusal. Also: an archived shop that names him (nothing shown), a renamed one (its new name, the same amounts), and a right to create shops only (nothing shown). Controls only where a protection is new.

## The questions, answered
- **Another shop, "Not marked", the total, the number of shops:** not in the answer. The lines are cut by the record in SQL (0353:66 and on), and no request can name a shop. No entry or line number is given. A shared entry says "also another one", never which or how much.
- **Bank, balance sheet, cash flow:** only income and cost accounts are read. The new right is asked by three new functions and by nothing older.
- **Pay:** point 1.
- **Difference between two figures:** an account with goods is withheld whole, with the total and the result, for the period asked. A shorter period shows an account only when no goods stand in it. Nothing withheld can be worked out.
- **Moved person:** read again at each question, also by an old address. He reads the new shop's earlier months too; that is what "the new one only" says.
- **Renamed or archived shop, merged contact:** the shop is found by its record. An archived one gives nothing. A merge of two contacts moves no link, so nobody gets a shop by merging.
- **Second company:** the right is asked in the company the page is about, and a shop of another company never counts.
- **Changing it oneself:** the sign-in is linked to a person by the owner only (0125). Whoever may create, change, archive, restore or move a record of the list is shown nothing. A list that all companies share can be changed only with a right for all companies, and that is seen here too. A button on another record that writes the link is found by its name in the operation. A link that fills itself in from a linked record is refused by LINK-START-1. An automatic step can only make a new shop, which has no amounts.
- **An AI employee** has no linked person and reads nothing.
- **Error texts:** another company, another kind and no right are one and the same 404. An account that is not his says "Nothing is booked there" whether it exists or not.
- **Wider than the yes:** nothing found but points 1 and 2.
- **General:** yes, the company names the kind; the code has no word of a trade.

## For the orchestrator
A role that may not read what items cost gets no total cost and no result as soon as goods stand in the shop's costs. The right to read costs needs the receipts, orders and bills of the whole company, and those tell the other shops' purchases. So in a business that sells goods, such a person sees income and other costs, not the 1,800.00. That follows the brief; the owner should hear it before he tries it.

## Filed, one line each (no round)
- Who named himself on South while he still had the right, and then lost it, reads South from then on. Say in the words of the tick: look at who is named before you give the role.
- Somebody else with the right to change the list can name him; the approver reads that.
- The tick takes nothing away: a role that also reads invoices or the list of shops still sees those. One sentence in its words.
- A cost of sales booked by hand (a subcontractor, no goods at all) is withheld like goods, and the result with it. Safe, but a service company may never see a result.
- "Manager" can be changed for another link, not taken off again.
- If the manager's contact is merged away, his shop names nobody in use until somebody chooses the contact that stays.
- A company with such a link pays one more read on each page, for everybody (`loadShellMenu`).
- Removing the link itself is refused by the compiler as `personLink`; check that the owner reads a sentence.

## Join
- **Numbers:** 0353 is taken five times: `link_rests` (278), `role_papers`, `sole_giver`, `journal_prepared` and this. Reader 261 three times: `LINK_LATER_OPERATION_READER` (278), `ROLE_PAPERS_OPERATION_READER` and `OWN_RESULT_OPERATION_READER`; each needs its own number, and the "highest" list in `line-host.test.ts` all of them.
- **Clashes without a conflict:** `staff_choice_grants` is restated whole here and in ROLE-PDF-1, in two files. The later one wins and the other tick then brings nothing. One last text with `ownResult` and `makePapers`. The same for `staff_part_waits` after point 2: rows `rolePapers` and `ownResult`.
- **Controls:** `role-choices-all-rights-take-none` points at this file; it must follow the last text of `staff_choice_grants`.
- **With conflicts, keep both:** `ROLE_CHOICES` (sorted), `ROLE_CHOICE_ORDER`, labels, the filter in `roleTicks` (`papersOpen` there, `ticksOffered` here), `staff-role-draft.ts`, `role-choices-role.test.ts`, `reader-rungs.ts`, `document-posting-engines.ts`.
- **278, LINK-SET-LATER-S3:** the shop's "Manager" can then be changed by an operation of its own. It names the link, so `personWriters` (`ledger-dimension.ts:154`) finds it; add that assertion after the join. The rule `ledgerDimensions[].personLink` must stay in the list its own rules are added to.
- **277:** only the workflow file is shared since the base. **SOLE-GIVER-1:** no shared function; a role with this tick holds more than its one right and is refused there.
- After the join again: schema picture, fresh-tenant picture, shards 729 and 730, `company-rule-pins.json`.
