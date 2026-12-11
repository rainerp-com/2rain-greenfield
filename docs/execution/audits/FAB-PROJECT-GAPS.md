# FAB-PROJECT-GAPS · a fabrication project built only through Customize

Gap discovery, 2026-12-10, from `origin/main` `506750fd6`. **No product code changed.** The record is `test/unit/fab-project-discovery.test.ts` (49 cases, all pass). Method copied from `rental-customize-discovery.test.ts` (RENTAL-CUSTOMIZE-GAPS.md): every step runs through the real parser (`parseCustomizationPatch`), the real apply path (`applyCustomizationPatches`, publish-time link check on) and, where a step claims to work, the real isolated compile (`compileInSandbox`). A refusal is asserted with its exact current text; the packet that closes it flips one assertion and one row here. **Rule used: a step that only works by hand-typed JSON is NOT closed** (no Customize screen form and no AI-drafter entry means the owner cannot do it).

Two shapes of "phases" were walked: **(a)** phases as a line table on the record (the record is called *Job* in the test) and **(b)** *Phase* as its own record type linked to the *Project* (steps `A..` and `B..` in the test).

## What a fab owner can and cannot build for projects (2026-12-10)

**The short version.** A fab owner can build a Project with phases, hours, materials and a customer-approved quote, **but not the live roll-up** the reference app gives: one Project figure that adds up phase hours, parts cost and actual time together. Each piece works alone; they stop working when put together. Billing the project (fixed price or time and materials) and keeping phases in order are not buildable by the owner today.

### YES: the owner can build it (screen form or AI drafter)

- A **Project** record: customer, currency, contract price, dates, percent complete; a lifecycle (Quote → Sent → Accepted / Declined → Active → Complete → Invoiced) and staff approval of the quote (B01-B03).
- **Phase as its own record** linked to the Project, with planned hours, dates, status lifecycle (Not started → In progress → Done), an assigned person, a "Previous phase" link, a bay name and its own **Materials lines** with an Item link (B04, B05). An optional link can be added later to a record type or to its line table (FAB-GAPS-2, A03).
- **Phases as lines on the Project** (shape a): phases line table with an assigned-person link, and materials as a **second flat line table** on the same record with a "Phase name" column (A01, A07).
- **Percent complete** = earned ÷ planned × 100 (FAB-GAPS-2: a divide term, exact, rounded once to declared places, empty on a zero divisor; Customize form "Divide one value by another" and the drafter) (B12).
- **Customer approve/decline link on a Project with no line table**: the link locks the Project to its first state, which is what a decision needs (FAB-GAPS-2) (B31).
- **Line cost** = quantity × unit cost, a **phase's material cost**, a **project's planned hours** summed over its phases (lines, or linked Phase records), earned hours = planned × % × 0.01 (A05, A08, B06-B08, B11). Alone each compiles.
- **Change orders**: a record linked to the Project with a lifecycle (Requested → Approved / Rejected), staff approval and a price change (B27).
- **Bays**: a Bay record type booked by a phase for a date range, with its own diary (`declareBookableResource` + `declareBookingSlot`, in the drafter's registry) (B22, B22b).
- **People clocking in and out on a phase** and a **work log per phase**: both have Customize screen forms (TIME-CLOCK-1, WORK-LOG-1, as the rental audit's S38/S39) and compile (B13, B14).
- An **Invoice** record type with lines and a customer link (B23).
- A **read-only customer link** to the project (B34).

### JSON-ONLY: accepted, but no screen form and no drafter entry (the owner cannot do it)

- **Phase raises a work order** (`declareDocumentGeneration` create) (B21), and **progress billing as a draft invoice record** raised from the project, repeatable (B25). Drafter entry is X5-DOCGEN slice 4.
- **Parts issued from stock, quantity only** (`declareLineStock`) (B15b). Its screen form and drafter entry: CUSTOMIZE-FORMS-1.
- **A phase cannot Start until its previous phase is Done** (an X3 transition guard through `addValidation`): accepted and compiled only with the state's ID as the value (B19). The drafter's `addValidation` offers literal field checks only, and there is no guard form. See CROSS-RECORD-RULES-DESIGN (#239).
- **Quote template**, **customer approve/decline link** and **signature slot + customer sign link** (B30-B33): the decide link has a screen form (X14-S3); the template form exists (rental S23); the signature slot is accepted only as typed JSON until SIGN-SLOT-CUSTOMIZE slice 3 (rental audit item 1).

### BEING BUILT

| Gap | Packet | State at writing |
|---|---|---|
| "Bill" target: a project's lines billed onto a taxed invoice (fixed price, progress) | **X5-DOCGEN-2** (#234) | open PR |
| Screen form + drafter for `declareLineStock` (and costed stock, see B15) | **CUSTOMIZE-FORMS-1** | named by the owner; no PR or doc on `main` or in the open-PR list when checked |
| Phase done → hand the booked bay/unit back (Return as a linked step) | **LINKED-STEP-S2** (#237) | open PR; the rental case, same member |
| Phase planned against a person's shifts, breaks and time off | **SHIFTS-DESIGN** (#236) | design only, open PR |
| Phase B waits until phase A is Done (a guard form and drafter entry) | **CROSS-RECORD-RULES-DESIGN** `guardMove` (#239) | design only, open PR |

### NO: refused today (exact text), with what would close it

| # | The owner asks for | What happens now (exact) | Generic block that closes it | Size | Critical? |
|---|---|---|---|---|---|
| 1 | **Materials inside each phase line** (shape a: a line table on a phase line) | Refused at apply (ROLLUPS-S1; was a compile refusal, `CANON_RELATION_PARENT_TOPOLOGY_INVALID`): "A line table cannot have its own line table: make it a record type that links here, and add its lines there." (A04). Workaround: shape (b) or the flat second table. | Nested line tables (a child line owning lines); the owner-facing refusal at apply is done (ROLLUPS-S1) | L (canonical model + runtime) | No: shape (b) covers it |
| 2 | **Project totals that roll up phase hours AND parts cost AND time clock in the same release** | The compiler refuses any total over a record that hosts a capability. With time entries and a work log on Phase, both "Phase material cost" and "Project earned hours" are refused: `COMPILER_TYPE_INVALID` — "A total cannot count records the server writes itself (postings, receipts, settlements, open items): it could not hold their line maximum." (B14b, B14c). Likewise a Project total of change orders once the Project carries "Raise progress invoice" or "Raise work order" (B28). Each total compiles when no capability is on the host (B07, B08, B28 in isolation). Source: `directlyWrittenEntityIds`, `packages/canonical-model/src/filtered-aggregates.ts`. | A narrower rule: refuse a total only when the *counted* record type is itself server-inserted, not when it merely relates to a host that a capability writes. | M | **Critical for the fab project** (this is the "project totals" step) |
| 3 | **Project material cost summed over its phases' material cost** (a total of a total) | Accepts, compile refuses: "A total sums a derived value or a required stored decimal of its lines." (B09) | Allow a total whose aggregand is another total, or a derived stored field on the host | M | Yes (totals) |
| 4 | **Project material cost straight over phase materials lines** (project → phase → line, two hops) | Accepts, compile refuses: "A total reads the lines of one parent-scoped relation of its record type, or the records that link to it through one declared link." (B10) Parent path only (CUSTOMIZE-6 slice 2 / ADR-0094): one relation, no path. | A two-hop total (path of relations), or solution 3 | M | Yes |
| 5 | ~~Percent complete of the project = earned ÷ planned~~ | **Closed by FAB-GAPS-2**: `divide` in derived values (exact, rounded once half away from zero to the quotient's declared places; zero divisor = empty; money ÷ money = number, money ÷ number or quantity = money, quantity ÷ quantity = number; operation rung 107). Form + drafter. B12 accepted, compiles. | - | - | - |
| 6 | **Actual hours vs planned** (from the clock-in time entries) on the project | `This version does not support patch kind "addActualHoursTotal".` (B17; a plausible name, not a planned member.) Time entries exist per phase (B13) but nothing totals them. | A total over time entries (a server-written record) — closes with row 2 | M | **Yes** (planned vs actual) |
| 7 | **Actual material cost issued** from stock on the phase | `CUSTOMIZE_LINE_STOCK_INVALID: Stock with cost is coming soon; choose quantity only for now.` (B15) and `This version does not support patch kind "addIssuedCostTotal".` (B16) | Costed line stock (PARTS-FROM-STOCK slice 3) plus the total over it | L | Yes (actual vs planned cost) |
| 8 | **Bill the project**: fixed price or milestones onto an invoice | `CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Billing lines onto an invoice is not available yet; a later version adds it.` (B24). A draft invoice *record* can be raised (B25, JSON only); it does not post or tax. | X5-DOCGEN-2 (#234) "Bill" | L | **Yes** |
| 9 | **Time and materials billing** (clocked hours × rate, parts at cost) | `roles.start: Invalid input: expected string, received undefined \| roles.end: Invalid input: expected string, received undefined \| source.kind: Invalid discriminator value. Expected 'agreedInterval' \| 'bookingPossession'` (B26). A rate plan bills an agreed interval or a booking's possession only. | A time-entry source for `bindRatePlan` (hours worked), with the X5 bill target | L | **Yes** |
| 10 | **Only the approved change orders** added to the contract | `CUSTOMIZE_TARGET_NOT_FOUND: No field northstar.app:derived_state_field.machine.custom_change_order to filter on.` (B29). A total over *all* change orders works alone (B28 in isolation). | Let a total's `where` read the record's lifecycle state (the G13 filter on a stage; CROSS-RECORD-RULES slice 2 designs it) | S-M | Yes (change-order value) |
| 11 | ~~A link added to a phase line table later~~ | **Closed by FAB-GAPS-2**: same rule as a built record type (optional only; lines saved before keep it empty). Form "Add a link" + drafter. A03 accepted, compiles; PG: nullable column on the line table. | - | - | - |
| 12 | ~~Customer approve/decline link on a project that has no line table~~ | **Closed by FAB-GAPS-2**. Real requirement: an approved record cannot change without a fresh decision. A record with lines got its edit rule (first state only) from the line table; now the decide link gives a line-less record the same rule. When a decision move returns to the first state it is refused: "A customer decision locks the record once decided, so it can be changed only while “Quote”. …". B03b no longer in the chain; B31 compiles. | - | - | - |
| 13 | **Work-order progress, % complete per phase from time** , **milestone billing**, **change order that edits the contract price**, **dependency screens** | No member (nothing probed under a made-up name beyond B16/B17); milestones are a phase/lines table plus rows 8-9. | See rows 6, 8, 9 | - | - |

### What does work end to end today (everything accepted compiles together)

Project + phases (own record) + materials lines + cost totals + change orders + bay booking + time clock + work log + work-order and draft-invoice buttons + quote template + decide link + signature slot and link + start guard: the final test case compiles the chain, which deliberately leaves out the totals that row 2 refuses once the time clock is on.

## Step table

Step IDs are the test's. "Drafter" = `isDrafterKind` for the step's kind (`packages/customization/src/ai-draft-kinds.ts`); "compile" = result of `compileInSandbox` on the chain plus the step.

| Step | What the owner tries | Result | Drafter |
|---|---|---|---|
| A01 | Job + customer + Phases lines + assigned person, created together | accepted | yes |
| A02 | A line table added later to a published Job | accepted | yes |
| A03 | A link on that line table later | accepted, compiles (FAB-GAPS-2) | yes |
| A04 | Materials as a line table on a phase line | **refused at apply** in words (row 1; ROLLUPS-S1) | yes |
| A05 | Job total of phase planned hours | accepted, compiles | yes |
| A07-A08 | Flat second line table of materials; line cost; Job material cost | accepted, compiles | yes |
| B01-B05 | Project, lifecycle, approval, quote/milestone Lines (B03b, kept out of the chain since FAB-GAPS-2), Phase with its Materials lines, Phase lifecycle | accepted | yes |
| B06-B08 | Line cost, Phase material cost, Project planned hours over linked Phases | accepted, compile (alone) | yes |
| B09, B10 | Project total over phase totals / over phase lines | accepted, **compile refuses** (rows 3, 4) | yes |
| B11, B11b | Earned hours per phase; Project earned hours | accepted, compile (alone) | yes |
| B12 | Percent = earned ÷ planned × 100 | accepted, compiles (FAB-GAPS-2) | yes |
| B13, B14 | Time clock, work log on Phase | accepted, compile | screens (not drafter) |
| B14b, B14c | The two totals above, after B13/B14 | accepted, **compile refuses** (row 2) | yes |
| B15, B15b | Stock issue with cost / quantity only | refused (row 7) / accepted | yes (CUSTOMIZE-FORMS-1) |
| B16, B17 | Issued cost total, actual hours total | unsupported (rows 6, 7) | no |
| B18, B19 | Predecessor link; "cannot Start until previous is Done" | accepted; guard accepted and compiles (JSON-only) | link yes, guard no |
| B20, B21 | Work order record; Phase raises a work order | accepted, compiles | B21 yes (CUSTOMIZE-FORMS-2) |
| B22, B22b | Bay record; Phase books a bay | accepted, compiles | yes |
| B23, B24, B25 | Invoice record; bill project; raise draft invoice | accepted; refused (row 8); accepted | B24, B25 yes (CUSTOMIZE-FORMS-2) |
| B26 | Time and materials rate plan | invalid (row 9) | yes (CUSTOMIZE-FORMS-1) |
| B27-B29 | Change orders; total of all; total of approved | accepted; compile refuses with a host capability (row 2); refused (row 10) | yes |
| B30-B34 | Quote template; decide link; signature slot; sign link; view link | accepted | template yes (DRAFTER-COVERAGE-S1); decide/sign no; view yes |

## Order the owner would hit them in

1. Row 2 (totals refused beside the time clock). 2. Row 8 and 9 (billing). 3. Row 6, 7 (actual vs planned). 4. Rows 3, 4. 5. Row 10. 6. Row 1.
