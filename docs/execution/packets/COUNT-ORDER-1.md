# COUNT-ORDER-1: two counts of one shelf never take the same piece off twice

Status: CODE FINAL, 29 December 2026; waits for its one independent read (stock is critical)
CI tier: pull request
Branch `packet/COUNT-ORDER-1` from `packet/BATCH-287` e25434153.

**Grants: none. Migration: none** (so no number to renumber). No new table, page, button, setting or kind of change.
**RULE ZERO. Which blocks make this, and can a company build the same without us?** It is a rule of the stock engine, not something to build: it holds for every count the engine posts, and what is said late holds for every document that moves stock, also of a type a company made (`count-order.test.ts` uses a made-up slip that no code names). `later-count.ts` names no type and no field: the engine hands it where counts are kept, and reads its own queries from that same description now. `new-document-names.ts` is green.

## The fault, seen red on the code before
20 expected, 19 found on Monday and on Tuesday, both read when 20 were expected. Tuesday posted first, then Monday.

| Where | Before | Now |
|---|---|---|
| not in the books: one item, boxes, several items, lots, two jobs beside each other | **18 stand for 19, nobody is told** | 19; Monday is refused and Tuesday named |
| in the books | refused already, as "stock moved here", without naming why | refused, the later count named |
| serial numbers, also a unit that is booked by its name | refused as "stock below zero" | refused, the later count named |
| two places | right: two shelves | the same |
| **a count taken back under a later one, in the books too** | **20 stand for 19, nobody is told** | refused: take the later one back first |

## What it does
- **Refused:** a count or a correction with a difference, when a later count of the same company, item, place and lot or serial is posted and was not taken back. Later is by the moment it was counted. Asked in the posting's transaction, under the stock locks both counts take, so of two at once the second one sees the first.
- **Passes:** a line without a difference (decided: it changes nothing). One line with a difference is enough to refuse the whole count, and only the lines in the way are named.
- **Taking a count back** is refused while a later one stands that was counted after this one was *posted*: that one has it in its figures. A count that the old fault posted behind a later one can therefore still be taken back, which is how it is put right.
- **What a person reads**, before the yes and again at Post: "This was counted again later, and that count is posted: line 1, Part 1 (PART-1), by count CNT-000002 of 29 December 2026, 06:33. Posting this one too would book the same difference twice. Nothing was posted and stock did not change. Put this count away with Cancel count. If something is still wrong, count again or write an adjustment." Number and moment only to who may read that count; others read "a later count you cannot open".
- **At which Review:** the step Review sets the moment of a count to now, so nothing can be later than it there. It is told in the review of Post, and for taking back at the step Review too.
- **Written down late** (a receipt, take, put-back, return, adjustment or transfer dated before a posted count): not refused. Its review adds one sentence: "Counted later than the moment of this document: Part 1 (PART-1) at Main on 29 December 2026, 06:33 (count CNT-000002); the stock there will differ from what was counted." At most three are named, then "and 2 more products". An adjustment or transfer outside the books had no review before Post; it has one now, only when there is this to say.

## What it costs
The look-up goes through the index on the item of the count lines, not through the movements. Measured here with 10,000 movements of the item, 10,000 counts of another and 500 of its own, median of 60:

| Asked for one item | ms |
|---|---|
| dated now, the daily case | 1.5 |
| dated a week ago | 2.4 |
| older than all its 500 counts | 4.5 |
| worst: 10,000 counts of this one item, all later | 33 |

A receipt, take or adjustment pays it once, at its review, and nothing at Post. A count pays it at its review and at Post.

## Decisions, one line each
- By the moment in the count's own record, not of its movement: in the books a movement is dated the day of the press.
- An older kernel test had the fault written into it (4 counted at 12:30, then 2 counted at 12:00, 6 on hand). What it claims, that something dated later does not make a count stale, stays and is shown with a stock document in place of the later count; its control is unchanged. The refusal has a test of its own beside it.
- `b270-post-refusal-lost` (BATCH-270) quoted a line that says more now: it quotes the new one, run red and restored.

## Left, one line each
- **The list "counts posted after a later one":** no engine offers counts as a source yet, and a list cannot compare a count with another one. It needs an entry in `engine-sources.ts`; no page was made. What stands already is not changed.
- **For the join with BULK-1:** its job orders counts within one job; two jobs in the wrong order are now refused here with the later count named. Its own test of twenty counts goes in the order of the days, so there the later ones still say "review the count again".
- The built-in receipt and shipment have no such sentence: they go away with BUILT-IN-OUT-1.
- A company cannot make a count type of its own today: no document it builds can count (`inventory-document-posting.ts` knows issue, return, receive, send back, take back, transfer). When it can, it goes through the same `#post`.
- A person whose counts are reviewed by an app server with a clock behind another's could be told wrong by that difference; both moments come from the server, as before.

## Tests, on PostgreSQL 16 through the released operations
- New: `count-order` 13 (the example, three counts in every order, a take between, places and boxes, several items, taken back, two jobs, lots, serials, another company, written down late with and without the right), `count-order-books` 4 (the same to the cent, books balanced after each). Added: one in `count-books-units` (a unit), one in `inventory-stock-count` (the kernel alone).
- Whole files, all green on the final code: `inventory-stock-count` 17, `inventory-stock-counts` 6, `inventory-stock-counts-posted` 6, `count-books` 16, `-costs` 6, `-scrap` 6, `-together` 8, `-units` 5, `opening-stock` 13, `transfer-in-books` 7, `document-stock-valued` 3, `batch-271-waiting` 5, `stock-speed-answers` 4, `lot-expiry-arrival` 13, `lot-buttons` 6, `shop-stock-ship` 9, `owner-clicks-count-books` 1 and `move-in-clicks` 1 (clicked); of `inventory-documents` the test of posting. (The runner counts a file's outer test too.)
- **Red here and on e25434153 alike, so not from this packet:** `inventory-backup-restore` ("the movement fact table must carry the calendar-reading business-period check"). For the orchestrator: is it green on GitHub?
- Unit and architecture files that touch it: 158, of which one fails here because it needs a real Docker (`matrix lock and legacy-process waits`). Types of the whole project, eslint, prettier, boundaries, `regen-shared --check`, controls validated.
- **Controls** (`COUNT-ORDER-1.expected-red.json`), seven, each run red and restored with the runner on the final text: `count-order-unchecked`, `-wrong-way`, `-taken-back-stands`, `-under-a-later`, `-other-lot`, `-unread-told`, `-other-company`.
- **Not run:** the full suites (GitHub's), `check-records.sh` (this clone has no older history), other controls on the files touched, clicks in a browser for the new sentence. The shard numbers 817 and 826 are provisional.

## Test it yourself
1. A company without stock accounting, 20 of an item in one place. Stock counts, New, Start, enter 19, Review. Do the same again.
2. Post the second: 19. Press Post on the first: it is refused and names the second. Stock stays 19. Cancel it.
3. Write a stock adjustment dated yesterday for the same item and place, and press Post: the review says the place was counted later.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"COUNT-ORDER-1","base":"e254341536cb194aa53cf30f6fa241b9d2298109","head":"607594dbbc3c1be4250d4f34aa49fd17cde09a1d","changedPaths":[".github/workflows/ci.yml","apps/web/src/refusal-words.ts","packages/postgres-provider/src/document-stock-executor.ts","packages/postgres-provider/src/inventory-posting-capability-executor.ts","packages/postgres-provider/src/inventory-posting-error.ts","packages/postgres-provider/src/inventory-posting-service.ts","packages/postgres-provider/src/later-count.ts","test/evidence/BATCH-270.expected-red.json","test/evidence/COUNT-ORDER-1.expected-red.json","test/helpers/count-books-world.ts","test/helpers/count-order-world.ts","test/postgres/count-books-units.test.ts","test/postgres/count-order-books.test.ts","test/postgres/count-order.test.ts","test/postgres/inventory-stock-count.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/later-count.ts","name":"countedAfter"},{"path":"packages/postgres-provider/src/later-count.ts","name":"settledLater"},{"path":"packages/postgres-provider/src/later-count.ts","name":"countedLaterRefusal"},{"path":"packages/postgres-provider/src/later-count.ts","name":"countedLaterWords"},{"path":"packages/postgres-provider/src/inventory-posting-service.ts","name":"postedCountsOf"}]}
```
