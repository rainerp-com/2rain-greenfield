FIX LANE OWNER-ACTIVATION-1. Continue branch packet/OWNER-ACTIVATION-1 from its current tip (git fetch origin; git switch packet/OWNER-ACTIVATION-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/L3.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
NOTE: this packet was ACCEPTED at 3a68f1910 and is being merged as-is. Do NOT change branch packet/OWNER-ACTIVATION-1. Work on a NEW branch packet/OWNER-ACTIVATION-2 cut from origin/packet/OWNER-ACTIVATION-1 (own record, same rules; line 3 status as usual, no 'review fixes done') and close what the review left: the worker loop actually started as a process by the deployed composition (and proven by a test that runs it as a process); a swap cut before verification is finished by the worker so an approved change goes live with no operator command; transient refusals do not count toward the permanent give-up, and a permanent give-up is visible to the owner on the Customize screen with the reason; expired or superseded approvals are not rediscovered forever; installer, verifier and materializer logins separated as the first fix brief asked (or say precisely why one process must hold them and what limits it); the record states that staff-approved upgrades are auto-activated and the owner setting that turns that off. This retires the from-blank debt serviceActivatesApprovedRelease (see origin/packet/FROM-BLANK-JOURNEYS-1 test/helpers/from-blank-debts.ts): retire it in the journeys if you can.

===== REVIEW =====
VERDICT: ACCEPT 3a68f1910477fa28a63f61d42981c769a7db8d82

Re-review of packet/OWNER-ACTIVATION-1 after the fix round. Reviewed tip 3a68f1910477fa28a63f61d42981c769a7db8d82, merge-base 357561176 (expected). Read-only review: no test was run; every statement below is from reading the code at that SHA.

## The four earlier findings

1. Go-live checks skipped: FIXED. `runApprovedActivations` (apps/api/src/staff-decisions.ts:293) no longer calls the kernel. It calls `PostgresCustomizationService.activateApprovedAttempt` (packages/postgres-provider/src/customization-service.ts:3172), which resolves the patch and runs the one `#activate` body with the approval pinned to the attempt (`$9`). Upgrade base, agent operations, lineage, stored-structure cycle, storage execution, report-index readiness, restriction roles and `activateWithExactSwapTrigger` are the publish path's own lines, not copies. The unpinned path (`activate(patchId)`) is unchanged (`$9 IS NULL`).
2. Inventory scopes not moved: FIXED. Same routing reaches `#swap` -> `reconcileInventoryScopeToPointer`; the journey posts a priced stock receipt after the worker's go-live.
3. Unpinned discovery filters: FIXED for both filters (forged self-approved row, forged row without staff proof; one control each). The "unapproved" and "other tenant" controls were declined with a stated reason (see Controls).
4. Not scheduled: PARTLY. `staff worker` (apps/api/src/staff-main.ts:131) loops `runStaffWorkerPass` every 30 s and is documented in docs/operations/staff-signin.md. Nothing in the repository starts it (no launcher exists for any `staff` mode), and the loop, its env wiring, `readStaffRelease` and the exit codes have never been executed: the test calls the pass function through the fixture. Treat "approval alone leads to go-live" as true only where an operator runs that service.

No silent defect of medium or higher severity found. Do the following in the next touch of this code; none blocks the merge.

## Low / loud defects (fix expected)

L1. A swap that commits but is cut before verification is no longer finished by the worker. staff-decisions.ts:293 -> customization-service.ts `#locked` -> `#repair` (3530): `readPointer` reads the physical pointer, `reconcileInventoryScopeToPointer` joins the verified serving pointer, so it returns null and every pass refuses `CUSTOMIZE_ACTIVATION_UNVERIFIED`; after five passes the attempt is `GAVE_UP`, and every later approval refuses the same way. The 804e2afa3 tick resumed verification through the kernel; this one cannot. Scenario: worker process is killed between the kernel's swap commit and its verification. Result: signed-in readers keep the previous verified release (the serving pointer in verified-release-generation.ts stays on the last verified generation, so nothing wrong is served), but nothing goes live again until an operator runs `staff activate <attempt>`; I found no other caller that finishes the verification. Fix: at the start of a pass (or on `CUSTOMIZE_ACTIVATION_UNVERIFIED`) resume verification of the swapped-unverified attempt on the verifier login (`activateDecisionAttempt`, safe because the swap is already committed), then let the next `#locked` reconcile scopes. Add a test using the existing `beforeSwap`/`afterSwapBeforeScope` hooks.

L2. A cut after verification but before the scope move is never repaired by the worker. The attempt is `SWAPPED_VERIFIED`, so discovery (staff-decisions.ts:318-321) drops it; `#repair` only runs when something next enters the service's `#locked` (a later activation by the worker, or a draft/submission on a host that holds the service). The publish path has the same cut; the difference is that the worker is now the only automatic caller. Scenario: process dies at `afterSwapBeforeScope`. Result: stock postings refuse `INVENTORY_POSTING_RELEASE_MISMATCH` until then. Fix: each pass runs the service's repair once (a small `reconcile()` entry on the service that is `#locked(() => undefined)`), independent of discovery.

L3. `GAVE_UP` is permanent for transient causes and invisible to the signed-in people. staff-decisions.ts:335-345: `CUSTOMIZE_ACTIVATION_WAITING` (in-flight writes), a 2.5-minute database blip, or the materializer being down count toward the limit; after five the approved design never goes live until a restart, and only stderr says so. Fix: do not count retryable refusals (`CUSTOMIZE_ACTIVATION_WAITING`, `CUSTOMIZE_ACTIVATION_UNCONFIRMED`, connection errors) toward the limit, or expire the count after a time; record the give-up where the approver's "Find receipt" can show it.

L4. Approvals that can never activate are rediscovered forever. Discovery has no `expires_at`, fence or kind condition, and the service's refusals write no terminal outcome. Expired approvals, approvals superseded by another go-live (stale `expected_fence`), a second approval of an already-live patch (the already-live shortcut at customization-service.ts:3212 returns `activated` without that attempt verifying -> reported `FAILED`), and staff approvals with no Customize patch (`patch` null -> `CUSTOMIZE_NOT_APPROVED`) each produce five refusals and then a `GAVE_UP` line on every pass for the worker's lifetime, and make `staff activations` exit 1 forever. Fix: filter discovery on `approval.expires_at > clock_timestamp()` and the current pointer/fence, and skip rows with neither `staff_review_patch_id` nor `customization_upgrade_id`.

L5. `describeRefusal` (staff-decisions.ts:384) classifies by `/^[A-Z][A-Z_]+$/`: Node errors `ECONNREFUSED`, `ETIMEDOUT`, `ECONNRESET` are reported `REFUSED`, so `staff activations` exits 0 on a dead database. Fix: `REFUSED` only for `CustomizationServiceRefusal` / `ModuleStorageMaterializationError` instances.

L6. One-shot `staff activations` builds a fresh failures map per run, so the retry bound never applies to a cron-style deployment. Say so in the doc or persist the count.

L7. The self-approval filter compares the approver to `initiating_human_id`, which `applyStaffDecision` (staff-decisions.ts:186) writes from the release's maker (`tenant_releases.created_by`), not the patch author. The record's wording "other than the author" is stronger than the filter. The real refusal is 0092's review check (maker OR patch author). Fix: in `activateApprovedAttempt`'s lookup also refuse when the approver equals the patch's `authored_by`, so the service does not rely on discovery alone.

L8. The worker process holds the installer-owned login (`STAFF_PUBLISHING_DATABASE_URL`), the verifier login, and derives runtime, materializer and module-runtime logins with an empty password (`rolePool`, trust authentication). Fix item 5 asked for logins kept separate; routing through the publishing service made that impossible in one process. `assertPilotDatabase` is not run on the publishing login. This is an owner ruling, listed in the final message; at minimum assert the publishing login's database and realm and document that the worker is as privileged as the installer.

L9. A pass that throws (discovery, `assertPilotDatabase`, a connection drop) ends the loop non-zero; with no supervisor, go-live stops. Document that the service needs restart-on-failure, or catch and back off.

## Announce-themselves (one line each)

- staff-main.ts `worker`/`activations` modes are unexecuted code: add one test that spawns `staff activations` against the fixture database.
- Default release paths (`../../web/release/app.*.json`) must match what the deployment installed; a mismatch refuses every activation loudly.
- Record line "No migration, no grant, no Critical file edited" is right; `CLASSIFIED` 1229 -> 1230 will conflict with any other packet adding migration-targeted controls (regenerate at integration).
- The worker also makes staff-approved upgrades live (`coalesce(prep.staff_review_patch_id, a.customization_upgrade_id)`, customization-service.ts:3183), not only owner designs; the record does not say so.
- No reader-rung numbers and no migration are claimed.
- Record-claim head is f737c3a3f, tip is 3a68f1910 (record-only commit after it); acceptable.

## Controls

Genuine: `worker-skips-restriction-role-check`, `worker-skips-exact-swap-trigger-check`, `worker-skips-inventory-scope-move`, `worker-picks-up-self-approved-row`, `worker-retries-past-limit`, `activation-tick-replays-verified-attempt`, `author-reviews-own-design`.

Weak:
- `worker-skips-storage-preparation`: could not determine by reading what the mutant does. The only `STORAGE_NOT_READY` guard is in `activateDecisionAttempt` (staff-decisions.ts:249), which the worker no longer uses; with the service's storage step removed the swap is attempted directly. Either outcome (a kernel refusal with another reason, or a go-live) fails the same assertion message `storage not ready`, so the manifest cannot tell them apart. Make the test assert `untouched()` with its own message and expect that, so the control proves nothing went live.
- `worker-picks-up-unrequested-approval`: with the discovery filter removed the service's own `staff_proof_id IS NOT NULL` still refuses; the red is a non-empty result list (a `REFUSED` entry), not a go-live.
- Other-tenant: the test ticks a second tenant that has no attempts, which would pass even with the tenant filter removed if row-level security were also off. No control; the record says so.
- Unapproved: no control; the record's reason (attempt rows exist only with an approval) is accurate.
- Untested go-live checks through the worker: upgrade base, agent operations, stored-structure cycle, report index (same code as publishing; stated in the record).

## Generic?

Yes. The worker and `activateApprovedAttempt` are keyed on attempts and patches only; nothing names a record type, industry or tenant. Any Customize change (AI-drafted or Builder-made) that reaches a staff approval goes live the same way.

## Framing

The template's "silent" threshold steered the verdict: L1-L4 leave an approved design not live with only a stderr line, which the signed-in owner cannot see. They are loud to an operator and serve nothing wrong, so they are listed as low, but they are the gap between this packet and "no operator".
