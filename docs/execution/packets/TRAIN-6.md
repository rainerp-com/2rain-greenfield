# TRAIN-6 - integration train: 3 AMENDED packets (no migration, no rung), stacked on TRAIN-5 (#274)

Status: BUILT at full CI green (run 48909055567)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48909055567

Branch `packet/TRAIN-6` cut from `origin/packet/TRAIN-5` `d8f435a1c` (#274, still open when cut, so stacked). Each packet is a
two-parent `git merge --no-ff` at its branch tip. Each record's status line reads AMENDED, and each review and ruling file was
read on its branch. Shared files were resolved mechanically (AGENTS.md §5), and no packet semantics changed. Nine packets were
chartered: three are in, one was skipped and five were dropped. PR #275 (draft, base packet/TRAIN-5). No member has its own PR.

## Packets
| Order | Packet | Pinned SHA (tip) | Review / ruling read | Train merge |
|---|---|---|---|---|
| 3 | ACCT-DOC-BASELINE | `970b649c6` | ACCT-DOC-BASELINE-review: FIX all (fix round, five reds reproduced) | `2cd7ff2d5` |
| 6 | CUSTOMIZE-FORMS-1 | `6875f5e45` | CUSTOMIZE-FORMS-1-review: MERGE | `3c07e614c` |
| 7 | CUSTOMIZE-FORMS-2 | `fa129651a` | CUSTOMIZE-FORMS-2-review: FIX 1-3, MERGE after FORMS-1 | `fa59dec0e` |

## Skipped (not merged)
- X5-DOCGEN-3 (`7ec59be8d`): its base needs an unmerged packet. It carries X5-DOCGEN-2 (`Reapply "merge(TRAIN-3): X5-DOCGEN-2"`
  and that packet's 0141), which TRAIN-3 reverted and which is not on main.

## Dropped (one line each; the branches stay for their lanes)
- BOM-3a (`129eec902`): merged `61bc5bf4d`, reverted `36c9512d0` (with its train commits `a778f10f2` and `bb8092057`), before the
  first push. check:language-coverage reports LANGUAGE_COVERAGE_NEW_OBLIGATION_KIND for 7 `$.operations[].structure*` kinds that
  have no coverage decision. Its status is on line 4 of its record, because line 3 holds a `Packet:` line.
- HANDYMAN-AUDIT-1 (`45c16749a`): merged `3e7f1e1a6`, reverted `876d13542`, before the first push. `handyman-discovery` H25-H38
  report "drafter coverage of declareLineStock / declareDocumentGeneration / bindRatePlan changed": CUSTOMIZE-FORMS-1/2 cover
  them now. Updating those pins is the audit lane's re-record.
- DIST-AUDIT-1 (`358f40255`): merged `b73e8eb5d`, reverted `ddaebeb99`, before the first push. Same cause in `dist-discovery`
  (S08-S11, P08, I04).
- LEARN-1-S2 (`0f10722b4`): merged `fab01907e`, reverted `60fb98981`. CI round 1 failed with SURF001_RUNTIME_BYPASS on
  `apps/web/src/guide-tour.ts` (surface-runtime seam tests 292 and 296), UX004_RUNTIME_PIN on `.agents/skills/ux-grammar/SKILL.md`,
  and surface-runtime-contract "a record names its short rows..." (the new `data-action-id`).
- LEARN-1-S1 (`51ed02763`): merged `c378ed335`, reverted `bc088d460`. CI round 1 failed with SURF001_RUNTIME_BYPASS on
  `apps/web/src/role-guide.ts`. Its `test/postgres/learn-guide.test.ts` (150 s) also put postgres-72 at 610 s, over 480 s.

## Migrations and rungs
- None in the final train. The migration stream equals TRAIN-5's (0001..0140). `db/schema.snapshot.json` and the fresh-tenant
  replay snapshot are unchanged, so they were not regenerated.
- Before its drop, BOM-3a's operation rung 110 collided with TRAIN-4's `BOOKING_STATE_LIMIT_OPERATION_READER` 110. I moved it to
  109 (`a778f10f2`), the next free rung after main plus TRAIN-5, and the move left with the drop. There was no migration or shard
  collision with TRAIN-4 (0141, shards 81/83/84).

## Conflicts and resolution (mechanical only)
- `package.json` test lists: train side, then `node scripts/regen-shared.mjs --after-merge origin/packet/TRAIN-5`. Reverts used
  `--accept-removals` for the dropped files only.
- `reachability-producers.ts`, `customize-screen.ts`, `targets.ts`, `index.ts`, `customization-service.ts` (LEARN): union, train
  side first. BOM-3a vs BOM-1 (`upgrade-replay.ts`): the two `if (patch.kind === ...)` branches were hand-merged in full.
- After the drops, a scratch merge of TRAIN-5 with the three members differs from the head only by FORMS content and the
  regenerated `package.json`, and no file outside the three members changes against TRAIN-5.

## Gates (local)
- After the BOM-3a and audit drops: typecheck, eslint, prettier and `regen-shared --check` green; test:unit 1682/1682; check:
  language-coverage passes the obligation stage; `check-expected-red` validate OK. PostgreSQL (apt 16, fake-docker):
  `acct-doc-baseline` 6/6, `learn-guide` 1/1.
- `expected-red --run` 19/19 killed as declared: ACCT-DOC-BASELINE 5/5, LEARN-1-S1 and S2 14/14. The latter two were dropped
  later. CUSTOMIZE-FORMS-1/2 declare no controls.
- Final tree `bc088d460`: typecheck, prettier, eslint and `regen-shared --check` green; `check-expected-red` validate OK (1970
  entries in 156 manifests). The first local test:unit had 18 reds: an environmental set (a shallow clone; 179 passed after
  `git fetch --unshallow`) plus the audit drift above.
- Full CI round 1: [48816368915](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48816368915) at `ddaebeb99`:
  red only on Architecture and hygiene (5) and on selected tests (1), all LEARN-1 (above).
- Full CI round 2: [48823462460](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48823462460) at `bc088d460`:
  success (99 green, 1 skipped).
  The PR merge-commit run [48823584322](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48823584322) also
  succeeded. Local test:architecture on the final tree was stopped unfinished (concurrency 1); CI's architecture job is green.

## Decisions
- Drops: `revert -m 1`, tail first, with no force push. BOM-3a and the audits were dropped before the first push; LEARN-1 after it.
- BOM-3a was read as AMENDED (status on line 4) and then dropped on a gate, so the line-3 reading did not decide it.
- Never enqueued; main not pushed. On merge, the three member branches are on main.

## Re-merge after TRAIN-4
- `git merge origin/main` (`1df3313b4`, TRAIN-4 #273) into the train: `9ba351814` (two parents, no rebase/squash). Hand-merged unions keeping both sides: `customize-screen.ts` (FORMS-1/2 handlers + guardMove/limitBookingStates handlers; overview forms), `ai-draft.ts` (FORMS prompt blocks + timelines block), `targets.ts` (interface fields; `formOffers` + `guardMoveOffers`/`bookingStatesOffers`), `ai-draft-kinds.ts` (imports union; `DRAFTER_EXCEPTIONS`: FORMS' removal of declareDocumentGeneration/addLinkedStep and S3's removal of amendSignatureConsent both kept); `package.json` by `regen-shared --after-merge origin/main`.
- No renumber owed (no TRAIN-6 migration or rung; main ends at 0141, rung 110). Snapshots unchanged; `check:schema` PASS on a C-collation cluster.
- `a946d6a49`: LOGISTICS-AUDIT-1 re-record (on main via TRAIN-4): `logistics-discovery` pinned drafter coverage false for bindRatePlan, addLinkedStep, declareLineStock, declareDocumentGeneration, which CUSTOMIZE-FORMS-1/2 draft; L13 L57 L61 drafter, L13b L14 L46 L56 L62 L68 registered only; outcomes and texts unchanged; audit rows follow. 85/85.
- Local: typecheck, eslint, prettier, check:language-coverage, `regen-shared --check`, `check-record-ci-tier` (queue ref) green; `test:unit` 1801/1811 at `9ba351814` (the 10 reds are the re-record above); catalog/party/location discovery green; PostgreSQL booking-slot-ui-tasks 4/4, -states 6/6, -states-set 1/1, customization-equipment-upgrade 1/1, guard-move 7/7, billing-binding-interval 4/4, -possession 15/15.
- Member records' `CI tier: full (pending)` lines (ACCT-DOC-BASELINE, CUSTOMIZE-FORMS-1/2) name this run.
- Full CI (workflow_dispatch, tier full) at `a946d6a49`: [48909055567](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48909055567) green. (Auto-promoted run 48907745542 at `9ba351814` predates the re-record.)
