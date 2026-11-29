# X27 · Agreements: credit terms, account billing, blanket orders whose releases generate documents

Design note, cloud lane DESIGN-COMMERCE, 2026-11-29, docs only, main `3a4a20f`. Read: SALES-EXTRAS (SE-A..SE-F),
probe `gap-discovery-commerce.md` (C1, C6-C14, CB1), `settlement-capability-executor.ts` (terms 218, 1100-1141; exposure
1383-1454; limit 1565-1578), CROSS-BUSINESS-GAPS (X27, X5, X4, G13, owner direction 16), `G15-PRICE-SELECTION.md`.

**Most general form (rule 17).** "An agreement is a dated, versioned record between a company and a counterparty
that supplies defaults and limits to every document created under it (price source, payment terms, credit limit,
bill-to account) and holds commitments (quantity or value per line) that those documents consume; a document under
an agreement links to the agreement version it was made under, and a scheduled release generates a draft document
a person confirms." Unchanged users: distributor contract customer and blanket order, logistics master service
agreement (rates, monthly billing), rental master agreement, handyman service contract, fabrication framework
order, and the supplier side (blanket PO with call-offs). Direction is a field, not a second engine.

## 1. What main does today (facts)

- Party has credit limit + hold; Confirm (`sales_order_release`) checks exposure tenant-wide in the order currency
  under a customer lock. Payment terms are a closed enum (due on receipt, net 15/30/45/60), on party, order,
  invoice, PO and bill; due date = invoice date + days at invoice post. Tenants cannot add a term (probe C6-C7:
  `CUSTOMIZE_CHOICE_PLATFORM_OWNED`).
- No agreement, bill-to account, blanket or release. A tenant can author agreement, blanket and release records
  (C1, C8, C10 compile) and a workflow that drafts the order (C11), but cannot link the order back (C13), cannot
  confirm it from a workflow (C11b: every capability transition is refused as a workflow grant), cannot trigger on
  a date (C12, X4), and cannot sum releases (CB1, G13). Released quantity would be a typed number.

## 2. Shape

- **Agreement** (Sales, first-party but on the customizable list, unlike price lists): number, company, counterparty,
  direction, currency, lifecycle Draft > Active > Expired/Terminated; **versions**: an amendment is a new version
  with its own effective date; a document records the version id it was created under.
- **Terms as data** (replacing the enum, which becomes the seeded rows): net days, basis (invoice date / end of
  month), optional early-payment discount (percent, days). Frozen on the invoice at post: due date, discount date,
  discount amount. Agreement terms > party terms > company default.
- **Credit**: an optional agreement limit; Confirm checks the party limit AND each agreement limit under the same
  customer lock (both must fit). Exposure stays SE-A's (tenant-wide, one currency).
- **Bill-to account**: the agreement names the party invoiced and credit-checked (head office) apart from the
  sold-to/ship-to party (a branch). Exposure and the invoice counterparty are the bill-to party.
- **Blanket**: lines (item, unit, committed quantity and/or value, price from the agreement's list via G15),
  window, lifecycle. **Consumed** is a provider-written projection over confirmed order lines that reference the
  blanket line, like `sales_order_shipped`; never a typed field.
- **Release**: a dated row (blanket line, quantity, date). At its date (X4) or by a person, X5 generates one draft
  order (lines at the agreement price, the release id stamped); a person confirms; Confirm consumes.

## 3. Silent-harm risks (one discriminating red each)

1. **Over-consumption.** Blanket line 1,000 units, 900 consumed; two releases of 100 confirmed concurrently each see
   100 remaining: 1,100 consumed, 100 units at contract price 11.00 the customer never committed to (or a supplier
   blanket over-ordered). Red: two raced Confirms; the second refuses `BLANKET_EXCEEDED` (blanket line locked after
   the customer lock, before the order row).
2. **Release generated twice.** A retried generation makes two drafts of 500; both confirmed and shipped: 500 units,
   5,500.00, extra. Red: a unique (tenant, release id) on the generated order; the retry returns the first.
3. **Consumption of a dead order.** A cancelled order, or the closed remainder of a short-shipped one, still consumes:
   the customer's last 200 units are refused. Rule: consumed = confirmed ordered quantity minus cancelled and
   closed-unshipped remainder. Red: cancel restores remaining; close of a 300-ordered/250-shipped line restores 50.
4. **Wrong terms.** The agreement says Net 60, the order defaulted the party's Net 30: due date 30 days early, the
   invoice reads overdue and dunning (X4 workflows) chases a customer who is not late. Or a 2% discount taken after
   day 10. Red: an order under the agreement takes its terms; the invoice freezes due and discount dates at post and
   a later terms edit changes neither.
5. **Limit by the wrong party.** Bill-to head office has limit 50,000; two branches each confirm 40,000 checked on
   the branch (no limit): 80,000 exposure on a 50,000 limit. Red: exposure and check are on the bill-to party.
6. **Expired agreement still pricing.** A release dated after the agreement's end prices at contract 11.00 for
   2027 (or falls to list silently). Rule: a release after the end refuses generation `AGREEMENT_NOT_ACTIVE`.
7. **Version drift.** An amendment from 11.00 to 11.50 effective 2027-02-01 re-prices January drafts. Red: a draft
   keeps the version it was created under unless a person re-prices it.

## 4. Build slices (thin first)

- **s1 Agreement on the order.** Agreement record (header, lifecycle, counterparty, currency, price list, enum terms,
  optional limit); `sales_order_agreement_id` set at create from an Active agreement of the customer; terms and limit
  checked at Confirm (reds 4 first half, 5 without bill-to). G15 s3 reads it for rank 2.
- **s2 Terms as data.** Term rows; enum retired by re-baseline (ADR-0066); due/discount frozen at post (red 4).
- **s3 Blanket and consumption.** Blanket lines, order line reference, consumed projection, `BLANKET_EXCEEDED` under
  lock (reds 1, 3). Needs nothing outside Sales.
- **s4 Releases.** Release rows; generation through X5 (idempotent, red 2), person confirms; date trigger via X4.
- **s5 Bill-to and amendments.** Bill-to party for invoicing and exposure (red 5); versions (red 7).
- **s6 Supplier side.** Same records with direction payable: blanket PO, call-offs generate POs, consumed by released
  POs; supplier price list via G15 s4.
- **Customize.** Agreement, blanket and release are customizable entities (fields, layout, lifecycle extension
  add-only); consumption, terms freeze and the checks stay engine-owned.

## 5. Numbers needed

- Agreements per tenant and per customer (one active per customer, or several by product line?); blanket lines per
  blanket (<= 200?); releases per line per year (weekly = 52).
- Tolerance for a release over remaining (0% proposed; some contracts allow +10%).
- Statement (consolidated) billing cycle for account customers: per order, weekly, monthly (affects G9/X5 reuse).

## 6. Depends on

G15 s1-s3 (prices), X5 (generate under a grant, person confirms), X4 (date trigger), G13 (only for tenant-visible
totals; the consumption projection is engine-owned), OPEN-ITEM core if invoices move to it (terms freeze lives there),
X6 for the confirmer. Touches the receivables Confirm path (customer lock): one after the other with X28 s1.

## Questions for the design read

1. One active agreement per customer per currency (proposed), or several with a precedence?
2. Consumption counts at Confirm (proposed) or at shipment? Shipment is truer for "units delivered" commitments,
   Confirm is the only point that can refuse before stock moves.
3. Value-committed blankets (spend 100,000 over a year): consume at order total incl. or excl. tax and freight?
4. Does an agreement credit limit replace the party limit or add a second check (proposed: both must fit)?
5. Are terms rows tenant-wide or per company? Early-payment discount: posted as a credit at payment, or as a
   reduction the payment applies (G12/OPEN-ITEM decision)?
