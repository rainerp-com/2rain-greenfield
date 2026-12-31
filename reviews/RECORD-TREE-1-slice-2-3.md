Verdict: ACCEPT
73e84c982184735afd1f76ba2e3fc414747da9c0

RECORD-TREE-1, slice 2, third read: only the difference from 5f428e75d3. By git only, no suite was run.

**No must. The must of the second read is cured in the code, and so are its shoulds, but for one test. With the two reads before, slices 1 and 2 together may go into a batch at this commit.** RULE ZERO holds: the new file knows no type, tree or page by name.

## Musts
None.

## Checked and right
- **The must: a word that chooses records is never dropped from `selection`.** `selectionProblem` is asked in `#bulkStep` before the list is looked up and before any job is made, and it is the only way from a `selection` to a job. It refuses `under`, every other word it does not know, and each of the eight known words in a form that was dropped before (filters as an object, a search that is a number, "yes" for archived). The eight are the ones the tool names; a unit test holds the two lists together.
- **Empty forms choose no more than before.** A word that is null counts as not said. An empty `parent`, `conditions` or `recordIds` is refused further on, as it was.
- **What the assistant is told instead** (list with `under`, then give the ids as `recordIds`) works: a job reads those ids through the same list, with the rights of this person. The map says it too.
- **The test and its control.** The PostgreSQL test plans an archive with `under` and wants the refusal. The control takes the refusal away, its text stands once in the file, and the test turns red at the sentence it names. The older control `record-tree-hidden-top-told` now also names the assistant's test that it turns red; that is right.
- **Too deep** has its own code and its own sentence on a page. The test puts a 21st level into the table past every writer, and `recordsUnder` answers `tooDeep` for exactly that one.
- **The question back** names only links whose both ends this person may list, by the same rights as the map. Where a type in between may not be listed, the assistant now finds no way through it: less than a page gives, never more.
- **A type in between that is seen in part** is decided and written down as told on purpose.

## Shoulds (none holds up a batch)
1. **The same words written beside `selection` are still dropped.** `{"operationId", "selection": {"queryId"}, "under": ...}`, or `filters` there, plans the whole list: `#bulkStep` reads `selection`, `change` and `arguments` and says nothing of the rest. No text teaches that form, and the map now says that such a change does not take `under`, so it is no must. Cure: refuse there too what an intent with a `selection` does not take.
2. **A word inside a filter is dropped** (`#narrowed`). `{"fieldId", "value", "is": "notEqual"}` is read as "equal", so other records are chosen than were meant. A filter on a field that a view with columns already fixes is left out as well. Both are older than this work. Cure for a change to many: refuse a filter with any other word, and one that the view leaves out.
3. **The test of two companies with a job of the same ID in one list** is still not there. The code keeps ID and company together, which the second read checked. The record names only "another company's record in a walk" as owed; add this one by name.

## At the join
As the reads before said: 0447, reader 324 and suite `postgres-912` are taken on BATCH-303. The new unit test stands in `package.json`, `repository-hygiene.test.ts`, `reachability-producers.ts` and `unit-part-seconds.json`; keep all four.

## For the owner
- New in the database since the last read: nothing. No migration, table, function, login, role or right.
- New for people: the assistant now refuses a change to many records when it cannot read how they were chosen, instead of changing more. Nothing is opened.
