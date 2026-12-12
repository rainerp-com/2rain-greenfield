# TRAIN-8 - integration train: 5 Critical packets on TRAIN-7 (TIME-TOTALS-1 dropped), PR #279

Status: BUILT at full CI green (run 48946747680)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48946747680

Branch `packet/TRAIN-8` cut from `origin/packet/TRAIN-7` `817a998dc` (PR #276; landing order TRAIN-5 -> TRAIN-4 -> TRAIN-6 ->
TRAIN-7 -> TRAIN-8). Each member a two-parent `git merge --no-ff` at its tip, dependency order (P2P-1 already on TRAIN-7;
INT-1a before INT-1b). Each review, confirm (Fable, MERGE) and orchestrator ruling read on its branch; owner ruling
2026-12-11: a Fable confirm MERGE counts for Critical packets.

## Packets
| Packet | Tip | Train merge | Integrator items done |
|---|---|---|---|
| P2P-2 | `57c34ff2a` | `a20e9bc2b` | header proof split `-state`/`-xmin` + xmin subtest; `-original-reduces` reds on the stored row; Not-controlled list |
| INT-1a | `0fce7fe4b` | `8f143353a` | configure-on-another-resource test + `int1a-authority-resource`; unauthorized decider through the proof flow |
| INT-1b | `a043aa608` | `55950ec81` | 4 controls declare every red; CI detection = address-provider precedent (+test, control); `live()` fetch tripwire (+test, control) |
| RB-3a | `7226b1eba` | `c092c5721` | stored before-list for the bound field's role set + control; staff report read sealed READ ONLY (test + control) |
| CLOSE-1 | `fc19d3cb3` | `88d77eea7` | Close on the real 0147 count (2 tests, 2 controls); `close-one-writer-catalogue`; (4) recorded (no REVERSE-1) |

## Dropped (one line; branch stays for its lane)
- TIME-TOTALS-1 (`b7d8300d4`): merged `e557c7b47`, reverted `a31f1a094`. Its base FAB-GAPS-3-S1 (`56c3781f`, rides with it) pins
  X5-DOCGEN-2's invoice bill (`fab-gaps-3-s1` F1 follow-up 2, `fab-project-discovery` B24), and X5-DOCGEN-2 is not on the train
  (TRAIN-3 reverted it; the merge keeps it reverted), so both red; a fix changes their semantics. Lands after X5-DOCGEN-2.
  Its owed items (0140 renumber, self-parent test: create refused) are drafted, not applied.

## Merge conditions carried forward
- RB-3a (2): RB-1 rides TRAIN-9 (built in parallel on TRAIN-6). Whichever of TRAIN-8 and TRAIN-9 lands second adds RB-1's v4
  `columns` axis field and its via to report-authorization's permission list, with a test. TRAIN-8 does not add it.
- CLOSE-1 (1)/(4): REVERSE-1 is not on TRAIN-8. Whichever of CLOSE-1 and REVERSE-1 lands second adds the merged-tree due-reversal
  test and control, moves `ledger-document-post.test.ts:1016` to the close setter, and retargets `close-route-writer`.
- INT-1a: the OWNER-DECISIONS-2026-12-11 amendment (0151's named gate) is not on TRAIN-8 (that packet is FIX-confirmed); the owner's
  D2/D3 approval is recorded in INT-1a's record. P2P-2 (10) binds P2P-4/P2P-6.

## Migrations and rungs (TRAIN-9 renumbers after these if it lands second)
- 0149 progress_chain (P2P-2), 0150 connection_core, 0151 connection_mappings (INT-1a), 0152 ledger_books_close (CLOSE-1).
- Rung: PROGRESS_CHAIN_OPERATION_READER 109 -> 112 (TRAIN-4 holds 110, TRAIN-7 111). INT-1b, RB-3a: none.

## Shared files (mechanical)
- Lists: train side, then `regen-shared`; package.json test lists follow reachability-producers order.
- `app.authored.json` merged by key (INT-1a modules, CLOSE-1 Books, train surfaces); `app.compiled.json` re-derived; `--check` green.
- Tenant manifest keeps both sides' tables (P2P-2's `progress_chain_releases` restored after the first merge took one side).
- Re-recorded from the merged tree: booking-slot v1/v2 chain digests, X9 composed `releaseRoot` (as INT-1a and CLOSE-1 did).
- Shards (limit 480 unchanged): progress-chain-release 57 -> 68; ledger-dimensions, dated-factors 64 -> 76; ledger-close 64 -> 80.
- `document-posting-engines.ts` keeps TRAIN-4's booking-state floor and P2P-2's chain floor. No SQL function is replaced by two members.

## Gates (local, sandbox recipe)
- typecheck, eslint, prettier (all tracked files) green at `d2c9b7313`; regen-shared --check, renumber --check, expected-red validate green.
- test:unit 1888/1888 (`5d58755be`; later commits change PostgreSQL, compiler and integration test files and helpers only).
- test:compiler 235/236: the one red is the Node 22.22.2 pin (sandbox Node 22.23.5), as TRAIN-7. test:contracts 52/52.
- test:integration 448/452 after the section-blocks re-record: 3 byte-for-byte reds (billing-booking-possession, billing-rules x2)
  are red on TRAIN-7 too in this sandbox. test:agent 100/100 (booking-slot-assistant needs the fake-docker shim).
- PostgreSQL (fake-docker, C/en_US recipe): progress-chain 48, progress-chain-release 3, progress-quantity 21, connection-core 59,
  report-read-only 3, ledger-close 23, ledger-posting-coverage 18, stock-books-receive 23, signature-slot-consent-floor 12,
  address-connector 1, ledger-journal-core 41, open-item-posting 9, hosted-card-collection 1, open-item-accounts 10,
  staff-decision-registry 11, migrations 10, dated-factors 12, ledger-dimensions 12, the six report-* files; check-schema PASS (C).
- expected-red `--run`, all as declared: P2P-2 32, INT-1a 54, INT-1b 45, RB-3a 21, CLOSE-1 23; touched: INV-BOOKS-RECEIVE 25,
  ACCT-DOC-COVERAGE 18, SIGN-SLOT-CUSTOMIZE-S3 5 (SIGN-SLOT-CUSTOMIZE-S2's 8 not replayed: setup re-copy only).
- Full CI: round 1 [48890423483](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48890423483) at `3d6d21fb7` red
  (reversibility census, CLOSE-1 en_US snapshot pair), cancelled; round 2 [48892930882](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48892930882)
  at `34e442880` red (0152 date casts, one-writer control target, stock-books-receive UPDATE, address-connector buffer,
  progress-chain volume), cancelled; round 3 [48898387299](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48898387299)
  at `5a71f3bca` red (signature viewer grants); round 4 [48903210945](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48903210945)
  at `002aa9f68` success; round 5 [48907526544](https://github.com/rainerp-com/2rain-greenfield/actions/runs/48907526544) at `d2c9b7313`: success (110 green, 2 skipped). Later commits are records only.

## Gate fixes from CI and replays (semantics unchanged)
- CLOSE-1 0152: month starts by date arithmetic (ledger date pin); `close-route-writer` -> 0146's live writer (TRAIN-7 re-cut);
  one-writer control mutates the live setter under `IF false`. Reversibility census 176 (Close, Reopen: none/outward).
- stock-books-receive (TRAIN-7) sets closed_through via `setClosedThroughAsOwner` (CLOSE-1's trigger; never weakened).
- INT-1a's nothing-changes census follows its own 0151 (CLOSE-1's 0152 replaces a ledger routine).
- signature-slot-consent-floor: the viewer re-copies the issuer's grants before its authority subtest (RB-3a grants new
  report fields to list readers at activation). Archived-reader helper: `git archive -o` (HEAD outgrew a 128 MB buffer).
- progress-chain suite takes `LINEAGE_INSTALL_VOLUME`; section-blocks goldens re-recorded (release hash only).
- ACCT-DOC-COVERAGE `coverage-company-wall`, `-zero-not-missing` declare the new real-count subtest's red.

## Decisions
- Schema snapshot regenerated with C collation (`initdb --locale=C`): the CLOSE-1 merge had taken CLOSE-1's en_US order of the
  two `attest_booking_approval` overloads (CI round 1 schema drift); TRAIN-7 and CI carry the C order. Replay snapshot identical.
- `close-one-writer-catalogue` quotes with `$f$`: the runner's `String.replace` reads `$$` as `$`.
- Reconciled 9d51dad6e at 6d36eac58. Kept both inventories and ledger-dimensions on 81. Moved acct-doc-baseline from 64 (563 s) to 84 at 3ceef313e. Final estimates 463 and 420 s. Preflight 14 passed. Full PR merge ff6efa18b matched the tree and passed.
