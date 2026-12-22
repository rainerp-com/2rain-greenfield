# SALE-RETURN-REFUND-1 — Refund a returned stock sale from its original receipt

Status: Merged in [PR #330](https://github.com/rainerp-com/2rain-greenfield/pull/330) at `807dcf69c`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49870228689).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49855590627

## Claims

The owner published supply, sale and refund designs. After returns restored stock, staff released the allocation, reversed the invoice and paid CAD 33.06 from the original customer receipt. The receipt stayed posted. The refund cleared receivables and offset the funds received with a cash payout.

## Decisions

The test selects Charge for the owner-published supply and sale variant and uses the existing payout engine. Fixtures supply permissions and account setup. The test checks the application limit after the payout has posted. It does not prove a pre-issue cap or bank reconciliation.

## Slices

[Implementation at `4dbd4514b`](https://github.com/rainerp-com/2rain-greenfield/commit/4dbd4514b9c70ccae342b3ce09c8b327a356edf0). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49851968075/job/153613586221).

## Controls

An excessive application and a second use of the exhausted credit refuse. The test compares the posted receipt, inventory, application and journal after retries. The original receipt-void scenario remains in its own tests.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49854428428) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49855590627) checks the integrated tree at `605b48b89`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-return-refund.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SALE-RETURN-REFUND-1","base":"640d8d98e73374ee79c2a5b06cb268f575cec478","head":"4dbd4514b9c70ccae342b3ce09c8b327a356edf0","changedPaths":[".github/workflows/ci.yml","package.json","scripts/run-matrix.sh","test/architecture/test-lock-observability.test.ts","test/helpers/reachability-producers.ts","test/helpers/staff-applied-receipt.ts","test/helpers/staff-fulfilled-sale.ts","test/helpers/staff-return-refund.ts","test/postgres/staff-return-refund.test.ts"],"symbols":[]}
```
