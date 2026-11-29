# Build mode (BUILD-MODE-1, BUILD-MODE-2)

Owner ruling: build mode until the first customer. Six pre-tenant gates are
lighter while `build-mode.json` (repository root) has `"enabled": true`. Nothing
that protects money, authority or tenant isolation is relaxed. The hardening
pass before the first tenant turns the switches off.

| Switch                               | Gate in build mode                                                                                                       | Strict (off)                                                 | Code                                                                                                    |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `migrationListByGlob`                | Tests take the migration list from `db/migrations/*.sql`; still contiguous, and the pin must be an unchanged prefix      | Tests expect exactly `test/helpers/migration-pin.json`       | `test/helpers/migration-list.ts`                                                                        |
| `recordChecksReportOnly`             | CI-tier and record-claim findings print `WARNING`, exit 0                                                                | Any finding fails                                            | `scripts/check-record-ci-tier.mjs`, `test/architecture/record-claim-fidelity.ts`                        |
| `languageCoverageDigestRegeneration` | Preflight and check:language-coverage derive the coverage digests and decision IDs every run and nothing is committed (HOT-FILES-1); a NEW obligation kind still fails until the base or a `decisions/<packet>.json` names it | `coverage-digests.json` is required; stale digests are refused | `test/helpers/language-coverage-decisions.ts`, `test/helpers/preflight-language-coverage.ts`, `test/helpers/check-language-coverage.ts` |
| `nameGuardReportOnly`                | PRESS011-PRESS015 are warnings; PRESS010 still fails; the baseline still only lowers                                     | Every name-law rule fails                                    | `packages/dev-tooling/src/module-press-law.ts`                                                          |
| `trainCapLifted`                     | A train may hold any number of two-parent `--no-ff` merges (exact full green, open window, chain on origin/main all kept) | At most three merges                                         | `scripts/check-merge-window.mjs`                                                                        |
| `mergeTimeRenumbering`               | The integrator renumbers a packet's new migrations and reader rungs after `origin/main` with two scripts (below)          | Both scripts refuse (exit 2); renumbering is by hand         | `scripts/renumber-migrations.mjs`, `scripts/renumber-rungs.mjs`                                         |

Always on, in every mode: the ratified engine IDs listed under
`ratifiedEngineIds` in `test/architecture/first-party-names.policy.json` are not
counted by the name law.

## Turning it off

- Everything: set `"enabled": false` in `build-mode.json` (or delete the file;
  a tree without it is strict).
- One gate: set that switch to `false`.
- One run: `NORTH_STAR_BUILD_MODE=off <command>`. The environment can only force
  strict, never relax.

Before flipping `languageCoverageDigestRegeneration` off, write and commit
`test/fixtures/g2/language-conformance/coverage-digests.json` with
`PREFLIGHT_WRITE_DIGESTS=1 node --import tsx test/helpers/preflight-language-coverage.ts`.
Before flipping `migrationListByGlob` off, refresh `test/helpers/migration-pin.json`
to the full list. Before flipping `nameGuardReportOnly` off, convert or
baseline-review every warning the guard prints. Before flipping
`recordChecksReportOnly` off, run `bash scripts/check-records.sh` and fix what it
reports.

## Merge-time renumbering (BUILD-MODE-2)

A packet takes "the next number" for a migration or a reader rung and never
re-pins it. On the packet branch, after `git merge origin/main` into it:

```
node scripts/renumber-migrations.mjs   # --check reports only; --base <ref>
node scripts/renumber-rungs.mjs
```

- **Migrations.** Every `db/migrations/*.sql` not on `origin/main` moves, in
  order, to main's count + 1, + 2, ... Every exact stem (`0080_slug`) in every
  text file follows (census keys, expected-red manifests, tests, the pin). Bare
  `0080` mentions in changed files are listed. Regenerate the two schema
  snapshots from CI (AGENTS.md §5).
- **Rungs.** Every new `export const *_READER|*_FLOOR = <int>;` in
  `packages/canonical-model/src` at or below its family's top on main moves
  above it; the declaration is rewritten everywhere (expected-red `original`s
  included). The runtime's literal surface maximum moves only when the packet
  tip itself had raised it to a moved rung, never down. Old numbers on rung
  lines in changed files are listed. Re-derive compiled releases.
- **Refusals** (exit 3, nothing written): a migration or rung on main missing,
  renamed, edited or renumbered here; main's stream not contiguous; a new rung
  whose name does not give its family (`_OPERATION_READER`, `_QUERY_READER`,
  `_AGENT_READER`, `_SURFACE_FLOOR`/`_SURFACE_READER`; a plain `_READER` only
  inside the surface range). Reuse a base rung as `= OTHER_READER;`.
- **Not B1.** One shared pre-tenant rung was rejected: release verification,
  board admission and billing compare rungs by exact value, so a shared rung
  would let a reader serve a release whose feature it cannot read. Design:
  `docs/design-notes/BUILD-MODE-2.md`.
