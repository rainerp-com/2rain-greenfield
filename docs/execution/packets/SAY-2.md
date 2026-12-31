# SAY-2: order lines that hold and take stock say what they need

Status: CODE FINAL
CI tier: pull request
**For the owner.** A check tells before anybody works with a set-up what in it will not fit. Of an order whose lines take goods from stock it could only say "not known". Now it can tell.
- **An example.** Your stock is kept in the books, and nobody switched on "Take from stock" for them. The check now says: *"Take from stock", switched on where stock is kept in the books, is needed. It stands on another page, "Choose the accounts of stock".* Before, it said "not known", and the person at the shelf was the first to be refused.
- **What it knows now:** holding goods for an order, waiting for them, taking them, letting them go and putting them back; the button that drafts a credit for what came back; draft orders from the list of what is short; and goods in, back to the seller and in again for a company that keeps its stock in the books.
- **What did not move:** "nothing found" stays at 26 of 108 types. Types with an open question of their own about papers or stock went from 22 to 16.
- **What would move it:** one word that the check lacks. A slip is written and made ready in one press, and the check believes that a new record always begins in its first stage.
- **Five faults of today, found while pressing,** none cured here: they stand below.

Branch `packet/SAY-2`, cut from b4d65b8848. `packet/SETUP-CHECK-1` at 20412cc30 is merged: its record says CODE FINAL, though no commit has that name yet. It brought its record and one test helper. Not merged: 90e02509f and 8ab863566, which came after it; the first brings batch 303 of main (1,281 files; it conflicts in two files that `regen-shared` writes). Nothing here ran on batch 303. Grants, migration, table: none; `package.json` only by `regen-shared`. No file of an engine or a page is changed.
**RULE ZERO. Which blocks make this?** None is made: it states what the engines ask, reads only what a design declares, and names no trade, record type or field of a company. Its tests stand on made-up types (oil, wicks) that ordinary changes of Customize make.

## What is stated, and the minutes it took (reading, stating, pressing)
| Act | Minutes | Where |
|---|---|---|
| **First act:** hold, wait, release, write a slip, take, put back, and what a waiting slip shuts | 28 | `config-blocks-lines.ts` |
| Draft a credit for what came back (`target:credit`) | 8 | `config-blocks-back.ts` |
| Draft orders from a list (`ordersInto`) | 12 | `config-blocks-list.ts` |
| Goods in, back, in again (`takeBack`), out and put back, with the stock in the books | 22 | `config-blocks-stock-books.ts` |

The last two ran side by side. New facts of a company, each with its page: every act of stock is switched on by itself for the books. Never recommended: a tax treatment, or which account.

## Pressed, on PostgreSQL at the gateway (by hand; `config-taken.proof.ts`, `config-stock-books.proof.ts`: 9 tests)
- **171 presses,** each met, or refused by a code that is stated for that act; and seven by people with a role, each as the check names who may.
- **Planted faults** (`config-taken.test.ts`, 10 tests): no place, no box, nobody may, no calendar, a list that lacks a must, an act not switched on. Each is told by its right name.
- **What pressing corrected:** writing a slip needs the calendar too; what leaves at a cost is confirmed in the order in which it was written; a day before the books is refused by another code than I had read; an act that keeps no cost can never leave in the books.
- **SAY-1's goods, pressed again,** because the books are asked around them: three proofs, all green.
- **The machine:** 300 new worlds (60000 to 60299), 44,887 presses, of `packet/CHECK-MACHINE-1` d68a90394: with my code and with b4d65b8848 the same: holds 485, does not hold 128, not known 61, and the same finds. So 27 worlds hold a find of the check that was there before me (3 false alarms at once, 27 others to look at); this lane adds none and cures none. Run before the merge above, which changes no code of the check.
- **Gates:** both type checks, eslint, prettier, `regen-shared --check`, `check-expected-red.sh` and the 77 unit tests of the check are green after the merge, as are the 94 of the walk and the three database proofs that use the merged helper (`config-ways` in 26 parts, `config-worked`, `config-papers`). `test/architecture`, before the merge: 572 green, 10 red; the same ten are red on b4d65b8848 in this sandbox (Docker, older commits, the lock of the matrix). The proofs of numbers, credit, list and books ran before the last small commit of code, which only names more keys as read.

## Before and after, over the 108 types a company built
| | Before | After |
|---|---|---|
| nothing found / wrong / not known, stock outside the books | 26 / 3 / 79 | 26 / 4 / 78 |
| the same, stock in the books and every act switched on | 26 / 3 / 79 | 26 / 3 / 79 |
| with a paper or stock cause of their own, outside / inside | 22 / 23 | 16 / 18 |

The fourth "wrong" is a right answer: "take goods in again" can never go where stock is not in the books, and the ready-made company offers that button all the same. My count of "a cause of their own" takes in a few words more than SAY-1's 20, and is the same before and after. `config-causes.mts`, which tells nothing of the company: 26 / 3 / 79 before and after. Our own 264: none known, before and after. The largest design takes 1.0 to 1.7 s, before 0.8 to 0.9.

## What stayed "not known", and why
- **Slips and returns (4 types):** "a record that begins in a later stage than its first" cannot be said. Smallest change: `Makes` gets the stage it is made in, and `#makes` in `config-walk.ts` starts there.
- **Open lines in a file of SAY-1.** I was told to leave its files alone, so `config-blocks-goods.ts` still calls `effect=issue`, `effect=return`, `issueOperation`, `lines.place`, `roles.originalIssue`, `effect=takeBack` and `sendBackOperation` "not known", though they are stated now. Taking these two entries out of its `open` gives 13 / 14 types with a cause of their own instead of 16 / 18, and the same answers (run in a copy, not pushed)..
- **The credit that the button drafts:** `gapOf` in `config-blocks-papers.ts` asks for a button that bills. One line there, once SAY-1 is read.
- **Never pressed, each open by its own name:** the most on one slip, sets, a ware chosen later, planned cost, whose cost, lines that are followed, what an approval's no lets go, goods the supplier delivers, a quantity that is worked out; a credit with tax or for a bill made by slips; what is enough of a ware.
- **Point 4** (`moveLines`, moves between places, a count): not begun; no type of the 108 waits for them.
- Opened and not pressed: more credits or lines at once than fit, and a line changed after it was billed.

## One test of SAY-1 is changed
`config-papers.test.ts` held that goods that come in are "not known" in the books. Point 3 states them, so it now holds the fault "not switched on". Where a caller tells what is filled in but not whether the stock is in the books, that fault is told beside "nobody said"; SAY-1's bills do the same with the first day of the books. Smallest cure, in `insideOf` of `config-check.ts`: what only one answer of an untold setting needs is open, no fault.

## Faults of the program, for others
1. **Closed books, wrong advice.** An arrival is received while the books are closed, and its entry waits. Taking those goods is then refused with "Enter the actual unit cost and one known currency … before receiving", though the cost is there (`inventory-posting-service.ts`, `STOCK_BOOKS_REFUSALS`, `costHoldRefused`).
2. **No reason given.** With the stock in the books, an arrival dated before their first day is refused with "PostgreSQL rejected inventory posting (P0001)" (the same table lacks the word).
3. **No reason given.** Without a business calendar the credit button says "semantic operation execution failed", and "Take" only `INVENTORY_TENANT_CALENDAR_UNDECLARED`.
4. **A code in a sentence.** A place whose stock is offered is refused on "Put back" with `INVENTORY_DOCUMENT_RETURN_PLACE:` before the words (`line-stock-draft.ts:1270`).
5. **A slip by hand.** No page offers it, but the gateway lets the owner make a slip and a line on it. It stays a draft for ever, is taken by nobody, and once it has a line it cannot be archived while that line is there.
