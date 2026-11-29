# Gap discovery: contract selling and counter selling on main (DESIGN-COMMERCE probe)

Cloud lane, 2026-11-29, docs only, main `3a4a20f`. Harness: `docs/design-notes/gap-discovery/lib.ts` (copied from
`notes/GAP-DISCOVERY`, no PostgreSQL): layer A = `parseCustomizationPatch` -> `applyCustomizationPatches` ->
`compileApplicationRelease` against the retained bootstrap; layer B = definition edits. Steps:
`gap-discovery/commerce.steps.ts`; results: `commerce.results.txt` (run `tsx .../run-commerce.ts`, 12 s) and
`commerce-grants.results.txt` (`probe-commerce-grants.ts`: one workflow per first-party operation).

**What main already gives the loops (first-party, not tenant-authored).** SALES-EXTRAS: party credit limit + hold,
checked at Confirm under a customer lock; Catalog price lists (code, currency, priority, status; entries item +
minimum quantity + unit price; assignments to a customer) picked **in the browser editor only**
(`order-entry.ts:336-377`, `document-editor.ts:633-770`; the invoice freezes whatever the line holds) by SE-E (largest break <= quantity from the
highest-priority active assigned list in the order's currency, else the item's list price); the "Counter sale: take
payment / on account" Task (11 steps: flag, Confirm, reserve per line, ship, post, invoice, post, pay); the
`P-COUNTER` walk-in customer. **A counter sale is 11 separately committed steps, not one transaction.**

## Contract loop (C)

| Step | What | Result | Class |
|---|---|---|---|
| C1 | Customer agreement record (party, price list link, credit terms choice, limit, term, lifecycle) | compiles | ok (tenant type) |
| C2 | Agreement price lines (item SKU text, min qty, price, valid from/to) | compiles | workaround: prices no engine reads |
| C3 | Valid from on `price_list` | refused `CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET` | GAP G15 |
| C4 | Valid from on `price_list_assignment` | refused, same code | GAP G15 |
| C5 | Link assignment -> agreement | unsupported "links on this source record type" | GAP G15/X27 |
| C6/C7 | Add a term to party / order payment terms | refused `CUSTOMIZE_CHOICE_PLATFORM_OWNED` | GAP X27: terms are a closed enum (due on receipt, net 15/30/45/60); no Net 90, no 2/10 net 30 |
| C8 | Blanket order + lines (committed qty, price, released qty) | compiles | ok, but released qty is typed |
| C9 | Second line table "Releases" | unsupported "multiple line tables" | X11 |
| C10 | Blanket release as own record (blanket link, date, qty, sales order link, lifecycle) | compiles | workaround for C9 |
| C11 | Workflow: release Released -> create order + lines | compiles (guest code) | guest code, price copied by the body |
| C11b | ... and Confirm it (`sales_order_release`) | compile failed `COMPILER_TYPE_INVALID $.workflows` | GAP X5 (a person confirms) |
| C12 | Trigger on release date reached | invalid trigger kind | X4 |
| C13 | Link sales order -> agreement | unsupported (first-party source) | GAP X27 |
| C14 | Agreement reference as text on the order | compiles | workaround, unvalidated text |
| C15 | Contract price on `sales_order_line` | refused tier B | GAP G15 |
| C16 | Workflow on first-party order Released | compile failed `... machine.sales_order_lifecycle` | G5 (first-party facts as triggers) |
| CB1 | Released total = sum of releases (rollup over reference link) | compile failed `$.rollups` | G13 |

## Counter loop (K)

| Step | What | Result | Class |
|---|---|---|---|
| K1 | Add a method to `customer_payment_method` | refused `CUSTOMIZE_CHOICE_PLATFORM_OWNED` | "Card" already exists, as a label only: nothing verifies it (X15) |
| K2 | Till session (location, float, expected/counted cash, over-short, lifecycle) | compiles | ok, no engine writes it |
| K3 | Link payment -> till | unsupported (first-party source) | GAP X28 |
| K4 | Till reference text on `customer_payment` | refused tier B | GAP X28 |
| K5 | Receipt email on the sales order | compiles | ok |
| K6 | Receipt template on `sales_order` (kind `invoice`; no `receipt` kind) | compiles | partial: no tax/payment block |
| K7 | Tenant counter ticket + workflow Paid -> order, reserve, ship, post, invoice, pay | compile failed at `customer_invoice_post` | GAP X28 |
| K8 | Workflow on first-party payment created -> till | compiles | guest code, cash total by body |

**Workflow grants (commerce-grants.results.txt).** Grantable: every `*_create`/`*_update` (order, line,
reservation, shipment, invoice, payment, PO, vendor bill/credit, price entry). Refused `COMPILER_TYPE_INVALID`:
every capability transition: `sales_order_release`, `reservation_reserve`, `shipment_post`,
`customer_invoice_post`, `customer_payment_post`, `goods_receipt_post`, `vendor_bill_post`. Good for safety (no
guest code moves stock or money); it means a tenant can draft documents but every post needs a person or X5.

## Verdicts

1. **Contract selling compiles only as side records.** Agreement, blanket and release are tenant types, but the
   price the order uses is SE-E's (no dates, no agreement, no customer-specific row), the terms are a closed enum,
   and the order cannot link back. A body that copies the contract price onto the line is overwritten as soon as
   quantity or customer changes re-price an automatic line: **silent wrong price** unless the body marks it manual.
2. **Counter selling works first-party for cash/cheque on a seeded customer**, but as 11 commits: a refused post
   after `shipment_post` leaves stock issued with no invoice or payment (filed in SALES-EXTRAS as Retry). No card,
   no till, no receipt kind, tax only as the order's line rate fields (TAX-2 component tax not on main); Sales and
   Payables post no ledger, and their invoices and bills use the settlement engine, not the OPEN-ITEM core.
3. **Purchasing (X26):** the bill takes received-not-billed quantity at post, so over-billing quantity cannot post;
   `threeWayMatch` is shown, never enforced, with no price variance; no supplier return (PUR-3); not probed further.
4. Nothing here can be closed by a Customize member alone: G15, X27, X28, X15 need engine changes in Catalog,
   Receivables and Sales; each note in this lane names its slice 1.
