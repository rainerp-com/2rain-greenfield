# CREDIT-PART-1 — Credit part of an issued invoice, and use a held deposit in one press

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Base `packet/BATCH-253`, `claude/older-controls-254`, `packet/THREE-IN-ONE-1`, and `packet/OWNER-PURCHASE-2` 2ce80aab9 (accepted): the credit note this packet extends is only there. Critical: migration `0231_open_item_credit_lines`. Provisional: 0231, reader rung 145, shards 208 and 209.

## Start
- **Exists:** a credit note with typed lines and one chosen account (OWNER-PURCHASE-2); the refund block, which pays back any posted credit; release, void and apply as three confirmed operations (DEPOSIT-HOLD-1); a host that runs several writes in one transaction, with grants bound to it (0105, built for record import).
- **Missing:** a typed credit knew no invoice line, had no limit and followed today's account map. Using a deposit took three confirmations, with a state in between where money was released but still booked as held.
- **Slice:** one more choice in "New credit note", and one more form under "Show held amounts". Both run the existing operations. No new change kind, permission, grant, table or AI exception.
- **Left:** see Follow-ups.

## Claims
1. **Set up.** In "New credit note", under the account, choose "The invoice's own account, line by line". Each credit then names one invoice and each of its lines the invoice line it takes back. Approval rebuilds the change; the assistant has the same choice.
2. **Never too much.** Per invoice line, a credit plus every issued, not void credit before it takes at most what was billed. Naming a line twice, or two people crediting the last part at once, does not get past it. The refusal says what is left.
3. **The exact opposite.** The credit goes back to the accounts of the invoice's own entry, also after the account map was changed. It posts on its own date: not before the invoice, not in closed books.
4. **Refused in words:** another company's, customer's or currency's invoice; another invoice's line; a draft or void invoice; an invoice that never posted. An invoice type with sales tax, revenue recognized over months, lines that choose their account or lines that name a job cannot have such a credit.
5. **One press.** Issuing the credit also lowers what the invoice owes, as far as it owes anything. What is over stays the customer's credit: refund it with the refund block, use it, or keep it.
6. **An invoice with a live credit cannot be voided.** The credit goes first, or the same revenue would be taken back twice.
7. **The deposit.** One confirmation releases a held amount, voids its hold and, if a document is chosen, applies it there. All of it happens or none of it; a second press adds nothing; a refused press leaves an audit row. Ledger and records agree after every step.
8. **Three in one.** The distribution journey now credits the returned goods and pays the credit back (D6); the rental journey uses the deposit in one press and refunds the rest (N6). Both rows of the gap table changed because of these runs.

## How
- 0231 wraps the two functions the review and the post share, so both make the same checks. It was unavoidable: only the owner role reads the invoice's journal lines. The post runs after the locks on the customer, the credit and the invoice.
- `invokeTogether` runs each step as the ordinary operation: its own confirmation, permission decision, grant and trust receipt. A step's grant is usable in that transaction only.
- The credit's links to its invoice and lines are frozen once it is issued.

## Controls (`test/evidence/CREDIT-PART-1.expected-red.json`, 7)
`credit-above-what-is-left`, `credit-forgets-an-earlier-credit` (credited twice), `credit-of-another-company`, `credit-on-todays-account`, `credited-invoice-voided`, `held-use-all-or-none` (a deposit both held and used), `taxed-invoice-credited`. CONTROL_RESULT
The lock that puts two credits in order has a race test but no control: without it the outcome depends on timing.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)
GATES_RESULT

## Decisions for the owner (options, nothing chosen)
- **Sales tax.** (a) take the tax back in proportion to the credited line, on the credit's date; (b) at the invoice's rates and tax point; (c) leave tax credits to a full void. Until then a taxed invoice type is refused.
- **Revenue over months.** (a) lower only the months not yet recognized, as the existing "credits this invoice" link does; (b) take recognized months back too.

## Follow-ups
- **Quantities.** Owner-built customer invoice lines have an amount and no quantity here, so a credit is typed as an amount per line. When BILL-TAKEN-1's Unit and quantity join, the same check takes a second column.
- **RETURN-PART-1 slice 3, join note:** a confirmed return offers this credit filled in. Place: "PLACE FOR RETURN-PART-1" in `three-in-one-distribution.test.ts`. Create the credit draft with `Invoice`, `Invoice line` and amounts; nothing is posted by offering it.
- **Release, void and refund in one press** needs two journal entries in one transaction, which the ledger refuses (0074). So giving the rest back stays one more confirmation.
- The invoice line picker shows a line's own words and lists lines of other invoices too; a wrong one is refused at Issue. A "Credit this invoice" button that fills the lines is not built.
- Adding sales tax to an invoice type that already has a line credit is refused until the owner has ruled. Supplier bills keep the typed credit only. A job's margin does not see a credit, because its invoices do not name the job yet (R4).
- A press on held money whose grant was reviewed but not used can still be used as the single step it names; that is today's Release, Void or Apply.

## Not verified
NOT_VERIFIED

## Test it yourself
1. `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`, then `node --import tsx --test test/postgres/credit-invoice-lines.test.ts` (5 minutes): CAD 100 billed in two lines, credited in parts, every refusal, and the books after each.
2. `node --import tsx --test test/postgres/held-money-one-step.test.ts` (5 minutes): CAD 300 held, 80.05 used in one press; then a press that cannot finish and leaves nothing behind.
3. By hand: Customize, "New credit note", the invoice type, "The invoice's own account, line by line"; publish. New credit: customer, invoice, then per line the invoice line and an amount. Issue: the review says what the invoice will still owe. For a deposit: the receipt, "Show held amounts", "Apply it to", an amount, "Review held money", Confirm.
