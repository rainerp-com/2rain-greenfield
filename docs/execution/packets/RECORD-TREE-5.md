# RECORD-TREE-5: figures from below, "with everything under it"

Status: PART 1 (number fields and hours) BUILT, being read; part 2 (costs of the books) is being built
CI tier: pending
Branch `packet/RECORD-TREE-5` from `packet/RECORD-TREE-1` acb160c61e. Critical: rights, companies apart, money. Contract: `RECORD-TREE-1.md`, "From below" and "Rights" 2 and 3.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The figure of the shared catalogue (`engine-sources.ts`), offered for every type in whose records something may stand. A company picks it as a column of a list, sorts by it, asks a condition of it, or puts it into a part of a record's page, as any other figure. No type, field or tree is named in the code; the tests use made-up types.

## For the owner
Part 1 has no migration, function, login, right, role, tick or clock. It is closed: only a design with a tree has these figures, and the kind of change that makes a tree is closed.

## What a company gets
- For each type in a tree under which something can stand: every number field of the types below ("Trinket: Weight, with everything under it"), of its own type too where one can stand in another, and "Hours clocked, with everything under it" where people clock in below.
- The record itself counts, and all under it at any depth. Archived records count as well, and a note beside the value says how much of it is on them: a finished job that was archived was still worked on.
- Hours are added up in whole seconds and rounded once. A clock that still runs, and the clock of a whole day, are not in it, as in "Hours clocked".

## The rules, and where each is held
1. **Never a part as the whole.** `rests` names the list of every type the sum goes through as one of which each record counts (`wholeQueryIds`), the field, its currency, the links, and the right to the time of each type. Whoever is kept to their own of one of them, or does not see the field, reads "not shown". The type at the top is not asked whole when none of its kind can stand under it: that person sees their own rows, each with its whole sum.
2. **Never over two currencies or units.** One figure is one field, so one unit. Where each record says its own currency and two differ, or one is missing, there is no value and the note says so. An amount whose currency another record says is not offered.
3. **Each company its own.** Under a record that all companies share only the company of the page is counted, and what all share.
4. **Nobody adds the figure up over records.** What is in an engine is in its machine too, so a sum under a list would count it twice. A figure may now say `overlaps`; `figureAdds` answers for Customize and for the gateway.
5. **Too many.** 200,000 records of the types in the sum, in one company; beyond it the list says "too many" and tells nothing. More than 20 levels, a loop, or a record in two places (none can be stored) give no sum either.

## How it is worked out
Each table is read once, without a join, and added up from the lowest to the highest in the program (`sumsUp`), so the work does not go by the depth, nor by what PostgreSQL knows of a table. For the page of one record only what stands under it is read (`walkBelow`). Measured here on a table filled a moment before, a list with the figure: 100,000 records 1.3 to 1.5 s, 200,000 records 2.6 s.

## Changed beside it
- `record-tree-walk.ts`: `placesOf`, new; `walkBelow` takes one company of a shared record. `EngineFigureDeclaration`: `overlaps`, `detail`.
- The page of a record shows the note of a figure, as a list does (`page-part-answers.ts`): without it "in two currencies" would read as "none".
- A figure that is refused inside a list of records said "module provider rejected the operation"; the page now says why (`providerBoundaryFailure`).

## Gates (Node 22.22.2, PostgreSQL 16)
GATES_HERE

## Decisions taken, for the owner to see
Archived records count, and it is said (above). These figures are never added up under a list, also where nothing is counted twice today, for a link added later would change that without a word. A record's page may go through 200,000 records too, not 20,000 as a list "under" does: only numbers are read.

## Not yet
- Totals of lines and totals of linked records (`rollups`) are no stored fields, so no figure is offered of them. The labour cost of many records. A sum by the company's own passing down (RECORD-TREE-6): somebody who may read all under their own machine is still told "not shown" where the type is kept to own records.
- A company's own code and a workflow may read these figures; what they add up is theirs. An ID longer than 180 signs is not offered.

## Test it yourself
1. Customize: the types Cabin and Nook with a number field Room on Nook, links "In nook" (Nook to Nook) and "In cabin" (Nook to Cabin), a tree over both links. Publish.
2. On the list of cabins, make a view with the column "Nook: Room, with everything under it". Publish.
3. Make a cabin, a nook of 4 in it and a nook of 2.5 in that nook: the cabin says 6.5, the first nook, in the same column of its own list, 6.5, the second 2.5.
4. As a role that sees only its own nooks: the column is not there.
