# Settlement: what its acts can refuse

**For the owner**
1. **No company can press any of these acts.** They only know the built-in sales order, invoice, purchase order and bill, and the application no longer ships those. The code is alive in tests alone.
2. So before a lane rewrites these acts as blocks: decide whether that work is still wanted. Companies bill today with the open papers, the billing and the paper-making engines. Leaving them out takes 11 of the 99 acts off the plan.
3. The lists are made all the same: 308 lines, 126 different refusals, each opened by hand. There are 10 acts, not 11: "reopen" of a purchase order is not in this engine.
4. A person has to give little: the amount of a payment or credit, the supplier's total on a bill, a full delivery address to confirm an order.
5. Most of what blocks them lies on **another** page: prices, discounts and tax rates on the order, the currency on the customer.
6. **Worst fault (pressed in the real program).** Somebody forgets the cost on a purchase order, places it, and the goods arrive. The bill is refused because the cost is missing; the cost can no longer be filled in; the order cannot be cancelled either. That order can never be billed.
7. **Second (pressed).** A line typed by hand on a draft bill blocks posting for good, also after the line is taken off. Only a new draft helps, and nothing says so.

Marks: `RAN` (`settlement/faults.proof.ts`, 3 cases, passes), `READ`, `NOT CHECKED`. Base f8fca1f721. `X` = `packages/postgres-provider/src/settlement-capability-executor.ts`. Boxes are those of the design kept for tests, `test/fixtures/orders-design/app.authored.json`.

## Why nobody can press them
- READ: `apps/web/release/app.authored.json` holds none of `sales_order`, `customer_invoice`, `purchase_order`, `vendor_bill`, `capability.receivables`, `capability.payables` (counted: 0 each). `test/architecture/built-in-orders-exit.test.ts:1` keeps them out; `test/helpers/use-orders-design.ts:1` says the old design "never ships" and the code goes with the last of it.
- READ: the engine finds its record types by fixed names (`X:315`, `receivables-capability-executor.ts:27`), and no change kind in `packages/customization` names either capability.
- Still used from live code: `settlementExposure` and `settlementBinding`, only when a customer limit has a built-in part (`own-credit-read.ts:142`, `credit-limit-fact.ts`). NOT CHECKED: whether an older company still holds the old design. AGENTS.md says there is no production tenant.

## Counts
| Act | All | Guard | Moment | Must | Set-up | Follows to |
|---|---|---|---|---|---|---|
| post an invoice / a bill | 50 / 61 | 40 / 47 | 7 / 9 | 1 / 3 | 2 / 2 | the invoice or bill written, with its lines |
| void, both sides | 14 | 8 | 6 | 0 | 0 | the paper made void |
| pay, both sides | 20 | 12 | 7 | 1 | 0 | the payment posted, the balance lowered |
| credit, both sides | 20 | 12 | 7 | 1 | 0 | the same |
| reopen an order (sale only) | 31 | 20 | 11 | 0 | 0 | `assertRecordStateMove` and the order |
| confirm an order (sale only) | 58 | 41 | 14 | 1 | 2 | the same |

`probes/acts.tsv` also names "payables reopen". The purchase side declares four acts and no reopen (`payables-capability-executor.ts:62`); a purchase order is reopened by `purchasing-order-lifecycle.ts`, an engine outside the manifest: NOT CHECKED here.
The script alone was overturned by hand in 9, 10, 5, 6, 8 and 19 lines of these (invoice, bill, void, pay or credit, reopen, confirm). It stops where another act begins: the other methods of the same `switch`; what a cancelled or raised record asks (`docgen_restore_raised`, one line at `record-state-move.ts:230`); two triggers that look only at a reservation or at a change of stage (reasons in each `.json`).
**What the script cannot see** stands in each `.json` under `unseen`: refusals handed back as a value (`record-finish.ts:640`, `docgen-invoiced-guard.ts:610`) and what PostgreSQL itself refuses.

## Musts and set-ups
| Act | Value | When | Who gives it | Code: what is said | Place |
|---|---|---|---|---|---|
| post a bill | supplier invoice total | always, also when it is nothing | box "Supplier invoice total" at the button "Bill", marked | `PAYABLES_SUPPLIER_TOTAL_MISSING`: Enter the supplier invoice total before posting the bill. | `X:1347` |
| post a bill | that total equals the computed one to the cent | always | the same box | `PAYABLES_SUPPLIER_TOTAL_MISMATCH`: Supplier invoice total 10.00 differs from the computed bill total 10.01. | `X:1350` |
| post, both | no line made by hand on the draft | always | nobody: the form "Invoice line" / "Bill line" lets one in | `…_STATE_CONFLICT`: A bill's lines are written when it posts | `X:1234` |
| pay, credit | amount above nothing, whole cents | always | boxes "Amount received", "Amount paid", "Amount credited", marked; from the order the whole balance is filled in | `…_AMOUNT_INVALID`: An amount is a positive figure in whole cents | `X:1537` |
| confirm | ship-to street, city, postal code, country | always, also for a counter sale | four boxes on the order; the design holds them optional, the condition of the button asks for them | `RECEIVABLES_ORDER_NOT_CONFIRMABLE`: Confirm needs a complete ship-to… | `X:1739` |
| confirm, **set-up** | the customer's currency, the same as the order's | customer has a limit above nothing | page of the customer, "Default currency"; who may edit customers | `CREDIT_CURRENCY_MISMATCH`: This customer's credit limit has no currency; set the customer's currency first | `X:1768` |
| confirm, **set-up** | price, discount 0 to 100, tax rate on every line, tax rate of freight and other fee | customer has a limit; for this order **and each other confirmed order of the customer, in every company** | the pages of those orders, which are locked; who may edit orders | `CREDIT_EXPOSURE_UNSTATED`: The customer's credit cannot be checked: price every line… | `X:1791` |
| post, **set-up** | price or cost, discount 0 to 100 or none, tax rate where there is a tax code | each shipped or received line not yet billed | page of the order; only while it is a draft | `…_LINE_UNPRICED`: Every shipped line needs a price, a discount of 0-100% and a stated tax rate… | `X:1295` |
| post, **set-up** | freight and other fee not below nothing, with the rate of their tax code | first live paper of the order | the same | `…_LINE_UNPRICED`: The order's freight and other fee each need a stated tax rate… | `X:1333` |

`…` is `RECEIVABLES_INVOICE` / `PAYABLES_BILL` for the state, else `RECEIVABLES` / `PAYABLES`. At the gateway the code is the same; the empty invoice date, order or customer are musts of the record form, refused there (`MODULE_…`).
**Moments that hang on a given value:** amount above the balance (`X:1568`), a supplier invoice number that another posted bill of that supplier carries (`X:1220`; the box may stay empty). Both need the word `atMost` or "only once" in the contract.

## Choices in the code
| What | Where | It is |
|---|---|---|
| dated by its own box (sale) or by the moment of posting (purchase) | `datedAtPost`, `X:1407` | choice, fixed for each side |
| supplier total has to be typed and equal | `statedTotal`, `X:1343` | choice, purchase only |
| supplier number only once | `uniqueReference`, `X:1120` | choice, purchase only |
| unit from the order line or the receipt | `unitFrom`, `X:1300` | nothing: follows the design |
| due after 0, 15, 30, 45 or 60 days; any other term counts as **0 days** without a word | `X:243`, `X:1412` | choice with a closed list |
| all freight and fees on the first paper | `X:1310` | choice |
| a paper of nothing is "paid" at once | `X:1416` | nothing |
| limit, hold; a limit of zero is "no limit" in the built-in rule and "nothing on credit" in a company's own | `X:1755` | choice, with two meanings |
| by how much the limit is passed is told only to who sees all records | `X:1026` | guard (rights) |

**Wanted and missing.** Very small: confirm without an address; a payment without choosing a paper; pay while billing in one press. Very large: bill a part of what is shipped; one payment for several papers; a tolerance on the supplier's total; own payment terms and discount for paying early; a yes for void or for passing the limit; another currency.

## Who, where, and what it does
- Each act has its own right; **reopen asks the right to close** (`permission.sales_order_close`). Confirm runs without a second yes, the others ask for one. Inside, posting a bill also asks the right to read that bill (`X:740`).
- Post: from draft, order confirmed or closed. Void: open, or paid with nothing on it. Pay and credit: paper open or partly paid. Confirm: draft order. Reopen: closed order without a live invoice.
- It changes invoices, bills, payments, credits, balances and the stage of the order. It books nothing in the ledger, moves no stock, touches no booking and no right.

## Faults of today
1. **Dead end, RAN.** Cost missing on a placed, received order: bill `PAYABLES_LINE_UNPRICED` (`X:1295`); filling in the cost `MODULE_OPERATION_PRECONDITION_REFUSED`; cancelling `RECEIPT_QUANTITY_OUT_OF_BOUNDS`. "Place order" never asks for the cost. READ: the same on the sale, where Confirm looks at prices only when the customer has a limit, and for a missing tax rate of freight.
2. **Dead end, RAN.** A hand-made line on a draft bill, then archived: still refused, because the question at `X:1226` does not leave out archived lines. A fresh draft posts.
3. **No way out on the page, RAN and READ.** A bill of 0.00 is "paid" after posting. The engine lets it be voided (pressed), but the button is only there for "open" (`X:1486` against the condition of `vendor_bill_void`).
4. READ. The limit check of one order fails on a missing price in **another** order, and does not say which. The same words come when the company's own records lack an amount (`X:1648`).
5. READ. Counter sale confirms first, so a sale over the counter needs a delivery address. Whether the page fills it in: NOT CHECKED.
6. READ. "Reference" is a marked must for a payment to a supplier; no code uses it.

## Checked
- 30 of the 126 drawn (seed 20261230) and sorted again before looking at the first answer: **0 differ**. The same reader did both.
- Each of the refusals the engine's own tests name (`receivables`, `payables`, `customer-credit`, `acct-doc-baseline`) stands in the lists. `PAYABLES_ORDER_BILLED` belongs to the life of a purchase order, another engine.
- `receivables.test.ts` RAN before anything was written: 2 pass. The other tests were not run; no product code changed.
- Clock (`settlement/clock.txt`): 7 minutes for all 10 lists. The shared code was opened once, so minutes for each act would be made up.
- **Wishes for `refusals.mjs`:** follow only the branch of a `switch` that `fixed` names; show the code behind `spec.codes.x`; keep `fixed` of TypeScript away from SQL (a fixed `action` hid `0070_record_creation_occurrences.sql:47`); read the `WHEN` of a trigger; follow a refusal given back as a value.
