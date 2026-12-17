# BUILDER-OWNER-ACTIVATION-PROOF-1: first blocker

Baseline: `origin/main` at `9e57e223d17a08a7933434f49cf1ca279296b921`
(verified by fetch; current plan read at that commit).

Result: **blocked.** No patch was produced. The signed-in staff app has no
control that activates an approved prepared design, so
`test/helpers/staff-activation-form.ts` would have to invent one. Per the
packet, the first blocker is pinned to the existing service and invocation
contract instead.

## What exists

- **Signed-in author path.** The pilot app (`apps/api/src/pilot-composition-root.ts`)
  is given only `draftStaffPreview` and `prepareStaffReview`. It drafts, saves
  and submits for review (`previewReview` in `apps/web/src/app-server.ts:409`).
  No activation option, route or form control is wired into it.
- **Signed-in reviewer path.** A separate reviewer decides through the staff
  decision page (`apps/api/src/contact-http.ts:113`, posting a passkey proof to
  `/decide/`). That records an approval proof; it does not activate.
- **Activation (production).** An operator runs
  `staff-main activate <attempt>` (`apps/api/src/staff-main.ts:111–127`) on
  `STAFF_ACTIVATION_DATABASE_URL`, the `north_star_activation_verifier` login.
  It calls `runDecisionVerifier` → `activateDecisionAttempt`
  (`apps/api/src/staff-decisions.ts:211–248`). That checks lineage, then
  `PostgresReleaseActivationService.activate(system, { activationAttemptId })`
  as `SYSTEM_EXECUTION_PRINCIPAL`. Pending decisions come from
  `platform.staff_pending_decisions`, executable only by the verifier role
  (`db/migrations/0055_staff_decision_proofs.sql:351–359`).
- **Activation (tests).** `test/helpers/staff-browser-fixture.ts` exposes
  `review.activate = writer.service.activate` (`CustomizationService.activate`),
  a service call with no signed-in request. The sample to replace is
  `activateReviewed` in `test/helpers/staff-customer-credit.ts:115`
  (`await review.activate(patch)`), used by both refund settlement journeys.
  Others: `staff-fulfilled-sale.ts:211,310`, `staff-charge-design.ts:161`,
  `staff-fresh-inflow.ts:122`, `staff-progress-chain.ts:137`.

The demo Customize screen does have "Activate now"
(`apps/web/src/customize-screen.ts:1221–1236`), but it is the local demo
surface, not the signed-in staff app, and it does not preserve author and
approver separation.

## First blocker

There is no signed-in owner request that turns a recorded approval into an
activation. Activation authority sits with the verifier login and the system
principal by design, so an owner control cannot simply call
`CustomizationService.activate` without moving that authority.

## Smallest next step (needs its own charter)

An owner-visible "Activate" control on the signed-in app that only *requests*
activation of an already approved, unexpired attempt for the active release.
Execution stays with the verifier (`activateDecisionAttempt`) under the same
lineage and compare-and-swap checks. Keep separation: the approving reviewer's
passkey proof stays distinct from the author's session, the author can never
approve, and the control refuses an attempt it did not see approved. Only then
can `activateReviewed` be replaced by a browser submission plus a check of the
attempt's outcome.

## Not done or run

No helper, test or production change. No tests or checks ran; this is a
static reading of the baseline.
