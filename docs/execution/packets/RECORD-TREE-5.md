# RECORD-TREE-5: figures from below, "with everything under it"

Status: CODE FINAL (read ACCEPT at 0b047ded51; after it only the page of a shared record, rule 3, is new and owes a read)
CI tier: pending
Branch `packet/RECORD-TREE-5` from `packet/RECORD-TREE-1`, with 0b9f4863c1 of it. Critical: rights, companies apart, money. Contract: `RECORD-TREE-1.md`, "From below" and "Rights" 2 and 3.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The figure of the shared catalogue (`engine-sources.ts`), offered for every type in whose records something may stand. A company picks it as a column of a list, sorts by it, asks a condition of it, or puts it into a part of a record's page, as any other figure. No type, field or tree is named in the code; the tests use made-up types.

## For the owner
One migration (0448, provisional), one function, `ledger_costs_of`: "what do the books hold as the cost of each of these records?" It changes nothing. The login of the serving program may call it, as it may call the one that answers for a single record (0231). It asks itself whether this person may read the journals and these types in this company, and tells nothing otherwise. No table, login, right, role, tick or clock. All of it is closed: only a design with a tree has these figures, and the kind of change that makes a tree is closed.

## What a company gets
- For each type in a tree under which something can stand: every number field of the types below ("Trinket: Weight, with everything under it"), of its own type too where one can stand in another, and "Hours clocked, with everything under it" where people clock in below.
- "Cost in the books, with everything under it", where the books keep the cost of types below: the same cost as each record says on its own page, added up. Labour that is not posted is not in it. Where stock was taken or put back and the books do not have its cost yet, the note says how many times.
- The record itself counts, and all under it at any depth. Archived records count as well, and a note beside the value says how much of it is on them: a finished job that was archived was still worked on.
- Hours are added up in whole seconds and rounded once. A clock that still runs, and the clock of a whole day, are not in it, as in "Hours clocked".

## The rules, and where each is held
1. **Never a part as the whole.** `rests` names the list of every type the sum goes through as one of which each record counts (`wholeQueryIds`), the field, its currency, the links, and the right to the time of each type. Of a type every company shares the right to the list itself is asked (`sharedQueryIds`, RECORD-TREE-1): a tick that shows one record does not tell what stands under it. Whoever is kept to their own of one of them, or does not see the field, reads "not shown". The type at the top is not asked whole when none of its kind can stand under it: that person sees their own rows, each with its whole sum.
2. **Never over two currencies or units.** One figure is one field, so one unit. Where each record says its own currency and two differ, or one is missing, there is no value and the note says so. An amount whose currency another record says is not offered, nor a bare number of a built-in type: the design does not say that a customer's limit is in that customer's currency, or a level in the unit of its item. A bare number the company added is offered, and whoever approves reads that it may be a year or a grade.
3. **Each company its own.** Under a record that all companies share only one company is counted at a time, and what all share. Its page, which is of no company, has a row for each company this person may open, at most ten, and each says whose it is (proven over HTTP). Before that it asked to choose a company, and had no place to do so.
4. **Nobody adds the figure up over records.** What is in an engine is in its machine too, so a sum under a list would count it twice. A figure may now say `overlaps`; `figureAdds` answers for Customize and for the gateway.
5. **The books.** Who may read the journals is asked of the ledger itself (`judged`, `mayFigure`). Where the lines and the balances of the accounts do not agree, or a line is on neither income nor expense, nothing is told, as on the page of one record.
6. **Too many.** 200,000 records of the types in the sum, in one company; beyond it the list says "too many" and tells nothing. More than 20 levels, a loop, or a record in two places (none can be stored) give no sum either.

## How it is worked out
Each table is read once, without a join, and added up from the lowest to the highest in the program (`sumsUp`), so the work does not go by the depth, nor by what PostgreSQL knows of a table. For the page of one record only what stands under it is read (`walkBelow`). Measured here on a table filled a moment before, a list with the figure: 100,000 records 1.3 to 1.5 s, 200,000 records 2.6 s. The function for the costs: 20,000 records with a posting 0.6 s, 50,000 1.6 s, 100,000 3.7 s; one of them among 100,000 2.4 s. Before its joins were held to the order they are written in, 14,000 took 59 s. Found on the way, not touched: `ledger_record_pl` itself did not end in 20 s for one record among 100,000 in such a table.

## Changed beside it
- `record-tree-walk.ts`: `placesOf`, new. `EngineFigureDeclaration`: `overlaps`, `detail`.
- The page of a record shows the note of a figure, as a list does (`page-part-answers.ts`): without it "in two currencies" would read as "none".
- A figure that is known for all records and that its engine judges was put on the page of a record without asking the engine (`engine-figure-read.ts`): it is asked now, and where it cannot answer that one figure is unread, not the others. It concerns "Waits for approval" too.
- A figure that is refused inside a list of records said "module provider rejected the operation"; the page now says why (`providerBoundaryFailure`).

## Gates (Node 22.22.2, PostgreSQL 16)
- PostgreSQL, 0 failed: `record-under` (9), `record-under-companies` (6), `record-under-costs` (7); neighbours `engine-figures`, `time-sources`, `paper-source`, `record-parts-rows`, `record-parts-budget`, `approval-source`, `record-tree-lists`, `record-tree-rows`. Each of the three has `oneListAway` or its like: every right taken away in turn changes no value.
- Controls red for the reason they name, and restored: the eleven of `RECORD-TREE-5.expected-red.json`.
- Both type checks, eslint and prettier on what changed, `regen-shared --check`, `check-expected-red.sh`, both pictures of the database. 59 unit files that list what a design or an engine has, 18 architecture files, `workflow-flow`: green. Red here alone: `repository-hygiene` part 10 and three of `dependency-boundaries`, which want a real `docker ps`.
- NOT VERIFIED: a `mayFigure` that throws beside a figure that answers; the page of an item while a company is chosen at the top (it tells that company's sum, and does not name it); the whole suites, preflight as one run, a page in a browser, a live model.

## Decisions taken, for the owner to see
Archived records count, and it is said (above). These figures are never added up under a list, also where nothing is counted twice today, for a link added later would change that without a word. A record's page may go through 200,000 records too, not 20,000 as a list "under" does: only numbers are read.

## Not yet
- Totals of lines and totals of linked records (`rollups`) are no stored fields, so no figure is offered of them. The labour cost of many records (rates and hours, not posted). A sum by the company's own passing down (RECORD-TREE-6): somebody who may read all under their own machine is still told "not shown" where the type is kept to own records.
- A company's own query and a workflow are not handed these figures, and are told why: they would not get the note, and take the empty place of “two currencies” for “none”. An ID longer than 180 signs is not offered.

## Test it yourself
1. Customize: the types Cabin and Nook with a number field Room on Nook, links "In nook" (Nook to Nook) and "In cabin" (Nook to Cabin), a tree over both links. Publish.
2. On the list of cabins, make a view with the column "Nook: Room, with everything under it". Publish.
3. Make a cabin, a nook of 4 in it and a nook of 2.5 in that nook: the cabin says 6.5, the first nook, in the same column of its own list, 6.5, the second 2.5.
4. As a role that sees only its own nooks: the column is not there.
