VERDICT: FIX

Packet BOM-3a, head e4b71fc63 (origin/packet/BOM-3a), diff against 5ea65f0fd (merge-base; TRAIN-3 is now ecbee4cc0).
Static read only: no PostgreSQL test, tsc or expected-red control was run (one tiny node:test experiment confirmed how the
expected-red reporter classifies subtest kills).

1. packages/postgres-provider/src/structure-read.ts:246-251, :285, :425-472 — a root list that is archived, in another
   company or missing explodes to "no lines" instead of refusing (I6).
   - Wrong: the first hop joins the root with `archived IS NULL` and `company = $1`. When the root itself fails that,
     `walk` returns zero rows and `explodeStructure` / `structureComponents` return `[]`, the same answer as an empty list.
     Only sub-lists refuse `STRUCTURE_UNAVAILABLE`.
   - Example: Frame is archived (or the caller passes company B for a company A list). `explodeStructure(...)` -> `[]`.
     BOM-4's deep fill then fills nothing and BOM-6b plans a make with no components: a silent under-buy.
   - Fix: before the walk, require exactly one live root in the company, else refuse `STRUCTURE_UNAVAILABLE` by name; add a
     test (archived root, wrong-company root) and one expected-red.

2. apps/web/src/customize-screen.ts:1318-1340, :1784-1794 and packages/customization/src/apply/structure.ts:165-166 — a
   structure built with the form has no item-loop guard, and it cannot be added later.
   - Wrong: the form sends child, quantity, batch, item only. No `makes` (nor `explode`, `isDefault`). The guard's item
     edges need both `item` and `makes` (structure-guard.ts:75-83, structure-read.ts:149-159). A second
     `declareStructure` is refused "Change that setting instead", and no member changes one.
   - Example: follow "Test it yourself" step 2. Later give the list a "Makes item" link. Frame build holds item Sub-frame;
     Sub-frame build holds item Frame: accepted, no refusal (H1, claim 3's last case), and planning can never use `makes`.
   - Fix: offer "This list makes (item)" (header links to Item) and "Build inside" in the form; let a re-declare replace
     the binding on the same create. Test the form-built member with `makes`.

3. packages/postgres-provider/src/structure-guard.ts:184-204 — the "Makes item set later" writer has no test and no control.
   - Wrong: LINK-SET-LATER is allowed on a header link (compiler/src/conformance.ts:2536-2556 refuses line sources only),
     so setting what a list makes after its lines exist is a reachable edge writer for the item loop. The branch is
     written but nothing exercises it. Amendment 9 asks one test per writer; the tests cover one create operation under
     four channel labels, line fill, line restore and list restore. Docgen lines, record template and form fill are
     argued ("all create through the lines' create"), not tested. The update and line set-relation branches (:113-121) are unreachable.
   - Example: mutate :188 to compare against `binding.child`: every test stays green while a list set to make an item
     its own parts need is accepted.
   - Fix: add a set-later operation for "Makes item" to the fixture; test "setting Makes item closes a loop -> refused by
     name" and the self case; add an expected-red on that branch. Say in the record which writers are argued, not tested.

4. docs/execution/packets/BOM-3a.md:38 (D21 "existing rows: none") — loops stored before the structure is declared are not looked at.
   - Wrong: the link and lines exist and are usable from "Test it yourself" step 1; the structure is declared in step 2.
     Nothing checks stored rows at apply or activation, so I4 ("no cycle is ever stored") starts false for such a tenant.
   - Example: between steps 1 and 2 enter Frame -> Sub-frame and Sub-frame -> Frame. Both stay live after activation;
     the write guard never revisits them; every explosion of either refuses on read (correct), and the planner must not assume acyclic.
   - Fix: record it truthfully in D21, and either report existing loops when the member is activated or say in the
     preview sentence that existing loops are refused on open until a line is removed.

5. test/postgres/structure.test.ts — three of claim 7's refusals have no deterministic test.
   - Wrong: "more than 5 000 rows" is asserted only if a random 12-node graph happens to exceed it (:514-520); "makes <= 0"
     (`STRUCTURE_BATCH`) and "a line without a quantity" (`STRUCTURE_QUANTITY`) are never asserted (structure-read.ts:346-393).
   - Example: delete the `unmade` check: all tests pass and a zero "makes" divides by zero in `roundedDecimal` (a thrown
     Error, announced) instead of the named refusal.
   - Fix: three plain tests (a wide list over the cap seeded in SQL, makes 0, a null quantity). No control owed (I5).

6. docs/execution/packets/BOM-3a.md:62 and test/postgres/structure-writers.test.ts:1 — the record's shard numbers are not the file's.
   - Wrong: the record says `structure-writers` estimate 90 s, shard 390/480; the file tag says 150 s, so postgres-57 is 450/480.
   - Example: with BOM-1/BOM-2 on the train postgres-57 is 300 + 150 + 150 = 600 s and postgres-64 is 270 + 150 + 200 = 620 s,
     both over 480 s. Rung 109 is also BOM-2's.
   - Fix: correct the record; re-tag the two new files to shards with room before the train; renumber the rung at merge.

7. test/evidence/BOM-3a.expected-red.json:19, :37, :55, :73, :91, :109, :127, :132, :150 — every kill reason is a catch-all.
   - Wrong: patterns such as `Expected values|strictEqual|succeeded`, `...|7`, `...|read` match any equality failure (or
     any message containing "7"). The kill is tied to the right subtest, but not to the assertion, so a wrong-reason red
     inside it (the packet already hit one: the untyped `$1` in the company-hop control) would be certified.
   - Example: under `bom3a-line-restore-unchecked`, a failure of the earlier `w.succeeded(archive)` in the same subtest
     matches `Expected values|strictEqual` just as well as the real refusal assertion.
   - Fix: give each guarding assertion its own message and declare that message (as BOM-2 does).

8. packages/postgres-provider/src/structure-guard.ts:221-240 and structure-read.ts:167, :176, :248 — filed, announces itself as slowness.
   - Wrong: the advisory key is taken for every write to a line of the type (also a quantity edit that adds no edge) and
     held to commit, and the path and walk joins compare `id::text`, which no index serves: one scan of the lines table
     per level while the company-wide key is held.
   - Fix: take the key only when `edgesOf` could return an edge (create with a child or item, restore, set-later); join on uuid.

Checked and sound by reading
- Single write path: `module-runtime-interpreter.ts` is the only writer of module tables besides the materializer; both
  `prepareMutation` call sites (main path, line fill, seeded lines) reach the guard before anything is written. Updates
  carry no relation inputs (compiler/src/projections.ts:3653-3662), so a link changes only at create, set-later or restore.
- Cycle logic: key first, READ COMMITTED asserted, reachability by set-union recursion (terminates on stored loops), an
  archived list blocks traversal and its restore is checked with itself counted live; restore of a line uses stored links.
- Explosion arithmetic: numerators and denominators multiplied as exact numerics in SQL, divided once in BigInt, rounded
  once half away from zero to places + 4; no float. Every hop pinned to tenant, environment, the passed company and live rows.
- Release check, gateway check and rung floor match claims 1-2; no migration, no Critical path; changed paths match the record-claim block.
- Controls: all 8 mutations read as real reds of the named subtest (lock, two restores, item loop, company hop, archived hop, line fill, rung).

For the owner
The rule "a list can never contain itself" works for the cases tested, and the multiplied quantities are exact. Three gaps
to close first: opening an archived list answers "no parts" instead of refusing; the setup form cannot say which item a list
makes, so two items whose lists name each other are not caught for a form-built setup; and "set what this list makes later" is unchecked by any test.
None of this touches money or stock yet, but the planner and deep fill that build on it would under-buy silently.

## Orchestrator ruling (2026-12-11)
FIX: all eight findings (8 is filed, not fixed). (1) Blocking: exploding an archived, other-company or missing root list refuses (I6), never returns []; test and control. (2) The Customize form can set `makes` and a declared structure can change, through the generic blocks, so every structure gets the item-loop guard. (3) Test and control for every edge writer, including makes-set-later. (4) Check for loops at activation as well, and correct D21. (5) Deterministic tests for the three refusals. (6) Never raise the 480 s limit: split shards; correct the estimate; take a rung after BOM-2's. (7) Kill patterns name the exact assertion message. Merge packet/BOM-2's tip when it moves, never rebase. Reviewer: Fable 5.2.
