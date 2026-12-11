# MFG-GAPS · a small manufacturer built from Customize blocks and the built-in Sales and Purchasing modules

Gap discovery, 2026-12-11, from `origin/packet/TRAIN-3` `c3910fd2` (the newest integrated code; it carries ROLLUPS-S1
and LINK-SET-LATER-S2, and has reverted CUSTOMIZE-FORMS-1 and X5-DOCGEN-2). **No product code changed.** The record
is `test/unit/mfg-discovery.test.ts` (52 steps plus the final "everything kept compiles together"; about 15 s). The
method is the distributor and fab audits' (`dist-discovery.test.ts` on `packet/DIST-AUDIT-1`, `fab-project-discovery.test.ts`):
each step runs through the real parser and apply path (link check on) and every accepted step is compiled in process
(`compileCustomizationCandidate`). A refusal is asserted with its exact current text; the packet that closes a gap
flips one assertion there and one row here. **A step that works only as hand-typed JSON is not closed** ("Drafter" =
`isDrafterKind`; "screen" = a Customize form exists on this base).

The shop walked: makes steel gates and railings to order and keeps a few stock models. Records built in the test:
*Bill of materials* (product, batch quantity, Components lines), *Customer order*, *Work order* (product, BOM,
quantity to make, warehouse, Materials lines), *Material request*, *Invoice*.

## In plain words

The built-in modules already do the **buying and selling**: a sale order, shipment, invoice and payment; a purchase
order, a goods receipt that records a unit cost, a supplier bill; stock on hand, stock value, an item standard cost
and a buying worklist from reorder points (P01-P03). There is **no built-in bill of materials or work order** (P04),
and no stock transaction kind for production (P05).

With Customize the owner **can** build a Bill of materials with component lines and its material cost (A01-A02), a
sub-assembly link for a second level (A06), a work order with materials and a lifecycle (C01), a customer order with
amounts (B03-B04), a material request raised from the work order (F06-F07), a time clock on the work order (D03), a
stock slip that takes the materials from the warehouse on a button (D01b, JSON only), and an invoice that posts to the
books (G02-G03).

The owner **cannot** yet: fill the work order's materials from the BOM times the quantity (C05, C06); open a
multi-level BOM (A07, A08); start a work order from the built-in sale order or from one order line (C02, C03, C03b);
cost the parts taken (D02) or the clocked hours (D04); add up the work order's cost once it has a stock slip or a
clock (E01); put the finished product into stock at all (E03-E05); see what is short (F01, F02); raise or link a
built-in purchase order (F03, F04); receive a declared purchase into stock (F08); or get built-in invoices, bills,
stock or work in progress into the books (G01, G04, G06). Four of these look accepted and then fail when the
application is built (A03, A07, C05, F01): worse than a plain refusal.

## Gap table (every step)

Result: **works** (accepted and compiles, with a screen or the drafter), **JSON-only** (accepted and compiles, but
no screen form or drafter entry), **missing** (refused, unsupported, compile refuses, or not shipped). Block numbers
point to the next table.

| Step | What the owner tries | Result today (exact text in the test) | Block |
|---|---|---|---|
| P01 | Built-in Sales: sale order, lines, shipment, invoice, payment | works (shipped) | - |
| P02 | Built-in Purchasing: PO, goods receipt with unit cost, supplier bill | works (shipped) | - |
| P03 | Built-in stock: on-hand lookup, stock by item, inventory value, buying worklist, standard cost, reorder point | works (shipped) | - |
| P04 | Built-in BOM / work order / production order | missing (not shipped) | by design: 1-12 |
| P05 | A production kind on the built-in stock transaction, or a cost on its lines | missing (not shipped) | 7 |
| A01 | BOM: product, batch quantity, Components lines (item, quantity per, unit cost), Active/Retired | works | - |
| A02 | Component line cost = qty x unit cost; BOM material cost | works | - |
| A03 | Unit cost taken from the item's standard cost | missing: accepted, compile refuses "An operand is a decimal, money or quantity field of the same record…" | 2 |
| A04 | Make or buy choice on the built-in item | works | - |
| A05 | Item's default BOM (link on the built-in item) | missing: "…links on built-in record types are not supported yet" | 4 |
| A06 | Multi-level: component line links its sub-assembly's BOM | works | - |
| A07 | Sub-assembly line costs its own BOM's total | missing: accepted, compile refuses "A stored derived value cannot read a total…" | 2 |
| A08 | Explode every level down to bought parts | missing: unsupported (probe `declareLineExpansion`) | 1 |
| B01 | Built-in sale order: made to order, promised date | works | - |
| B02 | Built-in sale order line: which work order makes it | missing: `CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET` | 5 |
| B03-B04 | Declared Customer order with lines, lifecycle, amounts, total | works | - |
| C01 | Work order by hand: product, BOM, quantity, warehouse, Materials lines, lifecycle | works | - |
| C02 | Built-in sale order raises a work order | missing: "Choose a company-owned record type you built as the record to raise from." | 3 |
| C03 | Declared Customer order raises a work order | missing: "Copy a value into Quantity to make: it is required on Work order." (quantity is on the line) | 3 |
| C03b | One work order per order line (raise from the line) | missing: "…as the record to raise from." | 3 |
| C04 | BOM raises a work order for one batch with its lines copied (not scaled) | missing: accepted, compile refuses "A total cannot count records the server writes itself…" (the BOM's material cost) | 8 |
| C05 | Quantity required = quantity per x work order quantity | missing: accepted, compile refuses (same-record operand) | 1, 2 |
| C06 | Fill Materials from the BOM, scaled by quantity / batch | missing: unsupported (probe `declareLineFill`) | 1 |
| C07 | Staff approve a work order before Release | works (alone; see D01a/D01c) | - |
| C08 | Work order cost: line cost, material cost, labour = typed hours x rate, unit cost | works (before stock and clock) | - |
| D01 | Start takes the materials from the warehouse | missing: "Taking stock on a move or per line is coming soon; choose a button for now." | 6 |
| D01a | Take button on a work order that needs approval | missing: "Work order's lifecycle is also moved by an approval, so stock cannot be kept in step with it…" | 9 |
| D01b | Take button, quantity only | JSON-only | 6 |
| D01c | Approval added AFTER the Take button | accepted, compiles (the reverse of D01a is refused) | 9 |
| D02 | Take with cost (moving average) | missing: "Stock with cost is coming soon; choose quantity only for now." | 6 |
| D03 | Time clock on the work order | works (screen form; not drafter) | - |
| D04 | Hours worked = clocked time | missing: unsupported (probe `addActualHoursTotal`) | 10 |
| E01 | C08's cost totals once the work order has a slip and a clock | missing: accepted, compile refuses "A total cannot count records the server writes itself…" | 8 |
| E02 | Labour cost = typed hours x rate | works | - |
| E03 | Complete puts the product into stock (line stock the other way) | missing: invalid `Unrecognized key: "direction"` | 7 |
| E04 | Complete receives the product at the work order's unit cost | missing: unsupported (probe `declareStockReceipt`) | 7 |
| E05 | Complete raises a built-in stock transaction | missing: "Choose a company-owned record type you built as the record to create." | 3 |
| F01 | Material line shows short = required - on hand | missing: accepted, compile refuses (same-record operand) | 11 |
| F02 | Released work orders count as demand (reserve, buying worklist) | missing: unsupported (probe `declareLineDemand`) | 11 |
| F03 | Work order raises a built-in purchase order | missing: "…as the record to create." | 3 |
| F04 | Built-in PO links to the work order | missing: "…links on built-in record types are not supported yet" | 4 |
| F05 | Built-in PO: "For work order" text field | works | - |
| F06 | Declared Material request with lines and lifecycle | works | - |
| F07 | Work order raises the Material request, all material lines copied | JSON-only | 3 (form) |
| F08 | Receiving the Material request puts goods into stock | missing: invalid `Unrecognized key: "direction"` | 7 |
| G01 | Built-in Sales/Purchasing documents declare an open item, tax or posting rule | missing: no `openItems`, `openItemPostings`, `documentTaxes`, `documentPostings` in the shipped release | 12 |
| G02-G03 | Declared Invoice, receivable open item, posts revenue | works | - |
| G04 | Customer order bills its lines onto the Invoice | missing: "Billing lines onto an invoice is not available yet; a later version adds it." | 12 |
| G05 | Manual journal line tagged to a work order (cost object) | works (drafter) | - |
| G06 | Stock moved by the work order posts inventory / WIP / cost of goods | missing: unsupported (probe `declareStockPosting`) | 12 |

## Blocks that close the gaps (generic; none is a manufacturing screen)

Businesses: **F** fabrication, **R** rental + repair, **D** distribution, **L** logistics, **H** handyman.

| # | Generic block | Reuse or new | Closes | Size | Also helps |
|---|---|---|---|---|---|
| 1 | **Line fill as a Customize member**: a record's lines filled from a linked record's lines, scaled by a quantity / batch; a later slice follows a self link for levels | Reuse: the X29 line fill engine and claims table are on main (`X29-S1-LINE-FILL.md`); only the Customize member, form and drafter entry are missing | C05, C06; A08 (slice 2) | M; levels +M | F (standard gate cut list), R (repair kit), D (kits), H (job templates), L (standard load) |
| 2 | **Computed values read through one link** (the header, a linked record, the item), and apply refuses what the compile refuses | Reuse: G16-LINKED-READS (slice 1 = rules only; slice 2 owes derived values; built-in targets are its slice 3) | A03, A07, C05; the four "accepted then fail" steps | M (+S for apply parity) | all five (D C11 agreement price, R unit rate, F item cost, H item price, L truck rate) |
| 3 | **Generate with built-in sources and targets, and from a line**: raise from the built-in sale order, into the built-in PO or stock transaction, one record per source line; then its screen form and drafter entry | Reuse: X5-DOCGEN (DIST block 7 names the same); form/drafter in CUSTOMIZE-FORMS-1 (#254, reverted on TRAIN-3) | C02, C03, C03b, E05, F03, F07 | L (form S) | all five |
| 4 | **Link on built-in records** (optional link from item, PO, journal line headers to an owner record) | Reuse: DIST block 4 (LINK-SET-LATER family) | A05, F04 | M | all five |
| 5 | **Side fields on built-in lines** | Reuse: DIST block 2 (X23-LINE-RESIDUALS #155) | B02 | L | all five |
| 6 | **Parts from stock, next slices**: take on a move (Start), take with cost (moving average), screen form and drafter | Reuse: PARTS-FROM-STOCK slices 2-3; CUSTOMIZE-FORMS-1 for the form | D01, D01b, D02 | M; cost L (Critical) | F, R, H, L (parts to a truck) |
| 7 | **Line stock in** (the put-in direction: a record's lines or header put stock in at a location, at a unit cost read from the record) | New, as one more direction of `declareLineStock` (today only "take" and "put back what was taken"); a production kind on the stock kernel | E03, E04, F08, P05 | L (kernel, Critical) | D (returns S08, transfer second leg I04), R (returned parts), F (offcuts), H (van restock), L (pallets in) |
| 8 | **Totals beside capabilities** (`capabilityInserts`: a total refuses only types a capability inserts) | Reuse: built on `origin/packet/FAB-GAPS-3-S1` (F1), not in TRAIN-3; re-run C04 and E01 when it lands | C04, E01 | S (integrate) | F, R, H |
| 9 | **Approval and stock agree in either order**: D01a refuses stock beside an approval, D01c accepts the approval added after stock | Fix in the line-stock / approval apply checks (one rule, both orders), or allow both together | D01a, D01c | S | all five (approval on any stocked record) |
| 10 | **Total over time entries** (clocked hours, then hours x rate as labour cost) | Reuse: FAB-PROJECT-GAPS row 6 (same block); with block 8 | D04 | M | F, R, H, L (driver hours) |
| 11 | **Stock availability and line demand**: a line with item, quantity and location reads on hand and counts as demand (reservations and the built-in buying worklist exist) | New generic member over the existing reservation engine | F01, F02 | L | D (back orders), R (parts for repairs), F, H |
| 12 | **The money side**: built-in documents post (ACCT-DOC-POSTING), the Bill target (X5-DOCGEN-2 #234, reverted on TRAIN-3), stock movements post (X22 issuer; WIP and finished-goods roles) | Reuse all three; none is built on TRAIN-3 | G01, G04, G06 | L each (Critical) | all five |

Order of attack, by what unblocks the most with the least: 8 and 9 (S), then 1 and 2 (M, the recipe and its cost),
6 (take on Start, with cost), 3 (raise from the built-in order and into the built-in PO), 7 (finished goods in),
10, 11, then 12 with the accounting program.

## G. The money side today

- **Built-in documents post nothing.** The shipped release declares no open item, posting rule or document tax (G01).
  The ACCOUNTING-STATUS design read, amendment 18 (`reviews/ACCOUNTING-STATUS-1-design-read.md:114` on
  `origin/packet/ACCOUNTING-STATUS-1`), names a P&L or tax summary over books that omit every built-in invoice and
  bill as the largest silent-harm risk; the orchestrator's ruling (`reviews/ACCT-TAX-RETURN-1-stop-ruling.md`, item 4)
  closes it, not only shows it: built-in Sales and Purchasing documents must post, through their own design packet.
  That design is `docs/design-notes/ACCT-DOC-POSTING.md` on `origin/packet/ACCT-DOC-POSTING-DESIGN` (§0: "the built-in
  Sales invoice, customer payment, credit, and the built-in Purchasing bill, vendor payment and vendor credit gets
  nothing in the books"; §1.1 cites `settlement-capability-executor.ts:55` "No ledger"). Design only; not built.
- **Declared documents post.** An owner-built Invoice declared as a receivable open item with a posting rule compiles
  (G02-G03) and posts through the one open-item writer. Billing a declared order onto it is refused until X5-DOCGEN-2
  (G04).
- **Stock does not reach the books.** Stock movements carry quantity (and, for built-in receipts, cost), but nothing
  journals them: `X22-S1A-GATES.md` line 2 "Stock-to-ledger posting has no issuer"; ACCT-DOC-POSTING §Q5 posts stock
  bills to a "Purchases" expense role in v1. No member declares stock posting (G06); a work order's materials move
  with no cost (D02), so there is no work in progress or finished-goods value to post.
- **By hand.** A manual journal line can carry the work order as its cost object (G05, X21), so an accountant can move
  labour or overhead to a work order by hand. That is the only money path for a work order today.
