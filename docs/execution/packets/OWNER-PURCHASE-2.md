# OWNER-PURCHASE-2 — An owner buys an order that arrives in parts, checks and pays the bills and uses a supplier's credit by clicking

Status: STOP (gates still running in the lane; see Gates)
CI tier: pending full
Base `packet/OWNER-DISTRIBUTION-1` `6eb7d0592`. No migration, no permission or grant, no Critical-list file, no workflow dispatched. Shard 181 is provisional.

**Exists (each step tried on the signed-in staff pages first).** An order with a supply plan, received in parts, each arrival at its own cost; "On order" on Stock by item is what is still to come (BUILDER-SUPPLY-REMAINDER-1). A bill against one arrival clears exactly its receipt (`bill_issue_exact_review`, 0181: supplier, order line, item, unit, whole unbilled quantity, price); the draft's page compares it with the receipt (`saved-charge-differences.ts`). A payment applied in parts. An open-item engine that can already post a lined supplier or customer credit (`open-item-posting.ts` role table).
**Missing.** No way in Customize to design a credit note; nothing on the page about an arrival already billed, nor about goods received at another price than ordered; two refusals without a reason; goods back to a supplier (gap 1).
**Slice.** One generic form, "New credit note", for a supplier's bill or a customer's invoice, and the assistant's same choice; the page sentences; one clicked journey over the whole cycle; every gap listed.

## Claims

1. `owner-clicks-part-purchase`: an automated test, acting as the owner in a real browser, from a blank company and by clicking only, ordered 10 at CAD 2.50, received 4 at CAD 2.50, read 6 still to come, received 6 at CAD 3.25, drafted a bill for 5 at CAD 3 and read on its page both differences, corrected and issued it (CAD 10), drafted a second bill for the same arrival, read that it is already billed and left it unissued, issued a bill for the second arrival (CAD 19.50), paid that CAD 12 and CAD 7.50, and used a CAD 5 supplier credit on the first bill. The same hosting steps come first as in the purchase (install, invitation, storage drafting on); home and the invitation are opened by address. Request log one for one; debts exactly the two hosting steps.
2. After each arrival Stock by item and Inventory value show quantity, what is to come, value and average cost; at the end the value page (CAD 29.50), account 1200 and the stored movements are equal, payable is CAD 5, received-not-billed is 0.
3. A credit note posts against the one account its author chose (Expense or Other expense for a supplier; Revenue or Discounts given for a customer), never cash or a stock account; approval rebuilds the whole change; the assistant's draft is the form's change, member for member.
4. A bill's page names other issued bills for the same arrival, and what stays unbilled, only from lists and records the person may read; if that list cannot be read whole it says nothing about other bills. Nothing is posted from these sentences: the database's own check still decides.

## Gaps (none built; each needs an engine block, a migration or an owner ruling)

1. **Send goods back to a supplier at the cost they came in at.** A stock return can only mirror an issue (`document-posting-schema.ts`: every `return` names an `issueOperation`), and a received arrival is final. "Take stock · Moving average cost" would take them at the average (CAD 2.95, not 2.50) and book cost of sales, so the journey does not do it. **This part of the brief is not delivered.** Block: a return binding for a priced receipt that mirrors its movement, retires its received-not-billed credit or needs the bill voided first, and reopens the order line (posting kernel, migration).
2. **A price difference cannot be issued.** A bill at another price than the receipt is refused; the draft can only be corrected. Block: the variance account, reserved for the owner (ADR-0093 §3). The page says no account has been chosen.
3. **Part of an arrival cannot be billed**, nor one arrival on two bills: 0181 takes the whole unbilled quantity. Block: partial relief in the issue check (migration).
4. **A credit is not tied to goods, a bill line or tax.** Its amount is typed; it lowers an expense, not the stock's cost. For returned stock that is the wrong account: it is for an agreed reduction. Block: gap 1, then a credit that clears the return.
5. **The order page does not show received or left per line**; only the per-item total is shown. Same block as OWNER-DISTRIBUTION-1 gap 3.
6. **Pickers show only a line's own words**, so two arrivals with the same description cannot be told apart on a bill line; the journey words them differently (STAFF-PICKERS-1's topic).
7. A bill is typed by hand; no "bill this arrival" step fills it. On Edit a saved line's figures can change but its links (order line, arrival, product) are fixed, so a bill made for the wrong arrival is left unissued and typed again.
8. The differences show for a bill with one line, or for the selected line of several. The refused Issue page links back to the bill rather than repeating them: comparisons are read only inside a page's own read snapshot.
9. The credit's pages say "Review payment" and "Payment available"; Customize still says "Supplier payment" sections for payments only.

## Controls (`OWNER-PURCHASE-2.expected-red.json`)

`billed-more-than-received-silent`, `credit-against-unchosen-account`, `credit-against-the-wrong-direction` (unit), `same-arrival-billed-twice-silent`, `part-purchase-request-beside-browser` (journey). "Goods sent back at the wrong cost" has no control because the step does not exist (gap 1); the journey asserts that a received arrival offers none and that no third stock movement was stored.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)

PENDING

## Test it yourself

1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/owner-clicks-part-purchase.test.ts` (about 10 minutes): `ok 1` and the two hosting debts.
2. By hand: open a record, More, Customize, "New credit note"; choose a bill type and Expense; the preview says "Issuing a credit debits payables and credits Expense". Publish it, issue a credit, press Show open balances and use it on a bill.
3. Draft a second bill for an arrival that is already billed: its page says "Already billed on SB-000001: 4 EA of this receipt line. 0 EA left to bill."

## Decisions

- The credit note widens the settlement change (an account in place of cash, lines in place of one amount) instead of adding a change kind; the form is its own section so payments are unchanged.
- Two accounts per direction are offered, and none is preselected.
- Tax: a credit calculates none, as the bills it lowers; the form says so. No tax ruling is made.
- Existing tests edited because a form or choice was added beside the ones they count: `surface-runtime-contract` (3 to 4 and 4 to 5 forms, with new checks on the added one), `bank-receipt-selection` (finds the receipt choice among several). `staff-receipt-payable` gained three checks.
- Edits outside the topic: settlement drafting and its form (payments), `plain-refusals.ts` (one database refusal gets a sentence), the assistant's choice list. OWNER-DEPOSIT-1, AI-NEW-RECORD-1 and PRICE-FORMS-2 edit the same large files elsewhere.
