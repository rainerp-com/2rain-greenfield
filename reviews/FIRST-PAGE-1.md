Verdict: ACCEPT
78b9c0958901fee1bd5a8f45a44e59027a6acc8d

# Round 3, at 78b9c0958 (difference since d7467a871 only; by reading, no test was run)

Both blocking points of round 2 are done, and nothing new blocks. What is left is words, controls, gates and the record; they ride the joined batch.

## The two open points
- **R2-1, a list with one field kept from the person: done.** `apps/web/src/surface-runtime.ts:16787`, `? shownInsteadOf(surface, surfaceWithoutFields(surface, withheld))`. The trimmed list keeps its own query. Example: the helper, from whom Promised and Priority are kept, now has "Jobs 1" and the list Jobs without those two columns, and the page does not say that something failed. Test and control `first-page-list-keeps-its-query`.
- **R2-2, from my own round 1 advice, a list narrowed by its first view: done.** `packages/canonical-model/src/first-page.ts`, `firstViewNarrows`, used in `firstPageChoices`. Counter sales, Expected receipts and Buying worklist are offered by their views alone; "Counter sales, All" counts 3 of the 40 sales orders. It rests on what the view says, not on a guess: anything a view says beyond its name, order, (empty) filters and layout counts as narrowing, so a new way to narrow is on the safe side. A company's own list is not touched: the first saved view puts an "All" without filters in front (`apply/list-view.ts:350`). Of the shipped lists exactly those three are narrowed. Control `first-page-narrowed-list`.

## The smaller points of round 2
- Nobody's company: done. The page says "No company is open to you, so what belongs to a company is not shown here."
- A page with only failed parts gives way to the second role's page: done, control `first-page-gives-way`.
- Rights asked inside the 5 seconds, each list and each type's fields once: done in `step-late-read.ts`, control `first-page-late-clock`. The one answer about hidden fields covers every date and name field of all stages of that type, so no stage gets less asking.
- The sum of a hidden field: no control, and the record says why (no design can make one today). Accepted.
- The record: the placeholders are gone; the measured times, the bound and 22 controls stand in it.

## Who sees what, looked at again
- A closed list, view, report, button or company: the part is left out, without its name. Nothing left: Today opens, tested, without a word that something failed.
- A hidden field: its column, a view narrowed by it and an order by it are gone; the row, the number and Late stay without it.
- Own records only: number, rows and Late are still asked with the person's own right.
- Two pages, or a page chosen before the role was taken away: only pages of roles held now are looked at; a remembered or typed role that is not held is ignored. The same for a remembered company.
- RULE J: no new fault.

## Tests and controls
- None made weaker. Late's count of 10,001 became 10,002 because a second late job is made before it. 22 controls: every original text stands exactly once and every named test exists.
- `g16-linked-reads-s2.test.ts` lets `step-late-read.ts` read change documents. That is right: the read compares the stage and answers with a day only, and the added assertions hold it to that.

## Left over, words only (none holds the lane up)
1. `openAccountsCompanies` answers an empty list also when the companies could not be read, so the new sentence can then say "No company is open to you" where the truth is "could not be read just now". Rare; for a later piece.
2. Whoever presses the name of the page of which nothing could be read meets the other page without a word why.
3. The record: some gates and 17 of the 22 controls were still running; write the results in at the join.

## For the join of batch 271 (numbers read against packet/BATCH-271 at 81aaeb44a, conflicts at ba1d39b48)
- **The numbers of round 2 and of the lane's record are out of date.** Surface reader 232 went to MADE-PLAN-1 and shard 500 to the batch's joined tests. Free there now: surface readers 233 and 234 for this lane's 227 and 228, shards 501 to 503 for its 488, 489 and 490. No migration. Look again at the moment of joining.
- The batch's own note says that batch 271 closes with twelve accepted pieces; whether this lane still goes with it is the coordinator's to say.
- `firstViewNarrows` already treats the join's `linked` view as narrowed, and the join's `withheld-fields.ts` already looks at `linked`. But the fields kept from a person are asked for the list's own type, not for the linked one. Add the joined test: a view narrowed by a stage or choice of the linked record that is hidden from the role, on a first page; expect the part left out, not a number and not its name with "Unavailable".
- Text conflicts as in round 2, and in tests: `build-eval-cases.ts`, `company-rule-pins.json`, `part-pairs.json`, `reachability-producers.ts`, `customization-ai-draft-gates.test.ts`, `customization-upgrade.test.ts`. Keep both sides; work out company B's digests once, at the end.

---

# Round 2, at d7467a87172c31bd630659b2b8a21caeabd1489b: REVISE
# Round 2, at d7467a871 (difference since 511ec19eb only; by reading, no test was run)

All four blocking points of round 1 are done. Two new faults block, both in the lines round 2 added to `shownPart` (`apps/web/src/surface-runtime.ts`). The second one comes from my own advice in round 1, which was wrong for some lists.

## Blocking

**R2-1. A list with one field kept from the person falls off their first page, and the page says "Try again" for ever.** `surface-runtime.ts:16784`: `const own = withheld.size ? surfaceWithoutFields(surface, withheld) : surface;` is then given to `launcherMetrics` and `launcherTiles`. Both call `readCompiledSurfaceDataBinding(view, own)`. `surfaceWithoutFields` also takes the hidden field out of `fieldIds`, and `bindSurfaceData` (`surface-contract.ts`, "surface fields do not match the pinned data-source query selections") refuses a page whose fields are not exactly those of its query. The list page avoids this with `shownInsteadOf(selected, ...)` (lines 11594 and 11666); the first page does not call it.
- Example 1, the shipped design: the list Items reads the three standard costs. A helper who may see items but not costs has "Number of records: Items" on the page. Items has 40 records. Round 1 showed 40. Now the card is gone and the page says "A part of this page could not be read just now. Try again."; trying again never helps.
- Example 2, the lane's own test design: the helper does not see Promised of a job. The parts "Number of records: Jobs" and "List: Jobs" both fail for the helper.
- With two roles it is worse: a page with only such parts counts as failed, so the loop at `renderFirstPage` stops there and the second role's good page is not opened.
- Why the tests are green: the only part of the helper's page that stands on a list with a hidden field is the view "Urgent", and that one is left out before the list is read.
- Smallest repair: `const own = withheld.size ? shownInsteadOf(surface, surfaceWithoutFields(surface, withheld)) : surface;`. Test: put `PART.jobs` and `PART.jobsList` on the helper's page; one job of theirs; expect 1, the row, no "Promised" in the page and no `data-first-page-failed`. Control: take `shownInsteadOf` away.

**R2-2. "Number of records" of a list that is narrowed by its first view now counts records that do not belong to that list.** `surface-runtime.ts`, `const inView = part.view ?? (list.views.length ? 'all' : undefined);`. `view=all` means no view and no filter (`list-declaration.ts:100`). Three shipped lists get their meaning only from their first view, and `firstPageChoices` (`first-page.ts:170`) offers all three without a view:
- Counter sales (reads all sales orders; its one view "All" is narrowed to `sales_order_counter_sale = true`). 40 sales orders, 3 sold over the counter: the card "Counter sales" says 40, the part "List: Counter sales" shows ordinary orders, and the link opens them under that name. Round 1 showed 3.
- Expected receipts (reads all purchase orders; first view "To receive"): drafts and closed orders are counted as expected.
- Buying worklist (reads all items; first view "To buy"): 300 items, 12 to buy: 300.
- For a list whose first view is not narrowed (Sales orders, Jobs) `all` is right, and stays.
- Smallest repair: in `firstPageChoices`, leave the choice without a view out when the list's first view (by `orderKey`) has a filter, a band, `before` or another narrowing; the named views stay ("Counter sales, All"; "Buying worklist, To buy"). That needs no guess: it is what the list declares. A second way is to keep the first view for those lists and put its name in the label. Test: Counter sales with one counter sale and one ordinary order says 1. The digests of what Customize can offer move once more.

## The points of round 1
- **B1, one connection: done.** `step-late-read.ts`, the whole read stands in `withoutReadSnapshot(...)`. Test: a technician's `/` with one connection (`first-page.test.ts`, "the page opens on one connection ..."), control `first-page-one-connection`.
- **B2, a hidden name: done.** `step-deadline.ts` gives every name field (`titleFieldIds`), all are asked, hidden ones are left out, and without a name it says "Open". Example C-2 of Miller Ltd: the office reads "Miller Ltd", the helper reads "Open", and Miller is nowhere in the page. Control `first-page-late-hidden-name`.
- **B3, "Not all is shown": done.** "Late 0, Due today: 0 · Not all is shown"; past the bound "Too much to count at once"; otherwise "It could not be counted just now". Control `first-page-late-not-all`.
- **B4, one bound: done.** One amount of 20,000 for all stages and 5 seconds for the whole read, asked before each statement. Twelve stages of 10,000 give "narrow". Control `first-page-late-one-bound`.
- **Smaller 1 (a part that failed is said): done.** Control `first-page-failed-part-said`.
- **Smaller 2 (the second role's page opens before Today): done.** See R2-1 for the page that has only failed parts.
- **Smaller 3 (a view or column that rests on a hidden field): done wrongly,** R2-1. Leaving the view "Urgent" out is right.
- **Smaller 4 (the plain count is all records): done wrongly for narrowed lists,** R2-2.
- **Smaller 5 (the approver reads from when a record counts): done.**
- **Smaller 6 (controls): done** but for one line, see below.
- **Smaller 7 (the record): not done.** `docs/execution/packets/FIRST-PAGE-1.md` still has `@@MS@@`, `@@CONTROLS@@` and `@@GATES@@`, says 12 controls (there are 18), shards 488 and 489 (490 is new) and "20,000 open records of a stage" (now: of all stages together).
- **Smaller 8 (older saved views turn at midnight UTC): not this lane's,** stays a note.
- Working days, closed days and the company's own midnight: unchanged since round 1, still good. RULE J: no new guess; what is finished is still not guessed, only a stage with a day can be late. Another company: no new way in.

## New smaller points
1. `surface-runtime.ts`, `if (page && !tile.preview) throw ...`: a person whose role may not read the companies has no company, so a list of a company's records has no rows to show and the page says "Try again" for ever. A card returns nothing there. Repair: return null when the list needs a company and there is none.
2. A page with only failed parts should not stop the search for the next page: keep it aside and use it only when no other page has a part.
3. `step-late-read.ts`, the loop that asks the rights has no look at the clock, and asks the same list again for each stage (twelve stages of one type: twelve times the same questions). Ask each list once, and look at the clock in that loop.
4. The 5 seconds have no test and no control, though `now` can be given from outside. The line `withheld.has(part.sumField)` has none either: the test with the sum takes the right to the list away, not the field.

## Tests and controls
- No test was made weaker. The 10,000 records moved from `step-late.test.ts` to `first-page.test.ts` with the same limits (200 rows, 2 seconds); the bound is now tried over twelve stages. "A right taken away" first checks that the part was there: stronger.
- 18 controls: every original text stands exactly once, every named test exists. By reading, the seven new ones go red for their own reason. `first-page-late-one-bound` proves something only while twelve reads take less than 5 seconds together; past that the clock answers "narrow" too.
- Gates and controls were still running at this commit.

## For the join of batch 271 (read against packet/BATCH-271 at 1009dd9d4)
- Readers: 227 to 231 are taken. `FIRST_PAGE_SURFACE_READER` 227 becomes 232 and `STEP_DEADLINE_SURFACE_READER` 228 becomes 233, also in `reader-rungs.ts`, the schemas, the pins and the control `first-page-older-reader`.
- Shards: 488 to 499 are taken. 488, 489, 490 become 500, 501, 502 (first line of each test file, `package.json`, `ci.yml`, `run-matrix.sh`). No migration in this lane, so nothing after 0313.
- Text conflicts in code: `app-server.ts`, `surface-runtime.ts`, `normalize.ts`, `reader-rungs.ts`, `schemas.ts`, `projections.ts`, `apply/shared.ts`, `change-kinds/index.ts`, `patch.ts`, `render.ts`, `targets.ts`, `new-change-kind.mjs`, `ci.yml`, `package.json`, `run-matrix.sh`. Keep both sides everywhere.
- A view narrowed through a linked record (reader 230) is a new way to narrow: R2-2's repair and `surfaceWithoutFields` must know it. Add one joined test: such a view on a first page, for a person from whom the linked field is kept.
- The three digests of company B move again after the join and after R2-2. Work them out once, at the end.
- The join notes of round 1 below still hold.

---

# Round 1, at 511ec19eb30e14abde02cbc1e855c1f33a401480: REVISE

# FIRST-PAGE-1, full review at 511ec19eb (base b07ff7aaa)
By reading only; nothing was run. Four blocking points, each a small repair. The build is sound otherwise: the parts, the closed days, the company's own day and RULE J are right.

## Blocking
**B1. Opening the first page can bring the whole program to a standstill.** `/` is drawn while it holds one database connection (`app-server.ts:2154`, `readSnapshot`). Late opens a second one (`step-late-read.ts:269`). The first is given back only by `authorizeOwnOrWholeType`; `previewEligibility` (line 215) takes it again. So it is held whenever the last rule is one the person may not open, or a rule's date is hidden from some role (line 242).
Example, the lane's own shop: a technician may open Jobs, not Rounds. The rules are asked in the order Jobs, Rounds, Rounds. Six technicians open `/` at 8:00: six connections (the pool has six) are held and each waits for a seventh. The 5-second limit of GENERATE-POOL-1 does not help: it looks at `openTransactions`, and a page's snapshot is not in it. Nobody gets a page until a restart. `/?late` alone is not affected.
Repair: in `createStepLateGateway.read`, run the whole read as `withoutReadSnapshot(() => read(view, request))`. Test: the technician's `/` through `onPoolOfOne` (`test/helpers/pool-of-one.ts`); control: take the wrapper away.

**B2. Late shows a name that is hidden from the role.** `waitingIn` reads `rule.titleFieldId` (line 108), but only the date is asked for in `fieldsWithheldFrom` (line 242). The title is the first required text whose ID ends in `_name` (`due-again-title.ts`), which need not be the field the record is found by.
Example: Jobs with "Job number" (first field) and "Customer name", both required. The technician may not add jobs, so "Customer name" can be hidden from them (only the first field is held by the search; a required one is refused only for a role that may add). Their list leaves it out; Late says "Baker Ltd, Open, 3 days late".
Repair: ask `titleFieldId` for every rule too, and send an empty title when it is hidden (the page then says "Open"). Better: take the title of the type's own list. Test and control with this shop. DUE AGAIN picks its title the same way: a note for a later piece, not for this lane.

**B3. The Late card says 0 where it does not know.** `/?late` says "Something else can be late too, but it is not shown". The card on the first page drops `withheld` (`component-registry.ts:6055-6067`).
Example: a technician has no late job; three rounds, which they may not open, are late. The card reads "Late 0, Due today: 0". Most people will never press it.
Repair: with `answer.withheld` above 0, add "Not all is shown" to the line under the number. The clicked test already has this very person (it finds `data-late-withheld` on the Late page): assert it on the card, with a control.

**B4. Late has a bound for each stage, none for the whole read, and it stands in front of `/`.** 20,000 records are allowed per rule and 128 rules are allowed. `end` (line 267) is used only after all the work, for the last check of rights.
Example: 12 stages with 10,000 open records each. No stage passes its bound, 120,000 rows are read, and the one measured stage may take up to 2 s: up to 24 s before the page appears. Then the last check gets 1 ms and the card says "Unavailable" after all, each time. At worst 128 rules x 3 statements x 2 s.
Repair: one count of records over all rules against `RECORDS`; before each rule and before `beganOn`, stop with `TooMany` when the 5 s are over; give each statement the smaller of 2 s and what is left. Test two stages that pass the bound only together. Put the measured time in the record.

## Smaller points
1. **A part that fails disappears without a word** (`surface-runtime.ts:16895`); if all fail, Today opens. A list whose count cannot be read shows only its heading. Add one sentence without a name: "A part of this page could not be read just now. Try again."
2. **Two roles:** if the page that opens first has no part left for the person, Today opens (line 16955), though their other page has parts, and the choice is not shown. Try the next page before Today.
3. **A saved view sorted by a hidden date** (`shownPart` looks at `filters` and `before`, not at the sort): the list part asks to sort by a field the reader has taken out, so it should read "unavailable" for ever, while the list itself opens. Put the surface through `surfaceWithoutFields`, as the list page does; that also covers columns and views in one place.
4. **"Number of records: Expected receipts" counts only "To receive"**, because a list without a view opens its first one; Buying worklist the same. A company's own list is safe (its first view is All). Ask `view=all`, or do not offer the plain choice where the first view is narrowed.
5. **Stages added to a type that already has records** (by reading, not proven): old records stand in the first stage, and "began" is the day they were made. A job of 1 June, stages published on 10 December, 2 working days: "190 days late". Say so in the approver's text, or run it and say "not known".
6. **Controls for rights are thin on the page itself:** only the button has one. Add one for a hidden sum, one for a view narrowed by a hidden field, one for a page of a role not held (`firstPagesFor`). No test asks for a sum at all.
7. The record still has `@@MS@@`, `@@CONTROLS@@` and `@@GATES@@`.
8. Older, not this lane's: saved views "before today" turn at midnight UTC, so from 17:00 in Edmonton in winter such a card is a day ahead of Late on the same page.

## Looked at and good
- **Rights:** cards, lists, reports and buttons ask the person's own right each time the page opens; own records only are kept in the SQL of Late; closed days count only for whoever may open all of them; another company's rows, closed days and roles stay out; an address with a role not held is ignored, with a foreign company refused. A changed role holds at the next opening, and the last check comes after the read.
- **Late:** the company's own day and day boundary from its calendar, for today and for the day a stage began; a date has no time; today is apart; archived records are out; a missing date or beginning is said. The table of the record follows from the code.
- **RULE J:** nothing is guessed from the shape. A new record's first stage is the one the design names; anything else is "not known".
- **Taken away later:** a list, view, sum, date, stage or role still needed is refused in words, in Customize and in the compiler.
- **Nothing set up:** `renderFirstPage` returns before any read, so Today and its bytes stay; `/` with any other parameter is untouched. Company B: release, prompt and approver's text unmoved in the pins; the moved digests were not recomputed here.
- **The assistant** has both kinds with guidance; the approver reads the parts in order, that nobody gets a right, and that old records count too. Both kinds are closed in the real sign-in.
- **Controls:** all 12 texts stand exactly once and every test they name exists.

## For the join
- **Numbers taken three times:** page readers 227 and 228 here and in SMALL-GAPS-271 (`LINKED_VIEW`, `ORDERED_COST`), 228 in BUDGET-CHARTS-1 (`REPORT_CHART`; its 227 is an operation reader). Shards 488 and 489 also clash with both.
- **`surface-composition.ts`: this lane does not touch it.** SHOP-STOCK-1 and SMALL-GAPS-271 change different places in it.
- **SMALL-GAPS-271, views by a linked record:** the page's own check does not know `views[].linked`. `needsWithheldName`, which cards and lists both call, should refuse it; add one test with such a view on a first page. Both lanes add to the lists in `role-reads.ts`: keep both.
- **BUDGET-CHARTS-1:** a report stands on the page as a link, so a chart shows nothing there. Textual conflicts in `projections.ts`, `patch.ts`, `render.ts`, `targets.ts`, `shared.ts`, the pins and the part pairs: keep all sides, then work the pins out again.
- **SHOP-STOCK-1:** conflicts in `app-server.ts` and `surface-runtime.ts` are imports and routes beside each other.
- `scripts/new-change-kind.mjs` anchors on the last kind in the list, and the control `first-page-closed-in-sign-in` on `'declareDue'` followed by `'declareLifecycle'`: check both after the join.
