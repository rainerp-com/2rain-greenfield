# TRAIN-4 - integration train: 6 packets (1 migration, 1 rung), stacked on TRAIN-3 (#272)

Status: BUILT at full CI green (run 48881381292)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48881381292

Branch `packet/TRAIN-4` cut from `origin/packet/TRAIN-3` `c3910fd26` (its own full run
[48690968127](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48690968127) was still
queued; not waited for, owner direction "as fast as possible"). Each packet a two-parent
`git merge --no-ff` at its pin (pin = branch tip at train time); shared files resolved mechanically
(AGENTS.md §5). No packet semantics changed. Owner ruling 2026-12-11: database changes may ride one
train. Seven packets chartered; SHIFTS-S1 dropped after the first full run (Dropped).

## Packets
| Order | Packet | PR | Pinned SHA (tip) | Packet record line-4 run | Train merge |
|---|---|---|---|---|---|
| 1 | CROSS-RECORD-RULES-S1 | #260 | `b4cdb5e87a0f4fb5db8b0185ec8ad720b0880f14` | [48681589256](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48681589256) failure on `ea708ad2a` (sandbox time, see its record); fix round after | `6037853aa` |
| 2 | UI-POLISH-1 | #257 | `4764b00a71cc026de899dcd4cf318b8849119358` | [48597731674](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48597731674) success on `2bcb37460` | `280b739b2` |
| 3 | TIMELINE-VIEW-S1 | #245 | `b018c71cb5588ea1e5b8348bcd1a1535ae43030d` | [48660654884](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48660654884) success on `373b33fc7` | `986551527` |
| 4 | SIGN-SLOT-CUSTOMIZE-S3 | #253 | `b47bd1a46482edf3a5ac3baa76c083a72edad643` | [48653951248](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48653951248) cancelled on `ba3721536` | `969dabc45` |
| 5 | SHIFTS-S1 | #246 | `5dbf32855a0b0c800581c1b1b26bef6220f10733` | [48549870092](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48549870092) success on `2caebab40` | `b91247798` + renumber `44f62d13e`; reverted `f31044ae8` `db5596871` `b17e627f7` (Dropped) |
| 6 | BOOKING-SLOT-UI-3 | #248 | `bb5a23094e8c783012ac613a402a6ccdcc9c974b` | [48565521802](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48565521802) cancelled on `8f5367445` | `1badd6587` + renumber `33b737d11`, after the drop `9f1f21768` |
| 7 | LOGISTICS-AUDIT-1 | #267 | `eecdad041f1fabaa6c7d310baed02bb3054ba870` | [48617412114](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48617412114) success on `f75a3907c` | `62228b6d3` + re-record `6c7d41d44` |

Train fixes (mechanical): `e8ba9d8b9` (shard chain de-duplicated; guard-move PostgreSQL file 73 -> 81),
`a1618189f` (SHIFTS-S1's two pinned unclassified expected-red entries restored), `330017e01`
(AI-COVERAGE drafter table: rows for guardMove, addTimelineViewRevision, declareShiftPattern,
addWorkSchedule, stated from `ai-draft-kinds.ts` as merged; `ai-coverage-reachability` (AI-COVERAGE-AUDIT-1,
TRAIN-2) reds on a kind without a row; first red at the CROSS-RECORD-RULES-S1 merge).

Reviews: SIGN-SLOT-CUSTOMIZE-S3 (`SIGN-SLOT-CUSTOMIZE-S3-confirm2.md` MERGE), SHIFTS-S1
(`SHIFTS-S1-confirm3.md` LAND), BOOKING-SLOT-UI-3 (`BOOKING-SLOT-UI-3-confirm.md` MERGE) carry a ruling
file. CROSS-RECORD-RULES-S1 (`CROSS-RECORD-RULES-S1-review.md` FIX + ruling; fix round done),
UI-POLISH-1 and TIMELINE-VIEW-S1 (lighter tier) record their fix rounds in their packet records; no
review file under `docs/execution/reviews/` exists on those two branches. LOGISTICS-AUDIT-1 has no
review file on its branch (test and audit doc only; pre-tenant, nothing waits for a read: review-tiers).

## Migrations and rungs
- TRAIN-3 ends at `0140_link_set_open_customer_links.sql`.
- SHIFTS-S1 was `0138_work_schedules.sql` -> `0141`, `SCHEDULE_OPERATION_READER` 106 -> 109 (`44f62d13e`);
  both released by its drop.
- BOOKING-SLOT-UI-3 `0140_booking_state_limit.sql` -> `0142` (`33b737d11`), then -> `0141_booking_state_limit.sql`
  after the drop (`9f1f21768`, `renumber-migrations.mjs --base c3910fd26`); its expected-red paths and those
  of BOOKING-1, G19-CLASS-RESERVATION, X17-DISPATCH-S3, X20-RESOURCE-BLOCKED follow; code comments naming
  the migration follow. `BOOKING_STATE_LIMIT_OPERATION_READER` 109 -> 110 (`renumber-rungs.mjs`); after the
  drop 109 is unused and `renumber-rungs --check` owes nothing (registered in `reader-rungs.ts`, operation
  maximum 110; reader-rung-registry 4/4).
- 0141 replaces `booking_apply`, `booking_apply_kit` and adds `booking_owner_state_allowed` (written on
  top of 0139/0140, which touch neither). Stream 0001..0141 contiguous.
- `db/schema.snapshot.json`: the file equals a local regeneration (PostgreSQL 16, 141 migrations)
  except the two `attest_booking_approval` overloads, whose order follows the local collation (as TRAIN-2
  and TRAIN-3); kept as merged. Fresh-tenant replay snapshot: regenerated locally, identical.

## PostgreSQL shards
- Reserved gaps 55, 67, 78 and, after the drop, 82. New shards appended after TRAIN-3's 80, each packet's own number
  renamed by its file's first line: TIMELINE-VIEW-S1 76 -> 81; SHIFTS-S1 88 -> 82; BOOKING-SLOT-UI-3
  92 -> 83 (`booking-slot-ui-states`) and 93 -> 84 (`booking-slot-ui-states-set`). `ci.yml` matrix and
  steps, `run-matrix.sh`, `package.json` (`test`, `test:postgres`, `test:postgres:<n>`), producers,
  `test-lock-observability` and `repository-hygiene` follow. SHIFTS-S1's widened reserved set (70,
  76-87) and BOOKING-SLOT-UI-3's (81-91) are not taken: those numbers are now real shards.
- `postgres-73` was 580 s against the 480 s budget once CROSS-RECORD-RULES-S1's `guard-move` (200 s) met
  TRAIN-3's `rollups-nested` move; `guard-move` moved to 81 by its first line (81: 300 s).

## Conflicts and resolution (mechanical only)
- `package.json` test lists, `repository-hygiene` inventory, `reachability-producers`, `CLASSIFIED`:
  `node scripts/regen-shared.mjs`.
- Union, train side first: `customize-screen.ts` (imports, overview forms, targets type, submission
  handlers), `surface-runtime.ts` (sidebar/enhance with My shifts marker; imports), `targets.ts`
  (imports, offers, offer functions), `apply/shared.ts` (refusal code union), `authoring-rules.ts`,
  `customization/src/index.ts`, `patch.ts`, `render.ts`, `module-runtime-interpreter.ts` imports,
  `customization-service.ts` refusal list, `customization-ai-draft-gates.test.ts` coverage map,
  `expected-red-live-target.test.ts` `PINNED_UNCLASSIFIED`.
- `ai-draft-kinds.ts` pending list: the train had removed `retireDocumentTemplate`
  (DRAFTER-COVERAGE-S1), SIGN-SLOT-CUSTOMIZE-S3 removed `amendSignatureConsent`; both removals kept.
- Audit re-records (LOGISTICS-AUDIT-1, `6c7d41d44`), each flip caused by a train packet, attributed by
  running `logistics-discovery` on each TRAIN-3 packet tip (ROLLUPS-S1 85/85, DRAFTER-COVERAGE-S1 69/85
  with exactly the steps below, LINK-SET-LATER-S2 alone 81/85 with L46 L56 L69, none of which red on the
  train) and on the TRAIN-4 merge:
  - L16 - DRAFTER-COVERAGE-S1 (TRAIN-3): `addDocumentTemplateRevision` is drafter-covered now
    (`drafter: true`). Its throw came before the template was kept, so L13 L13b L22b L25b L40 L40c L42c
    L42d L44 L45 L46 L52b L56 and "everything kept compiles together" refused the customer link
    (`COMPILER_TYPE_INVALID` `$.documentFields`); they pass again with no change to their expectation.
  - L31 - TIMELINE-VIEW-S1: `addTimelineViewRevision` exists and is drafted; the placeholder probe is now
    `invalid` with the schema's text (kind and drafter coverage follow).

## Dropped (one line each; the PR stays open for its lane)
- SHIFTS-S1 (#246): merged `b91247798` + renumber `44f62d13e`, reverted `f31044ae8` `db5596871` `b17e627f7` (+ `e50bf65bf`).
  Full run [48706623445](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48706623445) at `511b4ff40` timed out in jobs other
  packets own: composed application advancement (3 of 4 tests at the 300 s limit; 92-153 s on TRAIN-3) and relation install,
  PostgreSQL shards 30 47 53 71 79, Customization browser runner (CUSTOMIZE-FORMS-2 ran the same jobs in the same hour at normal
  times). Bisected locally on composed-application-advancement "source-changing rollback edge": 75-81 s at `6037853aa`..`969dabc45`,
  117 s at `44f62d13e` (SHIFTS-S1), 113 s at `33b737d11`. Its fix round 3, after its last full CI (48549870092 at `2caebab40`),
  makes every `createRecordEffect` call `north_star_internal.require_schedule_person_free`, which reads the whole
  operation-catalog projection on each write. A performance change in a Critical writer is not mechanical. Shard 82 and its
  AI-COVERAGE rows go with it; 0141 now belongs to BOOKING-SLOT-UI-3.

## Gates (local)
- After the drop, tree `9f1f21768`: typecheck, eslint, prettier, regen-shared, renumber check green;
  test-reachability, expected-red-live-target, ai-coverage-reachability, customization-ai-draft-gates,
  reader-rung-registry green; hygiene / lock-observability only the sandbox reds above. Results below
  this line were measured with SHIFTS-S1 on the train.
- typecheck, eslint, prettier green on `6c7d41d44`; `regen-shared --check` green; `renumber-migrations
  --base c3910fd26 --check` nothing to rename (0001..0142).
- `check-expected-red` (validate): OK, 1950 entries in 155 manifests.
- At each merge (worktree at the merge SHA): typecheck plus the unit/architecture files that packet
  touched. Green except: repository-hygiene "matrix lock" and test-lock-observability "cannot record
  its lease" (2), which red identically on `c3910fd26` here (root sandbox, no Docker); at `986551527`
  test-lock-observability (shard chain duplicated by the train's own insertion) and test-reachability
  (`postgres-73` 580 s; it first appears with CROSS-RECORD-RULES-S1's guard-move), both fixed in
  `e8ba9d8b9`; at `44f62d13e` expected-red-live-target (two SHIFTS-S1 pins lost in the resolution), fixed in
  `a1618189f`. `rental-customize-discovery` 54/54 at `969dabc45` and 55/55 at `33b737d11`;
  `logistics-discovery` 85/85 on the train after the re-record.
- PostgreSQL (apt 16, fake-docker) on the train: `work-schedule` 18/18, `booking-slot-ui-states` 6/6,
  `booking-slot-ui-states-set` 1/1, `declared-list` 2/2 (UI-POLISH-1's TRAIN-2 red),
  `signature-slot-consent-floor` 12/12.
- `test:unit` at `bec4b0d4e`: 1703/1704 (19 min, under load); the one red was
  `ai-coverage-reachability` "every customization patch kind has a row in the audit drafter table",
  fixed in `330017e01` (file 4/4).
- `rental-customize-discovery` green inside that `test:unit` run (under load) with the 90 s sandbox
  compile limit unchanged; alone 54/54 at `969dabc45`, 55/55 at `33b737d11`.
- PostgreSQL also green: `guard-move` 7/7 (shard 81), `timeline-view-tenant-shared` 1/1, `order-lists`,
  `order-lists-supply`, `order-pages` 1/1 each.
- Expected-red controls on the train (`expected-red.mjs run --manifest`, worktrees at `6c7d41d44`/`e8ba9d8b9`;
  the controlled code is unchanged since): SHIFTS-S1 24/24, BOOKING-SLOT-UI-3 3/3, SIGN-SLOT-CUSTOMIZE-S3
  5/5 reproduced and restored. Two SHIFTS-S1 entries reported "executed no test" when a session time
  limit killed their runner mid-run; re-run alone, both killed as declared.

## Decisions
- Drops after the first push: `revert -m 1` (no force push), tail first.
- On merge of this PR, #260 #257 #245 #253 #248 #267 close (#246 stays open); it contains TRAIN-3, TRAIN-2 and TRAIN-1.

## Full CI
- [48703841539](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48703841539) at `f0093b5d8`
  (workflow_dispatch, tier full): cancelled by the train for `330017e01` (its unit suite would red on
  ai-coverage-reachability).
- [48706623445](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48706623445) at `511b4ff40`
  (workflow_dispatch, tier full): red, timeouts from SHIFTS-S1 (Dropped); the secret-scan red there scans
  every branch (`--all`) and is not attributed to this diff yet.
- [48720161576](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48720161576) at `567433a22`
  (workflow_dispatch, tier full, after the SHIFTS-S1 drop): 98 jobs green, 1 skipped; the only red is
  "Dependency and secret scans (remainder)" (gitleaks `--all ^c870dd5fc`, 2 findings), and "Executed-file
  reachability" fails on it alone ("security was failure; expected success"). That scan reads every ref and has
  been red on every branch that ran it since about 04:00Z (main 04:31Z, TRAIN-3, DIST-AUDIT-1, HANDYMAN-AUDIT-1,
  COMPILE-PERF-1, AI-EMPLOYEE-S1, CROSS-RECORD-RULES-S1, LIST-SEARCH-TYPO-T1); last green CUSTOMIZE-FORMS-2 at
  03:52Z. Not this diff; owed by the owner of the offending ref (a fix or a fingerprinted `.gitleaksignore`
  entry); then one re-run of the failed jobs.

## Landing note (2026-12-11)
The secret-scan red (run 48720161576) was the all-refs gitleaks finding on INT-1b fixtures; fixed by merging TRAIN-3 tip (24e63164d, fingerprints). Full CI at 24e63164d: run 48725981881 green. BOOKING-SLOT-UI-3 and SIGN-SLOT-S3 ride on a Fable confirm, which the owner accepted for Critical packets on 2026-12-11 ("Yes, Fable counts").

## Re-merge after TRAIN-5
- `git merge origin/main` (`c35d21aa7`, TRAIN-5 #274) into the train: `e58d25b8d` (two parents, no rebase/squash).
- Conflicts, all hand-merged unions keeping both sides: `customize-screen.ts` (two hunks), `render.ts`
  (booking-states sentences and BOM-1 line-fill sentences, each loop with its own `lines.push`), `targets.ts`
  (two hunks), `customization-service.ts`, `build-eval-cases.ts` (`addTimelineViewRevision` and
  `declareLineFill` deferrals, each closed), `reachability-producers.ts`; `package.json` by `regen-shared`.
- No renumber owed: main adds no migration or rung (0141 and `BOOKING_STATE_LIMIT_OPERATION_READER` 110 stay;
  `renumber-rungs --check` clean). Snapshots unchanged; `check:schema` PASS on a C-collation cluster.
- Local at `e58d25b8d`: typecheck, eslint, prettier, `regen-shared --check`, `check-record-ci-tier` (queue ref) green;
  `test:unit` 1773/1773; PostgreSQL `booking-slot-ui-states` 6/6, `-set` 1/1, `line-fill` 1/1, `line-fill-member` 1/1,
  `timeline-view-tenant-shared` 1/1, `customization-world` 3/3, `customization-label-upgrade` 1/1.
- Full CI (workflow_dispatch, tier full) at `e58d25b8d`: [48881381292](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48881381292) green.
