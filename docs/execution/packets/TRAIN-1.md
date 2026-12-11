# TRAIN-1 - integration train: SIGN-SLOT-CUSTOMIZE-S2 + FAB-GAPS-2

Status: BUILT
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48619866035

Branch `packet/TRAIN-1` cut from `origin/main` `aae9fe1a0` (after #230,
LINK-SET-LATER-S1). Two finished, green packets integrated as two-parent
`git merge --no-ff`, shared registration files resolved once (AGENTS.md §5:
migration and rung PRs use the train). No packet semantics changed. No stops.

## Packets
| Order | Packet | PR | Pinned SHA | Green run at the pin | Train merge |
|---|---|---|---|---|---|
| 1 | SIGN-SLOT-CUSTOMIZE-S2 | #252 | `915c3053a6e520c5e9ab1fa39a9f646513d352bc` | [48497187691](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48497187691) | `6b4a9e41` |
| 2 | FAB-GAPS-2 | #256 | `1b612f7d632165220bfb932ad29e403ed69f6e0a` | [48579679548](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48579679548) | `701d5a27` |

- SIGN-SLOT-CUSTOMIZE-S2 pinned at `915c3053a`, not the tip `62296dcec`:
  `915c3053a..62296dcec` is a merge of `origin/main` `1875077f` (LIST-SEARCH-1
  code), not records only, and has no green run of its own.
- FAB-GAPS-2 pinned at `1b612f7d6`; tip `f53e59490` changes only
  `docs/execution/packets/FAB-GAPS-2.md`.

## Migrations and rungs
- `origin/main` ends at `0137_booking_start_guard.sql`; SIGN-SLOT-CUSTOMIZE-S2
  adds `0138_signature_slot_consent.sql`; FAB-GAPS-2 adds none. The stream is
  0001..0138 without a gap (`migrations.ts` expectedOrdinal = index + 1).
- Rungs: main 106 `SET_RELATION_OPERATION_READER` (LINK-SET-LATER-S1),
  FAB-GAPS-2 107 `DIVISION_OPERATION_READER`; SIGN-SLOT-CUSTOMIZE-S2 none. No
  collision: `node scripts/renumber-rungs.mjs --base origin/main --check` exits 0;
  renumber not run.

## Conflicts and resolution (mechanical only)
1. SIGN-SLOT-CUSTOMIZE-S2 (7 files): PostgreSQL shard 76 (main) vs shard 79
   (packet) in `.github/workflows/ci.yml` (comment, matrix list, run step),
   `scripts/run-matrix.sh`, `test/helpers/reachability-producers.ts`,
   `test/architecture/repository-hygiene.test.ts`, `package.json`
   (`test`, `test:postgres`, `test:postgres:N`) and
   `test/architecture/test-lock-observability.test.ts`: union, 76 then 79.
   `test/architecture/test-reachability.test.ts` reserved gaps re-derived from
   the union: 55, 67, 77, 78 (70 and 76 now exist). `test:unit` takes
   `signature-slot-consent-plan` in producer order.
2. FAB-GAPS-2 (2 files): `document-posting-engines.ts` keeps BOTH reader-rung
   floors (106 set relation, then 107 division). `package.json` `test:unit` is
   the union; `fab-project-discovery` and `fab-gaps-2` follow
   `rental-customize-discovery` as in `reachability-producers.ts` (120 files,
   order checked equal to the producer list).
- No derived artifact (compiled release, schema snapshots) was touched by both
  sides; none regenerated.

## Gates
- `corepack pnpm typecheck`: green. Prettier on changed files: green.
- `renumber-rungs --check`: green. Migration stream contiguous to 0138.
- test-reachability, repository-hygiene: green. test-lock-observability: 3
  lease/permission failures that reproduce on plain `origin/main` in this
  container (runs as root), not from the train.
- Unit (fab-gaps-2, fab-project-discovery, signature-slot-*, link-set-later,
  reader-rung-registry, line-rows, line-totals, search-key, ai-draft,
  derived-chains): all green (after unshallowing the clone).
- Full CI: [48619866035](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48619866035) at `26484ce18`: success (99 jobs green, 1 skipped). Later commits are records only.

## Decisions
- Shard 79 kept as the packet chose; 77-78 stay reserved gaps (no renumber).
- On merge of this PR, #252 and #256 close (their commits are in main).
