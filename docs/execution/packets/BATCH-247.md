# BATCH-247 — integration batch 247

Status: BUILT (local gates green; the pull request's full CI decides)
CI tier: full https://github.com/arpabove/arp/actions/runs/50611346376
Branch `claude/batch-247`, from `packet/BATCH-247A` (`4c841848e`), with `packet/BATCH-246` at `458a83368`, then `e1811f1bb` (records only), merged in.

## What is in it (one merge commit each)

1. BATCH-247A: ACCOUNTING-WIRING-1 and -2, PUBLISH-SET-1, SHARED-RECORD-TYPE-1 (its own record says how they were joined).
2. BATCH-246 at `458a83368`, with the real migration 0203.
3. CANCEL-EFFECTS-1 at `5d1033ef6`, PUBLISH-SPEED-3-CLEANUP at `a844ebafc`, FIXED-ASSETS-WIRING-1 at `bd49b2c6a`.

## Numbers the integrator set

| What | In the packet | Here |
| --- | --- | --- |
| Bank completion review (247A) | migration 0204 | 0204 |
| CANCEL-EFFECTS-1 | 0203 | 0205 |
| FIXED-ASSETS-WIRING-1 | 0201 | 0206 |
| `publish-set`, `combined-business-publish-set-1..3`, `shared-record-type` | shards 154 to 158 | 156 to 160 |
| `cancel-effects`, `move-kind-marked`, `cancel-effects-lines` | 153 to 155 | 161 to 163 |
| `verification-cleanup-order` | 153 | 164 |
| `fixed-assets-product` | 116 | 116 |
| `bank-reconciliation` | 138 (247A), 136 (246) | 160, 240 s |

`bank-reconciliation` fits neither old shard: 246 filled 138 (438 s), and 136 held it at the old file's 111 s, before ACCOUNTING-WIRING-2's tests. The 240 s is an estimate, not a measurement.

Reader rung 139 (CANCEL-EFFECTS-1) stays; no other packet adds one. The release is rebuilt on batch 246's lineage with one new entry; 247A's unshipped build (`73af7596…`) is dropped. The X9 composed root is re-pinned (four fixed-asset Tasks).

## Taken from the review of 247A (accepted at `4c841848e`)

- M1: every drafted change set opens its review page from the Customize list ("Review the set", or "Review sharing"), so effects past the assistant's ten can be read before approving. Its test and the control `publish-set-review-page-unreachable` are new; `publish-set.test.ts` also compares the reopened set with the draft.
- L1: reopening a set compiles only its last step with the preview flag, so the steps before it stay cached.
- L4: three BANK-RECONCILIATION-1 claims now say 0204.
- Follow-ups, not done: L2 (the limits of 8 shared types, 128 parts and 64 choices did not grow with the cap of 100, so a large shared set is refused in poor words) and L3 (a refused member is numbered in the resolved set, not in the set the person sent).

## Functions merged by hand

- `platform.contact_decision_edge` (SQL): 0205 re-declares the body of 0203 whole and adds one clause: while the record type or one of its lines owns a booking role, the customer's door makes no move marked as cancelling and no move out of a released role's states. 0203 is not edited. The clause sits before the calculation clause, so the older controls keep their exact text.
- `applyCustomerLink` (`apply/document.ts`): the stock and calculation refusals first, then the booking refusal, the order compile uses.
- `cancelMarkProblem` (`apply/move-meaning.ts`): also refuses marking a move a decide link names while the record type holds stock, with the stock sentence. It asks `customerDecisionStaffOnly`, and also whether any hold exists, because the form asks before apply has added the move to the hold's release moves.
- `LedgerAction` (`ledger-capability-executor.ts`): both sides declared `localDemoOwnerWithheld`; one declaration is left. Fixed assets are withheld from the demo manager, as stock setup is.
- `packages/canonical-model/src/fixed-asset-capabilities.ts` (new): the fixed-asset steps, capability ids and argument keys, moved out of `domain/src/bookkeeping/fixed-assets.ts`. The gateway's executor and review imported them from the domain module, which the press law refuses (PRESS013). No value changed.
- `CAPABILITY_ENGINE_GRANTS`: 246's explicit-only bank rows plus the four fixed-asset rows.
- `move-kind.test.ts`: CANCEL-EFFECTS-1's split (no case lost). `record-state-writers.test.ts` needs no row: 0205's edge writes nothing.

## Controls

- New: `cancel-effects-decide-cancels-sql`, `cancel-effects-decide-released-sql` (the 0205 clause, two branches) and `cancel-effects-mark-ignores-stock-hold`.
- `fa-wiring-close-unfinished` declares a third kill, the scrap test: with the mutant November closes with nothing posted, so the disposal's review refuses a skipped period and the test fails with "an asset could not be scrapped without proceeds". The message is read from the code; the hosted run 50586928276 named only the test.
- Re-pointed to 0205, the live definition: six X14 edge controls and three of HOLD-WRITERS-1.
- Re-pointed to PUBLISH-SET-1's wording of the same lines (247A had left them stale): `link-later-required-refused`, `link-later-first-party-refused`, `rechecked-once-per-save`.
- Re-pointed to the split downloads below: the three of CI-EVIDENCE-DOWNLOADS-1 and `executed-file-prior-attempt`.

## To run on GitHub (nothing here ran PostgreSQL suites or controls locally)

- Files: cancel-effects, cancel-effects-lines, move-kind, move-kind-marked, hold-writers, customer-link-decisions, resource-allocation, resource-allocation-writers, verification-cleanup-order, fixed-assets, fixed-assets-product, ledger-close, bank-reconciliation, bank-reconciliation-product, ledger-intercompany-gateway, publish-set, combined-business-publish-set-1 to -3, shared-record-type, engine-grants-explicit, staff-owner-seat-boundaries.
- Controls: the manifests CANCEL-EFFECTS-1, FIXED-ASSETS-WIRING-1, fixed-assets-1, PUBLISH-SPEED-3-CLEANUP, the nine re-pointed to 0205, the three re-pointed to PUBLISH-SET-1's lines, and `publish-set-review-page-unreachable`.

## What the merged tree's own tests named

- CI's evidence downloads took two final digits each; with 164 shards a pair holds 33 or 34 files, over the limit of 32. Each digit now has its own download. The limit stays.
- First full run (50607922749): the publish clean-up could start a group twice and archive a parent before its live child, so a supplier-bill design was refused; fixed, control `publish-speed-3-started-once`. Also the five fixed-asset capabilities classified, and the lineage volume for every order-entry fixture. Second full run (50611346376, cited above): every job green except shard 137, whose `billable-sources` ran out of its 1,500 s on one runner that was five times slower at every step (checkout 120 s against a median of 27 s); the same file passed on the same SHA in 8 minutes (50615023917). The head that adds this line runs in full again.
- Counts and digests of the shipped application moved by the four fixed-asset Tasks and three permissions: combined-business-compose, compile-perf-combined, both booking-slot replay fixtures (on 246's definition this code still gives the old digests) and four AI-COVERAGE rows.
- The census of change-document readers (G16-S2) gains release verification, with a check that it returns only a probe record's type and id.

## Records that need the pull request's run URL

`CI tier: pending` is refused on a queue branch. Eight records: ACCOUNTING-WIRING-1, ACCOUNTING-WIRING-2, BATCH-247, CANCEL-EFFECTS-1, FIXED-ASSETS-WIRING-1, PUBLISH-SPEED-2-DESIGN, PUBLISH-SPEED-3-CLEANUP, SHARED-RECORD-TYPE-1.

## Not proven

- The new 0205 clause and its subtest have not run against PostgreSQL; the schema snapshot was generated with all 206 migrations, which proves only that they apply.
- The hosted times of shards 156 to 164 and of `bank-reconciliation`. `resource-allocation` and `staff-published-assignment` are near or over the single-file time ceiling, as in batch 246.

## Test it yourself

1. Customize: ask the assistant for a set of more than ten changes. Open Customize, press "Review the set": every effect is listed. Approve from there.
2. Bookkeeping, as the owner: register an asset, run a month's depreciation, dispose of the asset. Admin without the fixed-asset permission is refused.
3. On a record type that holds bookings, mark a move that a customer link decides as cancelling: it is refused, and the message says why.
