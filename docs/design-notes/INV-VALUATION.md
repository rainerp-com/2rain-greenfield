# INV-VALUATION · The stock valuation engine: what stock is worth, what it cost, and what the books say

Design only. No code, no migration, no tests. Written 2026-12-11 on `packet/INV-VALUATION-DESIGN`, cut from
`origin/packet/TRAIN-3` `c3910fd2` (migration top `0140`). `P/` = `packages/postgres-provider/src/`,
`M/` = `db/migrations/`, `CM/` = `packages/canonical-model/src/`. Packet record:
`docs/execution/packets/INV-VALUATION-DESIGN.md`. Inputs: `AGENTS.md`; `mission-cadence`; the plan §6.3, §6.4,
§12.6 and rows N3-01/N3-02 (`docs/greenfield-north-star-erp-platform-plan.md:1345,3446,3861-3862`); ADR-0016,
ADR-0017, ADR-0027, ADR-0067 (with its 2026-11-29 amendment), ADR-0069, ADR-0093; the kernel note
`docs/architecture/posting-kernel-guarantees.md`; design notes X9-DOCUMENT-STOCK-POSTING, X21-LEDGER-COST-OBJECT,
X22-INVENTORY-POST-BIND, LEDGER-REPORTS-1, PARTS-FROM-STOCK, ROLLUPS and TIME-CLOCK; the audit
`docs/execution/audits/ACCOUNTING-STATUS.md` on `origin/packet/ACCOUNTING-STATUS-1` (`8e4da021c`); and
`docs/design-notes/ACCT-DOC-POSTING.md` on `origin/packet/ACCT-DOC-POSTING-DESIGN` (`0b4f6f3ff`).

Classification: **Critical** (money, the posting kernel, the ledger writer's new callers, migrations).
Owner direction 2026-12-11: NetSuite level for small and mid businesses within about a week; building blocks,
not features (generic, usable from Customize, no one-off screens); AI capability first.

**This note adopts X22, it does not replace it.** X22 already designs stock → journal for receipt, shipment,
issue, count, adjustment and transfer under moving average, with holds, revaluation and the bill match. Two of its
slices landed (gates `M/0103`, rails `M/0104`); its first valued journal (lane 1) did not. This note adds what X22
does not cover — the costing method as a pluggable engine (moving average and FIFO), cost layers, lots and serial
numbers, bins, valued gains, production (work order → work in progress → finished goods at materials + labour),
the generic blocks, and one day packets — and re-grounds X22's lanes on today's tree.

## 0. In plain words, for the owner

Today the app knows **how many** of everything you have, where, and why it changed, exactly. It can **estimate**
what your stock is worth (a running average of what you paid), and it can freeze the cost of parts used on a job.
It **cannot** yet put any of that in the books: no inventory account balance, no cost of goods sold, no work in
progress. It has no FIFO, no lot or serial numbers, and nothing that builds a product out of parts and labour.

After this design: a company turns on **stock accounting** once, chooses **average cost** (recommended) or
**FIFO**, and from then on every receipt, sale, job issue, count, adjustment, transfer and production run writes
its journal entry in the same step as the stock move, to the cent, with a review screen first. Lots and serial
numbers are optional per item. Bins are just smaller locations inside a warehouse. A work order takes parts and
approved hours into work in progress and turns them into finished stock at exactly what went in. A single report
proves the stock list and the inventory account agree; any difference names the document that caused it.

All of it is built from a handful of **blocks** an owner (or the AI) adds in Customize to any record type — a
repair order, a kit, a bakery batch, a trailer build — not from screens made for one business.

## 1. What exists today (cited)

### 1.1 Quantity: the posting kernel

- One `#post` for every family in `P/inventory-posting-service.ts` (10 820 lines); families
  `INVENTORY_POSTING_FAMILIES_V1` (`:188-274`): goods receipt, shipment, inventory transaction (adjustment,
  transfer), stock count (count, correction). Roles `InventoryPostingRoleV1` (`:525-533`).
- Lock order (`:1434-1447`): identity, `acquireStockIdentityLocks` (`P/stock-serializer.ts:50-116`, identity
  `(tenant, environment, company, item, location)` `:30-36`), request key (`:2317`), reviewed policy (`:1496`),
  then `enforceNegativeStock` (`:4498-4709`, default `reject`), reason/approval (`:4345`), backdate (`:4411`),
  period lock (`:4465`) and the SQL `stock_check_fresh` gate (`:1847`).
- Same-instant order is the frozen seven-key tuple `compareInventoryMovementOrderEntries` (`:4024-4040`); one-way
  door V4 (kernel note).
- A transfer is two movements `sourceLine:out` / `sourceLine:in` in one transaction (`:3881-3963,4003`;
  ADR-0027); same company only.
- Movement entity: `packages/domain/src/inventory/definition.ts:747-887`, `quantityDelta numeric(38,18)`,
  dimension set v1 `(legalEntity, item, location)` (`packages/domain/src/inventory/contracts.ts:5-6,581-593`);
  `posted_stock_balance` (`definition.ts:889-921`) is reconciled in-transaction (ADR-0057). No money on a movement
  (ADR-0017; compiler `monetaryBoundary`).
- Counts: `P/stock-count-route.ts:129,253,319`, expected-vs-ledger check under lock (kernel note);
  configuration `inventory_posting_configurations` (`M/0015:10-57`: negative stock, backdate, reason and approval
  thresholds per family).
- Locations nest: a location has a parent, a type (warehouse, store, storage, receiving, shipping, quarantine,
  in transit, scrap, yard) and a status (usable, quarantine, damaged, in transit, return pending)
  (`packages/domain/src/location/definition.ts:53-72,169-175,300-305`; ADR-0069: bins and quarantine are location
  attributes; the cross-entity `location → location` relation `contracts.ts:408-414`).

### 1.2 Value: an estimate, and frozen facts for declared documents

- **Operational estimate** (ADR-0067): `replayInventoryValue` (`P/inventory-valuation.ts:122-272`), exact BigInt
  fractions (`:4-35`), moving average per company/item/currency across locations, unknown-cost inflows as unvalued
  quantity, proportional relief, transfer pairs validated as value-neutral (`:138-182`). Landed cost
  `P/inventory-landed-cost.ts:36`; shipment/invoice cost `P/inventory-shipment-cost.ts:74,213`; the List
  `P/inventory-valuation-read-model.ts:348,572`, capability `packages/domain/src/inventory/valuation.ts:2`.
- **Frozen cost facts** (X9-S3, ADR-0067 amendment): `platform.inventory_movement_facts` (`M/0099:22-41`, widened
  `M/0101`, `M/0104:54-58`) one per movement with disposition `quantityOnly | complete | partial | unknown`,
  `unvalued_quantity_delta`, `coverage_reason`; `platform.inventory_cost_components` (`M/0101:20-36`) one per
  movement × currency with `minor_delta` (signed integer), exact `covered_quantity_delta`, `unit_cost`,
  `value_delta`. Append-only, forced RLS, revoked from runtime. `freezeStockCosts`
  (`P/document-stock-cost.ts:143`): one rounding per document/currency, residual by largest remainder
  (`:119-141`), last unit relieves the remaining cents, a return mirrors the original (`:82`), a valued fact
  behind an existing one is refused `INVENTORY_DOCUMENT_COST_ORDER` (`:155`).
- Only **declared document issues and returns** can be valued (`CM/document-posting-schema.ts:62-71`,
  `costing: quantityOnly | movingAverage`). Receipts, shipments, counts, adjustments and transfers write
  `quantityOnly` facts only (`M/0104:54-58`).

### 1.3 Books: gates and rails, no issuer

- Ledger core `M/0071` (entries `:114`, lines in minor units `:163`, monthly balances `:193`, roles `:33-71`
  including `inventory_asset`, `accrued_liability`, `cost_of_sales`; **no WIP role**), writer
  `ledger_write_entry` latest `M/0103:21` (one call per transaction `:36-38`, closed-through `:73`).
- X21 cost objects: `ledger_dimension_sets` (`M/0102:11`), income/expense lines only; job P&L `M/0102:669`.
- X22-S1A (`M/0103`): designated origin accounts (`:4`), `ledger_claimed_origins` is an **empty view** (`:15`),
  direct bill legs to inventory asset / cost of sales refused (`:221`), starter chart v2 adds 1200 Inventory (`:279`).
- X22-S1B (`M/0104`): `stock_accounting_companies` (asset + clearing account, `:2`), enrolment
  `stock_enrol_company` (`:72`, empty company only), obligations and outcomes (`:24-33`, the only outcome is
  `neutralTransfer`), deferred completeness `stock_movement_complete` (`:152`); in an enrolled company every
  non-transfer posting is refused `valuedRefused` (`stock_check_fresh`, `:142`). Binding
  `stockAccounting/v1` (`CM/stock-accounting.ts:6-19`), routes `CM/stock-accounting-routes.json`.
- **Net:** nothing writes an inventory, cost-of-sales or WIP journal today. X22 lane 1 ("Receive into books") is
  the next unbuilt step.

### 1.4 Production inputs

- Parts to a record: PARTS-FROM-STOCK-1 (integrated) — `declareLineStock` mints a slip and return on
  `documentStock/v3`, quantity only (`CM/line-stock.ts`, `P/line-stock-draft.ts`, `P/line-stock-guard.ts`).
- Time: `M/0133_time_entries.sql` stores entries and heads, **no rate and no cost**; the rate and frozen cost are
  designed (TIME-CLOCK §9, slice 5) and unbuilt.
- No work order, bill of materials, finished-goods or WIP code anywhere. Rollups read totals on read
  (ROLLUPS-S1); the stock-slip cost source is unbuilt.

### 1.5 Blocks and the agent

- Patch kinds `packages/customization/src/patch.ts:746-805` (`declareLineStock`, `addDerivedValue`,
  `declareJournalCostObject`, `addTimeEntries`, `addLineTable`, …); AI draft kinds
  `packages/customization/src/ai-draft-kinds.ts`.
- The agent has five tools over registered queries and operations (`packages/operations-agent/src/tools.ts:1-108`,
  ADR-0009). Anything this design exposes as a declared query or operation is usable by the agent with the
  person's own permissions and the same confirmations; nothing else is.

### 1.6 Tests that exist

PostgreSQL stored-row oracles `test/postgres/inventory-valuation.test.ts` (`:22,117,208`),
`document-stock-valued.test.ts`, `stock-accounting-rails.test.ts`, `stock-ledger-gates.test.ts`,
`inventory-posting.test.ts`, `inventory-dimension-set-replay.test.ts`; unit `test/unit/inventory-valuation.test.ts`;
expected-red manifests `test/evidence/X9-S3-VALUED`, `X22-S1A-GATES`, `X22-S1B-RAILS`, `STOCK-COUNTS-2`, run by
`scripts/check-expected-red.sh` (ADR-0058).

## 2. The engine

### 2.1 One engine, two methods, one fact shape

The engine is a **pure TypeScript library** (no I/O), called by the kernel under the item locks it already takes,
and by the tests' oracles. It replaces the ad hoc paths in `freezeStockCosts` and keeps `replayInventoryValue` for
the operational estimate of non-enrolled companies.

```
pool key        = (tenant, environment, company, item, currency)        -- D2: company-wide, not per warehouse
layer key       = (pool key, inflow movement id)                          -- FIFO only
state(pool)     = replay of stored cost components in the seven-key order -- never recomputed from prices
method(company) = movingAverage | fifo                                     -- D1, fixed at enrolment

inflow(q, unitCost | knownZero | unknown)  -> component (+q, +minor) | unvalued +q
outflow(q)                                 -> components (−q, −minor) [+ consumptions per layer for FIFO]
mirror(original movement)                  -> negated stored components and consumptions, exactly
```

- **Moving average.** Relief = `q × V / Q` over the pool's stored minor units `V` and covered quantity `Q`,
  rounded once per document and currency, half up on magnitude, residual by largest remainder then stable line ID;
  an outflow that empties the pool relieves exactly `V` (today's X9-S3 rule, `P/document-stock-cost.ts:119-155`).
- **FIFO.** The pool is a queue of layers, one per valued inflow movement, ordered by the seven-key tuple. An
  outflow consumes the oldest remaining layer first; each consumption records layer, quantity and minor units; a
  layer that empties relieves exactly its remaining cents. A mirror restores the **same layers** it consumed
  (not the newest), so a return after a price change still restores the original cost.
- **Lots and serials under FIFO (D3).** For a tracked item the layer key also carries the tracking ID, and an
  outflow consumes the oldest layer **of the lot or serial physically issued**. A serial is one layer: specific
  identification falls out of FIFO with no third method. Moving average ignores the tracking ID (one pool).
- **Unknown cost.** Unchanged from X9/X22: unknown inflows add unvalued quantity; an outflow touching unvalued
  quantity produces a `partial`/`unknown` fact and the **whole document is held** (X22 "What the books can
  recognize"). Under FIFO an unknown inflow is a layer with no cost; consuming it holds the document.
- **Append order (existing rule, kept).** A valued fact whose position precedes an existing valued fact of the
  same item is refused (`INVENTORY_DOCUMENT_COST_ORDER`). So frozen relief is never re-derived, FIFO layers are
  consumed in a fixed order, and a backdated receipt is posted at its own position or refused — never inserted
  behind costs already in the books.

### 2.2 Work in progress is a pool too

A work order (any record declared as a production record, §3 B4) owns a **WIP pool** keyed by
`(company, cost-object entity, cost-object record, currency)`. Its inflows are the frozen relief of components
issued to it and the frozen cost of approved labour; its outflows are completions. It has no quantity of its own;
it has the planned output quantity `N` and completed quantity `C` of the record.

- **Completion of `q` units (D7):** relieve `W × q / max(N − C, q)` of the WIP pool, rounded once, half up; when
  `C + q ≥ N` or the record closes, relieve all of `W`. The finished item receives an inflow of **exactly** those
  minor units (both legs share one integer). A close with WIP left and nothing completed moves `W` to production
  variance.
- **Coverage propagates.** If any input to the pool is partial or unknown, the pool is incomplete and a completion
  is held until revaluation; a completion never invents a cost.
- **Mixed currencies** in one WIP pool are held (X22 R4), as for documents.

Worked numbers (CAD). WO-7 plans 2 trailers. Issue 12 m steel at average 8.00 → WIP 96.00. Approve 10 h at
35.00 → WIP 446.00. Complete 1: `446 × 1/2 = 223.00` → trailer pool +1 @ 223.00. Approve 1 h more → WIP 258.00.
Complete 1 (last): 258.00. WIP 0.00. Rounding case: WIP 100.00, plan 3 → 33.33, then `66.67/2 = 33.335 → 33.34`,
then 33.33; sum 100.00.

### 2.3 What posts to the books (enrolled company)

One balanced entry per stock document and currency, in the stock transaction, through the single
`ledger_write_entry` call per transaction (X22 lock order steps 1-6, unchanged). Roles are account-map roles;
each company maps its own accounts. New roles marked ★ (starter chart v3, packet P2).

| Event | Debit | Credit | Amount source |
| --- | --- | --- | --- |
| Goods receipt (X22 lane 1) | Inventory asset | GRNI (designated clearing) | receipt line cost × q |
| Bill matches receipt (X22 lane 3) | GRNI (original account); ★Purchase price variance for the difference (D5) | Payable | bill line + frozen non-recoverable tax |
| Shipment | Cost of sales (cost object if any) | Inventory asset | engine relief |
| Issue to a job / repair (expense) | Declared expense or cost of sales, tagged | Inventory asset | engine relief |
| Issue to a work order | ★Work in progress | Inventory asset | engine relief |
| Labour approved on a work order | ★Work in progress | ★Labour applied (D8) | frozen time cost |
| Completion | Inventory asset (finished item) | ★Work in progress | WIP relief |
| Work order closed with residual | ★Production variance (tagged) | ★Work in progress | remaining WIP |
| Count / adjustment loss | ★Inventory adjustment (tagged if declared) | Inventory asset | engine relief |
| Count / adjustment gain (D4) | Inventory asset | ★Inventory adjustment | current cost or entered cost |
| Transfer, same company (any bins, warehouses) | — | — | neutral outcome (exists) |
| Revaluation (X22-owed) | Inventory asset or ★Inventory adjustment | the other | confirmed supplemental minor units |
| Return / reversal of any of the above | mirror of the stored entry, penny for penny | | stored lines |

WIP, labour applied and production variance carry the work order as X21 cost object only on the income/expense
legs (variance, labour applied); the WIP **asset** leg is untagged (X21 rule) and the WIP pool facts are its
subledger (§4 I7).

## 3. The generic blocks it exposes

Every block is a Customize patch kind the drafter can propose (`ai-draft-kinds.ts`), compiled into the release,
reviewed as a plain diff and rolled back with one click. Every read is a declared semantic query the agent and
Lists, Reports and Rollups reuse. Every write is a released operation with the kernel's review and one-use grant
(`humanRequired` for postings: the agent prepares, a person confirms). No block names a first-party entity
(rule 19, `test/architecture/first-party-names.policy.json`).

| Block | What it does | Shape (v6 keys, provisional) | Used by |
| --- | --- | --- | --- |
| B1 `stockCosting` setting | Company chooses `movingAverage` or `fifo` at enrolment; read-only after the first valued fact | company setting operation, not a patch | every valued post |
| B2 `costing: valued` on stock declarations | A declared issue/return/receive is valued by the company's method (generalizes `movingAverage`) | `documentStock/v4` binding: `costing: quantityOnly \| valued`; `costObject` relation | slips, kits, repairs |
| B3 `declareStockReceive` | Any document line receives stock with a captured cost field or explicit absence (X9 slice 4) | line relation, item, quantity, unit, cost field, currency field | returns from customers, opening stock imports, found stock |
| B4 `declareProduction` | Any record with a planned output becomes a WIP cost object: component lines issue to WIP, output lines receive from WIP, close relieves the rest | record, planned-quantity field, component-line relation (reuses B2), output-line relation, close transition | work orders, kits, batches, trailer builds, refurbishment |
| B5 `declareLabourCost` | Approved time entries on a record post labour to WIP (production) or to the declared expense (job) | record with `addTimeEntries`; target `wip \| expense` | work orders, repair orders |
| B6 Item tracking | Item field `tracking: none \| lot \| serial`; any stock line gets a tracking field and picker; lots/serials are records with expiry and status | item setting + derived line field | every stock family |
| B7 Bins | A location with a parent warehouse; default bin per item and warehouse; put-away = transfer | existing location parent/type; `defaultBin` item-warehouse link | receiving, picking, counts |
| B8 Valuation reads | Stock value by item/warehouse/bin/lot, cost layers, WIP by record, frozen cost per document, stock-vs-books | declared queries (read capability), permission `inventory.cost.read` (D11) | Lists, Reports, Rollups, agent `erp_query` |
| B9 Revaluation | Confirm a supplemental cost for held or poisoned stock, or a cost correction | operation with review and grant | holds worklist, agent `erp_plan` |

AI first, concretely: "track serial numbers on compressors", "build trailers from parts and hours", "use FIFO" and
"what is my stock worth by warehouse?" each map to one block or one query the drafter or agent already knows how
to propose or call; the review screen shows the journal before anything posts.

## 4. Invariants (to the cent and to the unit)

Each is checked **inside the posting transaction** (kernel read-back) and **independently** by the
reconciliation read (§6). "Pool" is §2.1's key; amounts are integer minor units.

| # | Invariant |
| --- | --- |
| I1 | Units: for every stock identity, `posted_stock_balance = Σ quantity_delta` (exists, ADR-0057), now including the tracking member (v2). |
| I2 | Every movement of an enrolled company has exactly one fact and its document exactly one outcome (posted, held, neutral, zero-value); none is valued `quantityOnly`. |
| I3 | Per pool: `Σ minor_delta` of its facts = known value; covered quantity = `Σ covered_quantity_delta`; a pool at zero covered quantity holds zero minor units. |
| I4 | Per company and currency: inventory-asset account balance (all accounts of the role, including retired) = `Σ` pools + known deltas on held documents; equal exactly when no holds. GRNI = unclaimed receipt credits. |
| I5 | FIFO: for every layer `0 ≤ Σ consumed ≤ layer quantity` and `Σ consumed minor ≤ layer minor`; an outflow's consumptions sum to its quantity and minor units; no consumption skips an older remaining layer of the same pool (and lot). |
| I6 | Moving average: each relief equals the engine's `q × V / Q` after the document's single rounding; the last unit relieves `V`. |
| I7 | WIP: per company/currency the WIP account balance = `Σ` open WIP pools; a closed record's pool is zero; a completion's inventory debit equals its WIP credit to the unit of currency. |
| I8 | Every journal entry balances per currency; each posted line traces to its facts (contributing movement IDs stored, X22). |
| I9 | A transfer leaves each pool unchanged and each identity balanced; it never writes a journal line. |
| I10 | Serial: on hand per (company, item, serial) across all locations ∈ {0, 1}; a lot never goes negative even where the company allows negative stock. |
| I11 | A mirror negates the original's stored components, consumptions and journal lines exactly, including the rounding cent and the cost object. |
| I12 | Frozen facts, consumptions and WIP facts are append-only; no path recomputes them. |

## 5. Data model and migrations (numbers provisional; renumbered at merge)

Pre-tenant mode (ADR-0066): a refused storage transition is a re-baseline, not a transition.

| Migration | Packet | Contents |
| --- | --- | --- |
| `01xx_ledger_starter_v3` | P2 | roles ★`work_in_progress` (asset), ★`inventory_adjustment`, ★`labour_applied`, ★`production_variance`, ★`purchase_price_variance` (expense class); starter v3 accounts; protected-account designation extends to WIP |
| `01xx_stock_books_receive` | P3 | outcomes widen: `posted` (entry link), `held` (reason, known amounts, unknown quantity), `zeroValue`; hold rows and release grant; receipt facts valued; `stock_check_fresh` admits receipts; `ledger_claimed_origins` becomes real for stock origins |
| `01xx_stock_books_relieve` | P4 | facts admit valued shipment, adjustment, count, correction; outcome per document/currency; mirror uniqueness for legacy partial compensations refused in enrolled companies |
| `01xx_stock_costing_method` | P5 | `platform.stock_costing_settings (tenant, env, company, method, set_at, set_by)` append-only, one row; `platform.inventory_cost_consumptions (…, movement_id, layer_movement_id, tracking_id, currency, quantity rational, minor_delta)`; `platform.inventory_cost_layer_balance` provider-written projection reconciled in-transaction (as ADR-0057) |
| `01xx_stock_value_gains` | P6 | gain cost source on facts (`poolAverage`, `lastLayer`, `entered`), entered-cost evidence and permission; revaluation resolutions (X22) |
| `01xx_stock_tracking` | P7 | dimension set **v2** `(legalEntity, item, location, tracking)` with `unspecified` member (ADR-0016); `tracking_id` on movements, balances, serializer key; `platform.stock_tracking_ids` (company, item, kind lot/serial, code, expiry, status); serial ≤ 1 constraint under the identity lock |
| `01xx_bins` | P8 | none expected (location parent/type exist); `item_location_defaults` if the default bin is stored, not derived |
| `01xx_production_wip` | P9 | `platform.wip_facts (tenant, env, company, cost object entity/record, source kind movement/labour/completion/close, source id, currency, minor_delta, coverage)`; facts admit `issueToWip`, `completion`; completion ↔ WIP relief equality constraint |
| `01xx_labour_rates` | P10 | TIME-CLOCK slice 5: dated rate rows, approve revision with frozen cost (as designed there) |
| `01xx_labour_to_wip` | P11 | labour fact link, WIP inflow from approved entry, mirror on un-approve |

Reader rungs: B2/B4/B5/B6 each raise the operation reader floor once (assigned at merge); refusals for older
readers are `UNSUPPORTED_RUNTIME_CAPABILITY` (X9 rule 13).

## 6. Refusals (typed, before any write)

| Code (provisional) | When |
| --- | --- |
| `STOCK_COSTING_METHOD_LOCKED` | Changing the method after the company's first valued fact (D1). |
| `INVENTORY_DOCUMENT_COST_ORDER` (exists) | A valued fact behind an existing valued fact of the item. |
| `STOCK_BOOKS_HELD` (outcome, not an error) | Partial/unknown coverage, negative coverage, mixed currencies, missing map, closed ledger period: stock commits, the journal is held visibly (X22). |
| `INVENTORY_PERIOD_CLOSED` (exists) | Closed inventory period: nothing commits. |
| `STOCK_ENROL_NEGATIVE_POLICY` | Enrolment while the company's negative-stock policy is not `reject` (D9). |
| `STOCK_TRACKING_REQUIRED` / `STOCK_TRACKING_NOT_ALLOWED` | A tracked item without a lot/serial, or an untracked item with one. |
| `STOCK_SERIAL_DUPLICATE` | A serial would be on hand twice, or received while on hand. |
| `STOCK_TRACKING_ENABLE_WITH_STOCK` | Turning tracking on for an item with non-zero stock (requires a count to zero then re-receipt; D10 note). |
| `STOCK_TRANSFER_CROSS_COMPANY` (exists in spirit) | A transfer across companies (intercompany is out of scope). |
| `WIP_COMPLETION_HELD` (outcome) | Completion against an incomplete or mixed-currency WIP pool. |
| `WIP_RECORD_CLOSED` | Issue, labour or completion on a closed production record. |
| `STOCK_GAIN_COST_REQUIRED` | A gain with an empty pool and no entered cost (D4). |
| `STOCK_ENTERED_COST_FORBIDDEN` | An entered cost without `inventory.cost.enter`. |
| `LEDGER_DIRECT_STOCK_COUNTER` (exists, `M/0103:221`) | A bill or manual journal debiting inventory, WIP or cost of sales directly. |

## 7. How tests prove it

**Oracle 1 — an independent reference model** (`test/helpers/costing-oracle.ts`, P1). Written from §2 in the
plainest form — an array of layers and a running average in BigInt rationals, rounding per document — sharing no
code with the engine. Property tests generate random sequences (receipts with known/zero/unknown cost, issues,
returns, counts, transfers, completions, under both methods, with lots) and assert engine = oracle and I3, I5, I6,
I7, I11. Fixed seeds are stored; a failing seed is kept as a named regression.

**Oracle 2 — stored rows vs ledger** (PostgreSQL, every posting packet). After each scenario, in one repeatable-read
snapshot, recompute from **movements and facts only** (never from the ledger) and compare to journal lines,
monthly balances and the projections: I1, I2, I4, I7, I8, I9, I10. The X22 worked sequence (receive 10 @ 8.00,
issue 2, ship 3, count 1 short, transfer 4) must give CAD 32.00 on both sides; the FIFO variant (receive 10 @ 8,
5 @ 11, ship 12) must relieve 102.00 and leave a 3 @ 11.00 layer; the WO-7 sequence of §2.2 must leave WIP 0.00 and
the trailer pool at 481.00.

**Oracle 3 — hand-computed goldens** (unit): the 100.00 / 3 split, the 40.01 / 4 moving-average sequence
(1000, 1000, 1001, 1000 cents), a return across a price change, a serial issued out of FIFO order.

**Expected-red controls** (one per silent-harm claim, manifest `test/evidence/<packet>.expected-red.json`, run by
`scripts/check-expected-red.sh --run`):

| Mutation | Must turn red |
| --- | --- |
| Moving-average relief uses the displayed (6-decimal) average | Oracle 3 sequence differs by a cent |
| Drop "last unit relieves remainder" | I3: pool at zero quantity holds 1 cent |
| FIFO consumes newest layer | Oracle 2 FIFO variant relieves 111.00, not 102.00 |
| Mirror re-consumes current oldest layer instead of stored layers | return after a price change restores the wrong cents |
| Lot ignored in FIFO consumption | serial issued out of order relieves the wrong layer |
| Completion recomputes FG cost from the item's current average | I7: WIP credit ≠ inventory debit |
| Completion rule uses `q / N` instead of `q / (N − C)` | WO-7 leaves non-zero WIP after the last completion |
| Remove the company predicate in the reconciliation read | two-company fixture shows the other company's stock |
| Coerce unknown cost to zero | the 8 known / 2 unknown fixture posts instead of holding |
| Skip the serial ≤ 1 check | a second receipt of serial S-1 commits |
| Transfer writes a journal | I9: a two-line zero-net entry appears |
| Method change allowed after a valued fact | `STOCK_COSTING_METHOD_LOCKED` not raised; pool re-derives |
| Gain valued at entered cost without permission | `STOCK_ENTERED_COST_FORBIDDEN` not raised |
| Labour posted twice on re-approve | WIP exceeds approved cost by the entry |
| One-cent change to a stored component (isolated fixture) | reconcile names the movement and CAD 0.01 |

Failures that announce themselves (refusal wording, UI) are ordinary tests, not controls (AGENTS §5).

## 8. Build packets (about one day each for one Opus lane)

Serialization (AGENTS §3): every packet that touches `inventory-posting-service.ts`, `stock-serializer.ts`,
`ledger_write_entry` or the stock fact tables is in the **kernel chain** and runs one after the other. The rest run
in parallel. Migration numbers are renumbered at merge. Sizes are honest: X22 lanes were sized larger than a day;
P3 and P4 may run past one day, and a lane continues rather than splits.

| ID | Packet | Size | Chain | Depends on | Touches (owned paths) |
| --- | --- | --- | --- | --- | --- |
| P1 | **INV-ENGINE-1** — pure costing engine (moving average, FIFO layers, tracking-aware layers, WIP pool, rounding allocator) + independent oracle + property tests | 1 d | parallel | — | new `packages/domain/src/inventory/costing/**`, `test/helpers/costing-oracle.ts`, `test/unit/inventory-costing*.test.ts` |
| P2 | **LEDGER-STARTER-3** — five new roles, starter chart v3, protected WIP designation | 0.5 d | parallel (ledger migration, no writer change) | — | one migration, `CM/` role lists, chart tests |
| P3 | **INV-BOOKS-RECEIVE** = X22 lane 1 — receipt → Inventory/GRNI, outcomes widened, holds + release, reconcile read | 1-1.5 d | kernel #1 | P2 (roles only) | kernel, `M/` new, `P/stock-accounting-*`, `test/postgres/stock-books-receive.test.ts` |
| P4 | **INV-BOOKS-RELIEVE** = X22 lane 2 with the engine — shipment, issue, count/adjust loss, transfer neutral, mirrors | 1-1.5 d | kernel #2 | P1, P3 | kernel, `P/document-stock-cost.ts` → engine, `M/` new |
| P5 | **INV-FIFO-1** — `stockCosting` setting (B1), consumptions table, layer projection, FIFO through the kernel | 1 d | kernel #3 | P1, P4 | kernel, `M/` new, setting operation |
| P6 | **INV-GAINS-1** — valued gains (D4) and the X22-owed revaluation (B9) | 1 d | kernel #4 | P4 (P5 for FIFO gains) | kernel, `M/` new |
| P7 | **INV-TRACKING-1** — dimension set v2 (lot/serial), serial ≤ 1, tracking records (B6 storage) | 1 d | kernel #5 | — (P5 for lot-aware FIFO layers) | kernel, serializer, `contracts.ts`, `M/` new, re-baseline |
| P8 | **INV-BINS-1** — bins (B7): warehouse-of read, stock by warehouse/bin, default bin, put-away Task over the existing transfer | 1 d | parallel | — | `packages/domain/src/location/**`, warehouse workspace, read models, web |
| P9 | **INV-PRODUCE-1** — `declareProduction` (B4): WIP facts, issue to WIP, completion, close variance | 1-1.5 d | kernel #6 | P1, P4, P2 | kernel, `CM/` binding, customization patch, `M/` new |
| P10 | **TIME-COST-1** = TIME-CLOCK slice 5 — dated rates, approve, frozen labour cost | 1 d | parallel (own writer `time_apply`) | — | `M/` new, `P/time-clock.ts`, customization `addTimeEntries` |
| P11 | **INV-LABOUR-WIP-1** — `declareLabourCost` (B5): approved labour → WIP or job expense journal | 0.5-1 d | kernel #7 (ledger writer caller) | P9, P10 | `P/time-clock.ts`, ledger call, `M/` new |
| P12 | **INV-READS-1** — B8 queries (value by item/warehouse/bin/lot, layers, WIP, stock-vs-books), cost permission, agent catalog entries | 1 d | parallel after P4 | P4 (P5, P7, P9 columns added as they land) | read models, `CM/` query declarations, `packages/operations-agent/src/catalog.ts` |
| P13 | **INV-TRACKING-UI-1** — tracking field and picker on every stock line, Customize/drafter kinds for B2/B6, traceability read (where did lot L go) | 1 d | parallel after P7 | P7 | customization, `ai-draft-kinds.ts`, web |
| P14 | **INV-BOOKS-BILL** = X22 lane 3 — bill clears GRNI, PPV (D5) | 1 d | after P4 (shares the claim check in the writer) | P3, P2 | `open_item_post_plan`, writer claim check, `M/` new |

Parallel plan for the week (lanes that never touch the same files):

- **Wave 1 (day 1):** P1 ∥ P2 ∥ P8 ∥ P10 ∥ P3 (P3 needs only P2's role IDs; it merges after P2).
- **Wave 2 (days 2-3):** P4 (kernel) ∥ P8, P10 finish.
- **Wave 3 (days 3-4):** P5 (kernel) ∥ P12 ∥ P14.
- **Wave 4 (days 4-5):** P9 (kernel) ∥ P12 finishes.
- **Wave 5 (days 5-6):** P7 (kernel), then P13 in parallel once P7 merges.
- **Wave 6 (days 6-7):** P11 (kernel), then P6 (kernel).

The kernel chain (P3 → P4 → P5 → P9 → P7 → P11 → P6) is the critical path: seven lane-days. P6 is last because
holds already keep unpriced gains visible; it moves ahead of P7 if the owner wants count gains valued first. Every
kernel-chain merge adds to the Critical diff, so a read is owed at ~400 lines (AGENTS §4) — expect one after P4
and one after P9.

## 9. Owner decisions (each with a Recommended choice)

| # | Decision | Recommended | Alternative and its cost |
| --- | --- | --- | --- |
| D1 | Costing method scope and change | **Company setting chosen at enrolment, moving average default, FIFO optional; locked after the first valued fact.** | Per-item method (NetSuite) — more flexible, doubles the test matrix; method change with automatic revaluation — a one-way accounting event on live books. |
| D2 | Cost pool scope | **One pool per company, item and currency across all warehouses and bins** (ADR-0067; transfers stay neutral). | Per-warehouse cost (NetSuite location costing) — transfers then carry cost and post entries; doubles P4. |
| D3 | Lots/serials and cost | **Moving average ignores lots; FIFO consumes the issued lot's oldest layers; a serial is its own layer (specific identification).** | Lots never affect cost — simpler, loses serial-level margin. |
| D4 | Count/adjustment gains | **Value at the pool's current average (moving average) or newest layer's unit cost (FIFO); empty pool needs an entered cost by a person with `inventory.cost.enter`, else held.** | X22's original: hold every unpriced gain — honest, but leaves count gains unposted until someone acts. |
| D5 | Bill differs from receipt cost | **Post the difference to Purchase price variance at bill match.** | X22 v1: refuse the match unless equal — blocks real bills with a cent of difference. |
| D6 | Freight/fees on a stock bill | **Expense in v1; capitalized landed cost is a later packet.** | Capitalize now — needs allocation over consumed and remaining stock (X22 defers it). |
| D7 | WIP relief on partial completion | **Proportional to remaining planned quantity; the last completion or close takes the rest; residual at close with nothing completed → Production variance.** | Standard cost with variances — needs a standard-cost master and rollup; not small-business first. |
| D8 | Labour credit and overhead | **Credit "Labour applied" (expense contra); no overhead in v1.** | Overhead rate per labour hour — one more dated rate and role; a clean add-on later. |
| D9 | Negative stock in an enrolled company | **Enrolment requires `negativeStock: reject`.** | Allow with holds — every oversell poisons the item until revaluation. |
| D10 | Serial uniqueness | **Per company and item; tracking turned on only at zero stock.** | Tenant-wide serials — needed only for intercompany, which is out of scope. |
| D11 | Who sees cost | **A separate permission `inventory.cost.read`, granted to owner/accounting roles, not warehouse roles.** | Cost visible to anyone who sees stock — simpler, leaks margins (ROLLUPS Q3). |
| D12 | Companies not enrolled | **Keep the operational estimate (ADR-0067) and quantity-only facts; no journals.** | Force enrolment — breaks companies with existing stock until an opening count is reconciled. |

One-way doors in this design: the dimension set v2 member list (survives a lineage reset only once a tenant
exists; pre-tenant it re-baselines); the costing method stored on a company once facts exist (D1); the rounding
rule (half up once per document/currency, kept from X9 — TIME-CLOCK freezes labour half-even before it reaches
WIP, which takes its integer minor units unchanged).

## 10. Stops a build lane takes

(a) A design read refuses D2, D3 or D7 (they change the fact shapes of P4/P5/P9). (b) ACCT-DOC-POSTING slice 1
and P14 both change the payable planner: whichever lands second rebases its plan, never stacks. (c) If the
one-writer-call-per-transaction rule (`M/0103:36-38`) blocks a document that needs two entries (e.g. a production
close that also completes), the lane stops and takes ADR-0093 R4's batch writer, not a second call.
