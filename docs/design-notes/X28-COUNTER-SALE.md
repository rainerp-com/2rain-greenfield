# X28 · Counter sale: one submission posts stock, tax and payment together, for a walk-in, with a receipt

Design note, cloud lane DESIGN-COMMERCE, 2026-11-29, docs only, main `3a4a20f`. Read: SALES-EXTRAS slice 3 (claim 7,
decisions, filed), `domain/src/sales/workspace.ts:354-520`, probe `gap-discovery-commerce.md` (K1-K8),
`commercial-amounts.ts` (`lineAmounts`, `taxOn`), `posting-kernel-guarantees.md` (lock order), TAX-2 s2 on
`packet/TAX-2`, `G12-DOCUMENT-POST.md`, `X15-CARD-PAYMENTS.md`, `G15-PRICE-SELECTION.md`.

**Most general form (rule 17).** "A submitted sale document posts, in one transaction, its stock issue from one
location, its receivable with document tax at the tax point, and its settlement by one or more tenders; all of it
commits or none does, and the receipt is rendered only from what committed." Unchanged users: distributor counter,
rental counter (parts and consumables), handyman sale on site from van stock (X9 location), fabrication walk-in
offcut sale, logistics dock charges paid at pickup. A counter sale with a deferred tender (on account) is the same
document with zero tenders.

## 1. What main does today (facts)

- The "Counter sale: take payment / on account" Task: 11 operations, **each committed on its own**: flag, Confirm
  (credit check), per-line reserve, shipment, post (stock leaves), invoice create + post, payment create + post
  (cash, cheque, other). A refused step stops the Task with earlier steps kept; Retry replays request keys.
- Walk-in = the seeded customer `P-COUNTER` (CAD, due on receipt). Tax = the order lines' rate fields, rounded per
  line (`taxOn`, half up); TAX-2 document tax is not on main. No ledger (Sales posts none). No till, tender split,
  change, cash rounding or receipt document kind (K6 compiles only as kind `invoice`).
- A tenant cannot build it alone: workflows may create but not post (probe K7, grants table).

## 2. Shape

- **One capability operation** `counter_sale_complete(order draft, location, tenders[])` in the receivables
  capability (it already owns Confirm and invoice post). In one transaction, one request key: confirm, issue stock
  (`postShipment` with an implicit reservation, so no reservation rows), create and post the invoice with tax,
  create and post one payment per tender, allocate, and number the receipt.
- **Lock order** (must hold beside the kernel's "stock-identity locks first after BEGIN"): stock identities
  (canonical order) > request key > customer (SE-A lock) > order row > invoice and payment counters > period lock;
  then G12's ledger order when it lands. Confirm's customer-then-order order is preserved after the stock locks; no
  path takes the customer lock and then stock locks in one transaction (asserted by a lock-order test).
- **Walk-in party**: a per-company party flagged `walk_in` (seeded, like `P-COUNTER`); optional captured name,
  email, phone stored on the sale, not as a party. A walk-in sale must be paid in full: on-account refuses
  `COUNTER_WALK_IN_ON_ACCOUNT`. A named customer may buy on account through the same operation (credit checked).
- **Tax at the counter**: TAX-2 document tax with the tax point = the sale instant and the jurisdiction of the
  selling location (origin), not a ship-to; rounding once per component per document.
- **Tenders**: cash, cheque, other, card (X15). Sum of tenders >= total for walk-in; cash overpay returns change
  (`change = cash tendered - cash due`), only cash gives change. **Cash rounding** (CAD has no cent coin): the cash
  due rounds to 0.05 per the company's declared rule; the difference is a stored rounding line, card exact.
- **Card tender**: the provider confirms by callback (X15), seconds later. Recommended: the sale does not post until
  the card intent reads succeeded (the cashier waits on "Waiting for card"); a decline or timeout leaves nothing
  posted. Alternative (q. 1): post with a pending tender and an open balance.
- **Receipt**: document kind `receipt` rendered from the committed sale (lines, tax per component, tenders, change,
  rounding, number, company tax registration); reprint renders the same bytes; email via COMMS when captured.
- **Till session** (later slice): opening float, cash tenders, change, payouts, count, over/short, per location.

## 3. Silent-harm risks (one discriminating red each)

1. **Half a sale.** Today: shipment posts 4 units, then invoice post refuses (a tax code without a rate makes
   `lineAmounts` null); the cashier closes the screen; 4 x 12.50 = 50.00 of goods left with no receivable or
   payment, visible only as an order "Released" with nothing invoiced. Red: inject a refusal at the payment step;
   no movement, invoice or payment row exists after.
2. **Double sale on retry.** A double tap or network retry posts two shipments and two cash payments of 62.50.
   Red: the same request key returns the first receipt; a raced second call waits and replays.
3. **Walk-in on account.** An on-account counter sale to `P-COUNTER` (allowed today: "on account" Task): a
   62.50 receivable from nobody, ageing forever. Red: refused for a walk-in party.
4. **Tax rounding drift.** Three 0.10 lines at 5%: per line 0.01 x 3 = 0.03; per document 0.015 -> 0.02. At 300
   sales a day, 0.01 x 300 x 365 = 1,095.00 a year of tax collected but differing from the return. Red: counter
   tax equals TAX-2's document component total.
5. **Cash rounding into nowhere.** 12.47 due, 12.45 taken: invoice still shows 0.02 open, or payment silently 12.47.
   300 sales x avg 0.02 = 6.00 a day of phantom receivable. Red: a cash tender of the rounded amount leaves balance
   0 with a rounding line of -0.02; a card tender takes 12.47.
6. **Change counted as revenue.** 100.00 cash for 62.50: payment posted at 100.00 overpays the invoice by 37.50
   (negative balance) and the till expects 37.50 too much. Red: payment = 62.50, change 37.50 stored.
7. **Stock from the wrong place.** The counter location defaults to the user's last location, not the till's: stock
   goes negative at a warehouse 300 km away (or is refused there while the shelf has it). Red: location is required
   input, checked against the till session (when slice 6 lands) and negative stock refuses in transaction.
8. **Card declined after goods left** (if q. 1 takes the alternative): 230.00 open on a walk-in that walked away.

## 4. Build slices (thin first)

- **s1 Atomic counter sale.** `counter_sale_complete` with one tender (cash, cheque, other), existing line tax fields,
  walk-in refusal of on-account, same two actions on the order page now calling it (reds 1, 2, 3, 6). Critical:
  enters `postShipment`; a read is owed.
- **s2 Receipt.** Document kind `receipt`, template, reprint, captured contact; the receipt number series.
- **s3 Document tax and cash rounding** (needs TAX-2 merged): tax point now, origin jurisdiction (reds 4, 5).
- **s4 Split tenders and change.**
- **s5 Card tender** (needs X15 s1 and s3): waits for the verified callback (red 8 does not arise).
- **s6 Till session.** Float, count, over/short, cash payouts; tenders reference the open session.
- **s7 Ledger** (needs G12 s2): one entry: Dr cash/undeposited/card clearing per tender, Cr revenue, Cr tax per
  component, Cr/Dr rounding; COGS from the shipment's valued cost.
- **Later:** counter return/refund (needs a customer-return posting family, SALES-PARITY), price at the counter
  from G15 s1 (server).

## 5. Numbers needed

- Sales per till per day (300 assumed above) and lines per sale (<= 30); latency budget for s1 (proposed 1 s p95
  with 10 lines, one location).
- Cash rounding rule per company (CAD 0.05; USD none); tax-inclusive shelf prices (yes/no per company).
- Card wait timeout before the cashier is offered "cancel card" (proposed 120 s).

## 6. Depends on

TAX-2 (s3), X15 (s5), G12 s2 (s7), G15 s1 (server price), X9 if van stock sells from a vehicle location. s1 depends
on nothing unmerged but serializes with X27 s1 (both touch Confirm in the receivables capability).

## Questions for the design read

1. Card: wait for the verified callback before posting anything (proposed), or post with a pending tender?
2. Walk-in party per company (proposed) or one tenant-wide? Exposure is tenant-wide, so a per-company walk-in still
   aggregates; with on-account refused it never carries exposure.
3. Should a counter sale skip the credit check when paid in full (SALES-EXTRAS filed: a paid-now sale is checked)?
   Proposed: skip when tenders cover the total; check when any amount is on account.
4. Tax-inclusive prices at the counter: back-calculate per document (TAX-2 has a rule?) or refuse until declared?
5. Does the receipt need the company's tax registration number per jurisdiction (CA: GST/HST number over 30.00)?
