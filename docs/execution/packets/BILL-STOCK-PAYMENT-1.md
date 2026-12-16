# BILL-STOCK-PAYMENT-1 — Settle the replacement bill and reverse its payment

Status: Merged in [PR #330](https://github.com/rainerp-com/2rain-greenfield/pull/330) at `807dcf69c`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49870228689).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49855590627

## Claims

The owner published a supplier payment against the existing bill design. Staff reissued the receipt under a new bill, settled CAD 20, retried and checked both open balances. Removing the application and reversing the payment restored the payable and left no net cash movement.

## Decisions

This uses fixture permissions and cash account setup. Payment commands use the signed-in gateway. The bill void form is verified separately.

## Slices

[Implementation at `d36b37143`](https://github.com/rainerp-com/2rain-greenfield/commit/d36b37143b75671bd4433ead26aa1f84f70c583b). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49839435246/job/153569235183).

## Controls

Attempts to void either side of the applied payment must fail. Stored balances, stock movements, clearing and journal lines are checked after correction.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49854428428) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49855590627) checks the integrated tree at `605b48b89`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-receipt-payable.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILL-STOCK-PAYMENT-1","base":"39207d4825dcda94d99fd0f87fbad85d574d8cd0","head":"d36b37143b75671bd4433ead26aa1f84f70c583b","changedPaths":["test/helpers/staff-receipt-payment.ts","test/postgres/staff-receipt-payable.test.ts"],"symbols":[]}
```
