# BUILD-MODE-2 — a packet never has to know which migration number or reader rung it gets

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46222396084

Status: **BUILT**. Gate packet (Critical for review: it changes how numbers are assigned, never what a release, reader or database may do). Branch `packet/BUILD-MODE-2` from `origin/main` d53d55e38. Tip (executable): 6e1d53dae5537cf5d606dcc43d996a54577e1048. No migration, no production package code touched (only `packages/dev-tooling` gains a switch name). No stop taken. Design: `docs/design-notes/BUILD-MODE-2.md`.

## Claims
1. `scripts/renumber-migrations.mjs` renames a branch's new migrations to main's count + 1, + 2, ..., and rewrites every exact stem (`0080_slug`) in every text file in one pass. It lists bare numbers and names the snapshots to regenerate.
2. `scripts/renumber-rungs.mjs` moves new `*_READER`/`*_FLOOR` constants in `packages/canonical-model/src` that collide with or sit at or below their family's top on main. They move above that top, in order, and constants sharing a value keep sharing it. The declaration is rewritten everywhere, including expected-red `original`s.
3. The runtime's literal surface maximum is raised only to a rung the packet tip itself claimed to read, and is never lowered.
4. A migration or rung that reached main is never renamed, edited or renumbered. The script refuses (exit 3) and writes nothing.
5. Strict mode (switch `mergeTimeRenumbering` off, `enabled: false`, no `build-mode.json`, or `NORTH_STAR_BUILD_MODE=off`) makes both scripts refuse with exit 2 before any read. No existing gate reads the new switch.
6. Both scripts are idempotent: a second run is a no-op.

## Decisions
- **B2, not B1.** Production code identifies a feature by the exact value of its rung:
  - `release-repository.ts`, `request-runtime-view-service.ts` and `compiler.ts` check `operationFloor !== X`;
  - `board-admission.ts` checks `floor === BOARD_READER`;
  - `billing-quote.ts` checks `minimumVersion < BILLING_ROLE_SOURCE_READER`.

  With a shared rung, a reader would serve a release whose feature it cannot read.
- **Family by name suffix.** The one base exception (`BOOKING_FULFILMENT_READER` → operation) is listed in the script. A new plain `_READER` counts as surface only inside the surface range; otherwise the script refuses. Choosing a family is never a guess.
- **The integrator runs the scripts, not preflight.** Preflight runs before `git merge origin/main`, when the collision is not yet in the tree. The step is in git-workflow, Integration step 1.
- **Doctrine edits.** AGENTS.md §3 now says numbers renumber at merge, with −2 net chars (delete-to-add). In git-workflow, the stale "two lanes" clauses are deleted for the new step.

## Controls (`test/evidence/BUILD-MODE-2.expected-red.json`)
- `bm2-runtime-max-unclaimed` → claim 3
- `bm2-base-migration-edited` → claim 4 (migrations)
- `bm2-base-rung-renumbered` → claim 4 (rungs)
- `bm2-strict-untouched` → claim 5

All four were killed locally by hand mutation, each with its expected message.

## Gates
- Evidence: https://github.com/rainerp-com/2rain-greenfield/actions/runs/46216410092 (ref 6e1d53d): **success** — all four controls reproduced the declared red, then the restored green.
- Preflight: 13/14 green. `lock-observability` is red only because the container runs as root, so an "unwritable" lease file is writable. That is environmental.
- `check:language-coverage` PASS. Unit: `test/architecture/renumber.test.ts` 7/7, `build-mode.test.ts` green.
- Architecture glob: green except environmental reds, each reproduced the same way on untouched `origin/main`:
  - no Docker: `dependency-boundaries` ephemeral-PostgreSQL cases, `tenant-completeness`, the matrix lock tests;
  - root user: the lease tests.

  The one real red, the test inventory pin in `repository-hygiene.test.ts`, is fixed.

## Fix round
- Review FIX (D1 unparsable rung declarations now refused with file:line; D2 refuse a raise over a main rung above its literal; D3 claim computed from the packet's own commits, refuse when the merge is not found); AGENTS.md keeps "the migration number" in the serialization list. Tests `BUILD-MODE-2 rungs: D1/D2/D3 ...` in `test/architecture/renumber.test.ts`.
- Fix round 2: a `_READER`/`_FLOOR` structure is read through its closing line and any integer literal in it is refused (file:line; the integrator renumbers that rung by hand); every refusal, the tip lookup included, now fires before the first write; D2's refusal says what to do by hand; `--branch` with an unraised literal prints the by-hand line. Tests: `residual D1 ...`, `a tip refusal fires before any file is rewritten`, D2.

## What stays narrow
- Bare mentions are listed but not rewritten:
  - a migration number without its slug;
  - an old rung number in comments, `minimumVersion:` literals and the runtime's `// 61 reads ...` lines.
- The integrator must check the runtime maximum by hand when it is a constant (operation, query and agent families) or when the tip did not claim the moved rung.
- Schema snapshots and compiled releases are still re-derived on CI. The scripts name what to regenerate.
- A literal reuse of a base rung by a new constant is treated as a collision and moved. Reuse must be written `= OTHER_READER;`.

## Review focus (silent harm)
- Can a rename rewrite a stem or declaration that belongs to main? Stems are exact and word-bounded, a new slug equal to a base slug is refused, and declarations are matched by name and value.
- Can `renumber-rungs` give the runtime a rung it cannot read? Check `branchTip` (HEAD during a merge, HEAD^1 after a committed merge of main into the packet). Does `--branch` need to be explicit in any integrator flow?
- Family inference: can a new operation, query or agent rung be classified as surface and moved into the surface range?
- A database that applied a pre-rename name meets `migration order drift`, a loud failure, in `runMigrations`. Confirm no runner path skips by name.

## Owed before first tenant
- Rule 21(c): no preceding-binary proof. The hardening pass turns `mergeTimeRenumbering` off. After that, any rung or migration that reached a deployed binary or database is fixed, and the FIRST-TENANT-OWED preceding-binary proofs apply to every rung.

## Test it yourself
On a packet branch after `git merge origin/main`, run `node scripts/renumber-migrations.mjs --check` and then `node scripts/renumber-rungs.mjs --check`. Then run `NORTH_STAR_BUILD_MODE=off node scripts/renumber-rungs.mjs`, which exits 2.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "BUILD-MODE-2", "base": "d53d55e38e1abda7382da315e54d12d74f4cc566", "head": "6e1d53dae5537cf5d606dcc43d996a54577e1048", "changedPaths": ["build-mode.json", "packages/dev-tooling/src/build-mode.ts", "scripts/build-mode.d.mts", "scripts/build-mode.mjs", "scripts/renumber-migrations.d.mts", "scripts/renumber-migrations.mjs", "scripts/renumber-rungs.d.mts", "scripts/renumber-rungs.mjs", "scripts/renumber-shared.mjs", "test/architecture/renumber.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/BUILD-MODE-2.expected-red.json"], "symbols": [{"path": "scripts/renumber-migrations.mjs", "name": "planMigrationRenumber"}, {"path": "scripts/renumber-rungs.mjs", "name": "planRungRenumber"}, {"path": "scripts/renumber-rungs.mjs", "name": "familyOf"}, {"path": "scripts/renumber-shared.mjs", "name": "runCli"}]}
```
