# BATCH-250A — LABOUR-COST-1 joined onto batch 249; its review's medium items closed

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/BATCH-250A` from `origin/packet/BATCH-249` (`de76245d3`), LABOUR-COST-1 `98f5a8490` merged at `67f631f1f`, BATCH-249 (`ee31a7a89`) merged again at `acff6caba`. Critical (grants, migrations). Migrations 0215-0217 (provisional), rung 141 (provisional).

## What exists, what is missing, what this builds (≤ 20 lines)
- Exists: by-name marks (`apply/declare-permission-by-name.ts`), go-live narrowing of full roles (0217), write-needs-read (`semantic-operation-gateway.ts` `authorizeReadBack`), approvals that hide staged values (`serving-gateways.ts`).
- Missing (review): stock slips stayed with full roles (N1); rollback unmarked with no holder check (M1); approving without the read (M2); the demo full role kept marks (M3); workflow and composed-role reach of write-needs-read unknown (M4); seven roads not traced.
- Built: each item below, generic (any owner-built record type, any stock link). Follow-ups: line 'Not verified'.

## Merge (step 1), by meaning
- `ledger_record_pl`: 0215 starts from 0211's body and takes the packet's hunks. Against 0211: drop the `not_included` variable; "parts still out" counts issue lines only, minus put-back reversals, minus takes whose cost is in the lines, minus zero-value takes; new `putBacksWaiting` block; header comment. 0211's `postingRule.%` source and its comment are kept (script diff, two hunks only).
- `staff_selected_grants` (0216 vs 0197): one added `UNION SELECT permission_by_name_only(definition)`. `permission_by_name_only` is new.
- `staff_narrow_role_holders` (0217 vs 0195): `CREATE` → `CREATE OR REPLACE`; the role filter adds `OR applicationPermissions = "all"`. Nothing else.
- `staff_release_terms` (0217 vs the batch's 0207): only the unmark author-holds clause; comment now names 0207.
- `keepByNameFamilies(authored)` sits right after `previous.push(effectivePatch)` and before the batch's `onLastSetMember` call. The `opened` check stays in `#draft`; the one new path that opens marks (rollback) runs the same check.
- 25 re-pointed manifest entries name 0215-0217, each `original` once (`check:expected-red` OK, 4682 entries). Shards packed by `pack-postgres-shards` (172), regenerated; union: 408 files, every BATCH-249 ∪ LABOUR-COST-1 file present once (three files the batch split into parts are its parts).
- `declarePermissionByName` gets its change-set title and `permission` effect (the batch's `change-member.ts` required one).

## Review items → what changed
- N1: the family takes in the slip and return types every stock link of a marked type made (and their lines); the offer and card list them; unmarking a slip type alone while its record stays marked is refused. "Take from stock" on a prepared slip reads the record as the caller: `document-stock-executor.ts:388` → `#readReferences` cost reference read (policy denial → unavailable).
- M1: `rollback(…, actor)` refuses with `CUSTOMIZE_PERMISSION_BY_NAME_NOT_HELD` when the rollback opens a mark the operator does not hold; the result page says full-role holders given a role while it was live lose what it added and nobody who holds a full role regains a by-name permission at go-live.
- M2: `decide` returns the closed outcome `readRequired` for Approve when the person may not read the record (moves and staged changes, before anything is applied); the page shows Decline only and "You may not read this record, so you cannot approve this request. You can decline it; someone who may read the record approves it, and the owner always can."
- M3: demo provisioning revokes every by-name permission from `local-demo-full-release` (code only; no running demo touched).
- M4: a workflow identity holds its current-policy memberships (provisioned outside Customize), intersected with the approver's pinned grants and limited to its declared calls (`workflow-gateway.ts:117-200`). Holding only the update of an owner-built record it is refused (`current-policy-refused`); with the read it passes (`time-totals` test). No existing workflow suite is refused. A composed role that may add or change but not view is asked for the view by name when the role is made (`apply/staff-role.ts` `missingReadBack`). Decision: ask, not add.
- Traces: AI drafts closed (`customization-service.ts:2549` → `#draft` check 3327-3336, as the signed-in person; the CLI runs as the runtime identity). AI employees closed (`current-policy.ts:376-377`, intersection with the asking person). Upgrades closed by the signed terms (`0217:125-128`, 182-198); change sets by `openedByName` over whole releases and `0217:190-192`. Notifications closed (`personal-inbox.ts:162-166`, `discussion-inbox.ts:60-67`). Record history: no such page. Posted journal text: no memo column (`0071:114-185`); cost-object labels need the read (`0102:52`). Workflow approval tasks were OPEN (inputs shown with the operation permission only, `0070:588-607`): fixed in `workflow-worker.ts` (inputs hidden, Approve refused), control below.

## Controls (`test/evidence/BATCH-250A.expected-red.json`, each run red in lane)
`b250-n1-mark-takes-stock-types` 1 killed; `b250-m1-rollback-holder-check` 1; `b250-m2-approve-needs-read` 1; `b250-m3-demo-full-role-revoked` 1; `b250-m4-composer-asks-view` 1; `b250-trace-workflow-approval-hidden` 1. Each: restored suite green, mutation killed by its declared assertion.

## Gates (sandbox, Node 22.23.5 runtime; PostgreSQL 16.15, en_US.UTF-8)
- typecheck PASS; eslint 57 touched files clean; prettier clean on touched files (SQL/shell have no parser); `git diff --check origin/main HEAD` clean.
- Unit (Node 22.22.2, after the re-merge): 3294 pass, 0 fail (5 + 2809 + 480). Compiler (22.22.2): 235 pass, 0 fail, 1 skipped (on 22.23.5 the pin test is red: the sandbox's Node). Integration: 465 pass, 0 fail, 2 skipped.
- Architecture, per file (the aggregate hangs on a real-Docker check here): 37 files, 393 pass, 6 fail; the same 6 fail on the base: dependency-boundaries 3 (matrix pre-lock guard, needs real `docker ps`), repository-hygiene 1 and test-lock-observability 2 (matrix lease and lock deadlines).
- `check:expected-red` OK (4695 entries, 418 manifests); `regen-shared --check` and `pack-postgres-shards --check` current (172 shards).
- PostgreSQL (one at a time or two, Node 22.23.5, before the final re-merge, which touches posting-rule files only), pass/fail: permission-by-name 1/0; x30-approval-block 28/2 (below); approval-composes 11/0; purchase-approvals 1/0; stock-issue-cost-object 10/0; engine-grants-explicit 6/0; posting-rule-mirror-guards 1/0; ledger-record-profitability 7/0; ledger-cost-objects 8/0; open-item-line-cost-object 4/0; workflow-record-created-approval 1/0; staff-published-assignment-part-1/2/3 1/0 each; staff-sole-owner-approval 2/0; by-name-narrows-holders 1/0; from-blank-sale 1/0; from-blank-purchase 1/0; workflow-consumer 24/0; workflow-scheduled-field 17/0; filtered-aggregates 6/0; workflow-condition 19/0; staff-review-requests 1/0; staff-storage-refusal 2/0; time-totals 14/0.
- Schema: `check:schema` on the unchanged base is red here only on the order of the two `attest_booking_approval` overloads (glibc 2.39 vs the pinned image, as BATCH-248 found); the replay snapshot is identical on base and merged tree.

## x30-approval-block
28/30, one subtest (`staged changes bind the instant and zone reviewed…`) plus its parent: the sandbox's tzdata 2026e puts America/Edmonton at UTC−6 in January 2027 (Node ICU and Ubuntu PostgreSQL agree: 09:00 → 15:00Z); the pinned image's older tzdata gives 16:00Z. Not a code fault; the test's zone choice will break when the image's tzdata moves (follow-up).

## Test it yourself (under ten minutes)
1. Customize → build a record type with lines that take stock; mark its viewing permission "Only people given it by name". The review card lists the take and put-back permissions too.
2. Activate. A person with a full role no longer opens the record or its stock slips.
3. As someone who may decide a move but not read the record, open Record approvals: no Approve button, the sentence above, Decline works.
4. Make a staff role with "add" of that record type but not "view": Customize asks for the view by name.
5. Roll back the mark as someone who does not hold it: refused with a sentence naming the permission.

## Not verified
Full CI and browser suites; `check:schema` PASS (the base is red in this sandbox on the known `attest_booking_approval` overload order only, glibc 2.39 vs the pinned image; the snapshot carries the sandbox's base→merged delta onto the committed file); the slip unmark refusal is unit-only; no workflow that only updates runs end to end through a published workflow (direct dispatch test).

## Decisions
- Role composer asks for the view (refusal) rather than adding it silently.
- A rollback and a workflow approval follow the M2 ruling: no read, no approve; decline stays.
- The demo full role is revoked only the by-name permissions, not other explicit-only ones.
