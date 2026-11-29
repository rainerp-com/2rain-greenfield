# GAP-DISCOVERY (repair shop): the rental company's repair side, authored as a tenant on main

Base: `main` at `7ba1873` (COUNT-PINS-1). Branch `notes/GAP-DISCOVERY-repair-shop`. The method and harness are
copied from `notes/GAP-DISCOVERY` (`docs/design-notes/gap-discovery.md`). They are unchanged, except that `run.ts` now accepts `repair`.
Steps are in `gap-discovery/repair.steps.ts` and raw refusals in `repair.results.txt`.
Re-run: `node --import tsx docs/design-notes/gap-discovery/run.ts repair` (about 20 s, no PostgreSQL).
Layer A = Customize patches (customer or AI). Layer B = definition-only edits (G2 applies to every B pass).
Workflow probes compile the trigger and grants only; their bodies are placeholders.

Headline: 10 loop steps, 40 probes: 20 compiled, 19 refused, 1 crash. Steps expressible now: 2. With guest code: 1. Gaps: 7.
14 gaps; 10 are new (G20-G29). G1 and G8 have landed since the first run (rental B4w now compiles).
G3, G4, G6 (the line-lifecycle **crash still reproduces**, S3b), G12 and G13 reappear here.
The repair loop's centre of gravity is **cost collection on a work order**: stock, time and outside work all flow onto one record that is not an order.
Today none of the three can reach it by a platform path.

## The loop

1. A unit arrives, either returned from rental or brought in by an outside customer (customer-owned equipment).
2. An inspection checklist from the type's template; each check is Pass, Soft down or Hard down.
3. A work order with tasks, opened from a hard-down inspection.
4. A mechanic is assigned and clocks time per task.
5. Parts are requested and issued from stock to the work order.
6. Outside work is purchased (machining, a dealer repair) and its cost lands on the work order.
7. A down unit cannot be rented until it is released.
8. Preventive maintenance by hours or date interval, per unit and equipment type.
9. Cost: internal fleet cost to the books, or a customer invoice of labour + parts + markup.
10. A warranty claim to the manufacturer for covered parts and labour.

## Step table

| # | Step | Class | Probes (compiles / refusal quoted) |
|---|------|-------|-----------------------------|
| 1 | Unit intake | NOW (G4 partly) | Unit with Fleet/Customer ownership, an owner party link, meter, type link and a 7-state status including Soft and Hard down compiles (S1a). Refused: a PM interval quantity on the item, "decimal, money, quantity, currency and long-text fields on built-in record types" (S1b). |
| 2 | Inspection checklist | GUEST (G3) | Inspection with checklist lines and an outcome lifecycle, plus a template record with lines, compile (S2a, S2b). Template lines are copied by a `recordCreated` workflow (S2c); the unit is moved to Hard down by a `recordTransitioned` workflow (S2d). Refused: a checklist line linking to a component item, "links on this source record type" (S2e). "Worst result" over the lines needs G13. |
| 3 | Work order with tasks | NOW with workaround (G20, G6) | Header, 8 states and charge lines compile (S3a). A second line table is refused: "multiple line tables" (S3a2). Workaround: the task as its own record type linked to the work order compiles (S3a3). A lifecycle on line rows still **throws** `TypeError ... reading 'columns'` (S3b). A hard-down inspection opens the work order (S3c, GUEST). |
| 4 | Mechanic and time | GAP (G29, G23, G13, G3, G4) | A time entry with work order, task and mechanic (a party) links and clock in/out date-times compiles (S4a, S4b), including a link TO a line row (S4b2). Refused: hours = out − in, `CANON_DATE_TIME_CONSUMER_UNSUPPORTED` (B3); actual hours on the WO from its time entries, "A total sums the lines of one declared parent-scoped relation" (B4); a labour rate on the party (S4c, G4); a mechanic on a charge line (S4d, G3). No sign-in worker exists to assign (G29). |
| 5 | Parts request and issue | GAP (G21, G4, G5) | A parts request (WO, item, location, lifecycle) compiles (S5a). Refused: linking the built-in inventory transaction to the WO, "links on this source record type" (S5b); a workflow on a stock-posted fact, `COMPILER_TYPE_INVALID $.workflows northstar.inventory:fact.transaction_state` (S5c); an inventory posting binding, `COMPILER_DOCUMENT_POSTING_INVALID` rule `engineUnregistered` (B8). Today the only stock-out is an `adjustment` with a reason code and a text source id. |
| 6 | Outside work | GAP (G4, G21) | A text "Work order ref" on the built-in PO compiles (S6b). Refused: a PO line link to the WO (S6a). The vendor bill's cost never reaches the WO. |
| 7 | Down unit blocks rental | GAP (G25) | A rental hold with a unit link compiles (S7a), and the status moves compile as workflows (S2d, S9c). Refused: a validation that reads the unit's state through the link, `CANON_VALIDATION_BINDING_UNSUPPORTED` "Compare a supported field on this record with a typed value" (S7b). Booking has no resource-blocked state (grep). |
| 8 | Preventive maintenance | GAP (G23, G24, G4) | A PM plan (type, hours or days interval, checklist) and a per-unit PM schedule compile (S8a). Refused: a `dateReached` trigger (S8b) and a meter-threshold trigger (S8c), both "workflow.trigger: Invalid input"; next-due = last + plan interval through the link, `CANON_KIND_UNSUPPORTED ...expression.right.kind` (B5). |
| 9 | Cost and invoice | GAP (G26, G12, G27, G13, G10) | Cost = qty × unit cost and sell = cost × (1 + markup %) compile with header cost and sell totals (B1). The repair invoice compiles as a receivable open item (B6, definition only). Refused: a labour-only subtotal, `CANON_SCHEMA_INVALID $.rollups[2]` (B2). WO→invoice compiles only as a workflow that creates money lines (S9b), which ADR-0073 does not admit (G26). Fleet cost to the ledger: with the WO workflows, "machine is moved by a declared operation block ... so another writer moves it" (B7, G27); without them, `COMPILER_DOCUMENT_POSTING_INVALID` rule `roles`, because the only posting engine is the manual journal (B7b, G12). No tax (G10). |
| 10 | Warranty claim | GAP (G28) | Claim record, manufacturer link and WO link compile (S9a). As an open item, the extra "Reject" state is refused: "Only the open-item core moves an open item's state" (B6w). |

## Ranked gap list

Businesses: **F**abrication, **R**ental+repair, **D**istributor, **L**ogistics, **H**andyman/appliance repair.
Score = number of businesses × steps blocked. Size: S < 1 day, M 1-3 days, L more. **Crit** = money, ledger, tax, authority or isolation.

| Rank | Gap (most general form) | Needs | Blocks | Size | Crit | Existing gap |
|---|---|---|---|---|---|---|
| G21 | **Consume stock and purchased services into any declared cost object** (work order, job, project, vehicle): an issue posted at valued cost that names the object, emits a fact, and is registered as an inventory posting engine. S5b, S5c, B8, S6a. | F R L H (D kitting) | 5, 6, 9 | L | yes (stock value) | none (adjacent to INVENTORY-POST-BIND) |
| G26 | **Generate a downstream document from an upstream one as a platform operation** (WO charges → invoice draft, job → invoice, quote → order, claim → credit). It copies money lines under a grant with human confirmation, not guest code. S9b. | F R D L H | 9, 10 | M-L | yes | G9 is the billing special case |
| G12 | **A business document posts to the ledger by a declared rule** (accounts chosen by kind, bill-to and cost object), not by retyping it as a manual journal. B7b. | F R D L H | 9 | L | yes | G12 (ACCOUNTING 1b, DOCUMENT-MONEY) |
| G29 | **Assignable workers**: a person who signs in (mechanic, technician, driver, picker) is a record others link to, has "my work" lists and an effective-dated cost rate. S4a uses a bare party. | F R D L H | 3, 4 | M-L | yes (identity) | none |
| G24 | **Workflow triggers on a date reached and on a condition becoming true** (meter ≥ due, stock ≤ reorder point). S8b, S8c. | F R D L H | 8 | M | no | date: WORKFLOW-3 s2; condition: none |
| G23 | **Derived values over date-times and through a to-one link** (duration = out − in, due = last + interval, a date + N days). B3, B5. | F R D L H | 4, 8 | M | no | none (LINE-TOTALS reads own row only) |
| G25 | **A guard reads a related record's state or field through a link, and a booking resource can be blocked by its status.** S7b. | F R D L H | 7 | M | no | extends G16 and G11 |
| G13 | **Filtered aggregates, and aggregates over a to-many reference link** (labour subtotal, actual hours, worst check result). B2, B4. | F R D L H | 2, 4, 9 | M | no | G13 (LINE-TOTALS s3) |
| G20 | **A record type has more than one line table** (tasks + charges, operations + materials, stops + charges). S3a2; a child-record workaround compiles. | F R D L H | 3 | S-M | no | none |
| G27 | **A transition that posts can still start workflows** (posting and a workflow on the same state). B7. | F R D L H | 9 | S-M | yes (posting) | none |
| G3 / G4 | Links from line rows (S2e, S4d); extension fields and links on built-in types (S1b, S4c, S5b, S6a). | F R D L H | 1, 2, 4-6, 8 | M / M-L | partly | G3, G4 |
| G28 | **An open item's own record carries a business review lifecycle** (claim Submitted/Rejected) beside the core's five states. B6w. | F R D L H | 10 | S-M | yes | none; see question 5 |
| G6 | The line lifecycle crash (S3b) is still on main. Fix it as a typed refusal first; S. | all | 3 | S | no | G6 |

## Owner questions (recommended answer first)

1. **Who is a mechanic?** Recommend a "worker" role on the party, linked one-to-one to a sign-in user, with an effective-dated cost rate. This is a ruling on identity, a one-way door (G29).
2. **How do work-order charges reach an invoice?** Recommend one platform "generate document" operation with human confirmation (G26). Guest code must not create money lines, and billing s3b should become its first user.
3. **How are parts issued to work orders?** Recommend a new inventory transaction type, "issue to cost object", registered as inventory's own document-posting engine. It debits WIP or repair expense and credits stock at average cost (G21). Do not use adjustments with reason codes.
4. **Internal fleet repairs: expense or capitalize?** Recommend expensing to repair and maintenance with the unit as the cost object. Overhauls are capitalized only by a manual journal. This sets the G12 rule and needs a cost-object dimension on ledger lines.
5. **Warranty claims: an open item with extra states, or two records?** Recommend two records: a claim with its own review lifecycle that, once approved, generates a receivable open item through G26. The open-item core stays at five states, so G28 is not needed.
6. **Does a down unit refuse at the booking engine or by a validation?** Recommend the booking engine: it reads a declared resource-availability predicate (the unit's status). Then every bookable business gets it, not just one rental record (G25).
7. **Are hour-meter PM triggers in v1?** Recommend date triggers first (WORKFLOW-3 s2), then condition triggers (G24). Until then, a daily list view of units past due is a stopgap that compiles today.
