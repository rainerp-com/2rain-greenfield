# MERGE-TOOLING-1 — a shared-file merge conflict becomes one command

Status: FIX ROUND 1 (local green; CI not yet run)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48485037428

Branch `packet/MERGE-TOOLING-1` from origin/main 506750fd6. Tooling only: no product code, no migration, no rung. Owner request 2026-12-10 (~15 parallel lanes collide on the same derived files).

## Claims
1. `node scripts/regen-shared.mjs` recomputes from the tree, in each file's exact existing format: `repository-hygiene.test.ts` `expectedFiles` (sorted glob per suite), `reachability-producers.ts` literal argv lists (existing order kept, vanished files dropped, discovered files appended sorted), `package.json` test script file lists (= producer argv, in order, every other byte kept), `CLASSIFIED` (the gate's own `analyse` over this tree), `expectedTableCount` (= `tables.length`). On main it is a no-op.
2. `--after-merge origin/main` runs `renumber-migrations` (new migrations follow main's last contiguous number; files and every exact reference) and `renumber-rungs`, then claim 1. Schema snapshots do not name migrations; when a migration changed it prints the evidence.yml command (they need PostgreSQL).
3. `--check` writes nothing and exits 1 naming each stale file; CI quality runs it after formatting. No architecture test was changed or weakened (hygiene 248, producer order, reachability all unchanged).
4. AGENTS.md §5 gains "Resolving shared-file conflicts" (delete-to-add: the §2 narrative, the stale §8 WSL line and the §3/§10 parentheticals shortened; the file is 3 bytes shorter).

## Controls (`test/evidence/MERGE-TOOLING-1.expected-red.json`)
`regen-shared-misordered-unit-list` swaps the first two `test:unit` files in package.json -> "the committed tree is what regen-shared generates" reds `shared derived values are stale`. The fixture twin (unit test "expected-red control") shows `--check` exit 1 on a hand-misordered list and the regenerate restoring it.

## Gates
- Unit (`test/unit/regen-shared.test.ts`, 9): each generator on a fixture tree; `--check` green on a current tree; the misordered-list red; a branch with two new migrations (0002, 0003) behind a main that gained 0002 renumbered to 0003/0004 with its expected-red reference and CLASSIFIED following; the committed tree is current.
- Local: typecheck, `tsc -p tsconfig.build.json --noEmit`, eslint, prettier; the control reproduced and restored (`check-expected-red.sh --run`); regen-shared unit 9/9 and `--check` on Node 22.22.2; hygiene, reachability, ci-tiers, renumber and live-target architecture files green. The full architecture suite's ephemeral-PostgreSQL tests need Docker, which this sandbox lacks; the matrix-lock timing test failed on untouched main too, because of lock contention.
- Full CI on 6b9135fd2 (line 4) succeeded. The first run caught a Node 22.22.2 tsx import shape (fixed in 6b9135fd2). An earlier run on 6b9135fd2 (48465154176) failed one composed browser journey on a 600 s timeout. A re-run of the failed jobs passed it, but reachability then rejected the evidence the partial re-run left stale, so a fresh full dispatch was run.

## Decisions
- Registries whose rows are content (the tenant manifest's `tables`, a producer's file order) keep both sides by hand; only counts and lists derivable from the tree are regenerated.
- A tree without the rung ladder (a fixture) skips `renumber-rungs`.
- The other counters `remerge-counters.mjs` merges (module-press-law, surface grammar, activation classifications) are left to it: deriving them needs the compiler, not a file read.

## Fix round 1
Review verdict FIX 1 (gate weakening) and nine gaps, merged origin/main (931bf915) first.
- FIX 1: regenerate computes every value in memory first and lists each path it would drop (hygiene `expectedFiles`, producer argv, `package.json` test files) and each count it would lower (`CLASSIFIED`, `expectedTableCount`: old -> new). Plain regen and `--after-merge` REFUSE (exit 3, nothing written; `--after-merge` checks before it renumbers) unless `--accept-removals`. Additions and increases stay automatic; `--check` only reports.
- Gap 2: the `--check` stale-tree test snapshots all five files and asserts byte identity.
- Gap 3: `expected-red-live-target.test.ts` exports `repositoryClassified()`; `computeClassified` calls it instead of re-implementing the loader.
- Gaps 4-6: tests for strict-mode `--after-merge` (exit 3, no rename, no regeneration), `--check` with `--after-merge` (exit 3), `--after-merge` mid-merge (MERGE_HEAD) through the entry point, and `regenPackage`'s "not one contiguous run" throw.
- Gap 7: the hygiene "CI runs every scaffold gate" list now requires `node scripts/regen-shared.mjs --check`.
- Gap 8: AGENTS.md §8 keeps the WSL clock clause; §5 names `renumber-migrations` and `renumber-rungs` and the `--accept-removals` flag.
- Gap 9: `rewriteExact` rewrites the `original` of a control on a rewritten non-migration file, or emits a `check by hand` line (both renumber scripts print it).
- Local: typecheck, build typecheck, eslint, prettier, regen-shared unit 18/18, `--check`.

## Test it yourself
1. `node scripts/regen-shared.mjs --check` -> "every derived shared value is current".
2. In package.json swap `test/unit/apply-split-digests.test.ts` and `test/unit/billing-binding-customize.test.ts`; `--check` exits 1 naming `package.json (package-scripts)`; `node scripts/regen-shared.mjs` puts them back; `git diff` is empty.
3. `node --import tsx --test test/unit/regen-shared.test.ts` (about 5 s).
