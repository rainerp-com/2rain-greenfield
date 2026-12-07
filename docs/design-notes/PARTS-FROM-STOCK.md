# PARTS-FROM-STOCK · lines on a Customize-built record take parts from stock and put them back

Design only. No product code and no migrations. Cloud lane, 2026-12-06, from `origin/main` `79fdcdac3` (migration top
0127, operation reader top 44). Packet record: `docs/execution/packets/PARTS-FROM-STOCK-DESIGN.md`.

**Amended 2026-12-06** per the Critical design read `docs/execution/reviews/PARTS-FROM-STOCK-design-read.md` (BUILD
WITH AMENDMENTS). Every item was checked against `origin/main` `79fdcdac3`. All 18 are adopted, two with a different
mechanism (A5, A7). §13 lists each one, where it was checked and what changed. Option B (minted slips, kernel
untouched) stands.

**Amended again 2026-12-06** per the confirming read `docs/execution/reviews/PARTS-FROM-STOCK-design-confirm.md`
(BUILD WITH AMENDMENTS N1–N8), folded in by the slice 1 build lane (`packet/PARTS-FROM-STOCK-1`). §14 lists each one,
the sentences it changed and the slice that owes it. N3 corrected a false claim: G13 cannot count the slips (§5.3).

Read for this note: `docs/design-notes/X9-DOCUMENT-STOCK-POSTING.md`, `docs/design-notes/X22-INVENTORY-POST-BIND.md`,
the X9 and X22 packet records (`X9-S1A`, `X9-S1B`, `X9-S2`, `X9-S3`, `X22-S1A`, `X22-S1B`),
`docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md` (rows S04, S09, S35 and S36), `docs/design-notes/X3-GUARDED-MOVES.md`,
and `docs/design-notes/X5-DOCGEN.md` on `origin/packet/X5-DOCGEN-DESIGN` (not merged, so §9 depends on it).

**Verdict.** A Customize-built type can reach the existing stock posting (`documentStock/v3`, migrations 0099–0101)
**without changing the posting kernel and without a new SQL migration**. It cannot do so by putting the stock binding
on the work order itself, because the kernel's rules for a posting document do not fit a working record (§2.2). The
recommended block mints two small **stock slip** record types beside the work order, a draft step that fills a slip
from the work order's lines, and guards that keep the work order's moves and line edits in step with the slips.
Partial return of one line is the only owner-visible thing v1 does by full return plus re-issue. A line-level partial
return is a later kernel slice and an owner choice (§11, door D3).

## 1. The problem in plain words

The rental shop's yard repairs a returned excavator on **repair order RP-4**, a record type the owner built in
Customize. RP-4 has a lifecycle Open → Parts used → Done → Invoiced (plus Cancelled) and a **Lines** table. Each
line has a description, an optional link to an **Item**, a quantity and a price. Mechanic Sam adds:

| # | Line | Item | Qty | Price |
| - | ---- | ---- | --- | ----- |
| 1 | Hydraulic hose 1/2" | HOSE-12 (stocked, base unit m) | 2 | 85.00 |
| 2 | Hose clamp | CLAMP-8 (stocked, each) | 4 | 6.00 |
| 3 | Labour | none | 1.5 | 135.00 |

RP-4 takes its parts from **Van 2**, a location linked on the header. When Sam presses **Parts used**, the shop wants
2 m of hose and 4 clamps to leave Van 2's stock at their moving-average cost, charged to RP-4 as the cost object.
Labour has no item and moves nothing. If Sam reopens RP-4 and changes the clamps to 3, one clamp goes back. If the
customer cancels, every part goes back. A fabricator does the same on a job's material lines, and a handyman does it
on a call's parts lines, choosing a different moment.

Today the owner can build RP-4 and its lines (audit S35 accepted) but no Customize block turns stock posting on. The
declaration exists only in hand-edited fixtures (`test/helpers/document-stock-fixture.ts:23-99`).

## 2. What exists and is reused

### 2.1 Reused unchanged

| Piece | What it gives us | Where |
| --- | --- | --- |
| Stock binding v3 | issue and full return, `quantityOnly` or `movingAverage` | `packages/canonical-model/src/document-posting-schema.ts:61-72` |
| Engine roles | `effectiveAt` (header instant), line `quantity` (≤ 20 integer and 18 fractional digits), `unit` (text), line `item` and `location` links, `costObject` link on header or line; return roles `effectiveAt` and `originalIssue` | `packages/canonical-model/src/inventory-document-posting.ts:89-136` |
| Reader floors | rungs 26, 27 and 28 for issue, return and valued stock, derived from present declarations | `inventory-document-posting.ts:31-35`, `packages/canonical-model/src/document-posting-engines.ts:47-68` |
| Declaration checks | confirmation `humanRequired` (`document-posting.ts:288-289`), return shape and same costing as its active issue (`:296-319`), lines are a required company-scoped child (`:321-342`), cost object (`:345-361`), roles (`:366-430`), posted state terminal and only the engine reaches it (`:451-468`), header frozen outside the initial state and an update operation required (`:469-495`), transition permission (`:496-506`) | `packages/canonical-model/src/document-posting.ts` |
| Release admission | company ownership from the definition and storage (`:138-158`), cost-object types need a company-scoped read with a label field (`:159-171`), the dependency chunk must match (`:225-240`) | `packages/compiler/src/document-posting-admission.ts` |
| Dependency sets | v5, v6 and v7 roots, valued cost reads from `stock-cost-inputs.json` | `packages/compiler/src/document-stock-dependencies.ts:9-104` |
| Kernel | one transaction: grant, source lock, guarded state change, movements, facts, occurrence, replay | `packages/postgres-provider/src/inventory-posting-service.ts:1029-1045`, `document-stock.ts:44-124`, `document-stock-executor.ts:49-67` |
| Exactly once | one consumed grant per source record, one full return per original transaction, one reversal per movement | `db/migrations/0099_document_stock_issue.sql:20-21`, `0100_document_stock_return.sql:3-5`, `0101_document_stock_valued.sql:2-3` |
| Negative stock | company policy `reject` (the default), `allowWithFlag` or `allow` | `inventory-posting-service.ts:4634-4646` |
| Backdate bound | a company's `maximumBackdateDays` refuses an older effective date | `inventory-posting-service.ts:4410-4420` |
| Stock accounting | X22 rails post frozen relief once a company is enrolled | `docs/execution/packets/X22-S1B-RAILS.md` |
| Customize company ownership | a type created `entityOwned` gets a non-null company column, and its line table inherits it | `packages/customization/src/apply/record-type.ts:149,194`, `apply/line-table.ts:199,271` |
| Cost-object registration | adding a type to `costObjects` and binding the relation | `packages/customization/src/apply/ledger-cost-object.ts:78-82` |
| Recorded IDs | IDs derived from a stem, recorded once before save, an authored `ids` refused | `packages/customization/src/billing-binding.ts:105-162` |
| Header edits only in the initial state | a Customize document editor with a lifecycle sets the header update precondition to the initial state, and line writes inherit it as a parent guard. Lines are therefore editable **in** the initial state and nowhere else. A host without a lifecycle has no such guard. | `packages/customization/src/apply/editor.ts:102-116`, `apply/line-table.ts:270`, `packages/postgres-provider/src/module-runtime-interpreter.ts:5235-5248,5916-5921` |
| Move guards | a rule bound to moves, TRUE-only, evaluated in the move's own transaction after the row lock | `docs/design-notes/X3-GUARDED-MOVES.md:7-40` |
| Aggregate over linked records (G13) | count, sum, min or max over linked records. **Not reusable here** (N3): it refuses to count a record type a registered capability writes, and the slip and return are written by the issue, return and draft capabilities (§5.3) | `packages/canonical-model/src/filtered-aggregates.ts:137-142,212-240` |
| Item stocking policy | `Stocked` or `Non-stocked` on the item | `packages/domain/src/catalog/definition.ts:72,367` |

### 2.2 Why the binding cannot sit on the work order itself

Five kernel rules make a working record a poor posting document. Each protects stock and is not weakened here.

1. The posted state must be terminal, and no declared move may enter or leave it (`document-posting.ts:451-468`).
   RP-4 must keep going after Parts used, to Done and Invoiced.
2. A source record posts once (`0099:20-21`, unique on source entity and record). RP-4 could never take a second
   batch of parts.
3. A return mirrors **all** movements of the original (`0100:3-5`, X9 Ruling 1). RP-4 could not return one clamp.
4. The header is frozen outside the initial state (`document-posting.ts:469-495`).
5. The return is a different header type with a required link to the issue (`document-posting.ts:296-319`).

So the X9 design's **terminal stock sub-document** is the right shape (X9 note, "A job can reopen"). The fixture
already declares a renamed document with item, location and cost-object links on a custom line
(`document-stock-fixture.ts:80-99`). The missing piece is a block that mints that sub-document for the owner and
fills it from the work order's lines.

### 2.3 What does not exist yet

- No Customize member writes a `documentPosting` stock block. `declareJournalCostObject` only rebinds a ledger
  journal (`apply/ledger-cost-object.ts:23-27`).
- No step creates records of one type from another type's lines. X5-DOCGEN `create` copies values but has no
  outstanding-quantity logic (`X5-DOCGEN.md` §2.1).
- "No slip waiting", "every part back" and "every line settled" are read from slips and returns that capabilities
  write, which G13 refuses to count (N3). A new operand, `lineStock`, gives all three (§5.3).
- The kernel does not check `inventory_policy`. A non-stocked item on an issue line would post a movement, so the
  block must filter it out before the slip.
- The kernel does not know a slip came from a host line. It confirms whatever a Ready slip holds. Everything that
  keeps a slip true to its host (who may create one, how old it may be, whether the host's lines may change while it
  waits) sits in the block, not the kernel (§4.2, §5).

## 3. Options

| Option | What it is | Kernel change | Verdict |
| --- | --- | --- | --- |
| A. Bind stock on the host | `documentStock` directly on RP-4 | Yes: non-terminal posting, repeat posts per record, partial returns, header edits after post | Refused. It weakens five kernel invariants (§2.2). It is a one-way door on posting semantics for a convenience. |
| B. Minted stock slips (**recommended**) | The block mints a slip and a return type beside the host, a draft step that fills a slip from outstanding lines, and guards on the host's moves and line edits | None. It reuses v3, 0099–0101 and rungs 26–28 | Fits the kernel as built. Owner-visible limit: a quantity cut is a full return plus re-issue of that slip. |
| C. B plus line-level partial return | as B, plus a new `documentStock/v4` return of chosen lines and quantities | Yes: replace the one-full-compensation key with quantity-bounded lineage (Critical, migration) | Later slice (§10 slice 6), only if owners hit the re-issue path. Door D3. |
| D. Host-move workflow posts the slip | a workflow on the host's move drafts and posts the slip | Needs posting without a person | Refused. Every stock post requires a person's confirmation (`document-posting.ts:288-289`, X9 A7). A workflow may still *draft* a slip later. |

**Recommendation: B now, C if needed.** B is a building block that any record type with a lines table can use
(repair order, fabrication job, handyman call, kit build) and changes nothing in the posting kernel.

## 4. The Customize patch kind

### 4.1 Name and shape

`declareLineStock`. On screen: **"Lines take stock"**. The name says what it does without a business word.

```ts
// packages/customization/src/line-stock.ts (new)
const id = CanonicalIdSchema;
export const RecordedLineStockIdsSchema = z.strictObject({
  /** custom_<host stem>_<line table stem>_stock, plus _<n> from the second block on the same line table (§4.2). */
  stem: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/u),
  slipEntityId: id, slipLineEntityId: id, returnEntityId: id,
  issueOperationId: id, returnOperationId: id,
  takeOperationId: id, putBackOperationId: id, discardOperationIds: z.array(id).length(2),
  issuePermissionId: id, returnPermissionId: id, draftPermissionId: id,
  /** One guard rule per guarded target state, plus the line-edit rule. Bounded by the host's machine, not a constant. */
  guardRuleIds: z.array(id).min(1),
});
export const DeclareLineStockSchema = z.strictObject({
  kind: z.literal('declareLineStock'),
  schemaVersion: z.literal('v6'),
  /** A tenant, company-owned record type (not itself a line table). */
  recordType: id,
  /** Its line table: the parent relation (parentScopedChild of recordType). */
  lines: id,
  /** What the lines hold, in the business's own word ("parts", "material", "stock"). Default: the line table's label. */
  noun: z.string().min(1).max(40).optional(),
  /** Line link to Item (first-party item family). May be optional: lines without an item move nothing. */
  item: id,
  /** Line number field: the quantity, in the item's base unit unless `unit` says otherwise. */
  quantity: id,
  /** Optional line field naming the unit. When set and not the item's base unit, the take refuses (§4.3). */
  unit: id.optional(),
  /** Where stock comes from: a link to Location on the line, or one on the header ("Take from"). */
  location: z.discriminatedUnion('on', [
    z.strictObject({ on: z.literal('line'), link: id }),
    z.strictObject({ on: z.literal('header'), link: id }),
  ]),
  /** When stock leaves. Each business chooses; nothing is fixed. */
  take: z.discriminatedUnion('when', [
    z.strictObject({ when: z.literal('move'), moves: z.array(id).min(1) }), // lifecycle moves of recordType
    z.strictObject({ when: z.literal('line') }),   // a "Take from stock" action on each line
    z.strictObject({ when: z.literal('button') }), // a "Take <noun> from stock" action on the record
  ]),
  /** Moves that need every line settled first ("the work is finished"). Recorded at save; see §4.4 for the default. */
  settledOn: z.array(id).optional(),
  /** Moves that need everything back first (for example Cancel). Put back is always offered by hand too. */
  putBackOn: z.array(id).default([]),
  /** "withCost" = movingAverage (frozen relief, X9-S3); "quantityOnly" = no money. Fixed once published (D8). */
  costing: z.enum(['withCost', 'quantityOnly']),
  /** Recorded once before the change is saved; never authored (bindRatePlan R16). */
  ids: RecordedLineStockIdsSchema.optional(),
});
```

`moves`, `settledOn` and `putBackOn` name the host's transition operations (`operation.<type>_action_<name>`,
`apply/lifecycle.ts:175-196`). They are the IDs the owner sees as move buttons. There is no fixed cap on how many: a
lifecycle has up to twelve states (`packages/canonical-model/src/line-rows.ts:18`), and X3 makes a guard bind every
move into a guarded state (X3 A3), so the only rule is that each ID is a move of the host's machine (L6).

### 4.2 What apply writes

Everything is written on a copy and committed only if every check passes, as `bindRatePlan` does
(`apply/billing-binding.ts:1-14`). The IDs use stem `custom_<host stem>_<line table stem>_stock`, so two line tables
on one record type never share an ID (A8). A block declared again on a line table whose earlier block was retired
gets the next free suffix (`_2`, `_3`), recorded once, because recorded IDs replay forever. In the labels below,
`{Noun}` is the declared `noun` or, by default, the line table's label.

1. **Slip** type `<Record label> {noun} slip`, `entityOwned`, with a required header link to the host and a
   UTC-instant `Taken at` field. It is registered in `costObjects` with the host as the cost-object type, at header
   scope. Lifecycle: Draft (initial) → Ready (move by the draft step) → **Taken** (engine only, terminal), and
   Ready → Discarded (ordinary move, terminal).
2. **Slip lines**: required links to Item and Location, an exact quantity with the host field's scale, a required
   unit text field, and a required link to the host line it came from. That is 3 of the 4 line links allowed
   (`packages/canonical-model/src/line-rows.ts:11`).
3. **Return** type `<Record label> {noun} return`: header instant, a required link to the slip (`originalIssue`), a
   required header link to the host (so the host can count its returns, §5.3), Draft → Ready → **Returned** (engine
   only), and Ready → Discarded.
4. **Only the draft step makes or readies a slip or return** (A2). Every Customize type gets create, update, archive
   and restore operations (`apply/record-type.ts:354-382`), and the kernel needs a header update operation that
   refuses outside the initial state (`document-posting.ts:483-495`). For the slip and return types apply therefore
   writes:
   - no create operation, and no Draft → Ready move operation. The draft step writes those rows and that state
     itself, as a capability executor does. The Draft → Ready transition is still declared on the machine, because
     the kernel requires a declared transition into Ready (`document-posting.ts:457`); it is declared and performed
     by the draft capability (N7). If a transition without a generic operation does not compile, the equally safe
     fallback is the ordinary "initial state only" precondition: the draft step creates and readies a slip in one
     transaction, so no committed slip is ever in Draft;
   - the update operation with a precondition that holds in **no** state. The kernel's freeze check only asks that it
     refuse outside the initial state (`document-posting.ts:488-495`), so refusing in Draft too passes it;
   - no archive or restore operation;
   - the slip line's create, update and archive operations under the same rule, because lines are written only with
     their slip.
   No role grant and no form can reach a path that does not exist. Discard (Ready → Discarded) and the engine's
   confirmation stay ordinary operations with their own permissions. The second defence is in the arithmetic: a Taken
   slip line under this host that matches no current line of this host counts as "to put back" (§4.3).
5. Two engine operations on `northstar.inventory:capability.posting`, both `o1` with human confirmation: the issue
   (`documentStock/v3`, `effect: issue`, `costing` = `movingAverage` or `quantityOnly`) and the return
   (`documentStock/v3`, `effect: return`, `issueOperation` = the issue). It also writes the capability requirement
   and the transition permissions on each slip type.
6. Two **draft operations** on a new provider capability `northstar.inventory:capability.lineStockDraft` (§5):
   **Take {noun} from stock** and **Put {noun} back**. Both use one new permission, `draftPermissionId`, labelled
   `Take and put back {noun} on <Record label>`. It is granted to no role by apply. An administrator grants it like any
   other permission. The draft step also requires the caller's read of the host, Item and Location. The draft
   operations' permission resource and read-back source are the slip and the return, **never the host**, and the
   slip and return each get their own module, never the host's (N4). Otherwise the host and its line table become
   server-written types and every total over the host's lines stops compiling
   (`filtered-aggregates.ts:137-142,218-240`). The host is read under the caller's ordinary read grant.
7. **Relations** (W8). Slip → host, slip line → host line and return → host are `retainReference`, so removing a host
   line, or archiving a host, is never blocked by slip history (`module-runtime-interpreter.ts:6113-6140` blocks
   only `restrict`). Return → slip and slip line → slip are `restrict`, as the kernel's own fixture has them.
8. **Guards** (X3 rules bound to moves, §5.3), written for **every** trigger:
   - on each `settledOn` move (and each `take.moves` move): "every line settled, nothing waiting";
   - on each `putBackOn` move: "everything back, nothing waiting";
   - on every move into the host's initial state (reopen): "nothing waiting".

   X3 requires a guard to bind every active move into a guarded state (`X3-GUARDED-MOVES.md:27-28`). When the owner
   lists one of several moves into a state, apply adds the sibling moves and says so in the change summary (N7).
9. **Line-edit rule** (W1, A4, N3). A validation rule bound to the host line table's create, update, archive and
   restore operations whose operand is `lineStock` with test `noneWaiting`, read through the line's parent link (the
   parent's slips): "nothing waiting on this record". Line writes read the header `FOR SHARE`
   (`module-runtime-interpreter.ts:5736-5777`, `:5886-5895`), and the draft step holds the host `FOR UPDATE`, so the
   rule and the draft serialize. It is written for every host, with or without a lifecycle, because it binds line
   operations and not moves.
10. **Surfaces**: a "{Noun} from stock" panel on the host's record page, a "Stock" column on the host's line table,
    and record pages for slips and returns reached from the panel (contextual, no menu entry).

Registering the host as a cost-object type (step 1) also offers it as a cost object on manual journals, as for any
registered type (W9). Apply says so in the change summary: `{Record label} can also be chosen as a cost object on
journal entries.`

The member never writes a host field, never changes the host's lines and never touches item or location records.

### 4.3 Line field mapping and the arithmetic

A **stock line** is a host line with an item whose policy is Stocked. Every other line is `Not from stock` and is
never copied to a slip. A line with anything out stays a stock line for its current quantity, whatever the item's
policy now says (N6): making HOSE-12 Non-stocked after 2 m were taken does not turn those 2 m into `To put back`.

| Slip role | Comes from | Rule |
| --- | --- | --- |
| `item` | host line `item` link | stock lines only |
| `quantity` | outstanding (below) | the slip takes only positive outstanding |
| `location` | host line link, or the header link | must be set on every stock line when a slip is drafted |
| `unit` | the item's base unit when the slip is drafted | when `unit` is mapped and the line's value is not the item's base unit, the take refuses for that line (A6). Conversion follows X39. |
| `costObject` | the slip's header link to the host | always the host record (X21 cost object) |
| `effectiveAt` | server instant when the slip is drafted | never from the request (§5.1). See door D7 for how old a waiting slip may be. |

**Outstanding**, per host line, computed over every Taken slip whose header links to this host (A1, A2, A9), of
**every block ever recorded on that line table** (every stem suffix, active or retired, N1):

- `wanted` = the line's quantity when it is a stock line (or has anything out, N6) and the quantity is above zero,
  else 0.
- `out(line, item)` = Σ slip-line quantities for this host line and this item on Taken slips − the same on slips
  that have a Returned return.
- `outstanding` = `wanted` − `out(line, the line's current item)`.
- A slip line whose item is not the host line's current item, or whose host line is not a current line of this host
  (removed, or a line of another record), counts in full as **to put back**.
- A line is **settled** when outstanding is 0 and nothing is to put back for it.

This relies on a line's Item link being set on create only. Today the editor sends links on create and never on
update (`apps/web/src/document-editor.ts:3976-3990`), so an item swap is "remove line, add line". Whether the
server's line update operation refuses a relation input was not verified. The arithmetic compares items anyway, so
the day CUSTOMIZE-LINK-LATER or an editable link lands, an item swap shows as "put back the old item, take the new
one" and nothing is silently left out.

A negative or zero quantity (a credit line of −1 clamp) is wanted as 0. With nothing taken it shows `Not from stock`.
With something taken it shows `To put back`, and once that is back the line is settled (A9).

### 4.4 Triggers: which move issues and which returns

- `take.when = 'move'`: pressing **Parts used** (or **Done**) opens the review first. The page drafts the slip,
  shows the quantities and, with cost, the frozen amounts, and asks for confirmation. Then it performs the move. The
  guard refuses the move while anything is left to take or put back, so the move cannot run ahead of the stock.
- `take.when = 'line'`: each stock line gets **Take from stock**. The slip has that one line.
- `take.when = 'button'`: **Take {noun} from stock** on the command bar takes everything outstanding.
- `settledOn` (A3): the moves that mean "the work is finished". When the member omits it, apply records the default
  at save: every move into a terminal state that is not in `putBackOn`, plus `take.moves` for a `'move'` take. When
  the lifecycle has more than one terminal state and neither `settledOn` nor `putBackOn` is given, apply refuses with
  `Which moves mean the work is finished, and which mean it was called off? Choose them for "Lines take stock".`
  (N5). For
  RP-4 with `putBackOn: [Cancel]` that is Invoiced, plus Parts used when Parts used takes the parts. The owner can change the list. A host without a lifecycle has no moves to
  guard, and the panel and Stock column carry the state instead.
- `putBackOn`: pressing **Cancel** first offers **Put {noun} back** for every slip still out, then moves.
- **Put {noun} back** is always available by hand on a slip that is out, whatever the trigger.
- **Take {noun} from stock** is always on the panel while any line shows `To take`, whatever the trigger. So a hand
  put back after Done, under a `'move'` take, can still be taken again (W9).

A quantity that went down (3 → 2), a removed line or a changed item is settled by returning the whole slip that holds
it and taking the remainder again. The review shows both halves in one dialog (§7.2). With `when: 'line'` each slip
has one line, so returning it affects only that line.

**When the second half fails** (A3). The return and the re-take are two postings. If the return posts and the re-take
is refused (stock short, closed date, review changed, or the dialog is closed), the record keeps the truth: the
returned parts show `To take`, the panel shows `The {noun} were put back, but taking them again did not finish:
{reason}.` with **Take {noun} from stock**, and every `settledOn` move refuses with the guard sentence until the lines
are settled. Nothing passes a `settledOn` move (for RP-4 by default, into Invoiced) with parts in the work and zero cost on the record.

### 4.5 Valuation

`withCost` compiles `costing: movingAverage` and requires the stock cost reads in the release. The admission refuses
missing cost queries with reason `dependencies` (`document-posting-admission.ts:225-233`), and apply says so first.
The frozen relief is the X9-S3 fact: the return restores exactly the frozen cents. Incomplete coverage holds the whole
slip visibly (X9 A5, X22). `quantityOnly` writes facts without money. X22 refuses an unvalued issue against managed
stock in an enrolled company (`X22-INVENTORY-POST-BIND.md:44`), so the drafter proposes `withCost`.

Costing is fixed once the block is published (A7, door D8). A return must use the same costing as its issue, and that
issue operation must still be active (`document-posting.ts:298-299,314`). Changing costing in place would leave
Taken slips whose return no longer compiles. An owner who wants to change it retires the block and declares a new one
on the same lines (§8, "Block retired"). The new block gets a new stem suffix and new operations. The old block's
slips keep their own return. The new block's outstanding counts the old block's Taken slips and Returned returns too
(N1), so a re-declared block never takes the same parts twice, and put back is offered for the old slips through their
own return operation.

## 5. The new runtime pieces (not the posting kernel)

### 5.1 The draft capability `lineStockDraft`

A provider route, not the posting kernel. Its input is a strict object of the host record ID and, for a per-line take,
the host line ID. Any other key, including a time, refuses (A2). In **one** transaction:

1. Resolve the host in its stored company under the caller's grants and the draft permission, and lock it
   `FOR UPDATE`. A move, a line write, another draft and a reopen of this host serialize on that lock.
2. **Stale slips** (A5, N8): move any Draft or Ready slip or return of this block for this host that was prepared
   before the tenant's current business day (the kernel's backdate check uses the tenant's day,
   `inventory-posting-service.ts:1609`) to Discarded, recording who and why. The discard locks the slip row and writes
   only from Ready (the same guarded from-state change as the Discard move). A slip that is no longer Ready (a
   confirmation committed first) is left alone and counted as Taken. It is never Discarded with movements posted.
3. Refuse if a slip or return of this block for this host is still in Draft or Ready ("one slip waiting at a time").
4. Read the host's lines and all Taken slips and Returned returns of every block recorded on this line table for the
   host (N1). Compute outstanding per stock line (§4.3).
5. **Take**: create a slip and its lines for positive outstanding quantities, with the unit from the item and the
   location from the line or header, `Taken at` = the server instant, then move it Draft → Ready. **Put back**:
   create one return per slip that holds anything to put back (or every slip still out, for a `putBackOn` move),
   each moved to Ready.
6. Return the slip IDs. The page then calls the ordinary engine confirmation (review digest, grant, post) for each.

Item, location and host references use the same Unavailable refusal as the kernel for foreign, unreadable and unknown
IDs (X9 A9). The drafted slip is an ordinary record. The kernel still checks everything again under its own locks.

### 5.2 Why the races are safe without touching the kernel

- Two people press **Take** together: the host lock serializes them. The second finds a slip waiting and is refused.
- Someone changes a line while a slip waits (W1). The host is still in its initial state when a slip is drafted for a
  `'move'` take (Open → Parts used), and usually for a button or line take, so its lines are editable then
  (`editor.ts:102-116`). The line-edit rule (§4.2 item 9) refuses the write while a slip waits, under the header
  `FOR SHARE` the write already takes. It cannot sit at Take, because the kernel confirms the slip and does not read
  the host. The same rule covers a host with no lifecycle.
- Someone reopens RP-4 while a slip waits: the reopen guard sees the waiting slip and refuses. From slice 1, not
  slice 4 (A4).
- A slip posts twice: the kernel's terminal-source key refuses (`0099:20-21`).
- A return runs twice: the full-return key refuses (`0100:3-5`).
- A slip made by hand, or a slip line pointing at another record's line: no create path exists (§4.2 item 4), and the
  arithmetic counts it against the host as "to put back" (§4.3).

### 5.3 The guard tests

Three tests, each TRUE-only, unknown refuses, evaluated in `prepareMutation` after X3 has locked the host row:

| Test | How | Reuse |
| --- | --- | --- |
| `noneWaiting` | no slip or return of this block linking to the host is in Draft or Ready | `{kind: 'lineStock', binding, test: 'noneWaiting'}` |
| `allBack` | every Taken slip of every block on this line table linking to the host has a Returned return. Each Taken slip has at most one full return (`0100:3-5`). | `{kind: 'lineStock', binding, test: 'allBack'}` |
| `settled` | every line settled (§4.3) and `noneWaiting` | `{kind: 'lineStock', binding, test: 'settled'}` |

All three are one new operand, `lineStock`, in slice 1 unconditionally (N3). G13 cannot be reused: it refuses to count
a record type that a registered capability writes (`filtered-aggregates.ts:137-142`), and the slip and return are
written by capability operations whose permission resource is the slip or return header
(`document-posting.ts:275,496-506`); the guard binder runs the same check (`formula-validation-bindings.ts:480`). The
`lineStock` operand reads the host's lines, slips and returns in the stored company. Reader: a new operation rung,
**92** (86–91 are reserved; the design's provisional 45 was taken before the build).

**Guardable lifecycles** (A4). X3 admits a guard only on a machine that only its own actions move: every edge a
generic move, no declared block, not kernel-moved (`packages/compiler/src/workflows.ts:204-234`; refusal at
`formula-validation-plan.ts:147-174`). That is decided per machine, not per move. So:

- When the host has a lifecycle that is not guardable, apply refuses the whole block, for every trigger, with a
  sentence naming the block that moves it (§7.1). There is no "choose a different move" remedy.
- When a later change would make a guarded host's machine unguardable, the compile refuses today with `A transition
  guard needs a lifecycle that only its own actions move.` Apply catches it first and refuses that later change with a
  sentence naming "Lines take stock" (§7.1, L14).

## 6. Compile and admission rules

The existing declaration and admission checks run unchanged on the minted slip and return (§2.1). Apply repeats each
one as a sentence. New checks (`lineStockProblem`, run by apply, compile, activation and load):

| # | Rule | Reason code |
| - | ---- | ----------- |
| L1 | `recordType` is a tenant, company-owned type with a list and record page, and not a line table | `lineStock.recordType` |
| L2 | `lines` is an active `parentScopedChild` relation whose target is `recordType` | `lineStock.lines` |
| L3 | `item` is an active many-to-one reference from the line entity to the item family | `lineStock.item` |
| L4 | `quantity` is an active number field on the line, with at most 20 integer and 18 fractional digits | `lineStock.quantity` |
| L5 | `location` is a many-to-one reference to the location family from the line or the header | `lineStock.location` |
| L6 | every `take.moves`, `settledOn` and `putBackOn` ID is an active ordinary move of `recordType`'s machine; none enters the initial state; `putBackOn` does not overlap `take.moves` or `settledOn` | `lineStock.moves` |
| L7 | `take.when = 'move'` requires a lifecycle on `recordType` | `lineStock.lifecycle` |
| L8 | one **active** `declareLineStock` per line table; several line tables of one record type may each have one | `lineStock.duplicate` |
| L9 | `withCost` requires the stock cost reads in the release | `dependencies` (existing) |
| L10 | the minted IDs match the recorded `ids`, and the compiled slip operations equal the member's output byte for byte | `lineStock.catalog` |
| L11 | when `recordType` has a lifecycle, its machine is guardable by itself (X3) | `lineStock.unguardable` |
| L12 | `costing` equals the published value of the same block | `lineStock.costing` |
| L13 | `recordType` has a company-scoped get with a text label field, so it can be a cost object | `lineStock.costObject` |
| L14 | a change that adds a mover to a machine guarded by an active `declareLineStock`, or by a retired one whose guards are kept (N2), refuses | `lineStock.guardedMachine` |
| L15 | `unit`, when set, is an active text or choice field on the line | `lineStock.unit` |

Warning, not refusal (A6): until X39, when `unit` is not mapped and the line table has a field labelled Unit, UoM or
Unit of measure, apply says `These lines have a {field} field. Stock is counted in each item's base unit. Map {field}
as the unit so a different unit is refused.`

The release floor is the maximum of rung 28 (valued) or 26/27, and rung 92 for the draft capability and the
`lineStock` operand. Rule 13 holds: compute it from present declarations and never compare it for equality.

## 7. What a person sees

### 7.1 Refusals, exact sentences

Apply refusals use code `CUSTOMIZE_LINE_STOCK_INVALID`. One sentence for each cause. `{noun}` is the declared noun or
the line table's label.

| Cause | Sentence |
| --- | --- |
| L1 not company-owned | `Choose a record type that belongs to one company; stock comes from that company's stock.` |
| L1 is a line table | `Choose the record type itself, not its lines.` |
| L2 | `Choose a lines table of this record type.` |
| L3 | `Choose a link on these lines to an Item.` |
| L3 missing link (S04) | `These lines have no link to an Item. Links can be added when the lines table is first created; adding one later is coming soon.` |
| L4 | `Choose a number field on these lines for how many are used.` |
| L5 | `Choose a link to a Location on the lines or on the record, for where stock comes from.` |
| L6 initial | `Stock cannot move on a move back to {state}; choose a move forward.` |
| L6 overlap | `A move cannot both need the work finished and need everything back.` |
| L6 sibling (N7) | `{move} also leads to {state}, so it is guarded too.` (change summary, not a refusal) |
| default `settledOn` ambiguous (N5) | `Which moves mean the work is finished, and which mean it was called off? Choose them for "Lines take stock".` |
| L7 | `Add a lifecycle first, or choose to take {noun} with a button or per line.` |
| L8 | `These lines already take stock. Change that setting instead of adding another.` |
| L9 | `Stock with cost needs the stock cost reads, which this app does not include. Choose quantity only.` |
| L11 | `{Record label}'s lifecycle is also moved by {block}, so stock cannot be kept in step with it. Remove that, or choose another record type.` |
| L12 | `Cost tracking cannot be changed once these lines take stock. Retire this setting and add it again to change it.` |
| L13 | `{Record label} needs a title field before it can carry stock costs.` |
| L14 | `{Record label}'s lifecycle keeps {noun} in step with stock ("Lines take stock"), so another block cannot move it.` |
| L15 | `Choose a text or choice field on these lines for the unit.` |
| authored `ids` | `Stock IDs are assigned when the change is saved.` |

Runtime refusals on the record (plain, with the kernel code kept in details):

| When | Sentence |
| --- | --- |
| not enough stock (`INVENTORY_STOCK_NEGATIVE`) | `Not enough {item} at {location}: {available} on hand, this needs {quantity}.` |
| no location on a stock line | `Line {n} needs a location to take {item} from.` |
| per-line take on a quantity not above zero | `Line {n} needs a quantity above zero to take {item} from stock.` |
| line unit is not the base unit | `Line {n} is in {unit}, but {item} is counted in {base unit}. Change the line to {base unit}.` |
| slip waiting (draft step) | `{Noun} slip {slip} is waiting. Take or discard it first.` |
| line edit while a slip waits | `{Noun} slip {slip} is waiting. Take or discard it before changing the lines.` |
| guard on a `settledOn` move | `Take the {noun} from stock first: {count} lines are not settled.` |
| guard on a put-back move | `Put the {noun} back first: {count} are still out on this {record}.` |
| guard on reopen | `{Noun} slip {slip} is waiting. Take or discard it before reopening.` |
| stale slip discarded | `{Noun} slip {slip} was prepared on {date} and has been discarded. Take the {noun} again.` |
| re-take did not finish | `The {noun} were put back, but taking them again did not finish: {reason}.` |
| review changed (`INVENTORY_DOCUMENT_REVIEW_CHANGED`) | `The figures changed while you were looking. Check them and confirm again.` |
| unit changed on the item | `{item} is now counted in {unit}. Discard this slip and take the {noun} again.` |
| period closed | `Stock for {date} is closed. Ask someone who can open it.` |
| backdate bound (`INVENTORY_BACKDATE_LIMIT_EXCEEDED`) | `This slip was prepared on {date}, too long ago to post. Discard it and take the {noun} again.` |
| unavailable reference | `Unavailable` (unchanged, byte-identical, X9 A9) |
| incomplete cost | `Some of {item} has no known cost yet; the cost is held until it is known.` (the slip still posts the quantity) |

### 7.2 On the record page and the line table

- **Line table**: a **Stock** column: `Taken 2 m`, `To take 1`, `To put back 1`, `Not from stock` (no item, a
  Non-stocked item, or a quantity of zero or less with nothing out), or `Waiting (PS-12)`. Lines cannot be changed
  while a slip waits.
- **{Noun} from stock panel**: slips and returns with number, state, when, who, and with cost the frozen amount
  (`PS-12 · Taken · 2 m HOSE-12, 4 CLAMP-8 · CAD 182.40`). Buttons: **Take {noun} from stock** (while any line shows
  `To take`) and **Put {noun} back**, plus **Take** and **Discard** on a waiting slip. A waiting slip prepared before
  today shows only **Discard**.
- **Review dialog** (before any post): one row per line: `Take 2 m HOSE-12 from Van 2 · CAD 170.00` and
  `Take 4 CLAMP-8 from Van 2 · CAD 12.40`. For a cut: `Put back PS-12 (2 m HOSE-12, 4 CLAMP-8)` and then
  `Take 2 m HOSE-12, 3 CLAMP-8`. Cost differences from the re-issue are shown: `Cost changes by CAD −3.10`.
- Moving on with **Parts used** runs the review and then the move. If stock is short, nothing moves and the
  sentence names the item.

For a fabricator with `noun: "material"` the same page reads `Material from stock`, `Take material from stock` and
`Job material slip`.

## 8. Edge cases

| Case | Behaviour |
| --- | --- |
| Not enough stock | The company's policy applies (`reject` by default). The post rolls back, the slip stays Ready, and the person can discard it, change the location or wait. With `allowWithFlag` it posts and the movement is flagged. |
| Line edited after issue | Possible in the initial state, but refused while a slip waits. On the next take, the outstanding quantity is the difference. More is a new slip. Less is a full return of the holding slip and a re-take (§4.4). |
| Line removed after issue | Its slip lines count as `To put back`. The `settledOn` and put-back guards keep the record from moving on until it is settled. The slip line's `retainReference` link keeps the history. |
| Item changed on a line | Today impossible (links are create-only). Once possible, the old item shows `To put back` and the new one `To take` (§4.3). |
| Negative or zero quantity | Wanted as 0: `Not from stock`, or `To put back` while something is out (§4.3). |
| A returned part | Put back by hand. A return mirrors the slip's stored movements to their original location and cost (X9-S2 and S3), even if the line now says otherwise. |
| Re-take refused after a cut | The record shows `To take`, the panel says why, and `settledOn` moves refuse until the lines are settled (§4.4). |
| Work order cancelled | `putBackOn: [Cancel]` returns every slip still out before the move. A lifecycle with more than one terminal state and neither list given is refused at apply with the N5 sentence, so Cancel is never guarded as "finished" by default. The drafter always proposes `putBackOn` when the lifecycle has a state named like Cancelled. |
| Waiting slip left overnight | The next draft call on that record discards it with a recorded reason, only if it is still Ready (N8); until then the panel offers only **Discard** on it. The kernel's backdate bound (`maximumBackdateDays`, **0 days by default**, `packages/domain/src/inventory/contracts.ts:516-521`, on the tenant's business day) refuses a direct confirmation of yesterday's slip with `INVENTORY_BACKDATE_LIMIT_EXCEEDED` (door D7). |
| Two companies | The slip takes the host's stored company. The kernel forces the cost object into the slip's company (`document-stock.ts:168-170`). That item and location are tenant-shared and stock is keyed by company was not verified here; control C5 proves the outcome. |
| Two line tables on one record | Each may have its own block with its own stem, slips, guards and waiting rule (A8). A move may be guarded by both. |
| Item without stock tracking | A Non-stocked item, or a line with no item, is `Not from stock` and never reaches a slip. Making a stocked item Non-stocked later does not change slips already taken, and a line with anything out stays a stock line for its current quantity (N6). |
| Negative stock policy | Read under the kernel's locks for each company. Not part of the block. |
| Item archived after take | A return to the original location still works (X9-S3 item 1). A new take refuses with Unavailable. |
| Base unit changed | The kernel refuses (`INVENTORY_BASE_UNIT_IMMUTABLE` or unit mismatch). Discard and re-take. |
| Block retired | Only the draft operations and the `settledOn` and put-back guards retire (N2). The "nothing waiting" reopen guard and the line-edit rule stay active; they are inert once no slip waits, and L14 protects the machine they guard. The read-only panel stays while any slip of the block is Ready or out. The slip and return types and both engine operations stay active, because a return needs its issue operation active (`document-posting.ts:298-299`). No new slip can be drafted. A slip already Ready can still be taken or discarded by a person who reviews it, and it still equals the lines because they cannot change while it waits. Put back stays available (A7). |
| Same record, two lines, same item | Separate slip lines with separate host-line links. The kernel sorts stock locks. |
| Waiting slip forgotten | It blocks reopen, line edits and further takes on that record only, and the panel shows it. **Discard** is an ordinary move. |
| No Item or Location link on a published type | Links cannot be added to a published type today (audit S04). The block needs CUSTOMIZE-LINK-LATER for such a type, or a new type. |

## 9. How it fits invoicing later

This section depends on X5-DOCGEN, which is not merged.

- **Price** is billed from the host's own lines, not from slips. X5-DOCGEN `bill` reads a stored money field of the
  source line (`X5-DOCGEN.md` §2.1). RP-4's parts and labour land on the customer's invoice whether or not stock has
  moved. An owner who wants "bill only parts taken" adds the host's invoice move to `settledOn`, with no new block.
- **Cost** flows from the frozen relief on the slip to X22 (Dr cost of sales, Cr inventory asset,
  `X22-INVENTORY-POST-BIND.md:23,64`) with RP-4 as the cost object (X21). Repair margin = the invoice lines minus the
  frozen relief on the same cost object.
- Nothing in this design writes an invoice line, and X5 never writes stock. The two meet only at the host's lines.

## 10. Slices, smallest first

Dependencies: X3 (built), G13 (built), X9 and X22 (built). CUSTOMIZE-LINK-LATER only for a published type without
Item or Location links. X5-DOCGEN only for §9.

| Slice | Business checkpoint | Pieces | Migration | Critical |
| --- | --- | --- | --- | --- |
| 1 · Member by hand, button take, quantity only | In a company **not enrolled** in X22 stock accounting, the owner adds "Lines take stock" to RP-4, publishes it and presses **Take parts from stock**. Van 2 shows −2 m and −4, and the slip shows Taken. Reopening or editing a line while a slip waits refuses. | `declareLineStock` (button, quantityOnly), minted slip and return with no create path, engine ops, `lineStockDraft` take with guarded stale discard (N8), the `lineStock` operand (`noneWaiting`, `allBack`, `settled`) on reader rung 92 (N3), reopen guard `noneWaiting`, line-edit rule, panel, Stock column; oracle = §12 C11 | none | **yes**: a row in `test/architecture/engines.manifest.json` for the new inventory file, and L1–L15 at activation and load (`packages/platform-runtime/src/release-activation.ts`) |
| 2 · Put back | **Put parts back** on PS-12 restores 2 m and 4 to Van 2. A cut from 4 to 3 clamps runs a return and a re-take in one dialog. A refused re-take leaves RP-4 unable to reach Invoiced. | put-back draft, review pairing, `settledOn` guard with `settled` (N7: `allBack` belongs with `putBackOn` in slice 4) | none | yes (as slice 1) |
| 3 · With cost | The panel shows CAD 182.40. A put back restores exactly that, after a price change. Works in an enrolled company. | `withCost` → movingAverage, cost in the review, L12 | none | yes (as slice 1) |
| 4 · When stock moves | **Parts used** takes and then moves. **Cancel** puts everything back first. Per-line **Take from stock** works. | `take.when` move and line, `putBackOn` with the `allBack` guard | none | yes (as slice 1) |
| 5 · Drafter | "When the mechanic marks parts used, take the parts from the van" drafts the member. | `DRAFTER_KINDS` entry and render text. Each slice from 1 carries a dated `DRAFTER_EXCEPTIONS` row until this one (`ai-draft-kinds.ts:404-415`) | none | no |
| 6 · Line-level return (optional, owner D3) | Put back 1 clamp without touching the hose. | `documentStock/v4` partial return, quantity-bounded compensation lineage | provisional **0129** (kernel) | **yes** |

The `lineStock` operand and its rung 92 are in slice 1 (N3); the `settled` test needs the per-line arithmetic. Slices
1–4 also add a state writer (the draft step moves Draft → Ready), which the X3
census test reds on until it is classified (`X3-GUARDED-MOVES.md:45-46`). The `lineStock` operand runs in the guard
path X3 marks Critical for isolation and locking.

Slices 1–5 add no migration and do not change the posting kernel. They mount Customize and the inventory capability's
route table, so they run after any lane that is editing `document-stock*.ts` or the inventory route roster, and in
parallel with X5-DOCGEN, BOOKING-SLOT and BILLING-BINDINGS. Migration numbers are provisional and contiguous from top
+ 1 at integration; the orchestrator assigns them.

## 11. One-way doors for the owner

The owner accepts recommended answers, so the design proceeds on each recommendation.

| # | Door | Recommendation |
| - | ---- | -------------- |
| D1 | The patch kind name and shape `declareLineStock` (it is replayed forever once a tenant publishes it), as amended: `noun`, `unit`, `settledOn`, stem by line table | Accept as in §4.1. A2, A7 and A8 are settled in the shape. |
| D2 | Stock moves only on a person's confirmation, never by a workflow or a move alone | Keep it. It is an existing kernel rule (X9 A7) that this design does not open. |
| D3 | A quantity cut is a full return plus re-take (two postings, and the re-take is valued at the current average) instead of a partial return | Accept for v1, with the `settledOn` guard on every trigger so a failed re-take cannot reach the finished state (§4.4). Build slice 6 only if owners find the re-take confusing. |
| D4 | Parts are priced on the host's lines, and the cost is the frozen relief on the slip, so price and cost never share a field | Accept. It matches X5 and X22. |
| D5 | Recorded IDs (`ids`), stem `custom_<host stem>_<line table stem>_stock`, with a recorded `_<n>` suffix for a later block on the same line table | Accept. Same rule as `bindRatePlan`. |
| D6 | Quantities are in the item's base unit; a mapped line unit that differs refuses | Accept. X39 conversion follows. |
| D7 | **The time of a stock movement** is when the slip is prepared (server instant), never a time sent by a person. A waiting slip expires at the end of the company's business day it was prepared in: the draft step discards it and the page offers only Discard. The kernel's backdate bound (`maximumBackdateDays`) is the hard limit for a direct confirmation. | Accept. Each business still chooses when stock moves (the trigger); this only stops a slip prepared one day from moving stock as of that day weeks later. The alternative, the time of confirmation, needs a kernel change. |
| D8 | **Costing is fixed once published.** A change means retiring the block and adding it again (new stem, new operations); slips already taken keep their own costing and return. A retired block drafts nothing new, but a slip already waiting can still be taken or discarded by a person, and put back stays. | Accept. A return must match its issue's costing with that issue operation active (`document-posting.ts:298-299,314`), so neither in-place change nor retiring the issue operation is safe. |
| D9 | **The host becomes a ledger cost-object type**, also offered on manual journals | Accept. It is how X21 ties cost to the work, and it needs a label field (L13). |

No ruling on money or identity is introduced. Valuation, currency rounding and the cost object are X9-S3, X22 and X21
rulings already made. The time ruling is D7.

## 12. Test plan

Ordinary tests: parse/apply/compile for each refusal sentence in §7.1 (L1–L15 and the unit warning). The rental
discovery test adds step S37 "repair lines take stock" and flips it to accepted. Upgrade replay of the member with
recorded `ids`. Compile of two unrelated hosts (repair order and fabrication job, `noun: "material"`) with renamed
fields producing the same slip shape (rules 17/19/20). Drafter coverage (`DRAFTER_KINDS` or a dated exception).

**Silent-harm controls.** Each mutation must turn the named test red for the stated reason.

| # | Mutation | Test that must fail |
| - | -------- | ------------------- |
| C1 | Drop the host `FOR UPDATE` in the take draft | Two concurrent **Take** presses on RP-4 with 2 m outstanding: exactly one slip of 2 m is Taken, and Van 2 moves by −2 m, not −4 m. |
| C2 | Compute net taken without subtracting Returned returns | Take 4, put back, change to 3, take: Van 2 ends at −3 overall, not 0 or −7. |
| C3 | Copy a Non-stocked line onto the slip | A labour line linked to a Non-stocked item: zero movements for that item, and the slip has 2 lines, not 3. |
| C4 | Re-run of X9-S2's full-return control through the minted type (N7: the draft code cannot fill a v3 return's lines, which have none) | Take from Van 2, cut the clamps to 3, put back: the drafted return carries no lines of its own (the v3 return has none, `document-posting-schema.ts:55-60,66-71`) and the posted return equals the kernel's mirror of PS-12 (`document-stock.ts:252-267`), +2 m and +4 at Van 2. |
| C5 | Take the company from the selected workspace, not the host | A host in company B with A selected: only B's stock at the shared van changes. Foreign and unknown items return byte-identical Unavailable. |
| C6 | Skip the reopen guard | Reopen while PS-12 is Ready: the reopen refuses, and PS-12 still equals the lines. |
| C7 | Evaluate the guard outside the move's transaction | Race a **Put back** draft against the Parts used move on a settled RP-4: either the move commits first and the return is drafted after it, or the move sees the waiting return and refuses. A Parts used record with a waiting return never commits. |
| C8 | Return only the changed line's movement instead of the whole slip in v1 | A cut of one clamp: the return mirrors every movement of PS-12 (the hose too) and the re-take re-issues the hose. The net on Van 2 is −2 m and −3. Re-runs X9-S2's full-return control through the minted type. |
| C9 | Recompute cost on put back | Take at CAD 8, receive later at CAD 10 dated earlier, put back: the restored cents equal the frozen ones (inherits X9-S3 control, through the minted types). |
| C10 | Let a retired block still draft a take | After retirement, **Take** is gone and the draft operation refuses. A slip that was Ready before retirement posts on a person's confirmation, and its put back still works. With PS-14 Ready after retirement, a line write on RP-4 still refuses (N2). |
| C11 | Map `quantity` to the host's price field (role swap in apply) | Oracle: the compiled `documentPosting` blocks of the slip and return plus their dependency reads, compared with a hand-written expected block for RP-4. The quantity role names the declared field; the swap fails the comparison. |
| C12 | Mint the generic create or Draft → Ready operation on the slip type (A2) | Grant every permission of the slip type to a role, then create PS-13 under RP-4 with a line linked to RP-5's line and `Taken at` last Tuesday: no operation exists to create or ready it. A draft request carrying `effectiveAt` refuses. |
| C13 | Count only slip lines that match a current line of the host (A2) | Seed a Taken slip under RP-4 whose line points at RP-5's line: RP-4 shows `To put back 50` and its `settledOn` move refuses. |
| C14 | Bind the `settled` guard only for a `'move'` take (A3) | Button take, cut 4 → 3, return posts, re-take refused for short stock: RP-4 cannot move to Invoiced (the default `settledOn`), and the line shows `To take`. |
| C15 | Drop the line-edit rule (W1, A4) | Draft PS-12 on an Open RP-4, change the clamps 4 → 6 in another session: the line write refuses, and PS-12 posts 4 against a line of 4. Also on a host with no lifecycle. |
| C16 | Admit the block on an unguardable machine (A4) | A host whose lifecycle another block also moves: apply refuses with the L11 sentence for a button take, not only for a move take. A later change adding a mover to a guarded host refuses with the L14 sentence. |
| C17 | Skip the stale check in the draft step (A5) | Draft PS-12 at 16:00, move the clock to the next business day, press **Take {noun} from stock**: PS-12 is Discarded with its reason, a new slip carries today's instant, and no movement is dated yesterday. |
| C18 | Ignore the mapped line unit (A6) | Unit mapped, line says 2 `length`, item base unit m: the take refuses with the unit sentence and no movement is written. |
| C19 | Let apply change `costing` in place (A7) | Publish quantityOnly, take, then publish withCost on the same block: apply refuses with the L12 sentence, and PS-12's return still compiles and posts quantity only. |
| C20 | Stem by record type, not line table (A8) | RP-4 with Parts and Consumables tables, a block on each: the two compile to disjoint IDs, and a waiting slip on Parts does not block a take on Consumables. |
| C21 | Use the raw quantity instead of `wanted` (A9) | A stock line of −1 clamp: it shows `Not from stock`, RP-4 reaches Done, and nothing is drafted for it. |
| C22 | Drop the item from the arithmetic (A1) | Seed a Taken slip line of 2 m HOSE-12 on a line now linked to HOSE-16 qty 2 (written directly, as no route edits a link today): the line shows `To put back 2 m HOSE-12` and `To take 2 m HOSE-16`. |
| C23 | Make slip line → host line `restrict` (W8) | Remove a host line whose slip is Discarded or Taken: the removal succeeds and the slip keeps its link. |
| C24 | Count only the active block's slips (N1) | Take 4, retire, re-declare: the line shows `Taken 4` and a second take drafts nothing. |
| C25 | Retire the line-edit rule with the block (N2) | Covered by C10's last sentence: after retirement with PS-14 Ready, a line write on RP-4 refuses. |
| C26 | Discard a stale slip without the from-state check (N8) | Race a confirmation of PS-12 against a stale discard: PS-12 ends Taken, or Discarded with no movements, never Discarded with movements. |
| C27 | Remove the kernel's backdate check from the path a minted slip takes (A5, confirm read) | A direct confirmation of yesterday's slip through the minted issue operation refuses with `INVENTORY_BACKDATE_LIMIT_EXCEEDED`. Re-runs the kernel's bound through the minted type. |
| C28 | Name the host as the draft operations' permission resource or put the slip in the host's module (N4) | A host with a line total takes the block and the total still compiles. |

The kernel controls of X9-S1B, S2 and S3 already cover the posting itself, and slices 1–3 re-run them through a
minted type rather than the fixture.

## 13. Design read amendments

Verified against `origin/main` `79fdcdac3` by `git show`. "Adopted" means as the read asked; "adopted, other
mechanism" names the reason.

| Item | Verified at | Change |
| --- | --- | --- |
| A1 item not compared | `apps/web/src/document-editor.ts:3976-3990` (links sent on create only). Server-side refusal of a relation input on update not verified. | Adopted. §4.3 compares items and states the create-only dependency; C22. |
| A2 slips made or edited by hand | `packages/customization/src/apply/record-type.ts:354-382` (create/update/archive/restore minted for every type); `document-posting.ts:483-495` (update op required, must refuse outside initial); `db/migrations/0099_document_stock_issue.sql:20-21` (key per slip record); grants are runtime data (`db/migrations/0040_customization_permission_directory.sql`), so "no role grant" alone is not a mechanism | Adopted with a structural mechanism: no create or Draft → Ready operation, update precondition holds in no state (§4.2 item 4); strict draft input with no time (§5.1); arithmetic counts stray slip lines (§4.3); C12, C13. |
| A3 cut with no forward guard | `document-posting.ts:296-319` (return and issue are separate postings); note §4.2 old guards only on `take.moves` | Adopted. `settledOn` on every trigger with a recorded default; what the record shows when the re-take fails (§4.4); C14. |
| A4 interlock missing | `packages/compiler/src/workflows.ts:204-234`, `formula-validation-plan.ts:147-174` (per-machine guardability) | Adopted. Reopen guard and line-edit rule in slice 1; L11 refuses the block on an unguardable machine for every trigger; L14 for a later change; C15, C16. |
| A5 time of the movement | `document-posting.ts:469-495` (header frozen once Ready); `inventory-posting-service.ts:4410-4420` (backdate bound only) | Adopted, other mechanism: confirmation is in the kernel, so a refusal at confirm needs a kernel change. The draft step discards slips older than the business day, the page offers only Discard, and the kernel's backdate bound is the hard limit. Door D7; C17. |
| A6 unit factor | `inventory-document-posting.ts:89-136` (unit is a text role filled from the item) | Adopted. Optional `unit` field, refusal sentence, apply warning until X39 (L15); C18. |
| A7 costing and retirement | `document-posting.ts:298-299,314` (return needs the same costing and an active issue op) | Adopted, other mechanism for retirement: apply cannot see records, and the issue op must stay active for returns, so a waiting slip cannot be refused at retirement without a kernel change. A person may finish or discard it; nothing new is drafted. Costing fixed once published (L12). Door D8; C10 rewritten, C19. |
| A8 ID collision | note §4.2 old stem by host; L8 per line table | Adopted. Stem by line table with recorded suffix; waiting rule per block (D5); C20. |
| A9 negative quantity | note §4.3 old arithmetic | Adopted. `wanted` = 0 for quantity ≤ 0 (§4.3); C21. |
| W1 "a Ready slip cannot go stale" | `packages/customization/src/apply/editor.ts:102-116`, `module-runtime-interpreter.ts:5235-5248,5916-5921`, `apply/line-table.ts:270` | Adopted. §2.1 row and §5.2 reworded; line-edit rule (§4.2 item 9); C15. |
| W2 citations | `document-posting-engines.ts` is 68 lines (floors :47-68); `packages/canonical-model/src/line-rows.ts:11`; `editor.ts:102-116` | Adopted. Citations corrected. |
| W3 G13 aggregate exists | `filtered-aggregates.ts:17-27`, `formula-validation-plan.ts:130-131`, X3 note :33. Reading a state field in G13's filter not verified. | Adopted. `noneWaiting` and `allBack` use G13, with the `lineStock` operand as the fallback (§5.3); return gets a host link. |
| W4 Critical paths | `AGENTS.md` §4 pathspecs list `test/architecture/engines.manifest.json` and `packages/platform-runtime/src/release-activation.ts` | Adopted. Slices 1–4 marked Critical; census and guard-path notes in §10; packet record updated. |
| W5 controls that would not turn red | `document-posting-schema.ts:55-60,66-71` (return has no lines); `document-stock.ts:252-267` (return built from stored facts); `test/helpers/document-stock-fixture.ts:24-99` | Adopted. C4, C7, C8, C11 rewritten; C12–C23 added for A1–A9 and W1, W8. |
| W6 generic in words | `docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md:30` (S04); `line-rows.ts:18` (twelve states) | Adopted. `noun` setting; CUSTOMIZE-LINK-LATER named; move-list caps removed and the rule stated. |
| W7 draft permission | L7 allows a host without a lifecycle | Adopted. One named permission, granted by an administrator (§4.2 item 6). |
| W8 archive rules | `packages/canonical-model/src/schemas.ts:699`, `module-runtime-interpreter.ts:6113-6140` | Adopted. `retainReference` for slip → host, slip line → host line and return → host (§4.2 item 7); C23. |
| W9 dependencies and order | `document-posting-admission.ts:159-171` (label read); `X22-INVENTORY-POST-BIND.md:23,44,64` | Adopted. L13 and door D9; slices 1–2 shown in a non-enrolled company; §9 marked as depending on X5; cost of sales cited; **Take** always offered while anything is `To take`. |

## 14. Confirming read amendments (N1–N8)

Folded in by the slice 1 build lane on 2026-12-06 from `docs/execution/reviews/PARTS-FROM-STOCK-design-confirm.md`.
Each changes wording; N1, N2 and N8 each add one control (C24, C10's last sentence, C26). "Slice" is the slice that
builds and proves it.

| Item | Changed | Slice |
| --- | --- | --- |
| N1 stock taken twice after a costing change | §4.3 and §5.1 step 4: outstanding counts every block ever recorded on the line table; §4.5 put back through the old block's return; C24 | 3 (costing change; the arithmetic in slice 1 already reads by line table, so C24 is owed when re-declaration exists) |
| N2 wrong quantity after retirement | §8 "Block retired": only draft operations and the settled/put-back guards retire; reopen guard and line-edit rule stay; L14 covers a retired block's kept guards; C10 extended | retirement (owed with slice 2's first retirement path; slice 1 has no retirement route) |
| N3 G13 cannot count the slips (false claim corrected) | §2.1 G13 row, §2.3, §4.2 item 9, §5.3, §10 rows 1 and 4, record Slices line | **1** (`lineStock` operand on rung 92) |
| N4 host must not become server-written | §4.2 item 6: draft operations' resource and read-back are the slip and return; slip and return in their own modules; C28 | **1** |
| N5 default `settledOn` with two terminal states | §4.4, §7.1, §8 "Work order cancelled" | 2 (`settledOn` is built in slice 2) |
| N6 Non-stocked after a take | §4.3 stock-line definition and `wanted`; §8 | **1** (arithmetic) |
| N7 siblings, transition into Ready, C4 label, `allBack` slice | §4.2 items 4 and 8, §7.1, §10 rows 2 and 4, C4 | **1** for the transition into Ready; 2 and 4 for siblings and `allBack` |
| N8 stale discard races a confirmation | §5.1 step 2: guarded from-Ready discard; §8; C26 | **1** |
| A5 (confirm read) backdate default and day | §5.1 step 2 (tenant's business day), §8 (limit 0 by default); C27 | **1** |


## 15. Slice 1 as built (`packet/PARTS-FROM-STOCK-1`)

Each line is a mechanism the build chose where the design left one open or where the code refused the design's.
Record: `docs/execution/packets/PARTS-FROM-STOCK-1.md`.

- **"Nothing waiting" is a compiled binding, not a formula operand.** The Take draft operation carries `lineStock/v1`
  (`packages/canonical-model/src/line-stock.ts`, reader rung **92**). The interpreter refuses a line create, update,
  archive or restore, and every move back into the initial state, while a slip of that record is Ready. It runs in the
  write's own transaction under the record's row lock (`line-stock-guard.ts`). The formula grammar was not used for
  three reasons. It is shared with workflow conditions, so a new predicate touches every switch over it. Its binder
  refuses archive and restore, and the runtime evaluates no rule on them (N3's unverified point, now verified false).
  Its messages are fixed strings, so they cannot name the slip. The tests `noneWaiting`, `allBack` and `settled` are
  `lineStockPosition`, shared by the draft step and, later, the Stock column. The binding lists every move into the
  initial state, and compile, activation and load require the list to be exact.
- **The slip's generic writers stay, but only in Draft.** The compiler requires create, update, archive and restore on
  every record type. The runtime runs record writers only at o0. Release verification creates a fresh record of every
  type. So the four operations stay, and update, archive and restore hold only in Draft. A create always starts in
  Draft. Nothing readies a Draft slip: the Ready move has no operation, and the draft step performs it, as a declared
  capability move (X30), only on the slip it makes in the same transaction. The kernel posts only from Ready, and only
  Ready slips wait. A slip made by hand is therefore inert until someone archives it (C12). A Ready slip is frozen,
  and its lines inherit the header's Draft-only update precondition as their parent guard.
- **The first stock document on a live tenant.** Declaring the first `documentStock` block names the movement's
  existing quantity column in the storage target (`factStorage.fieldColumns.quantityDelta`). The materializer refused
  this as a live-set shape conflict. It now admits the name as additive; two different names still conflict (C29). No
  table changes and no migration is added.
- **The take review is the kernel's own review page** (Confirm Take from stock). It names the item, location and cost
  object by ID, as it does for every stock document. Owed: labels in that review.
- **The Stock column is owed.** The panel ("Parts from stock") lists each slip and its state. A per-line Stock column
  needs a read-model query served by the provider.
- The capability is `northstar.inventory:capability.line_stock_draft` (snake case: canonical IDs refuse camel case).
- The stem is the line table's local, without `custom_`, followed by `_stock`. A line table's local already includes
  its record type's (A8).
- **Archiving the record is deliberately unguarded** (§4.2 item 7; review N1). The guard covers line writes and moves
  back to the initial state only. A record can be archived while its slip is Ready, and the slip can still be confirmed;
  archiving removes nothing the kernel posts from.
- **Fix round 1 (review of 2026-12):** only the draft step enters a slip's or return's Ready state. compile,
  activation and load refuse any other active move operation on those machines (`lineStock.handMove`), and apply
  refuses `extendLifecycle` on them ("Parts slips are made ready only by Take."). The guard and the draft step look
  every row up by its stored company as well as its ID (the key includes the company); the guard asserts read committed.
