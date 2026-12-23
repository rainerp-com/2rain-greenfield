Verdict: ACCEPT
1a85efae52664cf63be6fc88231ce58191cf8e99

Round 3. Read: the six commits since 8373b8eec and the merge 91e64089a. Own checks: scripts over the packet's pure functions in a folder of my own. No database.

## Blocking defects
None found. B5 and B6 of round 2 are closed.

## What was checked
- **B5 closed.** An item not kept in stock carries `fromStock: false`; what is owed is what has not come. Order form, record page, order page and write never call it "covered" or "free stock". The test covers all of these.
- **B6 closed.** 120,000 random forms against a plain count of my own with simulated writes: no false question, none missed, no wrong sum, no refusal after the yes. "Partly saved" is said where some of it was saved.
- **Part 2.** 16,000 random histories of 14 steps (receive, take, put back, send back, take in again, lower, raise, cancel, reopen, close, let go; two records, several orders on one item): held never above on hand or need, nothing held for a cancelled record, "still to order" always equal to my own count, no send-back refused that the line's own holds allow. The hold arithmetic there is my port of the plan code, not its SQL.
- **Cost once.** The check runs in the review and again under the bill's lock. An outside service, a second part of the same item without the order line, and a price difference pass.
- **Locks.** Receipt, send back, take in again, slip, put back, exchange and header edit all take stock locks first, then documents, records, items, holds. No cycle found by reading.
- **SQL.** 0255 has only new functions and one trigger; no function is restated; no new grant.
- **Merge 91e64089a.** Both sides kept everywhere, all rollback questions there.
- **Costs on pages.** No page of this packet shows a cost or price; the refusal of a bill names no amount.

## Non-blocking notes
a. A hold can go down although parts of the same order lie free. Need 3, 2 taken from the shelf first, 3 arrive (1 held, 2 free), 1 goes back: the hold goes to 0 while 2 stay free. Pages stay true. Say so, or lower free goods first.
b. The cost check also runs for customer invoices and credits, where "a second time" is untrue; it can block a supplier credit meant to undo a double cost. Loud. Better: ask only for payable debit lines.
c. A freight line of 4.00 that names both the job and the job's own order line is refused. Loud, but the words offer only "take the job off"; add "or take the order line off".
d. Roads round the cost check, to list as limits: a bill line typed without the order or arrival line; a bill that names the order only in its header; a bill issued before the order line got its "For"; a bill issued while takes are not costed or not switched on; a journal.
e. An item not kept in stock, bought and billed but never received: once its order is closed the job says "3 still to order" again. Say that such an item is received like goods.
f. Who may not read returns to the supplier sees "not shown to you" for the whole "ordered for" panel, even when nothing went back.
g. An order line whose "For" is moved after arrival: sending back is refused as reserved. Loud.
h. `verifyLineStockHoldRelief` finds the rest by line only; one line held at two places would refuse. Loud, rare.
i. No test or control for: free stock taken by another job before the held part goes back (need 3, 5 arrive, 2 taken by another, 1 back); the cost check under the lock alone (one control removes both halves); the two added read rights in `coverReads`.

## Controls
32 in all. Every one of the 1,705 entries whose file this packet or its merge changed finds its original text exactly once. The 10 new ones and the re-pointed `hold-relief-credit` read as genuine. None was run by me.

## Join notes for BATCH-260 (read at 3fff3a164)
Merges silently wrong:
1. **Migration.** `0255_arrival_holds_rollback.sql` and 259's `0255_daily_items.sql` merge without a conflict. Give it the next free number above 0259; RETURN-CREDIT-1 (0259) and FREIGHT-COST-1 (0257) need new numbers too. Move with it: controls `rollback-strands-arrivals` and `rollback-counts-every-hold`, the comments in `line-stock-hold.ts` and `customization-service.ts`, tests, snapshot, record.
2. **Reader 164** (`packages/canonical-model/src/line-stock.ts:57`) merges cleanly, but 260's tip already has 173 (ONE-DOOR-1). It must stand above the highest of every family at the time of joining. RETURN-CREDIT-1 also claims 173 and 174.
BATCH-260-NOTES.md says the rule in its general READERS paragraph; its section on this packet names neither the migration nor the reader. Add both there.

Text conflicts in a trial merge: ci.yml, pilot-composition-root, component-registry, surface-runtime, package.json, ai-draft-kinds, booked-stock-read, composed-application-runtime, run-matrix.sh, expected-red-live-target test, reachability-producers.
- `booked-stock-read.ts`: keep `places`, `placesOf`, `BookedPlace` on 260's `readsOf` and `heldOf`, as the notes say.
- `customization-service.ts`: keep both refusal codes and all rollback questions. The note is right.

Tests to add at the join:
- BOOKED-NUMBER-1 (`reservation_stock_keep`): a booked item, 3 arrive for the job, 1 goes back. Works by reading.
- MERGE-RECORDS-1: a part with a live hold or an open order line for a job; add `lineStock.host.orderedOn` and the "For" link to the closed list in `test/unit/merge-points-at.test.ts`.
- FREIGHT-COST-1: freight on an arrival held for a job reaches the job once. A freight bill line that links the arrival's LINE and names the job is refused by the cost check (note c).
- RETURN-CREDIT-1, INVOICE-WORDS-1: customer invoices and credits also pass through the cost check (note b).
- COST-HIDDEN-1 and SERVICE-DUE-1: nothing found beyond numbers.
- Shards 269 to 272: 260 already uses 268 and 269; repack with the script.

## What the record must say
- Part 2 in numbers: what sending back and taking in again do to the hold and to "still to order"; its 5 new controls and `hold-relief-credit`; the files `part-for-record-sent-back` (6 cases) and the larger `-cost`.
- The cost refusal and its limits (note d). The last line of "Follow-ups" about a hand-typed bill is out of date.
- Notes a, b, c, e and f.
- Migration 0255, not 0248; that number and reader 164 are provisional. 32 controls. SUPPLIER-CREDIT-1 is built, so "For the join" is out of date.
- Real gate counts at the final SHA, the claim block's head and changed paths, line 4 `CI tier: pending full`.

## Not verified
- No PostgreSQL, browser, typecheck, unit file or control was run. Locks and races are judged by reading.
- The lane's last gates and its speed figures.
- The joined tree was not built: trial merges show text conflicts only. Of RETURN-CREDIT-1, FREIGHT-COST-1 and INVOICE-WORDS-1 mainly the records were read, not all code; SERVICE-DUE-1 not in detail.
- UNIT-EXCHANGE-1's joined posting: only the loop was read.
