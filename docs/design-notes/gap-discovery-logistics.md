# GAP-DISCOVERY (logistics): a trucking company authored as a tenant on main

Base: `main` at `7ba1873c`. Branch `notes/GAP-DISCOVERY-logistics`. Method, harness and gaps G1-G19 are
from `notes/GAP-DISCOVERY` (`gap-discovery.md`, copied here unchanged). New: `gap-discovery/logistics.steps.ts`,
raw refusals in `logistics.results.txt`. Re-run: `node --import tsx docs/design-notes/gap-discovery/run.ts logistics`
(about 10 s, no PostgreSQL). `lib.ts` gained `patchesFrom`, so a step can call a drafter such as `draftMapRevision`.
Layer A is Customize patches and layer B is definition-only edits. Both are defined in `gap-discovery.md`.

**Headline.** 11 loop steps and 48 probes (33 layer A, 15 layer B). 26 compiled and 22 were refused.
- 3 steps are expressible now: one is definition-only and one needs guest code.
- 5 steps work only through a workaround that costs the user something.
- 3 steps are gaps, and one of those also needs guest code.

Freight needs no billing engine: a shipment is priced on document lines. That puts the gaps in **document
authoring** (link, column and line-table caps; derived totals; rate lookup; rules that gate a transition) more
than in the engines.

The new gaps are G20-G32. G23 widens G15, and G27 adds a threshold trigger to WORKFLOW-3 s2. G9w, G13w, G16w and
G3/G7w widen existing gaps.
Since the first run, the date-time clause of G1 has closed: rental B4w now compiles. G8's percentage component has also landed (L3a compiles).

## The loop

1 customers and locations · 2 shipment order · 3 rate quote (distance, weight, zone) · 4 load planning with
capacity · 5 driver and truck assignment, hours of service · 6 stops with time windows and a dispatch map ·
7 proof of delivery · 8 accessorials (detention, fuel) · 9 invoice per shipment or consolidated · 10 carrier
bills · 11 maintenance intervals.

## Step table

NOW = expressible now; WORK = only through a workaround that costs the user something; GUEST = workflow code; GAP.

| # | Step | Class | Parts used / refusal quoted (probe id) |
|---|---|---|---|
| 1 | Customers, locations | NOW (G4) | A shared Location with Address, zone and customer link compiles (L1a). A decimal on the built-in party is refused: "decimal, money, quantity, currency and long-text fields on built-in record types" (L1b). |
| 2 | Shipment order | WORK (G20, G3, G6) | As wanted it is refused: "A record page can show four links and a list can show sixteen columns" (L2a, `apply.ts:761`). Cut to 7 fields and 3 links it compiles (L2w): 8 states and piece lines. A piece line linking to its commodity: "links on this source record type" (L2b). A 9th state: "expected array to have <=8 items" (L2c). |
| 3 | Rate quote | WORK (G22, G23, G16w, G20) | The billing plan compiles (L3a: pickup fee, per-km meter, fuel % of linehaul), but nothing to bind it to is a time enrollment (G1). The lane-rate table compiles as data (L3b), and so does a separate Rate quote record (L3w), forced by the link cap. linehaul = km × rate and fuel = linehaul × % compile (LB1). Refused: a total that reads a derived value or a total, "A derivation reads stored inputs only" (LB3, LB3a, LB3b; `line-totals.ts:768`); and a rate read through the lane link, `CANON_KIND_UNSUPPORTED …expression.right.kind` (LB4). No member picks the matching row by zone pair and weight break. |
| 4 | Load planning, capacity | WORK (G13, G16w, G30) | Truck, trailer and load lifecycles, with the shipment linked to its load, compile (L4a). A one-dimension trailer pool in kg compiles, definition-only (LB7). Refused: load weight as the sum of its shipments, `COMPILER_TYPE_INVALID $.rollups` (LB6); and weight ≤ trailer max through the link, "Choose a visible field … through one declared relation" (L4d). The path reader must be unscoped (`formula-validation-path.ts:48`), so no company-owned target qualifies. |
| 5 | Driver, truck, hours | GAP (G16w, G24, G13, G31, G32) | Driver with licence and medical expiry, and a duty log with date-time intervals, compile (L5a). Truck plus driver as two booking bindings on one load compiles, definition-only (LB8). Refused: licence expiry checked through the driver link (L5c, as L4d); driving hours where status = Driving, `CANON_SCHEMA_INVALID $.rollups` (LB9). There is no rolling 14 h / 70 h window. The PLANNER timeline assigns a single resource (ADR-0092 named limits). |
| 6 | Stops, windows, map | NOW + GUEST (G7, G24, G25) | A Stop record with address, load and shipment links, 4 date-times and a lifecycle compiles (L6a). The PLANNER map of stops by sequence, grouped by route choice, with a day picker compiles (L6c). The workflow stop Completed → shipment Deliver compiles (L6e). Refused: stops as lines, "Lines cannot have date-time fields yet" and "Lines cannot have Address fields" (L6b, L6b2); window closes ≥ opens, "comparing date-time values is a capability gap" (L6d); map grouped by the load link, "Unavailable Map field" (L6c2). The stop must copy the location's address (ADR-0092 "Related Address" limit). |
| 7 | Proof of delivery | GAP (G26, G29) | A POD files field accepting JPEG, PNG and PDF, up to 5 files of 10 MB, compiles (L7a). Requiring POD for Complete is refused: "Bind the rule to active create and update operations" (L7b). There is no draw-to-sign and no capture time or place. |
| 8 | Accessorials | WORK (G21, G24, G22) | On the shipment: "multiple line tables" (L8a). On the quote they compile (L8w), with amount = qty × rate and a rollup (LB2). Detention = departed − arrived is refused, `CANON_DATE_TIME_CONSUMER_UNSUPPORTED $.derivedDecimals` (LB5). |
| 9 | Invoice, per shipment or consolidated | WORK (G2, G9w, G3, G10, G12) | An invoice as a receivable open item compiles, definition-only (L9a, LB10). Refused: an invoice line → shipment link (L9b); a shipment → invoice link, the link cap (L9c). The quote → invoice link compiles (L9w). The workflow Delivered → draft invoice lines compiles (L9d), but it copies money, which is Tier B (ADR-0073), so it is not admissible. |
| 10 | Carrier bills | NOW, definition only (G2, G12) | Carrier bill linked to its load, and load → carrier party, compile (L10a). Payable credit open item, numbered BILL (LB11). No posting. |
| 11 | Maintenance intervals | GUEST + GAP (G27) | Maintenance plan, shop order, next due km = last + interval (L11a, LB12). Shop order Completed → truck Available (L11c). Refused: due-by-date trigger, "workflow.trigger: Invalid input" (L11b; WORKFLOW-3 s2). There is no trigger for odometer ≥ next due. |

## Ranked gap list

Rank = (number of the five businesses) × (2 if it blocks this loop, 1 if a workaround exists). Businesses:
**F** fabrication, **R** rental+repair, **D** distributor, **L** logistics, **H** handyman/appliance repair.
Crit = money, ledger, tax, authority or isolation. "w" means widened to the general form.

| Rank | Gap (most general form) | Biz | Size | Crit | Covered by |
|---|---|---|---|---|---|
| 1 | **G2** Every engine role (open item, booking, derived amount, rollup, numbering) is a Customize member with drafter coverage (L9a, L10a, LB7, LB8, LB10, LB11) | FRDLH | L | yes | G2 |
| 2 | **G9w** A source record's charges (one or many sources) become draft lines on a declared invoice or bill, with a person issuing it. Not guest code (L9d) | FRLH (D first-party) | L | yes | G9 widened beyond billing |
| 3 | **G10** Document tax per component at the tax point | FRDLH | M-L | yes | G10 |
| 4 | **G12** A declared document posts to the ledger by rule (invoice, carrier bill) | FRDLH | L | yes | G12 |
| 5 | **G20** A record type holds more than 4 links and 16 list columns: sectioned record pages, a chosen list subset (L2a, L9c) | FRDLH | S-M | no | **new** |
| 6 | **G22** A derived value may read derived values and totals, in dependency order (grand total = charges + rollup) (LB3) | FRDLH | S-M | yes | **new** |
| 7 | **G23** Pick a rate from a rate table by matching attributes and effective date (zone pair, weight break, job code, grade) (LB4) | FRDLH | L | yes | G15 widened (prices) |
| 8 | **G16w** A rule, derived value or view reads a field through any to-one link, in the reader's own company scope (L4d, L5c, LB4, map Related Address) | FRDLH | M | yes (isolation) | G16 widened |
| 9 | **G21** A record type holds several line tables (pieces + accessorials, parts + labour, BOM + routing) (L8a) | FRDLH | M | no | **new** |
| 10 | **G3/G7w** Line rows are full records: links, date-times, addresses, lifecycles (L2b, L9b, L6b, L6b2) | FRDLH | M | no | G3 + G6 + G7, plus addresses |
| 11 | **G26** A rule or required evidence gates a lifecycle transition (POD to complete, inspection to return, QA to ship) (L7b) | FRDLH | M | no | **new** |
| 12 | **G24** Compare date-times and compute durations (windows, detention, labour hours, late return) (L6d, LB5) | FRLH | M | yes (charged time) | **new** |
| 13 | **G28** "Me": a record bound to a signed-in person; assigned-to-me views first, row scope later (`CONTEXT_OPERAND_IDS.currentUser` is reserved and refused by every consumer) | FRLH | M | yes (authority) | **new**; ROUTES-1 covers driver manifests only |
| 14 | **G13w** Aggregate over a to-many reference link, with a condition and a time window (load weight, driving hours) (LB6, LB9) | DLR | M | no | G13 |
| 15 | **G31** A job is assigned to several resources (truck + driver, van + tech, machine + operator) on one timeline | FRLH | M | no | **new** (ADR-0092 named limit) |
| 16 | **G27** Date and threshold triggers (due date; meter reading ≥ limit) (L11b) | FRLH | M | no | WORKFLOW-3 s2 (date only); **new** for threshold |
| 17 | **G29** Signed capture: draw-to-sign plus capture time and place on evidence files (L7a) | RLH (F) | S-M | no | **new** |
| 18 | **G6** More than 8 states; add-only state growth (L2c) | RL (FH) | M | no | G6 |
| 19 | **G25** Map grouped by a to-one link (by load or truck), not only by choice (L6c2) | RLH | S | no | **new** |
| 20 | **G30** Capacity in several dimensions (kg, pallets, cube) checked when a load is planned (LB7: one dimension) | L (D) | M | no | **new**; ROUTES-1 checks load in its solver |
| 21 | **G4** Extension fields on built-in types (L1b) | FRDLH | M-L | partly | G4 |
| 22 | **G32** Hours-of-service compliance (rolling 14 h / 70 h) | L | L | no | **new**; G13w + G24 underneath |

## What the map and routing designs cover

- **PLANNER-1 (on main, slice 1 integrated; ADR-0092).** A map view of any located record over a governed list
  (L6c compiled). Route order is by a sortable field or a next-stop link. Lines are straight, not roads. The map
  shows 100 pins per page with a day picker. Slice 2 brings a resource timeline with Schedule, Reschedule,
  Reassign and Unassign for **one** to-one resource; slice 3 brings a dispatch desk with cross-view drop.
- **The limits ADR-0092 names are this loop's gaps:** multiple assignment resources (G31), Related Address (G16w),
  live driver position, bulk reassignment, and publishing a whole route plan.
- **ROUTES-1 (design only, `packet/ROUTES-1`, not on main).** It proposes draft routes from built-in, Google or
  company solvers. The domain checks order, time windows, load and the return leg; a person approves, and the
  manifest goes to the signed-in driver's My routes. ETAs are revised from progress. A stored travel-time matrix
  (Valhalla) is needed, and ADR-0091 caps the dense matrix at about 140 stops.
- **TRACK-1 (design only, `packet/TRACK-1`).** Live phone or device position, and an ETA for one trip shared
  with a verified contact. Retention defaults to 24 h.
- **None of them covers** rating, proof-of-delivery gating, detention, hours of service, consolidated invoicing,
  carrier settlement or maintenance by meter. Distance for rating is typed in by a person; no design produces
  billable kilometres.

## Critical path to "the logistics loop runs on a fresh tenant"

The first-run path stays as it is (open-item s2, tax, posting, G2). Logistics adds:

- **A, document authoring** (no mount-chain overlap; run in parallel): G20, then G21, then G3/G7w.
- **B, Critical:** G22, then G16w, then G23 (pricing).
- **C:** G26 and G24 (process and time).
- **Then** G9w on the open-item core (Critical). G28 and G31 ride PLANNER-1 slice 2 and ROUTES-1 slice 1.

## Owner questions (with a recommended answer)

1. **Is freight priced on document lines (derived values plus a rate lookup) rather than by the billing engine?**
   Recommend: yes. Billing stays for time and meter enrollments (rental, subscriptions). A per-shipment charge is a
   document line, which F and H need too.
2. **May a record type exceed 4 links and 16 list columns (G20)?** Recommend: yes. The record page gets sections
   and the list shows a chosen subset of columns. Every order-like document hits the cap first.
3. **Should "me" (the signed-in person) filter views now (G28)?** Recommend: views only, now. Row-level access by
   assignee waits for its own ADR, because it is authority.
4. **Hours of service: platform rule or an ELD connector?** Recommend: a CONNECT-1 import of duty status. The
   platform only shows availability. HOS is not in v1 (G32).
5. **Carrier bills: tenant payable open items (LB11) or a built-in AP?** Recommend: the one open-item core, as
   first-run question 6.
6. **Is a photo of a signed paper an acceptable proof of delivery for v1?** Recommend: yes, as files on the stop
   (L7a), with G26 to require it. Draw-to-sign (G29) comes later.
