Verdict: REVISE
0e9de90caf8354474bfdf8a8bb236a234850cdb7
Range 462244ce2..0e9de90caf. Read only, nothing was run: every point below comes from reading the code.

One blocking point, with a small cure. The permission model is sound: I found no way to learn of a record, field value, type or company that is kept from the person.

## Blocking

**B1. A role that does not see the title column of ONE type cannot search anything at all.**
`packages/postgres-provider/src/find-read.ts:237` (the sort) and `:244-248` (what is caught).
- **Written:** each type's list is asked with `sort: [{ fieldId: asked.type.title }]`. Whether the person sees that field is never asked. The gateway takes a hidden field out of the query (`semantic-query-gateway.ts:2325`) and refuses a sort by it with `SharedListContractError`, code `LIST_FIELD_NOT_AUTHORIZED` (`list-behavior/index.ts:791-803`). `ask()` catches only `SemanticQueryPolicyDeniedError`, so the error leaves `Promise.all` and the whole search fails.
- **Case, all by Customize:** "Machines" has Name and Serial. The company arranges the list and hides Name. Serial is now first and gets the role "title" (`apply/list-view.ts:233-238`), and `typesToFind` takes that column (`find-source.ts:132-133`). The company then hides Serial from "Technician". Ben, a technician, types "Miller" for a customer he may see. The Machines list refuses, and Ben reads "Data unavailable" (`gateway-error-codes.ts:66`). So does every other search he makes, for every type, until the design is changed.
- **Tried to disprove:**
  - The default Name cannot be hidden, because it is a key of the resolve query. The column that takes its place can: `surfaces[].list.columns[].field` is on the allowed list `WITHHELD` in `role-reads.ts`.
  - Validation asks only for exactly one title column. A link, figure or total cannot be the title, so this is about stored fields only.
  - The ordinary Machines page does not sort by the title of its own accord.
  - `notice-read.ts:117-121` catches this very code; the search does not.
  - The test hides `remark`, which is not the title, so it cannot see this.
- **Right:** the type is still searched by what Ben may read, and the record stands without a name.
- **Smallest cure:** ask `previewWithheldFields(view, queryId, [company])` in `listsToAsk`, and send `sort: []` where the title is among them. Catching the code and returning null is not enough: Machines would then drop out in silence and the page would say "Nothing found that you may open". Add a test with the title hidden, on a made-up type.

## Filed

**Correctness of the search**
- **F1. An exact number can be missed while the page says "these are the best".** `find-read.ts:233-237, 265-273`. More than 50 hits are cut in the order of the title, and the second look ("begins") is cut the same way. Case: 60 machines have a serial that begins with 1001, and "Zenith" has exactly 1001. Typed "1001", Zenith sorts last by name and is not shown. Cure: a third way to ask, "is exactly", when a type is cut.
- **F2. "Exactly" counts any labelled text, not only what the record is called by.** `find-read.ts:184-202`. If one record alone is found and its choice field reads "Red", typing "red" opens it at once. Cure: only the title and the keys of the resolve query count as exact.
- **F3. One slow type takes the answers of all others.** `find-read.ts:294`: past 5 seconds the answer is `tooMany`, also for what was already found. The page says "Too much to work out at once", so never "nothing found", and the box stays. Better: show what was found and say that not everything was searched.
- **F4. The CSV of a cut search does not say it is cut.** `coverage.more` is read by the page only; the export path does not look at it (`surface-runtime.ts`, after `exported`).

**Cost on every page (cure before a company with many notices)**
- **F5. The number reads every record, not a count.** `loadShellCalls` asks for a count, but `notice-read.ts:71-114` fetches all records of each view, 100 at a time on a type made in Customize, and then reads the change log (`:206`) for a column the number does not use. It is awaited before the page is drawn.
  - The 5 seconds are looked at only between reads. I found no statement limit on an ordinary list read, so one slow view holds every page of that person.
  - Above 2,000 notices each page pays the full price and shows no number. By the lane's own figure (500 notices, 0.3 to 0.7 s) I estimate 1 to 3 s a page; not measured.
  - Cure: for a count, ask each view for its `totalCount` with page size 1, skip `lastChanged`, and give the number a short limit of its own.
- **F6. The menu asks the rights of every type, one after another, on every page.** The lane filed this itself (90 ms at 36 types). It grows with the types of the company; stop at the first yes.
- A failure of the number is caught and the page stands. One view that is too much takes the whole list of notices with it.

**Notices**
- **F7.** The number on every page does not say when it is not whole. `launcherMetrics` does ("Never a number that is not whole without saying so"); `loadShellCalls` drops `partly`.
- **F8.** "Last changed" has no test: `told()` keeps only the first two columns.

**Rule Zero: no breach found**
- Both are sources in the shared catalogue, drawn by the ordinary list. No type is named in runtime code, and the tests use made-up types.
- **F9.** The box and the number follow the FIRST list over such a source. A company with two ("Find anything", "Find parts") cannot choose which one the box opens, nor keep the notices list without its number. A tick on the list would give that.

**Tests and pins**
- **F10. One comparison proves nothing.** `find-anything.test.ts:186` compares "Harrowgate" with "Harrowgate". It is the sentence that should show that another company's record reads like one that is not there. Compare with `never`. The two lines after it do check the sentence for both.
- **F11.** No test for: the export, the assistant or a report over these sources; a customer's or supplier's sign-in; a type whose read fails.
- **Pins, compared line by line:** the golden pages differ only in the stylesheet address (10 places); `staff-kind-fields.json` gains one word, `tells`; in `company-rule-pins.json` four digests of what Customize offers changed and `diff` did not. No older test, pin or limit was weakened.
- **The two controls** can go red by reading: without `viewerFilters` Ana is told of Ben's job, and without the segment Ben finds the hidden remark. Neither was run here.
- Reader 277 clashes with SCAN-1, as the record says.

## What I checked and found right
- **Rights:** both sources read through `queryGateway.invoke` as the person. Hidden fields leave the query before the search, "nearly" and "begins" included. Own-records roles and the company are applied in the same statement as the count.
- **Counts and "there are more"** come only from records the person may see. The second look for a slip depends only on what they could find.
- **Names of types:** the "Kind" options hold all types, but a list over a source has no filter boxes, so they are not shown.
- **A notice** goes to the person the link names, resolved by the server from the session. A condition on a hidden field, also through a link, removes the view for that role (`notice-source.ts:125-140`), and the gateway refuses it a second time.
- **The slip:** the cheap look before the pattern loses nothing (one half stays whole, or the two middle letters changed over). Typed characters cannot reach the pattern as signs.
- **The older list search** builds the same statement as before for `substring`, `prefix` and `exact`.

## The design note on read marks
The two functions do not exist yet, so only the promise can be judged. As described they are narrow: own marks, one company, no text and no value of a record.

**What the owner would say yes to:** the login that serves the pages may run two new functions that work with more rights than that login has. One reads, and one writes, "this person has seen this record in this view" for whoever is signed in. Nobody gets a new right to any record, and nobody sees another person's marks.

Correct in the note before it goes to the owner:
- It does not say that both are bound to the tenant and the environment from the session. It must, and also that the person is an active member of the company, as `inbox_member` asks for the other channels (0066, 0144).
- "The serving login can write in no place that belongs to a person's notices" is not so. It may already run `personal_inbox_mark` and `schedule_inbox_mark` for the two older channels. The new functions are the same kind of grant for a third.
- It needs a migration that also changes the table: new columns, and the check `personal_inbox_channel_shape`, which allows two channels only.
- `lastChanged` gives a time, not "the number of the last change". One of the two has to change.
- `notice_mark` takes the view and the record from the caller. Say what limits the number of rows one person can write.

## Not read
The shard table in `ci.yml` beyond that it was regenerated; the assistant beyond its metric call; the customer and supplier sign-in code; the engines behind figures used in a condition; the lane's measurements, which I could not repeat.
