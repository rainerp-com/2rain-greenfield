# BATCH-248B — integration batch on top of 248A

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50626026152
Branch `packet/BATCH-248B` from `origin/packet/BATCH-248A` at `7d5fecbbd`. No workflow dispatched (hosted runners scarce): sandbox PostgreSQL 16 is the evidence. Node 22.23.5 (the image's; the 22.22.2 pin was not available).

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
- Found while gating, fixed: `UI-GAPS-1` `ui-gaps-task-sentence-shown` lacked the freeze page test POSTED-FREEZE-1 added under its name pattern (third kill declared). The section-blocks golden differed only in the release root (red on 248A's tip too): regenerated. The executed-file downloads in `ci.yml` reached 34 per paired digit (limit 32, red on 248A too): one step per digit; the four CI-EVIDENCE controls re-pointed and run red.

## Gates (final tree)

This lane's own gate counts were never written down. The evidence for this tree is in `BATCH-248.md`: the lane gates there ran on a tree that contains this branch's tip `7b7e30a63`, and the pull request's full runs.

## Controls to run on GitHub (on-demand expected-red job)

The manifests SOLE-OWNER-APPROVAL-1, STAFF-APPROVAL-MERGE-1, STAFF-DRAFTS-1, POSTED-FREEZE-1 and the two narrowed controls `author-reviews-own-design` and `role-self-approval-accepted`. Owed: no run of them on the merged tree is recorded.

## Not proven

The controls above on the merged tree; hosted timings of shards 157 to 162.

## Test it yourself

1. `PATH=/tmp/fakebin:$PATH node --import tsx --test --test-name-pattern="blank company" test/postgres/staff-sole-owner-approval.test.ts` (about 6 min): one person signs in, drafts a design, approves it alone with "Approve my own change"; the Builder then says "Approved by you, its author".
2. `… test/postgres/posted-freeze.test.ts` (about 10 min): an issued document's posted values refuse a change, with the field's name in the sentence.
3. `node test/helpers/expected-red.mjs run --manifest test/evidence/ROLE-PUBLISH-SIGNED-1.expected-red.json role-self-approval-accepted` (about 15 min): red with "the owner reviewed their own role".
