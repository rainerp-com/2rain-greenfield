# GAP-DISCOVERY (fabrication): a metal/cabinet shop authored as a tenant on main

Base: `main` at `7ba1873` (TRAIN-AG). Branch `notes/GAP-DISCOVERY-fabrication`. Method and harness are copied from
`notes/GAP-DISCOVERY` (`gap-discovery.md`). New files: `gap-discovery/fabrication.steps.ts` and `fabrication.results.txt`.
Re-run: `node --import tsx docs/design-notes/gap-discovery/run.ts fabrication` takes about 20 s with no PostgreSQL.
Layer A = Customize patches (what the in-app AI can draft). Layer B = definition-only edits; a pass there is also counted under G2.
The shop is a test case only (rule 17). Results: 38 probes, 19 compiled and 19 refused. One refusal is the R3e crash, which is still live.

**What main gained since the first note.** I re-ran the rental harness and rewrote `rental.results.txt`.
- G1 landed: billing on a header with a customer link and logical date-times compiles (B4w). B4r, B4k and B4l now trip on the copies B4w made; that is a harness artefact.
- G8 landed: time and meter on one plan. WORKFLOW-3 s1b shipped `engineFactChanged`, but only booking registers facts.
- DOCUMENT-POSTING s1 registers one engine: the ledger's manual journal.
- **Not on main:** links, date-times and lifecycles on line rows (F1b, F3c, F8b, R3g).

## The loop (12 steps)

1. Quote, with cost lines and markup. 2. Quote accepted, then a job. 3. Design drawings, then the BOM and cut list.
4. Sheet and bar stock, with offcuts. 5. Material reserved for the job. 6. The shortfall bought to the job.
7. Material issued to the job at cost. 8. Routing steps per station, with labour time clocked. 9. QC gates the job.
10. Delivery and install visit. 11. Deposit, then progress and final invoices; payment applied. 12. Job cost, actual vs quoted.

## Step table

NOW = compiles now. GUEST = needs guest code (ADR-0073 workflow; only trigger and grants are compiled). GAP = refused.

| # | Step | Class | Parts used / refusal quoted |
|---|------|-------|-----------------------------|
| 1 | Quote | NOW; totals definition-only (G2) | Quote with customer, 5 states, 7-field cost lines (F1a). Line cost and markup derived, header totals rolled up (FB1). Refused: a line linking its item, "links on this source record type" (F1b). |
| 2 | Approved job | NOW + GUEST (G6) | Job with quote link, install address, deposit %, contract value and 8 states (F2a). Quote Accepted creates the job via workflow (F2c). Refused: the full 12-state list, "states: Too big: expected array to have <=8 items" (F2b). |
| 3 | Design, BOM, cut list | NOW with workaround; nesting is GUEST | Drawings file field (F3a). BOM line table (F3b). Refused: BOM line links to item, "links on this source record type" (F3c). Workaround: a `Job material` record (job, item, remnant) with cut-piece lines (F3d). Making the cut list from a design means nesting or a CAD import. It was not probed: it is guest compute or a connector. |
| 4 | Stock with offcuts | GAP (G4, GF8) | Material grade choice on the item (F4a). Refused: thickness on the item, "decimal, money, quantity, currency and long-text fields on built-in record types" (F4b). Offcuts are a tenant `Remnant` record (size, item, location, 4 states, F3d) and are OFF the stock ledger. Stock dimensions are fixed at company, item and location (`domain/src/inventory/contracts.ts:959`). |
| 5 | Reserve material | GAP (GF1, G4) | A remnant can be reserved through its lifecycle (F3d). Bulk stock reservations bind only to sales-order lines. Refused: a reservation linking a job, "links on this source record type" (F5a). |
| 6 | Purchase shortfall | NOW with workaround (G4) | The built-in PO, approval and receipt. Refused: PO → job and PO line → job material links (F6a, F6b). Workaround: a `Job purchase` record (F6c). Receiving to a job does not exist. |
| 7 | Issue to job at cost | GAP (GF1), Critical | Refused: an adjustment linking the job (F7a). A job document posting to the inventory engine is refused with `COMPILER_DOCUMENT_POSTING_INVALID`, rule `engineUnregistered` (FB6). The only stock posting roles are adjustment, transfer, count, correction and reBaseline (`compiler/src/conformance.ts:428`). |
| 8 | Stations and labour time | NOW records + GUEST; time maths GAP (GF4, GF5, GF6, G3/G6) | Work centre, job operation (4 states) and worker; time entry with clock-in/out date-times (F8a, F8c). Last op Done moves the job to QC via workflow (F8d). Cost = hours × a rate typed on the entry (FB3). Refused: hours = out − in, `CANON_DATE_TIME_CONSUMER_UNSUPPORTED` (FB3b). Rate read from the worker: "An operand is a ... field of the same record" (FB3c). Op hours = sum of time entries: "A total sums the lines of one declared parent-scoped relation" (FB4). A lifecycle on cut-piece lines crashes: `TypeError ... 'columns'` (F8b, the R3e defect). |
| 9 | QC gate | NOW records; gate GAP (GF4) | QC inspection with checklist lines and 3 states; job → final QC link (F9a). Refused: a rule on "Mark ready", "Bind the rule to active create and update operations" (F9b). On update: "Compare a supported field on this record with a typed value", so a validation cannot read through a tenant link (F9c). Fallback: guest code fires the transition only after QC passes. |
| 10 | Deliver / install | NOW | Install visit with address, scheduled date-time, crew, sign-off and 3 states (F10a). |
| 11 | Deposit, progress, final invoice | Documents NOW, definition-only (G2); billing GAP (GF3, G9, G10, G12) | Invoice kinds, receipt and application; an issue number per company; the deposit receipt is applied to the final invoice (F11a, FB2, FB2b). Refused: a fixed charge on a job milestone, `occurrence.at: expected one of "serviceStart"\|"serviceEnd"` (F11b). Refused: percent complete × contract value, "A percentage names one non-percentage component as its base" (F11c). No document tax, no ledger posting. |
| 12 | Job costing | GAP (GF5, GF1, G2) | Variance = quoted − (material + labour), derived on the job, compiles (FB7). Both inputs are refused: the material rollup (FB5, same rule as FB4) and cost at stock value (FB6). A list sum card is refused: "Choose a sum declared for this list" (F12a). |

## Ranked gap list

Ranked by how many of the five businesses need a gap, times the loop steps it blocks.
Businesses: **Fab** = fabrication, **Rent** = rental + repair, **Dist** = distributor, **Log** = logistics, **Svc** = handyman / appliance repair.
Crit = money, ledger, tax, authority or isolation.

| Rank | Gap (most general form) | Businesses | Blocks steps | Size | Crit | Covered by |
|---|---|---|---|---|---|---|
| 1 | **Built-in and engine-owned record types accept tenant links and extension fields of every type**, which their engine ignores (item, reservation, PO, PO line, inventory transaction). | all 5 | 4, 5, 6, 7 | M-L | partly | **G4**, widened to links *from* built-ins |
| 2 | **A line row is a full record**: links, date-times and a lifecycle, plus a typed refusal instead of the crash. | all 5 | 1, 3, 8 | M (crash S) | no | **G3 + G6 (lines) + G7** |
| 3 | **Aggregates over any to-many link**, not only a parent line relation, optionally filtered. | all 5 | 8, 12 | M | no | **G13** |
| 4 | **Formulas and rules read through a to-one link, and a rule can guard a lifecycle transition** (worker rate, QC defects). | all 5 | 8, 9 | M | yes (money derivations) | **G16**, widened to tenant links and transitions |
| 5 | **Engine roles are declarable in Customize** (open items, derived amounts, rollups, list sums). | all 5 | 1, 11, 12 (self-service) | L | yes | **G2** |
| 6 | **Document tax and rule-based ledger posting** for a declared invoice. | all 5 | 11 | L | yes | **G10, G12** |
| GF1 | **The stock engine posts any declared document**: issue or consume to a job or work order, receive to it, and reserve for any record. Inventory becomes a second registered document-posting engine with item, location, quantity and cost roles. | Fab, Rent (repair parts), Svc (van stock), Dist (kitting) | 5, 7, 12 | L | **yes** (stock, value) | **new**; INVENTORY-POST-BIND is adjacent (stock to ledger), not this |
| GF3 | **A billing schedule on a contract record**: fixed or percent-of-contract-value charges released at a milestone state or by percent complete, with deposits, retainage and less-prior-billed, drafted into a declared invoice. | Fab, Svc, Rent (deposits), Log (project moves) | 11 | M-L | **yes** | **new**; it lands through G9's draft path |
| GF4 | **Labour time capture**: a duration from two date-times, "now" and the signed-in person stamped at a transition (today only at first create, layer B), and a worker linked to a sign-in principal. | Fab, Rent, Log, Svc | 8, 12 | M | no (cost, not payroll) | **new** |
| 10 | Status lists longer than 8 states, extended add-only after publish. | Fab, Rent, Log, Svc | 2 | S-M | no | **G6** |
| 11 | Stock engine facts (received, issued) become workflow triggers. | Fab, Dist, Log, Svc | 6 → 8 | M | no | **G5** |
| 12 | Capacity of stations, crews and trucks: availability, and class reservations assigned at dispatch. | Fab, Rent, Log, Svc | 8, 10 (not probed) | M-L | no | **G11, G19** |
| GF8 | **Stock carried per tracked piece with attributes** (size, lot, serial), so offcuts are valued stock. | Fab, Dist, Rent, Svc | 4 | L | yes | **G14**, generalized from lots |
| 14 | Making the cut list or nesting from a design. | Fab | 3 | M | no | guest compute (GUEST-COMPUTE-1) or a CAD/CSV connector, not a block |

Three gaps are new (GF1, GF3, GF4). GF8 is G14 in its general form. Every other gap reuses G1-G19.

## Owner questions (recommended answer first)

1. **Should stock be consumed by any document the customer builds (a job, a work order), not only by built-in orders?** Recommend yes (GF1). Register inventory as the second document-posting engine. One "issue/receive against a source record" block serves fabrication, repair and field service. WIP-to-ledger rides G12. This is Critical and touches the posting kernel, so it runs serialized with INVENTORY-POST-BIND.
2. **Are offcuts valued stock in v1?** Recommend no. Remnants stay tenant records off the stock ledger, and their value is written off at the cut. Charter GF8 together with distributor lots and serials when a tenant needs either.
3. **Should progress and deposit billing stretch the time-based rate plan, or be a separate billing schedule on the contract record?** Recommend a separate block (GF3) that drafts invoices through G9's open-item path. Rate plans stay for time and metered use.
4. **May a step stamp "now" and "the signed-in person" when a record changes state (clock in/out)?** Recommend yes: the server's instant and the acting principal, plus a worker → principal link. Payroll stays out of scope.
5. **May validations guard a lifecycle step and read linked records?** Example: "cannot mark ready until QC passed". Recommend yes, as one general guard kind over to-one paths (rank 4). Until then, guest code fires the transition.
6. **Is cut-list nesting ours?** Recommend no. Import the cut list from CAD (CSV through a connector), with optional guest compute.
