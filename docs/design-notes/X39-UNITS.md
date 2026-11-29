# X39-UNITS · Buy in cases, sell in each, keep stock in its base unit

A clerk receives 2 cases of 24 fittings. The receipt says **2 cases = 48 each**. Selling 1 case and 3 loose fittings issues 27 each and leaves 21 each.
The quantity on each document remembers how the clerk entered it. Stock, reservations and order progress use its exact base quantity.

Lane D design, against main `f980c37c2`. X39 is the document-boundary part of N3-01. The gap and audit are in `2rain-missions/CROSS-BUSINESS-GAPS.md:133` and `2rain-missions/MISSES-AUDIT.result.txt:11,53`. The plan reserves this seam in `docs/greenfield-north-star-erp-platform-plan.md:513,3453–3458,3860`.

PR #17 supplies the owner rulings on exact entry, precedence and replay. Its ADR-0068 exists only on that prior lineage. X39 extends those rulings to any declared quantity. See `origin/packet/UNITS:docs/decisions/ADR-0068-exact-unit-conversion-at-the-document-boundary.md:14–32,39–45`.

## One declaration for all five businesses

A quantity has a base unit. A conversion states how much of one unit equals another, in a company and optionally for one record of a declared owner type.
Any writable quantity on a header, a line or a standalone record can accept an entered quantity and unit. A single record can have several such fields with different units or owners.

The editor, task, list, detail, print, import and agent all use the same stored facts. A picker can show a preview. Only the accepted write fixes the factor.
Rules 16, 17 and 19 require this generality and declaration-only dispatch. See `2rain-missions/charters/MIGRATION-RULE.md:66–68,82,90–96`.

| Business and declared owner | Entry, storage and use |
| --- | --- |
| Fabrication · tube specification | Buy 3 lengths of 6 m. Declare 6,000 mm per length for that tube and store 18,000 mm. Issue 1,250 mm and 16,750 mm remain. |
| Rental and repair · lubricant | Buy 2 drums of 205 L. Store 410 L. Issue 7.5 L on a repair and 402.5 L remain. A different drum size belongs to its own lubricant. |
| Distribution · catalogue product | Receive 2 cases of 24 each. A sale of 1 case and 3 each uses two entry lines. Both subtract from the same stock balance. |
| Logistics · packed load specification | For a fixed load of 480 kg per pallet, 3 pallets store 1,440 kg. A variable-weight pallet needs its measured kg. Its count alone cannot supply that weight. |
| Handyman · fitting | Receive 2 boxes of 50 elbows. Issue 7 each to a job and 93 remain. A box of a different fitting can hold 20. |

A company rule such as 1 m = 1,000 mm works on a measured length with no owner at all. A package-to-weight rule needs a known fixed relationship.
Admit direct and reciprocal ratios only. Chains introduce competing paths, offsets need a different calculation, and variable yields need an observation.

Server-written movements, balances and rollups consume the stored result. Giving these fields an entry path would create a second writer of stock. See `docs/decisions/ADR-0016-stock-identity-dimension-set.md:30–49,87–96` and `docs/architecture/posting-kernel-guarantees.md:21–25`.

## What the declaration binds

Main's `quantityFieldType` stores a canonical decimal string with precision, scale and one fixed `baseUnit`. The reference resolves against release capabilities. A tenant unit row needs an explicit mapping from that reference to a stable unit code.
See `packages/canonical-model/src/schemas.ts:489–498`, `packages/canonical-model/src/logical-field.ts:9–29` and `packages/canonical-model/src/normalize.ts:1672–1679,2935–2937`. Customize already emits the typed field and declares its unit at `packages/customization/src/apply/field-definition.ts:141–155,270–292`.

Validation and line-total typing consume that unit ID. Reports carry it with the quantity, and billing checks it against the service unit. Fixed-unit aggregate results inherit it. See `packages/canonical-model/src/formula-validation-bindings.ts:252–261`, `packages/canonical-model/src/line-totals.ts:749–759`, `packages/canonical-model/src/declared-report.ts:95–98,195–207`, `packages/canonical-model/src/billing-role-sources.ts:153–161` and `packages/canonical-model/src/normalize.ts:1093–1104`.

The aggregate anchor stores a required base unit for quantity results. For bases that vary by owner, group by the frozen base code or require a proven common unit before summing. Adding 10 each to 10 kg cannot yield 20 units. See `db/migrations/0020_semantic_aggregate_anchors.sql:30–33,55–62`.

The one-line first-party definition has 76 exact-decimal fields and zero quantity fields. PO and SO ordered quantities and receipt/shipment quantities are (38,18). The stock owner's base code and the line unit codes where present are text of length 32.
All four line types carry an item identifier as text of length 80. The PO line needs a place to save its base code. See `apps/web/release/app.authored.json:1` (fields and relations).

Declare one optional quantity-entry binding per base field. The tenant assigns the roles below. The compiler resolves them by canonical ID.

| Role | Binding and write contract |
| --- | --- |
| Destination | Stored `quantityFieldType` or an exact decimal with a declared base source, entered decimal field and entered unit code/link on this record. Bind either the field's fixed base or a typed owner reference and its base-code field. A typed field with an owner must agree with its fixed base. |
| Owner | A to-one link to a declared type, or a stored key with a declared target type and authorized unique-record resolver. Resolve to one scoped record ID. For an existing text key bind its resolver or migrate the declaration to a typed link. A label or raw UUID proves no ownership. |
| Unit catalogue | Bind a declared record type and its code, label, decimal places (0–18), lookup and read grants. Use one stable code per tenant/environment catalogue, unique and create-only across archive/restore. Labels may change. For fixed-unit fields bind the release unit ID to the code explicitly. |
| Conversion catalogue | Bind a company-owned record type, from/to unit references, positive integer numerator/denominator and an optional owner link. The link's declared type fixes its meaning. A company-wide row has no owner. Two owner types can use different declared catalogues sharing the same units. |
| Saved evidence | Bind server-written fields for the base code, oriented factor, lookup direction, source rule ID/revision (or identity), owner identity when used, and source company. Save these with the entered decimal, stable entered/base codes, precision used and existing base quantity in one row revision. |

Use **declared records** for units and conversions. A tenant can define packaging records, set the unit precision, grant setup separately from use, and audit a rule edit or archive through ordinary operations. Each save uses the precision then in force.
Record types, field roles and read queries belong to the release. The values “CASE”, “EA” and “24/1” belong to tenant data. Ordinary records give those values the same administration, permissions and history as the owner's other data.

Compile and recheck at activation and request load against the actual operation, storage and queries. Check field ownership, exact types/scales, stable unique lookup, company scope, grant coverage and writable inputs. Reject overlapping output roles, cycles and an owner link of the wrong type.
First-party adoption binds each PO, SO, receipt and shipment line by declaration, including the base-code output on PO. Resolve any supplied line unit against the owner's base. The same resolver serves a tenant's own line types.

Customize already expands tenant-owned types, field uniqueness and line links. Add one strict patch member that selects these roles on existing or new types, shows them in the approval diff, and supports drafter, apply, activation, upgrade replay and rollback.
A tenant should be able to bind “Material issue / Cut length” and “Service visit / Oil used” with different IDs. Both go through the same compiler. Start from `packages/customization/src/apply/record-type.ts:27–36,69–82`, `packages/customization/src/apply/field-definition.ts:23–45`, `packages/customization/src/apply/link.ts:224–232`, `packages/customization/src/apply.ts:278–279`, `packages/customization/src/ai-draft-kinds.ts:222–223` and `packages/customization/src/upgrade-replay.ts:465–487`.

## One authorized lookup and one exact write

1. Use the trusted tenant/environment and the saved record or parent's company. For a new company-owned row authorize its declared company. For a shared target bind an explicit authorized working company and stamp it with the quantity. Later reads, including reports and derived amounts, must honor that stamp. If the available read contracts cannot protect the group, refuse the binding.
2. Resolve each owner, both active units, their precision and applicable live conversion rows through the declared read contracts under the same actor and company. Tenant-shared masters still require read authority there. A company-owned target must match the stored company. Apply this to new entry, preview and setup links. A read of saved evidence checks current access to the stored group and its company without reopening the catalogue.
3. Require access to an unfiltered lookup over the candidate scope and all fields needed to rank it. If policy cannot establish that access, refuse the lookup even on an empty catalogue. A hidden owner rule must never cause fallback to a visible company rule.
4. Read the owner, units and ranked candidates in a single database snapshot on the mutation connection. Hold the release and policy version stable for the write. If a confirmation reviewed a particular result, compare its unit and rule revisions and require a new confirmation when they change. Concurrent edits may produce either complete factor revision. Mixing one revision's numerator with another's denominator would corrupt stock.
5. For unequal units, try **direct owner → direct company → reverse owner → reverse company** and stop at the first populated rank. Invert a reverse factor exactly. Two candidates at the winning rank refuse as `UNIT_CONVERSION_AMBIGUOUS`, even with equal factors. For example, a direct company rule of 12 each/case beats a reverse owner rule of 1/24 case/each. With only the reverse rule, 2 cases store 48 each.
6. For equal, authorized unit identities use 1/1 and check precision. At every other missing match refuse as `UNIT_CONVERSION_UNAVAILABLE`. Use that same status, code, message “Unavailable” and empty details for foreign, unknown, archived or unreadable references and rules. Never return an identifying field, row count or candidate price. An authorized ambiguity or inexact result can have its own code.

The gateway distinguishes capability execution from ordinary mutations and checks read and company scope. The stock path checks base units under its item locks. X9's read identified the detailed mismatch errors that must come *after* scoped resolution. See `packages/runtime/src/semantic-operation-gateway.ts:1116–1173`, `packages/postgres-provider/src/inventory-posting-service.ts:3663–3676,3694–3712` and `2rain-missions/X9-design-read.result.txt:10–15,57–63`.

### Exact arithmetic

Parse bounded decimal strings as signed integers and powers of ten. Store each factor member as an exact scale-zero decimal string, proposed maximum 38 digits. Reject a sign other than positive, fractions, zero and a missing member at setup and use. A blank factor cannot stand for zero or one.
Represent the entered decimal as `E / 10^s`. With factor `N / D`, reduce `(E × N) / (10^s × D)`. Check the entered unit's precision too. Use integer arithmetic throughout.

Let k be the smallest of base unit places, destination scale and 18. Multiply the reduced numerator by 10^k and divide by its denominator. Any remainder refuses as **UNIT_CONVERSION_NOT_EXACT** before writing.
Require the result's magnitude to be below 10^(destination precision − scale). For fields feeding stock, also require magnitude below 10^20 to fit numeric(38,18). Overflow refuses as **UNIT_QUANTITY_OUT_OF_RANGE**. Enforce the field's own sign and range rules. Canonicalize trailing zeros only after exactness is known.

For 1 carton = 3 each and a base of whole cartons, 3 each / 3 stores 1 carton. One each / 3 refuses even at scale 18. With base kg at two places, 0.125 kg also refuses, including an identity entry.
Entering 5,000,000,000,000,000,000 cases × 24 each exceeds the stock column's integer range. The save refuses before a database cast can round or overflow.

Reuse the exact string parser and integer fraction primitives as neutral arithmetic. The valuation display formatter rounds. See `packages/postgres-provider/src/commercial-amounts.ts:15–31`, `packages/postgres-provider/src/inventory-valuation.ts:3–43` and the movement contract in `packages/domain/src/inventory/contracts.ts:925–928`.

### Why the existing computation blocks cannot choose this factor

ADR-0094 derives a stored value from fields on the same row using add, subtract and multiply, then rounds to the target scale. Create-only fields can protect a code once assigned. X12 adds ordered chains. Neither supplies a scoped relational lookup, reciprocal division, exact-or-refuse or a frozen rule revision.
LINE-TOTALS can compute the commercial amount once its quantity and price basis are settled. Its rollup and G13's filtered sums read values from child rows. A rebuildable stock sum consumes movement deltas already expressed in base units. None can determine the single authorized factor at entry.

Add a bounded **quantity-entry binding** to the ordinary write contract. Reuse stored field mapping, the accepted-mutation transaction and read-back. Keep lookup and exact division out of the general formula language.
See `docs/decisions/ADR-0094-derived-stored-decimals-create-only-fields-and-line-rollups.md:44–51,64–86,89–96`, `docs/execution/packets/X12-DERIVED-CHAINS.md:6–8`, `origin/packet/G13-FILTERED-AGGREGATES:docs/execution/packets/G13-FILTERED-AGGREGATES.md:3,6–7` and `docs/decisions/ADR-0057-posted-stock-is-a-rebuildable-ledger-sum.md:22–25,36–44`.

## Inputs, retries and stock history

| Input on a bound field | Accepted behavior |
| --- | --- |
| Create with base only | Preserve the base-input contract. For a bound record validate its authorized base and precision. For an optional blank quantity preserve absence. Historical rows with no pair retain their stored base and have no fabricated factor. |
| Create or edit with a pair | Require both values, resolve them together and write the base and evidence atomically. Refuse a simultaneous caller-supplied base, factor or snapshot. A partial pair refuses even when the previous revision supplied its other half. |
| Edit unrelated fields or restore | Preserve the saved group byte for byte. A configuration edit or archive has no fan-out. On a draft, an explicit complete replacement or explicit clear of both plus a valid base starts a new audited revision. |
| Change owner or company | When the operation permits this change, require an explicit fresh quantity in the new context for every affected nonempty field. A posted or otherwise frozen source follows its existing correction operation. |
| Copy, post or reverse | For a posted effect or its mirror, read the authorized stored base, base code and original movement. A newly entered line gets its own factor. A copy that claims to carry the original basis must copy the authorized frozen facts server-side. |

On a retry, authorize the operation and target scope, lock the request key and compare the canonical **original input** digest. Return the stored receipt under current read-back grants before consulting today's units or factors. Reuse of the key for different input refuses even if the two entries would produce the same base quantity.

On a fresh write normalize inside the business mutation before validations, amount derivation and change capture. Combine the prior locked row with the patch once. Save the accepted group, revision and trust receipt together. A rejected write has no accepted business effect.

After changing 24 each/case to 30, a retry for yesterday's 2 cases still returns 48 each. A new 2-case line stores 60. An unrelated note edit still shows 48. A full return of the old receipt mirrors 48.
See `packages/postgres-provider/src/trust/postgres-trust-service.ts:186–231,239–251`, `packages/postgres-provider/src/module-runtime-interpreter.ts:830–869,997–1031` and `docs/architecture/posting-kernel-guarantees.md:16–24`.

Posting always checks the saved base unit against the locked current stock owner. A line saved in ft for stock now in m refuses even when a ft→m rule exists. Once any movement exists, changing the owner's base fails as `INVENTORY_BASE_UNIT_IMMUTABLE`, even if the balance has returned to zero.
See `db/migrations/0015_inventory_storage_foundation.sql:198–216,244–266`, `origin/notes/X9-DOCUMENT-STOCK:docs/design-notes/X9-DOCUMENT-STOCK-POSTING.md:3–6,30–32,145` and `2rain-missions/X9-design-read.result.txt:4–7,30–34`. X39 supplies X9's reviewed input and preserves its unit-mismatch control.

## Every writer reaches the same check

- The UI, API and AI operator submit the chosen pair through the registered operation. Bind it in the ordinary create/update interpreter and both template line insert paths. A browser preview has no authority to supply the result. See `packages/postgres-provider/src/module-runtime-interpreter.ts:997–1031,1093–1126,1173–1198` and `packages/operations-agent/src/session.ts:2228–2248`.
- A workflow writes through its gateway with its own grants, dispatch proof, confirmation requirements and idempotency key. The import contract should use the same resolver in dry-run. Commit must submit each row through the same semantic operation and revalidate it. Direct SQL import would defeat both scope and precision. See `packages/postgres-provider/src/workflow-gateway.ts:309–355` and `docs/greenfield-north-star-erp-platform-plan.md:2585–2587,4296`.
- Registered engines have a separate executor branch. Every path accepting fresh quantities must call the same bound normalizer in its write transaction. A posting executor consuming an accepted line reads only its frozen base and verifies the unit. Admission must refuse a binding if any writer could bypass it. See `packages/runtime/src/semantic-operation-gateway.ts:1144–1174`, `packages/postgres-provider/src/receiving-capability-executor.ts:394–424` and `packages/postgres-provider/src/fulfillment-capability-executor.ts:402–428`.
- Prove actual writes on a renamed tenant type across channels. A policy-denied workflow or an import preview alone proves no successful write. G15's worker lacked a verifier-issued dispatch proof even with an explicit line-operation grant. See `origin/packet/G15-PRICE-SELECTION:docs/execution/packets/G15-PRICE-SELECTION.md:2–6,12`.

## Release verification after PR #17

**The coupling problem still exists.** Main builds a map over every writable field. It first takes validation fixtures or explicit overrides, then bounded derived operands, then a value by field kind. It recursively creates required relations and drops optional field-origin links unless overridden.

A decimal gets a generated number and ordinary text gets a token. Even a valid unit reference and owner do not arrange a conversion *between* that unit and the owner's base. The read-back for derived targets solves only the server-output half. The user's chosen unit and quantity are genuine inputs.
See `packages/postgres-provider/src/release-verification-service.ts:2413–2437,2574–2635,2649–2697,3383–3406`. The historical stop and its independent witness are in `origin/packet/UNITS:docs/execution/packets/UNITS.md:38–46` and `origin/packet/UNITS:docs/execution/packets/UNITS-VERIFICATION.md:8–26`.

Extend the Critical verifier at `#createInput` with one coupled fixture per verified binding, alongside the existing overrides. Reuse recursive semantic creates for unit records, owner and conversion in the same verification company. Reserve all group members together before scalar filling and supply relation overrides for the chosen links. Keep independent filling for unrelated fields.

For a base-only probe omit both optional inputs, arrange the legitimate base, and invoke the real operation. For an entered probe create a nonidentity factor such as 3/2, enter 2 and independently GET the persisted base 3, both units and 3/2. Choose witnesses within the bound fields and compatible with the operation's validation fixtures.
Exercise a missing factor and a non-exact input, check the refusal and unchanged row, then archive the valid rule and retry the accepted request. Activation needs durable evidence of both successful modes and the refusal through the production interpreter. If a fixture cannot be built, verification fails. Write the same approved input under an unrelated higher reader floor to prove dispatch still follows the binding.

The constructibility scan counts input fields, relations and assigned columns. Recognize a required output only when the verified binding actually supplies it in both admitted modes. Keep converted probes executable even when unrelated legacy entities qualify for derived evidence.
See `packages/postgres-provider/src/release-verification-service.ts:936–961,975–988,1015–1031,1915–1958`. This closes #17's design blocker using the same operations and grants that a real writer needs.

## Price has its own unit

On an opted-in priced line, store entered price, its unit and currency with the quantity. Have G15 select or accept a price in that unit and LINE-TOTALS compute the line amount once per accepted commercial revision from **entered quantity × entered unit price**, applying declared discount and currency rounding once. Downstream documents use the frozen amount and its basis. Base-only priced entry explicitly uses the base as its price unit.

Two cases at CAD 24.00/case cost CAD 48.00. The same goods priced as 48 each at CAD 1.00/each also cost CAD 48.00. Multiplying the 48 base each by 24.00 would charge CAD 1,152.00.
One case of 3 at CAD 10.00 has a CAD 10.00 line amount. Rounding a per-each rate to 3.33 and multiplying back would lose a cent. Missing or unreadable operands withhold the amount. An explicit zero price yields zero.

PR #17's setup record kept existing prices *per base*. Preserve that meaning on legacy lines. Introduce entered pricing explicitly with a distinct field or versioned declaration. Bind price breaks to their stated unit as well. A change of entered unit requires a fresh price of the matching basis or an explicitly unpriced draft.

Receipt valuation currently multiplies base quantity by actual unit cost. Never write a case price into that cost field. Enable known-cost alternate-unit receipts only with a reviewed way to carry that cost. For a captured CAD 10.00 cost over 3 each, hold the priced action until the money path can consume the frozen amount. An exact base-rate adapter can carry CAD 24.00 over 24 each. An order price cannot fill absent actual cost.
See `origin/packet/UNITS:docs/execution/packets/UNITS.md:14–21`, `origin/packet/G15-PRICE-SELECTION:docs/design-notes/G15-PRICE-SELECTION.md:26–43`, `packages/postgres-provider/src/commercial-amounts.ts:78–98`, `packages/postgres-provider/src/inventory-valuation.ts:190–226` and `docs/decisions/ADR-0017-cost-capture-without-valuation.md:37–54`.

## Build in order, one fresh Codex lane per slice

At this main SHA the highest migration is **0086** and the reader ceilings are **16** for operations, **70** for surfaces and **9** for queries. Each number below is provisional. Take the family's current top + 1 at integration. Declared record storage is materialized with its release.
See `db/migrations/0086_stored_computation_row_probe.sql:1–11`, `packages/canonical-model/src/line-totals.ts:38–44`, `packages/canonical-model/src/unique-scope.ts:8`, `packages/canonical-model/src/reader-rungs.ts:156–179,187–196` and `docs/execution/build-mode.md:38–56,64–66`.

| Slice | Demonstration and scope | Numbered SQL and reader changes |
| --- | --- | --- |
| 1 · Save a measured quantity | Thin end-to-end skeleton on two unrelated record types. Declare the catalogues, save a nonidentity pair or base alone, read frozen values, run coupled release verification, and retry after an edit. Include field/grant checks and both template paths. | Operation 17 for the optional binding. Migration 0087 for the activation/rollback check below. Existing field reads need no new query shape. |
| 2 · Configure and use a tenant field | In Customize, declare a catalogue, its owner link and two quantity-entry groups. Preview, approve and exercise them on a form and through the operator. Show entered and base units in list/detail/print and record the same result for import and workflow. | Surface 71 for grouped presentation on opted-in fields. Reuse operation 17. No numbered SQL. |
| 3 · Receive and issue warehouse quantities | Bind PO, SO, receipt and shipment by declaration. Preserve legacy pricing, enable physical entry on supported paths, prove a mixed-unit sale, partial receipt, stock mismatch, correction and retry. Exercise the X9 consumer when admitted. | Existing operation and surface bindings. No numbered SQL or new rung for first-party instances. |
| 4 · Price a case | With G15/LINE-TOTALS, bind the entered-price basis, freeze the line amount, and prove invoice, partial billing and actual receipt-cost treatment before enabling priced alternate entry. Require an explicit allocation rule for partials that conserves the original cents. | Proposed operation 18 for an optional price-unit contract. Reuse stored fields/rollups. No numbered SQL for X39. Any changed valuation fact belongs to the money packet. |

0087 would add a narrowly granted internal boolean check for the presence of frozen entries, including archived rows, under the locked release swap. Adding optional fields to base-only history needs no data rewrite. Refuse a rebind, removal or rollback that would make an existing snapshot unreadable or let a former writer overwrite it. Hold the release pointer's shared lock through the bound write so the swap's exclusive lock sees the committed result. Limit the probe to verified storage mappings in the trusted tenant/environment and to the activation roles. Race the write and the swap with each winning once.
The 0086 probe checks live rows only. See `db/migrations/0086_stored_computation_row_probe.sql:27–47` and `packages/postgres-provider/src/derived-value-admission.ts:224–246`. Rule edits are ordinary data writes and leave historical entries usable.

Feature presence comes from the binding. The registry computes the maximum required reader across declarations and admission verifies the floor at compile, activation and request load. A release with a higher unrelated floor can still use the binding. Its absence preserves the old contract and bytes. See `docs/execution/packets/LINE-TOTALS.md:21–26`.

## Expected-red controls for the build

| Deliberate fault | Observation that must turn red |
| --- | --- |
| Pick the first match or prefer reverse owner over direct company | For 2 cases, seed direct owner 24/1, direct company 12/1, reverse owner 1/6 and reverse company 1/3. Remove winners in turn and require 48, 24, 12 and 6 each. Add a duplicate at the winning rank and require ambiguity with no write. |
| Round a quotient or skip the range check | One each / 3 refuses at scale 18, 3 each / 3 saves 1, and the 5 quintillion cases refuse as `UNIT_QUANTITY_OUT_OF_RANGE`. Inspect storage and receipt count after each failure. |
| Treat missing conversion as 1 or 0 | A valid zero quantity with two different visible units and no rule still refuses. Authorized identity saves zero. A missing optional quantity stays absent. |
| Drop company or read-grant predicates | Give A and B different factors for the same shared owner. Use B's stored company with A selected. Substitute foreign, nonexistent and grant-hidden units/rules. Require identical refusal bytes and zero accepted changes, including when a lower-rank rule is visible. |
| Resolve before receipt lookup or derive again on edit | Change 24 to 30 and archive the rule. Retry the original request and edit an unrelated field. Require the same saved 48, evidence and single posting. A new request while the 30 rule was live must have saved 60. |
| Skip normalization on one writer | Submit the same non-exact pair through create, update, both templates, a capable engine, import commit, workflow and AI. Assert the common refusal and unchanged state alongside an actually accepted exact write on each eligible path. |
| Skip the coupled verification probe or invert its factor | On a release with renamed fields require executed base-only, entered and refusal evidence. Read persisted 3 for 2 × 3/2 through an independent query. A missing witness prevents activation. |
| Drop the posting base-unit comparison | Submit the same numeric 12 in ft and in m for stock based in m. The first refuses without a movement even with a conversion configured. Only the second posts 12 m. |
| Multiply base quantity by entered price or round a base rate | Read CAD 48.00 for two cases, CAD 10.00 for the three-pack, and the same amounts on billing. Known receipt cost reconciles to actual captured value. Unknown cost remains explicit. |
| Ignore archived snapshots at release swap | Save and archive a converted row, then try to roll back across its binding. Require refusal and a restore showing the original pair and base. Race the last write with the swap and require one coherent outcome. |

The build checklist covers scope, declaration-based feature detection, absent operands and every writer as specified above. Factors have no effective dates in v1. If a surrounding binding reads a declared date-time, compare the saved object's `instant`. A mutation must retain every SQL `$n` parameter. Repoint controls for every replaced or dropped SQL object, run `test/architecture/expected-red-live-target.test.ts`, and include every test asserting a changed refusal code or message in the evidence run.
See `2rain-missions/prompts/lane-lead-common.txt:29–37` and `packages/canonical-model/src/date-time-field.ts:99–116`. The build lanes own these controls.

## Decisions for the leads

1. **What makes a package weight usable?** Recommend an owner-specific fixed ratio for a specified load. Enter measured kg for variable loads. Keep company-wide rules for units with a company-wide meaning.
2. **Who owns price basis and partial cents?** Recommend G15 select the price in the entered unit and LINE-TOTALS own the stored amount. The money lane should approve partial allocations and actual-cost handling before activating the new priced declarations.
3. **How should a rollout handle old rows?** Recommend additive optional evidence, base-only reads for old rows, and a refused incompatible rollback while any converted facts survive. Keep release changes separate from factor edits.

Before the first tenant, record every deferred preceding-binary proof in FIRST-TENANT-OWED. For each new rung use the actual prior serving binary to answer a query on its predecessor and refuse the new declaration by name (`UNSUPPORTED_RUNTIME_CAPABILITY`). Prove forward upgrade and rollback with legacy, converted and archived rows and with a concurrent writer.

Run the build-mode hardening read with money and isolation first, all authority and posting-refusal controls, strict reader/name/digest/CI gates, and a reconciled purchase→receipt→sale→shipment→billing replay. Rule 24's program gate also includes owner verification of Canadian tax rates and the rollback/forward-migration drill.
See `2rain-missions/charters/MIGRATION-RULE.md:56,102–104,120–144,146–150,157–162,169–171`, `packages/postgres-provider/src/request-runtime-view-service.ts:902` and `docs/execution/packets/X12-DERIVED-CHAINS.md:10–12`.
