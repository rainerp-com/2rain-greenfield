# SMALL-FIXES-1: four small faults that stood open

Status: CODE FINAL
CI tier: pull request
Branch `packet/SMALL-FIXES-1` from `c110f6b0bc` (BATCH-296). No migration, function, right, login, table, page, setting or package. Nothing is opened.
**RULE ZERO. Which blocks make this?** None is added. The form with rows to tick, the menus of buttons and the lists of a source are the general ones a company already uses in Customize; no type, trade or page is named.

## In plain words
1. A page that reads many things at once no longer waits without end behind a long save of the same person, where the reading has a time limit. It stops in time and says so.
2. A robot or an AI employee that holds every right of a person still cannot book a row, undo it, read of it or look at a rule in a person's place. This was so already; now a test proves it.
3. A form with more than 500 rows to tick says "The first 500 of 620 stand here", also where no other number can be written. It then adds that the others cannot be ticked on that form.
4. Opening one menu closes the other.

## What changed
1. `request-context.ts`: `ReadSnapshot` sets the time that is left (`requestDeadline`, the deadline of whoever opened it, or `within`) for its opening and its end, as it did for each read. It goes in one message with BEGIN, so no page makes a statement more. `withManyReads` takes `within`; the reader of source lists hands it what is left of its five seconds (`engine-source-list.ts`, `serving-gateways.ts`). A question about rights that the database ends for lack of time is told as `SOURCE_LIST_TOO_MANY`, not as a fault.
2. `row-make-walls.test.ts` only. One real make, asked for again word for word in a transaction that is thrown away: as the person who made it all four calls go through; made a robot of a schedule or an AI employee, with nothing else changed, all four are refused or empty.
3. `step-button.ts`: the sentence no longer hangs on the box for another number.
4. `surface-client.ts`: a menu of buttons or the account's menu closes the others when it opens, never the one it stands in or one inside it. Other folds of a page stay as they are. Without a script the menus work as before.

## Controls (`test/evidence/SMALL-FIXES-1.expected-red.json`, 10), each run red and restored here
`sf1-snapshot-opens-without-limit`, `sf1-snapshot-ends-without-limit`, `sf1-many-reads-hand-no-time`, `sf1-rights-asked-without-time`, `sf1-robot-keeps-a-make`, `sf1-robot-undoes-a-make`, `sf1-robot-reads-makes`, `sf1-robot-looks-at-a-rule`, `sf1-first-rows-as-if-all`, `sf1-menus-stay-open`. The older `b281-lines-read-again` names its text as it stands now, and was run red again.

## Gates (this sandbox: PostgreSQL 16, Node 22.22.2, the machine's Chromium)
- PostgreSQL: `read-snapshot` 3, `staff-signin` 10, `row-make-walls` 6, `current-policy` and two unit files 12, `generate-pool` with `report-read-only` 11, `source-lists` 13, `source-list-clicks` 6, `batch-272-menu` 7, `standing-authority` 15, `own-buttons-clicks` 3; none failed.
- The budgets are not raised: `own-pages-speed` 286 and 158 statements as before (a first form cost 8 more, and is gone), `record-parts-budget` green.
- `ask-from-list`, `step-deadline`, `find-and-notice`, `request-work-meter`, both browser files: green. `surface-data-binding` 179; its page golden is written anew and differs by the script's eleven new lines alone.
- Both type checks (the PostgreSQL one needs 5.4 GB, here as on the base), eslint, prettier, `regen-shared --check`, `expected-red validate` (9,403): clean.
- Red here and on the base alike: `repository-hygiene`, "matrix lock and legacy-process waits fail busy at their bounded deadline".
- Not run: the whole suites.

## Said after the read (ACCEPT at 415197a5b3, no must)
- **Other reads wait differently too**, because the limit goes by the time of the request for every snapshot. Longer: the opening and the end of a file's request may take up to its 30 s, of daily work up to its 60 s, where the login's 10 s held before. Its reads did so already. Shorter: a report has 2 s for a statement, now for its end as well; behind a save of the same person it then answers that it asked for too much, and pressing again helps.
- The limit holds for each statement, not for all of them together: a reading ends for certain, but may take longer than its five seconds in all.
- `SOURCE_LIST_TOO_MANY` speaks of too much to work out, also where somebody only waited for their own save.
- Added after it: this part, and one case in `current-policy.test.ts` (reads made again after a right changed keep to the same time). No line of the program.

## Not covered
- Copying a record and moving stock by a document also read many things together. Where their request has no time limit they hand none, and only the limit of the login holds (10 s in the real sign-in).
- That `serving-gateways.ts` passes the time on is read, not tested by itself: the tests hold both ends of it.
- The wait for a free connection is not part of this limit.
- `standing-authority.test.ts` keeps its four calls that anybody would be refused; it only lists the questions. The proof is in `row-make-walls`.

## Test it yourself
Open a record with a menu of its own buttons and "More": open one, then the other; only one stands open. Or run `node --import tsx --test test/integration/reference-picker-start-browser.test.ts`.
