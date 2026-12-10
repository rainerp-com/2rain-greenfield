# TRAIN-2 - integration train: 6 packets, stacked on TRAIN-1 (#268)

Status: CI RUNNING
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48664905724

Branch `packet/TRAIN-2` cut from `origin/packet/TRAIN-1` `706d5d5d9` (= main
`aae9fe1a0` + SIGN-SLOT-CUSTOMIZE-S2 + FAB-GAPS-2); main had not moved. Each
packet a two-parent `git merge --no-ff` at its pin; shared files resolved
mechanically (AGENTS.md §5). No packet semantics changed. No stops.

## Packets
| Order | Packet | PR | Pinned SHA | Green run at the pin | Train merge |
|---|---|---|---|---|---|
| 1 | CI-FLAKES-1 | #258 | `16724ecb2a3564e9a176ab94d2d6dd3d8924a459` | [48636076707](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48636076707) | `18e09fbdc` |
| 2 | COMPILE-PERF-1 | #264 | `0c6e7e902a7be1fe1f86ab97be1260c3f3527f41` | [48608187791](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48608187791) | `b52d7e132` |
| 3 | MERGE-TOOLING-1 | #255 | `51fee5ef8934d4d3a1c7e17cb95788991b0e9ba8` | [48604555048](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48604555048) | `d2d32433d` |
| 4 | UI-POLISH-1 | #257 | `ff50faf2dc34b9a0192db15b361c98b3e5c088c8` | [48597731674](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48597731674) | `1889a5ab1` |
| 5 | LINKED-STEP-S2 | #237 | `70d04ad63674b73f2d6ee04a24b34db562e9622d` | [48513013083](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48513013083) | `dfe1252e4` + `21d1c5fec` |
| 6 | AI-COVERAGE-AUDIT-1 | #269 | `58e90a48ae90b80e6c0547be37df35fa60311aa4` | [48625161504](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48625161504) | `5a81c1884` |

- Runs 1-4 and 6 are on an ancestor of the pin; pin minus that ancestor is the
  packet's own record only. Run 5 is at the pin. Run 6 was queued when the
  train started and success before AI-COVERAGE-AUDIT-1 was merged (last).

## Dropped (one line each; each PR stays open for its lane)
- ROLLUPS-S1 (#247): refuses a line table on a line table at apply; TRAIN-1's
  `fab-project-discovery` A04 records it accepted (semantic overlap).
- DRAFTER-COVERAGE-S1 (#251): changes drafter coverage of
  `addDocumentTemplateRevision`; TRAIN-1's `fab-project-discovery` B30/B31 red.
- DIST-AUDIT-1 (#262): its `dist-discovery` pins refusal text that FAB-GAPS-2
  (TRAIN-1) changed (C05, P04, K04 red); audit must re-record on TRAIN-1.
- LOGISTICS-AUDIT-1 (#267): same refusal-text drift (L69) plus L46/L56 compile
  diagnostics differ on the train; audit must re-record on TRAIN-1.

## Migrations and rungs
- TRAIN-1 ends at `0138_signature_slot_consent.sql`. LINKED-STEP-S2's
  `0138_linked_step_return.sql` renamed to `0139_linked_step_return.sql`
  (`renumber-migrations.mjs --base <pre-merge train>`); its expected-red file
  paths follow. Stream 0001..0139 contiguous. The only migration in the train.
- `db/schema.snapshot.json`: the auto-merged file equals a local regeneration
  (PostgreSQL 16, 139 migrations) except two same-name overloads whose order
  follows the local collation; kept as merged, CI's schema gate checks it.
  Fresh-tenant replay snapshot: regenerated locally, identical.
- Rung: `LINKED_STEP_RETURN_OPERATION_READER` 106 -> 108 (`renumber-rungs.mjs`;
  106 SET_RELATION and 107 DIVISION are TRAIN-1's). Comments and one test
  title naming 106 follow. Registered in `reader-rungs.ts`.

## Conflicts and resolution (mechanical only)
- `package.json` test lists: `node scripts/regen-shared.mjs` (MERGE-TOOLING-1)
  from the producer list; each checked = union of both parents.
- `reachability-producers.ts`, `repository-hygiene.test.ts`: registry union,
  main side first; hygiene inventory regenerated sorted.
- Shard 80 (LINKED-STEP-S2) unioned after 76, 79 in `ci.yml`, `run-matrix.sh`,
  `package.json` (`test`, `test:postgres`, `test:postgres:80`), producers,
  hygiene and `test-lock-observability`; reserved gaps stay 55, 67, 77, 78.
- `CLASSIFIED` 688 = base 680 + TRAIN 6 + LINKED-STEP-S2 2 (regen-shared).
- `document-posting-engines.ts`: both rung floors kept (106, 107, then 108).
- `rental-customize-discovery.test.ts`: COMPILE-PERF-1's test kept; the
  "Return is refused" test removed as LINKED-STEP-S2 removed it.
- UI-POLISH-1: `app.compiled.json` re-derived (TRAIN-1's file + generator,
  lineage 5), golden renders by `SECTION_BLOCKS_GOLDEN_WRITE=1`,
  `inventory-definition` composed root re-recorded `4e584186...`.

## Gates (local)
- typecheck green; prettier green; `regen-shared --check`, `renumber-rungs
  --check`, `renumber-migrations --check`, `check:app-release`,
  `check:demo-release` green.
- `test:unit` list before AI-COVERAGE-AUDIT-1 (122 files): 1507/1507 pass;
  `ai-coverage-reachability` after it 4/4. `rental-customize-discovery`
  alone 52/52; slowest isolated compile 44.3 s (BILLING-BINDINGS, two
  compiles; budget 90 s); LINKED-STEP-S2 probe 23.8 s.
- Architecture: test-reachability, expected-red-live-target,
  evidence-on-demand green. repository-hygiene "matrix lock ... deadline" and
  test-lock-observability lease tests (2) fail as on TRAIN-1 in this root
  container (MERGE-TOOLING-1 and TRAIN-1 records note the same).
- Full CI: [48664905724](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48664905724) at `d7aebaf57`: running. Later commits are records only.

## Decisions
- Dropped packets were removed by rebuilding the unpushed train without them.
- On merge of this PR, #258 #264 #255 #257 #237 #269 close; it contains TRAIN-1.
