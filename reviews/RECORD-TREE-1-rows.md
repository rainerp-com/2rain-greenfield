Verdict: REVISE
ec702cbef5abc93d759d70ad70f7f38aa5f870f8

RECORD-TREE-1, slice 2, second part: only the difference from 73e84c9821. By git only, no suite was run; both musts are found by reading.

**Two musts, both small.** Slices 1 and 2 as read at 73e84c9821 stay ACCEPT. With this difference they may not go into a batch until the two are cured and that difference is read. RULE ZERO holds: the new code knows no type, tree or page by name.

## Musts

1. **A tick tells again where a record stands** (`packages/runtime/src/tree-asked.ts`, `fullRight`, 122). It is the fault of the two musts of slice 2's first read, now on the new way.
   - `fullRight` asks a list that all companies share through `ask({ readQueryIds })`, and that is `previewEligibility`. For a tick the policy says DENY with `sharedRecord`, and `previewEligibility` (`semantic-query-gateway.ts`, 1015-1022) makes "eligible" of it: no field is named, so `showsSharedRecord(…, [])` is true. The comment above `fullRight` says "a name or a tick is not enough"; for the tick the code does the opposite. `openTreeLists` and `rowsUnder` both go by it, so nothing behind them catches it.
   - Case: a company adds the shared type Zone and a link from Location to Zone, and makes a tree of it. A role has the tick for locations and the full right to Zone and to visits or stock. "Visits under this zone, by location" or "stock under this zone, by place" tells the zone of each location. So does the list of locations itself, asked with `under` and `rows`. The column passes, for a tick shows the name. A list without figures refuses the same person (`record-tree-tick-tells-link`).
   - The same line has a second gap: it names the company. A role that reads a shared type in ONE company alone gets ALLOW there, while the list with `treeScope` asks without a company and is refused. At the top (the zone) nothing else asks again.

   Cure: ask for a shared type exactly what the gateway asks for `treeScope`: the policy for that list, without a company, ALLOW and nothing less. `previewSharedRecord(...) !== null` alone, as `engine-rests.ts` 164 has it, closes the tick but not the second gap. Test, on the locations and zones of `record-tree-lists.test.ts`: the tick, the name, and the role of one company, each for a source with a column of locations, for the figures of visits, and for the locations themselves; first show that the same person may read each without `under`. A control that takes the new question away.

2. **A figure over the records of a list leaves rows out in silence, and says "exact"** (`sources-answer.ts` with `record-source-read.ts`).
   - By a link the rows are kept by the column "…, the record" (`led_to`). Its reader joins the linked record with `archived_at IS NULL`, so a row whose linked record is archived has nothing in that column, and `namedUnderSql` drops it. The walk itself counts archived records, and the list by the same link goes by the stored link. So the list shows the row and the figure does not count it.
   - Case: a company chose that old records keep an archived job. That job has visits with an amount. "Visits under this machine" lists them; their number and their sum are smaller, with outcome "exact" and no word beside it. The record says that a figure "is added up over the same rows". Clocked time goes by the stored ID and has no such gap.

   Cure: keep these rows by the stored link, not by the joined record; the name may stay "not given". Or, at least, count the rows whose linked record is archived and say that they are not in the figure. Test: archive a job that has a visit, and hold the figure against the count of the list with the same `under`. A control.

## Shoulds (none holds up a batch)
1. **Kept to their own: say that it is a part.** `rowsUnder` sets `partly` only where the list of a whole type is closed. Where a person has only their own of the named type, rows that name another one are left out without that word. Rights 3 of the contract says "never a smaller figure". Where the source itself gives only their own rows this is as everywhere today; where it gives more, it is not. Cure: `partly` also when one of `named` has `own`. That tells of the role, not of a record.
2. **Not tested, and the record says so only in part:** a column that names several types of one tree (named there); a type closed to the person with the words that it is a part; a report over a source with `under`, among them one with a start and an end balance; two times beside each other.

## Checked and right
- **No way adds up without the tree while the answer reads as if it did**, but for the rows of must 2, which are missing and not too many. All sums, the single rows, what changed and its causes go through `parts().counts`, and the tree stands in it. Start and end balances do not go through it, and `askSource` leaves them out as soon as `under` is there. A line taken apart is held against the report with the same `under`. In a list of an engine it stands before the count, the tabs, the totals and the page.
- **Refused, not dropped:** a source of several companies, a report of two lists, a declared report over the fields of a list, `under` that is no object, a tree or a column that is not of the design. The question behind a figure keeps `under`.
- **Companies apart.** The walk is given the one company at work. Rows are of that company, so type and ID are enough there. The test has the same machine and job ID in two companies, in the engine's list and in the list of jobs. `recordsInTree` is the older code moved: ID and company are still compared together.
- **A hidden top** answers as one that is not there, in the list, the sum and too-many alike, for the top is read first and under the person's own rule. A name only, for a type of one company or a shared one asked by a person of all companies, is refused. The question back names only links whose types are open.
- **An old figure with `under`** is shown again to nobody: its "from" holds a word no design gives.
- **The day.** The answer says that the tree is taken as it stands today.
- **A change to many** refuses words beside `selection` and inside `filters`, `conditions` and `parent`, and a filter the view has settled. The words of the tool are the ones taken. The asked-for test of two companies with one ID is there.
- **The three owed lines** (sentence, decision, merge) say what the code does.
- **Controls:** each of the four new ones changes the line it names; the two older ones follow their moved text.

## At the join
As the reads before said: 0447, reader 324 and suite `postgres-912` are taken on BATCH-303. New here: `postgres-913`; see that it is free, in `ci.yml`, `package.json` and `run-matrix.sh`.

## For the owner
- New in the database: nothing. No migration, table, function, login, role or right.
- New for people: where a company has a tree, the assistant can add up what stands under one record. Nothing is opened by it, once must 1 is cured.
