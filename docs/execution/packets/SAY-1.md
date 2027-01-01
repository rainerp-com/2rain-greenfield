# SAY-1: the engines of papers and stock say what they need

Status: CODE FINAL (closed: no page, right, migration or company meets it yet)
CI tier: pull request
**For the owner.** A check tells before anybody works with a set-up what in it will not fit. Of bills, payments, credits and stock it could only say "not known". Now it can tell.
- **An example.** A company bills its jobs with one button, and has no account for sales. The check says: *"Issue": one account in use for "Sales" is needed. It is not filled in yet. It stands on another page, "Add or change an account".*
- **What the reader found, cured.** Six refusals were left out. The worst: a shop bills a job when it is Done, closes the job, and issues the bill the next day. The program refuses, and pressing "Bill it" once more, which the check advised, empties the bill. The check said "nothing found"; now it says that this is not known, and why. And it no longer names a storekeeper who may not see stock movements as somebody who can receive goods at a cost.
- **What did not move:** of 108 types that companies built it still says "nothing found" of 26, as before the cure. One more type now says why its bill is uncertain.
- **Three faults of today, found while pressing.** A bill issued before the books begin can afterwards neither be made void nor be paid with later money. "Take goods in again" can never be done in a company whose stock is outside its books, and our drafter offers it. And outside the books one delivery can be billed twice, at any price, and nobody is told.

Branch `packet/SAY-1`, cut from f1171c9661, with `packet/SETUP-CHECK-1` at 8ab863566 merged in (its CODE FINAL, main with batch 303). Read at b4d65b8848: REVISE (`reviews/SAY-1.md`); the cure stands on fee50bc4cb. Grants, migration, table: none. No file of an engine or a page is changed.
**RULE ZERO. Which blocks make this?** None is made: it states what the engines ask, reads only what a design declares, and names no trade, record type or field. Its tests stand on made-up types (oil, wicks) that ordinary changes of Customize make.

## What is stated
Issue of a bill, an invoice, a payment, a credit; Void; money used and taken off (`config-blocks-papers.ts`). The button that bills the lines of a record, and what it holds afterwards (`-bills.ts`). Goods in on a record with lines, and sent back (`-goods.ts`). A supplier's bill of goods, stock outside the books. 90 minutes in the first round, by act in its record at b4d65b884. Company facts, each with its page: the calendar, the books begun, an account for each kind, stock in the books, **and new: other currencies, lot and serial numbers.** Nobody told: "not known".

## The cure, point by point (each RAN on PostgreSQL)
| | What the check says now | Pressed |
|---|---|---|
| B1 | Issue is "not known" where the record can reach a stage that does not hold the line, or an action writes a frozen value where the button is gone (`sinceBilled`). Called off since: said, with its own cure | W1, LATER refused, and the second press empties; twin R1: closed, and issued |
| B2 | whoever takes in or sends back goods at a cost reads stock movements and every arrival with a cost (`costsOf`) | W2 refused, `stockCost`; R3 goes; the same for goods sent back |
| S1 | money straight to the bank: `bank.entryMatched`, `bank.entryFinished` | both refused (rows of the statement written straight into their tables) |
| S2, S4 | "Does the company use other currencies?" Yes, or nobody said: Issue, Void and use are "not known" by that name; taking off tells that closed books refuse it | dollars taken off, books closed: refused; dollars to the one Canadian account: refused; in home money both go, closed or not |
| S3 | `openItemPost.lineAccountReserved` | refused (the row written straight). Its page takes only two kinds of account that none of these papers uses |
| S5 | a limit is "not known" where a check or a program of the company names that box, or one worked out from it, or that it is worked out from (`keptTo`) | W3E and W4 refused; the same acts without the check go |
| Numbers | asked of the company where a line has a box for one, and said | `INVENTORY_TRACKING_SWITCH_OFF` where it was never turned on |

## Every "nobody is asked", gone through with the engine open
- **Taken out of `quiet`, and stated:** `holdStateIds`, `fenceFieldIds` (B1); `costing` (B2); the name of what a line chose: where it may be empty, "has no words" (pressed); whose paper it is, and the line a credit takes back: compared (S5).
- **Stay, and why:** `-papers.ts`: `quantityFieldId` (0262:254 asks it only of claims by quantity, and "taken" lines are open); `machineId`, `draft`, `void`, `id`, `version` (where it is kept); `dueDateFieldId` (the executor reads it only with `dueTerms`, open); `receiptComparison` and `stockLines` (0181:147, only with stock in the books: asked). `-goods.ts`: `bindingVersion`, `engine`, `state.field`, `lines.entity` (where it is kept). `-bills.ts`: none left.
- **"Asks for nothing" in words:** customer and currency of a paper: the compiler takes no paper where they may be empty (open-item.ts:1569, :1601). Before the books begin no account (pressed). Money used and taken off books nothing at home (pressed with closed books). What a draft of an arrival names cannot be put away (pressed: `MODULE_ARCHIVE_RESTRICTED`).

## Who reads
A clerk with exactly the rights the check names, and not one more, pressed each kind of act, and it went: Issue and Void of a bill, Issue and Void of a credit, use, take off, both billing buttons, goods in, goods back. New, beside B2: whoever bills needs to read the lines, or what they chose, where these give the words the paper must have; without it, refused (pressed for the lines, READ for what they chose). Choosing among several bank accounts takes only the right to issue (0238, READ).

## Pressed, and gates
- `config-papers.proof.ts`, by hand, on the merged tree: 24 of 24, 11 minutes; 291 presses, 119 go and 172 are refused by the code that is stated or named; and 115 ways of the check, none refused. After it one line of `sinceBilled` changed (it reads the steps of an action from the merged list), and 19 of the 24 were pressed again, all green, every one with a billing button among them; the last five have none. `config-papers.test.ts`: 28 of 28; the other `config-*` unit tests: green.
- **The machine:** it makes no engine, so nothing was walked again. On its worlds 50000 to 50299 the check of fee50bc4cb and the cure, before the merge, give the same answers, finds, hints and ways, byte for byte.
- **Time:** the largest design takes 0.9 to 1.5 s, as before.
- **Gates:** both type checks, eslint and prettier on what is touched, `regen-shared --check`, the expected-red names: green. `test/architecture` (without `preflight`, `record-claim-fidelity`, `test-lock-observability`, which were NOT RUN): 537 green, 14 red. One was mine, cured and green since (`merged-steps`). Ten want a real Docker: eight on removing PostgreSQL containers, the matrix lock, and the ADR-0011 enumeration, which is green with the stand-in. Two want the full git history. One came with the first merge (the numbers of the PostgreSQL shards) and is green since 8ab863566, which changes lists of tests alone; the whole folder was not run again after it. NOT RUN: any other PostgreSQL file.

## Before and after the cure (108 types a company built)
| | fee50bc4cb | Now |
|---|---|---|
| nothing found / wrong / not known, nobody told anything | 26 / 3 / 79 | 26 / 3 / 79 |
| the same, for a company that set up everything, stock outside the books, one currency | 27 / 5 / 76 | 27 / 5 / 76 |
| of these, with a cause that is an engine's or a paper's (another count than the first round's 43 and 20) | 26 | 27 |

No single type changed its answer. Our own 264: none known, before and after.

## What stayed "not known", and what the contract cannot say
- `operations.lineStock`, `ordersInto`, goods that go out, `target:credit`, stock in the books: `packet/SAY-2` has them. Refunds (`targetIssue`), `target:collect`, `moveLines`, hours, `dueTerms`, `carryIn`, `heldAs`, `documentTaxes`, months, shops, cost objects: as before, each under its own key.
- **S5 is wider than it has to be:** a check that an amount is nothing or more makes it "not known" too. Smallest change, for `packet/SETUP-CHECK-1`: a `limit` may carry its condition, and `meets` (config-check.ts, `case 'limit'`) asks it together with the checks at the save, as `holds` is asked; for a line, over its `where`. Then W4 is a fault by name.
- An act that nobody asked for (taking off) is never told as "not known", only as a hint: `look` in config-check.ts passes `unasked` by.
- Two settings that nobody told are told as one: the finds of an act have one key. The second shows once the first is said.
- Opened and not pressed: `fixedAsset.sourceCapitalized`, `workGone`, stock below nothing when goods go back.
- **For the branches cut from here:** no name is gone. New: the settings `otherCurrencies` and `trackNumbers` (a company that says neither is "not known" now), `keptTo`, and `sees` in what `statedBill` gives; `config-blocks.ts` adds those reads to the button's rights, where SAY-2 does the same for its credit.
