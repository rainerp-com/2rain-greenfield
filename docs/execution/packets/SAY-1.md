# SAY-1: the engines of papers and stock say what they need

Status: CODE FINAL (closed: no page, right, migration or company meets it yet)
CI tier: pull request
**For the owner.** A check tells before anybody works with a set-up what in it will not fit. Of bills, payments, credits and stock it could only say "not known". Now it can tell.
- **An example.** A company bills its jobs with one button, and has no account for sales. The check now says: *Somebody makes a Wick buyer, makes a Job bills. It is Draft now. "Issue": one account in use for "Sales" is needed. It is not filled in yet. It stands on another page, "Add or change an account".* Before, it said "not known" of every bill.
- **What it knows now:** issuing a bill, an invoice, a payment and a credit; making one void; using money on a bill and taking it off; the button that bills the lines of a record; goods that come in, and goods sent back.
- **What did not move:** the headline count. Of 108 types that companies built it still says "nothing found" of 26. Types with an open question of their own about papers or stock went from 43 to 20, but nearly all of the others touch a contact, a place or a ware, and those three types of ours are still "not known" for ordinary reasons (KIND-1's part).
- **What would move it:** those three types stated gives 45 of 108; the buttons in a page's menu as well (`surfaces.popupActions`) gives 52.
- **Two faults of today, found while pressing.** A bill issued before the books begin can afterwards neither be made void nor be paid with later money. "Take goods in again" can never be done in a company whose stock is outside its books, and our drafter offers it there.

Branch `packet/SAY-1`, cut from f1171c9661; `packet/SETUP-CHECK-1` as it stands (589aa34a5, SETUP-CHECK-5 still at work, main with batch 298) is merged in, and every number below is of that tree. Grants, migration, table: none; `package.json` only by `regen-shared`. No file of an engine or a page is changed.
**RULE ZERO. Which blocks make this?** None is made: it states what the engines ask, reads only what a design declares, and names no trade, record type or field. Its tests stand on made-up types (oil, wicks) that ordinary changes of Customize make.

## What is stated, and the minutes it took (reading, stating, pressing)
| Act | Minutes | Where |
|---|---|---|
| Issue of a bill, an invoice, a payment | 16 | `config-blocks-papers.ts` |
| Void; use money on a paper; take it off | 14 | the same |
| Lines that say their kind of account, their account, or both | 4 | the same |
| The button that bills the lines of a record, and what it holds afterwards | 12 | `config-blocks-bills.ts` |
| A credit that takes back lines of a paper | 13 | `config-blocks-papers.ts` |
| Goods that come in on a record with lines | 11 | `config-blocks-goods.ts` |
| A supplier's bill of goods, where the stock is outside the books | 11 | `config-blocks-papers.ts` |
| Goods sent back | 9 | `config-blocks-goods.ts` |

- **Company facts, each with its page:** the calendar, whether the books have begun, an account for each kind, whether the stock is in the books. Nobody told: "not known", with the page.
- **`engine act`** names every act that is not stated, and beside it those that are.

## Pressed, on PostgreSQL at the gateway (`config-papers.proof.ts`, by hand; 14 tests, all green)
- **248 presses:** 91 with all there, which go, and 157 with one thing missing or wrong, each refused by the code that is stated for that act. And 99 ways that the check itself gave, pressed step by step: none refused.
- **Planted faults** (`config-papers.test.ts`, 20): no account, nobody may, no box, no calendar, a paper that is never issued, whom to bill left empty. Each is told by its right name.
- **What pressing corrected:** three codes of lot and serial numbers that I had read in the wrong layer, the date before which a billed line may not be booked, and the words a billed line needs.
- **The machine:** 300 new worlds (50000 to 50299), 45,563 presses, held against the check without and with my statements: the same count of every answer and of every find. The maps of the program were made before the merge. The 248 presses ran on 83ece7b12; the last step after it changes no answer and no way of these designs.
- **Time:** the largest design takes 1.2 to 1.5 s; without my statements 0.9.
- **Gates:** both type checks, eslint, prettier, `regen-shared --check`, the expected-red names, all green. `test/architecture`: 571 green, 11 red in this sandbox and none by this piece: 8 want Docker, the full history or a user who is not root, 1 ran out of time and is green alone, and 2 about locks name `code-ring.test.ts`, which reached the database helper on f1171c9661 already.

## Before and after
| 108 types a company built | Before | After |
|---|---|---|
| nothing found / wrong / not known | 26 / 3 / 79 | 26 / 3 / 79 |
| with a paper or stock cause of their own | 43 | 20 |
| "nothing found" once contact, place and ware are stated | 36 | 45 |
| and the buttons in a page's menu | 36 | 52 |

Our own 264: none known, before and after. The first row is the count of `config-causes.mts`, with or without a company's facts; the others are mine, for a company that has set up everything, its stock outside the books.

## What stayed "not known", and why
- **`operations.lineStock`, `ordersInto`, goods that go out or are put back (`issue`, `return`), `target:credit`:** the order lines that hold and take stock, one engine with waits, holds and approvals. Not begun. They hold 11 of the 20 types, all in one design; `takeBack`, which never goes outside the books, holds 2 more.
- **Stock in the books:** every statement about goods is for a company outside; in one that books its stock the answer is "not known". A supplier's credit for goods sent back (`openItems.returned`) goes only there: 3 types.
- **Refunds (`targetIssue`), 2 types:** STOPPED. Its Issue goes straight to Settled, and asks for a credit that no link of the paper names. The contract can say neither. Smallest change: a need "one of this type stands in this stage, for the same one".
- **`target:collect`, `moveLines`, hours:** left for last, as ordered. Within the billing button: taxes, a share of a price, a customer of each line, a kind of income.
- **`dueTerms`, `carryIn`, `heldAs`, `documentTaxes`, months, shops, cost objects:** not pressed, so open, each under its own key. **Booking and clocks:** not begun; no type of the 108 waits for them.

## What the contract and the walk could not say (nothing changed there)
- **How far the walk goes.** A credit whose bill is made void, and the use of a credit on its own bill, are not followed to the end, so those types stay "not known" although every act of theirs is stated. Before the merge I tried 8 records and 6,000 states instead of 7 and 1,500: the use then read "nothing found", but the largest design took over three seconds. A bill of goods and `repair_visits` are not reached by that either.
- A paper of nothing goes to Settled, not to Open. "One of these on each line" is said as a box and a limit. An answer of a setting that was not pressed is said by a program nobody lists; an answer "not known" would be plainer. A setting that is no answer of the contract stops the whole check with an error.
- Opened and not pressed: `fixedAsset.sourceCapitalized`, `bank.entryMatched`, `bank.entryFinished`, `workGone`, stock below nothing when goods are sent back, a number in a company that has not turned it on.
- Outside the books the same delivery can be billed twice, at any price, and nobody is told (pressed). It works so today; the owner may want to know.
