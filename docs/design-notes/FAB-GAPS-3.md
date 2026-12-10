# FAB-GAPS-3 · Project planning with phases, built entirely in Customize, with the live roll-up

Design note and slice plan only; no product code. Cloud lane, 2026-12-10. Base `origin/main` `aae9fe1a` (migration top
`0137`). Packet record: `docs/execution/packets/FAB-GAPS-3-DESIGN.md`. Source of the gaps: the refused-rows table of
`docs/execution/audits/FAB-PROJECT-GAPS.md` and the steps of `test/unit/fab-project-discovery.test.ts`, both on
`origin/packet/FAB-GAPS-2`. Rule used throughout (owner): reuse a Customize block when one exists, otherwise add a
**generic** block with a screen form and an AI drafter entry; never a fabrication screen; never hand-typed JSON.

## 0. In plain words (for the owner)

A shop owner can already build a Project, its Phases (each a record of its own), materials per phase, planned hours,
change orders, bays and a clock-in on each phase. What breaks is **putting them together**: the moment people can clock
in on a phase, every project total stops working, and there is no "actual hours", no "actual material cost", no "only
approved change orders" and no time-and-materials invoice.

This note fixes that with **six generic pieces**, in the order you would hit them:

1. **Totals keep working when a phase has a time clock or a work log** (F1). Today the system wrongly treats the whole
   app as "written by the server" once one record type has a clock. We make it ask the precise question: does a
   feature actually create the records being counted? A clock does not.
2. **A total of only the records in certain stages** (F2): "approved change orders", "phases done". One extra choice
   on the existing *Add a total* form: *only records in stage(s) …*.
3. **Phases stay records, not lines inside lines** (F3). We do not build line tables inside line tables. The form and
   the assistant steer you to "Phase as its own record linked to the Project", which already does everything (stages,
   clock-in, bays, materials, totals).
4. **Actual hours** (F4): a total of the time clocked on a phase, rolled up to the project beside planned hours, with
   *hours left* and *% of plan* from the arithmetic you already have.
5. **Actual material cost** (F5, F6): parts taken from stock carry their cost, and a total shows quantity taken to
   anyone who sees the slips, and **cost only to people allowed to see cost**.
6. **Time-and-materials billing** (F7, F8): *Add clocked time* writes labour lines (hours × the rate you keep on the
   worker, customer or project) onto the phase; parts lines bill at their price; the existing **Bill** button puts
   both on a taxed invoice. Billing parts *at cost* is a question for you (Q3) because it shows cost to every reader.

Nothing here changes how an invoice posts; the posting stays the X5 Bill path. Totals are computed when you open the
record (never stored), so a moved, archived or edited record is right on the next look.

## 1. What is already in flight, and exactly which audit rows each closes

Rows are the audit's refused-rows table (`#`). "Closes" means the owner can do it by form or drafter after it lands.

| Record (state) | Closes | Does not close |
| --- | --- | --- |
| **ROLLUPS-S1** (BUILT, CI green, `packet/ROLLUPS-S1`) | **Row 3** (B09: a total of the Phases' *Material cost* compiles; claim 1). **Row 4** by route: B10's two-hop shape stays refused; the supported shape is B09, named in drafter guidance (claim 8). **Row 1, apply half**: `addLineTable` on a line table is refused at apply in words, "make it a record type that links here" (claim 7), so A04 flips from *accepted / compile refuses* to *refused*. | Row 2: B09 still fails once Phase carries the clock (`directlyWrittenEntityIds`); its design slices 3-4 (time, stock sources) are designed here as F4/F6 |
| **TIMELINE-VIEW-S1** (CI running) | No refused row. Row 13 "dependency screens", in part: a Gantt of Phases under a Project | — |
| **CROSS-RECORD-RULES-S1** (CI running) | No refused row. JSON-only step **B19** (phase waits for previous phase) gets its form "Rule on an action" and drafter `guardMove linkedIn` | Row 10: its **S2** (not in flight) needs a child's stage in an aggregate filter; F2 builds that piece first |
| **SHIFTS-S1** (amended, train) | No refused row ("Being built": a phase planned against shifts) | — |
| **X5-DOCGEN-2** (BUILT, `packet/X5-DOCGEN-2`) | **Row 8** for fixed price and milestones, by JSON: Bill a **Milestones line table on the Project** onto a taxed invoice (B24 re-points from the Phase *link* to a project line table: X5's `lines.relation` is the source's line table). Form + drafter are X5 slice 4, so per the audit rule row 8 is closed for the owner only then | Row 9 (no time source; `lines.kind 'feed'` is reserved, unused) |
| **BILLING-RULES-S1** (CI running, stacked on X5-2) | No refused row (discount / no charge on Bill; JSON only until its slice 2). Its slice 6 mints the `{type}_readCost` permission F6 reuses | — |
| **CUSTOMIZE-FORMS-1** (BUILT) | JSON-only step **B15b** (quantity-only stock take): form + drafter | Row 7 (cost) |

**Still open, designed below:** rows 2, 6, 7, 9, 10, and row 1's drafter half. (Rows 5, 11, 12 were closed by
FAB-GAPS-2.)

## 2. F1 — Row 2: totals beside a time clock, work log or Raise button

**Cause (verified on main).** `directlyWrittenEntityIds` (`packages/canonical-model/src/filtered-aggregates.ts:162-260`)
takes every operation with a `registeredCapabilityEffect`, adds its permission resource and read-back source to
`targets`, then marks **every record type of the module** of each target as server-written, then every type with a
relation into one. All Customize types live in the tenant module, so one clock on Phase marks Project, Phase, its
Materials and Change orders as "written by the server": B14b, B14c and B28 refuse with "A total cannot count records
the server writes itself". The rule exists to keep the line maximum: a server writer that **inserts** children outside
the generic create would not hold the parent lock and the count.

**Block (generic, no new member).** Replace "the module of a capability's target" with **what the capability declares
it inserts**. New pure table in canonical-model, `capabilityInserts(operation, revision)` → `{ kind: 'none' } |
{ kind: 'entities', ids } | { kind: 'unknown' }`, keyed by capability ID, each entry beside its own capability module:

| Capability | Inserts module records | Why |
| --- | --- | --- |
| `northstar.time:capability.entries`, `northstar.worklog:capability.entries` | none | write `platform.time_*` / work-log tables only (0133, 0134) |
| booking, customer link (view/decide/sign), move approval, linked step, shifts | none | platform tables, or a move of the host through the generic transition (which takes the host lock) |
| docgen `create` | the target entity and its lines | it creates records |
| docgen `bill` | the invoice document and its lines | it drafts documents |
| `line_stock_draft` | the slip header and slip lines | it creates slips |
| custody | existing `declaredAggregateWrite` (unchanged) | — |
| line fill, open items, anything not listed | **unknown → today's module-wide rule** | fail closed |

The relation closure (types relating into an inserted type) and open items stay as they are, seeded from the narrowed
set. A new capability is server-written until its author adds its row (a unit test lists every registered capability
ID and refuses an unclassified one, so the default is explicit).

- **Compiler/runtime/SQL:** compiler only (`filtered-aggregates.ts`, a new `capability-inserts.ts`). No runtime, no SQL,
  no rung (a total that compiles is read by the existing reader), no migration.
- **Money/posting/permissions:** none touched; displayed totals only. Not Critical by pathspec, but it guards a silent
  harm (a total over records a server writer inserts past the maximum), so it carries controls:
  C-F1a: classify docgen `create` as `none` → a total of Work orders on Phase with "Raise work order" compiles → red.
  C-F1b: classify `line_stock_draft` as `none` → a total over slip lines compiles → red.
- **Size M.** Depends on ROLLUPS-S1 merged (it touches the same file). **Drafter/form:** none new; the existing *Add a
  total* form and drafter now succeed.
- **Flips:** B14b and B14c (`compile: 'A total cannot count…'` → `'compiled'`), B28 (same, and with "Raise progress
  invoice" on Project), and the final chain step keeps the totals (`keep` true on B07, B08, B11b, B14b, B14c).

## 3. F2 — Row 10: a total over only the records in given stages

**Cause.** The `where` of a total resolves only stored fields: `aggregateFilter` refuses the derived state field
(`packages/customization/src/apply/derived-value.ts:256`, "No field … to filter on"), and `bindAggregateFilter`
(`filtered-aggregates.ts:369`) looks fields up in `childFields`, which has no state. (ROLLUPS §3 says "none, slice 1
proves it"; the audit's B29 shows it refused, and ROLLUPS-S1 has no such test. This note corrects that line.)

**Block.** `addDerivedValue` `total` gains one optional key **`stages: string[]`** (labels at the patch, stored as the
counted type's **state IDs**; up to 12), meaning "count only records whose stage is one of these". It ANDs with
`where`. It compiles to a filter term on the counted type's derived state field (a new `ValidationOperand` select of
the child's state; IDs, so a renamed stage label changes nothing). It is the same aggregate-filter widening
CROSS-RECORD-RULES S2 needs for `everyIn` / `noneIn`; F2 builds it, S2 reuses it.

- **Compiler:** `bindAggregateFilter` admits a state term when the counted type has a lifecycle; refusals in one
  sentence: `{Type} has no stage "{label}". Its stages are: {list}.` and `{Type} has no stages to count by.` (shared
  wording with CROSS-RECORD §2.3). The authorizing list must select the state (it does for every lifecycle list).
- **Runtime/SQL:** the interpreter's aggregate filter SQL reads the record's state column (`= ANY($ids)`). A filtered
  total already locks the parent on child transitions (`filtered-aggregates.ts:44-47`), so a validation on "approved
  changes" cannot race an Approve. One query-reader rung (the new filter operand; an older runtime refuses by name).
- **Money/posting/permissions:** none (displayed). Control C-F2: compare the state to the **label** instead of the ID
  → after renaming "Approved" to "OK", the total drops to 0 → red. Not Critical. **No migration. Size S-M.**
- **Form:** *Add a total* shows "Only records in stage(s)" checkboxes when the counted type has stages. **Drafter:** the
  total's choices gain `stages` from a per-type catalog of lifecycle labels (`targets.ts`, the `childLifecycles`
  catalog CROSS-RECORD S2 designs; F2 adds it, S2 reuses). Preview: "the sum of “Price change” over the Change order
  records in Approved that link to it".
- **Flips:** B29 (`refused CUSTOMIZE_TARGET_NOT_FOUND …` → accepted, compiles; the step uses `stages: ['Approved']`).
  New B29b: derived total *Contract = Contract price + Approved changes* compiles.

## 4. F3 — Row 1: no line tables inside line tables; the drafter steers to Phase-as-record

**Ruling (recommended, Q1).** Phase as its own record linked to the Project is **the** supported shape. Reasons: a
line has no stages, no clock-in, no work log, no bay booking, no guard and no Gantt row; nesting would touch the
canonical topology, the editor, documents, line stock and line totals (`normalize.ts:2306-2315`), size L, for nothing
the record shape lacks. ROLLUPS-S1 already refuses the nested table at apply in words.

- **Drafter:** guidance in the line-table and record-type entries: "Work that has its own stages, people, hours, time
  or materials (phases, visits, tasks) is a record type linked to its parent, never a line table; put its materials as
  that record's line table." One eval case: "add phases with materials and hours to Project" drafts `addRecordType`
  Phase + link + Materials line table, never a line table on a line table.
- **Form:** *Add a line table* is not offered on a line table; in its place the form says "Lines cannot have their own
  lines. Make *Phases* a record type that links to *Project*" with a button opening *Add a record type* prefilled.
- **No compiler/runtime/SQL change; nothing Critical; no migration. Size S.** Independent of everything else.
- **Flips:** A04 (re-pointed by ROLLUPS-S1 to *refused* at apply) gains A04b: the scripted drafter case above.

## 5. F4 — Row 6: actual hours from clock-in time entries, per phase and project, vs planned

**Block.** `addDerivedValue` `total` gains a **source**: `source: { kind: 'timeEntries' }` in place of `relationId`
("a total of the time clocked on this record"), operator `sum` (hours) or `count` (entries), `scale` 0-4. ROLLUPS §4
slice 3, made concrete:

- **What counts:** closed entries only (not open, not void; TIME-CLOCK Q12); when TIME-CLOCK slice 5 lands, an option
  `approvedOnly`. Seconds are summed exactly and divided by 3600 **once**, rounded half away from zero to `scale`.
  The record page notes "Open clocks are not counted".
- **SQL (migration, Critical):** `platform.time_seconds_for_record(r uuid, permission text, entity text, record uuid,
  company uuid) RETURNS numeric`, SECURITY DEFINER, mirroring `time_entries_for_record` (`0133:398-422`): same tenant,
  company and permission checks, `EXECUTE` to `north_star_runtime` only.
- **Runtime:** the get's total subquery calls it (one record per get, like every total). **Read authorization:** the
  total is withheld unless the viewer may read the time list on that record; never partial.
- **Roll-up to project:** ROLLUPS-S1's total of totals admits an inner total whose source is time entries (the inner
  is "a total of the records counted"; a source total is one). Needs F1 (Phase hosts the clock). Then *Hours left =
  Planned − Actual* is a derived total; *% of plan = Actual ÷ Planned × 100* uses FAB-GAPS-2's divide.
- **Compiler:** refuses a time source on a type with no time block (`{Type} has no clock-in to total.`), refuses it in
  a validation rule (a clock-out does not lock the record), raises the query floor to a new reader rung.
- **Money/posting/permissions:** no money, no posting; a definer read and its grant → **Critical** (migration, grant
  SQL). Controls: C-F4a drop the company predicate → another company's hours counted; C-F4b include open entries →
  a running clock inflates the total; C-F4c skip the list authorization → withheld total read.
- **Form:** *Add a total* "of what" offers "Time clocked on this {Type}" when the type has a time block. **Drafter:**
  catalog `timeBlocks` in `targets.ts`; the model picks the type, never an ID it was not offered.
- **Size M.** After F1 and ROLLUPS-S1. **Flips:** B17 (re-pointed from the made-up `addActualHoursTotal` to the real
  member: unsupported → accepted, compiles); new B17b Project actual hours (total of totals) and B17c *% of plan*.

## 6. F5 + F6 — Row 7: costed stock issue, and the actual material cost total

**F5 = PARTS-FROM-STOCK slice 3 ("With cost"), already designed** (`PARTS-FROM-STOCK.md` §10): admit `costing:
'withCost'` (moving average, frozen relief, X9-S3 / X22 with the Phase as cost object), cost in the take review, L12
(costing fixed once published). Removes the `costLater` refusal (`packages/customization/src/apply/line-stock.ts:87`).
The CUSTOMIZE-FORMS-1 form and drafter gain the *With cost* choice (offered only when the release has the stock cost
reads, L9). **Critical** (release activation, engines manifest; posts through the existing kernel, no kernel change).
No migration. **Size M.** **Flips:** B15 (`refused … coming soon` → accepted, compiles).

**F6 = stock-taken source on a total** (ROLLUPS §4 slice 4). `addDerivedValue` `total` `source: { kind: 'stockTaken',
measure: 'quantity' | 'cost', item?: linkFilter }` on a record type that has `declareLineStock`:

- **What counts:** slip lines of this record's **taken** slips minus their returns (waiting and discarded never
  count); quantity per item unit, cost = the **frozen** relief amount (never re-priced). Mixed units refuse a quantity
  total without an item filter (`Parts in different units cannot be added; choose one item.`).
- **Why a source, not a module total:** slips are server-inserted (F1 keeps that refusal), and frozen cost lives in
  `platform.inventory_cost_components`, revoked from runtime roles (`0101:20-32`).
- **SQL (migration, Critical):** `platform.stock_taken_for_record(...)` SECURITY DEFINER, company- and
  permission-checked; cost branch additionally requires the minted **`{type}_readCost`** permission (BILLING-RULES A9,
  slice 6: whichever lands first mints it; held at activation by all-permission roles only).
- **Who sees cost (Q2):** recommended: holders of `{type}_readCost`; everyone else sees the cost total **withheld**
  (the quantity total stays readable to readers of the slip panel). A roll-up of cost to the project is withheld
  unless the viewer holds the permission on Phase.
- **Money/posting/permissions:** reads money, adds a minted permission, grant SQL → **Critical**, permission ruling (a
  one-way door before the first tenant: Q2). Controls: C-F6a count a waiting slip → cost before take; C-F6b drop the
  return subtraction → returned parts still costed; C-F6c skip `readCost` → a technician reads cost; C-F6d recompute
  cost at read → a later price change moves the actual cost.
- **Form:** *Add a total* "of what" offers "Parts taken from stock (quantity / cost)". **Drafter:** catalog
  `stockBlocks`. Approval preview names who can see cost.
- **Size L.** After F5 and F4 (same source plumbing, serial migration). **Flips:** B16 (re-pointed from
  `addIssuedCostTotal` to the real member; accepted, compiles), new B16b *Actual material cost* on Project (total of
  totals) and B16c *Cost variance = Planned material cost − Actual*.

## 7. F7 + F8 — Row 9: time-and-materials billing through the X5 Bill path

**Accepted route (do not redesign):** X5-DOCGEN §9.2 route 1, orchestrator ruling: time becomes **labour lines on the
host**, the rate is **a field the business keeps**, and X5 Bill bills them like any line; there is no rate-plan time
source (the audit's suggestion, B26, is withdrawn) and no `time_invoice_sources` table.

**F7 = "Bill clocked time" (TIME-CLOCK slice 6 rewritten onto route 1).** New member `declareTimeLines` on a record
type with a time block:

```
declareTimeLines { kind, schemaVersion: 'v6', recordType, timeBlock,
  lineTable,          // a line table written ONLY by this block (the form creates "Labour"), X5 §9.2 item 5
  hours, rate,        // line fields; amount is the line's calculated value hours × rate (existing derived value)
  rateFrom: { on: 'worker' | 'record' | 'customer', field },   // the kept rate, copied when the line is written
  worker?, workDay?, kind?: { field, choice } }               // copied cells; Kind = Labour for X5's role per line
```

- **The press:** *Add clocked time* (humanRequired, read-back the record): closed, unfed entries summed **per worker per
  work day**, seconds ÷ 3600 rounded once to the hours field's scale; one line each. An entry feeds **at most one live
  line** (partial unique index; migration). A re-press rewrites only its own **un-issued** lines (their revision moves,
  so X5's review withdraws the stale draft row); a line on an issued invoice is never rewritten, and a later entry
  becomes a **new line for the difference** (X5 feeding rule N7). Correcting an entry whose line is issued refuses,
  naming the invoice (TIME-CLOCK C25 via X5's `invoiced` operand, `notIssued`).
- **Billing:** the owner adds X5 **Bill** on Phase with that line table (and a second generation for Materials).
  One invoice per project needs X5 slice 3 (draft gathering, `gatherFrom` the Project link); until then one invoice per
  phase. Form + drafter for Bill: X5 slice 4.
- **Money/posting/permissions:** writes billable amounts, a migration (index + writer), a minted permission for the
  press → **Critical (money)**. Posting unchanged (X5 issue). Controls: C-F7a drop the unique index → one entry on two
  lines (billed twice); C-F7b rewrite an issued line → issued total changes; C-F7c include open entries; C-F7d rate
  read at bill time instead of copied → a rate change re-prices a drafted line silently.
- **Form:** "Bill clocked time" (pick the record type, its clock, "Labour" table made for you, rate from). **Drafter:**
  choice draft over a `timeBlocks` + kept-rate-field catalog. **Size L.** After X5-DOCGEN-2 merged; parallel to F4.
- **Flips:** B26 (re-pointed from `bindRatePlan` `source timeEntries` to `declareTimeLines`: invalid → accepted,
  compiles) and new B26b: X5 Bill over Phase *Labour* lines accepted (JSON until X5 slice 4).

**F8 = parts at a price.** Materials lines already carry a stored money *Price* the owner keeps; X5 Bill bills it
(X5-DOCGEN-2). "Parts **at cost**" (price = frozen issue cost, optionally + N %) would write cost into a line field every
reader sees, which BILLING-RULES A9 / door R8 refuses for stored cost. **Q3 decides** (recommended: allow it as an
explicit option `priceFromCost: { field, markupPercent }` on `declareLineStock`, filled once when the slip is taken,
with the approval preview saying "everyone who can read these lines will see the parts' cost"). Size M, Critical
(money), after F5 and F7. If Q3 says no, F8 is dropped and parts bill at the kept price. **Flips:** none in the
current test; adds B26c.

## 8. Slice plan, in the order the owner hits them

Serial = shares a file, a migration number or a rung with the slice named; parallel = different files.

| # | Slice | Rows | Size | Critical | Migration / rung | Depends on | Runs |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | **F1** capability insert table | 2 | M | no (controls) | — / — | ROLLUPS-S1 merged | serial before F2 (`filtered-aggregates.ts`) |
| 2 | **F3** drafter steers to Phase-as-record | 1 | S | no | — / — | ROLLUPS-S1 (apply refusal) | **parallel** with F1, F2, F4, F5, F7 |
| 3 | **F2** total by stage | 10 | S-M | no (control) | — / query rung | F1 | serial after F1; CROSS-RECORD S2 after it |
| 4 | **F4** time-entry source | 6 | M | **yes** | 1 / query rung | F1, ROLLUPS-S1 | serial after F2 (rung, interpreter totals); parallel with F5, F7 |
| 5 | **F5** stock with cost (PARTS slice 3) | 7 | M | **yes** | — / — | CUSTOMIZE-FORMS-1 | **parallel** with F1-F4, F7 |
| 6 | **F7** Bill clocked time | 9 | L | **yes (money)** | 1 / — | X5-DOCGEN-2 merged | **parallel** with F4, F5 (migrations renumbered at merge) |
| 7 | **F6** stock-taken source + `readCost` | 7 | L | **yes (money, permission)** | 1 / query rung | F4, F5; Q2 | serial after F4 (same source plumbing, rung) |
| 8 | **F8** parts priced from cost | 9 | M | **yes (money)** | — / — | F5, F7; Q3 | serial after F5 and F7 (`line-stock` files) |

Outside this plan but on the path: X5 slice 3 (gathering: one invoice per project) and slice 4 (Bill form + drafter);
TIME-CLOCK slice 5 (approval; F4's `approvedOnly`, F7's approval trigger).

**Test it yourself after F1-F4 (under ten minutes).** Customize: Project; Phase (Planned hours) linked to Project, with
Materials lines (Cost); clock-in on Phase; Change order (Requested → Approved, Price change) linked to Project. Add the
totals by form: Phase *Material cost*, *Actual hours* (time clocked); Project *Planned hours*, *Actual hours*,
*Material cost* (of Phases' totals), *Approved changes* (stages: Approved). Publish. Clock 1 h 30 min on Phase A,
approve one 500.00 change order of two: the project shows Actual hours 1.50, Approved changes 500.00, and the totals
are still there with the clock on.

## 9. Owner questions (each has a recommendation; nothing waits on them except F6/F8)

1. **Line tables inside lines?** Recommend no; Phase is a record (F3).
2. **Who sees actual material cost?** Recommend holders of `{type}_readCost` only; others see quantity (F6).
3. **Parts billed at cost?** Recommend allowed as an explicit option the preview warns about (F8).
4. **T&M lines: written on a press or at time approval?** Recommend a press now (F7); approval adds a trigger later.

## 10. One-way doors

None in F1-F4 (displayed totals, pre-tenant re-baseline). F6's `readCost` grant and F7/F8's persisted member shapes
and fed-once index close at the first tenant (ADR-0066).
