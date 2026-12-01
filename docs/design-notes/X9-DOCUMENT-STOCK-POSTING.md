# X9 · Post stock from a declared document

**Rule 17.** A declared document can issue, receive or reserve an exact base quantity against a cost object in its stored company, with the inventory engine committing the effect, its cost evidence when valued, and the fact of the transition together.

A field technician or handyman issues two filters from a van to a repair. A rental shop uses the unit under repair as the cost object. A fabricator issues 12 m of tube to a job and writes off the whole cut, including the offcut. A distributor issues components to a kit. Each uses the same declaration with different record and field IDs.
The van is an ordinary location. An offcut can have a tenant record without acquiring inventory value. The first release handles terminal issues in base units, one company per document and one location per line. Unit conversion, lots, partial returns and journal entries stay outside this release.

Owner decisions and build order are in `origin/notes/CROSS-BUSINESS-GAPS:docs/design-notes/CROSS-BUSINESS-GAPS.md:41,61–62,75,102–103,118`. Code references below use the G12 s4 base `45f25fe3d`, through migration 0089.

## Design-read amendments · 2026-11-29

- A1. Freeze one immutable identity, provenance, cost-object and disposition row per movement, including quantity-only issues.
- A2. Allow nullable cost-object columns for other X22 families. X9 requires its bound cost object.
- A3 and X21 A7. Bind one required header or line link. Refuse tenant-shared types at compile, activation and load and require the target’s stored company to match at execution.
- A4. Append valued effects in seven-key position order per company and item.
- A5. Replay stored minor-unit deltas and relieve each currency’s entire residual value at zero quantity. Hold invalid pools.
- A6. Use frozen facts as the book basis, label the operational average separately and leave revaluation to X22.
- A7. Consume an immutable, single-use inventory grant bound to principal, release and fence, operation, record, Ready revision and reviewed lines inside the fresh post.
- A8. Use one governed operation ID for the transaction setting and all trust and occurrence evidence.
- A9. Authorize every reference in the stored company before returning details. Use identical Unavailable refusals for inaccessible and unknown references.
- A10. Dispatch by binding version ahead of the closed legacy roster at compile, activation, load and execution. Slice 1a compiles issues and refuses execution until 1b.
- Ruling 1. Reopening preserves the issue. Its separate full return mirrors stored effects. First-party adoption follows slice 2.
- Ruling 2. Book frozen relief, carry late differences in the pool and hold incomplete facts whole.
- Ruling 3. Admit legacy inventory operations only through their registered routes.
- Ruling 4. Lock stock before journal resources, compare reviewed cost inputs under lock and hold multiple currencies until whole-transaction prelocking exists.
- Ruling 5. Declared reserve requires its own locking design read and atomic release on every exit. It cannot compile in this packet.

## The route to stock

| On this branch | How the document reaches inventory |
| --- | --- |
| Adjustment and transfer | The inventory executor hydrates the authored transaction. Its stored kind dispatches to `postAdjustment` or `postTransfer`. Both enter `#post`. A transfer of 3 units produces −3 and +3 at distinct locations. |
| Stock count | The reviewed count enters `postStockCount`. Under stock locks the kernel checks the expected quantity against the ledger, derives the companion and posts the variance. Count and correction use different roles within this one family. |
| Goods receipt and shipment | The receiving and fulfillment executors call `postGoodsReceipt` and `postShipment` under their own capabilities. Each locks its source, checks the order bounds, derives a companion inventory transaction and lines, and writes the order progress alongside the movements. |

See `packages/postgres-provider/src/` files `inventory-posting-capability-executor.ts:315–339,379–391`, `receiving-capability-executor.ts:420`, `fulfillment-capability-executor.ts:260` and `inventory-posting-service.ts:152–238,950–985,1328–1387,1412–1457,1525–1641`. [Posting service](../../packages/postgres-provider/src/inventory-posting-service.ts#L1215)
ADR-0007:16–42 gives movements sole authority for on-hand. ADR-0016:30–49,87–97 fixes the stock tuple and base unit. ADR-0026:98–123, ADR-0027:44–63 and ADR-0029:31–68 describe the shared transaction, paired transfer and count compensation.

ADR-0049:4–15 was never ratified. The plan kept the active-release catalog, authored/companion distinction and ledger-derived progress. It withdrew the executable profile, the claim that two dependency arrays suffice and the choice of lock-and-sum. See `docs/execution/purchasing-sales-v1-plan.md:636–665`.
ADR-0060:196–222,259–269 places executable family selection in the provider. The release supplies the storage parts. Today's roster resolves named suffixes and branches for receipt, shipment and count. It has no general source lock, validator or state change for an arbitrary document.

Register `northstar.inventory:capability.posting` as the second document engine. A new companion-origin family `document_stock`, with reserved source type `documentStock`, runs inside the existing inventory `#post`. Resolve its header, lines and references from the active release. Add its source lock, guarded header update, movement roles and read-back to the kernel. A reason code never selects an issue.

The strict v1 block carries `engine, header.entity, lines.relation, state.{field,from,to}, roles, options`. The only registered engine is the ledger. The shared checker accepts five field classes, including exact decimal (18,4). Typed links and instants need new checks. See `packages/canonical-model/src/document-posting-schema.ts:8–29`, `document-posting-engines.ts:4–10`, `ledger-document-posting.ts:12–32` and `document-posting.ts:33–61,89–106,235–275`.

Propose a stock variant of the operation’s `documentPosting` block. Retain the common header, company-carrying parent/line relation and bound state edge. The engine adds three checks to the O1 operation.

- `effect=issue`, `costing=quantityOnly`, a header effective instant, a positive exact line quantity, a base-unit field, and typed to-one line relations for item and location. The engine supplies the sign. Bind the stored UTC instant and the reviewed unit. Accept exact quantities representable by both the source field and movement numeric(38,18). Refuse a unit mismatch or excess scale. See `date-time-field.ts:454–465` and `packages/domain/src/inventory/contracts.ts:919–935`.
- A typed cost-object relation on the header or line. Bind exactly one required relation per declaration, on the header or the line. Require a resolved company-owned target in the stored header company for every line. Store its type and record IDs even for quantity-only issues. A required typed link can point to a record of the document’s own type. Until X21 publishes its type marker, the declared target type is the allowlist.
- Bind roles by canonical IDs from the verified operation catalog and storage plan. Validate field ownership, active target type, relation cardinality, unit semantics and declared effect at compile, activation and load. Demonstrate two unrelated document types with renamed fields. Rules 19–20 keep job names and module-specific execution out of shared code.

Simply adding the engine would make every active operation on the inventory capability require a block. Extend admission to distinguish the inventory engine's exact registered legacy operations from its declared document operations. Keep the ledger's required-block check and refuse an unbound unknown writer. Dispatch X9 by the validated block. See `document-posting.ts:164–209`, `inventory-posting-capability-executor.ts:469–494` and posting service:2578–2656.

Preserve existing command contracts. Version the dependency set for the newly read/written facts and prove release registration. The capability major is currently 2 and the exhaustive dependency set v4. Keep major 2 for this additive command. A change to an existing command’s required keys calls for a new major. See `packages/domain/src/inventory/contracts.ts:773–801`, ADR-0027:44–51 and ADR-0029:71–95.

## A job can reopen

Post a **terminal stock sub-document**. The clerk stages “Parts issued 31” against J-104, moves it from Draft to Ready, then confirms Ready → Posted. Ready freezes the header and lines. Only the engine reaches Posted. Reopening J-104 leaves the issued steel charged to the job. See `document-posting.ts:276–345` and `db/migrations/0079_ledger_document_post.sql:5–34`.

To undo the issue, confirm a separate terminal return document referencing issue 31. Under lock, enumerate **all its stored movements**, copy each item, location, unit and cost-object member, and negate each delta. Record `reversalOfMovementId` and enforce one full compensation per original. The return binding accepts the original posting reference. Its read-only lines have stable identities derived from the return record and each original movement, giving the return its own companion lines. Date it in an open inventory period and require its seven-key position to follow each movement it reverses.

If the job now says 10 m or points to J-105, the return is still +12 m to the original location against J-104. Once valued it also restores the exact original currency components. A replacement issue has its own document ID. This follows the stored-entry mirror in `origin/notes/G12-DOCUMENT-POST:docs/design-notes/G12-DOCUMENT-POST.md:15–33`.

## One authority, one stock transaction

1. The gateway resolves the stored header company and checks the operation's transition permission and required reads. Confirmation binds principal, release/fence, operation, record, Ready revision and reviewed line set. The clerk needs the document transition grant. A browser, import, workflow or AI runner uses this operation with its own current authority and the same human confirmation. Carry workflow causation into trust.
2. Resolve every line, item, location and cost object under that tenant/environment, the stored company and the caller's read grants. Check liveness and company membership for company-owned targets. Item **and location** masters on this branch are tenant-shared. Authorize their use/read in context and key stock by company/item/location. A location UUID carries no ownership proof.
3. For new references return byte-identical public refusals for foreign, unreadable, archived and unknown IDs, in preparation, posting and read-back. Use the same status, code, “Unavailable” message and empty details. For a mirror, authorize access to the stored attribution even if the current link changed. No ID, label, available quantity or cost escapes. Privileged existence checks in `assertPostingMasters` alone cannot satisfy this rule. If only the post-commit read-back loses its grant, return the successful receipt with its read-back withheld.
4. Discover prospective stock keys in a scoped, non-locking read. For a mirror derive those keys from the original movements. The posting service owns the connection and top-level BEGIN. Take all stock-identity advisory locks in serializer order first, then the request-key lock. Check registration and receipt. On a miss, lock the confirmed grant, release pointer and policy epoch, then the header FOR NO KEY UPDATE. Consume the grant only for the fresh post. A natural replay returns the original receipt after current authorization.
5. In a new READ COMMITTED statement read the complete frozen line set and recheck company, grants, state, revision, line digest and the entire discovered key set. Line editors take their parent FOR SHARE. If keys differ, roll the transaction back. Pin the fresh header flip by tenant/environment, stored company, ID, liveness, from-state and expected revision. Never acquire a newly discovered key after the header. A return also checks the locked original and prior compensation. Acquire multiple source headers in stable order.
6. Take the kernel’s sorted item-master locks, perform the base-unit, negative-stock, live-reservation and tenant-business-day checks, then take the inventory period lock. Honor the company’s negative-stock policy (reject by default, allow with a flag, or allow). Append, read back all new source/companion/effect rows, reconcile posted balances to movement sums and compare observed writes to the verifier inventory.
7. For X22 in this transaction, finish **all** stock, reservation and cost work first. Reuse the held document, grant, release and policy locks. Take the company master before entering the journal writer. Respect its ordered company/record/rule keys, record, closed-through row, map, ascending account IDs, ascending balance keys and counter last. Call the journal writer once for the entire document. A multi-entry post first needs R4's whole-transaction prelock of the union. Forbid any ledger→stock acquisition or second per-line call.

The scope and lock checks are in `packages/runtime/src/semantic-operation-gateway.ts:546–564,1141–1183,1226–1256`, `packages/domain/src/inventory/contracts.ts:129–141,165–181`, `inventory-posting-error.ts:39–75`, `stock-serializer.ts:45–72,82–111`, posting service:1215–1292,1463–1514,1668–1774,3653–3732,4020–4094 and ADR-0093:217–237.

The seven-key order, recorded-time floor, closed period, bounded backdate and balance proof are in `docs/architecture/posting-kernel-guarantees.md:10–29`. ADR-0057:29–51,84–98 explains the projection. Migration 0015 supplies business periods, immutable facts, effect reservation and base-unit protection. Migration 0026 preserves discrepancies before rebuild. [Inventory storage, lines 84–218](../../db/migrations/0015_inventory_storage_foundation.sql#L84) · [Discrepancies, lines 1–16](../../db/migrations/0026_inventory_projection_discrepancies.sql#L1)

## Exactly once and the fact a workflow sees

Call `deriveInventoryPostingCompanionId` for the header and each line. It makes a UUIDv8 from SHA-256 over the versioned namespace, capability ID, family ID, companion entity ID and source record UUID. Qualify X9’s family ID in this derivation with the stable source entity ID so equal UUIDs in two declared types stay distinct. The header and line use their respective companion entity IDs and source UUIDs. See posting service:247–252,2969–2991.

Use the derived transaction UUID as the bounded movement source ID. Retain the original typed document and line IDs in immutable provenance. Keep one posting header and its child line map. Add UNIQUE (tenant, environment, company, sourceEntityId, sourceRecordId) on the posting header, independent of revision, operation ID, new key or release. Add a scoped partial UNIQUE on original transaction ID for full returns. A forced reset to Ready cannot post twice.

The movement-effect companion already reserves the scoped source type/ID/line/revision/role across periods. A newly minted movement ID cannot serve this purpose. The document backstop covers a whole terminal source even if its line set or revision changes. See ADR-0060:62–93, posting service:8767–8839,9440–9458 and `0079_ledger_document_post.sql:254–257`.

Reuse the kernel's semantic receipt behind the gateway. Current authority comes first. An exact key, principal, operation/release and confirmed input replays the original movement and trust IDs before fresh-state checks, costing, grant consumption or fact emission. A different input or principal conflicts. Authorize against stored scope on retry even if later activity advanced a revision. For a different key, verify the original principal, complete confirmed input, line set and provenance before writing an additional receipt pointing to the same trust IDs.

Competing fresh transitions serialize on the stock keys and header. A changed revision or different effect loses. On 23505 roll back to the post-lock savepoint and recover only a verified complete replay. Keep earlier receipt decoders. Propose digest v7 for X9 caller input, including the operation, record, expected revision and reviewed digests. Exclude the request key, derived IDs and writer-generated amounts and timestamps. See posting service:1250–1291,1381–1402,1641–1671,8895–8934 and migrations 0016:1–7, 0017:1–6, 0023:1–21, 0027:4–7, 0028:4–7.

Use X2's `recordsTransitions: true` and its `recordTransitioned` occurrence. After the guarded UPDATE changes exactly one header, call `recordTransitions` on that client with the stored type, ID, company, state column and before/after IDs. The existing trust outbox seals the occurrence in that transaction. Use the bound operation ID as the governed action throughout the X9 invocation, change, occurrence and outbox. Record the document revision and actual before/after state in the change document. Emit once on fresh work even without a subscriber.

The occurrence identifies the moved document. Stock quantities and costs remain available through its scoped provenance. A failed post rolls back state, movements, cost and occurrence together. See `packages/canonical-model/src/engine-transition-moves.ts:35–70`, `record-creation-occurrences.ts:53–80`, `db/migrations/0075_record_transition_occurrences.sql:35–81`, `0070_record_creation_occurrences.sql:74–90`, `0088_document_transition_occurrence.sql:89–99` and posting service:1509–1514,9293–9305,9349–9372.

The X2 design gives the stock-specific ordering and replay at `origin/notes/X2-POSTING-WORKFLOWS:docs/design-notes/X2-POSTING-WORKFLOWS.md:64–83`. Its landed packet records the causation requirement at `docs/execution/packets/X2-POSTING-WORKFLOWS.md:3–7`.

## What a valued issue freezes for X22

ADR-0017:37–55 keeps actual cost or explicit absence on the receipt line and money off movements. ADR-0067:15–43 allows a derived **read**. Today's average pools stock across locations per item/company/currency, relieves each currency and the unknown pool proportionately, and can change after a backdated receipt or live bill.

A dated amendment to ADR-0067 and its ADR-0017 exception must authorize this specific provider-written, append-only monetary fact, including its rounding boundary. Give the cost fact a provider-only insert path, forced tenant/company row security and a unique scoped movement link. Extend the compiler’s monetary boundary and writer inventory for this one fact. Read back its components on the same client before commit. X22 owns journal writes. The public valuation read continues to use ADR-0067. [Current monetary boundary, lines 913–918](../../packages/domain/src/inventory/contracts.ts#L913)

The posting service locks all affected item master rows FOR NO KEY UPDATE in ascending ID on every fresh movement post. That serializes a van issue with a warehouse receipt of the same item. Read the authorized cost inputs in one database snapshot after those locks, including eligible landed charges. Restrict effective history to each issue's position in the frozen seven-key order, include earlier lines of this post, and pin the input evidence by digest.

Reuse the existing exact-arithmetic and receipt-matching functions. For the frozen cost basis, replay receipt costs and eligible charges visible in that snapshot. When replaying X9’s already valued issues and returns for that basis, apply their stored component deltas so the next issue accounts for the cost actually relieved or restored. The operational estimate can still be recomputed. Freeze the relieved quantities and amounts per currency and the unvalued quantity separately. Their signed quantities must sum to the movement delta. Withhold the monetary claim on an invalid denominator, negative coverage or unresolved landed charge. Mark that movement unknown with the reason and its full uncovered delta. An inaccessible dependency refuses the valued operation. A known zero purchase price is valid evidence.

For a valued issue, show the clerk the proposed amounts, currencies and uncovered quantity. Bind that reviewed cost digest into the grant and compare under lock. If it changes, roll back and ask for confirmation of the new figures. G12 already binds reviewed posting input this way. See `docs/execution/packets/G12-S4-POSTING-MEMBER.md:3–5` and `db/migrations/0089_open_item_issue_review.sql:3–13`.
See `docs/execution/packets/VALUATION-design.md:11–29,33–61,103–126`, `packages/postgres-provider/src/inventory-valuation.ts:3–43,84–98,121–126,172–250` and posting service:3415–3430,3660–3673. A separate valuation API call or a displayed six-decimal average cannot freeze this snapshot.

**Proposed stock cost fact v1.** X22 reads one immutable row per valued movement with the following fields. The movement remains the quantity authority.

| Fields | Meaning |
| --- | --- |
| `version, tenantId, environmentId, companyId, movementId, transactionId` | Version 1 and the scoped unique movement key. Index by source document as well. |
| `sourceEntityId, sourceRecordId, sourceLineEntityId, sourceLineId, sourceRevision, effect, reversalOfMovementId` | Typed provenance, effect (`issue`, `receive` or `reverse`) and nullable original. A mirror carries its own source and links to the original. |
| `itemId, locationId, baseUnitId, quantityDelta, effectiveAt, recordedAt, businessDay, basisDigest` | Signed stock quantity, instants, tenant business date and digest of ordered cost inputs, including bill versions. |
| `costObject: {dimensionId, entityId, recordId}` | The fixed X21 dimension kind `costObject`, target entity ID and target record UUID within the fact’s scope. Store the resolved member on every line. X21 can intern it directly on the P&L leg. |
| `coverage, unvaluedQuantityDelta, components[]` | Coverage is complete, partial or unknown. Each component has `currency, minorScale, coveredQuantityDelta, unitCost, valueDelta, minorDelta`. Quantities, unit cost and value use exact reduced numerator/positive denominator pairs. Signed deltas follow **stock**. A rational is `{n,d}` with decimal-string integers. Minor units are signed integers. |
| `coverageReason` | Explicit absence, incomplete landed basis or invalid pool as applicable. Entirely unknown means no monetary components. A quantity-only declaration has its own disposition and no cost fact. |

Round known value once per document/currency to its currency exponent, half up on magnitude. Allocate residual minor units by largest fractional remainder then stable line ID. Store the signed minor units alongside the exact values. A full mirror copies units, members and coverage and negates every stored delta, including any rounding cent allocated to that line.

For 12 m at CAD 8.00, the issue stores −12 m and −9,600 CAD cents. A later backdated receipt can change the displayed average to 9.00. Issue 31 still charges J-104 CAD 96.00 and its return restores +9,600 cents. Use a separate, authorized revaluation if accounting needs to recognize the difference.

With 8 m at CAD 8 and 2 m unvalued, issuing 5 m relieves 4 known m (−3,200 cents) and 1 unknown m. Show both quantities. X22 must hold the whole incomplete posting visibly and deduplicate a complete posting by its scoped frozen transaction and currency. A cost-plus document cannot use the known portion as its total. For a complete issue it debits expense/cost of sales and credits inventory asset by the stored relief. Keep currencies separate and apply R4 to multiple currencies.

Payable declarations continue to refuse `cost_of_sales` and `inventory_asset` until X22. X9 identifies the cost object before X21 introduces dimension sets. See `packages/canonical-model/src/open-item.ts:550–563`, `docs/design-notes/G12-S4-POSTING-MEMBER.md:35–44` and `origin/notes/DESIGN-CORE-WAVE-1:docs/design-notes/X21-LEDGER-COST-OBJECT.md:19–30,35–46`.

## Receive and reserve

For a fresh receive, bind a positive base quantity plus captured actual unit cost and currency or explicit absence. Extend the valuation lookup to admitted source families and verify the immutable receipt-line cost against the movement’s scoped lineage. Its current positive-inflow cost lookup names goods receipts explicitly. A return that mirrors an issue uses its stored relief. A fresh uncosted inflow increases unvalued quantity. See `inventory-valuation.ts:177–229`.

Defer reserve to its own lane. Today fulfillment locks a sales order, its line and the reservation, checks availability, and reconstructs the remaining quantity using shipment-line lineage. `reservation_balance` is its rebuildable projection. See `fulfillment-lifecycle.ts:195–223,280–337,862–889,926–959`, `fulfillment-projections.ts:263–303` and posting service:4038–4094,5474–5514.

Generalize reservation ownership to a typed document/line, including the existing sales-order owner. Declare reserve/release on the reservation lifecycle while its owning line is live. The hold moves from draft to active and reduces availability. It writes no movement or cost fact. Check the combined active holds under the same stock locks on every writer. Link consumption to the precise reservation and line, and extend rebuild from the underlying facts.

Reserve and release use their own declared state moves on the reservation. The separate terminal issue still uses the document block. Of 12 on hand, reserve 5. A terminal issue of 3 consumes 3 and releases the unused 2, leaving 9 on hand and 0 reserved. Cancellation releases all 5. Release and terminal transition commit together. Refuse a declaration if any cancel, terminal or archive path can strand a hold. Admit the reservation moves to X2 only when all their writers emit the actual transitions. A later stock return cannot revive a closed hold.

## Serial build slices and reader gates

Each slice gets one build lane. They enter the kernel in order, after 0086 mapped/taxed receivables, 0087 payables, 0088 X2 and 0089 G12 s4. Numbers are provisional, assuming this sequence. Recheck top + 1 at integration.

| Slice | Business checkpoint | Migration and minimum reader when declared |
| --- | --- | --- |
| 1 · Issue quantity | Post two filters from the van to a job. See −2, the cost-object member and one transition. Retry and see the same receipt. | 0090 for source provenance/backstop and digest v7, compiled companion roles and dependency changes. Operation 18 for a stock issue block. |
| 2 · Full return | Reopen the job, then explicitly return issue 31. Only the return restores the original 12 m. | 0091 for the scoped one-compensation key and original lineage. Operation 19 for the return binding. |
| 3 · Valued issue | Issue 12 m, see CAD 96.00 on the job and reverse that exact amount after a late receipt. Earlier quantity-only issues keep their recorded disposition. | 0092 for cost facts, coverage, currency components and read grants. Operation 20 for declared average costing. Expose facts through ordinary scoped record reads. |
| 4 · Fresh receive | Receive 5 units at CAD 4 or with explicitly missing cost. Read +5 and the actual coverage in the next issue. | 0093 for immutable receipt-cost evidence by typed source line. Operation 21 for receive. |
| 5 · Reserve a line | Reserve, partly consume, cancel and rebuild. A shipment competing for the same 5 units sees the hold. | 0094 for reservation-owner/consumption lineage and release guards. Operation 22 for the reservation lifecycle binding. |
| 6 · Customize | An owner declares the same issue for a repair and a kit, previews the effect and publishes it. Drafter, replay and rollback exercise the same strict member. | Existing binding bytes and readers. No SQL migration. Follow the shipped member in `docs/execution/packets/G12-S4-POSTING-MEMBER.md:3–8`. |

Under rule 13, compile the maximum floor required by **present declarations**. At activation and request load re-derive it from the verified bindings and refuse an understated floor. Dispatch from the binding and effect even on a higher, unrelated floor. A release at floor 22 with only an issue binding can issue but cannot reserve. An equality test such as `floor === 18` would also lose that issue. A release without X9 keeps its existing behavior. Use the existing X2 surface rung 70 for a subscription on an engine-moved machine.

Operation 11 is the original document block and 17 is this branch's operation ceiling. G12 s4 shipped on existing floors. See `document-posting.ts:25–31,359–376`, `open-item.ts:59–62`, `packages/canonical-model/src/reader-rungs.ts:156–170,187–196` and `workflows.ts:25–33`. Require a preceding reader to refuse the new release with `UNSUPPORTED_RUNTIME_CAPABILITY` and serve the predecessor.

## Silent harm and a discriminating red for each

| Fault introduced | Observation that must fail |
| --- | --- |
| Remove the terminal-source unique index | Through the writer fixture, give a second valid companion the same typed terminal source at a higher revision. Require the named provenance uniqueness violation even though the companion IDs differ. Racing two gateway keys and retrying a lost response must also leave exactly one −12 m issue and one occurrence. |
| Rebuild the mirror from current fields | In the fixture, change even the source line to 10 m and J-105 after posting. Return the original −12 m / −9,600 cents. Require +12 m / +9,600 cents on J-104 and a paired movement ID per line. |
| Recompute the frozen relief on read | Start with 100 m at CAD 8, issue 12 m, then receive another 100 m at CAD 10 dated before the issue. The operational average at issue becomes 9. Require the stored fact to stay byte-identical and the job cost read to return CAD 96.00. |
| Trust the selected company or an unscoped lookup | Put stock for A and B at one shared van ID. Post B's document with A selected. Only B can change. Substitute A's private cost object, unreadable master and unknown UUID in turn. Compare complete public refusal bytes and zero effects. |
| Drop the base-unit comparison | Stage 12 ft for an item stocked in m. The post refuses before the state change. The same number in m issues exactly 12 m. |
| Skip release on cancel | Reserve 5 from exactly 5 on hand and cancel. Require zero held both before and after rebuild. A sales order can now reserve the same 5. |
| Coerce missing cost to zero | Issue 5 from the 8 known/2 unknown fixture. Require CAD 32 known, 1 m uncovered and a held posting. Replace the unknown receipt with a known CAD 0 receipt. Require CAD 32 complete and 0 m uncovered. The amounts alone would miss the fault. |
| Commit the occurrence separately | Force failure after the occurrence/outbox seal but before commit. Another connection sees Ready, no movement, no cost row and no workflow start. |

## Questions for the design read

1. What should reopening a job do to parts already used? Keep the terminal issue and require a separately confirmed full return of stored effects.
2. Which cost may X22 book after a late receipt or bill? Ratify the ADR-0067/0017 amendment for the posting-time average, landed coverage and per-currency rounding above. Hold incomplete facts and book any later revaluation explicitly.
3. Can the second engine admit legacy operations and two unrelated new document types without weakening block validation? Require a closed legacy admission and verify the source reader, typed links and writer set against each active release.
4. Can a warehouse receipt race a van issue, or a journal writer deadlock with it? Race a receipt at another location against a valued issue of the same item, then exercise an X22 journal against a concurrent ledger writer. Require a coherent before-or-after cost and one ordered journal call, with whole-transaction prelocking before any multi-entry variant.
5. When can a declared reservation ship? Require issue, cancel and every other terminal exit to account for the full held quantity, with matching availability after rebuild for sales and custom lines.
