# ADR-0067: Inventory value is a derived moving average

Date: 2026-09-30
Status: accepted (owner rulings selected for VALUATION, 2026-09-30)

## Context

Receipts retain actual cost or explicit absence (ADR-0017). PAYABLES retains
vendor bills and their pretax freight/fee charges. The owner has selected
inventory valuation now: moving average, derived, unvalued rather than guessed,
separate currencies without FX, landed cost after payables.

## Decision

Amend plan §5.2's reserved valuation seam and §2.3/§12.6's sequencing for this
consuming vertical, VALUATION. It may implement an operational moving-average
read capability over posted quantity movements, immutable receipt costs and
live vendor-bill charges. No general ledger, accounting event, accrual,
financial posting or accounting authority follows.

Amend ADR-0017's “Compute nothing”, unsupported valuation and compiler ban on
all movement-derived monetary artifacts: the registered valuation read model
may combine movement quantities/lineage with captured source costs. Movement
money fields and monetary stock-count evidence remain forbidden (_amended 2026-12-11, INV D4:_ a person-entered
cost on a count gain is stored only on the gain's frozen cost fact, with its evidence, never on the count document or
the movement; see the 2026-12-11 amendment). Receipt cost
immutability, explicit absence and quantity-only posting stay unchanged.
There are no kernel layers and no persisted value on movements or balances.
**Amended 2026-12-11 (owner):** an enrolled FIFO company stores cost layers; see the 2026-12-11 amendment.

Compute moving averages per item, legal entity and currency; aggregate
locations. Unknown inflows have unvalued quantity. Outflows relieve at the
average at their effective time, in the kernel's frozen movement order.
Currency and unknown-coverage pools relieve proportionately; no FX or
cross-currency total is permitted (_stands after 2026-12-11:_ ADR-0093's conversion applies to journal lines only;
pools stay per cost currency and FX revaluation never touches inventory or work in progress, INV-VALUATION read
amendment 37). Compensations invert original relief.
Exact rational arithmetic rounds only when displayed. A read with incomplete
cost coverage discloses the unknown quantity and cannot claim a complete value
or margin. Item Lists retain one row/item/company and label each currency's
figures independently. Negative coverage withholds monetary claims.

Landed cost allocates a live bill's pretax freight + fee by the actual value of
its billed receipt portions. PAYABLES stores order-line provenance; deterministic
chronological quantity matching derives those portions. Unknown receipt costs
remain unknown, even when the order/bill has a price. Draft/void bills, taxes,
payments and credits do not add stock cost. Replaying with bills re-derives
remaining value and shipment relief; these estimates may change retrospectively.

The detailed computation, refusal behavior and three slices are specified in
[VALUATION-design.md](../execution/packets/VALUATION-design.md). Every dependency
is a declared plain semantic query under current tenant/environment/company
and permission authority. The same compiled capability serves human and agent
reads. No hard-coded screen or alternate SQL authority is admitted.

## Consequences

The owner's stock-worth question is answerable without a spreadsheet shadow
system. Unvalued quantities and currency-labelled figures keep its limits
visible. Shipment cost and invoice margin are read-only operational estimates.
This amends valuation sequencing, not the plan's accounting exclusion or the
posting kernel. Any required Critical-set change is a separate owner-reviewed
packet; VALUATION may not silently make it.

## 2026-11-29 amendment to ADR-0067 and ADR-0017

A declared valued stock posting freezes one signed cost fact per movement. X22
uses those facts as its only inventory book basis. Replay applies each stored
minor-unit delta in its own company, item and currency pool. The last unit
relieves the entire remaining book value. A full return restores the original
allocation, including its rounding cent. The public moving-average read is
labelled **Operational estimate** and may change after a receipt or bill.

Partial and unknown coverage hold the whole posting with its reason (_amended 2026-12-11 for gains only, INV D4, see below_). Negative
coverage poisons the item across subsequent receipts and issues. Its hold stays
visible until an explicit, authorized revaluation. X22 owes that operation and
the corresponding journal entry. Previously confirmed costs remain immutable.

## 2026-12-11 amendment · Stored FIFO cost layers and valued count gains

Owner reply 2026-12-11 ~03:03Z, verbatim: "Yes, all as recommended" (answering: "Do you approve converting
foreign-currency amounts into Canadian dollars, and the other four calls?"). Recorded in the owner-decision addendum
of `docs/execution/reviews/INV-VALUATION-DESIGN-design-read.md` (branch `packet/INV-VALUATION-DESIGN`); design
`docs/design-notes/INV-VALUATION.md` §2 and D4. Ruling file: `docs/execution/rulings/2026-12-11-owner-decisions.md`.

- **Stored layers (amends "There are no kernel layers and no persisted value on movements or balances").** An
  enrolled company whose costing method is FIFO stores one cost layer per valued inflow movement, keyed by (pool,
  inflow movement). An outflow consumes the oldest remaining layer first and records layer, quantity and minor units per consumption; a layer that empties relieves
  exactly its remaining cents; a mirror restores the same layers it consumed. A receipt reversal whose layer is
  part-consumed refuses. The layer projection is reconciled in the posting transaction. This is a one-way door on
  stored money. Moving-average companies, unenrolled companies and the public operational estimate are unchanged,
  and movements still carry no money (ADR-0017).
- **Count and adjustment gains (INV D4; overturns X22's "An ordinary unpriced gain is held for cost evidence" and,
  for gains only, the 2026-11-29 hold on unknown coverage).** A gain is valued automatically at the pool's current
  average (moving average) or the newest layer's unit cost (FIFO). An empty pool needs a cost entered by a person
  holding `inventory.cost.enter`, stored on the gain's frozen cost fact (cost source `entered`) with its evidence;
  otherwise the gain is held as before. This amends X22 A11 and Q2 for gains only; every other unknown-cost fact
  still holds.
- The accountant questions recorded in the read stay open: method policy (D1), lots and serials under each method
  (D3; the design's recommendation, FIFO consuming the oldest layer of the lot or serial issued, is not approved
  here), and P&L placement of the new roles. Role
  names are not ratified here (ADR-0093 door 2; LEDGER-STARTER-3).
