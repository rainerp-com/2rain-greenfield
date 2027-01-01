Each of your companies follows an item in its own way, and from a day on. Nothing changes for you today.
Example: Noor sells Rose candle in Tidewater and in Harbour. Tidewater begins to follow it by batch on Monday. Harbour goes on counting and is never asked for a batch.
On Monday four candles are still out from Friday. When one comes back, the form asks from which batch it is. Nobody knows? She writes "Batch not known".
She finds a paper of Friday. The app does not take it for Friday any more. It says: date it Monday, give its number, and write the real day in its note.
When she stops to follow the candle it is the same: the days before are closed, and what comes back has no number.
You have to decide nothing. No button offers a beginning or an end yet.

# PARTS-2-FOLLOWED: how an item is followed, for each company (slice 4a)

Status: BUILT, code final. Opens: nothing.
CI tier: pull request
Branch `packet/PARTS-2-FOLLOWED` from `packet/BATCH-304` cdc865f746, with `packet/PARTS-2-ROWS` merged. **Critical: stock, company separation, a migration** (`0531_item_followed.sql`, provisional, behind ROWS' 0498). An independent read is owed.
**RULE ZERO.** No block, page or type is added. The stock engine asks a question ("how is this followed?"); which part answers it stands in the rows. The proof uses two made-up parts, a type an owner built, two own companies.

## What is new
- `item-followed.ts` is the one place that answers: `itemFollowed(client, storage, company, items, day?)`, one statement for a whole page. An item nobody answered for is an error, never "counted". `itemTrackingMode` and `modeOf` are gone; `modes` takes a company, so the type check found the rest.
- **The kernel** asks behind the lock of the item's row. It refuses a day before the newest row, a beginning or an end (`INVENTORY_FOLLOWED_LATER`, with the day to use), and a posting that took its moment before that row ("try it again"). History and "a serial is here once" count since that row, for that company.
- **What comes back** across a start names a number, across an end it has none; everywhere else it is what went. Slips: the form of "Put back" asks. Booked units: the number their own record has now. The number is kept in `stock_back_numbers` until the return is posted, because the design of a return has no box for it.
- **The carry-over** (`stock_followed_carry`) runs in every switch behind `partsGoLive` and does its work once: in the go-live that first gives parts with the answer to `stock.followed`. Each company of 0244 and each item with something in its box gets its row, and the mark, in one transaction. Until then the box answers, for everybody. 0244 keeps its table with the signed sentence. `stock_tracking_enable` waits for a switch under way; after the mark it writes the rows of its company itself.
- **The box "Tracking"** is written by whoever begins or ends, in the same transaction, with the strictest way any company follows the item. So lists, filters, reports, own code and the assistant tell today's word, and no query is changed.

## For the owner: the list
One table, append-only, read by no login: `stock_back_numbers`. New functions: `stock_back_number_set`, `stock_back_numbers`, `stock_lines_moved`, `stock_followed_parts`, `stock_followed_rows`, `stock_followed_carried`, `stock_followed_carry`, `stock_followed_told` (a trigger), `stock_companies_mine`. Changed: `stock_tracking_enabled`, `stock_tracking_enabled_anywhere`, `stock_tracking_companies`, `stock_tracking_enable`, `unit_place_now` (0346 read the box, against what both reads say). No role, right or login is added.

## Decided here
- The box tells one word for all companies, though they may differ: a query per person would touch every list. The page of the item says so when the person's own companies differ. **A reader may want it otherwise.**
- A company that turns it on after the carry-over follows what never moved there. What has moved there stays counted (RESTATE-1).
- A go-live that would lose a way of following is refused (`part.followedOtherwise`).

## Found on the way
- **A reader nobody had named:** Review of a count asked for a number because old movements had one. After an end no count could have been reviewed. It asks the company now.
- A serial that was a batch before counted as "here twice".

## Checked
All in the cloud, by hand; no GitHub run.
- **PostgreSQL, green.** On the final code with ROWS' last commit: `item-followed-day` 9, `-back` 1, `-booked` 1, `stock-tracking` 18, `part-rows` 12, `part-go-live` 11, `standing-authority` 15. On earlier commits of this branch: 46 more files on tracking, slips, returns, bookings, counts, moves, merges and the shop; not run again since.
- `pick-sheet-lots` is red, and red with the same error on the base. About 260 files name something touched here; the rest is **not run** and is for the full run.
- **Controls:** six new, and the six older ones that name changed lines: each red for its own reason, then restored.
- **Cost,** 100 times each, against the base, before the last merge: post a last pair 99.01 ms (99.04), post a batch 102.54 (102.32), the list 29.08 (29.24). The list sends the same 81 statements. **A posting sends one statement more** (173 against 172): the kernel asks who follows the item. That is not "the same statements", as the order wished.
- Both type checks, eslint, prettier, `regen-shared --check`, the shards and `check-expected-red.sh`: clean. 26 unit files touched: green.
- `test/architecture`, all 65 files: four are red, with the same tests red on the base in this place, which has no Docker and a short history: `ci-checkout`, `dependency-boundaries`, `repository-hygiene`, `test-lock-observability`.

## Left for others, and limits
- RESTATE-1: the restating itself, also of what is booked or held, and must 3. The tests write such goods over by hand.
- **Whoever offers a beginning:** a limit a customer made that counts items by "Tracking" is not asked when a beginning changes that box. Ask it there, or refuse such a limit (`record-table-writes.test.ts` names it as open).
- MOVES: the two numbers of a line; it can ask `itemFollowed` for each company.
- A slip that goes back only whole, goods sent back to a supplier and taken in again, and "Take back all that one press made" cannot say a number across a start: refused with the reason. An adjustment by hand is the way out. Nobody can come there before a beginning is offered.
- `packet/STOCK-ADD-1` has `stock-correct-step.ts` with the old call: at the join the type check names it.
