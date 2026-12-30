Verdict: ACCEPT
043d19e087956e66a64ef48863ba1a6106f7261f

Read with git only; nothing was run. Both slices, against main b4d5630f7b. No musts. RULE ZERO holds: any saved list, any type of a company, any press whose door asks; no line knows a page, a list or a type by name.

## The four musts of the design read, in the code
1. **Every door asks or is not offered: cured.** Moves are asked in the one state writer (`requireConditionsMet`), the ledger and everything behind the common door in `executeIdempotentAcceptedMutation`, stock, bookings, clocks and the work log by `settlePress` in their own transaction, a booking as a step of another press by `settlePart`. Answers by a link are refused by `readyPressRefusal`; a signature moves no record, and the moves the online card makes are the system's own, which the check of machines refuses. Where nobody can ask, the press is refused. The doors test fails on a new file that keeps a receipt.
2. **A list that leaves rows out: cured.** `sourceRefusal` refuses each way, when it is put there and again at the press. What is only found while reading (`partly`, `untold`, `unread`, `more`, `reaches`) says "you may not see all of it" and never "empty".
3. **Going past: cured.** The reason comes with the invocation of a page only, never in the input of an engine. It is in the digest of the yes and of the form's key. `ready_before_keep` wants an invocation that succeeded in this very transaction, by this person, on a page.
4. **"Rows that name this record": cured**, by `linkId`. The test has two firings, one held and one not.

## Looked at because it would cost most
- **The wall at commit** goes by the invocation. If there were none it would find nothing to check, but the ledger's own check at commit (`ledger_grant_receipt`, 0074) refuses a close without a succeeded invocation of the same press. Together they hold. The wall also wants the same company, the same day and the same transaction.
- **The same press twice:** `askAhead` looks for the earlier receipt by the name of the press; stock, bookings, clocks, rates and the work log all keep theirs there. A repeat gets its first answer, also when the list has new rows by then.
- **Two people:** the close reads after it holds the company's row, at READ COMMITTED; the fingerprint covers revision, version and values. Tested with two connections.
- **What is told:** who may not see the whole list learns neither a row nor a number. An automation's log holds only the name of the list.
- **Controls:** eight, each red for the reason it names.

## Shoulds
1. **Five seconds is not yet the total.** `onThePress` sets `statement_timeout` once per list to what is left, but one list takes several statements (rights, policy, rows), and each gets all of it. One slow list can hold the company's row for a few times five seconds. Cure: set what is left before each statement, or end the reading at `asking.until`. Your ruling said five in total.
2. **The record leaves out presses that are offered:** posting a journal (`general_ledger`, "Post" of a draft), the recognition run and its undo. They go through the common door and are asked there, but no test of their own proves it, which is the very reason the record gives for not offering invoices and bills. One test of posting a journal, and a line in the table.
3. **Say the same limit for moves as for the close.** "Finish" waits for the open tasks of a job. A task somebody adds in the same moment, after the list was read, does not hold it back: adding it does not wait for the job's row. As with every condition of a move today, but the record says it only for drafts in a closed month.
4. **The doors test does not look for SQL that moves a stage** without keeping a receipt. The design read asked for both. Today the check of machines catches these moves; a later one would not fail the test.

## The owner's list, from the migration
No new login, no new right, no table opened to anyone. The two functions are named rightly. **Add:**
- Two new tables no login reaches directly: `ready_before_answers` (what was asked at a press, and the reasons; never changed, never deleted) and `ready_before_boundaries` (which press closes what).
- Closing the books has one more check at commit (`boundary_lock_events_ready`): a close whose lists were not asked is refused by the database. Without a check in the design, closing works as today.

## At the join
- **The number 293 is taken more than once:** `READY_BEFORE_OPERATION_READER` here and `AMOUNT_MATCHING_OPERATION_READER` in BANK-MATCH-1; earlier reviews name 293 for BOOKS-PARTS-1, CHOICE-MEMORY-1 and PAY-FILE-1 too. The join gives each its own, and what is pinned on it moves with it.
- 0408 is taken on about a dozen other branches (among them CURRENCY-1's `home_currency`); the join renumbers.
- BANK-MATCH-1 writes the source of "Not matched with the bank" anew, and the close waits for it here. Run `ready-before.test.ts` again after both are together.
- A later migration that closes anything through `boundary_lock_events` must add its row to `ready_before_boundaries`, otherwise its close is refused. That is meant so (LOCK-PARTS-1).
