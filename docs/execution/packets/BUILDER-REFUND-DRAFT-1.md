# BUILDER-REFUND-DRAFT-1 — Save a reviewed credit choice

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Repeat the preview checks on save and preserve the draft on retry.

## Decisions

A refund definition does not move cash. Payment, retry and reversal still need an operational test.

## Slices

[Implementation at `7c4ad1847`](https://github.com/rainerp-com/2rain-greenfield/commit/7c4ad18479be747d9d38aa2cbf38c831d93abc99). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[3 mutation checks](../../../test/evidence/BUILDER-REFUND-DRAFT-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-refund-draft.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-REFUND-DRAFT-1","base":"9e78e4f12fb14ec73d3445db0b39cb9dce03197b","head":"7c4ad18479be747d9d38aa2cbf38c831d93abc99","changedPaths":[".github/workflows/ci.yml","package.json","packages/postgres-provider/src/staff-field-preview.ts","packages/postgres-provider/src/staff-refund-draft.ts","scripts/run-matrix.sh","test/architecture/test-lock-observability.test.ts","test/evidence/BUILDER-REFUND-DRAFT-1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/staff-refund-draft.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/staff-refund-draft.ts","name":"staffRefundDraft"}]}
```
