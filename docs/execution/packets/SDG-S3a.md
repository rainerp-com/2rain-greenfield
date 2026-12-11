# SDG-S3a — "Mine" without a column: a saved view shows each person their own rows even when the link is not a column

Status: AMENDED (built; full CI rides an integration train; review owed)
CI tier: full (pending)

Build lane, 2026-12-11, `packet/SDG-S3a` cut from `origin/main` `aae9fe1a0`. Design: `SERVICE-DIST-GAPS.md` §3 "S3a" and amendment
A5 on `packet/SERVICE-DIST-GAPS-DESIGN`. **Tier Critical** (a list read; company isolation): silent harm = a row of another person
or company shown under "mine". No §4 Critical pathspec touched. No migration, no new rung (rung 94 is judged from more inputs).
Stops taken: none. No PR.

**For a shop owner:** "My jobs" works even when the Technician column is hidden or the list is already full (16 columns). The
"Show only mine" picker offers every worker link of the record type. Hiding the column is allowed; archiving the link while a
view filters on it is not.

## What "reader floor" means here (read before the change)
The surface manifest's `requiredRuntimeCapability.minimumVersion` is the max of per-feature rungs (`compiler/src/projections.ts`).
A viewer operand on a LINK needs `LIST_FILTER_SURFACE_READER` (94); `listNeedsListFilterReader` decided that from the link's
relation COLUMN, and the release repository (`release-repository.ts`, `LIST_FILTER_READER_MISMATCH`) asks the same question of
the stored bytes. Without the column a 'mine' link view would compile at 84 (viewer filters), where an older reader compares the
operand as a literal. The runtime read never depended on the column (`module-runtime-interpreter.ts` resolves the link from the
pinned storage relations, `authorizeSharedListFields` exempts it, the web sends `declaredViewerFilters` from the view alone).

## Claims
1. The floor is judged from the view's filter: `listNeedsListFilterReader(list, linkIds)` (new required argument; `declaredLinkIds`
   = every relation the package declares) in the compiler AND the release repository; a hidden-column 'mine' release compiles at
   94 like the shown one and activates (no floor disagreement). Older releases: unchanged bytes (that shape was refused before).
2. Remove-column guard -> remove-link guard: `arrangeLayout` may hide the link column; the canonical List rule
   (`surface-list.ts` `filterable`) replaces "a viewer-bound link is a column of the List" with "stays an active reference link
   while a view filters on it" (archived or removed link refused). `saveListView` (also the upgrade replay) refuses an archived
   link: "Technician is archived. 'Mine' needs a link that is in use." The worker-link rule is unchanged.
3. Runtime (verified, unchanged): with the column hidden, "My jobs" lists only rows whose Technician link is the person looking,
   in the company read; another technician's job and another company's job are absent; a relink follows the person (PostgreSQL).
4. Form + drafter: `customizationTargets().lists[].savedView.mine` lists every active to-one worker link of the type, column or
   not, named by `linkLabel` (column/record-field label, else from the id); the change summary names the link the same way.

## Decisions
- No Customize patch removes or archives a link (apply/link.ts only adds); the guard sits where every path passes: the canonical
  List rule, plus the plain sentence at `saveListView` for a base (first-party upgrade) whose link is archived.
- Old pinning tests updated honestly: "Keep the link column used by…" (W4) now asserts the hide applies and the view still
  filters; the canonical "must be a column" assertion now asserts the archive/remove refusal. Two LIST-FILTERS-1 controls
  re-pointed at the new text (`list-filters-floor-unchanged`, `-standard-link`); both reproduce red.
- PostgreSQL scene added to `link-set-later.test.ts` (shard 76, 300 -> 360 s; its own fresh world on the same container).
- Assistant (A20): read only and unchanged; a viewer-bound view is not in the agent catalog (`agentListPresets`).

## Controls (`test/evidence/SDG-S3a.expected-red.json`)
- `s3a-c1-floor-from-filter` -> claim 1 (unit: hidden-column floor = shown; filter-only link lifts the rung).
- `s3a-c2-remove-link-guard` -> claim 2 (unit: archiving the filtered link refused by the canonical rule).
- `s3a-c3-mine-predicate` -> claim 3 (PostgreSQL: another technician's/company's job under "mine").
- `s3a-c4-release-floor` -> claim 1 at activation (PostgreSQL: without the filter link the repository refuses the release, which
  never activates; the scene names it "S3a-C4").

## Gates (local, honest)
Node 22.23.5 (repo pins 22.22.2). `typecheck`, eslint and prettier on changed files clean. `test:unit` 1417/1417 (includes
`rental-customize-discovery`, unchanged 90 s limit). Expected-red: 4/4 S3a entries `MUTATION_RED` and restored (C3, C4 on the
sandbox PostgreSQL recipe), plus the 2 re-pointed LIST-FILTERS-1 entries; `validate` OK (1870 entries). Architecture
reachability/hygiene: only the known no-docker matrix-lock failure. PostgreSQL scene passes locally (~2 min alone). Full CI: none.

Discovery steps flipped (recorded, tests not on main): H15 (handyman `CUSTOMIZE_LIST_VIEW_INVALID … column first` -> accepted,
compiles), L34 (logistics, same); H15b re-pointed to assert the 16-column list still filters.

## Test it yourself
1. `node --import tsx --test --test-name-pattern="SDG-S3a|LIST-FILTERS" test/unit/customization.test.ts` (~1 min): 8 pass, among
   them "a 'mine' view without its link column saves, compiles at the same reader floor".
2. With Docker or the sandbox recipe: `node --import tsx --test --test-name-pattern=SDG-S3a test/postgres/link-set-later.test.ts`
   (~2 min): one scene passes — Technician A sees exactly A's two jobs, then B's after a relink, and the second company's job only there.
3. In the app: Customize -> Job list -> Arrange, hide Technician; Save a view -> tick "Only records where Technician is the person
   looking" -> Draft: the draft is accepted and reads "Filter: Technician is the person looking".

## Filed
- Arrange cannot bring a hidden link column back (`availableColumns` lists fields only); pre-existing, unchanged here.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SDG-S3a","base":"aae9fe1a0a0672ab15b5ce8ef6e9083a921346d9","head":"93aa7b750b648ed7a1d25d2d0c4e9e9cc7a86652","changedPaths":["docs/execution/packets/SDG-S3a.md","packages/canonical-model/src/index.ts","packages/canonical-model/src/surface-list.ts","packages/compiler/src/projections.ts","packages/customization/src/apply.ts","packages/customization/src/apply/list-view.ts","packages/customization/src/apply/shared.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/postgres-provider/src/release-repository.ts","test/evidence/LIST-FILTERS-1.expected-red.json","test/evidence/SDG-S3a.expected-red.json","test/postgres/link-set-later.test.ts","test/unit/customization.test.ts"],"symbols":[{"path":"packages/canonical-model/src/surface-list.ts","name":"listNeedsListFilterReader"},{"path":"packages/canonical-model/src/surface-list.ts","name":"declaredLinkIds"},{"path":"packages/customization/src/apply/shared.ts","name":"linkLabel"}]}
```
