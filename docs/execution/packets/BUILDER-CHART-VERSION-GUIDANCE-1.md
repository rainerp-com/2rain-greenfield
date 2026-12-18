# BUILDER-CHART-VERSION-GUIDANCE-1 — Show the chart version that includes inventory and customer credits

Status: Merged in [PR #340](https://github.com/rainerp-com/2rain-greenfield/pull/340) at `7c66da8b5`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50157125162).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50146986886

## Claims

The company page identifies version 2 of the Canada starter. The label is the sole authored change. The compiled release appends one revision. Defaults, account grants and existing charts stay as they were.

## Decisions

Use the published operations. The fixture supplies initial access. No change to production authority.

## Slices

[Implementation at `fcc4147bd`](https://github.com/rainerp-com/2rain-greenfield/commit/fcc4147bd201de434e6fcdcdc63af29aed5e124a). Focused checks passed for [test/postgres/staff-books-start.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50118181187/job/154533070006).

## Controls

The browser uses the exact label. Setup creates 31 accounts including inventory and customer credits, preserves account 1340 and consumes one approval. This test does not use version 1. The [initial integration run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50141590851/job/154615480992) caught a stale release hash. Regenerating the section renders changed only the 14 uses of that digest across seven responses. The [unit suite](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50141590851/job/154615479804) also detected both booking chain digests and the composed inventory root. Replaying the same chains before and after the label change reproduced both pairs of digests. The two inventory roots also reproduced with only the version hint changed. Only the expected fingerprints changed. All four cases passed on a separate local rerun. The old matrix was cancelled and the replacement ran in full. This record covers the complete integrated diff including that fixture. The remaining four records also identify their individual changes.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50145957451) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50146986886) passed at `ec2bcb2a0`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-books-start.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-CHART-VERSION-GUIDANCE-1","base":"9e57e223d17a08a7933434f49cf1ca279296b921","head":"ec2bcb2a02ff76930b7b967eeba0a0cd27527fef","changedPaths":["apps/web/release/app.authored.json","apps/web/release/app.compiled.json","apps/web/src/ledger-refusals.ts","packages/domain/src/bookkeeping/workspace.ts","test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json","test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json","test/fixtures/section-blocks-s1/golden-renders.json","test/helpers/staff-applied-receipt.ts","test/helpers/staff-fulfilled-sale.ts","test/helpers/staff-passkey-review.ts","test/helpers/staff-payment-form.ts","test/helpers/staff-planning-session.ts","test/helpers/staff-receipt-payment.ts","test/postgres/staff-books-start.test.ts","test/postgres/staff-return-refund.test.ts","test/postgres/staff-stock-cycle.test.ts","test/unit/inventory-definition.test.ts","test/unit/reverse-on-surface.test.ts"],"symbols":[]}
```
