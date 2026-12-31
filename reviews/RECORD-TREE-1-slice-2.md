Verdict: REVISE
acb160c61ea07a8273b31e3c20f2be24195a3954

RECORD-TREE-1, read by git only against b790f19c46. No suite was run. Two verdicts:

1. **Slice 1, the cure: ACCEPT.** Its must and its four shoulds are cured in the code. By itself it may go into a batch, but no commit holds it cured without slice 2 (3690ec74d changes the walk and brings slice 2 at once).
2. **Slice 2, lists under one record: REVISE, two musts,** both small and in one function. So **slices 1 and 2 together, as they stand at acb160c61e, may not go into a batch yet.** Simplest: cure the two, have that difference read, join both.

RULE ZERO holds: no type is named in the code. The tests' types are made up in the test, or are those of the older role tests.

## Musts (slice 2)

Both are the same fault: a tick or a name shows less than the full right, and the tree then tells what it hides. No page sends `treeScope` today and I found no way in from outside. But the gateway is the place where the right is judged, and slice 3 will lean on it.

1. **A role that sees a shared type by a tick is told a link the tick hides** (`semantic-query-gateway.ts`, `asksForSharedRecord`, 4111-4136).
   - A tick shows a type's own fields and only the links in `sharedRecordRelationIds`. "A link the company added is not one: it could say anything." A list is refused when it names such a link. The test looks for IDs with `:relation.`; `treeScope` names a tree (`:record_tree.`), so it passes.
   - Case: a company adds the shared type Zone, a link from Location to Zone, and a tree of it. A role has the tick for locations and the full right to Zone. The list of locations with `treeScope` on a zone tells which locations stand in it, though the link is hidden everywhere else.

   Cure: with a tick, refuse a `treeScope` (as names only does), or allow it only if every link of that tree on this type is one the tick shows. A test with that role, and a control that takes the line away.

2. **By a link, the right to the linked type is not asked in full** (same file, 5117-5133).
   - The rows' link counts as allowed when it is among `relationLabels`. That is authorized with `showsFields`: a person who may see only the NAME of an item, location or party, or has only the tick, passes. The list then tells where that record stands, which is a link of it they may not read.
   - Case: visits link to a location, the role sees only names of locations and has the full right to Zone. The visits under a zone tell the zone of each location.
   - The code for `linkedFilters` just above says it rightly: which rows answer tells of the linked record, "so it takes the full right to that record type's own list".

   Cure: with `treeScope.relationId`, ask the policy for the list of the linked type and refuse on DENY, without `showsFields`. A test for the name and for the tick, and a control.

## Shoulds

1. **Another company's records can close a list** (`recordsUnder`, `walkBelow`). Under a shared record the walk takes in every company's records, and the 20,000 are counted over all. One company with 30,000 under a shared yard makes the list of another with 10 there refuse, for ever, and "open one further down" does not help it. The contract allows the one sentence for everybody, so this is no must. Better: hand the walk of a READ the companies of the read scope. The guard must go on walking all of them.
2. **The linked records of a person are kept by ID alone** (`treeScopePlan`, `theirs`). Two companies can hold a record under the same ID, as the code says itself. In a list over two companies, one's own job then lets the other company's hidden job of the same ID through. Keep ID and company.
3. **"Another company's record in a walk" is an owed control and not there.** The test "another company is another tree" is; add a control that drops the company from the pair in the predicate, or from the walk.
4. **Say in the record what is told on purpose:** a row that stands in the tree itself is shown under the top also when a record between them is hidden (the test has Ben see "Mid" under the loader, through the hidden "Top"). That follows rights 1. The record and the commit now say only the other half, for links.
5. The refusal for too many levels in a read says "More than 20,000 records". Only a stored fault gets there, but the sentence is then not true.

## The musts and shoulds of slice 1
- **Must 1 (one limit of time): cured.** `ends` is set once, before anything is read; before each tree the rest is set, and none left refuses. The old limit is put back when all is well; a refusal rolls it back. The test has two trees of 3 s each: refused in words, the old release goes on, a save goes through. The control sets the limit anew for each tree and turns that test red for its reason.
- **Should 1 (shared records): cured.** A loop among them, the switch, a move while a company puts something under one, and in slice 2 two companies under one site.
- **Should 2 (writers): cured.** Six writers of the interpreter; the two that do not ask say why.
- **Should 3 (verification): cured** with `verifying`. **Should 4 (coverage row): cured.**

## The walk and 0447, made anew: right
- `walkBelow` goes level by level, by company where both sides have one, freely down from a shared record, and ends at 20 levels. The guard walks without a limit of number, so it never judges by a part.
- 0447: the join carries the type and the company, with a fixed value for "shared". The new parts change speed only: nested loops off for this one function. Loop, two places and too deep are told as before.

## Slice 2, checked and right
- The top is read under this person's own rule and company. Hidden, not there and of another company answer the same: no rows. The top's type takes the full right.
- The scope stands before the count, the page and the tabs, and is part of the cursor. An answer that ignores it is refused by the echo, so a reader that does not know it cannot show too much.
- Names-only lists refuse it already. The pair of ID and company keeps two companies apart.
- `role-reads.ts`: only the links of a tree may be named beside "own records only"; the rule is asked of the rows, the top and the linked records.

## At the join
- On packet/BATCH-303 (ce14510e92) 0447 is taken and migrations go up to 0466; reader 324 is taken twice. Both numbers must move, also in `record-tree.ts` and the picture of the database.
- Suite `postgres-912` holds two other files there (240 s); `record-tree-lists` adds 150 s. Give it a place of its own.

## For the owner
- New in the database, complete against the migration: one function, `record_tree_fault`, the same as in slice 1. It says whether records that are there fit a tree, in one word, with no name and no number. Two logins of the program may call it. Slice 2 adds nothing: no table, login, role, right or clock.
- Nothing is opened, and no page leads to the new list yet.
