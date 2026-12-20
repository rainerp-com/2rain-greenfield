# HARDEN-1 — Fix-forward of the c47003ed9 Critical read, and code scanning's open findings

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Base: `c47003ed9` (origin/main). No migration. No grant or permission added or widened.

## What exists, what was missing, the slice (≤ 20 lines)

- Exists: `staff services` (`apps/api/src/staff-services.ts`) starts `identity,erp,worker` by default under one OS account; the only protection is an environment-name filter. Worker FAILED reasons were the raw exception text, stored in append-only `platform.staff_activation_give_ups` (0190) and shown on Customize (`staff-decisions.ts:519`). A failing give-up insert threw out of the pass on every pass. 0190's trigger, policy and grants had no behavioural test. The publisher's self-approval check (`customization-service.ts:3254`) joined the patch author only, never an upgrade's `authored_by`.
- Missing: refusal of the unsafe composition; a fixed failure sentence; a give-up write that never stops the pass; 0190 behaviour tests and controls; an upgrade-author refusal; linear forms of five flagged regular expressions; the minimatch advisories.
- Slice: exactly the brief's five points, no behaviour change beyond them. Follow-ups listed under "Not verified".

## Claims

1. M1. Default `STAFF_SERVICES` is `identity,erp`. `assertSeparateWorkerAccount` refuses before any process starts: `worker` beside `identity`, `erp` or `contact`, or any of those while the supervisor's environment holds a worker `*_DATABASE_URL`, unless `STAFF_SERVICES_SHARED_ACCOUNT=accept-worker-beside-internet-facing` (any other value accepts nothing and says so). `docs/operations/staff-signin.md` gives the recommended shape (worker as its own service under its own account) and says the environment filter is not isolation. Callers checked: `staff-main.ts` (unchanged), the recovery test (`STAFF_SERVICES=worker`, still allowed), unit test; no script, image, compose file or systemd unit uses `staff services` (`analysis/image/Dockerfile` does not). No deployment or demo touched.
2. L1. FAILED stores `UNEXPECTED_ACTIVATION_FAILURE` (a fixed sentence); the result's `detail` (worker log only) drops quoted values, addresses and password-like settings and keeps PostgreSQL's code/table/constraint/column/routine. `STAFF_WORKER_PASS_FAILED` uses the same redaction. REFUSED keeps its coded reason.
3. L3. A give-up insert that fails is reported `FAILED` with `GIVE_UP_NOT_RECORDED` and retried next pass; it never throws out of the pass. The insert coalesces a blank reason to `no reason given`; a blank refusal reason becomes the fixed sentence.
4. L2. The recovery journey now proves 0190 as behaviour: each login reads only its tenant's row (another tenant in the same environment reads none, cannot write); runtime INSERT is denied; verifier UPDATE/DELETE denied; owner UPDATE/DELETE/TRUNCATE raise `giveUpImmutable`; a verified attempt and an attempt with no staff proof raise `giveUpNotStaffAttempt`.
5. Upgrade author. Reachable: `draftUpgrade` reuses any release already staged for the candidate root (`composed-application-runtime.ts:1834`, `customization-service.ts:1022`) and records `authored_by` as the current person (`:1115`), so the upgrade's author can differ from the release's maker (`staff_release_terms` 'maker' = `tenant_releases.created_by`), and neither discovery nor the publisher compared the upgrade author. Now `activateApprovedAttempt` refuses `CUSTOMIZE_NOT_APPROVED` when the approver is the upgrade's `authored_by`. The journey forges G as an upgrade drafted by its approver over a release made by someone else and observes the refusal and no swap. No migration needed: the go-live is refused; the approval row itself remains possible (follow-up below).
6. Code scanning (alerts API returned 403 to this session; judged from the brief's list):
   - `presentation-revision.ts:170` `/^_+|_+$/gu`: quadratic on long `_` runs (old form 661 ms at 20 k chars); replaced by `withoutEdges` (`canonical-model/src/linear-text.ts`).
   - `posted-charge-values.ts:85` `/0+$/u`: input already capped at 38 digits, not exploitable; replaced by `withoutTrailing` anyway.
   - `line-totals.ts:1032` `/0+$/u`: quadratic on long zero runs (515 ms at 20 k); replaced by `withoutTrailing`.
   - `logical-field.ts:115` `/^_+|_+$/gu`: same as presentation; replaced by `withoutEdges`.
   - `guide-tour.ts:129` `/<body[^>]*>/u`: quadratic on repeated `<body` (2.3 s at 20 k); replaced by two `indexOf` scans.
   - `staff-identity-http.ts:307`, `staff-erp-transport.ts:136`/`:172`, `contact-http.ts:423`: session/flow cookies from `cookie()` (`staff-protocol.ts:108`): `__Host-` names, `Path=/; Secure; HttpOnly; SameSite=Lax`, no Domain, 32 random bytes; the server stores only SHA-256 digests (`staff-identity.ts:257`, `staff-erp-transport.ts:163`, `contact-http.ts:459`). False positive; no change.
   - `evidence.yml` cache: the workflow has no `actions/cache` step and no `setup-node` `cache:` input, so it saves no cache. A fork can start it only via `pull_request` (read-only token, no secrets, every job gated on a label the fork cannot add); GitHub scopes such a run's cache to `refs/pull/N/merge`, unreadable by main and the merge queue; `workflow_dispatch` needs write access. No change.
   - Test-file findings: not listed (alerts API 403); none fixed.
7. minimatch: override raised to 11.0.10 (`pnpm-workspace.yaml`), the first version fixing both GHSA-c859-jr93-m5j4 (≤ 11.0.7) and GHSA-3924-r96c-gp9w (11.0.6-11.0.9); same dependencies, Node 20/≥22. 3.1.5 is in neither advisory's range (from the repository's Dependabot alerts) and stays. Lockfile diff: minimatch lines only.

## Controls (`test/evidence/HARDEN-1.expected-red.json`)

`supervisor-accepts-worker-beside-internet-facing`, `raw-failure-text-reaches-a-person`, `upgrade-author-approves-own-upgrade`, `give-up-readable-across-tenants`, `give-up-for-verified-attempt`, `runtime-writes-give-up`.

## Gates (in lane, sandbox PostgreSQL 16)

- `tsc --noEmit` (5120 MB): 0 errors. ESLint and Prettier on all 20 touched files: clean. `regen-shared --check`: current. `expected-red validate`: OK.
- Unit: 98/98 across `staff-services` (4), `staff-activation-failure-text` (2), `linear-text` (3), `learn-tour`, `line-totals`, `logical-field`, `surface-presentation`, `line-pricing`.
- PostgreSQL: `staff-owner-activation-recovery` 1/1 (391 s standalone; green again as the baseline of every control run below, on the final test text).
- Release digests on Node 22.22.2: `check:app-release` and `check:demo-release` exit 0; `apply-split-digests` 1/1.
- Expected-red: HARDEN-1 6/6 reproduced red and restored (`upgrade-author-…` and `give-up-readable-…` at `dcaaa3a1c` before a test-only change that sets the principal in the 0190 probes; the other four on the final tree). Re-run on this tree because the journey changed: OA-1 `worker-retries-past-limit`, OA-2 `worker-rediscovers-given-up-attempt`, `publisher-activates-author-approved`, 3/3 red.

## Test it yourself

1. `STAFF_SERVICES=identity,erp,worker corepack pnpm --filter @north-star/api staff services` refuses at once with a sentence naming the risk and the two ways out. `STAFF_SERVICES=worker` (worker logins only) starts; `STAFF_SERVICES=identity,erp` without worker logins starts.
2. `node --import tsx --test test/unit/staff-services.test.ts test/unit/staff-activation-failure-text.test.ts test/unit/linear-text.test.ts` — 9 passes.
3. With PostgreSQL as in the lane brief: `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/staff-owner-activation-recovery.test.ts` (about 6 minutes). Customize shows "an unexpected error stopped this change from going live; the staff worker log has the detail", never the raw error.

## Not verified

- The test-file code-scanning findings and the exact alert list (API 403). GitHub repository settings (the read's "Not checked").
- Refusing an upgrade author at approval time in the database decision rule (needs a migration; the go-live refusal holds today). L4-L7 of the read are outside this brief.
- `scripts/check-records.sh`: not runnable here (parent of 748a65b89 absent from this clone; same on the base).
- OA-1/OA-2 controls on the recovery journey other than the three re-run above. Full CI not run (no dispatch, by brief).

## Decisions

1. `contact` counts as internet-facing beside `identity` and `erp`. 2. The supervisor also refuses an internet-facing service whose supervisor environment holds a worker login (the same `/proc` reach). 3. The upgrade-author refusal is in the publisher, not a migration. 4. Quoted values are dropped from the worker log wholesale, since PostgreSQL quotes both identifiers and data.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"HARDEN-1","base":"c47003ed94465afcd2de20e7a2269d2fffeb57b3","head":"d9717a48bebcd221aa5af85d4e702f3a09005332","changedPaths":["apps/api/src/staff-decisions.ts","apps/api/src/staff-main.ts","apps/api/src/staff-services.ts","apps/web/src/guide-tour.ts","docs/execution/packets/HARDEN-1.md","docs/operations/staff-signin.md","package.json","packages/canonical-model/src/line-totals.ts","packages/canonical-model/src/linear-text.ts","packages/canonical-model/src/logical-field.ts","packages/canonical-model/src/posted-charge-values.ts","packages/customization/src/presentation-revision.ts","packages/postgres-provider/src/customization-service.ts","pnpm-lock.yaml","pnpm-workspace.yaml","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/HARDEN-1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/staff-owner-activation-recovery.test.ts","test/unit/linear-text.test.ts","test/unit/staff-activation-failure-text.test.ts","test/unit/staff-services.test.ts"],"symbols":[]}
```
