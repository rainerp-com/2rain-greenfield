# FAB-GAPS-3 · Project planning with phases, built entirely in Customize, with the live roll-up

> **Historical; see [FAB-GAPS-3-S1](../execution/packets/FAB-GAPS-3-S1.md) and [TIME-TOTALS-1](../execution/packets/TIME-TOTALS-1.md).** Billing clocked time and the issued-cost total are not built.**
>
> Carried by NOTES-CARRY-1 from `packet/FAB-GAPS-3-DESIGN` `a38a45fd6`. The text below is as written then: its status,
> line numbers and plans are not current. Records and reviews it names may exist only on that branch.

Status: AMENDED (design read applied)

Design note and slice plan only; no product code. Cloud lane, 2026-12-10; **AMENDED 2026-12-11** by the design read
(`docs/execution/reviews/FAB-GAPS-3-DESIGN-design-read.md`, BUILD WITH AMENDMENTS; amendments A1-A22 folded in place,
index in §11). Base `origin/main` `aae9fe1a` (migration top `0137`). Record: `docs/execution/packets/FAB-GAPS-3-DESIGN.md`.
Sources: `docs/execution/audits/FAB-PROJECT-GAPS.md` and `test/unit/fab-project-discovery.test.ts` on
`origin/packet/FAB-GAPS-2` (not on main). Owner rule: reuse a Customize block, else one **generic** block with a screen
form and an AI drafter entry; never a fabrication screen; never hand-typed JSON.

## 0. In plain words (for the owner)

You can already build a Project, Phases (each a record of its own), materials per phase, planned hours, change orders,
bays and a clock-in on each phase. What breaks is **putting them together**: once people can clock in on a phase, every
project total stops working, and there is no "actual hours", no "actual material cost", no "only approved change
orders" and no time-and-materials invoice. Six generic pieces fix that, in the order you would hit them:

1. **Totals keep working beside a time clock or work log** (F1): the system will ask "does this feature create the
   records being counted?" instead of treating the whole app as server-written. A clock does not.
2. **A total of only the records in chosen stages** (F2): "approved change orders", "phases done".
3. **Phases stay records, never lines inside lines** (F3): the form and the assistant steer you to Phase as its own
   record, which already has stages, clock-in, bays, materials and totals.
4. **Actual hours** (F4) per phase and project, beside planned, with *hours left* and *% of plan*.
5. **Actual material cost** (F5, F6): parts taken from stock carry their cost; quantity shows to everyone who sees the
   slips, **cost only to people allowed to see cost** (you decide who, Q2, before F5 starts).
6. **Time-and-materials billing** (F7): *Add clocked time* writes labour lines (hours × a rate you keep) that the
   **Bill** button puts on a taxed invoice. **Not yet by form**: Bill gets its form and assistant entry in X5 slice 4,
   and one invoice per project (rather than one per phase) in X5 slice 3. Billing parts **at cost** (F8) is **held**:
   it would reverse a decision you accepted ("price and cost never share a field"); recommended: keep it, drop F8.

Not in this plan: labour **cost** in money (TIME-CLOCK slice 5), "billed to date / left to bill" on the project, and
billing an approved change order automatically. Nothing here changes how an invoice posts. Totals are computed when you
open the record, never stored.

## 1. In flight, and exactly which audit rows each closes

| Record (state) | Closes | Does not close |
| --- | --- | --- |
| **ROLLUPS-S1** (built; on a train) | **Row 3** (B09 compiles, claim 1). **Row 4** by route (B10's two hops stay refused; B09's shape is the supported one, drafter guidance claim 8). **Row 1, apply half** (claim 7: refused at apply in words; A04 flips) | Row 2 (B09 fails again once Phase hosts the clock) |
| **TIMELINE-VIEW-S1** (CI running) | No refused row; row 13 "dependency screens" in part (Gantt of Phases) | — |
| **CROSS-RECORD-RULES-S1** (CI running) | No refused row; JSON-only **B19** gets form + drafter (`guardMove linkedIn`) | Row 10 (its S2 needs a stage in an aggregate filter; F2 owns that piece) |
| **SHIFTS-S1** (train) | No refused row | — |
| **X5-DOCGEN-2** (built) | **Row 8** by JSON: Bill a Milestones line table on the Project (B24 re-points from the Phase link: `lines.relation` is the source's line table). Owner-closed only at X5 slice 4 (form, drafter) | Row 9 (`lines.kind 'feed'` is a reserved comment, `X5-DOCGEN.md:114`) |
| **BILLING-RULES-S1** (CI running) | No refused row (no charge / percent off; JSON until its slice 2) | — |
| **CUSTOMIZE-FORMS-1** (built) | JSON-only **B15b** gets form + drafter | Row 7 (cost) |

**Open, designed below:** rows 2, 10, 6, 7, 9 and row 1's drafter half. Rows 5, 11, 12 are closed by FAB-GAPS-2 (on a
train, not on main; `divide` used by *% of plan* lives there). **A1: no slice starts until ROLLUPS-S1 and FAB-GAPS-2
are on the integration train it builds on (orchestrator ruling: slices ride the train); F7 also needs X5-DOCGEN-2.**

## 2. F1 — Row 2: totals beside a time clock, work log or Raise button

**Cause (verified).** `directlyWrittenEntityIds` (`filtered-aggregates.ts:160-261`) adds every registered capability
operation's permission resource and read-back source to `targets`, marks **every record type of the module** of each
target server-written, then every type relating into one. All Customize types share the tenant module, so one clock on
Phase refuses B14b, B14c and B28. The rule keeps the line maximum: a writer that inserts children past the generic
create holds neither the parent lock nor the count.

**Block (no new member).** Replace "the module of a capability's target" with **what the operation declares it
inserts**: `capabilityInserts(operation, revision)` → `none | entities(ids) | unknown`, keyed by **(capability ID,
operation variant)** (A2): the variant is read from the operation's binding (`document-generation` binding
`target.kind` = `create` | `bill`); other capabilities have one variant. Code default for a missing row is `unknown` =
today's module-wide rule (fail closed), **and** a unit test enumerating every capability registered on main fails the
build until a row exists (A4). Rows (the build lists every registered ID; families here):

| Capability (variant) | Inserts | Why |
| --- | --- | --- |
| time entries, work log | none | platform tables only (0133, 0134) |
| booking, customer link (view/decide/sign), move approval, linked step, shifts | none | platform tables, or a host move through the generic transition |
| docgen (`create`) | target entity + its lines | creates records |
| docgen (`bill`), billing generate (quote/terms) | the invoice document + its lines | drafts documents |
| line-stock draft | slip header + slip lines | creates slips |
| line fill (A3) | `none` if its `createOperation` is the target line's generic create (holds lock and maximum), else `entities {targetLineEntity}`; a test proves which | `line-fill.ts:12-22` |
| F7 time lines (A15) | `none` (inserts through the provider's generic line create) | §7 |
| custody | `declaredAggregateWrite` (unchanged) | `custody.ts:11-31` |
| receiving, fulfilment, payables, receivables, settlement, ledger, inventory posting, open items | **module-wide (today's rule, explicit)** | first-party posting writers |

The relation closure and open items stay, seeded from the narrowed set.

- **Compiler only** (`filtered-aggregates.ts`, new `capability-inserts.ts`); no runtime, SQL, rung or migration.
  Displayed totals; not Critical by pathspec; narrows a fail-closed gate on purpose, so three controls: **C-F1a** docgen
  `create` as `none` → a total of Work orders on Phase with "Raise work order" compiles → red; **C-F1b** line-stock as
  `none` → a total over slip lines compiles → red; **C-F1c** delete a posting capability's row → totals in its module
  must still refuse (the default did not become `none`).
- **Size M.** After ROLLUPS-S1 (same file). Form/drafter: none new; existing *Add a total* now succeeds.
- **Flips:** B14b, B14c, B28 (`compile: 'A total cannot count…'` → `'compiled'`), B28 with "Raise progress invoice" on
  Project; the final chain keeps B07, B08, B11b, B14b, B14c (`keep` true).

## 3. F2 — Row 10: a total over only the records in given stages

**Cause.** A total's `where` resolves stored fields only: `apply/derived-value.ts:256` ("No field … to filter on") and
`bindAggregateFilter` (`filtered-aggregates.ts:369`, `childFields` has no state). ROLLUPS §3 ("approved change orders:
none") is wrong: B29 is refused and ROLLUPS-S1 has no such test.

**Block.** `addDerivedValue` `total` gains optional **`stages: string[]`** (labels at the patch, stored as the counted
type's **state IDs**, ≤ 12), ANDed with `where`; compiled to a filter term on the child's derived state field.
**F2 owns the stage term and the `childLifecycles` catalog in `targets.ts`; CROSS-RECORD S2 reuses both and must not add
its own (A7; recorded there as a dependency).**

- **Compiler:** refusals `{Type} has no stage "{label}". Its stages are: {list}.` / `{Type} has no stages to count by.`;
  **a named stage later retired refuses at publish** (A6): `“{Total}” counts {Type} in “{stage}”, which is retired.
  Remove it from the total first.` — never counted as zero.
- **Runtime/SQL:** aggregate filter SQL reads the state column `= ANY($ids)`; one query-reader rung.
- **Locks (A5):** a filtered total locks the parent on child transitions (`filtered-aggregates.ts:42-46`). One PG test
  per capability that moves a stage (linked step, move approval, customer decide/sign, docgen hold states, line-stock
  slip states) proves the move goes through the single state writer and takes the parent lock. Any that does not →
  a stage total on that type is **display only**: a validation reading it refuses, `A rule cannot read “{Total}”:
  {capability} moves {Type} without locking {Parent}.`
- **Not Critical; no migration. Size S-M.** Control **C-F2**: compare by label not ID → after renaming "Approved" to
  "OK" the total reads 0 → red.
- **Form:** *Add a total* shows "Only records in stage(s)" checkboxes. **Drafter:** `stages` chosen from
  `childLifecycles`. Preview: "the sum of “Price change” over the Change order records in Approved that link to it".
- **Flips:** B29 (refused → accepted, compiles, `stages: ['Approved']`); new B29b *Contract = price + Approved changes*.

## 4. F3 — Row 1: no nested line tables; the drafter steers to Phase-as-record

**Ruling (Q1, recommended).** Phase as its own record linked to the Project is **the** supported shape: a line has no
stages, clock-in, work log, booking, guard or Gantt row, and nesting would touch topology, editor, documents, line
stock and line totals (`normalize.ts:2306-2315`). ROLLUPS-S1 already refuses it at apply.

- **Drafter:** guidance in the line-table and record-type entries: "Work with its own stages, people, hours, time or
  materials (phases, visits, tasks) is a record type linked to its parent, never a line table; its materials are that
  record's line table." One eval: "add phases with materials and hours to Project" → `addRecordType` Phase + link +
  Materials lines.
- **Form:** *Add a line table* is not offered on a line table; instead: "Lines cannot have their own lines. Make
  *Phases* a record type that links to *Project*", with a button to *Add a record type* prefilled.
- **No compiler/runtime/SQL; not Critical; no migration. Size S.** Parallel with all. **Flips:** A04 (refused at apply
  via ROLLUPS-S1) + new A04b (the scripted drafter case).

## 5. F4 — Row 6: actual hours from clock-in entries, per phase and project

**Block.** `addDerivedValue` `total` gains `source: { kind: 'timeEntries' }` in place of `relationId`, operator `sum`
(hours) or `count`, `scale` 0-4. **This is a new persisted rollup shape** (`relationId` is required today): a door,
re-baselined pre-tenant (§10).

- **What counts (A8):** **closed head revisions only** (on main an entry is `open` or `closed`, 0133). When TIME-CLOCK
  slice 2 (void) and slice 5 (approval) land, **they** extend this function (void excluded; an `approvedOnly` option).
  The page notes "Open clocks are not counted".
- **Rounding (A11):** seconds are summed exactly; hours = seconds ÷ 3600 rounded **once**, half away from zero, at the
  total's scale. A project roll-up sums the phases' **seconds** and divides once (it reads the inner source's seconds,
  not the rounded phase hours). Control **C-F4d**: three phases of 20 min at scale 1 → project 1.0 h (0.9 h = red).
- **SQL (migration, Critical; A10, A12):** `platform.time_seconds_for_records(r uuid, permission text, entity text,
  records uuid[], company uuid) RETURNS TABLE(record uuid, seconds numeric)`, SECURITY DEFINER, company- and
  permission-checked as `time_entries_for_record` (0133:398-422) but it **returns no rows / NULL when the viewer lacks
  the permission** (never RAISEs, so the page never fails). One call per statement for the set of phase IDs, bounded by
  the outer total's `maximumLines`. `permission` and `entity` come from the compiled release, never from the request.
  `EXECUTE` to `north_star_runtime` only.
- **Withholding (A12):** a withheld total shows **"Hidden"**; a roll-up with any withheld inner total is withheld whole.
- **Compiler:** refuses a time source on a type with no time block (`{Type} has no clock-in to total.`) and in a
  validation (a clock-out does not lock the record); raises the query floor to a new reader rung.
- **Controls:** C-F4a drop the company predicate → another company's hours; C-F4b include open entries; C-F4c skip the
  permission → withheld total read; C-F4d rounding above.
- **Form:** *Add a total* "of what" offers "Time clocked on this {Type}". **Drafter (A9):** reuses the existing
  `timeEntries: TimeEntriesOffer[]` catalog (`targets.ts:118-131`, entries with `declared`), no new catalog.
- **Size M.** After F2. **Flips:** B17 (re-pointed to the real member: unsupported → accepted, compiles); new B17b
  project actual hours (total of totals), B17c *% of plan* (FAB-GAPS-2 divide).

## 6. F5 + F6 — Row 7: costed stock issue, and the actual material cost total

**F5 = PARTS-FROM-STOCK slice 3 "With cost"** (`PARTS-FROM-STOCK.md` §10): admit `costing: 'withCost'` (moving average,
frozen relief, the Phase as cost object), L12; removes the refusal at `apply/line-stock.ts:193-194` (sentence `:87`);
the CUSTOMIZE-FORMS-1 form and drafter offer *With cost* only when the release has the cost reads (L9). **A13/A14: F5
mints `{type}_readCost`** (held at activation by all-permission roles only) and shows cost in the take review and slip
panel only to its holders; others see quantities. **Q2 is answered before F5 starts.** Control **C-F5**: a technician
without `readCost` opens the take review → quantities only. **Critical** (activation, engines manifest; no kernel
change); no migration expected (the build confirms the display read needs none). **Size M.** **Flips:** B15.

**F6 = stock-taken source on a total.** `source: { kind: 'stockTaken', measure: 'quantity' | 'cost', item? }` on a type
with `declareLineStock`. Counts lines of **taken** slips minus returns (waiting, discarded never); cost = the **frozen**
relief, never re-priced; mixed units refuse a quantity total without an item (`Parts in different units cannot be
added; choose one item.`). A source, not a module total: slips are server-inserted (F1 keeps that) and frozen cost is in
`platform.inventory_cost_components`, revoked from runtime roles (`0101:20-33`).

- **SQL (migration, Critical):** `platform.stock_taken_for_records(...)` set-based, SECURITY DEFINER, the A12 rules
  (returns nothing when withheld; release-sourced arguments); the cost branch also requires F5's `readCost`. **F6 and
  BILLING-RULES slice 6 reuse `readCost`; they do not mint it** (A14).
- **Controls:** C-F6a waiting slip counted; C-F6b returns not subtracted; C-F6c cost without `readCost`; C-F6d cost
  recomputed at read.
- **Form:** "Parts taken from stock (quantity / cost)"; preview names who sees cost. **Drafter:** the `lineStock`
  catalog CUSTOMIZE-FORMS-1 added. **Size L.** After F4 and F5. **Flips:** B16 (re-pointed; accepted, compiles), new
  B16b project actual material cost, B16c cost variance.

## 7. F7 — Row 9: Bill clocked time (X5 §9.2 route 1); F8 held

**Accepted route:** time becomes **labour lines on the host**, the rate is **a field the business keeps**, X5 Bill bills
them like any line; no rate-plan time source (the audit's B26 idea is withdrawn), no `time_invoice_sources`.

```
declareTimeLines { kind, schemaVersion: 'v6', recordType, timeBlock,
  lineTable,                               // written ONLY by this block (the form creates "Labour")
  hours, rate, rateFrom: { on: 'worker' | 'record' | 'customer', field },
  worker?, workDay?, kind?: { field, choice } }   // copied cells; Kind = Labour for X5's role per line
```

- **The press** *Add clocked time* (humanRequired): closed entries not yet fed, summed **per worker per work day** in
  seconds, hours rounded once to the hours field's scale; **amount = hours × rate rounded once on the line** (the
  line's calculated value). **Rate (A20):** copied when the line is written; its currency must equal the host's (or the
  invoice's) or apply refuses `The rate “{field}” is in {X}; {Type} bills in {Y}.`; a missing rate refuses the press
  naming the worker, never a zero line.
- **Writes (A15, A16):** lines go through the **provider's generic line create** (holds the host lock and the line
  maximum; F1 row `none`, so a *Labour billed* total compiles); a press that would exceed the maximum refuses whole
  (control C-F7e). The fed-once record is a **new platform table** `time_line_feeds(entry_id, entry_revision,
  line_record, live)` with a partial unique index on live `entry_id`: **F7's one migration** (time tables are immutable,
  0133:98-108). No SQL writes module lines.
- **Server-only table (A17):** no generic create/update/archive operation is published for `lineTable` (as line stock's
  minted slip has no create path); the compiler refuses a `declareTimeLines` whose table has one.
- **Re-press:** rewrites only its own un-issued lines (revision moves → X5's review withdraws the stale draft); issued
  lines are never rewritten; a later entry becomes a **new difference line** (X5 N7).
- **Stated bounds (A18):** an entry with a hand-stated start or end is skipped until someone else approves it
  (TIME-CLOCK §9); until TIME-CLOCK slice 5 that means it is never fed (control C-F7f). "Correcting an entry on an
  issued line refuses, naming the invoice" is **TIME-CLOCK slice 2's** clause (main has no correction).
- **Stale guard (A19):** the feed row stores the entry revision; if an entry changed after its line was written, Bill
  refuses that line by name: `{Worker}'s hours on {day} changed; press Add clocked time again.` (control C-F7g).
- **Rung (A20):** a new operation reader rung for the member and its capability. Migration 1, rung 1.
- **Critical (money, migration, minted press permission).** Controls: C-F7a no unique index → one entry on two lines;
  C-F7b issued line rewritten; C-F7c open entries fed; C-F7d rate read at bill time; C-F7e-g above.
- **Form:** "Bill clocked time" (type, its clock, "Labour" made for you, rate from). **Drafter:** the existing
  `timeEntries` catalog (A9) + kept-rate fields. Bill itself: JSON until X5 slice 4; one invoice per phase until X5
  slice 3 (`gatherFrom` the Project link). **Size L.** **Flips:** B26 (re-pointed to `declareTimeLines`: invalid →
  accepted, compiles); new B26b (X5 Bill over Phase *Labour*, JSON).

**F8 (parts priced from cost) — HELD (A22, orchestrator ruling).** It reverses **PARTS-FROM-STOCK door D4** ("price and
cost never share a field", accepted). Recommendation to the owner: keep D4, parts bill at the kept price, drop F8. Only
on an explicit owner yes is it designed further: it then needs F6's definer read with `readCost` (not "no migration"),
a form and drafter entry, and the markup result frozen on the line when the slip is taken, never recomputed.

## 8. The in-app assistant (A21, every block)

It may **draft** every new member (F2 `stages`, F4/F6 sources, F7 `declareTimeLines`) from offered catalogs only. At run
time it reads totals **with the viewer's permissions**: a total withheld from the person ("Hidden", cost without
`readCost`) is withheld from the assistant. It may **prepare** *Add clocked time* and Bill; a person confirms. These limits
are **owner settings with a Recommended preset** (recommended: assistant prepares, person confirms; never shown cost
the person cannot see), not hard-coded, except where the kernel already requires a person (stock take, posting).

## 9. Slice plan, in the order the owner hits them

All slices are cut for the integration train that carries ROLLUPS-S1 and FAB-GAPS-2 (orchestrator ruling 2026-12-11)
and ride a train; migration and rung slices go on the train per AGENTS.md §5 (numbers renumbered at merge).

| # | Slice | Row | Size | Critical | Migration / rung | Depends on | Runs |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | **F1** capability insert table | 2 | M | no (3 controls) | — / — | ROLLUPS-S1, FAB-GAPS-2 | serial before F2 |
| 2 | **F3** steer to Phase-as-record | 1 | S | no | — / — | ROLLUPS-S1 | **parallel** with all |
| 3 | **F2** total by stage | 10 | S-M | no (control) | — / query | F1 | after F1; CROSS-RECORD S2 after it |
| 4 | **F4** time-entry source | 6 | M | **yes** | 1 / query | F2 | after F2 (same form, schema, rollup); parallel with F5, F7 |
| 5 | **F5** stock with cost + `readCost` | 7 | M | **yes** | — / — | CUSTOMIZE-FORMS-1; **Q2** | parallel with F1-F4, F7 |
| 6 | **F7** Bill clocked time | 9 | L | **yes (money)** | 1 / operation | X5-DOCGEN-2; F1's row | parallel with F4 (both reuse `timeEntries`), F5 |
| 7 | **F6** stock-taken source | 7 | L | **yes (money, permission)** | 1 / query | F4, F5 | serial after F4 |
| — | **F8** parts priced from cost | 9 | — | — | — | owner reversal of D4 | **held** |

Outside this plan, on the path: X5 slice 3 (one invoice per project), X5 slice 4 (Bill form + drafter), TIME-CLOCK
slices 2 and 5 (corrections, approval, labour cost).

**Test it yourself after F1-F4 (under ten minutes).** Customize: Project; Phase (Planned hours) linked to Project, with
Materials lines (Cost); clock-in on Phase; Change order (Requested → Approved, Price change) linked to Project. Add by
form: Phase *Material cost*, *Actual hours*; Project *Planned hours*, *Actual hours*, *Material cost* (of Phases'
totals), *Approved changes* (stages: Approved). Publish. Clock 1 h 30 min on Phase A; approve one 500.00 change order
of two: the project shows Actual hours 1.50 and Approved changes 500.00, with the clock on.

## 10. Owner questions and one-way doors

1. **Line tables inside lines?** Recommend no (F3). 2. **Who sees material cost?** Recommend `readCost` holders only;
answered **before F5**. 3. **Parts at cost (reverses D4)?** Recommend keep D4, drop F8. 4. **Labour lines on a press
or at approval?** Recommend a press now; approval adds a trigger later.

Doors (all re-baselined pre-tenant, ADR-0066; they close at the first tenant): F4's and F6's rollup **source** shape in
the canonical declaration; F2's `stages` key; F5's `readCost` permission and its grant; F7's member shape and
`time_line_feeds` table.

## 11. Amendments applied (design read 2026-12-11)

All 22 amendments of `docs/execution/reviews/FAB-GAPS-3-DESIGN-design-read.md` applied.

| Amendment | What | Section |
| --- | --- | --- |
| A1 | ROLLUPS-S1 + FAB-GAPS-2 preconditions; base per ruling = integration train | §1, §9 |
| A2 | Insert table keyed by (capability ID, variant): docgen create vs bill | §2 |
| A3 | Line fill classified (`none` or `entities {targetLineEntity}`), proven by test | §2 |
| A4 | Default `unknown` + unit test refuses unclassified; C-F1c; every capability listed | §2 |
| A5 | Each stage-moving capability proven to lock the parent, else display only | §3 |
| A6 | Retired stage refused at publish | §3 |
| A7 | F2 owns `stages` + `childLifecycles`; CROSS-RECORD S2 reuses | §3 |
| A8 | Closed head revisions only; no void / Q12 / approvedOnly | §5 |
| A9 | Reuse `timeEntries` catalog; no `timeBlocks` | §5, §7 |
| A10 | Set-based roll-up read bounded by `maximumLines` | §5 |
| A11 | Roll-up sums seconds, divides once; rounding control | §5 |
| A12 | Definer returns NULL; Hidden; roll-up withheld whole; args from release | §5, §6 |
| A13 | F5 mints `readCost`, gates cost display; control | §6 |
| A14 | `readCost` owner named (F5) | §6 |
| A15 | F7 row in F1 table; line-maximum control | §2, §7 |
| A16 | Fed-once table named | §7 |
| A17 | Server-only line table enforced | §7 |
| A18 | Stated-bound entries skipped; TIME-CLOCK slice 2 owns correct | §7 |
| A19 | Stale-line guard | §7 |
| A20 | Reader rung, currency, rounding, missing rate | §7 |
| A21 | In-app assistant limits as owner settings, Recommended preset | §8 |
| A22 | F8 held (D4 reversal, migration, form/drafter, frozen markup) | §7 |
| Record fixes | §0 item 6 billing; §10 F4 shape; citations (Q12; 0101:20-33; 160-261; 42-46) | §0, §10, §2-§6 |
