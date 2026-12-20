# BATCH-248B — integration batch on top of 248A

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/BATCH-248B` from `origin/packet/BATCH-248A` at `7d5fecbbd`; 248A's later tip `e1297c042` merged again before the final push. No workflow dispatched (hosted runners scarce): sandbox PostgreSQL 16 is the evidence. Node 22.23.5 (the image's; the 22.22.2 pin was not available).

## What is in it (one merge commit each)

1. SOLE-OWNER-APPROVAL-1 `5bf6eae41`, with its r2 fixes: B1 (two controls narrowed), N1 (ADR-0006 "No wait (default until the owner rules)"), N4 (record lines).
2. CODE-SCAN-CLEAN-1 `d8bc8a3fa` (product `fb2bfbe00`). Only derived lists conflicted.
3. POSTED-FREEZE-1 `612054721`. It carries UI-GAPS-1 `3ec8de4c9` (plain refusals), which it was built and reviewed on; UI-GAPS-1 was not in 248A and enters with it.
4. STAFF-APPROVAL-MERGE-1 r3: 248A already contains `210aaed12` and the `upgrade-inserter-verifier-only` pin; it had not done I1, I2, I4. Done here (`2c7bc45e3`).

## Decisions

- Migration `0206_staff_sole_owner_approval` → `0209` (after 248A's 0206 fixed-asset, 0207, 0208). No other batch migration re-creates `staff_release_target`, `staff_apply_decision` or `staff_review_request_status`; 0207/0208 are byte-identical to the packet's 0204/0205, so 0209's bodies are the newest. Its comments and ADR-0006 now name 0207/0208/0209; the eight manifests moved with the file.
- Shards: `staff-sole-owner-approval` 160 (taken) → new `postgres-169`; `posted-freeze` 153 (three claimants) → new `postgres-170`, in all five files and the headers.
- `CLASSIFIED` 1432 → 1441 (+9 SQL entries of SOLE-OWNER-APPROVAL-1). Schema snapshots regenerated locally: no change from the auto-merged file.
- Hand-merged functions: `customize-screen.ts` `ScreenPatch` (reuse + ownApproval) and the overview cells (reuse list + own-approval mark); `customization-service.ts` `staffReviewRequestSentence` APPROVED (HARDEN-1's no-worker sentence in both own-approved and plain forms), `CustomizationStatus.patches` (reuse + `OwnApprovalMark`), the patches map (reuse + ownApproval), the publisher's self-approval query (HARDEN-1 upgrade-author clause + `sole_owner` column) and its check; `staff-field-preview.ts` banner union + `ownApprovedChanges` in `givenUp`.
- B1: `author-reviews-own-design`, `role-self-approval-accepted` now replace only the two refusals (`NULL; END IF; END IF; END IF;`, one line: the loader refuses a line starting `END`).
- I1: `STAFF-DRAFTS-1` `worker-trusts-runtime-admission` declares the witness refusal; `staff-review-requests.test.ts` first-pass assertion carries that sentence. I2: record claim head `210aaed12` plus three paths. I4: storage-refusal comment says 403; OWNER-SEAT-2 names 0208.
- Found while gating, fixed: `staff-second-approver` was red on SOLE-OWNER-APPROVAL-1's own tip (the journey now spends the identity server's per-address allowance, 30 a window on one loopback address, before the second approver confirms); it now lets the window pass first, as it already did later. The two reviewer paths of `staff-passkey-review.ts` do the same (from-blank-purchase measured 31 requests on 248A and here). The allowance is unchanged.
- Also found while gating, fixed: `UI-GAPS-1` `ui-gaps-task-sentence-shown` lacked the freeze page test POSTED-FREEZE-1 added under its name pattern (third kill declared). The section-blocks golden differed only in the release root (red on 248A's tip too): regenerated. The executed-file downloads in `ci.yml` reached 34 per paired digit (limit 32, red on 248A too): one step per digit; the four CI-EVIDENCE controls re-pointed and run red.

## Gates (final tree)

- typecheck (5120 MB) exit 0; eslint and prettier clean on the 63 touched code files and touched JSON/MD; `regen-shared --check` current; `expected-red validate` OK (4531 entries, 399 manifests); schema snapshots regenerated locally from 209 migrations: no change.
- Unit/integration touched: customize-screen, linear-text, posted-freeze, resource-allocation, sole-owner-sentences, ui-gaps-1, visible-text, surface-runtime-contract, workflow-host, surface-data-binding: 338/338 (after the golden).
- Architecture, all files: 388/396. The 8: six of this sandbox (below) and the two press-law baseline tests red from 248A (below). The executed-file download test is green after the split.
- PostgreSQL (sandbox 16), merged tree: staff-sole-owner-approval 2/2, staff-published-assignment 3/3, staff-review-requests 1/1, staff-storage-refusal 2/2, posted-freeze 1/1 (563 s), catalog-extras 1/1, document-stock-return 10/10, item-flow 7/7, item-stock 1/1, locations 1/1, open-item-issue-confirmation 4/4, replenishment 1/1, stock-issue-cost-object 5/5, staff-second-approver 1/1, staff-deposit-settlement 1/1, staff-stock-cycle 1/1.
- Red, also red on 248A's tip (its record: batch 247's verification cleanup refuses the supplier bill-and-payment probe in the staff worker): staff-owner-activation 0/1 (`MODULE_ARCHIVE_RESTRICTED`), staff-receipt-payable 0/1 (`MODULE_REVISION_CONFLICT`), from-blank-purchase 0/1 ("the patch was not prepared for review", after the allowance fix).
- Controls run red as declared and restored, final code: SOLE-OWNER-APPROVAL-1 11/11 (the 7 recorded + the 4 later); re-pointed: role-self-approval-accepted, second-approver-authored-patch-refused, refused-decision-shown-not-applied, owner-seat-changed-terms-not-applied, staff-registry-consume-kind, x42-s2-post-lock-expiry, publisher-activates-author-approved; STAFF-DRAFTS-1 worker-trusts-runtime-admission (I1); POSTED-FREEZE-1 15/15 + REVERSE-1 reverse-needs-review-words; UI-GAPS-1 4/4; CI-EVIDENCE-DOWNLOADS-1 3/3 and CI-EVIDENCE-ATTEMPT-1 executed-file-prior-attempt. Total 43 red.

## Controls to run on GitHub (on-demand expected-red job)

Not runnable here, because the restored suite is red on 248A's tip: OWNER-ACTIVATION-1 `author-reviews-own-design` and `worker-picks-up-self-approved-row` (staff-owner-activation), OWNER-JOURNEYS-2 `purchase-author-reviews-own-design` (from-blank-purchase). Also all of SOLE-OWNER-APPROVAL-1, POSTED-FREEZE-1, UI-GAPS-1, STAFF-DRAFTS-1 and the re-pointed entries above, on the hosted job. Files: the 19 PostgreSQL files above plus staff-approver-raise, staff-decision-registry, staff-company-memberships, staff-owner-activation-recovery, ledger-document-post, and `test/architecture/expected-red-live-target.test.ts`.

## Not proven

- The three controls above, and the B1 narrowing of `author-reviews-own-design` (its twin `role-self-approval-accepted` ran red as declared).
- Hosted CI, the full PostgreSQL and browser suites, Node 22.22.2 byte-for-byte digests; `scripts/check-records.sh` (this clone is shallow: it cannot read an old merge parent).
- 248A's preparation red (three files above) is not fixed here; it needs an owner in batch 247.
- Architecture failures that are this sandbox's, not the tree's: three pre-lock guards and the lock wait (the fake docker has no `ps`), two unwritable-lease checks (run as root). The press-law baseline (`fixed-asset-review.ts`, `ledger-capability-executor.ts` PRESS013) is red from 248A's fixed-asset files, untouched here; the baseline was not raised.
- SOLE-OWNER-APPROVAL-1's open Low items (L3 lock order, N2 moving window, N3 role revocation, N5 HTTP 409 test) stay open. UI-GAPS-1 entered without its own read in this brief.

## Test it yourself

1. `PATH=/tmp/fakebin:$PATH node --import tsx --test --test-name-pattern="blank company" test/postgres/staff-sole-owner-approval.test.ts` (about 6 min): one person signs in, drafts a design, approves it alone with "Approve my own change"; the Builder then says "Approved by you, its author".
2. `… test/postgres/posted-freeze.test.ts` (about 10 min): an issued document's posted values refuse a change, with the field's name in the sentence.
3. `node test/helpers/expected-red.mjs run --manifest test/evidence/ROLE-PUBLISH-SIGNED-1.expected-red.json role-self-approval-accepted` (about 15 min): red with "the owner reviewed their own role".
