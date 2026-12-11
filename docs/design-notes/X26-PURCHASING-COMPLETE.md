# X26 · Purchasing complete: supplier bill matched to PO and receipt, supplier returns and credits

Design note, cloud lane DESIGN-COMMERCE, 2026-11-29, docs only, main `3a4a20f`. Read: payables capability
(`payables-capability-executor.ts`), `commercial-amounts.ts:133-165` (`threeWayMatch`), `commercial-read-model.ts:494-505`,
`inventory-landed-cost.ts:35`, `inventory-valuation.ts` (moving average per currency pool), `purchasing-sales-v1-plan.md:812`
(returns to PUR-3), SALES-PARITY (customer returns need their own posting family), `G12-DOCUMENT-POST.md` (slice 3 =
payables posting), `posting-kernel-guarantees.md`, probe `gap-discovery-commerce.md` and gap-discovery D5.

**Most general form (rule 17).** "A supplier document matches, line by line, the receipts and order lines it pays
for, within declared quantity and price tolerances; a variance beyond tolerance holds it for a person with authority;
a return to the supplier is a stock issue against the original receipt line at that receipt's cost, which reduces what
may be billed and creates an expected supplier credit that a supplier credit note settles." Unchanged users: every
business that buys stock or parts (distributor, fabrication material, repair parts, rental consumables, handyman
van stock) and, mirrored with direction flipped, customer returns (RMA). Services and freight bills are the same
document with two-way (PO only) matching.

## 1. What main does today (facts)

- PO (approvals, amendments), goods receipt (initial/correction/reversal) posting stock at known or absent unit cost.
- Vendor bill: at post it bills **received-not-billed quantity at frozen cost** (so quantity over-billing cannot post);
  dated at post; duplicate supplier invoice number refused. `threeWayMatch` (Matched / Billed above received /
  Received not billed / Not received) is **shown, never enforced**; no price comparison or variance.
- Vendor credit: an amount linked to one bill; no lines, no quantity, no stock. No supplier return document.
- Landed cost: billed charges; stock stays moving average. Payables posts no ledger (G12 s3 pending).

## 2. Shape

- **Bill lines carry their match**: order line, receipt line(s), quantity, unit price as billed. Expected price =
  the receipt's frozen unit cost (else the PO line price). Variance = (billed - expected) x quantity.
- **Tolerances** in purchasing settings (company): price percent and absolute per line, total per bill; quantity
  stays exact (structural today). Within tolerance: posts. Beyond: the bill goes to **Held** and needs approval
  (reuse `order_approvals`: a bill-variance approval) with the variance shown; post after approval.
- **Two-way lines**: non-stock PO lines (service, freight) bill against the PO line with no receipt.
- **Price variance valuation** (after G12 s3): for stock still on hand at bill post, the variance adjusts the pool
  value (moving average moves); for the part already issued, it goes to a purchase price variance role. Split by
  quantity on hand at the bill's instant, computed by the kernel, not the clerk. **Superseded 2026-12-11 (owner, INV
  D5, [ruling](../execution/rulings/2026-12-11-owner-decisions.md)):** the whole difference posts to purchase price
  variance at match (ADR-0093's 2026-12-11 amendment); whether the share on stock still on hand goes to stock instead
  is an open accountant question.
- **Supplier return**: a document from a goods receipt line (quantity <= received - already returned on that line,
  and <= stock on hand at the location, the kernel's negative-stock rule). It posts a stock
  issue (new posting role `supplierReturn` in the inventory kernel, Critical) valued at the receipt line's cost,
  reduces the line's billable quantity (`received - returned - billed`), and, if already billed, creates an
  **expected credit** (quantity x billed price) the supplier credit note must match.
- **Supplier credit lines**: matched to the return (quantity, price) or to a bill line (price adjustment).

## 3. Silent-harm risks (one discriminating red each)

1. **Price over-billing unseen.** Receipt 1,000 at PO 10.00; bill at 10.40 posts and is paid: 400.00 lost per bill,
   shown only as "Matched" (quantities agree). Red: a bill beyond the price tolerance cannot post without approval.
2. **Returned goods still billable.** Received 100, returned 20, then the bill takes received-not-billed = 100: the
   supplier is paid 20 x 10.00 = 200.00 for goods it took back. Red: billable = received - returned.
3. **Return after billing with no credit owed.** Billed 100, return 20; nothing records that 200.00 is owed back;
   the payable stays 1,000.00 and is paid. Red: the return creates an expected credit of 200.00 visible on the
   supplier and blocks paying the bill's full balance without a person (or nets it: question 2).
4. **Return at the wrong cost.** Pool: 100 at 10.00 and 50 at 12.00, average 10.667; returning 20 of the 12.00 lot
   at average removes 213.33 of value while the supplier credits 240.00: 26.67 left in stock value that is not there;
   repeated, the average drifts upward. Red: the return removes 240.00 (the receipt line's cost) and the remaining
   pool is 130 units at 1,360.00.
5. **Variance into nowhere.** Bill 10.40 vs receipt 10.00 on 1,000 units, 600 already sold: if the 400.00 neither
   moves stock value nor posts PPV, COGS is understated 240.00 and stock 160.00. Red (s5): 160.00 to the pool,
   240.00 to PPV, the bill's control leg 10,400.00.
6. **Credit applied twice.** One supplier credit of 200.00 applied to two bills (one-bill link today prevents it;
   a matched credit to a return must stay single). Red: a second application refuses.
7. **Return more than on hand.** Returning 20 when 15 remain at the location (5 sold): negative stock is refused
   in the kernel (in-transaction), stated so the return never bypasses it.

## 4. Build slices (thin first)

- **s1 Price match at bill post.** Expected price, variance on the bill page, tolerances, Held + approval
  (red 1). Payables only, no Critical path.
- **s2 Two-way lines** (services, freight) and partial-receipt bills; match status enforced, not just shown.
- **s3 Supplier return** (Critical: a new posting role in `inventory-posting-service.ts`, a migration): return
  document, issue at receipt cost, billable reduced, expected credit (reds 2, 3, 4, 7). Read owed.
- **s4 Supplier credit lines** matched to returns and bill lines; one application (red 6).
- **s5 Valuation of variance** (needs G12 s3 and the ledger map): pool adjust + PPV (red 5).
- **s6 Customer returns** (RMA) on the same shape mirrored: receipt into stock at the original shipment's cost,
  customer credit expected (OPEN-ITEM s2 credit notes exist), restocking fee.

## 5. Numbers needed

- Default price tolerance (proposed 0% and 0.00: any variance holds; tenants widen); who approves (role).
- Bills per day and lines per bill (<= 200); returns per month (low; latency not a constraint).
- Whether suppliers ever bill before receipt for stock (prepayment): if common, s2 needs "bill now, receive later".

## 6. Depends on

`packet/PAYABLES` (on main as the payables capability), G12 s3 for ledger legs (s5), the inventory kernel for s3
(serializes with any other kernel vertical: X9, X28 s1), order approvals (exists), G15 s4 if supplier price lists
set the expected price. X9 (declared stock documents) could later host the return as a declared document instead
of a first-party role; s3 should not wait for it.

## Questions for the design read

1. Expected price: receipt cost (proposed; it is what stock was valued at) or PO price when they differ?
2. Expected credit: block the bill's payment until the credit arrives, net it automatically, or only show it?
3. Does a return before billing need a supplier credit at all, or only reduce the billable quantity (proposed)?
4. Return at receipt cost (proposed, specific) vs at current average (simpler, drifts): one-way for valuation?
5. Is a "debit memo" (we bill the supplier) needed for returns the supplier never credits?
