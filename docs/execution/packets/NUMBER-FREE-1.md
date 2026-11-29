# NUMBER-FREE-1

Status: DESIGN (step 1 only; STOPPED for the Fable read before any build, as the packet's prompt requires).
Branch: packet/NUMBER-FREE-1 from origin/main 1292f2e2. Tip: the commit that adds this record.
Note: docs/design-notes/NUMBER-FREE-1.md.
What it proposes:
- (a) One `readerFloor(family, def)` = max of the registered rungs whose `present(def)` holds. It replaces the four
  hand ladders (projections.ts:393, compiler.ts:2495, release-repository.ts:1424, request-runtime-view-service.ts:1125).
  Admission becomes an exact `floor !== readerFloor` check, and an AST scan refuses nested rung ternaries.
- (b) Keep numbered migrations plus renumber-migrations.mjs (timestamps still need a rename when merge order
  differs from authoring order). Add a `-- replaces: <stem>` replace-chain check that refuses two unmerged
  CREATE OR REPLACE statements of the same object.
- (c) The rollout lands with no new numbers. In-flight packets drop their ladder hunks for one registry line each.
Evidence: none (no code). Ladder monotonicity and the in-flight collisions were checked against the branches.
Review focus (Critical): the stricter runtime-view bottom case; equivalence of per-rung booking/formula presence;
which SQL the replace-chain check cannot see.
Owed before first tenant: the slice-2 surface family and the presence-by-floor allowlist shrunk to zero.
