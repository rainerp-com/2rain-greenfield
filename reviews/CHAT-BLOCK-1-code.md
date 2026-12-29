Verdict: REVISE
a3f85ee63c96e7543f0d272938cfd53b0d29cddd

Read with git only: `eaf4534efa..a3f85ee63c`. Nothing was run; "holds" means by reading. AI-BASE-1's own open cures are not counted here.

The design holds. Everybody sees only their own chats, the door opens nothing without a session, no words become markup, and nothing opens behind the real sign-in. One fault misleads a person. Its cure is small and changes no table and no right.

## Blocking

**B1. A talk from the general door shows the OLDEST 200 rows and does not say so.**
`apps/web/src/live-door.ts:33` and `:238` ask for 200 rows. The reader sorts as the source says (`work-log-source.ts:130`: ascending) and keeps the first 200 (`engine-source-list.ts:326`, `:342`). The door drops `more`. Its own comment says "The newest of a talk or a list; a page says that there is more". The record says "Lists show the newest 200 and say so". For a talk both are false.
- Example: the repair order of a crane has 230 entries. Sam reads the talk; it ends at entry 200. Entry 228, "Do not start it, the brake is open", is not there, and nothing says that something is missing. The log's own card on the same page has it.
- A talk that takes words is worse: from entry 201 on, a person's own message never appears. It stays grey, so they send it again, and it stands there twice.
- Smallest cure: for a talk ask for the newest N and turn them round, and pass `more` on as a line ("Older ones are in the log"). The page counts by position (`after`), which breaks once the window slides: send the ID of the last row seen instead. A smaller step for now: ask up to the source's own limit (2,000 for the log) and say it when there is more.
- Pass `leftOut` on in the same line; the door drops that too.
- Test: 201 entries, the last one is seen; then one more arrives while the page is open.

## Small (none blocks)

1. **Before the first engine registers an act.** None that ships does; only the test's made-up engine calls `registerFormActs`. The door proves the row, but not three other things it hands over: the `before` of a reorder (`live-door.ts:115`), an act that names no row at all (`:281` checks only a row that is given), and the record of a talk. A reader that answers "no rows" for a record the person may not open still lets `say` through to that record. Check the three in the door, or say in `FormActAt` that the engine must.
2. An act is handed the pages' database pool (`form-act-engines.ts`). The test looks for words like "operation" in the engine's file; it would not see SQL that writes a record. Add that to the test when the first real act comes.
3. A draft in a talk of a record is kept under one key for all records (`live-parts-client.ts:92`, `:627`). What Sam typed at one mooring stands in the box of the next. Nothing that ships has such a box yet; put the record into the key first.
4. In a demo without an AI model no door names the AI's sources, so the general door takes them, and they have no reader there: such a part says "Loading" or "Reconnecting" for ever. Let it be absent.
5. `page()` (`live-parts-client.ts:178`) lets an address through that starts with a slash and a tab, which a browser may read as another site. Addresses come from the server today, so nothing reaches it. Refuse control characters.
6. `undoLast` stands among the acts that change "the talk and nothing else", but it puts a record back, through the gateway. Say it there.
7. `form-acts.ts:10` names a test file that does not exist; the test is in `live-parts.test.ts`.
8. When parts and first pages are opened behind the sign-in, this comes with it: `known-for-page.ts:71` and `first-page.ts:249` offer the forms without asking whether a door serves them, and the page then leaves the part out without a word (`surface-runtime.ts:19924`). An owner would approve something that never appears. Offer only what is served, before that day.

## Answers in order

**1. Everybody sees only their own: yes.**
- The AI's sources take the person from the session; page, address and design cannot say another. The company is checked for this person at every request. The owner is no exception.
- Another's number answers 204, as one that never was. Tested with two people and a second company.
- A right that ends: rights are asked anew at each reading, the answer is 404, and the script clears what stood there. Tested. If a reading fails with a fault, the old words stay until the next one succeeds.
- The work log: the log's own right is asked first, then the record is read through the ordinary query, which keeps people to their own records. Without the right it is a refusal, not an empty log. Hidden fields of the record are not sent.
- For a record that is not theirs a person gets an empty talk or a fault, not its words. No count or name of others leaks.

**2. The door.**
- It takes only POST, with its own header, from our own site; signed in, also the page's token. 32 KB at most. Nothing is read without a session.
- 8 live talks for a person, 400 for a server; the ninth is told how it stands and asks again. A stranger holds none. A waiting talk holds no database connection. The general door holds nothing open.

**3. Acts at one press.**
- None that ships through the general door does anything yet. The AI's acts go through its own door, unchanged. There "yes" sets off a plan of the gateway, bound to the fingerprint that was shown.
- Two windows: the second answer is refused and its card goes dead.
- Text from a customer or a file is put in as text. The general door can draw only "mine" and "other", so no text there can become a card with Yes.

**4. Rule zero: kept.** The blocks name no engine and no page, and a test reads their files. A company can put them on its own types and role pages, by hand and by talking. The exception of 17 November is gone from the code, the skill and the seam list. The three forms hold for a second engine: the work log is a talk by data alone, but see B1.

**5. The real sign-in: nothing opens at the merge.** The signed-in program has only the chat's door, marked for the panel alone, and no general door. A store running today gets no new page part, right or table. Its chat looks and works as before.
- "Customize offers these parts too, and no page shows them there" misleads a little, in the record only. Placing a part and changing a role's first page are both still closed for a signed-in store (`staff-review-kinds.ts`: `kind=placePart`, `declareFirstPage`). So nobody there can get such a part approved, and no store is marked with the new reader number. Write that instead. For later see small 8.

**6. Specs and baselines.** The browser specs changed in selectors only. No limit was raised and no check taken out. Two lines were added to the list of general blocks and two engines to a list of exceptions, each with a test that takes the right away. Of the 648 removed lines no protection is lost: text only, the look at addresses, the pinned script, the card's own number and fingerprint are all in the new file; the check of addresses is new.

**7. The two questions of the planners.**
- (a) **A sign-in still ends: yes.** It lives on only by a page a person opens or a form they press (`pilot-composition-root.ts:293`). The script sends neither mark, so asking again counts for nothing. After 30 minutes the next asking gets a refusal and the words are cleared. A single talk at rest does not ask, so its words stay on the screen, as the rest of the page does. A person who only chats is signed out too, as before.
- (b) **Can an act reach a row that was not given? No, for the row itself:** it must be in what the reader just gave this person. `before` and the record are not proven (small 1). **Can it change a record past the gateway?** Nothing that ships can. Nothing technical stops a later engine from doing it (small 2).

**8. What only the runs not done could show.**
- `look`: the panel's styles are now two files in another order. Only pictures show a fault there: narrow and wide, light and dark, the button in the top bar, the panel beside a page.
- The whole unit and architecture suites: tests that walk every source, every kind of part and every list of files. Two sources are new, and one is offered on every page. `merge-points-at` is red from AI-BASE-1.
- The whole PostgreSQL suite: starters and older designs that carry first pages or page parts, and the time a design change takes with two more sources.
- One full CI run on the joined head, after the cures, covers all of it. Nothing needs a run before that.

## For the join

- **Reader number:** 287 is taken in batch 286 (breaks on the clock), and so are 288 to 291. PAGES-1 and batch 286 both use 291. Give new ones to both lanes.
- **The removed panel:** ASK-PERSON-1 and PAGES-1 change `assistant-panel.ts`, which is gone here. Git will offer to keep the file: do not. ASK-PERSON-1's cards "Asked" and "Answer of" must be carried into `live-parts-client.ts`, under general names, or the questions are not seen. The same for PAGES-1's page and company in place of the address.
- **PAGES-1** closes the panel by `data-assistant-panel` (`own-page-client.ts`); that name is now `data-side-place`. Its pages change their parts without loading, and this script binds its parts once at load: a part that was exchanged would be dead and the old one would go on asking. It needs a way to begin and to stop. `known` goes into `page-parts.ts` for staff only.
- **Batch 286** gives sources "untold", "elsewhere" and "reaches back": the door must say these too, or a talk or list looks whole when it is not (with B1). Work that waits for a yes needs its list before a company can take the talk off the panel (point e of the record).
- **BULK-1** has no form for its jobs. If it takes `standing`, its Stop is the first real act: do small 1 and 2 first.
- The CI shards, `package.json`, `run-matrix.sh`, the list of general blocks and `reachability-producers.ts`: make anew.

## Not read

The body of `test/unit/live-parts.test.ts` beyond its last part, the moved styles line by line, the CI shard lists, and the other branches beyond the files that meet. How much slower a change of a large design becomes was not measured.
