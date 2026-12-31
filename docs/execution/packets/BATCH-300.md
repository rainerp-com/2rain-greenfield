# BATCH-300 — tax boxes, papers for the rows of a report, a role that only looks, a first guess, one copy

Status: BUILT
CI tier: pull request
Branch `packet/BATCH-300` from `packet/BATCH-299` at 53d3851dea, which holds batches 293 to 295 and the first pieces of 299; `packet/BATCH-295` at e91e67b544 is in, as a note asked. Integrator lane: no new feature. Critical: tax, money, rights, company separation. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The report, the list, the button, the paper layout, the role form and "What a field starts as", each widened by its piece (its record says how). The join adds none.

## For the owner: not approved yet, everything new, checked against the picture of the database
**No new login, no right on a table for any login, no new clock. Three new boxes on a role**, each off for everybody, the owner too, until a company ticks it, and each waiting for a yes of its own:
| New | What it is, in plain words |
|---|---|
| Box "Reads the bank lists, and matches nothing" (`bank_read`) | A person sees which lines of the bank and which entries are not matched yet, in their own company. They press nothing. |
| Box "Opens the page of its own company" (`opens_own_company`) | Name, code and status of that one company; the statements there only for who may also read its posted books. |
| Box "May close the books of its own company" (`closes_month`) | Through a day, a month or a year, never opening them again. |
| Two ready roles, as data | "Looks at the books" reads and presses nothing. "Keeps the books" also makes and posts entries by hand and closes. |
| `tax_return_review`, `tax_return_undo_review` | Say what filing a tax return, or taking it back, would do. |
| `tax_return_apply` | Files it, or takes the last one back, with one entry and the single yes of the press. |
| `tax_return_did`, `tax_return_companies` | What my own press did; where I may file. |
| `tax_source_rows`, `tax_source_returns` | For lists and reports: the tax in the books line by line; the returns with their boxes. |
| `report_papers_make` | Keeps one set of papers of a report, whole or not at all. |
| `report_papers_list`, `report_papers_read` | Which papers there are, told only to who may open them; the words of the papers asked for. |
| Tables no login reaches | `tax_returns`, `tax_return_entries`: what was filed and which entries it holds. `report_paper_sets`, `report_papers`: the papers made. Nothing in them is ever deleted. |
| Said anew, 26 functions | 19 of tax and of bills and credits (a tax the company owes itself), 5 that ask for a box, 2 that keep parts closed. |
Beside them 19 inner functions nobody can call and 7 guards.

**To hear before a yes:**
- **Whoever may read a company's posted books and post journals there can file its tax return and take the last one back**; "Keeps the books" can do both, so it can file. It sends nothing to a tax office.
- Whoever may enter tax codes can say "the company owes this tax itself", which books tax to pay on every bill with that code.
- **"Looks at the books" sees** the customers and suppliers of ALL your companies whole (phone, address, credit limit), every file on a record it may open, and the people a paper names with every ordinary field on them. The form names these types, to untick them.
- **"Keeps the books":** the same person may post an entry and close the month over it. Where a company added journals that repeat, it may set one up, and the daily run then prepares its draft each month; nothing is posted by itself.
- Names, addresses and amounts printed on a paper stay kept as they were, also after the record changes. One paper that is too long stops the papers of everybody; the refusal names it and says the way on.
- With a guess, words of a record would go to the AI service at a save. Nothing does today: no server is given a model for it.

**LIVE from the first day in the real sign-in, with no switch:**
- **A save that would leave a text empty that must be filled is refused** and names the field, also by a starting value, a button or a ticked "leave empty". Some saves that went through before will not. Where a changed link has nothing to give, the old value stays and the page says so (MUST-FILL-1).
- Amounts below zero keep their minus in seven places. An agreed deposit nobody can read stops the press instead of counting as 0.00. "Save draft" on the approval form while a change goes live says so instead of an error page (ONE-COPY).
- "What was chosen before" may go by a date of the company's own, and no longer by a field above that this person is not shown; a screen reader says why a value was proposed (FIRST-GUESS-1).
- Who has no right hears "denied" for a record of another company, there or not. A form a person may not save says so. The ready roles are offered only where the boxes of a role were opened, without the closed ones (LOOK-ONLY-1).

**Stays closed in the real sign-in:** a report over an engine's rows (so the tax form and the papers), buttons of engines (so filing), the layout for the rows of a report with its figures and fields of the company, `papers` on a report, the three boxes, and a guess. Tax in another currency stays refused (batch 299).
**Conditions before they open. Filing:** a sale in another currency without tax stands in NO box; it is only named on the page before the yes, so whoever copies the boxes onto the real form leaves it out. The accountant says first at which rate it counts. **Papers:** the look at 800 suppliers of 120 lines holds the whole program up to 5.8 seconds; YEAR-SLIPS-2 cures it first.

## PIECES IN BATCH-300: each a merge commit of its own, at the commit the brief names
| Piece | Migration | Reader |
|---|---|---|
| TAX-BOXES-1 `6d001f8966` | 0446 | none |
| YEAR-SLIPS-1 `84b09f4e1e` | 0447 | pages 316 |
| LOOK-ONLY-1 `324ce51b27` | 0448 | operations 352 |
| FIRST-GUESS-1 `0f91cb195e` | 0449 | operations 353 |
| ONE-COPY-3 `a12afb1c37`, with 4 and 1 | none | none |
| MUST-FILL-1 `df862c6404`, by a note | none | none |
The brief says 0490, 370 and 1000 on. The loader takes no gap in the migrations, so the script gave the next free numbers; all are numbered anew after the batches before.

## What git joined and was not right
- **The return takes the currency its form says** (the should of TAX-BOXES-1, line 1738): two papers of one currency that come to nothing no longer beat one good sale of another. Test on a pair the code does not name.
- **Books that know their currency file in it** (CURRENCY-1 beside TAX-BOXES-1). A quarter with nothing but sales abroad was filed in the money of those. Tax in two currencies can only stand in books of before that know no currency of their own; the older tests of that run on such a company.
- **The months of old books** (BOOKS-IN-1) stand each with its exact opposite and are no longer named as tax that lies before the first return.
- **Papers of a report of two sides** would have said the first side alone. Refused in words, in Customize, for the assistant and at making.
- **A field that is empty** (PAPERS-GAPS-1) on such a paper: "stop" makes no paper of any and says whose; "leave out" leaves no line. A row without an answer is called as the report calls it. A partner's code is refused there: a row names no partner.
- **One kind of column names a record.** YEAR-SLIPS-1 and the two-sided reports each had one, so every picker would have shown the record twice. The older one stands. "Tax in the books" names the customer or supplier as a record too.
- **`companyBy`** was there twice, as one list and as several; it is several, and `sourcePageQuery` reads it.
- **The closed parts of a layout** stood in `staff_member_closed_part` alone; a set of the ready forms' kinds with them would have come in. They stand in `staff_part_waits` and `onNoForm` now.
- **The box that closes the books** is offered where that act is placed (BOOKS-PARTS-1), works on its button, and knows the press by its engine, not by the name one design gives it (found by `new-document-names`). **Found by the build with its declarations:** the shared row of the booking options had no name of its own.
- **The older lists of the bank** stay with who may match: the first box opens the one list it was read for. Opening the others with it is the owner's.
- **Making papers past the page** answered "200" with the word "failed"; it answers with the refusal.
- **Three copies out of the pieces** use the shared functions. For them the list of ONE-COPY was not lengthened; as the last note asked, 30 entries of batches 295 and 299 were added, one raised and two that are gone taken off.

### Functions that two pieces state in full: the last text, compared as a database holds them
| Function, its last text | Written from | What is added |
|---|---|---|
| `open_item_post_account_plan`, 0446 | 0439 (CURRENCY-1) | three lines of a tax the company owes itself |
| `staff_member_closed_part`, 0449 | 0432, then 0447 | four rows of papers, one of the guess |
| `staff_part_waits`, 0448 | 0432 as the database holds it, then 0447 | the parts of the layout; three boxes |
| `staff_choice_grants`, 0448 | 0416 (held stock) | three boxes |
| `bank_source_not_matched`, 0448 | 0441 (CURRENCY-1) | the right to read alone |
Every line of the base stands in each, but for the lines a piece changed; every line of a piece stands, but for the two of the return's currency above. The other 21 said anew were changed by nobody else.

## Checked in the lane (no GitHub run was started)
- **On the joined tree:** both type checks; the build of the declarations; document names; eslint and prettier on every changed file; `regen-shared --check`; `check-expected-red.sh` (9,358 entries); shipped release, demo and lineage; the assistant's words compared as text with the base: only what the pieces add; its first call stays under 16,384 bytes. The database picture was made anew after each migration.
- **PostgreSQL, green** (43 files, each on the tree it ran on, 22 of them after the last merge; more than the 25 of the rules, for the cures asked their own): every `tax-boxes` file but the one of size, `row-papers*`, `report-record-columns`, `batch-300-papers` (new), `look-only-walk`, `owner-clicks-look-only`, the role files (`role-choices-role`, `role-shared-form`, `role-shared-month`, `current-policy`), three of `first-guess`, `choice-memory`, `link-start`, three of `must-fill`, `source-rights-everywhere`, `source-report-books`, `-sql` and `-clicks`, `linked-paper`, `paper-names`, `staff-refund-draft`, `staff-approval-draft`, `staff-open-kinds`, `staff-finished-goods-closed`, `bank-match-pages`, `currency-said`, `currency-settle`, `books-gaps-month`, `migrations`, and the page budget with `own-pages-speed`.
- **Controls red and restored:** the four of the join (`b300-…`).
- **Unit and architecture:** the 44 files the pieces touch; red only what stands below and four that need a real Docker.
- **To know: two tests of the papers go by the clock** (`row-paper-share`, `row-papers-many`: the renderer has 4 seconds). Beside much other work on this machine each was red once or twice; alone both are green.
- **Red on the base itself at 53d3851dea, not cured here:** `ready-before-doors` (0438, 0444), `link-set-later` (two doors), `source-report-rights` (one source), `step-buttons` (`depositReceipts`), `staff-review-kinds` (fields nobody ruled on yet: `apart` of a report, and those of batch 299). Batch 299 has cures for the first ones after that commit.
- `check-records.sh` asks for an old commit this copy lacks.
- **Not run here; the full run on GitHub answers them:** the whole PostgreSQL, unit, agent, browser and architecture suites, the 63 files that issue a bill in passing, and controls whose lines did not move. Nobody pressed the currency question of a tax return in a browser.

## Next
The read of the join says ACCEPT at f9dc48f27f (`claude/review-BATCH-300-join`; its traps for the next merges bind). **After it one change of the program, for a short look:** `pressTickOf` and `pressOfOperation` in `role-choices.ts`, with `tickAsked` in `current-policy.ts` and `tickCompanyOf` in `surface-composition.ts` (`bab97ef6d`).
