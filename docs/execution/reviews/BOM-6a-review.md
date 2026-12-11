VERDICT: FIX

FINDINGS

1. [Low, one line, proven] The "standalone Catalog mounts neither" test checks a query name that does not exist.
   Where: test/unit/catalog-planning-fields.test.ts:119 asserts `!plain.includes('item_planning_get')`; the query is
   `item_planning_list` (packages/domain/src/catalog/definition.ts:1081; renamed in 5528583ec).
   Failing example (run in scratch): mount `query.item_planning_list` selecting only the SKU on the standalone
   catalog (planning off) -> the test stays green, 1/1. So "product only" (claim 1) is not pinned for the read itself;
   only the two field ids are.
   Fix: assert `!plain.includes('item_planning_list')`.

2. [Low] The fractional-lead-time check accepts any failure as the refusal.
   Where: test/postgres/catalog-planning-fields.test.ts:166-178. `.catch((error) => error)` followed by "not
   succeeded" passes for a stale revision, a permission refusal or a thrown harness error just as well as for the
   integer refusal (packages/postgres-provider/src/module-runtime-interpreter.ts:13610-13613).
   Failing example: break `update()` so it sends a stale expectedRevision -> the step still passes, and the row
   still reads 14, although no fractional value was ever judged.
   Fix: assert the refusal's outcome and code and that it names item_lead_time_days; keep the stored-row check at :178.

3. [Low, record wording + one decision] The supplier's record id entered the item search key; "as Preferred location is" is not true of storage.
   Where: packages/domain/src/catalog/definition.ts:411-422; packages/compiler/src/storage.ts:946-952 and :4243-4279
   (a field is a record reference for search only when a surface or operation names it with a `reference`, or it is a
   pinned inventory reference); packages/compiler/src/search-profile.ts:64 and :113-139 (grow-only);
   test/postgres/fresh-tenant-full-replay-schema.snapshot.json:7619-7650; record claim 3 and Decision line 17.
   What is wrong: decoding the storage target in apps/web/release/app.compiled.json, the base item key is base_unit,
   name, description, sku (preferred location is not in it); the head key adds item_lead_time_days and
   item_preferred_supplier_id. `searchable: false` does not stop it (deriveSearchSegments never reads that flag).
   The segment is carried forward from the previous storage target (storage.ts:693-698, :919-921), so adding a
   reference in BOM-6b will not drop it.
   Example: supplier id 7c3dbeef-...; once a List selects the column, a search for "beef" returns that item.
   Severity is low because this is not new behaviour: a selected id column without a segment is matched as raw text
   by the older per-row fold as well (module-runtime-interpreter.ts:10436-10453, :11318-11346), so Preferred
   location already behaves this way on the Items List (read from the code, not run). No current screen selects the supplier.
   Fix: either mark the field a record reference for the search profile now (key grows by one segment, re-record
   the lineage entry and snapshot), or keep it and correct the record: state that the id is a key segment, that
   Preferred location is not, and hand "search the supplier's name, not its id" to BOM-6b. Cheaper now than later.

4. [Low, needs a recorded ruling, not code] Preferred supplier departs from the design note and is unchecked.
   Where: docs/design-notes/BOM-PLANNING.md:377 says "preferred supplier (link to Party)"; the packet ships plain text
   (definition.ts:411-422) by its own Decision (record line 17). Any text up to 80 characters is stored: the
   PostgreSQL test itself stores a customer's id (test/postgres/catalog-planning-fields.test.ts:150), and "banana"
   or an archived party would be stored too. The record hands the check to BOM-7a, but its "Filed" line files it
   under BOM-6b. A negative lead time ("-5") is also stored (handed to BOM-6b); the Decision's premise "the grammar
   has no integer bounds" is true of the field type only: the package grammar has formula validation rules with
   ordered comparisons and integer literals (packages/canonical-model/src/schemas.ts:3336-3337, :3380-3384), unused
   by first-party modules so far.
   Fix: the orchestrator rules on text-id versus declared link and writes it into the BOM-6b and BOM-7a prompts with
   two named refusals ("lead time cannot be negative", "preferred supplier is not a live supplier"); correct the
   Filed line so each handoff names one packet. Also hand to BOM-6b: the census counts both fields as record-only
   edits (test/compiler/reversibility-census.test.ts:428-430, 218 -> 220); once the planner reads them their reach
   is no longer the record alone, so BOM-6b moves the count as G15 did.

WHAT I CHECKED AND HOW
- Reviewed: origin/packet/BOM-6a 52bf265c3 (record-claim head 103682b2d + the record commit) against origin/packet/TRAIN-3 5ea65f0fd.
- Read: AGENTS.md, docs/execution/packets/BOM-6a.md, docs/design-notes/BOM-PLANNING.md (§6.1, §8 row BOM-6, D13), the design read with amendments 1-24 and the orchestrator ruling (packet/BOM-PLANNING-DESIGN eaeeffec6), and the full diff.
- Money arithmetic: not applicable, the packet adds no amount, rounding or remainder.
- Replayed in a scratch archive with node directly: test/unit/catalog-planning-fields.test.ts 4/4; the three
  expected-red controls each red with their declared message and restore (originals occur exactly once).
- Static: SECTION-BLOCKS-s1 goldens differ from base only in the release hash; test:unit list order equals the
  reachability producers' order (127 = 127); shard postgres-64 is 270 + 80 = 350 s of 480 with tag and estimate
  (amendment 3); release lineage is 4 -> 5 entries; the authored app names each new field exactly twice; the item
  has no outgoing relation and already had other plain lists (item_stock_list, item_buying_list), so a third plain
  list does not create the two-gets problem; import fields are declared per Task, so the import screen does not gain them.
- Claim 3's search sentence holds for today's screens: the predicate confines matches to segments of columns the
  query selects (search-key-predicate.ts:38-47, interpreter :10436-10463), and item_get/item_list do not select them.
- Controls: AGENTS.md asks for controls on silent-harm claims only; the three present cover them. "Whole days" has
  a unit and a PostgreSQL test without a control, acceptable once finding 2 is fixed; "product only" is finding 1.
- Not re-run here: the PostgreSQL test, typecheck, and the full unit/compiler/integration/architecture suites (the
  shared checkout's installed modules are for another tree: zod 4.1.12 against 4.6.6). The record's base-reproduced
  reds are plausible but unconfirmed; full CI is still pending on the train as the record states.
- Scope: nothing beyond the packet. No migration, no rung, no screen file touched.

FOR THE OWNER
The two new item fields work and no current screen changes; the fixes are small: one test checks a name that no longer exists, and one accepts any failure as the right refusal.
Decide now whether the supplier's internal code should stay out of item search (cheaper before merge), and write the "is this really a supplier / is the lead time negative" checks into the next two packets' instructions.

## Orchestrator ruling (2026-12-11)
FIX (small): findings 1-3 as written. (4) Follow the design: Preferred supplier is a link to Party, not free text; negative lead time is refused with a named refusal; the record's Filed line names what BOM-6b/7a take over. Reviewer: Fable 5.2.

## Orchestrator ruling on the fix-round STOP (2026-12-11)
Finding 4 is accepted as deferred. A negative lead time can be stored, but nothing reads it until BOM-6b's planner, and BOM-6b refuses it by name ("Lead time cannot be negative."). The refusal is a BOM-6b claim with a test and a control. A generic minimum on integer fields, if one exists, is preferred over a one-off check. Status: AMENDED.
