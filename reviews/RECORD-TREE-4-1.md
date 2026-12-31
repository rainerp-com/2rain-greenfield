Verdict: REVISE
7c8493430bcdd551128e5c4957ae581f4207005e

RECORD-TREE-4, "Where it was". Read by git only, nothing was run: b790f19c46..7c8493430b. One must; the rest of the slice is sound.

## Must

**1. On the page of a record that all companies share, "What was in it" leaves out every record that belongs to a company, and says "Nothing that you may open is known to have stood in it."**
- Why: the page hands an engine `companies: legalEntitySelection` (`surface-runtime.ts:4844`). That comes from `legalEntitySelectionForSurface`, which answers an empty list for every type without a company scope, so always for a shared record. `engine-answers/record-tree.ts:116` passes the empty list on. In `record-tree-stays-read.ts` it becomes `allowed = []`; `standingNow` then finds nothing, and the filter on `storedPlaces` drops every record of a company.
- What it does: a machine in a yard, the contract's own example (point 1), and any company's record in a built-in Location are never told, not even when they stand there now. The sentence is untrue for somebody who may open them. Rights 9 says they are told for the companies the person may read.
- Why no test is red: "another company and another tenant are never told" gives `companies` to the gateway by hand; the test of the page opens only a nook, which belongs to a company.
- Cure: for a shared record, ask for the companies this person may read, each record judged by its own read as it is now. The company the person works in (`at.working`) alone is less than rights 9 promises; if that is chosen, the part has to say which company it tells of. Prove it on the page over HTTP: a yard with a nook of each of two companies, read by somebody who may read both and by somebody who may read one. Add a control that hands on the empty list.
- The record's rights 4 ("only the companies the page is open for") follows the cure.

## Shoulds (none holds it up)

1. **The 400 are counted before the companies are.** `records_once_linked` takes the 401 last moved of all companies of the tenant, and `stopped` is set before the filter by company. Under a busy shared yard one company's moves can crowd out another's past, and its people read "too much here" because of records that are not theirs. The record says that more than 400 is told, but not that other companies count. Say so there, or count after the filter.
2. **A place a person may not open is told with its type.** The row reads "A record you may not open" and beside it "Cabin". The record names only "without name, ID or link"; rights 1 of the contract leaves the type out as well, there for the tree. The label of the link on the same page tells as much, so I see no new harm. Leave the cell empty, or write it down as chosen.
3. **Nothing turns red when the index is no longer used.** The two texts of the picked-out IDs in 0448 must be the same letter for letter, and only a sentence in the record guards that. A renumbering or a restated function would make the read slow without a sign. A small test that compares the text in the index with the text in the function is enough.
4. **The line in `link-set-dependents.ts` is live from the first day**, for every company, with or without a tree: Customize stops refusing to arrange a page that shows a link that may change later. The line is right (the page reads the link live) and is under "Found on the way", but "Closed" does not name it as the exception. The owner should read it there.
5. **IDs in capitals.** The pattern in 0448 takes small letters only, and the read compares IDs as text. The platform accepts an ID in capitals in places (`uuidPattern` in `module-runtime-interpreter.ts` ignores case, and `setRecordLink`'s preparation lowers both sides to compare them). I did not find where a link sent in capitals at a creation is made small before its document is written, and did not prove that it is not. Look once; if it is not, such a stay reads "Not recorded".
6. **"Own records only"**, rights 5 of the record, is true at this commit alone: packet/RECORD-TREE-1 already lets it stand beside a tree. The read asks each record as the person, so it holds; the sentence has to change at the join.
7. The eight controls did not run again after the order of the read changed (the record says so). Run the five that name `record-tree-stays-read.ts` once more with the cure, for it changes the same lines.

## What was looked at and holds

- **RULE ZERO:** two sources of one record in the shared catalogue, placed by the company; no type, page or trade is named; shown on types made up in the test.
- **The function:** tenant and environment from the trusted settings, refused without them or without a person; `search_path` fixed; taken from PUBLIC, given to `north_star_runtime` alone, which reads those documents already by its own policy. It tells types and IDs, and each is asked for afterwards.
- **Rights:** each other record is read through its own type's read as the person; a name kept from the person is not told; a link not shown to a tick is passed over before anything is looked up; "older ones" counts only what was seen; "There may be others" is always said.
- **Companies apart:** two companies with one ID are kept apart by `twice` and `stepIsOf`; a change that names no company is then nobody's.
- **Two at the same moment:** the reads join the one snapshot of the page, so what stands now and the documents agree. Should a sibling read end that snapshot between the two, one answer can say "Not recorded" for a move just made; the next opening is right again. Nothing is stored.
- **Gaps:** a stay without a document reads "Not recorded" and is never guessed.
- **Controls:** each of the eight changes the line its claim is about, and the named test looks at that.

## For the owner: everything new in the database (the record's list is complete)

- One index, `trust_business_change_documents_named_idx`: finds a stored change by the records it names.
- One function, `records_once_linked`: which records were ever linked to this one by these links. One login may call it, `north_star_runtime`.
- No table, column, login, role, right, tick or clock. Reading writes nothing.

## At the join

0448 and suite 912 are provisional numbers; `ci.yml` conflicts with packet/RECORD-TREE-1 and is made anew by `regen-shared`.
