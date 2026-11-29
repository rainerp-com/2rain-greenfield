# NUMBER-FREE-1: parallel packets that cannot collide on numbers (DESIGN)

Status: DESIGN, 2026-11-29, base `1292f2e2`. Built only after a Fable read. No Fable audit of this was in `reads/`,
so this note is grounded in the code. Evidence: on their merge bases, X20 and X18 both add operation 16/17 and
query 9, G12-s4 adds operation 16/17, and G13 adds operation 17/18 and query 10. All four edit every one of the
four ladder files. X20/X18 add 0084-0085, and G12-s4 adds 0086-0089.

## (a) Reader rungs: derive floors from the registry
Today `reader-rungs.ts` lists the rungs in each family. It has no predicates. Operation and query floors are hand
ladders of nested ternaries in four places: `compiler/src/projections.ts:393` (emits the floor),
`compiler/src/compiler.ts:2495` (checks it), `release-repository.ts:1424` and
`request-runtime-view-service.ts:1125` (re-check stored releases). Each ladder repeats the feature ORDER.
They also differ in inputs and in the bottom case. release-repository reads raw JSON (`hasDocumentTaxes`) and
the compiler the parsed package (`declaresDocumentTaxes`). The runtime view reads document-posting and booking-usage
presence from the stored CATALOG payload, the other three from the declaration. With no feature present, release-repo
refuses a floor `>= 3`, the runtime view `>= 5`, and the compiler has no check.
The ladders are monotone in rung value today (op 16>15>14>12>11>10>8>7>{5,6}>{3,4}>2>1; query 9>8>7>{6,5}>4).
So `max(present rungs)` gives the same result as every ladder. That is what makes the replacement safe.

Design (all in canonical-model, beside the existing tables):
1. Each family table becomes `READER_FLOOR_RULES[family]: readonly { name, rung, present(def) }[]`. There is one
   line per rung, sorted by name. `def` is the parsed `VersionedNormalizedApplicationPackage` and nothing else.
   Raw-JSON sites parse once (release-repository already parses `desiredState` for line totals).
   Value-dependent floors split into one entry per rung: booking → BOOKING_OPERATION (operations present) and
   BOOKING_FULFILMENT (a fulfilment present); formula → LITERAL_VALIDATION and CROSS_FIELD_VALIDATION;
   optional-dependency and booking-usage stay two entries. Today's bare literals become named, registered constants
   with values unchanged: operation 2 (role narrowings) and base 1; agent 2/3/4 (confirmation, saved list layouts,
   metrics). Each family gets a `base`.
2. One function: `readerFloor(family, def) = max(base, ...rules.filter(r => r.present(def)).map(r => r.rung))`.
   `projections.ts` emits it. The three checkers refuse `floor !== readerFloor(family, def)`. This is the
   exact-floor admission check, computed from the same registry. An inflated floor (floor == a rung whose feature is
   undeclared) is refused, and so is an understated one. Refusal CODES stay as they are
   (`COMPILER_PROJECTION_INVARIANT_FAILED`, `integrity`, `malformedProjection`). Before the build changes any
   message, it runs `git grep` on the old text and lists the hits (EVIDENCE COVERAGE).
3. The runtime view's catalog-side presence (`hasDocumentPosting(operation.payload)`, `hasBookingUsage(query.payload)`)
   is no longer a floor input. It becomes a separate "catalog agrees with declaration" refusal, the same way
   `openItemPostingCatalogMatches` works. The floor then has one source.
4. Behaviour change for review: the bottom case becomes exact everywhere. A stored release whose floor sits above
   its declared features now refuses in the runtime view (it used to pass between 3 and 4). Pre-tenant
   (ADR-0066), that means a re-baseline, not a migration.
5. Surface family: `projections.ts:1524` already uses `Math.max` over about 40 features, so it is not a ladder.
   Its presence checks in release-repository (`surfaceFloor === X_READER`, lines 699-820) move to the same rules
   in slice 2. Slice 1 is operation + query + agent, which is where every collision tonight happened.

Tests (extend `test/unit/reader-rung-registry.test.ts`, plus one architecture scan):
- Existing refusals stay (unregistered constant, rung in two families, duplicate rung in a family, family
  disagreeing with renumber-rungs). New: every entry has a `present`; `base < min(rung)`.
- New, one-off equivalence check (the build runs it before deleting the ladders): for every fixture package in the
  repository, the old ladder and `readerFloor` agree.
- New architecture scan `test/architecture/no-hand-floor-ladder.test.ts` (TypeScript AST, not a regex, because
  chains are multi-line). Outside `reader-rungs.ts` it refuses (i) a conditional whose branch or comparison is a rung
  constant AND whose alternate is another conditional naming one (a nested `? *_READER :` ladder), and (ii)
  `floor ===/!== *_READER` as a presence test (bug class 2). Current (ii) users (board-admission, billing-quote,
  `consumesDisplays`, `earlyFormula`) go on a PINNED allowlist that may only shrink.

Adding a rung: one constant `export const X_READER = <family top + 1>;` in the feature's module, and one registry
line `{ name: 'X_READER', rung: X_READER, present: declaresX }`. No ladder, maximum or checker is edited.
Two parallel packets that both take top + 1: after `git merge origin/main` the registry test fails loudly on the
duplicate rung; the second packet runs `node scripts/renumber-rungs.mjs`, which rewrites only its constant line. Its
registry line references the constant, so nothing else moves. Conflicts in `reader-rungs.ts` are at worst on
adjacent sorted lines: keep both.
`preflight.mjs` runs `renumber-rungs.mjs --check` against origin/main, so the clash shows up before the train.

## (b) Migrations: keep numbers + `renumber-migrations.mjs`; add a same-object check
Timestamp names (`20261129T1723_x.sql` after 0086) are rejected:
- They do not remove the hard case. If A (T1) merges after B (T2 > T1), A sorts before B. Any database that
  already applied B then hits the runner's `migration order drift at position N` refusal
  (`migrations.ts:311`). So a merge must still rename A to sort last, which is the same renumber, done later and
  with two naming eras.
- `loadMigrations` enforces `NNNN_` names and contiguity (pinned by `migrations.test.ts:374`), so both would need
  weakening, and `schema_migrations.name` would change shape.
- Snapshots, census keys and expected-red manifests naming stems gain no stability. The live-target gate
  (CONTROL-ROT-2, `test/architecture/expected-red-live-target.test.ts`) orders by file name either way, and
  deterministic replay works the same under both schemes.
Numbers stay contiguous and replay is identical on every machine. `renumber-migrations.mjs` already rewrites every
exact stem (manifests, tests, pin) and names the snapshots to regenerate.
What actually breaks trains is semantic: two packets that both CREATE OR REPLACE the same function. Under ANY
naming, the later file silently wins and drops the earlier body, and the expected-red controls on the earlier body
go dead. The fix is to detect it:
- `test/architecture/migration-replace-chain.test.ts` reuses CONTROL-ROT-2's `splitStatements` and statement
  classifier (function name + argument types, trigger, policy, view, constraint, index).
- Every statement that redefines or drops an object an EARLIER migration defined must carry
  `-- replaces: <stem of the immediately previous live definition>`. The test computes that stem and refuses a
  missing or stale header.
- If A and B both replace `f` from 0080 and A merges first, B's header still says 0080 while the live previous
  definition is now A's file: the test fails loudly, and B merges A's body into its own and updates the header.
- `renumber-migrations.mjs` rewrites stems in these headers like any other stem. Existing migrations get headers
  in the build, generated by the classifier.
Also: `preflight.mjs` runs `renumber-migrations.mjs --check`, and the train runs both renumber scripts after every
merge before CI.

## (c) Rollout without breaking in-flight packets
1. The build lands as ONE packet with no new rung or migration (headers + registry predicates only). Rung values
   are unchanged, and the equivalence check proves the floors are unchanged.
2. In-flight packets (X20, X18, G12-s4, G13, X4C, G4-s2; G4-s2 touches none of these files) merge main as usual:
   - Ladder hunks conflict with the deleted ladders. Resolution: drop the hunk and add one registry line per new
     rung, with the packet's own predicate.
   - Then run both renumber scripts and add `-- replaces:` headers where asked. The scan fails a kept ladder.
3. The pinned allowlist and the surface slice (a.5) follow as slice 2, after the in-flight trains drain.
Open for the Fable read: is the stricter runtime-view bottom case (a.4) acceptable? Is splitting booking and
formula presence per rung equivalent for every stored release? DO-block and dynamic SQL are invisible to the
replace-chain header; pin them like CONTROL-ROT-2's unclassified list?
