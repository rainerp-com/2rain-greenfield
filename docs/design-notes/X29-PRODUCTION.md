# X29 · Fill an order, convert stock and see what is short

**Rule 17(a).** A **line fill** copies lines from a linked template record into an existing draft, scaled by a header quantity. A **stock conversion** issues and receives several declared line sets in one terminal post, in the document's stored company, against one cost object. When valued, its receipts share exactly the value its issues relieved. A **stock projection** nets declared open demand against available stock and admitted supply by item and location.

**Rule 17(b).** The following use the same declarations and operations. Business names, field names, formulas and lifecycle labels live in customization. The platform resolves released IDs (rules 16, 19 and 20).

| Block and surface | Who uses it unchanged |
| --- | --- |
| A · Fill lines on a draft record | A fabricator fills a production order from a recipe. A rental repairer or handyman fills job parts from a service kit. A distributor fills a kitting order. A quality inspector copies checklist steps and a maintenance planner copies tasks onto a work order. |
| B · Confirm a terminal document | A fabricator makes finished goods and by-products for stock. A distributor assembles kits or takes them apart. A rental shop refurbishes a returned unit into a distinct sellable item. A handyman builds a van kit. |
| C · Shortage list with line detail | A shop sees components short on released orders, a repairer sees parts short on open jobs, a distributor sees sales demand against stock and incoming purchase orders, and a handyman sees what to restock in the van. X19 can use the same numbers for replenishment. |

**Rule 17(c).** Fill one level of writable, non-money lines so the person can check the rounded quantities. Convert in base units at one instant so both sides can commit and reverse together. Project current open quantities so a clerk can answer “what is short?” before any time-phased planning is built.

Evidence uses main at `f980c37c2`, the named X9 packet refs and the X9/X22 design-read verdicts in `/home/rvham/2rain-missions/`. Both reads concluded “PROCEED WITH AMENDMENTS”.

## What the production probe establishes

At `f980c37c2`, run `node --import tsx docs/design-notes/gap-discovery/run.ts production`. P1a/P1b compile a recipe, batch quantity, output item and component rows linked to items. P2a/P2b compile an order with a recipe, six states, planned quantity and component rows linked to item and location. P1c (by-products) and P3a (consumed plus produced) both refuse “multiple line tables”. P3b consequently has no posting line type to link. [Seven recorded results](gap-discovery/production.results.txt) · [Declarations](gap-discovery/production.steps.ts)

Customize dispatches both members in `packages/customization/src/apply.ts:234–237`. The child inherits company ownership and has a required parent relation. LINE-ROWS-1 admits reference links on those children. See `packages/customization/src/apply/line-table.ts:72–79,118–155` and `packages/customization/src/apply/link.ts:77–92,223–230`.

A bill of materials is tenant data. Store batch size, yield and scrap as fields. For a per-unit quantity, required = planned × quantity per unit × (1 + scrap fraction). For 10 frames at 2 m each and 5% scrap, show 21 m. An intermediate frame can itself be another recipe's output. Open that recipe and fill its order separately. A second by-products table on the recipe needs X11.

## A · Fill the existing draft

An optional `lineFills` key in v6 preserves every existing definition and catalog byte when absent. Each declaration names stable field, relation and state IDs.

```
{ id, targetEntity, targetLines, sourceLink, sourceLines,
  scale: { targetQuantityField, sourceBatchField? },
  map: [{ from, to, scaled }], allowedStates }
```

`sourceLink` is a stored to-one link on the target header. Each line relation must belong to its named parent. Map a source line field or link to a compatible writable target field or link. Refuse money, tax, totals and derived targets. A link copies its identity unchanged. Only exact numeric pairs can be scaled.

For each scaled field compute source × target quantity / source batch using exact arithmetic. Omitted batch means one. A missing operand or nonpositive batch value refuses the fill. Round half-up once to the target field's scale. A template using 2.50 m per four outputs, ordered for nine, previews 5.63 m at scale two. Store the 5.63 the person confirmed.

Authorize the target update and line creates. Read the linked source header, all its live lines and mapped references under the caller's read grants in the target's **stored** company. Foreign, unknown, archived and unreadable sources all give the same public status and refusal bytes. Page counts, labels and IDs cannot disclose which check failed (bug class 1).

Bind the target revision, source revisions, map and exact preview to the confirmation. In one transaction lock both headers in stable order against edits to their lines. Recheck the stored company, caller grants, target `allowedStates` and complete source image before writing through the ordinary guarded child writer. A changed source needs a fresh preview. Any live line from this fill gives `lineFill.targetNotEmpty`, even if the template link changed. Manually entered rows remain.

Record the fill ID, scoped typed target and generated line IDs in the immutable operation receipt. Under the header lock intersect *all* prior receipts for that fill and target with the live children, including other clerks' fills. An authorized exact retry replays its receipt. Archiving every generated row permits a fresh fill. This design needs no new SQL table. The receipt accepts JSON and lookup spans principals internally. See `db/migrations/0009_semantic_operation_receipts.sql:7–15,39–57`, `db/migrations/0010_semantic_operation_receipt_scope.sql:20–32` and the guarded batch insert in `packages/postgres-provider/src/module-runtime-interpreter.ts:1093–1129`.

X5 creates a downstream draft through the target core's supply API and fences source revisions through Issue. That is where money copies belong. A writes into the current draft and its authority ends at the fill. The two could share a mapper if X5 grows an existing-draft, non-money target. See `origin/notes/DESIGN-CORE-WAVE-1:docs/design-notes/X5-DOCUMENT-GENERATION.md:7–17,24–30,49–58` and `packages/postgres-provider/src/billing-generate.ts:59–67`.

## B · One stock conversion

X9 S1A built `documentStock/v1` with one `lines.relation`, `effect: 'issue'` and `costing: 'quantityOnly'`. It binds the header instant, item, location, base unit, quantity and a company-owned cost object. See `origin/packet/X9-S1A-DECLARATION:packages/canonical-model/src/document-posting-schema.ts:23–39` and `origin/packet/X9-S1A-DECLARATION:packages/canonical-model/src/inventory-document-posting.ts:49–75`.

Add a sibling `bindingVersion: 'documentStock/v2'` on the same engine. Retain the header and terminal state edge. The conversion adds the following members.

```
costObject: { scope: 'header', relation } | { scope: 'self' }
lineSets: [{ relation, effect: 'issue' | 'receive', roles }]
costing: 'quantityOnly' | 'conversion'
```

Keep v1's single-issue-set bytes, digest and dispatch. V2 requires at least one issue set and one receive set. At compile, activation and load, verify that every distinct relation is a frozen, company-carrying child of the same header and check its item, location, unit and quantity roles. At post require populated inputs and outputs and a positive base quantity on every live line. The engine supplies the signs. Refuse a line-scope cost object and an item on both sides, even at different locations. The document's stored company owns the header-linked object or the document itself. Reworking the same item would make its own average an input.

For valued receipts, each receive line binds a `costShare` exact number ≥ 0 and the sum must be positive. A zero share means a real, known-zero by-product. Every movement keeps the same stored company and typed cost object. In a kit build, −2 wheels and −1 frame can yield +1 bike and +1 ordinary by-product.

Show all sets and effects before confirmation. Take all affected stock locks in serializer order, then the request-key lock. On a fresh post lock one confirmed grant, the release and policy, then the frozen header. Under lock re-read the full sets and current permissions. A changed set of stock keys requires a fresh transaction. Lock item masters in ID order, check base units, stock, reservations and open period. A changed review digest rolls back the post. See `packages/postgres-provider/src/inventory-posting-service.ts:1250–1258,1464–1493,3660–3672,4076–4087`.

Plan every issue first, in declared set order then stable line ID, followed by every receipt in the same order at the header effective instant. Encode phase and fixed-width set order ahead of the line ID in v2's bounded movement source line so persisted replay has that order. Keep typed source identity separately. The frozen seven-key comparator sorts source line before posting role. See `packages/domain/src/inventory/contracts.ts:919–955` and `packages/postgres-provider/src/inventory-posting-service.ts:3415–3430`.

Flip the header once. On one client write movements, per-movement facts, receipt and one X2 transition occurrence under the same operation ID. The consumed grant's terminal key covers tenant, environment, company, source type and record across all sets and request keys. Verify the complete movement/fact set before commit. See `origin/packet/X9-S1B-KERNEL:db/migrations/0090_document_stock_issue.sql:7–35,126–149`.

## The value of the outputs

**For each currency, sum(receive minor deltas) = −sum(issue minor deltas).** Read the X9 frozen issue relief under item locks, across the company's locations. The book basis replays stored minor units. Today's operational valuation draws from each cost pool in proportion to the quantity issued and recognizes cost on goods-receipt inflows. See `packages/postgres-provider/src/inventory-valuation.ts:172–189,190–236` and `packages/domain/src/inventory/contracts.ts:912–918`.

Let V be the nonnegative amount relieved in one currency, in minor units. Give each output its exact rational share V × weight / sum(weights). Take the integer floors, then distribute the remaining units by largest fractional remainder, breaking ties by stable line ID (relation ID if UUIDs tie). CAD 100.00 at weights 1, 1, 1 gives CAD 33.34, 33.33, 33.33 in that order. A fourth line at weight zero receives exactly zero.

If **any** issue has partial or unknown relief, refuse the entire valued conversion before writing, with `inventory.conversionCostIncomplete`. Eight metres at CAD 8 and two unpriced metres cannot fund a bike at CAD 64. There is no conversion from two uncovered metres to uncovered bikes. Ten metres with documented zero cost are complete.

Allocate CAD and USD independently, without FX. Store both sets of minor deltas and count each physical output's base quantity once. A bike carrying CAD 100 and USD 20 is still one bike. X9's planned receive takes one actual unit cost and currency. S6 must admit allocated components and make later issues and mirrors replay them without duplicating covered quantity. The movement records quantity. Its cost fact records the currency components.

Apply X9 A4 to **every input and output item** on both a conversion and its return. Refuse a valued position before any existing cost fact for that company and item. A5 requires nonnegative company-wide quantity and value per currency, and zero quantity leaves zero value in every currency pool. Refuse conversion if its simulated post would violate any of these conditions. Exhausting a pool takes its last cent. Bind the input basis, weights, output allocations and their currencies into the grant. Recompute after the item locks and refuse stale confirmation. See `X9-design-read.result.txt:41–53,74–77` and `origin/packet/X9-S1B-KERNEL:packages/postgres-provider/src/inventory-posting-service.ts:1385–1435` for the existing line-digest check.

**Cross-area request to LEAD-P2 (X22).** Admit a document-level `convert` effect. An ordinary CAD 80 issue debits expense or cost of sales and credits inventory. A conversion of the same value debits the receiving inventory asset CAD 80 and credits the issuing inventory asset CAD 80. If both map to one account, record X22's explicit neutral outcome with the contributing facts and zero journal calls. There is no P&L leg to tag in X21. The cost object stays on the stock facts.

Refuse valued conversions in an X22-enrolled company before any stock write until X22 admits this effect. Once admitted, complete multi-currency documents in enrolled companies get one whole-document accounting hold and zero writer calls until R4. Partial input cost still refuses the stock conversion. See `origin/notes/X22-INVENTORY-POST-BIND:docs/design-notes/X22-INVENTORY-POST-BIND.md:19–26,36–48`, `X22-design-read.result.txt:23–35,67–69` and `origin/notes/X21-LEDGER-COST-OBJECT:docs/design-notes/X21-LEDGER-COST-OBJECT.md:23–26`.

**Full return.** A separately confirmed terminal return locks the original and mirrors **all its stored movements**, taking outputs out first, then putting inputs back. Negate original quantities and every stored minor unit, including residual cents. Copy item, location, unit and cost object and link each inverse to its original. Enforce one full return per original conversion.

Before any write, replay the entire mirror against the negative-stock policy, live reservations and X22 A5 pools. Make 10 bikes, sell four, try to take back 10 from the six left. Refuse under the default policy. Even with enough physical stock, refuse a mirror that leaves negative value or cents on zero quantity. No partial return. Every first-party conversion declaration waits until S5 lands (X9 ruling 1). See `X9-design-read.result.txt:65–69` and `X22-design-read.result.txt:32–35`.

## C · Stock projection

Declare an optional `stockDemands: [{ id, entity | lineRelation, itemLink, locationLink, openQuantityField, neededBy?, openStates }]`. Resolve each demand from its own entity or a named child relation. The location link may live on its header. The open quantity is an exact base-unit field, possibly derived. The date is optional and the header's stored lifecycle determines whether a live line counts.

Use one authorized read snapshot per stored company. Group by item and location and include demand-only groups even when on-hand is zero. Show `onHand`, `reserved`, optional `incoming`, `demand`, `projected = onHand − reserved + incoming − demand` and `shortage = max(0, −projected)`. On the same row, drill into readable demand lines, open quantities and dates. At a usable shop location, 12 on hand − 5 held + 4 incoming − 15 demanded leaves −4 projected and 4 short. With incoming turned off the shortage is 8.

Use the reconciled posted balance and remaining live sales-order reservations for each stock identity. Keep unusable locations out of available supply. For opted-in incoming, take released, live purchase-order lines, ordered less net received, at the stated receiving location. A missing planned location cannot supply a named location. Include readable, unassigned quantities only in company-wide item totals. See `packages/postgres-provider/src/inventory-posting-service.ts:8555–8587`, `packages/postgres-provider/src/fulfillment-read-model.ts:165–209,416–455`, `packages/postgres-provider/src/commercial-read-model.ts:227–255,478–492` and `packages/postgres-provider/src/goods-receipt.ts:242–251`.

For sales demand, subtract its own remaining reservations from ordered less net shipped before adding it to demand. Otherwise the same hold is subtracted twice. Count a typed demand line once per company across declarations. Refuse overlapping declarations or an ambiguous runtime match. Admit any future declared supply under the same scope, completeness and single-count rules.

Read each demand line under the caller's grant in its **stored company**. An unreadable line or missing quantity withholds totals that depend on it, including projected stock and shortage (classes 1 and 4). Keep accessible detail. If the caller lacks coverage for a source, withhold for its entire possible scope, even when empty. This gives the same answer whether a hidden line exists or not. Derive visible item keys only from authorized data. No hidden IDs, counts or difference totals. Apply this rule to enabled supply reads too. The read contract distinguishes absent and withheld fields in `packages/runtime/src/semantic-query-gateway.ts:136–143`.

G13 totals a to-many relation for **one record**. This query combines open documents by item and nets them against stock. X19 can consume its shortage and coverage status. Time buckets and “issued so far” derived from X9 facts by cost object come later.

## Deliberately deferred

- **Work in progress.** Issuing over several weeks and receiving later from the cost object's accumulated relief needs an X22 WIP asset role. Make-to-order material delivered straight to a customer follows the X9 issue to the job, X22 cost of sales and X21 tag. It adds no X29 stock receipt.
- **Labour, overhead and routing.** Absorbing labour into an output needs X6's dated rate and an X22 absorption role. Work centres, operations and time entries already compile as records. Scheduling them is separate.
- **Units and traceability.** Use each item's base unit. G14 adds lot/serial roles and input-to-output genealogy through a later binding version. The owner writes off remnants at the cut and tracks them as tenant records (`CROSS-BUSINESS-GAPS.md:102–103`). A stock by-product must be an ordinary stock item.
- **Partial completion.** Finish six today and four tomorrow with two terminal conversions linked to one production order and the same cost object. Each owns its own movements, value and return.

## Slices and dependencies

At this base migration 0086, operation 16 and query 9 are highest. Every new migration or reader takes its own family's top + 1 **at merge**. Compile a floor only for a present declaration, verify it at activation and load, and dispatch by binding version. Query definitions carry permissions and source IDs into the catalog. See `packages/canonical-model/src/reader-rungs.ts:156–180,187–196`, `packages/canonical-model/src/line-totals.ts:38–44` and `packages/compiler/src/projections.ts:1013–1032,1044–1050`.

| Slice | Start condition and provisional number | Business checkpoint |
| --- | --- | --- |
| S1 · Line fill | **Start now** on main. Operation 17 if next. No migration with receipt-backed line IDs. | Fill nine from a four-unit template. Confirm 5.63 m. A second clerk cannot duplicate the lines. |
| S2 · Stock projection | **Start now** on main, independently of S1. Query 10 if next. Read-only. | Open the shortage of four and see its source orders. A clerk missing the demand grant sees withheld totals. |
| S3 · Conversion declaration | After X9-S1A on main. Operation top + 1 (19 if X9 lands at 18). Quantity-only admission, named execution refusal, no SQL. | Compile two independent line sets, preview their roles and see that Post is unavailable. X11 gates multi-table authoring in Customize. |
| S4 · Quantity-only post | After S3 and X9-S1B on main. Successor to 0090 (0091 if next), using S3's binding. | Post two wheels and a frame into a bike. See −2 wheels, −1 frame and +1 bike on one receipt, with one transition occurrence. |
| S5 · Full return | After S4 and X9 slice 2 on main. Return binding takes operation top + 1. Extend its one-return guard in the next migration if needed. | Return an intact build, then try the ten-bike return after a sale and see the refusal. First-party adoption can begin. |
| S6 · Valued conversion | After S5 and X9 slices 3 and 4 on main (cost facts, components and receive evidence). Operation top + 1 for valued admission, migration top + 1 for any new fact shape. | Inspect the three CAD shares, consume an output at its funded cost and return an intact conversion penny for penny. Enrolled companies require X22 support. |
| S7 · Customize, drafter and evals | After the corresponding operations/query and X11 for multiple line tables. G2 pattern, one member per train. | An owner drafts A, B and C from their schemas in-app, previews, publishes and rolls back. Rule 12 live evals cover each member and its refusal. |
| X22 · Convert booking | LEAD-P2 owns the SQL adapter, obligation, outcome and mirror. | Inspect both asset legs or the neutral outcome and trace every cent back to the conversion. |

Serialize X29 with X9 on `packages/canonical-model/src/document-posting-schema.ts`, `packages/canonical-model/src/inventory-document-posting.ts`, the shared checker `document-posting.ts`, `packages/postgres-provider/src/document-stock.ts`, its executor, the posting service and the objects introduced by `db/migrations/0090_document_stock_issue.sql`. Start each dependent X29 slice from main **after** its X9 prerequisite lands. X9 branches remain owned by their lanes.

## Silent harm · one discriminating red per claim

| Fault | Fixture and observation that must fail |
| --- | --- |
| Create or destroy value | Split CAD 100.00 three ways at 1:1:1. In stable order require 33.34/33.33/33.33 against −10,000 cents. Add USD 20 and check its signed sum independently. |
| Value an unknown input at zero | Convert 8 known + 2 unknown units. Require the incomplete-cost refusal and zero effects. With documented zero cost for the two, the same conversion succeeds. |
| Give a zero-share by-product value | Weights 1 and 0 on CAD 7.01 must store +701 and **known** 0 cents with complete coverage on both. |
| Accept an item on both sides | In one company issue a stocked item at the shop and receive the same item at the van. Use distinct line IDs and valid quantities. Require refusal with both location balances intact. |
| Return consumed outputs | Receive 10 bikes, sell four and attempt the full return. Six remain, no inputs are restored and no return key is spent. |
| Rebuild a mirror from edited lines | In the fixture change the posted source line from 2 wheels to 3 and redirect its header link after posting. Require +2 at the original location against the original object and the exact inverse of every stored cent. |
| Read another company's recipe | In one tenant, select company B's valid recipe on A's draft. Compare the complete response to an unknown, archived and unreadable recipe. No preview rows or writes. |
| Count unreadable demand as zero | Hide the read grant on a source demanding 9 against 5 available. Withhold the total and shortage. The same grant against an empty hidden source yields identical public coverage. |
| Count one demand line twice | Point two declarations with overlapping open states at the same 7-unit line. Require refusal of the overlap. A valid single declaration shows 7. |
| Post twice under different request keys | Race two valid confirmations for one terminal source. Count one consumed terminal key, one fact per movement and one occurrence. Offer a second otherwise valid grant/companion at a later revision on the same typed source. Require the named terminal-key violation even with a different transaction ID. |
| Backdate a valued conversion | With stock available and an open period, add a later cost fact on the output item alone. An earlier conversion must refuse. Repeat with the later fact only on an input item. |

## Corrections against the brief

1. **Probe scope and X11.** The harness compiles a cumulative patch chain. Live Customize admits a line link in the same change that creates its line table. P1b/P2b prove the shape. Publish the links with their line type. P3a also uses a date and an ordinary transition into Posted. After X11, an executable example still needs required posting roles, a UTC instant and an engine-only terminal edge. PR [#151](https://github.com/rainerp-com/2rain-greenfield/pull/151) was open, awaiting integration, outside GitHub's merge queue when checked. See `docs/design-notes/gap-discovery/lib.ts:141–164`, `packages/customization/src/candidate.ts:87–92`, `packages/customization/src/apply/link.ts:47–74` and `origin/packet/X9-S1A-DECLARATION:packages/canonical-model/src/document-posting.ts:124–128,345–355,374–405`.
2. **Formula and routing evidence.** X12 reads operands on the same row. A scales the header quantity over the batch and maps a writable input for scrap calculations, or scales an already derived source quantity. X12 cannot reach across that link itself. F8a proves work centres and operations. F8c proves time entry. See `packages/canonical-model/src/line-totals.ts:13–24,38–44` and `origin/notes/GAP-DISCOVERY-fabrication:docs/design-notes/gap-discovery-fabrication.md:35`.
3. **Built X9 versus proposed v2.** The two cited packet branches supply the baseline. Neither slice is on this main. S1A selects one version per engine, one relation and a required stored cost-object link. Direct document-self attribution needs a new v2 case. Both the executor and `readDocumentStock` need reshaping. Discovery, approval, preview and digest all describe one line type. See `origin/packet/X9-S1A-DECLARATION:packages/canonical-model/src/document-posting.ts:251–256,279–293,312–341`, `origin/packet/X9-S1B-KERNEL:packages/postgres-provider/src/document-stock.ts:33–79,158–171,191–203` and `origin/packet/X9-S1B-KERNEL:packages/postgres-provider/src/document-stock-executor.ts:125–152,157–184,270–285`.
4. **S4 needs more than a CHECK.** 0090's inserter writes only negative quantities and stamps every fact as an issue. Its verifier expects the same effect. Its line uniqueness and the kernel's companion IDs use a bare row UUID. Qualify v2 identities by line type/set, including when two tables contain the same UUID. Make signs, fact verification and movement source ordering set-aware. Use a new migration because applied files are checksum-verified. See `origin/packet/X9-S1B-KERNEL:db/migrations/0090_document_stock_issue.sql:19–33,89–99,114–123`, `origin/packet/X9-S1B-KERNEL:packages/postgres-provider/src/inventory-posting-service.ts:1006–1032,3577–3589,6270–6305` and `packages/postgres-provider/src/migrations.ts:306–320`.
5. **Mixed-currency outputs.** X9 slice 4's fresh receipt captures one currency or missing cost. A conversion receiving one item with two funded currency components needs S6 to extend that receive and replay contract. See `origin/notes/X9-DOCUMENT-STOCK:docs/design-notes/X9-DOCUMENT-STOCK-POSTING.md:84–86,98–102,110–112` and `packages/postgres-provider/src/inventory-valuation.ts:190–229`.
6. **Sales and incoming supply need adapters.** Main's sales line holds a text item ID. Its reservation or shipment supplies the location. The PO's receiving location is optional text. Resolve these through scoped stock reads. Keep unassigned sales demand at item level and use only its unreserved remainder. Today's sales shortage covers one order over usable locations and excludes POs. S2 combines the separate reads. See `packages/domain/src/sales/definition.ts:457–474,926,951`, `packages/domain/src/purchasing/definition.ts:487–497` and `packages/postgres-provider/src/fulfillment-read-model.ts:263–268,313–321,372–387`.
7. **Enrolment also limits S4.** X22 refuses an unvalued issue against managed stock. A quantity-only build consumes such inputs and cannot bypass that gate. Its S4 checkpoint runs outside enrolment. X22's existing neutral example requires a same-item transfer. Different-item conversion needs its own admission. See `origin/notes/X22-INVENTORY-POST-BIND:docs/design-notes/X22-INVENTORY-POST-BIND.md:21–26,41–45` and `X22-design-read.result.txt:20–25`.

## Questions for the design read

1. **Use v2.** Should conversion use line sets or two linked X9 documents? One transaction and one terminal key let the kernel prove conservation before either side commits.
2. **Refuse.** May any partial or unknown input fund an output? Its uncovered input quantity has no meaning in output units.
3. **Keep A distinct in v1.** Does it belong in X5? The existing draft needs a non-money edit. Share the mapper later if the target contracts converge.
4. **Ship the current projection.** Is it worthwhile before time buckets? The buyer can already explain today's four-unit shortage from the underlying lines.
5. **Admit convert in X22.** Should a conversion move value between inventory assets and record a neutral outcome when they resolve to one account? That preserves each movement's provenance and keeps its value out of earnings.

## Design read (Fable, 2026-11-29): PROCEED WITH AMENDMENTS — all adopted

Result: `/home/rvham/2rain-missions/X29-design-read.result.txt`. Each amendment binds the slice named; the read's text is authoritative.
- **A1 (S3/S4/S6, X22):** conversion facts carry their own effects (`convertOut`, `convertIn`) and the conversion transaction, never `issue`/`receive`; X22 refuses unknown effects, so an enrolled company refuses quantity-only and valued conversions until X22 admits `convert` (neutral per currency today).
- **A2 (S4, S6):** a quantity-only conversion refuses when any item on either side has a valued fact in the company; `inventory.conversionCostIncomplete` names its exit (X22 slice 4).
- **A3 (S6):** per-currency allocation, remainder only to positive-weight lines, weights and minor units in the confirmed digest; multi-currency outputs refuse until the receive contract widens.
- **A4 (S5/S6):** a valued return also refuses when an output item has a later valued issue; preview shows value before and after (rule 17(c) narrowing).
- **A5 (S4):** sourceLine order encoding within 80 chars, typed line identity in every join, a named receive posting role (never `transfer`).
- **A6 (S3):** agree the binding-version plan with the X9 lane; v1 bytes proven unchanged; `self` cost object only on company-owned headers; both relations under the header's freeze guard.
- **A7 (S1):** the duplicate-fill guard spans all releases and principals (index migration or provenance on the line); refuse fills into frozen states and nonzero-to-zero rounding; state the tenant-shared template rule.
- **A8 (S2):** every demand/supply declaration binds a unit role; malformed lines withhold, never drop or zero; one repeatable-read snapshot.
- **A9 (S2):** supply and holds are declared like demand (`stockSupplies`), holds read from the engine by stock identity; no sales or purchase-order names in the generic reader; incoming absent and labelled until declared.
- **A10:** all numbers provisional; S1 and S2 start on main now; S3-S6 wait for the whole X9 stack on main and A1's gate recorded in the X22 note.
