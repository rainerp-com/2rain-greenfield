# BOM-6a — an item carries a lead time and a preferred supplier for planning, with no screen changed

Status: AMENDED (fix round done; finding 4 ruled by the orchestrator 2026-12-11: the negative-lead-time refusal moves to BOM-6b, as filed; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48889496391
Mount chain: catalog definition, `builder.ts`, release lineage (one entry, 4 -> 5). No migration, no rung, no Critical path. Stops: none.
Base `origin/packet/TRAIN-3` `5ea65f0fd`. Charter: design read amendments 15 (mount-chain slot) and §3 (item fields through the materializer, pre-tenant, allowed) on `packet/BOM-PLANNING-DESIGN`; note §6.1, D13.
**Train-drop fix (TRAIN-5 round 2):** `origin/main` merged (no rebase). composed-application-verification reddened "the catalog-extras entity item contributes its measured verifier scenarios" 25 !== 23: the two planning item fields are `searchable: false`, so each adds one search-exclusion scenario. `assertCatalogExtrasVerificationCoverage` now pins `item: 23 + catalogPlanningItemSearchExclusions()`, the non-searchable item fields `catalogModuleDefinition` adds with `planning` on versus off (the product's other catalog options held) = 2, so 25 is derived from the definition, never hand-edited.

## Claims
1. Catalog's `planning` option (product only, beside replenishment and extras): item fields **Lead time (days)** (integer, optional, nullable, no default) and **Preferred supplier** (a party record id, text 80, optional, nullable, declared a Party reference in `record-references.ts` as Preferred location is a Location one), materialized as two nullable columns on the item table; the release lineage grows by one entry (TRAIN-3's 4 -> 5), no SQL migration.
2. `query.item_planning_list` (q0 list, 100 a page, `permission.item_read` like `item_get`) selects everything the planner needs of an item: SKU, name, base unit, inventory policy, reorder point, reorder up to, reorder rule, lead time, preferred supplier. It is in the assistant's catalog (AI-COVERAGE row).
3. Current screens are unchanged: no page, form, List, picker, Task or other query selects or names the two fields; `item_get`/`item_list` never carry them. Search key, stated as stored: the supplier's record id (not Preferred location) is a segment of the item search key (`searchable: false` does not stop it), and so is the lead time; the head key is base_unit, name, description, sku + lead time + supplier id. A search matches a segment only when a List selects its column, and none does today. Once BOM-6b selects the supplier, a person must search the supplier's name, not its id (BOM-6b).
4. Written by the item's existing `item_update`; unset or cleared reads as unstated (null), never 0; a fractional lead time is refused and nothing is written.

## Decisions
- "Reorder point" and "reorder quantity" already exist (REPLENISHMENT: Reorder point, Reorder up to; CATALOG-EXTRAS: rule); the planning read selects them, nothing new is added.
- Make-or-buy is not an item field: note §6.1 step 4 and D8 derive it from a live default structure plus a `make` flow (BOM-3a/BOM-5); a stored flag would be a second truth.
- Preferred supplier is a party record id in a text field declared a Party reference (as Preferred location is for Location): a typed relation to Party would add archive behaviour on parties (a visible change). Its existence and supplier role are checked where it is used (BOM-7a).
- Fix round: a first-party `formulaRules` entry ("Lead time cannot be negative.", comparison >= 0 on item create/update) was built and backed out. It compiles, but a first-party release carrying a rule reverses the pinned invariant that the base has none (formula-validation.test.ts asserts it), raises the release floors, and breaks seven tests of other packets (a purchasing-only compile and the fresh-release compile bind a rule to an absent Item; navigation budget; G13 and X9 pins). That is a STOP (d): the orchestrator rules whether the refusal is an in-release rule (re-pinning those tests and the floors) or BOM-6b's planner refusal.
- The planning read is a list, not a second get: Customize's booking class offers an item's one get as its detail read and refused Item with two (`customization-upgrade` red, fixed before freeze); a test pins `item_get` as the item's only detail get.
- The two fields are written through the assistant or `item_update` only until the Planning block (BOM-6b) puts them on a screen; that is the owner's switch.
- Pins re-recorded because the authored app moved: booking-slot v1/v2 chain digests, X9 release root, SECTION-BLOCKS-s1 goldens (only the release root differs: the PO, SO and shipment pages are otherwise byte-identical), reversibility census 218 -> 220 (the two fields' plain edits).
- Local `db/schema.snapshot.json` regeneration differed only in the ordering of two `attest_booking_approval` overloads (local collation); not committed, no migration changed.

## Controls (`test/evidence/BOM-6a.expected-red.json`, all five red and restored locally)
- `bom-6a-screens-unchanged`: lead time added to the item get/list selections -> claim 3 test red.
- `bom-6a-planning-read-permission`: planning read under `tax_code_read` -> claim 2 test red (a wider or other grant).
- `bom-6a-unset-lead-time-not-zero`: lead time given a declared default of 0 -> claim 4 declaration test red.
- `bom-6a-standalone-catalog-has-no-planning-read`: planning read mounted without the option -> standalone test red (it now checks `item_planning_list`).
- `bom-6a-supplier-is-a-party-reference`: supplier dropped from the Party reference list -> reference test red.
- Finding 2 (PostgreSQL step now asserts `MODULE_FIELD_VALUE_INVALID` naming the lead time for 2.5) is a test-only fix: that suite reads the compiled release, so a source mutation cannot reach it; it ran green.

## Gates (local, this sandbox)
- Train-drop fix: typecheck, eslint, prettier green; `regen-shared` nothing to regenerate; `test:unit` 1547/1547; PostgreSQL (sandbox recipe) composed-application-verification 18/18, catalog-planning-fields 1/1. No control changed; no migration, schema snapshots untouched.
- typecheck, eslint, prettier: green. `check:app-release`: green. `check-expected-red` run: 3/3.
- test:unit: 1546/1546 (after unshallowing the clone; a shallow clone fails the `git show <old commit>` tests).
- PostgreSQL `test/postgres/catalog-planning-fields.test.ts` (shard postgres-64, 270 -> 350 s of 480): 1/1, 53-54 s locally (fake-docker recipe).
- Fresh-tenant full-replay snapshot regenerated locally (item: two nullable columns, search key two segments).
- rental-customize-discovery 52/52, limit unchanged: slowest subtest 42.4 s head vs 45.1 s base (same machine, 48/49/50 = 23.5/23.6/42.4 s).
- compiler 235/236 (pinned-Node 22.22.2 vs local 22.23.5), integration 445/448 (three billing byte-for-byte reviews), architecture 364/370 (six matrix lease/container harness tests), agent 100/100, contracts 52/52, `check:demo-release`: each red reproduced on base `5ea65f0fd` in this sandbox (environment).
- `node scripts/regen-shared.mjs`: hygiene, producers, package scripts registered.

## Test it yourself
1. `node --import tsx --test test/unit/catalog-planning-fields.test.ts` -> 4 pass.
2. With PostgreSQL (recipe in the packet prompt / `scripts/dev/fake-docker.sh`):
   `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/catalog-planning-fields.test.ts` -> 1 pass: columns nullable,
   unset reads null, `14` days and a supplier read back on `item_planning_list`, `2.5` refused, cleared reads null, `item_get`/`item_list` lack both.
3. `node test/helpers/expected-red.mjs run --manifest test/evidence/BOM-6a.expected-red.json` -> 3 reds reproduced and restored.
4. Serve the order-entry fixture: the item page, item form, Items List, Stock by item and Buying worklist look exactly as before.

## Filed
- BOM-6b: refuse a negative lead time by name ("Lead time cannot be negative.", BOM-6b's planner or an orchestrator-ruled in-release rule); search by supplier name, not id; the census count 218 -> 220 moves again once the planner reads the two fields (as G15 did).
- BOM-7a: check the preferred supplier is a live supplier party before drafting ("Preferred supplier is not a live supplier.").

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "BOM-6a", "base": "5ea65f0fd7e49eeb23b5e5fc263450df9d069964", "head": "103682b2d7a6a2d057ccfccdddb9a2da26ae583b", "changedPaths": ["apps/web/release/app.authored.json", "apps/web/release/app.compiled.json", "docs/execution/audits/AI-COVERAGE.md", "package.json", "packages/domain/src/app/builder.ts", "packages/domain/src/app/record-references.ts", "packages/domain/src/catalog/definition.ts", "test/architecture/repository-hygiene.test.ts", "test/compiler/reversibility-census.test.ts", "test/evidence/BOM-6a.expected-red.json", "test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json", "test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json", "test/fixtures/section-blocks-s1/golden-renders.json", "test/helpers/composed-application-suite.ts", "test/helpers/reachability-producers.ts", "test/postgres/catalog-planning-fields.test.ts", "test/postgres/fresh-tenant-full-replay-schema.snapshot.json", "test/unit/catalog-planning-fields.test.ts", "test/unit/inventory-definition.test.ts"], "symbols": [{"path": "packages/domain/src/catalog/definition.ts", "name": "catalogModuleDefinition"}, {"path": "packages/domain/src/catalog/definition.ts", "name": "planningQuery"}]}
```
