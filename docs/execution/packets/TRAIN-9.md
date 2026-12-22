# TRAIN-9 — Document generation, planning and reports

Status: Evidence ready on c3100c018, PR integration pending
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49037923512

## Integration after TRAIN-10

PR #277 now targets main. Full CI passed at c3100c018. Joining main at
9bf8aedd5 added the accounting evidence manifest and packet records only.
The PR and merge queue must pass on the combined tree before acceptance.

- Verified the schema and replay of 160 migrations. Preserved header-read and report permissions across the combined release.
- Corrected the tests for a shipment billing rule with a stored currency and for the two additional accounting actions.
- Allowed the two-tenant install its full lineage volume. Preserved the 114 browser cases across the two rebalanced jobs.
- Custom documents can raise a supplied purchase order. Replacing the supplied order with an owner-built receiving workflow remains open.

## Original integration history

Branch `packet/TRAIN-9` cut from `origin/packet/TRAIN-6` `2b57ee4fd` (#275, open, so stacked; landing TRAIN-5 -> TRAIN-4 ->
TRAIN-6 -> TRAIN-7 -> TRAIN-8/TRAIN-9). PR #277 (draft, base packet/TRAIN-6). Each member a two-parent `git merge --no-ff` at
its tip in dependency order; each record reads AMENDED; each review and ruling read on its branch. A member TRAIN-5 or
TRAIN-6 merged and reverted is reapplied first (`git revert <revert>`), then its fixed tip merged. `origin/packet/TRAIN-5`
`fe3c91ad7` (its members' CI tier lines, docs) merged so the queue check passes. No member dropped; none has its own PR.

## Packets
| Packet | Tip | Reapply | Merge | Drop cause gone on the merged tree / integrator items |
|---|---|---|---|---|
| X5-DOCGEN-2 | `8e3402eeb` | - | `ba08baee9` | shard 78 scripts (restored again, `cfdc19343`); 0142; consume-once control red |
| X5-DOCGEN-3 | `9ce8f5589` | - | `dec4e0486` | 0143; render/binder hand-merge (below) |
| BOM-3a | `ab297983e` | `ca4fdf364` `09e6dd77b` | `87028d7f8` | coverage PASS; rung after BOM-2's (113); shards split |
| HANDYMAN-AUDIT-1 | `264bda6ed` | in branch | `6b6b76bf6` | FORMS pins hold; H27, H37 re-recorded (below) |
| DIST-AUDIT-1 | `ffd6c1f5b` | in branch | `d82a234ea` | FORMS pins hold; S11, P08 re-recorded (below) |
| LEARN-1-S1 | `2aab29892` | `9c4a9d809` | `186c7c46c` | seam/grammar green; learn-guide off postgres-72 (now 85) |
| LEARN-1-S2 | `4f311fb9b` | `8a4a3c457` | `8b82b918b` | seam, UX004 pin, surface-runtime contract green |
| AIM-1b | `1168cb9b0` | - (reset in TRAIN-5) | `4dcf596c4` | AIM-0 corpus gold green |
| RB-1 | `444aa06c6` | `b4e301f48` | `59164d41e` | seam green; v4 coverage decision PASS |
| BOM-2 | `dda40017f` | `96ffedae0` | `c70fe431e` | C-order snapshot; coverage; X29 live target green |
| BOM-6a | `ff74cfb74` | `cbc8a9546` | `954c6c405` | catalog-extras pin 25 (composed verification green in CI) |
| BOM-5 | `2c940987b` | - | `9263c0f48` | rung renumbered (112) |

## Migrations and rungs
- 0141 `line_fill_append_source` (BOM-2), 0142 `open_item_consumed_once` (X5-DOCGEN-2), 0143 `docgen_raised_records`
  (X5-DOCGEN-3). Not 0149+: this branch carries TRAIN-6's 0001..0140 and the runner refuses a gap (`migrations.ts:248`), so
  0149+ reds every PostgreSQL file. Landing after TRAIN-7 (0141..0148): `regen-shared --after-merge origin/main` -> 0149-0151.
- Rungs (renumber-rungs keeps values new rungs share, so assigned in merge order): operation LINE_FILL_APPEND 109 -> 112,
  STRUCTURE 110 -> 113 (after TRAIN-4's 110, TRAIN-7's 111); surface DOCGEN_BILL 107, DOCGEN_PER_LINE 109, DOCGEN_BUILT_IN
  110 kept, REPORT_PIVOT 107 -> 111, ITEM_FLOW 107 -> 112 (TRAIN-4/7 add no surface rung).
- TRAIN-8 (parallel, on TRAIN-7): the second to land renumbers mechanically (migrations, rungs, shard 85).
- SQL: no function is replaced by two members, nor by a member and TRAIN-4/7 (CREATE FUNCTION sets compared).

## Shared files and hand-merges
- `document-generation.ts`: FORMS-2's per-pair `pairProblem` takes X5-DOCGEN-3's multi-holder source and `builtInTarget`;
  `render.ts`: bill branch, FORMS back-link note (none without a back link, X5-DOCGEN-3b), per-line sentence. B24/S36b pins
  combine FORMS's drafter flags with X5-DOCGEN-2's outcome. Registries: union, train side first; two `],` closed.
- App release built once from TRAIN-6's four entries (4 -> 5; X5-DOCGEN-3b and BOM-6a in one entry). Re-pinned for the
  combined definition: booking.slot v1/v2 digests, X9 release root, SECTION-BLOCKS goldens (release hash only).
- Audits (`8e2f54e62`): X5-DOCGEN-3b admits the built-in PO, so DIST S11, P08 and HANDYMAN H27 now refuse its missing back
  link; Bill exists, so H37 names its amount field. Outcomes unchanged (refused); audit rows follow.
- Shards (limit unchanged): 64 reached 800 s, 68 630 s; item-flow + learn-guide -> new postgres-85 (350 s), line-fill-append
  -> postgres-2 (480 s). 81-84 reserved in `test-reachability` until TRAIN-4/7 land (delete then). X5-DOCGEN-2's shard 78
  scripts were lost in its merge and restored. `.github/workflows/ci.yml` changed (78, 85): Critical read before queueing.
- Database room (no assertion changed): item-flow, structure -> `LINEAGE_INSTALL_VOLUME` (53100 at 256 MB on the five-entry
  lineage); customer-link fixture 1 GB -> 2 GB (signature-slot-consent-floor peaks at 1062 MB, measured).
- `db/schema.snapshot.json`: C-collation regeneration equals the committed file as JSON; check:schema PASS (143/143).

## RB-1 and RB-3a
- RB-3a (report permissions) rides TRAIN-8. Whichever of TRAIN-8 and TRAIN-9 lands second adds RB-1's v4 report columns
  (pivot `columns`, `subtotals`, `REPORT_PIVOT_SURFACE_READER`) to RB-3a's permission list.

## Gates (local, sandbox recipe; PostgreSQL 16 apt + fake-docker)
- typecheck, eslint, prettier, check:language-coverage (PASS, 4978), regen-shared --check, check:app-release,
  check:demo-release, check:schema (C) green; expected-red validate OK (2110 entries, 166 manifests).
- test:unit 1898/1904 before the audit re-record (the 4 pins + 2 parents), discovery files 128/128 after; architecture
  seam/grammar/UX/live-target 56/56, test-reachability and hygiene green but the 3 sandbox lock tests; contracts 52/52.
- PostgreSQL, train files: docgen-bill 19, docgen-raise 27, structure 11, structure-read 11, structure-writers 6,
  line-fill-append 1, item-flow 7, catalog-planning-fields 1, learn-guide 1, link-grouped-views 2, report-admission 1,
  report-pivot-provider 1, staff-signin 10, page-budget 1, signature-slot-consent-floor 10: all green.
- Expected-red controls, one run per entry at `8e2f54e62` (four worktrees): 142/142 red for the declared reason and restored:
  X5-DOCGEN-3 24, X5-DOCGEN-2 15 (consume-once included), BOM-3a 16, AIM-1b 35, LEARN-1-S1 7, -S2 7, RB-1 10, BOM-2 9, BOM-5 14,
  BOM-6a 5. Later commits touch one sort line and test volumes; manifests validate at the head.

## CI
- Round 1, [48884383799](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48884383799) at `fd4a0edf1`: red on the six
  causes fixed in `35e5ebaff`..`8f7cd33a9` (gateway word scan, canonical localeCompare, four audit pins, 53100 in 85 and 68,
  shard 79 volume).
- **Round 2, [48889496391](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48889496391) at `8f7cd33a9`: success
  (109 jobs, 2 skipped).** The PR's promoted run 48889773726 on the same head: 105 green, Unit tests cancelled at its 25 min
  job limit; re-run once, unit green in 21 min (the green run's took 14 min); that partial re-run's language-coverage job then
  refused attempt-1 evidence as stale (re-run mechanics). Unit now runs close to its 25 min limit: filed for a split.

## Decisions
- Migration numbers kept contiguous on the branch (above) rather than 0149+: the only way a PostgreSQL gate can pass here.
- Never enqueued; main not pushed; no force push. The record commit follows the green run and is docs only.
