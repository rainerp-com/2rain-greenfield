# PARTS-FROM-STOCK · lines on a Customize-built record take parts from stock and put them back

Design only. No product code and no migrations. Cloud lane, 2026-12-06, from `origin/main` `79fdcdac3` (migration top
0127, operation reader top 44). Packet record: `docs/execution/packets/PARTS-FROM-STOCK-DESIGN.md`.

Read for this note: `docs/design-notes/X9-DOCUMENT-STOCK-POSTING.md`, `docs/design-notes/X22-INVENTORY-POST-BIND.md`,
the X9 and X22 packet records (`X9-S1A`, `X9-S1B`, `X9-S2`, `X9-S3`, `X22-S1A`, `X22-S1B`),
`docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md` (rows S09, S35 and S36), `docs/design-notes/X3-GUARDED-MOVES.md`, and
`docs/design-notes/X5-DOCGEN.md` on `origin/packet/X5-DOCGEN-DESIGN` (not merged).

**Verdict.** A Customize-built type can reach the existing stock posting (`documentStock/v3`, migrations 0099–0101)
**without changing the posting kernel and without a new SQL migration**. It cannot do so by putting the stock binding
on the work order itself, because the kernel's rules for a posting document do not fit a working record (§2.2). The
recommended block mints two small **stock slip** record types beside the work order, a draft step that fills a slip
from the work order's lines, and a move guard. Partial return of one line is the only owner-visible thing v1 does
by full return plus re-issue. A line-level partial return is a later kernel slice and an owner choice (§11, door D3).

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
| Stock binding v3 | issue and full return, `quantityOnly` or `movingAverage` | `packages/canonical-model/src/document-posting-schema.ts:61-71` |
| Engine roles | `effectiveAt` (header instant), line `quantity` (≤ 20 integer and 18 fractional digits), `unit` (text), line `item` and `location` links, `costObject` link on header or line; return roles `effectiveAt` and `originalIssue` | `packages/canonical-model/src/inventory-document-posting.ts:89-136` |
| Reader floors | rungs 26, 27 and 28 for issue, return and valued stock, derived from present declarations | `inventory-document-posting.ts:31-35`, `document-posting-engines.ts:183-204` |
| Declaration checks | confirmation `humanRequired` (`document-posting.ts:289`), lines are a required company-scoped child (`:321-342`), cost object (`:345-361`), roles (`:366-433`), posted state terminal and only the engine reaches it (`:437-468`), header frozen outside the initial state (`:469-495`), transition permission (`:496-506`) | `packages/canonical-model/src/document-posting.ts` |
| Release admission | company ownership from the definition and storage (`:138-158`), cost-object types need a label read (`:159-171`), the dependency chunk must match (`:225-240`) | `packages/compiler/src/document-posting-admission.ts` |
| Dependency sets | v5, v6 and v7 roots, valued cost reads from `stock-cost-inputs.json` | `packages/compiler/src/document-stock-dependencies.ts:9-104` |
| Kernel | one transaction: grant, source lock, guarded state change, movements, facts, occurrence, replay | `packages/postgres-provider/src/inventory-posting-service.ts:1029-1045`, `document-stock.ts:44-124`, `document-stock-executor.ts:49-67` |
| Exactly once | one consumed grant per source record, one full return per original transaction, one reversal per movement | `db/migrations/0099_document_stock_issue.sql:20-21`, `0100_document_stock_return.sql:3-5`, `0101_document_stock_valued.sql:2-3` |
| Negative stock | company policy `reject` (the default), `allowWithFlag` or `allow` | `inventory-posting-service.ts:4634-4646` |
| Stock accounting | X22 rails post frozen relief once a company is enrolled | `docs/execution/packets/X22-S1B-RAILS.md` |
| Customize company ownership | a type created `entityOwned` gets a non-null company column, and its line table inherits it | `packages/customization/src/apply/record-type.ts:149,194`, `apply/line-table.ts:199,271` |
| Cost-object registration | adding a type to `costObjects` and binding the relation | `packages/customization/src/apply/ledger-cost-object.ts:78-82` |
| Recorded IDs | IDs derived from a stem, recorded once before save, an authored `ids` refused | `packages/customization/src/billing-binding.ts:105-162` |
| Lines editable only in the initial state | a Customize document editor with a lifecycle limits header updates to the initial state | `packages/customization/src/apply/editor.ts:102-114` |
| Move guards | a rule bound to moves, TRUE-only, evaluated in the move's own transaction after the row lock | `docs/design-notes/X3-GUARDED-MOVES.md:7-40` |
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
- No guard operand reads to-many rows ("every part is settled"). X3 leaves to-many to an aggregate operand
  (`X3-GUARDED-MOVES.md:33`).
- The kernel does not check `inventory_policy`. A non-stocked item on an issue line would post a movement, so the
  block must filter it out before the slip.

## 3. Options

| Option | What it is | Kernel change | Verdict |
| --- | --- | --- | --- |
| A. Bind stock on the host | `documentStock` directly on RP-4 | Yes: non-terminal posting, repeat posts per record, partial returns, header edits after post | Refused. It weakens five kernel invariants (§2.2). It is a one-way door on posting semantics for a convenience. |
| B. Minted stock slips (**recommended**) | The block mints a parts slip and a parts return type beside the host, a draft step that fills a slip from outstanding lines, and a guard on the host moves | None. It reuses v3, 0099–0101 and rungs 26–28 | Fits the kernel as built. Owner-visible limit: a quantity cut is a full return plus re-issue of that slip. |
| C. B plus line-level partial return | as B, plus a new `documentStock/v4` return of chosen lines and quantities | Yes: replace the one-full-compensation key with quantity-bounded lineage (Critical, migration) | Later slice (§10 slice 6), only if owners hit the re-issue path. Door D3. |
| D. Host-move workflow posts the slip | a workflow on the host's move drafts and posts the slip | Needs posting without a person | Refused. Every stock post requires a person's confirmation (`document-posting.ts:289`, X9 A7). A workflow may still *draft* a slip later. |

**Recommendation: B now, C if needed.** B is a building block that any record type with a lines table can use
(repair order, fabrication job, handyman call, kit build) and changes nothing in the Critical set.

## 4. The Customize patch kind

### 4.1 Name and shape

`declareLineStock`. On screen: **"Lines take stock"**. The name says what it does without a business word.

```ts
// packages/customization/src/line-stock.ts (new)
const id = CanonicalIdSchema;
export const RecordedLineStockIdsSchema = z.strictObject({
  stem: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/u),
  slipEntityId: id, slipLineEntityId: id, returnEntityId: id,
  issueOperationId: id, returnOperationId: id,
  takeOperationId: id, putBackOperationId: id, discardOperationIds: z.array(id).length(2),
  issuePermissionId: id, returnPermissionId: id, draftPermissionId: id,
  guardRuleIds: z.array(id).max(8),
});
export const DeclareLineStockSchema = z.strictObject({
  kind: z.literal('declareLineStock'),
  schemaVersion: z.literal('v6'),
  /** A tenant, company-owned record type (not itself a line table). */
  recordType: id,
  /** Its line table: the parent relation (parentScopedChild of recordType). */
  lines: id,
  /** Line link to Item (first-party item family). May be optional: lines without an item move nothing. */
  item: id,
  /** Line number field: the quantity in the item's base unit. */
  quantity: id,
  /** Where parts come from: a link to Location on the line, or one on the header ("Take from"). */
  location: z.discriminatedUnion('on', [
    z.strictObject({ on: z.literal('line'), link: id }),
    z.strictObject({ on: z.literal('header'), link: id }),
  ]),
  /** When stock leaves. Each business chooses; nothing is fixed. */
  take: z.discriminatedUnion('when', [
    z.strictObject({ when: z.literal('move'), moves: z.array(id).min(1).max(4) }), // lifecycle moves of recordType
    z.strictObject({ when: z.literal('line') }),   // a "Take from stock" action on each line
    z.strictObject({ when: z.literal('button') }), // a "Take parts from stock" action on the record
  ]),
  /** Moves that need every part back first (for example Cancel). Put back is always offered by hand too. */
  putBackOn: z.array(id).max(4).default([]),
  /** "withCost" = movingAverage (frozen relief, X9-S3); "quantityOnly" = no money. */
  costing: z.enum(['withCost', 'quantityOnly']),
  /** Recorded once before the change is saved; never authored (bindRatePlan R16). */
  ids: RecordedLineStockIdsSchema.optional(),
});
```

`moves` and `putBackOn` name the host's transition operations (`operation.<type>_action_<name>`,
`apply/lifecycle.ts:175-196`). They are the IDs the owner sees as move buttons.

### 4.2 What apply writes

Everything is written on a copy and committed only if every check passes, as `bindRatePlan` does
(`apply/billing-binding.ts:1-14`). The IDs use stem `custom_<host stem>_stock`.

1. **Parts slip** type `<Record label> parts slip`, `entityOwned`, with a required header link to the host and a
   UTC-instant `Taken at` field. It is registered in `costObjects` with the host as the cost-object type, at header
   scope. Lifecycle: Draft (initial) → Ready (move by the draft step) → **Taken** (engine only, terminal), and
   Ready → Discarded (ordinary move, terminal). Header updates are allowed only in Draft.
2. **Slip lines**: required links to Item and Location, an exact quantity with the host field's scale, a required
   unit text field, and a required link to the host line it came from. That is 3 of the 4 line links allowed
   (`line-rows.ts:11`).
3. **Parts return** type `<Record label> parts return`: header instant, a required link to the slip
   (`originalIssue`), Draft → Ready → **Returned** (engine only), and Ready → Discarded.
4. Two engine operations on `northstar.inventory:capability.posting`, both `o1` with human confirmation: the issue
   (`documentStock/v3`, `effect: issue`, `costing` = `movingAverage` or `quantityOnly`) and the return
   (`documentStock/v3`, `effect: return`, `issueOperation` = the issue). It also writes the capability requirement
   and transition permissions on each slip type.
5. Two **draft operations** on a new provider capability `northstar.inventory:capability.lineStockDraft`
   (§5): **Take parts from stock** and **Put parts back**. Each needs its own permission, copied from the host's
   transition permission plus a read of Item and Location.
6. **Guards** (X3 rules bound to moves, a new operand `lineStock`, §5.3):
   - on each `take.moves` move: "nothing to take, nothing to put back, no slip waiting";
   - on each `putBackOn` move: "no parts out, no slip waiting";
   - on every move into the host's initial state (reopen): "no slip waiting".
7. **Surfaces**: a "Parts from stock" panel on the host's record page, a "Stock" column on the host's line table,
   and record pages for slips and returns reached from the panel (contextual, no menu entry).

The member never writes a host field, never changes the host's lines and never touches item or location records.

### 4.3 Line field mapping

| Slip role | Comes from | Rule |
| --- | --- | --- |
| `item` | host line `item` link | lines with no item, or an item whose policy is Non-stocked, are **not stock lines** and are skipped |
| `quantity` | outstanding = host line quantity − net taken for that line | net taken = Σ quantities on Taken slips for the line − the same on slips with a Returned return |
| `location` | host line link, or the header link | must be set on every stock line when a slip is drafted |
| `unit` | the item's base unit when the slip is drafted | v1 is base unit only. Unit conversion follows X39. |
| `costObject` | the slip's header link to the host | always the host record (X21 cost object) |
| `effectiveAt` | server instant when the slip is drafted | the kernel enforces seven-key order and the backdate bound |

### 4.4 Triggers: which move issues and which returns

- `take.when = 'move'`: pressing **Parts used** (or **Done**) opens the parts review first. The page drafts the slip,
  shows the quantities and, with cost, the frozen amounts, and asks for confirmation. Then it performs the move. The
  guard refuses the move while anything is left to take or put back, so the move cannot run ahead of the stock.
- `take.when = 'line'`: each stock line gets **Take from stock**. The slip has that one line.
- `take.when = 'button'`: **Take parts from stock** on the command bar takes everything outstanding.
- `putBackOn`: pressing **Cancel** first offers **Put parts back** for every slip still out, then moves.
- **Put parts back** is always available by hand on a slip that is out, whatever the trigger.

A quantity that went down (3 → 2) or a removed line is settled by returning the whole slip that holds it and taking
the remainder again. The review shows both halves in one dialog (§7.2). With `when: 'line'` each slip has one line,
so returning it affects only that line.

### 4.5 Valuation

`withCost` compiles `costing: movingAverage` and requires the stock cost reads in the release. The admission
refuses missing cost queries with reason `dependencies` (`document-posting-admission.ts:225-233`), and apply says so
first. The frozen relief is the X9-S3 fact: the return restores exactly the frozen cents. Incomplete coverage holds the
whole slip visibly (X9 A5, X22). `quantityOnly` writes facts without money. X22 refuses an unvalued issue against
managed stock in an enrolled company (`X22-INVENTORY-POST-BIND.md:44`), so the drafter proposes `withCost`.

## 5. The new runtime pieces (not the kernel)

### 5.1 The draft capability `lineStockDraft`

A provider route, not the posting kernel, so it does not enter the Critical set. In **one** transaction:

1. Resolve the host in its stored company under the caller's grants and lock it `FOR UPDATE`. A move, another draft
   and a reopen of this host serialize on that lock.
2. Refuse if a slip or return for this host is in Draft or Ready ("one slip waiting at a time").
3. Read the host's lines and all Taken slips and Returned returns for the host. Compute outstanding per stock line.
4. **Take**: create a slip and its lines for positive outstanding quantities, with the unit from the item and the
   location from the line or header, then move it Draft → Ready. **Put back**: create one return per slip that
   holds a line with negative outstanding (or every slip still out, for a `putBackOn` move), each moved to Ready.
5. Return the slip IDs. The page then calls the ordinary engine confirmation (review digest, grant, post) for each.

Item, location and host references use the same Unavailable refusal as the kernel for foreign, unreadable and unknown
IDs (X9 A9). The drafted slip is an ordinary record. The kernel still checks everything again under its own locks.

### 5.2 Why the race is safe without touching the kernel

- Two people press **Take** together: the host lock serializes them. The second finds a slip waiting and is refused.
- Someone reopens RP-4 while a slip is Ready: the reopen guard sees the waiting slip and refuses. Lines can change
  only in the initial state (`editor.ts:102-114`), so a Ready slip cannot go stale against its lines.
- A slip posts twice: the kernel's terminal-source key refuses (`0099:20-21`).
- A return runs twice: the full-return key refuses (`0100:3-5`).

### 5.3 The guard operand `lineStock`

An X3 guard operand `{kind: 'lineStock', binding, test: 'settled' | 'allBack' | 'noneWaiting'}`, evaluated in
`prepareMutation` after X3 has locked the host row. It reads the host's lines, slips and returns in the stored
company. It is TRUE-only, and unknown refuses. The compiler admits it only on a machine that X3 already counts as
guardable by itself, and it binds every move into a guarded target state (X3 A3). Reader: a new operation rung,
provisional **45**.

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
| L6 | every `take.moves` and `putBackOn` ID is an active ordinary move of `recordType`'s machine, none enters the initial state, the two sets do not overlap, and the machine is guardable by itself (X3) | `lineStock.moves` |
| L7 | `take.when = 'move'` requires a lifecycle on `recordType` | `lineStock.lifecycle` |
| L8 | one `declareLineStock` per line table | `lineStock.duplicate` |
| L9 | `withCost` requires the stock cost reads in the release | `dependencies` (existing) |
| L10 | the minted IDs match the recorded `ids`, and the compiled slip operations equal the member's output byte for byte | `lineStock.catalog` |

The release floor is the maximum of rung 28 (valued) or 26/27, and rung 45 for the draft capability and guard.
Rule 13 holds: compute it from present declarations and never compare it for equality.

## 7. What a person sees

### 7.1 Refusals, exact sentences

Apply refusals use code `CUSTOMIZE_LINE_STOCK_INVALID`. One sentence for each cause:

| Cause | Sentence |
| --- | --- |
| L1 not company-owned | `Choose a record type that belongs to one company; parts come from that company's stock.` |
| L1 is a line table | `Choose the record type itself, not its lines.` |
| L2 | `Choose a lines table of this record type.` |
| L3 | `Choose a link on these lines to an Item.` |
| L3 missing link (S04 trap) | `These lines have no link to an Item. Links can be added when the lines table is first created.` |
| L4 | `Choose a number field on these lines for how many are used.` |
| L5 | `Choose a link to a Location on the lines or on the record, for where parts come from.` |
| L6 initial | `Stock cannot move on a move back to {state}; choose a move forward.` |
| L6 overlap | `A move cannot both take parts and need them back.` |
| L6 not guardable | `The move {move} already has its own rules from another block; choose a different move.` |
| L7 | `Add a lifecycle first, or choose to take parts with a button or per line.` |
| L8 | `These lines already take stock. Change that setting instead of adding another.` |
| L9 | `Parts with cost need the stock cost reads, which this app does not include. Choose quantity only.` |
| authored `ids` | `Stock IDs are assigned when the change is saved.` |

Runtime refusals on the record (plain, with the kernel code kept in details):

| When | Sentence |
| --- | --- |
| not enough stock (`INVENTORY_STOCK_NEGATIVE`) | `Not enough {item} at {location}: {available} on hand, this needs {quantity}.` |
| no location on a stock line | `Line {n} needs a location to take {item} from.` |
| quantity not above zero | `Line {n} needs a quantity above zero to take {item} from stock.` |
| slip waiting | `Parts slip {slip} is waiting. Take or discard it first.` |
| guard on a take move | `Take the parts from stock first: {count} lines are not settled.` |
| guard on a put-back move | `Put the parts back first: {count} parts are still out on this {record}.` |
| guard on reopen | `Parts slip {slip} is waiting. Take or discard it before reopening.` |
| review changed (`INVENTORY_DOCUMENT_REVIEW_CHANGED`) | `The figures changed while you were looking. Check them and confirm again.` |
| unit mismatch | `{item} is now counted in {unit}. Discard this slip and take the parts again.` |
| period closed | `Stock for {date} is closed. Ask someone who can open it.` |
| unavailable reference | `Unavailable` (unchanged, byte-identical, X9 A9) |
| incomplete cost | `Some of {item} has no known cost yet; the cost is held until it is known.` (the slip still posts the quantity) |

### 7.2 On the record page and the line table

- **Line table**: a **Stock** column: `Taken 2 m`, `To take 1`, `To put back 1`, `Not from stock` (no item or a
  Non-stocked item), or `Waiting (PS-12)`. Lines can be edited only in the initial state, as today.
- **Parts from stock panel**: slips and returns with number, state, when, who, and with cost the frozen amount
  (`PS-12 · Taken · 2 m HOSE-12, 4 CLAMP-8 · CAD 182.40`). Buttons: **Take parts from stock** and **Put parts back**,
  plus **Take** and **Discard** on a waiting slip.
- **Review dialog** (before any post): one row per line: `Take 2 m HOSE-12 from Van 2 · CAD 170.00` and
  `Take 4 CLAMP-8 from Van 2 · CAD 12.40`. For a cut: `Put back PS-12 (2 m HOSE-12, 4 CLAMP-8)` and then
  `Take 2 m HOSE-12, 3 CLAMP-8`. Cost differences from the re-issue are shown: `Cost changes by CAD −3.10`.
- Moving on with **Parts used** runs the review and then the move. If stock is short, nothing moves and the
  sentence names the item.

## 8. Edge cases

| Case | Behaviour |
| --- | --- |
| Not enough stock | The company's policy applies (`reject` by default). The post rolls back, the slip stays Ready, and the person can discard it, change the location or wait. With `allowWithFlag` it posts and the movement is flagged. |
| Line edited after issue | Only possible after a reopen, which is refused while a slip waits. On the next take, the outstanding quantity is the difference. More is a new slip. Less is a full return of the holding slip and a re-take (§4.4). |
| Line removed after issue | Its outstanding quantity is negative, so it shows `To put back`. The take and put-back guards keep the record from moving on until it is settled. The slip line's link to the removed host line keeps its history. |
| A returned part | Put back by hand. A return mirrors the slip's stored movements to their original location and cost (X9-S2 and S3), even if the line now says otherwise. |
| Work order cancelled | `putBackOn: [Cancel]` returns every slip still out before the move. Without it, Cancel is not guarded and the panel shows parts still out. The drafter always proposes it when the lifecycle has a state named like Cancelled. |
| Two companies | The slip takes the host's stored company. Item and location are tenant-shared and stock is keyed by company, item and location, so company A's order never moves company B's stock at a shared van (X9 control "Trust the selected company"). |
| Item without stock tracking | A Non-stocked item, or a line with no item, is `Not from stock` and never reaches a slip. Making a stocked item Non-stocked later does not change slips already taken. |
| Negative stock policy | Read under the kernel's locks for each company. Not part of the block. |
| Item archived after take | A return to the original location still works (X9-S3 item 1). A new take refuses with Unavailable. |
| Base unit changed | The kernel refuses (`INVENTORY_BASE_UNIT_IMMUTABLE` or unit mismatch). Discard and re-take. |
| Block retired | The drafts and guards retire. The slip and return types and their engine operations stay active for returns. A retired block can still put back, never take. |
| Same record, two lines, same item | Separate slip lines with separate host-line links. The kernel sorts stock locks. |
| Waiting slip forgotten | It blocks reopen and further takes on that record only, and the panel shows it. **Discard** is an ordinary move. |

## 9. How it fits invoicing later

- **Price** is billed from the host's own lines, not from slips. X5-DOCGEN `bill` reads a stored money field of the
  source line (`X5-DOCGEN.md` §2.1). RP-4's parts and labour land on the customer's invoice whether or not stock has
  moved. An owner who wants "bill only parts taken" adds an X3 guard on the bill or invoice move with `lineStock`
  test `settled`, with no new block.
- **Cost** flows from the frozen relief on the slip to X22 (Dr cost of sales, Cr inventory asset) with RP-4 as the
  cost object (X21). Repair margin = the invoice lines minus the frozen relief on the same cost object.
- Nothing in this design writes an invoice line, and X5 never writes stock. The two meet only at the host's lines.

## 10. Slices, smallest first

| Slice | Business checkpoint | Pieces | Migration | Critical |
| --- | --- | --- | --- | --- |
| 1 · Member by hand, button take, quantity only | The owner adds "Lines take stock" to RP-4, publishes it and presses **Take parts from stock**. Van 2 shows −2 m and −4, and the slip shows Taken. | `declareLineStock` (button, quantityOnly), minted slip and return, engine ops, `lineStockDraft` take, panel, Stock column; oracle = the X9 fixture's bytes under an ID map | none | no |
| 2 · Put back | **Put parts back** on PS-12 restores 2 m and 4 to Van 2. A cut from 4 to 3 clamps runs a return and a re-take in one dialog. | put-back draft, review pairing | none | no |
| 3 · With cost | The panel shows CAD 182.40. A put back restores exactly that, after a price change. | `withCost` → movingAverage, cost in the review | none | no |
| 4 · When stock moves | **Parts used** takes and then moves. **Cancel** puts everything back first. Per-line **Take from stock** works. | `take.when` move and line, `putBackOn`, the `lineStock` guard operand, rung 45 | none expected; provisional **0128** only if the guard reader is a SQL function like 0084 | no |
| 5 · Drafter | "When the mechanic marks parts used, take the parts from the van" drafts the member. | `DRAFTER_KINDS` entry and render text. Each slice from 1 carries a dated `DRAFTER_EXCEPTIONS` row until this one (`ai-draft-kinds.ts:405-414`) | none | no |
| 6 · Line-level return (optional, owner D3) | Put back 1 clamp without touching the hose. | `documentStock/v4` partial return, quantity-bounded compensation lineage | provisional **0129** (kernel) | **yes** |

Slices 1–5 enter no Critical path and no migration. They mount Customize and the inventory capability's route table,
so they run after any lane that is editing `document-stock*.ts` or the inventory route roster, and in parallel with
X5-DOCGEN, BOOKING-SLOT and BILLING-BINDINGS. Migration numbers are provisional and contiguous from top + 1 at
integration; the orchestrator assigns them.

## 11. One-way doors for the owner

| # | Door | Recommendation |
| - | ---- | -------------- |
| D1 | The patch kind name and shape `declareLineStock` (it is replayed forever once a tenant publishes it) | Accept as in §4.1. |
| D2 | Stock moves only on a person's confirmation, never by a workflow or a move alone | Keep it. It is an existing kernel rule (X9 A7) that this design does not open. |
| D3 | A quantity cut is a full return plus re-take (two postings, and the re-take is valued at the current average) instead of a partial return | Accept for v1. Build slice 6 only if owners find the re-take confusing. |
| D4 | Parts are priced on the host's lines, and the cost is the frozen relief on the slip, so price and cost never share a field | Accept. It matches X5 and X22. |
| D5 | Recorded IDs (`ids`), stem `custom_<type>_stock` | Accept. Same rule as `bindRatePlan`. |
| D6 | v1 quantities are in the item's base unit | Accept. X39 units follow. |

No ruling on money, time or identity is introduced. Valuation, currency rounding and the cost object are X9-S3, X22
and X21 rulings already made.

## 12. Test plan

Ordinary tests: parse/apply/compile for each refusal sentence in §7.1 (L1–L10). The rental discovery test adds step
S37 "repair lines take stock" and flips it to accepted. Upgrade replay of the member with recorded `ids`. Compile of
two unrelated hosts (repair order and fabrication job) with renamed fields producing the same slip shape (rules
17/19/20). Drafter coverage (`DRAFTER_KINDS` or a dated exception).

**Silent-harm controls.** Each mutation must turn a named test red.

| # | Mutation | Test that must fail |
| - | -------- | ------------------- |
| C1 | Drop the host `FOR UPDATE` in the take draft | Two concurrent **Take** presses on RP-4 with 2 m outstanding: exactly one slip of 2 m is Taken, and Van 2 moves by −2 m, not −4 m. |
| C2 | Compute net taken without subtracting Returned returns | Take 4, put back, change to 3, take: Van 2 ends at −3 overall, not 0 or −7. |
| C3 | Copy a Non-stocked line onto the slip | A labour line linked to a Non-stocked item: zero movements for that item, and the slip has 2 lines, not 3. |
| C4 | Read the location from the current header on put back | Take from Van 2, change the header to Van 3, put back: +2 m at Van 2, zero at Van 3. |
| C5 | Take the company from the selected workspace, not the host | A host in company B with A selected: only B's stock at the shared van changes. Foreign and unknown items return byte-identical Unavailable. |
| C6 | Skip the reopen guard | Reopen while PS-12 is Ready, change a line, post PS-12: the reopen must refuse, and the slip and lines stay equal. |
| C7 | Evaluate the guard outside the move's transaction | Race a take with the Parts used move: either the move sees the settled lines or it refuses. A Parts used record with an outstanding line never commits. |
| C8 | Return only the changed line's movement instead of the whole slip in v1 | A cut of one clamp: the return mirrors every movement of PS-12 (the hose too) and the re-take re-issues the hose. The net on Van 2 is −2 m and −3. |
| C9 | Recompute cost on put back | Take at CAD 8, receive later at CAD 10 dated earlier, put back: the restored cents equal the frozen ones (inherits X9-S3 control, through the minted types). |
| C10 | Let a retired block still draft a take | After retirement, **Take** is gone and the operation refuses. **Put back** still works. |
| C11 | Map `quantity` to the host's price field (role swap in apply) | The compiled slip's quantity role equals the declared field, and a byte oracle against the fixture under the ID map fails on swap. |

The kernel controls of X9-S1B, S2 and S3 already cover the posting itself, and slices 1–3 re-run them through a
minted type rather than the fixture.
