# BUILDER-REFUND-SUBMIT-1 — Submit a saved refund design once

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Require an explicit decision and preserve the original preparation when the author retries.

## Decisions

A refund definition does not move cash. Payment, retry and reversal still need an operational test.

## Slices

[Implementation at `a2128a2d9`](https://github.com/rainerp-com/2rain-greenfield/commit/a2128a2d99940333c15b00d21d1a4dee79513ce6). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[3 mutation checks](../../../test/evidence/BUILDER-REFUND-SUBMIT-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-refund-draft.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-REFUND-SUBMIT-1","base":"b30808b1f80f9f1e2f030f59170ce959f65480f3","head":"a2128a2d99940333c15b00d21d1a4dee79513ce6","changedPaths":[".github/workflows/ci.yml","apps/api/src/pilot-composition-root.ts","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/staff-refund-screen.ts","apps/web/src/surface-runtime.ts","package.json","packages/postgres-provider/src/staff-refund-draft.ts","scripts/run-matrix.sh","test/architecture/test-lock-observability.test.ts","test/evidence/BUILDER-REFUND-SUBMIT-1.expected-red.json","test/evidence/CI-9.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/composed-application-advancement.test.ts","test/postgres/composed-application-reversal.test.ts","test/postgres/customer-credit.test.ts","test/postgres/inventory-reconciliation-shipments.test.ts","test/postgres/inventory-valuation.test.ts","test/postgres/payables.test.ts","test/postgres/signature-slot-rollback.test.ts","test/postgres/staff-refund-draft.test.ts","test/postgres/x3-guarded-moves.test.ts","test/unit/learn-tour.test.ts"],"symbols":[]}
```
