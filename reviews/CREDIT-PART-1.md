Verdict: ACCEPT
6e8c72aabed1e7192b0592d1440f20fedc1638f2

Round 3. Read only: no test, control or migration was run. Read: the four commits after 7b829dbc7 (no merges among them), the ruling in ROUND-254 line 90, the record, and the older code they call. The second review is kept as CREDIT-PART-1.r2.md. B1's rest is closed as ruled. One question for the orchestrator is under "To decide"; it is outside the ruling, so it does not block.

## Blocking
None.

## B1 (rest), point by point
- **Cause closed.** `#unusedCredits` now reads every issued, not void credit note type of the release in the states open, part settled and settled, and names its total less its live uses on invoices. Before, it read only `open`.
- **My arithmetic, typed credit of 100** (total less uses on invoices; "paid back" is the live uses on a cash refund):

| What happened to it | Under "already taken off this invoice" | Under "not used on any invoice" |
|---|---|---|
| nothing | - | 100.00 |
| 40 on another invoice | - | 60.00 |
| the same, then 25 refunded | - | 60.00, of which 25.00 paid back |
| 40 on this invoice, 60 refunded | 40.00 | 60.00, paid back |
| 100 refunded, by cash or straight from the bank | - | 100.00, paid back |
| refund taken back | - | 100.00 |
| held for a record | - | 100.00, not said to be held |
| 100 on another invoice | - | not named (see To decide) |
| void | - | not named |

- **Straight to the bank:** in BATCH-255 such money still posts under the cash role with another account, so a refund counts as "paid back" and a receipt is still not a credit.
- **Uses taken back:** an unapply archives the row, and archived rows are not summed. A draft refund has no use yet.
- **Company, customer, currency:** all three are in the query, under the runtime role. A credit in another currency or of another company is not named; the record says same currency and customer.
- **Many credits:** newest first, 20 named, the rest counted ("5 more not shown here"). The count is right also when some of the 20 may not be read.
- **Not readable:** it is asked first, then said as "1 credit not shown here": no number, no amount, no "paid back". No denied row is written.
- **Refund suggestion:** with such a credit, all four page sentences now say to check it before refunding, and they stand after the warning. Without one the older words stay, and they are true.
- **Page, Confirm, assistant:** all three show the same review text. The page adds what the invoice will owe; the assistant only issues, lowers no invoice and suggests no refund.
- **Books not started:** `#creditsOnInvoice` follows `open_item_invoice_credits` clause by clause (states, archived rows, own credit left out, a line credit counted once and whole). It only names; the limit stays the database's.

## The smaller points of the ruling
- **"Changed" on held money:** said only for keys of a changed figure or state. A changed policy, or a missing, used or expired approval, has its own true sentence; every other key says "could not be used in this way". `recordMissing` as "changed" is right: the page had just shown that line.
- **Trigger function:** the record names `open_item_verify_credits`, why it runs with the owner's rights, that it only reads and can only refuse, and that nobody can call it. This agrees with 0231.
- **No migration, limit, permission, grant or tax rule changed.** The diff has nothing under `db/`. Production build: recorded with 0 errors.

## To decide (orchestrator; not asked for by the ruling)
**A typed credit fully used on ANOTHER invoice is not named.** Invoice A of CAD 100 is paid, the goods come back, a typed credit of 100 is issued and used on invoice B. A line credit of 35 + 65 on A then names nothing and says "refund it or use it on another invoice": 200 given for 100 of goods. It is the same harm as B1, by the other ordinary way out of a paid invoice. The ruling and my round 2 asked only for the part on no invoice, and the lane did exactly that. There is a reason to leave it: that credit counts against B, and naming all such credits warns on every customer with a normal history. If you want it said, one more sentence is enough, for credits dated on or after the invoice: "Also used on other invoices since: GC-1 (CAD 100.00)". RETURN-PART-2 is the natural place, because it offers this credit for goods that are usually paid for.

## Not blocking, one line each
1. A credit dated before the invoice is left out in silence, also an open one that round 2's code still named. Round 2 suggested this, but a business that bills afterwards can give a credit on the 20th for an invoice dated the 31st. Better: count them ("2 older ones not shown").
2. The warning list is not part of what Confirm binds. If a colleague issues and pays back a typed credit between review and Confirm (15 minutes at most), it is not said. The limit is not affected: a credit USED on the invoice in that time still makes the review stale once the books have started, and the database refuses too much in any case.
3. "Check the other credit named above" is not quite true when that credit is only counted because the person may not read it. "The other credit mentioned above" is always true.
4. The other order has no warning: line credit refunded first, a typed credit issued afterwards. A typed credit names no invoice; older behaviour, never in this packet's scope.
5. The query reads all matching credits of the customer before it cuts to 20, with one sum per kind of use. Fine at normal size; not measured.
6. `balanceFieldId`, `open`, `numberFieldId` and others in `creditUses` / `creditors` are no longer read by the review, and the comment "tells whether it is used at all" is out of date. Leave the binding as it is; correct the comment.
7. `three-in-one-distribution` took 308 s beside two other suites (217 to 278 s alone in round 1, before this round's code): watch it against the 300 s limit on GitHub.

## Tests and controls
- The PostgreSQL case is the review's own example: paid invoice, typed credit refunded, line credit reviewed. It also covers void, older, 60 free of 100, 25 paid back of 60, books not started, and the order of words on the page.
- `typed-credit-paid-back-not-named`: its `original` occurs once; it puts the old filter back; the refunded credit is then `settled` and drops out, so the named assertion goes red for the declared reason.
- 119 controls of all packets point at files changed in this round: each `original` still occurs exactly once (counted by script).
- No assertion was removed. Two patterns lost the word "yet", because the sentence did; the negative one became wider, not weaker.
- **No test for:** the cut at 20, another currency or company in the new query, a held credit on PostgreSQL (only the rule that sorts it, in a unit test), an unreadable credit in the new list (tested for the counted list, same function). By reading all are right.
- The record-claim head is 7bdef5ac8; after it only the record changed.

## Join notes
- **Order:** 0231 becomes the next free number after 0239. SUPPLIER-CREDIT-1 wraps the same two functions (`open_item_post_facts`, `open_item_post_plan`) under other names: they stack in either order. A later migration that replaces either whole, instead of renaming, removes the limit silently.
- **BATCH-255 (ebda71724), conflicts that need meaning:** `open-item-capability-executor.ts`, catch of `#reviewVisibleDraft`: keep both, the credit refusal first, then the cash account choice. `linked-document-draft.ts`: `credited` and `straightToBank` stand in the same argument place: two arguments, both passed on and both compared in `matchesLinkedDocument`. `three-in-one-setup.ts` and four journeys as in round 2. The rest are lists.
- **Numbers:** operation reader 145 is taken in BATCH-255, whose readers go to 150 and shards to 242: this packet's reader and its shards 208, 209 and 211 to 213 move.
- **SUPPLIER-CREDIT-1 (6350c3b5a):** five conflicts in the executor. In the success branch of `#reviewVisibleDraft` BOTH must stay: `creditedGoods` returns for a supplier credit, `counted` for a customer one. An early `return reviewed` from either side drops the other's warning without an error; run both packets' typed tests after the join. Its readers 145 to 148 clash as well.
- **BILL-TAKEN-1 (436e3a656):** `plain-refusals.ts`, keep both. When unit and quantity join, limit the credited quantity too.
- **MERGE-RECORDS-1 (6518e900a):** lists and journeys only. Finished documents keep the merged customer, so a paid back credit under the old customer is not named when an invoice of the kept one is credited: the warning compares the customer's id. Say so there, or follow the merge.
- **A new kind of money account** must join `RECEIVED_MONEY_ROLES`; otherwise a refund from it reads as "used on an invoice" and is no longer named.

## Not verified
Nothing was run: tests, controls, the production build, GitHub times. The figures come from the lane's record. The lane itself did not run again the ten older controls or the compiler, integration and agent suites; full CI must.
