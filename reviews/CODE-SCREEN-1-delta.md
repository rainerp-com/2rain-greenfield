Verdict: ACCEPT
814abbad5c93a27e6b7870370e8dfb46208af072

Read of the difference b4753ea90..814abbad5 of CODE-SCREEN-1, after REVISE 3 (9cc302629). Git reads only: no test, typecheck or browser was run by me; the gates in the record are the lane's own statement.

**The branch has moved on.** 814abbad5 is not the tip: 9a33d47e49 merges contract(COMPANY-CODE) 3 (4822df984) with much joining by hand, and 61e1c7f6f1 moves three older controls. ACCEPT is for 814abbad5. Of 9a33d47e49 I read the hand-made joins in `packages/` and `apps/`, not what CODE-READ-1 brings, and found nothing that blocks. Points 3 and 6 of BATCH-284-NOTES and the one shared place are met only there: the join takes the tip, not 814abbad5.

## Blocking
None.

## The three points

| Point | Cure in the code | Test that fails without it |
|---|---|---|
| 1. A hidden link told as a name | `apps/web/src/drawings.ts:201`: the constant `NOT_VISIBLE_TO_YOU` is "not shown"; without a word for it the person gets the table | `drawing-frame.test.ts`, with the very pair the reader gives, with and without `hidden`; `drawing-rights.test.ts` (a visit to somebody else's job); control `drawing-hidden-link` |
| 2. A drawing stops an upgrade or a release | Whether it fits, and whether the view has another, is asked in `drawing-draft.ts`, called by the one drafting path (`customization-service.ts:3702`). Applying copies. `draws` and `arranged` bind nothing in `upgrade-replay.ts`. `releaseLogicBlockIssues` leaves drawings out; approval still proves new and changed ones (`changedLogicBlockIssues`) | `drawing-upgrade.test.ts`: a first view, a column gone, a list gone, a renamed field: each goes through, another change of the company is there, the same bytes twice, idle with its reason; a style that is gone stops the drawing and no release |
| 3. One failed look takes every list down | `drawingOfView` (`drawings.ts:84`) on the list page and the first page: any failure is "no drawing", the log gets the list and the kind of error. The day is read in the server, of drawings alone | `drawing-upgrade.test.ts` (the text with the zero character; a look that throws; nothing of a record in the log); `drawing-rights.test.ts` takes a database table away and the list stands |

## The questions
- **Points 32, 35, 37.** Kept. The columns of a list nobody arranged stand in the change; columns an author sends along are thrown away and made anew at drafting. A list that has its columns by now keeps its own.
- **Contract 3.** At 814abbad5 the rule stands in two places of its own; at 9a33d47e49 `draws` is one word in `GIVES_WAY_PARTS` and only `arranged` is the lane's own, as ruled. No second place is left.
- **What a drawing can do.** Show and link, nothing else. No part takes typing or a press but a link; a link is a record of the handed rows. Nothing loads from outside, no script. It can still draw something that LOOKS like a button "Approve"; a press opens a record's page, and the platform's line above and below says it is no approval. It cannot lie over what is ours. The difference makes the lists narrower, never wider.
- **What is not shown** (36, 42, 43, 46). The program gets `null` and the mark, so it has nothing to sum, colour or measure. The order of the rows and their number are the list's own. A list sorted or narrowed by a hidden name is not read at all.
- **Anything new opened?** No. `arranged` is written by the server alone; it adds columns to a list only from fields its query already reads.

## Filed
- One rare way to stop an upgrade is left: `declareArranged` copies a column with `format: 'date'`. If a later version of ours makes that field another kind, the compiler refuses the list ("a date column reads a date or date-time field"), and with it the upgrade. Leave a column out whose format no longer goes with its field, as is done for a field that is gone.
- The new limits count each number: `calc(900 * 900)` rows or columns pass. It freezes only the tab of who looks. Refuse `calc` where a count stands.
- `changeDays` reads the whole text of every approved drawing change, once a release and server. Fine now; many versions make it slow.
- The log line names only the kind of error ("error"); the database's code would help and holds no value of a record.
- Amounts: the program gets a number without its currency, and may add up two currencies. The list shows it the same way, so nothing is told; see 4 below.
- A name at 814abbad5 may hold a quotation mark; refused at the tip, with a test.
- The record still says `CI tier: pending full` and contract 2, also at the tip: `pull request` (point 40) and contract 3.

## For the join
1. Take 61e1c7f6f1 or later. Run again on the joined code: the lane's unit files, `drawing-rights`, `drawing-clicks`, `drawing-over-query`, and all 11 controls.
2. `givesWay`: the merged text (4822df984) does NOT yet look at `uses`. CODE-READ-1 has the ruled one since (3823d77c25: false for a program with `uses`). Take that text with `['looksUp', 'draws']`. For a drawing it changes nothing: `uses` beside `draws` is refused.
3. The query's mark stands inside the frame, above and below the picture (`drawing-over-query.test.ts`). The page around the frame does not say it; one family of sentences with SMART-LIST-1 (point 46).
4. A drawing over a query or an engine's list: a hidden currency or unit hides its amount for the drawing too (point 43). One test, in the shared place.
5. More than 100 rows of a query are read in several pages: prove that the query runs once for the frame, not once a page.
6. A link of an engine's row is written from the row's own record column (`recordOfSourceRow`). Prove that a row whose record is hidden from the person gives no link: its ID would stand in the address.
7. `ci.yml` and `reachability-producers.ts` were joined by hand: make them anew with the generator, do not merge them.
8. Before the real sign-in opens: point 38, a page that reads itself again keeps no sign-in alive.
