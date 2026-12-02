# G15 · Price selection: which price a document line gets, from which source, frozen with its evidence

Design note, cloud lane DESIGN-COMMERCE, 2026-11-29, docs only, main `3a4a20f`. Read: SALES-EXTRAS (SE-E), the probe
`gap-discovery-commerce.md` (C2-C5, C15), `order-entry.ts:313-377`, `document-editor.ts:633-770` (`tieredValue`),
`settlement-capability-executor.ts:1085-1093`, `commercial-amounts.ts:80-100`, billing `canonical-model/src/billing.ts:570-600`
and `domain/src/billing/terms.ts:85-140` (the second, effective-dated selector), CROSS-BUSINESS-GAPS G15/X27/X28.

**Most general form (rule 17).** "When a line is priced, the server resolves its unit price from ranked price sources
in scope (an agreement, the counterparty, a segment, a base list, the item), matching rows by item, unit, currency,
quantity break and a frozen pricing date, and freezes on the line the price, the winning row and the basis; a typed
price is an override carrying its actor." Unchanged users: sales order, quote, counter ticket, blanket release, rental
rate (billing's rate tables already select by customer > price list > base with effective dates), supplier price on a
PO line. Nothing here names a business; a distributor tier, a logistics lane rate and a rental day rate are rows.

## 1. What main does today (facts)

- Price lists live in Catalog (tier B: `CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET` for list, entry, assignment;
  probe C3-C4). Entry = item text id, minimum quantity, unit price. No dates, unit, segment or agreement.
- **Resolution runs in the browser only** (an editor default plus two derived values). The server freezes whatever
  `sales_order_line_unit_price` holds at invoice post; a null price makes `lineAmounts` return null (refused, loud).
- SE-E: customer-assigned, Active, currency label = order currency, priority desc (ties by record id); first list with
  the item; largest break <= quantity (1 if none typed); equal breaks take the lower price; else item price in the
  currency. A quantity/customer/currency edit re-prices a line still at its automatic price.
- Two selectors exist: Sales (SE-E, no dates) and Billing (dated assignments, customer rank 2 > list 1 > base 0).

## 2. Which price wins (proposed, one rule for both selectors)

1. **Override**: a typed price, with actor (X6) and reason; below a declared floor it needs the `price_override`
   permission (refused `PRICE_BELOW_FLOOR` otherwise). Overrides never re-price.
2. **Agreement** source: the price list(s) of the document's agreement version (X27), valid at the pricing date.
3. **Counterparty** lists (today's assignment), then **segment** lists (party price group), then the **base** list.
4. **Item** price in the document currency.
Within one rank: priority desc; then the more specific row (item + unit over item); then the largest break <= the
break quantity; then the latest `valid_from`. **Two live rows equal on all of these are refused at save**
(`PRICE_ROW_AMBIGUOUS`), never tie-broken by record id or lowest price. The first rank with a match wins: no
"lowest of all sources" (question 1).
- **Pricing date** = the document's order date, frozen on the header at create; a re-price uses that date, not
  today. Blanket releases price at the release's own date unless the agreement declares price protection (q. 2).
- **Dates** are company business-calendar civil dates; `valid_from` inclusive, `valid_to` inclusive; overlapping
  rows of one (list, item, unit, break) are refused at save, so a date never chooses between two.
- **Currency** matched by stored ISO code, not by enumeration label; a list in another currency is not a source.
- **Break quantity** = the line quantity in the row's unit (slice 1). Order-level and cumulative-agreement volume
  (e.g. "over 10,000 units this year") are later break bases (slice 5), declared per list.

## 3. Silent-harm risks (one discriminating red each)

1. **Unpriced paths.** A workflow (probe C11 compiles), the agent or the API creates order lines with no editor:
   the body copies item price 12.50 where the contract says 11.00; 2,000 units over-bill 3,000.00 and nothing
   reads differently. Red: a line created through the operation with no price gets the same price and basis the
   editor shows (server resolver), and a supplied price without override permission is refused.
2. **Re-price on a later date.** An order of 2026-12-20 under a contract ending 2026-12-31 has its quantity edited on
   2027-01-05; resolving "today" falls to list 12.50: 1.50 x 800 = 1,200.00 over. Red: re-price after the contract
   end keeps 11.00 (pricing date frozen at create).
3. **Silent fallthrough.** A list whose currency label does not match the order's (today's label match) or that is
   Inactive by mistake falls through to item price with basis "List price": the clerk sees a price, not a refusal.
   Red: a customer with an assigned list in scope but no row for the item reads basis `item`, and a price change
   of more than the declared tolerance from the last order is flagged (slice 2 evidence, not a block).
4. **Ambiguous rows.** Two contract rows for one item overlapping 2027-01-01..2027-01-15 at 11.00 and 10.40: picking
   by record id charges 11.00 on a 5,000-unit release, 3,000.00 over. Red: the second save is refused.
5. **Edited source after freeze.** A list row edited from 11.00 to 10.00 must not change confirmed orders or posted
   invoices; it may re-price drafts only. Red: a released order's line keeps 11.00 and its source row revision.
6. **Rounding.** Unit price scale 4 times quantity rounds half up to cents per line (`toCents`): 3 x 0.3333 = 1.00.
   Stated so G15 never rounds the unit price itself; tax rounding is TAX-2's (per component per document).

## 4. Build slices (thin first)

- **s1 Server resolver, today's rule.** SE-E moves into a provider function called by `sales_order_line_create/update`
  when no override is supplied; writes `price_basis`, `price_source_row_id`, `pricing_date` (header). Editor keeps
  its preview and must equal the server (red 1). No new data.
- **s2 Effective dates and refusals.** `valid_from/valid_to` on entry and assignment; overlap refusal; currency by
  code; pricing date frozen; override permission and floor (reds 2-5).
- **s3 Agreement and segment ranks.** Needs X27 s1 (agreement on the order) and a party price group field.
- **s4 One selector.** Billing rate tables and Sales lists resolve through one function and one precedence table;
  supplier price lists price PO lines (X26 uses it for price variance).
- **s5 Break bases.** Unit-specific rows (with UNITS), order-level and cumulative-agreement volume.
- **s6 Tenant attributes (D3a).** Rows match a declared tenant attribute of the item or party (category, region,
  lane) through G4; a Customize member `declarePriceMatch` (add-only, closed payload: entity, attribute field).

## 5. Numbers needed

- Price rows per tenant (guess: 20k items x 3 breaks x 30 contract lists = 1.8M rows); lines per order (<= 200);
  resolution budget per line on the server (proposed 5 ms p95 with an index on (list, item, unit, valid range)).
- How many contract customers a distributor has (owner: 10? 500?); whether lists are per company or tenant-wide
  (today tenantShared families).
- Allowed override floor default (percent below the resolved price, e.g. 0%).

## 6. Depends on

X27 s1 (agreement link) for rank 2; G4 for s6; X6 for the override actor; UNITS for unit rows; nothing Critical
except the provider write path (not in the Critical pathspecs; no posting-kernel change).

## Questions for the design read

1. First matching rank wins (proposed) or the lowest price across all sources (some distributors promise "contract
   or list, whichever is lower")? If lowest-of, it is a declared per-agreement flag, not the default.
2. Blanket releases: price at the release date or locked at the blanket's signing (price protection)?
3. Should a customer-specific row for one item outrank an agreement list without that item, or must the agreement
   list be exhaustive (no fallthrough to counterparty lists)?
4. Is the item's own price a source at all once a base list exists, or should "no list row" be a refusal for
   tenants that declare "priced only from lists"?
5. One resolver for purchasing (supplier price lists) in s4, or keep purchasing manual until X26 needs it?
