Verdict: ACCEPT
6024a0b53474d258bb42fb6e800af5fa061c614e

No musts. The three merges, the commits after them and the small cures hold. Read with git only; nothing was run, so "green" is the lane's word.

## Musts
None.

## Shoulds
1. **The join's stock test asks one place at a time.** `test/postgres/stock-hold-free.test.ts` says "asked once for all places", but a job asks through `freeAt`, which is the same question for one shelf. Many shelves in one question come only from `planLineStockSentBack` (`line-stock-hold.ts:2479`), `wouldServe` and `planGivingWay` (`waiting-stock.ts:369`, `708`). By reading they are right (answer 1). Add when somebody is next in these files: two shelves in one posting, one of them held, and one with a held number. Not a reason to run again now.
2. **The menu's memory does not know the company somebody works in.** Which own pages stand in the menu follows the roles in the company chosen last (`ownPagesInMenu`, `surface-runtime.ts:21936`), but the memory is kept by the company of the page (`menu-count.ts`, `#for`). On a page that belongs to no company that is empty. Whoever changes company and opens two such pages within 20 seconds can be sent the number of an own page of the company before. It stands beside nothing, for that page is not in the menu, and it is a number this person may read. Cure: put the company chosen last into the key.
3. **Six bytes of room at most in the assistant's first call.** It was 4 over, and 10 were taken out. The record says that the next kind will not fit. That has to be somebody's task before batch 293, not a surprise in it.
4. **One line in the map of the posting kernel.** The new row of `posting-kernel-guarantees.md` says that "free" has one answer, `freeAtAll`; it should add "less what is held", as the code now does. With the next change of that file.

## Answers

### 1. Stock
- **What is held is off what is free, for one place and for many.** `freeAtAll` (`line-stock-hold.ts:1089`) asks `heldOffFree` once with all its shelves (1130) and takes the answer off each shelf by its own item and place (1141). `freeAt` (1072) is that same function with one shelf, so no second answer exists. A held place gives 0, also when it lies inside a held one; a held number gives only what no reservation of that very number keeps; a shelf asked twice is counted once (`SELECT DISTINCT`, `held-stock.ts`, `heldOfNumbers`). The number is the one 291 gave: on hand, less reservations, less held.
- **Companies apart.** Balance, reservations, holds and movements of numbers are each asked with the company.
- **The end of `enforceNegativeStock`** (`inventory-posting-service.ts:7031`). 291's check stands line for line as on main, after the last refusal and inside `if (heldOf)`. `heldOf` is empty only where the release has no reservations at all, which is where 291 skipped it too. No `continue` stands between; the only one in that part belongs to the inner loop over numbers. All stocks are walked, also over 500, in parts.
- **`holds` and `reservations` are not confused.** `reservations` is only the binding of the reservations (7070 to 7075); `holds` is only the parameter that `refuseHeldStock` gave (3143, passed on at 3178). The control of HOLDS-HOME-1 has the new name.
- **Two at once.** Same order as in 291: stock keys, records, items and places, reservations for the plan, then the company's holds shared (`stock_hold_check`), then the judgement. Whoever holds or releases takes that lock alone, and no item or place after it. Reservations are now locked for all stocks at once by record, ascending; all who do so hold the stock keys first.

### 2. Migration 0420
- It is the piece's file, byte for byte, under a new number. It states four functions whole. I compared each with its last text before: `stock_movement_complete`, `stock_finish_difference`, `stock_finish_legacy` with 0413, `stock_finish_company_move` with 0384. Only the lines of the piece differ. 0414 to 0419 state none of them; 0414 only looks whether the trigger of `stock_movement_complete` stands on the table, and it does. No line of 290 or 291 is lost.
- **Every way of writing a movement.** I looked for every insert into the two tables in all migrations. 0414 to 0419 bring none. Those of 0384, 0405, 0406 (own equipment), 0407 and 0413 name a yes of the same company, which is what the triggers read. A posting of the older kind writes its obligation without a yes; the trigger then leaves the column empty and refuses nothing. None names the inner column, and a value stated would be written over.
- **A store with data.** Two empty columns without a default, so no table is rewritten; one index on a table with one row for each posting, built inside the migration. No backfill is needed: the column is read only for a posting of the running transaction.
- The name `moved` clashes with no unqualified name in a function that reads these two tables.

### 3. Charge pages
- **No figure beside another record.** `rowOnPage` (`module-runtime-interpreter.ts:29297`) gives no shared row when further records, an opened total, totals of the record's own or any totals are asked, or more than one company. Rows are found by their own ID. What makes two reads "the same" includes the release, the query, the filters with those of one's own records, the company and the totals. If a shared row did reach a read of several records, `loadScopedRawRecords` (29174) stops it with an error and shows nothing.
- What a person may see of each record (own records, links, facts) is still worked out for each one after the row is read.
- **Without the right to amounts** nothing changed: `charge-so-far.ts` and all other files of the charges are exactly those of the piece, and the question whether somebody may make the reads (`maySeeReads`) stands before any is made.

### 4. Numbers in the menu
- **Each person gets only their own.** `readMenuCounts` (`surface-runtime.ts`, 21587) keeps entries of this person's menu and own pages of their roles, then leaves out closed lists, then counts with their rights. Somebody without a role of the page is not told that there is one, and somebody with the page but without the list gets no number; both are tested.
- **An own page** is an entry only while it stands in the menu. Out of the menu, or taken off, it is refused while the number stands, in Customize and in the compiler alike. An upgrade does not trip over the page's ID.
- **A press answered in place** and one of the assistant ask anew (`own-page-client.ts:182`, `surface-client.ts:149`), after the memory was emptied by the press.
- **Wrong, refused, too slow:** no number stands there, and nothing says why. If the roles cannot be read, own pages have no number. A part is never shown as the whole ("12+").

### 5. The assistant's first call
The join took out "there are"; the line of the kind now reads "when the menu should say how many." That still says what it does. The piece had shortened two older kinds by one example each; their rule is whole. That a kind is closed is not said in these texts, and never was: in the real sign-in a closed kind is left out of the list that is sent.

### 6. What was closed
- `declareMenuCount` stands in `STAFF_KINDS_AFTER_OWN_REVIEW`, and the command that opens kinds refuses those. `staff_part_waits`, `staff_member_closed_part`, `staff_open_change_kinds` and `onNoForm` are untouched since batch 291.
- **The picture of the database against batch 291, by myself:** two functions that only their owner may run, two triggers, one index, one column in two tables, four changed texts. No new login, right or policy; the two tables are still the owner's alone, also for reading. The record's sentence is right.

### 7. Lost lines, tests, controls
- **By script:** every line that main has and the result has not, and every line a piece added and the result has not. What is left is a moved line, a joined condition, a new number or a name said once. Nothing is lost, also where git saw no conflict.
- **Tests** test the same. The changed heads are other suites. The architecture lists were changed by the piece and became stricter: a call of `writeRows` counts as a write.
- **All controls:** each original text in every list stands exactly once in its file, and none points at a function that 0420 replaced.
- **The three of the join** go red for the reason they name: several records meet the error "is read by itself"; the page that is not in the menu tells its number; held goods are kept for a job (8 and 3 where 0 and 0 is right).
- NIGHT-CONTROLS-2 is in as accepted; its later commit is not in, as the record says. SCAN-NOTE-1 is one line.

### 8. RULE ZERO
Holds. The join adds no page, list, button or engine. An own page is an entry of the menu by what it is, not by its name; the tests use made-up types.

## Not checked
The pieces themselves; the seven golden pages and the pins (made by a script); `ci.yml` beyond the names of the suites; whether the one invented value in the secret scan's list is the one on main; times and numbers of questions; the open test of `performance-budget`, which GitHub has to answer. For the change of company (should 2) I read the code and tried nothing.
