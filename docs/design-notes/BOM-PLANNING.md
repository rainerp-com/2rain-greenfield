# BOM-PLANNING · parts lists, nested structures, shortage list and light planning as generic blocks

Design only, no product code. Cloud lane, 2026-12-11. Base `origin/packet/TRAIN-3` `c3910fd22` (migration top
`0140_link_set_open_customer_links.sql`; operation rung top 108 `LINKED_STEP_RETURN_OPERATION_READER`, query rung top 19
`NESTED_AGGREGATE_QUERY_READER`, surface rung top 106 `WORK_LOG_SURFACE_READER`). Every `file:line` is on that tree.
Packet record: `docs/execution/packets/BOM-PLANNING-DESIGN.md`. **Design read owed** before the first build packet.

Inputs read: `AGENTS.md`, `mission-cadence` (there is no separate design skill; the design packets ROLLUPS-DESIGN and
PARTS-FROM-STOCK-DESIGN are the pattern followed), plan §1 (launch exclusions, l.268-279), §12.6 (replenishment
suggestions, l.3466), §12.7 (Work Order pack), §12.9 (manufacturing/BOM in N6); `ledger.md`; design notes ROLLUPS,
PARTS-FROM-STOCK, X5-DOCGEN, LINKED-STEP; packets X29-S1-LINE-FILL, REPLENISHMENT, VALUATION; the FAB-PROJECT-GAPS audit
on `origin/packet/FAB-GAPS-3-S1` `56c3781fd`; **MFG-GAPS** (`docs/execution/audits/MFG-GAPS.md` on
`origin/packet/MFG-AUDIT-1` `cc55d8d02`, 52 steps, same base) and **INV-VALUATION** (`docs/design-notes/INV-VALUATION.md`
on `origin/packet/INV-VALUATION-DESIGN` `2dd62ca90`). Both were pushed while this note was being written and were
re-fetched before it was finished. §1.1 maps every MFG-GAPS row this design closes, and §11 names the seams with
INV-VALUATION.

**Owner direction (2026-12-11, binding).** NetSuite level for small and mid businesses within about a week; building
blocks, not features (generic, usable from Customize, no one-off screens); AI capability first.

**Plan check.** Plan §1 keeps manufacturing and bills of material off the *launch* critical path and says they arrive as
members of the stock-dimension set, "never as a ledger rewrite"; §12.9 places manufacturing in N6 "only after the
platform and inventory loop are stable". The loop is landed (LOOP-1, ledger l.209-214) and nothing here rewrites the
ledger or the posting kernel (§11 names the one kernel seam and leaves it to its own packet). The owner's direction
pulls N6 forward; decision **D19** records it. No conflict with an accepted ADR was found.

## 0. In plain words

A small manufacturer, a fabrication shop, a kitchen and an installer all keep the same thing: **a list of what goes into
something** (a parts list, a recipe, a kit, a job template). They want four things from it:

1. **Fill my lines from it.** On a work order for 20 frames, press *Fill from parts list*: the frame's 6 lines arrive
   multiplied by 20. The same press puts a kit on a quote, or a template's tasks and materials on a job.
2. **Lists inside lists.** A frame's parts list has a line "Sub-frame × 2" that is itself a parts list. The work order
   can be filled with every bottom-level part (multiplied through every level), and the parts list shows its rolled-up
   cost. A list that contains itself, directly or through others, can never be saved.
3. **What am I short of.** One list per item: on hand, committed (to sales orders **and** to the business's own work
   records), on order, reorder point, and what to buy.
4. **Plan it for me.** Look across every open order and work order, explode what has to be made, net it against stock
   and what is coming, and **draft** the purchase orders and work orders. A person reviews and confirms; nothing is
   ordered, and no stock moves, without that person.

The assistant can do each of these, because each is a Semantic Query or Semantic Operation in the catalog (§8).

## 1. What exists today (cited)

| Fact | Where |
| --- | --- |
| **Line fill (X29-S1)**: copies a linked source record's lines into a target's lines, **scaled by a quantity** (`targetQuantityField`, optional `sourceBatchField` "makes N"), per-field `scaled` flag, allowed target states; preview, stale-preview refusal, claims, restore check | schema `packages/canonical-model/src/line-fill-schema.ts:3-21`; binding and math `line-fill.ts:11-56` (`LINE_FILL_OPERATION_READER = 21`, `scaledLineValue`: exact, rounded once half-up, refuses `nonpositiveBatch`, `roundsToZero`); runtime `packages/postgres-provider/src/module-runtime-interpreter.ts:1430-1715`, `:3057-3191`; claims `db/migrations/0089_line_fill_claims.sql`; record `docs/execution/packets/X29-S1-LINE-FILL.md` |
| Line fill refusals today: `lineFill.targetNotEmpty`, `stateRefused`, `sourceUnavailable`, `stalePreview`, `unwritableTarget`, `missingOperand`, `nonpositiveBatch`, `roundsToZero`, `requiresReadCommitted` | `module-runtime-interpreter.ts` (grep `lineFill\.`) |
| Line fill is **JSON-only**: a normalized `lineFills` key, no Customize member, no drafter kind, no screen form | `packages/canonical-model/src/normalize.ts:389-395`; absent from `packages/customization/src/patch.ts` and `ai-draft-kinds.ts` |
| Line fill reaches the agent (plannable capability) | `packages/operations-agent/src/catalog.ts:278`, `session.ts:2165-2184` |
| **Raise (X5-DOCGEN slice 1)**: one press creates a record of another tenant type through its own create op, ≤ 100 mapped lines, back link, `repeat: once/eachPress` under an advisory key; copies, never multiplies | `canonical-model/src/document-generation-schema.ts:18-75`, `document-generation.ts:36` (`DOCGEN_LINE_CAP`); `postgres-provider/src/docgen-capability-executor.ts:42-58`, lock `:396-430` |
| Record templates copy a saved template into a new record of the **same** type | `canonical-model/src/record-template.ts:5-6`, migration `0069` |
| Line tables do not nest; refused in words at apply | `packages/customization/src/apply/line-table.ts:54-66`; canonical `normalize.ts:2407-2414` (`CANON_RELATION_PARENT_TOPOLOGY_INVALID`) |
| A link field on a line table may point at any record type (LINE-ROWS-1 create-time links, FAB-GAPS-2 later links); max 4 line relations | `canonical-model/src/line-rows.ts:9-11` |
| No recursion anywhere in module reads; `WITH RECURSIVE` appears only in release-lineage code | `release-reverse-transition-policy.ts:108`, `customization-lineage.ts:40` |
| Total of totals, **one level**, on read; a nested inner total refused | `line-totals.ts:186`, `:565-579`; interpreter `:12172-12256`; `ROLLUPS.md` §9 Q5 "more than two levels: wait" |
| **Buying worklist and Stock by item (REPLENISHMENT)**: on hand, usable, reserved, available, incoming (released PO lines ordered − received), open demand (released SO lines ordered − shipped), projected = usable + incoming − open demand, reorder point (own or company %), suggested = up-to − projected floored at 0, bands Shortage/Reorder/Healthy and To buy/Covered, last supplier. Display only; nothing drafts from it | `packages/domain/src/app/list-declarations.ts:1011-1240` |
| List figures grammar: sums ≤ 8 (6 used), totals ≤ 6 (3 used), choices ≤ 2, bands ≤ 2, latest ≤ 2; every figure query authorized per request, a denial refuses the List by name | `canonical-model/src/schemas.ts:2015-2060`; `runtime/src/list-behavior/figures.ts`; REPLENISHMENT claims 1-3 |
| Item replenishment fields: reorder point, reorder up to, reorder rule, preferred **location**, standard cost CAD/USD/EUR. **No** lead time, preferred supplier, minimum or multiple | `packages/domain/src/catalog/definition.ts:31-51`, `:142-165`, `:371-383` |
| PO header `expected_date`, SO header `requested_date` (header-level dates only) | `domain/src/purchasing/definition.ts:193`; `domain/src/sales/definition.ts:138` |
| PO create ops `operation.purchase_order_create`, `purchase_order_line_create` | `domain/src/app/builder.ts:777-800` |
| **Lines take stock** (`declareLineStock`): a tenant record's lines issue and return stock on minted slips, quantity only or with cost; person-confirmed | `customization/src/apply/line-stock.ts:108`; `canonical-model/src/line-stock.ts:19-30` (rung 92); `postgres-provider/src/line-stock-draft.ts` |
| Document stock effects are **issue** and **return of an issue** only; nothing receives a made item into stock | `canonical-model/src/document-posting-schema.ts:38-72` |
| Moving average cost is computed on read from `platform.inventory_cost_components` (revoked from runtime roles) | `postgres-provider/src/inventory-valuation.ts:273-295`; `db/migrations/0101_document_stock_valued.sql:20-32` |
| No first-party work order. A work order is a Customize type (FAB audit B20/B21) | `FAB-PROJECT-GAPS.md` (FAB-GAPS-3-S1) |
| No BOM, kit, assembly, component, MRP or planning code anywhere | repository search (`bom` matches only the CSV byte-order mark, `record-import-csv.ts:152`) |
| Agent: five tools; a new capability reaches it by compiling into the operation/query catalog. Drafter: `ai-draft-kinds.ts` | `compiler/src/protocol.ts:225`; `operations-agent/src/tools.ts:108`; AI-COVERAGE §A |

**What this means.** Block 1's runtime already exists and is proven (six expected-red controls). The gap is that an
owner cannot reach it (no member, form or drafter entry), it refuses a non-empty target, and it is one level. Block 3
exists for the first-party documents only: a Customize-built work order's parts are invisible to *committed*, and its
output is invisible to *on order*. Blocks 2 and 4 do not exist.

### 1.1 MFG-GAPS rows (MFG-AUDIT-1), and which packet closes each

| MFG-GAPS step (audit block) | What the owner tried | Closed by |
| --- | --- | --- |
| C06 (1), C05 (1, 2) | Fill Materials from the BOM × quantity ÷ batch (probe `declareLineFill`, the name this note uses) | BOM-1 |
| A08 (1) | Explode every level (probe `declareLineExpansion`) | BOM-3 + BOM-4 (`declareStructure` + `depth: 'all'`) |
| A06 | A component line links its sub-assembly's BOM | works today. BOM-3 adds the acyclic rule it lacks |
| A07 (2), A03 (2) | A sub-assembly line costs its own BOM's total; unit cost from the item's standard cost | BOM-3 roll-up (`rollUp` with `itemField` leaf, recursive). The general "read through a link" stays G16-LINKED-READS (audit block 2) |
| A05 (4) | The item's default BOM as a link on the built-in item | not needed: BOM-3 puts `makes` + `isDefault` on the tenant list (a tenant→Item link works today), D8 |
| F02 (11) | Released work orders count as demand (probe `declareLineDemand`) | BOM-5 (`declareItemFlow`, demand) |
| F01 (11) | Material line shows short = required − on hand | partly: BOM-5 shows it per item on the Buying worklist and Stock by item. The per-line figure needs a linked read of on hand (G16 slice 2/3), so it is a seam, not this split |
| F03 (3) | Work order raises a built-in purchase order | BOM-7 drafts built-in POs from the plan through `purchase_order_create`. A per-record Raise into a built-in target stays X5 (audit block 3) |
| E03, E04, F08, P05 (7) | The finished product goes into stock | INV-VALUATION P9 `declareProduction` (its B4); BOM-8 below is that packet, not a second design |
| C02, C03, C03b, E05 (3); B02 (5); D01-D02 (6); C04, E01 (8); D01a (9); D04 (10); G01-G06 (12) | built-in sources, line side fields, take on a move or with cost, totals beside capabilities, approval order, hours, books | outside this split (owners named in MFG-GAPS) |

## 2. The blocks (one general form each, rule 17)

Three new Customize members and one platform capability. No business word enters code; "parts list", "recipe", "kit"
are the owner's labels.

| Block | Member / capability | General form | Narrower on purpose (v1) |
| --- | --- | --- | --- |
| B1 Copy lines × quantity | `declareLineFill` (on screen **"Fill lines from a linked record"**), a Customize member over the existing X29 `lineFills` binding | "A target record's line table is filled from the lines of the record one of its links names, each mapped number multiplied by the target's quantity ÷ the source's batch" | tenant target types; base unit; fill is a snapshot |
| B2 Nested structures | `declareStructure` (**"Lines can contain another list"**) | "A line of record type S may link to another record of S; the platform keeps S acyclic, explodes it to any depth with quantities multiplied, and rolls a declared number (cost) up the tree" | one self-link per line table; depth ≤ 8; fixed-currency roll-up |
| B3 Item flow | `declareItemFlow` (**"Lines count toward stock planning"**) | "The open remainder of a tenant line (item, quantity − settled, date) counts as **demand** or **supply** of that item in its company while its record is in declared states" | ≤ 4 flows per release on the Lists (figure caps); base unit |
| B4 Planning | capability `northstar.planning:capability.plan` (read) and `…:capability.draft` (o1, humanRequired), and one first-party worklist **Planning** beside the Buying worklist | "Net every item's demand against its supply over a horizon, explode make-items through their default structure level by level, and propose buys and makes; a person drafts the proposals they pick" | on read, no stored run; company-level (not per location); lot-for-lot or reorder-up-to |

B1 + B2 compose: `declareLineFill` gains `depth: 'one' | 'all'`; with `all` the fill walks B2's explosion.
B3 + B2 + B1 compose into B4: a make proposal drafts the work order type a `make` flow names and fills it with B1.

## 3. B1 — "Fill lines from a linked record"

### 3.1 Member shape (closed, strict)

```ts
// packages/customization/src/line-fill.ts (new): the member maps 1:1 onto LineFill (line-fill-schema.ts:3-21)
export const DeclareLineFillSchema = z.strictObject({
  kind: z.literal('declareLineFill'),
  schemaVersion: z.literal('v6'),
  label: z.string().min(1).max(60),             // the button: "Fill from parts list", "Add kit"
  recordType: id,                               // target, tenant, company-owned
  lines: id,                                    // its line table (parentScopedChild relation)
  sourceLink: id,                               // a link on the target header to the source type
  sourceLines: id,                              // the source type's line table
  quantity: id,                                 // target header number: "Quantity to make" (scaled by)
  batch: id.optional(),                         // source header number: "This list makes" (divides)
  map: z.array(z.strictObject({ from: id, to: id, scaled: z.boolean() })).min(1).max(24),
  states: z.array(id).min(1).max(12),           // target states the button is offered in
  mode: z.enum(['emptyOnly', 'append']).default('emptyOnly'),   // D4
  round: z.enum(['halfUp', 'up']).default('halfUp'),            // D2
  depth: z.enum(['one', 'all']).default('one'),                 // 'all' needs declareStructure on the source (§4)
  ids: RecordedLineFillIdsSchema.optional(),    // {fillId, operationId, permissionId}; recorded once, never authored
});
```

Apply writes the `lineFills` entry the runtime already serves (no new runtime for `emptyOnly` + `one` + `halfUp`). New
binding keys (`mode`, `round`, `depth`) are optional and absent for every existing fill, so existing releases keep
every byte (the `documentTaxes` pattern).

### 3.2 Arithmetic

Target value = source value × target quantity ÷ source batch (batch absent = 1), **exact**, rounded **once** to the
target field's declared places: half-up (today's `scaledLineValue`) or `up` (ceiling away from zero: whole bolts).
Multi-level (`depth: 'all'`): the product of every level's quantity ÷ batch is carried as an exact rational and
rounded once at the leaf, never per level. A value that rounds to zero keeps today's refusal.

### 3.3 Modes

- `emptyOnly` (today's behaviour, `lineFill.targetNotEmpty`).
- `append`: new lines go after the last line number; existing lines are never edited. A second press from the **same**
  source revision refuses ("These lines were already filled from Frame parts list rev 3; remove them first or fill
  again after it changes.") using the existing claims (`0089`): the claim records the source; the guard reads it under
  the target header lock the fill already takes.
- `replace` is not offered (it would delete or archive lines a person may have edited; D4).

### 3.4 Refusals at apply (plain sentences, owned by the slice)

- target or source is first-party / a line table / not company-owned → "Fill works between record types you built.";
- `sourceLink` not a link from `recordType` to the source type; `sourceLines` not a line table of that type;
- a mapped pair the X29 binder refuses (money, tax, totals, derived targets, structured captures stay excluded,
  X29 record l.4); `scaled` on a non-number;
- `quantity`/`batch` not a number field, or units differing (X29 claim 4);
- `depth: 'all'` without `declareStructure` on the source's line table (§4).

## 4. B2 — "Lines can contain another list"

### 4.1 Member shape

```ts
export const DeclareStructureSchema = z.strictObject({
  kind: z.literal('declareStructure'),
  schemaVersion: z.literal('v6'),
  recordType: id,          // S, tenant, company-owned ("Parts list")
  lines: id,               // its line table
  child: id,               // an optional link ON THE LINE to S ("Sub-assembly"); created by apply if absent (label given)
  quantity: id,            // line number field: how many of the child / item per one S
  batch: id.optional(),    // S header number "This list makes" (default 1)
  item: id.optional(),     // line link to Item (leaf part); a line has an item, a child, or both
  makes: id.optional(),    // S header link to Item: the item this list makes (needed by planning, §6)
  isDefault: id.optional(),// S header yes/no: "Default list for this item" (D8)
  explode: id.optional(),  // line yes/no "Build inside" (phantom): absent = a child line always explodes (D6)
  rollUp: z.array(z.strictObject({         // ≤ 4 rolled numbers, e.g. cost, weight, minutes
    label: z.string().min(1).max(60),
    leaf: z.union([z.strictObject({ lineField: id }),            // a stored number on the line
                   z.strictObject({ itemField: id })]),         // an item field, e.g. standard cost CAD
    currency: z.string().regex(/^[A-Z]{3}$/u).optional(),       // money: fixed currency only (D9)
  })).max(4).default([]),
  ids: RecordedStructureIdsSchema.optional(),
});
```

### 4.2 Acyclic, always (the silent-harm claim)

- **On write.** Any create or update of a line of `lines` that sets `child`, and any **restore** of an archived S or
  line, runs one recursive check in the same transaction: does `child` reach the line's own S through live child links?
  Refused: "Frame cannot contain Sub-frame: Sub-frame already contains Frame (Sub-frame → Bracket → Frame)."
- **Serialized.** Two concurrent writes A→B and B→A each pass a check that cannot see the other. So every write that can
  add an edge first takes `pg_advisory_xact_lock(hashtextextended('northstar.structure:' || tenant|env|company|S, 0))`
  — the docgen pattern (`docgen-capability-executor.ts:410`). Structure edits are rare; one lock per (company, type) is
  the simplest correct order (D7 records it). The check reads under READ COMMITTED after the lock, so it sees the
  other committed edge.
- **Company.** `child` must name an S of the same stored company (refused by name otherwise); a shared (tenant-level) S
  is out of v1.
- **On read, again.** The explosion carries the path and refuses if it meets a repeat ("Frame contains itself through
  …"), so a cycle that ever reached storage (a later restore path, a repointed link from LINK-SET-LATER) is named, never
  looped or truncated. Depth > 8 refuses by name.
- **Where the write hook lives.** The interpreter's line write path, as a declared write rule of the line entity
  (the X3/LINE-ROWS guard pattern), not a SQL trigger: no migration.

### 4.3 Explosion (a Semantic Query)

`query.<S>_explode` (generated): input `{ recordId, quantity? }`; rows `{ level, path, lineId, sId, itemId?, childId?,
quantityPer, extended, rolled… }`, indented order, `extended` = exact product of quantity ÷ batch down the path ×
requested quantity, rounded once to the line field's places + 4 for display. One `WITH RECURSIVE` statement under the
module runtime role, every hop pinned to tenant, environment, the stored company and `archived_at IS NULL`, the path
array for cycle refusal, `depth ≤ 8`, rows ≤ 5 000 (refused beyond). An **archived child** S met on the path refuses by
name, it is never silently skipped (D5). Readable only when the viewer may read S's list and its lines' list with every
field read (the `semantic-query-gateway.ts` total rule); otherwise withheld, never partial.

### 4.4 Roll-up (on read)

Each `rollUp` is a derived value on S's get: Σ over lines of `quantity ÷ batch × (child ? child's rolled value :
leaf value)`, recursively, exact, rounded once to the declared places. A leaf with no value (no standard cost) makes the
roll-up **unstated** with the reason ("Bolt M8 has no standard cost in CAD"), never zero. Money in a fixed currency
only; an item field in another currency refuses at apply. Average cost from stock is the valuation seam (§11), not v1.

### 4.5 Fill with `depth: 'all'`

`declareLineFill` with `depth: 'all'` fills one target line per **leaf** of the explosion (a line with an item and no
child, or a child line whose `explode` is no), carrying the leaf's mapped fields and the multiplied quantity. Leaves of
the same item are **not merged** (each keeps its path; merging is a later option). The same cap (500 lines per press,
D7) and the same claims apply.

## 5. B3 — "Lines count toward stock planning"

### 5.1 Member shape

```ts
export const DeclareItemFlowSchema = z.strictObject({
  kind: z.literal('declareItemFlow'),
  schemaVersion: z.literal('v6'),
  label: z.string().min(1).max(60),          // column wording: "Work orders", "Jobs"
  direction: z.enum(['demand', 'supply']),
  recordType: id, lines: id.optional(),      // lines, or the header itself (a work order's output is on the header)
  item: id, quantity: id,                    // on the line (or header)
  settled: z.union([                          // what is already done, subtracted, never below zero
    z.strictObject({ kind: z.literal('lineStock') }),   // demand: taken on slips minus returned (declareLineStock)
    z.strictObject({ kind: z.literal('field'), field: id }),  // a stored number: "Made so far"
    z.strictObject({ kind: z.literal('none') }),
  ]),
  date: id.optional(),                        // need-by (demand) / due (supply); absent = header date or today
  states: z.array(id).min(1).max(12),         // e.g. Released, In progress (not Draft, not Done, not Cancelled)
  draftStates: z.array(id).max(12).default([]),  // supply only: counted as "Drafted" (D12)
  make: z.strictObject({                      // supply only: planning may draft this type for a make proposal (§6)
    structureLink: id,                        // header link to the S of declareStructure
    fill: id,                                 // a declareLineFill on recordType whose sourceLink is structureLink
  }).optional(),
  ids: RecordedItemFlowIdsSchema.optional(),
});
```

### 5.2 What it changes on the Lists

Apply appends, to the Buying worklist and Stock by item, one figure sum per flow (`rows` = the flow's line query,
`within` = its states, `remaining` = quantity − settled), and adds it into **Committed** (demand) or **On order**
(supply). Today's `incoming` and `open_demand` keep their meaning and are shown as *Purchase orders* and *Sales orders*;
**Committed** = sales orders + every demand flow; **On order** = purchase orders + every supply flow; projected =
usable + on order − committed, so the figures the owner asked for are on one row: on hand, committed, on order, reorder
point, projected, suggested. Caps: sums 8 → 12 and totals 6 → 8 (`schemas.ts:2055-2057`), bounded and refused past
four flows by name. A flow whose query the viewer cannot read refuses the List by that query's name (REPLENISHMENT
claim 3): a list that silently drops a demand source under-buys.

### 5.3 Refusals

Not a tenant, company-owned type; `item` not a link to Item; `quantity`/`settled.field` not a number in the item's
base unit (X39 follows); `settled: lineStock` without `declareLineStock` on that line table with the same item and
quantity fields; `states` including a state the type can never leave by person or that is the first state (D12 counts
drafts separately); `make` whose `fill.sourceLink` is not `structureLink` or whose source is not S.

## 6. B4 — Planning across open orders (light MRP)

### 6.1 The read: `northstar.planning:capability.plan`

A registered read capability (the VALUATION pattern: "a registered canonical read capability", VALUATION claim 1),
compiled into the query catalog as `query.planning_run`. Input: `{ horizonDays (1-180, default 60), itemIds? (≤ 200) }`;
the company is the List's one company. It reads **only declared, authorized queries** (the figures rule): posted stock
balance at usable locations, reservations, released PO lines − received with `expected_date`, released SO lines −
shipped with `requested_date`, every B3 flow, item replenishment fields, every B2 structure with `makes` and `isDefault`.

Algorithm (deterministic, exact decimals, one statement snapshot):

1. **Low-level code** for each item: 0 if no structure uses it, else 1 + the max level of any default structure that
   contains it (B2 is acyclic, so this terminates; depth ≤ 8).
2. For each level 0..8, for each item at that level, walk its dated events in date order (supply on its date, demand
   on its need-by date; undated = today): projected = usable + supply − demand (the Buying worklist's rule: open demand
   already holds reserved units, so reservations are not subtracted twice).
3. When projected would fall **below the floor** (reorder point if set, else 0, D16): propose an order for the deficit,
   lot-for-lot, or up to *reorder up to* when the item has one (D15); **due** = the date of the event that breaks the
   floor; **order by** = due − lead time days (D13; earlier than today = "late", shown, not refused).
4. **Buy or make.** An item with a default structure (`makes` = item, `isDefault` yes, live) and a supply flow with
   `make` is a **make**; otherwise **buy**. Two live default structures for one item → the row says "Frame has two
   default parts lists" and proposes nothing for it (D8: name the ambiguity, never guess).
5. A make proposal adds **dependent demand** to each component (explosion of one level, quantity ÷ batch, `explode`
   = yes lines exploded through, as §4.5), dated at its order-by date; lower levels see it because they run later.
6. Drafted supply (B3 `draftStates`, draft POs) is counted as supply and shown in its own column (D12), so a re-run
   after drafting proposes nothing new for the same demand (**I8**).

Output rows: `{ item, level, kind: buy|make|none, quantity, due, orderBy, late, supplier?, structure?, why[] }` where
`why` lists the demand rows that created it (pegging for display, not stored). The **proposal digest** is SHA-256 of
the canonical rows; it is returned with the rows.

### 6.2 The press: `northstar.planning:capability.draft`

Operation `operation.planning_draft`, tier o1, **`humanRequired`**. Input: `{ digest, picks: [{item, kind}] (≤ 200) }`.
Under one transaction: recompute the plan; if the digest differs → refuse "The plan changed since you looked; review it
again." (the X29 `stalePreview` / LINKED-STEP stale pattern). Then:

- **Buys**: group picks by (supplier, currency); one **draft** purchase order per group through
  `operation.purchase_order_create` and its line create (`builder.ts:777-800`), `expected_date` = earliest due, unit cost
  defaulted from standard cost as today (REPLENISHMENT "PC"). Supplier = item preferred supplier, else last supplier;
  none → the press refuses by name ("Choose a supplier for Bolt M8."). All or nothing (I10): the refusal names every
  pick it cannot draft, and nothing is drafted.
- **Makes**: one draft record of the flow's type per pick through that type's own create op (the docgen route,
  `docgen-capability-executor.ts:384-395`), header item, quantity, due date and `structureLink` set, then its
  `make.fill` runs in the same transaction (B1, `depth` as declared).
- Deterministic record IDs from (operation, idempotency key, pick) (`pressRecordId`, docgen `:101-107`), so a retried
  press replays its receipt and drafts nothing twice. An advisory key on (tenant, environment, company, 'planning')
  serializes two presses.
- Nothing is released, received, issued or posted. Drafts are released by a person on each document as today.

### 6.3 The worklist

**Planning**: one first-party List in Inventory beside the Buying worklist (a worklist of `item_list`, as
REPLENISHMENT), read-only rows from `query.planning_run`, views *To buy*, *To make*, *Late*, and the bulk action
**Draft selected** bound to `operation.planning_draft`. It is generic (it reads declarations, never a business word),
so it is not a one-off screen; a tenant-built type reaches it only through B2/B3 declarations.

## 7. Invariants

| # | Invariant | Kept by |
| --- | --- | --- |
| I1 | A fill is a snapshot: editing or archiving the source later never changes filled lines | copy at press; no live link from line to source line |
| I2 | Filled quantity = exact product of every level's quantity ÷ batch × target quantity, rounded once at the leaf | §3.2; rational carry |
| I3 | Source, target, every structure hop and every planning input are in the target's stored company | stored-company scoping at each hop (X29 claim 1) |
| I4 | No structure cycle is ever stored; an explosion that meets one refuses, never loops or truncates | §4.2: lock + recursive check on write and restore; path check on read |
| I5 | Every walk is bounded: depth ≤ 8, explosion ≤ 5 000 rows, fill ≤ 500 lines, plan ≤ 200 picks | refused by name |
| I6 | An archived or unreadable hop refuses or withholds; never a partial explosion, roll-up, figure or plan | §4.3, §5.2, §6.1 |
| I7 | Nothing here moves stock or money. Stock moves only through `declareLineStock` (person-confirmed) and receipts | no posting binding in any block |
| I8 | Plan → draft → plan proposes nothing new for unchanged demand | drafts counted as supply (§6.1 step 6) |
| I9 | Planning's projected for today equals the Buying worklist's projected for every item | same declared sources, same rules (oracle O5) |
| I10 | Drafting is all or nothing, person-confirmed, fenced by the digest the person saw, replay-safe | §6.2 |
| I11 | Base unit only; a differing unit refuses | X29 claim 4; X39 follows |
| I12 | A rolled money value adds one fixed currency only; a missing leaf makes it unstated, never zero | §4.4 |

## 8. AI capability first

- Every block compiles into the catalog: B1's fill operation (already plannable, `catalog.ts:278`), B2's explosion
  query and roll-up fields, B3's figures (on the Lists' queries), B4's `query.planning_run` and
  `operation.planning_draft`. The five tools reach them with no new tool (AI-COVERAGE §A).
- The drafter gets three kinds (`declareLineFill`, `declareStructure`, `declareItemFlow`) with guidance text naming the
  shape: "A parts list, recipe or kit is a record type with a line table; a line that is itself a list links to the
  same record type (declareStructure)…". Each packet adds its kind; the eval line is one task per kind.
- Agent tasks added to the eval set (packet P6): "what do I need to buy for next week's orders?" (reads the plan),
  "draft the purchase orders for the frames" (plans `planning_draft`, waits for the person's yes: `needsYes`,
  `operations-agent/src/risk.ts`), "how much does one Frame cost to build?" (reads the roll-up).
- Unattended runs: none (AI-COVERAGE §C). The assistant proposes; a person presses (D17).

## 9. Build packets (each about one day for one Opus lane)

Shared registries every new member touches: `customization/src/patch.ts` (`CUSTOMIZATION_PATCH_KINDS`,
`ChangeMemberSchema`), `UPGRADE_PATCH_KINDS` + replay fixture, `render.ts`, `ai-draft-kinds.ts`, `apply.ts` dispatch,
`canonical-model/src/reader-rungs.ts`. These are one-line additive edits that `scripts/regen-shared.mjs` and the
renumber scripts resolve; they are named so a lane expects the merge, not avoided.

| Packet | What | Main files (new unless marked) | Migration / rung / Critical | Depends on | Size |
| --- | --- | --- | --- | --- | --- |
| **BOM-1 FILL-MEMBER** | `declareLineFill` member over X29 (`one`, `emptyOnly`, `halfUp`), apply refusals, preview text, drafter kind, Customize screen form | `customization/src/line-fill.ts`, `apply/line-fill.ts`, the form file; edits `patch.ts`, `render.ts`, `ai-draft-kinds.ts` | none / none / no | — | 1 d |
| **BOM-2 FILL-APPEND** | `mode: append` with the same-source refusal on claims; `round: up` in `scaledLineValue` | edits `canonical-model/src/line-fill*.ts`, interpreter line-fill block (`:1430-1715`, `:3057-3191`) | none / operation rung (new floor for the keys) / no | BOM-1 | 0.5-1 d |
| **BOM-3 STRUCTURE** | `declareStructure`: child link, acyclic write rule with the lock, explosion query, roll-up on read, drafter, form | `canonical-model/src/structure.ts`, `customization/src/apply/structure.ts`, `postgres-provider/src/structure-read.ts`; one hook in the interpreter's line write path | none / query rung + operation rung / no | — (parallel with BOM-1) | 1-1.5 d |
| **BOM-4 FILL-DEEP** | `depth: all` (fill from the explosion's leaves, rational carry) | edits `canonical-model/src/line-fill.ts`, interpreter line-fill block, `structure-read.ts` (call only) | none / operation rung / no | BOM-2, BOM-3 | 1 d |
| **BOM-5 ITEM-FLOW** | `declareItemFlow`; Buying worklist and Stock by item gain Committed / On order from flows; figure caps raised | `canonical-model/src/item-flow.ts`, `customization/src/apply/item-flow.ts`; edits `schemas.ts:2015-2060`, `list-declarations.ts:1011-1240`, `runtime/src/list-behavior/figures.ts` | none / surface rung / no (domain list declarations: release lineage rebuilt, pre-tenant) | — (parallel with BOM-1, BOM-3) | 1 d |
| **BOM-6 PLAN-READ** | Catalog fields lead time (days) and preferred supplier (link to Party); `query.planning_run`; the Planning List (read only) | `postgres-provider/src/planning-run.ts`, `domain/src/inventory/planning.ts`; edits `domain/src/catalog/definition.ts`, `list-declarations.ts` | item columns via the materializer (lineage re-baseline, ADR-0066), no SQL migration / query rung / **mount chain** (catalog) | BOM-3, BOM-5 | 1-1.5 d |
| **BOM-7 PLAN-DRAFT** | `operation.planning_draft` (digest fence, grouping, deterministic ids, make drafts + fill), the bulk action, agent eval tasks | `postgres-provider/src/planning-draft.ts`; edits `planning-run.ts`, the Planning List, eval fixtures | none / operation rung / no (creates drafts through existing create ops) | BOM-6, BOM-1 (BOM-4 for deep make fills) | 1 d |

**Parallel waves.** Wave 1: BOM-1, BOM-3, BOM-5 — disjoint new files; shared edits are registry lines only; BOM-5 alone
touches `list-declarations.ts` and `schemas.ts`. Wave 2: BOM-2 (after BOM-1), then BOM-4 (after BOM-2 + BOM-3) in
parallel with BOM-6 (after BOM-3 + BOM-5; it touches the catalog definition, so it runs alone on the mount chain).
Wave 3: BOM-7. Critical path BOM-3 → BOM-6 → BOM-7: about 3.5 lane-days. All seven: about 7 lane-days.

**Not in this split (named seam, §11):** **BOM-8 = INV-VALUATION P9 INV-PRODUCE-1** (`declareProduction`): a work
order issues its components to WIP and receives its finished item from WIP. It is Critical (posting kernel), and its
place in the kernel chain is set by INV-VALUATION §8. Planning works without it, because a make draft counts as supply
by quantity. A manufacturer cannot finish a build until it lands (D18).

## 10. Tests: oracles and expected-red controls

Oracles (pure TypeScript, in `test/helpers/bom-oracle.ts`, used by unit and PostgreSQL tests):

- **O1 explosion oracle**: a naive recursive walk with exact rationals over an in-memory graph. Property test: 200
  seeded random DAGs (≤ 30 nodes, ≤ 8 deep, random batches and quantities) → SQL explosion rows and roll-ups equal the
  oracle's, byte for byte after canonical decimal text (BOM-3, BOM-4).
- **O2 cycle oracle**: random edge insertions; the write is refused exactly when the oracle's reachability says it
  would close a cycle (BOM-3). Concurrency case: two sessions add A→B and B→A behind a barrier; exactly one commits.
- **O3 fill oracle**: filled quantities equal `oracle(quantity ÷ batch × …)` rounded once, for `halfUp` and `up`;
  includes 3 × (1 ÷ 3) = 1, not 0.99 (BOM-2, BOM-4).
- **O4 MRP oracle**: a textbook netting fixture computed by hand and pinned as a table (a two-level product: Frame =
  2 Sub-frame + 4 Bolt; Sub-frame = 3 Tube; on hand, open SO, open PO, reorder points, lead times): planned buys and
  makes, due and order-by dates equal the table; plus a property test against a small reference planner in the oracle
  file (BOM-6).
- **O5 cross oracle**: for every item in the composed seed, Planning's today-projected equals the Buying worklist's
  projected (I9) (BOM-6).
- **O6 idempotence**: plan → draft all → plan returns no proposals; retrying the draft press with the same key creates
  nothing (I8, I10) (BOM-7).

Expected-red controls (one per silent-harm claim; manifest `test/evidence/<packet>.expected-red.json`):

| Packet | Mutation | Test that must turn red |
| --- | --- | --- |
| BOM-2 | drop the same-source check in `append` | double press appends twice |
| BOM-2 | round per call instead of once (`up`) | O3 3 × 1/3 case |
| BOM-3 | remove the advisory lock | O2 concurrent A→B / B→A both commit |
| BOM-3 | drop the restore-path check | restore closes a cycle |
| BOM-3 | drop the company predicate on a hop | foreign child counted |
| BOM-3 | drop `archived_at IS NULL` on a hop | archived child exploded instead of refused |
| BOM-3 | treat a missing leaf cost as 0 | roll-up stated instead of unstated |
| BOM-4 | round per level | O1/O3 multi-level case |
| BOM-5 | `remaining` not floored at zero | over-taken line lowers Committed below truth |
| BOM-5 | skip authorization of a flow query | List served with a withheld source |
| BOM-6 | omit dependent demand | O4 component buy missing |
| BOM-6 | process an item before its low-level code | O4 component under-planned |
| BOM-6 | omit drafted supply | O6 re-run proposes again |
| BOM-7 | skip the digest compare | stale plan drafted |
| BOM-7 | non-deterministic draft id | retry drafts twice |
| BOM-7 | grant check skipped for the PO create | a principal without PO create drafts one |

## 11. Seams with parallel work (named, not designed)

- **INV-VALUATION** (`INV-VALUATION.md` on `packet/INV-VALUATION-DESIGN`). Seams:
  (a) **Production.** Its B4 `declareProduction` (record, planned-quantity field, component-line relation, output-line
  relation, close transition) is the only writer of WIP and finished stock. BOM-5's `make` flow names the same record,
  and must name the same planned-quantity field and component lines. The rule: when a record type has
  `declareProduction`, apply refuses a `declareItemFlow` on it that disagrees, and BOM-6 reads production's component
  lines as demand and its planned output as supply. `declareItemFlow` stays for records that are not production
  (jobs, repair orders, rentals). The design read checks this pairing.
  (b) **Roll-up leaf cost.** v1 reads a line field or standard cost. An `averageCost` leaf reads INV-VALUATION's B8
  valuation reads behind its `inventory.cost.read` permission (its D11). If D11 also puts **standard cost** behind
  that permission, BOM-3's `itemField` leaf on a standard cost field inherits it, and the roll-up is withheld from
  others (I6), not shown at zero.
  (c) **Method.** Planning is quantity only. It never reads moving average or FIFO, and the only money it touches is
  the standard cost that defaults a PO line, as today. Nothing here writes cost facts, WIP facts or journals.
  (d) **Kernel chain.** BOM-1..7 touch no kernel file, so they run in parallel with INV-VALUATION's chain. BOM-8 is
  its P9.
- **MFG-AUDIT-1**: mapped in §1.1. Outside B1-B4 (routings, work centres, capacity, the money side) is not in this split.
- **PARTS-FROM-STOCK**: B3 `settled: lineStock` reads its slips (taken − returned); stock still leaves only by its
  person-confirmed take.
- **X5-DOCGEN**: B4 make drafts use the same create-through-the-target's-op route; a Phase can still Raise a work order
  and the work order then Fills from its parts list (composition, no new code).
- **ROLLUPS**: B2 roll-up is a recursive sibling of the one-level total of totals; it does not change
  `aggregandTotal`.
- **CUSTOMIZE-FORMS**: the three forms follow its form pattern; if that packet owns a shared form registry, BOM-1/3/5
  each add one entry.

## 12. Owner decisions (each with the recommended choice; the design proceeds on it)

| # | Decision | Recommended |
| --- | --- | --- |
| D1 | Fill targets | Tenant-built types only in v1 (a work order, job or tenant Quote). A kit on the first-party sales order is a later member on that line table. |
| D2 | Rounding of multiplied quantities | Exact, rounded once at the end; half-up by default, `up` per fill for whole units. |
| D3 | Fill: snapshot or live | Snapshot. Template edits never change filled records. |
| D4 | Second press | `emptyOnly` default; `append` optional and refuses the same source revision twice; no `replace`. |
| D5 | Archived sub-list met in an explosion | Refuse by name; never skip. |
| D6 | Sub-list line: explode or keep | Explode by default (phantom); optional per-line "Build inside" field; a kept line is demand for its item. |
| D7 | Bounds and serialization | Depth 8, 500 lines per fill, 5 000 explosion rows, 200 picks; one advisory lock per (company, structure type) on edge writes. |
| D8 | Which list makes an item | An explicit "Default list for this item" flag; two defaults → named, nothing proposed. |
| D9 | Cost roll-up source | A line cost field or item standard cost, one fixed currency; average cost waits for INV-VALUATION. |
| D10 | Who sees rolled cost | Whoever reads the list's lines and the item fields it reads (no new permission). |
| D11 | Plan stored or on read | On read; the press is fenced by the digest the person saw. |
| D12 | Drafted documents in the plan | Counted as supply and shown in their own column. |
| D13 | Lead time and supplier | Add item fields Lead time (calendar days) and Preferred supplier; fall back to last supplier; none → refuse that pick by name. |
| D14 | Horizon and buckets | Dated events, no buckets; horizon 60 days by default, 1-180. |
| D15 | Lot sizing | Lot-for-lot, or up to "Reorder up to" when set; minimum and multiple later. |
| D16 | Safety stock | The reorder point is the floor the plan keeps above. |
| D17 | Assistant autonomy | Read and propose freely; drafting needs the person's yes; no unattended runs. |
| D18 | Receiving the made item (BOM-8) | Build it as INV-VALUATION P9 `declareProduction`, not as a second stock block here. Planning ships first on quantity. |
| D19 | Plan sequencing (§12.9 puts BOM in N6) | Accept the owner's 2026-12-11 direction; the loop condition is met. |
| D20 | Per-location planning | Company level in v1; per-location reorder points stay deferred (REPLENISHMENT). |

## 13. Test it yourself (when BOM-1 to BOM-5 have landed)

1. Customize: **Parts list** (Name, Makes: Item, This list makes: number) with lines (Item, Quantity, Sub-list: link to
   Parts list); declare *Lines can contain another list*. **Work order** (Item, Quantity, Parts list link, states
   Draft → Released → Done) with Parts lines (Item, Quantity); declare *Fill lines from a linked record* and *Lines
   count toward stock planning* (demand, Released).
2. Sub-frame = 3 Tube. Frame = 2 Sub-frame + 4 Bolt. Try to add Frame as a line of Sub-frame: refused, naming the path.
3. Work order for 5 Frame, Fill (`depth: all`): 30 Tube and 20 Bolt.
4. Release it: the Buying worklist shows Tube Committed 30 and Bolt Committed 20.
