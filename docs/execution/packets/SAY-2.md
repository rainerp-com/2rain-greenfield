# SAY-2: order lines that hold and take stock say what they need

Status: CODE FINAL (the cure of its read; closed: no page, right, migration or company meets it yet)
CI tier: pull request
**For the owner.** A check tells before anybody works with a set-up what in it will not fit. Of an order whose lines take goods from stock it could only say "not known". Now it can tell.
- **An example.** Your stock is kept in the books, and nobody switched on "Take from stock" for them. The check now says: *"Take from stock", switched on where stock is kept in the books, is needed. It stands on another page, "Choose the accounts of stock".* Before, the person at the shelf was the first to be refused.
- **After its read (REVISE).** Goods can lie on the shelf and still not be free: held for a repair, booked, held back, or past their day. The check now says each, with a way out. And it no longer says that somebody can confirm a slip who may not see what goods cost.
- **Nothing is left out by chance any more.** A list reads the program and the database. A new way to refuse turns it red until somebody states it.
- **What did not move:** "nothing found" stays at 26 of 108 types. A slip is made ready in the same press, and the check cannot say that yet.
- **Six faults of today** stand below, none cured here. The new one: stock that waits for the books is let go by no page, and stops every later sale of that ware.

Branch `packet/SAY-2`, cut from b4d65b8848. For the cure I merged `packet/SAY-LEDGER` at 89499fa120 (with SAY-1-CURE, SETUP-CHECK-5 and main's batch 303). My `config-blocks-books.ts` and its proof are `config-blocks-stock-books.ts` and `config-stock-books.proof.ts` now. Grants, migration, table: none; `package.json` only by `regen-shared`. No file of an engine or a page is changed.
**RULE ZERO. Which blocks make this?** None is made: it states what the engines ask, reads only what a design declares, and names no trade, record type or field of a company. Its tests stand on made-up types (oil, wicks, kites) that ordinary changes of Customize make.

## What is stated, and the minutes it took (reading, stating, pressing)
| Act | Minutes | Where |
|---|---|---|
| **First act:** hold, wait, release, write a slip, take, put back, and what a waiting slip shuts | 28 | `config-blocks-lines.ts` |
| Draft a credit for what came back (`target:credit`) | 8 | `config-blocks-back.ts` |
| Draft orders from a list (`ordersInto`) | 12 | `config-blocks-list.ts` |
| Goods in, back, in again (`takeBack`), out and put back, with the stock in the books | 22 | `config-blocks-stock-books.ts` |
| **The cure:** the list, B1, B2, B3, S1 and what the list found | 90, with the reading of the engine | the same four |

## The cure: a class, not four places
- **The list** (`config-code-reach.ts`, `config-stock-guards.ts`, `config-stock-guards.test.ts`). Stock refuses mostly in TypeScript, so it reads that code from the functions an act runs, by name: every code, every sentence of a refusal, and all that it runs and writes in the database. From there `reachFrom` of SAY-LEDGER goes on, over every trigger. Five acts that move goods are held against 284 codes and 79 triggers; the two buttons that write a slip or a return, holds, the credit and the list against their sentences. Each is stated, "not known" by name, or explained in one line. Planted: a trigger, a code, and eight sentences taken out, each red.
- **What it does not see:** a branch (so it finds more than an act meets, and lines of the list explain that), a refusal of the database without a code, checks of a table, and why a credit drafts nothing (`planReturnCredit`: I went through its sentences by hand).
- **For the join:** `config-guards.ts`, `config-ledger-guards.ts` and its test are those of `packet/SAY-BOOK` at 5162f92f4, unchanged; nothing else of that branch is here.
- **B1:** `costsOf` on a slip and its return, with the tick; on `statedTakeBack` without it. Where a role has the tick, the roles that have neither are named (`takenFrom`). Somebody with two roles, one of each, is told "cannot" and can: a right that another one stands in for cannot be said. Smallest change: `ActRight` gets `or`.
- **B2:** `keptTo` on every limit that names a box. The price is SAY-1's: beside "above nothing", too, it is "not known".
- **B3:** held for another record, booked, a place or lot held back, a lot past its day; the last only where slips have a box for a lot.
- **S1:** nothing of that ware may wait. The way out keeps the next one from waiting; what waits already nobody can release (fault 6), and the sentence says so.
- **What the list found beside the read,** each stated: a slip that waits for the books cannot come back; goods that left before the books cannot; goods do not go back to a seller in closed books, nor with an account that is used no more, nor where a cost was added since; an arrival of nothing, or at less than nothing; a day before a released entry; a ware that was merged since; a serial number that lies there already.
- **S2** is cured in `packet/CHECK-JOIN-1`. When that is merged, `config-papers.test.ts` ("goods that come in") goes back to what it was in SAY-1. It now also takes either of two sentences, for `keptTo` stands beside the check of the line.

## Pressed, on PostgreSQL at the gateway (by hand)
- **The designs of the read** (`config-taken-reader.proof.ts`, 7 tests, 34 presses and 6 by the bench, all green): R1, R2, W1 and W2 are refused by a code that is stated now; each has its right twin, which goes: the repair lets go, the place is released, another lot, the tick, the rights, a check for above nothing.
- **Booked goods** are pressed by `booked-stock.test.ts` (5 green), by a slip too; no design here has things that are booked.
- **The older proofs again:** 171 presses in 9 tests, all green (`config-taken.proof.ts` 140, `config-stock-books.proof.ts` 31).
- **Opened and not pressed:** a merged ware, a serial number twice, a cost or a bill that counts from a later day, two bills with tax, an average that leaves a wrong worth, goods that left before the books, a stock below nothing; an arrival received with others in one press; and for goods that come in again: closed books and a switched-off account.
- **The machine** makes no engines ("It also cannot make"), so it can find nothing here and was not run again.

## Gates, on the last code
- **Green:** both type checks, eslint and prettier on what I touched, `regen-shared --check`, `check-expected-red.sh`, and 314 tests: all `config-*.test.ts`. After the last commit of code, which only takes the shared helper, the type checks and the tests that use it ran again (21, of the books, of stock and of taking), and the proofs did not.
- **`test/architecture`, file by file:** 576 green, 16 red, each for want of Docker or of older commits in this clone, or red on 89499fa120 as well (`preflight` 8; `test-lock-observability` 8, 16, 17, 20; `ci-checkout`). Nos. 16 and 17 are no matter of the sandbox: `code-ring.test.ts` starts PostgreSQL and stands in a part of the unit tests that takes a shared lock. That is of `packet/SETUP-CHECK-1`, for the join.
- **Not run:** `check-records.sh` (it reads commits this clone lacks), the full suite, the proofs of SAY-1 and SAY-LEDGER.

## Before and after, over the 108 types a company built
| | Before SAY-2 | SAY-2 | With the cure |
|---|---|---|---|
| nothing found / wrong / not known (`config-causes.mts`) | 26 / 3 / 79 | 26 / 3 / 79 | 26 / 3 / 79 |

Our own 264: none known, before and after. The largest design takes 1.5 s, before 1.0 to 1.7.

## What stayed "not known", and why
- **Slips and returns:** "a record that begins in a later stage than its first" cannot be said. `packet/CHECK-JOIN-1`, part 2c.
- **Open lines in a file of SAY-1:** `config-blocks-goods.ts` still calls `effect=issue`, `effect=return`, `issueOperation`, `lines.place`, `roles.originalIssue`, `effect=takeBack` and `sendBackOperation` "not known", though they are stated. Whoever may touch that file takes them out.
- **The credit that the button drafts:** `gapOf` in `config-blocks-papers.ts` asks for a button that bills.
- **Never pressed, each open by its own name:** the most on one slip, sets, a ware chosen later, planned cost, whose cost, lines that are followed, what an approval's no lets go, goods the supplier delivers, a quantity that is worked out; "its bill has to be paid" asked again where goods leave; a credit with tax or for a bill made by slips; what is enough of a ware.
- **Point 4** (`moveLines`, moves between places, a count): not begun; no type of the 108 waits for them.

## Faults of the program, for others (`packet/WORDS-PLAIN` has the first five)
1. **Wrong advice:** a ware that waits for the books is refused with "Enter the actual unit cost …" (`STOCK_BOOKS_REFUSALS`, `costHoldRefused`).
2. **No reason given** for an arrival before the first day of the books: "PostgreSQL rejected inventory posting (P0001)".
3. **No reason given** without a business calendar, by the credit button and by "Take".
4. **A code in a sentence:** `INVENTORY_DOCUMENT_RETURN_PLACE:` on "Put back" (`line-stock-draft.ts:1270`).
5. **A slip by hand** can be made over the gateway, and stays a draft for ever.
6. **New: what waits for the books waits for ever.** `stock_release_hold` (0231:441) is run by tests alone, by no operation. So after an account was switched off once, no more of that ware can leave, also when it is in use again (pressed, R2). The refusals say "Release it first".
