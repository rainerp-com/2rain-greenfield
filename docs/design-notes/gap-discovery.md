# GAP-DISCOVERY: two real apps authored as tenants on main

Base: `main` at `8104e7498` (TRAIN-Z record). Branch `notes/GAP-DISCOVERY`.
Harness and authored files: `docs/design-notes/gap-discovery/`. Raw refusals are in
`rental.results.txt` and `distributor.results.txt`.
Re-run: `node --import tsx docs/design-notes/gap-discovery/run.ts rental|distributor`
takes about 1 minute. It needs no PostgreSQL. The real Customize sandbox runs through `probe-sandbox.mts`.

## Summary

Method. Each step of each loop was authored two ways.

- **Layer A** is what a customer or the AI drafter can do: Customize patches through
  `parseCustomizationPatch`, then `applyCustomizationPatches`, then a compile after
  every step. The final rental revision was also compiled in the real Customize
  sandbox, and it agreed (`compiled`, 21.7 s; the distributor's sandbox refusal matches D5b).
- **Layer B** covers things only a definition file can do: adding engine roles to the authored
  package, as `test/helpers/open-item-fixture.ts` does. A layer-B pass counts as
  EXPRESSIBLE NOW, but it is also counted under gap G2, because no customer or AI can make that edit.

Headline:

- 2 apps, 15 loop steps (rental 9, distributor 6), 48 probes. 24 compiled and 24 were refused; one of the refusals is a crash.
- 8 steps are expressible now (2 of them through definition files only), 2 with guest code, and 5 are gaps (rental 4, distributor 1).
- 18 gaps total. 8 have no queue match.

Booking and open items bind to tenant record types and compile (B2, B3, B5). Line totals do too (B1, B6).

The surprise is **billing**. On today's main it cannot be bound to any record type a tenant builds:

- **B4 and B4h**: `BILLING_SOURCE_FIELDS_REQUIRED`. A tenant record's customer is a link, and billing wants a required text field.
- **B4w**: `CANON_DATE_TIME_CONSUMER_UNSUPPORTED`. The date-time fields that Customize creates cannot feed an engine.
- **B4r**: billing compiles only with a text customer code plus raw instants that no Customize member can make.

So the money engines (billing, then invoice, tax and posting) are the critical path. Most of the queue is already pointed there. The new top items are the joins: engine roles binding to links, date-times and header fields, and engine roles being declarable in Customize at all.

## Rental step table (app 1)

Classification key: **NOW** = expressible now; **GUEST** = expressible with guest code (workflow, ADR-0073); **GAP** = a gap. "Runtime" means it compiles, but no PostgreSQL run exercised it.

| # | Step | Class | Parts used / refusal quoted |
|---|------|-------|-----------------------------|
| 1 | Customers and sites | NOW (G4 partly) | Text, yes/no and choice fields on the party compile (R1a). A job site record type with an address and a customer link compiles (R1b). Refused: a decimal on the party, "decimal, money, quantity, currency and long-text fields on built-in record types" (R1a2). |
| 2 | Catalog and units | NOW (G3, G4 partly) | Item = equipment type. The equipment unit record type compiles, with serial number, hour meter, condition, home yard and a 5-state lifecycle (R2b). Refused: a decimal on the item (R2a). |
| 3 | Quote, reservation, out, in use, return (documents) | GAP (G3, G6, G7) | The contract compiles: header, customer, site, an 8-state lifecycle and a 12-field line table (R3a). Refusals: a link from a line, "links on this source record type" (R3b); a 9th status, "states: Too big: expected array to have <=8 items" (R3d); a lifecycle on lines crashes with `TypeError: Cannot read properties of undefined (reading 'columns')` (R3e, a defect); line date-times, "Lines cannot have date-time fields yet" (R3g); a later state, "editing a declared lifecycle" (R3h). Workaround: a "Unit assignment" record type (R3c). |
| 4 | Commit units over time (booking) | NOW, definition only; runtime (G2) | hold, confirm, cancel, start and return bind with line = owner and unit = resource (B2); usage read model (B3). Not in Customize. Engine facts that move the contract or unit status need WORKFLOW-3 s1b (R6d: "workflow.trigger: Invalid input"). |
| 5 | Rental billing (period rent, minimums, overrun, fees, waiver %) | GAP (G1, G8, plus in flight) | The rate plan declaration compiles in Customize (R4a: day, week and 4-week ladder cap, delivery fee, meter). Binding refused (B4, B4h, B4w). Plan refusals: "Advance time billing is not admitted" (R4b); a percent component, "Expected 'time' \| 'fixed' \| 'meter'" (R4c, in flight as s3a-ii-b d). Time plus meter on one enrollment is refused by code (`compiler/src/billing.ts:120` and `:209`). Tax: none. |
| 6 | Invoice, payment, credit | GAP (G9, G10, G12); documents NOW, definition only (G2) | Invoice (debit open item with lines), receipt (credit) and application, with an issue number per company and line amount = qty × price, compile (B5, B6). Missing: billing to invoice draft (s3b), document tax (TAX s2), credit notes and void (OPEN-ITEM s2, in flight), posting to the ledger (DOCUMENT-POSTING s1, in flight, then 1b). |
| 7 | Repair work order after return | GUEST | A work order (lifecycle, parts and labour, unit link) compiles (R6a). A workflow on contract → "Back in yard" opens the work order (R6b). Work order → Completed returns the unit to Available (R6c). Body and blob are not exercised; the scheduler is off outside the demo. |
| 8 | Damage and extra charges | GUEST (draft only) | A one-off fee compiles in the plan (R4a). Fuel and damage amounts typed on a work order can be copied into a DRAFT invoice by a workflow. That is confirmation-class (ADR-0073), and the issue stays with a person. Computed charges need G8 or GUEST-COMPUTE-1. |
| 9 | Basic availability | GAP (G11, queued as BOOKING s2) | No availability query or member exists; holds alone refuse conflicts. |

## Distributor step table (app 2)

Baseline: a fresh tenant gets the first-party purchasing, inventory, sales, receivables and price-list modules. The deltas are below.

| # | Step | Class | Parts used / refusal quoted |
|---|------|-------|-----------------------------|
| 1 | PO, receipt, inventory | NOW, first-party (G14, G16 partly) | purchase_order release, approval and amend; goods_receipt_post; stock posting; moving-average valuation. Missing: over-receipt tolerance (D5a, decimal on built-in; D5b, "Choose a visible field of the same type, currency and unit through one declared relation" — a literal bound compiles, D5c); lots, serials and expiry (D4b, "links on this source record type"); FIFO. |
| 2 | Sales order, shipment | NOW, first-party | reservation_reserve, shipment_post, partial shipments, credit limit and hold on the party. |
| 3 | Invoice, payment, credit | NOW, first-party (G10, G12 partly) | customer_invoice_post, void, payment and credit post. Payment ↔ invoice is many-to-one (one invoice per payment). Per-line tax rate; one rate per line, no GST+PST components. No ledger posting. |
| 4 | Returnables / deposits | GAP (G4, G5, G13); counts by GUEST | Type, per-customer balance (lifecycle) and movement log compile (D2a). Movement counts update the balance through a workflow (D2f, guest code, no money). Refused: the shipment-posted trigger, `COMPILER_TYPE_INVALID $.workflows entity.shipment` (D2e); SO deposit lines, "line tables on first-party record types" (D2c); an SO link (D2b); any invoice field, "customer_invoice is read or written as a whole by a platform capability" (D2d); filtered rollup, `CANON_SCHEMA_INVALID $.rollups` (DB1); rollup over a reference link, `COMPILER_TYPE_INVALID $.rollups` (DB2). |
| 5 | Price lists | NOW (G15 partly) | Lists, entries with minimum-quantity breaks, per-party assignment, priority. Refused: entry effective dates, "price_list_entry is read or written as a whole by a platform capability" (D3a). A party price group compiles (D3b), but no assignment by group exists. |
| 6 | Tax on invoices | NOW, single rate (G10 for multi-component) | tax_code entity, line rate %. |

## Ranked gap list

Ranked by how much of the two loops each gap blocks, then by size. Size: S < 1 day, M 1-3 days, L more. **Crit** = money, authority or migration.

| Rank | Gap (most general form) | Apps | Size | Crit | Queue match |
|---|---|---|---|---|---|
| G1 | **An engine role binds to a to-one link, to a logical date-time, and to a header field through the parent relation.** Billing's agreed interval needs required text plus raw instants on the billed record itself (B4, B4h, B4w). Booking and open items already take relations. | 1 (any billed tenant record) | M | yes | none (prerequisite: DATETIME-LOCK-ORDER) |
| G2 | **Every engine role is declarable as a Customize member with drafter coverage**: booking operation sets, billing bindings, open-item roles, issue numbering, derived amounts, rollups, create-only fields. Today they are definition edits only (B1-B6). This blocks rule 12. | both | L (S-M per engine) | yes (money roles) | OPEN-ITEM s3; LINE-TOTALS s2 |
| G9 | **A period charge becomes an invoice draft line on a declared receivable open-item type.** Billing stops at quote and terms today. | 1 | L | yes | BILLING s3b |
| G10 | **Document tax**: tax per component from the catalog at the tax point, on any declared document. | both | M-L | yes | TAX s2 (+ PLATFORM-ROW-PICKER) |
| G3 | **A line row links to any record** (item, unit, source line, lot). R3b, D4b. | both | M | no | none |
| G12 | **A declared document posts to the ledger by rule.** Neither app posts today; books are by hand. | both | L | yes | DOCUMENT-POSTING s1 (in flight), ACCOUNTING 1b, INVENTORY-POST-BIND, DOCUMENT-MONEY |
| G5 | **Any engine-posted fact is a workflow trigger**: booking start and return, shipment posted. Today: lifecycle, record created, goods receipt only. | both | M | no | WORKFLOW-3 s1b (in flight), WORKFLOW-3 s3 |
| G8 | **One billing plan rates time and metered use on the same enrollment, bills time in advance, and charges a percent of other components.** | 1 | M | yes | BILLING s3a-ii-b d (in flight), s3a-ii-c (e, f); time+meter: none |
| G11 | **Availability search over any bookable resource or pool** for a window. | 1 | M | no | BOOKING s2 |
| G6 | **Lifecycles evolve add-only after publish, take more than 8 states, and live on line rows.** R3d, R3h, R3e. Also the R3e crash: a lifecycle on a line table must refuse with a typed refusal, not throw. | 1 (+any) | M (crash S) | no | none |
| G4 | **A capability-owned or first-party record type accepts tenant extension fields** of every type, plus links and line tables, that its engine ignores. R1a2, R2a, D2b-D2d, D3a, D5a. | both | M-L | partly (must not reach engine reads) | none |
| G13 | **An aggregate over any to-many link, with a condition** (sum, count where kind = X). DB1, DB2. Workaround today: a guest-code process (D2f). | 2 (+1 utilisation) | M | no | LINE-TOTALS s3 (adjacent) |
| G7 | **Date-time fields on line rows** (per-line start and end). R3g. | 1 | S-M | no | rides G1/G6 |
| G16 | **A validation reads a field through a to-one reference link** (receipt line → PO line). D5b. | 2 | S | no | none |
| G15 | **Effective-dated prices and assignment by customer segment.** D3a, D3b. | 2 | M | yes (price) | none |
| G14 | **Stock dimensions (lot, serial, expiry) and FIFO valuation.** | 2 | L | yes (stock, value) | none |
| G17 | Credit notes, void, unapply. | 1 | — | yes | OPEN-ITEM s2 (in flight) |
| G18 | **Customize compile throughput**: one rental step takes 21.7 s in the sandbox. Replaying all 18 prefixes hits `SANDBOX_TIMED_OUT` at 90 s (upgrade replay compiles the last prefix only). | both | S-M | no | none |

## Queue verdicts

| Item | Verdict |
|---|---|
| BILLING s3a-ii-c | NEEDED, app 1 (advance rent, R4b) |
| BILLING s3b billing to invoice | NEEDED, app 1. Target a declared open-item type (G9) |
| TAX s2 | NEEDED, both |
| BOOKING s2 availability | NEEDED, app 1 |
| WORKFLOW-3 s2 (date triggers) | app 1, not on the critical path (overdue-return alerts) |
| WORKFLOW-3 s3 (fact conversion) | NEEDED, app 2: generalize to shipment posted (G5) |
| LEGAL-ENTITY-HOME | NOT NEEDED for either loop (structural) |
| DOCUMENT-MONEY | NEEDED, both, once documents post (G12) |
| INVENTORY-POST-BIND | NEEDED, app 2 (stock to the ledger) |
| PLATFORM-ROW-PICKER | NEEDED, both, through TAX s2 (pick a tax code) |
| OP-LIST-INPUT | NOT NEEDED (one application per receipt-invoice pair is enough) |
| GATEWAY-PREVIEW | NOT NEEDED |
| GUEST-COMPUTE-1 | NOT NEEDED for the loops; optional for computed damage charges |
| DATETIME-LOCK-ORDER | NEEDED, app 1, as the prerequisite of G1's date-time consumer |
| GUARD-WIDEN-2 | NOT NEEDED (gate hygiene) |
| SECTION-BLOCKS S2 | NOT NEEDED for the loops (the first-party screens work; rule 19 hygiene) |
| OPEN-ITEM s3 | NEEDED, both (part of G2) |
| TRUST-MULTI-TARGET | NOT NEEDED for v1 |

## Critical path

**To "the rental loop runs end to end on a fresh tenant":**

0. Land what is in flight: OPEN-ITEM s2, BILLING s3a-ii-b, WORKFLOW-3 s1b, DOCUMENT-POSTING s1.
1. These run in parallel; they share no mount chain:
   - **A, Critical:** DATETIME-LOCK-ORDER, then G1 (engine-role binding widening), then s3a-ii-c, then G8 (time plus meter).
   - **B:** G3 (links from line rows), plus G6 and G7 (line lifecycles and date-times, add-only lifecycle edits, the crash fix).
   - **C:** BOOKING s2 (availability).
   - **D, Critical:** TAX s2 with PLATFORM-ROW-PICKER.
2. BILLING s3b (G9), on A and on OPEN-ITEM s2. Critical.
3. Then G12 for tenant invoices: ACCOUNTING 1b document rules plus DOCUMENT-MONEY. Critical.
4. G2 runs alongside 1-3, one Customize member per engine as each shape settles (OPEN-ITEM s3 first; booking set; billing binding after G1).

**Then the distributor:** WORKFLOW-3 s3 generalized (G5), G4 (extension fields on first-party types), G13, G15, G16 and INVENTORY-POST-BIND. These can run in parallel with rental steps 2-3, but INVENTORY-POST-BIND and G12 both enter the posting kernel, so they run one after the other. G14 (lots and FIFO) is its own L, Critical vertical; see question 2.

**Guest code instead of new engine blocks.** Each of these meets ADR-0073's bar: process authority only, no money, gateways under grants.

- Unit status driven by booking facts (after s1b), instead of a derived-status block.
- Contract status from its lines ("all returned" → Off rent).
- The work order on return, and the unit release after repair (R6b, R6c, today).
- Returnable counts (D2f, today), instead of filtered rollups for counts. Money totals still need G13.

**Not guest code:** deposits charged onto invoices, rent, tax, and any computed amount. They are money and Tier B; use billing fixed components and s3b.

## Open questions for the owner

1. **Should billing attach to record types a customer builds (a rental contract), or only to built-in orders?** Today only a built-in order can be billed. Recommend: built records (G1). Otherwise every rental-like business has to be squeezed into the sales order.
2. **Are lots, serials and first-in-first-out costing in v1 for distributors?** They are large and touch stock value. Recommend: not in v1. Ship the distributor on today's average cost, and charter G14 when a distributor tenant needs it.
3. **May customers add their own fields to built-in invoices and price lists, as long as the engine ignores them?** For example, a "deposit note" on an invoice. Recommend: yes, as display-only extension fields with a test that no engine reads them (G4).
4. **Should the workflow runner be on for the first customer?** It is off outside the demo until sign-in item 1 closes. Five steps in these two apps rely on it: work orders on return, unit status, and returnable counts. Recommend: make sign-in item 1 a first-tenant gate item.
5. **May a status list grow after go-live (add a state such as "Soft down"), and hold more than 8 states?** Recommend: add-only growth, with a cap of 12 (G6).
6. **Rental invoices: customer-built invoice types or the built-in invoice?** Recommend: billing drafts into a declared invoice type through the open-item core, and the built-in invoice moves onto the same core later. That is one general path instead of two.
