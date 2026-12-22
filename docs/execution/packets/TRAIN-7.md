# TRAIN-7 - integration train: 12 Critical packets on TRAIN-4 (ME-2a dropped), draft PR #276

Status: BUILT at full CI green (run 48923562148)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48923562148

Branch `packet/TRAIN-7` cut from `origin/packet/TRAIN-4` `de3df6755` (PR #273, lands after TRAIN-5 #274). Each member a
two-parent `git merge --no-ff` at its tip, dependency order (BILL-CLAIM-DESIGN before BC-0; ME-3a before INV-BOOKS-RECEIVE).
Every member based on `packet/TRAIN-3` `5ea65f0fd` (SCHED-4a `ecbee4cc0`). Each review, confirm (Fable, MERGE) and
orchestrator ruling read on its branch; owner ruling 2026-12-11: a Fable confirm MERGE counts for Critical packets.

## Packets
| Packet | Tip | Train merge | Integrator items done |
|---|---|---|---|
| BILL-CLAIM-DESIGN | `96b4d1742` | `0d8d780cb` | docs; lands before BC-0 |
| INV-ENGINE-1 | `8e28f6920` | `a779e8de6` | none owed (10-14 filed) |
| FX-RATES | `14c84d528` | `c4bda6fb1` | 0141 renumber |
| SCHED-1 | `d28266796` | `0f65fbb6b` | none owed |
| SCHED-2a | `e04808f9f` | `a71796672` | copied type dropped for SCHED-1's type-only `CalendarVersion`; (15) schedule_advance refusal subtest + `sched2a-advance-savepoint`, reclaim-line `sched2a-s2-floor-reclaim` |
| SCHED-4a | `6b411e542` | `b607b0ecf` | (10) comment |
| ME-3a | `03e2c698c` | `ac9e1add9` | writer re-cut (below); 7-9 claims name the second refusal; coverage decision for 2 kinds |
| INV-BOOKS-RECEIVE | `a3b36073b` | `7d31036f0` | (9) re-cut + test; (10) header; (11) release-lock subtest + `books-release-entitlement-lock` |
| ACCT-DOC-COVERAGE | `028e61448` | `14cbb2321` | (12) unit run below; (13)-(14) filed for the mount round |
| P2P-0 | `8f0879f27` | `5bf3c1d7f` | (6) six label rows + 5 controls; (8) revision refused by name; (7) reworded |
| P2P-1 | `47f988533` | `5f6e9b817` | (8) 3 tests + 3 controls; (10) wording |
| BC-0 | `8db7b8f43` | `0aa76ad7f` | C9 relabelled C4 (zero-unit limb) |

## Dropped (one line; branch stays for its lane)
- ME-2a (`ef7e7fd1b`): merged `f84201045`, reverted `8ff01ef1e`. Its unscoped-query rule needs an all-companies membership for a
  shared location, so `document-stock-issue` "an inaccessible location is indistinguishable from an absent one" reds; red on ME-2a's own tip, green on its base.

## Ledger writer rule (ME-3a ruling, INV-BOOKS-RECEIVE ruling 9)
- 0146's `ledger_write_entry` is 0145's (ME-3a) body with one change, the `ledger_entry_digest` call; the 5-argument
  `ledger_dimension_target_sql` call and every check survive. `ledger_entry_digest` also normalises `dimensions` (0145's inline digest did).
- `ledger-dimensions` "TRAIN-7: the merged writer posts a dimension and signs it through ledger_entry_digest"; `stock-books-receive` posts claimed receipts through it.
- Controls `train7-digest-dimensions` (2 kills), `train7-writer-digest-call`. Measured: the 4-argument call reds the whole ME-3a file at its first post (no single kill), so no control.
- Writer-line controls retarget to 0146 (5 ME-3a, `ledger-account-lock` keeps ME-3a's key list). `me3a-x21-bytes` loses its X21-bytes kill: the digest now reads input lines (measured).
- No other function is replaced by two members; TRAIN-4's booking functions are untouched.

## Migrations and rungs
- 0142 dated_factors (FX-RATES), 0143 schedule_store (SCHED-2a), 0144 schedule_inbox_channel (SCHED-4a), 0145 ledger_dimensions (ME-3a),
  0146 stock_books_receive, 0147 ledger_posting_coverage, 0148 document_tolerances (P2P-0); after the ME-2a drop, 0147-0150 renumbered down.
- Rung: LEDGER_DIMENSION_OPERATION_READER 109 -> 111 (TRAIN-4 holds 110); query 20 unchanged.
- TRAIN-6 (`ddaebeb99`, on main) adds no migration and no rung after its reverts: no collision. If it gains one, the later train renumbers.

## Shared files (mechanical)
- Lists unioned, train side first, then `regen-shared`; package.json train side then regenerated; SCHED-4a's two pinned GRANT entries restored.
- `targets.ts` hand-merged (TRAIN-4 booking-states + P2P-1 document-match imports). Kernel note rows hand-merged.
- Shards: postgres-64 reached 698 s; stock-books-receive -> 84, ledger-posting-coverage -> 69, schedule-store -> 57 (64 now 388 s). Limit unchanged.
- Snapshot regenerated with C collation (TRAIN-4's overload order); replay snapshot identical.

## Gate fixes from CI (semantics unchanged)
- 0147: the posting document date is a validated date column; its identity `::date` casts removed (ledger date pin).
- Gateway seam scan: an ME-2a comment word (left with the drop). ME-3a coverage decision added.

## Gates (local, sandbox recipe)
- typecheck, eslint, prettier (tracked files) green; regen-shared --check, renumber --check green; check:language-coverage PASS.
- test:unit 1829/1829 at `c021ed5f7` (unshallowed clone; one clean run; reconciles ACCT-DOC-COVERAGE 12, P2P-0 9-10, ME-3a 11).
- test:architecture 364/370: the 6 are matrix lock/lease harness tests (sandbox; as TRAIN-5).
- PostgreSQL (C): dated-factors 12, document-tolerances 21, ledger-journal-core 41, ledger-dimensions 12, schedule-inbox 14, schedule-store 21,
  ledger-posting-coverage 17, stock-books-receive 23, stock-accounting-rails 18, document-stock-issue 10, migrations 10, time-clock 24.
- expected-red, all as declared: INV-ENGINE-1 37, FX-RATES 18, SCHED-1 19, SCHED-2a 24, SCHED-4a 19, ME-3a 16, INV-BOOKS-RECEIVE 25,
  ACCT-DOC-COVERAGE 18, P2P-0 24, P2P-1 40, BC-0 11; retargeted: X21 7, X22-S1A 6, X22-S1B 14, DOCUMENT-POSTING-s1 9, G12 7, ACCOUNTING-1-s1a-i 37.
- ACCOUNTING-1-s1a-ii: its three writer controls red as declared; `ledger-op-write-permission` and `ledger-grant-receipt` (0074) red an
  undeclared `ledger-books-by-hand` subtest, the same on TRAIN-4 (pre-existing, not train-touched).
- Full CI round 1 [48817197963](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48817197963) at `ee3357b7a`: red (en_US snapshot, ledger date pin, gateway seam, document-stock-issue); cancelled.
- Full CI round 2 [48841400640](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48841400640) at `30ad9be4f`: red on architecture (ME-3a coverage decision).
- Full CI round 3 [48844789712](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48844789712) at `c021ed5f7`: success (110 green, 2 skipped). Later commits are records only.

## Decisions
- C collation for the snapshot, as instructed; an en_US regeneration (`e0f74904a`) reversed TRAIN-4's order and was corrected (`b559991f0`).
- INV item 12 and ME-3a items 7-9: each guard is backed by a second refusal, so no one-line mutation posts; claims say so, no weaker control.
- Never enqueued; main not pushed; no force push.

## Re-merge after TRAIN-4/TRAIN-6
- `git merge origin/main` (`8ea293e1b`: TRAIN-4, -5, -6) -> `78a704303` (two parents). Hand-merged keeping both sides: `build-eval-cases.ts` (declareDocumentMatch + FORMS-1/2 exceptions), `reachability-producers.ts` (train, then main), hygiene inventory, `package.json` (`regen-shared --after-merge origin/main`).
- Renumber map: none. Main ends at 0141 and rung 110; 0142-0148 and rung 111 already follow. No SQL function replaced on both sides (main's range has no db/ change).
- `5ffadcd61`: `ledger-dimensions` postgres-64 -> 81 (64 was 488 s with main's acct-doc-baseline, over 480; now 398; 81 390). Limit unchanged.
- Local: typecheck, eslint, prettier, language-coverage PASS, regen-shared --check, record-ci-tier (queue ref) 0; test:unit 1952/1952; check:schema PASS (C, 148; snapshot unchanged).
- PostgreSQL: dated-factors 12, schedule-store 21, schedule-inbox 14, ledger-dimensions 12, stock-books-receive 23, ledger-posting-coverage 17, document-tolerances 21, acct-doc-baseline 6, line-fill-member 1, migrations 10 (C; en_US 7/10 = snapshot order).
- Full CI [48921527992](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48921527992) at `78a704303`: red (shard budget). [48923562148](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48923562148) at `5ffadcd61`: success (99, 1 skipped).
