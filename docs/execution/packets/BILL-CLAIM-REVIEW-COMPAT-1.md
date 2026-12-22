# BILL-CLAIM-REVIEW-COMPAT-1 — Keep a stock bill out of ordinary expenses

Status: Merged in [PR #329](https://github.com/rainerp-com/2rain-greenfield/pull/329) at `3222d12b1`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49844344377).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49836876197

## Claims

The configured bill uses the installed supplier and rate fields. It previews an exact receipt as clearing against payable and refuses a partial bill, another supplier or another unit without posting.

## Decisions

This range also contains the first iteration of the issuer. Its price and currency checks are completed in BILL-CLAIM-ISSUE-EXACT-1. The ordinary expense control omits the comparison with its stock binding so it still compiles and reaches the runtime check.

## Slices

[Implementation at `a45a67693`](https://github.com/rainerp-com/2rain-greenfield/commit/a45a6769321c4cbfc6e6c6765bed6f12dde6bfd5). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49815354442/job/153483219050).

## Controls

[Nine controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49815387096) cover exact quantity, line share, supplier, claim digest, hidden details, amount, price, order currency and the ordinary expense refusal.

## Gates

All 14 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49835694593) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49836876197) checks the integrated tree at `640d8d98e`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stored-charge.test.ts` on the combined checkout with the test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-CLAIM-REVIEW-COMPAT-1","base":"004a76ba9ce8713b78c593410f53db932739242c","head":"a45a6769321c4cbfc6e6c6765bed6f12dde6bfd5","changedPaths":["db/migrations/0181_bill_issue_exact.sql","packages/postgres-provider/src/open-item-capability-executor.ts","test/architecture/expected-red-live-target.test.ts","test/evidence/BILL-CLAIM-ISSUE-EXACT-1.expected-red.json","test/evidence/BUILDER-STOCK-BILL-REVIEW-1.expected-red.json","test/helpers/staff-stored-charge.ts","test/postgres/staff-receipt-payable.test.ts","test/postgres/staff-stored-charge.test.ts"],"symbols":[]}
```
