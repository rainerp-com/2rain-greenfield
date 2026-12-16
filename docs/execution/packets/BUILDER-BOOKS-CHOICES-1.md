# BUILDER-BOOKS-CHOICES-1 — List eligible existing company accounts

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Keep established mappings fixed and check the account role, activity and company.

## Decisions

These reads neither select accounts nor change the books. Owner confirmation remains open.

## Slices

[Implementation at `4b4144488`](https://github.com/rainerp-com/2rain-greenfield/commit/4b41444880577cd71f43c07cfe2fa0667c13fe87). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[5 mutation checks](../../../test/evidence/BUILDER-BOOKS-CHOICES-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/postgres/builder-line-billing.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-BOOKS-CHOICES-1","base":"2ccd447c01f7aec6191350df53a7bf69790bb529","head":"4b41444880577cd71f43c07cfe2fa0667c13fe87","changedPaths":["packages/postgres-provider/src/published-stock-books-choices.ts","test/evidence/BUILDER-BOOKS-CHOICES-1.expected-red.json","test/postgres/builder-line-billing.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/published-stock-books-choices.ts","name":"previewStockBooksChoices"}]}
```
