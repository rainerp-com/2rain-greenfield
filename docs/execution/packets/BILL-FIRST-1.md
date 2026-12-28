# BILL-FIRST-1: the paper that comes first decides the way

Status: DESIGN
CI tier: pull request
Branch `packet/BILL-FIRST-1` from `packet/BATCH-286` 3a11c645a. Critical: money, stock, rights. Migration 0410 and the readers are provisional. No PR, no full run. Invented names and amounts only.

**A YES IS NEEDED, for one database function that the accepted design does not name.** `bill_claim_posted` (0174) looks at every supplier's bill when a transaction ends, and refuses each one that shares its transaction with any stock posting. A bill beside its own arrival is exactly that, so the last step (Issue in the same press) is refused today.
Asked: it refuses such a bill still, except where every stock posting of that transaction is an arrival which this very bill clears, and the bill's entry is its own and not the stock's. No grant, no right, no new reader. In one plain sentence: *a supplier's bill may be booked in the same press as the goods it is for, and with no other goods.*
Tried in a throwaway copy on a throwaway database, not in this branch: with that one change the example goes whole (stock 120.00 / owed without a bill 120.00 on the day the goods came; owed 120.00 / payable 120.00 on the day of the bill), and nothing else beyond the list is needed. Until the yes a list goes up to the drafted bill, and its own button issues it.

**For the owner first: no new role, right, table, table grant or function grant.** One new column: `platform.bill_clearing_claims.movements`, which arrivals a bill clears, written before its entry. It holds IDs only and nobody reads it but the database's own functions. If the build finds that more is needed, it stops and it stands here.

Second reading: the eight points and all "take along" of `reviews/BILL-FIRST-1-design.md` (20e554646) are taken in with the rulings of the brief; where, stands as (R1) to (R8).

**The test of RULE ZERO.** Which blocks make this, and can a company build the same in Customize without us? Steps of an action (`addLinkedStep`), the button that makes a record, a type's posting, the limit of dates: yes, on its own record types. All tests stand on "Reed papers", "Reed orders", "Reed arrivals", "Reed bills" and "Loose arrivals", which no code names.

## Blocks near this one
| Block | What happens to it |
|---|---|
| Steps of an action (`linked-step.ts`, `STEP_CATALOG`) | widened: one new kind, `moveGoods`; `move`, `makeRecord` and `setField` may stand on what an earlier step made; a day may come from a field |
| Issue as a step (`issueBill`) | widened: also a supplier's bill beside an arrival, and a record that exists |
| Comparison of a bill (`receiptComparison`) | widened: the order side may be left out |
| Dates far away (`declareFarDates`) | widened (built, b7f44788b): how many days back goods may be dated |
| Goods go back (`draftGoodsBack`, `sendStockBack`) | widened: also out of an arrival without an order |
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
3. **One yes.** It binds the digest of all that, and the day and time of every arrival by themselves: today's `figuresDigest` replaces a day with a time by "at the press", and keeps doing so only where nobody chose the time. Anything moved since: nothing happens, and the page names the step that changed.
4. **Every right.** Each step goes through the ordinary door of its own operation (`#invokeOne`): its permission in the record's company, at the policy epoch the press holds, and the engine's own grant in the database. Nobody gets a right by a chain. A person without one of them reads which step stops it, not its figures.
5. **Nothing by itself.** `moveGoods` and `issueBill` are posting entries: no company rule, workflow, assistant or code of a company may do them (`proposable` never, channel UI only). They may propose the change or prepare the paper.

## The steps
- `moveGoods`: any document whose own button moves stock: goods in, goods sent back, taken in again, a return, a transfer document, finished goods. Told by its posting binding, never by a type. It stands on a record a step made, on the pressed record or on a linked one.
- **A rental unit coming in** is the existing step Return (`booking`), which moves the unit's stock already. Nothing is built twice.
- **On what a step made:** `madeBy` names the step. Allowed there: a move (Open, Mark ready), a button that makes the next record, a field, `moveGoods`, `issueBill`. A record is posted once in a list, and nothing sets a field of it afterwards.
- **A move of a made record runs through its own operation** (`#invokeOne`), as its button does: with its rules, its progress and the cap of the order (R2). Two rules are lifted for made records only: M7 ("records progress") and "moves first, then drafts". For a linked record both stay.
- **The order decides nothing by itself:** an order whose Open needs a yes, and a list of which one step needs an approval, are refused when the list is read (below).
- **The list may end at the drafted bill** (R6): a company simply leaves the last step, Issue, off. The bill then stands as a draft and waits for its yes; its own button issues it.
- The limit of ten steps stays. The example needs nine: order, open it, arrival, its day, mark ready, receive, bill, its day, issue.

## The day of the arrival (R1)
`setField` gets `{ kind: 'field', fieldId }`, a date of the pressed record. Into a date as it is. Into a date with a time:
| What the items of the document did since | The time |
|---|---|
| no valued movement on or after that day | 00:00 of that day in the company's calendar |
| the last one on that very day | right after it (one millisecond) |
| one on a later day | the paper's day cannot stand: the cost of what moved is fixed. The review says so before the yes, names the item and the earliest day that works, and offers that day: right after the last movement. The yes covers that day; the paper keeps its own |
The offered day is worked out under the stock keys, again at the yes; another one than was read: "changed". The cost rule (`stock_require_append`) is not changed. **The owner should know:** goods of 30 November whose item moved on 1 December stand in stock and in the books on 1 December. The bill keeps its own day.
Days back and the closed month are asked of the day that is offered.

## Locks and their order
As today (`#lockStepList`), with what is new in **bold**: stock keys; the press's own key; release; the engines' keys, sorted, **with the key of "the same paper" among them, each in a statement of its own**; number series of what is made; rows, deepest type first, **with every record that waits for these goods or that an arrival brings them in for (R4)**; then the plan of entries: series of issued numbers **(also of a supplier's bill)**, items ascending, stock period, books.
- **Stock keys** come from the item and place on the lines the chain starts from, followed through the copies of its buttons when the list is designed. A list whose arrival gets its item or place from anywhere else is refused in Customize, so no press can say "try again" for ever.
- **Who waits for the goods** is read by the two functions the posting itself uses (`waitingHosts`, `lockArrivalHosts`), before the plan, as `line-put-back.ts` does. After the plan the posting finds them held. A two-session test: a job that waits is finished while the chain runs.
- **The plan** counts an arrival like a slip, a supplier's bill like an invoice (`listEntries`, `issuePlanned` learn the payable side).
- **A bill beside an arrival (R3):** `open_item_post_claimed` writes the IDs of the arrivals it clears on its claim before the writer runs. `ledger_entry_planned` reads them there and lets the entry through only if there is at least one and each was written by this very transaction. An older one among them: refused, also when the others are new. Its rows are then never waited for behind the books.

## Never twice
| What happens | What stands |
|---|---|
| The answer is lost, the page is sent again | the press's key: the first answer is told again, nothing is done |
| Two people press at once | the paper's row is locked; the second reads that it is Booked, and nothing is written |
| The same person presses in two windows | the same |
| The same paper is entered a second time | `guardMove` with `noOther`: "Another Reed paper with this Supplier and Number is Booked already (P-7)." It sees every paper of that company and type; who may not read that one is told "Another one is Booked already." Asked under a key of the chosen fields, so two at once cannot both pass |
| The bill is void | the ready-made sets have a move "Take back" out of Booked; the paper is then Entered again and counts as no other |
`noOther` needs no function of its own: guards are asked by the interpreter as the module's own role inside the press, which reads all records of the company, as `linkedHere` does today; what a person is told goes through their own right to read.

## The comparison without an order
- Chosen per kind of bill: against the order and the arrival (as today, same bytes), or `arrivalAccountRelationId`, the arrival's own supplier link: against the arrival only.
- Then supplier, item, unit and currency are compared with the arrival; the arrival's price stands in for the ordered one. `billPrice`, a part billed and a void go on from the arrival's own cost as before.
- **An order is never hidden (R8):** where the arrival line has a live order line, it is compared too (supplier, item, unit, currency), and where the bill line type has a link to an order line it must name that same line; left empty it refuses (`billClaim.orderLineMismatch`). So a question about 13.00 against an ordered 10.00 is always asked.
- One kind of bill links to one kind of arrival line. A kind of arrival that counts on an order always names it, so one bill cannot hold an arrival with an order beside one without.
- **Goods that came alone go back alone (R7):** `draftGoodsBack` and `sendStockBack` take an arrival without an order: no order line, no progress. What may go back is capped by the arrival itself, in the database, as today (`inventory_back_position`). 2 of 10 at 12.00: 24.00 less stock, 24.00 less owed; after the bill it waits as "credit expected", and the supplier's credit names that return.

## Days back (built)
- `stockBack`: 0 to 3,650 days, for one record type or for all, and only for documents that bring goods in or send them back. Counts, transfers, slips, merges and units handed over keep 7. The type's own number wins; nothing chosen: 7. Only in Customize, by who may change the design; closed in the real sign-in until it is opened.
- Asked by the posting kernel from the release the press is pinned to. The closed stock period is asked after it.
- **A closed ledger month or a missing account (R5):** by hand an arrival is then held, as today. In a list it is refused with the month or the account by name: either all of it stands in the books or nothing.

## Items with a lot or serial number
The paper's line may carry the number and the button copies it. A followed item without one is refused by the arrival's own review, in its words, before anything is written.

## Every new refusal, in words
| When | Words |
|---|---|
| the arrival cannot stand on the paper's day | (no refusal, a line above the yes) "Filter F-10 moved on 14 December, so these goods come in on 14 December, right after that, and not on 10 December." |
| the date is empty | "“Came on” is empty, so “Received at” cannot be set. Fill it in first." |
| too far back | "These goods came on 1 December. Goods on “Reed arrivals” may be dated up to 7 days back." |
| ledger month closed | "The books are closed through 30 November, so these goods cannot come in on 30 November. Nothing was done. Ask your bookkeeper to open the month." |
| an account is missing | "The account for goods received and not billed is not in use. Nothing was done." |
| stock period closed | as today |
| Issue waits for an approval | "“Issue” of this Reed bill needs a yes first, from: Purchasing lead. Nothing was done. Go on by hand: press Make the order, …, then ask for the yes on the bill." Found in the review, before anything is written. Both ready-made sets keep these buttons |
| a right is missing | "You can't use Receive stock on what this makes. The whole action waits for somebody who may do every step." |
| no arrival, or two | "There is nothing to receive: no record was made." / "More than one was made, and a step takes only one." |
| the supplier differs | "The supplier on this bill is not the one on its arrival." |
| the paper is there already | above |
| something changed | "What “Receive stock” would post changed since you read it, so nothing was done." |

## Ready-made, as data
Two entries beside the trade steps of the starter, each a list of ordinary changes a company takes, changes or leaves: **"The bill comes first"** (order, arrival and match behind the paper) and **"No orders"** (paper, arrival, bill compared with the arrival). A third set-up under other names is a test only.

## Controls (only silent harm)
a bill of a new and an older arrival inside a plan; progress and its cap left out of a move; an arrival held in a list; goods back beyond what came; a right not asked in a chain; a figure moved after the yes; a chain done twice; the supplier not compared without an order; an order's price hidden by the choice; the arrival's day moved after the yes; days back over the limit; a closed month; the same paper twice at one moment.

## Out, and where each would join
- Tax that is not claimed back, in the cost of goods: `open_item_post_claim_plan` refuses it (`billClaim.taxNotClaimed`); it joins there, beside `priceDifference`.
- Freight on the goods' own bill: `bill_issue_exact_review` wants every line to be goods; a line without an arrival would become a cost addition (0261).
- Goods on the way: an account and an entry before the arrival; a posting of the order.
- Consignment: an arrival without a clearing entitlement.

## Every function that is stated again
| Function (last text) | What changes, in one sentence |
|---|---|
| `staff_member_closed_part` (0396) | how many days back, the comparison with the arrival alone and "the same paper" stay closed in the real sign-in |
| `staff_part_waits` (0395) | the same for a whole set of changes |
| `bill_issue_exact_terms` (0181) | the order's part is left out where the bill type says so, and the arrival's supplier link is read |
| `bill_issue_exact_review` (0348) | compares with the arrival alone, and with an order wherever there is one |
| `bill_issue_exact_lock` (0181) | locks the order's rows only where there are any, and the arrival's header for its supplier |
| `match_posted_source` (0171) | finds the posted arrival also without an order line, by the arrival's own line |
| `open_item_post_claimed` (0348) | writes which arrivals the bill clears on its claim before the entry |
| `ledger_entry_planned` (0311) | lets a supplier's bill stand beside an arrival of the same transaction, read from that claim |
| `stock_books_receive_whole` (0261) | inside a list an arrival that would be held is refused, with the month or the account |
Each keeps its owner, its grants and its callers. `ledger_write_entry`, `ledger_plan_entries`, `stock_require_append` and all sums are not touched.

## Order of work
1 days back (built), 2 the arrival alone, with sending back, 3a steps on what a step made, 3b goods and bills as steps with the plan, 3c the same paper twice, 4 the two set-ups and the clicks.
