# TRAIN-3 - integration train: 4 packets (1 migration), stacked on TRAIN-2 (#270)

Status: BUILT
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48700800318

Branch `packet/TRAIN-3` cut from `origin/packet/TRAIN-2` `72a9839de` (TRAIN-2's
UI-POLISH-1 revert kept). TRAIN-2 full run
[48674337800](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48674337800)
completed success before this train's CI was dispatched. Each packet a two-parent
`git merge --no-ff` at its pin; shared files resolved mechanically (AGENTS.md §5).
No packet semantics changed. Owner ruling 2026-12-11: database changes may ride
one train. Nine packets were chartered; five are out (Dropped).

## Packets
| Order | Packet | PR | Pinned SHA | Green run at the pin | Train merge |
|---|---|---|---|---|---|
| 1 | TRAIN-3-REVIEWS (LINK-SET-LATER-S2 confirm read + ruling, docs only) | - | `8d1c0eeefb6fe266217e611f6d1e32132840befd` | none (docs only) | `51e09b97b` |
| 4 | ROLLUPS-S1 | #247 | `93ba2fae91d41f2e86ef94e5677bf8a1bb7f2ecb` | [48605169133](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48605169133) on ancestor `b0a3bf48e` | `9a6bff073` |
| 5 | DRAFTER-COVERAGE-S1 | #251 | `a7ba2dbb2e3aa079dbcefe333afa7302f9ded63b` | [48557366506](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48557366506) on ancestor `e94c9b481` | `bebb23bb8` |
| 7 | LINK-SET-LATER-S2 | #233 | `623ffd5ba859f371218a5d96f5aad7b59fb8bdac` | [48546469815](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48546469815) on ancestor `314ce22d8` | `de1743d98` + `35e158ebf` |

Pins (PIN RULE):
- ROLLUPS-S1, DRAFTER-COVERAGE-S1: tip. After the green run each merged
  `origin/packet/TRAIN-2` (at `d4b60881`) and changed one TRAIN-1 audit pin
  deliberately (fab-project-discovery A04 and B30, recorded in their
  "Integration fix/update" sections); their records say full CI rides TRAIN-3.
  This is not docs only; it is the owner's charter (keep) and is what this
  train's full run proves.
- LINK-SET-LATER-S2: tip. After `314ce22d8`: one record commit and a merge of
  `origin/main` `aae9fe1a0` (already in TRAIN-2). Tip minus (green head merged
  with `aae9fe1a0`) is the shard registration resolution (S1 76, S2 77) and the
  record only.
- TRAIN-3-REVIEWS: tip (one docs commit).

## Dropped (one line each; each PR stays open for its lane)
- CUSTOMIZE-FORMS-1 (#254): merged `149d90c46`, reverted `c1b5c1d1c`. Gives the drafter line stock, rate plan
  binding and linked step, so TRAIN-1's fab-project-discovery B15, B15b, B26 (and DIST's S08, I04) red on "drafter
  coverage changed". Its own customize-forms test also pins only `_start` linkable operations; LINKED-STEP-S2 adds Return. Needs a re-record on TRAIN-2.
- HANDYMAN-AUDIT-1 (#263): merged `8b0343c26`, reverted `fa670e2bf`. Its own handyman-discovery is red on the train
  (H07 link later on a line table now accepted (FAB-GAPS-2); H25, H25b, H28, H38 and more); never re-recorded on TRAIN-1/2.
- DIST-AUDIT-1 (#262): merged `f02b5b425`, reverted `6c671606b`. Re-recorded on TRAIN-2 but not with
  DRAFTER-COVERAGE-S1: K01, N01b red on drafter coverage of `addDocumentTemplateRevision`; N02, N03 compile refused
  (`COMPILER_TYPE_INVALID` `$.documentFields`: a customer link needs every field of its active publication).
- X5-DOCGEN-2 (#234): merged `57072b681` + renumber `6654e16d6` (0138 -> 0141), reverted `38f12d5e6` + `565516636`.
  TRAIN-1's fab-project-discovery B24 pins the refusal "Billing lines onto an invoice is not available yet"; with
  X5-DOCGEN-2 the text is "Choose an invoice type: a receivable with lines." (audit re-record owed).
- LINKED-STEP-MOVE-S1 (#242): not merged (merge aborted). Its linked-step code conflicts with LINKED-STEP-S2
  (TRAIN-2) in `linked-step.ts` (reviewed-step union, rung 107 vs 108), `linked-step-runner.ts`, `linked-step-review.ts`,
  `render.ts`, `document-posting-engines.ts`, `reader-rungs.ts`: combining Move with Return is new behaviour, not mechanical.
  The pre-check against BOOKING-SLOT-UI-3, BILLING-RULES-S1, SHIFTS-S1 found no shared SQL function or migration
  object (its 0138 creates `linked_move_runs*`, `record_linked_move_run`, replaces `contact_decision_edge`; theirs
  touch booking_apply*, open_item_*, schedule_*); overlap there is TS and registration files only.
- Attribution: unit audit files run at each train merge point (51e09b97b, 149d90c46, 8b0343c26, 9a6bff073,
  bebb23bb8, f02b5b425, 35e158ebf, 6654e16d6); each red first appears at the merge named above.

## Migrations and rungs
- TRAIN-2 ends at `0139_linked_step_return.sql`. LINK-SET-LATER-S2's
  `0138_link_set_open_customer_links.sql` renamed to `0140_link_set_open_customer_links.sql`
  (`renumber-migrations.mjs --base f02b5b425`); its expected-red paths and record follow; the
  `link-set-open-links` test header comment follows. Stream 0001..0140 contiguous.
- X5-DOCGEN-2's 0141 was taken and released with its drop; 0141 is free again.
- No rung in the train (LINK-SET-LATER-S2 declares none).
- `db/schema.snapshot.json`: the merged file equals a local regeneration (PostgreSQL 16, 140 migrations)
  except the two `attest_booking_approval` overloads, whose order follows the local collation (as TRAIN-2); kept as
  merged (CI catalog order). Fresh-tenant replay snapshot: regenerated locally, identical.

## Conflicts and resolution (mechanical only)
- `package.json` test lists: `node scripts/regen-shared.mjs`; reverts use `--accept-removals` for the dropped files only.
- `reachability-producers.ts`, `repository-hygiene.test.ts`: union, train side first.
- Shard 77 (LINK-SET-LATER-S2, a reserved gap) inserted in order after 76 in `ci.yml`, `run-matrix.sh`,
  `package.json` (`test`, `test:postgres`, `test:postgres:77`), producers and `test-lock-observability`; removed
  from `RESERVED_POSTGRES_SHARDS` (55, 67, 78 remain; 78 went back to reserved when X5-DOCGEN-2 was dropped).
- `CLASSIFIED` regenerated by regen-shared.

## Gates (local, final tree `c1b5c1d1c` + this record)
- typecheck, eslint, prettier green; `regen-shared --check`, `renumber-migrations --check` green.
- `test:unit` 1542/1542 (before the drops 1653 with 41 red, attributed above; one shallow-clone fixture
  `git show 9853af4f7` red fixed by fetching history, not code).
- `fab-project-discovery` alone 49/49 (225 s); `rental-customize-discovery` alone 52/52 (96 s); slowest isolated
  compile 45.4 s (BILLING-BINDINGS, two compiles); limit 90 s unchanged.
- PostgreSQL (apt 16, fake-docker): `rollups-nested` 2/2, `link-set-later` 17/17, `link-set-open-links` 6/6,
  `declared-list` (list search total) 2/2.
- `check-expected-red` (validate): OK, 1912 entries in 150 manifests, including ROLLUPS-S1 (6),
  DRAFTER-COVERAGE-S1 (3), LINK-SET-LATER-S2 (18).
- `check-expected-red --run` on the final tree: 26 of 27 controls killed as declared (ROLLUPS-S1 6/6,
  LINK-SET-LATER-S2 18/18, DRAFTER-COVERAGE-S1 2/3). `drafter-template-listed-field` SURVIVES; it survives identically
  on `origin/packet/DRAFTER-COVERAGE-S1` itself (bytes of source, test and manifest equal), so not a train effect:
  the same unlisted field is refused by the later guard at `document-template-draft.ts:420` with the same message,
  so the claim holds and the control is shadowed. Owed by the lane (re-point the control); not a drop.
- Full CI round 1: [48690968127](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48690968127) at `00edc24b5`:
  red only on Architecture and hygiene (`no general PostgreSQL shard is estimated over its time budget`: postgres-72
  580 s > 480 s; ROLLUPS-S1's rollups-nested 120 s placed beside TRAIN-1's fab-gaps-2 200 s and booking-set-customize-retire
  200 s); 105 jobs green; reachability and gate followed. Fix `c3910fd26`: rollups-nested header 72 -> 73 (73 now 380 s),
  placement only; test-reachability 20/20 locally.
- Full CI round 2 (the one re-dispatch): [48700800318](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48700800318) at `c3910fd26`: success (107 jobs green, 2 skipped). Later commits are records only.

## Decisions
- Drops after the first push: `revert -m 1` (no force push), tail first.
- On merge of this PR, #247 #251 #233 close; it contains TRAIN-2 and TRAIN-1.
