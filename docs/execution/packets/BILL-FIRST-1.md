# BILL-FIRST-1: the paper that comes first decides the way

Status: DESIGN
CI tier: pull request
Branch `packet/BILL-FIRST-1` from `packet/BATCH-286` 3a11c645a. Critical: money, stock, rights. Migration 0410 and the readers are provisional. No PR, no full run. Invented names and amounts only.

**For the owner first: no new role, right, table grant or function grant.** The design needs none; functions are restated under the names and grants they have. If the build finds that one is needed, it stops and stands here.

**The test of RULE ZERO.** Which blocks make this, and can a company build the same in Customize without us? Steps of an action (`addLinkedStep`), the button that makes a record, a type's posting, the limit of dates: yes, on its own record types. All tests stand on "Reed papers", "Reed orders", "Reed arrivals", "Reed bills" and "Loose arrivals", which no code names.

## Blocks near this one
| Block | What happens to it |
|---|---|
| Steps of an action (`linked-step.ts`, `STEP_CATALOG`) | widened: one new kind, `moveGoods`; `move`, `makeRecord` and `setField` may stand on what an earlier step made; a day may come from a field |
| Issue as a step (`issueBill`) | widened: also a supplier's bill beside an arrival, and a record that exists |
| Comparison of a bill (`receiptComparison`) | widened: the order side may be left out |
| Dates far away (`declareFarDates`) | widened: how many days back stock may be dated |
| A move that waits (`guardMove`) | widened: "no other record says the same" |
| Plan of several journal entries (0272, 0311) | widened: a supplier's bill whose goods came in in the same transaction |

## What the four proofs showed
| Claim | Proof | Result |
|---|---|---|
| Paper, order, arrival, bill by buttons, in several presses | `bill-first-today` 1, PostgreSQL | holds: day of arrival stock 120.00 / owed without a bill 120.00; day of the bill owed 120.00 / payable 120.00. The day of arrival is typed by hand |
| Receiving is no step; issuing a bill neither | `addLinkedStep` on this design | holds: "A linked step names a link and an operation." Issue is a step only of what a list bills. A move of a record a list made is refused too, and the order made by one step cannot make the arrival in the next (refused by the compiler) |
| An arrival without an order books, its bill does not | `bill-first-today` 3; `staffChargeTargets` | holds, and earlier than thought: Customize does not even offer such an arrival to a bill. 120.00 stays owed |
| Seven days back, fixed | `bill-first-today` 2 | holds: 7 goes, 8 is refused |

## What the chain promises
1. **One press, one transaction.** Every record, movement and entry of the list is there, or none is. No savepoint at a step that posts.
2. **One review.** The server runs the whole list and undoes it, as today (`rehearseTogether`). The page shows in the order of the steps: each record made with its lines, each movement (item, place, quantity, day), each entry with its accounts, day and amount. A document that posts shows exactly its own button's review.
3. **One yes.** It binds the digest of all that. Anything moved since: nothing happens, and the page names the step that changed.
4. **Every right.** Each step goes through the ordinary door of its own operation (`#invokeOne`): its permission in the record's company, at the policy epoch the press holds, and the engine's own grant in the database. Nobody gets a right by a chain. A person without one of them reads which step stops it, not its figures.
5. **Nothing by itself.** `moveGoods` and `issueBill` are posting entries: no company rule, workflow, assistant or code of a company may do them (`proposable` never, channel UI only). They may propose the change or prepare the paper.

## The steps
- `moveGoods`: any document whose own button moves stock: goods in, goods sent back, taken in again, a return, a transfer document, finished goods. Told by its posting binding, never by a type. It stands on a record a step made, on the pressed record or on a linked one.
- **A rental unit coming in** is the existing step Return (`booking`), which moves the unit's stock already. Nothing is built twice.
- **On what a step made:** `madeBy` names the step. Allowed there: a move (Open, Mark ready), a button that makes the next record, a field, `moveGoods`, `issueBill`. A record is posted once in a list, and nothing sets a field of it afterwards.
- **A day from a field:** `setField` gets `{ kind: 'field', fieldId }`, a date of the pressed record. Into a date as it is; into a date with a time at 00:00 of the company's calendar, so goods that came that day can be taken that day. The yes binds the value the person read. An empty field stops the chain in words.
- The limit of ten steps stays. The example needs nine: order, open it, arrival, its day, mark ready, receive, bill, its day, issue.

## Locks and their order
As today (`#lockStepList`): stock keys; the press's own key; release; the engines' keys, sorted; number series of what is made; rows, deepest type first; then the plan of entries: series of issued numbers, items ascending, stock period, books. New in it:
- the stock keys of what will be received are read from the lines the chain starts from: every item and place these lines name. What the arrival then names is compared with it under the locks; anything else: "try again".
- the plan counts an arrival as it counts a slip, and a supplier's bill as an invoice. `ledger_entry_planned` lets such a bill through only where every arrival it clears was written by this very transaction. Its clearing rows are then nobody else's, so no lock is taken out of order. A bill of an older arrival stays alone in its transaction, as today.
- after the plan no row is waited for but what LEDGER-ENTRIES-1 names already.

## Never twice
| What happens | What stands |
|---|---|
| The answer is lost, the page is sent again | the press's key: the first answer is told again, nothing is done |
| Two people press at once | the paper's row is locked; the second reads that it is Booked, and nothing is written |
| The same person presses in two windows | the same |
| The same paper is entered a second time | `guardMove` with `noOther`: "Another Reed paper with this Supplier and Number is Booked already (P-7)." Asked under a key of supplier and number, so two at once cannot both pass. The company chooses the fields |

## The comparison without an order
- Chosen per kind of bill: `against: 'orderAndArrival'` (as today, same bytes) or `'arrival'`, which names the arrival's own supplier link.
- `'arrival'`: supplier, item, unit and currency are compared with the arrival; the arrival's price stands in for the ordered one. `billPrice` (the difference follows the goods), a part billed, void, goods sent back and credit go on from the arrival's own cost as before; none of them reads the order.
- An arrival line that has a live order line is compared with that order too: its supplier, item, unit, currency. A wrong one refuses as today. So the choice never hides an order.
- Where a bill type is compared with the order and the arrival names none: refused as today.

## Days back
- `declareFarDates` gets `stockBack`: 0 to 3,650 days, for one record type or, on the company's own record, for all. Nothing chosen: 7. The type's own number wins.
- Asked by the posting kernel from the release the press is pinned to, in the transaction. The closed month and the start of the books are asked after it and stay the wall. No right changes: who may receive today may receive further back.
- What the approver reads: "Goods on “Reed arrivals” may be dated up to 30 days back; before, 7."

## Every new refusal, in words
| When | Words |
|---|---|
| the date is empty | "“Came on” is empty, so “Received at” cannot be set. Fill it in first." |
| too far back | "These goods came on 1 December. Goods on “Reed arrivals” may be dated up to 7 days back." |
| closed month | as today: the month and who can open it |
| Issue waits for an approval | "“Issue” of this Reed bill needs a yes first, from: Purchasing lead. Nothing was done." Found in the review, before anything is written; a chain never asks for the approval by itself |
| a right is missing | "You can't use Receive stock on what this makes. The whole action waits for somebody who may do every step." |
| no arrival, or two | "There is nothing to receive: no record was made." / "More than one was made, and a step takes only one." |
| the supplier differs | "The supplier on this bill is not the one on its arrival." |
| the paper is there already | above |
| something changed | "What “Receive stock” would post changed since you read it, so nothing was done." |

## Ready-made, as data
Two entries beside the trade steps of the starter, each a list of ordinary changes a company takes, changes or leaves: **"The bill comes first"** (order, arrival and match behind the paper) and **"No orders"** (paper, arrival, bill compared with the arrival). A third set-up under other names is a test only.

## Controls (only silent harm)
a bill of an older arrival inside a plan; an arrival of another company; a right not asked in a chain; a figure moved after the yes; a chain done twice; the supplier not compared without an order; an order hidden by the choice; days back over the limit; a closed month; the same paper twice at one moment.

## Out, and where each would join
- Tax that is not claimed back, in the cost of goods: `open_item_post_claim_plan` refuses it (`billClaim.taxNotClaimed`); it joins there, beside `priceDifference`.
- Freight on the goods' own bill: `bill_issue_exact_review` wants every line to be goods; a line without an arrival would become a cost addition (0261).
- Goods on the way: an account and an entry before the arrival; a posting of the order.
- Consignment: an arrival without a clearing entitlement.

## Order of work
1 days back, 2 the arrival alone, 3a steps on what a step made, 3b goods and bills as steps with the plan, 3c the same paper twice, 4 the two set-ups and the clicks.
