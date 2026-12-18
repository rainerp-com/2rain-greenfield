# OWNER-ACTIVATION-1 — An approved design goes live without a publishing-service call

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Base: `357561176` on `claude/batch-239`. Branch `packet/OWNER-ACTIVATION-1`. No migration, no grant, no Critical file edited.

## Choice (written before building)

1. Shape: automatic. One worker tick, `runApprovedActivations`, picks up every approved staff attempt in its realm that has no outcome yet.
2. It needs no request from the signed-in owner, so no permission is read, added or widened, and no ERP request gains a database role.
3. Discovery runs on the existing verifier login (`north_star_activation_verifier`), the same login that already records staff approvals.
4. If the attempt still needs storage, the existing materializer login runs the unchanged `executeApprovedAttempt` for that attempt's own preparation.
5. The worker re-checks the approval itself (`module_storage_read_approved_attempt`), so a wrong attempt id cannot be prepared.
6. Activation is the unchanged `activateDecisionAttempt`: lineage check, `awaitsStorage`, then the kernel's `activate` and verification.
7. Without the materializer the tick only reports `STORAGE_NOT_READY` and leaves the approval usable, as today.
8. A signed-in "Make it live" action was rejected: it adds a form, a permission question and a request record for the same end state.
9. Production runs it as `staff activations` with the two existing logins; no migration, no grant, no Critical file edited.
10. The tick takes no attempt id from a caller; replay finds a finished verification and does nothing.

## Claims

- After a second person approves by passkey, one activation tick prepares storage, swaps and verifies; the signed-in reader sees the new release only after `SWAPPED_VERIFIED`, and the owner posts a bill on it (`test/postgres/staff-owner-activation.test.ts`).
- The test makes zero publishing-service calls and gives the worker no attempt, patch or preparation.
- Unapproved: a tick after submission finds nothing; the release is unchanged.
- Self-approved: the author, given membership and approver eligibility, cannot open a review of their own design; a tick finds nothing.
- Another tenant's tick finds nothing; the verifier refuses an attempt id that does not exist.
- Storage not ready: two ticks without the storage worker report `STORAGE_NOT_READY` with no outcome, swap or verification; the next full tick activates that same approval.
- Replay: the next tick returns nothing; outcome, swap (1) and verification (1) counts are unchanged.
- The supplier journey (`staff-supplier-settlement`) now goes live through the same tick instead of `CustomizationService.activate`: 123 s locally against 122 s before.

## Controls (`test/evidence/OWNER-ACTIVATION-1.expected-red.json`, all three run red then restored)

- `activation-tick-ignores-unprepared-storage`: removing the `awaitsStorage` early return in `activateDecisionAttempt` kills the journey (`STORAGE_NOT_READY`).
- `activation-tick-replays-verified-attempt`: removing the finished-verification filter from discovery kills it (`replay re-activated`).
- `author-reviews-own-design`: disabling the maker check in `staff_release_target` (0092) kills it (`self-approved: ...`).
- No single mutation reaches the other-tenant claim: the discovery filter and FORCE row-level security on attempts and approvals each hold it alone.
- No mutation reaches the unapproved claim in this diff: an attempt row exists only with its approval (FK), and discovery reads attempts only.

## Gates (in lane)

- `tsc --noEmit` (NODE_OPTIONS=--max-old-space-size=5120): 0 errors. ESLint and Prettier on the 8 touched files: clean.
- PostgreSQL: `staff-owner-activation.test.ts` 1/1 pass (113 s); `staff-supplier-settlement.test.ts` 1/1 pass (123 s).
- `test/architecture/test-reachability.test.ts` 23/23. `node scripts/regen-shared.mjs --check`: current (after regenerating the expected-red classification). Expected-red: 3/3 reproduced (11 min).
- Full CI not run here; it rides the orchestrator batch.

## Test it yourself

1. Install PostgreSQL as in the lane brief, then run `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/staff-owner-activation.test.ts`.
2. Expect one passing test, about two minutes. It signs in an owner, builds a supplier bill design, sends it for review, has a second person approve it, runs the activation worker and posts a 12.34 bill against expense and payable.
3. To see a refusal, change the second `activations()` call in the test to `activations({ storage: false })`: it reports `STORAGE_NOT_READY` and the bill step never runs.
4. In a deployment: set `STAFF_ACTIVATION_DATABASE_URL` and `STAFF_MATERIALIZER_DATABASE_URL`, then `corepack pnpm --filter @north-star/api staff activations` prints one line per approved attempt.

## Not verified

- The worker path does not run the publishing service's extra checks (upgrade base, agent operations, stored structure cycles, report-index readiness, active restriction roles). It is the same path as the existing `staff activate <attempt>`.
- Nothing schedules `staff activations` yet; a deployment must run it after `staff decisions`. The test runs one tick where the scheduler would.
- Company boundary: a release is tenant-and-environment wide, so no company case applies to activation.
- No CI run of the new file; its estimate (150 s, shard postgres-102) is from one local run.

## Decisions

- Automatic tick over a signed-in "Make it live" action: no permission, no form, same kernel path.
- New file placed in shard postgres-102 (265 s used); postgres-84 was already full.
- A failure for one attempt is reported as `refused` and the tick continues with the next.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"OWNER-ACTIVATION-1","base":"357561176e49d9221cf1c4949e28b3ce22f8dc66","head":"bdbc9297f3d88237c42ae798a323527fbfcd502d","changedPaths":["apps/api/src/staff-decisions.ts","apps/api/src/staff-main.ts","docs/operations/staff-signin.md","test/helpers/staff-browser-fixture.ts","test/postgres/staff-owner-activation.test.ts","test/postgres/staff-supplier-settlement.test.ts","test/evidence/OWNER-ACTIVATION-1.expected-red.json","test/architecture/expected-red-live-target.test.ts"],"symbols":[]}
```
