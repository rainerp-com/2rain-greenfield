Verdict: REVISE
fc5f3327b24842088d25c6f162c17c4af4308c7d

Full code read of 3a11c645a..fc5f3327b, git reads only; no test was run by the reader. One blocking finding, in rights. In money and stock none.

## Blocking

**B1. "No other says the same" names a record of somebody else to a person who may see only their own.**
Where: `packages/postgres-provider/src/same-record.ts:153-162`.
- The refusal asks two things before it tells the name: may this person read the type (`names.mayRead`), and is there a title (`names.title`). Neither knows of "sees only its own records" (READ-SCOPE-1). `#grantedReads` (`module-runtime-interpreter.ts:7610`) decides the right to the type's get in a company and never asks `ownRecordsFor`; `recordNames.title` (:18911) then reads the name by ID. The comment at :155 ("one that this person sees only some of") says it is covered. It is not: the title is null only when the type may not be read or the name is empty. `test/unit/same-record.test.ts` proves it with a title that the test itself makes null.
- The design can be published: `role-reads.ts:120` lets a type's own `stateMachines` stand beside such a role and `:205` rules `conditions` as "names only itself". That was true of the older conditions; this one is the first that reads OTHER records of the same type.
- Example, on a company's own type: "Reed papers", a role "Buyer" that sees only the papers that name them, and the guard on "Check" with Number and Supplier. Buyer A has paper "First letter", F-7 of Grower A, 6,000.00, Booked. Buyer B enters F-7 of Grower A and presses "Check". B reads "Another Reed papers record with this Number and Supplier is Booked already (First letter)."; the fact also carries A's record ID and stage. Everywhere else A's paper answers B as one that does not exist.
- Not reachable with the ready-made "Book it" on the same type, because steps on an action refuse such a role. Reachable with the guard alone, which any company can make.

Cure: name the other record only when it passes the person's own-records condition in its company (`ownRecordsFor` with `isOwnRecord`, as `#startReads` does at :2612); otherwise the sentence without a name, "Another one is Booked already.". Test in PostgreSQL with a role that sees only its own: their own other paper is named, somebody else's is not, and both are refused.

## Small, not blocking

1. `module-runtime-interpreter.ts:6823`: "who waits now" is asked again only `if (goods && hosts.length)`. Where nobody waited at first and one begins to wait while the list waits for its rows, that newcomer is locked by the posting, behind the books. No wrong figure: at worst a deadlock and "try again". Cure: leave out `&& hosts.length`.
2. `copy-day.ts:161`: the movement is joined by `sourceLine::text`, so no index on the column can serve it and the read grows with all movements of the company, once in the review and once at the yes. Cure: cast the arrival line's ID to the column's type instead.

## Read and found right

**1. The check at the end.** `bill_claim_posted` in 0402 is the tighter form as worded, clause by clause, with SECURITY DEFINER and the search_path stated; 0248's trigger is untouched.
- A second arrival, a line with a cost that is not billed, goods that leave, a take-back, another company, an older arrival released now, one entry for both and a void beside an arrival are each refused. Each has a row in `bill-first-beside.test.ts`, and two are pressed whole (a second arrival, goods that go back).
- 6 of 10: 72.00 cleared, 48.00 owed.
- A held arrival is refused in `stock_book_document_v7`; the mark only makes it stricter. A changed price gives another digest and stops at the yes.
- `ledger_entry_planned` takes only claims whose movements this very transaction wrote, of planned items; without `movements` it refuses.
- The other nine functions differ from their last text only where the record says. All are CREATE OR REPLACE with the same signature, so owner and grants stay; no search_path or SECURITY changed but the one named. No grant, table or role.

**2. The arrival alone.**
- An arrival that an order counts is refused in four places: the compiler (`loneDeliveryPath`), `bill_issue_exact_terms` (any progress link on that line type), `bill_issue_exact_review` (any live count) and `match_posted_source`. The way with an order keeps every condition it had.
- The unit still has to be the unit of the movement, so dropping the order's quantity lets no other unit in.
- Two bills at one moment: the arrival's credit is locked FOR UPDATE and the claims are read again after it, the same road as with an order.
- Seen in the tests: parts at another price (78.00 = 72.00 + 6.00, then 48.00), void and a new bill, 2 of 10 back before the bill and never 9 more, 2 of 10 back after it with 24.00 credited. Odd cents take the shared 0348 share, unchanged.

**3. One press.**
- Order of locks: stock keys, engine keys with the key of "the same", rows, then the books. The review runs the same road and is undone, so it says the refusals of the end before a yes is offered.
- Answer lost: told from its receipts. Another day, a closed month, a missing account, a right taken away between review and yes: nothing stays; each has a test.
- The calendar is asked on the list's own connection; outside a list as before.

**4. The same paper.** It looks in the company of the record, past what the person may read, archived ones too. Two at one moment: one key. Booked, By hand and Bill void all count, so 10 filters never become 20 and a 6,000.00 paper done by hand is not entered twice. Only the naming fails (B1).

**5. Rule zero.** `bill-first-steps.ts` is data: names looked up, each part a form of Customize. No engine names a type; the tests stand on types with other names, and the nine steps are chosen one after another in the forms. Days back is the company's own number, for one type or all; without it 7, and the closed month is asked after it.

**6. Signed-in store.** Closed in SQL and in TypeScript alike: `madeBy`, `posts`, a copied day, `noOther`, `stockBack`, receiving and sending back; `billArrivalAlone` waits under its own name.

## Joins

- **BATCH-286** (9ed3e1ee3): 0402 is taken there (`0402_books_gaps`). It restates none of the ten functions; the texts copied here only moved up a number (0394-0401 became 0395-0402), so renumbering is enough. The older controls that both sides repointed conflict: point them at the new number, then take both snapshots anew.
- **TAX-IN-COST-1** (5a5de2d30): two functions are restated by both, `bill_issue_exact_review` and `open_item_post_claimed`. Whichever comes last must hold both texts: the tax on the claims AND `movements`, `alone` and `receiptId`. If its text wins as it is, "Book it" is refused (it fails closed); if this one wins, the tax falls out of the cost without a word, so that is the one to test. Its `stock_books_send_back` and `bill_void_exact` write claims for goods that go back and for voids; both stay refused beside a bill, as they should. Test after the join: a bill with 6.00 of unclaimed tax booked in one press with its arrival of 120.00, ending at stock 126.00 and payable 126.00; then the same with the bill dated before its goods.
- **MADE-COST-1** (af8e88d6c): no function in common; `stock_books_reconcile` and `ledger_mark_copied` are its and TAX's matter. Reader rung 285 is taken by both (`RATE_ASKS` there, `NO_OTHER` here): renumber.
- **CASH-BASIS-1** (5c0960e02): no function in common. Let its test hold one bill that is dated and paid before the day its goods stand, which this lane makes ordinary.
