# MERGE-TOOLING-1 — a shared-file merge conflict becomes one command

Status: BUILT
CI tier: pending full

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
- Local: typecheck, `tsc -p tsconfig.build.json --noEmit`, eslint, prettier, test:unit, test:architecture.

## Decisions
- Registries whose rows are content (the tenant manifest's `tables`, a producer's file order) keep both sides by hand; only counts and lists derivable from the tree are regenerated.
- A tree without the rung ladder (a fixture) skips `renumber-rungs`.
- The other counters `remerge-counters.mjs` merges (module-press-law, surface grammar, activation classifications) are left to it: deriving them needs the compiler, not a file read.

## Test it yourself
1. `node scripts/regen-shared.mjs --check` -> "every derived shared value is current".
2. In package.json swap `test/unit/apply-split-digests.test.ts` and `test/unit/billing-binding-customize.test.ts`; `--check` exits 1 naming `package.json (package-scripts)`; `node scripts/regen-shared.mjs` puts them back; `git diff` is empty.
3. `node --import tsx --test test/unit/regen-shared.test.ts` (about 5 s).
