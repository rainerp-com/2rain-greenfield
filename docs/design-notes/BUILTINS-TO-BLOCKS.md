# BUILTINS-TO-BLOCKS · Built-in orders, invoices and bills become first-party packages in the Customize lineage

Design only, no product code. Base `origin/main` `8ea293e1`. Packet record:
`docs/execution/packets/BUILTINS-TO-BLOCKS-DESIGN.md`.

**Owner direction (2026-12-12, binding):** "i dont want anything built in right now, all through customizable
blocks"; the built-in orders "were always meant to be blocks".

**Plan authority.** §3 rule 2: "First-party modules are canonical packages from day one; customization does not
use a second metadata lineage." §7.1 storage layers: layer 1 "core typed tables for first-party Party, Catalog,
Inventory, Purchasing, and Sales facts", and "an entity may later be promoted … without changing its canonical
identity". §5.10: a module "may additionally bind to versioned Tier-B domain capabilities". §10.6: tax,
posting, valuation and reservation algebra stay platform-owned.

## 0. The design in one page

1. **Today there are two lineages.**
   - First-party modules are hand-written TypeScript, `packages/domain/src/*/definition.ts`. They are composed
     by `packages/domain/src/app/builder.ts:87-144` into `apps/web/release/app.authored.json`, with
     `provenance: 'firstParty'`.
   - Owner changes are Customize patches applied *on top of* that base (`packages/customization/src/apply.ts:111-120,
     246-251`; `upgrade-replay.ts:722-1046`).
   - This is the second metadata lineage that rule 2 forbids. It is why an owner cannot extend, copy or
     replace a sales order.
2. **The target: one lineage.**
   - Every first-party module becomes a **first-party package**. It is an ordered chain of the same
     `CustomizationPatch` kinds the owner and the AI drafter author (`patch.ts:751-821`), and it compiles onto an
     empty kernel base.
   - The owner's chain follows it. The owner may **extend** a package type, **copy** one into their own namespace,
     or **replace** one: retire its surfaces and actions while its posted history stays readable.
3. **Blocks are bindings, not algorithms.**
   - Where a built-in does something a patch cannot say today (price lists, reservation, shipping, receiving,
     ledger posting), the design adds a **generic Customize member** that *binds* a record type to the existing
     versioned Tier-B capability. It sets the capability's typed configuration contract (§10.6, "sealed does not
     mean rigid").
   - The owner selects and configures. The platform still computes stock, cost, tax and journals in the posting
     kernel and the ledger writer.
   - This is how the owner's direction and §10.6 coexist. Nothing in this design lets tenant content produce a
     Tier-B fact.
4. **Ids and storage stay where they are.**
   - Entity, field, operation and capability ids are unchanged, and so are core typed tables. Package identity
     is independent of the storage layer (§7.1).
   - Existing rows, receipts and idempotency keys (keyed on capability id + idempotency key) are therefore
     untouched.
   - The migration oracle is **compiled-release byte equality**. It is the same oracle BILLING-BINDINGS used.

## 1. Inventory: built-ins that Customize cannot author

### 1.1 The mechanism that makes a record "built-in"

| What | Evidence |
| --- | --- |
| The definitions are TypeScript, not patches | `packages/domain/src/{sales,purchasing,inventory,catalog,party,location,bookkeeping}/definition.ts`; composed in `packages/domain/src/app/builder.ts:87-144` |
| A whole-entity boundary | `packages/customization/src/apply/shared.ts:98-110` `tierBoundary` refuses every non-`custom_` entity outside `CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS = ['item','location','party','purchase_order','sales_order']` (`packages/canonical-model/src/layout.ts:14-20`), code `CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET`. The target picker applies the same rule (`targets.ts:399-403`) |
| Even the five allowed built-ins are text-only | money, decimal, quantity, currency and longText fields are refused (`apply/field.ts:118-125`); date-time is refused (`apply/field.ts:56-60`); lifecycle (`apply/lifecycle.ts:44-52,360-375`), lines (`apply/line-table.ts:48-52`), outbound links (`apply/link.ts:143-147`), line stock (`apply/line-stock.ts:118-124`), rate plans (`apply/billing-binding.ts:224`), open items (`open-item-role.ts:139`) and line fill (`apply/line-fill.ts:54`) are tenant-only. The rule text is at `authoring-rules.ts:134`. `requireApproval` is the one exception (`patch.ts:329-335`) |
| The drafter is told so | `ai-draft-kinds.ts:314,320` ("for your own record types … not built-in ones"); a link on a built-in type is reported as a `missingCapability` (`ai-draft.ts:191`) |
| Executors dispatch by entity name | fulfillment: `postgres-provider/src/fulfillment.ts:75-95` and `fulfillment-capability-executor.ts:89-95,157,223-261`; receiving: `goods-receipt.ts:71-82` and `receiving-capability-executor.ts:238`; policy: `current-policy.ts:93-100`; materializer special cases: `module-storage-materializer.ts:1679-1689,5317-5321` |
| Hard-coded family maps | `packages/domain/src/inventory/contracts.ts:165-209` (`LEGAL_ENTITY_FAMILY_MAP_V1`), duplicated in `packages/compiler/src/conformance.ts:56-70,251-367` (`purchasing/definition.ts:150-160` requires all three to agree) |
| Static executor registry | `apps/api/src/erp-capabilities.ts:17-37` |
| Name census | `test/architecture/first-party-names.policy.json` (six required names; `packages/domain/src` excluded "by design") and `first-party-names.baseline.json` (1378 lines of generic files still naming them) |
| Price resolution wired to one line type | `salesResolvedValues` (`sales/definition.ts:218-328`) is wired only at `builder.ts:404`, for `sales_order_line`. No Customize kind emits `resolvedValues` |
| Hand-written web code | `apps/web/src/sales-section.ts:5-24` (refreshes by `:entity.sales_order`/`:entity.shipment`) and `apps/web/src/receiving-section.ts:11-40`. The other screens are metadata (`builder.ts:196-245`, `domain/src/app/order-entry.ts:1007-1070`, `apps/web/src/document-editor.ts`) |

### 1.2 Records, screens and gateways

The columns, in order: record (entities) · definition · gateway / service · screen · ledger · stock · Customize today.

1. **Sales order (+ line).** `sales/definition.ts:25-48,111-128,337-339`; migration 0028 · receivables
   `receivables-capability-executor.ts:1-25` (confirm and credit check) and fulfillment
   `fulfillment-capability-executor.ts:239-253`, `fulfillment-lifecycle.ts`, `commercial-read-model.ts` ·
   `sales/workspace.ts:87`, `order-entry.ts:1011-1013`, `list-declarations.ts:318` · ledger no · stock via
   reservation and shipment · text fields and layout only.
2. **Counter sale** (a flag on the sales order). `sales/definition.ts:158` · the same routes ·
   `sales/workspace.ts:373,456,802` · ledger no · stock via shipment · no.
3. **Reservation, reservation balance.** `sales/definition.ts:120-121,340-345`; `inventory/contracts.ts:189-190` ·
   `fulfillment-capability-executor.ts:223-237`, `fulfillment-projections.ts`, materializer `:2071,5250` · tasks on
   `sales/workspace.ts:230-257` · ledger no · reserves (not posted) · refused (Tier B).
4. **Shipment (+ line), sales_order_shipped.** `sales/definition.ts:122-124,346-348,1139` ·
   `fulfillment-capability-executor.ts:255-261` → `inventory-posting-service.ts:1286` `postShipment` ·
   `sales/workspace.ts:2407`, `builder.ts:230`, `sales-section.ts:20-22` · ledger no · stock yes · refused.
5. **Customer invoice (+ line).** `sales/definition.ts:13-15,104-108,125-126,349-350,1238` ·
   `receivables-capability-executor.ts` → `settlement-capability-executor.ts:46-55` ("No ledger, no provider, no
   other currency") · `sales/workspace.ts:1975`, `list-declarations.ts:734` · **ledger no** · stock no · refused.
6. **Customer payment, customer credit.** `sales/definition.ts:127-128,351-352` · settlement executor · inside the
   invoice workspace (`order-entry.ts:1039-1041`) · **ledger no** · stock no · refused.
7. **Purchase order (+ line).** `purchasing/definition.ts:183-210,312-313`, `purchasing/approvals.ts` ·
   `purchasing-order-lifecycle.ts`, `receiving-order-capability.ts`, `receiving-capability-executor.ts:238` ·
   `purchasing/workspace.ts:77`, `approval-workspace.ts` · ledger no · stock no · text fields, layout and
   approval only.
8. **Goods receipt (+ line), purchase_order_received.** `purchasing/definition.ts:315-322,1272,1298`; migration
   0027 · `receiving-capability-executor.ts:444` → `inventory-posting-service.ts:1167` `postGoodsReceipt`,
   `received-quantity-projection.ts` · `receiving-section.ts:16-40`, `builder.ts:201` · ledger no · stock yes ·
   refused.
9. **Vendor bill (+ line).** `purchasing/definition.ts:34-41,163-176,968-973` ·
   `payables-capability-executor.ts:9-16` ("No ledger, no provider") → settlement executor ·
   `purchasing/workspace.ts:1295`, `list-declarations.ts:745` · **ledger no** · stock no · refused.
10. **Vendor payment, vendor credit.** `purchasing/definition.ts:971-972` · settlement executor · inside the bill
    workspace (`order-entry.ts:1043-1045`) · **ledger no** · stock no · refused.
11. **Price list, entry, assignment.** `catalog/definition.ts:216-226`; rules in `sales/definition.ts:218-328` ·
    no gateway; the compiler `resolvedValues` (`compiler/src/storage.ts:701-703,1092`) ·
    `catalog/workspace.ts:6` · ledger n/a · stock n/a · refused.
12. **Inventory transaction (+ line): adjustment, transfer, opening.** `inventory/definition.ts:231-236`;
    migration 0015 · `inventory-posting-capability-executor.ts:446,453` → service `:1093,1113` ·
    `inventory/workspace.ts:6`, `order-entry.ts:1008` · ledger no · stock yes · refused.
13. **Stock count (+ line).** `inventory/definition.ts:238-239`; migrations 0017, 0023 ·
    `inventory-posting-capability-executor.ts:504` → service `:1133`, `stock-count-route.ts` · `order-entry.ts:1010`,
    `builder.ts:210,237` · ledger no · stock yes · refused.
14. **Movement, posted stock balance, period lock.** `inventory/definition.ts:29-31,53-58,237` · the kernel only ·
    `item-stock-workspace.ts`, `period-lock-workspace.ts` · ledger no · these are the stock facts · refused. They
    stay kernel facts (§2.4).
15. **Item, location, party.** `catalog/definition.ts:278-280`, `location/definition.ts:145`,
    `party/definition.ts:172,191` · generic CRUD · `builder.ts:203-242` · ledger n/a · stock n/a · text fields and
    layout. `item_alias`, `tax_code`, `party_role` and `party_address` are refused.
16. **Returns / RMA.** Not built: "needs a customer-return posting family in the Critical kernel"
    (`docs/execution/packets/SALES-PARITY.md:54`). Parked by R2 (`current-plan.md:6`).
17. **Drop ship.** Not built (`SALES-PARITY.md:18`, `PURCHASING-PARITY.md:20`). Parked by R2.
18. **Back order.** There is no record type. There is only the advisory shortage figure (`SALES_SHORTAGE_STATES`,
    `sales/workspace.ts:19`; ORDER-PARITY ruling OD).

Two findings matter for the migration.

- **(F-a) The posting gap is the reverse of the authoring gap.** Owner open items *do* post to the ledger:
  `declareOpenItem` + `declareOpenItemPosting` → `open-item-capability-executor.ts:626` → `platform.open_item_post`
  → `ledger_write_entry` (migrations 0083, 0093, 0094). The built-in invoice and bill do not.
- **(F-b) Built-in stock is held out of the ledger by a gate.** Migration `0104_stock_accounting_rails.sql:149`
  raises `stockAccounting.valuedRefused` for every valued non-transfer post once a company enrols. This is X22's
  rail, and this design keeps it.

### 1.3 What an owner record type can and cannot do today

| Capability | Owner type | Evidence |
| --- | --- | --- |
| Use price lists | no | no kind emits `resolvedValues`; price families are Tier B |
| Reserve item stock | no | reserve and release are dispatched by operation suffix (`fulfillment-capability-executor.ts:89-90`); `declareBookingClass` reserves resources, not stock |
| Ship (issue with reservation coverage) | no | `declareLineStock` issues by button only, quantity only (`apply/line-stock.ts:84-89,190-196`); no shipment role |
| Receive into stock | no | `postGoodsReceipt` is reachable only from the receiving executor (`goods-receipt.ts:71-82`) |
| Convert to another document | owner→owner `create` only | `declareDocumentGeneration` `bill` is refused, `BILL_NOT_YET` (`apply/document-generation.ts:49-56`; X5-DOCGEN-2 was reverted on main, `38f12d5e`); source and target must be `custom_` (`canonical-model/src/document-generation.ts:427-435`) |
| Post to the ledger | yes (open items) | `open-item-posting.ts:7-37` role table; the account map is first-party only (`LEDGER_MAP_PUT_CAPABILITY`, `canonical-model/src/open-item.ts:67-83`); no Customize kind edits it |
| Tax | yes, on open items | `declareDocumentTax` (`apply/document-tax.ts:15-60`) |
| FX | no | `openItem.currencyMismatch` (`open-item-capability-executor.ts:1575`) |

### 1.4 Separate finding: Customize, the assistant and the scheduler exist only in LOCAL_DEMO

- `apps/api/src/composition-root.ts` gates the following on `runtime.identityMode === 'LOCAL_DEMO'`:
  - the assistant endpoint, with its Customize hand-off (`:231-269`);
  - the workflow scheduler (`:271-280`);
  - the address worker (`:281-310`);
  - the Customize factory and the demo actors (`:333-334`).
- `openCustomizeService` hard-codes `localDemoIdentity: true` (`:605`). At activation,
  `provisionLocalDemoReleaseAuthorization` (`customization-service.ts:2705`) grants new permissions only under
  demo identity.
- `approve`, `activate` and rollback (`customization-service.ts:2385,2551`) take **no actor**. `initiatedBy` is
  therefore the service's runtime principal (`:2508`), not the person.
- `apps/api/src/pilot-composition-root.ts:134-173` passes `null` actors and `undefined` customize. It wires no
  assistant and no scheduler. `test/architecture/pilot-identity-boundary.test.ts` forbids the demo modules there.
- So under real sign-in (staff passkey sessions, `staffRequestEntry`) an owner cannot customize at all, and
  nothing in this design is usable by them until slice **S2** (§4) lands.

## 2. Target

### 2.1 A first-party package is a patch chain

- `packages/domain/src/<module>/package.ts` exports `FIRST_PARTY_<MODULE>: readonly CustomizationPatch[]`. The
  list is parsed by the same `CustomizationPatchSchema` and applied by the same `applyOne` switch (`apply.ts:276-420`)
  as the owner's chain.
- The release build (`apps/web/scripts/compile-app-release.ts`) applies the kernel base (platform entities only),
  then each first-party package in dependency order, then the tenant chain.
- `provenance` is recorded **per member** (`firstParty | tenantAuthored`), not per package. Upgrade replay
  (`upgrade-replay.ts`) then has one input shape.
- **Namespace rule.** A first-party member writes ids in `northstar.<module>:`, and an owner member writes
  `custom_`. Neither may mint into the other's namespace. This replaces the `custom_` prefix test as the
  ownership test.
- **Limits.** Per-patch bounds (24 fields per `addRecordType`, 15 per `addLineTable`, 12 lifecycle states) stay.
  A first-party type with more fields is `addRecordType` + `addField`*, exactly what an owner would write. If a
  first-party type needs a bound raised, that is a visible change to the owner's limit too. One vocabulary means
  one set of limits.
- **What patches cannot carry.** Executor code, the posting kernel, the ledger SQL, settlement semantics (ruling
  F, PY-B..PY-I) and projections stay in their capability packages.
  - The package *binds* them with a member (§2.3) whose `ids` are derived and recorded once, as in
    `line-stock.ts:157-169` and `billing-binding.ts:178-190`.
  - This is §5.10's "a module may additionally bind to versioned Tier-B domain capabilities".

### 2.2 Extend, copy, replace

- **Extend.** Every patch kind accepts a package-owned target. The whole-entity `tierBoundary` is replaced by the
  **published dependency set** of each bound capability version (§10.6: "each capability version publishes that
  dependency set").
  - A member is refused only if it would produce or mutate a stored fact in that set. Examples: a default on
    `sales_order_line.unit_price` while price resolution is bound, or a lifecycle move into a state the
    fulfillment capability owns.
  - Adding a money field, a line table, a link, a validation, a guard, an `extendLifecycle` state outside the
    capability's states, a layout or a report is allowed.
  - This is strictly the plan's own boundary, which `tierBoundary`'s own message already cites. Today's
    whole-entity rule over-approximates it.
- **Copy.** A new member, `copyRecordType {source, as}`, re-emits the source package's chain for that type (and its
  line types) under `custom_` ids, with a `copiedFrom` lineage note.
  - The copy is the owner's. It does not receive first-party upgrades. Upgrade diagnostics name it as copied, not
    replayed.
  - The copy's capability bindings re-derive their ids against the new type, so a copied sales order reserves and
    ships through the same kernel.
- **Replace.** A new member, `retireRecordType {target, successor?}`, hides the type's navigation, create and
  forward actions. Reads, posted history, reversal and correction operations stay (§3 rule 6; recovery-class
  invocations are unaffected, §10.6).
  - It is refused while the type holds a live non-terminal record (named count, as LINK-SET-LATER-S2 counts
    dependants).
  - `successor` points the drafter and the navigation at the owner's type.

### 2.3 Generic blocks that are missing

These are the blocks the built-ins need that no patch can express today. Each is one closed member. Each binds an
existing or designed Tier-B capability. Each is drafter-covered from its first slice (`drafterCoverage`,
`ai-draft-kinds.ts:899-916`).

| # | Member | What it binds | The built-in it lets a package express | Exists today as |
| --- | --- | --- | --- | --- |
| B1 | `bindCapabilityRoles {capability, roles:{header, line, …}}` | A capability's entity roles taken from the release, not from names | every executor in §1.1 | name dispatch (`fulfillment.ts:75-95`, `goods-receipt.ts:71-82`) |
| B2 | `declarePriceSource {line, item, quantity, priceField, lists, fallback}` | `resolvedValues` over price list, entry and assignment | sales order line pricing | `salesResolvedValues`, sales only |
| B3 | `declareStockReservation {document, lines, item, quantity, location, reserveOn, releaseOn}` | fulfillment's reservation algebra, `reservation_balance` | sales order reservation | sales only |
| B4 | `declareLineStock` effects `receipt` and `shipment` (beyond `issue` and `return`), take `onMove`/`perLine`, `withCost` | `postGoodsReceipt` / `postShipment` / `postDocumentIssue` through the kernel's one `#post` | goods receipt, shipment, inventory transaction | issue by button, quantity only |
| B5 | `declareFilledQuantity {source line, fills:[{document, line, quantity, kind: received\|shipped\|billed}]}` | a generic projection writer (today `purchase_order_received`, `sales_order_shipped`) | open quantity, partial receipt and shipment, three-way match, back order | two name-bound projections |
| B6 | `declareDocumentGeneration` targets `bill` and any package type, with `fromOpenQuantity` | docgen engine plus B5 | order→shipment, order→invoice, PO→receipt, PO→bill | `create` between `custom_` types; `bill` reverted |
| B7 | `declareOpenItem` on package types, plus the settlement rules as typed configuration (`voidOnlyWhileUnapplied`, `blockReopenWithLiveInvoice`, `supplierNumberUnique`, `lineSource: filledQuantity`) | the open-item engine | customer invoice, vendor bill, payment, credit | open items on `custom_` only; settlement is a second engine |
| B8 | `bindPostingRule {document, states, legs:[{role, amount}]}` (ADR-0093 §2 `addPostingRule`) and `setAccountMapEntry {company, role, account, currency?}` | the ADR-0093 poster and the account map as typed configuration | invoices and bills posting; X22 stock journals | open-item posting only; the map is first-party only |
| B9 | lifecycle + stock members: `declareBackOrder`, `declareDropShip`, `declareReturnAuthorization` | B3–B6 composed; RMA needs a customer-return posting family (Critical kernel) | back order, drop ship, RMA | none |
| B10 | `copyRecordType`, `retireRecordType` | §2.2 | copy and replace | none |

The B9 members, one at a time:

- **Back order.** A state plus a filter over B5's open quantity: a line with open quantity > available-to-reserve
  is back-ordered. The member declares the state and moves. The kernel still decides coverage. No new fact.
- **Drop ship.** A sales line flag that creates (B6) a purchase line with the customer's ship-to. On the supplier's
  confirmation it records a paired receipt and shipment through B4 with net zero on-hand (one `#post`, two signed
  legs, as transfer). It needs a kernel role `dropShipPass` or a documented reuse of the transfer pair. This is a
  kernel design decision (Critical).
- **RMA.** A return document from a shipment (B6) with receipt into a declared disposition location. Credit is
  through B7. It needs the customer-return posting family `SALES-PARITY.md:54` names.

### 2.4 What stays platform

- Movements, balances, period locks, the ledger tables and `ledger_write_entry` (ADR-0093 §4) stay platform.
- So do costing, tax determination (`declareDocumentTax` only declares the inputs) and reservation algebra.
- Settlement arithmetic stays in its engine. B7 exposes its rules as typed configuration, never as formulas.
- The owner sees these as blocks with dials. This is not a weakening of the owner's direction. It is the plan's
  stated meaning of a sealed capability.

## 3. Migration: data, tests and guarantees

### 3.1 The oracle: byte equality, module by module

- For each module, `FIRST_PARTY_<MODULE>` applied to the kernel base must produce `app.authored.json` bytes
  **identical** to today's `definition.ts` output. Ordering normalization, if any, must be proven idempotent.
- Only then is that module's `definition.ts` deleted. Its workspace declarations move into the chain as
  `addLayoutRevision`/`addPresentationRevision`/`saveListView` members, or stay as registered components the
  chain references.
- Because the compiled release is byte-identical:
  - the storage target is identical, so `derivePostingWriterInventory` and `assertPostingWriterInventoryRegistered`
    (`inventory-posting-service.ts:2577,2670`) see the same writer set;
  - migrations, table names and entity, field and operation ids do not move, so no row is touched;
  - `platform.semantic_operation_receipts` keys (tenant, env, capability id, idempotency key) and the stock request
    lock `planInventoryPostingRequestLock` (`:2342`) are unchanged, so a retry across the cut-over replays rather
    than double-posts;
  - capability versions (`INVENTORY_POSTING_CAPABILITY_VERSION`, `:134`) do not move, so every posted fact keeps
    the version that produced it.
- Pre-tenant mode (ADR-0066) would allow a re-baseline instead. The design does not use it for this cut-over,
  because byte equality is the stronger proof and costs nothing. A re-baseline is kept for S4 if role binding
  changes a stored name (it should not).

### 3.2 Guarantees that must not weaken (kernel note)

- **One kernel, one `#post` (L10).** B4 adds effects as `(capabilityId, familyId)` registrations
  (`resolvePostingFamilies`, `:1390`). It adds no second writer. `engines.manifest.json` rows change only by
  review (PRESS014).
- **The ledger writer rule (ADR-0093 §4).** B8 is configuration read by the SECURITY DEFINER poster. No tenant
  content writes a ledger row. The one-entry-per-transaction tripwire (0083) and the designated-account origin
  claims (L17, migration 0103) stay.
- **Idempotency (L22, ADR-0063/0062).** B4–B8 carry the invoking operation's `idempotencyKey` through, exactly as
  `document-stock-executor.ts:358,424`. Ledger keys follow ADR-0093 §6.
- **Negative stock (L12), lock order (L11), forward and backdate (L33), period lock (L34), append-only (L29) and
  read-back (L28)** are untouched. They are properties of `#post`, not of the caller.
- **The stock-accounting rail (0104:149)** stays. Enabling stock journals for a company remains X22's governed
  enable (books started, zero inventory balances, serialized on the release-pointer lock).
- **Built-in invoices and bills start posting only through a governed enable.** For each company, when B8 binds
  the package invoice, issued invoices from that date post. Historical ones are not restated (§10.6 "changing a
  setting mid-history is a governed event"). An opening-balance journal by hand (0074) covers the carried balance.
- **Gates never relax.**
  - `tierBoundary` is replaced only after S5 proves, with an expected-red control, that every Tier-B fact it
    protected is in a published dependency set and still refused.
  - `first-party-names.baseline.json` may only shrink.
  - The `pilot-identity-boundary` test stays. S2 adds real-identity paths; it does not import demo ones.

### 3.3 Tests

- Existing tests address entities by id and keep running unchanged; byte equality guarantees this.
- Fixtures that build a first-party release through `definition.ts` switch to the chain in the same slice as that
  module.
- Each slice's acceptance tests are in §4.

## 4. Build slices

Order is by dependency. S1 and S2 are independent and can run in parallel. **C** = Critical (touches §4 pathspecs,
grant SQL or money/stock semantics).

| # | Slice | Size | C? | Depends |
| --- | --- | --- | --- | --- |
| **S1** | PKG-CHAIN-1: Location as a first-party patch chain, byte-equal | **S** | no | — |
| S2 | SIGNIN-CUSTOMIZE: Customize, assistant and scheduler for real sign-in | M | **yes** (grant path) | — |
| S3 | PKG-CHAIN-2: Party, Catalog (with price lists), Purchasing and Sales headers and lines as chains; `definition.ts` deleted | L | no | S1 |
| S4 | ROLE-BIND (B1): executors bind entity roles from the release; the name baseline shrinks | L | **yes** | S3 |
| S5 | EXTEND-1: the dependency-set boundary replaces `tierBoundary`; money, line, link and lifecycle-extend on package types | M | no (customization only) | S3 |
| S6 | PRICE-SOURCE (B2) | M | no | S4, S5 |
| S7 | STOCK-EFFECTS (B3, B4, B5): reserve, ship and receive on owner documents | L | **yes** | S4 |
| S8 | CONVERT (B6): re-land the `bill` target; any package type; open quantity | M | **yes** (bill) | S7 |
| S9 | POSTING-BIND (B7, B8): the invoice and bill as open items; posting rule and account map blocks; governed enable | L | **yes** (money) | S8, owner ruling Q1 |
| S10 | COPY-REPLACE (B10) | M | no | S5 |
| S11a/b/c | BACK-ORDER (S), DROP-SHIP (L, C), RMA (L, C) | — | b, c yes | S7–S9, R2 unpark |

### S1 · PKG-CHAIN-1 (S, not Critical): first, small, independently landable

- **What.** Add `packages/domain/src/location/package.ts`: `FIRST_PARTY_LOCATION`, the Location module (location
  entity, location-type choice, status move, layout, list) as `CustomizationPatch[]`.
  - Add `applyFirstPartyChain(base, chain)` in `packages/customization/src/apply.ts`. It reuses `applyOne` and
    stamps `provenance: 'firstParty'` per member.
  - Add the namespace rule: a first-party member may only mint `northstar.<module>:` ids.
  - `builder.ts` uses the chain for Location. Every other module is unchanged.
- **Why Location.** It is small. It has one status move and no capability binding, and it is already on the
  customizable list. A wrong move here cannot touch money or stock.
- **Acceptance.**
  - A1: the compiled `app.authored.json` is byte-identical to `origin/main`'s.
  - A2: the release digest is unchanged.
  - A3: the existing location, warehouse and PostgreSQL suites pass unmodified.
  - A4: an owner `addField` on `location` still compiles to the same bytes it did before.
  - A5: the drafter's target list is unchanged.
- **Expected-red controls.**
  - C1: drop one `addField` from the chain → A1 fails, naming the field.
  - C2: a first-party member minting a `custom_` id → refused `FIRST_PARTY_NAMESPACE`.
  - C3: an owner member minting `northstar.location:` → refused.
- **Test it yourself.** Run the app, open Locations, add a location, then add a text field to Location in
  Customize. Nothing looks different, which is the point.

### S2 · SIGNIN-CUSTOMIZE (M, Critical: grant path)

- **What.**
  - `openCustomizeService` takes its identity mode from the runtime and stops hard-coding `localDemoIdentity: true`.
  - `approve`, `activate` and `rollback` take the signed-in actor. `initiatedBy` is the person. Publish requires a
    `customize.publish` permission checked against current authorization (§3 rule 8). Drafting requires the
    existing author permission (`customization_permission_roles`, migration 0040).
  - At activation, new permissions are granted to roles the approver names, through a real-role grant path that
    replaces `provisionLocalDemoReleaseAuthorization`. This is grant SQL, so it is Critical.
  - `pilot-composition-root.ts` passes `customize` and `assistant` (actor from `staffRequestEntry`).
  - The scheduler runs under `SYSTEM_EXECUTION_PRINCIPAL` with per-job attribution.
  - Draft budgets are per principal, and screen drafts are metered too.
- **Acceptance.**
  - A staff session drafts, approves and activates. Audit rows name the person.
  - A staff member without publish permission sees "You need Customize publish permission" and nothing activates.
  - The assistant panel appears for staff, and its hand-off drafts under that person.
  - `pilot-identity-boundary.test.ts` still passes.
- **Expected-red controls.**
  - An activate with the actor dropped → refused (kills a silent service-principal approval).
  - A grant to an unnamed role → refused (kills a wider grant).
  - The scheduler without attribution → refused.
- **Test it yourself.** Sign in as a pilot staff user, add a field, approve, then see it on the record.

### S3 · PKG-CHAIN-2 (L, not Critical)

- **What.** The remaining modules as chains in dependency order: Party → Catalog → Inventory masters → Purchasing →
  Sales → Bookkeeping. Capability bindings that patches cannot yet say are carried as **opaque binding members**
  (`bindFirstPartyCapability {capability, version, ids}`), emitted byte-for-byte. These become real B-members in
  S4–S9.
- **Acceptance.**
  - Whole-release byte equality.
  - Every `definition.ts` is deleted.
  - The name policy's `excluded[0]` (`packages/domain/src`) is removed, and the baseline does not grow.
- **Controls.** Per module, as S1's C1.

### S4 · ROLE-BIND (L, Critical)

- **What.**
  - `fulfillment.ts`, `goods-receipt.ts`, `current-policy.ts`, `fulfillment-capability-executor.ts`,
    `receiving-capability-executor.ts`, the settlement specs and the materializer special cases read entity roles
    from the release's `bindCapabilityRoles`, not from `entity('shipment')` or `endsWith(...)`.
  - `LEGAL_ENTITY_FAMILY_MAP_V1` and its compiler copy are derived from the bindings.
- **Acceptance.**
  - Byte-identical postings on the full PostgreSQL suite.
  - `first-party-names.baseline.json` shrinks by every executor file.
  - Writer inventory set equality holds.
- **Controls.**
  - A binding naming a second header for the same role → refused at compile.
  - An operation of an unbound type reaching the executor → refused, not dispatched by suffix (kills a crossed
    posting).
  - A retried receipt after a role rename → replays once.

### S5 · EXTEND-1 (M, not Critical)

- **What.**
  - Each bound capability version publishes its dependency set as data.
  - `tierBoundary` becomes `dependencySetBoundary(member)`.
  - Field types, lines, links, `extendLifecycle` (non-capability states) and validations open on package types.
- **Acceptance.**
  - An owner adds a money "Freight quote" to the sales order and a line field "Customer part no." to the PO line.
  - The drafter proposes both.
- **Controls.**
  - A default on a dependency-set field → refused (kills a tenant-produced Tier-B fact).
  - Before S5 merges, a sweep shows each fact `tierBoundary` protected is in some published set.

### S6 · PRICE-SOURCE (M, not Critical)

- **What.** B2 on any line type. The sales order line's own pricing becomes a B2 member, byte-equal.
- **Acceptance.**
  - An owner "Service order" line resolves its price from the customer's assigned list, with the fallback list.
  - The drafter proposes it.
- **Controls.** A price source on a line with no item link → refused. A second price source on one field → refused.

### S7 · STOCK-EFFECTS (L, Critical)

- **What.**
  - B3 reservation on owner documents.
  - B4 receipt and shipment effects with take on a move or per line.
  - B5 filled-quantity projections, generalizing `purchase_order_received` and `sales_order_shipped`.
  - The built-in sales order, shipment, PO and goods receipt re-expressed with them, byte-equal.
- **Acceptance.**
  - An owner "Job ticket" reserves parts and issues them on the move Done.
  - An owner "Inbound transfer" receives into a location.
  - The built-in suites are unchanged.
- **Controls.**
  - Shipping more than reserved coverage on-hand backs → refused (L19).
  - The same idempotency key twice → one movement (L22).
  - A cross-company line → refused.
  - Negative stock → refused in-transaction (L12).

### S8 · CONVERT (M, Critical for `bill`)

- **What.**
  - B6: re-land X5-DOCGEN-2's `bill` target (reverted at `38f12d5e`).
  - Source and target may be any package type.
  - `fromOpenQuantity` reads B5.
  - The built-in order→shipment and PO→receipt/bill conversions are re-expressed.
- **Acceptance.**
  - An owner "Quote" converts to the built-in sales order.
  - An owner "Job" bills its open lines onto the customer invoice.
- **Controls.**
  - A double press with "once" → one document.
  - Billing more than the open quantity → refused.
  - A source in another company → refused.

### S9 · POSTING-BIND (L, Critical, money)

- **What.**
  - B7: the built-in invoice, bill, payment and credit become open-item package types, with the settlement rules as
    typed configuration. The settlement executor is retired after equivalence.
  - B8: `bindPostingRule` and `setAccountMapEntry`.
  - The governed per-company enable.
- **Acceptance.**
  - After the enable, an issued built-in invoice posts a balanced entry (Dr AR, Cr revenue, Cr tax), and a void
    mirrors it.
  - Before the enable, nothing posts.
  - The owner remaps revenue to a sub-account through Customize.
- **Controls.**
  - Posting twice on retry → one entry (ADR-0093 §6 key).
  - An enable while unposted issued invoices exist without an opening-balance decision → refused.
  - Mapping a role to a designated inventory or COGS account → refused (L17).
  - Tenant content attempting a leg amount formula → refused at the schema.

### S10 · COPY-REPLACE (M, not Critical)

- **What.** B10.
- **Acceptance.**
  - The owner copies Sales order to "Rental order", and it reserves and ships.
  - The owner retires the built-in Purchase order. History stays readable and reversible.
- **Controls.** Retire with a live open PO → refused with a count. Copy → upgrade replay names it as copied.

### S11 · BACK-ORDER (S), DROP-SHIP (L, Critical), RMA (L, Critical)

- **What.** B9, as §2.3.
- **Acceptance.** Per member walkthroughs. Drop ship nets zero on-hand. RMA restores cost once (L14 analogue).
- **Controls.** RMA over the shipped quantity → refused. A drop-ship pair with one leg → refused.

## 5. Options and recommendations

1. **How first-party is represented.**
   - (a) A patch chain in TypeScript, compiled at build. **Recommended**: one vocabulary, reviewable in git,
     byte-checkable.
   - (b) Keep `definition.ts` and decompile to patches. Rejected: it keeps two sources.
   - (c) Seed first-party patches into each tenant's database chain at provisioning. Rejected: platform upgrades
     would become tenant data migrations.
2. **The extension boundary.** A wider entity allowlist versus the published dependency set. **Dependency set**:
   it is §10.6's text, and the allowlist is a proxy (§5: "a gate observes the fact it asserts, never a proxy").
3. **Storage for package types.** Keep core typed tables (§7.1 layer 1, where these facts live today) versus
   moving them to generated storage. **Keep.** Identity is storage-independent, and moving buys
   nothing but migration risk.
4. **Built-in invoice and bill posting.**
   - (a) Fold them into the open-item engine (B7), which already posts and taxes. **Recommended**: one money
     engine, and owner and built-in invoices behave alike.
   - (b) Add a poster to the settlement executor. That makes two money engines.
   - This is a ruling on money (STOP list (a)), so it is **owner ruling Q1, needed before S9**. It includes "post
     from the enable date, no restatement".
5. **Copy semantics.** Copy forks with no upstream upgrades, and extend inherits. **Both**: extend is the default,
   and copy is explicit.
6. **The first slice.** Location chain (S1) versus starting with sign-in (S2). **Run both now, in parallel.** They
   share no file. S2 is what lets the owner use any of this outside the demo.

## 6. Risks

- **R2 feature freeze and parked work.** Drop ship and returns are parked (`current-plan.md:6`). S11b/c need the
  owner to unpark them. The direction of 2026-12-12 does not say so explicitly. This is **owner question Q2**.
- **Plan §10.3** says launch does not promise "whole new modules" or "new inventory posting algorithms". The owner
  direction moves first-party modules into the authoring lineage. An ADR is owed ("first-party packages are
  Customize patch chains") before S3. It amends nothing in §10.6.
- **Kernel churn.** S4 and S7 touch `inventory-posting-service.ts` (10.8k lines, Critical). Each triggers a
  read once it is past 400 lines. Run them one after the other; they share the kernel (AGENTS §3).
- **Byte-equality brittleness.** A first-party chain is more verbose than `definition.ts`. Generators may be needed.
  The oracle still rules.
- **Limits surfacing.** Per-patch bounds may be too small for first-party types. Raising them is a visible owner
  change and is decided in S3, not hidden.
- **Upgrade replay** now runs on a base that is itself a chain. `replayCustomizationPatches` must treat first-party
  members as base. S3 adds a replay test over a first-party bump.
- **Over-declared dependency sets** silently annex owner territory (§10.6). Minimality is reviewed per capability
  version in S5.
- **X5-DOCGEN-2 was reverted.** The reason must be read before S8 re-lands it.

## 7. Owner questions

- **Q1 (before S9, money):** fold the invoice and bill into open items and post from the per-company enable date,
  with no restatement?
- **Q2 (before S11):** unpark drop ship and returns from R2 as blocks?
- **Q3 (before S3):** accept an ADR recording first-party packages as patch chains and the dependency-set boundary?
