# BUILDER-ACTIVATION-READINESS-1: boundary

Baseline: `origin/main` at `9e57e223d17a08a7933434f49cf1ca279296b921`
(fetched and verified). Result: **stopped, no code.** The verifier has no
existing trusted read of storage readiness that `apps/api/src/staff-decisions.ts`
could call before kernel activation. Writing one would be a proxy.

## Finding

- **Readiness is computed only inside the kernel, privately.**
  `readiness_valid` is a column of the private `loadAttemptRecord`
  (`packages/postgres-provider/src/release-activation-service.ts:1628`, query to
  about 1876). It runs under the attempt lock
  (`platform.lock_release_activation_attempt`) inside the swap transaction, and
  `#executeSwapTransaction` acts on it at about line 828: no readiness, or no
  target artifacts, ends the attempt as `DEFINITIVE_BLOCKING_FAILURE`.
- **What it checks.** Either `NO_STORAGE_TRANSITION` with executor state
  `NOT_REQUIRED`, or a `REVERSIBLE` transition where all of these agree:
  the `transition_preparation_receipts` row, its
  `north_star_internal.module_storage_generations` row in `READY_TO_SWAP`, the
  latest `module_storage_catalog_receipts` row (`READY_TO_SWAP`,
  catalog verified, matching source and target releases and manifest roots,
  subset and plan digests), and that receipt recorded at or after
  `approval.decided_at`. That is more than a dozen joined conditions.
- **No public read.** The kernel's public methods are `activate`,
  `reconcileActivation`, `cancelActivation`, `verifyActivation`,
  `readSwapEvidence`, `inspectReconciliationState` and `readInvalidationEvent`.
  None returns readiness. No migration defines a readiness function.
  Re-stating the conditions in `staff-decisions.ts`, or checking only the
  generation state, would be a second copy that can drift from the kernel's
  decision.

## The existing approved caller that makes an attempt ready

`PostgresModuleStorageMaterializer.executeApprovedAttempt`
(`packages/postgres-provider/src/module-storage-materializer.ts:512`), the sole
compiled-DDL authority. It runs only on a pool that logs in directly as
`north_star_module_materializer` (class comment at about line 272). Its two
callers:

1. `PostgresCustomizationService.activate`
   (`packages/postgres-provider/src/customization-service.ts` about 3248–3299).
   When `approval.transition_plan_digest` is not null, it finds the
   preparation's generation, materializes, requires `READY_TO_SWAP`, then swaps.
   The materializer pool is opened as `north_star_module_materializer`
   (about 4398–4404).
2. `createComposedApplicationRuntime` install and upgrade
   (`packages/postgres-provider/src/composed-application-runtime.ts:1007`),
   which runs the same step after `approveModuleRelease`.

The staff path (`staff-main decisions`, then `staff-main activate`) calls
neither. So an approved staff design that changes storage cannot become
ready, and the verifier consumes the attempt
(`BUILDER-APPROVED-ACTIVATION-VERIFIER-1`).

## Smallest next step (own charter, not this packet)

Give the staff operator path a materialize step that uses the existing
`executeApprovedAttempt` on a `north_star_module_materializer` login, for the
approved attempt's generation, before `staff-main activate`. That follows
caller 1's order: materialize, require `READY_TO_SWAP`, then activate.
Separately, the kernel itself could expose a read-only readiness query (the
same SQL as `loadAttemptRecord`), so an operator precondition can refuse to
consume an attempt early without duplicating the conditions. Both need their
own charter: one is a new operator process step, the other a kernel interface.

## Not done or run

No code, tests or checks ran; this is a static reading of the baseline.
